// SPDX-License-Identifier: GPL-3.0-or-later
// The looks of the strip in a real browser: every template and scene, contact lost, a template that
// breaks, and the page where they are made. Usage: PLAYWRIGHT=/folder/with/node_modules/ node e2e/look.mjs
import fs from "node:fs";
import { createRequire } from "node:module";
import os from "node:os";
import path from "node:path";
import { spawn } from "node:child_process";
import { Looks } from "../src/looks.ts";
import { Strip } from "../src/strip.ts";

const { chromium } = createRequire(process.env.PLAYWRIGHT ?? import.meta.url)(process.env.PLAYWRIGHT ? "@playwright/test" : "playwright");
const out = new URL("./out/looks/", import.meta.url).pathname;
fs.mkdirSync(out, { recursive: true });
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "look-trial-"));
let bad = 0;
const ok = (what, yes) => {
  if (!yes) bad++;
  console.log(`${yes ? "ok " : "BAD"} ${what}`);
};
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const people = { category: "Trial A8", first: { name: "Örjan Åberg-Provnamnsson den långe", club: "Testbyns Judo", country: "SWE", flag: "se" }, second: { name: "Ada", club: "Exempel JK", country: "JPN", flag: "jp" } };
const live = (more = {}) => ({ phase: "live", ...people, points: { first: [0, 1, 2, 2], second: [0, 0, 1, 1] }, yuko: true, clock: 107, running: true, golden: false, hold: null, ...more });
const VIEWS = {
  live: live(), hold: live({ hold: { seconds: 7, side: 2 } }), next: { phase: "next", ...people }, rest: { phase: "rest", ...people, side: 1, clock: 290 },
  win: { phase: "win", category: people.category, side: 2, method: "ippon", winner: people.second },
  now: { phase: "idle", why: "now", going: [2, 3] }, soon: { phase: "idle", why: "soon", category: people.category }, done: { phase: "idle", why: "done", name: "Trial Open", live: true },
};
let view = VIEWS.live;
const looks = new Looks(path.join(tmp, "strip"));
let strip = new Strip(() => view, looks);
looks.onChange = () => strip.update();
await strip.listen(0, "127.0.0.1");
const { port } = strip.server.address();
const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: 1920, height: 1080 } });
const faults = [];
const watch = (p) => {
  p.on("pageerror", (e) => faults.push(e.message));
  p.on("console", (m) => m.type() === "error" && faults.push(m.text()));
};
watch(page);
await page.goto(`http://127.0.0.1:${port}/mat/1?preview&lang=sv`);
await page.waitForSelector(".cells");
await page.screenshot({ path: `${out}plain-live.png` });
for (const id of ["standard", "gala", "corner", "club", "tv"]) {
  if (id !== "standard") looks.use(1, id);
  for (const [name, v] of Object.entries(VIEWS)) {
    view = v;
    strip.update();
    await sleep(900);
    await page.screenshot({ path: `${out}${id}-${name}.png` });
  }
  if (id !== "standard") {
    // Once, and at once: no second message comes to help.
    const seen = await page.evaluate(() => {
      const all = [...document.querySelectorAll(".st-o")].filter((e) => e.style.display !== "none" && e.style.fontSize !== "" && e.querySelector(".st-line") !== null);
      const edge = (e) => {
        const r = document.createRange();
        r.selectNodeContents(e.querySelector(".st-line"));
        return [r.getBoundingClientRect(), e.getBoundingClientRect()];
      };
      return { empty: all.filter((e) => e.innerText.trim() === "").length, out: all.filter((e) => ((a, b) => a.right > b.right + 12)(...edge(e))).length, off: all.filter((e) => e.style.textAlign === "center").filter((e) => ((a, b) => Math.abs(a.left + a.right - b.left - b.right) > 24)(...edge(e))).length };
    });
    ok(`${id}: all texts are there, fit, and stand where they should ${JSON.stringify(seen)}`, seen.empty === 0 && seen.out === 0 && seen.off === 0);
  }
  view = VIEWS.live;
  strip.update();
  await sleep(300);
  const flags = await page.evaluate(() => [...document.querySelectorAll(".flag, .st-flag")].map((e) => [e.src.split("/").pop(), e.naturalWidth > 0, Math.round((e.offsetWidth / e.offsetHeight) * 10) / 10]));
  ok(`${id}: both flags, 4:3 ${JSON.stringify(flags)}`, flags.length === 2 && flags.map((f) => f[0]).join() === "se.svg,jp.svg" && flags.every((f) => f[1] && Math.abs(f[2] - 1.33) < 0.15));
  looks.pause(1, true);
  await sleep(900);
  await page.screenshot({ path: `${out}${id}-pause.png` });
  looks.pause(1, false);
  await sleep(500);
  ok(`${id}: ${id === "standard" ? "drawn as it always was" : "drawn from the template"}`, (await page.locator(".stage").count()) === (id === "standard" ? 0 : 1));
}
// No matches: in words, with the club's logos, and in the middle without any.
const svg = (n) => page.evaluate((n) => {
  const c = Object.assign(document.createElement("canvas"), { width: 440, height: 180 });
  const g = c.getContext("2d");
  g.fillStyle = `hsl(${n * 47} 70% 35%)`;
  g.font = "bold 60px Arial";
  g.fillText(`Logo ${n}`, 60, 110);
  return c.toDataURL("image/png");
}, n);
const { builtIn } = await import("../src/page/templates.js");
view = VIEWS.now;
for (const n of [0, 1, 2, 4, 5, 6, 8]) {
  const x = builtIn("gala");
  for (let i = 1; i <= n; i++) {
    x.images[`l${i}`] = await svg(i);
    x.sponsors.push(`l${i}`);
  }
  looks.use(1, looks.save(null, { ...x, name: `Logos ${n}` }));
  await sleep(900);
  const seen = await page.evaluate(() => {
    const box = (e) => e.getBoundingClientRect();
    const cards = [...document.querySelectorAll(".st-logo")].map(box);
    const apart = cards.every((a, i) => cards.every((b, j) => i === j || Math.floor(i / 6) !== Math.floor(j / 6) || a.right <= b.left + 1 || b.right <= a.left + 1 || a.bottom <= b.top + 1 || b.bottom <= a.top + 1));
    const title = box([...document.querySelectorAll(".st-o")].find((e) => e.innerText.includes("Inga fler matcher")));
    return { cards: cards.length, apart, inside: cards.every((r) => r.left >= 240 && r.right <= 1680 && r.bottom <= 960), title: Math.round(title.top), text: document.body.innerText.includes("matta 2 och matta 3") };
  });
  ok(`${n} logos ${JSON.stringify(seen)}`, seen.cards === n && seen.apart && seen.inside && seen.text && (n === 0) === (seen.title > 300));
  await page.screenshot({ path: `${out}logos-${n}.png` });
}
view = VIEWS.live;
// Contact lost: the score must go, and the names stay.
looks.use(1, "gala");
await sleep(600);
const shown = () => page.locator(".stage").innerText();
ok("the score is there", (await shown()).includes("1:47"));
await strip.close();
await sleep(3800);
const lost = await shown();
ok("contact lost: no clock and no score, but who fights and that it goes on", !lost.includes("1:47") && !/^\d+$/m.test(lost) && lost.includes("Pågår") && /Ada/i.test(lost));
await page.screenshot({ path: `${out}gala-lost.png` });
strip = new Strip(() => view, looks);
await strip.listen(port, "127.0.0.1");
await page.waitForFunction(() => document.body.innerText.includes("1:47"), null, { timeout: 15000 });
ok("back again", true);
// A template that cannot be fetched.
await page.route("**/look/*.json", (r) => r.fulfill({ status: 500, body: "" }));
faults.length = 0;
looks.use(1, "corner");
await page.waitForSelector(".cells", { timeout: 6000 });
ok("a template that cannot be fetched gives the strip as it always was", true);
await page.unroute("**/look/*.json");
await page.waitForSelector(".stage", { timeout: 8000 });
ok("and it is fetched again", true);
faults.length = 0;

// The page where they are made.
const main = spawn(process.execPath, ["src/followMain.ts", "--data", path.join(tmp, "page"), "--status-port", "4396", "--strip-port", "4397"], { cwd: new URL("..", import.meta.url).pathname, stdio: "ignore" });
try {
  const at = "http://127.0.0.1:4396";
  for (let i = 0; i < 50 && !(await fetch(`${at}/look`).then((r) => r.ok, () => false)); i++) await sleep(200);
  const context = await browser.newContext({ viewport: { width: 1440, height: 1000 }, locale: "sv-SE", acceptDownloads: true });
  const p = await context.newPage();
  watch(p);
  await p.goto(`${at}/look`);
  await p.waitForSelector(".wrap .stage .st-o");
  await sleep(900);
  await p.screenshot({ path: `${out}page.png`, fullPage: true });
  await p.click('.preset[data-id="gala"]');
  await p.click('[data-add="text"]');
  await p.fill('[data-k="text"]', "Välkommen till Åby");
  await p.locator('[data-k="opacity"]').fill("0.4");
  await sleep(300);
  ok("own text on the screen", (await p.locator(".wrap .stage").innerText()).includes("Välkommen till Åby"));
  ok("its opacity follows", await p.evaluate(() => [...document.querySelectorAll(".wrap .st-o")].some((e) => e.style.opacity === "0.4")));
  const box = await p.locator(".frame").boundingBox();
  await p.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
  await p.mouse.down();
  await p.mouse.move(box.x + box.width / 2 + 90, box.y + box.height / 2 - 60, { steps: 5 });
  await p.mouse.up();
  const after = await p.locator(".frame").boundingBox();
  ok(`it can be dragged ${after.x - box.x} ${after.y - box.y}`, Math.abs(after.x - box.x - 90) < 9 && Math.abs(after.y - box.y + 60) < 9);
  await p.click("#undo");
  ok("and undone", Math.abs((await p.locator(".frame").boundingBox()).x - box.x) < 2);
  await p.click("#redo");
  await p.click('[data-add="slides"]');
  const png = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==", "base64");
  const jpg = await p.screenshot({ type: "jpeg" });
  await p.setInputFiles("#picture-file", [{ name: "a.png", mimeType: "image/png", buffer: png }, { name: "b.jpg", mimeType: "image/jpeg", buffer: jpg }]);
  await p.waitForSelector(".im span:nth-child(2)");
  ok("two pictures in a slideshow", (await p.locator(".wrap .st-o img:not(.st-flag)").count()) === 2);
  await sleep(600);
  await p.screenshot({ path: `${out}page-object.png` });
  await p.setInputFiles("#sponsor-file", [{ name: "a.jpg", mimeType: "image/jpeg", buffer: jpg }, { name: "b.png", mimeType: "image/png", buffer: png }]);
  await p.waitForSelector("#sponsors span:nth-child(2)");
  await p.click('[data-scene="idle"]');
  await sleep(700);
  ok("the logos are in the scene for no matches", (await p.locator(".wrap .st-logo img").count()) === 2);
  await p.screenshot({ path: `${out}page-idle.png` });
  await p.click('[data-scene="pause"]');
  ok("and in the pause", (await p.locator(".wrap .st-o img:not(.st-flag)").count()) === 2);
  await p.click('[data-unlogo="1"]');
  ok("one is taken away", (await p.locator("#sponsors span").count()) === 1);
  await p.fill("#name", "Vår gala");
  await p.click("#save");
  await p.waitForFunction(() => document.querySelector("#said").textContent !== "");
  ok("saved as a copy", (await p.locator("#said").innerText()).includes("egen mall"));
  await p.selectOption('[data-mat="1"]', { label: "Vår gala" });
  await sleep(500);
  const s = await context.newPage();
  watch(s);
  await s.goto("http://127.0.0.1:4397/mat/1?preview&lang=sv");
  await p.bringToFront();
  await p.click('[data-pause="1"]');
  await s.waitForFunction(() => document.body.innerText.includes("strax tillbaka"), null, { timeout: 5000 });
  ok("the pause is on the stream", true);
  const [file] = await Promise.all([p.waitForEvent("download"), p.click("#file")]);
  const saved = path.join(tmp, "saved.json");
  await file.saveAs(saved);
  await p.setInputFiles("#template-file", saved);
  await sleep(500);
  ok("the file opens again", (await p.inputValue("#name")) === "Vår gala");
  fs.writeFileSync(saved, "no template");
  await p.setInputFiles("#template-file", saved);
  await sleep(300);
  if (await p.locator("dialog").count()) await p.locator("dialog button").last().click();
  await sleep(400);
  ok("another file is refused in words", (await p.locator("#said").innerText()).includes("ingen mallfil"));
  await p.click('[data-tab="check"]');
  await p.screenshot({ path: `${out}page-check.png` });
  await p.click('[data-play="play"]');
  await sleep(13000);
  await p.screenshot({ path: `${out}page-play.png` });
  await p.click('[data-play="play"]');
  await p.setViewportSize({ width: 390, height: 844 });
  await sleep(400);
  ok("fits a phone", await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
  await p.screenshot({ path: `${out}page-phone.png`, fullPage: true });
  await p.emulateMedia({ colorScheme: "dark" });
  await p.setViewportSize({ width: 1440, height: 1000 });
  await sleep(300);
  await p.screenshot({ path: `${out}page-dark.png` });
} finally {
  main.kill();
}
ok(`no faults in the browser ${faults.join(" | ")}`, faults.length === 0);
await browser.close();
await strip.close();
fs.rmSync(tmp, { recursive: true, force: true });
console.log(bad === 0 ? "ALL OK" : `${bad} BAD`);
process.exit(bad === 0 ? 0 : 1);
