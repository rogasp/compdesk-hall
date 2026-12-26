import { err, ok, type Result } from "@compdesk/kernel";
import { canonicalJson, sha256Hex, type JsonValue } from "@compdesk/rules";
import type { LogEntry, MatchHeader } from "./events.js";

// The exported match log file (S1.8, R3.8): the header and every entry, plus a SHA-256 checksum, so
// a backup on a USB stick or sent by mail can be checked before it is trusted. The entries are kept
// exactly as logged (undo entries included); replaying them gives the match.

export const MATCH_LOG_FORMAT = "compdesk-match-log/1";
/** A log with corrections (ADR-0010): a build that cannot read them refuses the file. */
export const MATCH_LOG_FORMAT_2 = "compdesk-match-log/2";
/** A log with a scoring osaekomi (ADR-0011): an older build would count that hold differently. */
export const MATCH_LOG_FORMAT_3 = "compdesk-match-log/3";

export type MatchLogFile = {
  format: typeof MATCH_LOG_FORMAT | typeof MATCH_LOG_FORMAT_2 | typeof MATCH_LOG_FORMAT_3;
  header: MatchHeader;
  entries: LogEntry[];
  /** SHA-256 of the canonical JSON of `{ header, entries }`. */
  checksum: string;
};

const bodyChecksum = (header: MatchHeader, entries: readonly LogEntry[]) =>
  sha256Hex(canonicalJson({ header, entries } as unknown as JsonValue));

/** The file content for a match log, as pretty JSON text. */
export function exportMatchLog(header: MatchHeader, entries: readonly LogEntry[]): string {
  const file: MatchLogFile = {
    format: entries.some(
      (e) =>
        (e.event.type === "osaekomi" && e.event.scores) ||
        (e.event.type === "correct" && e.event.event?.type === "osaekomi" && e.event.event.scores),
    )
      ? MATCH_LOG_FORMAT_3
      : entries.some((e) => e.event.type === "correct")
        ? MATCH_LOG_FORMAT_2
        : MATCH_LOG_FORMAT,
    header,
    entries: [...entries],
    checksum: bodyChecksum(header, entries),
  };
  return `${JSON.stringify(file, null, 2)}\n`;
}

export type ImportErrorCode = "not-json" | "wrong-format" | "bad-shape" | "bad-checksum";

/**
 * Reads a match log file and checks its format and checksum. It does not replay the log: the
 * caller replays it with the pinned rule package, which also checks every entry.
 */
export function importMatchLog(text: string): Result<MatchLogFile, ImportErrorCode> {
  let data: unknown;
  try {
    data = JSON.parse(text);
  } catch {
    return err("not-json");
  }
  if (typeof data !== "object" || data === null) return err("bad-shape");
  const f = data as Partial<MatchLogFile>;
  if (
    f.format !== MATCH_LOG_FORMAT &&
    f.format !== MATCH_LOG_FORMAT_2 &&
    f.format !== MATCH_LOG_FORMAT_3
  )
    return err("wrong-format");
  const h = f.header;
  if (
    typeof h !== "object" ||
    h === null ||
    typeof h.matchId !== "string" ||
    typeof h.rules !== "object" ||
    !Array.isArray(f.entries) ||
    typeof f.checksum !== "string"
  ) {
    return err("bad-shape");
  }
  if (bodyChecksum(h, f.entries) !== f.checksum) return err("bad-checksum");
  return ok({ format: f.format, header: h, entries: f.entries, checksum: f.checksum });
}
