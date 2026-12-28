// SPDX-License-Identifier: GPL-3.0-or-later
/**
 * The course of each match: when it was started and stopped, each score, penalty and hold
 * (docs/course.md). It is written down from what the timer says, and tied to a match only when
 * JudoShiai has its result: JudoShiai decides which match it was and how it ended. A match we have
 * not followed from its start has no course, never half of one. No names are kept.
 */
import { createHash } from "node:crypto";
import { sameName, type Info, type Input, type Match, type Snapshot } from "./follow.ts";
import type { Named } from "./wire.ts";
import { unpackScore } from "./wire.ts";

export type What = "hajime" | "matte" | "golden" | "ippon" | "waza-ari" | "yuko" | "shido" | "hansoku-make" | "hold" | "hold-end" | "end";
/** `at`: seconds of match time, counted up, golden score included. `side` 0: both. */
export type Event = { at: number; what: What; side: 0 | 1 | 2 };
type End = { winner: 1 | 2 | null; first: number[]; second: number[] };
export type Course = { comp: string; class: number; number: number; first: number; second: number; day: number; events: Event[]; end: End };

type Running = { mat: number; first: Named; second: Named; events: Event[]; at: number; clock: number | null; down: boolean; golden: boolean; whole: boolean; end: End; t: number };
const KINDS = ["ippon", "waza-ari", "yuko", "shido"] as const;
const DAY_MS = 86_400_000;
const KEEP_DAYS = 60;
const MAX_KEPT = 5_000;
const MAX_EVENTS = 200;
/** Seconds. A longer match than ten hours is a clock that was set wrong. */
export const LONGEST = 36_000;
const MAX_WAITING = 50;
/** A result that no match on a timer has ended with: written by hand in JudoShiai. */
const BY_HAND_MS = 30_000;
/** While it runs a clock moves a second at a time. More than this is another clock. */
const STEP = 3;
const zero = (x: readonly number[]) => x.every((n) => n === 0);
const same = (a: Named, b: Named) => a.last === b.last && a.first === b.first && a.club === b.club;

/** Which competition: match and athlete numbers are the same in every one. */
export const compOf = (i: Info) => createHash("sha256").update(JSON.stringify([(i.name ?? "").trim(), (i.date ?? "").trim()])).digest("hex").slice(0, 16);

export class Courses {
  /** Those that belong to a match, oldest first. */
  kept: Course[];
  /** A new one belongs to a match now. */
  onKept: () => void = () => {};
  private readonly on = new Map<number, Running>();
  /**
   * How many times the timer has named its match since we began to listen to it, or since the last
   * start. The first time is only what it tells everyone who connects, also in the middle of a
   * match. While it waits it says it again every fourth second: from then on we see the start.
   */
  private readonly named = new Map<number, number>();
  private waiting: Running[] = [];
  private decided: { m: Match; t: number }[] = [];
  private results = new Map<string, boolean>();
  private comp = "";
  constructor(kept: Course[] = []) {
    this.kept = kept;
  }

  /** After `Follow` has taken the same input. */
  take(x: Input, s: Snapshot): void {
    if (x.k === "info") {
      const comp = compOf(x.info);
      if (comp !== this.comp) {
        this.comp = comp;
        this.waiting = [];
        this.decided = [];
        this.results.clear();
      }
    } else if (x.k === "matches") {
      for (const key of x.gone) this.results.delete(key);
      for (const m of x.changed) {
        const key = `${String(m.category)}#${String(m.number)}`, done = m.firstPoints + m.secondPoints > 0;
        if (done && this.results.get(key) === false) this.decided.push({ m, t: x.t });
        this.results.set(key, done);
      }
      this.pair(s, x.t);
    } else if (x.k === "timer" || (x.k === "address" && x.mat > 0)) {
      this.named.delete(x.mat);
      const r = this.on.get(x.mat);
      if (r !== undefined) r.whole = false;
    } else if (x.k === "label") this.label(x.mat, x, s);
  }

  private label(mat: number, x: Extract<Input, { k: "label" }>, s: Snapshot): void {
    const l = x.label;
    if (l.is === "match") this.named.set(mat, (this.named.get(mat) ?? 0) + 1);
    const r = this.on.get(mat);
    if (r === undefined) {
      const b = s.boards[mat];
      if (l.is !== "running" || !l.on || l.rest || b?.match == null) return;
      this.on.set(mat, {
        mat, first: b.match.first, second: b.match.second, at: 0, clock: b.clock, down: false, golden: false, t: x.t,
        whole: (this.named.get(mat) ?? 0) > 1 && zero(b.first) && zero(b.second), end: { winner: null, first: [0, 0, 0, 0], second: [0, 0, 0, 0] },
        events: [{ at: 0, what: "hajime", side: 0 }],
      });
      this.named.set(mat, 1);
      return;
    }
    const add = (what: What, side: 0 | 1 | 2 = 0) => {
      if (r.events.length < MAX_EVENTS) r.events.push({ at: r.at, what, side });
      else r.whole = false;
    };
    const runs = [...r.events].reverse().find((e) => e.what === "hajime" || e.what === "matte" || e.what === "golden")?.what !== "matte";
    switch (l.is) {
      case "running":
        if (l.rest || l.on === runs) break;
        // The time was out, and it goes on.
        if (l.on && r.down && r.clock === 0) r.golden = true;
        if (l.on && r.golden && !r.events.some((e) => e.what === "golden")) add("golden");
        else add(l.on ? "hajime" : "matte");
        break;
      case "clock": {
        // Without a time it is the empty board after the match.
        if (l.seconds === null) return this.finish(mat, r, x.t, s);
        if (l.rest) break;
        const had = r.clock, step = had === null ? 0 : l.seconds - had;
        r.clock = l.seconds;
        if (runs) {
          if (Math.abs(step) > STEP) break;
          if (step < 0) r.down = true;
          r.at += Math.abs(step);
          // It counts up from zero after it has counted down.
          if (r.down && step > 0) r.golden = true;
        } else if (had === 0 && r.down) r.golden = true;
        else r.at = Math.max(0, r.at + (r.down && !r.golden ? -step : step));
        break;
      }
      case "points": {
        // The board is emptied before the timer says that the match is over.
        if (zero(l.first) && zero(l.second) && r.end.winner !== null) return this.finish(mat, r, x.t, s);
        const before = [r.end.first, r.end.second], now = [l.first, l.second];
        const takeBack = (side: 1 | 2, kind: string) => {
          const at = r.events.findLastIndex((e) => e.side === side && e.what === kind);
          if (at >= 0) r.events.splice(at, 1);
        };
        ([1, 2] as const).forEach((side, i) => KINDS.forEach((kind, k) => {
          const [a, b] = [before[i]?.[k] ?? 0, now[i]?.[k] ?? 0];
          // The second waza-ari is shown as an ippon instead of the first one, and back if it is taken away.
          const ippon = (now[i]?.[0] ?? 0) - (before[i]?.[0] ?? 0);
          if (ippon === 1 && kind === "ippon" && (before[i]?.[1] ?? 0) === 1 && (now[i]?.[1] ?? 0) === 0) add("waza-ari", side);
          if (kind === "waza-ari" && ippon === 1 && a === 1 && b === 0) return;
          if (kind === "waza-ari" && ippon === -1 && a === 0 && b === 1) {
            if (r.events.filter((e) => e.side === side && e.what === kind).length > 1) takeBack(side, kind);
            return;
          }
          // The other side's ippon comes with the last penalty: that is one event.
          if (kind === "ippon" && ((now[1 - i]?.[3] ?? 0) >= 3 || (before[1 - i]?.[3] ?? 0) >= 3)) return;
          if (kind === "shido" && b >= 3 && a < 3) return add("hansoku-make", side);
          for (let n = a; n < b; n++) add(kind, side);
          // The table took it away: it was never given.
          for (let n = a; n > b; n--) takeBack(side, kind === "shido" && n >= 3 ? "hansoku-make" : kind);
        }));
        r.end = { ...r.end, first: l.first, second: l.second };
        break;
      }
      case "holding": {
        const open = r.events.findLast((e) => e.what === "hold" || e.what === "hold-end");
        if (l.on && open?.what !== "hold") add("hold", l.side);
        else if (l.on && open !== undefined && l.side !== 0) open.side = l.side;
        else if (!l.on && open?.what === "hold") add("hold-end", open.side);
        break;
      }
      case "winner":
        // Asked at the table. It can still say no and go on.
        r.end = { ...r.end, winner: l.side === 0 ? null : l.side };
        break;
      case "match":
        // It says the same match again every fourth second while it waits.
        if (!same(l.first, r.first) || !same(l.second, r.second)) this.finish(mat, r, x.t, s);
        break;
      default: break;
    }
  }

  private finish(mat: number, r: Running, t: number, s: Snapshot): void {
    this.on.delete(mat);
    const open = r.events.findLast((e) => e.what === "hold" || e.what === "hold-end");
    if (open?.what === "hold") r.events.push({ at: r.at, what: "hold-end", side: open.side });
    r.events.push({ at: r.at, what: "end", side: 0 });
    r.t = t;
    // Begun again from the start: the one before was never a match.
    this.waiting = this.waiting.filter((w) => !(w.mat === mat && w.end.winner === null && same(w.first, r.first) && same(w.second, r.second)));
    this.waiting.push(r);
    this.waiting.splice(0, this.waiting.length - MAX_WAITING);
    this.pair(s, t);
  }

  /** The same two can meet three times in a row, so the first result belongs to the first match. */
  private pair(s: Snapshot, t: number): void {
    this.decided = this.decided.filter((d) => t - d.t < BY_HAND_MS);
    let news = false;
    for (const r of [...this.waiting]) {
      const at = this.decided.findIndex(({ m }) => {
        const [a, b] = [s.athletes[m.first], s.athletes[m.second]];
        return a !== undefined && b !== undefined && sameName(r.first, a) && sameName(r.second, b);
      });
      const m = this.decided[at]?.m;
      if (m === undefined) continue;
      this.decided.splice(at, 1);
      this.waiting = this.waiting.filter((w) => w !== r);
      if (!r.whole) continue;
      const day = Math.floor(t / DAY_MS);
      this.kept = [
        ...this.kept.filter((c) => day - c.day <= KEEP_DAYS && !(c.comp === this.comp && c.class === m.category && c.number === m.number)),
        { comp: this.comp, class: m.category, number: m.number, first: m.first, second: m.second, day, events: r.events, end: r.end },
      ].slice(-MAX_KEPT);
      news = true;
    }
    if (news) this.onKept();
  }

  /** `corrected`: JudoShiai now has another result than the match ended with on the timer. */
  of(info: Info, m: Match): { corrected: boolean; events: Event[] } | null {
    if (m.firstPoints === m.secondPoints) return null;
    const comp = compOf(info);
    // Another draw gives the same number to others.
    const c = this.kept.find((k) => k.class === m.category && k.number === m.number && k.comp === comp && k.first === m.first && k.second === m.second);
    if (c === undefined || c.events.some((e) => e.at > LONGEST)) return null;
    const winner = m.firstPoints > m.secondPoints ? 1 : 2;
    const score = (n: number) => { const p = unpackScore(n); return String([p.ippon, p.wazaAri, p.yuko, p.shido]); };
    return { events: c.events, corrected: (c.end.winner ?? winner) !== winner || score(m.firstScore) !== String(c.end.first) || score(m.secondScore) !== String(c.end.second) };
  }
}
