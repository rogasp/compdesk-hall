#!/bin/sh
# SPDX-License-Identifier: GPL-3.0-or-later
# Starts the file maker's image without rights and with little memory, asks it for a file and
# stops it: sh tools/try-file-image.sh IMAGE
set -eu
id=$(docker run -d --rm --read-only --tmpfs /tmp:size=64m --cap-drop ALL --security-opt no-new-privileges \
  --memory 192m -p 127.0.0.1::4385 "$1")
trap 'docker stop "$id" >/dev/null' EXIT
at=http://$(docker port "$id" 4385/tcp | head -1)
for _ in 1 2 3 4 5 6 7 8 9 10; do
  curl -fs "$at/health" >/dev/null 2>&1 && break
  sleep 1
done
node -e '
const list = {
  format: process.argv[2], kind: "whole",
  event: { name: "Vårcupen", date: "2027-03-20", place: "Åbyhallen", start: "09:00", mats: 3 },
  classes: [{ name: "U13", sex: "F", maxAge: 12, matchSeconds: 180, hold: { yuko: 5, wazaAri: 10, ippon: 20 }, limits: ["-32", "+32"] }],
  athletes: Array.from({ length: 200 }, (_, i) => ({ ref: `cd-${i}`, firstName: "Åsa", lastName: `Öberg ${i}`, club: "Klubb", country: "SE",
    birthYear: 2015, sex: "F", kyu: 5, class: { name: "U13", sex: "F", limit: i % 2 ? "-32" : "+32" } })),
};
fetch(process.argv[1] + "/file", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(list) })
  .then(async (r) => {
    const { file, byHand, error } = await r.json();
    const bytes = Buffer.from(file ?? "", "base64");
    if (r.status !== 200 || !bytes.subarray(0, 15).equals(Buffer.from("SQLite format 3")) || byHand.length !== 0) throw new Error(`${r.status} ${error}`);
    console.log(`made a file of ${bytes.length} bytes`);
  })
  .catch((e) => { console.error(e.message); process.exit(1); });
' "$at" "$(sed -n 's/.*FORMAT = "\([^"]*\)".*/\1/p' src/file/list.ts)"
docker logs "$id"
