// SPDX-License-Identifier: GPL-3.0-or-later
// The strip in a real browser: how long a key press on the timer takes to reach it, and pictures of
// each thing it can show. Usage: PLAYWRIGHT=/folder/with/node_modules/ node e2e/strip.mjs
import fs from "node:fs";
import { createRequire } from "node:module";
import path from "node:path";
import * as lab from "./lab.mjs";
const { d, N, ok, out, quiet, say, sleep, status, until } = lab;
const { chromium } = createRequire(process.env.PLAYWRIGHT ?? import.meta.url)("playwright");
const browser = await chromium.launch();
const shot = (page, name) => page.screenshot({ path: path.join(out, `${name}.png`) });
const cells = (page) => page.evaluate(() => [...document.querySelectorAll(".cell b")].map((x) => x.textContent).join(""));

try {
  await lab.network();
  await lab.prepare();
  await lab.startMain();
  fs.rmSync(path.join(out, "data"), { recursive: true, force: true });
  await lab.startHall();
  await lab.noInternet();
  const [a, b] = await lab.pair();
  await until("found", async () => (await status()).faults.length === 0);
  // The first match has no time in the timer, so it is played away.
  await a.focus();
  await a.clock(true);
  await sleep(1200);
  await a.clock(false);
  await a.key("F1");
  await a.confirm();
  const page = await browser.newPage({ viewport: { width: 1920, height: 1080 } });
  const asked = [];
  page.on("request", (r) => asked.push(r.url()));
  await page.goto(`${lab.STRIP}/mat/1?preview&lang=sv`);
  await page.waitForSelector(".next");
  await sleep(900);
  await shot(page, "strip-next");
  await a.focus();
  await a.clock(true);
  await page.waitForSelector(".cells");
  await sleep(700);

  await page.evaluate(() => {
    window.seen = [];
    const look = () => {
      const text = [...document.querySelectorAll(".cell b")].map((x) => x.textContent).join("") + document.querySelectorAll(".cards i").length;
      if (window.seen.at(-1)?.[1] !== text) window.seen.push([Date.now(), text]);
    };
    look();
    new MutationObserver(look).observe(document.body, { childList: true, subtree: true, characterData: true });
  });
  // The clocks of the container and the browser are the same computer's.
  const times = [];
  for (const key of ["F7", "F3", "F7", "F3", "F7", "F3", "F7", "F3", "F2", "F6", "F4", "F8"]) {
    const n = await page.evaluate(() => window.seen.length);
    const at = Number(await a.x("sh", "-c", `date +%s%3N; xdotool key ${key}`));
    await until(`${key} on the strip`, () => page.evaluate((x) => window.seen.length > x, n), 5);
    times.push((await page.evaluate((x) => window.seen[x][0], n)) - at);
    await sleep(700 + Math.random() * 500);
  }
  times.sort((x, y) => x - y);
  ok(`from the key press to the strip: median ${times[6]} ms, slowest ${times.at(-1)} ms, ${times.length} times`, times.at(-1) < 500, times.join());
  await shot(page, "strip-live");
  await a.key("Return", "Down");
  await sleep(6500);
  await shot(page, "strip-hold");
  await a.shot("strip-hold-timer");
  await a.key("Return");
  await sleep(500);
  await a.clock(true);

  await d("pause", a.name);
  let t = Date.now();
  await until("the score is gone", async () => (await cells(page)) === "", 10);
  ok(`the timer freezes while the clock runs: the score is gone after ${Date.now() - t} ms`, true);
  await sleep(600);
  await shot(page, "strip-lost");
  const local = await browser.newPage({ viewport: { width: 1200, height: 1150 } });
  await local.goto(lab.STATUS);
  await sleep(1500);
  await shot(local, "status-fault");
  await d("unpause", a.name);
  await until("the score is back", async () => (await cells(page)) !== "");
  ok("the signal is back: the score too", true);

  await d("pause", N.hall);
  t = Date.now();
  await until("the score is gone", async () => (await cells(page)) === "", 10);
  ok(`our program freezes: the score is gone after ${Date.now() - t} ms, and the strip says ${await page.textContent(".clock")}`, (await page.textContent(".clock")) === "Pågår");
  await d("unpause", N.hall);
  await until("the score is back", async () => (await cells(page)) !== "");
  await d("kill", N.hall);
  t = Date.now();
  await until("the score is gone", async () => (await cells(page)) === "", 10);
  ok(`our program is killed: the score is gone after ${Date.now() - t} ms`, true);
  await d("start", N.hall);
  await lab.noInternet();
  t = Date.now();
  await until("the score is back", async () => (await cells(page)) !== "", 30);
  ok(`started again: the score is back after ${Date.now() - t} ms, by itself`, true);

  await a.clock(false);
  await a.key("F1");
  await a.x("xdotool", "key", "0");
  await page.waitForSelector(".win");
  await sleep(1900);
  await shot(page, "strip-win");
  await a.x("xdotool", "key", "Return");
  await page.waitForSelector(".next", { timeout: 15_000 });
  ok("the next match follows by itself", true);

  // Mat 2 has children: no surname anywhere on what leaves the computer.
  const two = await browser.newPage({ viewport: { width: 1280, height: 720 } });
  await two.goto(`${lab.STRIP}/mat/2?preview&lang=en`);
  await two.waitForSelector(".next");
  await b.focus();
  await b.clock(true);
  await two.waitForSelector(".cells");
  await sleep(700);
  await shot(two, "strip-children");
  const raw = await two.evaluate(async () => { const r = (await fetch("/mat/2/live")).body.getReader(); return new TextDecoder().decode((await r.read()).value); });
  ok("children are sent by first name only", !/LILLPROV|PROVDOTTER|MÖNSTER|TESTLUND|DEMOBERG/.test(raw) && /Ada|Bea|Cleo|Dina|Elsa/.test(raw), raw);
  await lab.press("/check");
  await local.reload();
  await sleep(1300);
  await shot(local, "status-check");
  ok("all this without internet", /NET-2/.test(await local.content()));
  ok("the strip asked only our program", asked.every((u) => u.startsWith(lab.STRIP)), asked.join());
} catch (e) {
  console.error(e);
  process.exitCode = 1;
  await lab.timer(1).shot("stopped-mat1").catch(() => {});
} finally {
  await browser.close();
  fs.writeFileSync(path.join(out, "hall.log"), await quiet("logs", N.hall));
  if (!process.argv.includes("keep")) await lab.clean();
  if (lab.wrong > 0) process.exitCode = 1;
  say(process.exitCode === 1 ? "WRONG" : "all ok");
}
