// SPDX-License-Identifier: GPL-3.0-or-later
import assert from "node:assert/strict";
import http from "node:http";
import net from "node:net";
import type { AddressInfo } from "node:net";
import { test } from "node:test";
import { hallNet, hallOnly } from "../src/hallNet.ts";

test("the hall's network is a range, and a mistake in it stops the program", () => {
  const n = hallNet("192.168.1.0/24");
  assert.deepEqual(["192.168.1.7", "::ffff:192.168.1.7", "192.168.2.7", "10.0.0.1", "", "fe80::1"].map(n.has), [true, true, false, false, false, false]);
  assert.ok(hallNet("").has("10.0.0.1") && hallNet(undefined).has("10.0.0.1"));
  for (const bad of ["192.168.1.0", "192.168.1/24", "192.168.1.0/33", "192.168.1.0/0", "hall/24"]) assert.throws(() => hallNet(bad), /HALL_NET/);
});

test("a caller from another network is hung up on before it is heard; this computer never is", async (t) => {
  let heard = 0;
  const server = hallOnly(http.createServer((_, res) => void (heard++, res.end("x"))), { has: () => false });
  await new Promise<void>((done) => server.listen(0, done));
  t.after(() => server.close());
  const { port } = server.address() as AddressInfo;
  assert.equal(await (await fetch(`http://127.0.0.1:${String(port)}`)).text(), "x");
  assert.equal(heard, 1);
  // Seen as a caller from outside.
  const s = new net.Socket();
  Object.defineProperty(s, "remoteAddress", { value: "10.9.9.9" });
  server.emit("connection", s);
  assert.equal(s.destroyed, true);
  assert.equal(heard, 1);
});
