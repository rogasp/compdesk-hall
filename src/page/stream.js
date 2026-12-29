// SPDX-License-Identifier: GPL-3.0-or-later
/** What goes into the stream program: one address for each mat, how the strip looks, and the picture: to darken a mat, and when it goes dark by itself. */
import { darkRow, esc, patch, pressDark, sendDark, t } from "/common.js";
import { hint } from "/hint.js";

const view = document.getElementById("view");
let s = null;
let lost = 0;
let drawn = "";
let copied = "";
let said = null;
let darkSaid = null;

view.innerHTML = `<div class="in"><div class="row"><h1 class="grow">${t("menu.stream")}</h1><a class="b" href="/look">${t("look.link")}</a></div><div class="in-now" id="now"></div>
<div class="stack"><label class="tick"><input type="checkbox" id="auto" disabled><span><b>${t("hide.auto")}</b><span class="s m">${t("hide.autop")}</span></span></label><div id="deaf" role="status"></div></div></div>`;

function mat(m, i) {
  const url = `http://${s.strip.addresses[0] ?? "127.0.0.1"}:${s.strip.port}/mat/${m.mat}`;
  return `<section class="card"><h3>${t("mat", m)}</h3><p class="s m">${t(`d.view.${m.view.phase}`)}. ${m.watching === 0 ? t("d.unseen") : t("d.seen", { n: m.watching })}</p>
<div class="address"><code>${esc(url)}</code>${navigator.clipboard === undefined ? "" : `<button type="button" class="b" id="copy-${m.mat}" data-copy="${esc(url)}">${t(copied === url ? "d.copied" : "d.copy")}</button>`}</div>${darkRow(m, i === 0 ? hint("dark") : "")}</section>`;
}
const now = () => (s === null ? `<p>${t(lost > 3 ? "gone" : "wait")}</p>` : lost > 3 ? `<div class="note bad" role="alert"><b>${t("gone")}</b></div>`
  : `<div class="with-q"><p>${t("d.obs")}${s.strip.addresses.length > 1 ? ` ${t("d.more", { list: s.strip.addresses.join(", ") })}` : ""}</p>${hint("obs")}</div>${darkSaid === null ? "" : `<div class="note bad" role="alert"><b>${darkSaid}</b></div>`}${s.mats.length === 0 ? `<p class="m">${t("d.nomats")}</p>` : `<div class="mats">${s.mats.map(mat).join("")}</div>`}`);
function draw() {
  const next = now();
  if (next !== drawn) patch(document.getElementById("now"), (drawn = next));
  if (s === null) return;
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
  if (e.target.id !== "auto") return;
  try {
    said = (await (await fetch("/hide/auto", { method: "POST", body: JSON.stringify({ on: e.target.checked }) })).json()).error;
  } catch {
    said = "lost";
  }
  await look();
});
await look();
setInterval(() => void look(), 1000);
