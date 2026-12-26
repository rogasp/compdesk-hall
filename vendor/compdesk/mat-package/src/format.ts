import { err, ok, type Result } from "@compdesk/kernel";
import type { PackageRef } from "@compdesk/rules";

// The mat package, format `compdesk-mat-package/1` (S1.12, ADR-0007 §1 and its amendment).
// Everything a mat needs to run its queue on its own: the categories with their pinned rule
// packages, the athletes, the matches in queue order and the PROGRESSION MAP (for each match, where
// its winner and loser go next, e.g. "winner of 14 -> white in 21"). The map is data; computing it
// (draw, order, balancing) is the closed core (ADR-0009). This module only checks and follows it.

export const MAT_PACKAGE_FORMAT = "compdesk-mat-package/1";

/** The two places in a match: the first called athlete (white) and the second (blue). */
export type Side = "white" | "blue";

/** Where a winner or loser goes: a side of a later match. */
export type Destination = { match: string; side: Side };

/**
 * What fills a side at the start: an athlete, a bye (nobody will come), or nothing yet (a later
 * match fed through the progression map).
 */
export type Start = { athlete: string } | { bye: true } | null;

export type MatMatch = {
  id: string;
  /** The number shown to people ("match 14"). Unique within the package. */
  number: number;
  category: string;
  /** The round shown on screens, for example "Semi-final" (optional, free text from the core). */
  round?: string;
  white: Start;
  blue: Start;
  /** The progression map for this match. */
  next: { winner?: Destination; loser?: Destination };
};

export type MatPackage = {
  format: typeof MAT_PACKAGE_FORMAT;
  /** Increases with every change from the core (ADR-0007 §2). */
  version: number;
  mat: { name: string };
  categories: { id: string; name: string; rules: PackageRef }[];
  /** `country` is an ISO 3166-1 alpha-2 code in capitals, for the flag (optional). */
  /**
   * `name` is the whole name. `firstName` and `lastName` are the same in two fields (S2.46); an older
   * package has only `name`, and a person with one name has no `lastName`.
   */
  athletes: {
    id: string;
    name: string;
    firstName?: string;
    lastName?: string;
    club?: string;
    country?: string;
  }[];
  /** In queue order. */
  matches: MatMatch[];
};

export type MatPackageErrorCode =
  | "duplicate-id"
  | "duplicate-number"
  | "unknown-category"
  | "unknown-athlete"
  | "unknown-match"
  | "slot-filled-twice"
  | "slot-never-filled"
  | "feeds-itself"
  | "cycle"
  | "bad-version"
  | "bad-country";

export type MatPackageError = { code: MatPackageErrorCode; detail: string };

/**
 * Checks a mat package: unique ids and numbers, known references, every empty side fed by exactly
 * one earlier match, no side both given and fed, and no cycles in the map.
 */
export function checkMatPackage(pkg: MatPackage): Result<MatPackage, MatPackageError[]> {
  const errors: MatPackageError[] = [];
  const add = (code: MatPackageErrorCode, detail: string) => errors.push({ code, detail });
  if (!Number.isInteger(pkg.version) || pkg.version < 1) add("bad-version", String(pkg.version));

  const unique = (ids: string[], what: string) => {
    const seen = new Set<string>();
    for (const id of ids) {
      if (seen.has(id)) add("duplicate-id", `${what} ${id}`);
      seen.add(id);
    }
    return seen;
  };
  const categories = unique(
    pkg.categories.map((c) => c.id),
    "category",
  );
  const athletes = unique(
    pkg.athletes.map((a) => a.id),
    "athlete",
  );
  for (const a of pkg.athletes) {
    if (a.country !== undefined && !/^[A-Z]{2}$/.test(a.country))
      add("bad-country", `${a.id}: ${a.country}`);
  }
  const matches = unique(
    pkg.matches.map((m) => m.id),
    "match",
  );
  const numbers = new Set<number>();
  for (const m of pkg.matches) {
    if (numbers.has(m.number)) add("duplicate-number", String(m.number));
    numbers.add(m.number);
  }

  const fed = new Map<string, string>();
  for (const m of pkg.matches) {
    if (!categories.has(m.category)) add("unknown-category", `${m.id}: ${m.category}`);
    for (const side of ["white", "blue"] as const) {
      const start = m[side];
      if (start && "athlete" in start && !athletes.has(start.athlete)) {
        add("unknown-athlete", `${m.id} ${side}: ${start.athlete}`);
      }
    }
    for (const [role, dest] of Object.entries(m.next)) {
      if (!dest) continue;
      if (!matches.has(dest.match)) {
        add("unknown-match", `${m.id} ${role} -> ${dest.match}`);
        continue;
      }
      if (dest.match === m.id) add("feeds-itself", m.id);
      const key = `${dest.match}/${dest.side}`;
      if (fed.has(key)) add("slot-filled-twice", `${key} from ${fed.get(key) ?? ""} and ${m.id}`);
      fed.set(key, m.id);
      const target = pkg.matches.find((x) => x.id === dest.match);
      if (target && target[dest.side] !== null)
        add("slot-filled-twice", `${key} is also given at the start`);
    }
  }
  for (const m of pkg.matches) {
    for (const side of ["white", "blue"] as const) {
      if (m[side] === null && !fed.has(`${m.id}/${side}`))
        add("slot-never-filled", `${m.id}/${side}`);
    }
  }

  // A cycle would leave matches waiting for each other forever.
  const feeds = new Map(
    pkg.matches.map((m) => [m.id, Object.values(m.next).flatMap((d) => (d ? [d.match] : []))]),
  );
  const state = new Map<string, "visiting" | "done">();
  const visit = (id: string): boolean => {
    if (state.get(id) === "done") return false;
    if (state.get(id) === "visiting") return true;
    state.set(id, "visiting");
    const found = (feeds.get(id) ?? []).some(visit);
    state.set(id, "done");
    return found;
  };
  for (const m of pkg.matches) {
    if (visit(m.id)) {
      add("cycle", m.id);
      break;
    }
  }

  return errors.length === 0 ? ok(pkg) : err(errors);
}
