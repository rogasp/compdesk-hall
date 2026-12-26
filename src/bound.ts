// SPDX-License-Identifier: GPL-3.0-or-later
/**
 * Which competition this hall shows. JudoShiai can open any file, at any moment: a training
 * competition, last year's. What is open is compared with the one that was chosen, and as long as it
 * is another one nothing of it leaves this computer (S2.42).
 */
import { createHash } from "node:crypto";
import type { Info, Snapshot } from "./follow.ts";
import { readFile, replaceFile } from "./store.ts";

const FILE = "follow-competition.json";
/** With fewer athletes than this the list says nothing. */
const ENOUGH = 8;
/** Athletes come and go, but another competition with the same name has other athletes. */
const SHARED = 0.2;

type Saved = { eventId: string; name: string; date: string; people: string[] };
const nameOf = (i: Info) => (i.name ?? "").trim();
const dateOf = (i: Info) => (i.date ?? "").trim();

export class Bound {
  private readonly folder: string;
  private saved: Saved | null = null;
  constructor(folder: string) {
    this.folder = folder;
    try {
      this.saved = readFile<Saved>(folder, FILE);
    } catch {
      // Not whole: bound again to what is open when the hall is paired the next time.
    }
  }
  get name(): string | null {
    return this.saved?.name ?? null;
  }
  isFor = (eventId: string) => this.saved?.eventId === eventId;

  /** Not the names themselves: enough to know them again, for this competition only. */
  private people(s: Snapshot, eventId: string): string[] {
    return Object.values(s.athletes).map((a) => createHash("sha256").update(JSON.stringify([eventId, a.index, a.last, a.first])).digest("hex").slice(0, 10)).sort();
  }
  /** From now on this is the competition. */
  bind(eventId: string, s: Snapshot): void {
    const next = { eventId, name: nameOf(s.info), date: dateOf(s.info), people: this.people(s, eventId) };
    if (JSON.stringify(next) === JSON.stringify(this.saved)) return;
    this.saved = next;
    replaceFile(this.folder, FILE, next);
  }
  /** By name and date alone: asked first in every round, before anything else is read. */
  isNamed = (i: Info) => this.saved === null || i.name === undefined || (nameOf(i) === this.saved.name && dateOf(i) === this.saved.date);
  /** With everything read. The same name and date can stand on two files. */
  isSame(s: Snapshot): boolean {
    if (this.saved === null) return true;
    if (!this.isNamed(s.info)) return false;
    const had = new Set(this.saved.people);
    const now = this.people(s, this.saved.eventId);
    if (had.size < ENOUGH || now.length < ENOUGH) return true;
    return now.filter((p) => had.has(p)).length >= SHARED * Math.min(had.size, now.length);
  }
}
