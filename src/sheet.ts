// SPDX-License-Identifier: GPL-3.0-or-later
/**
 * Reads the places off JudoShiai's own picture of a pool. No letters are recognised: the first
 * column has the numbers 1, 2, 3 ... in the same type as the last one, where the places are, so each
 * place is the number it looks like.
 */
import { inflateSync } from "node:zlib";

type Picture = { w: number; h: number; dark: Uint8Array };
const MAX_SIDE = 6000;

/** 8 bits a colour, not interlaced, as JudoShiai writes them. */
export function picture(png: Buffer): Picture | null {
  if (png.length < 33 || png.readUInt32BE(0) !== 0x89504e47) return null;
  const w = png.readUInt32BE(16), h = png.readUInt32BE(20), per = { 0: 1, 2: 3, 6: 4 }[png[25] ?? 9];
  if (png[24] !== 8 || per === undefined || png[28] !== 0 || w < 100 || h < 100 || w > MAX_SIDE || h > MAX_SIDE) return null;
  const parts: Buffer[] = [];
  for (let at = 8; at + 8 <= png.length; ) {
    const size = png.readUInt32BE(at);
    if (png.toString("latin1", at + 4, at + 8) === "IDAT") parts.push(png.subarray(at + 8, at + 8 + size));
    at += size + 12;
  }
  const row = w * per;
  let raw: Buffer;
  try {
    raw = inflateSync(Buffer.concat(parts), { maxOutputLength: (row + 1) * h });
  } catch {
    return null;
  }
  if (raw.length !== (row + 1) * h) return null;
  const dark = new Uint8Array(w * h);
  let up = new Uint8Array(row);
  for (let y = 0; y < h; y++) {
    const kind = raw[y * (row + 1)] ?? 0, line = new Uint8Array(row);
    for (let x = 0; x < row; x++) {
      const a = line[x - per] ?? 0, b = up[x] ?? 0, c = up[x - per] ?? 0;
      const p = a + b - c, [pa, pb, pc] = [Math.abs(p - a), Math.abs(p - b), Math.abs(p - c)];
      line[x] = (raw[y * (row + 1) + 1 + x] ?? 0) + (kind === 1 ? a : kind === 2 ? b : kind === 3 ? (a + b) >> 1 : kind === 4 ? (pa <= pb && pa <= pc ? a : pb <= pc ? b : c) : 0);
    }
    for (let x = 0; x < w; x++) dark[y * w + x] = 255 - (line[x * per + (per > 1 ? 1 : 0)] ?? 255);
    up = line;
  }
  return { w, h, dark };
}

/** Neighbours put together: each as its first and last. */
function groups(list: readonly number[]): { from: number; to: number }[] {
  const all: { from: number; to: number }[] = [];
  for (const x of list) {
    const last = all.at(-1);
    if (last !== undefined && x === last.to + 1) last.to = x;
    else all.push({ from: x, to: x });
  }
  return all;
}

type Glyph = { w: number; h: number; ink: number[] };
/** What is written in a cell, without the empty part around it. */
function glyph(p: Picture, x0: number, x1: number, y0: number, y1: number): Glyph | null {
  let [l, r, t, b] = [x1, x0, y1, y0];
  for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) if ((p.dark[y * p.w + x] ?? 0) > 60) [l, r, t, b] = [Math.min(l, x), Math.max(r, x), Math.min(t, y), Math.max(b, y)];
  if (r < l || b < t) return null;
  const ink: number[] = [];
  for (let y = t; y <= b; y++) for (let x = l; x <= r; x++) ink.push((p.dark[y * p.w + x] ?? 0) / 255);
  return { w: r - l + 1, h: b - t + 1, ink };
}
/** How unlike two are, at the best of the nearest positions, also between two points. */
function unlike(a: Glyph, b: Glyph): number {
  const dot = (g: Glyph, x: number, y: number) => (x < 0 || y < 0 || x >= g.w || y >= g.h ? 0 : (g.ink[y * g.w + x] ?? 0));
  const at = (g: Glyph, x: number, y: number) => {
    const [l, t] = [Math.floor(x), Math.floor(y)], [r, b] = [x - l, y - t];
    return (dot(g, l, t) * (1 - r) + dot(g, l + 1, t) * r) * (1 - b) + (dot(g, l, t + 1) * (1 - r) + dot(g, l + 1, t + 1) * r) * b;
  };
  let best = Infinity;
  for (let dy = -1; dy <= 1; dy += 0.25) for (let dx = -1; dx <= 1; dx += 0.25) {
    let sum = 0;
    for (let y = -1; y <= Math.max(a.h, b.h); y++) for (let x = -1; x <= Math.max(a.w, b.w); x++) sum += (at(a, x, y) - at(b, x + dx, y + dy)) ** 2;
    best = Math.min(best, sum);
  }
  return best;
}

/** The place of each seat, first seat first; null where none is written. `twoBronzes`: the fourth is shown as a 3 too. Null: not a sheet we can read. */
export function placesOn(png: Buffer, count: number, twoBronzes = false): (number | null)[] | null {
  const p = picture(png);
  if (p === null) return null;
  const is = (x: number, y: number) => (p.dark[y * p.w + x] ?? 0) > 100;
  // The first line that goes over much of the page is the top of the table; the others are as long.
  const across: number[] = [];
  let left = -1, right = -1;
  for (let y = 0; y < p.h; y++) {
    if (left < 0) {
      for (let x = 0, from = 0; x <= p.w; x++) if (x === p.w || !is(x, y)) {
        if (x - from > p.w * 0.4) [left, right] = [from, x - 1];
        from = x + 1;
      }
      if (left < 0) continue;
    }
    // Where its left side ends, the table ends.
    if (![-1, 0, 1, 2].some((d) => is(left + d, y))) break;
    let n = 0;
    for (let x = left; x <= right; x++) if (is(x, y)) n++;
    if (n < (right - left + 1) * 0.97) continue;
    across.push(y);
  }
  const rows = groups(across);
  // The heading has no lines between its columns.
  const [top, bottom] = [rows[1], rows.at(-1)];
  if (rows.length !== count + 2 || top === undefined || bottom === undefined) return null;
  const down: number[] = [];
  for (let x = Math.max(0, left - 2); x <= Math.min(p.w - 1, right + 2); x++) {
    let n = 0;
    for (let y = top.from; y <= bottom.to; y++) if (is(x, y)) n++;
    if (n >= (bottom.to - top.from + 1) * 0.9) down.push(x);
  }
  const lines = groups(down);
  const [a, b, y, z] = [lines[0], lines[1], lines.at(-2), lines.at(-1)];
  if (lines.length < 5 || a === undefined || b === undefined || y === undefined || z === undefined) return null;
  const cell = (seat: number, l: { to: number }, r: { from: number }) => {
    const [t, u] = [rows[1 + seat], rows[2 + seat]];
    return t === undefined || u === undefined ? null : glyph(p, l.to + 2, r.from - 2, t.to + 2, u.from - 2);
  };
  const numbers = Array.from({ length: count }, (_, i) => cell(i, a, b));
  if (numbers.some((g) => g === null)) return null;
  const as = (rank: number) => (twoBronzes && rank === 4 ? 3 : rank);
  const far = Array.from({ length: count }, (_, i) => {
    const g = cell(i, y, z);
    return g === null ? null : numbers.map((_, r) => numbers[as(r + 1) - 1] ?? null).map((n) => (n === null ? Infinity : unlike(g, n)));
  });
  // Small letters look alike, but no place is given twice: the likeliest way to give them all.
  let best: number[] = [], least = Infinity;
  const given: number[] = [];
  const next = (seat: number, sum: number): void => {
    if (sum >= least) return;
    if (seat === count) { best = [...given]; least = sum; return; }
    const cost = far[seat] ?? null;
    if (cost === null) { given[seat] = 0; next(seat + 1, sum); return; }
    cost.forEach((c, i) => {
      if (given.slice(0, seat).includes(i + 1)) return;
      given[seat] = i + 1;
      next(seat + 1, sum + c);
    });
  };
  next(0, 0);
  return best.length === 0 ? null : best.map((x) => (x === 0 ? null : as(x)));
}
