// SPDX-License-Identifier: GPL-3.0-or-later
// Writes docs/faults.md from src/faults.ts: node tools/faults.mjs
import fs from "node:fs";
import { FAULTS } from "../src/faults.ts";
const rows = Object.entries(FAULTS).map(([code, [cause, remedy]]) => `| ${code} | ${cause} | ${remedy} |\n`);
fs.writeFileSync(
  new URL("../docs/faults.md", import.meta.url),
  `# Fault codes in listening mode\n\nThe status page, the check of the hall and the log use these codes. Made from \`src/faults.ts\` by\n\`node tools/faults.mjs\`; a test sees to it that they are the same.\n\n| Code | What is wrong | What to do |\n| --- | --- | --- |\n${rows.join("")}`,
);
