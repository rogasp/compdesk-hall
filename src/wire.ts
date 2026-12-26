// SPDX-License-Identifier: GPL-3.0-or-later
/**
 * How the JudoShiai programs talk to their main program. Only the messages the timer needs.
 * Written from the order and size of the fields. Two message formats: 5 is the one in every release
 * from 4.3.1 to 4.4.2 (the newest on 2026-12-26), 7 the one in their unreleased 4.5. Each program is
 * answered in the format it speaks.
 */
export const FORMATS = [5, 7] as const;
export type Format = (typeof FORMATS)[number];
const known = (x: number | undefined): x is Format => FORMATS.some((f) => f === x);
export const PORT = 2310;

const ESC = 0xff;
const FF = 0xfe;
const BEGIN = 0xfd;
const END = 0xfc;
const MAX_MESSAGE = 4096;

export const TYPE = { NEXT_MATCH: 1, RESULT: 2, ACK: 3, HELLO: 7 } as const;
/** The program type in a hello. */
export const PROGRAM: Readonly<Record<number, string>> = { 1: "JudoShiai", 2: "JudoTimer", 3: "JudoInfo", 4: "JudoWeight" };
export const TIMER = 2;

/** 4 = a number, 1 = one byte, "s64" = text in 64 bytes. */
type Size = 4 | 1 | `s${number}`;
type Fields = Readonly<Record<number, readonly (readonly [string, Size])[]>>;
const NEWEST: Fields = {
  [TYPE.NEXT_MATCH]: [
    ["tatami", 4], ["category", 4], ["match", 4], ["forcednumber", 4], ["forcedsubnumber", 4],
    ["minutes", 4], ["match_time", 4], ["gs_time", 4], ["rep_time", 4], ["rest_time", 4],
    ["pin_ippon", 1], ["pin_wazaari", 1], ["pin_yuko", 1], ["pin_koka", 1],
    ["cat_1", "s32"], ["abrv_1", "s16"], ["blue_1", "s64"], ["white_1", "s64"],
    ["cat_2", "s32"], ["abrv_2", "s16"], ["blue_2", "s64"], ["white_2", "s64"],
    ["flags", 4], ["round", 4], ["layout", "s8"],
  ],
  [TYPE.RESULT]: [
    ["tatami", 4], ["category", 4], ["match", 4], ["minutes", 4], ["blue_score", 4], ["white_score", 4],
    ["blue_vote", 1], ["white_vote", 1], ["blue_hansoku", 1], ["white_hansoku", 1], ["legend", 4],
  ],
  [TYPE.ACK]: [["tatami", 4]],
  [TYPE.HELLO]: [["application", 4], ["tatami", 4]],
};
/** Not there yet in format 5. */
const ADDED = new Set(["forcednumber", "forcedsubnumber", "abrv_1", "abrv_2"]);
const FIELDS: Readonly<Record<Format, Fields>> = {
  5: { ...NEWEST, [TYPE.NEXT_MATCH]: (NEWEST[TYPE.NEXT_MATCH] ?? []).filter(([name]) => !ADDED.has(name)) },
  7: NEWEST,
};

export type Values = Readonly<Record<string, number | string>>;
export type Message =
  | { readonly ok: true; readonly format: Format; readonly type: number; readonly sender: number; readonly values: Values }
  /** `format` is set when the sender speaks a message format we do not know. */
  | { readonly ok: false; readonly format: number | null };

/** Cut at a whole character, with room for the ending zero. */
function bytes(text: string, size: number): Buffer {
  const all = Buffer.from(text);
  if (all.length < size) return all;
  let end = size - 1;
  while (end > 0 && ((all[end] ?? 0) & 0xc0) === 0x80) end--;
  return all.subarray(0, end);
}

const width = (size: Size) => (typeof size === "string" ? Number(size.slice(1)) : size);

export function encode(format: Format, type: number, sender: number, values: Values): Buffer {
  const parts = (FIELDS[format][type] ?? []).map(([name, size]) => {
    const part = Buffer.alloc(width(size));
    const v = values[name];
    if (typeof size === "string") bytes(typeof v === "string" ? v : "", part.length).copy(part);
    else if (size === 1) part.writeUInt8(typeof v === "number" ? v : 0);
    else part.writeInt32BE(typeof v === "number" ? v : 0);
    return part;
  });
  const body = Buffer.concat(parts);
  const head = Buffer.alloc(8);
  head.writeUInt8(format, 0);
  head.writeUInt8(type, 1);
  head.writeUInt16BE(body.length + head.length, 2);
  head.writeInt32BE(sender, 4);
  const out = [ESC, BEGIN];
  for (const byte of Buffer.concat([head, body])) out.push(...(byte === ESC ? [ESC, FF] : [byte]));
  return Buffer.from([...out, ESC, END]);
}

export function decode(raw: Buffer): Message {
  if (raw.length < 8) return { ok: false, format: null };
  const format = raw[0];
  if (!known(format)) return { ok: false, format: format ?? null };
  const type = raw[1] ?? 0;
  const values: Record<string, number | string> = {};
  let at = 8;
  for (const [name, size] of FIELDS[format][type] ?? []) {
    const n = width(size);
    if (at + n > raw.length) return { ok: false, format: null };
    values[name] =
      typeof size === "string" ? (raw.subarray(at, at + n).toString().split("\0")[0] ?? "")
      : size === 1 ? raw.readUInt8(at)
      : raw.readInt32BE(at);
    at += n;
  }
  return { ok: true, format, type, sender: raw.readInt32BE(4), values };
}

/** Takes whatever pieces the network gives, and calls back once per whole message. */
export function reader(onMessage: (m: Message) => void): (chunk: Buffer) => void {
  let got: number[] = [];
  let escaped = false;
  let inside = false;
  return (chunk) => {
    for (const byte of chunk) {
      if (escaped) {
        escaped = false;
        if (byte === BEGIN) {
          got = [];
          inside = true;
        } else if (byte === FF && inside) got.push(ESC);
        else if (byte === END && inside) {
          inside = false;
          onMessage(decode(Buffer.from(got)));
        }
      } else if (byte === ESC) escaped = true;
      else if (inside) got.push(byte);
      // Nothing we know is this long: not one of their programs.
      if (got.length > MAX_MESSAGE) {
        got = [];
        inside = false;
      }
    }
  };
}

/** Points as the timer packs them: four bits each. */
export const unpackScore = (x: number) => ({
  ippon: (x >> 16) & 15,
  wazaAri: (x >> 12) & 15,
  yuko: (x >> 8) & 15,
  shido: x & 15,
});
export const GOLDEN_SCORE = 0x100;

/** What makes their programs find this one without a typed address. */
export const ANNOUNCE = { address: "239.255.255.250", port: 1900 } as const;
export const announcement = Buffer.from(
  ["NOTIFY * HTTP/1.1", "HOST: 239.255.255.250:1900", "NTS: ssdp-alive", "SERVER:Linux/1 UPnP/1.0 JudoShiai/4.4.2", "", ""].join("\r\n"),
);

/** What to tell people about a program that speaks a format we do not know. */
export function otherFormat(format: number): string {
  const ours = `message format ${format}; this hall program knows ${FORMATS.join(" and ")}`;
  return format < FORMATS[0]
    ? `a JudoShiai program that is too old (${ours}). Install JudoShiai 4.4.2.`
    : `a JudoShiai version that this hall program does not know (${ours}). Install JudoShiai 4.4.2, or a newer hall program.`;
}
