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
/** JudoShiai's names are free text: "U11F-32" and "F U11 -32" are U11, "Herrar -73" is Herrar. */
export function groupOf(name: string): string {
  const age = /(?<![\p{L}\d])U\s?-?(\d{1,2})(?!\d)/iu.exec(name)?.[1];
  if (age !== undefined) return `U${String(Number(age))}`;
  return name.replace(/(\s*[-+]\s*|\s+)\d+([.,]\d+)?\s*(kg)?\s*$/i, "").trim() || name.trim();
}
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
  private inGroup = (name: string) => this.groups.some((g) => flat(g) === flat(groupOf(name)));
  private same = (c: One, name: string, index: number | null, info: Info) => flat(c.name) === flat(name) || (index !== null && c.index === index && c.event === eventOf(info));

  /**
   * The category for which the picture is dark, or null. `names`: every category the match can be in.
   * `cut`: they are not from a list but the start of a name, as the timer has it.
   */
  darkens(names: readonly string[], cut: boolean, all: readonly Named[], info: Info): string | null {
    if (this.broken) return names[0] ?? "";
    const fits = (chosen: string, text: string) => flat(chosen).startsWith(flat(text));
    return names.find((name) => {
      if (this.inGroup(name)) return true;
      if (cut && (this.groups.some((g) => fits(g, name)) || this.classes.some((c) => fits(c.name, name)))) return true;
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
    for (const c of all) {
      const g = at(groupOf(c.name));
      g.classes.push({ name: c.name, on: g.on || this.classes.some((x) => this.same(x, c.name, c.index, info)) });
    }
    for (const x of this.classes) if (!all.some((c) => this.same(x, c.name, c.index, info))) at(groupOf(x.name)).classes.push({ name: x.name, on: true });
    for (const g of groups.values()) g.classes.sort((a, b) => a.name.localeCompare(b.name, "en", { numeric: true }));
    return [...groups.values()].sort((a, b) => order(a.group, b.group));
  }

  /** False = there is no such group now. */
  setGroup(group: string, on: boolean, all: readonly Named[], info: Info): boolean {
    if (!this.list(all, info).some((g) => g.group === group)) return false;
    this.keep(
      [...this.groups.filter((g) => flat(g) !== flat(group)), ...(on ? [group] : [])],
      // The group says it all: single choices in it are not left behind.
      this.classes.filter((c) => flat(groupOf(c.name)) !== flat(group) && !all.some((a) => this.same(c, a.name, a.index, info) && flat(groupOf(a.name)) === flat(group))),
    );
    return true;
  }
  /** One category. With every one in a group chosen it is the group; without one of them it is the others. */
  setClass(name: string, on: boolean, all: readonly Named[], info: Info): boolean {
    const g = this.list(all, info).find((x) => x.classes.some((c) => c.name === name));
    if (g === undefined) return false;
    const chosen = g.classes.filter((c) => (c.name === name ? on : c.on));
    if (chosen.length === g.classes.length) return this.setGroup(g.group, true, all, info);
    const others = this.classes.filter((c) => !g.classes.some((x) => this.same(c, x.name, all.find((a) => a.name === x.name)?.index ?? null, info)));
    if (others.length + chosen.length > MAX) return false;
    this.keep(this.groups.filter((x) => flat(x) !== flat(g.group)), [...others, ...chosen.map((c) => ({ name: c.name, index: all.find((a) => a.name === c.name)?.index ?? null, event: eventOf(info) }))]);
    return true;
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
