// SPDX-License-Identifier: GPL-3.0-or-later
import assert from "node:assert/strict";
import fs from "node:fs";
import http from "node:http";
import net from "node:net";
import { spawn } from "node:child_process";
import { test, type TestContext } from "node:test";
import type { AddressInfo } from "node:net";
import { followStatusServer } from "../src/followStatus.ts";
import { Listening } from "../src/listening.ts";
import { Program, QUESTIONS } from "../src/program.ts";
import { Strip } from "../src/strip.ts";
import { folder, until } from "./help.ts";
import { clockBytes, FakeProgram, labelBytes, LiveTimer, matchBytes } from "./listen.help.ts";

const A = { last: "PROVNAMN", first: "Örjan", club: "Testbyns Judo", born: 2000 };
const B = { last: "PÅHITT", first: "Ada", club: "Exempel JK", born: 2014 };

async function hall(t: TestContext, change: (p: FakeProgram, timer: LiveTimer) => void = () => {}) {
  const [program, timer] = [new FakeProgram([A, B]), new LiveTimer()];
  program.queue[1] = [{ category: "Trial A8", number: 1, comp1: { last: A.last, first: A.first, club: A.club, country: "SWE" }, comp2: { last: B.last, first: B.first, club: B.club, country: "SWE" } }];
  timer.hello = [matchBytes(5, "Trial A8", A, B), labelBytes(5, 131), labelBytes(5, 132), clockBytes(5, 240)];
  change(program, timer);
  const ports = { questions: await program.listen(), live: await timer.listen() };
  const data = folder();
  const h = new Listening({ data, children: "first", version: "0.1.0", cloud: "", internet: ["127.0.0.1:1"], ports, find: false });
  t.after(() => {
    h.close();
    program.close();
    timer.close();
  });
  assert.equal(h.change("127.0.0.1", null, "1=127.0.0.1"), null);
  return { h, program, timer, data, codes: () => h.core.faults.map((f) => f.code), view: () => h.core.view(1, Date.now()) };
}

test("listens, and asks only what is on the list", async (t) => {
  const x = await hall(t);
  await until(() => x.h.core.matchOn(1) !== null && x.view().phase === "live");
  x.timer.send(labelBytes(5, 138, [0, 1, 0, 0, 0, 0, 0, 0, 0, 0]));
  await until(() => JSON.stringify(x.view()).includes("[0,1,0,0]"));
  x.program.tables.matches.push(["10001", "1", "1", "2", "65536", "0", "10", "0"]);
  await until(() => Object.keys(x.h.core.state.matches).length === 1);
  x.program.tables.matches[1] = ["10001", "1", "1", "2", "0", "65536", "0", "10"];
  await until(() => x.h.log.recent.some((l) => l.code === "corrected" && l.winner === "second"));
  const allowed = new Set<unknown>(Object.values(QUESTIONS));
  for (const q of x.program.asked) assert.ok(q["op"] === "matches" || (q["op"] === "sql" && allowed.has(q["cmd"])), JSON.stringify(q));
  for (const sql of Object.values(QUESTIONS)) assert.ok(/^select [^;]*$/.test(sql));
});

test("names a wrong password, a too old version and an answer that is not one", async (t) => {
  const x = await hall(t, (p) => (p.password = "hemligt"));
  await until(() => x.codes().includes("JS-4"));
  assert.equal((await x.h.check()).find((s) => s.state === "fault")?.code, "JS-4");
  x.h.change("127.0.0.1", "hemligt", "1=127.0.0.1");
  await until(() => x.codes().length === 0);
  assert.equal(fs.statSync(`${x.data}/settings.json`).mode & 0o777, 0o600);
  x.program.mode = "old";
  await until(() => x.codes().includes("JS-5"));
  x.program.mode = "broken";
  await until(() => x.h.core.state.program.link === "JS-5");
  assert.ok(!JSON.stringify([x.h.log.recent, x.h.report()]).includes("hemligt"));
});

test("a password that has worked is not called wrong because JudoShiai hangs up for a moment", async (t) => {
  const fake = new FakeProgram([A, B]);
  fake.password = "hemligt";
  const said: string[] = [];
  const program = new Program("127.0.0.1", "hemligt", (x) => x.k === "program" && said.push(x.link), await fake.listen());
  program.trustMs = 1_500;
  t.after(() => {
    program.close();
    fake.close();
  });
  await until(() => said.at(-1) === "ok");
  // As when it is busy: no answer, only a hang-up.
  fake.password = "x";
  await until(() => said.at(-1) !== "ok");
  assert.equal(said.at(-1), "JS-7");
  await assert.rejects(program.probe(), { code: "JS-7" });
  fake.password = "hemligt";
  await until(() => said.at(-1) === "ok");
  assert.ok(!said.includes("JS-4"));
  // Changed in JudoShiai during the competition: then it is said, a little later.
  fake.password = "nytt";
  await until(() => said.at(-1) === "JS-4", 8_000);
  assert.deepEqual(said, ["ok", "JS-7", "ok", "JS-7", "JS-4"]);
  // Another one is typed: that one has never worked, so it is said at once.
  program.password = "fel";
  await assert.rejects(program.probe(), { code: "JS-4" });
});

test("names a timer whose four places are taken, and takes one when it is free", async (t) => {
  const x = await hall(t, (_, timer) => (timer.places = 0));
  await until(() => x.codes().includes("TIMER-5"));
  x.timer.places = 4;
  await until(() => x.codes().length === 0, 8000);
});

test("names a timer that speaks in an unknown way", async (t) => {
  const strange = labelBytes(5, 131);
  strange.writeUInt8(9, 2);
  const x = await hall(t, (_, timer) => (timer.hello = [strange]));
  await until(() => x.codes().includes("TIMER-4"));
});

test("a timer that stops takes the score off the strip, and one that never answered is told apart", async (t) => {
  const x = await hall(t);
  await until(() => x.view().phase === "live" && x.h.core.matchOn(1) !== null);
  x.timer.close();
  await until(() => x.codes().includes("TIMER-6") && x.view().phase === "lost");
  const y = await hall(t, (_, timer) => void timer);
  y.timer.close();
  await until(() => y.codes().some((c) => c === "TIMER-3" || c === "TIMER-6"));
});

test("the check goes in order, stops at the first fault, and tests the disk without internet", async (t) => {
  const x = await hall(t);
  await until(() => x.codes().length === 0 && x.h.core.matchOn(1) !== null && x.h.core.state.boards["1"]?.link === "up");
  assert.deepEqual((await x.h.check()).map((s) => `${s.what}: ${s.code ?? s.state}`), [
    "This computer's network: ok", "JudoShiai: ok", "Mat 1: JudoTimer: ok", "This computer's disk: ok", "Internet: NET-2", "CompDesk: not-used",
  ]);
  // A file where the folder should be: nothing can be saved.
  fs.rmSync(x.data, { recursive: true });
  fs.writeFileSync(x.data, "");
  assert.deepEqual((await x.h.check()).map((s) => s.code ?? s.state), ["ok", "ok", "ok", "DISK-1", "not-tested", "not-used"]);
  await until(() => x.codes().includes("DISK-1"));
  assert.ok(x.h.log.recent.length > 0);
});

test("tells no internet from a cloud that does not answer", async (t) => {
  const program = new FakeProgram([A, B]);
  const [port, internet, sick] = [await program.listen(), net.createServer().listen(0, "127.0.0.1"), http.createServer((_, res) => res.writeHead(503).end()).listen(0, "127.0.0.1")];
  await until(() => internet.listening && sick.listening);
  const at = (s: { address(): unknown }) => `127.0.0.1:${String((s.address() as AddressInfo).port)}`;
  const timer = new LiveTimer();
  timer.hello = [clockBytes(5, 240)];
  const h = new Listening({ data: folder(), children: "first", version: "0.1.0", cloud: `http://${at(sick)}`, internet: [at(internet)], ports: { questions: port, live: await timer.listen() }, find: false });
  t.after(() => {
    h.close();
    program.close();
    timer.close();
    internet.close();
    sick.close();
  });
  h.change("127.0.0.1", null, "1=127.0.0.1");
  await until(() => h.core.state.boards["1"]?.link === "up" && h.core.state.program.link === "ok");
  assert.deepEqual((await h.check()).slice(-2).map((s) => s.code ?? s.state), ["ok", "CLOUD-1"]);
});

const get = (port: number, path: string, options: http.RequestOptions = {}) =>
  new Promise<{ status: number; body: string }>((done, fail) => {
    http.request({ host: "127.0.0.1", port, path, ...options }, (res) => {
      let body = "";
      res.on("data", (d: Buffer) => (body += d.toString()));
      res.on("end", () => done({ status: res.statusCode ?? 0, body }));
    }).on("error", fail).end();
  });

test("the stream's address gives the strip and nothing else", async (t) => {
  const x = await hall(t);
  const strip = new Strip(() => x.view());
  x.h.onChange = () => strip.update();
  await strip.listen(0, "127.0.0.1");
  t.after(() => strip.close());
  const port = (strip.server.address() as AddressInfo).port;
  for (const p of ["/mat/1", "/strip.js", "/strip.css", "/barlow-condensed-latin-700.woff2"]) assert.equal((await get(port, p)).status, 200, p);
  for (const p of ["/", "/status.json", "/now", "/mat/", "/mat/0", "/mat/1/x", "/settings.json", "/../package.json", "/%2e%2e/package.json", "/constructor", "/log"]) assert.equal((await get(port, p)).status, 404, p);
  for (const method of ["POST", "PUT", "DELETE"]) assert.equal((await get(port, "/mat/1", { method })).status, 405);
  assert.equal((await get(port, "/mat/1", { headers: { host: "evil.example.com" } })).status, 403);
  assert.equal((await get(port, "/mat/1", { headers: { host: "192.168.1.20:4382" } })).status, 200);

  await until(() => x.view().phase === "live");
  const got: string[] = [];
  const req = http.get({ host: "127.0.0.1", port, path: "/mat/1/live" }, (res) => res.on("data", (d: Buffer) => got.push(d.toString())));
  req.on("error", () => {});
  await until(() => got.join("").includes('"phase":"live"') && got.join("").includes("event: beat"));
  x.timer.send(labelBytes(5, 138, [0, 0, 1, 0, 0, 0, 0, 0, 0, 0]));
  await until(() => got.join("").includes("[0,0,1,0]"));
  assert.ok(got.join("").includes("Ada") && !got.join("").includes("PÅHITT"), "a child's surname never leaves this computer");
  req.destroy();
});

test("the status page opens only on this computer, and its buttons only from the page itself", async (t) => {
  const x = await hall(t);
  const server = followStatusServer(x.h, () => ({ port: 4382, ok: false, addresses: ["192.168.1.20"], watching: new Map() })).listen(0, "127.0.0.1");
  await until(() => server.listening);
  t.after(() => server.close());
  const port = (server.address() as AddressInfo).port;
  const own = `http://127.0.0.1:${String(port)}`;
  assert.equal((await get(port, "/", { headers: { host: "evil.example.com" } })).status, 403);
  assert.equal((await get(port, "/check", { method: "POST" })).status, 403);
  await until(() => x.h.core.matchOn(1) !== null);
  const now = JSON.parse((await get(port, "/status.json")).body) as { strip: { port: number; addresses: string[]; flags: string }; faults: { code: string }[] };
  assert.deepEqual([now.strip, now.faults.some((f) => f.code === "STRIP-1")], [{ port: 4382, addresses: ["192.168.1.20"], flags: "auto" }, true]);
  // Without CompDesk there is no guide and no live page: how it is today comes first.
  assert.equal((await get(port, "/")).status, 303);
  assert.equal((await get(port, "/live")).status, 404);
  for (const p of ["today", "people", "stream", "help"]) {
    const { body } = await get(port, `/${p}`);
    assert.ok(body.includes(`/${p}.js`) && body.includes("/shell.js") && !body.includes("data-cloud"), p);
    assert.equal((await get(port, `/${p}.js`)).status, 200);
  }
  assert.equal((await get(port, "/shell.js")).status, 200);
  const post = async (path: string) => (await get(port, path, { method: "POST", headers: { host: `127.0.0.1:${String(port)}`, origin: own } })).status;
  assert.equal(await post("/check"), 303);
  const checked = await get(port, "/check", { method: "POST", headers: { host: `127.0.0.1:${String(port)}`, origin: own, accept: "application/json" } });
  assert.ok((JSON.parse(checked.body) as { steps: { id: string; code?: string }[] }).steps.some((s) => s.id === "internet" && s.code === "NET-2"));
  assert.equal(await post("/report"), 303);
  const [file] = fs.readdirSync(`${x.data}/reports`);
  assert.ok(file !== undefined && !/PROVNAMN|PÅHITT|Testbyns/.test(fs.readFileSync(`${x.data}/reports/${file}`, "utf8")));
});

test("a program that hangs dies by itself, so that the timers go on", async () => {
  const watchdog = new URL("../src/watchdog.ts", import.meta.url).href;
  const file = `${folder()}/hangs.mjs`;
  fs.writeFileSync(file, `import { watch } from ${JSON.stringify(watchdog)}; watch(); setTimeout(() => { for (;;); }, 300);`);
  const child = spawn(process.execPath, [file]);
  const start = Date.now();
  const signal = await new Promise((done) => child.on("exit", (_, s) => done(s)));
  assert.equal(signal, "SIGKILL");
  assert.ok(Date.now() - start < 9000);
});
