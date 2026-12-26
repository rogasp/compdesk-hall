// SPDX-License-Identifier: GPL-3.0-or-later
/**
 * What each mat fights next and what came of it, from the packages and the results on disk. No
 * network here. The winner is worked out by CompDesk's own open code under the package's rules,
 * the same as the cloud does, so the next match is right also without the internet.
 */
import { randomUUID } from "node:crypto";
import { checkMatPackage, MAT_PACKAGE_FORMAT, queueState, type QueueItem } from "@compdesk/mat-package";
import { resolvePackage, type PackageRef } from "@compdesk/rules";
import { judgeReported, lookupJudoPackage, parseJudoRules, type JudoRules, type ReportedScore } from "@compdesk/sport-judo";
import type { Answer, Me, Result, Slot, Store, StoredPackage, Verdict } from "./store.ts";

/** `last` alone is a person with one name, or a package from before the names were kept in two fields. */
export type Person = { name: string; first: string; last: string; club: string };
export type Bout = { matchId: string; category: string; white: Person; blue: Person; rules: JudoRules };
/** What a timer is given: the match, our number for it, and the one after. */
export type Serving = { slot: number; bout: Bout; next: MatView["next"] };
export type MatView = {
  mat: number;
  /** Why nothing is served, or null. */
  stop: "mode-off" | "no-schedule" | "unknown-rules" | null;
  current: Bout | null;
  next: { category: string; white: Person; blue: Person } | null;
  done: number;
  total: number;
  /** Results that did not give a winner: the match is out of the queue until a person has decided. */
  undecided: Result[];
};

export function rulesOf(ref: PackageRef): JudoRules | null {
  const pkg = lookupJudoPackage(ref.id, ref.version);
  if (pkg === undefined || pkg.checksum !== ref.checksum) return null;
  const r = resolvePackage(pkg, lookupJudoPackage, parseJudoRules);
  return r.ok ? r.value.values : null;
}

/** One text per score, to know a result that is sent again. */
const same = (a: ReportedScore, b: ReportedScore) => JSON.stringify(a) === JSON.stringify(b);

export class Hall {
  private readonly store: Store;
  private readonly packages = new Map<number, StoredPackage>();
  private readonly slots = new Map<number, Slot>();
  private readonly results: Result[] = [];
  private readonly answers = new Map<string, Answer>();
  /** The match a mat was last given. It stays until it has a result or leaves the queue. */
  private readonly current = new Map<number, number>();
  me: Me | null;

  constructor(store: Store) {
    this.store = store;
    this.me = store.me;
    for (const x of store.lines) {
      if (x.k === "slot") {
        this.slots.set(x.slot, x);
        this.current.set(x.mat, x.slot);
      } else if (x.k === "result") this.results.push(x);
      else if (x.k === "answer") this.answers.set(x.id, x);
    }
    for (let mat = 1; mat <= (this.me?.matCount ?? 0); mat++) {
      const p = store.package(mat);
      if (p !== null) this.packages.set(mat, p);
    }
  }

  setMe(me: Me): void {
    if (JSON.stringify(me) === JSON.stringify(this.me)) return;
    this.store.me = me;
    this.me = me;
    for (let mat = 1; mat <= me.matCount; mat++) {
      const p = this.packages.has(mat) ? null : this.store.package(mat);
      if (p !== null) this.packages.set(mat, p);
    }
  }

  /** Takes a mat's package after checking it. A bad one never replaces a good one. */
  setPackage(mat: number, p: StoredPackage): string | null {
    if (p.package !== null) {
      if (p.package.format !== MAT_PACKAGE_FORMAT) return `format ${String(p.package.format)}`;
      const checked = checkMatPackage(p.package);
      if (!checked.ok) return checked.error.map((e) => `${e.code} ${e.detail}`).join(", ");
    }
    const had = this.packages.get(mat);
    if (had?.digest === p.digest && had.savedAt === p.savedAt) return null;
    this.store.setPackage(mat, p);
    this.packages.set(mat, p);
    return null;
  }

  get mats(): number[] {
    return this.me?.judoshiaiMats ?? [];
  }

  /** Where the mat stands. Changes nothing. */
  view(mat: number): MatView {
    return this.look(mat).view;
  }

  /** The match for the mat's timer now, or null when none is ready. From here on the mat keeps it. */
  serve(mat: number): Serving | null {
    const { view, slot: s } = this.look(mat);
    if (view.current === null || s === null) return null;
    let slot = [...this.slots.values()].find((x) => x.mat === mat && x.matchId === s.matchId && x.white === s.white && x.blue === s.blue);
    if (slot === undefined) {
      slot = { k: "slot", slot: this.slots.size + 1, mat, ...s };
      // On disk before a timer hears of it: a result must find its match also after a restart.
      this.store.append(slot);
      this.slots.set(slot.slot, slot);
    }
    this.current.set(mat, slot.slot);
    return { slot: slot.slot, bout: view.current, next: view.next };
  }

  private look(mat: number): { view: MatView; slot: Omit<Slot, "k" | "slot" | "mat"> | null } {
    const only = (view: MatView) => ({ view, slot: null });
    const out: MatView = { mat, stop: null, current: null, next: null, done: 0, total: 0, undecided: [] };
    if (!this.mats.includes(mat)) return only({ ...out, stop: "mode-off" });
    const stored = this.packages.get(mat);
    if (stored === undefined) return only({ ...out, stop: "no-schedule" });
    const pkg = stored.package;
    if (pkg === null) return only(out);
    // The first result of a match stands, as in the cloud (ADR-0029). One without a winner leaves
    // the match open for a later one that has.
    const won = new Map<string, { winner: "white" | "blue" }>();
    for (const r of this.results) if (r.verdict.ok && !won.has(r.matchId)) won.set(r.matchId, { winner: r.verdict.winner });
    const ids = new Set(pkg.matches.map((m) => m.id));
    out.undecided = this.results.filter((r) => !r.verdict.ok && ids.has(r.matchId) && !won.has(r.matchId));
    const waiting = new Set(out.undecided.map((r) => r.matchId));
    const { items } = queueState(pkg, won);
    out.total = items.filter((i) => i.status !== "bye").length;
    out.done = items.filter((i) => i.status === "done").length;
    const ready = items.filter((i) => i.status === "ready" && !waiting.has(i.match.id));

    const athletes = new Map(pkg.athletes.map((a) => [a.id, a]));
    const idOf = (i: QueueItem, side: "white" | "blue") => ("athlete" in i[side] ? i[side].athlete : "");
    const person = (i: QueueItem, side: "white" | "blue"): Person => {
      const a = athletes.get(idOf(i, side));
      const name = a?.name ?? "";
      const both = a?.firstName !== undefined && a.lastName !== undefined;
      return { name, first: both ? a.firstName ?? "" : "", last: both ? a.lastName ?? "" : name, club: a?.club ?? "" };
    };
    const category = (i: QueueItem) => pkg.categories.find((c) => c.id === i.match.category);
    const held = this.slots.get(this.current.get(mat) ?? 0);
    const fits = (i: QueueItem, s: Slot) =>
      i.match.id === s.matchId && idOf(i, "white") === s.white && idOf(i, "blue") === s.blue;
    // A changed order never takes away the match that may be on the mat now: the timer would
    // throw away its score.
    const at = Math.max(0, ready.findIndex((i) => held !== undefined && fits(i, held)));
    const now = ready[at];
    if (now === undefined) return only(out);
    const c = category(now);
    // A match already given to a timer keeps the rules it was given, and is judged by them: a new
    // match time holds from the next match on.
    const given = [...this.slots.values()].find((x) => x.mat === mat && fits(now, x));
    const ref = given?.rules ?? c?.rules;
    const rules = ref === undefined ? null : rulesOf(ref);
    if (c === undefined || ref === undefined || rules === null) return only({ ...out, stop: "unknown-rules" });
    const after = ready.filter((i) => i !== now)[0];
    if (after !== undefined)
      out.next = { category: category(after)?.name ?? "", white: person(after, "white"), blue: person(after, "blue") };
    out.current = { matchId: now.match.id, category: c.name, white: person(now, "white"), blue: person(now, "blue"), rules };
    return {
      view: out,
      slot: { matchId: now.match.id, digest: given?.digest ?? stored.digest, rules: ref, white: idOf(now, "white"), blue: idOf(now, "blue") },
    };
  }

  /** Saves a result. When this returns it is on disk, and the receipt may be given. */
  take(slotNo: number, program: string, score: ReportedScore, now = Date.now()): "saved" | "again" | "unknown" {
    const slot = this.slots.get(slotNo);
    if (slot === undefined) return "unknown";
    if (this.results.some((r) => r.slot === slotNo && same(r.score, score))) return "again";
    const rules = rulesOf(slot.rules);
    let verdict: Verdict = { ok: false, error: "rules-unknown" };
    if (rules !== null) {
      const j = judgeReported(score, rules);
      verdict = !j.ok ? j : j.winner === null ? { ok: false, error: "no-winner" } : { ok: true, winner: j.winner, method: j.method };
    }
    const result: Result = {
      k: "result",
      id: randomUUID(),
      slot: slotNo,
      mat: slot.mat,
      matchId: slot.matchId,
      digest: slot.digest,
      at: now,
      program,
      score,
      verdict,
    };
    this.store.append(result);
    this.results.push(result);
    return "saved";
  }
  stray(from: string, values: Record<string, number | string>, now = Date.now()): void {
    const text = JSON.stringify(values);
    if (this.strays.some((x) => JSON.stringify(x.values) === text)) return;
    this.store.append({ k: "stray", at: now, from, values });
  }
  get strays() {
    return this.store.lines.filter((x) => x.k === "stray");
  }

  /** What the cloud has not answered, oldest first. */
  get unsent(): Result[] {
    return this.results.filter((r) => !this.answers.has(r.id));
  }
  answer(a: Answer): void {
    this.store.append(a);
    this.answers.set(a.id, a);
  }
  /** Results the cloud did not take, for a person to look at. */
  get turnedAway(): { result: Result; answer: Answer }[] {
    return this.results.flatMap((result) => {
      const answer = this.answers.get(result.id);
      return answer !== undefined && (answer.outcome === "refused" || answer.outcome === "conflict") ? [{ result, answer }] : [];
    });
  }
  get taken(): number {
    return this.results.length;
  }
}
