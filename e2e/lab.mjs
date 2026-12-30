// SPDX-License-Identifier: GPL-3.0-or-later
// A hall in containers for the listening mode: the real JudoShiai and one real JudoTimer per mat
// (image judoshiai-442, built unchanged from their release 4.4.2), our program in a container of its
// own, on a network without internet. All names and clubs are made up. Everything it makes in Docker
// is called hall-follow-*, and only that is removed.
import { execFile } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { promisify } from "node:util";

const run = promisify(execFile);
export const here = path.dirname(import.meta.dirname);
export const out = path.join(here, "e2e/out/follow");
export const IMAGE = "judoshiai-442";
export const N = { net: "hall-follow-net", main: "hall-follow-main", hall: "hall-follow-hall", t: (m) => `hall-follow-timer${m}` };
export const STATUS = "http://127.0.0.1:4481";
export const STRIP = "http://127.0.0.1:4482";
export const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
export const d = async (...a) => (await run("docker", a, { maxBuffer: 1 << 26 })).stdout.trim();
export const quiet = (...a) => d(...a).catch(() => "");
export const say = (x) => console.log(`${new Date().toISOString().slice(11, 19)} ${x}`);
export let wrong = 0;
export const ok = (what, yes, more = "") => {
  if (!yes) wrong++;
  say(`${yes ? "ok   " : "WRONG"} ${what}${yes ? "" : ` ${more}`}`);
  return yes;
};
export async function until(what, f, seconds = 40) {
  for (const end = Date.now() + seconds * 1000; Date.now() < end; await sleep(200)) {
    const x = await Promise.resolve().then(f).catch(() => null);
    if (x) return x;
  }
  throw new Error(`waited too long: ${what}`);
}

export async function clean() {
  const mine = (await d("ps", "-aq", "--filter", "name=^hall-follow-")).split("\n").filter(Boolean);
  if (mine.length > 0) await d("rm", "-f", ...mine);
  await quiet("network", "rm", N.net);
}
export async function network() {
  await clean();
  fs.mkdirSync(out, { recursive: true });
  await d("network", "create", "--subnet", "10.213.7.0/24", "-o", "com.docker.network.bridge.enable_ip_masquerade=false", N.net);
}

/** Our own question to JudoShiai, for the trial. */
export const ask = async (body, pw = "") => JSON.parse(await d("exec", N.main, "curl", "-s", "-m", "12", "-d", JSON.stringify({ pw, ...body }), "localhost:8088/json"));
export const sql = async (cmd) => (await ask({ op: "sql", cmd })).slice(1);
export const table = () => sql("select category, number, blue, white, blue_score, white_score, blue_points, white_points, deleted, legend, forcedtatami, forcednumber, comment from matches order by category, number");

/** Starts JudoShiai on a copy of the competition. It is the only one that opens the file. */
export async function startMain(ini = "", file = "start.shi") {
  await quiet("rm", "-f", N.main);
  // In a volume of the container's own, so that nothing on this computer opens the file.
  await d("create", "--name", N.main, "--network", N.net, "-e", "DISPLAY=:9", IMAGE, "sh", "-c",
    `mkdir -p /build/judoshiai /root/.local/share; ln -sfn /js/etc /build/judoshiai/etc; ${ini === "" ? "" : `printf '${ini}' > /root/.local/share/judoshiai.ini; `}Xvfb :9 -screen 0 1280x800x24 & sleep 1; openbox & cd /tmp; exec /build/judoshiai/obj-linux/judoshiai /comp.shi >/tmp/main.log 2>&1`);
  await d("cp", path.join(out, file), `${N.main}:/comp.shi`);
  await d("start", N.main);
  if (ini === "") await until("JudoShiai answers", () => ask({ op: "categories" }));
}

/** Two classes with 13 made-up athletes, some of them children, drawn by JudoShiai itself; and `more` classes of eight. */
export async function prepare(more = 0) {
  await quiet("rm", "-f", N.main);
  const people = [
    ["PROVNAMN", "Örjan", 2001, "Testbyns Judo"], ["TESTSSON", "Åke", 1998, "Dojo Påhittet"], ["EXEMPEL", "Émile", 2003, "Exempel JK"], ["WEISSMUSTER", "Jörg", 1999, "Testbyns Judo"],
    ["PRØVE", "Søren", 2000, "Dojo Påhittet"], ["DEMO", "Milo", 2002, "Exempel JK"], ["FIKTIV-LÅNGNAMNSSON", "Nils-Christoffer", 1997, "Testbyns Judo- och kampsportsklubb"], ["PÅHITT", "Otto", 2004, "Exempel JK"],
    ["LILLPROV", "Ada", 2014, "Testbyns Judo"], ["PROVDOTTER", "Bea", 2015, "Exempel JK"], ["MÖNSTER", "Cleo", 2014, "Dojo Påhittet"], ["TESTLUND", "Dina", 2015, "Testbyns Judo"], ["DEMOBERG", "Elsa", 2014, "Exempel JK"],
  ];
  const py = `
import sqlite3,json
c=sqlite3.connect('/comp.shi'); q=c.execute; people=json.loads(${JSON.stringify(JSON.stringify(people))})
for t in ('categories','matches','competitors'): q('delete from '+t)
q("update info set value='Testbyns Open' where item='Competition'"); q("update info set value='2026-12-26' where item='Date'"); q("update info set value='2' where item='NumTatamis'")
q('update catdef set resttime=0')
def put(t,**row):
    cols=[r[1] for r in q('pragma table_info(%s)'%t)]; v={k:0 for k in cols}; v.update(row)
    q('insert into %s (%s) values (%s)'%(t,','.join('"%s"'%k for k in cols),','.join('?'*len(cols))),[v[k] for k in cols])
for ix,name,mat in ((10001,'Trial A8',1),(10002,'Trial B5',2)): put('categories',index=ix,category=name,tatami=mat,group=1,color='rgb(255,255,255)')
for text,weight in (('Trial A8','x'),('Trial B5','x')): put('catdef',age=1000,agetext=text,flags=1,weight=60000,weighttext=weight,matchtime=180,pintimekoka=0,pintimeyuko=5,pintimewazaari=10,pintimeippon=20,resttime=0,gstime=0,reptime=0,layout='')
for i,(last,first,born,club) in enumerate(people): put('competitors',index=10+i,last=last,first=first,birthyear=born,club=club,country='SWE',regcategory='',weight=60000,visible=1,category='Trial A8' if i<8 else 'Trial B5',id='',comment='',coachid='')
for n in range(${more}):
    put('categories',index=10100+n,category='More %d'%n,tatami=1+n%2,group=2,color='rgb(255,255,255)')
    for i in range(8): put('competitors',index=1000+n*8+i,last='PROV%d'%(n*8+i),first='Test',birthyear=2000,club='Testbyns Judo',country='SWE',regcategory='',weight=60000,visible=1,category='More %d'%n,id='',comment='',coachid='')
c.commit()`;
  // The only time the file is changed by us: before JudoShiai is started.
  await d("run", "-d", "--name", N.main, "--network", N.net, IMAGE, "sleep", "60");
  await d("exec", N.main, "cp", "/js/etc/example.shi", "/comp.shi");
  await d("exec", N.main, "python3", "-c", py);
  await d("cp", `${N.main}:/comp.shi`, path.join(out, "start.shi"));
  await startMain();
  await ask({ op: "draw", cat: [10001, 10002, ...Array.from({ length: more }, (_, n) => 10100 + n)] });
  await until("the draw", async () => (await table()).length > 10);
  await sleep(more > 0 ? 8000 : 1500);
  await d("stop", "-t", "5", N.main);
  await d("cp", `${N.main}:/comp.shi`, path.join(out, "start.shi"));
}

/** Our program. The status page answers only inside its container, so a small door is put beside it. */
export async function startHall(...given) {
  const docker = given.filter(Array.isArray).flat();
  const options = given.filter((x) => !Array.isArray(x));
  await quiet("rm", "-f", N.hall);
  const door = `const n=require("net");n.createServer(a=>{const b=n.connect(4380,"127.0.0.1");a.pipe(b).pipe(a);a.on("error",()=>b.destroy());b.on("error",()=>a.destroy())}).listen(4390)`;
  await d("run", "-d", "--name", N.hall, "--network", N.net, "-p", "127.0.0.1:4481:4390", "-p", "127.0.0.1:4482:4382", "-u", `${process.getuid()}:${process.getgid()}`,
    "-v", `${here}:/hall:ro`, "-v", `${out}:/out`, ...docker, "-w", "/hall", "node:slim", "sh", "-c", `node -e '${door}' & exec node src/followMain.ts ${options.includes("--data") ? "" : "--data /out/data "}${options.join(" ")}`);
  await until("our program", () => status());
}
/** Everything outside the hall's own network is out of reach for our program. */
export const noInternet = () => d("run", "--rm", "--network", `container:${N.hall}`, "--cap-add", "NET_ADMIN", "--entrypoint", "sh", "hall-follow-tools", "-c",
  "for a in 127.0.0.0/8 10.213.7.0/24 224.0.0.0/4; do iptables -A OUTPUT -d $a -j ACCEPT; done; iptables -A OUTPUT -j DROP");
export const status = async () => (await fetch(`${STATUS}/status.json`)).json();
export const press = (what, form = {}) => fetch(`${STATUS}${what}`, { method: "POST", redirect: "manual", headers: { origin: STATUS, accept: "application/json" }, body: new URLSearchParams(form) });
export const codes = async () => (await status()).faults.map((f) => `${f.code}${f.mat ? ` mat ${f.mat}` : ""}`);

/** Stands in for a JudoTimer that corrects a result: JudoShiai takes it as it takes any other. */
export const correct = (mat, category, match, who) =>
  d("run", "--rm", "--network", N.net, "-v", `${here}/src:/src:ro`, "node:slim", "node", "--input-type=module", "-e", `import net from "node:net"; import { encode, reader, TYPE } from "/src/wire.ts";
const s = net.connect(2310, "${N.main}", () => { s.write(encode(5, TYPE.HELLO, 77, { application: 2, tatami: ${mat} }));
  s.write(encode(5, TYPE.RESULT, 77, { tatami: ${mat}, category: ${category}, match: ${match}, minutes: 65, blue_score: ${who === "first" ? 0x10000 : 0}, white_score: ${who === "first" ? 0 : 0x10000} })); });
s.on("data", reader((m) => { if (m.ok && m.type === TYPE.ACK) { console.log("receipt"); process.exit(0); } })); setTimeout(() => { console.log("no receipt"); process.exit(1); }, 4000);`);

/** The table at one mat: presses the real keys in the real timer. */
export function timer(mat, name = N.t(mat)) {
  let w = "";
  const x = (...a) => d("exec", "-e", "DISPLAY=:9", name, ...a);
  const key = async (...k) => {
    for (const one of k) {
      await x("xdotool", "key", one);
      await sleep(350);
    }
  };
  const shot = async (file, box = []) => fs.writeFileSync(path.join(out, `${file}.png`), (await run("docker", ["exec", "-e", "DISPLAY=:9", name, "import", "-window", "root", ...box, "png:-"], { encoding: "buffer", maxBuffer: 1 << 26 })).stdout);
  /** Yellow digits stand still, white ones run. Null = another window is in front. */
  const stands = async () => {
    // The last picture point is black on the board, and blue on the window with the names.
    const seen = await x("sh", "-c", "import -window root /tmp/s.png; convert /tmp/s.png -crop 74x130+856+330 -format %c histogram:info:-; convert /tmp/s.png -format 'at %[pixel:p{560,660}]' info:-");
    return !/at (black|gray\(0\)|s?rgb\(0,0,0\))/.test(seen) ? null : /#FFFF00/i.test(seen) ? true : /#FFFFFF/i.test(seen) ? false : null;
  };
  return {
    name, x, key, shot, stands,
    /** The mat is set as from the timer's own menu: given with -t it is not told to others. */
    async start({ docker = [], ini = `[preferences]\\ntatami=${mat}\\n`, image = IMAGE, options = "" } = {}) {
      await quiet("rm", "-f", name);
      await d("run", "-d", "--name", name, "--network", N.net, ...docker, "-e", "DISPLAY=:9", image, "sh", "-c",
        `${ini === "" ? "" : `mkdir -p /root/.local/share && printf '${ini}' > /root/.local/share/judotimer.ini; `}Xvfb :9 -screen 0 1100x700x24 & sleep 1; openbox & exec /build/judotimer/obj-linux/judotimer ${options} >/tmp/timer.log 2>&1`);
    },
    async window() {
      await until("the timer's window", async () => (w = (await x("xdotool", "search", "--onlyvisible", "--name", "^JudoTimer$")).split("\n")[0]) !== "");
      await x("xdotool", "windowsize", w, "1100", "680");
      await sleep(500);
    },
    async focus() {
      await x("xdotool", "windowactivate", "--sync", w);
      await sleep(600);
    },
    async clock(go) {
      for (let i = 0; i < 10; i++) {
        const now = await stands();
        if (now === !go) return;
        // Any key closes the window with the names.
        await x("xdotool", "key", now === null ? "Down" : "space");
        await sleep(500);
      }
      throw new Error(`mat ${mat}: the clock would not ${go ? "start" : "stop"}`);
    },
    /** Confirms "Start New Match?", which is what sends the result. */
    async confirm() {
      await key("0");
      await sleep(900);
      await x("xdotool", "key", "Return");
      await sleep(600);
    },
  };
}
export async function pair() {
  const t = [timer(1), timer(2)];
  await Promise.all(t.map((x) => x.start()));
  await Promise.all(t.map((x) => x.window()));
  return t;
}
