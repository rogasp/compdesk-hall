// SPDX-License-Identifier: GPL-3.0-or-later
/**
 * The places of every pool, checked against JudoShiai's own sheet when the pool is finished. When
 * JudoShiai may be working with other values than its file says, and that would change the order, the
 * sheet decides (docs/places.md).
 */
import type { Klass, Match, Snapshot } from "./follow.ts";
import { poolOrders, type Place } from "./places.ts";
import { placesOn } from "./sheet.ts";

/** A sheet is drawn by JudoShiai itself, so it is asked for seldom. */
const AGAIN_MS = 30_000;
const DOUBLE_POOL_2 = 10;

type Known = Pick<Snapshot, "classes" | "athletes" | "matches" | "info">;
export class Pools {
  private readonly sheets = new Map<number, { of: string; at: number; places: Place[] | null; checked: boolean }>();
  private asking = false;
  /** Asks for the picture of a class. */
  private readonly ask: (klass: number, page: number) => Promise<Buffer>;
  /** The places of a class have become known, or others. */
  onChange: () => void = () => {};
  constructor(ask: (klass: number, page: number) => Promise<Buffer>) {
    this.ask = ask;
  }
  private static own = (s: Known, k: Klass): Match[] => Object.values(s.matches).filter((m) => m.category === k.index);

  /** Undefined: not decided in a pool. Null: not known. */
  places(s: Known, k: Klass): Place[] | null | undefined {
    const orders = poolOrders(s.info, k, Pools.own(s, k), s.athletes);
    if (orders === null || orders === undefined) return orders;
    const sheet = this.sheets.get(k.index);
    if (sheet?.of === JSON.stringify(orders)) return sheet.places;
    return orders.length === 1 ? (orders[0]?.places ?? null) : null;
  }
  /** Some sheet could not be read, so that class has no places. */
  get unread(): boolean {
    return [...this.sheets.values()].some((x) => x.places === null);
  }

  /** Looks at the sheets that are needed, one at a time. */
  async look(s: Known, t = Date.now()): Promise<void> {
    if (this.asking) return;
    this.asking = true;
    let news = false;
    try {
      for (const index of this.sheets.keys()) if (s.classes[index] === undefined) this.sheets.delete(index);
      for (const k of Object.values(s.classes)) {
        const orders = poolOrders(s.info, k, Pools.own(s, k), s.athletes);
        if (orders === null || orders === undefined || orders.every((o) => o.places.length === 0)) {
          this.sheets.delete(k.index);
          continue;
        }
        const of = JSON.stringify(orders), had = this.sheets.get(k.index);
        if (had?.of === of && ((had.checked && orders.length === 1) || t - had.at < AGAIN_MS)) continue;
        const last = k.system === DOUBLE_POOL_2;
        const seen = await this.ask(k.index, last ? 1 : 0).then((png) => placesOn(png, last ? 4 : k.count, orders[0]?.shown.filter((x) => x === 3).length === 2), () => null);
        const hit = seen === null ? undefined : orders.find((o) => seen.some((x) => x !== null) && seen.every((place, i) => place === null || o.shown[i] === place));
        // A sheet that cannot be read says nothing against the only order there is.
        const only = orders.length === 1 ? (orders[0]?.places ?? null) : null;
        const places = hit?.places ?? (seen === null ? only : null);
        const before = had?.of === of ? had.places : only;
        this.sheets.set(k.index, { of, at: t, places, checked: hit !== undefined });
        if (JSON.stringify(before) !== JSON.stringify(places)) news = true;
      }
    } finally {
      this.asking = false;
    }
    if (news) this.onChange();
  }
}
