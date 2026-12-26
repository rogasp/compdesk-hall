// SPDX-License-Identifier: GPL-3.0-or-later
import fs from "node:fs";
import net from "node:net";
import os from "node:os";
import path from "node:path";
import type { MatMatch, MatPackage } from "@compdesk/mat-package";
import { lookupJudoPackage } from "@compdesk/sport-judo";
import { Hall } from "../src/hall.ts";
import { Store, type Me } from "../src/store.ts";
import { encode, reader, TYPE, type Format, type Values } from "../src/wire.ts";

export const folder = () => fs.mkdtempSync(path.join(os.tmpdir(), "hall-"));
export const ME: Me = { eventName: "Testbyns Open", matCount: 2, judoshiaiMats: [1, 2] };
const sor = lookupJudoPackage("ijf-sor", "1.0.0");
if (sor === undefined) throw new Error("no IJF package");
export const RULES = { id: sor.id, version: sor.version, checksum: sor.checksum };

/** Two semi-finals and a final, with made-up names. */
export function tree(mat: number, change: (m: MatMatch[]) => MatMatch[] = (m) => m): MatPackage {
  const id = (n: number) => `C${String(mat)}#m${String(n)}`;
  const a = (n: number) => `a${String(mat)}${String(n)}`;
  return {
    format: "compdesk-mat-package/1",
    version: 1,
    mat: { name: String(mat) },
    categories: [{ id: `C${String(mat)}`, name: "U18 −66 kg", rules: RULES }],
    athletes: [1, 2, 3, 4].map((n) => ({ id: a(n), name: `Åsa Provnamn ${String(mat)}${String(n)}`, firstName: "Åsa", lastName: `Provnamn ${String(mat)}${String(n)}`, club: "Testbyns Judo" })),
    matches: change([
      { id: id(1), number: 1, category: `C${String(mat)}`, white: { athlete: a(1) }, blue: { athlete: a(2) }, next: { winner: { match: id(3), side: "white" } } },
      { id: id(2), number: 2, category: `C${String(mat)}`, white: { athlete: a(3) }, blue: { athlete: a(4) }, next: { winner: { match: id(3), side: "blue" } } },
      { id: id(3), number: 3, category: `C${String(mat)}`, white: null, blue: null, next: {} },
    ]),
  };
}
export const stored = (mat: number, digest = `d${String(mat)}`, change?: (m: MatMatch[]) => MatMatch[]) => ({
  digest,
  package: tree(mat, change),
  savedAt: "2027-03-20T08:00:00.000Z",
});
export function ready(dir = folder()) {
  const store = new Store(dir);
  const hall = new Hall(store);
  hall.setMe(ME);
  for (const mat of [1, 2]) hall.setPackage(mat, stored(mat));
  return { dir, store, hall };
}

const none = { ippon: 0, wazaAri: 0, yuko: 0, shido: 0, hansokuMake: false };
export const score = (white: object, blue: object, rest: object = {}) => ({
  white: { ...none, ...white },
  blue: { ...none, ...blue },
  votes: { white: 0, blue: 0 },
  goldenScore: false,
  seconds: 40,
  ...rest,
});
export const WHITE = score({ ippon: 1 }, {});
export const BLUE = score({}, { ippon: 1 });

export async function until(what: () => boolean, ms = 4000): Promise<void> {
  const end = Date.now() + ms;
  while (!what()) {
    if (Date.now() > end) throw new Error(`waited too long for ${what.toString()}`);
    await new Promise((r) => setTimeout(r, 10));
  }
}

/** Behaves as JudoTimer does towards its main program. */
export class FakeTimer {
  readonly got: Values[] = [];
  acks = 0;
  closed = false;
  readonly socket: net.Socket;
  readonly format: Format;
  constructor(port: number, address = "127.0.0.1", format: Format = 5) {
    this.format = format;
    this.socket = net.connect({ port, host: "127.0.0.1", localAddress: address });
    this.socket.on("error", () => {});
    this.socket.on("close", () => (this.closed = true));
    this.socket.on("data", reader((m) => {
      if (!m.ok || m.format !== this.format) return;
      if (m.type === TYPE.NEXT_MATCH) this.got.push(m.values);
      if (m.type === TYPE.ACK) this.acks++;
    }));
  }
  get last(): Values | undefined {
    return this.got.at(-1);
  }
  hello(mat: number, application = 2): void {
    this.socket.write(encode(this.format, TYPE.HELLO, 1, { application, tatami: mat }));
  }
  /** Ends the match it was given last. */
  result(mat: number, white: number, blue: number, rest: Values = {}): void {
    const { category = 0, match = 0 } = this.last ?? {};
    this.socket.write(encode(this.format, TYPE.RESULT, 1, { tatami: mat, category, match, minutes: 40, blue_score: white, white_score: blue, ...rest }));
  }
}
export const IPPON = 1 << 16;

/** A hello in a format we do not know: only the first byte says so. */
export function other(format: number): Buffer {
  const b = encode(5, TYPE.HELLO, 1, { application: 2, tatami: 1 });
  b.writeUInt8(format, 2);
  return b;
}
