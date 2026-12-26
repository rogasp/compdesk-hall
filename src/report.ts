// SPDX-License-Identifier: GPL-3.0-or-later
/**
 * The error report (R7.13): the log, the status and the last ten minutes of what came in, enough to
 * play it again. Names, clubs and categories are replaced before anything is written, each by the
 * same made-up one everywhere. Every field is copied by name: one that is not listed here is left out.
 */
import type { Children, Info, Input, Out, Queued, Snapshot } from "./follow.ts";
import { CHILD_AGE, sameName } from "./follow.ts";
import type { Line } from "./log.ts";
import type { Label, Named } from "./wire.ts";

export const REPORT_FORMAT = "compdesk-hall-report/1";
const KEEP_MS = 10 * 60_000;
const SNAPSHOT_MS = 60_000;
const MAX_SIZE = 20 * 1024 * 1024;

export type Report = {
  format: typeof REPORT_FORMAT;
  made: string;
  program: { version: string; node: string; system: string };
  children: Children;
  snapshot: Snapshot;
  inputs: Input[];
  /** What the program made of it then. A replay must come to the same. */
  trail: Out[];
  log: Line[];
};

/** Remembers the last ten minutes. */
export class Recorder {
  private snapshots: { t: number; state: Snapshot }[] = [];
  private inputs: { x: Input; size: number }[] = [];
  private trail: Out[] = [];
  private size = 0;

  /** Before the input is taken. */
  before(x: Input, state: Snapshot): void {
    const last = this.snapshots.at(-1);
    if (last !== undefined && x.t - last.t < SNAPSHOT_MS && this.size < MAX_SIZE) return;
    this.snapshots.push({ t: x.t, state: structuredClone(state) });
    // The newest snapshot that is old enough is where the report starts.
    while (this.snapshots.length > 1 && (x.t - (this.snapshots[1]?.t ?? x.t) >= KEEP_MS || this.size >= MAX_SIZE)) {
      this.snapshots.shift();
      const from = this.snapshots[0]?.t ?? x.t;
      while (this.inputs[0] !== undefined && this.inputs[0].x.t < from) this.size -= this.inputs.shift()?.size ?? 0;
      while (this.trail[0] !== undefined && this.trail[0].t < from) this.trail.shift();
    }
  }
  after(x: Input, out: readonly Out[]): void {
    // The clock's ticks matter only when they changed something.
    if (x.k === "tick" && out.length === 0) return;
    const size = x.k === "label" ? 200 : JSON.stringify(x).length;
    this.inputs.push({ x, size });
    this.size += size;
    this.trail.push(...out);
  }

  report(now: number, version: string, children: Children, log: readonly Line[], empty: Snapshot): Report {
    const from = new Date(now - 24 * 3_600_000).toISOString();
    const hide = new Hide(this.snapshots[0]?.state ?? empty, this.inputs.map((i) => i.x), now);
    return {
      format: REPORT_FORMAT,
      made: new Date(now).toISOString(),
      program: { version, node: process.versions.node, system: `${process.platform} ${process.arch}` },
      children,
      snapshot: hide.state(this.snapshots[0]?.state ?? empty),
      inputs: this.inputs.map((i) => hide.input(i.x)),
      trail: this.trail,
      log: log.filter((l) => l.t >= from),
    };
  }
}

/** Without the competition's own name. */
const nameless = ({ year, mats, yuko }: Info): Info => ({ year, mats, yuko });

type Person = { last: string; first: string; club: string };

class Hide {
  private readonly clubs = new Map<string, string>();
  private readonly classes = new Map<string, string>();
  private readonly people: { real: Person; made: Person }[] = [];
  private readonly byName = new Map<string, Person>();
  private readonly unknown = new Map<string, Person>();
  private readonly year: number;

  constructor(state: Snapshot, inputs: readonly Input[], now: number) {
    const infos = inputs.flatMap((x) => (x.k === "info" && x.info.year !== null ? [x.info.year] : []));
    this.year = infos.at(-1) ?? state.info.year ?? new Date(now).getFullYear();
    // The longest names first, so that a cut one finds the whole one.
    const athletes = [...Object.values(state.athletes), ...inputs.flatMap((x) => (x.k === "athletes" ? x.changed : []))];
    for (const c of [...Object.values(state.classes), ...inputs.flatMap((x) => (x.k === "classes" ? x.changed : []))]) this.category(c.name);
    for (const a of athletes) this.person(a);
  }

  private club = (x: string): string => (x === "" ? "" : made(this.clubs, x, () => `Club ${String(this.clubs.size + 1)}`));
  /** Short enough to be whole also in a timer. */
  private category(x: string): string {
    if (x === "" || x === "?") return x;
    const whole = this.classes.get(x) ?? [...this.classes].find(([real]) => real.startsWith(x))?.[1];
    return whole ?? made(this.classes, x, () => `C${String(this.classes.size + 1)}`);
  }
  private person(p: Person): Person {
    const key = `${p.last}\t${p.first}`;
    let m = this.byName.get(key);
    if (m === undefined) {
      const n = String(this.byName.size + 1);
      m = { last: p.last === "" ? "" : `Last${n}`, first: p.first === "" ? "" : `First${n}`, club: this.club(p.club) };
      this.byName.set(key, m);
      this.people.push({ real: p, made: m });
    }
    return m;
  }
  private named(p: Named): Named {
    if (p.last === "" && p.first === "") return { last: "", first: "", country: "", club: "", cut: false };
    const known = this.people.find((x) => sameName(p, x.real))?.made
      ?? made(this.unknown, `${p.last}\t${p.first}`, () => ({ last: `Other${String(this.unknown.size + 1)}`, first: p.first === "" ? "" : "X", club: "" }));
    return { ...known, country: "", cut: false };
  }
  private athlete = (a: Snapshot["athletes"][string]) => ({
    ...this.person(a), club: this.club(a.club), index: a.index, country: "", category: this.category(a.category),
    // Only if the athlete is a child, or not known.
    born: a.born < 1900 ? 0 : this.year - a.born < (CHILD_AGE + 1) ? this.year - (CHILD_AGE + 1) + 5 : this.year - (CHILD_AGE + 1) - 5,
  });
  private klass = (c: Snapshot["classes"][string]) => ({ index: c.index, name: this.category(c.name), mat: c.mat, group: c.group, system: c.system, count: c.count, table: c.table });
  private queue = (q: readonly Queued[]): Queued[] => q.map((m) => ({ category: this.category(m.category), number: m.number, first: this.named(m.first), second: this.named(m.second) }));
  private label(l: Label): Label {
    return l.is === "match" ? { is: "match", category: this.category(l.category), first: this.named(l.first), second: this.named(l.second) } : l;
  }

  input(x: Input): Input {
    switch (x.k) {
      case "classes": return { t: x.t, k: x.k, changed: x.changed.map(this.klass), gone: x.gone };
      case "athletes": return { t: x.t, k: x.k, changed: x.changed.map(this.athlete), gone: x.gone };
      case "queue": return { t: x.t, k: x.k, mat: x.mat, queue: this.queue(x.queue) };
      case "label": return { t: x.t, k: x.k, mat: x.mat, label: this.label(x.label) };
      // Numbers, codes and addresses only.
      case "info": return { ...x, info: nameless(x.info) };
      case "matches": case "program": case "found": case "address": case "timer": case "here": case "tick": return x;
    }
  }
  state(s: Snapshot): Snapshot {
    const each = <T, U>(o: Record<string, T>, f: (x: T) => U) => Object.fromEntries(Object.entries(o).map(([k, v]) => [k, f(v)]));
    return {
      started: s.started, program: s.program, found: s.found, info: nameless(s.info), here: s.here, faults: s.faults, shown: s.shown, matches: s.matches,
      classes: each(s.classes, this.klass),
      athletes: each(s.athletes, this.athlete),
      queue: each(s.queue, this.queue),
      boards: each(s.boards, (b) => ({
        ...b,
        match: b.match === null ? null : { category: this.category(b.match.category), first: this.named(b.match.first), second: this.named(b.match.second) },
        win: b.win === null ? null : { ...b.win, who: this.named(b.win.who), category: this.category(b.win.category) },
      })),
    };
  }
}
function made<T>(map: Map<string, T>, key: string, make: () => T): T {
  const had = map.get(key);
  if (had !== undefined) return had;
  const x = make();
  map.set(key, x);
  return x;
}
