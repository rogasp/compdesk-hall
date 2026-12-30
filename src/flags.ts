// SPDX-License-Identifier: GPL-3.0-or-later
/** The flag of a country, however its code is written. The pictures come with the program (vendor/flags). */
import fs from "node:fs";
import type http from "node:http";
import { ISO_BY_SPORT } from "./file/countries.ts";

const FOLDER = new URL("../vendor/flags/", import.meta.url);
const THERE = new Set(fs.readdirSync(FOLDER).flatMap((f) => (/^[a-z]{2}(-[a-z]{3})?\.svg$/.test(f) ? [f.slice(0, -4)] : [])));
/** Codes that are in use beside the sports codes: the parts of Great Britain, older ones, and the ISO codes that differ. */
const ALSO: Record<string, string> = {
  ENG: "gb-eng", SCO: "gb-sct", WAL: "gb-wls", NIR: "gb-nir", LIB: "lb", ROM: "ro", SIN: "sg",
  DEU: "de", DNK: "dk", NLD: "nl", CHE: "ch", HRV: "hr", GRC: "gr", PRT: "pt", BGR: "bg", LVA: "lv", SVN: "si", ZAF: "za", DZA: "dz", SAU: "sa", ARE: "ae", IRN: "ir", TWN: "tw", MNG: "mn", IDN: "id", PHL: "ph", MYS: "my", VNM: "vn", CHL: "cl", PRI: "pr",
};
/** "se" for SE and SWE. Empty = not known, and then no flag is shown. */
export function flagOf(country: string): string {
  const code = country.trim().toUpperCase();
  const iso = code.length === 2 ? code.toLowerCase() : (ISO_BY_SPORT.get(code) ?? ALSO[code] ?? "");
  return THERE.has(iso) ? iso : "";
}

export const FLAG_CHOICES = ["auto", "always", "never"] as const;
/** `auto`: only when the competition has more than one country. */
export type FlagChoice = (typeof FLAG_CHOICES)[number];
export const isFlagChoice = (x: unknown): x is FlagChoice => FLAG_CHOICES.some((c) => c === x);

/** False = not one of ours. They never change, so a page may keep them. */
export function sendFlag(res: http.ServerResponse, url: string, head: http.OutgoingHttpHeaders): boolean {
  const name = /^\/flag\/([a-z-]{2,6})\.svg$/.exec(url)?.[1];
  if (name === undefined || !THERE.has(name)) return false;
  res.writeHead(200, { ...head, "content-type": "image/svg+xml", "cache-control": "max-age=86400" }).end(fs.readFileSync(new URL(`${name}.svg`, FOLDER)));
  return true;
}
