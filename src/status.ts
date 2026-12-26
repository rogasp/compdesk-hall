// SPDX-License-Identifier: GPL-3.0-or-later
/** A simple page for the person at the computer. Only this computer can open it. */
import http from "node:http";
import type { Cloud } from "./cloud.ts";
import type { Hall, MatView } from "./hall.ts";
import type { Timers } from "./timers.ts";

const esc = (s: string) => s.replace(/[&<>"']/g, (c) => `&#${String(c.charCodeAt(0))};`);
const time = (ms: number) => new Date(ms).toTimeString().slice(0, 8);

export function statusOf(hall: Hall, timers: Timers, cloud: Cloud) {
  const mats = Array.from({ length: hall.me?.matCount ?? 0 }, (_, i) => hall.view(i + 1));
  return {
    event: hall.me?.eventName ?? null,
    cloud: { state: cloud.state, heard: cloud.heard, problem: cloud.problem },
    unsent: hall.unsent.length,
    taken: hall.taken,
    diskError: timers.diskError,
    mats: mats.map((m: MatView) => ({
      mat: m.mat,
      stop: m.stop,
      done: m.done,
      total: m.total,
      current: m.current === null ? null : { matchId: m.current.matchId, category: m.current.category, white: m.current.white.name, blue: m.current.blue.name },
      undecided: m.undecided.map((r) => ({ matchId: r.matchId, reason: r.verdict.ok ? "" : r.verdict.error })),
      timers: [...timers.clients].filter((c) => c.mat === m.mat).map((c) => ({ address: c.address, second: c.second })),
    })),
    others: [...timers.clients].filter((c) => c.program !== "" && c.program !== "JudoTimer").map((c) => ({ address: c.address, program: c.program })),
    refused: [...timers.refused].map(([address, r]) => ({ address, format: r.format, text: r.text })),
    turnedAway: hall.turnedAway.map(({ result, answer }) => ({ matchId: result.matchId, outcome: answer.outcome, reason: answer.reason ?? null })),
    strays: hall.strays.length,
  };
}
export type Status = ReturnType<typeof statusOf>;

const STOP: Record<string, string> = {
  "mode-off": "JudoShiai mode is off for this mat",
  "no-schedule": "No schedule from CompDesk yet",
  "unknown-rules": "This version of the hall program does not know the rules of the next match",
};
const CLOUD: Record<Cloud["state"], string> = {
  "not-paired": "Not paired",
  starting: "Connecting",
  online: "Connected",
  offline: "No connection. The mats go on, and results are sent later",
  unpaired: "The pairing was ended in CompDesk. Results are kept here; pair again with a new code",
};

function page(s: Status, message: string): string {
  const li = (x: string, bad = false) => `<li${bad ? ' class="bad"' : ""}>${esc(x)}</li>`;
  const pair = s.cloud.state === "not-paired" || s.cloud.state === "unpaired";
  const look = [
    ...(s.diskError === null ? [] : [li(`Results cannot be saved on this computer: ${s.diskError}`, true)]),
    ...(s.cloud.problem === null ? [] : [li(s.cloud.problem, true)]),
    ...s.refused.map((r) => li(`${r.address}: ${r.text}`, true)),
    ...s.mats.flatMap((m) => m.undecided.map((u) => li(`Mat ${m.mat}, ${u.matchId}: the score gives no winner (${u.reason}). Decide it in CompDesk`, true))),
    ...s.turnedAway.map((t) => li(`${t.matchId}: CompDesk said ${t.outcome}${t.reason === null ? "" : ` (${t.reason})`}`, true)),
    ...(s.strays === 0 ? [] : [li(`${s.strays} results for matches this program did not give out; they are in journal.jsonl`, true)]),
    ...s.others.map((o) => li(`${o.program} at ${o.address} is connected but not served yet`)),
  ];
  return `<!doctype html><html lang="en"><meta charset="utf-8"><title>CompDesk hall program</title>
${pair ? "" : '<meta http-equiv="refresh" content="3">'}<style>
body{font:16px/1.5 system-ui,sans-serif;margin:2rem auto;max-width:60rem;padding:0 1rem;color:#111;background:#fff}
table{border-collapse:collapse;width:100%}td,th{text-align:start;padding:.5rem;border-bottom:1px solid #ccc;vertical-align:top}
.bad{color:#a40000;font-weight:600}input,button{font:inherit;padding:.4rem .7rem}</style>
<h1>${esc(s.event ?? "CompDesk hall program")}</h1>
${message === "" ? "" : `<p class="bad">${esc(message)}</p>`}
<p><b>CompDesk:</b> <span${s.cloud.state === "online" ? "" : ' class="bad"'}>${esc(CLOUD[s.cloud.state])}</span>${s.cloud.heard === null ? "" : `, last heard ${time(s.cloud.heard)}`}.
<b>Results:</b> ${s.taken} taken, ${s.unsent === 0 ? "all sent" : `<span class="bad">${s.unsent} waiting to be sent</span>`}.</p>
${pair ? '<form method="post" action="/pair"><label>Pairing code from CompDesk <input name="code" autocomplete="off" required maxlength="20"></label> <button>Pair</button></form>' : ""}
<table><tr><th>Mat<th>Timer<th>Now<th>Done</tr>${s.mats
    .map((m) => `<tr><td>${m.mat}<td>${
      m.timers.length === 0 ? '<span class="bad">None</span>' : m.timers.map((t) => esc(t.second ? `${t.address}: a second timer, gets no matches` : t.address)).join("<br>")
    }<td>${esc(m.stop !== null ? (STOP[m.stop] ?? m.stop) : m.current === null ? "No match ready" : `${m.current.category}: ${m.current.white} – ${m.current.blue}`)}<td>${m.done} / ${m.total}</tr>`)
    .join("")}</table>
${look.length === 0 ? "" : `<h2>Look at this</h2><ul>${look.join("")}</ul>`}`;
}

export function statusServer(status: () => Status, onPair: (code: string) => Promise<void>): http.Server {
  let message = "";
  const send = (res: http.ServerResponse, code: number, type: string, body: string, extra = {}) =>
    res.writeHead(code, { "content-type": type, "cache-control": "no-store", "x-frame-options": "DENY", "content-security-policy": "default-src 'none'; style-src 'unsafe-inline'; form-action 'self'", ...extra }).end(body);
  return http.createServer((req, res) => {
    // A web page elsewhere must not reach this one through a name that points here.
    const host = (req.headers.host ?? "").replace(/:\d+$/, "");
    if (host !== "localhost" && host !== "127.0.0.1") return void send(res, 403, "text/plain", "only on this computer");
    if (req.method === "GET" && req.url === "/status.json") return void send(res, 200, "application/json", JSON.stringify(status()));
    if (req.method === "GET" && req.url === "/") return void send(res, 200, "text/html; charset=utf-8", page(status(), message));
    if (req.method === "POST" && req.url === "/pair") {
      if (req.headers.origin !== `http://${req.headers.host ?? ""}`) return void send(res, 403, "text/plain", "wrong page");
      let body = "";
      req.on("data", (d: Buffer) => {
        body += d.toString();
        if (body.length > 1000) req.destroy();
      });
      req.on("end", () => {
        void onPair(new URLSearchParams(body).get("code") ?? "")
          .then(() => (message = ""), (e: unknown) => (message = e instanceof Error ? e.message : String(e)))
          .then(() => send(res, 303, "text/plain", "", { location: "/" }));
      });
      return;
    }
    send(res, 404, "text/plain", "not found");
  });
}
