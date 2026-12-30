// SPDX-License-Identifier: GPL-3.0-or-later
import assert from "node:assert/strict";
import fs from "node:fs";
import { test } from "node:test";
import { FAULTS } from "../src/faults.ts";
import { choose, parseHello, stillTrue, type Found } from "../src/find.ts";
import { bare, emptyState, Follow, sameName, type Athlete, type Children, type Input } from "../src/follow.ts";
import { HallLog } from "../src/log.ts";
import { Recorder } from "../src/report.ts";
import { replay } from "../src/replay.ts";
import { reader, type Label } from "../src/wire.ts";
import { folder } from "./help.ts";
import { clockBytes, labelBytes, matchBytes, matchLabel, named, type Who } from "./listen.help.ts";

const ADULT: Who = { last: "PROVNAMN", first: "Örjan", club: "Testbyns Judo" };
const CHILD: Who = { last: "PÅHITT", first: "Ada", club: "Exempel JK" };
const athlete = (index: number, w: Who, born: number): Athlete => ({ index, last: w.last, first: w.first, club: w.club ?? "", country: "SWE", born, category: "Trial A8" });

/** A mat with a match on, as the real programs give it. */
function hall(children: Children = "first") {
  let t = Date.parse("2027-03-20T09:00:00Z");
  const core = new Follow(children, emptyState(t));
  const recorder = new Recorder();
  const take = (x: Omit<Input, "t"> & Record<string, unknown>, after = 100) => {
    t += after;
    const input = { t, ...x } as Input;
    recorder.before(input, core.state);
    const out = core.take(input);
    recorder.after(input, out);
    return out;
  };
  const label = (l: Label, after = 100) => take({ k: "label", mat: 1, label: l }, after);
  const found = (address: string, program = "JudoTimer", mat = 1) => ({ program, mat, address, version: "4.4.2" });
  take({ k: "found", found: [found("10.0.0.2", "JudoShiai", 0), found("10.0.0.3")] });
  take({ k: "address", mat: 0, address: "10.0.0.2" });
  take({ k: "address", mat: 1, address: "10.0.0.3" });
  take({ k: "info", info: { year: 2027, mats: 1, yuko: true } });
  take({ k: "classes", changed: [{ index: 10001, name: "Trial A8", mat: 1, group: 1, system: 0, count: 2, table: 0 }], gone: [] });
  take({ k: "athletes", changed: [athlete(1, ADULT, 2000), athlete(2, CHILD, 2014)], gone: [] });
  take({ k: "program", link: "ok" });
  take({ k: "queue", mat: 1, queue: [{ category: "Trial A8", number: 1, first: named(ADULT), second: named(CHILD) }] });
  take({ k: "timer", mat: 1, up: true, format: 5 });
  return { core, recorder, take, label, view: () => core.view(1, t), now: () => t, found, start() {
    label(matchLabel("Trial A", ADULT, CHILD));
    label({ is: "names-up" });
    label({ is: "names-down" });
    label({ is: "clock", seconds: 240, rest: false });
    label({ is: "running", on: true, rest: false });
  } };
}

for (const format of [5, 7] as const)
  test(`understands every change on a timer's board, format ${String(format)}`, () => {
    const got: unknown[] = [];
    const read = reader((m) => got.push(m.ok ? m.label : m));
    const all = Buffer.concat([
      matchBytes(format, "Trial A8", ADULT, { ...CHILD, club: "Ett mycket långt klubbnamn åäö åäö" }), labelBytes(format, 131), labelBytes(format, 132), clockBytes(format, 239),
      labelBytes(format, 140, [60, 0, 0]), labelBytes(format, 142, [1, 0]), labelBytes(format, 138, [0, 1, 0, 2, 0, 1, 0, 0, 255, 0]), labelBytes(format, 141, [3, 0, 1]), labelBytes(format, 139, [1, 2]),
      labelBytes(format, 133, [], [[192, Buffer.from([2])]]), labelBytes(format, 134), labelBytes(format, 130),
    ]);
    // In pieces, as a network gives them.
    for (let i = 0; i < all.length; i += 37) read(all.subarray(i, i + 37));
    const [match, ...rest] = got as [Extract<Label, { is: "match" }>, ...Label[]];
    assert.equal(match.category, format === 5 ? "Trial A" : "Trial A8");
    assert.deepEqual(match.first, { ...named(ADULT) });
    assert.equal(match.second.cut, true);
    assert.ok(sameName(match.second, CHILD) && !sameName(match.second, ADULT));
    assert.deepEqual(rest, [
      { is: "names-up" }, { is: "names-down" }, { is: "clock", seconds: 239, rest: false }, { is: "clock", seconds: null, rest: false }, { is: "running", on: true, rest: false },
      { is: "points", first: [0, 1, 0, 2], second: [1, 0, 0, 255] }, { is: "holding", on: true, side: 1 }, { is: "hold", seconds: 12 }, { is: "winner", side: 2 }, { is: "winner-closed" }, { is: "other", kind: 130 },
    ]);
  });

test("finds the programs by what they say, and leaves the second displays alone", () => {
  const say = (x: string) => `NOTIFY * HTTP/1.1\r\nSERVER:Linux/1 UPnP/1.0 ${x}\r\n`;
  assert.deepEqual(parseHello(say("JudoShiai/4.4.2"), "10.0.0.2"), { program: "JudoShiai", mat: 0, address: "10.0.0.2", version: "4.4.2" });
  assert.deepEqual(parseHello(say("JudoTimer tatami=3 master/4.4.2"), "10.0.0.3"), { program: "JudoTimer", mat: 3, address: "10.0.0.3", version: "4.4.2" });
  assert.deepEqual(parseHello(say("JudoTimer tatami=4 port=2313/4.4.2"), "10.0.0.3"), { program: "JudoTimer", mat: 4, address: "10.0.0.3:2313", version: "4.4.2" });
  assert.equal(parseHello(say("JudoTimer tatami=3 slave/4.4.2"), "10.0.0.4"), null);
  assert.equal(parseHello(say("SomethingElse/1.0"), "10.0.0.5"), null);
});

test("two timers that change mats with each other: the old mat is forgotten, and the new one is followed", () => {
  const on = (mat: number, address: string): Found => ({ program: "JudoTimer", mat, address, version: "4.4.2" });
  const heard = [{ found: on(1, "A"), at: 0 }, { found: on(2, "B"), at: 0 }, { found: on(2, "A"), at: 12_000 }, { found: on(1, "B"), at: 12_000 }];
  const left = stillTrue(heard, 12_000).map((x) => x.found);
  assert.deepEqual(left, [on(2, "A"), on(1, "B")]);
  // The connection to A works, but A has said that it is mat 2 now.
  assert.equal(choose(left, "JudoTimer", 1, "A", true), "B");
  assert.equal(choose(left, "JudoTimer", 2, "B", true), "A");
  // Two timers on one computer both go on saying theirs.
  const both = [{ found: on(1, "A"), at: 9_000 }, { found: on(2, "A"), at: 12_000 }];
  assert.equal(stillTrue(both, 12_000).length, 2);
  // Not heard at all, but the connection works: kept. Heard elsewhere and not connected: changed.
  assert.equal(choose([], "JudoTimer", 1, "A", true), "A");
  assert.equal(choose([], "JudoTimer", 1, "A", false), null);
  assert.equal(choose([on(1, "C")], "JudoTimer", 1, "A", false), "C");
  assert.equal(stillTrue([{ found: on(1, "A"), at: 0 }], 36_000).length, 0);
});

test("the strip goes from the next match to the score and the winner", () => {
  const h = hall();
  h.label(matchLabel("Trial A", ADULT, CHILD));
  h.label({ is: "names-up" });
  // A child under 13 has no surname on the stream.
  assert.deepEqual(h.view(), { phase: "next", category: "Trial A8", first: { name: "Örjan PROVNAMN", club: "Testbyns Judo", country: "SWE" }, second: { name: "Ada", club: "Exempel JK", country: "SWE" } });
  h.start();
  h.label({ is: "points", first: [0, 1, 0, 0], second: [0, 0, 1, 1] });
  h.label({ is: "holding", on: true, side: 2 });
  h.label({ is: "hold", seconds: 7 });
  h.label({ is: "clock", seconds: 200, rest: false });
  assert.equal(bare(h.view()), "live 0100-0011 200+ hold 7/2");
  h.label({ is: "holding", on: false, side: 0 });
  h.label({ is: "running", on: false, rest: false });
  h.label({ is: "points", first: [1, 1, 0, 0], second: [0, 0, 1, 1] });
  h.label({ is: "winner", side: 1 });
  assert.equal(bare(h.view()), "win 1 ippon");
  h.label({ is: "points", first: [0, 0, 0, 0], second: [0, 0, 0, 0] });
  h.label({ is: "winner-closed" });
  assert.equal(h.view().phase, "win", "the table said yes: the winner stays its time");
  assert.deepEqual(h.take({ k: "tick" }, 4600).map((o) => ("view" in o ? o.view : o.code)), ["live 0000-0000 200"]);
});

test("a winner that the table takes back leaves the strip at once", () => {
  const h = hall();
  h.start();
  h.label({ is: "points", first: [0, 0, 0, 0], second: [0, 1, 0, 0] });
  h.label({ is: "winner", side: 2 });
  assert.equal(bare(h.view()), "win 2 score");
  h.label({ is: "winner-closed" });
  assert.equal(h.view().phase, "live");
});

test("names how it was won, from what the board shows", () => {
  const won = (first: number[], second: number[], side: 1 | 2, golden = false) => {
    const h = hall();
    h.start();
    if (golden) for (const seconds of [1, 0, 1]) h.label({ is: "clock", seconds, rest: false });
    h.label({ is: "points", first, second });
    h.label({ is: "winner", side });
    return bare(h.view());
  };
  assert.equal(won([0, 0, 0, 3], [0, 0, 0, 0], 2), "win 2 hansoku-make");
  assert.equal(won([0, 0, 0, 0], [0, 0, 0, 0], 1), "win 1 hantei");
  assert.equal(won([0, 1, 0, 0], [0, 0, 5, 0], 1, true), "win 1 golden-score");
});

test("a lost signal takes the score away at once, and it does not come back old", () => {
  const h = hall();
  h.start();
  h.label({ is: "points", first: [0, 1, 0, 0], second: [0, 0, 0, 0] });
  const out = h.take({ k: "timer", mat: 1, up: false, code: "TIMER-6" });
  assert.deepEqual(out.map((o) => ("view" in o ? o.view : `${o.k} ${o.code}`)), ["fault TIMER-6", "lost"]);
  assert.ok(!JSON.stringify(h.view()).includes("points"));
  // Back again: only what the timer says now.
  h.take({ k: "timer", mat: 1, up: true, format: 5 });
  assert.equal(h.view().phase, "none");
  h.start();
  assert.equal(bare(h.view()), "live 0000-0000 240+");
  // The clock runs, but nothing comes: the cable is out.
  h.take({ k: "tick" }, 2500);
  assert.equal(h.view().phase, "live");
  h.take({ k: "tick" }, 700);
  assert.equal(h.view().phase, "lost");
  assert.deepEqual(h.core.faults.map((f) => f.code), ["TIMER-6"]);
  // JudoShiai says that the match is over: then "in progress" is not true either.
  h.take({ k: "queue", mat: 1, queue: [] });
  assert.equal(h.view().phase, "none");
});

test("golden score is seen when the clock starts to count up", () => {
  const h = hall();
  h.start();
  for (const seconds of [0, 1]) h.label({ is: "clock", seconds, rest: false });
  assert.equal(bare(h.view()), "live 0000-0000 1+", "a clock that counts up from the start is not golden score");
  for (const seconds of [2, 1, 0, 1, 2]) h.label({ is: "clock", seconds, rest: false });
  assert.equal(bare(h.view()), "live 0000-0000 2+ golden");
  h.label({ is: "names-up" });
  h.label({ is: "names-down" });
  h.label({ is: "clock", seconds: 240, rest: false });
  assert.equal(bare(h.view()), "live 0000-0000 240+");
});

test("a rest time is shown as one, with who rests, and never as the match's clock", () => {
  const h = hall();
  h.label(matchLabel("Trial A", ADULT, CHILD));
  h.label({ is: "clock", seconds: 327, rest: 2 });
  h.label({ is: "running", on: true, rest: true });
  assert.equal(bare(h.view()), "rest 2 327");
  // Its own panel with the names can stand over the clock.
  h.label({ is: "names-up" });
  assert.equal(bare(h.view()), "rest 2 327");
  h.label({ is: "names-down" });
  for (const seconds of [1, 0]) h.label({ is: "clock", seconds, rest: 2 });
  h.label({ is: "clock", seconds: 360, rest: false });
  h.label({ is: "running", on: false, rest: false });
  assert.equal(h.view().phase, "next");
  h.label({ is: "clock", seconds: 180, rest: false });
  h.label({ is: "running", on: true, rest: false });
  assert.equal(bare(h.view()), "live 0000-0000 180+");
});

for (const format of [5, 7] as const)
  test(`the timer tells who rests, format ${String(format)}`, () => {
    const got: unknown[] = [];
    const read = reader((m) => got.push(m.ok ? m.label : m));
    read(Buffer.concat([labelBytes(format, 140, [5, 2, 7, 1, 8]), labelBytes(format, 140, [5, 2, 7, 1, 16])]));
    assert.deepEqual(got, [{ is: "clock", seconds: 327, rest: 1 }, { is: "clock", seconds: 327, rest: 2 }]);
  });

test("children: first name, whole name or none, and an unknown age counts as a child", () => {
  const names = (c: Children) => {
    const h = hall(c);
    h.start();
    const v = h.view();
    return "first" in v ? [v.first.name, v.second.name] : [];
  };
  assert.deepEqual(names("first"), ["Örjan PROVNAMN", "Ada"]);
  assert.deepEqual(names("full"), ["Örjan PROVNAMN", "Ada PÅHITT"]);
  assert.deepEqual(names("none"), ["Örjan PROVNAMN", null]);
  const h = hall();
  h.take({ k: "athletes", changed: [athlete(1, ADULT, 0)], gone: ["2"] });
  h.start();
  assert.ok(!/PROVNAMN|PÅHITT/.test(JSON.stringify(h.view())));
});

test("tells the faults of the hall apart", () => {
  const codes = (h: ReturnType<typeof hall>) => h.core.faults.map((f) => `${f.code} ${String(f.mat)}`);
  const h = hall();
  assert.deepEqual(codes(h), []);
  h.take({ k: "program", link: "JS-4" });
  assert.deepEqual(codes(h), ["JS-4 0"]);
  h.take({ k: "program", link: "ok" });
  h.take({ k: "timer", mat: 1, up: false, code: "TIMER-5" });
  assert.deepEqual(codes(h), ["TIMER-5 1"]);
  h.take({ k: "timer", mat: 1, up: true, format: 5 });
  h.take({ k: "found", found: [h.found("10.0.0.2", "JudoShiai", 0), h.found("10.0.0.3"), h.found("10.0.0.9")] });
  assert.deepEqual(codes(h), ["TIMER-7 1"]);
  // Two timers on one computer: what comes may be the other mat's.
  h.start();
  h.take({ k: "found", found: [h.found("10.0.0.2", "JudoShiai", 0), h.found("10.0.0.3"), h.found("10.0.0.3", "JudoTimer", 2)] });
  assert.deepEqual([codes(h), h.view().phase], [["TIMER-3 1"], "none"]);
  h.take({ k: "found", found: [] });
  h.take({ k: "address", mat: 1, address: null }, 9000);
  assert.deepEqual(codes(h), ["TIMER-6 1"], "it was here before");
  h.take({ k: "classes", changed: [{ index: 10002, name: "Trial B5", mat: 2, group: 1, system: 0, count: 5, table: 0 }], gone: [] });
  assert.deepEqual(codes(h), ["TIMER-6 1", "TIMER-1 2"]);
  // A timer without a mat is not JudoShiai, and it is named until somebody types its address.
  const lost = hall();
  lost.take({ k: "found", found: [lost.found("10.0.0.2", "JudoShiai", 0), lost.found("10.0.0.3", "JudoTimer", 0)] });
  assert.deepEqual(codes(lost), []);
  lost.take({ k: "found", found: [lost.found("10.0.0.2", "JudoShiai", 0), lost.found("10.0.0.3"), lost.found("10.0.0.4", "JudoTimer", 0)] });
  assert.deepEqual(codes(lost), ["TIMER-8 0"]);
  // A firewall that comes in the middle of the day: first it looks as if JudoShiai has stopped.
  const wall = hall();
  wall.take({ k: "program", link: "JS-2" });
  assert.deepEqual(codes(wall), ["JS-6 0"]);
  wall.take({ k: "tick" }, 41_000);
  assert.deepEqual(codes(wall), ["JS-2 0"], "still heard, so it lives");
  wall.take({ k: "found", found: [wall.found("10.0.0.3")] });
  assert.deepEqual(codes(wall), ["JS-6 0"], "not heard any more: it has stopped");
  // A typed address where nobody has been heard is "not found", not "firewall".
  const typed = hall();
  typed.core.state.program.heard = 0;
  typed.take({ k: "found", found: [] });
  typed.take({ k: "program", link: "JS-2" });
  assert.deepEqual(codes(typed), ["JS-1 0"]);
  const empty = new Follow("first", emptyState(0));
  assert.deepEqual(empty.take({ t: 1000, k: "tick" }), []);
  assert.deepEqual(empty.take({ t: 9000, k: "tick" }).map((o) => ("code" in o ? o.code : "")), ["JS-1"]);
});

test("the error report holds no real name, and playing it again gives the same", () => {
  const h = hall();
  h.start();
  h.label({ is: "points", first: [0, 1, 0, 0], second: [0, 0, 0, 0] });
  // Over a minute, so that the report must start from a snapshot in the middle.
  for (let i = 0; i < 700; i++) h.label({ is: "clock", seconds: 239 - (i % 200), rest: false }, 1000);
  h.label({ is: "match", category: "Trial A", first: named({ ...ADULT, club: "Testb" }, true), second: named({ last: "OKÄND", first: "Person", club: "Annan klubb" }) });
  h.take({ k: "timer", mat: 1, up: false, code: "TIMER-6", error: "ECONNRESET" });
  h.label({ is: "winner", side: 1 });
  const log = new HallLog(folder());
  log.write("result", 1, { match: "10001#1", winner: "first" });
  const report = h.recorder.report(h.now(), "0.1.0", "first", log.recent, emptyState(0));
  const text = JSON.stringify(report);
  for (const real of ["PROVNAMN", "Örjan", "PÅHITT", "Ada", "Testb", "Exempel", "OKÄND", "Person", "Annan", "Trial"]) assert.ok(!text.includes(real), real);
  assert.ok(report.inputs.length > 550 && report.inputs.length < 700, String(report.inputs.length));
  const again = replay(JSON.parse(text) as typeof report);
  assert.deepEqual([again.same, again.firstDifference], [true, -1]);
  assert.ok(again.trail.some((o) => o.k === "fault" && o.code === "TIMER-6"));
  // And it does see a difference.
  const other = JSON.parse(text) as typeof report;
  other.trail.pop();
  assert.equal(replay(other).same, false);
});

test("the log keeps 14 days, stops at its size, and has no room for a name", () => {
  const dir = folder();
  const log = new HallLog(dir);
  const first = Date.parse("2027-03-01T10:00:00Z");
  for (let i = 0; i < 20; i++) log.write("check", 0, { count: i }, undefined, first + i * 86_400_000);
  assert.equal(fs.readdirSync(dir).length, 14);
  log.write("JS-4", 0, { error: "Örjan Provnamn hemligt", address: "Testbyns Judo" }, "fault");
  assert.deepEqual({ ...log.recent.at(-1), t: "" }, { t: "", code: "JS-4", state: "fault", error: "?", address: "?" });
  const t = first + 30 * 86_400_000;
  for (let i = 0; i < 90_000; i++) log.write("check", 1, { count: i }, undefined, t);
  const size = fs.statSync(`${dir}/hall-2027-03-31.jsonl`).size;
  assert.ok(size > 4_000_000 && size < 5_400_000, String(size));
});

test("docs/faults.md says the same as the program", () => {
  const doc = fs.readFileSync(new URL("../docs/faults.md", import.meta.url), "utf8");
  for (const [code, [cause, remedy]] of Object.entries(FAULTS)) assert.ok(doc.includes(`| ${code} | ${cause} | ${remedy} |`), code);
});

test("a mat without matches: soon, none right now, and done only when nothing is left anywhere", () => {
  const h = hall();
  const match = (category: number, number: number, first: number, second: number, points = 0) => ({ category, number, first, second, firstScore: 0, secondScore: 0, firstPoints: points, secondPoints: 0 });
  const matches = (...changed: ReturnType<typeof match>[]) => h.take({ k: "matches", changed, gone: [] });
  const queue = (mat: number, name: string | null) => h.take({ k: "queue", mat, queue: name === null ? [] : [{ category: name, number: 1, first: named(ADULT), second: named(CHILD) }] });
  const idle = (mat: number) => h.core.idle(mat);
  h.take({ k: "classes", changed: [{ index: 10002, name: "Trial B8", mat: 2, group: 1, system: 0, count: 2, table: 0 }], gone: [] });
  assert.equal(idle(2), null, "not asked about yet");
  matches(match(10001, 1, 10, 11), match(10001, 2, 0, 0), match(10002, 1, 12, 13), match(10002, 2, 1, 12));
  queue(2, "Trial B8");
  assert.deepEqual([idle(1), idle(2)], [{ why: "soon", category: "Trial A8" }, { why: "soon", category: "Trial B8" }]);
  matches(match(10001, 1, 10, 11, 10));
  assert.deepEqual([idle(1), idle(2)?.why], [null, "soon"], "the mat has begun and has more: only the moment between two matches");
  queue(1, null);
  assert.deepEqual(idle(1), { why: "now", going: [2] });
  matches(match(10002, 1, 12, 13, 7));
  queue(2, null);
  assert.deepEqual(idle(2), { why: "now", going: [] }, "a match still waits for who will be in it");
  matches(match(10001, 2, 10, 14, 1));
  assert.deepEqual([idle(1), idle(2)], [{ why: "done" }, { why: "done" }], "an empty place is no match");
  h.take({ k: "program", link: "JS-2" });
  assert.deepEqual(idle(1), { why: "done" }, "JudoShiai is closed at the end of the day");
  h.take({ k: "classes", changed: [{ index: 10003, name: "Trial C8", mat: 1, group: 1, system: 0, count: 2, table: 0 }], gone: [] });
  assert.equal(idle(1)?.why, "now", "a class that is not drawn yet");
  matches(match(10003, 1, 20, 21, 10), match(10003, 2, 21, 20, 0), match(10003, 3, 20, 21));
  assert.equal(idle(1)?.why, "now");
  matches({ ...match(10003, 2, 21, 20), secondPoints: 10 }, match(10003, 3, 1, 1));
  assert.deepEqual(idle(1), { why: "done" }, "best of three: two wins, and the third is never fought");
});
