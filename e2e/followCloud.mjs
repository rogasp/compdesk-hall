// SPDX-License-Identifier: GPL-3.0-or-later
// The followed competition all the way to CompDesk (S2.38): the real JudoShiai, our program and a
// local cloud on PostgreSQL, each in its own container. Results come in as a JudoTimer sends them.
// Usage: COMPDESK=../compdesk node e2e/followCloud.mjs [keep] [live]
import { execFile } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { promisify } from "node:util";
import * as lab from "./lab.mjs";
const { ask, d, N, ok, out, quiet, say, sleep, sql, status, table, until } = lab;

const source = path.resolve(process.env.COMPDESK ?? path.resolve(lab.here, "../compdesk"));
const [WAN, CLOUD, DB] = ["hall-follow-wan", "hall-follow-cloud", "compdesk_hall_follow"];
const API = "http://127.0.0.1:4491";
const psql = (db, cmd) => d("exec", "compdesk-postgres", "psql", "-U", "compdesk", "-d", db, "-Atc", cmd);
let cookie = "";
let eventId = "";
async function api(method, url, body) {
  const res = await fetch(`${API}/api${url}`, { method, headers: { cookie, ...(body ? { "content-type": "application/json" } : {}) }, ...(body ? { body: JSON.stringify(body) } : {}) });
  if (!res.ok) throw new Error(`${method} ${url}: ${res.status} ${await res.text()}`);
  if (res.headers.get("set-cookie")) cookie = res.headers.get("set-cookie").split(";")[0];
  const text = await res.text();
  return text === "" ? {} : JSON.parse(text);
}
const cloud = () => api("GET", `/events/${eventId}/followed`);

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
    "-e", "HOST=0.0.0.0", "-e", `DATABASE_URL=postgres://compdesk:compdesk_dev@compdesk-postgres:5432/${DB}`, "-e", "COMPDESK_SECRET=local-trial-secret-not-real-0123456789", "-e", "COMPDESK_DEV_MAIL=log",
    "node:slim", "node", "--import", "./closed/apps/cloud/src/resolveTs.ts", "closed/apps/cloud/src/main.ts");
  await until("the cloud", async () => (await fetch(`${API}/health`)).ok);
  await d("exec", CLOUD, "node", "--import", "./closed/apps/cloud/src/resolveTs.ts", "closed/apps/cloud/src/addOrganiser.ts", "trial@example.org", "Testbyns Judo", "Testbyns Open");
  await api("POST", "/auth/code", { email: "trial@example.org" });
  const logs = async () => { const x = await promisify(execFile)("docker", ["logs", CLOUD]); return x.stdout + x.stderr; };
  const code = await until("the login code", async () => /\b(\d{6})\b/.exec((await logs()).split("\n").filter((l) => l.includes("trial@example.org")).at(-1) ?? "")?.[1]);
  await api("POST", "/auth/login", { email: "trial@example.org", code });
  eventId = await psql(DB, "select id from events limit 1");
  await api("PATCH", `/events/${eventId}`, { matCount: 2, followed: true });
}

/** The same table from both sides: JudoShiai's own, and what the cloud shows. */
async function theirs() {
  const people = new Set((await sql(`select "index" from competitors where deleted&1=0`)).map((r) => Number(r[0])));
  const one = (x) => (people.has(Number(x)) ? Number(x) : null);
  return (await table()).filter((r) => (Number(r[8]) & 1) === 0).map((r) => {
    const [a, b] = [Number(r[6]), Number(r[7])];
    return [Number(r[0]), Number(r[1]), one(r[2]), one(r[3]), a === b ? null : a > b ? 1 : 2, Math.max(a, b)].join();
  }).sort();
}
const ours = (v) => v.classes.flatMap((c) => c.matches.map((m) => [c.class, m.number, m.first, m.second, m.winner, m.points].join())).sort();
async function same(what, seconds = 20) {
  const from = Date.now();
  const want = JSON.stringify(await theirs());
  let got = "";
  await until(what, async () => (got = JSON.stringify(ours(await cloud()))) === want, seconds).catch(() => {});
  if (ok(`${what}: the cloud has the same ${JSON.parse(want).length} matches as JudoShiai`, got === want, `see ${out}`)) say(`      after ${((Date.now() - from) / 1000).toFixed(1)} s`);
  else fs.writeFileSync(path.join(out, "differs.json"), JSON.stringify({ want: JSON.parse(want), got: JSON.parse(got || "[]") }, null, 1));
}
const result = async (mat, category, match, who) => {
  const said = await lab.correct(mat, category, match, who);
  await until(`${category}#${match}`, async () => (await table()).some((r) => Number(r[0]) === category && Number(r[1]) === match && Number(r[who === "first" ? 6 : 7]) > 0), 10);
  return said;
};

try {
  await clean();
  await lab.network();
  await Promise.all([lab.prepare(4), startCloud()]);
  fs.rmSync(path.join(out, "data"), { recursive: true, force: true });
  await Promise.all([lab.startMain(), lab.startHall("--cloud", `http://${CLOUD}:4320`, "--allow-http")]);
  await d("network", "connect", WAN, N.hall);
  await until("JudoShiai is read", async () => (await status()).matches > 10);
  ok("nothing is sent before the hall is paired", (await status()).cloud.state === "not-paired" && (await cloud()).program === null);
  const { code } = await api("POST", `/events/${eventId}/pairing-code`);
  await lab.press("/pair", { code });
  await same("first time");
  const v = await cloud();
  say(`      program "${v.program}", ${v.classes.length} classes; mats ${JSON.stringify(v.mats.map((m) => [m.mat, m.next.length]))}`);
  ok("the next matches of both mats are there", v.mats.length === 2 && v.mats.every((m) => m.next.length > 0));

  // The score while it happens (S2.35), from a real JudoTimer.
  const t1 = lab.timer(1);
  await t1.start();
  await t1.window();
  const live = async () => (await api("GET", `/events/${eventId}/followed/live`)).mats.find((m) => m.mat === 1);
  await until("the hall listens to the timer, and it has its match", async () => ((m) => m?.link === "up" && m.match !== null)((await status()).mats.find((m) => m.mat === 1)));
  await sleep(1000);
  await t1.focus();
  await t1.clock(true);
  // The first match has no time in the timer.
  await sleep(1200);
  await t1.clock(false);
  await t1.key("F1");
  await t1.confirm();
  await t1.focus();
  await t1.clock(true);
  const on = await until("the match is live in the cloud", async () => ((x) => (x?.phase === "live" && x.running ? x : null))(await live()), 20);
  const line = (await ask({ op: "matches", tatami: 1 }))[0];
  const cat = (await sql(`select "index" from categories where category='${line.category}' and deleted=0`))[0];
  ok("the match on the mat is the first in JudoShiai's own list", on.class === Number(cat[0]) && on.number === Number(line.number), JSON.stringify([on, line]));
  const waits = [];
  for (const k of ["F6", "F2", "F6"]) {
    const before = JSON.stringify([(await live()).first, (await live()).second]);
    const from = Date.now();
    await t1.x("xdotool", "key", k);
    const pressed = Date.now();
    await until(`${k} is seen`, async () => ((x) => JSON.stringify([x?.first, x?.second]) !== before)(await live()), 5);
    waits.push(`${Date.now() - pressed}-${Date.now() - from}`);
  }
  say(`      from the key to the cloud, ms: ${waits.join(", ")}`);
  const c1 = await live();
  await sleep(3000);
  const c2 = await live();
  ok("the clock goes in the cloud", c1.clock - c2.clock >= 2 && c1.clock - c2.clock <= 4, `${c1.clock} ${c2.clock}`);
  await t1.shot("live-timer");
  say(`      ${JSON.stringify(c2)}`);
  await d("network", "disconnect", WAN, N.hall);
  await until("no old score without internet", async () => (await live())?.phase === "lost", 14);
  ok("the hall is silent: in progress, without a score", (await live()).first === undefined);
  await d("network", "connect", WAN, N.hall);
  await until("the score is back", async () => (await live())?.phase === "live", 15);
  ok("the score is back by itself", true);
  await d("kill", N.t(1));
  await until("the timer is gone", async () => (await live())?.phase === "lost", 14);
  ok("the timer died: in progress, without a score", true);

  // `live` as an argument: only the score.
  if (!process.argv.includes("live")) {
  for (const n of [1, 2, 3, 4]) await result(1, 10001, n, n % 2 ? "first" : "second");
  await same("four results");
  await result(1, 10001, 2, "first");
  await same("a corrected result");

  await d("network", "disconnect", WAN, N.hall);
  await result(1, 10001, 5, "first");
  await result(2, 10002, 1, "second");
  await until("the hall knows it has no internet", async () => (await status()).cloud.state === "offline");
  const cut = await status();
  ok("without internet the hall still follows JudoShiai", cut.program.link === "ok" && cut.done === (await table()).filter((r) => Number(r[6]) + Number(r[7]) > 0).length);
  await d("network", "connect", WAN, N.hall);
  await same("internet is back");

  await d("kill", N.hall);
  await result(1, 10001, 6, "second");
  await d("start", N.hall);
  await same("our program was killed and started again");

  await d("stop", "-t", "2", N.main);
  await d("kill", N.hall);
  const before = JSON.stringify(ours(await cloud()));
  await d("start", N.hall);
  await until("our program again", async () => (await status()).cloud.state === "online", 30);
  await sleep(4000);
  const alone = await cloud();
  ok("JudoShiai is off and our program is new: nothing is taken away", JSON.stringify(ours(alone)) === before && alone.classes.length === 6);
  await until("the fault is seen by us", async () => (await cloud()).hall.faults.some((f) => f.code.startsWith("JS-")), 25);
  ok("CompDesk sees that JudoShiai is off", true);
  // A copy without any result: JudoShiai is right, also when it goes back.
  await lab.startMain();
  await same("JudoShiai is opened with the draw only", 30);

  // Two whole classes (S2.39): the bracket says who meets whom, and the places come as in JudoShiai.
  const klass = async (n) => (await cloud()).classes.find((c) => c.class === n);
  const CLASSES = [[1, 10001], [2, 10002]];
  for (const [, n] of CLASSES) {
    const c = await klass(n);
    ok(`${n}: a checked format for ${c.count} athletes, no place before a match`, c.bracket !== null && c.bracket.length === c.matches.length && c.places.length === 0, `format ${c.system}/${c.table}`);
  }
  await Promise.all(CLASSES.map(async ([mat, n]) => {
    for (let i = 0; i < 40; i++) {
      const next = (await table()).find((r) => Number(r[0]) === n && Number(r[2]) > 1 && Number(r[3]) > 1 && Number(r[6]) + Number(r[7]) === 0);
      if (next === undefined) return;
      await result(mat, n, Number(next[1]), (Number(next[1]) * 7 + n) % 3 === 0 ? "second" : "first");
    }
  }));
  await same("two classes are played");
  await d("exec", N.main, "mkdir", "-p", "/tmp/out");
  const x = (cmd) => d("exec", "-e", "DISPLAY=:9", N.main, "sh", "-c", cmd);
  await x(`W=$(xdotool search --name "JudoShiai - " | head -1); xdotool windowactivate --sync $W; xdotool windowmove $W 0 0 windowsize $W 1270 760; sleep 1; xdotool mousemove 389 45 click 1; sleep 0.7; xdotool mousemove 430 68 click 1`);
  await x(`timeout 20 xdotool search --sync --name "Choose a directory" >/dev/null; sleep 1; W=$(xdotool search --name "Choose a directory" | tail -1); xdotool windowmove $W 0 0 windowsize $W 1270 790; sleep 1; xdotool type /tmp/out/; sleep 1; xdotool key Return`);
  const printed = await until("JudoShiai's own list of results", async () => JSON.parse(await d("exec", N.main, "cat", "/tmp/out/results.json")), 40);
  fs.writeFileSync(path.join(out, "results.json"), JSON.stringify(printed, null, 1));
  for (const [, n] of CLASSES) {
    const c = await klass(n);
    const by = new Map(c.matches.map((m) => [m.number, m]));
    const end = (m, won) => (m.first <= 1 || m.second <= 1 ? (won ? Math.max(m.first, m.second) : 1) : (m.winner === 1) === won ? m.first : m.second);
    let [sides, bad] = [0, 0];
    for (const b of c.bracket) for (const side of ["first", "second"]) {
      const f = b[side];
      const from = f && ("winnerOf" in f ? end(by.get(f.winnerOf), true) : "loserOf" in f ? end(by.get(f.loserOf), false) : null);
      if (from === null) continue;
      sides++;
      if ((by.get(b.number)[side] ?? 1) !== from) bad++;
    }
    ok(`${n}: ${sides} sides of later matches are who the bracket says`, bad === 0 && (sides > 0 || c.system === 1), `${bad} are not`);
    say(`      places ${c.places.map((p) => `${p.place}:${p.athlete}`).join(" ")}`);
    const name = n === 10001 ? "Trial A8" : "Trial B5";
    const theirs = new Map((printed.find((p) => p.category === name)?.competitors ?? []).map((p) => [p.ix, p.pos]));
    ok(`${n}: ${c.places.length} places are JudoShiai's own`, theirs.size > 0 && c.places.length >= 3 && c.places.every((p) => theirs.get(p.athlete) === p.place), JSON.stringify([...theirs]));
    say(`      JudoShiai gives ${theirs.size} places`);
  }

  }
  const kept = await d("exec", "compdesk-postgres", "pg_dump", "-U", "compdesk", "-d", DB, "--data-only");
  ok("no child's last name and no year of birth is in the cloud", !/LILLPROV|PROVDOTTER|MÖNSTER|TESTLUND|DEMOBERG|"born"/.test(kept) && kept.includes("PROVNAMN") && kept.includes("Cleo"));
  if (!process.argv.includes("live")) {
  const log = await psql(DB, "select action, count(*) from audit_log where action like 'followed.%' group by 1 order by 1");
  ok("the correction is in the log", /followed\.corrected\|[1-9]/.test(log) && /followed\.started\|1/.test(log), log);
  say(`      ${log.replaceAll("\n", ", ")}`);
  }
} catch (e) {
  console.error(e);
  await lab.timer(1).shot("stopped-timer").catch(() => {});
  process.exitCode = 1;
} finally {
  fs.writeFileSync(path.join(out, "hall.log"), await quiet("logs", N.hall));
  fs.writeFileSync(path.join(out, "cloud.log"), await quiet("logs", CLOUD));
  if (!process.argv.includes("keep")) await clean();
  say(lab.wrong === 0 && process.exitCode === undefined ? "all ok" : "WRONG");
  if (lab.wrong > 0) process.exitCode = 1;
}
