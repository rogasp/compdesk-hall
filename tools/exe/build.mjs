// SPDX-License-Identifier: GPL-3.0-or-later
// Builds the hall program as one file, for Windows or for this kind of computer.
//   node tools/exe/build.mjs --platform win-x64|linux-x64 --cloud https://… [--allow-http] [--out dist]
// Node's own way ("single executable applications"): Node, with our files added to it. The adding is
// done by postject, the tool Node's documentation names (MIT); it is only used here, never shipped.
import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { parseArgs } from "node:util";

const POSTJECT = "postject@1.0.0-alpha.6";
const FUSE = "NODE_SEA_FUSE_fce680ab2cc467b6e072b8b5df1996b2";
const { values: o } = parseArgs({ options: { platform: { type: "string", default: "win-x64" }, cloud: { type: "string" }, "allow-http": { type: "boolean", default: false }, out: { type: "string", default: "dist" } } });
if (!["win-x64", "linux-x64"].includes(o.platform)) throw new Error("--platform is win-x64 or linux-x64");
const root = path.resolve(import.meta.dirname, "../..");
const out = path.resolve(root, o.out);
const work = path.join(out, "work");
fs.mkdirSync(work, { recursive: true });

// Node for that platform, the same version as the one running this: the added part must match it.
const win = o.platform === "win-x64";
const url = `https://nodejs.org/dist/${process.version}`;
const name = win ? "win-x64/node.exe" : `node-${process.version}-linux-x64.tar.xz`;
const get = async (file) => {
  const kept = path.join(work, `${process.version}-${path.basename(file)}`);
  if (!fs.existsSync(kept)) {
    const res = await fetch(`${url}/${file}`);
    if (!res.ok) throw new Error(`${file}: ${res.status}`);
    fs.writeFileSync(kept, Buffer.from(await res.arrayBuffer()));
  }
  return kept;
};
const node = await get(name);
const sums = fs.readFileSync(await get("SHASUMS256.txt"), "utf8").split("\n");
const sum = createHash("sha256").update(fs.readFileSync(node)).digest("hex");
if (!sums.includes(`${sum}  ${name}`)) throw new Error(`${name}: wrong checksum`);

// Our files, as they are in the repository.
const FILES = /^(LICENSE|README(\.\w+)?\.md|package\.json|docs\/|src\/|vendor\/|tools\/exe\/)/;
const tracked = execFileSync("git", ["ls-files", "--cached", "--others", "--exclude-standard"], { cwd: root, encoding: "utf8" }).split("\n").filter((f) => FILES.test(f) && fs.existsSync(path.join(root, f)));
const files = Object.fromEntries(tracked.sort().map((f) => [f, fs.readFileSync(path.join(root, f)).toString("base64")]));
const args = [...(o.cloud === undefined ? [] : ["--cloud", o.cloud]), ...(o["allow-http"] ? ["--allow-http"] : [])];
fs.writeFileSync(path.join(work, "app.json"), JSON.stringify({ files, args }));
const blob = path.join(work, "blob");
fs.writeFileSync(path.join(work, "sea.json"), JSON.stringify({ main: path.join(root, "tools/exe/main.cjs"), output: blob, disableExperimentalSEAWarning: true, assets: { "app.json": path.join(work, "app.json") } }));
execFileSync(process.execPath, ["--experimental-sea-config", path.join(work, "sea.json")], { stdio: "inherit" });

const target = path.join(out, win ? "CompDesk Hall.exe" : "compdesk-hall");
if (win) fs.writeFileSync(target, unsigned(fs.readFileSync(node)));
else fs.writeFileSync(target, execFileSync("tar", ["-xJOf", node, `node-${process.version}-linux-x64/bin/node`], { maxBuffer: 1 << 28 }));
fs.chmodSync(target, 0o755);
execFileSync("npx", ["--yes", POSTJECT, target, "NODE_SEA_BLOB", blob, "--sentinel-fuse", FUSE], { stdio: "inherit" });
const bytes = fs.readFileSync(target);
console.log(`${target}\n${String(tracked.length)} files, ${(bytes.length / 1e6).toFixed(0)} MB, sha256 ${createHash("sha256").update(bytes).digest("hex")}`);

/** Node's signature is no longer true once files are added. A broken one looks worse than none. */
function unsigned(exe) {
  const pe = exe.readUInt32LE(0x3c);
  if (exe.toString("latin1", pe, pe + 4) !== "PE\0\0" || exe.readUInt16LE(pe + 24) !== 0x20b) throw new Error("not a 64-bit Windows program");
  const entry = pe + 24 + 112 + 4 * 8;
  const [at, size] = [exe.readUInt32LE(entry), exe.readUInt32LE(entry + 4)];
  if (at === 0) return exe;
  if (at + size !== exe.length) throw new Error("the signature is not last in the file");
  exe.writeBigUInt64LE(0n, entry);
  return exe.subarray(0, at);
}
