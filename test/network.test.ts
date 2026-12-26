// SPDX-License-Identifier: GPL-3.0-or-later
import assert from "node:assert/strict";
import http from "node:http";
import type { AddressInfo } from "node:net";
import { afterEach, test } from "node:test";
import { Cloud, cloudAddress, pair } from "../src/cloud.ts";
import { Hall } from "../src/hall.ts";
import { statusOf, statusServer } from "../src/status.ts";
import { Store } from "../src/store.ts";
import { Timers } from "../src/timers.ts";
import { FakeTimer, folder, IPPON, ME, other, ready, stored, until, WHITE } from "./help.ts";

const open: (() => void)[] = [];
afterEach(() => {
  for (const f of open.splice(0)) f();
});
const quiet = () => {};

async function hallOnNet(hall: Hall) {
  const timers = new Timers(hall, quiet, quiet);
  const port = await timers.listen(0, false);
  open.push(() => timers.close());
  const timer = (mat: number, address?: string, format?: 5 | 7) => {
    const t = new FakeTimer(port, address, format);
    open.push(() => t.socket.destroy());
    t.hello(mat);
    return t;
  };
  return { timers, port, timer };
}

test("a timer gets its mat's match with names, times and holds, gives the result, gets a receipt and the next", async () => {
  const { hall } = ready();
  const { timer } = await hallOnNet(hall);
  // The first hello can come before the timer knows its mat.
  const t = timer(0);
  t.hello(2);
  await until(() => t.got.length === 1);
  assert.deepEqual(
    ["tatami", "category", "match", "match_time", "pin_ippon", "pin_wazaari", "pin_yuko", "cat_1", "blue_1", "white_1", "blue_2"].map((k) => t.last?.[k]),
    [2, 10_000, 1, 240, 20, 10, 5, "U18 −66 kg", "Åsa Provnamn 21\t\t\tTestbyns Judo", "Åsa Provnamn 22\t\t\tTestbyns Judo", "Åsa Provnamn 23\t\t\tTestbyns Judo"],
  );
  t.result(2, 0, IPPON);
  await until(() => t.acks === 1 && t.got.length === 2);
  assert.equal(t.last?.["match"], 2);
  assert.equal(hall.unsent[0]?.matchId, "C2#m1");
  assert.deepEqual(hall.unsent[0]?.verdict, { ok: true, winner: "blue", method: "ippon" });
});

test("each timer is answered in the format it speaks, both at the same time", async () => {
  const { hall } = ready();
  const { timer } = await hallOnNet(hall);
  const [released, coming] = [timer(1, undefined, 5), timer(2, undefined, 7)];
  await until(() => released.got.length === 1 && coming.got.length === 1);
  assert.equal(released.last?.["blue_1"], "Åsa Provnamn 11\t\t\tTestbyns Judo");
  assert.equal(coming.last?.["abrv_1"], "U18 −66 kg");
  released.result(1, IPPON, 0);
  coming.result(2, IPPON, 0);
  await until(() => released.acks === 1 && coming.acks === 1);
  assert.equal(hall.taken, 2);
});

test("no receipt while the disk does not take the result; then the same result is taken once", async () => {
  const { hall, store } = ready();
  const { timers, timer } = await hallOnNet(hall);
  const t = timer(1);
  await until(() => t.got.length === 1);
  const append = store.append.bind(store);
  store.append = () => {
    throw new Error("no space left");
  };
  t.result(1, IPPON, 0);
  await until(() => timers.diskError !== null);
  assert.equal(t.acks, 0);
  assert.equal(hall.taken, 0);
  store.append = append;
  t.result(1, IPPON, 0);
  t.result(1, IPPON, 0);
  await until(() => t.acks === 2);
  assert.equal(hall.taken, 1);
});

test("one timer per mat: a second computer waits, and gets the mat when the first has gone", async () => {
  const { hall } = ready();
  const { timer } = await hallOnNet(hall);
  const one = timer(1);
  await until(() => one.got.length === 1);
  const two = timer(1, "127.0.0.2");
  const other = timer(2, "127.0.0.3");
  await until(() => other.got.length === 1);
  await new Promise((r) => setTimeout(r, 50));
  assert.equal(two.got.length, 0);
  one.socket.destroy();
  await until(() => two.got.length === 1);
});

test("the same computer again gets its mat at once, and its old result is still taken", async () => {
  const { hall } = ready();
  const { timer } = await hallOnNet(hall);
  const one = timer(1);
  await until(() => one.got.length === 1);
  const again = timer(1);
  await until(() => again.got.length === 1);
  one.result(1, IPPON, 0);
  await until(() => one.acks === 1 && again.last?.["match"] === 2);
});

test("a program with another message format is refused with its name; a result for an unknown match is kept", async () => {
  const { hall } = ready();
  const { timers, port, timer } = await hallOnNet(hall);
  const old = new FakeTimer(port);
  old.socket.write(other(6));
  await until(() => old.closed);
  assert.match(timers.refused.get("127.0.0.1")?.text ?? "", /format 6/);
  const t = timer(1);
  await until(() => t.got.length === 1);
  assert.equal(timers.refused.size, 0);
  t.result(1, IPPON, 0, { category: 10_005, match: 7 });
  await until(() => t.acks === 1);
  assert.equal(hall.strays.length, 1);
  assert.equal(hall.taken, 0);
});

/** Answers as the cloud's device API does. */
async function fakeCloud() {
  const c = { up: true, mode: [1, 2], rev: "1", loseAnswer: false, status: 200, saved: new Map<string, string>(), posts: 0, poison: "" };
  const server = http.createServer((req, res) => {
    if (!c.up) return void req.socket.destroy();
    let body = "";
    req.on("data", (d: Buffer) => (body += d.toString()));
    req.on("end", () => {
      const say = (code: number, x: object) => res.writeHead(code, { "content-type": "application/json" }).end(JSON.stringify(x));
      const url = req.url ?? "";
      if (url === "/api/devices/pair") {
        const b = JSON.parse(body) as { code: string; allMats?: boolean };
        return b.code === "123456" && b.allMats === true ? say(201, { token: "t", deviceId: "d", eventId: "e" }) : say(401, {});
      }
      if (c.status !== 200 || req.headers.authorization !== "Bearer t") return say(c.status === 200 ? 401 : c.status, {});
      if (url === "/api/device/me") return say(200, { ...ME, judoshiaiMats: c.mode, name: "x" });
      if (url === "/api/device/queue-rev") return say(200, { queueRev: c.rev });
      if (url.startsWith("/api/device/package")) return say(200, stored(Number(url.at(-1)), `d${url.at(-1) ?? ""}`));
      const { results } = JSON.parse(body) as { results: { id: string; matchId: string; mat: number }[] };
      c.posts++;
      if (results.some((r) => r.matchId === c.poison)) return say(400, {});
      const answers = results.map((r) => {
        if (!c.mode.includes(r.mat)) return { ...r, outcome: "refused", reason: "mode-off" };
        const outcome = c.saved.has(r.matchId) ? "already" : "saved";
        c.saved.set(r.matchId, r.id);
        return { ...r, outcome };
      });
      if (c.loseAnswer) return void req.socket.destroy();
      say(200, { results: answers, queueRev: c.rev });
    });
  });
  await new Promise<void>((done) => server.listen(0, "127.0.0.1", done));
  open.push(() => {
    server.closeAllConnections();
    server.close();
  });
  return Object.assign(c, { url: `http://127.0.0.1:${String((server.address() as AddressInfo).port)}` });
}

test("pairs with a code, keeps the packages, and sends each result once through outages", async () => {
  const c = await fakeCloud();
  const dir = folder();
  const store = new Store(dir);
  const hall = new Hall(store);
  await assert.rejects(pair(store, c.url, "000000", "Hall"));
  await pair(store, c.url, "123456", "Hall");
  const cloud = new Cloud(store, hall, quiet, quiet);
  await cloud.round();
  assert.equal(cloud.state, "online");
  hall.take(hall.serve(1)?.slot ?? 0, "T", WHITE);
  c.up = false;
  await cloud.round();
  assert.equal(cloud.state, "offline");
  hall.take(hall.serve(1)?.slot ?? 0, "T", WHITE);
  assert.equal(hall.serve(1)?.bout.matchId, "C1#m3");
  store.close();

  // Restarted without the internet: everything is there.
  const store2 = new Store(dir);
  const hall2 = new Hall(store2);
  const cloud2 = new Cloud(store2, hall2, quiet, quiet);
  await cloud2.round();
  assert.equal(hall2.serve(1)?.bout.matchId, "C1#m3");
  assert.equal(hall2.unsent.length, 2);
  // The cloud takes them, but its answer is lost on the way.
  c.up = true;
  c.loseAnswer = true;
  await cloud2.round();
  assert.equal(hall2.unsent.length, 2);
  c.loseAnswer = false;
  await cloud2.round();
  assert.equal(hall2.unsent.length, 0);
  assert.deepEqual([...c.saved.keys()], ["C1#m1", "C1#m2"]);
  const posts = c.posts;
  await cloud2.round();
  assert.equal(c.posts, posts, "nothing is sent twice after the answer");
});

test("mode off: the result waits; one the cloud cannot read does not stop the others; an ended pairing keeps all", async () => {
  const c = await fakeCloud();
  const store = new Store(folder());
  const hall = new Hall(store);
  await pair(store, c.url, "123456", "Hall");
  const cloud = new Cloud(store, hall, quiet, quiet);
  await cloud.round();
  hall.take(hall.serve(1)?.slot ?? 0, "T", WHITE);
  hall.take(hall.serve(2)?.slot ?? 0, "T", WHITE);
  c.mode = [2];
  await cloud.round();
  assert.deepEqual(hall.unsent.map((r) => r.mat), [1]);
  c.mode = [1, 2];
  hall.take(hall.serve(2)?.slot ?? 0, "T", WHITE);
  c.poison = "C1#m1";
  await cloud.round();
  assert.deepEqual(hall.turnedAway.map((x) => x.answer.reason), ["not-understood"]);
  assert.ok(c.saved.has("C2#m2"));
  hall.take(hall.serve(2)?.slot ?? 0, "T", WHITE);
  c.status = 401;
  await cloud.round();
  assert.equal(cloud.state, "unpaired");
  assert.equal(hall.unsent.length, 1);
});

test("the cloud's address must be https, except on this computer", () => {
  assert.equal(cloudAddress("https://example.org/x"), "https://example.org");
  assert.equal(cloudAddress("http://localhost:4320"), "http://localhost:4320");
  assert.throws(() => cloudAddress("http://example.org"));
});

test("the status page answers only to this computer, pairs only from its own form, and shows names as text", async () => {
  const { hall } = ready();
  hall.setMe({ ...ME, eventName: "<script>x</script>" });
  const { timers } = await hallOnNet(hall);
  const cloud = new Cloud(new Store(folder()), hall, quiet, quiet);
  const codes: string[] = [];
  const server = statusServer(() => statusOf(hall, timers, cloud), (code) => {
    codes.push(code);
    return Promise.resolve();
  });
  await new Promise<void>((done) => server.listen(0, "127.0.0.1", done));
  open.push(() => {
    server.closeAllConnections();
    server.close();
  });
  const port = (server.address() as AddressInfo).port;
  const ask = (method: string, path: string, headers: Record<string, string> = {}, body = "") =>
    new Promise<{ code: number; text: string }>((done, fail) => {
      const req = http.request({ host: "127.0.0.1", port, method, path, headers }, (res) => {
        let text = "";
        res.on("data", (d: Buffer) => (text += d.toString()));
        res.on("end", () => done({ code: res.statusCode ?? 0, text }));
      });
      req.on("error", fail);
      req.end(body);
    });
  const home = await ask("GET", "/");
  assert.equal(home.code, 200);
  assert.ok(!home.text.includes("<script>"));
  assert.equal((await ask("GET", "/", { host: "evil.example" })).code, 403);
  assert.equal((await ask("POST", "/pair", { origin: "https://evil.example" }, "code=1")).code, 403);
  assert.equal((await ask("POST", "/pair", { origin: `http://127.0.0.1:${String(port)}` }, "code=123-456")).code, 303);
  assert.deepEqual(codes, ["123-456"]);
});
