// SPDX-License-Identifier: GPL-3.0-or-later
/**
 * The page where the strip's look is made. What is on the screen here is drawn by the same code as
 * on the stream. Nothing leaves this computer, and nothing changes on the stream before Save.
 */
import { ask, esc, lang, t } from "/common.js";
import { colourOf, FIELDS, fit, HEIGHT, Stage, WIDTH } from "/stage.js";
import { clean, FONTS, FORMAT, MAX_BYTES, PALETTE, SCENES } from "/template.js";
import { BUILT_IN, builtIn, whole } from "/templates.js";

const $ = (id) => document.getElementById(id);
const w = (key, x) => t(`look.${key}`, x);
/** An object's name, or a field's: "white.name" is "White: name". */
const named = (key) => {
  const [side, rest] = key.split(".");
  return side === "white" || side === "blue" ? `${w(side)}: ${w(`n.${rest}`)}` : w(`n.${key}`);
};
/** Text for a value, not for HTML. */
const plain = (html) => new DOMParser().parseFromString(html, "text/html").documentElement.textContent;
const nameOf = (key) => plain(named(key));

let tpl = builtIn("standard", nameOf);
/** The template it came from. A built-in one is saved as a copy. */
let from = "standard";
let saved = JSON.stringify(tpl);
let scene = "live";
/** The chosen object's place in the scene. */
let sel = null;
let tab = "look";
let behind = "hall";
let safe = false;
let had = [];
let undone = [];
let told = "";
let looks = { own: [], mats: [], strip: { port: 0, addresses: [] } };
const objects = () => tpl.scenes[scene];
const cur = () => (sel === null ? null : (objects()[sel] ?? null));
const dirty = () => JSON.stringify(tpl) !== saved;
const mine = () => !BUILT_IN.includes(from);

// The match that is tried.
const sides = { first: { name: "Milo Demo", club: "Exempel JK", country: "SWE", flag: "se" }, second: { name: "Jörg Weissmuster", club: "Testbyns Judo", country: "GER", flag: "de" }, category: "U15 -50 kg" };
const fresh = () => ({ first: [0, 0, 0, 0], second: [0, 0, 0, 0], left: 180, held: 0, side: null, golden: false, running: false, lost: false });
const some = () => ({ ...fresh(), first: [0, 0, 2, 1], second: [0, 1, 0, 1], left: 107 });
let m = some();
let playing = null;
function view() {
  if (scene === "win") return { phase: "win", category: sides.category, side: 1, method: "ippon", winner: sides.first };
  if (scene === "pause") return { phase: "pause" };
  if (scene === "idle") return { phase: "idle", why: "now", going: [2, 3] };
  if (scene === "next") return { phase: "next", ...sides };
  if (m.lost) return { phase: "lost", ...sides };
  return { phase: "live", ...sides, points: { first: m.first, second: m.second }, yuko: true, clock: Math.ceil(m.left), running: m.running, golden: m.golden, hold: m.side === null ? null : { seconds: Math.floor(m.held), side: m.side } };
}

document.title = "CompDesk";
$("view").innerHTML = `<header class="top"><a class="b" href="/stream">${t("back")}</a><h1 class="grow">${w("title")}</h1><input class="t" id="name" maxlength="60" aria-label="${w("name")}">
<button class="b" id="undo">${w("undo")}</button><button class="b" id="redo">${w("redo")}</button><button class="b" id="open">${w("open")}</button><button class="b" id="file">${w("file")}</button><button class="b p" id="save">${w("save")}</button>
<input type="file" id="template-file" accept=".json,application/json" hidden><input type="file" id="picture-file" accept="image/png,image/jpeg,image/webp,image/gif" multiple hidden><input type="file" id="sponsor-file" accept="image/png,image/jpeg,image/webp,image/gif" multiple hidden></header>
<p id="said" role="status"></p>
<div class="presets" id="presets" role="group" aria-label="${w("templates")}"></div>
<div class="tool"><section class="left"><h2>${w("colours")}</h2><div class="col" id="palette"></div><p class="s m">${w("colours.p")}</p><h2>${w("n.sponsors")}</h2><p class="s m">${w("sponsors.p")}</p><div class="im logos" id="sponsors"></div><button class="b tiny" id="sponsor-add">${w("sponsors.add")}</button><h2>${w("add")}</h2><div class="add" id="add"></div><h2>${w("objects")}</h2><ul class="layers" id="layers"></ul></section>
<section class="mid"><div class="row bar2" id="scenes"></div><div class="wrap" id="wrap"><div id="over"></div></div><div class="row bar2" id="play"></div></section>
<section class="right"><div class="row" id="tabs" role="tablist"></div><div id="panel"></div></section></div>
<section class="mats-of"><h2>${w("mats")}</h2><p class="m">${w("mats.p")}</p><div class="mats" id="mats"></div></section>`;
const [wrap, over, panel] = [$("wrap"), $("over"), $("panel")];
const stage = new Stage(wrap, { lang: lang(), edit: true, missing: plain(w("pick")) });
wrap.append(over);
let K = 1;

/** A colour cannot be written into the page's text here, so it is set afterwards. */
function colours(place) {
  for (const e of place.querySelectorAll("[data-bg]")) e.style.background = e.dataset.bg;
  for (const e of place.querySelectorAll("[data-picture]")) e.style.backgroundImage = `url("${tpl.images[e.dataset.picture]}")`;
}
const pressed = (on) => `aria-pressed="${on}"`;

function draw(animate = false) {
  stage.draw(tpl, scene, view(), animate);
  show();
}
/** What the match looks like now, and the frame around the chosen object. */
function show() {
  stage.only = playing === null ? cur() : null;
  stage.update(view());
  frame();
}
function frame(lines = []) {
  const o = cur();
  over.replaceChildren();
  const put = (name, style) => {
    const e = document.createElement("div");
    e.className = name;
    Object.assign(e.style, style);
    over.append(e);
    return e;
  };
  const px = (n) => `${n * K}px`;
  if (safe) put("safe", {});
  for (const [axis, at] of lines) put(axis === "x" ? "gx" : "gy", { [axis === "x" ? "left" : "top"]: px(at) });
  if (o === null || playing !== null) return;
  const box = put("frame", { left: px(o.x), top: px(o.y), width: px(o.w), height: px(o.h), transform: o.rot ? `rotate(${o.rot}deg)` : "" });
  if (o.locked) return;
  for (const [x, y] of [[0, 0], [1, 0], [0, 1], [1, 1], [0.5, 0], [0.5, 1], [0, 0.5], [1, 0.5]]) {
    const h = document.createElement("div");
    h.className = "h";
    h.dataset.h = `${x},${y}`;
    Object.assign(h.style, { left: `${x * 100}%`, top: `${y * 100}%`, cursor: x === 0.5 ? "ns-resize" : y === 0.5 ? "ew-resize" : x === y ? "nwse-resize" : "nesw-resize" });
    box.append(h);
  }
}

// Undo.
function keep() {
  had.push(JSON.stringify(tpl));
  if (had.length > 80) had.shift();
  undone = [];
}
let last = "";
let lastTimer = 0;
/** A slider that is drawn is one change. */
function keepOnce(key) {
  if (key !== last) keep();
  last = key;
  clearTimeout(lastTimer);
  lastTimer = setTimeout(() => (last = ""), 900);
}
function step(back, on) {
  if (back.length === 0) return;
  on.push(JSON.stringify(tpl));
  tpl = JSON.parse(back.pop());
  last = "";
  if (cur() === null) sel = null;
  all();
}

// The bar at the top and the templates.
function top_() {
  if ($("name") !== document.activeElement) $("name").value = tpl.name;
  $("undo").disabled = had.length === 0;
  $("redo").disabled = undone.length === 0;
  $("said").textContent = told;
}
const say = (text) => {
  told = plain(text);
  top_();
};
/** The answer of the program or of `clean`, in words. */
const why = (e) => w(`x.${e.code ?? "no-program"}`, { place: e.place ?? "" });
async function send(what, body) {
  let x;
  try {
    x = await (await fetch(`/look/${what}`, { method: "POST", body: JSON.stringify(body) })).json();
  } catch {
    throw Object.assign(new Error(), { code: "no-program" });
  }
  if (x.error) throw Object.assign(new Error(), { code: x.error, place: x.place });
  return x;
}
async function fetchLooks() {
  try {
    looks = await (await fetch("/looks.json", { signal: AbortSignal.timeout(4000) })).json();
  } catch {
    return;
  }
  mats();
}
/** The scene for no matches that the program gave an older template has no names in the person's language yet. */
const inWords = (x) => {
  for (const o of x.scenes.idle) if (["background", "heading", "idle.title", "idle.text", "sponsors"].includes(o.name)) o.name = nameOf(o.name);
  return x;
};
let thumbs = [];
const own = new Map();
async function presets() {
  const list = [...BUILT_IN.map((id) => ({ id, name: nameOf(`template.${id}`) })), ...looks.own.map((o) => ({ id: o.id, name: plain(w("mine", o)) }))];
  for (const o of looks.own) {
    if (own.get(o.id)?.name === o.name && o.id !== from) continue;
    try {
      own.set(o.id, inWords(clean(await (await fetch(`/look/file.json?id=${o.id}`)).json())));
    } catch {
      // Deleted in another window meanwhile.
    }
  }
  for (const s of thumbs) s.remove();
  thumbs = [];
  $("presets").innerHTML = list.map((p) => `<button class="preset" data-id="${esc(p.id)}" ${pressed(p.id === from)}><span class="pv"></span><b>${esc(p.name)}</b></button>`).join("");
  for (const b of $("presets").children) {
    const x = b.dataset.id === from ? tpl : templateOf(b.dataset.id);
    if (x === null) continue;
    const s = new Stage(b.firstElementChild, { lang: lang(), still: true });
    s.scale(190 / WIDTH);
    s.draw(x, "live", { ...view(), phase: "live", points: { first: [0, 0, 2, 1], second: [0, 1, 0, 1] }, yuko: true, clock: 107, golden: false, hold: null, ...sides });
    thumbs.push(s);
  }
}
const templateOf = (id) => (BUILT_IN.includes(id) ? builtIn(id, nameOf) : structuredClone(own.get(id) ?? null));
let small = 0;
/** The small picture follows, but not at each step of a slider. */
function thumb() {
  clearTimeout(small);
  small = setTimeout(() => void presets(), 400);
}
const leave = async () => !dirty() || (await ask(w("leave"), w("leave.p", { name: tpl.name }), w("leave.yes"), true));
function start(id, x) {
  stop();
  Object.assign(sides, {});
  [tpl, from, sel, scene, had, undone] = [x, id, null, "live", [], []];
  saved = JSON.stringify(tpl);
  told = "";
  all(true);
}

// The left side.
function left() {
  $("palette").innerHTML = PALETTE.map((k) => `<input type="color" value="${tpl.palette[k]}" data-palette="${k}" title="${w(`c.${k}`)}" aria-label="${w(`c.${k}`)}">`).join("");
  $("sponsors").innerHTML = tpl.sponsors.map((id, i) => `<span data-picture="${esc(id)}"><button data-unlogo="${i}" aria-label="${w("unpick", { n: i + 1 })}">×</button></span>`).join("") || `<p class="s m">${w("sponsors.none")}</p>`;
  colours($("sponsors"));
  $("layers").innerHTML = objects()
    .map((o, i) => `<li class="${i === sel ? "on" : ""}"><button class="nm${o.hidden ? " off" : ""}" data-pick="${i}">${esc(o.name ?? w(`a.${o.type}`))}</button><button class="ic" data-hide="${i}" aria-label="${w(o.hidden ? "unhide" : "hide")} ${esc(o.name ?? "")}">${w(o.hidden ? "unhide" : "hide")}</button></li>`)
    .reverse()
    .join("");
}
const words = (text, size, color, more = {}) => ({ text, font: "Barlow Condensed", size, weight: 700, color, ...more });
const NEW = {
  text: () => ({ type: "text", x: 660, y: 480, w: 600, h: 90, ...words(plain(w("a.textIn")), 64, "$light", { align: "center", textShadow: 0.5 }) }),
  box: () => ({ type: "box", x: 760, y: 440, w: 400, h: 200, fill: { color: "$accent", opacity: 0.8 }, radius: 16 }),
  image: () => ({ type: "image", x: 760, y: 390, w: 400, h: 300, images: [], fit: "contain" }),
  slides: () => ({ type: "slides", x: 710, y: 420, w: 500, h: 238, images: [], every: 5, effect: "fade", fit: "contain", radius: 12 }),
  logos: () => ({ type: "logos", x: 250, y: 560, w: 1420, h: 385, every: 8, radius: 16 }),
  ticker: () => ({ type: "ticker", x: 0, y: 20, w: 1920, h: 60, fill: { color: "$dark", opacity: 0.8 }, speed: 110, ...words(plain(w("a.textIn")), 32, "$light") }),
  clock: () => ({ type: "text", x: 810, y: 40, w: 300, h: 120, fill: { color: "$dark", opacity: 0.8 }, radius: 12, ...words("{clock}", 90, "$light", { align: "center" }) }),
  flag: () => ({ type: "text", x: 880, y: 480, w: 160, h: 90, ...words("{white.flag}", 100, "$light", { align: "center" }) }),
  shido: () => ({ type: "shido", x: 860, y: 500, w: 200, h: 60, who: "white", align: "left" }),
  confetti: () => ({ type: "confetti", x: 0, y: 0, w: 1920, h: 1080, colors: ["$accent", "$light", "$blue"] }),
};
$("add").innerHTML = Object.keys(NEW).map((k) => `<button class="b" data-add="${k}">${w(`a.${k}`)}</button>`).join("");
function add(kind) {
  objects().push({ name: plain(w(`a.${kind}`)), ...NEW[kind]() });
  sel = objects().length - 1;
  tab = "look";
}

// The right side.
const get = (o, path) => path.split(".").reduce((a, k) => a?.[k], o);
function put(o, path, v) {
  const keys = path.split(".");
  const end = keys.pop();
  let a = o;
  for (const k of keys) a = a[k] ??= {};
  a[end] = v;
}
const START = { opacity: 1, textOpacity: 1, "fill.opacity": 1, "border.opacity": 1, "fill.angle": 180, every: 5, speed: 100 };
const row = (what, inside) => `<label class="r"><span>${w(`p.${what}`)}</span>${inside}</label>`;
const number = (what, o) => row(what, `<input type="number" data-k="${what}" value="${Math.round(get(o, what) ?? 0)}">`);
const said = (v, unit) => (unit === "%" ? `${Math.round(v * 100)} %` : `${v}${unit}`);
const range = (what, o, min, max, by, unit) => {
  const v = get(o, what) ?? (what === "fill.opacity2" ? (o.fill?.opacity ?? 1) : (START[what] ?? 0));
  return row(what, `<span class="sl"><input type="range" data-k="${what}" min="${min}" max="${max}" step="${by}" value="${v}" data-u="${unit}"><output>${said(v, unit)}</output></span>`);
};
const choose = (what, o, list) => row(what, `<select data-k="${what}">${list.map(([v, text]) => `<option value="${esc(v)}"${String(get(o, what) ?? list[0][0]) === String(v) ? " selected" : ""}>${text}</option>`).join("")}</select>`);
const colour = (what, o, none = false) => {
  const v = get(o, what);
  const name = w(`p.${what}`);
  return `<div class="r"><span>${name}</span><span class="col">${none ? `<button class="b tiny" data-c="${what}" data-v="" ${pressed(!v)}>${w("none")}</button>` : ""}${PALETTE.map((k) => `<button class="sw" data-bg="${tpl.palette[k]}" data-c="${what}" data-v="$${k}" ${pressed(v === `$${k}`)} title="${w(`c.${k}`)}" aria-label="${name}: ${w(`c.${k}`)}"></button>`).join("")}<input type="color" data-k="${what}" value="${v ? colourOf(v, tpl, view()) : "#888888"}" aria-label="${w("ownColour", { what: plain(name) })}"></span></div>`;
};
const group = (what, inside) => `<fieldset><legend>${w(`g.${what}`)}</legend>${inside}</fieldset>`;
const v = (...keys) => keys.map((k) => [k, w(`v.${k}`)]);
function look(o) {
  if (o === null) return `<p class="s m">${w("help.1")}</p><p class="s m">${w("help.2")}</p>`;
  const places = v("left", "center", "right");
  const text = o.font === undefined ? "" : group("text", `<textarea data-k="text" aria-label="${w("g.text")}">${esc(o.text)}</textarea>${row("field", `<select id="field"><option value="">${w("p.choose")}</option>${FIELDS.map((k) => `<option value="${k}">${named(k)}</option>`).join("")}</select>`)}
${choose("font", o, Object.keys(FONTS).map((f) => [f, f]))}${range("size", o, 10, 320, 1, " px")}${choose("weight", o, FONTS[o.font].map((n) => [n, n]))}${colour("color", o)}${range("textOpacity", o, 0, 1, 0.01, "%")}
${o.type === "ticker" ? range("speed", o, 20, 400, 5, "") : `${choose("align", o, places)}${choose("long", o, v("fit", "cut"))}`}${range("spacing", o, -4, 40, 1, " px")}${range("textShadow", o, 0, 1, 0.05, "%")}${row("upper", `<input type="checkbox" data-k="upper"${o.upper ? " checked" : ""}>`)}${o.type === "text" ? row("cap", `<input type="text" maxlength="20" data-k="cap" value="${esc(o.cap ?? "")}">`) : ""}`);
  const pictures = o.images === undefined ? "" : group(o.type, `<div class="im">${o.images.map((id, i) => `<span data-picture="${esc(id)}"><button data-unpick="${i}" aria-label="${w("unpick", { n: i + 1 })}">×</button></span>`).join("")}</div><button class="b" id="pick">${w(o.type === "slides" ? "picks" : "pick")}</button>${o.type === "slides" ? range("every", o, 1, 60, 1, " s") + choose("effect", o, v("fade", "slide", "zoom")) : ""}${choose("fit", o, v("contain", "cover"))}`);
  const shido = o.type !== "shido" ? "" : group("shido", choose("who", o, [["white", w("white")], ["blue", w("blue")]]) + choose("align", o, v("left", "right")));
  const logos = o.type !== "logos" ? "" : group("logos", `<p class="s m">${w("sponsors.p")}</p>${range("every", o, 1, 60, 1, " s")}`);
  const f = o.fill;
  return `<div class="row"><input class="t small" data-k="name" maxlength="60" value="${esc(o.name ?? "")}" aria-label="${w("p.name")}">${["up", "down", "dup"].map((k) => `<button class="b tiny" data-do="${k}">${w(k)}</button>`).join("")}<button class="b tiny" data-do="lock">${w(o.locked ? "unlock" : "lock")}</button><button class="b tiny" data-do="del">${w("del")}</button></div>
${text}${pictures}${logos}${shido}${group("fill", colour("fill.color", o, true) + (f === undefined ? "" : range("fill.opacity", o, 0, 1, 0.01, "%") + colour("fill.color2", o, true) + (f.color2 === undefined ? "" : range("fill.opacity2", o, 0, 1, 0.01, "%") + range("fill.angle", o, 0, 360, 5, "°"))) + range("blur", o, 0, 40, 1, " px"))}
${group("form", range("radius", o, 0, 120, 1, " px") + range("skew", o, -30, 30, 1, "°") + range("rot", o, -180, 180, 1, "°") + range("border.width", o, 0, 24, 1, " px") + (o.border?.width ? colour("border.color", o) + range("border.opacity", o, 0, 1, 0.01, "%") : "") + range("shadow", o, 0, 1, 0.05, "%"))}
${group("all", range("opacity", o, 0, 1, 0.01, "%") + choose("when", o, v("always", "hold", "hold-white", "hold-blue", "golden")) + choose("anim", o, [["none", w("v.none")], ["up", w("v.up")], ["left", w("v.fromLeft")], ["right", w("v.fromRight")], ["fade", w("v.fadeIn")], ["pop", w("v.pop")]]) + `<div class="two">${["x", "y", "w", "h"].map((k) => number(k, o)).join("")}</div>`)}`;
}
const light = (hex) => {
  const [r, g, b] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255).map((x) => (x <= 0.04 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4));
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
};
function checks() {
  const bad = [];
  const shown = tpl.scenes.live.filter((o) => !o.hidden && (o.opacity ?? 1) > 0);
  const text = shown.map((o) => o.text ?? "").join(" ");
  for (const k of ["white.name", "white.ippon", "white.waza", "white.yuko", "blue.name", "blue.ippon", "blue.waza", "blue.yuko", "clock"]) if (!text.includes(`{${k}}`)) bad.push(w("k.field", { what: nameOf(k) }));
  for (const s of ["white", "blue"]) if (!shown.some((o) => o.type === "shido" && o.who === s)) bad.push(w("k.field", { what: nameOf(`${s}.shido`) }));
  const notes = [];
  for (const s of SCENES)
    tpl.scenes[s].forEach((o, i) => {
      if (o.hidden) return;
      const x = { where: plain(w(`s.${s}`)), what: o.name ?? "" };
      if ((o.images?.length === 0 && !(o.sponsors && tpl.sponsors.length > 0)) || (o.type === "logos" && tpl.sponsors.length === 0)) notes.push(w("k.empty", x));
      if (o.font === undefined) return;
      if (o.size < 14) bad.push(w("k.small", x));
      if (o.x < 0 || o.y < 0 || o.x + o.w > WIDTH || o.y + o.h > HEIGHT) bad.push(w("k.out", x));
      const [cx, cy] = [o.x + o.w / 2, o.y + o.h / 2];
      const solid = (q) => q.fill !== undefined && ((q.fill.opacity ?? 1) > 0.5 || (q.fill.color2 !== undefined && (q.fill.opacity2 ?? 1) > 0.5));
      const under = solid(o) ? o : tpl.scenes[s].slice(0, i).reverse().find((q) => !q.hidden && solid(q) && q.x <= cx && q.x + q.w >= cx && q.y <= cy && q.y + q.h >= cy);
      if (under === undefined) return;
      const [a, b] = [light(colourOf(o.color, tpl, view())), light(colourOf((under.fill.opacity ?? 1) > 0.5 ? under.fill.color : under.fill.color2, tpl, view()))];
      if ((Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05) < 3) bad.push(w("k.contrast", x));
    });
  const bytes = JSON.stringify(tpl).length;
  if (bytes > MAX_BYTES) bad.push(w("x.big"));
  return `<ul class="chk">${bad.length === 0 ? `<li>${w("k.ok")}</li>` : bad.map((x) => `<li class="no">${x}</li>`).join("")}${notes.map((x) => `<li class="so">${x}</li>`).join("")}<li>${w("k.bytes", { kb: Math.ceil(bytes / 1024) })}</li></ul>`;
}
function right() {
  $("tabs").innerHTML = ["look", "check", "file"].map((k) => `<button class="b" role="tab" data-tab="${k}" aria-selected="${tab === k}">${w(`t.${k}`)}</button>`).join("");
  if (tab === "look") panel.innerHTML = look(cur());
  if (tab === "check") panel.innerHTML = checks();
  if (tab === "file") {
    const short = { ...tpl, images: Object.fromEntries(Object.entries(tpl.images).map(([k, x]) => [k, `${x.slice(0, 30)}…`])) };
    panel.innerHTML = `<p class="s m">${w("file.p")}</p><p class="s" id="reads" role="status"></p><textarea class="code" id="code" spellcheck="false" aria-label="${w("t.file")}">${esc(JSON.stringify(short, null, 1))}</textarea>`;
  }
  colours(panel);
}
function typed(text) {
  let said_;
  try {
    let x;
    try {
      x = JSON.parse(text);
    } catch {
      throw Object.assign(new Error(), { code: "not-json" });
    }
    // The pictures are not in the text.
    const made = clean({ ...x, images: tpl.images });
    keepOnce("code");
    tpl = made;
    if (cur() === null) sel = null;
    said_ = w("file.ok");
    left();
    draw();
    top_();
    thumb();
  } catch (e) {
    said_ = w("file.no", { why: plain(why(e)) });
  }
  $("reads").textContent = plain(said_);
}

// The screen in the middle.
function bars() {
  $("scenes").innerHTML = `${SCENES.map((s) => `<button class="b" data-scene="${s}" ${pressed(s === scene)}>${w(`s.${s}`)}</button>`).join("")}<span class="grow"></span><select class="t small" id="behind" aria-label="${w("behind")}">${["hall", "clear", "black"].map((k) => `<option value="${k}"${k === behind ? " selected" : ""}>${w(`b.${k}`)}</option>`).join("")}</select><button class="b" id="safe" ${pressed(safe)}>${w("safe")}</button>`;
  $("play").innerHTML = `<button class="b p" data-play="play">${w(playing === null ? "play" : "stop")}</button>${["white", "blue"].map((s, i) => `<span class="s m">${w(s)}</span>${["Ippon", "Waza-ari", "Yuko", "Shido"].map((k, n) => `<button class="b tiny ${s}" data-play="${n}" data-side="${i}" aria-label="${w(s)}: ${k}">${k}</button>`).join("")}<button class="b tiny ${s}" data-play="hold" data-side="${i}" aria-label="${w(s)}: ${w("holds")}">${w("holds")}</button>`).join("")}<button class="b tiny" data-play="lost" ${pressed(m.lost)}>${w("lost")}</button><button class="b tiny" data-play="reset">${w("reset")}</button>`;
  wrap.className = `wrap ${behind}`;
}
function all(animate = false) {
  left();
  right();
  bars();
  draw(animate);
  top_();
  thumb();
}

wrap.addEventListener("pointerdown", (e) => {
  if (playing !== null) stop();
  const handle = e.target.dataset?.h;
  const r = wrap.getBoundingClientRect();
  if (handle === undefined) {
    const [x, y] = [(e.clientX - r.left) / K, (e.clientY - r.top) / K];
    const under = objects().map((o, i) => [o, i]).filter(([o]) => !o.hidden && !o.locked && o.type !== "confetti" && stage.visible(o) && x >= o.x && x <= o.x + o.w && y >= o.y && y <= o.y + o.h).map(([, i]) => i).reverse();
    // The one that is chosen can be dragged also when something lies over it. A plate gives way to what is on it.
    if (!(under.includes(sel) && cur().type !== "box")) sel = under[0] ?? null;
    tab = "look";
    left();
    right();
    show();
  }
  const o = cur();
  if (o === null || o.locked) return;
  e.preventDefault();
  wrap.setPointerCapture(e.pointerId);
  const s = { x: o.x, y: o.y, w: o.w, h: o.h };
  const [X, Y] = [e.clientX, e.clientY];
  let moved = false;
  const move = (ev) => {
    const [dx, dy] = [(ev.clientX - X) / K, (ev.clientY - Y) / K];
    if (!moved && Math.hypot(dx, dy) * K < 3) return;
    if (!moved) keep();
    moved = true;
    const lines = [];
    if (handle !== undefined) {
      const [hx, hy] = handle.split(",").map(Number);
      if (hx === 0) [o.x, o.w] = [Math.round(Math.min(s.x + dx, s.x + s.w - 10)), Math.round(Math.max(10, s.w - dx))];
      if (hx === 1) o.w = Math.max(10, Math.round(s.w + dx));
      if (hy === 0) [o.y, o.h] = [Math.round(Math.min(s.y + dy, s.y + s.h - 10)), Math.round(Math.max(10, s.h - dy))];
      if (hy === 1) o.h = Math.max(10, Math.round(s.h + dy));
    } else {
      [o.x, o.y] = [Math.round(s.x + dx), Math.round(s.y + dy)];
      if (!ev.altKey)
        for (const [at, size, full] of [["x", "w", WIDTH], ["y", "h", HEIGHT]]) {
          const to = [0, full / 2, full, full * 0.05, full * 0.95, ...objects().filter((q) => q !== o && !q.hidden).flatMap((q) => [q[at], q[at] + q[size] / 2, q[at] + q[size]])];
          let best = null;
          for (const part of [0, 0.5, 1])
            for (const l of to) {
              const d = l - (o[at] + o[size] * part);
              if (Math.abs(d) * K < 7 && (best === null || Math.abs(d) < Math.abs(best[0]))) best = [d, l];
            }
          if (best === null) continue;
          o[at] = Math.round(o[at] + best[0]);
          lines.push([at, best[1]]);
        }
    }
    stage.draw(tpl, scene, view());
    stage.only = o;
    stage.update(view());
    frame(lines);
  };
  const end = () => {
    wrap.removeEventListener("pointermove", move);
    wrap.removeEventListener("pointerup", end);
    wrap.removeEventListener("pointercancel", end);
    if (moved) all();
  };
  wrap.addEventListener("pointermove", move);
  wrap.addEventListener("pointerup", end);
  wrap.addEventListener("pointercancel", end);
});

const DO = {
  up: (o, l, i) => i < l.length - 1 && (l.splice(i, 1), l.splice(i + 1, 0, o), (sel = i + 1)),
  down: (o, l, i) => i > 0 && (l.splice(i, 1), l.splice(i - 1, 0, o), (sel = i - 1)),
  dup: (o, l) => (l.push({ ...structuredClone(o), x: o.x + 24, y: o.y + 24 }), (sel = l.length - 1)),
  del: (_, l, i) => (l.splice(i, 1), (sel = null)),
  lock: (o) => (o.locked = !o.locked),
};
function change(what) {
  const o = cur();
  if (o === null) return;
  keep();
  DO[what](o, objects(), sel);
  all();
}
document.addEventListener("keydown", (e) => {
  const typing = /INPUT|TEXTAREA|SELECT/.test(e.target.tagName);
  if (typing || document.querySelector("dialog") !== null) return;
  const key = e.key.toLowerCase();
  if ((e.ctrlKey || e.metaKey) && key === "z") {
    e.preventDefault();
    return e.shiftKey ? step(undone, had) : step(had, undone);
  }
  const o = cur();
  if (o === null) return;
  const by = e.shiftKey ? 10 : 1;
  const to = { ArrowLeft: [-by, 0], ArrowRight: [by, 0], ArrowUp: [0, -by], ArrowDown: [0, by] }[e.key];
  if (to !== undefined && !o.locked) {
    e.preventDefault();
    keepOnce(`move ${sel}`);
    o.x += to[0];
    o.y += to[1];
    draw();
    right();
    top_();
  } else if (e.key === "Delete") change("del");
  else if (e.key === "Escape") {
    sel = null;
    all();
  } else if ((e.ctrlKey || e.metaKey) && key === "d") {
    e.preventDefault();
    change("dup");
  }
});

// Pictures: made small enough here, and into dots, so that no file goes into the template as it was.
async function smaller(file) {
  const bitmap = await createImageBitmap(file);
  const k = Math.min(1, 1280 / Math.max(bitmap.width, bitmap.height));
  const c = document.createElement("canvas");
  [c.width, c.height] = [Math.max(1, Math.round(bitmap.width * k)), Math.max(1, Math.round(bitmap.height * k))];
  c.getContext("2d").drawImage(bitmap, 0, 0, c.width, c.height);
  // A browser that cannot make webp gives png by itself.
  return c.toDataURL("image/webp", 0.85);
}
async function readAll(files) {
  const got = [];
  let unread = false;
  for (const f of files) {
    try {
      const data = await smaller(f);
      const hash = new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(data)));
      got.push([[...hash.slice(0, 8)].map((x) => x.toString(16).padStart(2, "0")).join(""), data]);
    } catch {
      unread = true;
    }
  }
  return { got, unread };
}
/** More logos: the same one twice is one. */
async function logos(files) {
  const { got, unread } = await readAll(files);
  if (got.length > 0) {
    keep();
    for (const [id, data] of got) tpl.images[id] = data;
    tpl.sponsors = [...new Set([...tpl.sponsors, ...got.map(([id]) => id)])];
    all();
  }
  if (unread) say(w("x.image"));
}
async function pictures(files, o) {
  const { got, unread } = await readAll(files);
  if (got.length > 0) {
    keep();
    for (const [id, data] of got) tpl.images[id] = data;
    if (o === null || o.images === undefined) {
      add(got.length > 1 ? "slides" : "image");
      o = cur();
    }
    o.images = o.type === "slides" ? [...o.images, ...got.map(([id]) => id)] : [got[0][0]];
    tidy();
    all();
  }
  if (unread) say(w("x.image"));
}
/** Pictures that nothing uses do not weigh the file down. */
function tidy() {
  const used = new Set(SCENES.flatMap((s) => tpl.scenes[s]).flatMap((o) => o.images ?? []).concat(tpl.sponsors));
  tpl.images = Object.fromEntries(Object.entries(tpl.images).filter(([id]) => used.has(id)));
}
wrap.addEventListener("dragover", (e) => e.preventDefault());
wrap.addEventListener("drop", (e) => {
  e.preventDefault();
  void pictures([...e.dataTransfer.files], null);
});

panel.addEventListener("input", (e) => {
  const o = cur();
  const { k, u } = e.target.dataset;
  if (e.target.id === "code") return typed(e.target.value);
  if (o === null || k === undefined) return;
  keepOnce(`${sel} ${k}`);
  const isNumber = ["range", "number"].includes(e.target.type) || k === "weight";
  let value = e.target.type === "checkbox" ? e.target.checked : isNumber ? Number(e.target.value) : e.target.value;
  if (["w", "h"].includes(k)) value = Math.max(1, value);
  const before = get(o, k);
  if (k.startsWith("fill.") && o.fill === undefined) o.fill = { opacity: 1 };
  if (k === "border.width" && o.border === undefined) o.border = { color: "$accent", opacity: 1 };
  put(o, k, value);
  if (k === "font" && !FONTS[value].includes(o.weight)) o.weight = FONTS[value].at(-1);
  if (u !== undefined) e.target.nextElementSibling.textContent = said(value, u);
  // Only what brings more to choose from is drawn again: the one that is held must stay.
  if (k === "font" || (e.target.type === "color" && !before) || (k === "border.width" && !before !== !value)) right();
  if (k === "name") left();
  draw(k === "anim");
  top_();
  thumb();
});
panel.addEventListener("change", (e) => {
  const o = cur();
  if (e.target.id !== "field" || e.target.value === "" || o === null) return;
  keep();
  o.text += `${o.text === "" || /\s$/.test(o.text) ? "" : " "}{${e.target.value}}`;
  all();
});
panel.addEventListener("click", (e) => {
  const o = cur();
  const { c, v: value, unpick, do: what } = e.target.dataset;
  if (o === null) return;
  if (e.target.id === "pick") return $("picture-file").click();
  if (what !== undefined) return change(what);
  if (unpick !== undefined) {
    keep();
    o.images.splice(Number(unpick), 1);
    tidy();
    return all();
  }
  if (c === undefined) return;
  keep();
  if (value === "" && c === "fill.color") delete o.fill;
  else if (value === "") delete o.fill.color2;
  else {
    if (c.startsWith("fill.") && o.fill === undefined) o.fill = { opacity: 1 };
    put(o, c, value);
  }
  all();
});
$("picture-file").addEventListener("change", (e) => {
  const files = [...e.target.files];
  e.target.value = "";
  void pictures(files, cur());
});
$("sponsor-add").addEventListener("click", () => $("sponsor-file").click());
$("sponsor-file").addEventListener("change", (e) => {
  const files = [...e.target.files];
  e.target.value = "";
  void logos(files);
});
$("sponsors").addEventListener("click", (e) => {
  const at = e.target.dataset.unlogo;
  if (at === undefined) return;
  keep();
  tpl.sponsors.splice(Number(at), 1);
  tidy();
  all();
});
$("palette").addEventListener("input", (e) => {
  keepOnce(`palette ${e.target.dataset.palette}`);
  tpl.palette[e.target.dataset.palette] = e.target.value;
  draw();
  right();
  top_();
  thumb();
});
$("name").addEventListener("input", (e) => {
  keepOnce("name");
  tpl.name = e.target.value;
  top_();
});

// The match that is tried.
const goTo = (s) => {
  scene = s;
  bars();
  draw(true);
};
const STORY = [
  [0, () => goTo("next")], [3, () => (goTo("live"), (m.running = true))], [5, () => (m.first[2] = 1)], [6.5, () => (m.second[3] = 1)], [8, () => (m.second[1] = 1)], [9.5, () => (m.first[3] = 1)],
  [11, () => Object.assign(m, { side: 1, held: 0 })], [16, () => ((m.first[1] = 1), (m.side = null))], [17.5, () => ((m.first[0] = 1), (m.running = false))], [18.5, () => goTo("win")], [23, () => goTo("pause")], [27, () => goTo("idle")], [31, () => stop()],
];
function stop() {
  if (playing === null) return;
  scene = playing.scene;
  playing = null;
  m = some();
  all(true);
}
$("play").addEventListener("click", (e) => {
  const { play, side } = e.target.dataset;
  if (play === undefined) return;
  if (play === "play") {
    if (playing !== null) return stop();
    playing = { at: performance.now(), next: 0, scene };
    m = fresh();
    sel = null;
    left();
    right();
    return bars();
  }
  if (playing !== null) stop();
  const who = m[side === "0" ? "first" : "second"];
  if (play === "reset") m = fresh();
  else if (play === "lost") m.lost = !m.lost;
  else if (play === "hold") Object.assign(m, { side: m.side === Number(side) + 1 ? null : Number(side) + 1, held: 0 });
  else who[Number(play)] = play === "0" ? 1 - who[0] : (who[Number(play)] + 1) % (play === "3" ? 4 : 10);
  if (scene !== "live") return goTo("live");
  bars();
  show();
});
let was = performance.now();
let second = "";
function live(now) {
  const passed = (now - was) / 1000;
  was = now;
  while (playing !== null && STORY[playing.next] !== undefined && (now - playing.at) / 1000 >= STORY[playing.next][0]) STORY[playing.next++][1]();
  if (m.running) m.left = Math.max(0, m.left - passed);
  if (m.side !== null) m.held = Math.min(20, m.held + passed * (playing === null ? 1 : 3.6));
  const next = JSON.stringify(view());
  if (next !== second) {
    second = next;
    stage.update(view());
  }
  stage.move();
  requestAnimationFrame(live);
}

// Which mat has what.
let matsDrawn = "";
function mats() {
  const names = [...BUILT_IN.map((id) => [id, named(`template.${id}`)]), ...looks.own.map((o) => [o.id, esc(o.name)])];
  const html = looks.mats
    .map((x) => `<div class="card"><label class="field"><span>${t("mat", x)}</span><select class="t" data-mat="${x.mat}">${names.map(([id, n]) => `<option value="${esc(id)}"${id === x.look ? " selected" : ""}>${n}</option>`).join("")}</select></label><p class="s"><code>http://${esc(looks.strip.addresses[0] ?? "127.0.0.1")}:${looks.strip.port}/mat/${x.mat}</code></p><p class="s m">${x.paused ? w("pause.is") : x.watching === 0 ? w("watching.no") : w(x.watching === 1 ? "watching" : "watchings", { n: x.watching })}</p><div><button class="b" data-pause="${x.mat}" ${pressed(x.paused)}>${w(x.paused ? "pause.off" : "pause.on")}</button></div></div>`)
    .join("");
  if (html === matsDrawn || document.activeElement?.dataset?.mat !== undefined) return;
  const at = document.activeElement?.dataset?.pause;
  $("mats").innerHTML = matsDrawn = html;
  if (at !== undefined) document.querySelector(`[data-pause="${at}"]`)?.focus({ preventScroll: true });
}
$("mats").addEventListener("change", async (e) => {
  const { mat } = e.target.dataset;
  e.target.blur();
  await send("use", { mat: Number(mat), id: e.target.value }).catch((x) => say(why(x)));
  matsDrawn = "";
  await fetchLooks();
});
$("mats").addEventListener("click", async (e) => {
  const { pause } = e.target.dataset;
  if (pause === undefined) return;
  const x = looks.mats.find((q) => q.mat === Number(pause));
  await send("pause", { mat: Number(pause), on: !x.paused }).catch((y) => say(why(y)));
  await fetchLooks();
});

// Everything else that is pressed.
const PRESS = {
  undo: () => step(had, undone),
  redo: () => step(undone, had),
  safe: () => ((safe = !safe), bars(), frame()),
  open: () => $("template-file").click(),
  file: () => {
    const a = document.createElement("a");
    a.href = URL.createObjectURL(new Blob([JSON.stringify(tpl, null, 1)], { type: "application/json" }));
    a.download = `${tpl.name.replace(/[^\p{L}\p{N} _-]/gu, "").trim() || "template"}.compdesk-template.json`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 10_000);
  },
  save: async () => {
    const copy = !mine();
    try {
      clean(tpl);
      const { id } = await send("save", { id: copy ? null : from, template: tpl });
      from = id;
      saved = JSON.stringify(tpl);
      own.set(id, structuredClone(tpl));
      await fetchLooks();
      say(w(copy ? "copy" : "saved"));
      await presets();
      removal();
    } catch (e) {
      say(why(e));
    }
  },
  "remove-look": async () => {
    if (!(await ask(w("remove"), w("remove.p", { name: tpl.name }), w("remove"), true))) return;
    try {
      await send("remove", { id: from });
      own.delete(from);
      await fetchLooks();
      start("standard", templateOf("standard"));
      removal();
    } catch (e) {
      say(why(e));
    }
  },
};
function removal() {
  $("remove-look")?.remove();
  if (mine()) $("file").insertAdjacentHTML("afterend", `<button class="b" id="remove-look">${w("remove")}</button>`);
}
$("view").addEventListener("click", async (e) => {
  const b = e.target.closest("button");
  if (b === null) return;
  const { add: kind, pick, hide, tab: to, scene: s, id } = b.dataset;
  if (Object.hasOwn(PRESS, b.id)) return void PRESS[b.id]();
  if (kind !== undefined) {
    if (playing !== null) stop();
    keep();
    add(kind);
    return all();
  }
  if (pick !== undefined) {
    if (playing !== null) stop();
    sel = Number(pick);
    tab = "look";
    left();
    right();
    return show();
  }
  if (hide !== undefined) {
    keep();
    const o = objects()[Number(hide)];
    o.hidden = !o.hidden;
    return all();
  }
  if (to !== undefined) {
    tab = to;
    return right();
  }
  if (s !== undefined) {
    if (playing !== null) stop();
    sel = null;
    scene = s;
    return all(true);
  }
  if (id !== undefined && id !== from && (await leave())) {
    const x = templateOf(id);
    if (x !== null) start(id, x);
    removal();
  }
});
$("view").addEventListener("change", (e) => {
  if (e.target.id !== "behind") return;
  behind = e.target.value;
  bars();
});
$("template-file").addEventListener("change", async (e) => {
  const f = e.target.files[0];
  e.target.value = "";
  if (f === undefined || !(await leave())) return;
  try {
    if (f.size > MAX_BYTES * 1.2) throw Object.assign(new Error(), { code: "big" });
    let x;
    try {
      x = JSON.parse(await f.text());
    } catch {
      throw Object.assign(new Error(), { code: "not-a-template" });
    }
    x = clean(whole(x, nameOf));
    start("standard", x);
    // It is not on this computer before it is saved.
    from = "file";
    saved = "";
    removal();
  } catch (x) {
    say(why(x));
  }
});
addEventListener("beforeunload", (e) => {
  if (dirty()) e.preventDefault();
});

new ResizeObserver(() => {
  K = fit(wrap.clientWidth);
  stage.scale(K);
  frame();
}).observe(wrap);
await fetchLooks();
all(true);
removal();
requestAnimationFrame(live);
setInterval(() => void fetchLooks(), 2000);
