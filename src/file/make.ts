// SPDX-License-Identifier: GPL-3.0-or-later
/**
 * A competition file for JudoShiai, made from a list of entries. The tables are those of version
 * 4.4.2, which also opens and converts older ones. What JudoShiai does with each value was read
 * in its source and tried in the released program: docs/file.md.
 */
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { DatabaseSync } from "node:sqlite";
import { sportsCode } from "./countries.ts";
import type { List, ListClass, Person } from "./list.ts";

/** JudoShiai cannot hold this competition. */
export type Refusal = "too-many-mats" | "too-many-classes" | "too-many-limits" | "too-many-in-class" | "class-name" | "nobody";
export class Refused extends Error {
  readonly code: Refusal;
  constructor(code: Refusal) {
    super(code);
    this.code = code;
  }
}

// Fixed sizes in the program. It does not check them all itself.
const MATS = 20;
const CLASSES = 32;
const LIMITS = 16;
const IN_CLASS = 128;
const MALE = 1;
const FEMALE = 2;
const FLAG_MALE = 0x80;
const FLAG_FEMALE = 0x100;
const NO_LIMIT = 1_000_000;
/** An athlete that must stay without a class: with an empty one JudoShiai picks one by age. */
const UNPLACED = "?";

const TABLES = `
CREATE TABLE competitors ("index" INTEGER, "last" TEXT, "first" TEXT, "birthyear" INTEGER, "belt" INTEGER, "club" TEXT, "regcategory" TEXT, "weight" INTEGER, "visible" INTEGER, "category" TEXT, "deleted" INTEGER, "country" TEXT, "id" TEXT, "seeding" INTEGER, "clubseeding" INTEGER, "comment" TEXT, "coachid" TEXT, UNIQUE("index"));
CREATE TABLE categories ("index" INTEGER, "category" TEXT, "tatami" INTEGER, "deleted" INTEGER, "group" INTEGER, "system" INTEGER, "numcomp" INTEGER, "table" INTEGER, "wishsys" INTEGER, "pos1" INTEGER, "pos2" INTEGER, "pos3" INTEGER, "pos4" INTEGER, "pos5" INTEGER, "pos6" INTEGER, "pos7" INTEGER, "pos8" INTEGER, "color" TEXT, UNIQUE("index"));
CREATE TABLE matches ("category" INTEGER, "number" INTEGER, "blue" INTEGER, "white" INTEGER, "blue_score" INTEGER, "white_score" INTEGER, "blue_points" INTEGER, "white_points" INTEGER, "time" INTEGER, "comment" INTEGER, "deleted" INTEGER, "forcedtatami" INTEGER, "forcednumber" INTEGER, "date" INTEGER, "legend" INTEGER, UNIQUE("category", "number"));
CREATE TABLE info ("item" TEXT, "value" TEXT, UNIQUE("item"));
CREATE TABLE catdef ("age" INTEGER, "agetext" TEXT, "flags" INTEGER, "weight" INTEGER, "weighttext" TEXT, "matchtime" INTEGER, "pintimekoka" INTEGER, "pintimeyuko" INTEGER, "pintimewazaari" INTEGER, "pintimeippon" INTEGER, "resttime" INTEGER, "gstime" INTEGER, "reptime" INTEGER, "layout" TEXT);
`;

/** Girls and boys need different names: with the same one JudoShiai does not find the match time. */
const className = (c: { name: string; sex: string }) => (c.sex === "F" ? `${c.name}F` : c.name);
const keyOf = (p: Person) => JSON.stringify([p.lastName, p.firstName, p.club]);

function check(list: List): void {
  if (list.event.mats > MATS) throw new Refused("too-many-mats");
  if (list.classes.length > CLASSES) throw new Refused("too-many-classes");
  const names = list.classes.map(className);
  // The last - or + in a name is where the weight begins. With it at most 19 bytes: longer is cut at the weigh-in.
  if (new Set(names).size !== names.length || names.some((n) => !/^[^-+?"]+$/.test(n) || Buffer.byteLength(n) > 15)) throw new Refused("class-name");
  if (list.classes.some((c) => c.limits !== null && (c.limits.length === 0 || c.limits.length > LIMITS))) throw new Refused("too-many-limits");
  const count = new Map<string, number>();
  for (const a of list.athletes) {
    if (a.class === null) continue;
    const c = list.classes.find((x) => x.name === a.class?.name && x.sex === a.class.sex);
    if (c === undefined || (a.class.limit !== null && c.limits?.includes(a.class.limit) !== true)) throw new Refused("class-name");
    const k = className(a.class) + (a.class.limit ?? "");
    count.set(k, (count.get(k) ?? 0) + 1);
  }
  if ([...count.values()].some((n) => n > IN_CLASS)) throw new Refused("too-many-in-class");
}

/** One row per weight limit; a class without limits has one row that takes everybody. */
function limitsOf(c: ListClass): [grams: number, text: string][] {
  if (c.limits === null) return [[NO_LIMIT, ""]];
  return c.limits.map((l) => [l.startsWith("+") ? NO_LIMIT : Number(l.slice(1)) * 1000, l]);
}

export function makeFile(list: List): { file: Buffer | null; byHand: string[] } {
  check(list);
  // Two athletes with the same names and club are the same person to JudoShiai when it adds from
  // another file: the second is left out and only counted. They are named here instead.
  const seen = new Set(list.already.map(keyOf));
  const byHand: string[] = [];
  const athletes = list.athletes.filter((a) => {
    if (list.kind === "whole") return true;
    const k = keyOf(a);
    if (seen.has(k)) {
      byHand.push(a.ref);
      return false;
    }
    seen.add(k);
    return true;
  });
  if (list.athletes.length === 0) throw new Refused("nobody");
  if (athletes.length === 0) return { file: null, byHand };

  // SQLite writes to a file: a folder only this user can read, gone when the answer is made.
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "shi-"));
  try {
    const name = path.join(dir, "made.shi");
    const db = new DatabaseSync(name);
    try {
      db.exec("PRAGMA journal_mode=OFF; BEGIN");
      db.exec(TABLES);
      const info = db.prepare("INSERT INTO info VALUES (?, ?)");
      const { event } = list;
      for (const [k, v] of [["Competition", event.name], ["Date", event.date], ["Place", event.place], ["Time", event.start], ["NumTatamis", String(event.mats)]] as const) info.run(k, v);
      const def = db.prepare("INSERT INTO catdef VALUES (?, ?, ?, ?, ?, ?, 0, ?, ?, ?, 600, 0, 0, '')");
      for (const c of list.classes)
        for (const [grams, text] of limitsOf(c))
          def.run(c.maxAge ?? 1000, className(c), c.sex === "F" ? FEMALE : MALE, grams, text, c.matchSeconds, c.hold.yuko, c.hold.wazaAri, c.hold.ippon);
      const add = db.prepare("INSERT INTO competitors VALUES (?, ?, ?, ?, ?, ?, ?, 0, 1, '?', ?, ?, ?, 0, 0, '', '')");
      athletes.forEach((a, i) =>
        add.run(
          i + 10,
          // A single name goes where JudoShiai sorts and calls by.
          a.lastName === "" ? a.firstName : a.lastName,
          a.lastName === "" ? "" : a.firstName,
          a.birthYear,
          a.kyu === null ? 0 : a.kyu <= 6 ? 7 - a.kyu : 30 - a.kyu,
          a.club,
          a.class === null ? UNPLACED : className(a.class) + (a.class.limit ?? ""),
          // An athlete added later with age and sex is moved to the class of that age, by the
          // clock of the computer. Without the sex the class entered is kept.
          list.kind === "late" ? 0 : a.sex === "F" ? FLAG_FEMALE : FLAG_MALE,
          sportsCode(a.country),
          a.ref,
        ),
      );
      db.exec("COMMIT");
    } finally {
      db.close();
    }
    return { file: fs.readFileSync(name), byHand };
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
}
