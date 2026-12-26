// SPDX-License-Identifier: GPL-3.0-or-later
// Plays a list of jobs, a few programs at a time. node queue.mjs <lanes> <folder> <jobs.json>
// A job: { name, seed, list: [[count, wished system], ...], info?, ways?, full? }. A job with an answer is skipped.
import { spawn } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
const [lanes, folder, file] = process.argv.slice(2);
fs.mkdirSync(folder, { recursive: true });
const jobs = JSON.parse(fs.readFileSync(file, "utf8")).filter((j) => !fs.existsSync(path.join(folder, `${j.name}.json`)));
const play = (lane, j) => new Promise((done) => {
  const c = spawn("node", [new URL("play.mjs", import.meta.url).pathname, lane, j.seed, path.join(folder, `${j.name}.json`), JSON.stringify(j.list), JSON.stringify(j.info ?? {}), j.ways ?? "ippon,wazaari,yuko", ...(j.full ? ["full"] : [])].map(String), { stdio: ["ignore", "pipe", "pipe"] });
  let said = ""; c.stdout.on("data", (x) => (said += x)); c.stderr.on("data", (x) => (said += x));
  c.on("close", (code) => { console.log(`${j.name}: ${code === 0 ? said.trim() : `FAILED ${said.trim().split("\n").find((l) => /Error/.test(l))}`}`); done(code === 0); });
});
const failed = [];
await Promise.all(Array.from({ length: Number(lanes) }, async (_, lane) => {
  for (let j; (j = jobs.shift()); ) if (!(await play(lane, j))) { if (j.again) failed.push(j.name); else jobs.push({ ...j, again: true }); }
}));
console.log(failed.length ? `gave up: ${failed.join(" ")}` : "all done");
