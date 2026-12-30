// SPDX-License-Identifier: GPL-3.0-or-later
import assert from "node:assert/strict";
import fs from "node:fs";
import type { AddressInfo } from "node:net";
import path from "node:path";
import { test, type TestContext } from "node:test";
import { Dark } from "../src/dark.ts";
import { reading } from "../src/followCloud.ts";
import { followStatusServer } from "../src/followStatus.ts";
import { Hidden } from "../src/hidden.ts";
import { Listening } from "../src/listening.ts";
import { Strip } from "../src/strip.ts";
import { folder, until } from "./help.ts";
import { clockBytes, FakeProgram, labelBytes, LiveTimer, matchBytes } from "./listen.help.ts";

const A = { last: "PROVNAMN", first: "Örjan", club: "Testbyns Judo", born: 2000 };
const B = { last: "PÅHITT", first: "Ada", club: "Exempel JK", born: 1999 };
const C = { last: "ANNANSSON", first: "Test", club: "Tredje JK", born: 1998 };
const SECRET = /PÅHITT|Ada|Exempel JK/i;

test("the rest of the match ends with the next match, and until further notice does not", () => {
  const d = new Dark(folder());
  d.loaded(1, "m1", false);
  d.darken(1, "match", "computer");
  d.loaded(1, "m1", false);
  assert.equal(d.of(1).is, "match");
  assert.equal(d.is(2), false);
  d.loaded(1, "m2", false);
  assert.equal(d.of(1).is, null);
  d.darken(1, "until", "computer");
  d.loaded(1, "m3", false);
  assert.equal(d.of(1).is, "until");
  assert.equal(d.show(1, "computer"), null);
  assert.equal(d.is(1), false);
  // With no match loaded it is for the one that comes.
  d.darken(3, "match", "computer");
  d.loaded(3, "m1", false);
  assert.equal(d.of(3).is, "match");
  d.loaded(3, "m2", false);
  assert.equal(d.is(3), false);
  for (const bad of [0, 51, 1.5, NaN]) assert.equal(d.darken(bad, "until", "computer"), "choice");
});

test("a hidden person and a dark category are never shown by the button, only what was darkened by hand", () => {
  const d = new Dark(folder());
  let auto = true;
  d.auto = () => auto;
  const log: string[] = [];
  d.onLog = (_, mode) => log.push(mode);
  for (const [person, klass, is] of [[true, null, "person"], [false, "U11-30", "class"], [true, "U11-30", "class"]] as const) {
    d.loaded(1, `m-${is}-${String(klass)}`, person, klass);
    d.show(1, "computer");
    assert.equal(d.of(1).is, is);
    d.darken(1, "until", "computer");
    assert.deepEqual([d.of(1).is, d.of(1).way], [is, "until"]);
    d.show(1, "computer");
    assert.deepEqual([d.of(1).is, d.of(1).way], [is, null]);
  }
  assert.ok(log.includes("undo") && !log.includes("show"));
  // By hand until further notice goes on after the person's match.
  d.darken(1, "until", "computer");
  d.loaded(1, "m3", false);
  assert.equal(d.of(1).is, "until");
  d.show(1, "computer");
  assert.equal(d.is(1), false);
  auto = false;
  d.loaded(1, "m4", true);
  assert.equal(d.is(1), false);
});

test("dark is kept over a new start, and a file that cannot be read means dark", () => {
  const data = folder();
  const d = new Dark(data);
  d.loaded(1, "m1", true);
  d.darken(2, "until", "computer");
  const again = new Dark(data);
  assert.deepEqual([again.of(1).is, again.of(2).is, again.of(3).is], ["person", "until", null]);
  fs.writeFileSync(path.join(data, "dark.json"), "{half");
  const broken = new Dark(data);
  assert.equal(broken.of(7).is, "until");
  broken.show(7, "computer");
  const after = new Dark(data);
  assert.deepEqual([after.of(7).is, after.of(8).is], [null, "until"]);
});

test("a person is known by name, and by number within the same competition", () => {
  const data = folder();
  const h = new Hidden(data);
  const info = { year: 2027, mats: 1, yuko: true, name: "Testbyns Open", date: "2027-03-20" };
  const b = { index: 2, last: B.last, first: B.first, club: B.club, country: "SWE", born: 1999, category: "Trial A8" };
  assert.equal(h.hide(b, info), true);
  assert.equal(h.isHidden({ ...b, index: 9 }, info), true);
  assert.equal(h.isHidden({ ...b, last: "PAHITT" }, info), true);
  assert.equal(h.isHidden({ ...b, last: "PAHITT" }, { ...info, name: "Another" }), false);
  assert.equal(h.isHidden({ ...b, index: 1, last: A.last, first: A.first }, info), false);
  assert.equal(new Hidden(data).isHidden(b, info), true);
  h.show(0, "WRONG", B.first);
  assert.equal(h.count, 1);
  h.show(0, B.last, B.first);
  assert.equal(new Hidden(data).careful, false);
  fs.writeFileSync(path.join(data, "hidden.json"), "[");
  const broken = new Hidden(data);
  assert.equal(broken.broken, true);
  assert.equal(broken.isHidden({ index: 1, last: A.last, first: A.first }, info), true);
  broken.startAnew();
  assert.equal(new Hidden(data).broken, false);
});

const match = (category: string, x: typeof A, y: typeof A) => [matchBytes(5, category, x, y), labelBytes(5, 131), labelBytes(5, 132), clockBytes(5, 240)];
async function hall(t: TestContext, data = folder(), hello = match("Trial A8", A, C)) {
  const [program, timer] = [new FakeProgram([A, B, C]), new LiveTimer()];
  timer.hello = hello;
  const ports = { questions: await program.listen(), live: await timer.listen() };
  const h = new Listening({ data, children: "first", version: "0.1.0", cloud: "", internet: ["127.0.0.1:1"], ports, find: false });
  const strip = new Strip((mat) => h.view(mat), null, h.dark.is);
  h.onChange = () => strip.update();
  await strip.listen(0, "127.0.0.1");
  const at = `http://127.0.0.1:${String((strip.server.address() as AddressInfo).port)}`;
  const status = followStatusServer(h, () => ({ port: 0, ok: true, addresses: [], watching: strip.watching }));
  await new Promise<void>((done) => status.listen(0, "127.0.0.1", done));
  const url = `http://127.0.0.1:${String((status.address() as AddressInfo).port)}`;
  const seen: Record<string, unknown>[] = [];
  const stop = new AbortController();
  t.after(() => {
    stop.abort();
    h.close();
    strip.close();
    status.close();
    program.close();
    timer.close();
  });
  h.change("127.0.0.1", null, "1=127.0.0.1");
  void fetch(`${at}/mat/1/live`, { signal: stop.signal }).then(async (r) => {
    let text = "";
    for await (const part of r.body!.pipeThrough(new TextDecoderStream())) {
      text += part;
      const all = text.split("\n\n");
      text = all.pop() ?? "";
      for (const one of all) if (one.startsWith("data: {")) seen.push(JSON.parse(one.slice(6)) as Record<string, unknown>);
    }
  }).catch(() => {});
  const post = async (what: string, x: unknown, origin = url) => {
    const r = await fetch(url + what, { method: "POST", headers: { origin }, body: JSON.stringify(x) });
    return r.ok ? ((await r.json()) as { error: string | null }).error : r.status;
  };
  await until(() => Object.keys(h.core.state.athletes).length === 3 && h.core.view(1, Date.now()).phase === "live");
  return { h, program, timer, strip, at, url, seen, post, data };
}

test("hidden on the computer's own page: gone from the stream at once, and dark from the first picture of the match", async (t) => {
  const x = await hall(t);
  type People = { version: string; rows?: { index: number | null; id: number | null; last: string; first: string; as: string | null }[]; kept?: { last: string; first: string }[] };
  const people = async (had = "") => (await (await fetch(`${x.url}/people.json?had=${had}`)).json()) as People;
  const before = await people();
  assert.equal(before.rows?.length, 3);
  assert.equal((await people(before.version)).rows, undefined);
  const secret = before.rows.find((p) => SECRET.test(p.last));
  assert.ok(secret !== undefined && secret.id === null && secret.as !== null && SECRET.test(secret.as));
  assert.equal(await x.post("/hide/add", { ...secret, last: "SOMEONE" }), "changed");
  assert.equal(await x.post("/hide/add", secret, "http://evil.example"), 403);
  assert.equal(await x.post("/hide/add", secret), null);
  const after = await people(before.version);
  assert.deepEqual(after.rows?.map((p) => [p.id, p.as === null]).sort(), [[null, false], [null, false], [0, true]]);
  assert.deepEqual(after.kept?.map((p) => p.last), [secret.last]);
  const from = x.seen.length;
  x.timer.send(...match("Trial A8", B, A));
  await until(() => x.seen.slice(from).some((v) => JSON.stringify(v).includes("PROVNAMN") && JSON.stringify(v).includes('"hidden":true')));
  for (const v of x.seen.slice(from)) {
    assert.ok(!SECRET.test(JSON.stringify(v)), JSON.stringify(v));
    if ((v["first"] as { hidden?: boolean } | undefined)?.hidden === true) assert.equal(v["dark"], true);
  }
  // The score goes on.
  x.timer.send(labelBytes(5, 138, [0, 0, 0, 0, 0, 0, 1, 0, 0, 0]));
  await until(() => x.seen.at(-1)?.["dark"] === true && (x.seen.at(-1)?.["points"] as { second: number[] } | undefined)?.second.some((p) => p === 1) === true);
  assert.ok((await (await fetch(`${x.at}/mat/1`)).text()).includes('<body class="dark">'));
  // The button does not show it. The person is still hidden, so the picture is dark.
  assert.equal(await x.post("/dark", { mat: 1, way: "show" }), null);
  assert.equal(x.h.dark.of(1).is, "person");
  // To CompDesk, in the log and in the report: no name.
  const s = x.h.core.state;
  const out = reading(s, "full", 2027, 13, (a) => x.h.hidden.isHidden(a, s.info));
  assert.ok(!SECRET.test(JSON.stringify(out)));
  assert.ok(JSON.stringify(out).includes("PROVNAMN"));
  assert.ok(!SECRET.test(await (await fetch(`${x.url}/status.json`)).text()));
  // Gone from JudoShiai's list: still in ours, or nobody could show the person again.
  x.h.core.state.athletes = Object.fromEntries(Object.entries(x.h.core.state.athletes).filter(([, a]) => !SECRET.test(a.last)));
  assert.deepEqual((await people()).rows?.filter((p) => p.id !== null).map((p) => [p.index, p.last]), [[null, secret.last]]);
  assert.ok(!SECRET.test(JSON.stringify([x.h.log.recent, x.h.report()])));
  assert.deepEqual(x.h.log.recent.filter((l) => l.code === "dark").map((l) => [(l as { mode?: string }).mode, (l as { by?: string }).by]), [["person", "itself"], ["undo", "computer"]]);
  // Taken off the list: shown at once.
  assert.equal(await x.post("/hide/show", { id: 0, last: secret.last, first: secret.first }), null);
  await until(() => x.seen.at(-1)?.["dark"] === undefined);
});

test("a lost timer, a timer that is back without a match, and a new start keep it dark", async (t) => {
  const x = await hall(t);
  assert.equal(await x.post("/dark", { mat: 1, way: "match" }), null);
  await until(() => x.seen.at(-1)?.["dark"] === true);
  x.timer.hello = [clockBytes(5, 240)];
  for (const s of x.timer.sockets) s.destroy();
  await until(() => x.h.core.state.boards[1]?.match === null, 9000);
  assert.equal(x.h.view(1).phase, "none");
  await until(() => x.seen.at(-1)?.["phase"] === "none");
  assert.equal(x.seen.at(-1)?.["dark"], true);
  assert.equal(new Dark(x.data).of(1).is, "match");
  x.timer.send(...match("Trial A8", A, C));
  await until(() => x.h.core.loaded(1) !== null);
  assert.equal(x.h.dark.of(1).is, "match");
  x.timer.send(...match("Trial A8", C, A));
  await until(() => x.seen.at(-1)?.["dark"] === undefined && x.seen.at(-1)?.["phase"] !== "none");
});

test("before the athletes have been read, a hidden name on the timer is not shown", async (t) => {
  const data = folder();
  new Hidden(data).hide({ index: 2, last: B.last, first: B.first, club: "", country: "", born: 0, category: "" }, { year: null, mats: 0, yuko: true });
  const timer = new LiveTimer();
  timer.hello = match("Trial A8", B, A);
  const ports = { questions: 1, live: await timer.listen() };
  const h = new Listening({ data, children: "full", version: "0.1.0", cloud: "", internet: [], ports, find: false });
  t.after(() => {
    h.close();
    timer.close();
  });
  h.change("127.0.0.1", null, "1=127.0.0.1");
  await until(() => h.view(1).phase === "live");
  const v = JSON.stringify(h.view(1));
  assert.ok(!SECRET.test(v), v);
  assert.ok(!v.includes("PROVNAMN"), "a name that cannot be looked up is not shown when somebody is hidden");
  assert.equal(h.dark.of(1).is, "person");
});
