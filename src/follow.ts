// SPDX-License-Identifier: GPL-3.0-or-later
/**
 * What we know of a competition that JudoShiai runs. JudoShiai is always right: nothing
 * here decides or changes anything. No network and no clock of its own: everything comes in through
 * `take`, with its time, so that the traffic of an error report can be played again (R7.13).
 */
import { flagOf, type FlagChoice } from "./flags.ts";
import type { Code } from "./faults.ts";
import { FAULTS } from "./faults.ts";
import type { Found } from "./find.ts";
import type { LinkNews } from "./listen.ts";
import type { News } from "./program.ts";
import type { Label, Named } from "./wire.ts";

/** `name` and `date` as JudoShiai has them; missing until it has been asked. */
export type Info = { year: number | null; mats: number; yuko: boolean; name?: string; date?: string; /** What decides a pool, as JudoShiai has it (places.ts). */ settings?: Record<string, string> };
export type Klass = { index: number; name: string; mat: number; group: number; system: number; count: number; table: number; /** A team event; which of its own settings it uses. Missing: not read. */ team?: boolean; own?: number };
export type Athlete = { index: number; last: string; first: string; club: string; country: string; born: number; category: string; /** Only to part equal athletes, as JudoShiai does. Never sent anywhere. */ weight?: number; /** Shut out by hansoku-make. */ out?: boolean };
/** "first" is called first and has the white row. 0 = not known yet. */
export type Match = { category: number; number: number; first: number; second: number; firstScore: number; secondScore: number; firstPoints: number; secondPoints: number; seconds?: number };
export type Queued = { category: string; number: number; first: Named; second: Named };
export type Changes<T> = { changed: T[]; gone: string[] };

export type Input = { t: number } & (
  | News
  | { k: "found"; found: Found[] }
  /** The program's address was typed by a person or found by us. */
  | { k: "address"; mat: number; address: string | null }
  | ({ k: "timer"; mat: number } & LinkNews)
  | { k: "label"; mat: number; label: Label }
  /** Something on this computer: a full disk, no network. */
  | { k: "here"; code: Code; on: boolean }
  | { k: "tick" }
);

type Board = {
  address: string | null;
  link: "none" | "up" | Code;
  format: number | null;
  /** The last message of any kind. */
  heard: number;
  match: { category: string; first: Named; second: Named } | null;
  namesUp: boolean;
  clock: number | null;
  /** The clock is this side's rest time. */
  rest: false | 1 | 2;
  running: boolean;
  golden: boolean;
  /** The clock has counted down in this match. */
  down: boolean;
  hold: { seconds: number; on: boolean; side: 0 | 1 | 2 };
  first: number[];
  second: number[];
  win: { side: 1 | 2; who: Named; category: string; method: Method; at: number; closed: boolean; confirmed: boolean } | null;
};
type State = {
  started: number;
  program: { link: "none" | "ok" | Code; address: string | null; heard: number; since: number };
  found: Found[];
  info: Info;
  classes: Record<string, Klass>;
  athletes: Record<string, Athlete>;
  matches: Record<string, Match>;
  queue: Record<string, Queued[]>;
  boards: Record<string, Board>;
  here: Code[];
  /** Since when, by "code mat". */
  faults: Record<string, number>;
  /** What each strip showed last, without names. */
  shown: Record<string, string>;
};
export type Snapshot = State;

/** How children are named, everywhere outside this program. */
export type Children = "first" | "full" | "none";
/**
 * A child is under 13, or under the age the organiser chose. JudoShiai knows only the year of birth, so one who turns 13
 * this year may still be 12 and counts as a child the whole year.
 */
export const CHILD_AGE = 13;
/** An age we do not know is taken for a child's: a name can be shown later, not taken back. */
export const isChild = (born: number, year: number, age = CHILD_AGE) => born < 1900 || year - born <= age;
export const shownName = (p: { first: string; last: string }, child: boolean, children: Children) =>
  !child || children === "full" ? { first: p.first.trim(), last: p.last.trim() } : { first: children === "first" ? p.first.trim() : "", last: "" };

type Method = "ippon" | "hansoku-make" | "score" | "golden-score" | "hantei";
/** JudoShiai's own number for a place with no opponent. */
export const NOBODY = 1;
/** Why a mat has nothing on: it has not begun, it has none right now, or all matches everywhere are done. */
export type Idle = { why: "soon"; category: string } | { why: "now"; going: number[] } | { why: "done" };
/** `hidden`: the organiser has chosen not to show who it is. */
export type Side = { name: string | null; club: string; country: string; /** The picture's name. Missing: no flag is shown. */ flag?: string; hidden?: true };
export type StripView =
  | { phase: "none" }
  | { phase: "lost" | "next"; category: string; first: Side; second: Side }
  | { phase: "rest"; category: string; first: Side; second: Side; side: 1 | 2; clock: number | null }
  | { phase: "win"; category: string; side: 1 | 2; method: Method; winner: Side }
  | { phase: "live"; category: string; first: Side; second: Side; points: { first: number[]; second: number[] }; yuko: boolean; clock: number | null; running: boolean; golden: boolean; hold: { seconds: number; side: 0 | 1 | 2 } | null };
export type Fault = { code: Code; mat: number; since: number };
export type Out = { t: number; k: "strip"; mat: number; view: string } | { t: number; k: "fault" | "cured"; code: Code; mat: number };

const GRACE_MS = 8_000;
/** While the clock runs something changes every second. */
const SILENT_MS = 3_000;
/** As on CompDesk's own screens. */
const WIN_MS = 4_500;
/** Without word from JudoShiai a lost match is not shown longer than this. */
const LOST_MS = 10 * 60_000;
/** One that has stopped is no longer heard on the network after this time. */
const SURELY_HEARD_MS = 40_000;

const board = (): Board => ({
  address: null, link: "none", format: null, heard: 0, match: null, namesUp: false, clock: null, rest: false, running: false, golden: false, down: false,
  hold: { seconds: 0, on: false, side: 0 }, first: [0, 0, 0, 0], second: [0, 0, 0, 0], win: null,
});
export const emptyState = (t: number): Snapshot => ({
  started: t, program: { link: "none", address: null, heard: 0, since: t }, found: [], info: { year: null, mats: 0, yuko: true },
  classes: {}, athletes: {}, matches: {}, queue: {}, boards: {}, here: [], faults: {}, shown: {},
});

const blank = (p: Named) => p.last.trim() === "" && p.first.trim() === "";
/** The same person? The timer's text may be cut anywhere. */
export function sameName(timer: Named, full: { last: string; first: string }): boolean {
  if (!timer.cut) return timer.last === full.last && timer.first === full.first;
  if (timer.first === "" && timer.country === "" && timer.club === "") return full.last.startsWith(timer.last);
  if (timer.country === "" && timer.club === "") return timer.last === full.last && full.first.startsWith(timer.first);
  return timer.last === full.last && timer.first === full.first;
}
const zero = (x: readonly number[]) => x.every((p) => p === 0);

/** From the board as it stands when the table is asked. The timer does not say the method. */
function methodOf(b: Board, side: 1 | 2): Method {
  const [mine, theirs] = side === 1 ? [b.first, b.second] : [b.second, b.first];
  if ((theirs[3] ?? 0) >= 3) return "hansoku-make";
  if ((mine[0] ?? 0) > 0) return "ippon";
  const worth = (x: readonly number[]) => (x[1] ?? 0) * 100 + (x[2] ?? 0);
  if (worth(mine) > worth(theirs)) return b.golden ? "golden-score" : "score";
  return "hantei";
}

export class Follow {
  /** When a flag is shown beside a name on the strip. */
  flags: FlagChoice = "auto";
  readonly state: State;
  /** The organiser can change both during the day. */
  children: Children;
  childAge = CHILD_AGE;
  /** Whom the organiser has hidden. Not a part of the state: no report and no replay knows of it. */
  hides: { isHidden: (a: Athlete, info: Info) => boolean; mayBe: (p: Named) => boolean; careful: boolean } = { isHidden: () => false, mayBe: () => false, careful: false };
  constructor(children: Children, state: Snapshot) {
    this.children = children;
    this.state = state;
  }

  /** Takes one piece of news and says what it changed on the strips and among the faults. */
  take(x: Input): Out[] {
    const s = this.state;
    switch (x.k) {
      case "found": s.found = x.found; break;
      case "address":
        if (x.mat === 0) s.program = { link: "none", address: x.address, heard: s.program.heard, since: x.t };
        else {
          const b = this.board(x.mat);
          b.address = x.address;
          if (x.address === null) b.link = "none";
        }
        break;
      case "program":
        if (x.link === "ok" || s.program.link === "ok" || s.program.link === "none") s.program.since = x.t;
        s.program.link = x.link;
        if (x.link === "ok") s.program.heard = x.t;
        break;
      case "info": s.info = x.info; break;
      case "classes": merge(s.classes, x, (c) => String(c.index)); break;
      case "athletes": merge(s.athletes, x, (a) => String(a.index)); break;
      case "matches": merge(s.matches, x, (m) => `${String(m.category)}#${String(m.number)}`); break;
      case "queue": s.queue[x.mat] = x.queue; break;
      case "timer": {
        const b = this.board(x.mat);
        if (x.up) {
          // The timer now says all it has shown, one of each kind. What is not said is not known.
          Object.assign(b, board(), { address: b.address, link: "up", format: x.format, heard: x.t });
        } else b.link = x.code;
        break;
      }
      case "label": this.label(this.board(x.mat), x.label, x.t); break;
      case "here":
        s.here = s.here.filter((c) => c !== x.code);
        if (x.on) s.here.push(x.code);
        break;
      case "tick": break;
    }
    return this.changes(x.t);
  }

  private board(mat: number): Board {
    return (this.state.boards[mat] ??= board());
  }

  private label(b: Board, l: Label, t: number): void {
    b.heard = t;
    const cleared = () => {
      if (b.win !== null) b.win.confirmed = true;
    };
    switch (l.is) {
      case "match": b.match = { category: l.category, first: l.first, second: l.second }; break;
      case "names-up":
        b.namesUp = true;
        b.golden = b.down = false;
        cleared();
        break;
      case "names-down": b.namesUp = false; break;
      case "winner": b.win = l.side === 0 || b.match === null ? null : { side: l.side, who: l.side === 1 ? b.match.first : b.match.second, category: this.categoryOf(b, null), method: methodOf(b, l.side), at: t, closed: false, confirmed: false }; break;
      case "winner-closed": if (b.win !== null) b.win.closed = true; break;
      case "points":
        if (zero(l.first) && zero(l.second) && !(zero(b.first) && zero(b.second))) cleared();
        b.first = l.first;
        b.second = l.second;
        break;
      case "clock":
        // The timer does not say golden score. It counts up after the time has run out; a timer that
        // was given no time counts up from the start.
        if (b.running && !l.rest && b.clock !== null && l.seconds === b.clock - 1) b.down = true;
        if (b.down && b.clock === 0 && l.seconds === 1 && !l.rest) b.golden = true;
        // When the rest is over the timer still shows a clock that is not the match's: the match is next.
        if (b.rest !== false && l.rest === false) b.namesUp = true;
        b.clock = l.seconds;
        b.rest = l.rest;
        break;
      case "running":
        b.running = l.on;
        if (l.on) b.namesUp = false;
        break;
      case "hold": b.hold.seconds = l.seconds; break;
      case "holding": b.hold = { seconds: b.hold.seconds, on: l.on, side: l.on ? l.side || b.hold.side : 0 }; break;
      case "other": break;
    }
  }

  private changes(t: number): Out[] {
    const s = this.state;
    const out: Out[] = [];
    const now = this.faultsNow(t);
    for (const [key] of Object.entries(s.faults))
      if (!now.has(key)) {
        delete s.faults[key];
        const [code, mat] = key.split(" ") as [Code, string];
        out.push({ t, k: "cured", code, mat: Number(mat) });
      }
    for (const [key, f] of now)
      if (s.faults[key] === undefined) {
        s.faults[key] = t;
        out.push({ t, k: "fault", ...f });
      }
    for (const mat of Object.keys(s.boards)) {
      const view = bare(this.view(Number(mat), t));
      if (s.shown[mat] === view) continue;
      s.shown[mat] = view;
      out.push({ t, k: "strip", mat: Number(mat), view });
    }
    return out;
  }

  /** The mats that JudoShiai uses, or that a timer has said it has. */
  get mats(): number[] {
    const used = Object.values(this.state.classes).map((c) => c.mat);
    const timers = Object.entries(this.state.boards).flatMap(([m, b]) => (b.address === null ? [] : [Number(m)]));
    return [...new Set([...used, ...timers])].filter((m) => m > 0).sort((a, b) => a - b);
  }

  private faultsNow(t: number): Map<string, { code: Code; mat: number }> {
    const s = this.state;
    const all = new Map<string, { code: Code; mat: number }>();
    const add = (code: Code, mat = 0) => all.set(`${code} ${String(mat)}`, { code, mat });
    for (const code of s.here) add(code);
    const waited = t - s.started >= GRACE_MS;
    const { link, address } = s.program;
    const heardMain = s.found.some((f) => f.program === "JudoShiai" && f.address === address);
    if (link === "none") {
      if (waited) add("JS-1");
      // An address that a person typed, where nothing has been heard: it is not there.
    } else if (link === "JS-2" || link === "JS-3" || link === "JS-6") {
      // It has answered before: most likely it has stopped. If it is still heard after a while, it lives
      // and something stops us.
      if (s.program.heard > 0) add(heardMain && t - s.program.since > SURELY_HEARD_MS ? link : "JS-6");
      else add(heardMain ? link : "JS-1");
    } else if (link !== "ok") add(link);
    // A mat given only when the timer was started is not in what it says to others.
    const followed = new Set(Object.values(s.boards).map((b) => b.address));
    if (s.found.some((f) => f.program === "JudoTimer" && f.mat === 0 && !followed.has(f.address))) add("TIMER-8");
    for (const mat of this.mats) {
      const b = s.boards[mat];
      const masters = new Set(s.found.filter((f) => f.program === "JudoTimer" && f.mat === mat).map((f) => f.address));
      if (masters.size > 1) add("TIMER-7", mat);
      if (this.shares(mat)) add("TIMER-3", mat);
      if (b === undefined || b.address === null) {
        if (waited) add(b !== undefined && b.heard > 0 ? "TIMER-6" : "TIMER-1", mat);
      } else if (b.link === "up") {
        if (b.running && t - b.heard > SILENT_MS) add("TIMER-6", mat);
      } else if (b.link !== "none") add(b.link, mat);
    }
    return all;
  }
  get faults(): Fault[] {
    return Object.entries(this.state.faults).map(([key, since]) => {
      const [code, mat] = key.split(" ") as [Code, string];
      return { code, mat: Number(mat), since };
    });
  }

  /** Two timers on one computer: only one of them can be followed, and it does not say which. */
  private shares(mat: number): boolean {
    const address = this.state.boards[mat]?.address;
    return address != null && this.state.found.some((f) => f.program === "JudoTimer" && f.mat !== mat && f.mat > 0 && f.address === address);
  }

  /** The match on the mat, by JudoShiai's own number. The timer says only the names. */
  matchOn(mat: number): Queued | null {
    const b = this.state.boards[mat];
    if (b?.match == null || blank(b.match.first) || blank(b.match.second)) return null;
    const m = b.match;
    return (this.state.queue[mat] ?? []).find((q) => sameName(m.first, q.first) && sameName(m.second, q.second)) ?? null;
  }

  /** Everyone it can be: the timer's text may be cut. */
  private known = (p: Named) => Object.values(this.state.athletes).filter((a) => sameName(p, a));
  private hidden = (p: Named, known: readonly Athlete[]) => this.hides.mayBe(p) || known.some((a) => this.hides.isHidden(a, this.state.info));
  /** The match the timer has loaded, and if a hidden person is in it. Null = none with two names. */
  loaded(mat: number): { match: string[]; hidden: boolean } | null {
    const m = this.state.boards[mat]?.match;
    if (m == null || blank(m.first) || blank(m.second)) return null;
    const who = [m.first, m.second];
    return { match: [m.category, ...who.flatMap((p) => [p.last, p.first])], hidden: who.some((p) => this.hidden(p, this.known(p))) };
  }

  /** Every category the match on the mat can be in. `cut`: no list has it, only the timer's own short text. */
  mayBeIn(mat: number): { names: string[]; cut: boolean } {
    const m = this.state.boards[mat]?.match;
    if (m == null) return { names: [], cut: true };
    const text = m.category.replace(/\uFFFD+$/, "");
    const fitting = (names: readonly string[]) => [...new Set(names)].filter((n) => n.startsWith(text));
    const queued = (this.state.queue[mat] ?? []).filter((q) => sameName(m.first, q.first) && sameName(m.second, q.second));
    for (const names of [queued.map((q) => q.category), [m.first, m.second].flatMap((p) => this.known(p)).map((a) => a.category), Object.values(this.state.classes).map((c) => c.name)]) {
      const fit = fitting(names);
      if (fit.length > 0) return { names: fit, cut: false };
    }
    return { names: [text], cut: true };
  }

  /** With one country the same flag would stand on every line. */
  get showsFlags(): boolean {
    if (this.flags !== "auto") return this.flags === "always";
    let first = "";
    for (const a of Object.values(this.state.athletes)) {
      const flag = flagOf(a.country);
      if (flag === "" || flag === first) continue;
      if (first !== "") return true;
      first = flag;
    }
    return false;
  }

  private side(p: Named, t: number): Side {
    const known = this.known(p);
    if (this.hidden(p, known) || (this.hides.careful && known.length === 0)) return { name: null, club: "", country: "", hidden: true };
    const year = this.state.info.year ?? new Date(t).getFullYear();
    const child = known.length === 0 || known.some((a) => isChild(a.born, year, this.childAge));
    const shown = shownName(known[0] ?? p, child, this.children);
    const name = `${shown.first} ${shown.last}`.trim();
    const country = known[0]?.country ?? p.country;
    const flag = this.showsFlags ? flagOf(country) : "";
    return { name: name === "" ? null : name, club: known[0]?.club ?? (p.cut ? "" : p.club), country, ...(flag === "" ? {} : { flag }) };
  }

  /** The timer has room for only the start of the category's name. */
  private categoryOf(b: Board, on: Queued | null): string {
    const m = b.match;
    if (on !== null || m === null) return on?.category ?? "";
    const athlete = Object.values(this.state.athletes).find((a) => sameName(m.first, a));
    return athlete?.category.startsWith(m.category) === true ? athlete.category : m.category;
  }

  view(mat: number, t: number): StripView {
    const b = this.state.boards[mat];
    if (b?.match == null || this.shares(mat)) return { phase: "none" };
    const m = b.match;
    const on = this.matchOn(mat);
    const category = this.categoryOf(b, on);
    const win = b.win;
    if (b.link === "up" && win !== null && t < win.at + WIN_MS && (!win.closed || win.confirmed)) {
      return { phase: "win", category: win.category, side: win.side, method: win.method, winner: this.side(win.who, t) };
    }
    if (blank(m.first) || blank(m.second)) return { phase: "none" };
    const sides = { category, first: this.side(m.first, t), second: this.side(m.second, t) };
    if (b.link !== "up" || (b.running && t - b.heard > SILENT_MS)) {
      // The match may be over by now: JudoShiai knows. Without it, not for ever.
      const over = this.state.program.link === "ok" ? on === null || on !== this.state.queue[mat]?.[0] : t - b.heard > LOST_MS;
      return b.namesUp || over ? { phase: "none" } : { phase: "lost", ...sides };
    }
    if (b.rest !== false) return { phase: "rest", ...sides, side: b.rest, clock: b.clock };
    if (b.namesUp) return { phase: "next", ...sides };
    return {
      phase: "live", ...sides, points: { first: b.first, second: b.second }, yuko: this.state.info.yuko,
      clock: b.clock, running: b.running, golden: b.golden, hold: b.hold.on ? { seconds: b.hold.seconds, side: b.hold.side } : null,
    };
  }

  /**
   * What to say on a mat that shows no match. JudoShiai's own list for the mat decides. It is empty
   * also while a match waits for a result from another mat, so "done" needs every drawn match too.
   * Null = there is a match, or it is not known.
   */
  idle(mat: number): Idle | null {
    const s = this.state;
    const queue = s.queue[mat];
    if (s.program.heard === 0 || queue === undefined || this.shares(mat)) return null;
    const matches = Object.values(s.matches).filter((m) => m.first !== NOBODY && m.second !== NOBODY);
    const fought = (m: Match) => m.firstPoints + m.secondPoints > 0;
    if (queue[0] !== undefined) {
      // The result comes some seconds after the match: the timer itself has said that it was won.
      const begun = s.boards[mat]?.win != null || matches.some((m) => fought(m) && s.classes[m.category]?.mat === mat);
      return begun ? null : { why: "soon", category: queue[0].category };
    }
    if (!matches.some(fought)) return { why: "soon", category: "" };
    const going = Object.entries(s.queue).flatMap(([m, q]) => (q.length > 0 ? [Number(m)] : [])).sort((a, b) => a - b);
    const left = Object.values(s.classes).some((c) => {
      const own = matches.filter((m) => m.category === c.index);
      // Not drawn yet.
      if (own.length === 0) return c.count > 1;
      // Best of three: after two wins JudoShiai itself puts nobody in the third.
      return !own.every(fought);
    });
    return going.length === 0 && !left ? { why: "done" } : { why: "now", going };
  }
}

function merge<T>(into: Record<string, T>, x: Changes<T>, key: (x: T) => string): void {
  for (const k of x.gone) delete into[k];
  for (const v of x.changed) into[key(v)] = v;
}

/** The view without any name: for the log, the report and the replay. */
export function bare(v: StripView): string {
  if (v.phase === "win") return `win ${String(v.side)} ${v.method}`;
  if (v.phase === "rest") return `rest ${String(v.side)} ${v.clock === null ? "-" : String(v.clock)}`;
  if (!("points" in v)) return v.phase;
  const p = (x: readonly number[]) => x.join("");
  return `live ${p(v.points.first)}-${p(v.points.second)} ${v.clock === null ? "-" : String(v.clock)}${v.running ? "+" : ""}${v.golden ? " golden" : ""}${v.hold === null ? "" : ` hold ${String(v.hold.seconds)}/${String(v.hold.side)}`}`;
}

export const causeOf = (f: { code: Code; mat: number }) => `${f.mat === 0 ? "" : `Mat ${String(f.mat)}: `}${FAULTS[f.code][0]}`;
