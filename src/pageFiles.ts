// SPDX-License-Identifier: GPL-3.0-or-later
/** The files the pages are made of. Named one by one: no address can reach another file. */
import fs from "node:fs";
import type http from "node:http";

export type PageFile = readonly [type: string, file: string];
const JS = "text/javascript; charset=utf-8";
const CSS = "text/css; charset=utf-8";
export const files = (...names: string[]): Record<string, PageFile> =>
  Object.fromEntries(names.map((n) => [`/${n}`, [n.endsWith(".css") ? CSS : n.endsWith(".svg") ? "image/svg+xml" : JS, `page/${n}`]]));
const fonts = (...names: string[]): Record<string, PageFile> => Object.fromEntries(names.map((f) => [`/${f}.woff2`, ["font/woff2", `../vendor/fonts/${f}-normal.woff2`]]));
const both = (font: string, ...weights: number[]) => weights.flatMap((w) => [`${font}-latin-${String(w)}`, `${font}-latin-ext-${String(w)}`]);
export const PAGE_FONTS = fonts(...both("barlow-condensed", 700), ...both("inter", 500, 600));
/** Those a template can choose besides. */
export const TEMPLATE_FONTS = fonts(...both("archivo", 500, 700, 900), ...both("anton", 400), ...both("oswald", 500, 700), ...both("big-shoulders-display", 700, 900));

export function sendFile(res: http.ServerResponse, all: Record<string, PageFile>, url: string, head: http.OutgoingHttpHeaders): boolean {
  const f = Object.hasOwn(all, url) ? all[url] : undefined;
  if (f === undefined) return false;
  res.writeHead(200, { ...head, "content-type": f[0] }).end(fs.readFileSync(new URL(f[1], import.meta.url)));
  return true;
}
