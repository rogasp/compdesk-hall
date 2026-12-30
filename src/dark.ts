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
  /** The match for which somebody has said yes to show it all the same. */
  shown: string | null;
};
export type DarkNow = { is: Way | "person" | "class" | null; person: boolean; klass: string | null; match: string };
/** Null = done. "person": a hidden person is on the mat, so it must be asked once more. "class": another match in a dark category has come. */
export type Said = null | "person" | "class" | "disk" | "choice";

export const matchDigest = (parts: readonly string[]) => createHash("sha256").update(JSON.stringify(parts)).digest("hex").slice(0, 16);

export class Dark {
  private readonly data: string;
  private readonly mats = new Map<number, Mat>();
  /** The file could not be read: every mat is dark until somebody shows it. */
  private unsure = false;
  /** The organiser can turn it off: dark by itself when a hidden person is on the mat. */
  auto: () => boolean = () => true;
  onChange: () => void = () => {};
  onLog: (mat: number, mode: Way | "person" | "class" | "show", by: By) => void = () => {};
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
      if (/^[1-9]\d?$/.test(m)) this.mats.set(Number(m), { now: String(x.now ?? ""), way: x.way === "match" || x.way === "until" ? x.way : null, match: String(x.match ?? ""), person: x.person === true, klass: typeof x.klass === "string" ? x.klass : null, certain: x.certain !== false, shown: typeof x.shown === "string" ? x.shown : null });
  }

  private at(mat: number): Mat {
    let x = this.mats.get(mat);
    if (x === undefined) this.mats.set(mat, (x = { now: "", way: this.unsure ? "until" : null, match: "", person: false, klass: null, certain: true, shown: null }));
    return x;
  }
  /** Not only when it is dark now: also when it was chosen to show the picture. */
  private onMat = (x: Mat) => x.person && this.auto();
  of(mat: number): DarkNow {
    const x = this.mats.get(mat);
    if (x === undefined) return { is: this.unsure ? "until" : null, person: false, klass: null, match: "" };
    const person = this.onMat(x);
    const byItself = x.shown === x.now ? null : person ? "person" : x.klass !== null ? "class" : null;
    return { is: x.way ?? byItself, person, klass: x.klass, match: x.now };
  }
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
      x.shown = null;
      if (x.way === "match") {
        // Darkened before any match was known: this is the one it was for.
        if (x.match === "") x.match = match;
        else x.way = null;
      }
    }
    // The yes was for what was known then: a person hidden after it, or a category chosen after it, is dark.
    if ((person && !x.person) || (klass !== null && x.klass === null)) x.shown = null;
    x.person = person;
    x.klass = klass;
    x.certain = sure;
    this.save();
    const is = this.of(mat).is;
    if (is !== before) this.onLog(mat, is ?? "show", "itself");
    this.onChange();
  }
  darken(mat: number, way: Way, by: By): Said {
    if (!Number.isInteger(mat) || mat < 1 || mat > MAX_MATS) return "choice";
    const x = this.at(mat);
    x.way = way;
    x.match = way === "match" ? x.now : "";
    return this.said(mat, way, by);
  }
  /** `sure`: the match for which the person answered yes. Another may have been loaded meanwhile. */
  show(mat: number, sure: string | null, by: By): Said {
    if (!Number.isInteger(mat) || mat < 1 || mat > MAX_MATS) return "choice";
    const x = this.at(mat);
    if (this.onMat(x) && x.shown !== x.now && sure !== x.now) return "person";
    if (x.klass !== null && x.shown !== x.now && sure !== x.now) return "class";
    x.way = null;
    x.shown = x.now;
    return this.said(mat, "show", by);
  }

  private said(mat: number, mode: Way | "show", by: By): Said {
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
