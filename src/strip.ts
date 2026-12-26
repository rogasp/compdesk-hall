// SPDX-License-Identifier: GPL-3.0-or-later
/**
 * The strip for the stream (S2.41): one page per mat, for OBS on any computer in the hall. This is
 * the only thing other computers can open. It can only be read, and it holds what the stream shows
 * and nothing more: names the way the organiser chose, club, category, score and clock.
 */
import fs from "node:fs";
import http from "node:http";
import type { StripView } from "./follow.ts";
import { hallOnly } from "./hallNet.ts";

const BEAT_MS = 1_000;
const MAX_PAGES = 64;
/** A page that has stopped reading is let go; it asks again by itself. */
const MAX_WAITING = 64 * 1024;

const at = (name: string) => new URL(name, import.meta.url);
const FILES: Record<string, { type: string; file: URL }> = {
  "/strip.js": { type: "text/javascript; charset=utf-8", file: at("page/strip.js") },
  "/strip.css": { type: "text/css; charset=utf-8", file: at("page/strip.css") },
  ...Object.fromEntries(
    ["barlow-condensed-latin-700", "barlow-condensed-latin-ext-700", "inter-latin-500", "inter-latin-ext-500", "inter-latin-600", "inter-latin-ext-600"]
      .map((f) => [`/${f}.woff2`, { type: "font/woff2", file: at(`../vendor/fonts/${f}-normal.woff2`) }]),
  ),
};
const PAGE = `<!doctype html><html lang="en"><meta charset="utf-8"><title>CompDesk stream strip</title><link rel="stylesheet" href="/strip.css"><body><script type="module" src="/strip.js"></script></body></html>`;
const HEAD = {
  "cache-control": "no-store",
  "x-content-type-options": "nosniff",
  "referrer-policy": "no-referrer",
  "content-security-policy": "default-src 'none'; script-src 'self'; style-src 'self'; font-src 'self'; connect-src 'self'",
};
/** An address in the hall. A web site elsewhere must not reach this through a name that points here. */
const HALL_NAME = /^(localhost|[a-z0-9-]+|[a-z0-9-]+\.(local|lan|home|internal)|\d{1,3}(\.\d{1,3}){3})$/i;

export class Strip {
  readonly server: http.Server;
  private readonly pages = new Map<http.ServerResponse, number>();
  private readonly shown = new Map<number, string>();
  private readonly view: (mat: number) => StripView;
  private readonly timer: NodeJS.Timeout;

  constructor(view: (mat: number) => StripView) {
    this.view = view;
    this.server = hallOnly(http.createServer((req, res) => this.answer(req, res)));
    this.server.maxConnections = MAX_PAGES * 2;
    this.timer = setInterval(() => this.beat(), BEAT_MS);
  }
  listen = (port: number, host?: string) =>
    new Promise<void>((done, fail) => {
      this.server.once("error", fail);
      this.server.listen({ port, ...(host === undefined ? {} : { host }) }, () => done());
    });
  close(): void {
    clearInterval(this.timer);
    for (const p of this.pages.keys()) p.destroy();
    this.server.close();
  }
  /** How many pages show each mat now. */
  get watching(): Map<number, number> {
    const n = new Map<number, number>();
    for (const mat of this.pages.values()) n.set(mat, (n.get(mat) ?? 0) + 1);
    return n;
  }

  /** Something may have changed: sends it at once if it did. */
  update(): void {
    for (const mat of new Set(this.pages.values())) {
      const text = JSON.stringify(this.view(mat));
      if (this.shown.get(mat) === text) continue;
      this.shown.set(mat, text);
      for (const [page, m] of this.pages) if (m === mat) this.send(page, `data: ${text}\n\n`);
    }
  }
  /** Tells the pages that we live: a page that hears nothing takes the score away by itself. */
  private beat(): void {
    for (const page of this.pages.keys()) this.send(page, "event: beat\ndata: \n\n");
  }
  private send(page: http.ServerResponse, text: string): void {
    if (page.writableLength > MAX_WAITING) return void page.destroy();
    page.write(text);
  }

  private answer(req: http.IncomingMessage, res: http.ServerResponse): void {
    const no = (code: number, text: string) => void res.writeHead(code, { ...HEAD, "content-type": "text/plain" }).end(text);
    if (!HALL_NAME.test((req.headers.host ?? "").replace(/:\d+$/, ""))) return no(403, "only in the hall");
    if (req.method !== "GET") return no(405, "read only");
    const url = (req.url ?? "/").split("?")[0] ?? "/";
    const file = Object.hasOwn(FILES, url) ? FILES[url] : undefined;
    if (file !== undefined) return void res.writeHead(200, { ...HEAD, "content-type": file.type }).end(fs.readFileSync(file.file));
    const m = /^\/mat\/([1-9]\d?)(\/live)?$/.exec(url);
    if (m === null) return no(404, "not found");
    if (m[2] === undefined) return void res.writeHead(200, { ...HEAD, "content-type": "text/html; charset=utf-8" }).end(PAGE);
    if (this.pages.size >= MAX_PAGES) return no(503, "too many pages");
    const mat = Number(m[1]);
    res.writeHead(200, { ...HEAD, "content-type": "text/event-stream" });
    req.socket.setNoDelay(true);
    // The pages that are already open get the same first, so that "shown" is true for all of them.
    this.update();
    const text = JSON.stringify(this.view(mat));
    this.shown.set(mat, text);
    this.pages.set(res, mat);
    res.on("close", () => this.pages.delete(res));
    res.on("error", () => {});
    this.send(res, `data: ${text}\n\n`);
  }
}
