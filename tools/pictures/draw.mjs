// SPDX-License-Identifier: GPL-3.0-or-later
// The two pictures of a competition on three mats, for the README and docs/network.md.
//   PLAYWRIGHT=<folder with playwright>/ node tools/pictures/draw.mjs
// Writes docs/images/<name>.<language>.png. The words are in words.mjs.
import { readFileSync } from "node:fs";
import path from "node:path";
import { createRequire } from "node:module";
import { WORDS } from "./words.mjs";

const root = path.join(import.meta.dirname, "../..");
const W = 1200;
/** The words of the language being drawn. */
let w = WORDS.en;
const esc = (s) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;");
const box = (x, y, w, h, title, lines = [], kind = "") =>
  `<g class="box ${kind}"><rect x="${x}" y="${y}" width="${w}" height="${h}" rx="6"/><text class="t" x="${x + 14}" y="${y + 29}">${esc(title)}</text>${lines.map((l, i) => `<text class="s" x="${x + 14}" y="${y + 54 + i * 22}">${esc(l)}</text>`).join("")}</g>`;
const line = (d, kind, { from = false, to = true } = {}) =>
  `<path class="line ${kind}" d="${d}"${from ? ` marker-start="url(#${kind})"` : ""}${to ? ` marker-end="url(#${kind})"` : ""}/>`;
const nr = (x, y, n, kind) => `<g class="nr ${kind}"><circle cx="${x}" cy="${y}" r="15"/><text x="${x}" y="${y + 6}" text-anchor="middle">${n}</text></g>`;
const say = (x, y, text, at = "start") => `<text class="l" x="${x}" y="${y}" text-anchor="${at}">${esc(text)}</text>`;
const mat = (x, y, n) =>
  `<rect class="safe" x="${x}" y="${y}" width="370" height="96"/><rect class="fight" x="${x + 20}" y="${y + 16}" width="330" height="64"/><circle class="white" cx="${x + 170}" cy="${y + 48}" r="13"/><circle class="blue" cx="${x + 208}" cy="${y + 48}" r="13"/><text class="mat" x="${x + 34}" y="${y + 57}">${w.mat} ${n}</text>`;
const heads = ["js", "cd", "hand"].map((k) => `<marker id="${k}" class="${k}" viewBox="0 0 12 14" refX="11" refY="7" markerWidth="12" markerHeight="14" orient="auto-start-reverse" markerUnits="userSpaceOnUse"><path d="M0 0 L12 7 L0 14 Z"/></marker>`).join("");
const bands = (h, hall) => `<rect class="net" width="${W}" height="180"/><text class="z" x="20" y="30">${w.net}</text><rect class="hall" y="238" width="${W}" height="${h - 238}"/><text class="z" x="20" y="268">${esc(hall)}</text>`;
const X = [20, 415, 810];
const timer = (x, y, n, lines) =>
  box(x, y, 212, 104, w.timer(n), lines, "js") + box(x + 256, y, 114, 104, ...w.display) + line(`M${x + 214} ${y + 78} H${x + 252}`, "js");

/** JudoShiai runs the competition; CompDesk listens. */
const listening = () => {
  const H = 1000, Y = 292, B = 584, T = 706;
  return [H, bands(H, w.hall),
    box(20, 46, 236, 112, ...w.org),
    box(560, 46, 300, 112, ...w.cloud, "cd"),
    box(1000, 46, 180, 112, ...w.live),
    line("M258 90 H556", "cd", { from: true }), nr(407, 90, 1, "cd"),
    line("M862 90 H996", "cd"), nr(929, 90, 12, "cd"),
    line(`M138 160 V209 H470 V${Y - 4}`, "hand"), nr(250, 209, 2, "hand"), say(274, 202, w.file),
    box(20, Y, 190, 70, "JudoWeight", [w.weight]), box(20, Y + 82, 190, 70, "JudoJudogi", [w.judogi]), box(20, Y + 164, 190, 70, "JudoInfo", [w.info]),
    box(330, Y, 270, 234, "JudoShiai", w.shiai, "js"),
    box(700, Y, 270, 234, "CompDesk Hall", w.listens, "cd"),
    box(1060, Y, 120, 112, "OBS", w.obs),
    ...[[35, 3, true], [117, 4, true], [199, 5, false]].flatMap(([y, n, from]) => [from ? line(`M212 ${Y + y} H326`, "js", { from }) : line(`M328 ${Y + y} H214`, "js"), nr(270, Y + y, n, "js")]),
    say(270, Y + 82, "TCP 2310", "middle"),
    line(`M698 ${Y + 117} H604`, "cd"), nr(650, Y + 117, 9, "cd"), say(650, Y + 66, w.reads, "middle"), say(650, Y + 90, "TCP 8088", "middle"),
    line(`M972 ${Y + 56} H1056`, "cd"), nr(1014, Y + 56, 10, "cd"), say(1014, Y + 30, "4382", "middle"),
    line(`M790 ${Y - 2} V162`, "cd"), nr(790, 209, 11, "cd"), say(814, 215, w.outwards),
    line(`M465 ${B} V${Y + 238}`, "js"), line(`M100 ${T - 4} V${B} H890 V${T - 4}`, "js", { from: true }), line(`M495 ${B} V${T - 4}`, "js"),
    `<path class="cut" d="M835 ${B - 9} V${B + 9} M890 ${B + 35} V${B + 53} M495 ${B + 35} V${B + 53}"/>`,
    line(`M835 ${B + 44} V${Y + 238}`, "cd"), line(`M196 ${T - 2} V${B + 44} H986 V${T - 2} M591 ${B + 44} V${T - 2}`, "cd", { to: false }),
    line(`M890 ${B + 30} V${T - 4}`, "js"), line(`M495 ${B + 30} V${T - 4}`, "js"),
    nr(120, B, 6, "js"), say(144, B - 10, `${w.matches}, TCP 2310`),
    nr(620, B + 44, 8, "cd"), say(644, B + 72, `${w.score}, TCP 2312`),
    ...X.flatMap((x, i) => [timer(x, T, i + 1, w.table), nr(x + 234, T + 46, 7, "js"), mat(x, T + 126, i + 1)]),
    `<text class="s" x="20" y="${H - 22}">${w.find}</text>`];
};

/** CompDesk runs the competition; JudoTimer stays on two of the mats. */
const paired = () => {
  const H = 866, Y = 292, T = 594;
  return [H, bands(H, w.hall),
    box(20, 46, 236, 112, w.org[0], w.org2),
    box(440, 46, 500, 112, w.cloud[0], w.cloud2, "cd"),
    line("M258 90 H436", "cd", { from: true }), nr(347, 90, 1, "cd"),
    box(20, Y, 230, 134, "JudoShiai", w.off, "off"),
    box(330, Y, 300, 156, "CompDesk Hall", w.place, "cd"),
    box(700, Y, 290, 156, ...w.box, "cd"),
    box(1060, Y, 120, 112, ...w.screens),
    line(`M540 ${Y - 2} V162`, "cd", { from: true }), nr(540, 209, 2, "cd"), say(564, 215, "HTTPS"),
    line(`M870 ${Y - 2} V162`, "cd", { from: true }), nr(870, 209, 5, "cd"), say(894, 215, "HTTPS"),
    line(`M992 ${Y + 56} H1056`, "cd"), nr(1024, Y + 56, 6, "cd"), say(1024, Y + 30, "4310", "middle"),
    line(`M480 520 V${Y + 160}`, "js"), line(`M100 ${T - 4} V520 H510 V${T - 4}`, "js", { from: true }), nr(120, 520, 3, "js"), say(144, 510, `${w.matches}, TCP 2310`),
    line(`M890 ${T - 4} V${Y + 160}`, "cd", { from: true }), nr(890, 520, 4, "cd"), say(914, 526, `${w.port} 4310`),
    ...[0, 1].flatMap((i) => [timer(X[i], T, i + 1, w.own), mat(X[i], T + 126, i + 1)]),
    box(810, T, 370, 104, w.board, w.browser, "cd"), mat(810, T + 126, 3)];
};

const font = (family, weight, file) => `@font-face{font-family:"${family}";font-weight:${weight};src:url(data:font/woff2;base64,${readFileSync(path.join(root, "vendor/fonts", file)).toString("base64")})}`;
const css = `${font("Barlow Condensed", 700, "barlow-condensed-latin-700-normal.woff2")}${font("Inter", 500, "inter-latin-500-normal.woff2")}${font("Inter", 600, "inter-latin-600-normal.woff2")}
text{font:500 17px Inter,sans-serif;fill:#141821}.t{font:600 19px Inter,sans-serif}.s{fill:#4a5263}.l{font-weight:600}.z,.mat{font:700 25px "Barlow Condensed",sans-serif}
.net{fill:#fde3d9}.hall{fill:#dfe8fb}.box rect{fill:#fff;stroke:#b9c1d0;stroke-width:1.5}.box.js rect{stroke:#1746b0;stroke-width:3}.box.cd rect{stroke:#c22e0c;stroke-width:3}.box.off rect{fill:none;stroke:#6b7488;stroke-dasharray:6 6}
.line{fill:none;stroke-width:3}.line.js{stroke:#1746b0}.line.cd{stroke:#c22e0c}.line.hand{stroke:#4a5263;stroke-dasharray:9 7}marker.js path,.nr.js circle{fill:#1746b0}marker.cd path,.nr.cd circle{fill:#c22e0c}marker.hand path,.nr.hand circle{fill:#4a5263}.nr text{fill:#fff;font-weight:600;font-size:16px}
.cut{stroke:#dfe8fb;stroke-width:14}.safe{fill:#e8c552}.fight{fill:#2f56e0}.mat{fill:#fff}.white{fill:#fff;stroke:#141821;stroke-width:2}.blue{fill:#0d1f6b;stroke:#fff;stroke-width:2}`;
const svg = ([h, ...parts], label) => `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${h}" viewBox="0 0 ${W} ${h}" role="img" aria-label="${label}"><style>${css}</style><defs>${heads}</defs><rect width="${W}" height="${h}" fill="#fff"/>${parts.join("\n")}</svg>`;

const { chromium } = createRequire(path.resolve(process.env.PLAYWRIGHT ?? "", "x.js"))("@playwright/test");
const browser = await chromium.launch();
const small = process.env.CHECK; // Also a picture as wide as in a README on GitHub.
for (const lang of Object.keys(WORDS)) {
  w = WORDS[lang];
  for (const [name, text] of [["judoshiai-runs", svg(listening(), w.alt[0])], ["compdesk-runs", svg(paired(), w.alt[1])]]) {
    const page = await browser.newPage({ viewport: { width: W, height: 1000 }, deviceScaleFactor: 2 });
    await page.setContent(`<body style="margin:0">${text}`);
    await page.evaluate(() => document.fonts.ready);
    const wide = await page.evaluate(() => [...document.querySelectorAll(".box")].flatMap((b) => {
      const edge = b.querySelector("rect").getBoundingClientRect().right - 4;
      return [...b.querySelectorAll("text")].filter((t) => t.getBoundingClientRect().right > edge).map((t) => t.textContent);
    }));
    if (wide.length > 0) throw new Error(`${lang}, ${name}: too wide: ${wide.join(" | ")}`);
    await page.locator("svg").screenshot({ path: path.join(root, "docs/images", `${name}.${lang}.png`) });
    if (small) {
      await page.setViewportSize({ width: 850, height: 800 });
      await page.addStyleTag({ content: "svg{width:850px;height:auto}" });
      await page.locator("svg").screenshot({ path: path.join(small, `${name}-${lang}-850.png`), scale: "css" });
    }
  }
}
await browser.close();
