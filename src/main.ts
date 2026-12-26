// SPDX-License-Identifier: GPL-3.0-or-later
/** Starts the hall program. See README.md. */
import { hostname } from "node:os";
import { parseArgs } from "node:util";
import { Cloud, cloudAddress, CloudError, pair } from "./cloud.ts";
import { door } from "./door.ts";
import { Hall } from "./hall.ts";
import { statusOf, statusServer } from "./status.ts";
import { Store } from "./store.ts";
import { Timers } from "./timers.ts";

const { values: o } = parseArgs({
  options: {
    cloud: { type: "string", default: "https://compdesk.app" },
    data: { type: "string", default: "data" },
    code: { type: "string" },
    "status-port": { type: "string", default: "4380" },
    "allow-http": { type: "boolean", default: false },
  },
});
const log = (text: string) => console.log(`${new Date().toISOString()} ${text}`);
const address = cloudAddress(o.cloud, o["allow-http"]);
const store = new Store(o.data);
const hall = new Hall(store);
const timers: Timers = new Timers(hall, log, () => void cloud.round());
const cloud: Cloud = new Cloud(store, hall, log, (mats) => mats.forEach((m) => timers.push(m)));

const onPair = async (code: string) => {
  try {
    await pair(store, address, code, `Hall program (${hostname()})`.slice(0, 80));
  } catch (e) {
    throw e instanceof CloudError && e.status === 401 ? new Error("The code is wrong or too old. Ask for a new one.", { cause: e }) : e;
  }
  log("paired");
  void cloud.round();
};
if (o.code !== undefined && store.pairing === null) await onPair(o.code);

const guard = door(process.env["HALL_CODE"]);
const status = statusServer(() => statusOf(hall, timers, cloud), onPair, guard);
await new Promise<void>((done, fail) => status.once("error", fail).listen(Number(o["status-port"]), guard.host, done));
await timers.listen();
cloud.start();
log(`hall program started; open http://localhost:${o["status-port"]}`);

const stop = () => {
  cloud.stop();
  timers.close();
  status.close();
  process.exit(0);
};
process.on("SIGINT", stop);
process.on("SIGTERM", stop);
