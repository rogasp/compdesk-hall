// SPDX-License-Identifier: GPL-3.0-or-later
// Shows one mat's strip. ?lang=sv|en|de|fr|es (the browser's language unless given), ?preview for a
// background. When nothing is heard from the hall program the score is taken away at once.
const WORDS = {
  en: { mat: "Mat", next: "Next match", winner: "Winner", white: "White", blue: "Blue", now: "In progress", score: "Score at full time", rest: "Rest time" },
  sv: { mat: "Matta", next: "Nästa match", winner: "Vinnare", white: "Vit", blue: "Blå", now: "Pågår", score: "Poäng vid full tid", rest: "Vilotid" },
  de: { mat: "Matte", next: "Nächster Kampf", winner: "Sieger", white: "Weiß", blue: "Blau", now: "Läuft", score: "Wertung bei Kampfende", rest: "Ruhezeit" },
  fr: { mat: "Tapis", next: "Combat suivant", winner: "Vainqueur", white: "Blanc", blue: "Bleu", now: "En cours", score: "Score à la fin du temps", rest: "Temps de repos" },
  es: { mat: "Tatami", next: "Siguiente combate", winner: "Ganador", white: "Blanco", blue: "Azul", now: "En curso", score: "Puntuación al final", rest: "Tiempo de descanso" },
};
const HOW = { ippon: "Ippon", "hansoku-make": "Hansoku-make", "golden-score": "Golden score", hantei: "Hantei" };
const SILENT_MS = 2500;
const query = new URLSearchParams(location.search);
const lang = (query.get("lang") ?? navigator.language).slice(0, 2);
const W = WORDS[lang] ?? WORDS.en;
document.documentElement.lang = lang in WORDS ? lang : "en";
if (query.has("preview")) document.body.classList.add("preview");
const mat = location.pathname.split("/")[2];

/** el("div.a.b", child, child): text is always set as text. */
const el = (spec, ...children) => {
  const [tag, ...classes] = spec.split(".");
  const e = document.createElement(tag);
  e.className = classes.join(" ");
  e.append(...children.filter((c) => c !== null));
  return e;
};
const time = (s) => `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;
const set = (e, text) => {
  if (e.textContent !== text) e.textContent = text;
};

let root = null;
let drawn = "";
let fill = () => {};
const show = (e) => {
  root?.remove();
  root = e;
  if (e) document.body.append(e);
};

function strip(v, live) {
  const parts = {};
  const half = (key, colour) => {
    const cells = ["ippon", "waza-ari", ...(v.yuko ? ["yuko"] : [])].map((k, i) => ({ i, value: el("b.d", "0"), k }));
    parts[key] = { cells, cards: el("div.cards") };
    parts[key].box = el(`div.half.${colour}`,
      el("div.who", el("span.name.d.cut", v[key].name ?? W[colour]), v[key].club ? el("span.club.cut", v[key].club) : null),
      ...(live ? [parts[key].cards, el("div.cells", ...cells.map((c) => el("div.cell", el("small", c.k[0].toUpperCase()), c.value)))] : []));
    return parts[key].box;
  };
  const clock = el("span.clock.d");
  show(el("div.strip", el("div.halves", half("first", "white"), half("second", "blue")), el("div.bar", el("span", [v.category, `${W.mat} ${mat}`].filter(Boolean).join(" · ")), clock)));
  if (!live) return set(clock, W.now);
  fill = (n) => {
    for (const [key, side] of [["first", 1], ["second", 2]]) {
      const p = n.points[key];
      for (const c of parts[key].cells) set(c.value, String(p[c.i]));
      // The third shido is hansoku-make.
      if (parts[key].cards.childElementCount !== Math.min(3, p[3]))
        parts[key].cards.replaceChildren(...Array.from({ length: Math.min(3, p[3]) }, (_, i) => el(i === 2 ? "i.red" : "i")));
      parts[key].box.classList.toggle("held", n.hold?.side === side);
    }
    set(clock, `${n.hold ? `Osaekomi ${n.hold.seconds} · ` : ""}${n.clock === null ? "" : time(n.clock)}`);
    clock.classList.toggle("golden", n.golden);
  };
}
/** The next match, or one that waits for an athlete's rest time. */
function next(v) {
  const tag = el("span.tag", `${W.next} · ${W.mat} ${mat}`);
  const card = (s, colour) => el(`div.card.${colour}`, el("span.n.d", s.name ?? W[colour]), s.club ? el("span.c", s.club) : null);
  show(el("div.next", tag, el("span.cat.d", v.category), el("div.pair", card(v.first, "white"), card(v.second, "blue"))));
  if (v.phase !== "rest") return;
  const who = v.side === 1 ? v.first.name ?? W.white : v.second.name ?? W.blue;
  fill = (n) => set(tag, `${W.rest}${n.clock === null ? "" : ` ${time(n.clock)}`} · ${who}`);
}
function win(v) {
  const how = HOW[v.method] ?? W.score;
  const confetti = Array.from({ length: 26 }, (_, i) => {
    const c = el("span.fall");
    Object.assign(c.style, {
      left: `${((i * 197) % 1260) / 12.8}vw`, width: `${10 + (i % 3) * 6}px`, height: `${22 + (i % 4) * 8}px`,
      background: ["#f2a20f", "#ffffff", "#f5cc2e", "#e9edf4", "#f2a20f"][i % 5], animationDuration: `${2.6 + (i % 5) * 0.45}s`, animationDelay: `${0.3 + ((i * 37) % 100) / 60}s`,
    });
    return c;
  });
  const colour = v.side === 1 ? "white" : "blue";
  show(el(v.side === 1 ? "div.win" : "div.win.b", el("i.b1"), el("i.b2"), el("i.r1"), el("i.r2"), ...confetti,
    el("div.mid", el("div.box", el(how.length > 14 ? "span.how.d.long" : "span.how.d", how),
      el("div.line", el("span.n.d", v.winner.name ?? W[colour]), v.winner.name ? el("span.chip", W[colour]) : null),
      el("span.won", [W.winner, v.winner.club].filter(Boolean).join(" · "))))));
}

/** Draws again only what is another picture; numbers change in place. */
function draw(v) {
  const key = JSON.stringify([v.phase, v.category, v.first, v.second, v.winner, v.method, v.yuko, v.side]);
  if (key !== drawn) {
    drawn = key;
    fill = () => {};
    if (v.phase === "live" || v.phase === "lost") strip(v, v.phase === "live");
    else if (v.phase === "next" || v.phase === "rest") next(v);
    else if (v.phase === "win") win(v);
    else show(null);
  }
  fill(v);
}

let last = { phase: "none" };
let heard = 0;
const source = new EventSource(`/mat/${mat}/live`);
source.onmessage = (e) => {
  heard = performance.now();
  last = JSON.parse(e.data);
  draw(last);
};
source.addEventListener("beat", () => {
  // Everything comes in order: what came last still holds, also after a silence.
  heard = performance.now();
  draw(last);
});
const lost = () => draw(last.phase === "live" || last.phase === "lost" ? { phase: "lost", category: last.category, first: last.first, second: last.second } : { phase: "none" });
source.onerror = lost;
setInterval(() => {
  if (performance.now() - heard > SILENT_MS) lost();
}, 500);
