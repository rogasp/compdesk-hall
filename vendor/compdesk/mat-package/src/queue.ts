import type { MatMatch, MatPackage, Side } from "./format.js";

// Following the progression map (S1.12): given the package and the confirmed results so far,
// works out who stands on each side of each match and which match can be fought next. Placings and
// standings are not worked out here; they belong to the closed core (ADR-0009).

/** A confirmed result as the mat records it. `winner` is null for a draw. */
export type MatchResult = { winner: Side | null };

/** Who is on a side now: an athlete, nobody (a bye), or not known yet. */
export type Occupant = { athlete: string } | { bye: true } | { pending: true };

export type MatchStatus =
  /** A confirmed result exists. */
  | "done"
  /** Both athletes are known: it can be fought. */
  | "ready"
  /** One side has a bye: the other athlete goes on without a match. */
  | "bye"
  /** A side waits for an earlier match. */
  | "waiting"
  /** An earlier result cannot be followed (a draw where the map needs a winner). Officials decide. */
  | "blocked";

export type QueueItem = { match: MatMatch; status: MatchStatus; white: Occupant; blue: Occupant };

export type QueueState = { items: QueueItem[]; next: QueueItem | null };

const other = (side: Side): Side => (side === "white" ? "blue" : "white");

/** Works out every match's occupants and status, in queue order. */
export function queueState(pkg: MatPackage, results: ReadonlyMap<string, MatchResult>): QueueState {
  const byId = new Map(pkg.matches.map((m) => [m.id, m]));
  const feeder = new Map<string, { from: string; role: "winner" | "loser" }>();
  for (const m of pkg.matches) {
    for (const role of ["winner", "loser"] as const) {
      const dest = m.next[role];
      if (dest) feeder.set(`${dest.match}/${dest.side}`, { from: m.id, role });
    }
  }

  const memo = new Map<string, QueueItem>();
  // Recursion follows the map backwards; checkMatPackage has ruled out cycles.
  const item = (m: MatMatch): QueueItem => {
    const cached = memo.get(m.id);
    if (cached) return cached;
    const occupant = (side: Side): Occupant | "blocked" => {
      const start = m[side];
      if (start && "athlete" in start) return { athlete: start.athlete };
      if (start && "bye" in start) return { bye: true };
      const feed = feeder.get(`${m.id}/${side}`);
      const source = feed && byId.get(feed.from);
      if (!feed || !source) return { pending: true };
      const src = item(source);
      if (src.status === "blocked") return "blocked";
      if (src.status === "bye") {
        // The athlete facing a bye goes on as the winner; nobody goes on as the loser.
        const present = "athlete" in src.white ? src.white : src.blue;
        return feed.role === "winner" ? present : { bye: true };
      }
      if (src.status !== "done") return { pending: true };
      const result = results.get(source.id);
      if (!result || result.winner === null) return "blocked";
      const taken = src[feed.role === "winner" ? result.winner : other(result.winner)];
      return "athlete" in taken ? taken : { bye: true };
    };

    const white = occupant("white");
    const blue = occupant("blue");
    let built: QueueItem;
    if (white === "blocked" || blue === "blocked") {
      built = { match: m, status: "blocked", white: { pending: true }, blue: { pending: true } };
    } else {
      const known = (o: Occupant) => !("pending" in o);
      const byeCount = Number("bye" in white) + Number("bye" in blue);
      const status: MatchStatus = results.has(m.id)
        ? "done"
        : !known(white) || !known(blue)
          ? "waiting"
          : byeCount > 0
            ? "bye"
            : "ready";
      built = { match: m, status, white, blue };
    }
    memo.set(m.id, built);
    return built;
  };

  const items = pkg.matches.map(item);
  return { items, next: items.find((i) => i.status === "ready") ?? null };
}

/**
 * A pool match: athletes are given directly and the result goes to no other match on the map (it
 * counts in the pool table). A tree match feeds the next round or is fed by one. Used for direct
 * hansoku-make: in a pool the remaining matches are struck (TB 16.5), in a tree the opponent goes on
 * by fusen-gachi (Roger, 2026-12-11).
 */
export function isPoolMatch(pkg: MatPackage, matchId: string): boolean {
  const m = pkg.matches.find((x) => x.id === matchId);
  if (!m || m.next.winner || m.next.loser) return false;
  return !pkg.matches.some(
    (x) => x.next.winner?.match === matchId || x.next.loser?.match === matchId,
  );
}
