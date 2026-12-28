// SPDX-License-Identifier: GPL-3.0-or-later
/**
 * The looks of the stream strip: the club's own templates, which mat has which, and which mat
 * has a pause. A mat without a choice, or whose template cannot be read, has the strip as it always was.
 */
import { createHash, randomBytes } from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { clean, Wrong } from "./page/template.js";
import { BUILT_IN, builtIn, whole } from "./page/templates.js";
import { readFile, replaceFile } from "./store.ts";

const FOLDER = "looks";
const CHOICES = "looks.json";
const MAX_OWN = 50;
const MAX_MATS = 50;
/** What a mat has when nothing is chosen. The strip draws it by itself, without any template. */
const STANDARD = "standard";

type Kept = { name: string; text: string; key: string };
/** `look`: the key of the template to draw, null = the strip as it always was. */
export type MatLook = { look: string | null; paused: boolean };
const keep = (x: { name: string }): Kept => {
  const text = JSON.stringify(x);
  return { name: x.name, text, key: createHash("sha256").update(text).digest("hex").slice(0, 16) };
};

export class Looks {
  private readonly data: string;
  private readonly all = new Map<string, Kept>();
  private mats: Record<string, string> = {};
  /** Not kept: after a new start the score is shown. */
  private readonly paused = new Set<number>();
  /** A mat may look different now. */
  onChange: () => void = () => {};

  constructor(data: string) {
    this.data = data;
    for (const id of BUILT_IN) this.all.set(id, keep(clean(builtIn(id))));
    let files: string[] = [];
    try {
      files = fs.readdirSync(this.folder);
    } catch {
      // None made yet.
    }
    for (const f of files) {
      const id = /^([0-9a-f]{12})\.json$/.exec(f)?.[1];
      if (id === undefined) continue;
      try {
        this.all.set(id, keep(clean(whole(readFile(this.folder, f)))));
      } catch {
        // Changed by hand, or half a disk: left where it is, and not used.
      }
    }
    try {
      const had = readFile<{ mats?: unknown }>(data, CHOICES)?.mats;
      if (typeof had === "object" && had !== null) this.mats = Object.fromEntries(Object.entries(had).filter(([m, id]) => /^[1-9]\d?$/.test(m) && typeof id === "string") as [string, string][]);
    } catch {
      // Chosen again on the page.
    }
  }
  private get folder(): string {
    return path.join(this.data, FOLDER);
  }

  /** The club's own, by name. The built-in ones are known to the page. */
  get own(): { id: string; name: string }[] {
    return [...this.all].filter(([id]) => !BUILT_IN.includes(id)).map(([id, k]) => ({ id, name: k.name })).sort((a, b) => a.name.localeCompare(b.name));
  }
  get chosen(): { mats: Record<string, string>; paused: number[] } {
    return { mats: { ...this.mats }, paused: [...this.paused] };
  }
  text = (id: string): string | null => this.all.get(id)?.text ?? null;

  /** `idle`: the mat has no match. */
  of(mat: number, idle = false): MatLook {
    const id = this.mats[String(mat)] ?? STANDARD;
    const paused = this.paused.has(mat);
    // The pause, and that there are no matches, is something only a template has.
    const drawn = paused || idle;
    const look = id === STANDARD && !drawn ? null : (this.all.get(id) ?? (drawn ? this.all.get(STANDARD) : undefined))?.key ?? null;
    return { look, paused };
  }
  /** A template that a mat has now, by its key. No other leaves this computer. */
  shown(key: string): string | null {
    const used = new Set([...Object.values(this.mats), STANDARD]);
    for (const id of used) {
      const k = this.all.get(id);
      if (k?.key === key) return k.text;
    }
    return null;
  }

  /** A new one, or one of the club's own again. A built-in one is never changed: a copy is made. */
  save(id: string | null, x: unknown): string {
    const made = keep(clean(whole(x)));
    if (made.name.trim() === "") throw new Wrong("name");
    const to = id !== null && this.all.has(id) && !BUILT_IN.includes(id) ? id : randomBytes(6).toString("hex");
    if (!this.all.has(to) && this.own.length >= MAX_OWN) throw new Wrong("too-many-looks");
    fs.mkdirSync(this.folder, { recursive: true, mode: 0o700 });
    replaceFile(this.folder, `${to}.json`, JSON.parse(made.text));
    this.all.set(to, made);
    this.onChange();
    return to;
  }
  remove(id: string): void {
    if (BUILT_IN.includes(id) || !this.all.has(id)) return;
    this.keepMats(Object.fromEntries(Object.entries(this.mats).filter(([, x]) => x !== id)));
    fs.rmSync(path.join(this.folder, `${id}.json`), { force: true });
    this.all.delete(id);
    this.onChange();
  }
  use(mat: number, id: string): void {
    if (!Number.isInteger(mat) || mat < 1 || mat > MAX_MATS || !this.all.has(id)) throw new Wrong("choice");
    this.keepMats({ ...this.mats, [String(mat)]: id });
    this.onChange();
  }
  pause(mat: number, on: boolean): void {
    if (!Number.isInteger(mat) || mat < 1 || mat > MAX_MATS) throw new Wrong("choice");
    if (on) this.paused.add(mat);
    else this.paused.delete(mat);
    this.onChange();
  }
  private keepMats(mats: Record<string, string>): void {
    fs.mkdirSync(this.data, { recursive: true, mode: 0o700 });
    replaceFile(this.data, CHOICES, { mats });
    this.mats = mats;
  }
}
