// SPDX-License-Identifier: GPL-3.0-or-later
/** How it is right now, and the one thing that can be urgent: to darken a mat. */
import { check, darkRow, esc, fault, knowFaults, lang, patch, pressDark, sendDark, t } from "/common.js";
import { hint, howTo } from "/hint.js";

const view = document.getElementById("view");
const at = (ms) => new Intl.DateTimeFormat(lang(), { hour: "2-digit", minute: "2-digit" }).format(ms);
const list = (xs) => new Intl.ListFormat(lang(), { type: "conjunction" }).format(xs.map(String));
const mats = (xs) => (xs.length === 1 ? t("mat", { mat: xs[0] }) : t("d.mats", { mats: list(xs) }));
let s = null;
let lost = 0;
let drawn = "";
let darkSaid = null;

/** The same fault on several mats is one thing to do, so it is said once. */
function faults() {
  const by = new Map();
  // Another competition has its own words below, with the way to what can be done.
  for (const f of s.faults) if (f.code !== "JS-8" || !s.live.other) by.set(f.code, [...(by.get(f.code) ?? []), f]);
  const other = s.live.other ? `<div class="note warn"><b>${t("other.h")}</b><span>${t("other.p", { open: s.name || t("noname"), name: s.live.shows || t("noname") })}</span><p><a href="/live">${t("today.other")}</a></p></div>` : "";
  if (by.size === 0) return other || (well() ? `<div class="note ok"><b>${t("d.fine")}</b></div>` : `<div class="note"><b>${t("d.nofault")}</b><span>${t("d.waits")}</span></div>`);
  return other + [...by].map(([code, all]) => {
    const [cause, remedy] = fault(code);
    const on = all.map((f) => f.mat).filter((m) => m > 0);
    // Before the timers have been started this is how it should be.
    return `<div class="note ${code === "TIMER-1" ? "warn" : "bad"}"><b>${on.length > 0 ? `${mats(on)}: ` : ""}${esc(cause)}</b><span>${esc(remedy)}</span>${howTo(code)}<span class="s m">${esc(code)}, ${t("d.since", { at: at(Math.min(...all.map((f) => f.since))) })}</span></div>`;
  }).join("");
}
const well = () => s.mats.length > 0 && s.mats.every((m) => m.link === "up") && (s.cloud === null || !s.live.paired || s.cloud.state === "online");
function live() {
  const { cloud: c, live: x } = s;
  if (c === null) return "";
  if (!x.paired) return check("wait", t("page"), "", `<a href="/live">${t("today.begin")}</a>`);
  const open = x.open && c.state === "online" && !x.other;
  return check(open ? "ok" : c.state === "online" || c.state === "starting" ? "wait" : "bad", t("page"), !x.open ? t("pill.closed") : c.sent === 0 ? "" : t("updated", { at: at(c.sent) }), c.state === "online" ? "" : t(`d.cloud.${c.state}`));
}
function mat(m, i) {
  const wrong = s.faults.some((f) => f.mat === m.mat);
  const now = m.match === null ? t("d.nomatch") : t("d.matchof", m.match);
  return `<section class="card"><div class="row"><h3 class="grow">${t("mat", m)}</h3><span class="pill ${m.link !== "up" ? "m" : wrong ? "warn" : "ok"}">${t(m.link !== "up" ? "mat.no" : wrong ? "d.look" : "mat.up")}</span></div>
<p class="s m">${t("d.match")}: ${now}</p>${darkRow(m, i === 0 ? hint("dark") : "")}</section>`;
}
function now() {
  if (s === null) return `<p>${t(lost > 3 ? "gone" : "wait")}</p>`;
  if (lost > 3) return `<div class="note bad" role="alert"><b>${t("gone")}</b></div>`;
  const up = s.program.link === "ok";
  return `<div class="with-q"><h1>${esc((s.live.other ? s.live.shows : s.name) || t("menu.today"))}</h1>${hint("today")}</div>${faults()}
<div>${check(up ? "ok" : "bad", "JudoShiai", up ? t("done", s) : t("d.off"))}${live()}</div>
<div class="with-q"><h2>${t("today.mats")}</h2>${hint("mats")}</div>${darkSaid === null ? "" : `<div class="note bad" role="alert"><b>${darkSaid}</b></div>`}
${s.mats.length === 0 ? `<p class="m">${t("d.nomats")}</p>` : `<div class="mats">${s.mats.map(mat).join("")}</div>`}`;
}
view.innerHTML = `<div class="in" id="now"></div>`;
function draw() {
  const next = now();
  if (next !== drawn) patch(document.getElementById("now"), (drawn = next));
}
async function look() {
  try {
    s = await (await fetch("/status.json", { signal: AbortSignal.timeout(4000) })).json();
    lost = 0;
  } catch {
    lost++;
  }
  draw();
}
view.addEventListener("click", async (e) => {
  const dark = e.target.closest?.("[data-dark]");
  if (!dark) return;
  darkSaid = await pressDark(dark, sendDark);
  await look();
});
await knowFaults();
await look();
setInterval(() => void look(), 1000);
