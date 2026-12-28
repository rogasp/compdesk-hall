// SPDX-License-Identifier: GPL-3.0-or-later
/**
 * The places in a pool, as JudoShiai 4.3.1 to 4.4.2 gives them. This follows its judoshiai/matches.c
 * (fill_pool_struct, get_pool_winner) and write-results.c (pool_results), Copyright 2006-2026 Hannu
 * Jokinen, GPL version 3 or later, step by step: also where the order of the steps decides, because
 * the live page must say what JudoShiai says and nothing else.
 */
import type { Athlete, Info, Klass, Match } from "./follow.ts";

export type Place = { place: number; athlete: number };

const POOL = 1, DOUBLE_POOL_2 = 10, BEST_OF_3 = 11;
/** The settings a pool depends on, by their names in the competition. */
export const SETTINGS = [
  "KeepLosersPoints", "WinNeededForMedal", "TwoPoolBronzes", "three_matches_for_two", "SwitchGis", "Rules2017", "Rules2018", "UseConf2", "CatOpts",
  "Resolve3WayTiesByScoreType", "Resolve3WayTiesByTime", "Resolve3WayTiesByWeights",
  "IpponValue", "WazaariValue", "YukoValue", "HanteiValue", "IpponValue2", "WazaariValue2", "YukoValue2", "HanteiValue2",
] as const;
type Setting = (typeof SETTINGS)[number];
/** What a class can have its own value for, by JudoShiai's number for it. */
const OWN: Partial<Record<Setting, number>> = { WinNeededForMedal: 8, Rules2017: 13, Rules2018: 14, TwoPoolBronzes: 23, UseConf2: 32 };

/** Who meets whom, match by match. */
const MEET: Readonly<Record<number, readonly (readonly [number, number])[]>> = {
  2: [[1, 2]],
  3: [[1, 2], [1, 3], [2, 3]],
  4: [[1, 2], [3, 4], [1, 3], [2, 4], [1, 4], [2, 3]],
  5: [[4, 5], [1, 2], [3, 4], [1, 5], [2, 3], [1, 4], [3, 5], [2, 4], [1, 3], [2, 5]],
  6: [[1, 2], [3, 5], [2, 4], [1, 6], [4, 5], [2, 3], [4, 6], [2, 5], [3, 4], [1, 5], [3, 6], [1, 4], [5, 6], [1, 3], [2, 6]],
  7: [[1, 2], [3, 5], [2, 4], [1, 6], [3, 7], [4, 5], [2, 3], [4, 6], [1, 7], [2, 5], [6, 7], [3, 4], [1, 5], [3, 6], [2, 7], [1, 4], [5, 6], [4, 7], [2, 6], [1, 3], [5, 7]],
};
const BEFORE_LAST_POOL: Readonly<Record<number, number>> = { 6: 6, 7: 9, 8: 12, 9: 16, 10: 20, 11: 25, 12: 30 };
const SEATS = 20;

const whole = (x: string) => Number.parseInt(x, 10) || 0;
/**
 * In a new competition JudoShiai works with other values than those it writes in the file, until the
 * competition is opened again or its settings are saved. Nothing outside tells which it does.
 */
const NEW: readonly { file: Partial<Record<Setting, string>>; works: Partial<Record<Setting, number>> }[] = [
  { file: { Rules2018: "0" }, works: { Rules2018: 1 } },
  { file: { KeepLosersPoints: "1" }, works: { KeepLosersPoints: 0 } },
  { file: { IpponValue: "200", WazaariValue: "20", YukoValue: "2", HanteiValue: "0" }, works: { IpponValue: 20, WazaariValue: 2, YukoValue: 0 } },
  { file: { IpponValue2: "200", WazaariValue2: "20", YukoValue2: "2", HanteiValue2: "0" }, works: { IpponValue2: 20, WazaariValue2: 2, YukoValue2: 0 } },
];
type Works = Partial<Record<Setting, number>>;
/** Every way it may be working, the file's own first. */
function ways(info: Info): Works[] {
  let all: Works[] = [{}];
  for (const n of NEW)
    if (Object.entries(n.file).every(([k, v]) => info.settings?.[k] === v)) all = [...all, ...all.map((w) => ({ ...w, ...n.works }))];
  return all;
}

/** A setting as this class has it. Null: the competition does not say. */
function setting(info: Info, k: Klass, name: Setting, works: Works): number | null {
  const own = OWN[name];
  if (own !== undefined) {
    const list = (info.settings?.["CatOpts"] ?? "").split(";").slice(0, 4).map(whole);
    const at = list.findIndex((x) => x >> 2 === own);
    const x = list[at] ?? 0;
    if (at >= 0 && ((k.own ?? 0) & (1 << (2 + at))) !== 0 && (x & 3) !== 0) return (x & 1) !== 0 ? 1 : 0;
  }
  const other = works[name];
  if (other !== undefined) return other;
  const value = info.settings?.[name];
  return value === undefined ? null : whole(value);
}

/** `shown`: what JudoShiai's sheet says of each seat, first seat first; also of those who get no place. */
export type Order = { places: Place[]; shown: number[] };
/** Undefined: not decided in a pool. Null: we cannot tell. More than one: it depends on what JudoShiai works with. */
export function poolOrders(info: Info, k: Klass, own: readonly Match[], athletes: Readonly<Record<string, Athlete>>): Order[] | null | undefined {
  const all = new Map<string, Order>();
  for (const works of ways(info)) {
    const x = order(info, k, own, athletes, works);
    if (x === null || x === undefined) return x;
    const key = JSON.stringify(x.places);
    if (!all.has(key)) all.set(key, x);
  }
  return [...all.values()];
}
const NONE: Order = { places: [], shown: [] };
function order(info: Info, k: Klass, own: readonly Match[], athletes: Readonly<Record<string, Athlete>>, works: Works): Order | null | undefined {
  if (k.system !== POOL && k.system !== DOUBLE_POOL_2 && k.system !== BEST_OF_3) return undefined;
  if (k.team !== false || SETTINGS.some((s) => s !== "CatOpts" && info.settings?.[s] === undefined)) return null;
  const on = (name: Setting) => setting(info, k, name, works) ?? 0;

  const last = k.system === DOUBLE_POOL_2;
  const count = last ? 4 : k.count;
  const best = !last && count === 2 && (k.system === BEST_OF_3 || on("three_matches_for_two") !== 0);
  const swap = on("SwitchGis") !== 0;
  const meet = best ? ([[1, 2], swap ? [2, 1] : [1, 2], [1, 2]] as const) : MEET[count];
  const before = last ? BEFORE_LAST_POOL[k.count] : 0;
  if (meet === undefined || before === undefined) return null;
  const byNumber = new Map(own.map((m) => [m.number, m]));
  const played = meet.map((_, i) => byNumber.get(before + i + 1));

  const seat: (Athlete | undefined)[] = [];
  meet.forEach(([a, b], i) => {
    seat[a] ??= athletes[String(played[i]?.first ?? 0)];
    seat[b] ??= athletes[String(played[i]?.second ?? 0)];
  });
  for (let i = 1; i <= count; i++) if (seat[i] === undefined) return NONE;
  const yes = (i: number) => i <= count;

  // Somebody shut out: their matches count only when all of them have been fought.
  const fought: boolean[] = [];
  const ignore = new Set<number>();
  for (let i = 1; i <= count; i++) {
    if (seat[i]?.out !== true) continue;
    const mine = meet.flatMap((m, n) => (m[0] === i || m[1] === i ? [n] : []));
    fought[i] = mine.every((n) => (played[n]?.firstPoints ?? 0) !== 0 || (played[n]?.secondPoints ?? 0) !== 0);
    if (!fought[i]) for (const n of mine) ignore.add(n);
  }

  const second = on("UseConf2") !== 0 ? "2" : "";
  const noYuko = on("Rules2017") !== 0 || on("Rules2018") !== 0;
  const worth = (p: number) =>
    p === 10 ? on(`IpponValue${second}`) : p === 7 ? on(`WazaariValue${second}`) : p === 5 ? (noYuko ? 0 : on(`YukoValue${second}`)) : p === 2 ? 2 : p === 1 ? on(`HanteiValue${second}`) : 0;
  const scored = (points: number, score: number) => points !== 0 ? points : (score & 0xf0000) !== 0 ? 10 : (score & 0xf000) !== 0 ? 7 : (score & 0xf00) !== 0 ? 5 : (score & 0xf0) !== 0 ? 3 : 0;
  const keep = on("KeepLosersPoints") !== 0;

  const wins = new Array<number>(SEATS + 1).fill(0), pts = [...wins], tim = [...wins];
  const beat = Array.from(wins, () => new Array<boolean>(SEATS + 1).fill(false));
  const won = (i: number, side: number) => beat[i]?.[side] === true;
  const add = (to: number[], i: number, x: number) => (to[i] = (to[i] ?? 0) + x);
  let finished = true;
  meet.forEach(([a, b], n) => {
    if (ignore.has(n)) return;
    const m = played[n];
    const [p, q] = [m?.firstPoints ?? 0, m?.secondPoints ?? 0];
    if (m === undefined || (p === 0 && q === 0)) { finished = false; return; }
    if (p === q) return;
    const [w, l] = p > q ? [a, b] : [b, a];
    add(wins, w, 1);
    add(tim, w, m.seconds ?? 0);
    if (keep) {
      add(pts, a, worth(scored(p, m.firstScore)));
      add(pts, b, worth(scored(q, m.secondScore)));
    } else add(pts, w, worth(Math.max(p, q)));
    const [x, y] = [beat[w], beat[l]];
    if (x !== undefined && y !== undefined) { x[l] = true; y[w] = false; }
  });
  if (best) {
    const side = (m: Match | undefined) => (m === undefined || m.firstPoints === m.secondPoints ? 0 : m.firstPoints > m.secondPoints ? 1 : 2);
    const [x, y] = [side(played[0]), side(played[1])];
    if (x !== 0 && y !== 0 && (swap ? x !== y : x === y)) finished = true;
  }
  if (!finished) return NONE;

  const c = Array.from({ length: SEATS + 1 }, (_, i) => i);
  const at = (i: number) => c[i] ?? 0;
  const of = (x: readonly number[]) => (i: number) => x[at(i)] ?? 0;
  const change = (i: number, j: number) => { [c[i], c[j]] = [at(j), at(i)]; };
  const W = of(wins), P = of(pts), T = of(tim);
  for (let i = 1; i < SEATS; i++) for (let j = i + 1; j <= SEATS; j++) {
    const can = yes(at(j));
    if (
      (yes(at(i)) && can && seat[at(i)]?.out === true && fought[at(i)] !== true) ||
      (can && (!yes(at(i)) || W(i) < W(j) || (W(i) === W(j) && (P(i) % 1000 < P(j) % 1000 || (P(i) % 1000 === P(j) % 1000 && won(at(j), at(i)))))))
    ) change(i, j);
  }

  /** Three in a ring. `better`: which of two comes first by this value. True: parted. */
  const parted = (i: number, value: (i: number) => number, better: (a: number, b: number) => boolean) => {
    if (better(value(i + 1), value(i))) change(i, i + 1);
    if (better(value(i + 2), value(i))) change(i, i + 2);
    if (better(value(i + 2), value(i + 1))) change(i + 1, i + 2);
    if (value(i) === value(i + 1) && won(at(i + 1), at(i))) change(i, i + 1);
    if (value(i + 1) === value(i + 2) && won(at(i + 2), at(i + 1))) change(i + 1, i + 2);
    return value(i) !== value(i + 1) || value(i + 1) !== value(i + 2);
  };
  const counts = (i: number) => seat[at(i)]?.out !== true || fought[at(i)] === true;
  const more = (a: number, b: number) => a > b, less = (a: number, b: number) => a < b;
  const heavy = (i: number) => seat[at(i)]?.weight ?? 0;
  for (let i = 1; i < count - 1; i++) {
    const ring = W(i) === W(i + 1) && W(i + 1) === W(i + 2) && won(at(i), at(i + 1)) === won(at(i + 1), at(i + 2)) && won(at(i + 1), at(i + 2)) === won(at(i + 2), at(i));
    if (!ring || !counts(i) || !counts(i + 1) || !counts(i + 2)) continue;
    if (on("Resolve3WayTiesByScoreType") !== 0 && parted(i, P, more)) continue;
    if (on("Resolve3WayTiesByTime") !== 0 && parted(i, T, less)) continue;
    if (on("Resolve3WayTiesByWeights") !== 0 && parted(i, heavy, less)) continue;
    break;
  }

  const places: Place[] = [];
  for (let i = 1; i <= count; i++) {
    const a = seat[at(i)];
    if (a === undefined || a.out === true) continue;
    if (i <= 4 && on("TwoPoolBronzes") !== 0) places.push({ place: i === 4 ? 3 : i, athlete: a.index });
    else if (on("WinNeededForMedal") === 0 || W(i) !== 0) places.push({ place: i, athlete: a.index });
  }
  const shown: number[] = [];
  for (let i = 1; i <= count; i++) shown[at(i) - 1] = i === 4 && on("TwoPoolBronzes") !== 0 ? 3 : i;
  return { places, shown };
}
