// SPDX-License-Identifier: GPL-3.0-or-later
/** Starts the listening mode. JudoShiai mode has its own start, main.ts. See docs/follow.md. */
import fs from "node:fs";
import { parseArgs } from "node:util";
import { door } from "./door.ts";
import { myAddresses } from "./hallNet.ts";
import { followStatusServer } from "./followStatus.ts";
import { Listening } from "./listening.ts";
import { Looks } from "./looks.ts";
import { Strip } from "./strip.ts";
import { watch } from "./watchdog.ts";

const { values: o } = parseArgs({
  options: {
    data: { type: "string", default: "data-follow" },
    children: { type: "string", default: "first" },
    "status-port": { type: "string", default: "4380" },
    "strip-port": { type: "string", default: "4382" },
    /** Without it nothing leaves the hall. With it, nothing is sent before the hall is paired. */
    cloud: { type: "string", default: "" },
    "allow-http": { type: "boolean", default: false },
  },
});
if (o.children !== "first" && o.children !== "full" && o.children !== "none") throw new Error("--children is first, full or none");
const { version } = JSON.parse(fs.readFileSync(new URL("../package.json", import.meta.url), "utf8")) as { version: string };
const hall = new Listening({ data: o.data, children: o.children, version, password: process.env["JUDOSHIAI_PASSWORD"], cloud: o.cloud, allowHttp: o["allow-http"], internet: ["1.1.1.1:443", "8.8.8.8:443"] });

const looks = new Looks(o.data);
const strip = new Strip((mat) => hall.screen(mat), looks, hall.dark.is);
hall.onChange = looks.onChange = () => strip.update();
const port = Number(o["strip-port"]);
const stripOk = await strip.listen(port).then(() => true, () => false);
if (!stripOk) hall.log.write("STRIP-1", 0, {}, "fault");

const guard = door(process.env["HALL_CODE"]);
const status = followStatusServer(hall, () => ({ port, ok: stripOk, addresses: myAddresses(), watching: strip.watching }), guard, looks);
await new Promise<void>((done, fail) => status.once("error", fail).listen(Number(o["status-port"]), guard.host, done));
const unwatch = watch();
// The last thing written here: a console window can hold a program that writes to it.
console.log(`Listening. Open http://localhost:${o["status-port"]} on this computer.`);

const stop = () => {
  unwatch();
  hall.close();
  strip.close();
  status.close();
  process.exit(0);
};
process.on("SIGINT", stop);
process.on("SIGTERM", stop);
// On Windows: the window was closed.
process.on("SIGHUP", stop);
