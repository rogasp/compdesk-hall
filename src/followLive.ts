// SPDX-License-Identifier: GPL-3.0-or-later
/**
 * The score on the mats, sent to CompDesk while it happens (S2.35). Only which match it is and how it
 * stands: never a name. Only the newest matters, so nothing waits and nothing is sent again.
 */
import { randomUUID } from "node:crypto";
import { call, CloudError } from "./cloud.ts";
import type { Follow, StripView } from "./follow.ts";
import type { Pairing } from "./store.ts";

const ROUND_MS = 250;
/** The clock alone: once a second is enough. */
const CLOCK_MS = 900;
/** With nothing new it still says that it lives. CompDesk takes the score away after 10 s of silence. */
const HEARTBEAT_MS = 4_000;
const AGAIN_MS = 2_000;
const REFUSED_MS = 60_000;

type On = { class: number; number: number };
type Live = Extract<StripView, { phase: "live" }>;
export type LiveMat = { mat: number } & On &
  (
    | { phase: "next" | "lost" }
    | { phase: "rest"; side: 1 | 2; clock: number | null }
    | { phase: "win"; winner: 1 | 2; method: string }
    | { phase: "live"; first: number[]; second: number[]; clock: number | null; running: boolean; golden: boolean; hold: Live["hold"] }
  );

/** What is on each mat. A match that is not found in JudoShiai's own list is left out, never guessed. */
export class MatsNow {
  /** The match last seen running on each mat: once it is won it leaves JudoShiai's list. */
  private readonly last = new Map<number, On>();
  read(core: Follow, t: number): LiveMat[] {
    const byName = new Map(Object.values(core.state.classes).map((c) => [c.name, c.index]));
    return core.mats.flatMap((mat): LiveMat[] => {
      const v = core.view(mat, t);
      if (v.phase === "none") return [];
      if (v.phase === "win") {
        const on = this.last.get(mat);
        return on === undefined ? [] : [{ mat, ...on, phase: "win", winner: v.side, method: v.method }];
      }
      const q = core.matchOn(mat);
      const index = q === null ? undefined : byName.get(q.category);
      if (q === null || index === undefined) {
        this.last.delete(mat);
        return [];
      }
      const on = { class: index, number: q.number };
      this.last.set(mat, on);
      if (v.phase === "rest") return [{ mat, ...on, phase: "rest", side: v.side, clock: v.clock }];
      if (v.phase !== "live") return [{ mat, ...on, phase: v.phase }];
      return [{ mat, ...on, phase: "live", first: v.points.first, second: v.points.second, clock: v.clock, running: v.running, golden: v.golden, hold: v.hold }];
    });
  }
}

/** The same but for what a clock does by itself. */
const still = (mats: readonly LiveMat[]) =>
  JSON.stringify(mats.map((m) => (m.phase === "live" ? { ...m, clock: m.clock === null, hold: m.hold?.side } : m.phase === "rest" ? { ...m, clock: m.clock === null } : m)));

export class LiveSender {
  private readonly pairing: () => Pairing | null;
  private readonly now: () => LiveMat[];
  private token = "";
  private run = randomUUID();
  private calls = 0;
  private last = { text: "", still: "", at: 0 };
  private wait = 0;
  private running = false;
  private readonly timer: NodeJS.Timeout;

  /** `pairing` is null as long as CompDesk does not take the competition itself. */
  constructor(pairing: () => Pairing | null, now: () => LiveMat[]) {
    this.pairing = pairing;
    this.now = now;
    this.timer = setInterval(() => void this.round(), ROUND_MS);
  }
  close(): void {
    clearInterval(this.timer);
  }

  private async round(): Promise<void> {
    const t = Date.now();
    if (this.running || t < this.wait) return;
    const p = this.pairing();
    if (p === null) return;
    this.running = true;
    try {
      if (p.token !== this.token) {
        this.token = p.token;
        this.run = randomUUID();
        this.calls = 0;
        this.last = { text: "", still: "", at: 0 };
      }
      const mats = this.now();
      const next = { text: JSON.stringify(mats), still: still(mats), at: t };
      const age = t - this.last.at;
      if (age < (next.text === this.last.text ? HEARTBEAT_MS : next.still === this.last.still ? CLOCK_MS : 0)) return;
      await call(p.cloud, p.token, "POST", "/device/followed/live", { run: this.run, call: ++this.calls, mats });
      this.last = next;
    } catch (e) {
      // The competition itself has its own sender, which tells the page what is wrong.
      const refused = e instanceof CloudError && e.status >= 400 && e.status < 500 && e.status !== 408 && e.status !== 429;
      this.wait = Date.now() + (refused ? REFUSED_MS : AGAIN_MS);
      this.last = { text: "", still: "", at: 0 };
    } finally {
      this.running = false;
    }
  }
}
