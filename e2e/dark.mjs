// SPDX-License-Identifier: GPL-3.0-or-later
// Hide a person and darken the stream, in a real browser with the program as it is started: the pages,
// every look of the strip, and the program killed while it is dark. JudoShiai and the timer are stand-ins;
// lab.mjs has the real ones. Usage: PLAYWRIGHT=/folder/with/node_modules/ node e2e/dark.mjs
import { spawn } from "node:child_process";
import fs from "node:fs";
import { createRequire } from "node:module";
import os from "node:os";
import path from "node:path";
import { clockBytes, FakeProgram, labelBytes, LiveTimer, matchBytes } from "../test/listen.help.ts";

const { chromium } = createRequire(process.env.PLAYWRIGHT ?? import.meta.url)(process.env.PLAYWRIGHT ? "@playwright/test" : "playwright");
const root = new URL("..", import.meta.url).pathname;
const out = new URL("./out/dark/", import.meta.url).pathname;
fs.mkdirSync(out, { recursive: true });
const data = fs.mkdtempSync(path.join(os.tmpdir(), "dark-trial-"));
let bad = 0;
const ok = (what, yes) => {
  if (!yes) bad++;
  console.log(`${yes ? "ok " : "BAD"} ${what}`);
};
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
async function until(what, f, s = 10) {
  for (const end = Date.now() + s * 1000; Date.now() < end; await sleep(50)) if (await f()) return;
  throw new Error(`waited for: ${what}`);
}
const A = { last: "Provnamnsson", first: "Lina", club: "Testbyns JK", born: 2000 };
const B = { last: "Exempel", first: "Karin", club: "Provstads JK", born: 1999 };
const C = { last: "Skiss", first: "Eva", club: "Tredje JK", born: 1998 };
const [program, timer] = [new FakeProgram([A, B, C]), new LiveTimer()];
const board = (x, y) => [matchBytes(5, "Trial A8", x, y), labelBytes(5, 131), labelBytes(5, 132), clockBytes(5, 161), labelBytes(5, 138, [0, 1, 0, 0, 0, 0, 0, 0, 0, 0])];
timer.hello = board(A, C);
// Its own addresses in this computer, so that nothing else that runs here is in the way.
const at = "127.0.0.9";
await new Promise((r) => program.server.listen(8088, at, r));
await new Promise((r) => timer.server.listen(2312, at, r));
const [STATUS, STRIP] = [4487, 4488];
const url = `http://localhost:${STATUS}`;
let run;
const start = async () => {
  run = spawn(process.execPath, ["src/followMain.ts", "--data", data, "--status-port", String(STATUS), "--strip-port", String(STRIP)], { cwd: root, stdio: ["ignore", "ignore", "inherit"], env: { ...process.env, HALL_NET: "127.0.0.0/8" } });
  await until("the program", () => fetch(`${url}/status.json`).then((r) => r.ok, () => false));
};
const browser = await chromium.launch();
try {
  fs.writeFileSync(path.join(data, "settings.json"), JSON.stringify({ judoshiai: at, password: "", timers: { 1: at } }));
  await start();
  const status = () => fetch(`${url}/status.json`).then((r) => r.json());
  await until("the match", async () => (await status()).mats[0]?.view.phase === "live" && (await status()).athletes === 3);
  const obs = await browser.newPage({ viewport: { width: 1920, height: 1080 } });
  const page = await browser.newPage({ viewport: { width: 1200, height: 900 }, locale: "sv-SE" });
  const phone = await browser.newPage({ viewport: { width: 390, height: 800 }, locale: "sv-SE" });
  const faults = [];
  for (const p of [obs, page, phone]) p.on("pageerror", (e) => faults.push(e.message));
  await obs.goto(`http://127.0.0.1:${STRIP}/mat/1?preview&lang=sv`);
  await obs.waitForSelector(".cells");
  const isDark = () => obs.locator("#dark").isVisible();
  ok("not dark from the start", !(await isDark()));

  await page.goto(`${url}/hide`);
  await page.waitForSelector("[data-add]");
  ok("everyone is there from the start", (await page.locator("[data-add]").count()) === 3);
  const rows = async () => (await page.locator(".people tbody tr").allInnerTexts()).map((x) => /Lina|Karin|Eva/.exec(x)?.[0]).join();
  for (const [word, who] of [["karin", "Karin"], ["exempel kar", "Karin"], ["tredje", "Eva"], ["2000", "Lina"], ["zzz", ""]]) {
    await page.fill("#q", word);
    ok(`search: ${word}`, (await rows()) === who);
  }
  await page.click("#clear");
  await page.selectOption("#pick-club", "Testbyns JK");
  ok("choose a club", (await rows()) === "Lina");
  await page.click("#clear");
  ok("sorted by last name", (await rows()) === "Karin,Lina,Eva");
  await page.click("#by-born");
  ok("sorted by year", (await rows()) === "Eva,Karin,Lina");
  await page.click("#by-born");
  ok("and the other way", (await rows()) === "Lina,Karin,Eva");
  await page.fill("#q", "kar");
  await page.click("[data-add]");
  await page.waitForSelector("[data-show]");
  await page.screenshot({ path: `${out}people-1200.png`, fullPage: true });
  await phone.goto(`${url}/hide`);
  await phone.waitForSelector("[data-show]");
  await phone.check("#only");
  ok("only the hidden one", (await phone.locator(".people tbody tr").count()) === 1);
  ok("the hidden one is shown as Deltagare", (await phone.locator('.is-hidden td[data-l="Visas som"]').innerText()).includes("Deltagare"));
  await phone.screenshot({ path: `${out}people-390.png`, fullPage: true });
  ok("no sideways scroll", await phone.evaluate(() => document.documentElement.scrollWidth <= innerWidth));

  timer.hello = board(A, B);
  timer.send(...board(A, B));
  await until("dark by itself", isDark);
  const text = () => obs.evaluate(() => document.body.innerText);
  ok("the opponent and the score are there, the hidden person is Deltagare", /LINA/i.test(await text()) && /DELTAGARE/i.test(await text()) && !/KARIN|EXEMPEL|PROVSTADS/i.test(await text()));
  await sleep(700);
  await obs.screenshot({ path: `${out}live.png` });

  await page.goto(`${url}/today`);
  await page.getByText("Mörk: en dold person är på mattan").waitFor();
  ok("no button shows a hidden person", (await page.locator("#dark-show-1").count()) === 0);
  await page.click("#dark-until-1");
  await page.getByText("Också mörk för hand tills vidare").waitFor();
  await page.screenshot({ path: `${out}today-1200.png`, fullPage: true });
  await page.click("#dark-show-1");
  await page.waitForSelector("#dark-until-1");
  ok("the button takes away only what was done by hand", await isDark());

  const looks = { gala: 1, corner: 1, club: 1, tv: 1 };
  const post = (what, x) => fetch(url + what, { method: "POST", headers: { origin: url }, body: JSON.stringify(x) }).then((r) => r.json());
  for (const id of Object.keys(looks)) {
    await post("/look/use", { mat: 1, id });
    await until(id, () => obs.locator(".stage").isVisible());
    await sleep(1000);
    ok(`${id}: dark, with the score in front`, (await isDark()) && (await obs.evaluate(() => {
      const e = document.querySelector(".stage");
      return e.compareDocumentPosition(document.getElementById("dark")) === Node.DOCUMENT_POSITION_PRECEDING;
    })));
    await obs.screenshot({ path: `${out}live-${id}.png` });
  }
  run.kill("SIGKILL");
  await sleep(4000);
  ok("the program was killed: still dark, and no score", (await isDark()) && !/2:41/.test(await text()));
  await obs.screenshot({ path: `${out}killed.png` });
  await start();
  await until("the strip is back", async () => /2:41/.test(await text()), 20);
  ok("started again: still dark", await isDark());
  await obs.reload();
  ok("the page loaded again in OBS: dark at once", await isDark());

  await page.goto(`${url}/today`);
  await page.click('#now a[href="/people"], a[href="/people"]:not(nav a)');
  await page.click("[data-show]");
  await page.click("#ask-yes");
  await until("shown when the person is shown again", async () => !(await isDark()));
  await page.goto(`${url}/today`);
  await page.waitForSelector("#dark-match-1");
  await page.click("#dark-match-1");
  await until("dark by hand", isDark);
  await page.waitForSelector("#dark-show-1");
  timer.send(...board(A, C));
  await until("the next match shows it", async () => !(await isDark()));
  ok("dark for the rest of the match ends with the next one", true);
  ok(`no errors in the pages ${faults.join("; ")}`, faults.length === 0);
} finally {
  run?.kill("SIGKILL");
  await browser.close();
  program.close();
  timer.close();
  fs.rmSync(data, { recursive: true, force: true });
}
console.log(bad === 0 ? "ALL OK" : `${bad} BAD`);
process.exit(bad === 0 ? 0 : 1);
