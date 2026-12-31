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
  dispatchEvent(new Event("lang"));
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

/**
 * One mat's picture in the stream: how it is, and what can be done about it. The button takes away only what
 * was darkened by hand. A hidden person and a dark category are changed where they were chosen.
 */
export function darkRow({ mat, dark }, hint = "") {
  const b = (way, text, main = false) => `<button type="button" class="b${main ? " dark" : ""}" id="dark-${way}-${mat}" data-dark="${way}" data-mat="${mat}">${text}</button>`;
  const chosen = dark.is === "person" || dark.is === "class";
  const why = chosen ? `<b class="s">${t(`dark.is.${dark.is}`, { name: dark.klass ?? "" })}</b><span class="s m">${t(`dark.how.${dark.is}`)} <a href="${dark.is === "person" ? "/people" : "/stream#classes"}">${t(dark.is === "person" ? "menu.people" : "dc.h")}</a></span>` : "";
  // With the category dark nothing else matters.
  const hand = dark.is === "class" ? "" : dark.way === null
    ? `${chosen ? "" : `<div class="with-q"><span class="s m">${t("dark.on")}</span>${hint}</div>`}<div class="row">${b("match", t("dark.match"), !chosen)}${b("until", t("dark.until"))}</div>`
    : `<b class="s">${t(`dark.${chosen ? "too" : "is"}.${dark.way}`)}</b><div class="row">${b("show", t(chosen ? "dark.undo" : "dark.show"), !chosen)}</div>`;
  return `<div class="stack">${why}${hand}</div>`;
}
/** Null = done. */
export async function pressDark(button, send) {
  const said = await send({ mat: Number(button.dataset.mat), way: button.dataset.dark });
  return said === null ? null : t(`dark.e.${said}`);
}
export const sendDark = (x, to = "/dark") =>
  fetch(to, { method: "POST", body: JSON.stringify(x) }).then((r) => r.json()).then((r) => r.error, () => "lost");

/** A question on top of the page. True only when the person says yes; Escape and a press outside are no. */
export function ask(title, body, yes, danger = false) {
  const from = document.activeElement?.id ?? "";
  const box = document.createElement("dialog");
  box.setAttribute("aria-labelledby", "ask-title");
  box.setAttribute("aria-describedby", "ask-text");
  box.innerHTML = `<form method="dialog"><h2 id="ask-title">${title}</h2><p id="ask-text">${body}</p><div class="row"><button class="b" id="ask-no" value="no" autofocus>${t("ask.no")}</button><button class="b ${danger ? "danger" : "p"}" id="ask-yes" value="yes">${yes}</button></div></form>`;
  document.body.append(box);
  box.addEventListener("click", (e) => e.target === box && box.close("no"));
  box.showModal();
  return new Promise((done) =>
    box.addEventListener("close", () => {
      box.remove();
      // The button may have been drawn again meanwhile.
      if (from !== "") document.getElementById(from)?.focus({ preventScroll: true });
      done(box.returnValue === "yes");
    }),
  );
}

/**
 * Makes what stands on the page like `html` and touches only what differs, so that where the person
 * has scrolled to, what is marked and which button is chosen all stay. Not for fields to type in.
 */
export function patch(place, html) {
  const next = document.createElement("template");
  next.innerHTML = html;
  same(place, next.content);
}
function same(had, want) {
  const [old, fresh] = [[...had.childNodes], [...want.childNodes]];
  fresh.forEach((w, i) => {
    const h = old[i];
    if (h === undefined) return void had.append(w);
    if (h.nodeType !== w.nodeType || h.nodeName !== w.nodeName || h.id !== w.id) return void h.replaceWith(w);
    if (w.nodeType === Node.TEXT_NODE) {
      if (h.data !== w.data) h.data = w.data;
      return;
    }
    for (const { name } of [...h.attributes]) if (!w.hasAttribute(name)) h.removeAttribute(name);
    for (const { name, value } of w.attributes) if (h.getAttribute(name) !== value) h.setAttribute(name, value);
    same(h, w);
  });
  for (const h of old.slice(fresh.length)) h.remove();
}
