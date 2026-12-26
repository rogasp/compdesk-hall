// SPDX-License-Identifier: GPL-3.0-or-later
/** Plays the traffic of an error report again, without any network: npm run replay -- <report.json> */
import fs from "node:fs";
import { pathToFileURL } from "node:url";
import { FAULTS } from "./faults.ts";
import { Follow, type Out } from "./follow.ts";
import { REPORT_FORMAT, type Report } from "./report.ts";

export function replay(r: Report): { trail: Out[]; same: boolean; firstDifference: number } {
  const follow = new Follow(r.children, structuredClone(r.snapshot));
  const trail = r.inputs.flatMap((x) => follow.take(x));
  const text = (o: Out | undefined) => JSON.stringify(o);
  let i = 0;
  while (i < Math.max(trail.length, r.trail.length) && text(trail[i]) === text(r.trail[i])) i++;
  const same = i === trail.length && i === r.trail.length;
  return { trail, same, firstDifference: same ? -1 : i };
}

if (process.argv[1] !== undefined && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const file = process.argv[2];
  if (file === undefined) throw new Error("usage: npm run replay -- <report.json>");
  const r = JSON.parse(fs.readFileSync(file, "utf8")) as Report;
  if (r.format !== REPORT_FORMAT) throw new Error(`not a report this version can read: ${String(r.format)}`);
  console.log(`Report made ${r.made} by version ${r.program.version} on ${r.program.system}; ${String(r.inputs.length)} pieces of traffic`);
  const { trail, same, firstDifference } = replay(r);
  for (const o of trail)
    console.log(`${new Date(o.t).toISOString().slice(11, 23)} ${o.k === "strip" ? `mat ${String(o.mat)}  ${o.view}` : `${o.k.toUpperCase()} ${o.code}${o.mat > 0 ? ` mat ${String(o.mat)}` : ""}: ${FAULTS[o.code][0]}`}`);
  console.log(same ? "The same as in the hall." : `NOT the same as in the hall, from line ${String(firstDifference + 1)}: ${JSON.stringify(r.trail[firstDifference])}`);
  process.exitCode = same ? 0 : 1;
}
