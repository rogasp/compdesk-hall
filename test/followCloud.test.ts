// SPDX-License-Identifier: GPL-3.0-or-later
import assert from "node:assert/strict";
import fs from "node:fs";
import http from "node:http";
import { test, type TestContext } from "node:test";
import type { AddressInfo } from "node:net";
import { emptyState, isChild } from "../src/follow.ts";
import { reading } from "../src/followCloud.ts";
import { followStatusServer } from "../src/followStatus.ts";
import { Listening } from "../src/listening.ts";
import { folder, until } from "./help.ts";
import { FakeProgram, LiveTimer } from "./listen.help.ts";

type Content = { class: number; name: string; athletes: { first: string; last: string; child: boolean }[]; matches: { winner: number | null; points: number; first: number | null }[] };
type Body = { run: string; call: number; program: string; hall: { faults: { code: string }[] }; classes: { class: number; digest: string }[] | null; changed: { digest: string; content: Content }[] };

/** Stands in for CompDesk: keeps what it is sent and says what it lacks, by the rules in S2.38. */
class FakeCloud {
  readonly server: http.Server;
  readonly has = new Map<number, { digest: string; content: Content }>();
  readonly calls: Body[] = [];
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
  return { h, start, program, cloud, data, codes: () => h.core.faults.map((f) => f.code) };
}
const won = (first: number) => ["10001", "1", "1", "2", first ? "65536" : "0", first ? "0" : "65536", first ? "10" : "0", first ? "0" : "10"];

test("sends nothing before it is paired; then all, then only what is new", async (t) => {
  const x = await hall(t);
  await until(() => x.h.cloud?.state === "not-paired" && x.h.core.state.program.link === "ok");
  assert.equal(x.cloud.calls.length, 0);
  assert.match((await x.h.pair("WRONG")) ?? "", /code was wrong/);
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
  assert.match(await (await fetch(page)).text(), /Pairing code from CompDesk/);
  const res = await fetch(`${page}/pair`, { method: "POST", redirect: "manual", headers: { origin: page, "content-type": "application/x-www-form-urlencoded" }, body: "code=ABC123" });
  assert.equal(res.status, 303);
  await until(() => x.codes().includes("CLOUD-3") && !x.codes().includes("CLOUD-2"));
  assert.doesNotMatch(await (await fetch(page)).text(), /Pairing code from CompDesk/);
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

test("under 13 by the year of birth: a child through the year they turn 13", () => {
  assert.deepEqual([2013, 2014, 2015, 0].map((born) => isChild(born, 2027)), [false, true, true, true]);
});
