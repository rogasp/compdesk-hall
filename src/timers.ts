// SPDX-License-Identifier: GPL-3.0-or-later
/** The hall's network: their timers find this program, get their mat's matches and give results. */
import dgram from "node:dgram";
import net from "node:net";
import os from "node:os";
import type { ReportedScore } from "@compdesk/sport-judo";
import type { Hall, Person, Serving } from "./hall.ts";
import { ANNOUNCE, announcement, encode, FORMATS, GOLDEN_SCORE, otherFormat, PORT, PROGRAM, reader, TIMER, TYPE, unpackScore, type Format, type Message, type Values } from "./wire.ts";

const ME = 1_234_567;
/** The timer says hello every four seconds; one that has been silent this long has gone. */
const SILENT_MS = 15_000;
const REPEAT_MS = 5_000;
const ANNOUNCE_MS = 3_000;
const MAX_CLIENTS = 64;
/** The timer sends no result for a smaller category number or a larger match number. */
const FIRST_CATEGORY = 10_000;
const PER_CATEGORY = 999;
const NO_MORE_MATCHES = 1000;

export const wireNumber = (slot: number) => ({
  category: FIRST_CATEGORY + Math.floor((slot - 1) / PER_CATEGORY),
  match: ((slot - 1) % PER_CATEGORY) + 1,
});
export const slotOf = (category: number, match: number) => (category - FIRST_CATEGORY) * PER_CATEGORY + match;

export type Client = {
  socket: net.Socket;
  address: string;
  program: string;
  /** The message format it speaks; it is answered in the same one. */
  format: Format;
  mat: number | null;
  /** Another timer already has this mat. */
  second: boolean;
  heard: number;
};

const people = (p: Person) => [p.name, "", "", p.club].join("\t").replace(/[\r\n]/g, " ");
const clean = (s: string) => s.replace(/[\t\r\n]/g, " ");
const person = (p: Person): Person => ({ name: clean(p.name), club: clean(p.club) });

/** Our white, the athlete called first, is the timer's first row; its fields for that row say "blue". */
export function nextMatch(mat: number, serving: Serving | null): Values {
  if (serving === null) return { tatami: mat, category: 0, match: NO_MORE_MATCHES };
  const { slot, bout, next } = serving;
  const r = bout.rules;
  return {
    tatami: mat,
    ...wireNumber(slot),
    // Any value but zero makes the timer set its clock from the times below.
    minutes: 1 << 20,
    match_time: r.matchSeconds,
    gs_time: r.goldenScore.limitSeconds ?? 9999,
    pin_ippon: r.osaekomi.ipponSeconds,
    pin_wazaari: r.osaekomi.wazaAriSeconds,
    pin_yuko: r.osaekomi.yukoSeconds ?? 0,
    cat_1: clean(bout.category),
    abrv_1: clean(bout.category),
    blue_1: people(person(bout.white)),
    white_1: people(person(bout.blue)),
    ...(next === null ? {} : {
      cat_2: clean(next.category),
      abrv_2: clean(next.category),
      blue_2: people(person(next.white)),
      white_2: people(person(next.blue)),
    }),
  };
}

export function scoreOf(v: Values): ReportedScore {
  const n = (k: string) => (typeof v[k] === "number" ? v[k] : 0);
  return {
    white: { ...unpackScore(n("blue_score")), hansokuMake: n("blue_hansoku") !== 0 },
    blue: { ...unpackScore(n("white_score")), hansokuMake: n("white_hansoku") !== 0 },
    votes: { white: n("blue_vote") === 0 ? 0 : 1, blue: n("white_vote") === 0 ? 0 : 1 },
    goldenScore: (n("legend") & GOLDEN_SCORE) !== 0,
    seconds: Math.max(0, n("minutes")),
  };
}

export class Timers {
  readonly clients = new Set<Client>();
  /** Programs that speak another format, by address. */
  readonly refused = new Map<string, { format: number; text: string; at: number }>();
  private readonly holder = new Map<number, Client>();
  private readonly hall: Hall;
  private readonly log: (text: string) => void;
  private readonly onResult: () => void;
  private readonly server: net.Server;
  private readonly timers: NodeJS.Timeout[] = [];
  private readonly sockets = new Map<string, dgram.Socket>();
  /** The disk could not take a result: no receipts until it works again. */
  diskError: string | null = null;

  constructor(hall: Hall, log: (text: string) => void, onResult: () => void) {
    this.hall = hall;
    this.log = log;
    this.onResult = onResult;
    this.server = net.createServer((s) => this.connected(s));
    this.server.maxConnections = MAX_CLIENTS;
  }

  async listen(port = PORT, announce = true): Promise<number> {
    await new Promise<void>((done, fail) => {
      this.server.once("error", fail);
      this.server.listen(port, () => done());
    });
    this.timers.push(setInterval(() => this.tick(), REPEAT_MS));
    if (announce) {
      this.announce();
      this.timers.push(setInterval(() => this.announce(), ANNOUNCE_MS));
    }
    const at = this.server.address();
    return typeof at === "object" && at !== null ? at.port : port;
  }

  close(): void {
    for (const t of this.timers) clearInterval(t);
    for (const s of this.sockets.values()) s.close();
    this.sockets.clear();
    for (const c of this.clients) c.socket.destroy();
    this.server.close();
  }

  /** Says "here I am" on every network this computer is on; cables come and go. */
  private announce(): void {
    const here = new Set(
      Object.values(os.networkInterfaces()).flatMap((x) => (x ?? []).filter((a) => a.family === "IPv4" && !a.internal).map((a) => a.address)),
    );
    for (const [address, socket] of this.sockets)
      if (!here.has(address)) {
        this.sockets.delete(address);
        socket.close();
      }
    for (const address of here) {
      const had = this.sockets.get(address);
      if (had !== undefined) {
        had.send(announcement, ANNOUNCE.port, ANNOUNCE.address, () => {});
        continue;
      }
      const socket = dgram.createSocket({ type: "udp4", reuseAddr: true });
      this.sockets.set(address, socket);
      socket.on("error", () => {
        if (this.sockets.get(address) === socket) {
          this.sockets.delete(address);
          socket.close();
        }
      });
      socket.bind(0, address, () => {
        socket.setMulticastInterface(address);
        socket.send(announcement, ANNOUNCE.port, ANNOUNCE.address, () => {});
      });
    }
  }

  private connected(socket: net.Socket): void {
    const address = (socket.remoteAddress ?? "").replace(/^::ffff:/, "");
    const c: Client = { socket, address, program: "", format: FORMATS[0], mat: null, second: false, heard: Date.now() };
    this.clients.add(c);
    socket.setNoDelay(true);
    socket.on("error", () => {});
    socket.on("close", () => {
      this.clients.delete(c);
      this.release(c);
      if (c.program !== "") this.log(`${c.program} at ${address} has gone`);
    });
    socket.on("data", reader((m) => this.message(c, m)));
  }

  private release(c: Client): void {
    if (c.mat === null || this.holder.get(c.mat) !== c) return;
    this.holder.delete(c.mat);
    // A second timer that waited gets the mat.
    const waiting = [...this.clients].find((x) => x !== c && x.mat === c.mat && x.second);
    if (waiting !== undefined) this.hold(waiting, c.mat);
  }

  private hold(c: Client, mat: number): void {
    c.mat = mat;
    const other = this.holder.get(mat);
    // The same computer again: the old connection is a leftover of a restart.
    c.second = other !== undefined && other !== c && other.address !== c.address;
    if (c.second) return this.log(`a second timer for mat ${mat} at ${c.address} gets no matches; ${other?.address ?? ""} has the mat`);
    this.holder.set(mat, c);
    this.log(`JudoTimer for mat ${mat} at ${c.address} (message format ${c.format})`);
    this.push(mat);
  }

  private message(c: Client, m: Message): void {
    c.heard = Date.now();
    if (!m.ok) {
      if (m.format !== null && !this.refused.has(c.address)) this.log(`refused ${c.address}: ${otherFormat(m.format)}`);
      if (m.format !== null) this.refused.set(c.address, { format: m.format, text: otherFormat(m.format), at: Date.now() });
      c.socket.destroy();
      return;
    }
    this.refused.delete(c.address);
    c.format = m.format;
    const v = m.values;
    if (m.type === TYPE.HELLO) {
      const kind = Number(v["application"]);
      const mat = Number(v["tatami"]);
      if (c.program === "") {
        c.program = PROGRAM[kind] ?? `program ${kind}`;
        if (kind !== TIMER) this.log(`${c.program} at ${c.address} is not served yet`);
      }
      // The first hello can come before the timer knows its mat, and a mat can be changed.
      if (kind === TIMER && mat > 0 && c.mat !== mat) {
        this.release(c);
        this.hold(c, mat);
      }
      return;
    }
    if (m.type === TYPE.RESULT) this.result(c, v);
  }

  private result(c: Client, v: Values): void {
    const slot = slotOf(Number(v["category"]), Number(v["match"]));
    let took: "saved" | "again" | "unknown";
    try {
      took = this.hall.take(slot, "JudoTimer", scoreOf(v));
      if (took === "unknown") this.hall.stray(c.address, { ...v });
      this.diskError = null;
    } catch (e) {
      // Not on disk, so no receipt: the timer keeps the result and sends it again.
      this.diskError = e instanceof Error ? e.message : String(e);
      return this.log(`a result could NOT be saved: ${this.diskError}`);
    }
    c.socket.write(encode(c.format, TYPE.ACK, ME, { tatami: Number(v["tatami"]) }));
    this.log(`result from ${c.address}, match ${slot}: ${took}`);
    if (took === "saved") this.onResult();
    if (c.mat !== null) this.push(c.mat);
  }

  /** Gives the mat's timer its match now. */
  push(mat: number): void {
    const c = this.holder.get(mat);
    if (c === undefined) return;
    try {
      const { stop } = this.hall.view(mat);
      if (stop === "mode-off" || stop === "no-schedule") return;
      c.socket.write(encode(c.format, TYPE.NEXT_MATCH, ME, nextMatch(mat, this.hall.serve(mat))));
    } catch (e) {
      this.diskError = e instanceof Error ? e.message : String(e);
      this.log(`mat ${mat} could not be served: ${this.diskError}`);
    }
  }

  /** Said again and again: this is also what makes a timer send a result it got no receipt for. */
  private tick(): void {
    for (const c of [...this.clients]) if (Date.now() - c.heard > SILENT_MS) c.socket.destroy();
    for (const mat of [...this.holder.keys()]) this.push(mat);
  }
}
