// SPDX-License-Identifier: GPL-3.0-or-later
/** Everyone in the competition, how each is shown to others, and whom the organiser hides. The list itself is only on this computer; a hidden name is not sent to the cloud. */
import { ask, esc, fault, knowFaults, lang, patch, t } from "/common.js";
import { hint } from "/hint.js";

const view = document.getElementById("view");
const COLUMNS = ["first", "last", "club", "country", "born", "category"];
const PICK = ["club", "country", "born", "category"];
let d = null;
let rows = [];
let kept = [];
let version = "";
let lost = 0;
let said = null;
let sort = { by: "last", up: true };
const order = new Intl.Collator(lang(), { numeric: true, sensitivity: "base" });
/** Found without its accents too: Emile finds Émile. */
const flat = (x) => String(x).normalize("NFD").replace(/\p{M}/gu, "").toLowerCase();
const $ = (id) => document.getElementById(id);
const value = (p, k) => (k === "born" ? (p.born < 1900 ? "" : String(p.born)) : p[k].trim());

view.innerHTML = `<div class="in"><div class="row"><div class="with-q grow"><h1>${t("menu.people")}</h1>${hint("people")}</div><span class="m" id="count" role="status"></span></div><p>${t("hide.p")}</p>
<div id="said" class="in-now" role="status"></div>
<div class="filters"><label class="field wide"><span>${t("people.find")}</span><input class="t" id="q" type="search" autocomplete="off" maxlength="80"></label>${PICK.map((k) => `<label class="field"><span>${t(`people.${k}`)}</span><select class="t" id="pick-${k}"><option value="">${t("people.all")}</option></select></label>`).join("")}</div>
<div class="row"><label class="tick grow"><input type="checkbox" id="only"><span>${t("people.only")}</span></label><button type="button" class="b" id="clear" hidden>${t("people.clear")}</button></div>
<label class="field sorting"><span>${t("people.sort")}</span><select class="t" id="sort">${COLUMNS.map((k) => `<option value="${k}"${k === sort.by ? " selected" : ""}>${t(`people.${k}`)}</option>`).join("")}</select></label>
<div id="list"></div><p class="s m">${t("hide.limits")}</p></div>`;

/** What is there to choose from. What has been chosen stays, as long as someone has it. */
function options() {
  for (const k of PICK) {
    const box = $(`pick-${k}`);
    const had = box.value;
    const all = [...new Set(rows.map((p) => value(p, k)))].filter(Boolean).sort(order.compare);
    box.innerHTML = `<option value="">${t("people.all")}</option>${all.map((x) => `<option value="${esc(x)}">${esc(x)}</option>`).join("")}`;
    box.value = all.includes(had) ? had : "";
  }
}
function chosen() {
  const words = flat($("q").value).split(/\s+/).filter(Boolean);
  const picks = PICK.map((k) => [k, $(`pick-${k}`).value]).filter(([, x]) => x !== "");
  const only = $("only").checked;
  $("clear").hidden = words.length === 0 && picks.length === 0 && !only;
  return rows
    .filter((p) => (!only || p.id !== null) && picks.every(([k, x]) => value(p, k) === x) && words.every((w) => p.text.includes(w)))
    .sort((a, b) => {
      const [x, y] = [value(a, sort.by), value(b, sort.by)];
      // Those who have none come last, whichever way it is sorted.
      if ((x === "") !== (y === "")) return x === "" ? 1 : -1;
      return (sort.up ? 1 : -1) * order.compare(x, y) || order.compare(a.last, b.last) || order.compare(a.first, b.first);
    });
}
function row(p) {
  const as = p.as === null ? t("people.hidden") : p.as === "" ? t("kids.athlete") : esc(p.as);
  const name = esc(`${p.first} ${p.last}`.trim());
  const button = p.id !== null ? `<button type="button" class="b" id="show-${p.id}-${p.index ?? "x"}" data-show="${p.id}" aria-label="${t("hide.show")}: ${name}">${t("hide.show")}</button>`
    : `<button type="button" class="b" id="add-${p.index}" data-add="${p.index}" aria-label="${t("hide.add")}: ${name}">${t("hide.add")}</button>`;
  return `<tr${p.id === null ? "" : ' class="is-hidden"'}>${COLUMNS.map((k) => `<td data-l="${t(`people.${k}`)}">${k === "country" && p.flag ? `<span class="with-flag"><img class="flag" src="/flag/${p.flag}.svg" alt="">${esc(value(p, k))}</span>` : esc(value(p, k)) || "–"}</td>`).join("")}<td data-l="${t("people.as")}"><b>${as}</b></td><td class="do">${button}</td></tr>`;
}
function table() {
  if (d === null) return;
  const all = chosen();
  $("count").textContent = t("people.count", { n: all.length, all: rows.length, hidden: kept.length });
  const head = COLUMNS.map((k) => `<th scope="col" aria-sort="${sort.by === k ? (sort.up ? "ascending" : "descending") : "none"}"><button type="button" id="by-${k}" data-by="${k}">${t(`people.${k}`)}<span aria-hidden="true">${sort.by === k ? (sort.up ? " ▲" : " ▼") : ""}</span></button></th>`).join("");
  patch($("list"), rows.length === 0 ? `<p class="m">${t("hide.empty")}</p>` : all.length === 0 ? `<p class="m">${t("people.none")}</p>`
    : `<table class="people"><thead><tr>${head}<th scope="col">${t("people.as")}</th><th></th></tr></thead><tbody>${all.map(row).join("")}</tbody></table>`);
}
function notes() {
  const bad = (x) => `<div class="note bad" role="alert"><b>${x}</b></div>`;
  patch($("said"), d === null || lost > 3 ? bad(t(d === null && lost <= 3 ? "wait" : "gone")) : [
    said === null ? "" : bad(t(`hide.e.${said}`)),
    d.told || kept.length === 0 ? "" : `<div class="note offline"><b>${t("hide.untold")}</b></div>`,
    d.broken ? `<div class="note bad"><b>${esc(fault("HIDE-1")[0])}</b><div><button type="button" class="b" id="anew">${t("hide.anew")}</button></div></div>` : "",
    d.athletes === 0 && rows.length > 0 ? `<div class="note"><b>${t("hide.empty")}</b></div>` : "",
  ].join(""));
}
async function look() {
  try {
    d = await (await fetch(`/people.json?had=${version}`, { signal: AbortSignal.timeout(4000) })).json();
    lost = 0;
    if (d.rows !== undefined) {
      ({ version, kept } = d);
      rows = d.rows.map((p) => ({ ...p, text: flat([p.first, p.last, ...PICK.map((k) => value(p, k))].join(" ")) }));
      options();
      table();
    }
  } catch {
    lost++;
  }
  notes();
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
  if (b.id === "clear") {
    $("q").value = "";
    $("only").checked = false;
    for (const k of PICK) $(`pick-${k}`).value = "";
    $("q").focus();
    return table();
  }
  if (b.dataset.by !== undefined) {
    sort = { by: b.dataset.by, up: sort.by === b.dataset.by ? !sort.up : true };
    $("sort").value = sort.by;
    return table();
  }
  if (b.dataset.add !== undefined) {
    const p = rows.find((x) => String(x.index) === b.dataset.add);
    if (p !== undefined) await act("add", { index: p.index, last: p.last, first: p.first });
  }
  if (b.dataset.show !== undefined) {
    // As it was written when the person was hidden: that is what the list has.
    const p = kept[Number(b.dataset.show)];
    if (p !== undefined && (await ask(t("hide.sure", { name: `${p.first} ${p.last}`.trim() }), t("hide.surep"), t("hide.show"), true))) await act("show", { id: Number(b.dataset.show), last: p.last, first: p.first });
  }
});
view.addEventListener("input", (e) => {
  if (e.target.id === "sort") sort = { by: e.target.value, up: true };
  table();
});
void knowFaults();
await look();
setInterval(() => void look(), 1000);
