// SPDX-License-Identifier: GPL-3.0-or-later
/**
 * Which mats have a dark picture in the stream. A state of its own, kept on the disk and never worked
 * out from what the strip shows: a lost signal or a new start must not light the picture up again.
 */
import { createHash } from "node:crypto";
import fs from "node:fs";
import { readFile, replaceFile } from "./store.ts";

const FILE = "dark.json";
export const MAX_MATS = 50;

export type Way = "match" | "until";
export type By = "computer" | "phone" | "itself";
type Mat = {
  /** The match on the mat, "" = none seen yet. A digest: no name is kept here. */
  now: string;
  /** Darkened by a person. For a match: until another than this one is loaded; "" = the next one. */
  way: Way | null;
  match: string;
  /** A hidden person is in the match that is on the mat. */
  person: boolean;
  /** The category it is dark for: the organiser has chosen to darken it. */
  klass: string | null;
  /** It was read from JudoShiai's lists, not from the timer's short text. */
  certain: boolean;
};
/** `is`: the reason that counts most: a category goes before a person, and a person before what is done by hand. `way`: darkened by hand, the only one that a button takes away. */
export type DarkNow = { is: Way | "person" | "class" | null; way: Way | null; klass: string | null; match: string };
/** Null = done. */
export type Said = null | "disk" | "choice";

export const matchDigest = (parts: readonly string[]) => createHash("sha256").update(JSON.stringify(parts)).digest("hex").slice(0, 16);

export class Dark {
  private readonly data: string;
  private readonly mats = new Map<number, Mat>();
  /** The file could not be read: every mat is dark until somebody shows it. */
  private unsure = false;
  /** The organiser can turn it off: dark by itself when a hidden person is on the mat. */
  auto: () => boolean = () => true;
  onChange: () => void = () => {};
  /** "undo": no longer dark by hand, but still for a person or a category. */
  onLog: (mat: number, mode: Way | "person" | "class" | "show" | "undo", by: By) => void = () => {};
  onDisk: () => void = () => {};

  constructor(data: string) {
    this.data = data;
    let had: Record<string, Partial<Mat>> = {};
    try {
      const kept = readFile<{ mats: Record<string, Partial<Mat>>; unsure?: boolean }>(data, FILE);
      had = kept?.mats ?? {};
      this.unsure = kept?.unsure === true;
    } catch {
      this.unsure = true;
    }
    for (const [m, x] of Object.entries(had))
      if (/^[1-9]\d?$/.test(m)) this.mats.set(Number(m), { now: String(x.now ?? ""), way: x.way === "match" || x.way === "until" ? x.way : null, match: String(x.match ?? ""), person: x.person === true, klass: typeof x.klass === "string" ? x.klass : null, certain: x.certain !== false });
  }

  private at(mat: number): Mat {
    let x = this.mats.get(mat);
    if (x === undefined) this.mats.set(mat, (x = { now: "", way: this.unsure ? "until" : null, match: "", person: false, klass: null, certain: true }));
    return x;
  }
  of(mat: number): DarkNow {
    const x = this.mats.get(mat);
    if (x === undefined) return { is: this.unsure ? "until" : null, way: this.unsure ? "until" : null, klass: null, match: "" };
    return { is: x.klass !== null ? "class" : x.person && this.auto() ? "person" : x.way, way: x.way, klass: x.klass, match: x.now };
  }
  known = (): number[] => [...this.mats.keys()];
  is = (mat: number): boolean => this.of(mat).is !== null;

  /**
   * What the timer has loaded. Called only with a match that has two names: anything else changes nothing.
   * A category that is known to be dark stays so for that match, whatever is lost or opened meanwhile;
   * `chose`: only the organiser's new choice takes it away.
   */
  loaded(mat: number, match: string, person: boolean, read: string | null = null, certain = true, chose = false): void {
    const had = this.mats.get(mat);
    const stays = had?.now === match && had.klass !== null && !chose && (had.certain ? read === null || !certain : read === null && !certain);
    const klass = stays ? had.klass : read;
    const sure = stays ? had.certain : certain;
    if (had?.now === match && had.person === person && had.klass === klass && had.certain === sure) return;
    const x = this.at(mat);
    const before = this.of(mat).is;
    if (x.now !== match) {
      x.now = match;
      if (x.way === "match") {
        // Darkened before any match was known: this is the one it was for.
        if (x.match === "") x.match = match;
        else x.way = null;
      }
    }
    x.person = person;
    x.klass = klass;
    x.certain = sure;
    this.save();
    const is = this.of(mat).is;
    if (is !== before) this.onLog(mat, is ?? "show", "itself");
    this.onChange();
  }
  /** Nothing can be read from the mat now, and the organiser has taken away what it was dark for. */
  let(mat: number, person: boolean, klass: boolean): void {
    const x = this.mats.get(mat);
    if (x === undefined || !((person && x.person) || (klass && x.klass !== null))) return;
    this.loaded(mat, x.now, x.person && !person, klass ? null : x.klass, x.certain, true);
  }
  darken(mat: number, way: Way, by: By): Said {
    if (!Number.isInteger(mat) || mat < 1 || mat > MAX_MATS) return "choice";
    const x = this.at(mat);
    x.way = way;
    x.match = way === "match" ? x.now : "";
    return this.said(mat, way, by);
  }
  /** Takes away what was darkened by hand, and nothing else: a hidden person and a dark category are changed where they were chosen. */
  show(mat: number, by: By): Said {
    if (!Number.isInteger(mat) || mat < 1 || mat > MAX_MATS) return "choice";
    this.at(mat).way = null;
    return this.said(mat, this.is(mat) ? "undo" : "show", by);
  }

  private said(mat: number, mode: Way | "show" | "undo", by: By): Said {
    const kept = this.save();
    this.onLog(mat, mode, by);
    this.onChange();
    return kept ? null : "disk";
  }
  private save(): boolean {
    try {
      fs.mkdirSync(this.data, { recursive: true, mode: 0o700 });
      replaceFile(this.data, FILE, { mats: Object.fromEntries(this.mats), unsure: this.unsure });
      return true;
    } catch {
      this.onDisk();
      return false;
    }
  }
}
