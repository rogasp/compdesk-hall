// SPDX-License-Identifier: GPL-3.0-or-later
/**
 * The guide: from a computer with JudoShiai to a published live page, and the same choices
 * during the day. It does nothing that a person cannot do in CompDesk, and as that person: signed in
 * with a code by mail. The sign-in is kept in memory only and is gone when the program ends.
 * What it says is a code; the page has the words, in the person's language.
 */
import { call, CloudError } from "./cloud.ts";
import type { Children } from "./follow.ts";
import { NOBODY } from "./follow.ts";
import type { Chosen } from "./followCloud.ts";
import type { Listening } from "./listening.ts";

const TIMEOUT_MS = 10_000;
const MAX_MATS = 20;
const WAIT_MS = 20_000;

export type Show = { mats: boolean; tree: boolean; results: boolean; stream: boolean };
type Page = {
  show: Show; children: Children; childAge: number; listed?: boolean; slug: string | null; url: string | null; previewKey: string | null;
  agreement: { version: string } | null; open: boolean; canOpen: boolean; approved: boolean;
};
/** The agreements every club accepts once (S2.52). A CompDesk from before has none. */
type Terms = { version: string; languages?: string[]; links: { terms: string; dataProcessing: string; privacy: string }; missing: { id: string; name: string }[] };
type Me = { email: string; tenantIds: string[]; terms?: Terms; signup: { application: { tenantId: string; organisation: string; status: string } | null } | null };
export type Step = { id: "program" | "timers" | "cloud" | "page"; state: "waiting" | "running" | "ok" | "later" | "fault"; code?: string; mats?: number[]; matches?: number; classes?: number };

/** One of the club's competitions on the day JudoShiai gives. */
export type SameDay = { id: string; name: string; entries: number; clubs: number; followed: boolean; drawn: boolean };

/** Something the person must be told: a code the page has words for. */
class Told extends Error {}
const told = (e: unknown): string => {
  if (e instanceof Told) return e.message;
  if (e instanceof CloudError) return e.status === 429 ? "too-many" : e.status === 401 ? "signed-out" : "cloud";
  return "no-contact";
};

/** JudoShiai's date is free text; the usual ways to write one. */
export function dayOf(text: string): string | null {
  const m = /^\s*(\d{4})-(\d{1,2})-(\d{1,2})/.exec(text) ?? /^\s*(\d{1,2})[./](\d{1,2})[./](\d{4})/.exec(text);
  if (m === null) return null;
  const [y, mo, d] = (m[1]?.length === 4 ? [m[1], m[2], m[3]] : [m[3], m[2], m[1]]).map((x) => (x ?? "").padStart(2, "0"));
  const day = `${y ?? ""}-${mo ?? ""}-${d ?? ""}`;
  const at = new Date(`${day}T00:00:00Z`);
  return !Number.isNaN(at.getTime()) && at.toISOString().startsWith(day) ? day : null;
}

export class Guide {
  private readonly hall: Listening;
  private cookie = "";
  private me: Me | null = null;
  /** The address a code was sent to. */
  private asked: string | null = null;
  private clubs: { id: string; name: string }[] = [];
  private page: Page | null = null;
  private steps: Step[] = [];
  private made: { key: string; id: string } | null = null;
  private testing = false;
  private busy = false;

  constructor(hall: Listening) {
    this.hall = hall;
  }
  /** Changed from the phone meanwhile: what we hold is no longer true. */
  private get stale(): boolean {
    const [p, c] = [this.page, this.hall.chosen];
    return p !== null && c !== null && (p.open !== c.open || p.children !== c.children || p.childAge !== c.childAge || p.show.stream !== c.stream);
  }

  private async call<T>(method: "GET" | "POST" | "PUT" | "PATCH", path: string, body?: unknown, headers: Record<string, string> = {}): Promise<T> {
    const res = await fetch(new URL(`/api${path}`, this.hall.cloudAt), {
      method, redirect: "error", signal: AbortSignal.timeout(TIMEOUT_MS),
      headers: { ...(this.cookie === "" ? {} : { cookie: this.cookie }), ...(body === undefined ? {} : { "content-type": "application/json" }), ...headers },
      ...(body === undefined ? {} : { body: JSON.stringify(body) }),
    });
    const set = res.headers.get("set-cookie");
    if (set !== null) this.cookie = set.split(";")[0] ?? "";
    const text = await res.text();
    if (!res.ok) {
      if (res.status === 401) this.me = null;
      const said = /"error":"([a-z-]{1,40})"/.exec(text)?.[1];
      if (said !== undefined && KNOWN.has(said)) throw new Told(said);
      throw new CloudError(res.status, `${String(res.status)} from ${path}`);
    }
    return (text === "" ? null : JSON.parse(text)) as T;
  }

  /** The clubs this person may prepare a page for. One that waits for our answer can do all but publish. */
  private get mine(): string[] {
    const a = this.me?.signup?.application;
    return this.me === null ? [] : this.me.tenantIds.length > 0 ? this.me.tenantIds : a?.status === "waiting" ? [a.tenantId] : [];
  }
  /** Which club the chosen competition belongs to. */
  private owner: string | null = null;
  /** The person's clubs that have not accepted the terms. Asked about only for the club the competition belongs to. */
  private get missing(): string[] {
    return (this.me?.terms?.missing ?? []).map((c) => c.id).filter((id) => this.mine.includes(id));
  }
  /** The text of the agreement, for the page. */
  agreement = (lang: string) => this.call<{ version: string; title: string; points: string[]; rest: string; link: string }>("GET", `/live-agreement?lang=${/^(en|sv|de|fr|es|fi)$/.test(lang) ? lang : "en"}`);

  /** The club's competitions on the same day, for the question which one it is. Without a day there is none to ask about. */
  async sameDay(club: string): Promise<SameDay[]> {
    const day = dayOf(this.hall.core.state.info.date ?? "");
    const tenant = this.mine.includes(club) ? club : this.mine[0];
    if (day === null || tenant === undefined) return [];
    return this.call<SameDay[]>("GET", `/tenants/${tenant}/same-day-events?day=${day}`);
  }

  private asking = 0;
  /** Called with each look at the page. */
  keep(): void {
    if (!this.stale || this.busy || this.me === null || Date.now() - this.asking < 5_000) return;
    this.asking = Date.now();
    void this.refresh().catch(() => {});
  }
  /** What the page shows. No password, no sign-in, no name of an athlete. */
  now() {
    const s = this.hall.core.state;
    const all = Object.values(s.matches).filter((m) => m.first !== NOBODY && m.second !== NOBODY);
    const faults = this.hall.core.faults;
    const application = this.me?.signup?.application ?? null;
    return {
      program: {
        ok: s.program.link === "ok" && Object.keys(s.classes).length > 0,
        link: s.program.link, address: s.program.address,
        version: s.found.find((f) => f.program === "JudoShiai" && f.address === s.program.address)?.version ?? null,
        name: s.info.name ?? "", date: s.info.date ?? "", day: dayOf(s.info.date ?? ""),
        classes: Object.keys(s.classes).length, athletes: Object.keys(s.athletes).length,
        matches: all.length, done: all.filter((m) => m.firstPoints + m.secondPoints > 0).length,
      },
      mats: this.hall.core.mats.map((mat) => ({ mat, address: s.boards[mat]?.address ?? null, up: s.boards[mat]?.link === "up" && !faults.some((f) => f.mat === mat), dark: this.hall.dark.of(mat) })),
      faults: faults.map(({ code, mat }) => ({ code, mat })),
      account: {
        email: this.me?.email ?? this.asked,
        is: this.me !== null ? (this.me.tenantIds.length > 0 ? "ready" : application === null ? "no-club" : application.status) : this.asked !== null ? "code-sent" : "out",
        club: application?.organisation ?? null,
        clubs: this.clubs,
        owner: this.owner,
        missing: this.missing,
      },
      terms: this.me?.terms === undefined ? null : { languages: this.me.terms.languages ?? [], terms: web(this.me.terms.links.terms), dataProcessing: web(this.me.terms.links.dataProcessing), privacy: web(this.me.terms.links.privacy) },
      cloud: { state: this.hall.cloud?.state ?? "not-paired", sent: this.hall.cloud?.sent ?? 0 },
      paired: this.hall.pairedTo !== null,
      open: this.hall.chosen?.open ?? false,
      mayOpen: this.hall.chosen?.mayOpen ?? false,
      url: this.page?.url ?? this.hall.chosen?.url ?? null,
      shows: this.hall.shows,
      other: this.hall.other,
      page: this.page === null ? null : { ...this.page, agreement: this.page.agreement !== null },
      steps: this.steps, testing: this.testing,
      children: this.hall.core.children, childAge: this.hall.core.childAge,
    };
  }

  /** One thing at a time: a second press while the first is under way does nothing. */
  async do(what: string, x: Record<string, unknown>): Promise<string | null> {
    const action = Object.hasOwn(this.actions, what) ? this.actions[what] : undefined;
    if (action === undefined) return "unknown";
    if (this.busy) return "busy";
    this.busy = true;
    try {
      await action(x);
      return null;
    } catch (e) {
      return told(e);
    } finally {
      this.busy = false;
    }
  }

  private readonly actions: Record<string, (x: Record<string, unknown>) => Promise<void> | void> = {
    code: async (x) => {
      const email = text(x["email"]).trim().toLowerCase();
      if (!/^\S+@\S+\.\S+$/.test(email)) throw new Told("email");
      await this.call("POST", "/auth/code", { email });
      this.asked = email;
    },
    login: async (x) => {
      const got = await this.call<{ tenants: { id: string; name: string }[] }>("POST", "/auth/login", { email: this.asked, code: text(x["code"]).replace(/\D/g, "") });
      this.clubs = got.tenants;
      await this.refresh();
    },
    /** Another address, or another person. */
    out: async () => {
      if (this.cookie !== "") await this.call("POST", "/auth/logout").catch(() => {});
      this.cookie = "";
      this.me = this.asked = this.page = null;
      this.clubs = [];
      this.owner = null;
    },
    refresh: () => this.refresh(),
    club: async (x) => {
      if (x["terms"] !== true) throw new Told("terms");
      const organisation = text(x["name"]).trim();
      if (organisation.length < 2 || !/^[A-Z]{2}$/.test(text(x["country"]))) throw new Told("club-missing");
      await this.call("POST", "/auth/application", { organisation, country: x["country"], sport: "judo", terms: this.me?.terms?.version ?? "" });
      await this.refresh();
    },
    /** For the club that was named on the page, and no other. */
    terms: async (x) => {
      const club = text(x["club"]);
      if (x["terms"] !== true || !this.missing.includes(club)) throw new Told("terms");
      try {
        await this.call("POST", `/tenants/${club}/agreement`, { version: this.me?.terms?.version });
      } finally {
        // Also when the text has changed: then the new one is what is asked about.
        await this.refresh();
      }
    },
    choose: (x) => this.choose(x),
    test: () => {
      if (!this.testing) void this.test();
    },
    open: () => this.turn("open"),
    close: () => this.turn("close"),
    /** The open competition is the chosen one, with a new name or other athletes. */
    same: () => this.hall.isTheOne(),
    password: (x) => {
      const wrong = this.hall.change(this.hall.settings.judoshiai, text(x["password"]), Object.entries(this.hall.settings.timers).map(([m, a]) => `${m}=${a}`).join(","));
      if (wrong !== null) throw new Told("disk");
    },
  };

  private async refresh(): Promise<void> {
    this.me = await this.call<Me>("GET", "/auth/me");
    const p = this.hall.pairedTo;
    if (p !== null && this.mine.length > 0)
      // Another club's competition gives no page: then a new one is made for this club.
      this.page = await this.call<Page>("GET", `/events/${p.eventId}/live-page`).catch((e: unknown) => {
        if (e instanceof CloudError && e.status === 404) return null;
        throw e;
      });
    this.owner = p !== null && this.page !== null ? (await this.call<{ tenantId?: string }>("GET", `/events/${p.eventId}`)).tenantId ?? null : null;
  }

  /** The choices, and the first time also the competition itself. Only after this is anything sent. */
  private async choose(x: Record<string, unknown>): Promise<void> {
    if (this.me === null) throw new Told("signed-out");
    const s = this.hall.core.state;
    const p = this.hall.pairedTo;
    const old = p !== null && this.page !== null && !this.hall.other && x["anew"] !== true ? p.eventId : null;
    const agreed = text(x["agreed"]);
    let eventId = old;
    if (eventId === null) {
      if (agreed === "") throw new Told("agreement-needed");
      if (s.program.link !== "ok" || Object.keys(s.classes).length === 0) throw new Told("no-competition");
      const tenant = this.mine.includes(text(x["club"])) ? text(x["club"]) : this.mine[0];
      if (tenant === undefined) throw new Told("no-club");
      const name = (s.info.name ?? "").trim().slice(0, 200) || "JudoShiai";
      const startsOn = dayOf(s.info.date ?? "");
      const matCount = Math.min(MAX_MATS, Math.max(1, s.info.mats, ...this.hall.core.mats));
      // The one the person pointed at, or a new one. Without an answer: the one with this name and date, made if it is not there.
      const event = text(x["event"]);
      const which = event === "" ? {} : event === "new" ? { anew: true } : { eventId: event };
      // Pressed again after something went wrong further down: not one more.
      const key = JSON.stringify([tenant, name, startsOn, event]);
      if (this.made?.key !== key)
        this.made = { key, id: (await this.call<{ id: string }>("POST", `/tenants/${tenant}/followed-events`, { name, startsOn, timeZone: Intl.DateTimeFormat().resolvedOptions().timeZone, matCount, agreement: agreed, ...which })).id };
      eventId = this.made.id;
    }
    const show = (typeof x["show"] === "object" && x["show"] !== null ? x["show"] : {}) as Record<string, unknown>;
    const agreement = agreed === "" ? {} : { agreement: agreed };
    this.page = await this.call<Page>("PUT", `/events/${eventId}/live-page`, {
      show: { mats: show["mats"] === true, tree: show["tree"] === true, results: show["results"] === true, stream: show["stream"] === true },
      children: x["children"], childAge: x["childAge"], ...(typeof x["listed"] === "boolean" ? { listed: x["listed"] } : {}), ...agreement,
    });
    const { children, childAge, open } = this.page;
    // Here first, so that the first thing that is sent already follows the choice.
    const chosen = { children, childAge, stream: this.page.show.stream, open, url: this.page.url };
    this.hall.chose(chosen);
    if (old === null && p?.eventId !== eventId) {
      const { code } = await this.call<{ code: string }>("POST", `/events/${eventId}/pairing-code`);
      if ((await this.hall.pair(code)) !== null) throw new Told("pairing");
      // An answer about the competition before may have come in between.
      this.hall.chose(chosen);
    }
    if (old === null) this.hall.isTheOne();
    this.made = null;
    this.steps = [];
  }

  private async turn(way: "open" | "close"): Promise<void> {
    const p = this.hall.pairedTo;
    if (p === null) throw new Told("agreement-needed");
    if (way === "open" && this.hall.other) throw new Told("other");
    // Nobody signed in: the computer itself may close, and open again what it closed. All else is for a person.
    if (this.me === null && (way === "close" || this.hall.chosen?.mayOpen === true))
      try {
        const now = await call<Chosen>(p.cloud, p.token, "POST", "/device/followed/page", { open: way === "open" });
        if (this.hall.pairedTo?.eventId === p.eventId) this.hall.chose(now);
        if (this.page !== null) this.page = { ...this.page, open: now.open };
        return;
      } catch (e) {
        // Decided by the organiser meanwhile, or the computer was disconnected: then it takes a person.
        if (!(e instanceof CloudError && (e.status === 409 || e.status === 401))) throw e;
        if (this.hall.chosen !== null) this.hall.chose({ ...this.hall.chosen, mayOpen: false });
      }
    if (this.me === null) throw new Told("signed-out");
    this.page = await this.call<Page>("POST", `/events/${p.eventId}/live-page/${way}`);
    if (this.hall.chosen !== null) this.hall.chose({ ...this.hall.chosen, open: this.page.open, mayOpen: false });
  }

  /** Each step is something that was really seen to work. A timer that is not there is no fault: this is done at home. */
  private async test(): Promise<void> {
    const { hall } = this;
    this.testing = true;
    this.steps = (["program", "timers", "cloud", "page"] as const).map((id) => ({ id, state: "waiting" }));
    const s = hall.core.state;
    const real = () => Object.values(s.matches).filter((m) => m.first !== NOBODY && m.second !== NOBODY).length;
    const one = async (id: Step["id"], run: () => Promise<Partial<Step>> | Partial<Step>) => {
      const step = this.steps.find((x) => x.id === id);
      if (step === undefined || this.steps.some((x) => x.state === "fault")) return;
      step.state = "running";
      try {
        Object.assign(step, { state: "ok" }, await run());
      } catch (e) {
        Object.assign(step, { state: "fault", code: told(e) });
      }
    };
    try {
      await one("program", async () => {
        const code = hall.other ? "JS-8" : await hall.checkProgram();
        return code === null ? { matches: real(), classes: Object.keys(s.classes).length } : { state: "fault", code };
      });
      await one("timers", () => {
        const missing = hall.core.mats.filter((m) => hall.checkTimer(m) !== null);
        return missing.length > 0 || hall.core.mats.length === 0 ? { state: "later", mats: missing } : { mats: hall.core.mats };
      });
      await one("cloud", async () => ((await soon(() => hall.cloud?.whole === true)) ? {} : { state: "fault", code: hall.cloud?.state === "offline" ? "no-contact" : "not-sent" }));
      await one("page", async () => {
        const { slug, previewKey } = this.page ?? (await this.call<Page>("GET", `/events/${hall.pairedTo?.eventId ?? ""}/live-page`));
        type Seen = { classes: { class: number; all: number; done: number }[] };
        const same = async () => {
          const seen = await this.call<Seen>("GET", `/live/${slug ?? ""}`, undefined, { "x-preview-key": previewKey ?? "" });
          return seen.classes.length === Object.keys(s.classes).length && seen.classes.reduce((n, c) => n + c.all, 0) === real();
        };
        return (await soon(same)) ? { matches: real() } : { state: "fault", code: "page-differs" };
      });
    } finally {
      this.testing = false;
    }
  }
}
/** What CompDesk can say no to, and the page can explain. */
const KNOWN = new Set(["wrong-or-expired-code", "already-applied", "agreement-needed", "agreement-changed", "not-followed", "not-open-yet", "not-approved", "has-draws", "terms-needed", "terms-changed"]);
/** Only an ordinary address becomes a link. */
const web = (x: string) => (/^https?:\/\//.test(x) ? x : "");
const text = (x: unknown) => (typeof x === "string" ? x.slice(0, 300) : "");
async function soon(f: () => Promise<boolean> | boolean): Promise<boolean> {
  for (const end = Date.now() + WAIT_MS; Date.now() < end; await new Promise((r) => setTimeout(r, 500))) if (await f()) return true;
  return false;
}
