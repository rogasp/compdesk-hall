// SPDX-License-Identifier: GPL-3.0-or-later
// The jobs for queue.mjs: node plan.mjs learn|proof > jobs.json
import { BRACKET_WISHES as W, POOL_WISHES } from "./wishes.mjs";
const pools = Object.entries({ ...POOL_WISHES, 18: [2, 2] }).flatMap(([w, [a, b]]) => Array.from({ length: b - a + 1 }, (_, i) => [a + i, Number(w)]));
const jobs = [];
if (process.argv[2] === "learn") {
  // Full brackets. A slot that follows the winner of a later match needs many plays before only one
  // explanation is left; learn.mjs says which are open, and then more seeds are played.
  for (let s = 1; s <= 4; s++) jobs.push({ name: `learn-8-${s}`, seed: 80 + s, list: W.flatMap((w) => [[8, w], [8, w], [8, w]]) });
  for (let s = 1; s <= 6; s++) jobs.push({ name: `learn-16-${s}`, seed: 160 + s, list: W.flatMap((w) => [[16, w], [16, w]]) });
  for (let s = 1; s <= 11; s++) for (let i = 0; i < W.length; i += 9) {
    jobs.push({ name: `learn-32-${s}-${i}`, seed: 320 + s * 20 + i, list: W.slice(i, i + 9).map((w) => [32, w]) });
    jobs.push({ name: `learn-64-${s}-${i}`, seed: 640 + s * 20 + i, list: W.slice(i, i + 9).map((w) => [64, w]) });
  }
  for (let s = 1; s <= 6; s++) {
    jobs.push({ name: `pool-${s}`, seed: 900 + s, list: pools });
    // Only yuko in every other one: many alike.
    jobs.push({ name: `tie-${s}`, seed: 7000 + s, ways: s % 2 ? "yuko" : undefined, list: [3, 4, 5, 6, 7].flatMap((c) => Array.from({ length: 11 }, () => [c, 1])) });
    jobs.push({ name: `best3-${s}`, seed: 7100 + s, list: Array.from({ length: 20 }, () => [2, 18]) });
  }
  // The same kinds of category with one of the competition's settings changed.
  const list = [3, 4, 5, 6, 7].flatMap((c) => Array.from({ length: 5 }, () => [c, 1]));
  for (const c of [6, 8, 10]) for (const w of [2, 15, 21]) list.push([c, w]);
  for (const c of [8, 12, 13]) list.push([c, 9]);
  for (let i = 0; i < 4; i++) list.push([2, 18]);
  for (const w of [3, 5, 8, 13, 14, 16]) for (const c of [2, 3, 5]) list.push([c, w]);
  const settings = { base: {}, medal: { WinNeededForMedal: 0 }, golden1: { GoldenScoreWinGives1Point: 1 }, r2017: { Rules2025: 0, Rules2017: 1 }, r2018: { Rules2025: 0, Rules2018: 1 }, rnone: { Rules2025: 0 }, carry: { DPool2CarriedForwardPoints: 1 }, bronzes: { TwoPoolBronzes: 1 }, noscore: { Resolve3WayTiesByScoreType: 0 }, time: { Resolve3WayTiesByTime: 1 }, weights: { Resolve3WayTiesByWeights: 1 }, tiebreak: { TieBreakerDetected: 0 }, mix: { MixPoolMatchesIntoRounds: 1 }, gis: { SwitchGis: 1 }, losers0: { KeepLosersPoints: 0 }, three: { three_matches_for_two: 1 }, values: { IpponValue: 20, WazaariValue: 14, YukoValue: 10 }, first: { UseFirstPlacesOnly: 1 }, conf2: { UseConf2: 1 } };
  Object.entries(settings).forEach(([k, info], i) => jobs.push({ name: `set-${k}`, seed: 5000 + i, list, info, full: 1 }));
} else {
  // Every format in every size, twice (over 32 athletes the second time every third size); the second
  // time the losers have points too and the times differ.
  const small = Array.from({ length: 15 }, (_, i) => i + 2).flatMap((c) => W.map((w) => [c, w]));
  for (const s of [1, 2]) {
    const full = s === 2 ? 1 : undefined;
    for (const k of [1, 2]) jobs.push({ name: `proof-pool-${s}${k}`, seed: 40000 + s * 10 + k, full, list: pools });
    for (let i = 0; i < small.length; i += 43) jobs.push({ name: `proof-s${i}-${s}`, seed: 41000 + s * 300 + i, full, list: small.slice(i, i + 43) });
    // Wish 10 draws the same as wish 11 over 16 athletes.
    // Few at a time: the program gets slower the more it holds.
    const big = W.filter((w) => w !== 10);
    for (let c = 17; c <= 64; c += s === 2 && c > 32 ? 3 : 1) for (let i = 0; i < 16; i += c > 32 ? 4 : 8) jobs.push({ name: `proof-${c}-${s}-${i}`, seed: 42000 + s * 1000 + c * 10 + i, full, list: big.slice(i, i + (c > 32 ? 4 : 8)).map((w) => [c, w]) });
  }
}
console.log(JSON.stringify(jobs));
