// SPDX-License-Identifier: GPL-3.0-or-later
/**
 * Sends the followed competition to CompDesk. Nothing waits in a queue: only the newest state
 * matters, so each call lists every class with a digest and the cloud says what it lacks. That is
 * also how the two find each other again after a night without internet or a restart.
 * Nothing here may disturb the listening: a fault here ends as a word on the status page.
 */
import { createHash, randomUUID } from "node:crypto";
import { call, CloudError } from "./cloud.ts";
import { CHILD_AGE, isChild, NOBODY, shownName, type Athlete, type Children, type Fault, type Klass, type Match, type Snapshot } from "./follow.ts";
import { LONGEST, type Event } from "./course.ts";
import { poolOrders, type Place } from "./places.ts";
import type { Pairing } from "./store.ts";
import { unpackScore } from "./wire.ts";

const ROUND_MS = 1_000;
/** With nothing new it still says that it lives, and which faults there are. */
const HEARTBEAT_MS = 15_000;
const AGAIN_MS = 5_000;
const ENDED_MS = 60_000;
const MAX_CLASSES = 50;
const MAX_BYTES = 1_000_000;

/** Under this age, or of unknown age, everything is deleted 12 months after the competition. */
const YOUNG_AGE = 18;

/** What the database behind CompDesk can keep, and no longer than it takes. */
const text = (x: string) => x.replaceAll("\0", "").toWellFormed().slice(0, 200).toWellFormed();
const winnerOf = (m: Match) => (m.firstPoints === m.secondPoints ? null : m.firstPoints > m.secondPoints ? 1 : 2);

export type Sent = { class: number; digest: string; content: unknown };
export type Reading = { classes: Sent[]; mats: { mat: number; next: { class: number; number: number }[] }[] };

/** Only when it does not matter what JudoShiai works with. */
function certain(s: Pick<Snapshot, "athletes" | "matches" | "info">, k: Klass): Place[] | null | undefined {
  const all = poolOrders(s.info, k, Object.values(s.matches).filter((m) => m.category === k.index), s.athletes);
  return all === undefined ? undefined : all?.length === 1 ? (all[0]?.places ?? null) : null;
}
/** Every class with its athletes and matches, the names of children already shortened. */
export function reading(s: Pick<Snapshot, "classes" | "athletes" | "matches" | "queue" | "info">, children: Children, year: number, childAge = CHILD_AGE, hidden: (a: Athlete) => boolean = () => false, pool: (k: Klass) => Place[] | null | undefined = (k) => certain(s, k), course: (m: Match) => { corrected: boolean; events: Event[] } | null = () => null): Reading {
  const matches = new Map<number, Match[]>();
  for (const m of Object.values(s.matches)) matches.set(m.category, [...(matches.get(m.category) ?? []), m]);
  const entered = new Map<string, number[]>();
  for (const a of Object.values(s.athletes)) entered.set(a.category, [...(entered.get(a.category) ?? []), a.index]);
  // An empty place is not the same as one that is not decided yet: a match with one is never fought.
  const known = (index: number) => (index === NOBODY || s.athletes[index] !== undefined ? index : null);
  const classes = Object.values(s.classes).sort((a, b) => a.index - b.index).map((c) => {
    const own = (matches.get(c.index) ?? []).sort((a, b) => a.number - b.number);
    const who = new Set([...(entered.get(c.name) ?? []), ...own.flatMap((m) => [m.first, m.second])]);
    const places = pool(c);
    const content = {
      class: c.index, name: text(c.name), mat: c.mat, group: c.group, system: c.system, table: c.table, count: c.count, childAge,
      athletes: [...who].sort((a, b) => a - b).flatMap((index) => {
        const a = s.athletes[index];
        if (a === undefined) return [];
        const child = isChild(a.born, year, childAge);
        // CompDesk never gets the year of birth, only this.
        const young = isChild(a.born, year, YOUNG_AGE);
        if (hidden(a)) return [{ id: a.index, first: "", last: "", club: "", country: "", child, young }];
        const { first, last } = shownName(a, child, children);
        return [{ id: a.index, first: text(first), last: text(last), club: text(a.club), country: text(a.country), child, young }];
      }),
      matches: own.map((m) => {
        const went = course(m);
        return {
        number: m.number, first: known(m.first), second: known(m.second),
        winner: winnerOf(m), points: Math.max(m.firstPoints, m.secondPoints),
        firstScore: unpackScore(m.firstScore), secondScore: unpackScore(m.secondScore),
        ...(winnerOf(m) !== null && (m.seconds ?? 0) > 0 && (m.seconds ?? 0) <= LONGEST ? { seconds: m.seconds } : {}),
        ...(went === null ? {} : { course: went }),
        };
      }),
      ...(places === undefined ? {} : { places }),
    };
    return { class: c.index, digest: createHash("sha256").update(JSON.stringify(content)).digest("hex").slice(0, 32), content };
  });
  const byName = new Map(Object.values(s.classes).map((c) => [c.name, c.index]));
  const mats = Object.entries(s.queue).map(([mat, queue]) => ({
    mat: Number(mat),
    next: queue.flatMap((q) => {
      const index = byName.get(q.category);
      return index === undefined ? [] : [{ class: index, number: q.number }];
    }).slice(0, 50),
  })).filter((m) => m.mat > 0).sort((a, b) => a.mat - b.mat);
  return { classes, mats };
}

export type FollowCloudState = "not-paired" | "starting" | "online" | "offline" | "ended" | "not-following";
/** What the organiser chose in CompDesk. Null = nothing yet. */
export type Chosen = { children: Children; childAge: number; stream: boolean; open: boolean; url: string | null; /** This computer closed it, so it may open it again without a sign-in. */ mayOpen?: boolean };
type Answer = { outcome: "saved" | "old"; missing: number[]; settings?: Chosen | null };
export type Now = { program: string; version: string; faults: Fault[] };

export class FollowCloud {
  state: FollowCloudState = "starting";
  /** When the cloud last had everything. */
  sent = 0;
  /** Classes the cloud could not read, by their digest: not tried again until they change. */
  readonly refused = new Map<number, string>();
  private readonly pairing: () => Pairing | null;
  private readonly now: () => Now;
  private readonly told: (state: FollowCloudState) => void;
  onChosen: (x: Chosen) => void = () => {};
  private latest: Reading | null = null;
  /** What the cloud has, as far as we know. Null = ask it. */
  private has: Map<number, string> | null = null;
  private run = randomUUID();
  private calls = 0;
  private last = { text: "", at: 0 };
  private wait = 0;
  private running = false;
  private closed = false;
  private readonly timer: NodeJS.Timeout;

  constructor(pairing: () => Pairing | null, now: () => Now, told: (state: FollowCloudState) => void) {
    this.pairing = pairing;
    this.now = now;
    this.told = told;
    this.timer = setInterval(() => void this.round(), ROUND_MS);
  }
  close(): void {
    this.closed = true;
    clearInterval(this.timer);
  }
  /**
   * The competition as JudoShiai has it now. Without any class no competition is open in it, and that
   * must not take the open one away from those who look at it.
   */
  read(x: Reading): void {
    if (x.classes.length > 0) this.latest = x;
  }
  /** Another pairing: nothing we know about the cloud holds any more. */
  paired(): void {
    this.has = null;
    this.run = randomUUID();
    this.calls = 0;
    this.last = { text: "", at: 0 };
    this.refused.clear();
    this.wait = 0;
    this.set("starting");
  }

  /** The cloud has exactly this reading, not only something of each class. */
  holds(x: Reading): boolean {
    return this.latest === x && x.classes.every((c) => this.has?.get(c.class) === c.digest || this.refused.has(c.class));
  }
  /** Another competition from now on. */
  forget(): void {
    this.latest = null;
  }
  /** The cloud has everything of the newest reading. */
  get whole(): boolean {
    return this.state === "online" && this.latest !== null && this.latest.classes.every((c) => this.has?.has(c.class) === true || this.refused.has(c.class));
  }

  private set(state: FollowCloudState): void {
    if (state === this.state || this.closed) return;
    this.state = state;
    this.told(state);
  }

  private async round(): Promise<void> {
    if (this.running || Date.now() < this.wait) return;
    this.running = true;
    const run = this.run;
    try {
      const p = this.pairing();
      if (p === null) this.set("not-paired");
      else {
        await this.send(p);
        if (run === this.run) this.set("online");
      }
    } catch (e) {
      if (run !== this.run) return;
      this.has = null;
      this.last.text = "";
      const status = e instanceof CloudError ? e.status : 0;
      this.wait = Date.now() + (status === 401 || status === 403 || status === 409 ? ENDED_MS : AGAIN_MS);
      this.set(status === 401 || status === 403 ? "ended" : status === 409 ? "not-following" : "offline");
    } finally {
      this.running = false;
    }
  }

  private async send(p: Pairing): Promise<void> {
    const at = this.latest;
    const { program, version, faults } = this.now();
    const head = {
      program: text(program).slice(0, 80), hall: { version, faults: faults.map(({ code, mat, since }) => ({ code, mat, since })) },
      mats: at?.mats ?? null, classes: at?.classes.map(({ class: c, digest }) => ({ class: c, digest })) ?? null,
    };
    const all = at?.classes ?? [];
    for (const [c, digest] of this.refused) if (all.find((x) => x.class === c)?.digest !== digest) this.refused.delete(c);
    const news = JSON.stringify(head);
    // Nothing new, and the cloud has it all.
    if (news === this.last.text && Date.now() - this.last.at < HEARTBEAT_MS) return;
    // The first call only lists: after a restart the cloud most likely has nearly all of it.
    let first = this.has === null;
    for (;;) {
      const has = this.has;
      const batch: Sent[] = [];
      let size = 0;
      for (const c of first || has === null ? [] : all) {
        if (has?.get(c.class) === c.digest || this.refused.has(c.class)) continue;
        const bytes = JSON.stringify(c.content).length;
        if (batch.length > 0 && (batch.length === MAX_CLASSES || size + bytes > MAX_BYTES)) break;
        batch.push(c);
        size += bytes;
      }
      if (batch.length === 0 && !first && this.last.text === news && Date.now() - this.last.at < HEARTBEAT_MS) break;
      const missing = await this.post(p, head, batch);
      first = false;
      this.last = { text: news, at: Date.now() };
      // Before the competition has been read, nothing is known of what the cloud has of it.
      if (at === null) break;
      this.has = new Map(all.filter((c) => !missing.has(c.class)).map((c) => [c.class, c.digest]));
      if (all.every((c) => this.has?.has(c.class) === true || this.refused.has(c.class))) break;
      // It did not take what it was sent: not again and again in the same second.
      if (batch.length > 0 && batch.every((c) => missing.has(c.class) && !this.refused.has(c.class))) throw new Error("not taken");
    }
    if (at !== null) this.sent = Date.now();
  }

  /** Answers which classes the cloud lacks. One it cannot read must not stop the others. */
  private async post(p: Pairing, head: object, batch: readonly Sent[]): Promise<Set<number>> {
    const once = (some: readonly Sent[]) =>
      call<Answer>(p.cloud, p.token, "POST", "/device/followed", { run: this.run, call: ++this.calls, ...head, changed: some.map(({ digest, content }) => ({ digest, content })) });
    try {
      const answer = await once(batch);
      // Not when another competition was chosen meanwhile.
      if (answer.settings != null && p === this.pairing()) this.onChosen(answer.settings);
      return new Set(answer.missing);
    } catch (e) {
      if (!(e instanceof CloudError) || (e.status !== 400 && e.status !== 413) || batch.length === 0) throw e;
      const [only] = batch;
      if (batch.length === 1 && only !== undefined) {
        this.refused.set(only.class, only.digest);
        return this.post(p, head, []);
      }
      const half = Math.ceil(batch.length / 2);
      await this.post(p, head, batch.slice(0, half));
      return this.post(p, head, batch.slice(half));
    }
  }
}
