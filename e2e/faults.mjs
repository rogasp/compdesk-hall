// SPDX-License-Identifier: GPL-3.0-or-later
// Causes each fault of docs/faults.md on purpose in the hall of lab.mjs, and looks at what the page
// says. Usage: node e2e/faults.mjs [only-this-part]
// Needs an image hall-follow-tools: judoshiai-442 with iptables, for the firewall of the other computers.
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import * as lab from "./lab.mjs";
const { d, N, ok, out, quiet, say, sleep, until } = lab;
const only = process.argv[2];
const TABLE = [];

const firewall = (name, ...rule) => d("run", "--rm", "--network", `container:${name}`, "--cap-add", "NET_ADMIN", "--entrypoint", "iptables", "hall-follow-tools", ...rule);
const strip = async (mat) => (await lab.status()).mats.find((m) => m.mat === mat)?.view.phase;
/** The fault stands on the page, alone if `alone`, and the check of the hall stops at it. */
async function page(how, code, { check = code, seconds = 40, alone = true } = {}) {
  let last = [];
  const at = Date.now();
  await until(code, async () => (last = await lab.codes()).includes(code), seconds).catch(() => {});
  const after = ((Date.now() - at) / 1000).toFixed(1);
  let found = "";
  if (check) {
    const { steps } = await (await lab.press("/check")).json();
    found = steps.find((x) => x.state === "fault")?.code ?? "none";
  }
  const yes = last.includes(code) && (!alone || last.length === 1) && (!check || code.startsWith(found) || found === check);
  ok(`${how}: the page says ${last.join(", ")} after ${after} s${check ? `, the check ${found}` : ""}`, yes);
  TABLE.push({ how, page: last, after, check: found });
}
const well = (seconds = 60) => until("everything works again", async () => { const s = await lab.status(); return s.faults.length === 0 && s.program.link === "ok" && s.mats.length === 2 && s.mats.every((m) => m.link === "up"); }, seconds);
const fake = (name, server, port, answer) => d("run", "-d", "--name", name, "--network", N.net, "node:slim", "node", "-e", `
  const g=require("dgram").createSocket({type:"udp4",reuseAddr:true});g.bind(1900,()=>{g.addMembership("239.255.255.250");setInterval(()=>g.send("NOTIFY * HTTP/1.1\\r\\nSERVER:Linux/1 UPnP/1.0 ${server}\\r\\n\\r\\n",1900,"239.255.255.250"),1000)});
  ${answer}.listen(${port})`);

const parts = {
  async program() {
    // The password of an earlier run is saved there.
    fs.rmSync(path.join(out, "data", "settings.json"), { force: true });
    await lab.startHall();
    await page("nothing is started but our program", "JS-1");
    await fake("hall-follow-old", "JudoShiai/2.0", 8088, `require("http").createServer((q,s)=>{s.writeHead(404);s.end()})`);
    await page("a program that says it is JudoShiai 2.0 and does not know our question", "JS-5");
    await d("rm", "-f", "hall-follow-old");
    await until("forgotten", async () => (await lab.codes()).join() === "JS-1", 60);
    // The password "hemligt", as JudoShiai's own dialog saves it.
    const { crc32 } = await import("node:zlib");
    await lab.startMain(`[preferences]\\nwebpassword=${crc32("hemligt") | 0}\\n`);
    await page("JudoShiai has a password that we do not have", "JS-4");
    await lab.press("/settings", { password: "fel" });
    await sleep(1500);
    await page("a wrong password is typed", "JS-4");
    await lab.press("/settings", { password: "hemligt" });
    await until("the right password", async () => (await lab.status()).program.link === "ok");
    ok("the right password: connected", true);
    await page("no timer is started", "TIMER-1 mat 1", { alone: false, check: "TIMER-1" });
    await lab.startMain();
    await lab.startHall();
    await until("connected", async () => (await lab.status()).program.link === "ok");
    await firewall(N.main, "-A", "INPUT", "-p", "tcp", "--dport", "8088", "-j", "DROP");
    await page("JudoShiai's computer gets a firewall during the competition", "JS-6", { alone: false });
    await page("the same firewall, a while later", "JS-2", { alone: false, seconds: 60 });
    await lab.startHall();
    await page("the firewall is there from the start", "JS-2", { alone: false });
    await firewall(N.main, "-F");
    await firewall(N.main, "-A", "INPUT", "-p", "tcp", "--dport", "8088", "-j", "REJECT", "--reject-with", "tcp-reset");
    await lab.startHall();
    await page("the part of JudoShiai that answers is closed", "JS-3", { alone: false });
  },
  async timers() {
    await lab.startMain();
    await lab.startHall();
    const [a, b] = [lab.timer(1), lab.timer(2)];
    await b.start();
    await page("only mat 2 has a timer", "TIMER-1 mat 1", { check: "TIMER-1" });
    await a.start({ ini: "", options: "-t 1" });
    await page("mat 1's timer got its mat only when it was started", "TIMER-8", { alone: false });
    await a.start();
    await well();
    await quiet("rm", "-f", N.hall);
    for (const [rule, code, how] of [[["DROP"], "TIMER-2", "a firewall on mat 1's computer"], [["REJECT", "--reject-with", "tcp-reset"], "TIMER-3", "the listening part of mat 1's timer is closed"]]) {
      await firewall(a.name, "-A", "INPUT", "-p", "tcp", "--dport", "2312", "-j", ...rule);
      await lab.startHall();
      await page(how, `${code} mat 1`, { check: code });
      await firewall(a.name, "-F");
    }
    await well();
    await quiet("rm", "-f", N.hall);
    await d("run", "-d", "--name", "hall-follow-four", "--network", N.net, "node:slim", "node", "-e", `for(let i=0;i<4;i++)require("net").connect(2312,"${a.name}").on("data",()=>{})`);
    await sleep(2000);
    await lab.startHall();
    await page("four others listen to mat 1's timer", "TIMER-5 mat 1", { check: "TIMER-5" });
    await d("rm", "-f", "hall-follow-four");
    await well();
    ok("a place is free again: connected by itself", true);
    const extra = lab.timer(1, "hall-follow-extra");
    await extra.start();
    await page("a second timer is set to mat 1", "TIMER-7 mat 1", { check: "TIMER-7" });
    await quiet("rm", "-f", "hall-follow-extra");
    await well(80);
    await quiet("rm", "-f", a.name, b.name);
    const was = (await lab.status()).mats.map((m) => m.address);
    await b.start({ docker: ["--ip", was[0]] });
    await a.start({ docker: ["--ip", was[1]] });
    await until("the two computers have changed mats", async () => {
      const s = await lab.status();
      return s.faults.length === 0 && s.mats.length === 2 && s.mats.every((m) => m.link === "up" && m.view.phase === "next") && s.mats[0].match?.category === "Trial A8" && s.mats[1].match?.category === "Trial B5";
    }, 60);
    const is = (await lab.status()).mats.map((m) => m.address);
    ok(`two computers change mats: followed on the right mat (${was} is now ${is})`, was[0] === is[1] && was[1] === is[0]);
    await d("exec", "-d", "-e", "DISPLAY=:9", b.name, "sh", "-c", "mkdir -p /tmp/h; printf '[preferences]\\ntatami=3\\n' > /tmp/h/judotimer.ini; XDG_DATA_HOME=/tmp/h exec /build/judotimer/obj-linux/judotimer");
    await page("two timers on one computer", "TIMER-3 mat 2", { check: "TIMER-3", alone: false });
    await quiet("rm", "-f", b.name);
    await until("both forgotten", async () => !(await lab.codes()).some((c) => c.startsWith("TIMER-3")), 60);
    await fake("hall-follow-new", "JudoTimer tatami=2 master/9.0", 2312, `require("net").createServer(s=>{s.on("error",()=>{});const b=Buffer.alloc(300);b[0]=9;b[1]=13;s.write(Buffer.concat([Buffer.from([255,253]),b,Buffer.from([255,252])]))})`);
    await page("a timer that speaks in an unknown way", "TIMER-4 mat 2", { check: "TIMER-4", seconds: 70, alone: false });
    await d("rm", "-f", "hall-follow-new");
  },
  async signal() {
    await lab.startMain();
    fs.rmSync(path.join(out, "data"), { recursive: true, force: true });
    await lab.startHall();
    const [a] = await lab.pair();
    await well();
    const running = async () => {
      // A timer whose clock runs before its first match has come takes no match.
      await until("a match on the timer", async () => ["next", "live"].includes(await strip(1)));
      // The window with the names may come up after the first look.
      await until("the score on the strip", async () => {
        await a.focus();
        await a.clock(true);
        await sleep(1500);
        return (await strip(1)) === "live";
      });
      await a.key("F2");
      await sleep(1200);
    };
    await running();
    await d("pause", a.name);
    await page("mat 1's computer freezes while the clock runs", "TIMER-6 mat 1", { check: "TIMER-6" });
    ok("the strip says in progress, without the score", (await strip(1)) === "lost", await strip(1));
    await d("unpause", a.name);
    await well();
    ok("the signal is back: the score is on the strip again", (await until("live", async () => (await strip(1)) === "live")));
    await d("network", "disconnect", N.net, a.name);
    await page("the cable to mat 1 is pulled", "TIMER-6 mat 1", { check: "TIMER-6" });
    ok("the strip says in progress, without the score", (await strip(1)) === "lost", await strip(1));
    await d("network", "connect", N.net, a.name);
    await well();
    await d("pause", N.main);
    await page("JudoShiai hangs", "JS-7", { seconds: 60 });
    ok("the strip goes on without JudoShiai", (await strip(1)) === "live", await strip(1));
    await d("unpause", N.main);
    await well();
    await d("kill", N.main);
    await page("JudoShiai is stopped", "JS-6", { seconds: 60 });
    await sleep(1500);
    await lab.press("/report");
    const file = fs.readdirSync(path.join(out, "data/reports")).at(-1);
    const text = fs.readFileSync(path.join(out, "data/reports", file), "utf8");
    ok(`the error report (${Math.round(text.length / 1024)} KB) has no name or club`, !/PROVNAMN|TESTSSON|EXEMPEL|WEISS|DEMO|FIKTIV|HITT|LILLPROV|PROVDOTTER|Testbyns|Dojo|Exempel|Trial|Milo|Otto|Nils/.test(text));
    const played = execFileSync("node", ["src/replay.ts", path.join(out, "data/reports", file)], { cwd: lab.here, encoding: "utf8" });
    fs.writeFileSync(path.join(out, "replay.txt"), played);
    ok("the report played again on another computer gives the same", played.includes("The same as in the hall.") && played.includes("TIMER-6 mat 1") && played.includes("JS-7"));
  },
  async here() {
    await lab.startMain();
    // A disk of one megabyte that somebody fills.
    await quiet("rm", "-f", N.hall);
    await d("volume", "rm", "-f", "hall-follow-small").catch(() => {});
    await d("volume", "create", "--driver", "local", "-o", "type=tmpfs", "-o", "device=tmpfs", "-o", `o=size=1m,uid=${process.getuid()}`, "hall-follow-small");
    await lab.startHall("--strip-port", "4390");
    await page("another program has the strip's port", "STRIP-1", { check: "", alone: false });
    await lab.startHall("--data", "/small", ["-v", "hall-follow-small:/small"]);
    await until("connected", async () => (await lab.status()).program.link === "ok");
    await lab.pair();
    await well();
    await lab.noInternet();
    await lab.press("/check");
    ok("all works but the internet: the check says so", /NET-2/.test(await (await fetch(`${lab.STATUS}/`)).text()));
    await d("exec", N.hall, "sh", "-c", "head -c 2000000 /dev/zero > /small/full; true");
    await lab.press("/check");
    await page("the disk is full", "DISK-1");
    await d("exec", N.hall, "rm", "/small/full");
    await well();
    ok("room again: the fault goes away by itself", true);
    await d("network", "disconnect", N.net, N.hall);
    const codes = await until("no network", async () => {
      const s = JSON.parse(await d("exec", N.hall, "node", "-e", "fetch('http://127.0.0.1:4380/status.json').then(r=>r.text()).then(t=>console.log(t))"));
      return s.faults.some((f) => f.code === "NET-1") ? s.faults.map((f) => f.code) : null;
    });
    ok(`our computer's cable is pulled: the page says ${codes.join(", ")}`, codes[0] === "NET-1" || codes.includes("NET-1"));
    TABLE.push({ how: "our computer's cable is pulled", page: codes });
    await quiet("rm", "-f", N.hall);
    await d("volume", "rm", "hall-follow-small");
  },
};
try {
  await lab.network();
  if (!fs.existsSync(path.join(out, "start.shi"))) await lab.prepare();
  for (const [name, part] of Object.entries(parts)) {
    if (only !== undefined && only !== name) continue;
    say(`--- ${name}`);
    for (const n of [N.main, N.hall, N.t(1), N.t(2)]) await quiet("rm", "-f", n);
    await part();
  }
} catch (e) {
  console.error(e, await lab.codes().catch(() => ""));
  process.exitCode = 1;
} finally {
  fs.writeFileSync(path.join(out, `faults${only ? `-${only}` : ""}.json`), JSON.stringify(TABLE, null, 1));
  await lab.clean();
  await quiet("volume", "rm", "hall-follow-small");
  if (lab.wrong > 0) process.exitCode = 1;
  say(process.exitCode === 1 ? "WRONG" : "all ok");
}
