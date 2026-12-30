// SPDX-License-Identifier: GPL-3.0-or-later
/** The page for the person at the computer in listening mode. Only this computer can open it. */
import { NOBODY } from "./follow.ts";
import crypto from "node:crypto";
import http from "node:http";
import { FAULTS } from "./faults.ts";
import { flagOf, isFlagChoice, sendFlag } from "./flags.ts";
import { door, type Door } from "./door.ts";
import { Guide } from "./guide.ts";
import type { Listening, Step } from "./listening.ts";
import { isChild, shownName } from "./follow.ts";
import { hallOnly } from "./hallNet.ts";
import type { Looks } from "./looks.ts";
import { MAX_BYTES, Wrong } from "./page/template.js";
import { files, PAGE_FONTS, sendFile, TEMPLATE_FONTS } from "./pageFiles.ts";

export type StripInfo = { port: number; ok: boolean; addresses: string[]; watching: Map<number, number> };

export function followStatusOf(hall: Listening, strip: StripInfo, t = Date.now()) {
  const { core } = hall;
  const s = core.state;
  // A place without an opponent is no match.
  const real = Object.values(s.matches).filter((m) => m.first !== NOBODY && m.second !== NOBODY);
  return {
    program: { link: s.program.link, address: s.program.address, heard: hall.program?.heard ?? s.program.heard, version: s.found.find((f) => f.address === s.program.address && f.program === "JudoShiai")?.version ?? null, slowest: Math.round(hall.program?.slowest ?? 0) },
    children: core.children,
    classes: Object.keys(s.classes).length,
    athletes: Object.keys(s.athletes).length,
    matches: real.length,
    done: real.filter((m) => m.firstPoints + m.secondPoints > 0).length,
    mats: core.mats.map((mat) => {
      const b = s.boards[mat];
      const on = core.matchOn(mat);
      return {
        mat, address: b?.address ?? null, version: s.found.find((f) => f.program === "JudoTimer" && f.mat === mat && f.address === b?.address)?.version ?? null, link: b?.link ?? "none", format: b?.format ?? null, heard: b?.heard ?? 0,
        match: on === null ? null : { category: on.category, number: on.number }, view: hall.screen(mat, t), watching: strip.watching.get(mat) ?? 0, dark: hall.dark.of(mat),
      };
    }),
    faults: [...core.faults, ...(strip.ok ? [] : [{ code: "STRIP-1" as const, mat: 0, since: s.started }])].map((f) => ({ ...f, cause: FAULTS[f.code][0], remedy: FAULTS[f.code][1] })),
    cloud: hall.cloud === null ? null : { state: hall.cloud.state, sent: hall.cloud.sent },
    /** The live page, and the competition it is about: not always the one that is open in JudoShiai. */
    live: { paired: hall.pairedTo !== null, open: hall.chosen?.open ?? false, other: hall.other, shows: hall.shows },
    name: s.info.name ?? "",
    // On the deaf ones it does not go dark by itself: we do not hear what their timers load.
    hiding: { auto: hall.hidden.auto, count: hall.hidden.count, deaf: core.mats.filter((m) => s.boards[m]?.link !== "up" || core.faults.some((f) => f.mat === m)) },
    /** The categories in JudoShiai, by age group, and which are dark in the stream. */
    darkClasses: { broken: hall.darkClasses.broken, groups: hall.darkClasses.list(Object.values(s.classes), s.info) },
    strip: { port: strip.port, addresses: strip.addresses, flags: hall.settings.flags },
    settings: { judoshiai: hall.settings.judoshiai, hasPassword: hall.settings.password !== "", timers: hall.settings.timers },
  };
}
export type FollowStatus = ReturnType<typeof followStatusOf>;

/** The pages are drawn in the browser, from what the program knows and in the person's language. */
const html = (cloud: boolean, script: string, ...styles: string[]) => `<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>CompDesk</title>${["guide.css", ...styles].map((s) => `<link rel="stylesheet" href="/${s}">`).join("")}<body${cloud ? " data-cloud" : ""}><nav id="menu"></nav><main id="view"></main><script type="module" src="/shell.js"></script><script type="module" src="/${script}"></script></body></html>`;
/** One script for each choice in the menu. The live page is there only with CompDesk, and the look has its own head. */
const PAGES: Record<string, string> = { "/today": "today.js", "/people": "people.js", "/stream": "stream.js", "/help": "help.js" };
const CSP = "default-src 'none'; script-src 'self'; style-src 'self'; font-src 'self'; img-src 'self'; connect-src 'self'; form-action 'none'";
const PAGE_HEAD = { "referrer-policy": "no-referrer", "content-security-policy": CSP };
/** The club's own pictures are in the template itself. */
const LOOK_HEAD = { ...PAGE_HEAD, "content-security-policy": CSP.replace("img-src 'self'", "img-src 'self' data:") };
const PAGE_FILES = { ...files("shell.js", "today.js", "stream.js", "people.js", "help.js", "hint.js", "hintTexts.js", "guide.js", "common.js", "guideTexts.js", "lookTexts.js", "guide.css", "look.js", "look.css", "stage.js", "stage.css", "template.js", "templates.js", "words.js", "hall.svg"), ...PAGE_FONTS, ...TEMPLATE_FONTS };
/** The whole body, or nothing when it is too long. Put together before it is read: a letter can be cut between two parts. */
function read(req: http.IncomingMessage, then: (body: string) => void, max = 4000): void {
  const parts: Buffer[] = [];
  let size = 0;
  req.on("data", (d: Buffer) => {
    size += d.length;
    if (size > max) return void req.destroy();
    parts.push(d);
  });
  req.on("end", () => then(Buffer.concat(parts).toString()));
}

export function followStatusServer(hall: Listening, strip: () => StripInfo, guard: Door = door(undefined), looks: Looks | null = null): http.Server {
  const guide = hall.cloud === null ? null : new Guide(hall);
  const send = (res: http.ServerResponse, code: number, type: string, body: string, extra = {}) =>
    void res.writeHead(code, {
      "content-type": type, "cache-control": "no-store", "x-frame-options": "DENY",
      "content-security-policy": "default-src 'none'", ...extra,
    }).end(body);
  /** What came of it: a code the page has words for, null = all well. */
  type Answer = { said: string | null; steps?: Step[]; file?: string };
  const actions: Record<string, (form: URLSearchParams) => Promise<Answer> | Answer> = {
    "/check": async () => ({ said: null, steps: await hall.check() }),
    "/report": () => {
      try {
        return { said: null, file: hall.saveReport() };
      } catch {
        return { said: "disk" };
      }
    },
    "/pair": async (f) => ({ said: await hall.pair((f.get("code") ?? "").trim()) }),
    "/settings": (f) => {
      const typed = f.get("password") ?? "";
      return { said: hall.change((f.get("judoshiai") ?? "").trim(), f.has("clear") ? "" : typed === "" ? null : typed, f.get("timers") ?? "") };
    },
  };
  /** The mats JudoShiai has, and those that have a timer or a choice. At home, before anything is found, the first. */
  const looksNow = (l: Looks, s: StripInfo) => {
    const { mats, paused } = l.chosen;
    const all = new Set([1, ...Array.from({ length: Math.min(50, hall.core.state.info.mats) }, (_, i) => i + 1), ...hall.core.mats, ...Object.keys(mats).map(Number)]);
    return {
      own: l.own,
      mats: [...all].sort((a, b) => a - b).map((mat) => ({ mat, look: l.text(mats[String(mat)] ?? "") === null ? "standard" : mats[String(mat)], paused: paused.includes(mat), watching: s.watching.get(mat) ?? 0 })),
      strip: { port: s.port, addresses: s.addresses },
    };
  };
  /**
   * Everyone in JudoShiai, how each is shown to others, and who is hidden. Only on this computer's own
   * page: it has the names. `had` = what the page has already: then the rows are not sent once more.
   */
  const peopleNow = (had: string) => {
    const { core, hidden } = hall;
    const { info, athletes } = core.state;
    const year = info.year ?? new Date().getFullYear();
    const all = Object.values(athletes);
    const seen = new Set<number>();
    const rows = all.map((a) => {
      const id = hidden.which(a, info);
      if (id >= 0) seen.add(id);
      const { index, last, first, club, country, born, category } = a;
      return { index, id: id < 0 ? null : id, last, first, club, country, flag: flagOf(country), born, category, as: hidden.isHidden(a, info) ? null : Object.values(shownName(a, isChild(born, year, core.childAge), core.children)).filter(Boolean).join(" ") };
    });
    // Hidden, but not in the list now: JudoShiai is off, or it is another competition. They can be shown again all the same.
    const away = hidden.list.flatMap((p, id) => (seen.has(id) ? [] : [{ index: null, id, last: p.last, first: p.first, club: "", country: "", flag: "", born: 0, category: "", as: null }]));
    const list = { rows: [...rows, ...away], kept: hidden.list };
    const version = crypto.createHash("sha256").update(JSON.stringify(list)).digest("hex").slice(0, 16);
    return { version, broken: hidden.broken, told: hall.told, athletes: all.length, ...(version === had ? {} : list) };
  };
  const hideActions: Record<string, (x: Record<string, unknown>) => string | null> = {
    "/dark": (x) => {
      const mat = Number(x["mat"]);
      if (x["way"] === "match" || x["way"] === "until") return hall.dark.darken(mat, x["way"], "computer");
      return x["way"] === "show" ? hall.dark.show(mat, typeof x["sure"] === "string" ? x["sure"] : null, "computer") : "choice";
    },
    "/dark/classes": (x) => {
      const { classes, info } = hall.core.state;
      const [all, on] = [Object.values(classes), x["on"] === true];
      const done = typeof x["group"] === "string" ? hall.darkClasses.setGroup(x["group"], on, all, info) : hall.darkClasses.setClass(String(x["name"]), on, all, info);
      return done ? null : "choice";
    },
    "/flags": (x) => (isFlagChoice(x["show"]) ? hall.chooseFlags(x["show"]) : "choice"),
    "/dark/anew": () => (hall.darkClasses.startAnew(), null),
    "/hide/add": (x) => {
      const a = hall.core.state.athletes[String(x["index"])];
      // The number may be another person's by now.
      if (a === undefined || a.last !== x["last"] || a.first !== x["first"]) return "changed";
      return hall.hidden.hide(a, hall.core.state.info) ? null : "many";
    },
    "/hide/show": (x) => (hall.hidden.show(Number(x["id"]), String(x["last"]), String(x["first"])), null),
    "/hide/auto": (x) => (hall.hidden.setAuto(x["on"] === true), null),
    "/hide/anew": () => (hall.hidden.startAnew(), null),
  };
  type Changed = { error?: string; place?: string; id?: string };
  const lookActions = (l: Looks): Partial<Record<string, (body: string) => Changed>> => {
    const doing = (mat: (x: Record<string, unknown>) => number, run: (x: Record<string, unknown>) => Changed | void) => (body: string): Changed => {
      let x: unknown;
      try {
        x = JSON.parse(body);
      } catch {
        return { error: "not-a-template" };
      }
      if (typeof x !== "object" || x === null) return { error: "not-a-template" };
      try {
        const said = run(x as Record<string, unknown>) ?? {};
        hall.log.write("look", mat(x as Record<string, unknown>));
        return said;
      } catch (e) {
        return e instanceof Wrong ? { error: e.code, place: e.place } : { error: "disk" };
      }
    };
    const ofMat = (x: Record<string, unknown>) => Number(x["mat"]);
    return {
      "/look/save": doing(() => 0, (x) => ({ id: l.save(typeof x["id"] === "string" ? x["id"] : null, x["template"]) })),
      "/look/remove": doing(() => 0, (x) => l.remove(String(x["id"]))),
      "/look/use": doing(ofMat, (x) => l.use(ofMat(x), String(x["id"]))),
      "/look/pause": doing(ofMat, (x) => l.pause(ofMat(x), x["on"] === true)),
    };
  };
  return hallOnly(http.createServer((req, res) => {
    if (!guard.opens(req, res)) return;
    // Opened from another computer, the address it used is the one that works for the stream too.
    const host = (req.headers.host ?? "").replace(/:\d+$/, "");
    const info = strip();
    const seen = /^[a-z0-9.-]+$/i.test(host) && host !== "localhost" && host !== "127.0.0.1" ? { ...info, addresses: [host, ...info.addresses.filter((a) => a !== host)] } : info;
    if (req.method === "GET") {
      const url = (req.url ?? "/").split("?")[0] ?? "/";
      const page = (script: string) => send(res, 200, "text/html; charset=utf-8", html(guide !== null, script), PAGE_HEAD);
      const to = (location: string) => send(res, 303, "text/plain", "", { location });
      // The first time the guide comes by itself. After that: how it is today.
      if (url === "/") return to(guide !== null && hall.pairedTo === null ? "/live" : "/today");
      if (Object.hasOwn(PAGES, url)) return page(PAGES[url] ?? "");
      // As they were called before.
      if (url === "/hide") return to("/people");
      if (url === "/details") return to("/help");
      if (guide !== null) {
        if (url === "/live") return page("guide.js");
        if (url === "/guide.json") {
          guide.keep();
          return send(res, 200, "application/json", JSON.stringify(guide.now()));
        }
        if (url === "/same-day.json") {
          const club = new URLSearchParams((req.url ?? "").split("?")[1]).get("club") ?? "";
          return void guide.sameDay(club).then((x) => send(res, 200, "application/json", JSON.stringify(x)), () => send(res, 502, "text/plain", "no answer"));
        }
        if (url === "/agreement.json") {
          const lang = new URLSearchParams((req.url ?? "").split("?")[1]).get("lang") ?? "en";
          return void guide.agreement(lang).then((x) => send(res, 200, "application/json", JSON.stringify(x)), () => send(res, 502, "text/plain", "no answer"));
        }
      }
      if (url === "/people.json") return send(res, 200, "application/json", JSON.stringify(peopleNow(new URLSearchParams((req.url ?? "").split("?")[1]).get("had") ?? "")));
      if (url === "/faults.json") return send(res, 200, "application/json", JSON.stringify(FAULTS));
      if (sendFlag(res, url, { "x-content-type-options": "nosniff" })) return;
      if (sendFile(res, PAGE_FILES, url, { "cache-control": "no-store", "x-content-type-options": "nosniff" })) return;
      if (looks !== null) {
        if (url === "/look") return send(res, 200, "text/html; charset=utf-8", html(guide !== null, "look.js", "stage.css", "look.css"), LOOK_HEAD);
        if (url === "/looks.json") return send(res, 200, "application/json", JSON.stringify(looksNow(looks, seen)));
        if (url === "/look/file.json") {
          const text = looks.text(new URLSearchParams((req.url ?? "").split("?")[1]).get("id") ?? "");
          return text === null ? send(res, 404, "text/plain", "not found") : send(res, 200, "application/json", text);
        }
      }
      if (req.url === "/status.json") return send(res, 200, "application/json", JSON.stringify(followStatusOf(hall, seen)));
    }
    const what = /^\/guide\/([a-z]{1,20})$/.exec(req.url ?? "")?.[1];
    if (guide !== null && req.method === "POST" && what !== undefined) {
      if (req.headers.origin !== `http://${req.headers.host ?? ""}`) return send(res, 403, "text/plain", "wrong page");
      return read(req, (body) => {
        let x: unknown = null;
        try {
          x = JSON.parse(body === "" ? "{}" : body);
        } catch {
          // Not ours.
        }
        if (typeof x !== "object" || x === null) return send(res, 400, "text/plain", "not understood");
        void guide.do(what, x as Record<string, unknown>).then((error) => send(res, 200, "application/json", JSON.stringify({ error })));
      });
    }
    const hide = req.method === "POST" && Object.hasOwn(hideActions, req.url ?? "") ? hideActions[req.url ?? ""] : undefined;
    if (hide !== undefined) {
      if (req.headers.origin !== `http://${req.headers.host ?? ""}`) return send(res, 403, "text/plain", "wrong page");
      return read(req, (body) => {
        let error: string | null;
        try {
          error = hide(JSON.parse(body) as Record<string, unknown>);
        } catch (e) {
          error = e instanceof SyntaxError || e instanceof TypeError ? "choice" : "disk";
        }
        send(res, 200, "application/json", JSON.stringify({ error }));
      });
    }
    const change = looks === null || req.method !== "POST" ? undefined : lookActions(looks)[req.url ?? ""];
    if (change !== undefined) {
      if (req.headers.origin !== `http://${req.headers.host ?? ""}`) return send(res, 403, "text/plain", "wrong page");
      // A template is sent with its name in it, and the signs that JSON must escape take more room.
      return read(req, (body) => send(res, 200, "application/json", JSON.stringify(change(body))), req.url === "/look/save" ? MAX_BYTES * 1.5 : undefined);
    }
    const action = req.method === "POST" ? actions[req.url ?? ""] : undefined;
    if (action === undefined) return send(res, 404, "text/plain", "not found");
    if (req.headers.origin !== `http://${req.headers.host ?? ""}`) return send(res, 403, "text/plain", "wrong page");
    const asJson = req.headers.accept === "application/json";
    read(req, (body) => void Promise.resolve(action(new URLSearchParams(body))).then(
      (x) => (asJson ? send(res, 200, "application/json", JSON.stringify(x)) : send(res, 303, "text/plain", "", { location: "/help" })),
      () => send(res, 500, "text/plain", "failed"),
    ));
  }));
}
