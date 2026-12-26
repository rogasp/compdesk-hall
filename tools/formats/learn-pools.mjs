// SPDX-License-Identifier: GPL-3.0-or-later
// From what was seen when pools were played, works out who meets whom, and where the athletes of the
// matches after the pools came from. node learn-pools.mjs <folder of observations> <learned.json>
// A seat is counted by when it first turns up in the match list. Letters: s3 = seat 3, P1.2 = second of
// pool 1 (pools counted by their lowest seat), W7/L7 = winner/loser of match 7.
import fs from "node:fs";
import path from "node:path";
const [folder, out] = process.argv.slice(2);
const seen = new Map();
for (const f of fs.readdirSync(folder).filter((f) => /^(pool|tie|best3)-.*\.json$/.test(f)).sort()) {
  const o = JSON.parse(fs.readFileSync(path.join(folder, f), "utf8"));
  if (Object.keys(o.info).length > 0) continue;
  for (const s of o.seen) { const k = `${s.system}/${s.table}/${s.count}`; if (!seen.has(k)) seen.set(k, []); seen.get(k).push(s); }
}
const learned = [], met = [];
/** Everybody in it meets everybody. */
const lastPool = (m) => { const who = new Set(m.flat()); return who.size > 2 && m.length === (who.size * (who.size - 1)) / 2; };
for (const [k, all] of [...seen].sort((a, b) => a[0].localeCompare(b[0], "en", { numeric: true }))) {
  const [system, table, count] = k.split("/").map(Number);
  let shape = null; const problems = new Set(), slots = new Map(), ranks = new Map(), places = new Map();
  for (const s of all) {
    const seat = new Map();
    for (const m of s.drawn) for (const a of [m[1], m[2]]) if (a > 9 && !seat.has(a)) seat.set(a, seat.size + 1);
    const first = s.drawn.filter((m) => m[1] > 9).map((m) => [seat.get(m[1]), seat.get(m[2])]);
    if (shape === null) shape = JSON.stringify(first); else if (shape !== JSON.stringify(first)) problems.add("another draw had other pairs");
    if (seat.size !== count) problems.add(`${seat.size} seats`);
    // Who has met whom, over all links, is a pool.
    const pool = new Map([...seat.values()].map((n) => [n, n]));
    for (let again = true; again; ) { again = false; for (const [a, b] of first) { const n = Math.min(pool.get(a), pool.get(b)); if (pool.get(a) !== n || pool.get(b) !== n) { pool.set(a, n); pool.set(b, n); again = true; } } }
    const heads = [...new Set(pool.values())].sort((a, b) => a - b), pools = heads.map((h) => [...seat].filter(([, n]) => pool.get(n) === h).map(([a]) => a));
    const row = new Map([...seat.keys()].map((a) => [a, { won: 0, points: 0 }]));
    for (const m of s.played.slice(0, first.length).filter((m) => m[1] > 9 && m[3] + m[4] > 0)) { const r = row.get(m[3] > m[4] ? m[1] : m[2]); r.won++; r.points += { 10: 100, 7: 10, 5: 1 }[Math.max(m[3], m[4])]; }
    const rank = (a) => { const p = pools.findIndex((x) => x.includes(a)), r = row.get(a), other = pools[p].filter((b) => b !== a);
      if (other.some((b) => row.get(b).won === r.won && row.get(b).points === r.points)) return null; // decided by more than this tool looks at
      return `P${p + 1}.${1 + other.filter((b) => row.get(b).won > r.won || (row.get(b).won === r.won && row.get(b).points > r.points)).length}`; };
    const story = new Map();
    const add = (map, key, f) => { if (f === null) return; if (!map.has(key)) map.set(key, new Set()); map.get(key).add(f); };
    const later = s.played.slice(first.length).sort((a, b) => s.order[a[0] - 1] - s.order[b[0] - 1]);
    for (const m of later) {
      if (m[1] < 10 || m[2] < 10) { problems.add(`match ${m[0]} without athletes`); continue; }
      [m[1], m[2]].forEach((a, side) => add(slots, `${m[0]}/${side}`, story.get(a) ?? rank(a)));
      [m[1], m[2]].forEach((a, side) => add(ranks, `${m[0]}/${side}`, rank(a)));
      const [w, l] = m[3] > m[4] ? [m[1], m[2]] : [m[2], m[1]]; story.set(w, `W${m[0]}`); story.set(l, `L${m[0]}`);
    }
    if (later.length > 0) for (const [a, place] of s.places) add(places, place, story.get(a) ?? rank(a));
  }
  met.push({ k, all, shape, problems, slots, ranks, places });
}
// Where a last pool is played after the pools, its slots are always the same places in the pools, in
// every size of the format; elsewhere the later rounds follow who won.
const turns = new Set(met.filter((x) => [...x.ranks.values()].some((r) => r.size > 1)).map((x) => x.k.split("/")[0]));
for (const { k, all, shape, problems, slots, ranks, places } of met) {
  const [system, table, count] = k.split("/").map(Number), again = ranks.size > 0 && !turns.has(String(system));
  const pairs = JSON.parse(shape), total = all[0].played.length;
  const matches = pairs.map(([a, b]) => [`s${a}`, `s${b}`]);
  for (let n = pairs.length + 1; n <= total; n++) matches.push([0, 1].map((side) => { const by = slots.get(`${n}/${side}`), x = by?.size === 1 && !again ? by : ranks.get(`${n}/${side}`); if (x?.size !== 1) { problems.add(`#${n}/${side}: ${x ? [...x] : "?"}`); return "?"; } return [...x][0]; }));
  learned.push({ system, table, count, seen: all.length, matches, places: total === pairs.length || (again && lastPool(matches.slice(pairs.length))) ? "pool" : [...places].sort((a, b) => a[0] - b[0]).flatMap(([p, x]) => [...x].map((f) => [p, f])), problems: [...problems] });
  console.log(k, `seen ${all.length}:`, matches.slice(pairs.length).map((m) => m.join("-")).join(" "), "|", [...places].sort((a, b) => a[0] - b[0]).map(([p, x]) => `${p}:${[...x]}`).join(" "), problems.size ? `PROBLEM ${[...problems].join("; ")}` : "");
}
fs.writeFileSync(out, JSON.stringify(learned));
