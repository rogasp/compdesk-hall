// SPDX-License-Identifier: GPL-3.0-or-later
import assert from "node:assert/strict";
import { spawn, type ChildProcess } from "node:child_process";
import fs from "node:fs";
import http from "node:http";
import type { AddressInfo } from "node:net";
import os from "node:os";
import path from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";

const START = fileURLToPath(new URL("../src/start.ts", import.meta.url));
const run = (data: string, port: number, strip: number) => {
  const p = spawn(process.execPath, [START, "--no-browser", "--data", data, "--status-port", String(port), "--strip-port", String(strip)], { stdio: ["ignore", "pipe", "pipe"] });
  let said = "";
  for (const s of [p.stdout, p.stderr]) s.on("data", (d: Buffer) => (said += d.toString()));
  return { p, said: () => said, ended: new Promise<number | null>((done) => p.once("exit", done)) };
};
const free = () =>
  new Promise<number>((done) => {
    const s = http.createServer().listen(0, "127.0.0.1", () => {
      const { port } = s.address() as AddressInfo;
      s.close(() => done(port));
    });
  });
const until = async (ok: () => boolean) => {
  for (let i = 0; i < 200 && !ok(); i++) await new Promise((r) => setTimeout(r, 50));
  assert.ok(ok());
};

test("double-clicked twice, the second one leaves the first alone", async (t) => {
  const data = fs.mkdtempSync(path.join(os.tmpdir(), "hall-start-"));
  const started: ChildProcess[] = [];
  t.after(() => {
    for (const p of started) p.kill("SIGKILL");
    fs.rmSync(data, { recursive: true, force: true });
  });
  const [port, strip] = [await free(), await free()];
  const first = run(data, port, strip);
  started.push(first.p);
  await until(() => first.said().includes("Leave this window open"));
  const second = run(data, port, strip);
  started.push(second.p);
  assert.equal(await second.ended, 0);
  assert.match(second.said(), /already running/);
  assert.equal(first.p.exitCode, null);
  // The window is closed.
  first.p.kill("SIGHUP");
  assert.equal(await first.ended, 0);
});

test("another program on the port: says so in plain words, and does not start", async (t) => {
  const other = http.createServer((_, res) => res.end("hello")).listen(0, "127.0.0.1");
  t.after(() => other.close());
  await new Promise((r) => other.once("listening", r));
  const x = run(path.join(os.tmpdir(), "hall-never-made"), (other.address() as AddressInfo).port, 0);
  assert.equal(await x.ended, 1);
  assert.match(x.said(), /Another program on this computer uses port/);
  assert.equal(fs.existsSync(path.join(os.tmpdir(), "hall-never-made")), false);
});
