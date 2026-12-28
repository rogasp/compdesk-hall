// SPDX-License-Identifier: GPL-3.0-or-later
// The course of matches played with the real keys in real JudoTimers, against what was pressed and
// JudoShiai's own time of the match.   node e2e/course.mjs
import fs from "node:fs";
import path from "node:path";
import { DatabaseSync } from "node:sqlite";
import * as lab from "./lab.mjs";
const { N, d, ok, out, say, sleep, until } = lab;
const file = path.join(out, "data/follow-courses.json");
const kept = () => (fs.existsSync(file) ? JSON.parse(fs.readFileSync(file, "utf8")) : []);
const rows = () => lab.sql('select category, number, blue_points, white_points, "time" from matches where blue_points+white_points>0 order by category, number');
try {
  await lab.network();
  await lab.prepare();
  const db = new DatabaseSync(path.join(out, "start.shi"));
  db.exec("update catdef set matchtime=6 where agetext='Trial B5'");
  db.close();
  fs.rmSync(path.join(out, "data"), { recursive: true, force: true });
  await lab.startMain();
  await lab.startHall();
  const [a, b] = await lab.pair();
  await until("both timers", async () => (await lab.status()).mats.every((m) => m.link === "up" && m.view?.phase === "next"));
  await sleep(500);
  const start = async (t) => { await t.focus(); await t.clock(true); };
  let done = false;
  const end = async (t) => { await t.confirm(); await sleep(2800); };
  await Promise.all([(async () => {
    await start(a); await sleep(1500); await a.key("F3"); await sleep(600); await a.key("shift+F3"); await sleep(500); await a.key("F8"); await a.clock(false); await a.key("F1"); await end(a);
    await start(a); await sleep(700); for (let i = 0; i < 3; i++) await a.key("F4"); await a.clock(false); await end(a);
    // Our program is stopped and started again in the middle of the match.
    await until("the other mat", () => done, 40); await start(a); await sleep(700); await d("restart", "-t", "1", N.hall); await until("our program again", async () => (await lab.status()).mats.some((m) => m.mat === 1 && m.link === "up")); await sleep(800); await a.key("F6"); await a.clock(false); await a.key("F1"); await end(a);
  })(), (async () => {
    await start(b); await sleep(7000); await b.key("9"); await b.x("xdotool", "mousemove", "280", "369", "click", "1"); await sleep(900); await b.shot("course-golden"); await b.focus(); await b.clock(true); await sleep(2300); await b.key("F6"); await b.clock(false); await end(b);
    await start(b); await sleep(300); await b.key("Return", "Up"); await sleep(5300); await b.key("Return"); await sleep(400); await b.key("Up"); await sleep(300); await b.shot("course-hold"); await end(b); done = true;
  })()]);
  const all = await rows(), got = kept();
  for (const c of got) say(`${c.class}#${c.number}: ${c.events.map((e) => `${e.at} ${e.what}${e.side || ""}`).join(", ")} | ${JSON.stringify(c.end)}`);
  say(`JudoShiai: ${JSON.stringify(all)}`);
  const of = (k, i) => { const r = all.filter((x) => Number(x[0]) === k)[i]; return { r, c: got.find((c) => c.class === k && c.number === Number(r?.[1])) }; };
  const has = (c, ...w) => ok(`match ${c?.class}#${c?.number}: ${w.join(", ")}`, c !== undefined && c.events.map((e) => `${e.what}${e.side || ""}`).join(", ") === w.join(", "));
  has(of(10001, 0).c, "hajime", "shido2", "matte", "ippon1", "end");
  has(of(10001, 1).c, "hajime", "shido1", "shido1", "hansoku-make1", "matte", "end");
  ok("no course where the timer was away", of(10001, 2).r !== undefined && of(10001, 2).c === undefined);
  has(of(10002, 0).c, "hajime", "matte", "golden", "waza-ari2", "matte", "end");
  const held = of(10002, 1).c?.events.map((e) => e.what) ?? [];
  ok("the hold and its yuko", held.includes("hold") && held.indexOf("yuko") > held.indexOf("hold") && held.at(-1) === "end", JSON.stringify(of(10002, 1)));
  for (const c of got) { const r = all.find((x) => Number(x[0]) === c.class && Number(x[1]) === c.number); ok(`the time of ${c.class}#${c.number}`, Math.abs(Number(r[4]) - c.events.at(-1).at) <= 1, `${r[4]} and ${c.events.at(-1).at}`); }
} catch (e) { ok("the trial itself", false, String(e)); } finally { await lab.clean(); }
process.exitCode = lab.wrong ? 1 : 0;
