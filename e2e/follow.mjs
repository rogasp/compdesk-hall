// SPDX-License-Identifier: GPL-3.0-or-later
// Usage: node e2e/follow.mjs compare | demo | clean      See lab.mjs for what it starts.
import fs from "node:fs";
import path from "node:path";
import * as lab from "./lab.mjs";
const { d, N, ok, out, quiet, say, sleep, status, table, until } = lab;

/** Plays a whole competition the same way each time: each match is won by a rule made from its number. */
async function competition(ours) {
  await lab.startMain();
  if (ours) {
    fs.rmSync(path.join(out, "data"), { recursive: true, force: true });
    await lab.startHall();
  }
  const timers = await lab.pair();
  await sleep(2000);
  if (ours) await until("everything found", async () => { const s = await status(); return s.faults.length === 0 && s.mats.length === 2 && s.mats.every((m) => m.link === "up"); });
  const done = async (category) => (await table()).filter((r) => Number(r[0]) === category && Number(r[6]) + Number(r[7]) > 0).length;
  const mat = async (t, no, category, count) => {
    for (let i = await done(category); i < count; i++) {
      if (ours && no === 1 && i === 4) {
        say("our program is killed in the middle, and started again");
        await d("kill", N.hall);
      }
      if (ours && no === 1 && i === 6) {
        await d("start", N.hall);
        await until("our program again", async () => (await status()).mats.every((m) => m.link === "up"));
      }
      await sleep(1200);
      await t.focus();
      await t.clock(true);
      await sleep(1100);
      await t.clock(false);
      await t.key(["F1", "F5", "F2", "F6"][i % 4]);
      if (i % 4 > 1) await t.key(["F2", "F6"][i % 4 - 2]);
      if (i === 1) await t.shot(`mat${no}-second`);
      await t.confirm();
      await until(`match ${i + 1} on mat ${no}`, async () => (await done(category)) > i, 15);
    }
  };
  const a = (await table()).filter((r) => Number(r[0]) === 10001).length;
  await Promise.all([mat(timers[0], 1, 10001, 8), mat(timers[1], 2, 10002, 6)]);
  const seven = (await table()).find((r) => Number(r[0]) === 10001 && Number(r[1]) === 7);
  const other = Number(seven[6]) > 0 ? "second" : "first";
  say(`match 7 is corrected to the other athlete: ${await lab.correct(1, 10001, 7, other)}`);
  await sleep(2500);
  await Promise.all([mat(timers[0], 1, 10001, a), mat(timers[1], 2, 10002, 10)]);
  await sleep(2500);
  return { rows: await table(), corrected: other };
}

const what = process.argv[2];
try {
  if (what === "compare") {
    await lab.network();
    await lab.prepare();
    say("JudoShiai has drawn two classes; now the same competition twice, first without our program");
    const plain = await competition(false);
    fs.writeFileSync(path.join(out, "without.json"), JSON.stringify(plain, null, 1));
    say("and now with it");
    const ours = await competition(true);
    fs.writeFileSync(path.join(out, "with.json"), JSON.stringify(ours, null, 1));
    const done = ours.rows.filter((r) => Number(r[6]) + Number(r[7]) > 0).length;
    ok(`JudoShiai's ${ours.rows.length} matches (${done} done) are the same with and without our program`, JSON.stringify(plain) === JSON.stringify(ours), "see without.json and with.json");
    const s = await status();
    ok("our program has the same count", s.done === done && s.matches === ours.rows.length, JSON.stringify([s.done, done]));
    const log = fs.readdirSync(path.join(out, "data/log")).flatMap((f) => fs.readFileSync(path.join(out, "data/log", f), "utf8").trim().split("\n").map((l) => JSON.parse(l)));
    ok("the log has the correction of match 7", log.some((l) => l.code === "corrected" && l.match === "10001#7" && l.winner === ours.corrected));
    ok("the log has two starts, and results from both sides of the kill", log.filter((l) => l.code === "start").length === 2 && log.filter((l) => l.code === "result").length >= done);
    ok("no name in the log", !/PROVNAMN|TESTSSON|Testbyns|Trial/.test(JSON.stringify(log)));
    say(`slowest answer from JudoShiai lately: ${s.program.slowest} ms`);
  } else if (what === "demo") {
    await lab.network();
    say("starting JudoShiai, two JudoTimers and our program, with made-up names");
    await lab.prepare();
    await lab.startMain();
    fs.rmSync(path.join(out, "data"), { recursive: true, force: true });
    await lab.startHall();
    const timers = await lab.pair();
    let on = true;
    process.on("SIGINT", () => (on = false));
    say(`Status page:        ${lab.STATUS}`);
    say(`Stream strip mat 1: ${lab.STRIP}/mat/1?preview&lang=sv`);
    say(`Stream strip mat 2: ${lab.STRIP}/mat/2?preview&lang=sv`);
    say("The matches play by themselves. Press Ctrl-C to stop and remove it all.");
    const mat = async (t, no, count) => {
      for (let i = 0; on && i < count; i++) {
        // A timer whose clock runs before its match has come takes no match.
        await until("the next match", async () => !on || (await status()).mats.find((m) => m.mat === no)?.view.phase === "next", 60).catch(() => {});
        await sleep(4000);
        const keys = [["F2", "F7", "F1"], ["F4", "F6", "F6"], ["F3", "F8", "F2", "F2"], ["F5"]][i % 4];
        await t.focus();
        await t.clock(true);
        for (const k of keys) {
          for (let s = 0; on && s < 6; s++) await sleep(1000);
          await t.key(k);
        }
        await t.clock(false);
        await sleep(5000);
        if (on) await t.confirm();
      }
    };
    await Promise.all([mat(timers[0], 1, 11), mat(timers[1], 2, 10)]);
    if (on) say("All matches are done. The pages stay until you press Ctrl-C.");
    while (on) await sleep(500);
  } else if (what !== "clean") throw new Error("usage: node e2e/follow.mjs compare | demo | clean");
} catch (e) {
  console.error(e);
  for (const m of [1, 2]) await lab.timer(m).shot(`stopped-mat${m}`).catch(() => {});
  if (process.argv.includes("keep")) process.exit(1);
  process.exitCode = 1;
} finally {
  fs.mkdirSync(out, { recursive: true });
  fs.writeFileSync(path.join(out, "hall.log"), await quiet("logs", N.hall));
  if (!process.argv.includes("keep")) await lab.clean();
  if (what === "compare") say(lab.wrong === 0 && process.exitCode === undefined ? "all ok" : "WRONG");
  if (lab.wrong > 0) process.exitCode = 1;
}
