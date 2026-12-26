// SPDX-License-Identifier: GPL-3.0-or-later
// Plays whole categories with random winners in the real program and writes down what was seen.
// node play.mjs <lane> <seed> <out.json> '<[[count, wished system], ...]>' ['{"setting":"value"}'] [ways to win]
import fs from "node:fs";
import { random } from "./random.mjs";
import { MATCHES, program, sleep, until } from "./lab.mjs";

const WIN = { ippon: 0x10000, wazaari: 0x1000, yuko: 0x100 };
const [lane, seed, out, list, info = "{}", ways = "ippon,wazaari,yuko", full] = process.argv.slice(2);
const rnd = random(Number(seed)), scores = ways.split(",").map((w) => WIN[w]);
const wanted = JSON.parse(list), MATS = 8;
const spec = wanted.map(([count, wish], i) => [10001 + i, count, wish, 1 + (i % MATS)]);
const mat = new Map(spec.map((s) => [s[0], s[3]]));
const p = await program(Number(lane), spec, JSON.parse(info));
try {
  const rows = async () => (await p.sql(MATCHES)).map((m) => [m.category, m.number, m.blue, m.white, m.blue_points, m.white_points, m.blue_score, m.white_score].map(Number));
  for (const s of spec) await p.draw([s[0]]);
  let before = -1;
  await until("everything is drawn", async () => { await sleep(700); const n = (await rows()).length, same = n === before && n > 0; before = n; return same; }, 60);
  const drawn = await rows();
  const cats = (await p.sql('select "index","system","table","numcomp" from categories')).map((c) => [c.index, c.system, c.table, c.numcomp].map(Number));
  const order = new Map(), t0 = Date.now(); let n = 0;
  for (let idle = 0; idle < 3; ) {
    const ready = (await rows()).filter((m) => m[2] > 9 && m[3] > 9 && m[4] === 0 && m[5] === 0 && !order.has(`${m[0]}#${m[1]}`));
    if (ready.length === 0) { idle++; await sleep(400); continue; }
    idle = 0;
    // Two athletes: the result of one match may make the next needless, so one at a time.
    for (const [ix, count] of spec) if (count === 2) { let first = true; for (let i = 0; i < ready.length; i++) if (ready[i][0] === ix) { if (first) first = false; else ready.splice(i--, 1); } }
    const lines = Map.groupBy(ready, (m) => mat.get(m[0]));
    await Promise.all([...lines].map(async ([tatami, matches]) => {
      for (const m of matches) {
        order.set(`${m[0]}#${m[1]}`, n++);
        const score = scores[Math.floor(rnd() * scores.length)], less = Object.values(WIN).filter((x) => x < score), some = Math.floor(rnd() * 4);
        // With "full" the loser often has something too, and the times differ.
        await p.result(tatami, m[0], m[1], rnd() < 0.5 ? 1 : 2, score, full ? (less[some] ?? 0) : 0, full ? 20 + Math.floor(rnd() * 200) : 65);
      }
    }));
  }
  const played = await rows(), seconds = (Date.now() - t0) / 1000;
  const results = await p.results(spec.length);
  const seen = spec.map(([ix, count, wish]) => {
    const c = cats.find((x) => x[0] === ix), only = (r) => r.filter((m) => m[0] === ix).map((m) => m.slice(1));
    return { wish, count, system: c[1], table: c[2], drawn: only(drawn), played: only(played), order: played.filter((m) => m[0] === ix).map((m) => order.get(`${m[0]}#${m[1]}`) ?? null), places: results.find((r) => r.category === `K${ix}`)?.competitors.map((a) => [a.ix, a.pos]) ?? null };
  });
  fs.writeFileSync(out, JSON.stringify({ seed: Number(seed), info: JSON.parse(info), seen }));
  console.log(`lane ${lane}: ${spec.length} categories, ${n} matches in ${seconds}s, unplayed ${played.filter((m) => m[2] > 9 && m[3] > 9 && m[4] + m[5] === 0).length}, all ${Math.round((Date.now() - t0) / 1000)}s`);
} catch (e) { await p.shot(`${out}.png`); throw e; } finally { await p.close(); }
