// SPDX-License-Identifier: GPL-3.0-or-later
// The proof for src/places.ts: pools are played in the real program with one set of settings, read as
// the hall program reads them, and compared with the program's own Results > Print All.
// node places.mjs <lane> <seed> <a name from SETS below>
import fs from "node:fs";
import { Follow, emptyState } from "../../src/follow.ts";
import { poolOrders } from "../../src/places.ts";
import { Pools } from "../../src/pools.ts";
import { placesOn } from "../../src/sheet.ts";
import { Program, sheetOf } from "../../src/program.ts";
import { program, quiet, sleep, until } from "./lab.mjs";
import { random } from "./random.mjs";

// These are written here: when they are missing, JudoShiai works with others than it writes (docs/places.md).
const VALUES = { Rules2018: 0, IpponValue: 200, WazaariValue: 20, YukoValue: 2, HanteiValue: 0 };
const off = { ...VALUES, KeepLosersPoints: 0, Resolve3WayTiesByScoreType: 0, Resolve3WayTiesByTime: 0, Resolve3WayTiesByWeights: 0, WinNeededForMedal: 0, TwoPoolBronzes: 0 };
/** `ways`: how matches are won; `same`: the losers have nothing and times and weights are alike, so rings stay; `out`: one in some pools is shut out. */
export const SETS = {
  none: { info: off, same: 1 }, score: { info: { ...off, Resolve3WayTiesByScoreType: 1 }, ways: 3 }, time: { info: { ...off, Resolve3WayTiesByTime: 1 } }, weight: { info: { ...off, Resolve3WayTiesByWeights: 1 } },
  all: { info: { ...off, Resolve3WayTiesByScoreType: 1, Resolve3WayTiesByTime: 1, Resolve3WayTiesByWeights: 1, WinNeededForMedal: 1 }, few: 1 },
  keep: { info: { ...off, KeepLosersPoints: 1, Resolve3WayTiesByScoreType: 1, WinNeededForMedal: 1 } }, keepAll: { info: { ...off, KeepLosersPoints: 1, Resolve3WayTiesByScoreType: 1, Resolve3WayTiesByTime: 1 }, ways: 3 },
  bronzes: { info: { ...off, TwoPoolBronzes: 1, WinNeededForMedal: 1 } }, old: { info: { ...off, KeepLosersPoints: 1, Rules2025: 0, Rules2018: 1 }, ways: 3 },
  worth: { info: { ...off, KeepLosersPoints: 1, IpponValue: 10, WazaariValue: 7, YukoValue: 5 }, ways: 3 },
  three: { info: { ...off, three_matches_for_two: 1 }, two: 1 }, swap: { info: { ...off, three_matches_for_two: 1, SwitchGis: 1 }, two: 1 },
  out: { info: { ...off, WinNeededForMedal: 1 }, out: 1 }, outKeep: { info: { ...off, KeepLosersPoints: 1, Resolve3WayTiesByScoreType: 1, TwoPoolBronzes: 1 }, out: 1 },
  // A new competition, where nothing has been written yet.
  fresh: { info: {}, ways: 3 }, freshTime: { info: { Resolve3WayTiesByTime: 1 }, ways: 3 },
  // Every other class has its own: a win is needed, two bronzes, the second list of values.
  own: { info: { ...off, KeepLosersPoints: 1, CatOpts: `${8 * 4 + 1};${23 * 4 + 1};${32 * 4 + 1};${14 * 4 + 2}`, Rules2025: 0, Rules2018: 1, IpponValue2: 10, WazaariValue2: 7, YukoValue2: 5 }, ways: 3, own: 1 },
};
const [lane, seed, which] = process.argv.slice(2), set = SETS[which], rnd = random(Number(seed));
const pick = (list) => list[Math.floor(rnd() * list.length)];
const counts = set.two ? [2, 2, 2, 2, 2, 2, 2, 2, 2, 2, 3, 4] : [3, 3, 3, 3, 4, 4, 4, 5, 5, 5, 6, 6, 7, 7];
const list = [...counts.map((c) => [c, 1]), ...(set.two ? [2, 2] : []).map((c) => [c, 18]), ...(set.out ? [] : [[6, 15], [7, 15]])];
const spec = list.map(([count, wish], i) => [10001 + i, count, wish, 1 + (i % 8), set.own && i % 2 ? 15 : 0]);
const p = await program(Number(lane), spec, set.info), core = new Follow("full", emptyState(Date.now()));
let reader;
try {
  const people = (await p.sql('select "index", category from competitors')).map((r) => ({ ix: Number(r.index), k: Number(r.category.slice(1)) }));
  if (!set.same) for (const a of people) await p.ask({ op: "setweight", ix: a.ix, weight: 50000 + 100 * Math.floor(rnd() * 12) });
  await p.draw(spec.map((s) => s[0]));
  const rows = async () => (await p.sql("select category, number, blue, white, blue_points, white_points from matches")).map((m) => [m.category, m.number, m.blue, m.white, m.blue_points, m.white_points].map(Number));
  let before = -1;
  await until("everything is drawn", async () => { await sleep(500); const n = (await rows()).length, same = n === before && n > 0; before = n; return same; }, 60);
  // One who is shut out: after a few matches, or after all of them.
  const shut = new Map(set.out ? spec.filter((_, i) => i % 3 !== 2).map((s, i) => [pick(people.filter((a) => a.k === s[0])).ix, i % 2 ? 99 : Math.floor(rnd() * 3)]) : []);
  const met = new Map(), done = new Set(), score = set.same ? [0x10000] : [0x10000, 0x1000, 0x100].slice(0, set.ways ?? 2);
  for (let idle = 0; idle < 3; ) {
    const all = (await rows()).filter((m) => m[2] > 9 && m[3] > 9 && m[4] + m[5] === 0 && !done.has(`${m[0]}#${m[1]}`));
    const ready = [], busy = new Set();
    for (const m of all) { if (m[0] && people.filter((a) => a.k === m[0]).length === 2) { if (busy.has(m[0])) continue; busy.add(m[0]); } if (shut.size && [m[2], m[3]].some((a) => (met.get(a) ?? 0) >= (shut.get(a) ?? 99))) continue; for (const a of [m[2], m[3]]) met.set(a, (met.get(a) ?? 0) + 1); ready.push(m); }
    if (ready.length === 0) { idle++; await sleep(300); continue; }
    idle = 0;
    await Promise.all([...Map.groupBy(ready, (m) => 1 + ((m[0] - 10001) % 8))].map(async ([mat, ms]) => { for (const m of ms) {
      done.add(`${m[0]}#${m[1]}`);
      const s = pick(score), less = [0x1000, 0x100, 0x200, 0, 0].filter((x) => x < s);
      // With "few" the first drawn wins often, so that somebody ends without a win.
      await p.result(mat, m[0], m[1], rnd() < (set.few ? 0.8 : 0.5) ? 1 : 2, s, set.same ? 0 : pick(less), set.same ? 60 : 20 + Math.floor(rnd() * 5) * 10);
    } }));
  }
  if (shut.size) { for (const ix of shut.keys()) { const [a] = await p.sql(`select * from competitors where "index"=${ix}`), n = (k) => Number(a[k]) || 0; await p.ask({ op: "setcomp", ix, last: a.last, first: a.first, club: a.club, regcat: "", country: a.country, id: "", comment: "", coachid: "", birthyear: 2000, belt: n("belt"), weight: n("weight"), flags: n("deleted") | 2, seeding: 0, clubseeding: 0, gender: 0 }); } }
  const theirs = await p.results(1);
  reader = new Program("127.0.0.1", "", (x) => core.take({ t: Date.now(), ...x }), 4500 + Number(lane));
  await new Promise((r) => (reader.onWhole = r));
  const pools = new Pools((k, page) => sheetOf("127.0.0.1", k, page, 4500 + Number(lane)));
  await pools.look(core.state);
  const s = core.state, t = { sheets: 0, unreadable: 0, pools: 0, places: 0, empty: 0, unknown: 0, shut: 0, wrong: 0 };
  for (const k of Object.values(s.classes)) {
    const own = Object.values(s.matches).filter((m) => m.category === k.index);
    const orders = poolOrders(s.info, k, own, s.athletes), mine = pools.places(s, k);
    if (orders?.length > 1) t.sheets++;
    // Every sheet must say the same as the order, also when it was not needed.
    const last = k.system === 10, png = await sheetOf("127.0.0.1", k.index, last ? 1 : 0, 4500 + Number(lane)), seen = placesOn(png, last ? 4 : k.count, orders?.[0]?.shown.filter((x) => x === 3).length === 2);
    // The sheets themselves, to try the reading on: SAVE=<folder>
    if (process.env.SAVE && mine?.length && orders.length === 1) fs.writeFileSync(`${process.env.SAVE}/${which}-${seed}-${k.index}_${orders[0].shown.join("")}.png`, png);
    if (mine?.length && (seen === null || !orders.some((o) => seen.every((x, i) => x === null || o.shown[i] === x)))) { t.unreadable++; console.log(`SHEET ${k.name} system ${k.system} of ${k.count}: ${JSON.stringify(seen)}, ours ${JSON.stringify(orders.map((o) => o.shown))}`); }
    const right = (theirs.find((r) => r.category === k.name)?.competitors ?? []).map((a) => ({ place: a.pos, athlete: a.ix }));
    t.pools++; t.places += right.length; if (right.length === 0) t.empty++; if (mine == null) t.unknown++;
    t.shut += Object.values(s.athletes).filter((a) => a.category === k.name && a.out).length;
    const text = (x) => JSON.stringify(x?.map((a) => [a.place, a.athlete]));
    if (text(mine) !== text(right)) { t.wrong++; console.log(`WRONG ${k.name} system ${k.system} of ${k.count}: ours ${text(mine)}, theirs ${text(right)}`, process.env.MORE ? JSON.stringify(own.map((m) => [m.number, m.first, m.second, m.firstPoints, m.secondPoints, m.firstScore, m.secondScore, m.seconds])) : ""); }
  }
  console.log(which, seed, JSON.stringify(t)); process.exitCode = t.wrong ? 1 : 0;
} finally { reader?.close(); await p.close(); if (process.exitCode === undefined) await quiet("ps"); }
