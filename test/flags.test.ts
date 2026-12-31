// SPDX-License-Identifier: GPL-3.0-or-later
import assert from "node:assert/strict";
import fs from "node:fs";
import { test } from "node:test";
import type { AddressInfo } from "node:net";
import { flagOf } from "../src/flags.ts";
import { ISO_BY_SPORT } from "../src/file/countries.ts";
import { followStatusServer } from "../src/followStatus.ts";
import { Listening } from "../src/listening.ts";
import { Strip } from "../src/strip.ts";
import { folder, until } from "./help.ts";
import { clockBytes, FakeProgram, labelBytes, LiveTimer, matchBytes } from "./listen.help.ts";

test("one flag for a country, however its code is written, and none when it is not known", () => {
  for (const [code, flag] of Object.entries({ SWE: "se", SE: "se", " swe ": "se", GER: "de", DEU: "de", SUI: "ch", CHE: "ch", ENG: "gb-eng", KOS: "xk", IJF: "", "": "", XX: "", "../": "", Sweden: "" })) assert.equal(flagOf(code), flag, code);
  // Every country we have a code for has its picture, and nothing in one can run.
  for (const iso of ISO_BY_SPORT.values()) assert.equal(flagOf(iso), iso);
  const folder = new URL("../vendor/flags/", import.meta.url);
  for (const f of fs.readdirSync(folder).filter((x) => x.endsWith(".svg"))) assert.ok(!/<script|\son\w+=|javascript:|<foreignObject/i.test(fs.readFileSync(new URL(f, folder), "utf8")), f);
});

const A = { last: "PROVNAMN", first: "Örjan", club: "Testbyns Judo", born: 2000 };
const B = { last: "PÅHITT", first: "Ada", club: "Exempel JK", born: 1999 };
test("on the strip with more than one country, or as the organiser says, and never for a hidden person", async (t) => {
  const [program, timer] = [new FakeProgram([A, B]), new LiveTimer()];
  timer.hello = [matchBytes(5, "Trial A8", A, B), labelBytes(5, 131), labelBytes(5, 132), clockBytes(5, 240)];
  const data = folder();
  const options = { data, children: "full" as const, version: "0.1.0", cloud: "", internet: ["127.0.0.1:1"], ports: { questions: await program.listen(), live: await timer.listen() }, find: false };
  const h = new Listening(options);
  const strip = new Strip((mat) => h.view(mat));
  await strip.listen(0, "127.0.0.1");
  const status = followStatusServer(h, () => ({ port: 0, ok: true, addresses: [], watching: new Map() }));
  await new Promise<void>((done) => status.listen(0, "127.0.0.1", done));
  const [at, url] = [strip.server, status].map((s) => `http://127.0.0.1:${String((s.address() as AddressInfo).port)}`) as [string, string];
  t.after(() => {
    h.close();
    strip.close();
    status.close();
    program.close();
    timer.close();
  });
  h.change("127.0.0.1", null, "1=127.0.0.1");
  await until(() => Object.keys(h.core.state.athletes).length === 2 && h.view(1).phase === "live");
  const flags = () => {
    const v = h.view(1);
    return "first" in v ? [v.first.flag, v.second.flag] : null;
  };
  const post = async (x: unknown) => ((await (await fetch(`${url}/flags`, { method: "POST", headers: { origin: url }, body: JSON.stringify(x) })).json()) as { error: string | null }).error;
  assert.deepEqual(flags(), [undefined, undefined]);
  assert.equal(await post({ show: "always" }), null);
  assert.deepEqual(flags(), ["se", "se"]);
  assert.equal(await post({ show: "sometimes" }), "choice");
  assert.equal(await post({ show: "auto" }), null);
  program.tables.athletes[2]![4] = "FIN";
  await until(() => flags()?.[1] === "fi", 9000);
  assert.deepEqual(flags(), ["se", "fi"]);
  h.hidden.hide(h.core.state.athletes["2"]!, h.core.state.info);
  assert.deepEqual(flags(), ["se", undefined]);
  assert.equal(await post({ show: "never" }), null);
  assert.deepEqual(flags(), [undefined, undefined]);
  // Kept, and not lost when the connections are changed.
  h.change("127.0.0.1", null, "1=127.0.0.1");
  assert.equal((JSON.parse(fs.readFileSync(`${data}/settings.json`, "utf8")) as { flags: string }).flags, "never");
  for (const base of [at, url]) {
    const r = await fetch(`${base}/flag/se.svg`);
    assert.deepEqual([r.status, r.headers.get("content-type")], [200, "image/svg+xml"]);
    await r.body?.cancel();
    for (const bad of ["zz", "..%2fLICENSE", "LICENSE"]) assert.equal((await fetch(`${base}/flag/${bad}.svg`)).status, 404);
  }
});
