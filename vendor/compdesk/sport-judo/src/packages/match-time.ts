import { seal, type RulePackage } from "@compdesk/rules";

// The match time a competition uses for an age class (S2.43), as a child of the class's rule
// package that sets only that. The name says all of it ("ijf-sor-180s"), so every part of the
// system makes the same package, with the same checksum, without being sent one.
//
// NEVER change a text in the package below: old match logs pin its checksum, and nobody kept the
// package. Other words need another form of the name.

const NAME = /^(.+)-([1-9]\d{1,3})s$/;
export const MIN_MATCH_SECONDS = 30;
export const MAX_MATCH_SECONDS = 1800;

/** The package with another match time; the base itself when it already has that time. */
export function matchTimePackage(
  base: RulePackage,
  baseSeconds: number,
  seconds: number,
): RulePackage {
  if (seconds === baseSeconds) return base;
  if (!Number.isInteger(seconds) || seconds < MIN_MATCH_SECONDS || seconds > MAX_MATCH_SECONDS)
    throw new RangeError(`match time of ${String(seconds)} s`);
  return seal({
    id: `${base.id}-${String(seconds)}s`,
    version: base.version,
    sport: base.sport,
    title: `${base.title}, ${String(seconds / 60)} min`,
    extends: { id: base.id, version: base.version, checksum: base.checksum },
    values: { matchSeconds: seconds },
    sources: {
      matchSeconds: {
        document: "The competition's match time for the age class, in CompDesk",
        version: "1",
        status: "organiser-decision",
        note: "Starts as the class table's time; the organiser can change it (S2.43).",
      },
    },
  });
}

/** What a name such as "ijf-sor-180s" says, or null. */
export function readMatchTimeName(id: string): { base: string; seconds: number } | null {
  const m = NAME.exec(id);
  const seconds = Number(m?.[2]);
  if (m?.[1] === undefined || seconds < MIN_MATCH_SECONDS || seconds > MAX_MATCH_SECONDS)
    return null;
  return { base: m[1], seconds };
}
