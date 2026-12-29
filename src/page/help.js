// SPDX-License-Identifier: GPL-3.0-or-later
/**
 * When something is wrong: a check of the whole hall, the error report, the addresses of each part and
 * the settings. The connections are drawn again as things change; the forms are not, so that nothing
 * typed is lost.
 */
import { check, esc, fault, knowFaults, lang, patch, setLang, t } from "/common.js";
import { hint, howTo } from "/hint.js";
import { LANGS } from "/guideTexts.js";

const view = document.getElementById("view");
const at = (ms) => new Intl.DateTimeFormat(lang(), { hour: "2-digit", minute: "2-digit", second: "2-digit" }).format(ms);
const big = (x) => x.charAt(0).toUpperCase() + x.slice(1);
const join = (...xs) => xs.filter(Boolean).join(". ");
let s = null;
let lost = 0;
let drawn = "";

function parts() {
  const { program: p, cloud: c } = s;
  const up = p.link === "ok";
  const shiai = check(up ? "ok" : "bad", "JudoShiai", p.heard === 0 ? t("d.off") : big(t("d.heard", { at: at(p.heard) })), join(up ? [esc(p.address ?? ""), p.version === null ? "" : t("d.version", { v: p.version })].filter(Boolean).join(", ") : "", up ? t("d.counts", s) : "", up ? t("done", s) : ""));
  const icon = c === null ? "" : c.state === "online" ? "ok" : c.state === "starting" || c.state === "not-paired" ? "wait" : "bad";
  return `<div>${shiai}${c === null ? "" : check(icon, "CompDesk", c.sent === 0 ? "" : t("updated", { at: at(c.sent) }), t(`d.cloud.${c.state}`))}${s.mats.map(timer).join("")}</div>`;
}
function timer(m) {
  const wrong = s.faults.find((f) => f.mat === m.mat);
  const about = m.address === null ? "" : [esc(m.address), m.version === null ? "" : t("d.version", { v: m.version }), m.heard === 0 ? "" : t("d.heard", { at: at(m.heard) })].filter(Boolean).join(", ");
  return check(m.link !== "up" ? "wait" : wrong ? "bad" : "ok", `${t("mat", m)}: JudoTimer`, m.address === null ? t("mat.no") : "", join(about, wrong === undefined ? "" : esc(fault(wrong.code)[0])));
}
const now = () => (s === null ? `<p>${t(lost > 3 ? "gone" : "wait")}</p>` : lost > 3 ? `<div class="note bad" role="alert"><b>${t("gone")}</b></div>` : `<h2>${t("d.parts")}</h2>${parts()}`);

const input = (name, label, more, help = "") => `<label class="field"><span>${label}</span><input class="t" name="${name}" autocomplete="off" ${more}>${help === "" ? "" : `<span class="s m">${help}</span>`}</label>`;
const answer = (id) => `<div id="${id}" role="status"></div>`;
function frame() {
  const { settings: x } = s;
  const open = s.faults.some((f) => f.code === "JS-1" || f.code === "JS-4") ? " open" : "";
  view.innerHTML = `<div class="in"><div class="stack"><h1>${t("menu.help")}</h1><p>${t("d.intro")}</p></div>
<div class="helps"><form id="check" class="card"><div class="with-q"><h3>${t("d.check")}</h3>${hint("check")}</div><p class="s m">${t("d.checkp")}</p><div><button class="b">${t("d.checkb")}</button></div></form>
<form id="report" class="card"><h3>${t("d.report")}</h3><p class="s m">${t("d.reportp")}</p><div><button class="b">${t("d.reportb")}</button></div></form></div>
${answer("help-said")}
<div class="in-now" id="now"></div>
<form id="pair" class="stack" hidden><h2>${t("d.pair")}</h2><p class="s m">${t("d.pairp")}</p>${input("code", t("d.paircode"), 'required maxlength="20"')}<div><button class="b p">${t("d.pairb")}</button></div>${answer("pair-said")}</form>
<label class="field"><span>${t("lang")}</span><select class="t" id="lang">${LANGS.map(([l, n]) => `<option value="${l}"${l === lang() ? " selected" : ""}>${n}</option>`).join("")}</select></label>
<details${open}><summary><h2>${t("d.settings")}</h2><span class="s m">${t("d.settingsp")}</span></summary>
<form id="settings" class="stack">${input("password", t("pw.l"), `type="password" maxlength="100" placeholder="${t(x.hasPassword ? "d.saved" : "d.none")}"`)}
<label class="tick"><input type="checkbox" name="clear"><span>${t("d.nopw")}</span></label>
${input("judoshiai", t("d.address"), `maxlength="15" value="${esc(x.judoshiai)}" placeholder="${t("d.byitself")}"`)}
${input("timers", t("d.timers"), `maxlength="400" value="${esc(Object.entries(x.timers).map(([m, a]) => `${m}=${a}`).join(", "))}" placeholder="${t("d.byitself")}"`, t("d.timersp"))}
<div><button class="b p">${t("save")}</button></div>${answer("settings-said")}</form></details></div>`;
}
function draw() {
  if (s !== null && document.getElementById("now") === null) frame();
  const place = document.getElementById("now");
  if (place === null) return void (view.innerHTML = `<div class="in">${now()}</div>`);
  // Without a pairing, or when it has ended, it is made here. The guide does it by itself.
  document.getElementById("pair").hidden = !(s.cloud !== null && (s.cloud.state === "not-paired" || s.cloud.state === "ended"));
  const next = now();
  if (next !== drawn) patch(place, (drawn = next));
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
const NAMES = { net: "d.s.net", timers: "d.s.timers", disk: "d.s.disk", internet: "d.s.internet" };
const ICONS = { ok: "ok", fault: "bad", "not-tested": "wait", "not-used": "wait" };
/** Each step of the check, as in the guide's own test. */
const steps = (all) => `<section class="card"><h3>${t("d.result")}</h3><div>${all.map((x) => check(ICONS[x.state], x.id === "mat" ? `${t("mat", x)}: JudoTimer` : x.id === "program" ? "JudoShiai" : x.id === "cloud" ? "CompDesk" : t(NAMES[x.id]), t(`d.s.${x.state}`), x.code === undefined ? "" : `${esc(fault(x.code).join(" "))} ${howTo(x.code, `-${x.mat ?? 0}`)}`)).join("")}</div></section>`;
const said = (kind, text) => `<div class="note ${kind}"><b>${text}</b></div>`;

view.addEventListener("submit", async (e) => {
  e.preventDefault();
  const form = e.target;
  const place = document.getElementById(form.id === "check" || form.id === "report" ? "help-said" : `${form.id}-said`);
  const press = form.querySelector("button");
  press.disabled = true;
  place.innerHTML = form.id === "check" ? check("spin", t("d.checking")) : "";
  try {
    const res = await fetch(`/${form.id}`, { method: "POST", headers: { accept: "application/json" }, body: new URLSearchParams(new FormData(form)) });
    if (!res.ok) throw new Error(String(res.status));
    const x = await res.json();
    if (x.said !== null) place.innerHTML = said("bad", t(`e.${x.said}`));
    else if (form.id === "check") place.innerHTML = steps(x.steps);
    else if (form.id === "report") place.innerHTML = `<div class="note ok"><b>${t("d.reported")}</b><code>${esc(x.file)}</code></div>`;
    else place.innerHTML = said("ok", t(form.id === "pair" ? "d.paired" : "d.savedok"));
    if (x.said === null && form.id === "settings") form.elements.password.value = "";
  } catch {
    place.innerHTML = said("bad", t("e.no-program"));
  }
  press.disabled = false;
  await look();
});
view.addEventListener("change", (e) => {
  if (e.target.id !== "lang") return;
  setLang(e.target.value);
  // The forms are not drawn again by themselves.
  location.reload();
});
await knowFaults();
await look();
setInterval(() => void look(), 1000);
