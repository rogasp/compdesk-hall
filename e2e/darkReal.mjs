// SPDX-License-Identifier: GPL-3.0-or-later
// Hide a person and darken the stream with the real JudoShiai and JudoTimer: real keys at the table.
// Usage: PLAYWRIGHT=/folder/with/node_modules/ node e2e/darkReal.mjs
import fs from "node:fs";
import { createRequire } from "node:module";
import path from "node:path";
import * as lab from "./lab.mjs";
const { d, N, ok, out, say, sleep, sql, status, until } = lab;
const { chromium } = createRequire(process.env.PLAYWRIGHT ?? import.meta.url)(process.env.PLAYWRIGHT ? "@playwright/test" : "playwright");
const browser = await chromium.launch();
const post = (what, x) => fetch(lab.STATUS + what, { method: "POST", headers: { origin: lab.STATUS }, body: JSON.stringify(x) }).then((r) => r.json()).then((r) => r.error);
try {
  await lab.network();
  await lab.prepare();
  await lab.startMain();
  fs.rmSync(path.join(out, "data"), { recursive: true, force: true });
  await lab.startHall("--children full");
  await lab.noInternet();
  const a = lab.timer(1);
  await a.start();
  await a.window();
  const mat = async () => (await status()).mats.find((m) => m.mat === 1);
  await until("a match on the mat", async () => (await mat())?.match);
  const page = await browser.newPage({ viewport: { width: 1920, height: 1080 } });
  await page.goto(`${lab.STRIP}/mat/1?preview&lang=sv`);
  await page.waitForSelector(".next");
  await page.evaluate(() => {
    window.seen = [];
    const look = () => {
      const now = `${document.body.classList.contains("dark") ? "DARK" : "LIGHT"} ${document.body.innerText.replace(/\s+/g, " ")}`;
      if (window.seen.at(-1) !== now) window.seen.push(now);
    };
    look();
    new MutationObserver(look).observe(document.body, { childList: true, subtree: true, characterData: true, attributes: true });
  });
  const isDark = () => page.evaluate(() => document.body.classList.contains("dark"));
  // One in each of the other matches of the first round, so that the next one has a hidden person.
  const people = Object.fromEntries((await sql(`select "index", last, first from competitors`)).map(([i, last, first]) => [i, { index: Number(i), last, first }]));
  const now = (await mat()).match.number;
  const others = (await sql("select number, blue, white from matches where category=10001 and blue>=10 and white>=10")).filter(([n]) => Number(n) !== now).map(([, blue]) => people[blue]);
  for (const p of others) ok(`hidden: ${p.index}`, (await post("/hide/add", p)) === null);
  ok(`${others.length} hidden, and the match on the mat is not dark`, others.length >= 2 && !(await isDark()));
  // The first match has no time in the timer, so it is played away.
  await a.focus();
  await a.clock(true);
  await sleep(1000);
  await a.clock(false);
  await a.key("F1");
  const from = await page.evaluate(() => window.seen.length);
  await a.confirm();
  await until("dark by itself with the next match", isDark, 20);
  await sleep(800);
  await page.screenshot({ path: path.join(out, "dark-next.png") });
  await a.focus();
  await a.clock(true);
  await page.waitForSelector(".cells");
  await sleep(1500);
  await page.screenshot({ path: path.join(out, "dark-live.png") });
  await a.key("F2");
  await sleep(800);
  ok("dark while the clock and the score run", (await isDark()) && /DELTAGARE/i.test(await page.innerText("body")));
  const seen = (await page.evaluate(() => window.seen)).slice(from);
  // The clubs are taken away first: the made-up club Dojo Påhittet has the made-up name PÅHITT in it.
  const clubs = [...new Set((await sql("select club, last from competitors")).map(([club]) => club.toUpperCase()))].filter(Boolean).sort((x, y) => y.length - x.length);
  const bare = (x) => clubs.reduce((t, c) => t.replaceAll(c, ""), x.toUpperCase());
  const names = others.flatMap((p) => [p.last, p.first]).filter(Boolean).map((n) => n.toUpperCase());
  ok(`no hidden name in any of ${seen.length} pictures`, !seen.some((x) => names.some((n) => bare(x).includes(n))), seen.join("\n"));
  ok("never a hidden person in the light", !seen.some((x) => x.startsWith("LIGHT") && /DELTAGARE/i.test(x)), seen.join("\n"));

  // The timer's computer goes away and comes back.
  await d("pause", a.name);
  await sleep(4000);
  ok("the timer freezes: still dark", await isDark());
  await d("unpause", a.name);
  await d("restart", "-t", "1", N.hall);
  await until("our program again", () => status(), 20);
  ok("our program starts again: dark all the time", await isDark());
  await until("the score is back", async () => (await page.locator(".cells").count()) > 0, 30);
  ok("and dark with the score back", await isDark());
  // JudoShiai's computer is off: a person can be hidden all the same, and the stream goes on.
  const m = await mat();
  ok("shown only after a yes", (await post("/dark", { mat: 1, way: "show" })) === "person" && (await isDark()));
  ok("yes shows it", (await post("/dark", { mat: 1, way: "show", sure: m.dark.match })) === null);
  await until("light", async () => !(await isDark()));
  // The category of the match, as JudoShiai has it, chosen on the page.
  for (const h of (await fetch(`${lab.STATUS}/people.json`).then((r) => r.json())).rows.filter((r) => r.id !== null).sort((x, y) => y.id - x.id)) await post("/hide/show", h);
  await until("nobody is hidden", async () => (await mat()).dark.is === null);
  const groups = (await status()).darkClasses.groups;
  say(JSON.stringify(groups));
  ok("the categories come from JudoShiai", groups.length > 0);
  for (const g of groups) await post("/dark/classes", { group: g.group, on: true });
  await until("dark for its category, also after the yes", isDark);
  ok("and it says why", (await mat()).dark.is === "class");
  await d("restart", "-t", "1", N.hall);
  await until("our program again", () => status(), 20);
  ok("our program starts again: dark for its category", await isDark());
  for (const g of groups) await post("/dark/classes", { group: g.group, on: false });
  await until("light when it is taken away", async () => !(await isDark()));
  const log = fs.readdirSync(path.join(out, "data/log")).map((f) => fs.readFileSync(path.join(out, "data/log", f), "utf8")).join("");
  ok("no name in the log", !Object.values(people).some((p) => p.last !== "" && log.includes(p.last)));
  say(log.split("\n").filter((l) => /"dark"|"hide"/.test(l)).map((l) => l.replace(/.*"code"/, "")).join(" | "));
} finally {
  await browser.close();
  await lab.clean();
}
say(lab.wrong === 0 ? "ALL OK" : `${lab.wrong} WRONG`);
process.exit(lab.wrong === 0 ? 0 : 1);
