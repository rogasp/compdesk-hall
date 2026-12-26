// SPDX-License-Identifier: GPL-3.0-or-later
/**
 * Everything the hall program must not lose, in one folder (ADR-0030, R7.5). `journal.jsonl` only
 * grows: a line is on disk before the function that wrote it returns. The other files are replaced
 * whole, never half.
 */
import fs from "node:fs";
import path from "node:path";
import type { MatPackage } from "@compdesk/mat-package";
import type { PackageRef } from "@compdesk/rules";
import type { ReportedScore } from "@compdesk/sport-judo";

/** A match as a timer knows it: our own number for it, never used for another match. */
export type Slot = {
  k: "slot";
  slot: number;
  mat: number;
  matchId: string;
  digest: string;
  rules: PackageRef;
  white: string;
  blue: string;
};
export type Verdict = { ok: true; winner: "white" | "blue"; method: string } | { ok: false; error: string };
export type Result = {
  k: "result";
  id: string;
  slot: number;
  mat: number;
  matchId: string;
  digest: string;
  at: number;
  program: string;
  score: ReportedScore;
  verdict: Verdict;
};
/** The cloud's answer to one result. After it the result is not sent again. */
export type Answer = { k: "answer"; id: string; outcome: "saved" | "already" | "conflict" | "refused"; reason?: string };
/** A result for a match this folder has never served: kept as it came, for a person to read. */
export type Stray = { k: "stray"; at: number; from: string; values: Record<string, number | string> };
export type Line = Slot | Result | Answer | Stray;

export type Pairing = { cloud: string; token: string; deviceId: string; eventId: string };
export type Me = { eventName: string; matCount: number; judoshiaiMats: number[] };
export type StoredPackage = { digest: string; package: MatPackage | null; savedAt: string };

function syncFolder(folder: string): void {
  // Windows cannot open a folder; its rename is on disk without this.
  if (process.platform === "win32") return;
  const f = fs.openSync(folder, "r");
  try {
    fs.fsyncSync(f);
  } finally {
    fs.closeSync(f);
  }
}

export function readFile<T>(folder: string, name: string): T | null {
  const file = path.join(folder, name);
  return fs.existsSync(file) ? (JSON.parse(fs.readFileSync(file, "utf8")) as T) : null;
}
/** Replaced whole, never half. On disk when this returns. */
export function replaceFile(folder: string, name: string, value: unknown): void {
  const file = path.join(folder, name);
  const f = fs.openSync(`${file}.new`, "w", 0o600);
  try {
    fs.writeSync(f, JSON.stringify(value));
    fs.fsyncSync(f);
  } finally {
    fs.closeSync(f);
  }
  fs.renameSync(`${file}.new`, file);
  syncFolder(folder);
}

export class Store {
  readonly lines: Line[] = [];
  private readonly folder: string;
  private readonly journal: number;

  constructor(folder: string) {
    this.folder = folder;
    fs.mkdirSync(folder, { recursive: true, mode: 0o700 });
    const file = path.join(folder, "journal.jsonl");
    const text = fs.existsSync(file) ? fs.readFileSync(file) : Buffer.alloc(0);
    // A line cut short by a power cut was never confirmed to anyone: take it away.
    const whole = text.lastIndexOf(10) + 1;
    for (const line of text.subarray(0, whole).toString().split("\n"))
      if (line !== "") this.lines.push(JSON.parse(line) as Line);
    this.journal = fs.openSync(file, "a", 0o600);
    if (whole < text.length) fs.ftruncateSync(this.journal, whole);
    fs.fsyncSync(this.journal);
    syncFolder(folder);
  }

  /** On disk when this returns. */
  append(...lines: Line[]): void {
    const data = Buffer.from(lines.map((x) => `${JSON.stringify(x)}\n`).join(""));
    const before = fs.fstatSync(this.journal).size;
    try {
      let done = 0;
      while (done < data.length) done += fs.writeSync(this.journal, data, done);
      fs.fsyncSync(this.journal);
    } catch (e) {
      // A full disk: no half line may stay, or the next one would be glued to it.
      fs.ftruncateSync(this.journal, before);
      throw e;
    }
    this.lines.push(...lines);
  }

  private read<T>(name: string): T | null {
    return readFile(this.folder, name);
  }
  private replace(name: string, value: unknown): void {
    replaceFile(this.folder, name, value);
  }

  get pairing(): Pairing | null {
    return this.read("pairing.json");
  }
  set pairing(p: Pairing) {
    this.replace("pairing.json", p);
  }
  get me(): Me | null {
    return this.read("event.json");
  }
  set me(m: Me) {
    this.replace("event.json", m);
  }
  package(mat: number): StoredPackage | null {
    return this.read(`mat-${String(mat)}.json`);
  }
  setPackage(mat: number, p: StoredPackage): void {
    this.replace(`mat-${String(mat)}.json`, p);
  }
  close(): void {
    fs.closeSync(this.journal);
  }
}
