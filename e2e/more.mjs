// SPDX-License-Identifier: GPL-3.0-or-later
// Three trials beside the main ones. Usage: node e2e/more.mjs big | format7 | hang
import { createHash } from "node:crypto";
import * as lab from "./lab.mjs";
const { d, N, ok, say, sleep, status, until } = lab;
const view = async () => (await status()).mats.find((m) => m.mat === 1)?.view;

const parts = {
  /** A large competition: how long JudoShiai takes to answer, and if its own timers notice. */
  async big() {
    await lab.prepare(75);
    await lab.startMain();
    await lab.startHall();
    await lab.pair();
    await until("all read", async () => (await status()).matches > 700, 60);
    await sleep(30_000);
    const s = await status();
    const memory = await d("stats", "--no-stream", "--format", "{{.MemUsage}} {{.CPUPerc}}", N.hall);
    const load = await d("stats", "--no-stream", "--format", "{{.CPUPerc}}", N.main);
    ok(`${s.classes} categories, ${s.athletes} athletes, ${s.matches} matches: slowest answer lately ${s.program.slowest} ms; our program ${memory}, JudoShiai ${load} of one processor core`, s.program.slowest < 1000 && s.faults.length === 0);
    await lab.prepare();
  },
  /** The unreleased 4.5 timer. Its matches come from our own JudoShiai mode, with made-up names. */
  async format7() {
    await d("rm", "-f", N.main);
    await d("run", "-d", "--name", N.main, "--network", N.net, "-v", `${lab.here}:/hall:ro`, "-w", "/hall", "node:slim", "node", "--import", "./src/hooks.ts", "--input-type=module", "-e",
      `import { ready } from "/hall/test/help.ts"; import { Timers } from "/hall/src/timers.ts"; const t = new Timers(ready().hall, () => {}, () => {}); await t.listen();`);
    await lab.startHall();
    const t = lab.timer(1);
    await t.start({ image: "judoshiai-trial" });
    await t.window();
    await until("a match on the timer", async () => ["next", "live"].includes((await view())?.phase));
    const m = (await status()).mats[0];
    ok(`the 4.5 timer speaks format ${m.format}, and its match is on the strip as ${m.view.phase}`, m.format === 7);
    await until("the score", async () => { await t.focus(); await t.clock(true); await sleep(1500); return (await view()).phase === "live"; });
    await t.key("F2", "F7", "F8");
    await sleep(500);
    const v = await view();
    ok(`score ${JSON.stringify(v.points)}, clock ${v.clock}, names ${v.first.name} and ${v.second.name}`, JSON.stringify(v.points) === '{"first":[0,1,0,0],"second":[0,0,1,1]}' && v.running && v.clock > 0);
    await t.clock(false);
    await t.key("F1", "0");
    ok(`winner: ${JSON.stringify(await until("the winner", async () => ((await view()).phase === "win" ? view() : null)))}`, true);
  },
  /** What a listener that has stopped reading does to the real timer, with small network buffers. */
  async hang() {
    await lab.startMain();
    const t = lab.timer(1);
    await t.start({ docker: ["--sysctl", "net.ipv4.tcp_wmem=4096 4096 4096"] });
    await t.window();
    await sleep(3000);
    await t.focus();
    await t.clock(true);
    const board = async () => createHash("sha1").update(await t.x("sh", "-c", "import -window root -crop 520x140+570+330 png:- | base64")).digest("hex");
    let stopped = 0;
    await d("run", "-d", "--name", "hall-follow-stuck", "--network", N.net, "--sysctl", "net.ipv4.tcp_rmem=4096 4096 4096", "node:slim", "node", "-e", `const s=require("net").connect(2312,"${t.name}");s.on("connect",()=>s.pause());setInterval(()=>{},1000)`);
    for (let i = 0; i < 60 && stopped === 0; i++) {
      const before = await board();
      await sleep(3000);
      if ((await board()) === before) stopped = (i + 1) * 3;
    }
    ok(stopped === 0 ? "the timer went on for three minutes" : `the timer's clock stood still after about ${stopped} s`, true);
    if (stopped === 0) return;
    await d("kill", "hall-follow-stuck");
    await sleep(3000);
    const before = await board();
    await sleep(2500);
    ok("the listener is ended: the timer goes on", (await board()) !== before);
  },
};
try {
  await lab.network();
  await lab.prepare();
  await parts[process.argv[2]]();
} catch (e) {
  console.error(e, await lab.codes().catch(() => ""));
  await lab.timer(1).shot("stopped-more").catch(() => {});
  process.exitCode = 1;
} finally {
  await lab.clean();
  if (lab.wrong > 0) process.exitCode = 1;
  say(process.exitCode === 1 ? "WRONG" : "all ok");
}
