// SPDX-License-Identifier: GPL-3.0-or-later
// From what was seen when full brackets were played, works out where the athletes of every match came
// from and who got which place. node learn.mjs <folder of observations> <learned.json>
// Each slot lists every source seen; more than one means that it depends on something, and is said aloud.
import fs from "node:fs";
import path from "node:path";
import { random } from "./random.mjs";
const rnd = random(7);
const [folder, out] = process.argv.slice(2);
const won = (m) => (m[3] > m[4] ? [m[1], m[2]] : [m[2], m[1]]);
const formats = new Map();
for (const f of fs.readdirSync(folder).filter((f) => /^learn-\d.*\.json$/.test(f)).sort())
  for (const s of JSON.parse(fs.readFileSync(path.join(folder, f), "utf8")).seen) {
    const k = `${s.system}/${s.table}`;
    if (!formats.has(k)) formats.set(k, []);
    formats.get(k).push(s);
  }
const learned = [], problems = [];
for (const [k, seen] of formats) {
  const [system, table] = k.split("/").map(Number), size = seen[0].count, total = seen[0].played.length;
  const slots = Array.from({ length: total }, () => [new Set(), new Set()]); const places = new Map();
  for (const s of seen) {
    if (s.played.length !== total) problems.push(`${k}: ${s.played.length} matches, not ${total}`);
    // Everybody's own story, in the order the matches were played: whoever turns up in a match comes
    // from the match they played last before it.
    const story = new Map(), before = new Map();
    for (const m of [...s.played].sort((a, b) => s.order[a[0] - 1] - s.order[b[0] - 1])) {
      const [w, l] = won(m);
      for (const [a, x] of [[w, `W${m[0]}`], [l, `L${m[0]}`]]) { before.set(`${m[0]} ${a}`, story.get(a)); story.set(a, x); }
    }
    s.played.forEach((m, i) => [m[1], m[2]].forEach((a, side) => {
      const first = s.drawn[i][1 + side] > 9;
      slots[i][side].add(first ? `S${2 * i + side + 1}` : before.get(`${m[0]} ${a}`));
    }));
    const byPlace = Map.groupBy(s.places, (p) => p[1]);
    for (const [place, who] of byPlace) {
      const old = places.get(place)?.from ?? new Set();
      for (const [a] of who) old.add(story.get(a));
      places.set(place, { many: who.length, from: old });
    }
    const n = [...byPlace].map(([p, w]) => `${p}x${w.length}`).join(" "); places.shape ??= n; if (places.shape !== n) problems.push(`${k}: places ${n} or ${places.shape}`);
  }
  // More than one source: is it always the one who lost to the same athlete in an earlier round? Everybody
  // who lost on the way to a match is named by whom they lost to: the match's winner, its loser, or someone
  // who had lost to one of those. An explanation is taken when it fits all that was seen and every other
  // one that fits would have said the same in any play (tried on made-up winners of the main tree).
  const main = slots.map((x) => x.every((y) => y.size === 1 && "SW".includes([...y][0][0])));
  const feeds = (n, depth) => (depth === 0 ? [n] : main[n - 1] ? slots[n - 1].flatMap((x) => { const [f] = x; return f[0] === "W" ? feeds(Number(f.slice(1)), depth - 1) : []; }) : []);
  const made = Array.from({ length: 48 }, () => {
    const p = []; slots.forEach((x, i) => { if (!main[i]) return; const [a, b] = x.map((y) => { const [f] = y; const n = Number(f.slice(1)); return f[0] === "S" ? n : (p[n - 1] ?? [])[0]; }); if (a && b) p[i] = rnd() < 0.5 ? [a, b] : [b, a]; });
    return (n) => p[n - 1];
  });
  const real = seen.map((s) => (n) => won(s.played[n - 1]));
  const lost = (hero, among) => (play) => { const h = hero(play); for (const n of among) { const [w, l] = play(n) ?? []; if (w !== undefined && w === h) return l; } return undefined; };
  const heroes = [];
  main.forEach((yes, i) => {
    if (!yes) return;
    const at = i + 1, deep = [];
    for (let k = 1; feeds(at, k).length > 1; k++) deep.push(feeds(at, k));
    const grow = (h, from) => { if (h.level > 0) heroes.push(h); for (let k = from; k < deep.length; k++) grow({ level: h.level + 1, at, name: `(lost to ${h.name} in ${deep[k][0]}-${deep[k].at(-1)})`, json: { lostTo: h.json, in: deep[k] }, who: lost(h.who, deep[k]) }, k + 1); };
    grow({ level: 0, name: `W${at}`, json: { winnerOf: at }, who: (p) => p(at)?.[0] }, 0);
    grow({ level: 0, name: `L${at}`, json: { loserOf: at }, who: (p) => p(at)?.[1] }, 0);
  });
  heroes.sort((a, b) => a.level - b.level || a.at - b.at);
  const notes = [], open = [], fallen = new Map();
  slots.forEach((slot, i) => slot.forEach((x, side) => {
    const only = x.size === 1 ? [...x][0] : null, name = `#${i + 1}${side ? "b" : "a"}`, from = [...x].map((f) => Number(f.slice(1)));
    if ([...x].some((f) => f[0] !== "L" || !main[Number(f.slice(1)) - 1])) { if (!only) open.push(`${name}=${[...x].join("|")}`); return; }
    const fits = heroes.filter((h) => from.every((n) => h.json.in.includes(n)) && real.every((p, k) => h.who(p) === seen[k].played[i][1 + side]));
    const sign = new Set(fits.map((h) => made.map(h.who).join()));
    if (only) sign.add(made.map((p) => p(from[0])?.[1]).join());
    if (sign.size !== 1) open.push(`${name}=${[...x].join("|")}, ${sign.size} explanations`);
    else if (!only) { fallen.set(`${i}/${side}`, fits[0].json); notes.push(`${name}: ${fits[0].name}`); }
  }));
  for (const [p, x] of places) if (x.from.size !== x.many) open.push(`place ${p}: ${[...x.from]}`);
  const plain = (f) => (f[0] === "S" ? { seat: Number(f.slice(1)) } : f[0] === "W" ? { winnerOf: Number(f.slice(1)) } : { loserOf: Number(f.slice(1)) });
  learned.push({ system, table, size, seen: seen.length, open,
    matches: slots.map((s, i) => s.map((x, side) => { const f = fallen.get(`${i}/${side}`); return f ? f : x.size === 1 ? plain([...x][0]) : null; })),
    places: [...places].sort((a, b) => a[0] - b[0]).flatMap(([place, x]) => [...x.from].sort().map((f) => ({ place, who: plain(f) }))) });
  console.log(k, `size ${size}, ${total} matches, seen ${seen.length}${open.length ? `, OPEN ${open.join(" ")}` : ""} | ${[...places].sort((a, b) => a[0] - b[0]).map(([p, x]) => `${p}:${[...x.from]}`).join(" ")}\n${notes.map((n) => `   ${n}\n`).join("")}`);
}
for (const p of new Set(problems)) console.log("PROBLEM", p);
fs.writeFileSync(out, JSON.stringify(learned));
