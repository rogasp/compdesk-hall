// SPDX-License-Identifier: GPL-3.0-or-later
/**
 * The guide's page. It asks the hall program how things are once a second and draws it. Everything
 * that came from outside goes through esc(). No framework and no build step.
 */
import { ask, check, esc, fault, knowFaults, lang, setLang, t } from "/common.js";
import { LANGS, FAULTS } from "/guideTexts.js";

const view = document.getElementById("view");
const STEPS = ["find", "account", "show", "test"];
const COUNTRIES = "AD AE AF AG AI AL AM AO AQ AR AS AT AU AW AX AZ BA BB BD BE BF BG BH BI BJ BL BM BN BO BQ BR BS BT BV BW BY BZ CA CC CD CF CG CH CI CK CL CM CN CO CR CU CV CW CX CY CZ DE DJ DK DM DO DZ EC EE EG EH ER ES ET FI FJ FK FM FO FR GA GB GD GE GF GG GH GI GL GM GN GP GQ GR GS GT GU GW GY HK HM HN HR HT HU ID IE IL IM IN IO IQ IR IS IT JE JM JO JP KE KG KH KI KM KN KP KR KW KY KZ LA LB LC LI LK LR LS LT LU LV LY MA MC MD ME MF MG MH MK ML MM MN MO MP MQ MR MS MT MU MV MW MX MY MZ NA NC NE NF NG NI NL NO NP NR NU NZ OM PA PE PF PG PH PK PL PM PN PR PS PT PW PY QA RE RO RS RU RW SA SB SC SD SE SG SH SI SJ SK SL SM SN SO SR SS ST SV SX SY SZ TC TD TF TG TH TJ TK TL TM TN TO TR TT TV TW TZ UA UG UM US UY UZ VA VC VE VG VI VN VU WF WS XK YE YT ZA ZM ZW".split(" ");

let d = null;
let lost = 0;
let agreement = null;
/** The club's competitions the same day, and what they were asked for. */
let same = null;
let sameFor = "";
let asked = "";
let error = null;
let busy = false;
let drawn = "";
let after = null;
/** What the person has typed and chosen, until it is sent. */
const f = { lang: "en", email: "", code: "", club: "", name: "", country: "", terms: false, password: "", show: { mats: true, tree: true, results: true, stream: true }, children: "first", childAge: 13, listed: true, agree: false, anew: false, event: "", read: false, filled: false };
f.lang = lang();

const button = (id, text, { main = false, off = false } = {}) => `<button type="button" class="b${main ? " p" : ""}" id="${id}"${off || busy ? " disabled" : ""}>${text}</button>`;
const go = (to, text, main = false, off = false) => button(`go-${to}`, text, { main, off });
const field = (id, label, extra = "") => `<label class="field"><span>${label}</span><input class="t" id="${id}" value="${esc(f[id])}" ${extra}></label>`;
const day = (iso) => (iso === null ? "" : new Intl.DateTimeFormat(f.lang, { weekday: "long", day: "numeric", month: "long", year: "numeric", timeZone: "UTC" }).format(new Date(`${iso}T00:00:00Z`)));
const said = () => (error === null ? "" : `<div class="note bad" role="alert"><b>${error in FAULTS.sv ? esc(fault(error)[0]) : t(`e.${error}`)}</b></div>`);
/** A club that waits for our answer can do everything but publish. */
const ready = () => d.account.is === "ready" || d.account.is === "waiting";

/** The club this is about: the one that has the competition, or the one that is chosen for a new one. */
const about = () => (!asks() && d.account.owner) || f.club || d.account.missing[0] || "";
const unaccepted = () => d.account.missing.includes(about());
function terms() {
  if (!ready() || !unaccepted()) return "";
  const club = d.account.clubs.find((c) => c.id === about())?.name ?? d.account.club ?? "";
  return `<section class="card"><h2>${t("terms.h", { club })}</h2><p>${t("terms.p")}</p>${links()}<label class="tick"><input type="checkbox" id="terms"${f.terms ? " checked" : ""}><span>${t("terms.tick", { club })}</span></label><div>${button("do-terms", t("terms.b"), { main: true, off: !f.terms })}</div></section>`;
}

/** The translation, when there is one: the same address with the language first. */
const read = (link) => (link !== "" && d.terms.languages.includes(f.lang) ? link.replace(/^(https?:\/\/[^/]+)/, `$1/${f.lang}`) : link);
/** The agreements themselves, on CompDesk's own site. */
const links = () => (d.terms === null ? "" : `<p class="row">${[["terms", "terms.read"], ["dataProcessing", "terms.dpa"], ["privacy", "terms.privacy"]].map(([k, name]) => `<a href="${esc(read(d.terms[k]))}" target="_blank" rel="noreferrer">${t(name)}</a>`).join("")}</p>`);

function page(step, body, foot) {
  const at = STEPS.indexOf(step);
  const list = at < 0 ? "" : `<ol class="progress" aria-label="${t("step", { n: at + 1, all: STEPS.length })}">${STEPS.map((s, i) => `<li class="${i < at ? "did" : i === at ? "at" : ""}"${i === at ? ' aria-current="step"' : ""}>${i + 1} <span>${t(`p.${s}`)}</span></li>`).join("")}</ol>`;
  return `<div class="in">${list}${body}${said()}<div class="foot">${foot}</div></div>`;
}

/** The first time, and when another competition is open: which one in CompDesk is it? */
const asks = () => !d.page?.agreement || f.anew || d.other;
const sameKey = () => JSON.stringify([f.club, d.program.name, d.program.day]);
/** It must be said which one before anything is made. */
const unsaid = () => d.account.is === "ready" && asks() && (same === null || (same.length > 0 && f.event === ""));
/** Chosen from the start only when there is no doubt. */
function sure() {
  const alike = same.filter((e) => e.name === d.program.name.trim());
  if (alike.length === 1 && !alike[0].drawn) return alike[0].id;
  return same.length > 0 && same.every((e) => e.drawn) ? "new" : "";
}
function which() {
  if (same === null) return `<p class="m">${t("which.wait")}</p>`;
  if (same.length === 0) return "";
  const one = same.length === 1 && same[0].name === d.program.name.trim();
  const name = d.program.name || t("noname");
  const option = (value, title, under, off = false) => `<label class="opt${off ? " off" : ""}"><input type="radio" name="event" value="${esc(value)}"${f.event === value ? " checked" : ""}${off ? " disabled" : ""}><span><b>${title}</b><span class="s m">${under}</span></span></label>`;
  return `<div class="stack" role="radiogroup" aria-labelledby="which"><h2 id="which">${t(one ? "which.one" : "which.many")}</h2><p class="m">${t(one ? "which.same" : "which.day", { name })}</p>${same
    .map((e) => option(e.id, one && !e.drawn ? t("which.yes", e) : esc(e.name), e.drawn ? t("which.drawn") : [t("which.counts", e), t(e.followed ? "which.followed" : "which.here")].join(" "), e.drawn))
    .join("")}${option("new", t("which.no"), t("which.left", { name }))}</div>`;
}

const V = {
  start: () => page(null, `<h1>${t("start.h")}</h1><p>${t("start.p")}</p><div class="note"><b>${t("start.home")}</b><span>${t("start.homep")}</span></div>
<label class="field"><span>${t("lang")}</span><select class="t" id="lang">${LANGS.map(([l, n]) => `<option value="${l}"${l === f.lang ? " selected" : ""}>${n}</option>`).join("")}</select></label>`, `${go("find", t("begin"), true)}<span class="s m">${t("start.none")}</span>`),

  find: () => {
    const p = d.program;
    const next = go("account", t("next"), true, !p.ok);
    const foot = `${go("start", t("back"))}<span class="grow"></span>${next}`;
    if (p.ok) return page("find", `<h1>${t("found")}</h1><section class="card"><h2>${esc(p.name || t("noname"))}</h2><p class="m">${[day(p.day), t("counts", p)].filter(Boolean).join(". ")}</p></section>
<div>${check("ok", `JudoShiai ${esc(p.version ?? "")}`, esc(p.address ?? ""))}${d.mats.map((m) => check(m.up ? "ok" : "wait", t("mat", m), m.up ? esc(m.address ?? "") : t("mat.no"))).join("")}</div><p class="s m">${t("later")}</p>`, foot);
    if (p.link === "ok") return page("find", `<h1>${t("empty")}</h1><p>${t("emptyp")}</p>`, foot);
    if (p.link === "JS-4") return page("find", `<h1>${t("pw.h")}</h1><p>${t("pw.p")}</p>${field("password", t("pw.l"), 'type="password" autocomplete="off"')}<div>${button("do-password", t("pw.b"), { main: true })}</div>`, foot);
    if (p.link === "none" || p.link === "JS-1") return page("find", `<h1>${t("seek")}</h1><div>${check("spin", t("seek.l"), "", t("seek.p"))}</div><p>${t("seek.other")}</p>`, foot);
    const [cause, remedy] = fault(p.link);
    return page("find", `<h1>${t("stop.h")}</h1><div>${check("bad", esc(cause), "", esc(remedy))}</div>${p.link === "JS-2" ? `<div class="card"><h2>${t("fw.h")}</h2><ol><li>${t("fw.1")}</li><li>${t("fw.2")}</li><li>${t("fw.3")}</li></ol></div>` : ""}<p class="s m">${t("again")}</p>`, foot);
  },

  account: () => {
    const a = d.account;
    const next = after ?? "show";
    const foot = (off, choose = false) => `${go(d.paired ? "day" : "find", t("back"))}<span class="grow"></span>${off && choose ? `<span class="s m">${t("which.first")}</span>` : ""}${go(next, t("next"), true, off)}`;
    if (a.is === "out") return page("account", `<h1>${t("who.h")}</h1><p>${t(d.paired ? "who.again" : "who.p")}</p>${field("email", t("who.l"), 'type="email" autocomplete="email"')}<div>${button("do-code", t("who.b"), { main: true })}</div>`, foot(true));
    if (a.is === "code-sent") return page("account", `<h1>${t("code.h")}</h1><p>${t("code.p", { email: a.email })}</p>${field("code", t("code.l"), 'inputmode="numeric" autocomplete="one-time-code" maxlength="8"')}<div class="row">${button("do-login", t("code.b"), { main: true })}${button("do-out", t("code.other"))}</div>`, foot(true));
    if (a.is === "no-club") return page("account", `<h1>${t("club.h")}</h1><p>${t("club.p")}</p>${field("name", t("club.l"), 'autocomplete="organization" maxlength="200"')}
<label class="field"><span>${t("club.c")}</span><select class="t" id="country"><option value="">${t("club.choose")}</option>${countries().map(([c, n]) => `<option value="${c}"${c === f.country ? " selected" : ""}>${esc(n)}</option>`).join("")}</select></label>
<label class="tick"><input type="checkbox" id="terms"${f.terms ? " checked" : ""}><span>${t("club.terms")}</span></label>${links()}
<div class="row">${button("do-club", t("club.b"), { main: true })}${button("do-out", t("code.other"))}</div>`, foot(true));
    if (a.is !== "ready") return page("account", `<h1>${t(a.is === "waiting" ? "waits.h" : "no.h")}</h1><p>${t(a.is === "waiting" ? "waits.p" : "no.p", { club: a.club ?? "", email: a.email })}</p>${terms()}<div class="row">${button("do-refresh", t("waits.b"))}${button("do-out", t("code.other"))}</div>`, foot(a.is !== "waiting" || unaccepted()));
    const clubs = a.clubs;
    const asking = asks();
    const off = unsaid() || unaccepted();
    return page("account", `<h1>${t("in.h")}</h1>${clubs.length > 1 && asking ? `<label class="field"><span>${t("in.which")}</span><select class="t" id="club">${clubs.map((c) => `<option value="${esc(c.id)}"${c.id === f.club ? " selected" : ""}>${esc(c.name)}</option>`).join("")}</select></label>` : `<div>${check("ok", esc((clubs.find((c) => c.id === about()) ?? clubs[0])?.name ?? a.club ?? a.email), "", esc(a.email))}</div>`}${terms()}${asking ? which() : ""}<div>${button("do-out", t("code.other"))}</div>`, foot(off, unsaid() && same !== null));
  },

  show: () => {
    const first = !d.page?.agreement || f.anew || d.other;
    const off = first && (!f.agree || agreement === null);
    const names = { first: "Mika", full: "Mika Oras", none: t("kids.athlete") };
    return page(first ? "show" : null, `<h1>${t("show.h")}</h1>${first ? `<p>${t("show.which", { name: d.program.name || t("noname") })}</p>` : ""}<div class="options">${["mats", "tree", "results", "stream"].map((k) => `<label class="tick"><input type="checkbox" id="show-${k}"${f.show[k] ? " checked" : ""}><span><b>${t(`show.${k}`)}</b><span class="s m">${t(`show.${k}p`)}</span></span></label>`).join("")}<label class="tick"><input type="checkbox" id="listed"${f.listed ? " checked" : ""}><span><b>${t("show.listed")}</b><span class="s m">${t("show.listedp")}</span></span></label></div>
<div class="stack"><h2>${t("kids.h", { age: f.childAge })}</h2><div class="choice" role="group" aria-label="${t("kids.h", { age: f.childAge })}">${["first", "full", "none"].map((k) => `<button type="button" class="b" id="kids-${k}" aria-pressed="${f.children === k}">${t(`kids.${k}`)}</button>`).join("")}</div><p class="s m">${t("kids.as")} <b>${names[f.children]}</b>, Tallinn Dojo. ${t("kids.unknown")}</p></div>
${first ? `<div class="stack"><h2>${t("deal.h")}</h2>${agreement === null ? `<p class="m">${t("deal.wait")}</p>` : `<label class="tick"><input type="checkbox" id="agree"${f.agree ? " checked" : ""}><span>${t("deal.p")}</span></label><div><button type="button" class="link" id="read" aria-expanded="${f.read}">${t(f.read ? "deal.hide" : "deal.read")}</button></div>${f.read ? `<div class="card"><h2>${esc(agreement.title)}</h2><ul>${agreement.points.map((p) => `<li>${esc(p)}</li>`).join("")}</ul><p class="m">${esc(agreement.rest)}</p><p class="s"><a href="${esc(agreement.link)}" target="_blank" rel="noreferrer">${t("terms.dpa")}</a></p></div>` : ""}`}</div>` : ""}`,
    `${go(d.paired ? "day" : "account", t("back"))}<span class="grow"></span>${off && agreement !== null ? `<span class="s m">${t("deal.first")}</span>` : ""}${button("do-choose", t(first ? "next" : "save"), { main: true, off })}`);
  },

  test: () => {
    const done = d.steps.length > 0 && !d.testing && d.steps.every((s) => s.state === "ok" || s.state === "later");
    const steps = d.steps.length > 0 ? d.steps : ["program", "timers", "cloud", "page"].map((id) => ({ id, state: "waiting" }));
    const icon = { waiting: "wait", running: "spin", ok: "ok", later: "wait", fault: "bad" };
    const right = (s) => (s.state === "running" ? t("t.running") : s.state === "later" ? t("t.later", { mats: (s.mats ?? []).join(", ") }) : s.state === "ok" && s.id !== "timers" ? t(`t.${s.id}ok`, s) : "");
    const under = (s) => (s.state !== "fault" ? "" : s.code in FAULTS.sv ? esc(fault(s.code).join(" ")) : t(`e.${s.code}`));
    const p = d.page;
    return page("test", `<h1>${t(!done ? "t.h" : p?.approved === false ? "t.donewait" : "t.done")}</h1><div>${steps.map((s) => check(icon[s.state], t(`t.${s.id}`), right(s), under(s))).join("")}</div>
${done && p !== null ? `<section class="card"><h2>${t("t.page")}</h2>${p.url === null ? "" : `<p><code>${esc(p.url)}</code></p><div class="row"><a class="b" href="${esc(p.url)}?preview=${esc(p.previewKey ?? "")}" target="_blank" rel="noreferrer">${t("t.see")}</a></div>`}</section>` : `<p class="s m">${t("t.none")}</p>`}${done && p !== null && !p.canOpen ? `<div class="note warn"><b>${t(p.approved === false ? "e.not-approved" : "e.not-open-yet")}</b></div>` : ""}`,
    `${go("show", t("back"))}<span class="grow"></span>${done ? `${button("do-test", t("t.again"))}${p?.approved === false ? go("day", t("ready.b"), true) : button("do-open", t("publish"), { main: true, off: !p?.canOpen })}` : button("do-test", t(d.steps.length > 0 ? "t.again" : "t.run"), { main: true, off: d.testing })}`);
  },

  day: () => {
    const p = d.program;
    const offline = d.cloud.state === "offline";
    const ended = d.cloud.state === "ended" || d.cloud.state === "not-following";
    const down = p.link !== "ok";
    const pill = d.other ? ["warn", "paused"] : down || ended ? ["warn", "look"] : !d.open ? ["m", "closed"] : offline ? ["offline", "offline"] : ["ok", "live"];
    const name = d.shows || t("noname");
    const at = d.cloud.sent > 0 ? new Intl.DateTimeFormat(f.lang, { hour: "2-digit", minute: "2-digit" }).format(d.cloud.sent) : "";
    const note = d.other
      ? `<div class="note warn"><b>${t("other.h")}</b><span>${t("other.p", { open: p.name || t("noname"), name })}</span><p>${t("other.back", { name })}</p><div class="row">${button("anew", t("other.new"))}${button("do-same", t("other.same"))}</div></div>`
      : down || ended ? `<div class="note bad"><b>${esc(fault(down ? (p.link === "none" ? "JS-1" : p.link) : ended && d.cloud.state === "ended" ? "CLOUD-2" : "CLOUD-3")[0])}</b><span>${esc(fault(down ? (p.link === "none" ? "JS-1" : p.link) : d.cloud.state === "ended" ? "CLOUD-2" : "CLOUD-3")[1])}</span></div>`
      : offline ? `<div class="note offline"><b>${t("net.h")}</b><span>${t("net.p")}</span></div>`
      : `<p>${t(!d.open ? "day.closed" : d.mats.some((m) => !m.up) ? "day.timers" : "day.p")}</p>`;
    const shown = d.page === null ? "" : `<dt>${t("live.shows")}</dt><dd>${["mats", "tree", "results", "stream"].filter((k) => d.page.show[k]).concat(d.page.listed ? ["listed"] : []).map((k) => t(`show.${k}`)).join(", ")}</dd>`;
    return page(null, `<div class="row"><h1 class="grow">${t("menu.live")}</h1><span class="pill ${pill[0]}">${t(`pill.${pill[1]}`)}</span></div><p><b>${esc(name)}</b></p>${note}
<div>${check(d.open && !d.other && !offline && !ended && !down ? "ok" : "wait", t("page"), d.open ? (at === "" ? "" : t("updated", { at })) : t("pill.closed"), d.url === null || !d.open ? "" : `<a href="${esc(d.url)}" target="_blank" rel="noreferrer">${esc(d.url)}</a>`)}</div>
<dl>${shown}<dt>${t("kids.h", { age: d.childAge })}</dt><dd>${t(`kids.${d.children}`)}</dd></dl>${terms()}`,
    `${button("change", t("change"), { off: d.other })}<span class="grow"></span>${d.open ? button("do-close", t("close")) : `${go("test", t("t.short"))}${button("do-open", t("open"), { main: true, off: d.other })}`}`);
  },
};
function countries() {
  const names = new Intl.DisplayNames([f.lang], { type: "region" });
  return COUNTRIES.map((c) => [c, names.of(c) ?? c]).sort((a, b) => a[1].localeCompare(b[1], f.lang));
}

/** Which page: the one asked for, if one may be there yet. */
function where() {
  const want = location.hash.slice(1);
  const home = d.paired ? "day" : "start";
  if (!Object.hasOwn(V, want)) return home;
  if (want === "day" && !d.paired) return "start";
  if ((want === "show" || want === "test") && !ready()) return "account";
  if (want === "show" && (unsaid() || (asks() && unaccepted()))) return "account";
  if (want === "test" && !d.paired) return "show";
  return want;
}
const make = () => (d === null ? `<div class="in"><p>${t(lost > 3 ? "gone" : "wait")}</p></div>` : lost > 3 ? `<div class="in"><div class="note bad" role="alert"><b>${t("gone")}</b></div></div>` : V[where()]());
function draw() {
  const next = make();
  if (next === drawn) return;
  const had = document.activeElement?.id ?? "";
  view.innerHTML = drawn = next;
  if (had !== "") document.getElementById(had)?.focus({ preventScroll: true });
}
function to(step) {
  error = null;
  // One may have been made in CompDesk meanwhile.
  sameFor = "";
  if (location.hash === `#${step}`) draw();
  else location.hash = step;
  scrollTo(0, 0);
}
async function look() {
  try {
    d = await (await fetch("/guide.json", { signal: AbortSignal.timeout(4000) })).json();
    lost = 0;
  } catch {
    lost++;
  }
  if (d !== null && d.page !== null && !f.filled) Object.assign(f, { show: { ...d.page.show }, children: d.page.children, childAge: d.page.childAge, listed: d.page.listed !== false, filled: true });
  if (d !== null && f.club === "") f.club = d.account.owner ?? d.account.clubs[0]?.id ?? "";
  if (d !== null && where() === "show" && agreement === null) void agree();
  if (d !== null && ready() && asks() && ["account", "show"].includes(where()) && sameFor !== sameKey()) await askSame();
  draw();
}
async function askSame() {
  const key = sameKey();
  if (asked !== key) same = null;
  try {
    const res = await fetch(`/same-day.json?club=${encodeURIComponent(f.club)}`, { signal: AbortSignal.timeout(12_000) });
    if (!res.ok || key !== sameKey()) return;
    same = await res.json();
    sameFor = key;
    // Asked again for the same one: what the person has chosen stays, if it is still there.
    if (asked !== key || (f.event !== "new" && !same.some((e) => e.id === f.event && !e.drawn))) f.event = sure();
    asked = key;
  } catch {
    // Asked for again at the next look.
  }
}
async function agree() {
  const lang = f.lang;
  try {
    const res = await fetch(`/agreement.json?lang=${lang}`);
    if (res.ok && lang === f.lang) agreement = await res.json();
  } catch {
    // Asked for again at the next look.
  }
}
async function act(what, body = {}) {
  busy = true;
  error = null;
  draw();
  try {
    error = (await (await fetch(`/guide/${what}`, { method: "POST", body: JSON.stringify(body) })).json()).error;
  } catch {
    error = "no-program";
  }
  busy = false;
  await look();
  // The one place where the club accepts, and then back to the day.
  if (error === "terms-needed" && where() !== "account") {
    after = "day";
    await act("refresh");
    to("account");
    return false;
  }
  if (error === "agreement-changed") agreement = null, (f.agree = false);
  return error === null;
}
/** Signs in first when it is needed, and comes back. */
function signedIn(back, then) {
  if (ready()) return then();
  after = back;
  to("account");
}
const CLICK = {
  "do-password": async () => {
    await act("password", { password: f.password });
    f.password = "";
  },
  "do-code": () => act("code", { email: f.email }),
  "do-login": async () => {
    if (await act("login", { code: f.code })) f.code = "";
  },
  "do-out": async () => {
    f.filled = false;
    f.club = f.code = f.event = sameFor = "";
    same = null;
    await act("out");
  },
  "do-refresh": () => ((sameFor = ""), act("refresh")),
  "do-club": async () => void ((await act("club", { name: f.name, country: f.country, terms: f.terms })) && (f.terms = false)),
  "do-terms": async () => {
    await act("terms", { terms: f.terms, club: about() });
    // A tick is for one club and one text.
    f.terms = false;
  },
  "do-choose": async () => {
    const first = !d.page?.agreement || f.anew || d.other;
    if (!(await act("choose", { club: f.club, show: f.show, children: f.children, childAge: f.childAge, listed: f.listed, anew: f.anew, event: first ? f.event : "", ...(first ? { agreed: agreement.version } : {}) }))) return;
    f.anew = f.agree = false;
    sameFor = "";
    to(first ? "test" : "day");
  },
  "do-test": () => act("test"),
  "do-open": () => (d.mayOpen && !ready() ? act("open") : signedIn("day", async () => {
    if (!(await act("open"))) return;
    // This computer stands in a hall where many pass: nobody stays signed in.
    f.filled = false;
    await act("out");
    after = null;
    to("day");
  })),
  // No sign-in: when something is wrong the page must go at once.
  "do-close": async () => {
    if (!(await ask(t("close.title"), t("close.sure"), t("close"), true)) || (await act("close")) || error !== "signed-out") return;
    // This computer may not any more: a person can.
    after = "day";
    to("account");
  },
  "do-same": async () => void ((await ask(t("other.title"), t("other.sure", { name: d.program.name }), t("other.same"))) && (await act("same"))),
  change: () => signedIn("show", () => to("show")),
  anew: () => {
    Object.assign(f, { anew: true, agree: false });
    signedIn("show", () => to("show"));
  },
  read: () => void (f.read = !f.read),
};
view.addEventListener("click", (e) => {
  const pressed = e.target.closest?.("button");
  const id = pressed?.id;
  if (id === undefined) return;
  if (busy) return;
  if (id.startsWith("go-")) {
    const step = id.slice(3);
    if (step === "day") {
      f.anew = false;
      after = null;
    }
    return to(step);
  }
  if (id.startsWith("kids-")) f.children = id.slice(5);
  else CLICK[id]?.();
  draw();
});
view.addEventListener("input", (e) => {
  const { id, type, value, checked } = e.target;
  if (type === "radio") f.event = value;
  else if (id.startsWith("show-")) f.show[id.slice(5)] = checked;
  else if (Object.hasOwn(f, id)) f[id] = type === "checkbox" ? checked : value;
  if (id === "lang") {
    agreement = null;
    f.agree = false;
    setLang(f.lang);
  }
  // What is typed stays as it is typed: the page is drawn again only when something else changed.
  if (id === "club") void look();
  if (type === "checkbox" || type === "radio" || id === "lang") draw();
  else drawn = d === null ? drawn : make();
});
view.addEventListener("keydown", (e) => {
  if (e.key === "Enter" && e.target.tagName === "INPUT" && e.target.type !== "checkbox") view.querySelector(".in > div > .p")?.click();
});
addEventListener("hashchange", () => {
  error = null;
  void look();
  scrollTo(0, 0);
});
draw();
knowFaults();
await look();
setInterval(() => void look(), 1000);
