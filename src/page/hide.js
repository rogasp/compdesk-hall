// SPDX-License-Identifier: GPL-3.0-or-later
/** Whom the organiser hides. The names on this page never leave this computer. */
import { ask, esc, fault, knowFaults, patch, t } from "/common.js";

const view = document.getElementById("view");
let d = null;
let lost = 0;
let said = null;
let drawn = "";
const full = (p) => esc(`${p.first} ${p.last}`.trim());
const under = (p) => esc([p.club, p.category].filter(Boolean).join(", "));
const person = (p, button) => `<div class="who-row"><div class="grow"><b>${full(p)}</b><span class="s m">${under(p)}</span></div>${button}</div>`;
const word = () => document.getElementById("q")?.value ?? "";

view.innerHTML = `<div class="bar"><span>${t("bar")}</span><a href="/">${t("back")}</a></div><div class="in"><div class="stack"><h1>${t("hide.link")}</h1><p>${t("hide.p")}</p></div>
<div id="said" role="status"></div>
<div class="stack"><label class="field"><span>${t("hide.find")}</span><input class="t" id="q" type="search" autocomplete="off" maxlength="80"></label><div id="found" class="people"></div></div>
<div class="stack"><h2>${t("hide.people")}</h2><div id="people" class="people"></div></div>
<label class="tick"><input type="checkbox" id="auto" disabled><span><b>${t("hide.auto")}</b><span class="s m">${t("hide.autop")}</span></span></label>
<div id="deaf"></div><p class="s m">${t("hide.limits")}</p></div>`;

function draw() {
  const [note, found, people, deaf] = ["said", "found", "people", "deaf"].map((id) => document.getElementById(id));
  const bad = (x) => `<div class="note bad" role="alert"><b>${x}</b></div>`;
  if (d === null || lost > 3) return patch(note, `<div class="note bad"><b>${t(d === null && lost <= 3 ? "wait" : "gone")}</b></div>`);
  const q = word().trim();
  const next = {
    note: [said === null ? "" : bad(t(`hide.e.${said}`)), d.told || d.people.length === 0 ? "" : `<div class="note offline"><b>${t("hide.untold")}</b></div>`,
      d.broken ? `<div class="note bad"><b>${esc(fault("HIDE-1")[0])}</b><div><button type="button" class="b" id="anew">${t("hide.anew")}</button></div></div>` : ""].join(""),
    found: q.length < 2 ? "" : d.athletes === 0 ? `<p class="m">${t("hide.empty")}</p>` : d.found.length === 0 ? `<p class="m">${t(d.people.some((p) => `${p.first} ${p.last} ${p.first}`.toLowerCase().includes(q.toLowerCase())) ? "hide.already" : "hide.nohit")}</p>`
      : d.found.map((p) => person(p, `<button type="button" class="b" id="add-${p.index}" data-add="${p.index}">${t("hide.add")}</button>`)).join("") + (d.more ? `<p class="s m">${t("hide.more")}</p>` : ""),
    people: d.people.length === 0 ? `<p class="m">${t("hide.none")}</p>` : d.people.map((p) => person(p, `<button type="button" class="b" id="show-${p.id}" data-show="${p.id}">${t("hide.show")}</button>`)).join(""),
    deaf: d.auto && d.people.length > 0 && d.deaf.length > 0 ? `<div class="note warn"><b>${t("hide.deaf", { mats: d.deaf.map((mat) => t("mat", { mat })).join(", ") })}</b></div>` : "",
  };
  const auto = document.getElementById("auto");
  auto.disabled = false;
  auto.checked = d.auto;
  const all = JSON.stringify(next);
  if (all === drawn) return;
  drawn = all;
  patch(note, next.note);
  patch(found, next.found);
  patch(people, next.people);
  patch(deaf, next.deaf);
}
let asked = 0;
async function look() {
  const n = ++asked;
  try {
    const got = await (await fetch(`/hide.json?q=${encodeURIComponent(word())}`, { signal: AbortSignal.timeout(4000) })).json();
    // An answer to what was typed before must not take the place of a newer one.
    if (n !== asked) return;
    d = got;
    lost = 0;
  } catch {
    lost++;
  }
  draw();
}
async function act(what, x = {}) {
  try {
    said = (await (await fetch(`/hide/${what}`, { method: "POST", body: JSON.stringify(x) })).json()).error;
  } catch {
    said = "lost";
  }
  await look();
}
view.addEventListener("click", async (e) => {
  const b = e.target.closest?.("button");
  if (!b || d === null) return;
  if (b.id === "anew") return void ((await ask(t("hide.anew"), t("hide.anewp"), t("hide.anew"), true)) && act("anew"));
  if (b.dataset.add !== undefined) {
    const p = d.found.find((x) => String(x.index) === b.dataset.add);
    if (p !== undefined) {
      document.getElementById("q").value = "";
      await act("add", { index: p.index, last: p.last, first: p.first });
    }
  }
  if (b.dataset.show !== undefined) {
    const p = d.people.find((x) => String(x.id) === b.dataset.show);
    if (p !== undefined && (await ask(t("hide.sure", { name: `${p.first} ${p.last}`.trim() }), t("hide.surep"), t("hide.show"), true))) await act("show", { id: p.id, last: p.last, first: p.first });
  }
});
view.addEventListener("input", (e) => e.target.id === "q" && void look());
view.addEventListener("change", (e) => e.target.id === "auto" && void act("auto", { on: e.target.checked }));
void knowFaults();
await look();
setInterval(() => void look(), 1000);
