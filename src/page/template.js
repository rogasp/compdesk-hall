// SPDX-License-Identifier: GPL-3.0-or-later
/**
 * What a template for the stream strip may hold. A template is a file that clubs send to each other,
 * so it is read as something from a stranger: `clean` builds a new one from what is known here, field
 * by field. It can say how things look and nothing else: no code, no address, no file of this computer.
 */
export const FORMAT = "compdesk-screen-template/2";
/** Pictures and all. */
export const MAX_BYTES = 4 * 1024 * 1024;
export const [WIDTH, HEIGHT] = [1920, 1080];
export const SCENES = ["live", "next", "win", "pause", "idle"];
export const PALETTE = ["accent", "white", "blue", "ink", "dark", "light"];
/** They come with the program, so that all works without internet. */
export const FONTS = {
  "Barlow Condensed": [700],
  Inter: [500, 600],
  Archivo: [500, 700, 900],
  Anton: [400],
  Oswald: [500, 700],
  "Big Shoulders Display": [700, 900],
};
export const TYPES = ["box", "text", "ticker", "image", "slides", "logos", "shido", "confetti"];
const MAX = { objects: 120, images: 40, sponsors: 30, text: 2000, name: 60 };

/** What is wrong, as a code the page has words for, and where. */
export class Wrong extends Error {
  constructor(code, place = "") {
    super(`${code}${place === "" ? "" : ` (${place})`}`);
    this.code = code;
    this.place = place;
  }
}
const isObject = (x) => typeof x === "object" && x !== null && !Array.isArray(x);
/** Only what the file itself says: "constructor" is no field. */
const own = (x, k) => (Object.hasOwn(x, k) ? x[k] : undefined);

const number = (min, max) => (v, place) => {
  if (typeof v !== "number" || !Number.isFinite(v)) throw new Wrong("number", place);
  return Math.min(max, Math.max(min, v));
};
const one = (...of) => (v, place) => {
  if (!of.includes(v)) throw new Wrong("choice", place);
  return v;
};
const words = (max) => (v, place) => {
  if (typeof v !== "string") throw new Wrong("text", place);
  return v.slice(0, max);
};
const yes = (v, place) => {
  if (typeof v !== "boolean") throw new Wrong("choice", place);
  return v;
};
const hex = (v, place) => {
  if (typeof v !== "string" || !/^#[0-9a-f]{6}$/i.test(v)) throw new Wrong("color", place);
  return v.toLowerCase();
};
/** A colour of its own, one of the club's, or the winner's. */
const color = (v, place) => (typeof v === "string" && (v === "$winner" || (v.startsWith("$") && PALETTE.includes(v.slice(1)))) ? v : hex(v, place));
const list = (read, max) => (v, place) => {
  if (!Array.isArray(v) || v.length > max) throw new Wrong("many", place);
  return v.map((x) => read(x, place));
};
const part = (fields) => (v, place) => {
  if (!isObject(v)) throw new Wrong("object", place);
  return take(v, fields, place);
};
const share = number(0, 1);
const imageId = (v, place) => {
  if (typeof v !== "string" || !/^[a-z0-9]{1,40}$/.test(v)) throw new Wrong("image", place);
  return v;
};
function take(from, fields, place) {
  const to = {};
  for (const [k, read] of Object.entries(fields)) {
    const v = own(from, k);
    if (v !== undefined && v !== null) to[k] = read(v, place === "" ? k : `${place}: ${k}`);
  }
  return to;
}

const EVERY = {
  name: words(MAX.name), x: number(-WIDTH, 2 * WIDTH), y: number(-HEIGHT, 2 * HEIGHT), w: number(1, 2 * WIDTH), h: number(1, 2 * HEIGHT),
  opacity: share, radius: number(0, 960), rot: number(-360, 360), skew: number(-60, 60), blur: number(0, 60), shadow: share,
  fill: part({ color, opacity: share, color2: color, opacity2: share, angle: number(0, 360) }),
  border: part({ width: number(0, 100), color, opacity: share }),
  when: one("always", "hold", "hold-white", "hold-blue", "golden"),
  anim: one("none", "up", "left", "right", "fade", "pop"),
  hidden: yes, locked: yes,
};
const WORDS = {
  text: words(MAX.text), font: one(...Object.keys(FONTS)), size: number(6, 600), weight: number(100, 900), color, textOpacity: share,
  align: one("left", "center", "right"), spacing: number(-20, 100), textShadow: share, upper: yes, long: one("fit", "cut"), cap: words(20),
};
const PICTURES = { images: list(imageId, MAX.images), fit: one("contain", "cover"), every: number(1, 120), effect: one("fade", "slide", "zoom") };
const FIELDS_OF = {
  box: EVERY,
  text: { ...EVERY, ...WORDS },
  ticker: { ...EVERY, ...WORDS, speed: number(10, 1000) },
  image: { ...EVERY, ...PICTURES },
  /** `sponsors`: without pictures of its own it shows the template's logos. */
  slides: { ...EVERY, ...PICTURES, sponsors: yes },
  logos: { ...EVERY, every: number(1, 120) },
  shido: { ...EVERY, who: one("white", "blue"), align: one("left", "right") },
  confetti: { ...EVERY, colors: list(color, 8) },
};
/** What each kind cannot be drawn without. */
const NEEDS = { text: ["text", "font", "size", "color"], ticker: ["text", "font", "size", "color"], image: ["images"], slides: ["images"], logos: [], shido: ["who"], confetti: ["colors"], box: [] };

/** A template that is safe to draw, or `Wrong`. What is not known here is left out. */
export function clean(x) {
  if (!isObject(x) || own(x, "format") !== FORMAT) throw new Wrong("not-a-template");
  const [palette, scenes, images] = [own(x, "palette"), own(x, "scenes"), own(x, "images") ?? {}];
  if (!isObject(palette) || !isObject(scenes) || !isObject(images)) throw new Wrong("not-a-template");
  const colours = Object.fromEntries(PALETTE.map((k) => [k, hex(own(palette, k), `palette: ${k}`)]));
  const used = new Set();
  const drawn = Object.fromEntries(
    SCENES.map((scene) => {
      const objects = own(scenes, scene) ?? [];
      if (!Array.isArray(objects) || objects.length > MAX.objects) throw new Wrong("many", scene);
      return [scene, objects.map((o, i) => {
        const place = `${scene}, ${isObject(o) && typeof o.name === "string" ? o.name.slice(0, MAX.name) : String(i + 1)}`;
        if (!isObject(o)) throw new Wrong("object", place);
        const type = own(o, "type");
        if (!TYPES.includes(type)) throw new Wrong("object", place);
        const made = { type, ...take(o, FIELDS_OF[type], place) };
        for (const k of ["x", "y", "w", "h", ...NEEDS[type]]) if (made[k] === undefined) throw new Wrong("missing", `${place}: ${k}`);
        if (made.fill !== undefined && made.fill.color === undefined) delete made.fill;
        if (made.border !== undefined && made.border.color === undefined) delete made.border;
        for (const id of made.images ?? []) used.add(id);
        return made;
      })];
    }),
  );
  if (drawn.live.length === 0) throw new Wrong("empty");
  /** The logos, put in once and shown in several scenes. */
  const sponsors = list(imageId, MAX.sponsors)(own(x, "sponsors") ?? [], "sponsors");
  for (const id of sponsors) used.add(id);
  const kept = {};
  for (const id of used) {
    const data = own(images, id);
    // No drawing format with its own language: only dots.
    if (typeof data !== "string" || !/^data:image\/(png|jpeg|webp|gif);base64,[A-Za-z0-9+/]+={0,2}$/.test(data)) throw new Wrong("image", id);
    kept[id] = data;
  }
  const template = { format: FORMAT, name: words(MAX.name)(own(x, "name") ?? "", "name"), palette: colours, scenes: drawn, sponsors, images: kept };
  if (JSON.stringify(template).length > MAX_BYTES) throw new Wrong("big");
  return template;
}
