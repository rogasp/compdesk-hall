// SPDX-License-Identifier: GPL-3.0-or-later
/**
 * The categories whose matches are dark in the stream: whole age groups, or single categories. Kept on
 * the disk and never forgotten by itself. Anything that is not certain counts as dark.
 */
import fs from "node:fs";
import type { Info, Klass } from "./follow.ts";
import { eventOf } from "./hidden.ts";
import { readFile, replaceFile } from "./store.ts";

const FILE = "dark-classes.json";
const MAX = 500;
/** `index`: JudoShiai's number, so that a category that gets a new name there stays dark. */
type One = { name: string; index: number | null; event: string };
type Saved = { groups: string[]; classes: One[] };
type Named = Pick<Klass, "name" | "index">;
export type Group = { group: string; on: boolean; classes: { name: string; on: boolean }[] };

const flat = (x: string) => x.trim().normalize("NFC").toLowerCase();
/** JudoShiai's names are free text: "U11F-32", "FU11 -32" and "Girls U11 -32" are U11, "U11/U13 -30" is both, "Herrar -73" is Herrar. */
export function groupsOf(name: string): string[] {
  const ages = [...name.matchAll(/(?<![\p{L}\d])\p{L}?U\s?-?(\d{1,2})(?!\d)/giu)].map((m) => `U${String(Number(m[1]))}`);
  if (ages.length > 0) return [...new Set(ages)];
  return [name.replace(/(\s*[-+]\s*|\s+)\d+([.,]\d+)?\s*(kg)?\s*$/i, "").trim() || name.trim()];
}
/** The timer's shortest room for a category's name. A text that fills it may go on. */
const ROOM = 7;
/** The youngest first, then the others by name. */
const order = (a: string, b: string) => {
  const [x, y] = [a, b].map((g) => Number(/^U(\d+)$/.exec(g)?.[1] ?? 1000)) as [number, number];
  return x - y || a.localeCompare(b, "en", { numeric: true });
};

export class DarkClasses {
  private readonly data: string;
  private groups: string[] = [];
  private classes: One[] = [];
  /** The choice is there but cannot be read: then every match is dark. */
  broken = false;
  onChange: () => void = () => {};

  constructor(data: string) {
    this.data = data;
    try {
      const had = readFile<Saved>(data, FILE);
      if (had === null) return;
      if (!Array.isArray(had.groups) || !Array.isArray(had.classes) || had.groups.some((g) => typeof g !== "string") || had.classes.some((c) => typeof c.name !== "string")) throw new Error("not a choice");
      this.groups = had.groups;
      this.classes = had.classes;
    } catch {
      this.broken = true;
    }
  }
  get count(): number {
    return this.groups.length + this.classes.length;
  }
  private inGroup = (name: string) => groupsOf(name).some((x) => this.groups.some((g) => flat(g) === flat(x)));
  private same = (c: One, name: string, index: number | null, info: Info) => flat(c.name) === flat(name) || (index !== null && c.index === index && c.event === eventOf(info));

  /** The start of a name, as the timer has it: can it be one that is dark? */
  private mayBeDark(text: string): boolean {
    if (text.trim() === "") return this.count > 0;
    if (Buffer.byteLength(text) < ROOM) return false;
    if (this.classes.some((c) => flat(c.name).startsWith(flat(text))) || this.groups.some((g) => flat(g).startsWith(flat(text)))) return true;
    // The age may stand in what we do not see, or half of it.
    const half = /U\s?-?(\d?)$/i.exec(text)?.[1];
    if (half !== undefined) return this.groups.some((g) => new RegExp(`^U${half}`, "i").test(g));
    return !/^U\d+$/.test(groupsOf(text)[0] ?? "") && this.groups.some((g) => /^U\d+$/.test(g));
  }
  /**
   * The category for which the picture is dark, or null. `names`: every category the match can be in.
   * `cut`: they are not from a list but the text of the timer, which may be the start of a name.
   */
  darkens(names: readonly string[], cut: boolean, all: readonly Named[], info: Info): string | null {
    if (this.broken) return names[0] ?? "";
    return names.find((name) => {
      if (this.inGroup(name) || (cut && this.mayBeDark(name))) return true;
      const index = all.find((c) => c.name === name)?.index ?? null;
      return this.classes.some((c) => this.same(c, name, index, info));
    }) ?? null;
  }

  /** As the page shows it. A choice that no category has now is there too, or nobody could take it away. */
  list(all: readonly Named[], info: Info): Group[] {
    const groups = new Map<string, Group>();
    const at = (group: string) => {
      const had = groups.get(flat(group));
      if (had !== undefined) return had;
      const made: Group = { group, on: this.groups.some((g) => flat(g) === flat(group)), classes: [] };
      groups.set(flat(group), made);
      return made;
    };
    for (const g of this.groups) at(g);
    // One that is for two ages stands in both.
    for (const c of all) {
      const on = this.inGroup(c.name) || this.classes.some((x) => this.same(x, c.name, c.index, info));
      for (const g of groupsOf(c.name)) at(g).classes.push({ name: c.name, on });
    }
    for (const x of this.classes) if (!all.some((c) => this.same(x, c.name, c.index, info))) for (const g of groupsOf(x.name)) at(g).classes.push({ name: x.name, on: true });
    for (const g of groups.values()) g.classes.sort((a, b) => a.name.localeCompare(b.name, "en", { numeric: true }));
    return [...groups.values()].sort((a, b) => order(a.group, b.group));
  }

  /** False = there is no such group now. */
  setGroup(group: string, on: boolean, all: readonly Named[], info: Info): boolean {
    const g = this.list(all, info).find((x) => x.group === group);
    if (g === undefined) return false;
    this.keep(
      [...this.groups.filter((x) => flat(x) !== flat(group)), ...(on ? [group] : [])],
      // The group says it all: single choices in it are not left behind.
      this.without(g.classes.map((c) => c.name), all, info),
    );
    return true;
  }
  /** One category. With every one in a group chosen it is the group; without one of them it is the others. */
  setClass(name: string, on: boolean, all: readonly Named[], info: Info): boolean {
    const mine = this.list(all, info).filter((x) => x.classes.some((c) => c.name === name));
    if (mine.length === 0) return false;
    const one = (n: string): One => ({ name: n, index: all.find((a) => a.name === n)?.index ?? null, event: eventOf(info) });
    let groups = this.groups;
    let classes = this.without([name], all, info);
    if (on) classes.push(one(name));
    for (const g of mine) {
      const others = g.classes.filter((c) => c.name !== name);
      if (on ? others.every((c) => c.on) : g.on) groups = groups.filter((x) => flat(x) !== flat(g.group));
      if (on && others.every((c) => c.on)) groups = [...groups, g.group];
      if (!on && g.on) classes.push(...others.filter((c) => !classes.some((x) => x.name === c.name)).map((c) => one(c.name)));
    }
    classes = classes.filter((c) => !groupsOf(c.name).some((x) => groups.some((g) => flat(g) === flat(x))));
    if (classes.length > MAX) return false;
    this.keep(groups, classes);
    return true;
  }
  private without(names: readonly string[], all: readonly Named[], info: Info): One[] {
    return this.classes.filter((c) => !names.some((n) => this.same(c, n, all.find((a) => a.name === n)?.index ?? null, info)));
  }
  /** After a choice that could not be read: from the beginning, once a person has said so. */
  startAnew(): void {
    this.keep([], []);
  }
  /** Holds at once, also when it cannot be saved. */
  private keep(groups: string[], classes: One[]): void {
    this.groups = groups;
    this.classes = classes;
    this.broken = false;
    try {
      fs.mkdirSync(this.data, { recursive: true, mode: 0o700 });
      replaceFile(this.data, FILE, { groups, classes } satisfies Saved);
    } finally {
      this.onChange();
    }
  }
}
