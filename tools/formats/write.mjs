// SPDX-License-Identifier: GPL-3.0-or-later
// Writes what was learned as facts for Compdesk's own package: node write.mjs <learned.json> <pools.json> <out.ts>
// Only formats where every slot and every place is settled are written; the rest is said aloud.
import fs from "node:fs";
const [brackets, pools, out] = process.argv.slice(2);
const short = (f) => {
  if (f.seat) return `s${f.seat}`; if (f.winnerOf) return `W${f.winnerOf}`; if (f.loserOf) return `L${f.loserOf}`;
  if (f.in.some((n, i) => n !== f.in[0] + i)) throw new Error(`not a run: ${f.in}`);
  return `(${short(f.lostTo)}:${f.in[0]}-${f.in.at(-1)})`;
};
const lines = [];
for (const l of JSON.parse(fs.readFileSync(brackets, "utf8")).sort((a, b) => a.system - b.system || a.table - b.table)) {
  if (l.open.length > 0) { console.log(`left out: ${l.system}/${l.table}: ${l.open.join("; ")}`); continue; }
  const plain = l.matches.every((m, i) => i >= l.size / 2 || (m[0].seat === 2 * i + 1 && m[1].seat === 2 * i + 2));
  if (!plain) throw new Error(`${l.system}/${l.table}: the first round is not seat by seat`);
  lines.push(`  "${l.system}/${l.table}/${l.size}": "${l.matches.map((m) => m.map(short).join("~")).join(" ")}|${l.places.map((p) => `${p.place}:${short(p.who)}`).join(" ")}",`);
}
const some = [];
for (const l of JSON.parse(fs.readFileSync(pools, "utf8"))) {
  if (l.problems.some((p) => !/without athletes/.test(p))) { console.log(`left out: ${l.system}/${l.table}/${l.count}: ${l.problems.join("; ")}`); continue; }
  some.push(`  "${l.system}/${l.table}/${l.count}": "${l.matches.map((m) => m.join("~")).join(" ")}|${l.places === "pool" ? "pool" : l.places.map(([p, f]) => `${p}:${f}`).join(" ")}",`);
}
fs.writeFileSync(out, `// Written by tools/formats/write.mjs in the hall repository from what was seen when the formats were
// played. Do not edit: play again and write it again. How to read a line: formats.ts.

/** Brackets by system/table/size: who meets whom, then who gets which place. */
export const BRACKETS: Readonly<Record<string, string>> = {
${lines.join("\n")}
};

/** Pools by system/table/athletes. */
export const POOLS: Readonly<Record<string, string>> = {
${some.join("\n")}
};
`);
console.log(`${lines.length} brackets, ${some.length} pool formats`);
