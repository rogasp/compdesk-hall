// SPDX-License-Identifier: GPL-3.0-or-later
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { test } from "node:test";
import { lookupJudoPackage } from "@compdesk/sport-judo";
import { Hall } from "../src/hall.ts";
import { Store } from "../src/store.ts";
import { decode, encode, otherFormat, reader, TYPE, unpackScore, type Message } from "../src/wire.ts";
import { nextMatch, scoreOf, slotOf, wireNumber } from "../src/timers.ts";
import { BLUE, ME, other, ready, score, stored, tree, WHITE } from "./help.ts";

for (const format of [5, 7] as const) test(`format ${format}: a message survives being sent in single bytes, with 0xff inside and a long name`, () => {
  const got: Message[] = [];
  const read = reader((m) => got.push(m));
  const long = `${"å".repeat(40)}`;
  for (const b of encode(format, TYPE.NEXT_MATCH, -1, { tatami: 1, match_time: 0x01ff_ff00, blue_1: long, white_2: "Weiß" })) read(Buffer.from([b]));
  assert.equal(got.length, 1);
  const m = got[0];
  assert.ok(m?.ok);
  assert.equal(m.sender, -1);
  assert.equal(m.format, format);
  assert.equal(m.values["match_time"], 0x01ff_ff00);
  assert.equal(m.values["blue_1"], "å".repeat(31), "cut at a whole letter");
  assert.equal(m.values["white_2"], "Weiß");
});

test("the two formats have the size the programs expect", () => {
  // Without the two marks at each end: 8 for the head, then the fields.
  assert.equal(encode(5, TYPE.NEXT_MATCH, 1, {}).length - 4, 8 + 8 * 4 + 4 + 2 * (32 + 64 + 64) + 2 * 4 + 8);
  assert.equal(encode(7, TYPE.NEXT_MATCH, 1, {}).length - 4, 8 + 10 * 4 + 4 + 2 * (32 + 16 + 64 + 64) + 2 * 4 + 8);
});

test("another message format is told apart by number and named", () => {
  const got: Message[] = [];
  reader((m) => got.push(m))(other(6));
  assert.deepEqual(got, [{ ok: false, format: 6 }]);
  assert.match(otherFormat(6), /does not know.*format 6; this hall program knows 5 and 7/);
  assert.match(otherFormat(4), /too old.*format 4/);
  assert.deepEqual(decode(Buffer.from([7, 2, 0])), { ok: false, format: null });
});

test("their score becomes ours: their first row is our white, and hansoku-make is on the one who got it", () => {
  assert.deepEqual(unpackScore((1 << 16) | (2 << 12) | (3 << 8) | 1), { ippon: 1, wazaAri: 2, yuko: 3, shido: 1 });
  const s = scoreOf({ blue_score: 1 << 12, white_score: 2, white_hansoku: 1, legend: 0x103, minutes: 250, blue_vote: 1 });
  assert.deepEqual(s, score({ wazaAri: 1 }, { shido: 2, hansokuMake: true }, { goldenScore: true, seconds: 250, votes: { white: 1, blue: 0 } }));
});

test("the timer gets last and first name apart; one name, or an older package, goes whole in the last", () => {
  const sent = (athlete: object) => {
    const { hall } = ready();
    const p = stored(1, "names");
    p.package.athletes[0] = { id: "a11", club: "Testbyns Judo", ...athlete } as (typeof p.package.athletes)[number];
    hall.setPackage(1, p);
    return nextMatch(1, hall.serve(1))["blue_1"];
  };
  assert.equal(sent({ name: "Carla de la\tVega", firstName: "Carla de la", lastName: "Ve\tga" }), "Ve ga\tCarla de la\t\tTestbyns Judo");
  assert.equal(sent({ name: "Suharto", firstName: "Suharto" }), "Suharto\t\t\tTestbyns Judo");
  assert.equal(sent({ name: "Örjan Provnamn" }), "Örjan Provnamn\t\t\tTestbyns Judo");
});

test("our numbers stay within what the timer sends results for, and come back as they went", () => {
  for (const n of [1, 998, 999, 1000, 5000]) {
    const { category, match } = wireNumber(n);
    assert.ok(category >= 10_000 && match >= 1 && match < 1000);
    assert.equal(slotOf(category, match), n);
  }
});

test("follows the map without the internet, and finds everything again after a restart", () => {
  const { dir, hall, store } = ready();
  assert.equal(hall.serve(1)?.bout.matchId, "C1#m1");
  assert.equal(hall.take(1, "T", BLUE), "saved");
  assert.equal(hall.serve(1)?.bout.matchId, "C1#m2");
  store.close();
  const again = new Hall(new Store(dir));
  assert.equal(again.serve(1)?.slot, 2, "the same match keeps its number");
  assert.equal(again.take(2, "T", WHITE), "saved");
  const last = again.serve(1);
  assert.deepEqual([last?.bout.white.name, last?.bout.blue.name], ["Åsa Provnamn 12", "Åsa Provnamn 13"]);
  assert.deepEqual(again.unsent.map((r) => r.matchId), ["C1#m1", "C1#m2"]);
  assert.equal(again.take(3, "T", WHITE), "saved");
  assert.equal(again.serve(1), null);
  assert.deepEqual([again.view(1).done, again.view(1).total], [3, 3]);
});

test("the same result again is not saved again; a different one is kept and changes nothing", () => {
  const { hall } = ready();
  hall.serve(1);
  assert.equal(hall.take(1, "T", WHITE), "saved");
  assert.equal(hall.take(1, "T", WHITE), "again");
  assert.equal(hall.take(1, "T", BLUE), "saved");
  assert.equal(hall.unsent.length, 2);
  hall.take(hall.serve(1)?.slot ?? 0, "T", WHITE);
  assert.equal(hall.serve(1)?.bout.white.name, "Åsa Provnamn 11");
  assert.equal(hall.take(99, "T", WHITE), "unknown");
});

test("a score without a winner takes the match out and moves nobody on", () => {
  const { hall } = ready();
  hall.serve(1);
  hall.take(1, "T", score({ wazaAri: 1 }, {}));
  assert.deepEqual(hall.view(1).undecided.map((r) => r.verdict), [{ ok: false, error: "not-over" }]);
  hall.take(hall.serve(1)?.slot ?? 0, "T", WHITE);
  assert.equal(hall.serve(1), null, "the final waits");
  assert.equal(hall.unsent.length, 2, "the cloud gets it too");
});

test("a line cut short by a power cut is taken away, and the file goes on", () => {
  const { dir, hall, store } = ready();
  hall.serve(1);
  hall.take(1, "T", WHITE);
  store.close();
  const file = path.join(dir, "journal.jsonl");
  fs.appendFileSync(file, '{"k":"result","id":"ha');
  const second = new Hall(new Store(dir));
  assert.equal(second.taken, 1);
  second.take(second.serve(1)?.slot ?? 0, "T", WHITE);
  assert.equal(new Hall(new Store(dir)).taken, 2);
});

test("a new order never takes away the match on the mat; a changed match gets a new number", () => {
  const { hall } = ready();
  assert.equal(hall.serve(1)?.slot, 1);
  hall.setPackage(1, stored(1, "new", ([a, b, c]) => [b, a, c].filter((x) => x !== undefined)));
  assert.equal(hall.serve(1)?.slot, 1);
  assert.equal(hall.serve(1)?.next?.white.name, "Åsa Provnamn 13");
  // Another athlete in the same match: a late result for the first pair must not be mixed up.
  const other = tree(1);
  const first = other.matches[0];
  assert.ok(first);
  const swapped = { ...other, matches: [{ ...first, white: first.blue, blue: first.white }, ...other.matches.slice(1)] };
  hall.setPackage(1, { digest: "third", package: swapped, savedAt: "x" });
  assert.equal(hall.serve(1)?.slot, 2);
});

test("looking does not hold a match: until a timer has it, a new order counts", () => {
  const { hall } = ready();
  assert.equal(hall.view(1).current?.matchId, "C1#m1");
  hall.setPackage(1, stored(1, "new", ([a, b, c]) => [b, a, c].filter((x) => x !== undefined)));
  assert.equal(hall.serve(1)?.bout.matchId, "C1#m2");
});

test("a broken package never replaces a good one; an empty mat does", () => {
  const { hall } = ready();
  const bad = tree(1);
  assert.match(hall.setPackage(1, { digest: "bad", package: { ...bad, athletes: [] }, savedAt: "x" }) ?? "", /unknown-athlete/);
  assert.match(hall.setPackage(1, { digest: "bad", package: { ...bad, format: "compdesk-mat-package/2" } as never, savedAt: "x" }) ?? "", /format/);
  assert.equal(hall.view(1).current?.matchId, "C1#m1");
  assert.equal(hall.setPackage(1, { digest: "empty", package: null, savedAt: "x" }), null);
  assert.equal(hall.view(1).current, null);
  hall.setMe({ ...ME, judoshiaiMats: [2] });
  assert.equal(hall.view(1).stop, "mode-off");
});

test("a new match time holds from the next match; the one on the timer keeps its own, also in the verdict", () => {
  const { hall, dir } = ready();
  const timed = (digest: string, id: string) => {
    const pkg = lookupJudoPackage(id, "1.0.0");
    assert.ok(pkg);
    const p = stored(1, digest);
    for (const c of p.package.categories) c.rules = { id: pkg.id, version: pkg.version, checksum: pkg.checksum };
    return p;
  };
  assert.equal(hall.setPackage(1, timed("two", "ijf-sor-120s")), null);
  const first = hall.serve(1);
  assert.equal(nextMatch(1, first)["match_time"], 120);
  assert.equal(hall.setPackage(1, timed("three", "ijf-sor-180s")), null);
  const again = new Hall(new Store(dir)).serve(1);
  assert.equal(again?.slot, first?.slot);
  assert.equal(nextMatch(1, again)["match_time"], 120);
  // Two minutes with a waza-ari: over for this match.
  hall.take(first?.slot ?? 0, "JudoTimer", score({ wazaAri: 1 }, {}, { seconds: 120 }));
  const next = hall.serve(1);
  assert.notEqual(next?.slot, first?.slot);
  assert.equal(nextMatch(1, next)["match_time"], 180);
  hall.take(next?.slot ?? 0, "JudoTimer", score({ wazaAri: 1 }, {}, { seconds: 120 }));
  assert.equal(hall.view(1).undecided[0]?.matchId, "C1#m2");
});
