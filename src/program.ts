// SPDX-License-Identifier: GPL-3.0-or-later
/**
 * Reads the competition from the running JudoShiai, by asking it. Only the questions below are ever
 * sent, and all of them only read. Its competition file is never opened: a result can be lost when
 * another program holds it (tried 2026-12-26).
 */
import http from "node:http";
import type { Code } from "./faults.ts";
import type { Athlete, Changes, Info, Klass, Match, Queued } from "./follow.ts";
import { SETTINGS } from "./places.ts";

export const QUESTION_PORT = 8088;
const MATCHES_MS = 1_000;
const REST_MS = 5_000;
const CONNECT_MS = 3_000;
/** JudoShiai gives up after ten seconds by itself. */
const ANSWER_MS = 12_000;
const MAX_ANSWER = 32 * 1024 * 1024;

export const QUESTIONS = {
  info: `select item, value from info where item in ('Competition','Date','NumTatamis',${SETTINGS.map((x) => `'${x}'`).join(",")})`,
  classes: `select "index", category, tatami, "group", system, numcomp, "table", deleted from categories where deleted&1=0`,
  athletes: `select "index", last, first, club, country, birthyear, category, weight, deleted from competitors where deleted&1=0`,
  ages: `select agetext, flags, weighttext from catdef`,
  matches: `select category, number, blue, white, blue_score, white_score, blue_points, white_points, "time" from matches where deleted&1=0`,
} as const;

export class Refused extends Error {
  readonly code: Code;
  readonly error: string | null;
  constructor(code: Code, error: string | null = null) {
    super(code);
    this.code = code;
    this.error = error;
  }
}

/** One question. `known` = the program has just been heard on the network or has answered before. */
export function ask(address: string, body: Record<string, unknown>, port = QUESTION_PORT): Promise<unknown> {
  return new Promise((done, fail) => {
    const start = Date.now();
    let connected = false;
    const data = JSON.stringify(body);
    const req = http.request({ host: address, port, path: "/json", method: "POST", agent: false, headers: { "content-type": "application/json", "content-length": Buffer.byteLength(data) } }, (res) => {
      const parts: Buffer[] = [];
      let size = 0;
      res.on("data", (d: Buffer) => {
        size += d.length;
        if (size > MAX_ANSWER) req.destroy();
        else parts.push(d);
      });
      res.on("error", () => fail(new Refused("JS-6")));
      res.on("end", () => {
        if (res.statusCode !== 200) return fail(new Refused("JS-5", `HTTP_${String(res.statusCode)}`));
        try {
          done(JSON.parse(Buffer.concat(parts).toString()));
        } catch {
          fail(new Refused("JS-5", "NOT_JSON"));
        }
      });
    });
    const early = setTimeout(() => req.destroy(new Refused("JS-2")), CONNECT_MS);
    const late = setTimeout(() => req.destroy(new Refused("JS-7")), ANSWER_MS);
    req.on("socket", (s) => s.on("connect", () => {
      connected = true;
      clearTimeout(early);
    }));
    req.on("close", () => {
      clearTimeout(early);
      clearTimeout(late);
    });
    req.on("error", (e: NodeJS.ErrnoException) => {
      if (e instanceof Refused) return fail(e);
      if (e.code === "ECONNREFUSED") return fail(new Refused("JS-3", e.code));
      if (e.code === "ETIMEDOUT") return fail(new Refused("JS-2", e.code));
      // It hangs up without a word at a wrong password, and after ten seconds when it is busy.
      if (connected) return fail(new Refused(Date.now() - start > 9_000 ? "JS-7" : "JS-4", e.code ?? null));
      fail(new Refused("JS-6", e.code ?? null));
    });
    req.end(data);
  });
}

/** JudoShiai's own picture of a class, as its web pages show it. Nothing is changed by it. */
export function sheetOf(address: string, klass: number, page: number, port = QUESTION_PORT): Promise<Buffer> {
  return new Promise((done, fail) => {
    const req = http.get({ host: address, port, path: `/web?op=5&c=${String(klass)}&s=0&p=${String(page)}`, agent: false, timeout: ANSWER_MS }, (res) => {
      const parts: Buffer[] = [];
      let size = 0;
      res.on("data", (d: Buffer) => {
        size += d.length;
        if (size > MAX_ANSWER) req.destroy();
        else parts.push(d);
      });
      res.on("error", fail);
      res.on("end", () => (res.statusCode === 200 ? done(Buffer.concat(parts)) : fail(new Refused("JS-5"))));
    });
    req.on("timeout", () => req.destroy(new Refused("JS-7")));
    req.on("error", fail);
  });
}

type Row = Record<string, string>;
export function rowsOf(answer: unknown, columns: readonly string[]): Row[] {
  if (!Array.isArray(answer)) throw new Refused("JS-5", "NO_TABLE");
  const [head, ...rows] = answer as unknown[];
  if (!Array.isArray(head) || columns.some((c) => !head.includes(c))) throw new Refused("JS-5", "NO_COLUMN");
  return rows.flatMap((r) => (Array.isArray(r) ? [Object.fromEntries(head.map((h, i) => [String(h), String(r[i] ?? "")]))] : []));
}
const n = (r: Row, k: string) => Number(r[k] ?? 0) || 0;
const s = (r: Row, k: string) => r[k] ?? "";

/** JudoShiai finds a class's age group by the text before its limit; the limit tells men and women apart. */
function ageFlags(name: string, ages: readonly Row[]): number {
  const cut = name.lastIndexOf("-") >= 0 ? name.lastIndexOf("-") : name.lastIndexOf("+");
  const text = cut < 0 ? name : name.slice(0, cut);
  const mine = ages.filter((r) => s(r, "agetext") === text);
  const men = mine.filter((r) => (n(r, "flags") & 1) !== 0), women = mine.filter((r) => (n(r, "flags") & 3) === 2);
  if (men.length > 0 && women.length > 0) {
    if (cut < 0) return 0;
    return n((men.some((r) => s(r, "weighttext") === name.slice(cut)) ? men : women)[0] ?? {}, "flags");
  }
  return n(men[0] ?? women[0] ?? {}, "flags");
}
const readClass = (ages: readonly Row[]) => (r: Row): Klass => ({ team: (n(r, "deleted") & 12) !== 0, own: ageFlags(s(r, "category"), ages) & ~3, index: n(r, "index"), name: s(r, "category"), mat: n(r, "tatami"), group: n(r, "group"), system: n(r, "system"), count: n(r, "numcomp"), table: n(r, "table") });
const readAthlete = (r: Row): Athlete => ({ index: n(r, "index"), last: s(r, "last"), first: s(r, "first"), club: s(r, "club"), country: s(r, "country"), born: n(r, "birthyear"), category: s(r, "category"), weight: n(r, "weight"), out: (n(r, "deleted") & 2) !== 0 });
const readMatch = (r: Row): Match => ({
  category: n(r, "category"), number: n(r, "number"), first: n(r, "blue"), second: n(r, "white"),
  firstScore: n(r, "blue_score"), secondScore: n(r, "white_score"), firstPoints: n(r, "blue_points"), secondPoints: n(r, "white_points"), seconds: n(r, "time"),
});
function readQueue(answer: unknown): Queued[] {
  if (!Array.isArray(answer)) throw new Refused("JS-5", "NO_QUEUE");
  const person = (x: unknown) => {
    const p = (typeof x === "object" && x !== null ? x : {}) as Record<string, unknown>;
    const t = (k: string) => (typeof p[k] === "string" ? p[k] : "");
    return { last: t("last"), first: t("first"), club: t("club"), country: t("country"), cut: false };
  };
  return (answer as Record<string, unknown>[]).flatMap((m) =>
    typeof m["number"] === "number" ? [{ category: String(m["category"]), number: m["number"], first: person(m["comp1"]), second: person(m["comp2"]) }] : []);
}

/** Keeps the last answer and gives only what is new. */
class Table<T> {
  private had = new Map<string, string>();
  private readonly key: (x: T) => string;
  constructor(key: (x: T) => string, known: readonly string[]) {
    this.key = key;
    for (const k of known) this.had.set(k, "");
  }
  news(rows: readonly T[]): Changes<T> | null {
    const now = new Map(rows.map((x) => [this.key(x), JSON.stringify(x)]));
    const changed = rows.filter((x) => this.had.get(this.key(x)) !== now.get(this.key(x)));
    const gone = [...this.had.keys()].filter((k) => !now.has(k));
    this.had = now;
    return changed.length + gone.length === 0 ? null : { changed, gone };
  }
}
export const matchKey = (m: { category: number; number: number }) => `${String(m.category)}#${String(m.number)}`;

export type News =
  | { k: "program"; link: "ok" }
  | { k: "program"; link: Code; error?: string }
  | { k: "info"; info: Info }
  | ({ k: "classes" } & Changes<Klass>)
  | ({ k: "athletes" } & Changes<Athlete>)
  | ({ k: "matches" } & Changes<Match>)
  | { k: "queue"; mat: number; queue: Queued[] };

export class Program {
  readonly address: string;
  password: string;
  private readonly onNews: (x: News) => void;
  private readonly port: number;
  private readonly classes: Table<Klass>;
  private readonly athletes: Table<Athlete>;
  private readonly matches: Table<Match>;
  private readonly said = new Map<string, string>();
  private mats: number[] = [];
  private rest = 0;
  private open = "";
  private timer: NodeJS.Timeout | undefined;
  private closed = false;
  /** How long the slowest answer took lately, for the status page. */
  slowest = 0;
  /** When it last answered. */
  heard = 0;
  /** The password it last answered to, and since when it has hung up on that one. */
  private worked: string | null = null;
  private hungUp = 0;
  /** So long a password that has worked is taken to be right: it was not changed, JudoShiai is busy. */
  trustMs = 20_000;
  /** Everything has been asked for once more, so what we have belongs together. */
  onWhole: () => void = () => {};

  /** `known` = the keys we already have, from the same competition on another computer. */
  constructor(address: string, password: string, onNews: (x: News) => void, port = QUESTION_PORT, known: { classes: string[]; athletes: string[]; matches: string[] } = { classes: [], athletes: [], matches: [] }) {
    this.address = address;
    this.password = password;
    this.onNews = onNews;
    this.port = port;
    this.classes = new Table<Klass>((x) => String(x.index), known.classes);
    this.athletes = new Table<Athlete>((x) => String(x.index), known.athletes);
    this.matches = new Table<Match>(matchKey, known.matches);
    void this.round();
  }
  close(): void {
    this.closed = true;
    clearTimeout(this.timer);
  }

  private async question(body: Record<string, unknown>): Promise<unknown> {
    const t = Date.now();
    const password = this.password;
    const answer = await ask(this.address, { pw: password, ...body }, this.port).catch((e: unknown) => {
      // A hang-up says neither "wrong password" nor "busy".
      if (!(e instanceof Refused) || e.code !== "JS-4" || password !== this.worked) throw e;
      this.hungUp ||= t;
      throw Date.now() - this.hungUp < this.trustMs ? new Refused("JS-7", e.error) : e;
    });
    this.worked = password;
    this.hungUp = 0;
    this.heard = Date.now();
    this.slowest = Math.max(this.slowest * 0.99, Date.now() - t);
    return answer;
  }
  private table = async (q: keyof typeof QUESTIONS, columns: string[]) => rowsOf(await this.question({ op: "sql", cmd: QUESTIONS[q] }), columns);
  /** For the check: one question, now. */
  async probe(): Promise<void> {
    await this.table("info", ["item", "value"]);
  }

  private tell(x: News | null): void {
    if (x === null || this.closed) return;
    if (x.k === "info" || x.k === "queue" || x.k === "program") {
      const key = x.k === "queue" ? `queue ${String(x.mat)}` : x.k;
      const text = JSON.stringify(x);
      if (this.said.get(key) === text) return;
      this.said.set(key, text);
    }
    this.onNews(x);
  }

  private async info(): Promise<Info> {
    const info = Object.fromEntries((await this.table("info", ["item", "value"])).map((r) => [r["item"], r["value"]]));
    const year = /\b(\d{4})\b/.exec(info["Date"] ?? "")?.[1];
    return {
      year: year === undefined ? null : Number(year), mats: Number(info["NumTatamis"] ?? 0) || 0, yuko: info["Rules2017"] !== "1" && info["Rules2018"] !== "1",
      name: info["Competition"] ?? "", date: info["Date"] ?? "",
      settings: Object.fromEntries(SETTINGS.flatMap((k) => (info[k] === undefined ? [] : [[k, info[k]]]))),
    };
  }

  /** One question at a time, never two at once. */
  private async round(): Promise<void> {
    try {
      // First and last: another competition may be opened in the middle, and then what was read does
      // not belong together.
      const info = await this.info();
      const open = JSON.stringify([info.name, info.date]);
      if (open !== this.open) this.rest = 0;
      this.open = open;
      this.tell({ k: "info", info });
      if (Date.now() - this.rest >= REST_MS) {
        const ages = await this.table("ages", ["agetext", "flags", "weighttext"]);
        const classes = (await this.table("classes", ["index", "category", "tatami"])).map(readClass(ages));
        this.mats = [...new Set(classes.map((c) => c.mat))].filter((m) => m > 0).sort((a, b) => a - b);
        const c = this.classes.news(classes);
        this.tell(c && { k: "classes", ...c });
        const a = this.athletes.news((await this.table("athletes", ["index", "last", "first", "birthyear"])).map(readAthlete));
        this.tell(a && { k: "athletes", ...a });
        this.rest = Date.now();
      }
      const m = this.matches.news((await this.table("matches", ["category", "number", "blue", "white", "blue_points", "white_points"])).map(readMatch));
      this.tell(m && { k: "matches", ...m });
      for (const mat of this.mats) this.tell({ k: "queue", mat, queue: readQueue(await this.question({ op: "matches", tatami: mat })) });
      this.tell({ k: "program", link: "ok" });
      const after = await this.info();
      if (JSON.stringify([after.name, after.date]) !== open) this.rest = 0;
      else if (!this.closed) this.onWhole();
    } catch (e) {
      const r = e instanceof Refused ? e : new Refused("JS-5", "UNEXPECTED");
      this.tell({ k: "program", link: r.code, ...(r.error === null ? {} : { error: r.error }) });
    }
    if (!this.closed) this.timer = setTimeout(() => void this.round(), MATCHES_MS);
  }
}
