// SPDX-License-Identifier: GPL-3.0-or-later
/**
 * The listening mode put together: finds the club's programs, listens, and hands all that
 * comes in to the core. It never binds the port JudoShiai uses and never says it is there.
 */
import fs from "node:fs";
import net from "node:net";
import path from "node:path";
import { hostname } from "node:os";
import { Bound } from "./bound.ts";
import { Dark, matchDigest } from "./dark.ts";
import { DarkClasses } from "./darkClasses.ts";
import { claim, cloudAddress, CloudError } from "./cloud.ts";
import { FAULTS, type Code } from "./faults.ts";
import { isFlagChoice, type FlagChoice } from "./flags.ts";
import { choose, Finder, type Found } from "./find.ts";
import { myAddresses } from "./hallNet.ts";
import { FollowCloud, reading, type Chosen, type Reading } from "./followCloud.ts";
import { LiveSender, MatsNow } from "./followLive.ts";
import { emptyState, Follow, type Children, type Idle, type Input, type Match, type Snapshot, type StripView } from "./follow.ts";
import { Hidden } from "./hidden.ts";
import { TimerLink } from "./listen.ts";
import { HallLog } from "./log.ts";
import { matchKey, Program, Refused, sheetOf } from "./program.ts";
import { Courses, type Course } from "./course.ts";
import { Pools } from "./pools.ts";
import { Recorder, type Report } from "./report.ts";
import { readFile, replaceFile, type Pairing } from "./store.ts";

const TICK_MS = 500;
export type Settings = { judoshiai: string; password: string; timers: Record<string, string>; flags: FlagChoice };
export type Step = { id: "net" | "program" | "timers" | "mat" | "disk" | "internet" | "cloud"; what: string; state: "ok" | "fault" | "not-tested" | "not-used"; code?: Code; mat?: number };
export type Options = {
  data: string;
  children: Children;
  version: string;
  password?: string | undefined;
  /** Our cloud. Empty = this hall does not use it. */
  cloud: string;
  /** Only for a closed test: the cloud without https. */
  allowHttp?: boolean;
  /** Computers that always answer when there is internet. Nothing is sent to them. */
  internet: string[];
  /** For tests. */
  ports?: { questions?: number; live?: number };
  find?: boolean;
};
const ADDRESS = /^(25[0-5]|2[0-4]\d|1?\d?\d)(\.(25[0-5]|2[0-4]\d|1?\d?\d)){3}$/;
/** A timer may have a port of its own, when one computer has the clocks of several mats. */
const PORT = /:[1-9]\d{3,4}$/;

const PAIRING = "follow-pairing.json";
const CHOSEN = "follow-choices.json";
/** How each match went, without names. */
const COURSES = "follow-courses.json";

/** `live`: the live page is open, so the results are there. */
export type ScreenView = StripView | ({ phase: "idle"; name?: string; live?: boolean } & Idle);

export class Listening {
  readonly core: Follow;
  readonly log: HallLog;
  readonly settings: Settings;
  readonly links = new Map<number, TimerLink>();
  readonly dark: Dark;
  readonly hidden: Hidden;
  readonly darkClasses: DarkClasses;
  /** The last that belonged together, so that a person can be hidden also while JudoShiai is off. */
  private last: (Pick<Snapshot, "classes" | "athletes" | "matches" | "queue" | "info">) | null = null;
  private readonly courses: Courses;
  private sentAs: Reading | null = null;
  program: Program | null = null;
  readonly pools = new Pools((klass, page) => (this.program === null ? Promise.reject(new Error("no program")) : sheetOf(this.program.address, klass, page, this.options.ports?.questions)));
  /** A strip may look different now. */
  onChange: () => void = () => {};
  private readonly recorder = new Recorder();
  private readonly finder: Finder;
  private readonly options: Options;
  /** Null = this hall does not use our cloud. */
  readonly cloud: FollowCloud | null;
  private readonly live: LiveSender | null;
  private readonly bound: Bound;
  /** What the organiser has chosen, as CompDesk said it last. */
  chosen: Chosen | null = null;
  readonly cloudAt: string;
  private pairing: Pairing | null = null;
  private news = true;
  private found: Found[] = [];
  private readonly timer: NodeJS.Timeout;
  private ticks = 0;

  constructor(options: Options) {
    this.options = options;
    this.core = new Follow(options.children, emptyState(Date.now()));
    this.log = new HallLog(path.join(options.data, "log"));
    this.settings = this.load();
    this.core.flags = this.settings.flags;
    this.dark = new Dark(options.data);
    this.hidden = new Hidden(options.data);
    this.darkClasses = new DarkClasses(options.data);
    this.darkClasses.onChange = () => this.choseDark();
    this.core.hides = this.hidden;
    this.dark.auto = () => this.hidden.auto;
    this.dark.onLog = (mat, mode, by) => this.log.write("dark", mat, { mode, by });
    this.dark.onDisk = () => this.here("DISK-1", true);
    this.dark.onChange = () => this.onChange();
    this.hidden.onChange = () => this.hid();
    let had: Course[] = [];
    try {
      had = readFile<Course[]>(options.data, COURSES) ?? [];
    } catch {
      // Not whole: the cloud keeps those it has.
    }
    this.courses = new Courses(had);
    this.courses.onKept = () => {
      try {
        replaceFile(options.data, COURSES, this.courses.kept);
      } catch {
        this.here("DISK-1", true);
      }
      // Sent with the next whole reading, never in the middle of one.
      this.news = true;
    };
    this.pools.onChange = () => this.send();
    this.log.onFull = () => this.here("DISK-1", true);
    this.log.write("start", 0, { version: options.version });
    this.bound = new Bound(options.data);
    this.cloudAt = options.cloud === "" ? "" : cloudAddress(options.cloud, options.allowHttp);
    if (this.cloudAt !== "") {
      try {
        const had = readFile<Pairing>(options.data, PAIRING);
        // The token of one cloud is never sent to another.
        if (had?.cloud === this.cloudAt) this.pairing = had;
        // As it was chosen last, also before CompDesk has answered.
        const chosen = readFile<Chosen>(options.data, CHOSEN);
        if (this.pairing !== null && chosen !== null) this.chose(chosen, false);
      } catch {
        // Not whole: a new code is needed.
      }
    }
    this.cloud = this.cloudAt === "" ? null : new FollowCloud(
      () => this.pairing,
      () => {
        const at = this.core.state.program.address;
        const program = this.found.find((f) => f.program === "JudoShiai" && f.address === at)?.version;
        return { program: `JudoShiai ${program ?? ""}`.trim(), version: options.version, faults: this.core.faults };
      },
      (state) => {
        this.here("CLOUD-2", state === "ended");
        this.here("CLOUD-3", state === "not-following");
        this.log.write(`cloud-${state}`);
      },
    );
    if (this.cloud !== null) this.cloud.onChosen = (x) => this.chose(x);
    const mats = new MatsNow();
    this.live = this.cloud === null ? null : new LiveSender(() => (this.cloud?.state === "online" ? this.pairing : null), () => (this.other ? [] : mats.read(this.core, Date.now())));
    this.here("HIDE-1", this.hidden.broken);
    this.here("HIDE-2", this.darkClasses.broken);
    this.finder = new Finder((found) => {
      for (const f of found) if (!this.found.some((x) => same(x, f))) this.log.write("found", f.mat, { program: f.program, address: f.address, version: f.version });
      for (const f of this.found) if (!found.some((x) => same(x, f))) this.log.write("gone", f.mat, { program: f.program, address: f.address });
      this.found = found;
      this.take({ t: Date.now(), k: "found", found });
      this.connect();
    });
    if (options.find !== false) this.finder.start();
    this.connect();
    this.timer = setInterval(() => {
      if (options.find !== false) this.here("NET-1", myAddresses().length === 0);
      // One line in the log may fit on a disk that is full, so only this test takes the fault away.
      if (++this.ticks % (this.core.state.here.includes("DISK-1") ? 10 : 120) === 0) this.here("DISK-1", !this.diskWorks());
      this.connect();
      this.here("CLOUD-4", (this.cloud?.refused.size ?? 0) > 0);
      this.take({ t: Date.now(), k: "tick" });
    }, TICK_MS);
  }
  close(): void {
    clearInterval(this.timer);
    this.finder.close();
    this.cloud?.close();
    this.live?.close();
    this.program?.close();
    for (const l of this.links.values()) l.close();
    this.log.write("stop");
  }

  private here(code: Code, on: boolean): void {
    if (this.core.state.here.includes(code) !== on) this.take({ t: Date.now(), k: "here", code, on });
  }

  take(x: Input): void {
    // Where the file log fails, `here` is called from inside: it is taken after this one.
    this.waiting.push(x);
    if (this.waiting.length > 1) return;
    for (let next = this.waiting[0]; next !== undefined; next = this.waiting[0]) {
      if (next.k === "info" || next.k === "classes" || next.k === "athletes" || next.k === "matches" || next.k === "queue") this.news = true;
      if (next.k === "matches") this.logResults(next.changed);
      this.recorder.before(next, this.core.state);
      const out = this.core.take(next);
      this.recorder.after(next, out);
      if (!this.other) this.courses.take(next, this.core.state);
      // Known before the first match of another competition has been read.
      if (next.k === "info" && this.pairing !== null && this.bound.isFor(this.pairing.eventId) && !this.bound.isNamed(next.info)) this.here("JS-8", true);
      for (const o of out) if (o.k !== "strip") this.log.write(o.code, o.mat, "error" in next && next.error !== undefined ? { error: next.error } : {}, o.k, o.t);
      if (next.k === "timer" && next.up) this.log.write("connected", next.mat, { format: next.format });
      // Before anything is shown: the first picture of a hidden person's match is already dark.
      if (next.k === "label" ? next.label.is === "match" : next.k === "athletes" || next.k === "classes" || next.k === "queue" || next.k === "info") this.darkNow();
      this.waiting.shift();
    }
    this.onChange();
  }
  private darkNow(chose = false): void {
    for (const mat of new Set([...Object.keys(this.core.state.boards).map(Number), ...this.dark.known()])) {
      const on = this.core.loaded(mat);
      if (on === null) {
        if (!chose) continue;
        const { klass } = this.dark.of(mat);
        this.dark.let(mat, !this.hidden.careful, klass !== null && this.darkClasses.darkens([klass], true, Object.values(this.core.state.classes), this.core.state.info) === null);
        continue;
      }
      const { names, cut } = this.core.mayBeIn(mat);
      const s = this.core.state;
      const had = this.dark.of(mat);
      // JudoShiai may be off when the choice is changed: what the match was known as still counts.
      const all = chose && had.klass !== null && had.match === matchDigest(on.match) ? [...names, had.klass] : names;
      this.dark.loaded(mat, matchDigest(on.match), on.hidden, this.darkClasses.darkens(all, cut, Object.values(s.classes), s.info), !cut, chose);
    }
  }
  /** The organiser chose which categories are dark. It holds at once, also for the match that is on. */
  private choseDark(): void {
    this.log.write("dark-classes", 0, { count: this.darkClasses.count });
    this.here("HIDE-2", this.darkClasses.broken);
    this.darkNow(true);
    this.onChange();
  }
  /** The organiser hid or showed somebody. It holds here at once, and in CompDesk as soon as it is reached. */
  private hid(): void {
    this.log.write("hide", 0, { count: this.hidden.count });
    this.here("HIDE-1", this.hidden.broken);
    this.darkNow(true);
    this.send();
    this.onChange();
  }
  private readonly waiting: Input[] = [];

  private logResults(changed: readonly Match[]): void {
    const winner = (m: Match | undefined) => (m === undefined || (m.firstPoints === 0 && m.secondPoints === 0) ? null : m.firstPoints > 0 ? "first" : "second");
    const drawn = new Map<number, number>();
    for (const m of changed) {
      const had = this.core.state.matches[matchKey(m)];
      if (had === undefined) drawn.set(m.category, (drawn.get(m.category) ?? 0) + 1);
      const [before, now] = [winner(had), winner(m)];
      const mat = this.core.state.classes[m.category]?.mat ?? 0;
      if (now !== null && before === null) this.log.write("result", mat, { match: matchKey(m), winner: now });
      else if (had !== undefined && before !== null && (now !== before || had.firstPoints !== m.firstPoints || had.secondPoints !== m.secondPoints))
        this.log.write("corrected", mat, { match: matchKey(m), ...(now === null ? {} : { winner: now }) });
    }
    for (const [c, count] of drawn) this.log.write("draw", this.core.state.classes[c]?.mat ?? 0, { count });
  }

  /** Which computer to ask and listen to: what a person typed, else what was found. */
  private connect(): void {
    const at = (program: Found["program"], mat: number, typed: string | undefined, now: string | null, up: boolean) =>
      typed !== undefined && typed !== "" ? typed : choose(this.found, program, mat, now, up);
    const t = Date.now();
    const s = this.core.state;
    const main = at("JudoShiai", 0, this.settings.judoshiai, this.program?.address ?? null, s.program.link === "ok");
    if (main !== (this.program?.address ?? null)) {
      this.program?.close();
      this.program = null;
      this.take({ t, k: "address", mat: 0, address: main });
      if (main !== null) {
        const keys = { classes: Object.keys(s.classes), athletes: Object.keys(s.athletes), matches: Object.keys(s.matches) };
        this.program = new Program(main, this.settings.password, (x) => this.take({ t: Date.now(), ...x }), this.options.ports?.questions, keys);
        this.program.onWhole = () => this.whole();
      }
    }
    const mats = new Set([...this.links.keys(), ...Object.keys(this.settings.timers).map(Number), ...this.found.filter((f) => f.program === "JudoTimer" && f.mat > 0).map((f) => f.mat)]);
    for (const mat of mats) {
      const had = this.links.get(mat);
      const address = at("JudoTimer", mat, this.settings.timers[mat], had?.address ?? null, s.boards[mat]?.link === "up");
      if (address === (had?.address ?? null)) continue;
      had?.close();
      this.links.delete(mat);
      this.take({ t, k: "address", mat, address });
      if (address === null) continue;
      this.links.set(mat, new TimerLink(address,
        (n) => this.take({ t: Date.now(), k: "timer", mat, ...n }),
        (label) => this.take({ t: Date.now(), k: "label", mat, label }), this.options.ports?.live));
    }
  }

  /** The cloud gets only what belongs together, never the middle of a round of questions. */
  private whole(): void {
    const s = this.core.state;
    const p = this.pairing;
    if (this.cloud === null || p === null) return;
    void this.pools.look(s).then(() => this.here("JS-9", this.pools.unread));
    // The class list is read last of all when a competition is opened: without one there is nothing to compare.
    if (Object.keys(s.classes).length === 0) return;
    const same = !this.bound.isFor(p.eventId) || this.bound.isSame(s);
    if (same === this.other) this.news = true;
    this.here("JS-8", !same);
    if (!same || !this.news) return;
    this.news = false;
    try {
      this.bound.bind(p.eventId, s);
    } catch {
      this.here("DISK-1", true);
    }
    this.last = { classes: { ...s.classes }, athletes: { ...s.athletes }, matches: { ...s.matches }, queue: { ...s.queue }, info: s.info };
    this.send();
  }
  private send(): void {
    if (this.cloud === null || this.pairing === null || this.last === null || this.other) return;
    const last = this.last;
    const { info } = last;
    this.sentAs = reading(this.last, this.core.children, info.year ?? new Date().getFullYear(), this.core.childAge, (a) => this.hidden.isHidden(a, info), (k) => this.pools.places(last, k), (m) => this.courses.of(info, m));
    this.cloud.read(this.sentAs);
  }
  /** False = the live page may still show the names as they were before. */
  get told(): boolean {
    return this.cloud === null || this.pairing === null || (this.sentAs !== null && this.cloud.holds(this.sentAs));
  }
  /** Another competition than the chosen one is open in JudoShiai. */
  get other(): boolean {
    return this.pairing !== null && this.core.state.here.includes("JS-8");
  }
  get shows(): string | null {
    return this.bound.name;
  }
  get pairedTo(): Pairing | null {
    return this.pairing;
  }
  /** What a stream page shows: never another competition, and nothing when the organiser said no. */
  view(mat: number, t = Date.now()): StripView {
    return this.other || this.chosen?.stream === false ? { phase: "none" } : this.core.view(mat, t);
  }
  /** The same, and what to say when the mat has no match. */
  screen(mat: number, t = Date.now()): ScreenView {
    const view = this.view(mat, t);
    if (view.phase !== "none" || this.other || this.chosen?.stream === false) return view;
    const idle = this.core.idle(mat);
    if (idle === null) return view;
    return { phase: "idle", ...idle, ...(idle.why === "done" ? { name: this.shows ?? "", live: this.chosen?.open === true } : {}) };
  }
  /** The one that is open now is the one: it has got another name, or other athletes. */
  isTheOne(): void {
    if (this.pairing === null) return;
    this.bound.bind(this.pairing.eventId, this.core.state);
    this.news = true;
    this.here("JS-8", false);
  }
  /** The organiser's choices, from CompDesk. */
  chose(x: Chosen, save = true): void {
    if (JSON.stringify(x) === JSON.stringify(this.chosen)) return;
    this.chosen = x;
    // Every name is made again, on the stream now and in CompDesk at the next reading.
    if (this.core.children !== x.children || this.core.childAge !== x.childAge) this.news = true;
    this.core.children = x.children;
    this.core.childAge = x.childAge;
    if (!save) return;
    this.onChange();
    try {
      replaceFile(this.options.data, CHOSEN, x);
    } catch {
      this.here("DISK-1", true);
    }
  }
  /** Null = paired; otherwise what to tell the person. */
  /** Null = done, else a code the page has words for. */
  async pair(code: string): Promise<string | null> {
    if (this.cloud === null) return "no-cloud";
    try {
      const got = await claim(this.cloudAt, code, `Hall program (${hostname()})`.slice(0, 80));
      if (this.pairing?.eventId !== got.eventId) {
        this.cloud.forget();
        this.last = this.sentAs = null;
        this.here("JS-8", false);
      }
      this.pairing = got;
      this.news = true;
      this.cloud.paired();
      replaceFile(this.options.data, PAIRING, got);
      return null;
    } catch (e) {
      if (e instanceof CloudError) return e.status >= 500 ? "cloud" : e.status === 429 ? "too-many" : "pair-code";
      if (this.pairing !== null && this.cloud.state === "starting") return "disk";
      return "no-contact";
    }
  }

  private get settingsFile(): string {
    return path.join(this.options.data, "settings.json");
  }
  private load(): Settings {
    let had: Partial<Settings> = {};
    try {
      had = JSON.parse(fs.readFileSync(this.settingsFile, "utf8")) as Partial<Settings>;
    } catch {
      // None yet.
    }
    return { judoshiai: had.judoshiai ?? "", password: this.options.password ?? had.password ?? "", timers: had.timers ?? {}, flags: isFlagChoice(had.flags) ? had.flags : "auto" };
  }
  /** Null = saved; otherwise what to tell the person. */
  /** Null = saved, else a code the page has words for. */
  change(judoshiai: string, password: string | null, timers: string): string | null {
    if (judoshiai !== "" && !ADDRESS.test(judoshiai)) return "bad-address";
    const byMat: Record<string, string> = {};
    for (const one of timers.split(",").map((x) => x.trim()).filter((x) => x !== "")) {
      const [mat = "", address = ""] = one.split("=").map((x) => x.trim());
      if (!/^[1-9]\d?$/.test(mat) || !ADDRESS.test(address.replace(PORT, ""))) return "bad-timers";
      byMat[mat] = address;
    }
    Object.assign(this.settings, { judoshiai, timers: byMat, ...(password === null ? {} : { password }) });
    if (this.program !== null) this.program.password = this.settings.password;
    this.connect();
    return this.keepSettings();
  }
  /** The flags on the strip. */
  chooseFlags(flags: FlagChoice): string | null {
    this.settings.flags = flags;
    this.core.flags = flags;
    this.onChange();
    return this.keepSettings();
  }
  private keepSettings(): string | null {
    try {
      fs.mkdirSync(this.options.data, { recursive: true, mode: 0o700 });
      fs.writeFileSync(this.settingsFile, JSON.stringify(this.settings), { mode: 0o600 });
      return null;
    } catch {
      this.here("DISK-1", true);
      return "disk";
    }
  }

  private diskWorks(): boolean {
    const file = path.join(this.options.data, "try.tmp");
    try {
      fs.mkdirSync(this.options.data, { recursive: true, mode: 0o700 });
      const text = "x".repeat(64 * 1024);
      fs.writeFileSync(file, text);
      const ok = fs.readFileSync(file, "utf8") === text;
      fs.rmSync(file);
      return ok;
    } catch {
      return false;
    }
  }

  /**
   * "Check the hall": one thing at a time, and it stops at the first fault. The disk comes before the
   * internet, because a hall without internet is common and its disk must be tested all the same.
   */
  async check(): Promise<Step[]> {
    const tests: { id: Step["id"]; what: string; mat?: number; run: () => Promise<Code | null> | Code | null; used?: boolean }[] = [
      { id: "net", what: "This computer's network", run: () => (myAddresses().length === 0 ? "NET-1" : null) },
      { id: "program", what: "JudoShiai", run: () => this.checkProgram() },
      ...(this.core.mats.length === 0 ? [{ id: "timers" as const, what: "The timers", run: () => "TIMER-1" as const }] : this.core.mats.map((mat) => ({ id: "mat" as const, what: `Mat ${String(mat)}: JudoTimer`, mat, run: () => this.checkTimer(mat) }))),
      { id: "disk", what: "This computer's disk", run: () => {
        const works = this.diskWorks();
        this.here("DISK-1", !works);
        return works ? null : "DISK-1";
      } },
      { id: "internet", what: "Internet", run: async () => ((await Promise.all(this.options.internet.map(reaches))).includes(true) ? null : "NET-2") },
      { id: "cloud", what: "CompDesk", used: this.options.cloud !== "", run: async () => ((await answers(this.options.cloud)) ? null : "CLOUD-1") },
    ];
    const steps: Step[] = [];
    let stopped = false;
    for (const { id, what, mat, run, used } of tests) {
      const at = mat === undefined ? {} : { mat };
      if (used === false) steps.push({ id, what, state: "not-used" });
      else if (stopped) steps.push({ id, what, state: "not-tested", ...at });
      else {
        const code = await run();
        stopped = code !== null;
        steps.push({ id, what, state: stopped ? "fault" : "ok", ...(code === null ? {} : { code }), ...at });
        if (code !== null) this.log.write(code, mat, {}, "fault");
      }
    }
    this.log.write("check", 0, { count: steps.filter((s) => s.state === "ok").length });
    return steps;
  }
  async checkProgram(): Promise<Code | null> {
    if (this.program === null) return "JS-1";
    try {
      await this.program.probe();
      return null;
    } catch (e) {
      // The page has more to go by than one question: the same fault here as there.
      return this.core.faults.find((f) => f.code.startsWith("JS-"))?.code ?? (e instanceof Refused ? e.code : "JS-5");
    }
  }
  /** Uses the connection we have: a new one would take another of the timer's four places. */
  checkTimer(mat: number): Code | null {
    const fault = this.core.faults.find((f) => f.mat === mat && f.code !== "TIMER-1");
    if (fault !== undefined) return fault.code;
    if (this.core.state.boards[mat]?.link === "up") return null;
    return this.core.faults.some((f) => f.code === "TIMER-8") ? "TIMER-8" : "TIMER-1";
  }

  report(): Report {
    this.log.write("report");
    return this.recorder.report(Date.now(), this.options.version, this.core.children, this.log.recent, emptyState(Date.now()));
  }
  /** Saves it in the data folder and says where. Nothing is sent. */
  saveReport(): string {
    const folder = path.join(this.options.data, "reports");
    fs.mkdirSync(folder, { recursive: true, mode: 0o700 });
    const file = path.join(folder, `report-${new Date().toISOString().replace(/[:.]/g, "-")}.json`);
    fs.writeFileSync(file, JSON.stringify(this.report()), { mode: 0o600 });
    return path.resolve(file);
  }
}
const same = (a: Found, b: Found) => a.program === b.program && a.mat === b.mat && a.address === b.address;

/** Opens a connection and closes it. */
function reaches(hostPort: string): Promise<boolean> {
  const [host = "", port = "443"] = hostPort.split(":");
  return new Promise((done) => {
    const s = net.connect({ host, port: Number(port), timeout: 3_000 });
    const end = (yes: boolean) => {
      s.destroy();
      done(yes);
    };
    s.on("connect", () => end(true)).on("error", () => end(false)).on("timeout", () => end(false));
  });
}
const answers = (url: string) => fetch(new URL("/health", url), { signal: AbortSignal.timeout(5_000) }).then((r) => r.ok, () => false);
