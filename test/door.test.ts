// SPDX-License-Identifier: GPL-3.0-or-later
import assert from "node:assert/strict";
import http from "node:http";
import type { AddressInfo } from "node:net";
import { test, type TestContext } from "node:test";
import { door } from "../src/door.ts";

async function ask(t: TestContext, code: string | undefined, clock?: () => number) {
  const guard = door(code, clock);
  const server = http.createServer((req, res) => void (guard.opens(req, res) && res.end("page")));
  await new Promise<void>((done) => server.listen(0, "127.0.0.1", done));
  t.after(() => server.close());
  const port = (server.address() as AddressInfo).port;
  return (host: string, given?: string) =>
    new Promise<{ status: number; asks: boolean }>((done, fail) => {
      const auth = given === undefined ? {} : { authorization: `Basic ${Buffer.from(`any:${given}`).toString("base64")}` };
      http.get({ port, path: "/", headers: { host, ...auth } }, (res) => {
        res.resume();
        done({ status: res.statusCode ?? 0, asks: res.headers["www-authenticate"] !== undefined });
      }).on("error", fail);
    });
}

test("without a code the page is for this computer only", async (t) => {
  assert.equal(door(undefined).host, "127.0.0.1");
  assert.equal(door("").host, "127.0.0.1");
  const get = await ask(t, undefined);
  assert.equal((await get("localhost:4380")).status, 200);
  assert.deepEqual(await get("192.168.1.20:4380"), { status: 403, asks: false });
});

test("with a code the hall's network may ask, and only the code opens, from this computer too", async (t) => {
  const get = await ask(t, "gul:Åkerbär 27");
  assert.deepEqual(await get("192.168.1.20:4380"), { status: 401, asks: true });
  assert.equal((await get("localhost:4380")).status, 401);
  assert.equal((await get("compdesk.local:4380", "gul:Åkerbär 28")).status, 401);
  assert.equal((await get("compdesk.local:4380", "")).status, 401);
  assert.equal((await get("compdesk.local:4380", "gul:Åkerbär 27")).status, 200);
});

test("a short code is refused, and ten wrong ones make everyone wait a minute", async (t) => {
  assert.throws(() => door("1234567"), /at least 8/);
  let now = 0;
  const get = await ask(t, "right-code", () => now);
  for (let i = 0; i < 10; i++) assert.equal((await get("pi", "wrong-code")).status, 401);
  assert.equal((await get("pi", "right-code")).status, 429);
  now = 60_000;
  assert.equal((await get("pi", "right-code")).status, 200);
});
