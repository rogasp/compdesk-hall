// SPDX-License-Identifier: GPL-3.0-or-later
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { test, type TestContext } from "node:test";
import type { AddressInfo } from "node:net";
import { Dark } from "../src/dark.ts";
import { DarkClasses, groupsOf } from "../src/darkClasses.ts";
import { followStatusOf, followStatusServer } from "../src/followStatus.ts";
import { Listening } from "../src/listening.ts";
import { folder, until } from "./help.ts";
import { clockBytes, FakeProgram, labelBytes, LiveTimer, matchBytes } from "./listen.help.ts";

const info = { year: 2027, mats: 1, yuko: true, name: "Testbyns Open", date: "2027-03-20" };
const all = ["U9-24", "U11-30", "U11F-32", "U13-42", "U13F-44", "Herrar -73"].map((name, i) => ({ name, index: 10001 + i }));

test("the age group is read from the free text of a category", () => {
  const is = { "U11-30": "U11", "U11F-32": "U11", "u9 -24": "U9", "F U13 -44kg": "U13", "FU13-44": "U13", "Flickor U11 -30": "U11", "U-15 +66": "U15", "Herrar -73": "Herrar", "Damer +70 kg": "Damer", "Trial A8": "Trial A8", "Veteraner M3 -81": "Veteraner M3", "-73": "-73", "U100": "U100" };
  for (const [name, group] of Object.entries(is)) assert.deepEqual(groupsOf(name), [group], name);
  assert.deepEqual(groupsOf("U11/U13 -30"), ["U11", "U13"]);
});

test("a group, single categories, and a category that comes later", () => {
  const data = folder();
  const d = new DarkClasses(data);
  const dark = (name: string, now = all) => d.darkens([name], false, now, info) !== null;
  assert.equal(d.setGroup("U11", true, all, info), true);
  assert.equal(d.setGroup("U99", true, all, info), false);
  assert.deepEqual(all.filter((c) => dark(c.name)).map((c) => c.name), ["U11-30", "U11F-32"]);
  assert.equal(dark("U11-50"), true);
  assert.deepEqual(d.list(all, info).map((g) => g.group), ["U9", "U11", "U13", "Herrar"]);
  // Without one of them it is the others, and with all of them the group again.
  d.setClass("U11-30", false, all, info);
  assert.deepEqual([dark("U11-30"), dark("U11F-32"), dark("U11-50")], [false, true, false]);
  d.setClass("U11-30", true, all, info);
  assert.equal(dark("U11-50"), true);
  d.setGroup("U11", false, all, info);
  assert.equal(d.count, 0);
  // Known by its number too, in the same competition only.
  d.setClass("U13F-44", true, all, info);
  const renamed = [{ name: "Flickor 13 år", index: 10005 }];
  assert.equal(dark("Flickor 13 år", renamed), true);
  assert.equal(d.darkens(["Flickor 13 år"], false, renamed, { ...info, name: "Another" }), null);
  assert.equal(new DarkClasses(data).darkens(["U13F-44"], false, [], info), "U13F-44");
  // Gone from JudoShiai: still in the list, or nobody could take it away.
  assert.deepEqual(d.list([], info), [{ group: "U13", on: false, classes: [{ name: "U13F-44", on: true }] }]);
});

test("not certain is dark: a name that is cut, several categories, and a file that cannot be read", () => {
  const data = folder();
  const d = new DarkClasses(data);
  d.setClass("Herrar -73", true, [...all, { name: "Herrar -81", index: 1 }], info);
  assert.equal(d.darkens(["Herrar "], true, all, info), "Herrar ");
  assert.equal(d.darkens(["Herrar "], false, all, info), null);
  assert.equal(d.darkens(["Damer -"], true, all, info), null);
  // The age stands in what the timer has no room for.
  const g = new DarkClasses(folder());
  g.setGroup("U11", true, all, info);
  for (const [text, dark] of [["Flickor", true], ["Girls U", true], ["Prov U1", true], ["Prov U9", false], ["U13F-44", false], ["Damer", false]] as const) assert.equal(g.darkens([text], true, [], info) !== null, dark, text);
  assert.equal(d.darkens(["U9-24", "Herrar -73"], false, all, info), "Herrar -73");
  fs.writeFileSync(path.join(data, "dark-classes.json"), "{half");
  const broken = new DarkClasses(data);
  assert.equal(broken.broken, true);
  assert.equal(broken.darkens(["U9-24"], false, all, info), "U9-24");
  broken.startAnew();
  assert.equal(new DarkClasses(data).darkens(["U9-24"], false, all, info), null);
});

test("a category for two ages is dark with either, and stands in both", () => {
  const d = new DarkClasses(folder());
  const both = [{ name: "U11/U13 -30", index: 1 }, { name: "U11-30", index: 2 }, { name: "U13-42", index: 3 }];
  const on = () => d.list(both, info).map((g) => [g.group, g.on, g.classes.filter((c) => c.on).map((c) => c.name)]);
  d.setGroup("U13", true, both, info);
  assert.deepEqual(on(), [["U11", false, ["U11/U13 -30"]], ["U13", true, ["U11/U13 -30", "U13-42"]]]);
  d.setClass("U11/U13 -30", false, both, info);
  assert.deepEqual(on(), [["U11", false, []], ["U13", false, ["U13-42"]]]);
  d.setClass("U11/U13 -30", true, both, info);
  assert.deepEqual(on(), [["U11", false, ["U11/U13 -30"]], ["U13", true, ["U11/U13 -30", "U13-42"]]]);
});

test("known to be dark stays dark for that match, until the organiser says otherwise", () => {
  const data = folder();
  const d = new Dark(data);
  d.loaded(1, "m1", false, "Flickor U11 -30", true);
  d.loaded(1, "m1", false, null, false);
  d.loaded(1, "m1", false, null, true);
  new Dark(data).loaded(1, "m1", false, null, false);
  assert.deepEqual([d.of(1).is, new Dark(data).of(1).is], ["class", "class"]);
  d.loaded(1, "m1", false, null, false, true);
  assert.equal(d.is(1), false);
  // Only guessed: JudoShiai's list knows better.
  d.loaded(1, "m2", false, "Flickor", false);
  assert.equal(d.is(1), true);
  d.loaded(1, "m2", false, null, true);
  assert.equal(d.is(1), false);
});

test("shown for one match only, and what is chosen after a yes is dark all the same", () => {
  const data = folder();
  const d = new Dark(data);
  d.auto = () => false;
  d.loaded(1, "m1", false, "U11-30");
  assert.deepEqual([d.of(1).is, d.of(1).klass], ["class", "U11-30"]);
  assert.equal(new Dark(data).of(1).is, "class");
  assert.equal(d.show(1, "m0", "computer"), "class");
  assert.equal(d.show(1, "m1", "computer"), null);
  assert.equal(d.is(1), false);
  d.loaded(1, "m2", false, "U11-30");
  assert.equal(d.of(1).is, "class");
  d.loaded(1, "m3", false, null);
  assert.equal(d.is(1), false);
  d.show(1, null, "computer");
  d.loaded(1, "m3", false, "U13-42");
  assert.equal(d.of(1).is, "class");
  // The same for a person who is hidden after the picture was shown.
  d.auto = () => true;
  d.loaded(1, "m4", false);
  d.show(1, null, "computer");
  d.loaded(1, "m4", true);
  assert.equal(d.of(1).is, "person");
  // With both, a hidden person still needs the extra yes, and by hand still counts.
  d.loaded(1, "m5", true, "U11-30");
  assert.equal(d.of(1).is, "person");
  d.darken(1, "until", "computer");
  d.loaded(1, "m6", false, null);
  assert.equal(d.of(1).is, "until");
});

const A = { last: "PROVNAMN", first: "Örjan", club: "Testbyns Judo", born: 2000 };
const B = { last: "PÅHITT", first: "Ada", club: "Exempel JK", born: 1999 };
const C = { last: "ANNANSSON", first: "Test", club: "Tredje JK", born: 1998 };
const D = { last: "FJÄRDE", first: "Prov", club: "Tredje JK", born: 1998 };
const load = (category: string, x: typeof A, y: typeof A) => [matchBytes(5, category, x, y), labelBytes(5, 131), labelBytes(5, 132), clockBytes(5, 240)];

test("the age is not on the timer: dark without JudoShiai, after a new start, and when another competition is opened", async (t) => {
  const [program, timer] = [new FakeProgram([A, B]), new LiveTimer()];
  program.tables.classes = [program.tables.classes[0]!, ["10001", "Flickor U11 -30", "1", "1", "0", "2", "0"]];
  for (const i of [1, 2]) program.tables.athletes[i]![6] = "Flickor U11 -30";
  timer.hello = load("Flickor", A, B);
  const data = folder();
  fs.writeFileSync(path.join(data, "dark-classes.json"), JSON.stringify({ groups: ["U11"], classes: [] }));
  const [questions, live] = [await program.listen(), await timer.listen()];
  const all: Listening[] = [];
  const start = (q: number, where = data) => {
    const h = new Listening({ data: where, children: "full", version: "0.1.0", cloud: "", internet: [], ports: { questions: q, live }, find: false });
    all.push(h);
    h.change("127.0.0.1", null, "1=127.0.0.1");
    return h;
  };
  t.after(() => {
    for (const h of all) h.close();
    program.close();
    timer.close();
  });
  const h = start(questions);
  await until(() => h.dark.of(1).klass === "Flickor U11 -30");
  // Another competition, with other people in it.
  program.tables.info = [["item", "value"], ["Competition", "Another"], ["Date", "2027-04-01"], ["NumTatamis", "1"]];
  program.tables.classes = [program.tables.classes[0]!, ["10001", "Herrar -73", "1", "1", "0", "1", "0"]];
  program.tables.athletes = [program.tables.athletes[0]!, ["1", "NYSSON", "Prov", "X", "SWE", "1990", "Herrar -73"]];
  await until(() => h.core.state.info.name === "Another" && Object.values(h.core.state.classes)[0]?.name === "Herrar -73" && Object.keys(h.core.state.athletes).length === 1, 9000);
  assert.equal(h.dark.of(1).is, "class");
  h.close();
  // JudoShiai does not answer: once with what was known, once with nothing but the choice.
  const again = start(1);
  await until(() => again.view(1).phase === "live");
  assert.deepEqual([again.dark.of(1).is, again.dark.of(1).klass], ["class", "Flickor U11 -30"]);
  const other = folder();
  fs.copyFileSync(path.join(data, "dark-classes.json"), path.join(other, "dark-classes.json"));
  const bare = start(1, other);
  await until(() => bare.view(1).phase === "live");
  assert.equal(bare.dark.of(1).is, "class");
  // Taken away by the organiser: shown at once, also without JudoShiai.
  bare.darkClasses.setGroup("U11", false, [], bare.core.state.info);
  assert.equal(bare.dark.is(1), false);
});

async function hall(t: TestContext) {
  const [program, timer] = [new FakeProgram([A, B, C, D]), new LiveTimer()];
  program.tables.classes = [program.tables.classes[0]!, ["10001", "Herrar -73", "1", "1", "0", "2", "0"], ["10002", "Herrar -81", "1", "1", "0", "2", "0"], ["10003", "U11F-32", "1", "1", "0", "0", "0"]];
  [A, B, C, D].forEach((_, i) => (program.tables.athletes[i + 1]![6] = i < 2 ? "Herrar -73" : "Herrar -81"));
  // The timer has room for seven letters.
  timer.hello = load("Herrar ", A, B);
  const data = folder();
  const h = new Listening({ data, children: "first", version: "0.1.0", cloud: "", internet: ["127.0.0.1:1"], ports: { questions: await program.listen(), live: await timer.listen() }, find: false });
  const strip = { port: 0, ok: true, addresses: [], watching: new Map<number, number>() };
  const status = followStatusServer(h, () => strip);
  await new Promise<void>((done) => status.listen(0, "127.0.0.1", done));
  const url = `http://127.0.0.1:${String((status.address() as AddressInfo).port)}`;
  t.after(() => {
    h.close();
    status.close();
    program.close();
    timer.close();
  });
  h.change("127.0.0.1", null, "1=127.0.0.1");
  const post = async (what: string, x: unknown, origin = url) => {
    const r = await fetch(url + what, { method: "POST", headers: { origin }, body: JSON.stringify(x) });
    return r.ok ? ((await r.json()) as { error: string | null }).error : r.status;
  };
  await until(() => Object.keys(h.core.state.athletes).length === 4 && h.core.loaded(1) !== null);
  return { h, timer, post, now: () => followStatusOf(h, strip), codes: () => h.core.faults.map((f) => f.code) };
}

test("chosen on the page: dark at once, by the whole name of the category, and light with the next match in another", async (t) => {
  const x = await hall(t);
  assert.deepEqual(x.now().darkClasses.groups.map((g) => [g.group, g.classes.length]), [["U11", 1], ["Herrar", 2]]);
  assert.equal(await x.post("/dark/classes", { name: "Herrar -73", on: true }, "http://evil.example"), 403);
  assert.equal(await x.post("/dark/classes", { name: "Nobody", on: true }), "choice");
  assert.equal(await x.post("/dark/classes", { name: "Herrar -73", on: true }), null);
  assert.deepEqual([x.now().mats[0]?.dark.is, x.now().mats[0]?.dark.klass], ["class", "Herrar -73"]);
  // The names and the score are as usual.
  assert.ok(JSON.stringify(x.h.view(1)).includes("PROVNAMN"));
  // The same start of the name on the timer, but the athletes are in the other one.
  x.timer.send(...load("Herrar ", C, D));
  await until(() => !x.h.dark.is(1));
  x.timer.send(...load("Herrar ", B, A));
  await until(() => x.h.dark.of(1).is === "class");
  assert.equal(await x.post("/dark", { mat: 1, way: "show" }), "class");
  assert.equal(await x.post("/dark", { mat: 1, way: "show", sure: x.h.dark.of(1).match }), null);
  assert.equal(x.h.dark.is(1), false);
  // A new category on the timer that JudoShiai has not told us of, in a dark group.
  assert.equal(await x.post("/dark/classes", { group: "U11", on: true }), null);
  x.timer.send(...load("U11-50", C, D));
  await until(() => x.h.dark.of(1).is === "class");
  assert.equal(await x.post("/dark/classes", { group: "U11", on: false }), null);
  assert.equal(x.h.dark.is(1), false);
});

test("a choice that cannot be read is a fault, and dark", async (t) => {
  const data = folder();
  fs.writeFileSync(path.join(data, "dark-classes.json"), "[");
  const timer = new LiveTimer();
  timer.hello = load("U15-55", A, B);
  const h = new Listening({ data, children: "full", version: "0.1.0", cloud: "", internet: [], ports: { questions: 1, live: await timer.listen() }, find: false });
  t.after(() => {
    h.close();
    timer.close();
  });
  h.change("127.0.0.1", null, "1=127.0.0.1");
  assert.ok(h.core.faults.some((f) => f.code === "HIDE-2"));
  await until(() => h.dark.of(1).is === "class");
  h.darkClasses.startAnew();
  assert.ok(!h.core.faults.some((f) => f.code === "HIDE-2"));
  assert.equal(h.dark.is(1), false);
});
