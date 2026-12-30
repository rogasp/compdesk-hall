// SPDX-License-Identifier: GPL-3.0-or-later
/**
 * The templates that come with the program. `n` gives an object's name in the person's language.
 * A place for a picture is empty until the club puts one in, and then nothing is shown there.
 */
import { FORMAT } from "./template.js";

const fill = (color, opacity = 1, more = {}) => ({ fill: { color, opacity, ...more } });
const words = (text, size, color = "$ink", more = {}) => ({ text, font: "Barlow Condensed", size, weight: 700, color, ...more });
const o = (type, name, x, y, w, h, ...more) => Object.assign({ type, name, x, y, w, h }, ...more);

function next(n, font, weight, bg) {
  const big = { align: "center", font, weight, upper: true };
  return [
    o("box", n("background"), 0, 0, 1920, 1080, fill("$dark", bg), { anim: "fade" }),
    o("text", n("heading"), 460, 200, 1000, 64, fill("$accent"), { radius: 10 }, words("{next} · {word.mat} {mat}", 34, "$dark", { align: "center" })),
    o("text", n("category"), 260, 290, 1400, 90, words("{category}", 72, "$light", big)),
    ...[["white", "$ink", 240, "left"], ["blue", "$light", 980, "right"]].flatMap(([side, ink, x, anim]) => [
      o("box", n(`${side}.plate`), x, 440, 700, 280, fill(`$${side}`, 0.94), { radius: 22, anim }),
      o("text", n(`${side}.name`), x + 30, 480, 640, 120, words(`{${side}.flag}{${side}.name}`, 78, ink, big)),
      o("text", n(`${side}.club`), x + 30, 610, 640, 50, words(`{${side}.club}`, 32, ink, { align: "center", font: "Inter", weight: 500 })),
    ]),
    o("slides", n("sponsors"), 800, 800, 320, 152, { sponsors: true, images: [], every: 4, effect: "fade", fit: "contain", radius: 10 }),
  ];
}
function win(n, font, weight, bg) {
  const big = { align: "center", font, weight, upper: true };
  return [
    o("box", n("background"), 0, 0, 1920, 1080, fill("$dark", bg)),
    o("confetti", n("confetti"), 0, 0, 1920, 1080, { colors: ["$accent", "$light", "$winner"] }),
    o("box", n("plate"), 360, 250, 1200, 560, fill("$dark", 0.9), { radius: 28, shadow: 0.5, anim: "pop" }),
    o("box", n("winner.color"), 420, 250, 1080, 18, fill("$winner")),
    o("text", n("how"), 400, 300, 1120, 240, words("{how}", 220, "$accent", { ...big, anim: "pop" })),
    o("text", n("winner.name"), 400, 560, 1120, 130, words("{winner.flag}{winner.name}", 96, "$light", big)),
    o("text", n("winner.club"), 400, 700, 1120, 56, words("{winner.club}", 36, "$light", { align: "center", font: "Inter", weight: 500, textOpacity: 0.8 })),
  ];
}
function pause(n, font, weight, bg) {
  return [
    o("box", n("background"), 0, 0, 1920, 1080, fill("$dark", bg), { anim: "fade" }),
    o("image", n("mark"), 860, 150, 200, 200, { images: [], fit: "contain" }),
    o("text", n("heading"), 260, 380, 1400, 170, words("{word.soon}", 120, "$light", { align: "center", font, weight })),
    o("text", n("now"), 660, 560, 600, 80, words("{now}", 64, "$accent", { align: "center" })),
    o("slides", n("sponsors"), 710, 690, 500, 238, { sponsors: true, images: [], every: 5, effect: "slide", fit: "contain", radius: 14 }),
  ];
}
/** No match on the mat. The text is the program's own, and the logos are the template's. */
function idle(n, font, weight, bg) {
  const mid = { align: "center" };
  return [
    o("box", n("background"), 0, 0, 1920, 1080, fill("$dark", bg), { anim: "fade" }),
    o("text", n("heading"), 610, 130, 700, 64, fill("$accent"), { radius: 10 }, words("{idle.tag}", 34, "$dark", { ...mid, upper: true })),
    o("text", n("idle.title"), 160, 225, 1600, 170, words("{idle.title}", 128, "$light", { ...mid, font, weight })),
    o("text", n("idle.text"), 260, 410, 1400, 60, words("{idle.text}", 40, "$light", { ...mid, font: "Inter", weight: 500, textOpacity: 0.85 })),
    o("logos", n("sponsors"), 250, 560, 1420, 385, { every: 8, radius: 16 }),
  ];
}
const scenes = (n, live, font, weight, [a, b, c]) => ({ live, next: next(n, font, weight, a), win: win(n, font, weight, b), pause: pause(n, font, weight, c), idle: idle(n, font, weight, c) });
const SCORE = ["ippon", "waza", "yuko"];

/** Today's strip, as near as this format comes. */
function standard(n) {
  const cell = (side, x, order) => SCORE.map((k, i) => o("text", n(`${side}.${k}`), x + (order ? 2 - i : i) * 54, 926, 50, 62, fill(side === "white" ? "$dark" : "$light", side === "white" ? 0.07 : 0.12), { radius: 6 }, words(`{${side}.${k}}`, 36, side === "white" ? "$ink" : "$light", { align: "center", cap: k[0].toUpperCase() })));
  const held = (side, x) => o("box", n(`${side}.held`), x, 914, 915, 86, { border: { width: 4, color: "$accent", opacity: 1 }, radius: 8, when: `hold-${side}` });
  return scenes(n, [
    o("box", n("white.plate"), 42, 914, 915, 86, fill("$white", 0.88), { radius: 8, anim: "up" }),
    o("box", n("blue.plate"), 963, 914, 915, 86, fill("$blue", 0.88), { radius: 8, anim: "up" }),
    held("white", 42), held("blue", 963),
    o("text", n("white.name"), 54, 927, 680, 40, words("{white.flag}{white.name}", 34, "$ink", { upper: true })),
    o("text", n("white.club"), 54, 966, 680, 24, words("{white.club}", 15, "$ink", { font: "Inter", weight: 500, textOpacity: 0.85 })),
    o("text", n("blue.name"), 1186, 927, 680, 40, words("{blue.flag}{blue.name}", 34, "$light", { upper: true, align: "right" })),
    o("text", n("blue.club"), 1186, 966, 680, 24, words("{blue.club}", 15, "$light", { font: "Inter", weight: 500, align: "right", textOpacity: 0.85 })),
    ...cell("white", 787, false), ...cell("blue", 975, true),
    o("shido", n("white.shido"), 723, 946, 50, 22, { who: "white", align: "right" }),
    o("shido", n("blue.shido"), 1147, 946, 50, 22, { who: "blue", align: "left" }),
    o("box", n("bar"), 760, 1006, 400, 42, fill("$dark", 0.74), { radius: 6 }),
    o("text", n("category"), 776, 1006, 250, 42, words("{category} · {word.mat} {mat}", 16, "$light", { font: "Inter", weight: 500 })),
    o("text", n("clock"), 1034, 1006, 112, 42, words("{clock}", 30, "$light", { align: "right" })),
    o("text", n("held"), 800, 868, 320, 40, fill("$accent"), { radius: 6, when: "hold" }, words("Osaekomi {hold}", 24, "$dark", { align: "center" })),
  ], "Barlow Condensed", 700, [0.72, 0.35, 0.8]);
}
function gala(n) {
  const [A, B] = [{ font: "Anton", weight: 400 }, { font: "Oswald", weight: 500 }];
  const score = (s) => SCORE.map((k) => `{${s}.${k}}`).join("");
  const held = (side, x) => o("text", n(`${side}.held`), x, 820, 330, 60, fill("$accent"), { skew: -14, when: `hold-${side}`, anim: "up" }, words("Osaekomi {hold}", 36, "$dark", { ...A, align: "center" }));
  return scenes(n, [
    o("box", n("background"), 0, 846, 1920, 234, fill("$dark", 0, { color2: "$dark", opacity2: 0.95, angle: 180 })),
    o("box", n("white.plate"), 70, 892, 800, 104, fill("$white", 0.96), { skew: -14, anim: "left" }),
    o("box", n("blue.plate"), 1050, 892, 800, 104, fill("$blue", 0.96, { color2: "#0b237a", opacity2: 0.96, angle: 90 }), { skew: -14, anim: "right" }),
    o("box", n("white.edge"), 60, 892, 14, 104, fill("$accent"), { skew: -14, anim: "left" }),
    o("box", n("blue.edge"), 1846, 892, 14, 104, fill("$accent"), { skew: -14, anim: "right" }),
    o("text", n("white.name"), 112, 906, 520, 56, words("{white.flag}{white.name}", 42, "$ink", { ...A, upper: true })),
    o("text", n("white.club"), 112, 960, 520, 28, words("{white.club}", 21, "$ink", B)),
    o("text", n("blue.name"), 1288, 906, 520, 56, words("{blue.flag}{blue.name}", 42, "$light", { ...A, upper: true, align: "right" })),
    o("text", n("blue.club"), 1288, 960, 520, 28, words("{blue.club}", 21, "$light", { ...B, align: "right" })),
    o("text", n("white.score"), 652, 892, 190, 104, words(score("white"), 76, "$ink", { ...A, align: "center", spacing: 12 })),
    o("text", n("blue.score"), 1080, 892, 190, 104, words(score("blue"), 76, "$light", { ...A, align: "center", spacing: 12 })),
    o("text", n("clock"), 872, 872, 176, 136, fill("$accent"), { skew: -14, shadow: 0.5, anim: "pop" }, words("{clock}", 80, "$dark", { ...A, align: "center" })),
    o("shido", n("white.shido"), 112, 1006, 120, 30, { who: "white", align: "left" }),
    o("shido", n("blue.shido"), 1688, 1006, 120, 30, { who: "blue", align: "right" }),
    o("text", n("category"), 560, 1022, 800, 36, words("{category} · {word.mat} {mat}", 26, "$accent", { ...B, align: "center", spacing: 2, upper: true })),
    held("white", 70), held("blue", 1520),
    o("slides", n("sponsors"), 1580, 60, 280, 134, { images: [], every: 4, effect: "fade", fit: "contain", radius: 6 }),
    o("image", n("mark"), 60, 54, 140, 140, { images: [], fit: "contain" }),
  ], "Anton", 400, [0.82, 0.55, 0.86]);
}
function corner(n) {
  const A = { font: "Archivo" };
  const score = (s) => SCORE.map((k) => `{${s}.${k}}`).join(" ");
  const row = (side, y, ink) => [
    o("box", n(`${side}.plate`), 56, y, 504, 46, fill(`$${side}`, 0.96), { radius: 8 }),
    o("text", n(`${side}.name`), 72, y, 300, 46, words(`{${side}.flag}{${side}.name}`, 26, ink, A)),
    o("shido", n(`${side}.shido`), 376, y + 13, 60, 20, { who: side, align: "right" }),
    o("text", n(`${side}.score`), 444, y, 104, 46, words(score(side), 30, ink, { ...A, weight: 900, align: "right" })),
  ];
  return scenes(n, [
    o("box", n("background"), 48, 48, 520, 150, fill("$dark", 0.82), { radius: 14, blur: 12 }),
    ...row("white", 56, "$ink"), ...row("blue", 106, "$light"),
    o("text", n("category"), 72, 154, 330, 40, words("{category}", 19, "$light", { ...A, weight: 500, textOpacity: 0.85 })),
    o("text", n("clock"), 420, 154, 128, 40, words("{clock}", 28, "$light", { ...A, weight: 900, align: "right" })),
    o("text", n("held"), 48, 206, 260, 42, fill("$accent"), { radius: 10, when: "hold", anim: "up" }, words("Osaekomi {hold}", 22, "$dark", { ...A, align: "center" })),
  ], "Archivo", 900, [0.6, 0.4, 0.7]);
}
function club(n) {
  const A = { font: "Archivo" };
  const score = (s) => SCORE.map((k) => `{${s}.${k}}`).join(" ");
  return scenes(n, [
    o("box", n("bar"), 0, 930, 1920, 150, fill("$dark", 0.92, { color2: "$accent", opacity2: 0.92, angle: 90 })),
    o("box", n("white.plate"), 180, 880, 640, 110, fill("$white"), { radius: 55, shadow: 0.35, anim: "up" }),
    o("box", n("blue.plate"), 1100, 880, 640, 110, fill("$blue"), { radius: 55, shadow: 0.35, anim: "up" }),
    o("text", n("white.name"), 226, 890, 380, 56, words("{white.flag}{white.name}", 42, "$ink", { ...A, weight: 900 })),
    o("text", n("white.club"), 226, 942, 380, 30, words("{white.club}", 22, "$ink", { ...A, weight: 500 })),
    o("text", n("blue.name"), 1314, 890, 380, 56, words("{blue.flag}{blue.name}", 42, "$light", { ...A, weight: 900, align: "right" })),
    o("text", n("blue.club"), 1314, 942, 380, 30, words("{blue.club}", 22, "$light", { ...A, weight: 500, align: "right" })),
    o("text", n("white.score"), 620, 890, 180, 90, fill("$accent"), { radius: 45 }, words(score("white"), 50, "$dark", { ...A, weight: 900, align: "center" })),
    o("text", n("blue.score"), 1120, 890, 180, 90, fill("$light"), { radius: 45 }, words(score("blue"), 50, "$blue", { ...A, weight: 900, align: "center" })),
    o("text", n("clock"), 840, 866, 240, 138, fill("$light"), { radius: 69, shadow: 0.4 }, words("{clock}", 78, "$dark", { ...A, weight: 900, align: "center" })),
    o("shido", n("white.shido"), 226, 846, 110, 28, { who: "white", align: "left" }),
    o("shido", n("blue.shido"), 1584, 846, 110, 28, { who: "blue", align: "right" }),
    o("ticker", n("ticker"), 0, 1020, 1920, 50, words("{category} · {word.mat} {mat}    {now}", 28, "$light", A), { speed: 110 }),
    o("image", n("mark"), 40, 862, 120, 120, { images: [], fit: "contain" }),
    o("slides", n("sponsors"), 1760, 866, 140, 68, { images: [], every: 5, effect: "fade", fit: "contain", radius: 8 }),
    o("text", n("held"), 840, 800, 240, 56, fill("$accent"), { radius: 28, when: "hold", anim: "pop" }, words("Osaekomi {hold}", 28, "$dark", { ...A, align: "center" })),
  ], "Archivo", 900, [0.85, 0.5, 0.9]);
}
function tv(n) {
  const B = { font: "Big Shoulders Display", weight: 900 };
  const half = (side, y, ink, cell) => [
    o("text", n(`${side}.name`), 60, y + 40, 1120, 190, words(`{${side}.flag}{${side}.name}`, 150, ink, { ...B, upper: true })),
    o("text", n(`${side}.club`), 64, y + 240, 900, 70, words(`{${side}.club}`, 50, ink, { textOpacity: 0.8 })),
    ...SCORE.map((k, i) => o("text", n(`${side}.${k}`), 1210 + i * 230, y + 45, 210, 340, cell, { radius: 14 }, words(`{${side}.${k}}`, 240, ink, { ...B, align: "center" }))),
    o("shido", n(`${side}.shido`), 64, y + 326, 240, 72, { who: side, align: "left" }),
  ];
  return scenes(n, [
    o("box", n("white.plate"), 0, 0, 1920, 430, fill("$white")), o("box", n("blue.plate"), 0, 430, 1920, 430, fill("$blue")), o("box", n("bar"), 0, 860, 1920, 220, fill("$dark")),
    ...half("white", 0, "$ink", fill("$dark", 0.07)), ...half("blue", 430, "$light", fill("$light", 0.14)),
    o("text", n("clock"), 640, 866, 600, 208, words("{clock}", 190, "$light", { ...B, align: "center" })),
    o("text", n("category"), 60, 890, 560, 80, words("{category}", 50, "$light")),
    o("text", n("mat"), 60, 970, 560, 80, words("{word.mat} {mat}", 50, "$light", { textOpacity: 0.8 })),
    o("text", n("held"), 1280, 890, 300, 160, fill("$accent"), { radius: 14, when: "hold", anim: "pop" }, words("{hold}", 140, "$dark", { ...B, align: "center" })),
    o("slides", n("sponsors"), 1610, 894, 270, 150, { images: [], every: 6, effect: "slide", fit: "contain", radius: 10 }),
  ], "Big Shoulders Display", 900, [1, 1, 1]);
}

const PALETTES = {
  standard: { accent: "#f2a20f", white: "#f4f6f9", blue: "#1f4fb4", ink: "#141821", dark: "#0b0e13", light: "#ffffff" },
  gala: { accent: "#f5b82e", white: "#f7f3e8", blue: "#1746d0", ink: "#15110a", dark: "#0b0907", light: "#fffaf0" },
  corner: { accent: "#f5cc2e", white: "#ffffff", blue: "#1c4fd6", ink: "#10151c", dark: "#10151c", light: "#ffffff" },
  club: { accent: "#ff5a4e", white: "#fff8ef", blue: "#14507a", ink: "#3a1330", dark: "#3a1330", light: "#ffffff" },
  tv: { accent: "#ffd23c", white: "#ffffff", blue: "#0f3fb8", ink: "#0c1018", dark: "#0c1018", light: "#ffffff" },
};
const MAKE = { standard, gala, corner, club, tv };
export const BUILT_IN = Object.keys(MAKE);
export const builtIn = (id, n = (key) => key) => ({ format: FORMAT, name: n(`template.${id}`), palette: PALETTES[id], scenes: MAKE[id](n), sponsors: [], images: {} });

/** One made before there was a scene for no matches gets it, in its own colours. Its empty slideshows show the logos. */
export function whole(x, n = (key) => key) {
  const s = x?.scenes;
  if (typeof s !== "object" || s === null || Array.isArray(s) || Object.hasOwn(s, "idle")) return x;
  const with_ = (scene) => (Array.isArray(scene) ? scene.map((q) => (q?.type === "slides" && Array.isArray(q.images) && q.images.length === 0 ? { ...q, sponsors: true } : q)) : scene);
  return { ...x, scenes: { ...s, next: with_(s.next), pause: with_(s.pause), idle: idle(n, "Barlow Condensed", 700, 0.86) } };
}
