// SPDX-License-Identifier: GPL-3.0-or-later
/**
 * The list that a file is made from: the entries of a competition, as CompDesk hands them over
 * (docs/file.md). Read strictly, since what comes out is opened by another program.
 */
export const FORMAT = "compdesk-judoshiai-list/1";
export const MAX_ATHLETES = 5000;

export type Sex = "F" | "M";
export interface ListClass {
  readonly name: string;
  readonly sex: Sex | "X";
  readonly maxAge: number | null;
  readonly matchSeconds: number;
  readonly hold: { readonly yuko: number; readonly wazaAri: number; readonly ippon: number };
  readonly limits: readonly string[] | null;
}
export interface Person {
  readonly firstName: string;
  readonly lastName: string;
  readonly club: string;
}
export interface Athlete extends Person {
  readonly ref: string;
  readonly country: string;
  readonly birthYear: number;
  readonly sex: Sex;
  readonly kyu: number | null;
  readonly class: { readonly name: string; readonly sex: Sex | "X"; readonly limit: string | null } | null;
}
export interface List {
  readonly kind: "whole" | "late";
  readonly event: { readonly name: string; readonly date: string; readonly place: string; readonly start: string; readonly mats: number };
  readonly classes: readonly ListClass[];
  readonly athletes: readonly Athlete[];
  readonly already: readonly Person[];
}

/** The field that is wrong, never its value: values are names. */
export class ListError extends Error {}

type Obj = Record<string, unknown>;
const bad = (field: string): never => {
  throw new ListError(field);
};
const obj = (v: unknown, f: string): Obj => (typeof v === "object" && v !== null && !Array.isArray(v) ? (v as Obj) : bad(f));
const arr = (v: unknown, f: string, max: number): unknown[] => (Array.isArray(v) && v.length <= max ? v : bad(f));
const text = (v: unknown, f: string, max: number, form?: RegExp): string =>
  // No control characters: nothing a person writes has them.
  typeof v === "string" && v.length <= max && !/\p{Cc}/u.test(v) && (form === undefined || form.test(v)) ? v : bad(f);
const whole = (v: unknown, f: string, min: number, max: number): number =>
  typeof v === "number" && Number.isInteger(v) && v >= min && v <= max ? v : bad(f);
const one = <T extends string>(v: unknown, f: string, of: readonly T[]): T => (of.includes(v as T) ? (v as T) : bad(f));
const LIMIT = /^[+-]\d{1,3}$/;
const person = (o: Obj, f: string): Person => ({
  firstName: text(o["firstName"], `${f}.firstName`, 400),
  lastName: text(o["lastName"], `${f}.lastName`, 400),
  club: text(o["club"], `${f}.club`, 400),
});

export function readList(v: unknown): List {
  const o = obj(v, "list");
  if (o["format"] !== FORMAT) bad("format");
  const kind = one(o["kind"], "kind", ["whole", "late"] as const);
  const e = obj(o["event"], "event");
  return {
    kind,
    event: {
      name: text(e["name"], "event.name", 200),
      date: text(e["date"], "event.date", 10, /^\d{4}-\d{2}-\d{2}$/),
      place: text(e["place"], "event.place", 200),
      start: text(e["start"], "event.start", 5, /^\d{2}:\d{2}$/),
      mats: whole(e["mats"], "event.mats", 1, 1000),
    },
    classes: arr(o["classes"], "classes", 200).map((x, i) => {
      const f = `classes[${i}]`;
      const c = obj(x, f);
      const h = obj(c["hold"], `${f}.hold`);
      return {
        name: text(c["name"], `${f}.name`, 40),
        sex: one(c["sex"], `${f}.sex`, ["F", "M", "X"] as const),
        maxAge: c["maxAge"] === null ? null : whole(c["maxAge"], `${f}.maxAge`, 1, 120),
        matchSeconds: whole(c["matchSeconds"], `${f}.matchSeconds`, 30, 1800),
        hold: {
          yuko: whole(h["yuko"], `${f}.hold.yuko`, 0, 60),
          wazaAri: whole(h["wazaAri"], `${f}.hold.wazaAri`, 1, 60),
          ippon: whole(h["ippon"], `${f}.hold.ippon`, 1, 60),
        },
        limits: c["limits"] === null ? null : arr(c["limits"], `${f}.limits`, 100).map((l) => text(l, `${f}.limits`, 4, LIMIT)),
      };
    }),
    athletes: arr(o["athletes"], "athletes", MAX_ATHLETES).map((x, i) => {
      const f = `athletes[${i}]`;
      const a = obj(x, f);
      const c = a["class"] === null ? null : obj(a["class"], `${f}.class`);
      return {
        ...person(a, f),
        ref: text(a["ref"], `${f}.ref`, 19, /^[A-Za-z0-9-]+$/),
        country: text(a["country"], `${f}.country`, 2, /^([A-Za-z]{2})?$/),
        birthYear: whole(a["birthYear"], `${f}.birthYear`, 1900, 2200),
        sex: one(a["sex"], `${f}.sex`, ["F", "M"] as const),
        kyu: a["kyu"] === null ? null : whole(a["kyu"], `${f}.kyu`, 1, 9),
        class:
          c === null
            ? null
            : {
                name: text(c["name"], `${f}.class.name`, 40),
                sex: one(c["sex"], `${f}.class.sex`, ["F", "M", "X"] as const),
                limit: c["limit"] === null ? null : text(c["limit"], `${f}.class.limit`, 4, LIMIT),
              },
      };
    }),
    already: kind === "whole" ? [] : arr(o["already"], "already", MAX_ATHLETES).map((x, i) => person(obj(x, `already[${i}]`), `already[${i}]`)),
  };
}
