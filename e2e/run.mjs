// SPDX-License-Identifier: GPL-3.0-or-later
// The whole chain with the real JudoTimer: a local CompDesk cloud on PostgreSQL, the hall program and
// one timer per mat, each in its own container. Usage: node e2e/run.mjs [keep]
// Needs an image with the real programs, built unchanged (IMAGE, judoshiai-442) and ../compdesk.
import { execFile } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { promisify } from "node:util";

const run = promisify(execFile);
const here = path.dirname(import.meta.dirname);
const compdesk = path.resolve(here, "../compdesk");
/** The cloud under test, when it is in another folder. */
const source = path.resolve(process.env.COMPDESK ?? compdesk);
/** judoshiai-442 is the newest release (format 5), judoshiai-trial their unreleased 4.5 (format 7). */
const IMAGE = process.env.IMAGE ?? "judoshiai-442";
const out = path.join(here, "e2e/out", IMAGE);
const DB = "compdesk_hall_trial";
const N = { lan: "hall-trial-lan", wan: "hall-trial-wan", cloud: "hall-trial-cloud", hall: "hall-trial-hall", t: (m) => `hall-trial-timer${m}` };
const API = "http://127.0.0.1:4391/api";
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const d = async (...a) => (await run("docker", a, { maxBuffer: 1 << 26 })).stdout.trim();
const quiet = (...a) => d(...a).catch(() => "");
const say = (x) => console.log(`${new Date().toISOString().slice(11, 19)} ${x}`);
let wrong = 0;
const ok = (what, yes, more = "") => {
  if (!yes) wrong++;
  say(`${yes ? "ok   " : "WRONG"} ${what}${yes ? "" : ` ${more}`}`);
};
async function until(what, f, seconds = 40) {
  for (const end = Date.now() + seconds * 1000; Date.now() < end; await sleep(400)) {
    const x = await f().catch(() => null);
    if (x) return x;
  }
  throw new Error(`waited too long: ${what}`);
}

async function clean() {
  await quiet("rm", "-f", N.cloud, N.hall, N.t(1), N.t(2));
  await quiet("network", "disconnect", N.wan, "compdesk-postgres");
  await quiet("network", "rm", N.lan, N.wan);
  await quiet("exec", "compdesk-postgres", "psql", "-U", "compdesk", "-c", `DROP DATABASE IF EXISTS ${DB} WITH (FORCE)`);
}

let cookie = "";
async function api(method, url, body) {
  const res = await fetch(API + url, { method, headers: { cookie, ...(body ? { "content-type": "application/json" } : {}) }, ...(body ? { body: JSON.stringify(body) } : {}) });
  const text = await res.text();
  if (!res.ok) throw new Error(`${method} ${url}: ${res.status} ${text}`);
  if (res.headers.get("set-cookie")) cookie = res.headers.get("set-cookie").split(";")[0];
  return text === "" ? {} : JSON.parse(text);
}

async function startCloud() {
  await d("compose", "-f", path.join(compdesk, "compose.yaml"), "up", "-d", "postgres");
  await until("postgres", async () => (await d("exec", "compdesk-postgres", "psql", "-U", "compdesk", "-h", "127.0.0.1", "-c", "select 1").catch(() => "")) !== "");
  await clean();
  // No address translation: no internet from here, and announcements work as on a real hall network.
  for (const n of [N.lan, N.wan]) await d("network", "create", "-o", "com.docker.network.bridge.enable_ip_masquerade=false", n);
  await d("network", "connect", N.wan, "compdesk-postgres");
  await d("exec", "compdesk-postgres", "psql", "-U", "compdesk", "-c", `CREATE DATABASE ${DB}`);
  await d("run", "-d", "--name", N.cloud, "--network", N.wan, "-p", "127.0.0.1:4391:4320", "-v", `${source}:/app:ro`, "-w", "/app",
    "-e", "HOST=0.0.0.0", "-e", `DATABASE_URL=postgres://compdesk:compdesk_dev@compdesk-postgres:5432/${DB}`, "-e", "COMPDESK_SECRET=local-trial-secret-not-real-0123456789", "-e", "COMPDESK_DEV_MAIL=log",
    "node:slim", "node", "--import", "./closed/apps/cloud/src/resolveTs.ts", "closed/apps/cloud/src/main.ts");
  await until("cloud", async () => (await fetch("http://127.0.0.1:4391/health")).ok);
  await d("exec", N.cloud, "node", "--import", "./closed/apps/cloud/src/resolveTs.ts", "closed/apps/cloud/src/addOrganiser.ts", "trial@example.org", "Testbyns Judo", "Testbyns Open");
  await api("POST", "/auth/code", { email: "trial@example.org" });
  const code = await until("login code", async () => /\b(\d{6})\b/.exec((await run("docker", ["logs", N.cloud]).then((x) => x.stdout + x.stderr)).split("\n").filter((l) => l.includes("trial@example.org") || /NOT SENT|not sent/i.test(l)).at(-1) ?? "")?.[1]);
  await api("POST", "/auth/login", { email: "trial@example.org", code });
}

let eventId = "";
const e = (x) => `/events/${eventId}${x}`;
const POOL = "U13|F|-44";
const TREE = "U13|M|-42";
async function competition() {
  const id = await d("exec", "compdesk-postgres", "psql", "-U", "compdesk", "-d", DB, "-Atc", "select id from events limit 1");
  eventId = id;
  const today = new Date();
  await api("PATCH", e(""), { startsOn: today.toISOString().slice(0, 10), matCount: 2, judoshiaiMats: [1, 2] });
  const person = (name, club, sex, weight) => ({ name, club, country: "SE", birthYear: String(today.getFullYear() - 12), sex, weight });
  const boys = ["Örjan Provnamn", "Åke Testsson", "Émile Exempel", "Jörg Weiß", "Søren Prøve", "Milo Demo", "Nils Fiktiv", "Otto Påhitt", "Pål Mönster"];
  const girls = ["Ada Påhitt", "Bea Exempel", "Cleo Testdotter", "Dina Provnamn"];
  await api("POST", e("/entries/import"), { fileName: "made-up.csv", rows: [...boys.map((n, i) => person(n, ["Testbyns Judo", "Dojo Påhittet", "Exempel JK"][i % 3], "M", "-42")), ...girls.map((n, i) => person(n, ["Testbyns Judo", "Exempel JK"][i % 2], "F", "-44"))] });
  await api("PUT", e("/categories/classes"), { table: "se-tb-2026", classes: [{ ageClass: "U13", floating: false }] });
  await api("POST", e("/draws"), { key: TREE, format: "direct-repechage" });
  await api("POST", e("/draws"), { key: POOL });
  for (const [mat, key] of [TREE, POOL].entries()) await api("POST", e("/schedule/actions"), { action: "move", key, mat, index: 0 });
  await api("POST", e("/schedule/draft/save"));
}

const status = async () => JSON.parse(await d("exec", N.hall, "node", "-e", "fetch('http://127.0.0.1:4380/status.json').then(r=>r.text()).then(t=>console.log(t))"));
const journal = () => fs.readFileSync(path.join(out, "data/journal.jsonl"), "utf8").split("\n").filter(Boolean).map((l) => JSON.parse(l));
const matOf = async (mat) => (await status()).mats.find((m) => m.mat === mat);

/** The table at one mat: presses the real keys in the real timer. */
function table(mat) {
  const c = N.t(mat);
  let w = "";
  const x = (...a) => d("exec", "-e", "DISPLAY=:9", c, ...a);
  const key = async (...k) => {
    for (const one of k) {
      if (one.startsWith("menu:")) {
        await x("xdotool", "mousemove", "33", "32", "click", "1");
        await sleep(700);
        await x("xdotool", "mousemove", "78", one.slice(5), "click", "1");
      } else await x("xdotool", "key", one);
      await sleep(350);
    }
  };
  const shot = async (name) => fs.writeFileSync(path.join(out, `${name}.png`), (await run("docker", ["exec", "-e", "DISPLAY=:9", c, "import", "-window", "root", "png:-"], { encoding: "buffer", maxBuffer: 1 << 26 })).stdout);
  /** Yellow digits stand still. */
  const stands = async () => /#FFFF00/i.test(await x("sh", "-c", "import -window root -crop 74x130+856+330 png:- | convert png:- -format %c histogram:info:-"));
  const clock = async (go) => {
    for (let i = 0; i < 6; i++) {
      if ((await stands()) !== go) return;
      await x("xdotool", "key", "space");
      await sleep(500);
    }
    throw new Error(`mat ${mat}: the clock would not ${go ? "start" : "stop"}`);
  };
  return {
    key, shot, clock, stands, x,
    async start(ini = "") {
      await d("run", "-d", "--name", c, "--network", N.lan, "-e", "DISPLAY=:9", IMAGE, "sh", "-c",
        `${ini === "" ? "" : `mkdir -p /root/.local/share && printf '${ini}' > /root/.local/share/judotimer.ini; `}Xvfb :9 -screen 0 1100x700x24 & sleep 1; openbox & exec /build/judotimer/obj-linux/judotimer -t ${mat} >/tmp/timer.log 2>&1`);
    },
    async window() {
      await sleep(6000);
      w = (await x("xdotool", "search", "--onlyvisible", "--name", "^JudoTimer$")).split("\n")[0];
      await x("xdotool", "windowsize", w, "1100", "680");
      await sleep(500);
    },
    async focus() {
      await x("xdotool", "windowactivate", "--sync", w);
      await sleep(400);
    },
    /** Confirms "Start New Match?", which is what sends the result. */
    async confirm(name) {
      await key("0");
      await sleep(900);
      if (name) await shot(`${name}-confirm`);
      await x("xdotool", "key", "Return");
      await sleep(600);
    },
    async fight(...keys) {
      await this.focus();
      await clock(true);
      await sleep(1500);
      await clock(false);
      await key(...keys);
    },
  };
}

/** The match that ended with a lead before the time was up. */
let early = null;
/** What the table did, to compare with the cloud at the end: match id, the winner's name, method. */
const scored = [];
/**
 * What was pressed, who wins, and the method the timer can tell. The timer itself turns two waza-ari
 * into one ippon, and forgets a hansoku-make given from its menu (only the other side's ippon is
 * left), so both come as a plain ippon. The winner is right.
 */
const WAYS = {
  whiteIppon: [["F1"], "white", "ippon"],
  blueIppon: [["F5"], "blue", "ippon"],
  whiteTwo: [["F2", "F2"], "white", "ippon"],
  blueTwo: [["F6", "F6"], "blue", "ippon"],
  whiteOut: [["F4", "F4", "F4"], "blue", "hansoku-make"],
  // From the timer's own menu.
  blueDirect: [["menu:307"], "white", "ippon"],
  // "Switch sides" puts our blue on the white row; the first row's ippon is then our blue's.
  switched: [["F1"], "blue", "ippon", ["menu:383"]],
};
async function play(t, mat, way, { shot, hallDown } = {}) {
  const now = hallDown ?? (await until(`a match on mat ${mat}`, async () => (await matOf(mat)).current));
  const [keys, side, method, first] = WAYS[way];
  if (shot) await t.shot(`${shot}-names`);
  if (first) {
    // The first key or click only closes the window with the next match.
    await t.focus();
    await t.key("Down", ...first);
    await t.shot(`mat${mat}-switched`);
  }
  await t.fight(...keys);
  if (shot) await t.shot(shot);
  if (way === "blueDirect") await t.shot("mat1-direct");
  await t.confirm();
  scored.push({ matchId: now.matchId, winner: now[side], method, way });
  if (!hallDown) await until(`the result of ${now.matchId}`, async () => journal().some((l) => l.k === "result" && l.matchId === now.matchId), 40);
  await sleep(1200);
}

try {
  fs.rmSync(out, { recursive: true, force: true });
  fs.mkdirSync(path.join(out, "data"), { recursive: true });
  await startCloud();
  await competition();
  const { code } = await api("POST", e("/pairing-code"));
  say("cloud ready, competition saved, code made");
  await d("create", "--name", N.hall, "--network", N.lan, "-u", `${process.getuid()}:${process.getgid()}`, "-v", `${here}:/hall:ro`, "-v", `${path.join(out, "data")}:/data`, "-w", "/hall",
    "node:slim", "node", "--import", "./src/hooks.ts", "src/main.ts", "--cloud", `http://${N.cloud}:4320`, "--allow-http", "--data", "/data", "--code", code);
  await d("network", "connect", N.wan, N.hall);
  await d("start", N.hall);
  await until("the hall program online", async () => (await status()).cloud.state === "online");
  const [a, b] = [table(1), table(2)];
  await Promise.all([a.start(), b.start()]);
  await until("both timers", async () => (await status()).mats.every((m) => m.timers.length === 1));
  ok("both timers found the hall program without an address, each on its own mat", true);
  await Promise.all([a.window(), b.window()]);

  say("--- online");
  await Promise.all([
    play(a, 1, "blueIppon", { shot: "mat1-first" }).then(() => play(a, 1, "whiteTwo")),
    play(b, 2, "whiteIppon", { shot: "mat2-first" }).then(() => play(b, 2, "whiteOut", { shot: "mat2-shido" })),
  ]);
  await until("four in the cloud", async () => (await status()).unsent === 0);
  ok("four results in the cloud while online", (await inCloud()).size === 4);

  say("--- the internet is gone");
  await d("network", "disconnect", N.wan, N.hall);
  await Promise.all([
    play(a, 1, "whiteIppon").then(() => play(a, 1, "blueTwo")).then(() => play(a, 1, "blueIppon")),
    play(b, 2, "blueIppon"),
  ]);
  const off = await until("offline", async () => ((await status()).cloud.state === "offline" ? status() : null));
  ok("four results wait on disk, and the cloud has none of them", off.unsent === 4 && (await inCloud()).size === 4, JSON.stringify(off));

  say("--- the hall program is killed; both matches end while it is gone");
  const before = [await matOf(1), await matOf(2)].map((m) => m.current);
  await d("kill", N.hall);
  await Promise.all([play(a, 1, "whiteIppon", { hallDown: before[0] }), play(b, 2, "blueTwo", { hallDown: before[1] })]);
  await sleep(3000);
  const lines = journal().filter((l) => l.k === "result").length;
  await d("start", N.hall);
  await until("both results after the restart", async () => journal().filter((l) => l.k === "result").length === lines + 2, 60);
  await until("offline after the restart", async () => (await status()).cloud.state === "offline");
  ok("both results came after the restart, still without the internet", (await status()).unsent === 6);
  await play(a, 1, "blueIppon");
  ok("the mats go on by the map: eleven results on disk, seven of them not sent", journal().filter((l) => l.k === "result").length === 11, String(journal().filter((l) => l.k === "result").length));

  say("--- the internet is back");
  await d("network", "connect", N.wan, N.hall);
  await until("all sent", async () => (await status()).unsent === 0, 60);
  ok("all eleven in the cloud", (await inCloud()).size === 11, String((await inCloud()).size));

  say("--- to the end: mat 1 in short matches, mat 2 with golden score, and a lead when the time is not up");
  await Promise.all([
    (async () => {
      const ways = ["blueDirect", "switched", "whiteIppon", "blueTwo", "whiteOut"];
      for (let i = 0; ; i++) {
        await sleep(1500);
        const m = await matOf(1);
        if (m.current === null) break;
        await play(a, 1, ways[i % ways.length]);
      }
    })(),
    (async () => {
      // Three minutes on the real clock, equal; then golden score and a yuko for blue.
      const now = await until("a match on mat 2", async () => (await matOf(2)).current);
      await b.focus();
      await b.clock(true);
      await sleep(183_000);
      await b.shot("mat2-time-up");
      await b.key("9");
      await sleep(800);
      await b.shot("mat2-golden-question");
      // "Auto": the time limit comes from us.
      await b.x("xdotool", "mousemove", "169", "369", "click", "1");
      await sleep(1000);
      await b.key("space");
      await sleep(3000);
      await b.key("space", "F7");
      await b.shot("mat2-golden-yuko");
      await b.confirm("mat2-golden");
      scored.push({ matchId: now.matchId, winner: now.blue, method: "golden-score", way: "goldenYuko" });
      await until("the golden score result", async () => journal().some((l) => l.k === "result" && l.matchId === now.matchId), 40);
      await sleep(1500);
      early = await until("the last match on mat 2", async () => (await matOf(2)).current);
      await b.fight("F2");
      await b.confirm();
      await until("the early lead", async () => (await status()).turnedAway.length === 1);
    })(),
  ]);
  await until("all sent", async () => (await status()).unsent === 0, 60);
  await sleep(1500);

  const cloud = await inCloud();
  const results = journal().filter((l) => l.k === "result");
  ok(`every match the tables scored (${scored.length}) is in the cloud once, and nothing else`, cloud.size === scored.length && results.length === scored.length + 1 && new Set(scored.map((s) => s.matchId)).size === scored.length, `cloud ${cloud.size}, disk ${results.length}`);
  const differ = scored.filter((s) => cloud.get(s.matchId)?.winnerName !== s.winner || cloud.get(s.matchId)?.method !== s.method);
  ok("the winner's name in the cloud is the one scored, and the method is the one the timer can tell", differ.length === 0, JSON.stringify(differ.map((s) => [s, cloud.get(s.matchId)])));
  for (const s of scored) say(`      ${s.matchId.padEnd(18)} ${s.winner.padEnd(18)} ${s.way.padEnd(11)} cloud: ${cloud.get(s.matchId)?.winnerName}, ${cloud.get(s.matchId)?.method}`);
  const rows = await d("exec", "compdesk-postgres", "psql", "-U", "compdesk", "-d", DB, "-Atc", "select kind, conflict, count(*), count(distinct match_id) from match_results group by 1, 2");
  ok("the table: reported only, no conflict, one row per match", rows === `reported|f|${scored.length}|${scored.length}`, rows);
  const view = await api("GET", e("/schedule"));
  ok("mat 1 is done, mat 2 all but one", view.mats.map((m) => m.progress.total - m.progress.done).join() === "0,1", JSON.stringify(view.mats.map((m) => m.progress)));
  const s = await status();
  ok("a lead before the time was up moved nobody on, and the hall and the cloud give the same reason", s.turnedAway[0]?.matchId === early.matchId && s.turnedAway[0].reason === "not-over" && s.mats[1].undecided[0]?.reason === "not-over" && !cloud.has(early.matchId), JSON.stringify(s));
  const log = await d("exec", "compdesk-postgres", "psql", "-U", "compdesk", "-d", DB, "-Atc", "select detail->>'reason', detail->'score'->'white'->>'wazaAri' from audit_log where action = 'result.refused'");
  ok("the refused score can be read in the cloud's log", log === "not-over|1", log);
  ok("nothing else to look at in the hall", s.strays === 0 && s.refused.length === 0 && s.diskError === null);
  const places = await api("GET", e("/schedule"));
  say(`      stages: ${JSON.stringify(places.categories.map((c) => [c.key, c.stage]))}`);
  fs.writeFileSync(path.join(out, "status.json"), JSON.stringify(s, null, 1));
  fs.writeFileSync(path.join(out, "schedule.json"), JSON.stringify(view, null, 1));
} catch (x) {
  wrong++;
  console.error(x);
  for (const m of [1, 2]) await table(m).shot(`stopped-mat${m}`).catch(() => {});
} finally {
  for (const n of [N.hall, N.cloud]) fs.writeFileSync(path.join(out, `${n}.log`), await run("docker", ["logs", n], { maxBuffer: 1 << 26 }).then((x) => x.stdout + x.stderr, () => ""));
  if (!process.argv.includes("keep")) await clean();
  say(wrong === 0 ? "all ok" : `${wrong} WRONG`);
  process.exitCode = wrong === 0 ? 0 : 1;
}

/** Every finished match as the organiser's schedule shows it. */
async function inCloud() {
  const view = await api("GET", e("/schedule"));
  return new Map(view.mats.flatMap((m) => m.matches).filter((m) => m.result?.status === "done").map((m) => [`${m.category}#${m.match}`, m.result]));
}
