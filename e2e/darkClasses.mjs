// SPDX-License-Identifier: GPL-3.0-or-later
// Darken whole categories, in a real browser with the program as it is started. JudoShiai and the timer
// are stand-ins. Usage: PLAYWRIGHT=/folder/with/node_modules/ node e2e/darkClasses.mjs
import { spawn } from "node:child_process";
import fs from "node:fs";
import { createRequire } from "node:module";
import os from "node:os";
import path from "node:path";
import { clockBytes, FakeProgram, labelBytes, LiveTimer, matchBytes } from "../test/listen.help.ts";

const { chromium } = createRequire(process.env.PLAYWRIGHT ?? import.meta.url)(process.env.PLAYWRIGHT ? "@playwright/test" : "playwright");
const root = new URL("..", import.meta.url).pathname;
const out = new URL("./out/dark-classes/", import.meta.url).pathname;
fs.mkdirSync(out, { recursive: true });
const data = fs.mkdtempSync(path.join(os.tmpdir(), "dark-classes-"));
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
const CLASSES = ["U9-24", "U9-28", "U9F-26", "U11-30", "U11-38", "U11F-32", "U13-42", "U13-50", "U13F-44", "U15-55", "U15F-52", "U18-66", "Herrar -73", "Damer -63"];
const people = CLASSES.flatMap((c, i) => [0, 1].map((n) => ({ last: `Prov${String.fromCharCode(65 + i)}${"xy"[n]}`, first: "Test", club: "Testbyns JK", born: 2000 })));
const [program, timer] = [new FakeProgram(people), new LiveTimer()];
program.tables.classes = [program.tables.classes[0], ...CLASSES.map((c, i) => [String(10001 + i), c, "1", "1", "0", "2", "0"])];
people.forEach((_, i) => (program.tables.athletes[i + 1][6] = CLASSES[Math.floor(i / 2)]));
const match = (name) => {
  const i = CLASSES.indexOf(name) * 2;
  return [matchBytes(5, name.slice(0, 7), people[i], people[i + 1]), labelBytes(5, 131), labelBytes(5, 132), clockBytes(5, 161)];
};
timer.hello = match("U15-55");
const at = "127.0.0.14";
await new Promise((r) => program.server.listen(8088, at, r));
await new Promise((r) => timer.server.listen(2312, at, r));
const [STATUS, STRIP] = [4487, 4488].map((p) => p + 20);
const url = `http://localhost:${STATUS}`;
fs.writeFileSync(path.join(data, "settings.json"), JSON.stringify({ judoshiai: at, password: "", timers: { 1: at } }));
const run = spawn(process.execPath, ["src/followMain.ts", "--data", data, "--status-port", String(STATUS), "--strip-port", String(STRIP)], { cwd: root, stdio: ["ignore", "ignore", "inherit"], env: { ...process.env, HALL_NET: "127.0.0.0/8" } });
const browser = await chromium.launch();
try {
  const status = () => fetch(`${url}/status.json`).then((r) => r.json(), () => null);
  await until("the match", async () => (await status())?.athletes === people.length && (await status()).mats[0]?.view.phase === "live", 20);
  const obs = await browser.newPage({ viewport: { width: 1280, height: 720 } });
  const page = await browser.newPage({ viewport: { width: 1200, height: 900 }, locale: "sv-SE" });
  const phone = await browser.newPage({ viewport: { width: 390, height: 800 }, locale: "sv-SE" });
  const faults = [];
  for (const p of [obs, page, phone]) p.on("pageerror", (e) => faults.push(e.message));
  await obs.goto(`http://127.0.0.1:${STRIP}/mat/1?preview&lang=sv`);
  await obs.waitForSelector(".cells");
  const isDark = () => obs.locator("#dark").isVisible();
  await page.goto(`${url}/stream`);
  await page.waitForSelector("[data-group]");
  ok("the groups, the youngest first", (await page.locator("[data-group]").evaluateAll((x) => x.map((e) => e.dataset.group).join())) === "U9,U11,U13,U15,U18,Damer,Herrar");
  await page.check('[data-group="U9"]');
  await page.check('[data-group="U11"]');
  await page.click('[data-open="U13"]');
  await page.click('[data-class="U13F-44"]');
  await until("some of U13", () => page.locator('[data-group="U13"]').evaluate((e) => e.indeterminate));
  ok("the picture of another category is shown", !(await isDark()));
  await sleep(1300);
  ok("the choice stays when the page reads again", (await page.locator('[data-group="U9"]').isChecked()) && (await page.locator('[data-class="U13F-44"]').isChecked()) && !(await page.locator('[data-class="U13-42"]').isChecked()));
  for (const [name, dark] of [["U11F-32", true], ["U13-42", false], ["U13F-44", true], ["Herrar -73", false], ["U9-24", true]]) {
    timer.hello = match(name);
    timer.send(...match(name));
    await until(name, async () => (await isDark()) === dark && (await status()).mats[0].match === null && new RegExp(`Prov${String.fromCharCode(65 + CLASSES.indexOf(name))}x`, "i").test(await obs.evaluate(() => document.body.innerText)));
    ok(`${name}: ${dark ? "dark, with names and score" : "shown"}`, true);
  }
  await sleep(700);
  await obs.screenshot({ path: `${out}obs.png` });
  await page.getByText("Mörkt: U9-24 är en mörkad klass").waitFor();
  await page.screenshot({ path: `${out}stream-1200.png`, fullPage: true });
  await phone.goto(`${url}/stream`);
  await phone.waitForSelector("[data-group]");
  await phone.screenshot({ path: `${out}stream-390.png`, fullPage: true });
  ok("no sideways scroll", await phone.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
  await page.click("#dark-show-1");
  await until("shown for this match", async () => !(await isDark()));
  timer.send(...match("U9-28"));
  await until("the next one is dark", isDark);
  ok("shown for one match only", true);
  await page.uncheck('[data-group="U9"]');
  await until("not chosen: shown at once", async () => !(await isDark()));
  // Every one in it: the group. Without one: the others.
  await page.click('[data-class="U13-42"]');
  await page.click('[data-class="U13-50"]');
  await until("all of U13", () => page.locator('[data-group="U13"]').isChecked());
  await page.focus('[data-group="U13"]');
  await page.keyboard.press("Space");
  await until("with the keyboard", async () => !(await status()).darkClasses.groups.find((g) => g.group === "U13").classes.some((c) => c.on));
  ok("all of them are the group, and it works with the keyboard", true);
  await phone.goto(`${url}/today`);
  ok(`no errors in the pages ${faults.join("; ")}`, faults.length === 0);
} finally {
  run.kill("SIGKILL");
  await browser.close();
  program.close();
  timer.close();
  fs.rmSync(data, { recursive: true, force: true });
}
console.log(bad === 0 ? "ALL OK" : `${bad} BAD`);
