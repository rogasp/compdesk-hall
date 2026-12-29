// SPDX-License-Identifier: GPL-3.0-or-later
// The help in the program: each "?", the panel beside the page, and that both stay while the page is
// drawn again. Pictures in e2e/out/hint, also those the guide on the web uses. JudoShiai is a stand-in.
// Usage: PLAYWRIGHT=/folder/with/node_modules/ node e2e/hint.mjs
import { spawn } from "node:child_process";
import fs from "node:fs";
import { createRequire } from "node:module";
import os from "node:os";
import path from "node:path";
import { clockBytes, FakeProgram, labelBytes, LiveTimer, matchBytes } from "../test/listen.help.ts";

const { chromium } = createRequire(process.env.PLAYWRIGHT ?? import.meta.url)(process.env.PLAYWRIGHT ? "@playwright/test" : "playwright");
const root = new URL("..", import.meta.url).pathname;
const out = new URL("./out/hint/", import.meta.url).pathname;
fs.mkdirSync(out, { recursive: true });
const data = fs.mkdtempSync(path.join(os.tmpdir(), "hint-trial-"));
let bad = 0;
const ok = (what, yes, more = "") => {
  if (!yes) bad++;
  console.log(`${yes ? "ok " : "BAD"} ${what} ${more}`);
};
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const FIRST = ["Lina", "Karin", "Eva", "Émile", "Søren", "Jörg", "Aino", "Milo", "Ada", "Oskar"];
const LAST = ["Provnamnsson", "Exempel", "Skiss", "Exemple", "Prøve", "Muster", "Esimerkki", "Demo", "Lillprov", "Modell"];
const CLUBS = ["Testbyns JK", "Provstads JK", "Dojo Påhittet", "Club Fictif", "Musterstadt JC"];
const people = Array.from({ length: 120 }, (_, i) => ({ first: FIRST[i % 10], last: `${LAST[(i * 7 + Math.floor(i / 10)) % 10]}${i > 99 ? ` ${i}` : ""}`, club: CLUBS[i % 5], born: 1985 + (i % 34) }));
const [program, timer, second] = [new FakeProgram(people), new LiveTimer(), new LiveTimer()];
program.tables.info = [["item", "value"], ["Competition", "Testbyns Open"], ["Date", "2027-03-20"], ["NumTatamis", "2"]];
timer.hello = [matchBytes(5, "Trial A8", people[0], people[2]), labelBytes(5, 131), labelBytes(5, 132), clockBytes(5, 161)];
const at = "127.0.0.12";
await new Promise((r) => program.server.listen(8088, at, r));
second.hello = [matchBytes(5, "Trial A8", people[4], people[6]), labelBytes(5, 131), labelBytes(5, 132), clockBytes(5, 95)];
await new Promise((r) => timer.server.listen(2312, at, r));
await new Promise((r) => second.server.listen(2312, "127.0.0.13", r));
const STATUS = 4494;
const url = `http://localhost:${STATUS}`;
fs.writeFileSync(path.join(data, "settings.json"), JSON.stringify({ judoshiai: at, password: "", timers: { 1: at, 2: "127.0.0.13" } }));
const run = spawn(process.execPath, ["src/followMain.ts", "--data", data, "--status-port", String(STATUS), "--strip-port", "4495", "--cloud", "http://127.0.0.1:4496", "--allow-http"], { cwd: root, stdio: ["ignore", "ignore", "inherit"] });
const browser = await chromium.launch();
const HINTS = { today: ["today", "mats", "dark"], stream: ["obs", "dark"], people: ["people"], help: ["check"] };
try {
  for (let i = 0; i < 100 && !(await fetch(`${url}/status.json`).then((r) => r.json(), () => null))?.athletes; i++) await sleep(100);
  const each = async (locale, width, height) => {
    const context = await browser.newContext({ viewport: { width, height }, locale });
    const p = await context.newPage();
    p.on("pageerror", (e) => ok(`error: ${e.message}`, false));
    p.on("console", (m) => m.type() === "error" && ok(`console: ${m.text()}`, false));
    for (const [page, hints] of Object.entries(HINTS)) {
      await p.goto(`${url}/${page}`);
      for (const k of hints) {
        await p.click(`#q-${k}`);
        // The page is drawn again each second.
        await sleep(1200);
        const b = await p.locator("#tip").boundingBox();
        const inside = b.x >= 0 && b.x + b.width <= width && b.y >= 0 && b.y + b.height <= height;
        ok(`${locale} ${width} ${page} ${k}: the words stay, inside the screen`, inside && (await p.getAttribute(`#q-${k}`, "aria-expanded")) === "true", inside ? "" : JSON.stringify(b));
        if (locale === "sv-SE") await p.screenshot({ path: `${out}tip-${k}-${width}.png` });
        await p.click("#tip button");
        const text = await p.locator("#how-panel").innerText();
        ok(`${locale} ${width} ${page} ${k}: the panel`, !/[{}]|how\.|hint\.|undefined/.test(text) && (await p.locator("#how-panel li").count()) > 2, text.slice(0, 40));
        if (locale === "sv-SE") await p.screenshot({ path: `${out}panel-${k}-${width}.png` });
        const wide = await p.evaluate(() => document.documentElement.scrollWidth - innerWidth);
        ok(`${locale} ${width} ${page} ${k}: nothing too wide`, wide <= 0);
        const href = await p.getAttribute("#how-panel a", "href");
        ok(`${locale}: the guide in the right language`, href.startsWith(`https://competitionapi.com${locale === "sv-SE" ? "/sv" : ""}/guide/`), href);
        await p.keyboard.press("Escape");
        ok(`${locale} ${width} ${page} ${k}: Escape goes back to the "?"`, (await p.locator("#how-panel").count()) === 0 && (await p.evaluate(() => document.activeElement.id)) === `q-${k}`);
      }
    }
    await context.close();
  };
  await Promise.all([["sv-SE", 1280, 860], ["sv-SE", 390, 844], ["de-DE", 320, 640], ["fr-FR", 820, 1180], ["es-ES", 390, 700], ["en-GB", 1280, 860]].map((x) => each(...x)));

  const c = await browser.newContext({ viewport: { width: 1280, height: 860 }, locale: "sv-SE" });
  const p = await c.newPage();
  await p.goto(`${url}/today`);
  await p.click("#q-dark");
  await p.click("#tip button");
  await p.click("#dark-match-1");
  await p.waitForSelector("#dark-show-1");
  ok("a mat is darkened while the panel is open", (await p.locator("#how-panel").count()) === 1);
  await p.click("#dark-show-1");
  await p.keyboard.press("Escape");
  program.password = "judo";
  await p.waitForSelector('#now [data-how="JS-4"]', { timeout: 25000 });
  await p.click('[data-how="JS-4"]');
  await p.screenshot({ path: `${out}fault.png` });
  ok("a fault has its steps", (await p.locator("#how-panel li").count()) === 2);
  ok("all is said without internet", (await p.evaluate(() => performance.getEntriesByType("resource").every((r) => r.name.startsWith(location.origin)))));
  program.password = "";
  await p.waitForFunction(() => document.querySelector('#now [data-how="JS-4"]') === null, null, { timeout: 25000 });
  ok("the panel stays when the fault is gone", (await p.locator("#how-panel").count()) === 1);
  await p.click("#how-x");
  // For the guide on the web.
  for (const [l, locale] of [["sv", "sv-SE"], ["en", "en-GB"]]) {
    const g = await browser.newContext({ viewport: { width: 1120, height: 700 }, locale, deviceScaleFactor: 1.5 });
    const q = await g.newPage();
    for (const page of ["today", "stream", "people", "help", "live", "look"]) {
      await q.goto(`${url}/${page}`);
      await sleep(1300);
      // The address of this computer is of no use to others.
      await q.evaluate(() => document.querySelectorAll(".address code, .check .under").forEach((c) => (c.textContent = c.textContent.replace(/http:\/\/[\d.]+:\d+/, "http://192.168.1.20:4382").replace(/127\.0\.0\./, "192.168.1."))));
      await q.screenshot({ path: `${out}guide-${page}.${l}.png` });
    }
    await g.close();
  }
} finally {
  run.kill("SIGKILL");
  await browser.close();
  program.close();
  timer.close();
  second.close();
  fs.rmSync(data, { recursive: true, force: true });
}
console.log(bad === 0 ? "ALL OK" : `${bad} BAD`);
process.exit(bad === 0 ? 0 : 1);
