// SPDX-License-Identifier: GPL-3.0-or-later
// The menu and every page behind it, on a computer, a tablet and a phone, with 1,500 athletes: pictures
// in e2e/out/menu, nothing wider than the screen, and the menu made small. JudoShiai is a stand-in.
// Usage: PLAYWRIGHT=/folder/with/node_modules/ node e2e/menu.mjs
import { spawn } from "node:child_process";
import fs from "node:fs";
import { createRequire } from "node:module";
import os from "node:os";
import path from "node:path";
import { clockBytes, FakeProgram, labelBytes, LiveTimer, matchBytes } from "../test/listen.help.ts";

const { chromium } = createRequire(process.env.PLAYWRIGHT ?? import.meta.url)(process.env.PLAYWRIGHT ? "@playwright/test" : "playwright");
const root = new URL("..", import.meta.url).pathname;
const out = new URL("./out/menu/", import.meta.url).pathname;
fs.mkdirSync(out, { recursive: true });
const data = fs.mkdtempSync(path.join(os.tmpdir(), "menu-trial-"));
let bad = 0;
const ok = (what, yes, more = "") => {
  if (!yes) bad++;
  console.log(`${yes ? "ok " : "BAD"} ${what} ${more}`);
};
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const FIRST = ["Lina", "Karin", "Eva", "Émile", "Søren", "Jörg", "Aino", "Milo", "Ada", "Oskar"];
const LAST = ["Provnamnsson", "Exempel", "Skiss", "Exemple", "Prøve", "Muster", "Esimerkki", "Demo", "Lillprov", "Modell"];
const CLUBS = ["Testbyns JK", "Provstads JK", "Dojo Påhittet", "Club Fictif", "Musterstadt JC"];
const people = Array.from({ length: 1500 }, (_, i) => ({ first: FIRST[i % 10], last: `${LAST[(i * 7 + Math.floor(i / 10)) % 10]}${i > 99 ? ` ${i}` : ""}`, club: CLUBS[i % 5], born: 1985 + (i % 34) }));
const [program, timer] = [new FakeProgram(people), new LiveTimer()];
program.tables.info = [["item", "value"], ["Competition", "Testbyns Open"], ["Date", "2027-03-20"], ["NumTatamis", "2"]];
timer.hello = [matchBytes(5, "Trial A8", people[0], people[2]), labelBytes(5, 131), labelBytes(5, 132), clockBytes(5, 161)];
const at = "127.0.0.10";
await new Promise((r) => program.server.listen(8088, at, r));
await new Promise((r) => timer.server.listen(2312, at, r));
const STATUS = 4491;
const url = `http://localhost:${STATUS}`;
fs.writeFileSync(path.join(data, "settings.json"), JSON.stringify({ judoshiai: at, password: "", timers: { 1: at } }));
const run = spawn(process.execPath, ["src/followMain.ts", "--data", data, "--status-port", String(STATUS), "--strip-port", "4492", "--cloud", "http://127.0.0.1:4493", "--allow-http"], { cwd: root, stdio: ["ignore", "ignore", "inherit"], env: { ...process.env, HALL_NET: "127.0.0.0/8" } });
const browser = await chromium.launch();
try {
  for (let i = 0; i < 100 && !(await fetch(`${url}/status.json`).then((r) => r.json(), () => null))?.athletes; i++) await sleep(100);
  const PAGES = ["today", "people", "stream", "live", "help", "look"];
  const size = async (locale, width, height, picture) => {
    const context = await browser.newContext({ viewport: { width, height }, locale });
    const p = await context.newPage();
    p.on("pageerror", (e) => ok(`error: ${e.message}`, false));
    for (const id of PAGES) {
      await p.goto(`${url}/${id}`);
      await p.waitForSelector("#menu a");
      await p.waitForFunction(() => document.querySelector("h1") !== null);
      if (id === "people") await p.waitForSelector("tbody tr");
      await sleep(150);
      const wide = await p.evaluate(() => document.documentElement.scrollWidth - innerWidth);
      ok(`${locale} ${width} ${id}`, wide <= 0 && (await p.locator('#menu [aria-current="page"]').count()) === 1, wide > 0 ? `${wide} too wide` : "");
      const cut = await p.evaluate(() => [...document.querySelectorAll("#menu a span")].filter((e) => getComputedStyle(e).position === "static" && e.scrollWidth > e.clientWidth + 1).map((e) => e.textContent).join());
      ok(`${locale} ${width} ${id}: the menu's words are whole`, cut === "", cut);
      if (picture) await p.screenshot({ path: `${out}${id}-${width}.png` });
    }
    if (width > 700) {
      const had = (await p.locator("#menu").boundingBox()).width;
      await p.goto(`${url}/people`);
      await p.waitForSelector("tbody tr");
      await p.click("#menu-size");
      const now = (await p.locator("#menu").boundingBox()).width;
      ok(`${width}: the menu changes size`, Math.abs(now - had) > 100, `${had} to ${now}`);
      if (picture) await p.screenshot({ path: `${out}people-${width}-other-menu.png` });
      await p.goto(`${url}/today`);
      await p.waitForSelector("#menu a");
      ok(`${width}: and stays so on the next page`, Math.abs((await p.locator("#menu").boundingBox()).width - now) < 2);
    }
    if (locale === "sv-SE") {
      await p.goto(`${url}/people`);
      await p.waitForSelector("tbody tr");
      const ms = await p.evaluate(() => {
        const t = performance.now();
        const q = document.getElementById("q");
        q.value = "emile";
        q.dispatchEvent(new Event("input", { bubbles: true }));
        q.value = "";
        q.dispatchEvent(new Event("input", { bubbles: true }));
        void document.body.offsetHeight;
        return Math.round(performance.now() - t);
      });
      ok(`${width}: 1,500 athletes searched and drawn again`, ms < 1500, `${ms} ms`);
    }
    await context.close();
  };
  await Promise.all([size("sv-SE", 1280, 860, true), size("sv-SE", 820, 1180, true), size("sv-SE", 390, 844, true)]);
  await Promise.all(["de-DE", "fr-FR", "es-ES", "en-GB"].map((l) => size(l, 320, 640, false)));
} finally {
  run.kill("SIGKILL");
  await browser.close();
  program.close();
  timer.close();
  fs.rmSync(data, { recursive: true, force: true });
}
console.log(bad === 0 ? "ALL OK" : `${bad} BAD`);
process.exit(bad === 0 ? 0 : 1);
