// SPDX-License-Identifier: GPL-3.0-or-later
import assert from "node:assert/strict";
import test from "node:test";
import { Courses } from "../src/course.ts";
import type { Info, Input, Match, Snapshot } from "../src/follow.ts";
import type { Label } from "../src/wire.ts";

const A = { last: "PROV", first: "Ada", club: "Testbyns Judo", country: "SWE", cut: false }, B = { ...A, last: "DEMO", first: "Bea" };
const info = { name: "Testbyns Open", date: "2026-12-28" } as Info;
const match = (number: number, over: Partial<Match> = {}): Match =>
  ({ category: 10001, number, first: 10, second: 11, firstPoints: 0, secondPoints: 0, firstScore: 0, secondScore: 0, seconds: 0, ...over }) as Match;

/** A small table with its own board, as `Follow` keeps it. */
function table() {
  const c = new Courses();
  let t = 1_000;
  const s = { boards: { 1: { match: { first: A, second: B }, clock: 180, first: [0, 0, 0, 0], second: [0, 0, 0, 0] } }, athletes: { 10: A, 11: B } } as unknown as Snapshot;
  const take = (x: object) => c.take({ t: (t += 100), ...x } as Input, s);
  const say = (...ls: object[]) => ls.forEach((label) => take({ k: "label", mat: 1, label: label as Label }));
  const names = { is: "match", category: "U13", first: A, second: B };
  const points = (first: number[], second = [0, 0, 0, 0]) => ({ is: "points", first, second });
  const run = (on: boolean) => ({ is: "running", on, rest: false });
  const clock = (...n: number[]) => say(...n.map((seconds) => ({ is: "clock", seconds, rest: false })));
  const empty = () => say(run(false), points([0, 0, 0, 0]), { is: "clock", seconds: null, rest: false }, { is: "winner-closed" }, names);
  take({ k: "info", info });
  take({ k: "timer", mat: 1, up: true });
  say(names);
  const result = (m: Match) => take({ k: "matches", changed: [m], gone: [] });
  result(match(1));
  result(match(2));
  return { c, take, say, names, points, run, clock, empty, result };
}
const WON = { firstPoints: 10, firstScore: 0x10000 };
const IPPON = [1, 0, 0, 0];

test("a match with a score taken back, a hold and an ippon", () => {
  const x = table();
  x.say(x.names, x.run(true));
  x.clock(179, 178);
  x.say(x.points([0, 0, 1, 0]), x.points([0, 0, 0, 0]), { is: "holding", on: true, side: 0 }, { is: "holding", on: true, side: 1 });
  x.clock(177, 176);
  x.say({ is: "holding", on: false, side: 0 }, x.run(false), x.points(IPPON), { is: "winner", side: 1 });
  x.empty();
  assert.equal(x.c.kept.length, 0, "nothing before JudoShiai has the result");
  x.result(match(1, WON));
  assert.deepEqual(x.c.of(info, match(1, WON)), {
    corrected: false,
    events: [{ at: 0, what: "hajime", side: 0 }, { at: 2, what: "hold", side: 1 }, { at: 4, what: "hold-end", side: 1 }, { at: 4, what: "matte", side: 0 }, { at: 4, what: "ippon", side: 1 }, { at: 4, what: "end", side: 0 }],
  });
  assert.ok(!/PROV|Ada|DEMO|Testbyns/.test(JSON.stringify(x.c.kept)), "no names are kept");
  assert.equal(x.c.of(info, match(1, { secondPoints: 10, secondScore: 0x10000 }))?.corrected, true, "corrected afterwards");
  assert.equal(x.c.of(info, match(1, { ...WON, second: 12 })), null, "drawn again with another athlete");
  assert.equal(x.c.of({ ...info, name: "Another" } as Info, match(1, WON)), null, "another competition");
});

test("the clock counts up in golden score", () => {
  const x = table();
  x.say(x.names, x.run(true));
  x.clock(...Array.from({ length: 180 }, (_, i) => 179 - i));
  x.say(x.run(false), x.run(true));
  x.clock(1, 2, 3);
  x.say(x.points([0, 1, 0, 0]), x.run(false), { is: "winner", side: 1 });
  x.empty();
  const won = match(1, { firstPoints: 7, firstScore: 0x1000 });
  x.result(won);
  assert.deepEqual(x.c.of(info, won)?.events.map((e) => [e.at, e.what]), [[0, "hajime"], [180, "matte"], [180, "golden"], [183, "waza-ari"], [183, "matte"], [183, "end"]]);
});

test("half a match is never kept: we came in the middle, or the timer was away", () => {
  for (const how of ["came", "away"]) {
    const x = table();
    if (how === "away") x.say(x.names);
    x.say(x.run(true));
    x.clock(179);
    if (how === "away") x.take({ k: "timer", mat: 1, up: false });
    x.say(x.points(IPPON), x.run(false), { is: "winner", side: 1 });
    x.empty();
    x.result(match(1, WON));
    assert.equal(x.c.of(info, match(1, WON)), null, how);
  }
});

test("the same two twice in a row: each result has its own match", () => {
  const x = table();
  for (const n of [1, 2]) {
    x.say(x.names, x.names, x.run(true));
    x.clock(...Array.from({ length: n * 3 }, (_, i) => 179 - i));
    x.say(x.points(IPPON), x.run(false), { is: "winner", side: 1 });
    x.empty();
    if (n === 2) x.say({ is: "clock", seconds: 180, rest: false });
    x.result(match(n, WON));
    x.say({ is: "clock", seconds: 180, rest: false });
  }
  assert.deepEqual([1, 2].map((n) => x.c.of(info, match(n, WON))?.events.at(-1)?.at), [3, 6]);
});

test("the second waza-ari is an ippon, and the first one is still there", () => {
  const x = table();
  x.say(x.names, x.run(true));
  x.clock(179);
  x.say(x.points([0, 1, 0, 0]));
  x.clock(178, 177);
  x.say(x.points(IPPON), x.points([0, 1, 0, 0]));
  x.clock(176);
  x.say(x.points(IPPON), x.run(false), { is: "winner", side: 1 });
  x.empty();
  x.result(match(1, WON));
  const went = x.c.of(info, match(1, WON));
  assert.deepEqual(went?.events.map((e) => [e.at, e.what]), [[0, "hajime"], [1, "waza-ari"], [4, "waza-ari"], [4, "ippon"], [4, "matte"], [4, "end"]]);
  assert.equal(went?.corrected, false);
});
