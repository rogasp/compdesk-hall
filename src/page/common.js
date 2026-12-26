// SPDX-License-Identifier: GPL-3.0-or-later
/** What the guide and the technical page have in common: the language, the words, and a line with an icon. */
import { LANGS, T, FAULTS } from "/guideTexts.js";

let now = "en";
let faultsEn = {};
try {
  now = localStorage.getItem("lang") ?? navigator.language.slice(0, 2);
} catch {
  // No storage: the language is asked for each time.
}
if (!LANGS.some(([l]) => l === now)) now = "en";
document.documentElement.lang = now;
export const lang = () => now;
export function setLang(l) {
  now = l;
  document.documentElement.lang = l;
  try {
    localStorage.setItem("lang", l);
  } catch {
    // Asked for again the next time.
  }
}
/** The faults' English words are the program's own. */
export const knowFaults = () => fetch("/faults.json").then((r) => r.json()).then((x) => void (faultsEn = x), () => {});
export const esc = (x) => String(x).replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
/** A text, with what stands in {braces} filled in and made safe. */
export const t = (key, x = {}) => (T[now][key] ?? T.en[key] ?? key).replace(/\{(\w+)\}/g, (_, k) => esc(x[k] ?? ""));
export const fault = (code) => FAULTS[now]?.[code] ?? faultsEn[code] ?? [code, ""];
export const ICON = {
  ok: () => `<svg viewBox="0 0 24 24" role="img" aria-label="${t("i.ok")}"><path d="M4 13l5 5L20 6"/></svg>`,
  bad: () => `<svg viewBox="0 0 24 24" role="img" aria-label="${t("i.bad")}"><path d="M12 4v10M12 18v3"/></svg>`,
  wait: () => `<svg viewBox="0 0 24 24" role="img" aria-label="${t("i.wait")}"><path d="M5 12h14"/></svg>`,
  spin: () => `<div class="spin" role="img" aria-label="${t("i.spin")}"></div>`,
};
export const check = (icon, title, right = "", under = "") => `<div class="check is-${icon}">${ICON[icon]()}<b>${title}</b><span class="s m right">${right}</span>${under === "" ? "" : `<span class="s m under">${under}</span>`}</div>`;
