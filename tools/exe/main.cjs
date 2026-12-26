// SPDX-License-Identifier: GPL-3.0-or-later
// The only code inside the one-file program itself. It puts the program's source (this repository)
// in the user's own folder and starts it from there: what runs is what the licence promises to show.
"use strict";
const { getAsset } = require("node:sea");
const { createRequire } = require("node:module");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");

const base = process.env.LOCALAPPDATA || path.join(os.homedir(), ".local", "share");
const home = path.join(base, "CompDesk Hall");
const program = path.join(home, "program");
const { files, args } = JSON.parse(getAsset("app.json", "utf8"));

// Every start: what is missing or changed is put back. Another version's leftovers go.
const wanted = new Set(Object.keys(files));
const old = fs.existsSync(program) ? fs.readdirSync(program, { recursive: true, withFileTypes: true }) : [];
for (const f of old) {
  const at = path.join(f.parentPath, f.name);
  if (f.isFile() && !wanted.has(path.relative(program, at).split(path.sep).join("/"))) fs.rmSync(at);
}
for (const [name, content] of Object.entries(files)) {
  const at = path.join(program, name);
  const bytes = Buffer.from(content, "base64");
  if (fs.existsSync(at) && fs.readFileSync(at).equals(bytes)) continue;
  fs.mkdirSync(path.dirname(at), { recursive: true, mode: 0o700 });
  fs.writeFileSync(at, bytes);
}
const boot = path.join(program, "tools/exe/boot.cjs");
// process.argv[1] is the program itself in a one-file program: the options after it are the user's.
process.argv = [process.execPath, boot, "--data", path.join(home, "data"), ...args, ...process.argv.slice(2)];
createRequire(boot)(boot);
