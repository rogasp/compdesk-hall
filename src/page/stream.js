// SPDX-License-Identifier: GPL-3.0-or-later
/** What goes into the stream program: one address for each mat, how the strip looks, and the picture: to darken a mat, and when it goes dark by itself: for a hidden person and for whole categories. */
import { ask, darkRow, esc, fault, knowFaults, patch, pressDark, sendDark, t } from "/common.js";
import { hint } from "/hint.js";

const view = document.getElementById("view");
let s = null;
let lost = 0;
let drawn = "";
let copied = "";
let said = null;
let darkSaid = null;
let classSaid = null;
let flagsSaid = null;
/** The groups whose categories are shown one by one. */
const opened = new Set();

view.innerHTML = `<div class="in"><div class="row"><h1 class="grow">${t("menu.stream")}</h1><a class="b" href="/look">${t("look.link")}</a></div><div class="in-now" id="now"></div>
<div class="stack"><label class="field"><span>${t("flags.h")}</span><select class="t" id="flags" disabled>${["auto", "always", "never"].map((x) => `<option value="${x}">${t(`flags.${x}`)}</option>`).join("")}</select></label><div id="flags-said" role="status"></div></div>
<div class="stack"><label class="tick"><input type="checkbox" id="auto" disabled><span><b>${t("hide.auto")}</b><span class="s m">${t("hide.autop")}</span></span></label><div id="deaf" role="status"></div></div>
<section class="stack" id="classes" aria-labelledby="classes-h"></section></div>`;

function mat(m, i) {
  const url = `http://${s.strip.addresses[0] ?? "127.0.0.1"}:${s.strip.port}/mat/${m.mat}`;
  return `<section class="card"><h3>${t("mat", m)}</h3><p class="s m">${t(`d.view.${m.view.phase}`)}. ${m.watching === 0 ? t("d.unseen") : t("d.seen", { n: m.watching })}</p>
<div class="address"><code>${esc(url)}</code>${navigator.clipboard === undefined ? "" : `<button type="button" class="b" id="copy-${m.mat}" data-copy="${esc(url)}">${t(copied === url ? "d.copied" : "d.copy")}</button>`}</div>${darkRow(m, i === 0 ? hint("dark") : "")}</section>`;
}
const now = () => (s === null ? `<p>${t(lost > 3 ? "gone" : "wait")}</p>` : lost > 3 ? `<div class="note bad" role="alert"><b>${t("gone")}</b></div>`
  : `<div class="with-q"><p>${t("d.obs")}${s.strip.addresses.length > 1 ? ` ${t("d.more", { list: s.strip.addresses.join(", ") })}` : ""}</p>${hint("obs")}</div>${darkSaid === null ? "" : `<div class="note bad" role="alert"><b>${darkSaid}</b></div>`}${s.mats.length === 0 ? `<p class="m">${t("d.nomats")}</p>` : `<div class="mats">${s.mats.map(mat).join("")}</div>`}`);
function group(g, i) {
  const dark = g.classes.filter((c) => c.on).length;
  const n = g.classes.length;
  const how = n === 0 ? t("dc.later") : g.on ? t("dc.all", { n }) : dark === 0 ? t("dc.shown") : t("dc.some", { x: dark, n });
  const some = dark > 0 && !g.on;
  const open = n > 0 && (some || opened.has(g.group));
  const name = esc(g.group);
  return `<div class="group"><div class="row"><label class="tick grow"><input type="checkbox" id="g-${i}" data-group="${name}" data-is="${g.on ? "on" : some ? "some" : "off"}"><b>${name}</b></label><span class="s m">${how}</span>
${n === 0 || some ? "" : `<button type="button" class="b" id="open-${i}" data-open="${name}" aria-expanded="${open}" aria-label="${t("dc.pickof", { name: g.group })}">${t("dc.pick")}</button>`}</div>
${open ? `<div class="ones" role="group" aria-label="${name}">${g.classes.map((c, j) => `<label class="tick"><input type="checkbox" id="c-${i}-${j}" data-class="${esc(c.name)}" data-is="${c.on ? "on" : "off"}"><span>${esc(c.name)}</span></label>`).join("")}</div>` : ""}</div>`;
}
function classes() {
  const { broken, groups } = s.darkClasses;
  const deaf = s.hiding.deaf;
  const chosen = groups.some((g) => g.on || g.classes.some((c) => c.on));
  return `<h2 id="classes-h">${t("dc.h")}</h2><p>${t("dc.p")}</p>
${classSaid === null ? "" : `<div class="note bad" role="alert"><b>${t(`hide.e.${classSaid}`)}</b></div>`}
${broken ? `<div class="note bad"><b>${esc(fault("HIDE-2")[0])}</b><div><button type="button" class="b" id="anew">${t("dc.anew")}</button></div></div>` : groups.length === 0 ? `<p class="m">${t("dc.empty")}</p>` : `<div class="groups">${groups.map(group).join("")}</div>`}
${chosen && deaf.length > 0 ? `<div class="note warn"><b>${t("hide.deaf", { mats: deaf.map((mat) => t("mat", { mat })).join(", ") })}</b></div>` : ""}<p class="s m">${t("dc.limits")}</p>`;
}
function drawClasses() {
  const place = document.getElementById("classes");
  patch(place, classes());
  // What the program holds, not what was pressed.
  for (const x of place.querySelectorAll("[data-is]")) {
    x.checked = x.dataset.is === "on";
    x.indeterminate = x.dataset.is === "some";
  }
}
/** Null = done. */
const tell = (to, x) => fetch(to, { method: "POST", body: JSON.stringify(x) }).then((r) => r.json()).then((r) => r.error, () => "lost");
function draw() {
  const next = now();
  if (next !== drawn) patch(document.getElementById("now"), (drawn = next));
  if (s === null) return;
  drawClasses();
  const flags = document.getElementById("flags");
  flags.disabled = false;
  if (document.activeElement !== flags) flags.value = s.strip.flags;
  patch(document.getElementById("flags-said"), flagsSaid === null ? "" : `<div class="note bad"><b>${t(`hide.e.${flagsSaid}`)}</b></div>`);
  const { auto, count, deaf } = s.hiding;
  const box = document.getElementById("auto");
  box.disabled = false;
  box.checked = auto;
  patch(document.getElementById("deaf"), said !== null ? `<div class="note bad"><b>${t(`hide.e.${said}`)}</b></div>` : auto && count > 0 && deaf.length > 0 ? `<div class="note warn"><b>${t("hide.deaf", { mats: deaf.map((mat) => t("mat", { mat })).join(", ") })}</b></div>` : "");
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
  if (dark) {
    darkSaid = await pressDark(dark, sendDark);
    return look();
  }
  const open = e.target.closest?.("[data-open]")?.dataset.open;
  if (open !== undefined) {
    if (!opened.delete(open)) opened.add(open);
    return drawClasses();
  }
  if (e.target.id === "anew") {
    if (!(await ask(t("dc.anew"), t("dc.anewp"), t("dc.anew"), true))) return;
    classSaid = await tell("/dark/anew", {});
    return look();
  }
  const url = e.target.closest?.("[data-copy]")?.dataset.copy;
  if (url === undefined) return;
  try {
    await navigator.clipboard.writeText(url);
  } catch {
    return;
  }
  copied = url;
  draw();
  setTimeout(() => {
    copied = "";
    draw();
  }, 2000);
});
view.addEventListener("change", async (e) => {
  const { group: g, class: name } = e.target.dataset;
  if (g !== undefined || name !== undefined) {
    // Stays open when the last one in it is taken away.
    if (name !== undefined) for (const x of s.darkClasses.groups) if (x.classes.some((c) => c.name === name)) opened.add(x.group);
    classSaid = await tell("/dark/classes", { ...(g === undefined ? { name } : { group: g }), on: e.target.checked });
    return look();
  }
  if (e.target.id === "flags") {
    flagsSaid = await tell("/flags", { show: e.target.value });
    return look();
  }
  if (e.target.id !== "auto") return;
  try {
    said = (await (await fetch("/hide/auto", { method: "POST", body: JSON.stringify({ on: e.target.checked }) })).json()).error;
  } catch {
    said = "lost";
  }
  await look();
});
await knowFaults();
await look();
// It is drawn after the page has come, so the browser has not found it.
if (location.hash === "#classes") document.getElementById("classes").scrollIntoView();
setInterval(() => void look(), 1000);
