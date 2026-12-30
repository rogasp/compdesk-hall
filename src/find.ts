// SPDX-License-Identifier: GPL-3.0-or-later
/**
 * Finds the club's programs the way they find each other. It asks, and it listens to what they say by
 * themselves: a program behind a firewall does not hear the question but is still heard.
 */
import dgram from "node:dgram";
import { ANNOUNCE } from "./wire.ts";
import { myAddresses } from "./hallNet.ts";

const ASK_MS = 3_000;
/** They say hello every ten seconds. */
const GONE_MS = 35_000;
/** They answer each question, so one that has not said its old mat for this long has changed it. */
const CHANGED_MS = 10_000;
const question = Buffer.from(
  ["M-SEARCH * HTTP/1.1", "HOST: 239.255.255.250:1900", 'MAN: "ssdp:discover"', "ST:urn:judoshiai:service:all:all", "MX:3", "", ""].join("\r\n"),
);

export type Found = { program: "JudoShiai" | "JudoTimer"; mat: number; /** With ":port" when it is not the usual one. */ address: string; version: string };

export function parseHello(text: string, address: string): Found | null {
  // A program with the clocks of several mats has a port of its own for each after the first (JudoShiaiGO).
  const m = /UPnP\/1\.0 (?:(JudoShiai)|JudoTimer tatami=(\d{1,2}) (?:master|port=(\d{4,5})))\/([\d.]{1,12})/.exec(text);
  if (m === null) return null;
  return { program: m[1] === undefined ? "JudoTimer" : "JudoShiai", mat: Number(m[2] ?? 0), address: m[3] === undefined ? address : `${address}:${m[3]}`, version: m[4] ?? "" };
}

export type Heard = { found: Found; at: number };
/** Those that are still true: a timer that says a new mat no longer has the old one. */
export function stillTrue(all: readonly Heard[], t: number): Heard[] {
  const same = (a: Found, b: Found) => a.program === b.program && a.address === b.address;
  return all.filter((x) => t - x.at <= GONE_MS && !all.some((y) => same(x.found, y.found) && y.at - x.at > CHANGED_MS));
}

/** Which address to use: the one we have, as long as it still says that it is the one, or is quiet but talks to us. */
export function choose(found: readonly Found[], program: Found["program"], mat: number, now: string | null, up: boolean): string | null {
  const mine = found.filter((f) => f.program === program);
  const seen = mine.filter((f) => f.mat === mat).map((f) => f.address);
  if (now !== null && (seen.includes(now) || (up && !mine.some((f) => f.address === now)))) return now;
  return seen[0] ?? null;
}

export class Finder {
  private readonly heard = new Map<string, Heard>();
  private readonly asking = new Map<string, dgram.Socket>();
  private readonly onChange: (found: Found[]) => void;
  private listener: dgram.Socket | null = null;
  private joined = new Set<string>();
  private timer: NodeJS.Timeout | undefined;
  private said = "";

  constructor(onChange: (found: Found[]) => void) {
    this.onChange = onChange;
  }
  start(): void {
    this.round();
    this.timer = setInterval(() => this.round(), ASK_MS);
  }
  close(): void {
    clearInterval(this.timer);
    for (const s of this.asking.values()) s.close();
    this.asking.clear();
    this.listener?.close();
    this.listener = null;
  }

  hear(text: string, address: string, at = Date.now()): void {
    const found = parseHello(text, address);
    if (found === null) return;
    this.heard.set(`${found.program} ${String(found.mat)} ${address}`, { found, at });
    this.tell();
  }

  private tell(): void {
    const left = new Set(stillTrue([...this.heard.values()], Date.now()));
    for (const [key, x] of this.heard) if (!left.has(x)) this.heard.delete(key);
    const all = [...this.heard.keys()].sort().flatMap((k) => this.heard.get(k)?.found ?? []);
    const text = JSON.stringify(all);
    if (text === this.said) return;
    this.said = text;
    this.onChange(all);
  }

  /** Cables come and go: looks at the networks each time. */
  private round(): void {
    this.tell();
    const here = new Set(myAddresses());
    for (const [address, socket] of this.asking)
      if (!here.has(address)) {
        this.asking.delete(address);
        socket.close();
      }
    this.listen(here);
    for (const address of here) {
      const had = this.asking.get(address);
      if (had !== undefined) {
        had.send(question, ANNOUNCE.port, ANNOUNCE.address, () => {});
        continue;
      }
      const socket = dgram.createSocket({ type: "udp4", reuseAddr: true });
      this.asking.set(address, socket);
      socket.on("message", (m, from) => this.hear(m.toString("latin1"), from.address));
      socket.on("error", () => {
        if (this.asking.get(address) !== socket) return;
        this.asking.delete(address);
        socket.close();
      });
      socket.bind(0, address, () => {
        socket.setMulticastInterface(address);
        socket.send(question, ANNOUNCE.port, ANNOUNCE.address, () => {});
      });
    }
  }

  private listen(here: ReadonlySet<string>): void {
    if (this.listener === null) {
      const socket = dgram.createSocket({ type: "udp4", reuseAddr: true });
      this.listener = socket;
      this.joined = new Set();
      socket.on("message", (m, from) => this.hear(m.toString("latin1"), from.address));
      // The port may be taken. Asking still works, and the next round tries again.
      socket.on("error", () => {
        if (this.listener !== socket) return;
        this.listener = null;
        socket.close();
      });
      socket.bind(ANNOUNCE.port, () => this.join(here));
    } else this.join(here);
  }
  private join(here: ReadonlySet<string>): void {
    for (const a of this.joined) if (!here.has(a)) this.joined.delete(a);
    for (const a of here) {
      if (this.joined.has(a)) continue;
      try {
        this.listener?.addMembership(ANNOUNCE.address, a);
        this.joined.add(a);
      } catch {
        // Not bound yet, or the network has just gone: the next round tries again.
      }
    }
  }
}
