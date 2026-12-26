// SPDX-License-Identifier: GPL-3.0-or-later
/**
 * The start for someone who double-clicks: starts the listening mode and opens its page. Started
 * twice, it opens the page of the one that runs. A window that closed at once would hide what went
 * wrong, so a failed start says it and waits. See docs/windows.md.
 */
import { spawn } from "node:child_process";
import http from "node:http";
import { parseArgs } from "node:util";

const { values } = parseArgs({ options: { "status-port": { type: "string", default: "4380" }, "no-browser": { type: "boolean", default: false } }, strict: false });
const port = Number(values["status-port"]);
const page = `http://localhost:${String(port)}`;

/** What answers on our port: this program, another one, or nobody. */
function whoIsThere(): Promise<"us" | "other" | "nobody"> {
  return new Promise((done) => {
    const req = http.get({ host: "127.0.0.1", port, path: "/status.json", timeout: 3_000 }, (res) => {
      let text = "";
      res.setEncoding("utf8");
      res.on("data", (d: string) => (text = (text + d).slice(0, 1_000_000)));
      res.on("end", () => done(res.statusCode === 200 && text.includes('"strip"') ? "us" : "other"));
    });
    req.on("timeout", () => {
      done("other");
      req.destroy();
    });
    req.on("error", (e: NodeJS.ErrnoException) => done(e.code === "ECONNREFUSED" ? "nobody" : "other"));
  });
}

function openPage(): void {
  if (values["no-browser"] === true) return;
  const [cmd, args]: [string, string[]] = process.platform === "win32" ? ["explorer.exe", [page]] : process.platform === "darwin" ? ["open", [page]] : ["xdg-open", [page]];
  // Without a browser to open, the address on the screen is enough.
  spawn(cmd, args, { stdio: "ignore", detached: true }).on("error", () => {}).unref();
}

async function failed(text: string): Promise<never> {
  console.error(`\n${text}\n`);
  if (process.stdin.isTTY) {
    console.error("Press Enter to close this window.");
    await new Promise((done) => process.stdin.once("data", done));
  }
  process.exit(1);
}

const there = await whoIsThere();
if (there === "us") {
  console.log(`CompDesk is already running. Open ${page}`);
  openPage();
} else if (there === "other") {
  await failed(`Another program on this computer uses port ${String(port)}, so CompDesk cannot start. Close it, or restart the computer, and try again.`);
} else {
  // The page's own options are for the program, this one's are not.
  process.argv = process.argv.filter((a) => a !== "--no-browser");
  try {
    await import("./followMain.ts");
  } catch (e) {
    await failed(`CompDesk could not start: ${e instanceof Error ? e.message : String(e)}`);
  }
  console.log("Leave this window open during the competition. Closing it stops CompDesk, never JudoShiai.");
  openPage();
}
