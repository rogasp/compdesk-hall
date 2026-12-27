// SPDX-License-Identifier: GPL-3.0-or-later
/** Starts the file maker (docs/file.md): HOST (127.0.0.1) and PORT (4385). */
import { fileServer } from "./file/server.ts";

const log = (text: string) => console.log(`${new Date().toISOString()} ${text}`);
const host = process.env["HOST"] ?? "127.0.0.1";
const port = Number(process.env["PORT"] ?? 4385);
const server = fileServer(log);
server.listen(port, host, () => log(`file maker on ${host}:${port}`));
for (const s of ["SIGINT", "SIGTERM"] as const) process.on(s, () => server.close(() => process.exit(0)));
