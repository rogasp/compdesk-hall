// SPDX-License-Identifier: GPL-3.0-or-later
/**
 * Who may open the status page. Without a code: only this computer. A box in the hall has no screen
 * of its own, so with a code (HALL_CODE) the page is open to the hall's network for those who have it.
 */
import { createHash, timingSafeEqual } from "node:crypto";
import type { IncomingMessage, ServerResponse } from "node:http";

const LOCAL = ["localhost", "127.0.0.1"];
const SHORTEST = 8;
/** After this many wrong codes in a row, everyone waits. */
const TRIES = 10;
const WAIT_MS = 60_000;

const digest = (s: string) => createHash("sha256").update(s).digest();

export type Door = { host: string; opens: (req: IncomingMessage, res: ServerResponse) => boolean };

export function door(code: string | undefined, clock: () => number = Date.now): Door {
  const refuse = (res: ServerResponse, status: number, text: string, extra = {}) => {
    res.writeHead(status, { "content-type": "text/plain", "cache-control": "no-store", ...extra }).end(text);
    return false;
  };
  if (code === undefined || code === "")
    return {
      host: "127.0.0.1",
      // A web page elsewhere must not reach this one through a name that points here.
      opens: (req, res) => LOCAL.includes((req.headers.host ?? "").replace(/:\d+$/, "")) || refuse(res, 403, "only on this computer"),
    };
  if (code.length < SHORTEST) throw new Error(`HALL_CODE must have at least ${String(SHORTEST)} characters.`);
  const right = digest(code);
  let wrong = 0;
  let until = 0;
  return {
    host: "0.0.0.0",
    // The browser asks for the code and keeps it for this address only, so a page elsewhere, or
    // another name that points here, does not have it. The user name may be anything.
    opens: (req, res) => {
      const sent = /^Basic (.+)$/i.exec(req.headers.authorization ?? "")?.[1];
      if (sent !== undefined) {
        if (clock() < until) return refuse(res, 429, "Too many wrong codes. Wait a minute.", { "retry-after": "60" });
        const text = Buffer.from(sent, "base64").toString("utf8");
        if (timingSafeEqual(digest(text.slice(text.indexOf(":") + 1)), right)) {
          wrong = 0;
          return true;
        }
        if (++wrong >= TRIES) {
          wrong = 0;
          until = clock() + WAIT_MS;
        }
      }
      return refuse(res, 401, "The code of this hall program is needed. It is HALL_CODE in the box's settings.", { "www-authenticate": 'Basic realm="CompDesk hall program", charset="UTF-8"' });
    },
  };
}
