// SPDX-License-Identifier: GPL-3.0-or-later
// The guide from a new club to a published page, pressed in a real browser: the real
// JudoShiai, our program, a local cloud and the live page. Then the day: another competition is
// opened, the hall starts while it is open, the internet goes, and the page is closed.
// Usage: COMPDESK=../compdesk node e2e/guide.mjs [keep]
import { execFile, spawn } from "node:child_process";
import fs from "node:fs";
import { createRequire } from "node:module";
import path from "node:path";
import { promisify } from "node:util";
import * as lab from "./lab.mjs";
const { d, N, ok, out, quiet, say, sleep, sql, table, until, STATUS } = lab;

const source = path.resolve(process.env.COMPDESK ?? path.resolve(lab.here, "../compdesk"));
const { chromium } = createRequire(`${source}/package.json`)("@playwright/test");
const [WAN, CLOUD, EDGE, DB] = ["hall-follow-wan", "hall-follow-cloud", "hall-follow-edge", "compdesk_hall_follow"];
// What stands before the real cloud: of the sign-in, only these are reachable from outside.
const edge = `const http=require("http");const open=new Set(["code","login","logout","me","application"].map((x)=>"/api/auth/"+x));
http.createServer((q,r)=>{const p=q.url.split("?")[0];
if(/^\\/api\\/(admin|dev|auth)(\\/|$)/.test(p)&&!open.has(p)){console.log("REFUSED",q.method,p);r.writeHead(403);return r.end();}
const u=http.request({host:"${CLOUD}",port:4320,path:q.url,method:q.method,headers:q.headers},(a)=>{r.writeHead(a.statusCode,a.headers);a.pipe(r);});
u.on("error",()=>{r.writeHead(502);r.end();});q.pipe(u);}).listen(4320);`;
const [API, LIVE] = ["http://127.0.0.1:4491", "http://127.0.0.1:4493"];
const MAIL = "trial@example.org";
const shots = path.join(out, "guide");
const psql = (db, cmd) => d("exec", "compdesk-postgres", "psql", "-U", "compdesk", "-d", db, "-Atc", cmd);
const seen = async (slug) => { const r = await fetch(`${API}/api/live/${slug}`); return { status: r.status, text: await r.text() }; };

async function clean() {
  await lab.clean();
  await quiet("network", "disconnect", WAN, "compdesk-postgres");
  await quiet("network", "rm", WAN);
  await psql("compdesk", `DROP DATABASE IF EXISTS ${DB} WITH (FORCE)`).catch(() => {});
}
async function startCloud() {
  await d("network", "create", "-o", "com.docker.network.bridge.enable_ip_masquerade=false", WAN);
  await d("network", "connect", WAN, "compdesk-postgres");
  await psql("compdesk", `CREATE DATABASE ${DB}`);
  await d("run", "-d", "--name", CLOUD, "--network", WAN, "-p", "127.0.0.1:4491:4320", "-v", `${source}:/app:ro`, "-w", "/app",
    "-e", "HOST=0.0.0.0", "-e", `DATABASE_URL=postgres://compdesk:compdesk_dev@compdesk-postgres:5432/${DB}`, "-e", "COMPDESK_SECRET=local-trial-secret-not-real-0123456789", "-e", "COMPDESK_DEV_MAIL=log", "-e", `LIVE_URL=${LIVE}`,
    "node:slim", "node", "--import", "./closed/apps/cloud/src/resolveTs.ts", "closed/apps/cloud/src/main.ts");
  await d("run", "-d", "--name", EDGE, "--network", WAN, "node:slim", "node", "-e", edge);
  await until("the cloud", async () => (await fetch(`${API}/health`)).ok);
}
let used = "";
const code = () => until("the login code", async () => {
  const x = await promisify(execFile)("docker", ["logs", CLOUD]);
  const got = /\b(\d{6})\b/.exec((x.stdout + x.stderr).split("\n").filter((l) => l.includes(MAIL)).at(-1) ?? "")?.[1];
  return got === undefined || got === used ? null : (used = got);
});
/** The same file with another name and other athletes, made before JudoShiai is started with it. */
async function other() {
  await quiet("rm", "-f", "hall-follow-other");
  await d("run", "-d", "--name", "hall-follow-other", lab.IMAGE, "sleep", "30");
  await d("cp", path.join(out, "start.shi"), "hall-follow-other:/o.shi");
  await d("exec", "hall-follow-other", "python3", "-c", `import sqlite3
c=sqlite3.connect('/o.shi')
c.execute("update info set value='Träningstävling' where item='Competition'")
c.execute("update competitors set last='ANNAN'||\\"index\\"")
c.commit()`);
  await d("cp", "hall-follow-other:/o.shi", path.join(out, "other.shi"));
  await quiet("rm", "-f", "hall-follow-other");
}

const bad = [];
let page, live;
async function shot(name) {
  for (const [w, scheme] of [[375, "light"], [1280, "dark"]]) {
    await page.setViewportSize({ width: w, height: 800 });
    await page.emulateMedia({ colorScheme: scheme });
    const over = await page.evaluate(() => document.documentElement.scrollWidth - innerWidth);
    if (over > 0) bad.push(`${name} ${w}: ${over} too wide`);
    await page.screenshot({ path: path.join(shots, `${name}-${w}.png`), fullPage: true });
  }
}
const press = (id) => page.click(`#${id}:not([disabled])`, { timeout: 15_000 });
const head = (text, seconds = 25) => page.waitForFunction((t) => document.querySelector("h1")?.textContent.includes(t), text, { timeout: seconds * 1000 });
const note = (text, seconds = 25) => page.waitForFunction((t) => document.querySelector("main").textContent.includes(t), text, { timeout: seconds * 1000 });
const signIn = async () => { await page.fill("#email", MAIL); await press("do-code"); await head("Skriv koden"); await page.fill("#code", await code()); await press("do-login"); };
const hall = () => lab.startHall("--cloud", `http://${EDGE}:4320`, "--allow-http").then(() => d("network", "connect", WAN, N.hall));

let browser;
try {
  await clean();
  await lab.network();
  fs.rmSync(shots, { recursive: true, force: true });
  fs.mkdirSync(shots, { recursive: true });
  fs.rmSync(path.join(out, "data"), { recursive: true, force: true });
  await Promise.all([lab.prepare(), startCloud()]);
  await Promise.all([other(), hall()]);
  live = spawn(path.join(source, "closed/apps/live/node_modules/.bin/vite"), ["--port", "4493", "--host", "127.0.0.1"], { cwd: path.join(source, "closed/apps/live"), env: { ...process.env, CLOUD_URL: API }, stdio: "ignore" });
  browser = await chromium.launch();
  const context = await browser.newContext({ locale: "sv-SE" });
  page = await context.newPage();
  page.on("pageerror", (e) => bad.push(e.message));
  // While our own program is started again there is nobody to answer.
  let away = false;
  page.on("console", (m) => m.type() === "error" && !(away && m.text().includes("ERR_")) && bad.push(m.text()));

  await page.goto(STATUS);
  await head("Visa er tävling live");
  await shot("1-start");
  await press("go-find");
  await head("Vi letar efter JudoShiai");
  await shot("2-seek");
  await lab.startMain();
  await head("Vi hittade er tävling", 40);
  ok("JudoShiai is found by itself, with the right name", (await page.textContent("h2")) === "Testbyns Open");
  await shot("2-found");
  await press("go-account");
  await head("Vem är du");
  await signIn();
  await head("Er klubb");
  await page.fill("#name", "Testbyns Judo");
  await page.selectOption("#country", "FI");
  await shot("3-club");
  await press("do-club");
  await note("Godkänn villkoren");
  await page.check("#terms");
  await press("do-club");
  await head("Vi tittar på er klubb");
  await shot("3-waits");
  ok("nothing is sent before the choices", (await psql(DB, "select count(*) from events")).trim() === "0");

  // The club has taken the entries in CompDesk: the same competition must not be made once more.
  const { day } = (await (await fetch(`${STATUS}/guide.json`)).json()).program;
  const made = async (name, entries) => {
    const id = (await psql(DB, `insert into events (tenant_id, name, starts_on) select id, '${name}', '${day}' from tenants returning id`)).split("\n")[0].trim();
    await psql(DB, `insert into entries (tenant_id, event_id, first_name, last_name, club, country, birth_year, sex, weight, source) select tenant_id, id, 'Prov', 'Namn'||n, 'Klubb '||(n % 4), 'FI', 2000, 'F', '57', 'manual' from events, generate_series(1, ${entries}) n where id = '${id}'`);
    return id;
  };
  await made("Testbyns Knatteträff", 3);
  // Only a club that is approved can have made one in CompDesk.
  const waiting = await psql(DB, "select access_status from tenants");
  await psql(DB, "update tenants set access_status='approved'");
  await press("do-refresh");
  await head("Du är inloggad");
  await note("Vilken tävling är det");
  await shot("3-which");
  ok("another name on the same day: nothing is chosen for the club, and there is no way on", (await page.locator('[name="event"]:checked').count()) === 0 && (await page.locator("#go-show").isDisabled().catch(() => true)));
  await psql(DB, "update events set name = 'Testbyns Open' where name = 'Testbyns Knatteträff'");
  await page.reload();
  await head("Du är inloggad");
  await note("Är det här er tävling");
  await note("3 anmälda från 3 klubbar");
  await shot("3-same");
  const wanted = await psql(DB, "select id from events");
  ok("the same name: that one is chosen", (await page.getAttribute('[name="event"]:checked', "value")) === wanted.trim());
  await psql(DB, `update tenants set access_status='${waiting.trim()}'`);
  await press("go-show");
  await head("Vad ska publiken få se");
  await page.waitForSelector("#agree");
  ok("no way on without the agreement", await page.isDisabled("#do-choose"));
  await page.click("#read");
  await shot("4-show");
  await page.check("#agree");
  await press("do-choose");
  await head("Nu provar vi hela vägen");
  await press("do-test");
  await head("Allt fungerar");
  await shot("5-test");
  ok("the same competition with its entries, and no second one", (await psql(DB, "select e.id, e.followed, (select count(*) from entries x where x.event_id = e.id) from events e")).trim() === `${wanted.trim()}|t|3`);
  const preview = await page.getAttribute(`a[target=_blank][href^="${LIVE}/"]`, "href");
  const slug = new URL(preview).pathname.slice(1);
  ok("before Publish nobody can see it", (await seen(slug)).status === 404);
  const look = await context.newPage();
  look.on("pageerror", (e) => bad.push(e.message));
  await look.goto(preview);
  await look.waitForSelector("nav", { timeout: 15_000 }).catch(async (e) => { await look.screenshot({ path: path.join(shots, "6-wrong.png") }); say(`${look.url()} ${(await look.innerText("body")).slice(0, 300)}`); throw e; });
  await look.getByRole("status").first().waitFor({ timeout: 5_000 });
  await look.screenshot({ path: path.join(shots, "6-live-page.png") });
  await look.close();
  await note("Klubben måste godkännas");
  await press("go-day");
  await note("Livesidan är stängd");
  await press("do-open");
  await note("Klubben måste godkännas");
  await shot("6-waits");
  ok("a club that waits cannot publish", (await seen(slug)).status === 404);
  await psql(DB, "update tenants set access_status='approved'");
  await press("do-open");
  await note("Visar live");
  const first = await seen(slug);
  const names = (await sql(`select last, birthyear from competitors where deleted&1=0`));
  const kids = names.filter((r) => Number(r[1]) > 2010).map((r) => r[0]);
  ok("published, and no child's last name is in what everyone can get", first.status === 200 && kids.length > 3 && kids.every((n) => !first.text.includes(n)), String(first.status));
  await shot("7-day");

  // Another competition, in the middle of the day.
  await lab.startMain("", "other.shi");
  await note("En annan tävling är öppen", 40);
  await shot("8-other");
  await sleep(4000);
  const kept = await seen(slug);
  ok("the page keeps the right competition, and has nothing of the other", kept.text.includes("PROVNAMN") && !/ANNAN|Träningstävling/.test(kept.text));
  away = true;
  await hall();
  away = false;
  await note("En annan tävling är öppen", 40);
  await sleep(4000);
  ok("nor after our program was started while it was open", !/ANNAN/.test((await seen(slug)).text) && (await psql(DB, "select count(*) from followed_classes where content::text ~ 'ANNAN'")) === "0");
  await lab.startMain();
  await note("Visar live", 40);
  await lab.correct(1, 10001, 1, "first");
  await until("the result is on the page", async () => JSON.parse((await seen(slug)).text).classes.some((c) => c.done > 0), 25);
  ok("the right one again: it goes on by itself, with the new result", (await table()).length > 10);

  await d("network", "disconnect", WAN, N.hall);
  await note("Inget internet", 40);
  await shot("9-offline");
  await d("network", "connect", WAN, N.hall);
  await note("Visar live", 40);

  await press("change");
  await head("Vem är du");
  await signIn();
  await head("Du är inloggad");
  await press("go-show");
  await press("kids-none");
  await shot("10-change");
  await press("do-choose");
  await note("Visar live");
  await until("no name of a child", async () => !(await seen(slug)).text.includes('"Ada"'), 20);
  ok("changed to no names for children", true);
  await press("do-close");
  await press("ask-no");
  await press("do-close");
  await shot("11-close");
  await press("ask-yes");
  await note("Livesidan är stängd");
  ok("closed: as if it was never there", (await seen(slug)).status === 404);
  await press("do-open");
  await note("Visar live");
  await until("signed out", async () => (await (await fetch(`${STATUS}/guide.json`)).json()).account.is === "out", 10);
  await press("do-close");
  await press("ask-yes");
  await note("Livesidan är stängd");
  await press("do-open");
  await note("Visar live");
  await press("do-close");
  await press("ask-yes");
  await note("Livesidan är stängd");
  ok("the computer opened what it had closed, and closed it, without a sign-in", (await psql(DB, "select count(*) from audit_log where actor like 'device:%' and action like 'live-page.%'")) === "3");
  await page.goto(`${STATUS}#start`);
  for (const l of ["de", "fr", "es", "en"]) {
    await page.selectOption("#lang", l).catch(() => {});
    for (const h of ["find", "show", "test", "day"]) { await page.evaluate((x) => (location.hash = x), h); await sleep(150); await shot(`lang-${l}-${h}`); }
    await page.evaluate(() => (location.hash = "start"));
    await sleep(300);
  }
  const at = (p) => d("exec", EDGE, "node", "-e", `fetch("http://localhost:4320${p}",{method:"POST"}).then((r)=>console.log(r.status))`);
  ok("nothing the program needs was closed from outside", !(await d("logs", EDGE)).includes("REFUSED"));
  ok("the rest of the sign-in is", (await Promise.all(["/api/auth/support", "/api/auth/code/", "/api/admin/auth/code", "/api/dev/mailbox"].map(at))).every((x) => x.trim() === "403"));
  ok("no errors in the browser, nothing too wide", bad.length === 0, bad.slice(0, 6).join(" | "));
} catch (e) {
  ok("the trial went through", false, String(e?.stack ?? e).slice(0, 900));
  await page?.screenshot({ path: path.join(shots, "stopped.png"), fullPage: true }).catch(() => {});
  say(bad.join(" | "));
} finally {
  await browser?.close();
  live?.kill();
  if (!process.argv.includes("keep")) await clean();
}
