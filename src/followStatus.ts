// SPDX-License-Identifier: GPL-3.0-or-later
/** The page for the person at the computer in listening mode. Only this computer can open it. */
import http from "node:http";
import { FAULTS, type Code } from "./faults.ts";
import { door, type Door } from "./door.ts";
import fs from "node:fs";
import { Guide } from "./guide.ts";
import type { Listening, Step } from "./listening.ts";
import { hallOnly } from "./hallNet.ts";

const esc = (s: string) => s.replace(/[&<>"']/g, (c) => `&#${String(c.charCodeAt(0))};`);
const clock = (ms: number) => new Date(ms).toTimeString().slice(0, 8);
const CHILDREN = { first: "only the first name is sent", full: "the full name is sent, as chosen for this hall", none: "no name is sent" } as const;
const CLOUD = {
  "not-paired": "Not paired. Nothing is sent",
  starting: "Connecting",
  online: "Connected",
  offline: "No connection. Everything here works, and the newest is sent when it is back",
  ended: "The pairing has ended",
  "not-following": "Connected, but nothing is taken",
} as const;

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

const PHASE = { none: "Nothing on the strip", live: "Score on the strip", lost: "“In progress” on the strip, without the score", next: "Next match on the strip", win: "Winner on the strip" } as const;
const fault = (code: Code, mat: number) => `<b>${mat > 0 ? `Mat ${String(mat)}: ` : ""}${esc(FAULTS[code][0])}</b> ${esc(FAULTS[code][1])} <small>${code}</small>`;

function page(s: FollowStatus, message: string, steps: Step[] | null): string {
  const address = s.strip.addresses[0] ?? "127.0.0.1";
  const MARK = { ok: "OK", fault: "Fault", "not-tested": "Not tested", "not-used": "Not used here" } as const;
  return `<!doctype html><html lang="en"><meta charset="utf-8"><title>CompDesk hall program: listening</title>
<style>
body{font:16px/1.5 system-ui,sans-serif;margin:2rem auto;max-width:64rem;padding:0 1rem;color:#111;background:#fff}
h1{font-size:1.5rem;margin:0}h2{font-size:1.1rem;margin:2rem 0 .5rem}
table{border-collapse:collapse;width:100%}td,th{text-align:start;padding:.5rem;border-bottom:1px solid #ccc;vertical-align:top}
.bad{color:#a40000;font-weight:600}.good{color:#0b6b34;font-weight:600}small{color:#555}ul,ol{padding-inline-start:1.2rem;margin:.5rem 0}
.box{border:1px solid #a40000;border-inline-start-width:6px;padding:.5rem 1rem;margin:1rem 0;list-style:none}.fine{border-color:#0b6b34}
input,button{font:inherit;padding:.4rem .7rem}form{display:inline-block;margin:.25rem .5rem .25rem 0}label{display:block;margin:.5rem 0}code{font-size:1rem}</style>
<h1>Listening to JudoShiai</h1>
<p>This program only listens. JudoShiai runs the competition, and nothing is changed in it.</p>
${message === "" ? "" : `<p><b>${esc(message)}</b></p>`}
<div id="now">${now(s, address)}</div>
${s.cloud === null || (s.cloud.state !== "not-paired" && s.cloud.state !== "ended") ? "" : `<h2>Follow live</h2>
<form method="post" action="/pair"><label>Pairing code from CompDesk <input name="code" autocomplete="off" required maxlength="20"></label> <button>Pair</button></form>
<small>Then the matches and results are sent to CompDesk. Under 13, ${CHILDREN[s.children]}. Without a code nothing is sent.</small>`}
<h2>Something wrong?</h2>
<form method="post" action="/check"><button>Check the hall</button></form><form method="post" action="/report"><button>Save an error report</button></form>
<small>The report has made-up names. It is saved on this computer; nothing is sent.</small>
${steps === null ? "" : `<table>${steps.map((x) => `<tr><td>${esc(x.what)}<td class="${x.state === "ok" ? "good" : x.state === "fault" ? "bad" : ""}">${MARK[x.state]}<td>${x.code === undefined ? "" : fault(x.code, 0)}</tr>`).join("")}</table>`}
<h2>Settings</h2>
<details${s.faults.some((f) => f.code === "JS-1" || f.code === "JS-4") ? " open" : ""}><summary>Only needed if something is not found, or JudoShiai has a password</summary>
<form method="post" action="/settings">
<label>JudoShiai's password <input name="password" type="password" autocomplete="off" maxlength="100" placeholder="${s.settings.hasPassword ? "saved" : "none"}"></label>
<label><input type="checkbox" name="clear"> JudoShiai has no password</label>
<label>JudoShiai's address <input name="judoshiai" autocomplete="off" maxlength="15" value="${esc(s.settings.judoshiai)}" placeholder="found by itself"></label>
<label>The timers' addresses <input name="timers" size="40" autocomplete="off" maxlength="400" value="${esc(Object.entries(s.settings.timers).map(([m, a]) => `${m}=${a}`).join(", "))}" placeholder="found by themselves, or 1=192.168.1.31"></label>
<button>Save</button></form></details>
<script>setInterval(async()=>{try{const r=await fetch("/now");if(r.ok)document.getElementById("now").innerHTML=await r.text()}catch{document.getElementById("now").innerHTML='<p class="bad">The hall program has stopped. Start it again.</p>'}},1000)</script>`;
}

function now(s: FollowStatus, address: string): string {
  const p = s.program;
  const main = p.link === "ok" ? `<span class="good">Connected</span> to ${esc(p.address ?? "")}${p.version === null ? "" : `, version ${esc(p.version)}`}, last answer ${clock(p.heard)}` : `<span class="bad">Not connected</span>${p.heard === 0 ? "" : `, last answer ${clock(p.heard)}`}`;
  return `${s.faults.length === 0
    ? '<p class="box fine">Everything works.</p>'
    : `<ul class="box">${s.faults.map((f) => `<li>${fault(f.code, f.mat)} <small>since ${clock(f.since)}</small>`).join("")}</ul>`}
<p><b>JudoShiai:</b> ${main}. ${String(s.classes)} categories, ${String(s.athletes)} athletes, ${String(s.done)} of ${String(s.matches)} matches done.</p>
${s.cloud === null ? "" : `<p><b>CompDesk:</b> <span class="${s.cloud.state === "online" ? "good" : "bad"}">${CLOUD[s.cloud.state]}</span>${s.cloud.sent === 0 ? "" : `, all sent ${clock(s.cloud.sent)}`}.</p>
`}<table><tr><th>Mat<th>JudoTimer<th>Match<th>Stream</tr>${s.mats.map((m) => {
    const bad = s.faults.some((f) => f.mat === m.mat);
    return `<tr><td>${String(m.mat)}<td><span class="${bad || m.link !== "up" ? "bad" : "good"}">${m.link === "up" ? (bad ? "Connected, but see above" : "Connected") : "Not connected"}</span>${m.address === null ? "" : `<br>${esc(m.address)}${m.version === null ? "" : `, version ${esc(m.version)}`}`}${m.heard === 0 ? "" : `<br><small>last news ${clock(m.heard)}</small>`}<td>${m.match === null ? "–" : `${esc(m.match.category)}, match ${String(m.match.number)}`}<td>${PHASE[m.view.phase]}<br><code>http://${esc(address)}:${String(s.strip.port)}/mat/${String(m.mat)}</code><br><small>${m.watching === 0 ? "No stream program shows it" : `Shown in ${String(m.watching)} place${m.watching === 1 ? "" : "s"}`}</small></tr>`;
  }).join("")}</table>
<p><small>Put the address in OBS as a browser source, 1920 × 1080. Other computers in the hall can open these pages and nothing else here.${s.strip.addresses.length > 1 ? ` This computer has more than one address: ${s.strip.addresses.map(esc).join(", ")}.` : ""}</small></p>`;
}

const GUIDE = `<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>CompDesk</title><link rel="stylesheet" href="/guide.css"><body><main id="view"></main><script type="module" src="/guide.js"></script></body></html>`;
const GUIDE_HEAD = { "referrer-policy": "no-referrer", "content-security-policy": "default-src 'none'; script-src 'self'; style-src 'self'; font-src 'self'; connect-src 'self'; form-action 'none'" };
const FONTS = ["barlow-condensed-latin-700", "barlow-condensed-latin-ext-700", "inter-latin-500", "inter-latin-ext-500", "inter-latin-600", "inter-latin-ext-600"];
const GUIDE_FILES: Record<string, readonly [type: string, file: string]> = {
  "/guide.js": ["text/javascript; charset=utf-8", "page/guide.js"],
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
  let message = "";
  let steps: Step[] | null = null;
  const guide = hall.cloud === null ? null : new Guide(hall);
  const send = (res: http.ServerResponse, code: number, type: string, body: string, extra = {}) =>
    void res.writeHead(code, {
      "content-type": type, "cache-control": "no-store", "x-frame-options": "DENY",
      "content-security-policy": "default-src 'none'; style-src 'unsafe-inline'; script-src 'unsafe-inline'; connect-src 'self'; form-action 'self'", ...extra,
    }).end(body);
  const actions: Record<string, (form: URLSearchParams) => Promise<void> | void> = {
    "/check": async () => void (steps = await hall.check()),
    "/report": () => {
      try {
        message = `The error report is saved: ${hall.saveReport()}`;
      } catch {
        message = FAULTS["DISK-1"][0];
      }
    },
    "/pair": async (f) => {
      message = (await hall.pair((f.get("code") ?? "").trim())) ?? "Paired.";
    },
    "/settings": (f) => {
      const typed = f.get("password") ?? "";
      message = hall.change((f.get("judoshiai") ?? "").trim(), f.has("clear") ? "" : typed === "" ? null : typed, f.get("timers") ?? "") ?? "Saved.";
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
        if (url === "/") return send(res, 200, "text/html; charset=utf-8", GUIDE, GUIDE_HEAD);
        if (url === "/guide.json") {
          guide.keep();
          return send(res, 200, "application/json", JSON.stringify(guide.now(hall.core.mats.map((m) => `http://${seen.addresses[0] ?? "127.0.0.1"}:${String(seen.port)}/mat/${String(m)}`))));
        }
        if (url === "/agreement.json") {
          const lang = new URLSearchParams((req.url ?? "").split("?")[1]).get("lang") ?? "en";
          return void guide.agreement(lang).then((x) => send(res, 200, "application/json", JSON.stringify(x)), () => send(res, 502, "text/plain", "no answer"));
        }
        if (url === "/faults.json") return send(res, 200, "application/json", JSON.stringify(FAULTS));
        const file = Object.hasOwn(GUIDE_FILES, url) ? GUIDE_FILES[url] : undefined;
        if (file !== undefined) return void res.writeHead(200, { "content-type": file[0], "cache-control": "no-store", "x-content-type-options": "nosniff" }).end(fs.readFileSync(new URL(file[1], import.meta.url)));
      }
      const s = followStatusOf(hall, seen);
      if (req.url === "/status.json") return send(res, 200, "application/json", JSON.stringify(s));
      if (req.url === "/now") return send(res, 200, "text/html; charset=utf-8", now(s, s.strip.addresses[0] ?? "127.0.0.1"));
      if (url === "/details" || url === "/") {
        const body = page(s, message, steps);
        message = "";
        return send(res, 200, "text/html; charset=utf-8", body);
      }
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
    read(req, (body) => void Promise.resolve(action(new URLSearchParams(body))).then(() => send(res, 303, "text/plain", "", { location: "/details" }), () => send(res, 500, "text/plain", "failed")));
  }));
}
