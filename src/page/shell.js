// SPDX-License-Identifier: GPL-3.0-or-later
/** The menu, the same on every page: at the side, small if the person wants it, and at the bottom on a phone. */
import { t } from "/common.js";
import { guideUrl } from "/hint.js";

const PATHS = {
  today: '<path d="M4 11l8-7 8 7v9h-5v-6H9v6H4z"/>',
  people: '<circle cx="9" cy="8" r="3.5"/><path d="M2.5 20c0-4 3-6 6.5-6s6.5 2 6.5 6M16 5a3.5 3.5 0 010 6.5M18 14.5c2.2.8 3.5 2.7 3.5 5.5"/>',
  stream: '<rect x="2.5" y="6" width="13" height="12" rx="2"/><path d="M15.5 11l6-3.5v9l-6-3.5"/>',
  live: '<rect x="7" y="2.5" width="10" height="19" rx="2"/><path d="M11 18.5h2"/>',
  guide: '<path d="M4 5c3-1 6-1 8 1 2-2 5-2 8-1v13c-3-1-6-1-8 1-2-2-5-2-8-1zM12 6v13"/>',
  help: '<circle cx="12" cy="12" r="9"/><path d="M9.5 9.5a2.5 2.5 0 115 0c0 2-2.5 2-2.5 4M12 16.8v.2"/>',
};
const icon = (body) => `<svg viewBox="0 0 24 24" aria-hidden="true">${body}</svg>`;
const menu = document.getElementById("menu");
const root = document.documentElement;
const at = location.pathname === "/look" ? "stream" : location.pathname.slice(1);
const ids = Object.keys(PATHS).filter((id) => id !== "guide" && (id !== "live" || document.body.hasAttribute("data-cloud")));

let small = null;
try {
  small = localStorage.getItem("menu");
} catch {
  // No storage: as wide as there is room for, each time.
}
// Not chosen yet: a tablet has more use of the room than of the words.
const isSmall = () => (small === null ? innerWidth < 1100 : small === "small");
function draw() {
  const little = isSmall();
  root.classList.toggle("small-menu", little);
  const word = t(little ? "menu.wide" : "menu.small");
  menu.setAttribute("aria-label", t("menu"));
  menu.innerHTML = `<div class="menu-top"><b>${t("bar")}</b><button type="button" id="menu-size" aria-expanded="${!little}" aria-label="${word}" title="${word}">${icon('<rect x="3" y="4" width="18" height="16" rx="2"/><path d="M9 4v16"/>')}</button></div>${ids
    .map((id) => `<a href="/${id}"${id === at ? ' aria-current="page"' : ""}${little ? ` title="${t(`menu.${id}`)}"` : ""}>${icon(PATHS[id])}<span>${t(`menu.${id}`)}</span></a>`).join("")}<a href="${guideUrl()}" id="to-guide" target="_blank" rel="noopener noreferrer" title="${t("menu.guide")}, ${t("hint.tab")}">${icon(PATHS.guide)}<span>${t("menu.guide")}</span><svg class="out" viewBox="0 0 24 24" aria-hidden="true"><path d="M8 16L17 7M10 7h7v7"/></svg></a>`;
  if (location.pathname !== "/look") document.title = `${t(`menu.${at}`)}, CompDesk`;
}
menu.addEventListener("click", (e) => {
  if (e.target.closest?.("#menu-size") === null) return;
  small = isSmall() ? "wide" : "small";
  try {
    localStorage.setItem("menu", small);
  } catch {
    // Holds on this page only.
  }
  draw();
  document.getElementById("menu-size").focus();
});
addEventListener("lang", draw);
addEventListener("resize", () => small === null && root.classList.contains("small-menu") !== isSmall() && draw());
draw();
