// SPDX-License-Identifier: GPL-3.0-or-later
/**
 * The persons the organiser has chosen to hide. Kept on this computer only, and why is never asked.
 * Anything that is not certain counts as hidden: a name can be shown later, not taken back.
 */
import fs from "node:fs";
import { sameName, type Athlete, type Info } from "./follow.ts";
import { readFile, replaceFile } from "./store.ts";
import type { Named } from "./wire.ts";

const FILE = "hidden.json";
const MAX = 500;
type Person = { last: string; first: string; /** JudoShiai's number, and the competition it holds in. */ index: number; event: string };
type Saved = { auto: boolean; people: Person[] };
export const eventOf = (i: Info) => `${(i.name ?? "").trim()}\n${(i.date ?? "").trim()}`;
const flat = (x: string) => x.trim().normalize("NFC").toLowerCase();
const sameFull = (a: { last: string; first: string }, b: { last: string; first: string }) => flat(a.last) === flat(b.last) && flat(a.first) === flat(b.first);

export class Hidden {
  private readonly data: string;
  private people: Person[] = [];
  private withDark = true;
  /** The list is there but cannot be read: then nobody's name is shown. */
  broken = false;
  onChange: () => void = () => {};

  constructor(data: string) {
    this.data = data;
    try {
      const had = readFile<Saved>(data, FILE);
      if (had === null) return;
      if (!Array.isArray(had.people) || had.people.some((p) => typeof p.last !== "string" || typeof p.first !== "string")) throw new Error("not a list");
      this.people = had.people;
      this.withDark = had.auto !== false;
    } catch {
      this.broken = true;
    }
  }
  /** The picture goes dark by itself when a hidden person is on the mat. */
  get auto(): boolean {
    return this.withDark;
  }
  get count(): number {
    return this.people.length;
  }

  /** One of JudoShiai's athletes: by name, or by number, so that a corrected spelling does not show them. */
  chosen(a: Pick<Athlete, "last" | "first" | "index">, info: Info): boolean {
    return this.which(a, info) >= 0;
  }
  /** Which one in the list this is, for the page; -1 = not chosen. */
  which(a: Pick<Athlete, "last" | "first" | "index">, info: Info): number {
    return this.people.findIndex((p) => sameFull(p, a) || (p.index === a.index && p.event === eventOf(info)));
  }
  isHidden = (a: Pick<Athlete, "last" | "first" | "index">, info: Info): boolean => this.broken || this.chosen(a, info);
  /** A name on a timer that is in no list we have: it may be cut, and the list may not have come yet. */
  mayBe = (p: Named): boolean => this.people.some((x) => sameName(p, x) || (!p.cut && sameFull(p, x)));
  /** With anyone hidden, a name that we cannot look up is not shown. */
  get careful(): boolean {
    return this.broken || this.people.length > 0;
  }

  /** As they are kept: the spelling may have been corrected in JudoShiai since. */
  get list(): readonly { last: string; first: string }[] {
    return this.people;
  }
  /** False = the list is full. */
  hide(a: Athlete, info: Info): boolean {
    if (this.chosen(a, info)) return true;
    if (this.people.length >= MAX) return false;
    this.keep([...this.people, { last: a.last, first: a.first, index: a.index, event: eventOf(info) }]);
    return true;
  }
  /** `name` too: the list may have changed since the page was drawn. */
  show(id: number, last: string, first: string): void {
    const p = this.people[id];
    if (p?.last === last && p.first === first) this.keep(this.people.filter((_, i) => i !== id));
  }
  setAuto(on: boolean): void {
    this.withDark = on;
    this.keep(this.people);
  }
  /** After a list that could not be read: from the beginning, once a person has said so. */
  startAnew(): void {
    this.keep([]);
  }
  /** Holds at once, also when it cannot be saved. */
  private keep(people: Person[]): void {
    this.people = people;
    this.broken = false;
    try {
      fs.mkdirSync(this.data, { recursive: true, mode: 0o700 });
      replaceFile(this.data, FILE, { auto: this.withDark, people } satisfies Saved);
    } finally {
      this.onChange();
    }
  }
}
