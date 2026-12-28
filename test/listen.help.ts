// SPDX-License-Identifier: GPL-3.0-or-later
/** Stands in for a JudoTimer that others listen to, and for JudoShiai's part that answers questions. */
import http from "node:http";
import net from "node:net";
import { frame, type Format, type Label } from "../src/wire.ts";
import { QUESTIONS } from "../src/program.ts";

const SIZE = { 5: { union: 208, category: 8, rows: [8, 56], name: 48 }, 7: { union: 240, category: 16, rows: [32, 76], name: 44 } } as const;
export type Who = { last: string; first: string; club?: string };

/** The bytes of one change on the board, as a timer of that format sends them. */
export function labelBytes(format: Format, kind: number, ints: readonly number[] = [], texts: readonly [at: number, text: string | Buffer][] = []): Buffer {
  const { union } = SIZE[format];
  const raw = Buffer.alloc(8 + union + 88 + 12);
  raw.writeUInt8(format, 0);
  raw.writeUInt8(13, 1);
  raw.writeUInt16BE(raw.length, 2);
  ints.forEach((n, i) => raw.writeInt32BE(n, 8 + i * 4));
  for (const [at, text] of texts) Buffer.from(text).copy(raw, 8 + at);
  raw.writeInt32BE(kind, 8 + union + 88);
  return frame(raw);
}
export function matchBytes(format: Format, category: string, first: Who, second: Who): Buffer {
  const { rows, name, category: c } = SIZE[format];
  /** Cut as the timer cuts: after so many bytes, wherever that is. */
  const cut = (w: Who) => Buffer.from(w.last === "" ? "" : [w.last, w.first, "SWE", w.club ?? ""].join("\t")).subarray(0, name - 1);
  return labelBytes(format, 136, [], [[0, category.slice(0, c - 1)], [rows[0], cut(first)], [rows[1], cut(second)]]);
}
export const clockBytes = (f: Format, seconds: number) => labelBytes(f, 140, [Math.floor(seconds / 60), Math.floor((seconds % 60) / 10), seconds % 10]);

export const named = (w: Who, cut = false) => ({ last: w.last, first: w.first, country: "SWE", club: w.club ?? "", cut });
export const matchLabel = (category: string, first: Who, second: Who): Label => ({ is: "match", category, first: named(first), second: named(second) });

export class LiveTimer {
  readonly server: net.Server;
  readonly sockets = new Set<net.Socket>();
  places = 4;
  hello: Buffer[] = [];
  constructor() {
    this.server = net.createServer((s) => {
      s.on("error", () => {});
      if (this.sockets.size >= this.places) return void s.destroy();
      this.sockets.add(s);
      s.on("close", () => this.sockets.delete(s));
      for (const b of this.hello) s.write(b);
    });
  }
  listen = (port = 0) => new Promise<number>((done) => this.server.listen(port, "127.0.0.1", () => done((this.server.address() as net.AddressInfo).port)));
  send(...b: Buffer[]): void {
    for (const s of this.sockets) s.write(Buffer.concat(b));
  }
  close(): void {
    for (const s of this.sockets) s.destroy();
    this.server.close();
  }
}

export type Table = [string[], ...(string | number)[][]];
export class FakeProgram {
  readonly server: http.Server;
  password = "";
  tables: Record<keyof typeof QUESTIONS, Table>;
  queue: Record<number, unknown[]> = {};
  /** Everything that was asked. */
  asked: Record<string, unknown>[] = [];
  mode: "normal" | "old" | "broken" = "normal";
  constructor(people: (Who & { born: number })[]) {
    this.tables = {
      info: [["item", "value"], ["Date", "2027-03-20"], ["NumTatamis", "1"]],
      ages: [["agetext", "flags", "weighttext"]],
      classes: [["index", "category", "tatami", "group", "system", "numcomp", "table"], ["10001", "Trial A8", "1", "1", "0", String(people.length), "0"]],
      athletes: [["index", "last", "first", "club", "country", "birthyear", "category"], ...people.map((p, i) => [String(i + 1), p.last, p.first, p.club ?? "", "SWE", String(p.born), "Trial A8"])],
      matches: [["category", "number", "blue", "white", "blue_score", "white_score", "blue_points", "white_points"]],
    };
    this.server = http.createServer((req, res) => {
      let body = "";
      req.on("data", (d: Buffer) => (body += d.toString()));
      req.on("end", () => {
        const q = JSON.parse(body) as Record<string, unknown>;
        this.asked.push(q);
        if (q["pw"] !== this.password) return void req.socket.destroy();
        if (this.mode === "old") return void res.writeHead(404).end();
        const which = Object.entries(QUESTIONS).find(([, sql]) => sql === q["cmd"])?.[0] as keyof typeof QUESTIONS | undefined;
        const answer = q["op"] === "matches" ? (this.queue[Number(q["tatami"])] ?? []) : which === undefined ? { error: "?" } : this.tables[which];
        res.end(this.mode === "broken" ? "<html>" : JSON.stringify(answer));
      });
    });
  }
  listen = (port = 0) => new Promise<number>((done) => this.server.listen(port, "127.0.0.1", () => done((this.server.address() as net.AddressInfo).port)));
  close(): void {
    this.server.closeAllConnections();
    this.server.close();
  }
}
