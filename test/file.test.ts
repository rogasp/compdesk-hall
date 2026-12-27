// SPDX-License-Identifier: GPL-3.0-or-later
import assert from "node:assert/strict";
import fs from "node:fs";
import type { AddressInfo } from "node:net";
import os from "node:os";
import path from "node:path";
import { test } from "node:test";
import { DatabaseSync } from "node:sqlite";
import { FORMAT, readList } from "../src/file/list.ts";
import { makeFile, Refused } from "../src/file/make.ts";
import { fileServer } from "../src/file/server.ts";

const hold = { yuko: 5, wazaAri: 10, ippon: 20 };
const classes = [
  { name: "U11", sex: "F", maxAge: 10, matchSeconds: 120, hold, limits: null },
  { name: "U13", sex: "F", maxAge: 12, matchSeconds: 150, hold, limits: ["-32", "-36", "+36"] },
  { name: "U13", sex: "M", maxAge: 12, matchSeconds: 150, hold, limits: ["-34", "+34"] },
  { name: "Senior", sex: "M", maxAge: null, matchSeconds: 240, hold, limits: ["-60", "+60"] },
];
const athlete = (ref: string, more: object = {}) => ({
  ref, firstName: "Åsa", lastName: `Öberg ${ref}`, club: 'Klubb "Å"', country: "se", birthYear: 2015, sex: "F", kyu: 5,
  class: { name: "U13", sex: "F", limit: "-32" }, ...more,
});
const list = (athletes: object[], more: object = {}) => ({
  format: FORMAT, kind: "whole", event: { name: "Vårcupen", date: "2027-03-20", place: "Åbyhallen", start: "09:00", mats: 3 }, classes, athletes, ...more,
});
type Row = Record<string, string | number | null>;
function open(file: Buffer | null): (sql: string) => Row[] {
  assert.ok(file);
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "shi-test-"));
  fs.writeFileSync(path.join(dir, "f.shi"), file);
  const db = new DatabaseSync(path.join(dir, "f.shi"));
  fs.rmSync(dir, { recursive: true });
  return (sql) => db.prepare(sql).all() as Row[];
}

test("the whole competition: event, classes with their times, athletes", () => {
  const { file, byHand } = makeFile(readList(list([
    athlete("cd-1"),
    athlete("cd-2", { class: { name: "U13", sex: "F", limit: null } }),
    athlete("cd-3", { class: null, sex: "M", country: "", kyu: null }),
    athlete("cd-4", { class: { name: "U11", sex: "F", limit: null }, country: "DE", kyu: 9 }),
    athlete("cd-5", { lastName: "", class: { name: "Senior", sex: "M", limit: "+60" }, sex: "M", country: "GL" }),
  ])));
  const q = open(file);
  assert.deepEqual(byHand, []);
  assert.equal(q("PRAGMA integrity_check")[0]?.["integrity_check"], "ok");
  assert.deepEqual(q("SELECT value FROM info").map((r) => r["value"]), ["Vårcupen", "2027-03-20", "Åbyhallen", "09:00", "3"]);
  assert.deepEqual(q('SELECT "index", regcategory, belt, weight, deleted, country, category FROM competitors').map((r) => Object.values(r)), [
    [10, "U13F-32", 2, 0, 0x100, "SWE", "?"],
    [11, "U13F", 2, 0, 0x100, "SWE", "?"],
    [12, "?", 0, 0, 0x80, "", "?"],
    [13, "U11F", 21, 0, 0x100, "GER", "?"],
    [14, "Senior+60", 2, 0, 0x80, "", "?"],
  ]);
  assert.deepEqual(Object.values(q("SELECT last, first, club, id FROM competitors WHERE id = 'cd-5'")[0] ?? {}), ["Åsa", "", 'Klubb "Å"', "cd-5"]);
  assert.deepEqual(q("SELECT age, agetext, flags, weight, weighttext, matchtime, pintimeyuko, pintimewazaari, pintimeippon FROM catdef").map((r) => Object.values(r)), [
    [10, "U11F", 2, 1_000_000, "", 120, 5, 10, 20],
    [12, "U13F", 2, 32_000, "-32", 150, 5, 10, 20],
    [12, "U13F", 2, 36_000, "-36", 150, 5, 10, 20],
    [12, "U13F", 2, 1_000_000, "+36", 150, 5, 10, 20],
    [12, "U13", 1, 34_000, "-34", 150, 5, 10, 20],
    [12, "U13", 1, 1_000_000, "+34", 150, 5, 10, 20],
    [1000, "Senior", 1, 60_000, "-60", 240, 5, 10, 20],
    [1000, "Senior", 1, 1_000_000, "+60", 240, 5, 10, 20],
  ]);
});

test("late athletes: no sex, and those JudoShiai would leave out are named", () => {
  const same = { firstName: "Åsa", lastName: "Öberg", club: "K" };
  const late = (athletes: object[]) => makeFile(readList(list(athletes, { kind: "late", already: [same] })));
  const { file, byHand } = late([athlete("cd-1", same), athlete("cd-2"), athlete("cd-3", { lastName: "Öberg cd-2" }), athlete("cd-4", { ...same, club: "Annan" })]);
  assert.deepEqual(byHand, ["cd-1", "cd-3"]);
  assert.deepEqual(open(file)("SELECT id, deleted, regcategory FROM competitors").map((r) => Object.values(r)), [["cd-2", 0, "U13F-32"], ["cd-4", 0, "U13F-32"]]);
  assert.deepEqual(late([athlete("cd-1", same)]), { file: null, byHand: ["cd-1"] });
});

test("the whole file keeps two athletes with the same name and club", () => {
  const twice = { lastName: "Öberg" };
  assert.equal(open(makeFile(readList(list([athlete("cd-1", twice), athlete("cd-2", twice)]))).file)("SELECT id FROM competitors").length, 2);
});

test("a competition that JudoShiai cannot hold is refused", () => {
  const refused = (code: string, l: object) => assert.throws(() => makeFile(readList(l)), (e) => e instanceof Refused && e.code === code, code);
  refused("nobody", list([]));
  refused("too-many-mats", list([athlete("a")], { event: { ...list([]).event, mats: 21 } }));
  refused("too-many-in-class", list(Array.from({ length: 129 }, (_, i) => athlete(`a${i}`))));
  refused("class-name", list([athlete("a", { class: { name: "U13", sex: "F", limit: "-99" } })]));
  refused("class-name", list([athlete("a", { class: { name: "U21", sex: "F", limit: null } })]));
  refused("class-name", list([athlete("a")], { classes: [...classes, { ...classes[0], name: "U-9" }] }));
  refused("class-name", list([athlete("a")], { classes: [...classes, { ...classes[0], sex: "M", name: "U13F" }] }));
  refused("too-many-classes", list([athlete("a")], { classes: [...classes, ...Array.from({ length: 29 }, (_, i) => ({ ...classes[0], name: `K${i}` }))] }));
  refused("too-many-limits", list([athlete("a")], { classes: [...classes, { ...classes[0], name: "X", limits: Array.from({ length: 17 }, (_, i) => `-${i + 20}`) }] }));
});

test("the door: a file, a wrong list named by its field and never its value, and nothing left on the disk", async () => {
  const lines: string[] = [];
  const server = fileServer((l) => lines.push(l));
  await new Promise<void>((done) => server.listen(0, "127.0.0.1", done));
  const url = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  const post = (body: string, type = "application/json") => fetch(`${url}/file`, { method: "POST", headers: { "content-type": type }, body });
  const left = () => fs.readdirSync(os.tmpdir()).filter((n) => /^shi-(?!test)/.test(n)).length;
  const before = left();
  try {
    const ok = await post(JSON.stringify(list([athlete("cd-1")])));
    assert.equal(ok.status, 200);
    const made = (await ok.json()) as { file: string };
    assert.equal(Buffer.from(made.file, "base64").subarray(0, 15).toString(), "SQLite format 3");
    const wrong = await post(JSON.stringify(list([athlete("cd-1", { birthYear: "Hemligt" })])));
    assert.deepEqual([wrong.status, await wrong.json()], [400, { error: "bad-list", field: "athletes[0].birthYear" }]);
    assert.equal((await post(JSON.stringify(list([])))).status, 422);
    assert.equal((await post("{")).status, 400);
    assert.equal((await post("{}", "text/plain")).status, 415);
    assert.equal((await fetch(`${url}/file`)).status, 404);
    assert.equal((await fetch(`${url}/health`)).status, 200);
    assert.ok(lines.every((l) => !/Öberg|Åsa|Hemligt/.test(l)), lines.join());
    assert.equal(left(), before);
  } finally {
    server.close();
  }
});
