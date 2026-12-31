// SPDX-License-Identifier: GPL-3.0-or-later
/**
 * What happened, one line each, for finding faults (R7.13). A line can hold only a code, a mat, a
 * match number and the few facts below, each checked for its form, so that no name, password or
 * folder can get in by mistake. Kept for 14 days, and never more than 5 MB a day.
 */
import fs from "node:fs";
import path from "node:path";
import type { Code } from "./faults.ts";

export const KEEP_DAYS = 14;
const DAY_BYTES = 5 * 1024 * 1024;

export type Event = "start" | "stop" | "found" | "gone" | "connected" | "draw" | "result" | "corrected" | "check" | "report" | "cloud-not-paired" | "cloud-starting" | "cloud-online" | "cloud-offline" | "cloud-ended" | "cloud-not-following" | "log-full" | "look" | "stuck" | "stream" | "dark" | "dark-classes" | "hide";
const FORMS = {
  address: /^\d{1,3}(\.\d{1,3}){3}$/,
  version: /^[\d.]{1,12}$/,
  error: /^[A-Z][A-Z0-9_]{1,30}$/,
  program: /^(JudoShiai|JudoTimer)$/,
  match: /^\d{1,9}#\d{1,5}$/,
  winner: /^(first|second)$/,
  mode: /^(match|until|person|class|show|undo)$/,
  by: /^(computer|phone|itself)$/,
} as const;
export type Facts = { [K in keyof typeof FORMS]?: string } & { count?: number; format?: number };
export type Line = { t: string; mat?: number; code: Code | Event; state?: "fault" | "cured" } & Facts;

const day = (t: number) => new Date(t).toISOString().slice(0, 10);

export class HallLog {
  private readonly folder: string;
  private today = "";
  private size = 0;
  /** The last lines, also when the disk is full. */
  readonly recent: Line[] = [];
  /** A line could not be saved. */
  onFull: () => void = () => {};

  constructor(folder: string) {
    this.folder = folder;
  }

  write(code: Code | Event, mat = 0, facts: Facts = {}, state?: "fault" | "cured", t = Date.now()): void {
    const line: Record<string, unknown> = { t: new Date(t).toISOString(), code };
    if (state !== undefined) line["state"] = state;
    if (mat > 0) line["mat"] = mat;
    for (const [k, v] of Object.entries(facts)) {
      if (typeof v === "number") line[k] = v;
      else if (Object.hasOwn(FORMS, k)) line[k] = FORMS[k as keyof typeof FORMS].test(v) ? v : "?";
    }
    this.recent.push(line as Line);
    if (this.recent.length > 5000) this.recent.splice(0, 1000);
    try {
      this.save(`${JSON.stringify(line)}\n`, t);
    } catch {
      this.onFull();
    }
  }

  private save(text: string, t: number): void {
    const now = day(t);
    const file = path.join(this.folder, `hall-${now}.jsonl`);
    if (now !== this.today) {
      fs.mkdirSync(this.folder, { recursive: true, mode: 0o700 });
      const oldest = day(t - (KEEP_DAYS - 1) * 86_400_000);
      for (const f of fs.readdirSync(this.folder)) {
        const m = /^hall-(\d{4}-\d{2}-\d{2})\.jsonl$/.exec(f);
        if (m?.[1] !== undefined && m[1] < oldest) fs.rmSync(path.join(this.folder, f));
      }
      this.size = fs.existsSync(file) ? fs.statSync(file).size : 0;
      this.today = now;
    }
    if (this.size > DAY_BYTES) return;
    this.size += Buffer.byteLength(text);
    fs.appendFileSync(file, this.size > DAY_BYTES ? `${JSON.stringify({ t: new Date(t).toISOString(), code: "log-full" })}\n` : text, { mode: 0o600 });
  }
}
