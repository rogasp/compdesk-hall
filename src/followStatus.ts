// SPDX-License-Identifier: GPL-3.0-or-later
/** The page for the person at the computer in listening mode. Only this computer can open it. */
import http from "node:http";
import { FAULTS } from "./faults.ts";
import { door, type Door } from "./door.ts";
import fs from "node:fs";
import { Guide } from "./guide.ts";
import type { Listening, Step } from "./listening.ts";
import { hallOnly } from "./hallNet.ts";

export type StripInfo = { port: number; ok: boolean; addresses: string[]; watching: Map<number, number> };

export function followStatusOf(hall: Listening, strip: StripInfo, t = Date.now()) {
  const { core } = hall;
  const s = core.state;
  return {
    program: { link: s.program.link, address: s.program.address, heard: hall.program?.heard ?? s.program.heard, version: s.found.find((f) => f.address === s.program.address && f.program === "JudoShiai")?.version ?? null, slowest: Math.round(hall.program?.slowest ?? 0) },
    children: core.children,
    classes: Object.keys(s.classes).length,
    athletes: Object.keys(s.athletes).length,
    matches: Object.keys(s.matches).length,
    done: Object.values(s.matches).filter((m) => m.firstPoints + m.secondPoints > 0).length,
    mats: core.mats.map((mat) => {
      const b = s.boards[mat];
      const on = core.matchOn(mat);
      return {
        mat, address: b?.address ?? null, version: s.found.find((f) => f.program === "JudoTimer" && f.mat === mat && f.address === b?.address)?.version ?? null, link: b?.link ?? "none", format: b?.format ?? null, heard: b?.heard ?? 0,
        match: on === null ? null : { category: on.category, number: on.number }, view: hall.view(mat, t), watching: strip.watching.get(mat) ?? 0,
      };
    }),
    faults: [...core.faults, ...(strip.ok ? [] : [{ code: "STRIP-1" as const, mat: 0, since: s.started }])].map((f) => ({ ...f, cause: FAULTS[f.code][0], remedy: FAULTS[f.code][1] })),
    cloud: hall.cloud === null ? null : { state: hall.cloud.state, sent: hall.cloud.sent },
    strip: { port: strip.port, addresses: strip.addresses },
    settings: { judoshiai: hall.settings.judoshiai, hasPassword: hall.settings.password !== "", timers: hall.settings.timers },
  };
}
export type FollowStatus = ReturnType<typeof followStatusOf>;

/** Both pages are drawn in the browser, from what the program knows and in the person's language. */
const html = (script: string) => `<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>CompDesk</title><link rel="stylesheet" href="/guide.css"><body><main id="view"></main><script type="module" src="/${script}"></script></body></html>`;
const PAGE_HEAD = { "referrer-policy": "no-referrer", "content-security-policy": "default-src 'none'; script-src 'self'; style-src 'self'; font-src 'self'; connect-src 'self'; form-action 'none'" };
const FONTS = ["barlow-condensed-latin-700", "barlow-condensed-latin-ext-700", "inter-latin-500", "inter-latin-ext-500", "inter-latin-600", "inter-latin-ext-600"];
const PAGE_FILES: Record<string, readonly [type: string, file: string]> = {
  "/guide.js": ["text/javascript; charset=utf-8", "page/guide.js"],
  "/common.js": ["text/javascript; charset=utf-8", "page/common.js"],
  "/details.js": ["text/javascript; charset=utf-8", "page/details.js"],
  "/guideTexts.js": ["text/javascript; charset=utf-8", "page/guideTexts.js"],
  "/guide.css": ["text/css; charset=utf-8", "page/guide.css"],
  ...Object.fromEntries(FONTS.map((f) => [`/${f}.woff2`, ["font/woff2", `../vendor/fonts/${f}-normal.woff2`] as const])),
};
function read(req: http.IncomingMessage, then: (body: string) => void): void {
  let body = "";
  req.on("data", (d: Buffer) => {
    body += d.toString();
    if (body.length > 4000) req.destroy();
  });
  req.on("end", () => then(body));
}

export function followStatusServer(hall: Listening, strip: () => StripInfo, guard: Door = door(undefined)): http.Server {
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
  return hallOnly(http.createServer((req, res) => {
    if (!guard.opens(req, res)) return;
    // Opened from another computer, the address it used is the one that works for the stream too.
    const host = (req.headers.host ?? "").replace(/:\d+$/, "");
    const info = strip();
    const seen = /^[a-z0-9.-]+$/i.test(host) && host !== "localhost" && host !== "127.0.0.1" ? { ...info, addresses: [host, ...info.addresses.filter((a) => a !== host)] } : info;
    if (req.method === "GET") {
      const url = (req.url ?? "/").split("?")[0] ?? "/";
      if (guide !== null) {
        if (url === "/") return send(res, 200, "text/html; charset=utf-8", html("guide.js"), PAGE_HEAD);
        if (url === "/guide.json") {
          guide.keep();
          return send(res, 200, "application/json", JSON.stringify(guide.now(hall.core.mats.map((m) => `http://${seen.addresses[0] ?? "127.0.0.1"}:${String(seen.port)}/mat/${String(m)}`))));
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
      if (url === "/faults.json") return send(res, 200, "application/json", JSON.stringify(FAULTS));
      const file = Object.hasOwn(PAGE_FILES, url) ? PAGE_FILES[url] : undefined;
      if (file !== undefined) return void res.writeHead(200, { "content-type": file[0], "cache-control": "no-store", "x-content-type-options": "nosniff" }).end(fs.readFileSync(new URL(file[1], import.meta.url)));
      const s = followStatusOf(hall, seen);
      if (req.url === "/status.json") return send(res, 200, "application/json", JSON.stringify(s));
      if (url === "/details" || url === "/") return send(res, 200, "text/html; charset=utf-8", html("details.js"), PAGE_HEAD);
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
    const action = req.method === "POST" ? actions[req.url ?? ""] : undefined;
    if (action === undefined) return send(res, 404, "text/plain", "not found");
    if (req.headers.origin !== `http://${req.headers.host ?? ""}`) return send(res, 403, "text/plain", "wrong page");
    const asJson = req.headers.accept === "application/json";
    read(req, (body) => void Promise.resolve(action(new URLSearchParams(body))).then(
      (x) => (asJson ? send(res, 200, "application/json", JSON.stringify(x)) : send(res, 303, "text/plain", "", { location: "/details" })),
      () => send(res, 500, "text/plain", "failed"),
    ));
  }));
}
