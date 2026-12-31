// SPDX-License-Identifier: GPL-3.0-or-later
import assert from "node:assert/strict";
import fs from "node:fs";
import type { AddressInfo } from "node:net";
import os from "node:os";
import path from "node:path";
import { test, type TestContext } from "node:test";
import type { StripView } from "../src/follow.ts";
import { Looks } from "../src/looks.ts";
import { clean, MAX_BYTES, SCENES } from "../src/page/template.js";
import { BUILT_IN, builtIn, whole } from "../src/page/templates.js";
import { LOOK_ROWS } from "../src/page/lookTexts.js";
import { Strip } from "../src/strip.ts";

const code = (f: () => unknown): string => {
  try {
    f();
  } catch (e) {
    return (e as { code: string }).code;
  }
  return "";
};
const DOT = "data:image/png;base64,iVBORw0KGgo=";
type Any = Record<string, any>;
const made = (change: (x: Any) => void): Any => {
  const x = structuredClone(builtIn("standard")) as Any;
  change(x);
  return x;
};
const folder = (t: TestContext) => {
  const d = fs.mkdtempSync(path.join(os.tmpdir(), "looks-"));
  t.after(() => fs.rmSync(d, { recursive: true, force: true }));
  return d;
};

test("the templates that come with the program are whole, and named in every language", () => {
  const names = new Set<string>();
  for (const id of BUILT_IN) {
    const x = builtIn(id, (k) => (names.add(k), k));
    assert.deepEqual(clean(x), JSON.parse(JSON.stringify(x)), id);
    for (const s of SCENES) assert.ok((x.scenes[s] ?? []).length > 0, `${id} ${s}`);
  }
  const rows = LOOK_ROWS as Record<string, string[]>;
  for (const k of names) {
    const [side, rest] = k.split(".");
    const key = side === "white" || side === "blue" ? `look.n.${rest ?? ""}` : `look.n.${k}`;
    assert.ok(rows[key], key);
  }
  for (const [k, row] of Object.entries(rows)) assert.ok(row.length === 5 && row.every((x) => x !== ""), k);
});

test("a template from a stranger can only say how things look", () => {
  assert.equal(code(() => clean(null)), "not-a-template");
  assert.equal(code(() => clean({ format: "something else" })), "not-a-template");
  assert.equal(code(() => clean(made((x) => (x.scenes.live[0].type = "script")))), "object");
  assert.equal(code(() => clean(made((x) => (x.scenes.live[0].fill.color = "url(http://x)")))), "color");
  assert.equal(code(() => clean(made((x) => (x.scenes.live[0].x = "1px")))), "number");
  assert.equal(code(() => clean(made((x) => delete x.scenes.live[0].w))), "missing");
  assert.equal(code(() => clean(made((x) => (x.scenes.live = [])))), "empty");
  assert.equal(code(() => clean(made((x) => (x.scenes.live = Array(121).fill(x.scenes.live[0]))))), "many");
  const picture = (data: string) => made((x) => {
    x.images = { a: data, unused: DOT };
    x.scenes.live.push({ type: "image", x: 0, y: 0, w: 10, h: 10, images: ["a"], onload: "alert(1)", src: "http://x" });
  });
  for (const bad of ["http://example.org/a.png", "data:image/svg+xml;base64,AAAA", "data:text/html;base64,AAAA"]) assert.equal(code(() => clean(picture(bad))), "image", bad);
  const ok = clean(picture(DOT));
  assert.deepEqual(Object.keys(ok.images), ["a"]);
  assert.deepEqual(ok.scenes["live"]?.at(-1), { type: "image", x: 0, y: 0, w: 10, h: 10, images: ["a"] });
  assert.equal(code(() => clean(picture(`data:image/png;base64,${"A".repeat(MAX_BYTES)}`))), "big");
});

test("a mat keeps its template after a new start, and a broken one gives the strip as it always was", (t) => {
  const d = folder(t);
  const a = new Looks(d);
  assert.deepEqual(a.of(1), { look: null, paused: false });
  const id = a.save(null, made((x) => (x.name = "Our own")));
  a.use(1, id);
  const { look } = a.of(1);
  assert.ok(look !== null && a.shown(look)?.includes("Our own"));
  assert.equal(new Looks(d).of(1).look, look);
  a.save(id, made((x) => (x.name = "Our own, changed")));
  assert.notEqual(a.of(1).look, look, "another key, so that the strip fetches it again");
  // A built-in one is never written over.
  const copy = a.save("gala", made((x) => (x.name = "Gala, ours")));
  assert.ok(!BUILT_IN.includes(copy));
  a.pause(2, true);
  assert.equal(a.of(2).paused, true);
  assert.ok(a.of(2).look !== null, "the pause is drawn also without a choice");

  fs.writeFileSync(path.join(d, "looks", `${id}.json`), '{"half":');
  assert.deepEqual(new Looks(d).of(1), { look: null, paused: false });
  fs.writeFileSync(path.join(d, "looks.json"), "[");
  assert.deepEqual(new Looks(d).of(1), { look: null, paused: false });

  a.remove(id);
  assert.deepEqual(a.of(1), { look: null, paused: false });
  assert.ok(!fs.existsSync(path.join(d, "looks", `${id}.json`)));
  a.remove("gala");
  assert.ok(a.text("gala") !== null);
});

test("the strip's address gives only the templates that a mat has", async (t) => {
  const looks = new Looks(folder(t));
  const view: StripView = { phase: "none" };
  const strip = new Strip(() => view, looks);
  await strip.listen(0, "127.0.0.1");
  t.after(() => strip.close());
  const at = `http://127.0.0.1:${String((strip.server.address() as AddressInfo).port)}`;
  looks.use(1, "gala");
  const gala = looks.of(1).look ?? "";
  looks.use(1, "tv");
  const tv = looks.of(1).look ?? "";
  assert.equal((await fetch(`${at}/look/${gala}.json`)).status, 404);
  const res = await fetch(`${at}/look/${tv}.json`);
  assert.equal(res.status, 200);
  assert.equal(clean(await res.json()).format, builtIn("tv").format);
  for (const p of ["/look", "/looks.json", "/look/file.json", "/look.js", "/look/save"]) assert.equal((await fetch(at + p)).status, 404, p);
  assert.match((await fetch(`${at}/mat/1`)).headers.get("content-security-policy") ?? "", /img-src 'self' data:/);
});

test("the logos are kept once, and an older template gets the scene for no matches", (t) => {
  const x = made((x) => {
    x.images = { a: DOT, b: DOT };
    x.sponsors = ["a"];
  });
  assert.deepEqual([clean(x).sponsors, Object.keys(clean(x).images)], [["a"], ["a"]]);
  assert.equal(code(() => clean(made((y) => (y.sponsors = ["gone"])))), "image");
  assert.equal(code(() => clean(made((y) => (y.sponsors = Array(31).fill("a"))))), "many");
  const old = made((y) => {
    delete y.scenes.idle;
    delete y.sponsors;
    for (const o of y.scenes.pause) delete o.sponsors;
  });
  const looks = new Looks(folder(t));
  const kept = JSON.parse(looks.text(looks.save(null, old)) ?? "") as Any;
  assert.ok(kept["scenes"].idle.length > 0 && kept["scenes"].pause.some((o: Any) => o["sponsors"] === true));
  // Taken away by the organiser: stays away.
  const none = made((y) => (y.scenes.idle = []));
  assert.deepEqual(clean(whole(none)).scenes["idle"], []);
  assert.deepEqual([whole(null), whole({ scenes: 1 })], [null, { scenes: 1 }]);
  assert.equal(looks.of(1).look, null);
  assert.ok(looks.of(1, true).look !== null, "also a mat without a choice says that there are no matches");
});
