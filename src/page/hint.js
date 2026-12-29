// SPDX-License-Identifier: GPL-3.0-or-later
/**
 * The help beside the things themselves: a "?" with a few words, and from there a panel with the steps.
 * Both lie outside what the pages draw again each second, and the page beside the panel can be used
 * meanwhile: to darken a mat can be urgent. The panel stays when its fault is gone.
 */
import { esc, fault, lang, t } from "/common.js";

/** The guide on the web is in English and Swedish of our languages. One place for its addresses. */
const GUIDE = "https://competitionapi.com";
export const guideUrl = (page = "", l = lang()) => `${GUIDE}${l === "sv" ? "/sv" : ""}/guide/${page}`;
/** Where each help goes on in the guide. */
const MORE = { today: "", mats: "connect/#mats", dark: "hide-and-darken/#darken", obs: "obs/", people: "hide-and-darken/#hide", check: "trouble/", "JS-1": "trouble/#js-1", "JS-2": "trouble/#firewall", "TIMER-2": "trouble/#firewall", "JS-4": "trouble/#js-4", "TIMER-1": "trouble/#timer-1" };
/** Faults with more to say than their own line does. The others have it all there. */
const FAULT = { "JS-1": ["how.JS-1.1", "how.JS-1.2", "how.JS-1.3", "how.JS-1.4"], "JS-2": ["fw.1", "fw.2", "fw.3"], "TIMER-2": ["fw.1", "fw.2", "how.TIMER-2.3"], "JS-4": ["how.JS-4.1", "how.JS-4.2"], "TIMER-1": ["how.mats.1", "how.mats.2", "how.mats.3", "how.mats.4"] };
const STEPS = { today: 3, mats: 4, dark: 3, obs: 4, people: 3, check: 3 };
/** Said below the steps. */
const BELOW = { dark: ["how.dark.p", "hide.limits"], people: ["hide.limits"], check: [], "JS-1": ["again"], "JS-2": ["again"], "TIMER-2": ["again"], "JS-4": [], "TIMER-1": ["how.mats.p"] };
/** Made-up names, as the strip looks in a match. */
const PICTURE = `<div class="sample" aria-hidden="true"><div class="w"><b>MILO DEMO</b><i>0</i><i>1</i><i>4</i></div><div class="u"><i>4</i><i>1</i><i>0</i><b>JÖRG MUSTER</b></div><span>2:47</span></div>`;

let open = null;
let tip = null;
let panel = null;
let from = "";
const words = () => ({ help: t("menu.help"), settings: t("d.settings"), save: t("save"), look: t("look.link"), match: t("dark.match"), until: t("dark.until"), show: t("dark.show"), add: t("hide.add"), name: t("people.hidden") });

export const hint = (k) => `<button type="button" class="q" id="q-${k}" data-hint="${k}" aria-expanded="${open === k}" aria-label="${t("hint.about", { what: t(`tip.${k}.h`) })}">?</button>`;
/** Nothing when the fault's own line says it all. `at` tells two of the same fault apart. */
export const howTo = (code, at = "") => (Object.hasOwn(FAULT, code) ? `<button type="button" class="how" id="how-${code}${at}" data-how="${code}">${t("hint.fix")}</button>` : "");

function shut(back = false) {
  const had = open;
  tip?.remove();
  open = tip = null;
  if (had === null) return;
  const b = document.getElementById(`q-${had}`);
  b?.setAttribute("aria-expanded", "false");
  if (back) b?.focus({ preventScroll: true });
}
function close() {
  panel?.remove();
  panel = null;
  document.getElementById(from)?.focus({ preventScroll: true });
}
function say(b) {
  const k = b.dataset.hint;
  shut();
  open = k;
  b.setAttribute("aria-expanded", "true");
  tip = document.createElement("div");
  tip.id = "tip";
  tip.tabIndex = -1;
  tip.setAttribute("role", "dialog");
  tip.setAttribute("aria-labelledby", "tip-h");
  tip.innerHTML = `<b id="tip-h">${t(`tip.${k}.h`)}</b><span>${t(`tip.${k}.p`)}</span><button type="button" data-how="${k}">${t("hint.more")}</button>`;
  document.body.append(tip);
  // Below the "?", or above it when there is no room. Never outside the screen, nor under the phone's menu.
  const r = b.getBoundingClientRect();
  const menu = document.getElementById("menu").getBoundingClientRect();
  const floor = menu.top > 0 ? menu.top : innerHeight;
  const up = r.bottom + 10 + tip.offsetHeight > floor && r.top - 10 - tip.offsetHeight > 0;
  tip.style.left = `${Math.max(12, Math.min(r.left - 20, document.documentElement.clientWidth - tip.offsetWidth - 12)) + scrollX}px`;
  tip.style.top = `${(up ? r.top - 10 - tip.offsetHeight : r.bottom + 10) + scrollY}px`;
  tip.focus({ preventScroll: true });
}
function show(k, by) {
  from = by;
  shut();
  panel?.remove();
  const x = words();
  const steps = FAULT[k] ?? Array.from({ length: STEPS[k] }, (_, i) => `how.${k}.${i + 1}`);
  panel = document.createElement("aside");
  panel.id = "how-panel";
  panel.setAttribute("aria-labelledby", "how-h");
  panel.innerHTML = `<div class="how-top"><h2 id="how-h">${FAULT[k] ? esc(fault(k)[0]) : t(`how.${k}.h`)}</h2><button type="button" id="how-x" aria-label="${t("hint.close")}"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 5l14 14M19 5L5 19"/></svg></button></div>
<ol>${steps.map((s) => `<li>${t(s, x)}</li>`).join("")}</ol>${k === "obs" ? PICTURE : ""}${(BELOW[k] ?? [`how.${k}.p`]).map((p) => `<p>${t(p, x)}</p>`).join("")}
<div class="how-web"><a class="b" href="${guideUrl(MORE[k])}" target="_blank" rel="noopener noreferrer">${t("hint.web")}</a><p class="s m">${t("hint.webp")}</p></div>`;
  document.body.append(panel);
  document.getElementById("how-x").focus({ preventScroll: true });
}
document.addEventListener("click", (e) => {
  const b = e.target.closest?.("button");
  if (b?.dataset.hint !== undefined) return open === b.dataset.hint ? shut() : say(b);
  if (b?.dataset.how !== undefined) return show(b.dataset.how, tip?.contains(b) ? `q-${open}` : b.id);
  if (b?.id === "how-x") return close();
  if (tip !== null && !tip.contains(e.target)) shut();
});
document.addEventListener("keydown", (e) => {
  // A question on top of the page has its own Escape.
  if (e.key !== "Escape" || document.querySelector("dialog[open]") !== null) return;
  if (tip !== null) shut(true);
  else if (panel !== null) close();
});
