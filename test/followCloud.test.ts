// SPDX-License-Identifier: GPL-3.0-or-later
import assert from "node:assert/strict";
import fs from "node:fs";
import http from "node:http";
import { describe, test, type TestContext } from "node:test";
import type { AddressInfo } from "node:net";
import { emptyState, Follow, isChild } from "../src/follow.ts";
import { reading } from "../src/followCloud.ts";
import { MatsNow, type LiveMat } from "../src/followLive.ts";
import { followStatusServer } from "../src/followStatus.ts";
import { Listening } from "../src/listening.ts";
import { folder, until } from "./help.ts";
import { clockBytes, FakeProgram, labelBytes, LiveTimer, matchBytes, matchLabel, named, type Who } from "./listen.help.ts";
import type { Label } from "../src/wire.ts";

type Content = { class: number; name: string; athletes: { first: string; last: string; child: boolean }[]; matches: { winner: number | null; points: number; first: number | null }[] };
type Body = { run: string; call: number; program: string; hall: { faults: { code: string }[] }; classes: { class: number; digest: string }[] | null; changed: { digest: string; content: Content }[] };

/** Stands in for CompDesk: keeps what it is sent and says what it lacks. */
class FakeCloud {
  readonly server: http.Server;
  readonly has = new Map<number, { digest: string; content: Content }>();
  readonly calls: Body[] = [];
  readonly live: { run: string; call: number; mats: LiveMat[]; at: number }[] = [];
  answer: number | "hang-up" = 200;
  unreadable = "";
  constructor() {
    this.server = http.createServer((req, res) => {
      let text = "";
      req.on("data", (d: Buffer) => (text += d.toString()));
      req.on("end", () => {
        const say = (code: number, x: unknown) => void res.writeHead(code, { "content-type": "application/json" }).end(JSON.stringify(x));
        if (this.answer === "hang-up") return void req.socket.destroy();
        if (req.url === "/api/devices/pair") return say((JSON.parse(text) as { code: string }).code === "ABC123" ? 201 : 400, { token: "t", deviceId: "d", eventId: "e" });
        if (this.answer !== 200) return say(this.answer, {});
        assert.equal(req.headers.authorization, "Bearer t");
        if (req.url === "/api/device/followed/live") {
          this.live.push({ ...(JSON.parse(text) as { run: string; call: number; mats: LiveMat[] }), at: Date.now() });
          return say(200, { outcome: "saved" });
        }
        const b = JSON.parse(text) as Body;
        this.calls.push(b);
        if (this.unreadable !== "" && b.changed.some((c) => c.content.name === this.unreadable)) return say(400, {});
        for (const c of b.changed) this.has.set(c.content.class, c);
        if (b.classes !== null) for (const c of [...this.has.keys()]) if (!b.classes.some((x) => x.class === c)) this.has.delete(c);
        say(200, { outcome: "saved", missing: (b.classes ?? []).filter((x) => this.has.get(x.class)?.digest !== x.digest).map((x) => x.class) });
      });
    });
  }
  listen = () => new Promise<string>((done) => this.server.listen(0, "127.0.0.1", () => done(`http://127.0.0.1:${String((this.server.address() as AddressInfo).port)}`)));
  first = () => [...this.has.values()][0]?.content;
}
const PEOPLE = [{ last: "PROVNAMN", first: "Örjan", club: "Testbyns Judo", born: 2000 }, { last: "PÅHITT", first: "Ada", club: "Exempel JK", born: 2014 }];

async function hall(t: TestContext) {
  const [program, timer, cloud, data] = [new FakeProgram(PEOPLE), new LiveTimer(), new FakeCloud(), folder()];
  program.tables.matches.push(["10001", "1", "1", "2", "0", "0", "0", "0"]);
  timer.hello = [clockBytes(5, 240)];
  const at = await cloud.listen();
  const ports = { questions: await program.listen(), live: await timer.listen() };
  const open: Listening[] = [];
  const start = () => {
    const h = new Listening({ data, children: "first", version: "0.1.0", cloud: at, internet: [], ports, find: false });
    open.push(h);
    return h;
  };
  t.after(() => {
    for (const h of open) h.close();
    program.close();
    timer.close();
    cloud.server.closeAllConnections();
    cloud.server.close();
  });
  const h = start();
  h.change("127.0.0.1", null, "1=127.0.0.1");
  return { h, start, program, timer, cloud, data, codes: () => h.core.faults.map((f) => f.code) };
}
const won = (first: number) => ["10001", "1", "1", "2", first ? "65536" : "0", first ? "0" : "65536", first ? "10" : "0", first ? "0" : "10"];

// They mostly wait, each for its own programs.
describe("to the cloud", { concurrency: 4 }, () => {
test("sends nothing before it is paired; then all, then only what is new", async (t) => {
  const x = await hall(t);
  await until(() => x.h.cloud?.state === "not-paired" && x.h.core.state.program.link === "ok");
  assert.equal(x.cloud.calls.length, 0);
  assert.equal(await x.h.pair("WRONG"), "pair-code");
  assert.equal(await x.h.pair("ABC123"), null);
  assert.equal(fs.statSync(`${x.data}/follow-pairing.json`).mode & 0o777, 0o600);
  await until(() => x.cloud.first()?.matches.length === 1);
  const c = x.cloud.first();
  assert.deepEqual(c?.athletes.map((a) => [a.first, a.last, a.child]), [["Örjan", "PROVNAMN", false], ["Ada", "", true]]);
  // Nothing that was sent has a child's last name or any year of birth.
  assert.doesNotMatch(JSON.stringify(x.cloud.calls), /PÅHITT|2014|2000/);
  x.program.tables.matches[1] = won(1);
  await until(() => x.cloud.first()?.matches[0]?.winner === 1);
  x.program.tables.matches[1] = won(0);
  await until(() => x.cloud.first()?.matches[0]?.winner === 2);
  const calls = x.cloud.calls.length;
  await new Promise((done) => setTimeout(done, 2500));
  assert.equal(x.cloud.calls.length, calls);
  assert.ok(x.cloud.calls.every((b, i) => i === 0 || b.call > (x.cloud.calls[i - 1]?.call ?? 0)));
});

test("the hall goes on without internet, and the newest is sent afterwards", async (t) => {
  const x = await hall(t);
  await x.h.pair("ABC123");
  await until(() => x.h.cloud?.state === "online" && x.cloud.has.size === 1);
  x.cloud.answer = "hang-up";
  x.program.tables.matches[1] = won(1);
  await until(() => x.h.cloud?.state === "offline");
  await until(() => x.h.core.state.matches["10001#1"]?.firstPoints === 10);
  x.program.tables.matches[1] = won(0);
  await until(() => x.h.core.state.matches["10001#1"]?.secondPoints === 10);
  assert.deepEqual(x.codes(), []);
  x.cloud.answer = 200;
  await until(() => x.cloud.first()?.matches[0]?.winner === 2, 12_000);
});

test("after a restart it goes on, sends only what is lacking, and never says that all is gone", async (t) => {
  const x = await hall(t);
  await x.h.pair("ABC123");
  await until(() => x.cloud.has.size === 1);
  x.h.close();
  x.program.mode = "old";
  const from = x.cloud.calls.length;
  const again = x.start();
  await until(() => x.cloud.calls.length > from);
  assert.equal(x.cloud.calls[from]?.classes, null);
  assert.equal(x.cloud.has.size, 1);
  x.program.mode = "normal";
  await until(() => x.cloud.calls.some((b, i) => i >= from && b.classes?.length === 1), 8_000);
  assert.ok(x.cloud.calls.slice(from).every((b) => b.changed.length === 0));
  // No competition open in JudoShiai: the one people look at stays.
  x.program.tables.classes.splice(1);
  await until(() => Object.keys(again.core.state.classes).length === 0, 8_000);
  await new Promise((done) => setTimeout(done, 2500));
  assert.equal(x.cloud.has.size, 1);
});

test("one category that CompDesk cannot read does not stop the others", async (t) => {
  const x = await hall(t);
  for (const n of [2, 3]) x.program.tables.classes.push([`1000${String(n)}`, `Trial ${String(n)}`, "1", "1", "0", "0", "0"]);
  x.cloud.unreadable = "Trial 2";
  await x.h.pair("ABC123");
  await until(() => x.cloud.has.size === 2 && x.codes().includes("CLOUD-4"));
  x.cloud.unreadable = "";
  const row = x.program.tables.classes[2];
  if (row !== undefined) row[2] = "2";
  await until(() => x.cloud.has.size === 3 && !x.codes().includes("CLOUD-4"), 12_000);
});

test("says when the pairing has ended or nothing is to be followed, and can be paired again on its page", async (t) => {
  const x = await hall(t);
  await x.h.pair("ABC123");
  await until(() => x.h.cloud?.state === "online");
  x.cloud.answer = 401;
  x.program.tables.matches[1] = won(1);
  await until(() => x.codes().includes("CLOUD-2"));
  x.cloud.answer = 409;
  const server = followStatusServer(x.h, () => ({ port: 1, ok: true, addresses: [], watching: new Map() }));
  await new Promise<void>((done) => server.listen(0, "127.0.0.1", done));
  t.after(() => server.close());
  const page = `http://127.0.0.1:${String((server.address() as AddressInfo).port)}`;
  const res = await fetch(`${page}/pair`, { method: "POST", redirect: "manual", headers: { origin: page, "content-type": "application/x-www-form-urlencoded" }, body: "code=ABC123" });
  assert.equal(res.status, 303);
  // The page itself asks for the answer, in codes it has words for.
  const post = async (path: string, body: string) => (await fetch(`${page}${path}`, { method: "POST", headers: { origin: page, accept: "application/json", "content-type": "application/x-www-form-urlencoded" }, body })).json() as Promise<unknown>;
  assert.deepEqual(await post("/pair", "code=wrong"), { said: "pair-code" });
  assert.deepEqual(await post("/settings", "judoshiai=here"), { said: "bad-address" });
  assert.deepEqual(await post("/settings", "timers=1"), { said: "bad-timers" });
  await until(() => x.codes().includes("CLOUD-3") && !x.codes().includes("CLOUD-2"));
});

test("names: an unknown age is a child's, and broken text is mended", () => {
  const s = emptyState(0);
  s.classes[1] = { index: 1, name: "A\ud800\0", mat: 1, group: 0, system: 0, count: 2, table: 0 };
  s.athletes[11] = { index: 11, last: "Provnamn", first: "Bo", club: "x".repeat(300), country: "", born: 0, category: "A\ud800\0" };
  s.matches["1#1"] = { category: 1, number: 1, first: 11, second: 1, firstScore: 0, secondScore: 0, firstPoints: 10, secondPoints: 0 };
  type Out = Content & { athletes: { club: string }[] };
  const read = (children: "first" | "full" | "none") => reading(s, children, 2027).classes[0]?.content as Out;
  assert.equal(read("first").name, "A\ufffd");
  assert.equal(read("first").athletes[0]?.club.length, 200);
  assert.deepEqual((["first", "full", "none"] as const).map((c) => { const a = read(c).athletes[0]; return [a?.first, a?.last, a?.child]; }), [["Bo", "", true], ["Bo", "Provnamn", true], ["", "", true]]);
});

test("young: under 18 by the year of birth, or not known; the year itself is never sent", () => {
  const s = emptyState(0);
  s.classes[7] = { index: 7, name: "A", mat: 1, group: 0, system: 0, count: 4, table: 0 };
  for (const [i, born] of [2008, 2009, 2014, 0].entries()) s.athletes[10 + i] = { index: 10 + i, last: "L", first: "F", club: "", country: "", born, category: "A" };
  const content = reading(s, "full", 2027).classes[0]?.content as { athletes: { child: boolean; young: boolean }[] };
  assert.deepEqual(content.athletes.map((a) => [a.child, a.young]), [[false, false], [false, true], [true, true], [true, true]]);
  assert.ok(!/2008|2009|2014|born/.test(JSON.stringify(content)));
});

test("an empty place is told as empty, and one that is not decided yet as unknown", () => {
  const s = emptyState(0);
  const match = (number: number, first: number, second: number) => ({ category: 7, number, first, second, firstPoints: 0, secondPoints: 0, firstScore: 0, secondScore: 0 });
  Object.assign(s, { classes: { 7: { index: 7, name: "U15-55", mat: 1, group: 1, system: 0, table: 0, count: 9 } }, athletes: { 10: { index: 10, last: "A", first: "B", born: 2000, club: "", country: "", category: "U15-55" } } });
  Object.assign(s.matches, { "7#1": match(1, 10, 1), "7#2": match(2, 10, 0) });
  const [c] = reading(s, "full", 2026).classes as { content: { matches: { first: number | null; second: number | null }[] } }[];
  assert.deepEqual(c?.content.matches.map((m) => [m.first, m.second]), [[10, 1], [10, null]]);
});

test("under 13 by the year of birth: a child through the year they turn 13", () => {
  assert.deepEqual([2013, 2014, 2015, 0].map((born) => isChild(born, 2027)), [false, true, true, true]);
});

const lines = (n: number) => [{ category: "Trial A8", number: n, ...Object.fromEntries(PEOPLE.map((p, i) => [`comp${String(i + 1)}`, { last: p.last, first: p.first, club: p.club, country: "SWE" }])) }];

test("the score goes to CompDesk as it happens, by the match's number and without any name", async (t) => {
  const x = await hall(t);
  x.program.queue[1] = lines(4);
  const [a, b] = PEOPLE as unknown as [Who, Who];
  await x.h.pair("ABC123");
  await until(() => x.h.cloud?.state === "online" && x.h.core.state.boards[1]?.link === "up" && x.h.core.state.queue[1]?.length === 1, 12_000);
  const live = () => x.cloud.live.at(-1)?.mats[0];
  x.timer.send(matchBytes(5, "Trial A8", a, b), labelBytes(5, 131));
  await until(() => live()?.phase === "next");
  x.timer.send(labelBytes(5, 132), clockBytes(5, 200), labelBytes(5, 138, [0, 1, 0, 0, 0, 0, 0, 1, 0, 0]));
  await until(() => live()?.phase === "live");
  const m = live();
  assert.deepEqual([m?.mat, m?.class, m?.number], [1, 10001, 4]);
  assert.ok(m?.phase === "live" && m.first[1] === 1 && m.clock === 200);
  x.timer.send(labelBytes(5, 140, [5, 2, 7, 1, 16]), labelBytes(5, 142, [1, 1]));
  await until(() => live()?.phase === "rest");
  assert.deepEqual(live(), { mat: 1, class: 10001, number: 4, phase: "rest", side: 2, clock: 327 });
  // Nothing new: only a sign of life each fourth second.
  const calls = x.cloud.live.length;
  await new Promise((done) => setTimeout(done, 2_500));
  assert.ok(x.cloud.live.length - calls <= 1);
  // A match that JudoShiai's list does not have is not guessed.
  x.program.queue[1] = [];
  await until(() => x.cloud.live.at(-1)?.mats.length === 0, 8_000);
  assert.doesNotMatch(JSON.stringify(x.cloud.live), /PROVNAMN|Örjan|PÅHITT|Ada|Judo/);
  assert.ok(x.cloud.live.every((c, i) => i === 0 || c.call > (x.cloud.live[i - 1]?.call ?? 0)));
});

test("the winner is told by the match that was won, also when it has left the list", () => {
  const f = new Follow("first", emptyState(0));
  const mats = new MatsNow();
  const [one, two] = PEOPLE as unknown as [Who, Who];
  const [a, b] = [named(one), named(two)];
  f.take({ t: 0, k: "classes", changed: [{ index: 10001, name: "Trial A8", mat: 1, group: 1, system: 3, table: 0, count: 8 }], gone: [] });
  f.take({ t: 0, k: "queue", mat: 1, queue: [{ category: "Trial A8", number: 4, first: a, second: b }] });
  f.take({ t: 0, k: "timer", mat: 1, up: true, format: 5 });
  const say = (label: Label) => f.take({ t: 1_000, k: "label", mat: 1, label });
  say(matchLabel("Trial A8", one, two));
  say({ is: "points", first: [1, 0, 0, 0], second: [0, 0, 0, 0] });
  assert.equal(mats.read(f, 1_000)[0]?.phase, "live");
  say({ is: "winner", side: 1 });
  f.take({ t: 1_100, k: "queue", mat: 1, queue: [] });
  assert.deepEqual(mats.read(f, 1_200), [{ mat: 1, class: 10001, number: 4, phase: "win", winner: 1, method: "ippon" }]);
});
});
