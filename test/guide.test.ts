// SPDX-License-Identifier: GPL-3.0-or-later
import assert from "node:assert/strict";
import fs from "node:fs";
import http from "node:http";
import type { AddressInfo } from "node:net";
import { describe, test, type TestContext } from "node:test";
import { FAULTS } from "../src/faults.ts";
import { followStatusServer } from "../src/followStatus.ts";
import { dayOf } from "../src/guide.ts";
import { Listening } from "../src/listening.ts";
import { folder, until } from "./help.ts";
import { FakeProgram } from "./listen.help.ts";

type Json = Record<string, unknown>;
const PEOPLE = Array.from({ length: 10 }, (_, i) => ({ last: `PROVNAMN${String(i)}`, first: i === 0 ? "Ada" : "Test", club: "Testbyns Judo", born: i === 0 ? 2015 : 2000 }));
const OTHERS = PEOPLE.map((p, i) => ({ ...p, last: `ANNAN${String(i)}` }));

/** CompDesk as an organiser meets it. */
class Cloud {
  calls: { what: string; body: Json; cookie: string }[] = [];
  classes = new Map<number, { digest: string; content: { name: string; childAge: number; athletes: { first: string; last: string }[]; matches: unknown[] } }>();
  approved = true;
  mayOpen = false;
  disconnected = false;
  canOpen = true;
  /** Clubs that have not accepted, or null for a CompDesk that does not ask. */
  missing: { id: string; name: string }[] | null = null;
  termsVersion = "t1";
  events: Json[] = [];
  page: Json | null = null;
  down = false;
  readonly server = http.createServer((req, res) => {
    let text = "";
    req.on("data", (d: Buffer) => (text += d.toString()));
    req.on("end", () => {
      if (this.down) return void req.socket.destroy();
      const body = (text === "" ? {} : JSON.parse(text)) as Json;
      const what = `${req.method ?? ""} ${(req.url ?? "").replace("/api", "").split("?")[0] ?? ""}`;
      const cookie = req.headers.cookie ?? "";
      this.calls.push({ what, body, cookie });
      const say = (code: number, x: unknown, head = {}) => void res.writeHead(code, { "content-type": "application/json", ...head }).end(JSON.stringify(x));
      const settings = this.page === null ? null : { children: this.page["children"], childAge: this.page["childAge"], stream: (this.page["show"] as Json)["stream"], open: this.page["open"], url: "http://live.test/x", mayOpen: this.mayOpen };
      if (what === "POST /auth/code") return say(200, {});
      if (what === "GET /live-agreement") return say(200, { version: "v1", title: "T", points: ["p"], rest: "r", link: "http://site.test/data-processing/" });
      if (what === "POST /auth/login") return body["code"] === "123456" ? say(200, { tenants: this.approved ? [{ id: "c1", name: "Klubben" }] : [] }, { "set-cookie": "s=1; Path=/" }) : say(401, { error: "wrong-or-expired-code" });
      if (what === "POST /devices/pair") return say(201, { token: "t", deviceId: "d", eventId: body["code"] });
      if (what === "POST /device/followed/page") {
        if (this.disconnected || req.headers.authorization !== "Bearer t") return say(401, {});
        if (body["open"] === true && !this.mayOpen) return say(409, { error: "sign-in-needed" });
        this.mayOpen = body["open"] === false;
        this.page = { ...this.page, open: body["open"] };
        return say(200, { ...settings, open: body["open"], mayOpen: this.mayOpen });
      }
      if (what === "POST /device/followed/live") return say(200, { outcome: "saved" });
      if (what === "POST /device/followed") {
        const [list, changed] = [body["classes"] as { class: number; digest: string }[] | null, body["changed"] as { digest: string; content: { class: number; name: string; childAge: number; athletes: { first: string; last: string }[]; matches: unknown[] } }[]];
        for (const c of changed) this.classes.set(c.content.class, c);
        return say(200, { outcome: "saved", settings, missing: (list ?? []).filter((c) => this.classes.get(c.class)?.digest !== c.digest).map((c) => c.class) });
      }
      if (what === "GET /live/x") return say(200, { classes: [...this.classes].map(([n, c]) => ({ class: n, all: c.content.matches.length, done: 0 })) });
      if (cookie !== "s=1") return say(401, { error: "not-signed-in" });
      if (what === "GET /auth/me") return say(200, { email: "a@example.org", tenantIds: this.approved ? ["c1"] : [], signup: this.approved ? null : { application: this.applied }, ...(this.missing === null ? {} : { terms: { version: this.termsVersion, links: { terms: "http://site.test/terms/", dataProcessing: "http://site.test/data-processing/", privacy: "javascript:alert(1)" }, missing: this.missing } }) });
      if (what.endsWith("/agreement")) {
        if (body["version"] !== "t1") return say(409, { error: "terms-changed" });
        this.missing = (this.missing ?? []).filter((c) => c.id !== what.split("/")[2]);
        return say(201, {});
      }
      if (what === "POST /auth/application") return (this.applied = { tenantId: "c1", organisation: String(body["organisation"]), status: "waiting" }), say(201, {});
      if (what === "GET /tenants/c1/same-day-events") return say(200, [{ id: "old", name: "Testbyns Open", entries: 84, clubs: 11, followed: false, drawn: false }]);
      if (what === "POST /tenants/c1/followed-events" && body["eventId"] !== undefined) return body["eventId"] === "drawn" ? say(409, { error: "has-draws" }) : say(201, { id: body["eventId"] });
      if (what === "POST /tenants/c1/followed-events") {
        const e = this.events.find((x) => x["name"] === body["name"] && x["startsOn"] === body["startsOn"]) ?? { id: `EV${String(this.events.length + 1)}`, ...body };
        if (!this.events.includes(e)) this.events.push(e);
        return say(201, { id: e["id"] });
      }
      if (what.endsWith("/pairing-code")) return say(201, { code: what.split("/")[2] });
      if (what.endsWith("/live-page/open") || what.endsWith("/live-page/close")) {
        if (!this.canOpen) return say(409, { error: "not-open-yet" });
        if (!this.approved && what.endsWith("open")) return say(409, { error: "not-approved" });
        this.mayOpen = false;
        this.page = { ...this.page, open: what.endsWith("open") };
        return say(200, this.page);
      }
      if (what.startsWith("PUT")) {
        if (this.page === null && body["agreement"] !== "v1") return say(409, { error: "agreement-changed" });
        this.page = { slug: "x", url: "http://live.test/x", previewKey: "k", canOpen: this.canOpen && this.approved, approved: this.approved, open: false, agreement: { version: "v1" }, ...this.page, show: body["show"], children: body["children"], childAge: body["childAge"] };
        return say(200, this.page);
      }
      if (/^GET \/events\/[^/]+$/.test(what)) return say(200, { tenantId: "c1" });
      if (what.startsWith("GET /events/")) return say(200, this.page);
      say(404, {});
    });
  });
  applied: { tenantId: string; organisation: string; status: string } | null = null;
}
const SHOW = { mats: true, tree: true, results: true, stream: true };
const at = (s: http.Server) => `http://127.0.0.1:${String((s.address() as AddressInfo).port)}`;

async function hall(t: TestContext) {
  const [program, cloud, data] = [new FakeProgram(PEOPLE), new Cloud(), folder()];
  const named = (name: string, date = "2027-03-20") => (program.tables.info = [["item", "value"], ["Competition", name], ["Date", date], ["NumTatamis", "1"]]);
  const people = (list: typeof PEOPLE) => void program.tables.athletes.splice(1, 99, ...list.map((p, i) => [String(i + 2), p.last, p.first, p.club, "SWE", String(p.born), "Trial A8"]));
  people(PEOPLE);
  named("Testbyns Open");
  program.tables.matches.push(["10001", "1", "2", "3", "0", "0", "0", "0"]);
  await new Promise<void>((done) => cloud.server.listen(0, "127.0.0.1", done));
  const ports = { questions: await program.listen(), live: 1 };
  const closing: (() => void)[] = [];
  const start = async () => {
    const h = new Listening({ data, children: "first", version: "0.1.0", cloud: at(cloud.server), internet: [], ports, find: false });
    const page = followStatusServer(h, () => ({ port: 4382, ok: true, addresses: ["10.0.0.1"], watching: new Map() }));
    await new Promise<void>((done) => page.listen(0, "127.0.0.1", done));
    const url = at(page);
    const close = () => (h.close(), page.closeAllConnections(), void page.close());
    closing.push(close);
    return {
      h, url, close,
      press: async (what: string, body: Json = {}) => ((await (await fetch(`${url}/guide/${what}`, { method: "POST", headers: { origin: url }, body: JSON.stringify(body) })).json()) as { error: string | null }).error,
      now: async () => (await (await fetch(`${url}/guide.json`)).json()) as { program: { ok: boolean; name: string; day: string | null; matches: number }; account: { is: string; owner: string | null; missing: string[] }; terms: { terms: string; privacy: string } | null; other: boolean; open: boolean; shows: string | null; steps: { id: string; state: string; code?: string }[]; testing: boolean; page: Json | null },
    };
  };
  t.after(() => {
    for (const c of closing) c();
    program.close();
    cloud.server.closeAllConnections();
    cloud.server.close();
  });
  const x = await start();
  x.h.change("127.0.0.1", null, "");
  await until(() => x.h.core.state.program.link === "ok");
  const signIn = async (y = x) => {
    assert.equal(await y.press("code", { email: " A@Example.org " }), null);
    assert.equal(await y.press("login", { code: "123 456" }), null);
  };
  const choose = (more: Json = {}, y = x) => y.press("choose", { show: SHOW, children: "first", childAge: 13, agreed: "v1", ...more });
  const sent = () => cloud.calls.filter((c) => c.what === "POST /device/followed");
  return { ...x, start, program, cloud, data, named, people, signIn, choose, sent };
}
const ready = async (x: Awaited<ReturnType<typeof hall>>) => {
  await x.signIn();
  assert.equal(await x.choose(), null);
  await until(() => x.h.cloud?.whole === true);
};
const code = (x: { h: Listening }) => x.h.core.faults.map((f) => f.code);

// They mostly wait, each for its own programs.
describe("the guide", { concurrency: 4 }, () => {
test("it asks which competition it is, and takes the one with the entries", async (t) => {
  const x = await hall(t);
  const same = async () => (await fetch(`${x.url}/same-day.json?club=c1`)).json() as Promise<{ id: string }[]>;
  assert.deepEqual(await same(), []);
  await x.signIn();
  assert.deepEqual((await same()).map((e) => e.id), ["old"]);
  assert.ok(x.cloud.calls.some((c) => c.what === "GET /tenants/c1/same-day-events"));
  assert.equal(await x.choose({ event: "drawn" }), "has-draws");
  assert.equal(x.h.pairedTo?.eventId, undefined);
  assert.equal(await x.choose({ event: "old" }), null);
  assert.equal(x.h.pairedTo?.eventId, "old");
  assert.equal(x.cloud.events.length, 0);
});
test("a separate one is made once, also when the button is pressed again after a fault", async (t) => {
  const x = await hall(t);
  await x.signIn();
  assert.equal(await x.choose({ event: "new", agreed: "older" }), "agreement-changed");
  assert.equal(await x.choose({ event: "new", agreed: "older" }), "agreement-changed");
  const made = x.cloud.calls.filter((c) => c.what === "POST /tenants/c1/followed-events");
  assert.deepEqual([made.length, made[0]?.body["anew"], made[0]?.body["agreement"]], [1, true, "older"]);
});
test("nothing leaves the hall before the agreement and the choices", async (t) => {
  const x = await hall(t);
  assert.deepEqual([(await x.now()).program.name, (await x.now()).program.day, (await x.now()).account.is], ["Testbyns Open", "2027-03-20", "out"]);
  assert.equal(await x.choose(), "signed-out");
  await x.press("code", { email: "a@example.org" });
  assert.equal(await x.press("login", { code: "999999" }), "wrong-or-expired-code");
  await x.signIn();
  assert.equal(await x.choose({ agreed: "" }), "agreement-needed");
  assert.equal(await x.choose({ agreed: "older" }), "agreement-changed");
  await new Promise((r) => setTimeout(r, 1500));
  assert.equal(x.sent().length, 0);
  assert.doesNotMatch(JSON.stringify(x.cloud.calls), /PROVNAMN/);
  assert.equal(await x.choose(), null);
  await until(() => x.h.cloud?.whole === true);
  const order = x.cloud.calls.map((c) => c.what);
  assert.ok(order.lastIndexOf("PUT /events/EV1/live-page") < order.indexOf("POST /events/EV1/pairing-code"));
  // The refused tries made one competition, not three.
  assert.deepEqual(x.cloud.events.map((e) => [e["name"], e["startsOn"]]), [["Testbyns Open", "2027-03-20"]]);
  const c = [...x.cloud.classes.values()][0]?.content;
  assert.deepEqual([c?.childAge, c?.athletes.find((a) => a.first === "Ada")?.last], [13, ""]);
  // The sign-in is nowhere on the disk.
  for (const f of fs.readdirSync(x.data, { recursive: true, withFileTypes: true })) if (f.isFile()) assert.doesNotMatch(fs.readFileSync(`${f.parentPath}/${f.name}`, "utf8"), /s=1|example\.org/);
});

test("tests for real, then publishes; a missing timer does not stop it", async (t) => {
  const x = await hall(t);
  await ready(x);
  const run = async () => {
    await x.press("test");
    for (let i = 0; i < 100 && (await x.now()).testing; i++) await new Promise((r) => setTimeout(r, 50));
    return (await x.now()).steps.map((s) => s.code ?? s.state);
  };
  assert.deepEqual(await run(), ["ok", "later", "ok", "ok"]);
  assert.equal(await x.press("open"), null);
  assert.equal((await x.now()).open, true);
  await x.press("out");
  // Nobody is signed in: the computer closes, and opens what it closed itself.
  assert.equal(await x.press("close"), null);
  assert.equal((await x.now()).open, false);
  assert.equal(await x.press("open"), null);
  assert.equal((await x.now()).open, true);
  // The organiser has decided since then: now it takes a person.
  assert.equal(await x.press("close"), null);
  x.cloud.mayOpen = false;
  assert.equal(await x.press("open"), "signed-out");
  assert.equal((await x.now()).open, false);
  // Disconnected in CompDesk while the page is open: a person can still close it from here.
  Object.assign(x.cloud, { disconnected: true, page: { ...x.cloud.page, open: true } });
  assert.equal(await x.press("close"), "signed-out");
  await x.signIn();
  assert.equal(await x.press("close"), null);
  assert.equal(x.cloud.page?.["open"], false);
  x.program.mode = "old";
  assert.deepEqual((await run())[0], "JS-5");
});

test("a person who is hidden loses the name in CompDesk too, also while JudoShiai is off", async (t) => {
  const x = await hall(t);
  await ready(x);
  const kept = () => JSON.stringify([...x.cloud.classes.values()]);
  assert.match(kept(), /PROVNAMN3/);
  x.program.close();
  await until(() => x.h.core.state.program.link !== "ok", 8000);
  const post = async (what: string, body: Json) => ((await (await fetch(`${x.url}/hide/${what}`, { method: "POST", headers: { origin: x.url }, body: JSON.stringify(body) })).json()) as { error: string | null }).error;
  const page = async () => (await (await fetch(`${x.url}/people.json`)).json()) as { told: boolean; rows: { index: number; id: number | null; last: string; first: string; as: string | null }[]; kept: { last: string; first: string }[] };
  const person = (await page()).rows.find((p) => p.last === "PROVNAMN3");
  x.cloud.down = true;
  assert.equal(await post("add", { ...person }), null);
  assert.equal((await page()).told, false);
  assert.match(kept(), /PROVNAMN3/);
  x.cloud.down = false;
  await until(() => x.h.told, 12_000);
  assert.equal((await page()).told, true);
  assert.doesNotMatch(kept(), /PROVNAMN3/);
  assert.match(kept(), /PROVNAMN4/);
  assert.equal(await post("show", { id: 0, ...(await page()).kept[0] }), null);
  await until(() => kept().includes("PROVNAMN3"));
});

test("another competition is neither shown nor sent, also after a restart, and the right one goes on", async (t) => {
  const x = await hall(t);
  await ready(x);
  x.named("Träning");
  x.people(OTHERS);
  await until(() => x.h.other, 8000);
  assert.ok(code(x).includes("JS-8"));
  assert.deepEqual(x.h.view(1), { phase: "none" });
  assert.deepEqual([(await x.now()).shows, (await x.now()).program.name], ["Testbyns Open", "Träning"]);
  assert.equal(await x.press("open"), "other");
  x.close();
  const y = await x.start();
  await until(() => y.h.other, 8000);
  await new Promise((r) => setTimeout(r, 1500));
  assert.equal(await y.press("nonsense"), "unknown");
  x.named("Testbyns Open");
  x.people(PEOPLE);
  await until(() => !y.h.other && y.h.cloud?.whole === true, 12_000);
  assert.doesNotMatch(JSON.stringify(x.cloud.calls), /ANNAN|Träning/);
});

test("another file with the same name and date is told apart by its athletes; late entries are not", async (t) => {
  const x = await hall(t);
  await ready(x);
  x.people([...PEOPLE.slice(0, 7), ...OTHERS.slice(0, 4)]);
  await until(() => Object.keys(x.h.core.state.athletes).length === 11, 8000);
  await new Promise((r) => setTimeout(r, 1500));
  assert.equal(x.h.other, false);
  x.people(PEOPLE.map((p) => ({ ...p, last: `TREDJE${p.last}` })));
  await until(() => x.h.other, 8000);
  await new Promise((r) => setTimeout(r, 1500));
  assert.doesNotMatch(JSON.stringify(x.cloud.calls), /TREDJE/);
  // The organiser says that it is the same one.
  assert.equal(await x.press("same"), null);
  await until(() => JSON.stringify(x.cloud.calls).includes("TREDJE"), 8000);
  assert.equal(x.h.other, false);
});

test("the open competition can be chosen instead: a new page, with a new agreement", async (t) => {
  const x = await hall(t);
  await ready(x);
  x.named("Vårcupen", "2027-04-10");
  x.people(OTHERS);
  await until(() => x.h.other, 8000);
  assert.equal(await x.choose({ agreed: "", anew: true }), "agreement-needed");
  x.cloud.page = null;
  assert.equal(await x.choose({ anew: true }), null);
  await until(() => !x.h.other && x.h.shows === "Vårcupen", 8000);
  assert.deepEqual(x.cloud.events.map((e) => e["name"]), ["Testbyns Open", "Vårcupen"]);
  assert.equal(x.h.pairedTo?.eventId, "EV2");
});

test("choices made on the phone reach the hall, and stay when it starts without internet", async (t) => {
  const x = await hall(t);
  await ready(x);
  x.cloud.page = { ...x.cloud.page, children: "none", childAge: 15, show: { ...SHOW, stream: false } };
  x.program.tables.matches[1] = ["10001", "1", "2", "3", "65536", "0", "10", "0"];
  await until(() => [...x.cloud.classes.values()][0]?.content.childAge === 15, 8000);
  assert.deepEqual([x.h.core.children, x.h.view(1).phase], ["none", "none"]);
  assert.equal([...x.cloud.classes.values()][0]?.content.athletes.some((a) => a.first === "Ada"), false);
  x.close();
  x.cloud.down = true;
  const y = await x.start();
  assert.deepEqual([y.h.core.children, y.h.core.childAge, y.h.chosen?.stream], ["none", 15, false]);
});

test("a new club prepares everything while it waits, but cannot publish, and the terms are never accepted for it", async (t) => {
  const x = await hall(t);
  x.cloud.approved = false;
  await x.signIn();
  assert.equal((await x.now()).account.is, "no-club");
  assert.equal(await x.press("club", { name: "Klubben", country: "FI" }), "terms");
  assert.equal(await x.press("club", { name: "Klubben", country: "", terms: true }), "club-missing");
  assert.equal(await x.press("club", { name: "Klubben", country: "FI", terms: true }), null);
  assert.equal((await x.now()).account.is, "waiting");
  assert.equal(await x.choose(), null);
  assert.equal(await x.press("open"), "not-approved");
  assert.equal((await x.now()).open, false);
  x.cloud.approved = true;
  await x.press("refresh");
  assert.equal((await x.now()).account.is, "ready");
  assert.equal(await x.press("open"), null);
  assert.equal((await x.now()).open, true);
});

test("only its own page may press, and the page and its files are served without anything from outside", async (t) => {
  const x = await hall(t);
  for (const origin of ["http://evil.example", ""]) assert.equal((await fetch(`${x.url}/guide/out`, { method: "POST", headers: origin === "" ? {} : { origin }, body: "{}" })).status, 403);
  const page = await fetch(x.url);
  assert.match(page.headers.get("content-security-policy") ?? "", /^default-src 'none'; script-src 'self';/);
  for (const f of ["guide.js", "guideTexts.js", "guide.css", "inter-latin-500.woff2", "faults.json", "agreement.json?lang=sv"]) assert.equal((await fetch(`${x.url}/${f}`)).status, 200, f);
  // The guide comes by itself until there is a pairing; what the pages were called before still leads there.
  for (const [from, to] of [["", "live"], ["details", "help"], ["hide", "people"]] as const) assert.equal((await fetch(`${x.url}/${from}`)).url, `${x.url}/${to}`);
  assert.match(await (await fetch(`${x.url}/live`)).text(), /<body data-cloud>.*src="\/guide\.js"/);
  await ready(x);
  assert.equal((await fetch(x.url)).url, `${x.url}/today`);
  for (const f of ["common.js", "help.js"]) assert.equal((await fetch(`${x.url}/${f}`)).status, 200, f);
});

test("every text is there in five languages, and the page asks for none that is missing", async () => {
  const { LANGS, ROWS, FAULTS: OTHER } = (await import(new URL("../src/page/guideTexts.js", import.meta.url).href)) as { LANGS: string[][]; ROWS: Record<string, string[]>; FAULTS: Record<string, Record<string, string[]>> };
  // The names of the steps are put together in the page, so a search does not find them.
  for (const step of ["find", "account", "show", "test"]) assert.ok(ROWS[`p.${step}`], step);
  const holes = (s: string) => [...s.matchAll(/\{\w+\}/g)].map(String).sort().join();
  for (const [k, row] of Object.entries(ROWS)) {
    assert.equal(row.filter((x) => x !== "").length, LANGS.length, k);
    for (const x of row) assert.equal(holes(x), holes(row[0] ?? ""), k);
  }
  for (const [l] of LANGS.slice(1)) for (const c of Object.keys(FAULTS)) assert.equal(OTHER[l ?? ""]?.[c]?.length, 2, `${String(l)} ${c}`);
  for (const f of ["shell", "common", "today", "people", "stream", "help", "guide", "look"]) {
    const js = fs.readFileSync(new URL(`../src/page/${f}.js`, import.meta.url), "utf8");
    for (const [, k] of js.matchAll(/\bt\((?:[^()"`]*\? )?"([\w.-]+)"(?: : "([\w.-]+)")?/g)) assert.ok(ROWS[k ?? ""], `${f}: ${String(k)}`);
  }
  for (const k of ["menu.today", "menu.people", "menu.stream", "menu.live", "menu.help", "people.first", "people.last", "people.club", "people.country", "people.born", "people.category"]) assert.ok(ROWS[k], k);
  // The ones that are put together from a state.
  for (const k of ["not-paired", "starting", "online", "offline", "ended", "not-following"]) assert.ok(ROWS[`d.cloud.${k}`], k);
  for (const k of ["none", "live", "lost", "next", "rest", "win"]) assert.ok(ROWS[`d.view.${k}`], k);
  for (const k of ["net", "timers", "disk", "internet", "ok", "fault", "not-tested", "not-used"]) assert.ok(ROWS[`d.s.${k}`], k);
  for (const k of ["no-cloud", "cloud", "too-many", "pair-code", "disk", "no-contact", "bad-address", "bad-timers"]) assert.ok(ROWS[`e.${k}`], k);
  const guide = fs.readFileSync(new URL("../src/guide.ts", import.meta.url), "utf8");
  for (const [, k] of guide.matchAll(/new Told\("([\w-]+)"\)/g)) assert.ok(ROWS[`e.${k ?? ""}`], String(k));
});

test("reads the date the ways it is written", () => {
  assert.deepEqual(["2027-03-20", "20.3.2027", "20/03/2027", "2027-02-30", "in spring", ""].map(dayOf), ["2027-03-20", "2027-03-20", "2027-03-20", null, null, null]);
});
});

test("a club accepts the terms once, for itself, and before anything is chosen", async (t) => {
  const x = await hall(t);
  x.cloud.missing = [{ id: "c1", name: "Klubben" }, { id: "not-mine", name: "Annan" }];
  await x.signIn();
  const { account, terms } = await x.now();
  assert.deepEqual([account.is, account.missing, terms?.terms], ["ready", ["c1"], "http://site.test/terms/"]);
  // An address that is no web page never becomes a link.
  assert.equal(terms?.privacy, "");
  assert.equal(await x.press("terms", { club: "c1" }), "terms");
  assert.equal(await x.press("terms", { terms: true, club: "not-mine" }), "terms");
  assert.equal(await x.press("terms", { terms: true, club: "c1" }), null);
  assert.deepEqual((await x.now()).account.missing, []);
  assert.equal(x.cloud.calls.filter((c) => c.what === "POST /tenants/c1/agreement").length, 1);
  assert.equal(await x.choose(), null);
  // From now on it is known whose competition it is.
  await x.press("refresh");
  assert.equal((await x.now()).account.owner, "c1");
});

test("a new text of the terms is told, and asked about again", async (t) => {
  const x = await hall(t);
  x.cloud.missing = [{ id: "c1", name: "Klubben" }];
  await x.signIn();
  x.cloud.termsVersion = "t2";
  await x.press("refresh");
  assert.equal(await x.press("terms", { terms: true, club: "c1" }), "terms-changed");
  assert.deepEqual((await x.now()).account.missing, ["c1"]);
});
