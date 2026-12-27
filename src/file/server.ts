// SPDX-License-Identifier: GPL-3.0-or-later
/** The file maker's door: POST /file with a list, back comes the file. Keeps nothing, calls nobody. */
import http from "node:http";
import { ListError, readList } from "./list.ts";
import { makeFile, Refused } from "./make.ts";

const MAX_BYTES = 8 * 1024 * 1024;

async function body(req: http.IncomingMessage): Promise<string | null> {
  const parts: Buffer[] = [];
  let size = 0;
  for await (const p of req as AsyncIterable<Buffer>) {
    size += p.length;
    if (size > MAX_BYTES) return null;
    parts.push(p);
  }
  return Buffer.concat(parts).toString("utf8");
}

/** `log` gets a code and a count, never anything from the list. */
export function fileServer(log: (text: string) => void): http.Server {
  const answer = async (req: http.IncomingMessage): Promise<[number, unknown]> => {
    if (req.method === "GET" && req.url === "/health") return [200, { ok: true }];
    if (req.method !== "POST" || req.url !== "/file") return [404, { error: "not-found" }];
    // Only a program sends this type; a web page would have to ask first, and gets no answer.
    if (req.headers["content-type"]?.startsWith("application/json") !== true) return [415, { error: "not-json" }];
    const text = await body(req);
    if (text === null) return [413, { error: "too-large" }];
    try {
      const list = readList(JSON.parse(text));
      const { file, byHand } = makeFile(list);
      log(`made ${list.kind}, ${list.athletes.length} athletes, ${byHand.length} by hand`);
      return [200, { file: file?.toString("base64") ?? null, byHand }];
    } catch (e) {
      if (e instanceof Refused) return log(`refused ${e.code}`), [422, { error: e.code }];
      if (e instanceof ListError) return log(`bad list: ${e.message}`), [400, { error: "bad-list", field: e.message }];
      if (e instanceof SyntaxError) return log("bad list: not JSON"), [400, { error: "bad-list", field: "list" }];
      log(`failed: ${e instanceof Error ? e.name : "error"}`);
      return [500, { error: "failed" }];
    }
  };
  return http.createServer((req, res) => {
    void answer(req)
      .catch((): [number, unknown] => [400, { error: "bad-request" }])
      .then(([status, value]) => {
        res.writeHead(status, { "content-type": "application/json", "cache-control": "no-store", ...(status === 413 ? { connection: "close" } : {}) });
        res.end(JSON.stringify(value));
      });
  });
}
