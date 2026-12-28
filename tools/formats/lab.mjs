// SPDX-License-Identifier: GPL-3.0-or-later
// Runs the real JudoShiai (image judoshiai-442, their release 4.4.2 unchanged) on a competition of
// made-up athletes, and talks to it as a timer and as a reader. Containers are called fmt-*.
import { execFile } from "node:child_process";
import fs from "node:fs";
import http from "node:http";
import net from "node:net";
import os from "node:os";
import path from "node:path";
import { promisify } from "node:util";
import { encode, reader, TYPE } from "../../src/wire.ts";

const run = promisify(execFile);
export const d = async (...a) => (await run("docker", a, { maxBuffer: 1 << 27 })).stdout.trim();
export const quiet = (...a) => d(...a).catch(() => "");
export const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
export async function until(what, f, seconds = 25) {
  for (const end = Date.now() + seconds * 1000; Date.now() < end; await sleep(200)) {
    const x = await Promise.resolve().then(f).catch(() => null);
    if (x) return x;
  }
  throw new Error(`waited too long: ${what}`);
}

/** One JudoShiai. `lane` 0-9 chooses the container's name and ports. A spec that is a path is a copy of that competition. */
export async function program(lane, spec, info = {}) {
  const name = `fmt-main${lane}`, web = 4500 + lane, tcp = 4510 + lane;
  await quiet("rm", "-f", name);
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "fmt-"));
  fs.writeFileSync(path.join(dir, "spec.json"), JSON.stringify([spec, info]));
  const file = typeof spec === "string";
  if (file) fs.copyFileSync(spec, path.join(dir, "in.shi"));
  fs.copyFileSync(new URL("make.py", import.meta.url), path.join(dir, "make.py"));
  await d("create", "--name", name, "-p", `127.0.0.1:${web}:8088`, "-p", `127.0.0.1:${tcp}:2310`, "--tmpfs", "/c", "--tmpfs", "/tmp", "-e", "DISPLAY=:9", "judoshiai-442", "sh", "-c",
    `mkdir -p /build/judoshiai /root/.local/share; ln -sfn /js/etc /build/judoshiai/etc; ${file ? "cp /make/in.shi /c/comp.shi" : "cp /js/etc/example.shi /c/comp.shi; python3 /make/make.py /make/spec.json /c/comp.shi"}; Xvfb :9 -screen 0 1280x800x24 & sleep 1; openbox & mkdir -p /tmp/out; cd /c; exec /build/judoshiai/obj-linux/judoshiai /c/comp.shi >/tmp/main.log 2>&1`);
  await d("cp", dir, `${name}:/make`);
  await d("start", name);
  fs.rmSync(dir, { recursive: true });
  // A connection for each question: the program closes them when it likes.
  const once = (body) => new Promise((done, fail) => {
    const q = http.request({ host: "127.0.0.1", port: web, path: "/json", method: "POST", agent: false, timeout: 30_000 }, (r) => {
      const parts = []; r.on("data", (x) => parts.push(x)); r.on("error", fail);
      r.on("end", () => { try { done(JSON.parse(Buffer.concat(parts).toString())); } catch (e) { fail(e); } });
    });
    q.on("error", fail); q.on("timeout", () => q.destroy(new Error("no answer"))); q.end(JSON.stringify({ pw: "", ...body }));
  });
  // It hangs up when it is too busy to answer: ask again. Nothing asked here does harm twice.
  const ask = async (body) => { for (let n = 0; ; n++) try { return await once(body); } catch (e) { if (n > 20) throw e; await sleep(300); } };
  const sql = async (cmd) => {
    const [head, ...rows] = await ask({ op: "sql", cmd });
    return rows.map((r) => Object.fromEntries(head.map((h, i) => [h, r[i]])));
  };
  await until("JudoShiai answers", () => ask({ op: "categories" }));
  const mats = new Map();
  /** Enters one result as a JudoTimer does, and waits for the receipt. winner: 1 = the first called. */
  const result = async (mat, category, match, winner, score = 0x10000, loser = 0, seconds = 65) => {
    let t = mats.get(mat);
    if (t === undefined) {
      const socket = net.connect(tcp, "127.0.0.1");
      const waiting = [];
      socket.on("data", reader((m) => { if (m.ok && m.type === TYPE.ACK) waiting.shift()?.(); }));
      socket.on("error", () => {});
      await new Promise((r) => socket.on("connect", r));
      socket.write(encode(5, TYPE.HELLO, 900 + mat, { application: 2, tatami: mat }));
      mats.set(mat, (t = { socket, waiting }));
    }
    const got = new Promise((done, fail) => { const late = setTimeout(() => fail(new Error(`no receipt ${category}#${match}`)), 8000); t.waiting.push(() => { clearTimeout(late); done(); }); });
    t.socket.write(encode(5, TYPE.RESULT, 900 + mat, { tatami: mat, category, match, minutes: seconds, blue_score: winner === 1 ? score : loser, white_score: winner === 1 ? loser : score }));
    await got;
  };
  const shot = async (file) => fs.writeFileSync(file, (await run("docker", ["exec", "-e", "DISPLAY=:9", name, "import", "-window", "root", "png:-"], { encoding: "buffer", maxBuffer: 1 << 26 })).stdout);
  const x = (cmd) => d("exec", "-e", "DISPLAY=:9", name, "sh", "-c", cmd);
  /** The program's own Results > Print All: the only place where it says who came where. */
  const results = async (many) => {
    await x(`W=$(xdotool search --name "JudoShiai - " | head -1); xdotool windowactivate --sync $W; xdotool windowmove $W 0 0 windowsize $W 1270 760; sleep 1; xdotool mousemove 389 45 click 1; sleep 0.7; xdotool mousemove 430 68 click 1`);
    await x(`xdotool search --sync --name "Choose a directory" >/dev/null; sleep 1; W=$(xdotool search --name "Choose a directory" | tail -1); xdotool windowmove $W 0 0 windowsize $W 1270 790; sleep 1; xdotool type /tmp/out/; sleep 1; xdotool key Return`);
    return until("the program wrote its results", async () => { const r = JSON.parse(await d("exec", name, "cat", "/tmp/out/results.json")); return r.length >= many ? r : null; }, 90);
  };
  const close = async () => { for (const m of mats.values()) m.socket.destroy(); await quiet("rm", "-f", name); };
  return { name, ask, sql, result, shot, results, x, close, draw: (cat) => ask({ op: "draw", cat }) };
}
export const MATCHES = "select category, number, blue, white, blue_score, white_score, blue_points, white_points, deleted, comment from matches order by category, number";
