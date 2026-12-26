// SPDX-License-Identifier: GPL-3.0-or-later
// The proof: plays that had no part in the learning, against Compdesk's own package.
// node check.mjs <path to the package's formats.ts> <folder> <pattern> [last places differ by a setting]
// Only the first-round athletes, the winners and their points are used; every other side and every place
// is worked out by the package and compared with what the program wrote.
import fs from "node:fs";
import path from "node:path";
import { pathToFileURL } from "node:url";
const [lib, folder, pattern, all] = process.argv.slice(2);
const { formatOf, placings } = await import(pathToFileURL(path.resolve(lib)).href);
const t = { categories: 0, none: 0, sides: 0, wrongSides: 0, places: 0, wrongPlaces: 0, missing: 0, uncertain: 0, stuck: 0 }, covered = new Map(), wrong = [], left = new Map();
for (const f of fs.readdirSync(folder).filter((f) => new RegExp(pattern).test(f) && f.endsWith(".json")).sort()) {
  const o = JSON.parse(fs.readFileSync(path.join(folder, f), "utf8"));
  for (const s of o.seen) {
    const name = `${f} ${s.system}/${s.table}/${s.count}`, format = formatOf(s.system, s.table, s.count); t.categories++;
    if (format === null) { t.none++; continue; }
    covered.set(`${s.system}/${s.table}/${s.count}`, (covered.get(`${s.system}/${s.table}/${s.count}`) ?? 0) + 1);
    const say = (x) => { if (wrong.length < 12) wrong.push(`${name}: ${x}`); };
    if (format.matches.length !== s.played.length) { say(`${s.played.length} matches`); t.wrongSides++; continue; }
    const row = new Map(s.played.map((m) => [m[0], m])), seat = new Map(), result = new Map();
    // Seats as the first drawing shows them; from then on only what the package says.
    for (const m of format.matches) [m.first, m.second].forEach((x, i) => { const a = s.drawn[m.number - 1][1 + i]; if ("seat" in x && !seat.has(x.seat)) seat.set(x.seat, a); });
    const pools = []; // pools as sets of seats
    for (const m of format.matches) if (m.part === "pool") { const both = [m.first.seat, m.second.seat], hit = pools.filter((p) => both.some((x) => p.has(x))); const p = new Set([...both, ...hit.flatMap((x) => [...x])]); for (const h of hit) pools.splice(pools.indexOf(h), 1); pools.push(p); }
    pools.sort((a, b) => Math.min(...a) - Math.min(...b));
    let unsure = false;
    const inPool = (n, place) => {
      const members = new Set([...pools[n - 1]].map((x) => seat.get(x)));
      const mine = format.matches.filter((m) => m.part === "pool" && pools[n - 1].has(m.first.seat));
      const got = placings({ ...format, matches: mine, places: "pool" }, s.played.map(asResult));
      const a = got.find((p) => p.place === place)?.athlete; if (a !== undefined && !members.has(a)) throw new Error("not in the pool");
      return a;
    };
    const who = (x) => {
      if ("seat" in x) return seat.get(x.seat);
      if ("pool" in x) return inPool(x.pool, x.place);
      if ("winnerOf" in x) return result.get(x.winnerOf)[0];
      if ("loserOf" in x) return result.get(x.loserOf)[1];
      const hero = who(x.lostTo); if (hero === 1) return 1;
      for (const n of x.in) { const [w, l] = result.get(n); if (w === hero) return l; }
      return 1;
    };
    // An athlete who never lost to anybody but a bye leaves a bye behind: 1 stands for nobody.
    for (const m of format.matches) {
      const r = row.get(m.number), sides = [who(m.first), who(m.second)];
      if (r[1] === 0 && r[2] === 0) { t.stuck++; unsure = true; break; } // equal in the pool: the organiser decides
      if (!(r[1] === 1 && r[2] === 1 && s.system === 11)) sides.forEach((a, i) => { t.sides++; if (a === undefined) { t.uncertain++; sides[i] = r[1 + i]; } else if (a !== r[1 + i]) { t.wrongSides++; say(`#${m.number} side ${i + 1} is ${r[1 + i]}, not ${a}`); } });
      const [a, b] = sides; result.set(m.number, a === 1 ? [b, 1] : b === 1 ? [a, 1] : r[3] > r[4] ? [a, b] : [b, a]);
    }
    if (unsure) { if (s.places.length > 0 || placings(format, s.played.map(asResult)).length > 0) say("places in a stuck category"); continue; }
    const mine = placings(format, s.played.map(asResult)), theirs = new Map(s.places);
    if (mine.length === 0 && s.places.length > 0) t.uncertain++;
    for (const p of mine) { t.places++; if (theirs.get(p.athlete) !== p.place) { t.wrongPlaces++; say(`${p.athlete} is ${theirs.get(p.athlete) ?? "nowhere"}, not ${p.place}`); } }
    const has = new Set(mine.map((p) => p.athlete));
    if (mine.length > 0) for (const [a, p] of theirs) if (!has.has(a)) { t.missing++; const k = `${s.system} place ${p}`; left.set(k, (left.get(k) ?? 0) + 1); }
  }
}
function asResult(m) { return { number: m[0], first: m[1] || null, second: m[2] || null, winner: m[3] === m[4] ? null : m[3] > m[4] ? 1 : 2, points: Math.max(m[3], m[4]) }; }
console.log(JSON.stringify(t)); console.log(`${covered.size} formats and sizes, each at least ${Math.min(...covered.values())} time(s)`);
if (left.size) console.log("left out by us:", [...left].map(([k, n]) => `${k} x${n}`).join(", "));
for (const w of wrong) console.log("WRONG", w);
if (all) console.log([...covered].map(([k, n]) => `${k}:${n}`).join(" "));
process.exitCode = wrong.length ? 1 : 0;
