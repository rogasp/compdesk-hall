// SPDX-License-Identifier: GPL-3.0-or-later
import assert from "node:assert/strict";
import fs from "node:fs";
import { test } from "node:test";
import { emptyState, type Match, type Snapshot } from "../src/follow.ts";
import { reading } from "../src/followCloud.ts";
import { poolOrders } from "../src/places.ts";
import { Pools } from "../src/pools.ts";
import { placesOn } from "../src/sheet.ts";

const sheet = (name: string) => fs.readFileSync(new URL(`sheets/${name}.png`, import.meta.url));
/** A pool of five as it was played in JudoShiai 4.4.2 on 2026-12-28: two wins each, all by ippon. */
const PLAYED = [[21, 22, 10, 0, 65536, 0], [19, 18, 0, 10, 3, 65536], [20, 21, 10, 0, 65536, 0], [19, 22, 10, 0, 65536, 0], [18, 20, 0, 10, 1, 65536], [19, 21, 0, 10, 0, 65536], [20, 22, 0, 10, 0, 65536], [18, 21, 10, 0, 65536, 256], [19, 20, 10, 0, 65536, 256], [18, 22, 0, 10, 0, 65536]];
const SETTINGS = {
  KeepLosersPoints: "1", WinNeededForMedal: "1", TwoPoolBronzes: "0", three_matches_for_two: "0", SwitchGis: "0", Rules2017: "0", Rules2018: "0", UseConf2: "", CatOpts: "",
  Resolve3WayTiesByScoreType: "1", Resolve3WayTiesByTime: "0", Resolve3WayTiesByWeights: "0",
  IpponValue: "200", WazaariValue: "20", YukoValue: "2", HanteiValue: "0", IpponValue2: "200", WazaariValue2: "20", YukoValue2: "2", HanteiValue2: "0",
};
function five(settings: Record<string, string> = {}): Snapshot {
  const s = emptyState(0);
  s.info = { year: 2026, mats: 1, yuko: true, settings: { ...SETTINGS, ...settings } };
  s.classes[7] = { index: 7, name: "U11F-32", mat: 1, group: 1, system: 1, count: 5, table: 0, team: false, own: 0 };
  for (let i = 18; i <= 22; i++) s.athletes[i] = { index: i, last: `L${String(i)}`, first: "F", club: "", country: "", born: 1990, category: "U11F-32", weight: 30_000 + i, out: false };
  PLAYED.forEach(([first = 0, second = 0, firstPoints = 0, secondPoints = 0, firstScore = 0, secondScore = 0], i) => (s.matches[`7#${String(i + 1)}`] = { category: 7, number: i + 1, first, second, firstPoints, secondPoints, firstScore, secondScore, seconds: 30 }));
  return s;
}
const orders = (s: Snapshot) => {
  const k = s.classes[7];
  assert.ok(k);
  return poolOrders(s.info, k, Object.values(s.matches), s.athletes)?.map((o) => o.places.map((p) => p.athlete));
};
const FILE = [20, 21, 22, 18, 19], NEW = [22, 20, 18, 21, 19];

void test("a loser's yuko parts those with as many wins, and a new competition may be counted otherwise", () => {
  assert.deepEqual(orders(five()), [FILE, NEW]);
  assert.deepEqual(orders(five({ YukoValue: "3" })), [[20, 21, 22, 18, 19], [22, 20, 18, 21, 19]], "its own values are never those of a new one, but the other settings may be");
  assert.deepEqual(orders(five({ KeepLosersPoints: "0" })), [NEW]);
});
void test("time and weight part a ring only when they are switched on", () => {
  assert.deepEqual(orders(five({ KeepLosersPoints: "0", Resolve3WayTiesByWeights: "1" }))?.length, 1);
  assert.notDeepEqual(orders(five({ Resolve3WayTiesByWeights: "1" }))?.[0], FILE);
});
void test("nothing is said before the last match, and nothing is guessed", () => {
  const s = five(), last = s.matches["7#10"] as Match;
  s.matches["7#10"] = { ...last, firstPoints: 0, secondPoints: 0 };
  assert.deepEqual(orders(s), [[]]);
  const t = five();
  delete t.info.settings?.["KeepLosersPoints"];
  assert.equal(orders(t), undefined);
  const team = five();
  Object.assign(team.classes[7] ?? {}, { team: true });
  assert.equal(orders(team), undefined);
});
void test("one who is shut out gets no place", () => {
  const s = five();
  Object.assign(s.athletes[20] ?? {}, { out: true });
  for (const o of orders(s) ?? []) assert.ok(!o.includes(20));
});
void test("JudoShiai's own sheet is read, and it decides", async () => {
  assert.deepEqual(placesOn(sheet("five"), 5), [5, 4, 1, 2, 3]);
  assert.deepEqual(placesOn(sheet("seven"), 7), [1, 7, 3, 6, 5, 2, 4]);
  assert.deepEqual(placesOn(sheet("two"), 2), [2, 1]);
  assert.equal(placesOn(sheet("five"), 4), null);
  assert.equal(placesOn(Buffer.from("no picture"), 5), null);

  const s = five(), k = s.classes[7];
  assert.ok(k);
  let png = sheet("five"), asked = 0, told = 0;
  const pools = new Pools(() => { asked++; return Promise.resolve(png); });
  pools.onChange = () => told++;
  assert.equal(pools.places(s, k), null);
  await pools.look(s, 0);
  await pools.look(s, 1000);
  assert.deepEqual(pools.places(s, k)?.map((p) => p.athlete), FILE);
  assert.deepEqual([asked, told, pools.unread], [1, 1, false]);
  png = sheet("two");
  await pools.look(s, 60_000);
  assert.equal(pools.places(s, k), null);
  assert.deepEqual([asked, told, pools.unread], [2, 2, true]);
});
void test("a finished pool is checked against the sheet once, also when there is only one order", async () => {
  const s = five({ KeepLosersPoints: "0" }), k = s.classes[7];
  assert.ok(k);
  let png = Buffer.from("no picture"), asked = 0;
  const pools = new Pools(() => { asked++; return Promise.resolve(png); });
  await pools.look(s, 0);
  assert.deepEqual([pools.places(s, k)?.map((p) => p.athlete), pools.unread], [NEW, false], "it could not be read");
  png = sheet("five");
  await pools.look(s, 60_000);
  assert.deepEqual([pools.places(s, k), pools.unread], [null, true], "JudoShiai says another order");
  const t = five({ KeepLosersPoints: "0", Resolve3WayTiesByWeights: "1" });
  delete t.matches["7#10"];
  const before = asked;
  await pools.look(t, 120_000);
  assert.equal(asked, before, "nothing to check before it is finished");
});
void test("the cloud gets the places and nothing that decided them", () => {
  const s = five({ KeepLosersPoints: "0" });
  const content = reading(s, "full", 2026).classes[0]?.content as { places: unknown };
  assert.deepEqual(content.places, NEW.map((athlete, i) => ({ place: i + 1, athlete })));
  assert.doesNotMatch(JSON.stringify(content), /weight|seconds|settings|30018/);
  Object.assign(s.classes[7] ?? {}, { system: 4 });
  assert.ok(!("places" in (reading(s, "full", 2026).classes[0]?.content as object)));
});
