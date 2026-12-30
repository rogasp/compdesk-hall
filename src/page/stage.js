// SPDX-License-Identifier: GPL-3.0-or-later
/**
 * Draws a template: on the stream, and in the page where it is made, so that both are the same.
 * Text is always set as text, and looks are set one property at a time.
 */
import { HEIGHT, WIDTH } from "/template.js";
import { HOW, time, WORDS } from "/words.js";

/** What a text can hold in {braces}. */
const SCORE = ["ippon", "waza", "yuko"];
export const FIELDS = [
  ...["white", "blue"].flatMap((s) => ["name", "club", "country", "flag", ...SCORE].map((k) => `${s}.${k}`)),
  "clock", "hold", "category", "mat", "next", "winner.name", "winner.club", "winner.flag", "how", "now", "idle.tag", "idle.title", "idle.text", "word.mat", "word.now", "word.soon", "word.winner",
];
const SIDE = { white: ["first", 1], blue: ["second", 2] };
const nameOf = (s, colour, W) => s.name ?? (s.hidden ? W.hidden : colour);
/** Why there is no match, in words. It never says that all is over while a match is left. */
function idleOf(v, field, W, mat) {
  if (v.phase !== "idle") return "";
  if (field === "tag") return v.why === "done" && v.name ? v.name : `${W.mat} ${mat}`;
  if (field === "title") return { soon: W.begin, now: W.none, done: W.done }[v.why] ?? "";
  if (v.why === "soon") return v.category ? W.first.replace("{x}", () => v.category) : "";
  if (v.why === "done") return v.live ? `${W.thanks} ${W.results}` : W.thanks;
  const on = (v.going ?? []).map((n) => `${W.onMat} ${n}`);
  return on.length === 0 ? "" : W.going.replace("{x}", on.length === 1 ? on[0] : `${on.slice(0, -1).join(", ")}${W.and}${on.at(-1)}`);
}
/** A flag stands in the text like a letter: between two signs that no name has. */
const FLAG = /\uE000([a-z]{2}(?:-[a-z]{3})?)\uE001/;
const flagIn = (s) => (s?.flag ? `\uE000${s.flag}\uE001` : "");
/** One field's text. Empty = there is nothing to show, never an old value. */
export function valueOf(v, field, W, mat) {
  const [a, b] = field.split(".");
  if (a === "white" || a === "blue") {
    const s = v[SIDE[a][0]];
    if (s === undefined) return "";
    if (b === "name") return nameOf(s, W[a], W);
    if (b === "club" || b === "country") return s[b] ?? "";
    if (b === "flag") return flagIn(s);
    // Only while the timer is heard.
    if (v.phase !== "live" || (b === "yuko" && !v.yuko)) return "";
    return String(v.points[SIDE[a][0]][SCORE.indexOf(b)]);
  }
  if (a === "winner") return v.phase !== "win" ? "" : b === "flag" ? flagIn(v.winner) : b === "name" ? nameOf(v.winner, W[v.side === 1 ? "white" : "blue"], W) : v.winner.club;
  if (a === "idle") return idleOf(v, b, W, mat);
  if (a === "word") return W[b];
  if (a === "clock") return v.phase === "lost" ? W.now : v.phase === "live" && v.clock !== null ? time(v.clock) : "";
  if (a === "hold") return v.phase === "live" && v.hold !== null ? String(v.hold.seconds) : "";
  if (a === "next") return v.phase !== "rest" ? W.next : `${W.rest}${v.clock === null ? "" : ` ${time(v.clock)}`} · ${v.side === 1 ? nameOf(v.first, W.white, W) : nameOf(v.second, W.blue, W)}`;
  if (a === "how") return v.phase === "win" ? (HOW[v.method] ?? W.score) : "";
  if (a === "mat") return String(mat);
  // 24 hours, whatever the computer is set to.
  if (a === "now") return new Date().toLocaleTimeString("sv", { hour: "2-digit", minute: "2-digit" });
  return v[a] ?? "";
}
const fill = (text, get) => text.replace(/\{([a-z]+(?:\.[a-z]+)?)\}/g, (all, k) => (FIELDS.includes(k) ? get(k) : all));
export const sceneOf = (v) => ({ live: "live", lost: "live", next: "next", rest: "next", win: "win", pause: "pause", idle: "idle" })[v.phase] ?? null;

export function colourOf(c, template, v) {
  if (c === "$winner") return template.palette[v.side === 2 ? "blue" : "white"];
  return c.startsWith("$") ? template.palette[c.slice(1)] : c;
}
const rgba = (hex, share = 1) => `rgba(${[1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16)).join(",")},${share})`;
const div = (name, ...children) => {
  const e = document.createElement("div");
  e.className = name;
  e.append(...children);
  return e;
};

export class Stage {
  /** `edit`: also shows where a picture is missing. `still`: a small picture of it, where nothing moves. */
  constructor(place, { lang = "en", mat = 1, edit = false, still = false, missing = "" } = {}) {
    this.root = div("stage");
    place.append(this.root);
    // A text was measured with another font until its own came.
    this.fonts = () => {
      for (const x of this.drawn) x.again?.();
      this.update(this.view);
    };
    document.fonts.addEventListener("loadingdone", this.fonts);
    Object.assign(this, { W: WORDS[lang] ?? WORDS.en, mat, edit, still, missing, view: { phase: "none" }, scene: null, template: null, drawn: [], only: null });
  }
  scale(k) {
    this.root.style.transform = `scale(${k})`;
  }
  remove() {
    document.fonts.removeEventListener("loadingdone", this.fonts);
    this.root.remove();
  }
  /** Draws all from the beginning. `animate`: things come in the way they are set to. */
  draw(template, scene, view, animate = false) {
    Object.assign(this, { template, scene, view });
    const objects = scene === null ? [] : this.placed(template.scenes[scene]);
    this.drawn = objects.filter((o) => o.hidden !== true).map((o) => this.make(o, animate && !this.still));
    this.root.replaceChildren(...this.drawn.map((x) => x.shell));
    this.update(view);
  }
  /** Without any logos the texts stand in the middle of the screen. In the page where it is made nothing moves by itself. */
  placed(objects) {
    if (this.edit || this.scene !== "idle" || this.template.sponsors?.length > 0 || !objects.some((o) => o.type === "logos")) return objects;
    const texts = objects.filter((o) => o.type !== "logos" && o.hidden !== true && o.h < HEIGHT);
    const down = (HEIGHT - Math.min(...texts.map((o) => o.y)) - Math.max(...texts.map((o) => o.y + o.h))) / 2;
    return objects.map((o) => (texts.includes(o) ? { ...o, y: o.y + down } : o));
  }
  /** What is shown now. Only what differs is touched. */
  update(view) {
    this.view = view;
    for (const x of this.drawn) {
      const on = this.visible(x.o) || this.only === x.o;
      if (x.on !== on) {
        x.on = on;
        x.shell.style.display = on ? "" : "none";
      }
      if (on) x.update?.();
    }
  }
  /** Calls it for each picture on the screen: what moves, and the time of day. */
  move() {
    if (this.still) return;
    for (const x of this.drawn) if (x.on) x.move?.();
  }
  get = (field) => valueOf(this.view, field, this.W, this.mat);
  visible(o) {
    const v = this.view;
    const hold = v.phase === "live" ? v.hold : null;
    if (o.when === "hold" && hold === null) return false;
    if (o.when === "hold-white" && hold?.side !== 1) return false;
    if (o.when === "hold-blue" && hold?.side !== 2) return false;
    if (o.when === "golden" && !(v.phase === "live" && v.golden)) return false;
    // A place for yuko alone goes when the rules have none.
    return !(v.phase === "live" && !v.yuko && /^\{(white|blue)\.yuko\}$/.test(o.text ?? ""));
  }

  make(o, animate) {
    const e = div("st-o");
    const s = e.style;
    const colour = (c, share) => rgba(colourOf(c, this.template, this.view), share);
    const x = { o, shell: e, on: null };
    Object.assign(s, { left: `${o.x}px`, top: `${o.y}px`, width: `${o.w}px`, height: `${o.h}px`, opacity: String(o.opacity ?? 1), borderRadius: `${o.radius ?? 0}px` });
    const turned = [o.rot ? `rotate(${o.rot}deg)` : "", o.skew ? `skewX(${o.skew}deg)` : ""].join(" ").trim();
    if (turned !== "") s.transform = turned;
    if (o.fill) {
      const { color, opacity = 1, color2, opacity2 = opacity, angle = 180 } = o.fill;
      s.background = color2 === undefined ? colour(color, opacity) : `linear-gradient(${angle}deg, ${colour(color, opacity)}, ${colour(color2, opacity2)})`;
    }
    if (o.border?.width) s.boxShadow = `inset 0 0 0 ${o.border.width}px ${colour(o.border.color, o.border.opacity ?? 1)}`;
    if (o.shadow) s.filter = `drop-shadow(0 14px 22px rgba(0,0,0,${o.shadow}))`;
    if (o.blur) s.backdropFilter = `blur(${o.blur}px)`;
    if (o.font !== undefined) {
      Object.assign(s, { fontFamily: `"${o.font}", "Arial Narrow", sans-serif`, fontSize: `${o.size}px`, fontWeight: String(o.weight ?? 700), color: colour(o.color, o.textOpacity ?? 1), textAlign: o.align ?? "left", letterSpacing: `${o.spacing ?? 0}px`, textTransform: o.upper ? "uppercase" : "none" });
      if (o.textShadow) s.textShadow = `0 3px 10px rgba(0,0,0,${o.textShadow})`;
    }
    this[o.type]?.(o, e, x);
    if (animate && o.anim !== undefined && o.anim !== "none") {
      // Outside, so that it does not take the place of the turning.
      x.shell = div(`in-${o.anim}`, e);
    }
    return x;
  }
  text(o, e, x) {
    const line = div("st-line");
    // The plate leans, the letters stand straight.
    if (o.skew) line.style.transform = `skewX(${-o.skew}deg)`;
    if (o.cap) e.append(div("st-cap", o.cap));
    e.append(line);
    let was = null;
    x.again = () => void (was = null);
    x.update = () => {
      const now = fill(o.text, this.get);
      if (now === was) return;
      // Every second part is a flag. Names are set as text.
      line.replaceChildren(...now.split(FLAG).flatMap((part, i, all) => {
        if (i % 2 === 0) return part === "" ? [] : [part];
        const flag = document.createElement("img");
        flag.className = all[i + 1] === "" ? "st-flag" : "st-flag st-before";
        flag.src = `/flag/${part}.svg`;
        flag.alt = "";
        return [flag];
      }));
      line.style.fontSize = "";
      // Not on the page yet: measured the next time.
      if (o.long !== "cut" && line.clientWidth === 0 && now !== "") return;
      was = now;
      if (o.long === "cut") return;
      const room = line.clientWidth / line.scrollWidth;
      if (room < 1) line.style.fontSize = `${Math.max(0.5, room * 0.99) * 100}%`;
    };
    if (o.text.includes("{now}")) x.move = x.update;
  }
  ticker(o, e, x) {
    e.classList.add("st-clip");
    const line = div("st-tick");
    e.append(line);
    let [was, width] = [null, 1];
    x.again = () => void (was = null);
    x.update = () => {
      const now = `${fill(o.text, this.get).replace(new RegExp(FLAG, "g"), "").trimEnd()}\u2003\u2003`;
      if (now === was) return;
      was = now;
      line.textContent = now;
      width = line.scrollWidth || 1;
      // Enough for the whole width and one more.
      line.textContent = now.repeat(Math.min(60, Math.ceil(o.w / width) + 1));
    };
    x.move = () => {
      if (o.text.includes("{now}")) x.update();
      line.style.transform = `translateX(${-(((Date.now() / 1000) * (o.speed ?? 100)) % width)}px)`;
    };
  }
  image(o, e, x) {
    e.classList.add("st-clip");
    const ids = o.images.length === 0 && o.sponsors ? (this.template.sponsors ?? []) : o.images;
    if (ids.length === 0) {
      if (this.edit) e.append(div("st-missing", this.missing));
      return;
    }
    const all = ids.slice(0, o.type === "image" ? 1 : undefined).map((id) => this.picture(id, o.fit));
    e.append(...all);
    let was = -1;
    const show = (at) => {
      if (at === was) return;
      const before = was;
      was = at;
      all.forEach((i, n) => {
        const [on, left] = [n === at, n === before];
        const slide = o.effect === "slide";
        i.style.opacity = on || slide ? "1" : "0";
        i.style.visibility = slide && !on && !left ? "hidden" : "visible";
        i.style.transform = slide ? `translateX(${on ? 0 : left ? -101 : 101}%)` : o.effect === "zoom" && !on ? "scale(1.25)" : "none";
      });
    };
    show(0);
    // By the time of day, so that two pages show the same.
    if (all.length > 1) x.move = () => show(Math.floor(Date.now() / 1000 / (o.every ?? 5)) % all.length);
  }
  picture(id, fit = "contain") {
    const i = document.createElement("img");
    i.src = this.template.images[id];
    i.alt = "";
    i.draggable = false;
    i.style.objectFit = fit;
    return i;
  }
  /** The template's logos on white cards, six at a time. */
  logos(o, e, x) {
    const ids = this.template.sponsors ?? [];
    if (ids.length === 0) {
      if (this.edit) e.append(div("st-missing", this.missing));
      return;
    }
    const gap = o.h * 0.065;
    const [w, h] = [(o.w - 2 * gap) / 3, (o.h - gap) / 2];
    const pages = [];
    for (let at = 0; at < ids.length; at += 6) {
      const own = ids.slice(at, at + 6);
      const across = own.length === 4 ? 2 : Math.min(3, own.length);
      const page = div("st-logos", ...own.map((id, i) => {
        const inRow = Math.min(across, own.length - Math.floor(i / across) * across);
        const card = div("st-logo", this.picture(id));
        const top = own.length > 3 ? 0 : (o.h - h) / 2;
        Object.assign(card.style, { left: `${(o.w - inRow * w - (inRow - 1) * gap) / 2 + (i % across) * (w + gap)}px`, top: `${top + Math.floor(i / across) * (h + gap)}px`, width: `${w}px`, height: `${h}px`, borderRadius: `${o.radius ?? 0}px` });
        return card;
      }));
      pages.push(page);
    }
    e.append(...pages);
    let was = -1;
    const show = (at) => {
      if (at === was) return;
      was = at;
      pages.forEach((p, n) => (p.style.opacity = n === at ? "1" : "0"));
    };
    show(0);
    if (pages.length > 1) x.move = () => show(Math.floor(Date.now() / 1000 / (o.every ?? 8)) % pages.length);
  }
  slides(o, e, x) {
    this.image(o, e, x);
  }
  shido(o, e, x) {
    e.classList.add("st-cards");
    Object.assign(e.style, { gap: `${o.h * 0.18}px`, justifyContent: o.align === "right" ? "flex-end" : "flex-start" });
    let was = -1;
    x.update = () => {
      const v = this.view;
      const n = v.phase === "live" ? Math.min(3, v.points[SIDE[o.who][0]][3]) : 0;
      if (n === was) return;
      was = n;
      e.replaceChildren(...Array.from({ length: n }, (_, i) => {
        // The third shido is hansoku-make.
        const card = div(i === 2 ? "st-red" : "");
        Object.assign(card.style, { width: `${o.h * 0.64}px`, borderRadius: `${o.h * 0.13}px` });
        return card;
      }));
    };
  }
  confetti(o, e) {
    e.classList.add("st-clip");
    if (this.still || o.colors.length === 0) return;
    e.append(...Array.from({ length: 44 }, (_, i) => {
      const c = div("st-falls");
      Object.assign(c.style, { left: `${(i * 197) % 100}%`, width: `${12 + (i % 3) * 7}px`, height: `${26 + (i % 4) * 9}px`, background: rgba(colourOf(o.colors[i % o.colors.length], this.template, this.view)), animationDuration: `${2.6 + (i % 5) * 0.45}s`, animationDelay: `-${((i * 37) % 100) / 30}s` });
      return c;
    }));
  }
}
export const fit = (width) => width / WIDTH;
export { HEIGHT, WIDTH };
