#!/bin/sh
# Copies the flags this program shows, unchanged, from the npm package flag-icons (MIT).
# Usage: tools/flags.sh [path to the package]
set -eu
cd "$(dirname "$0")/.."
FROM=${1:?the folder of the package flag-icons}
rm -rf vendor/flags
mkdir -p vendor/flags
for c in $(sed -n 's/^  "\(AF:.*\)";$/\1/p' src/file/countries.ts | tr ' ' '\n' | cut -d: -f1 | tr 'A-Z' 'a-z') gb-eng gb-sct gb-wls gb-nir; do
  cp "$FROM/flags/4x3/$c.svg" vendor/flags/
done
cp "$FROM/LICENSE" vendor/flags/LICENSE
VERSION=$(sed -n 's/.*"version": *"\([^"]*\)".*/\1/p' "$FROM/package.json" | head -1)
cat > vendor/flags/README.md <<T
# Flags

Unchanged pictures from flag-icons $VERSION (https://github.com/lipis/flag-icons), in the shape 4:3.
Licence: MIT (LICENSE in this folder). Copied by tools/flags.sh. Do not edit here.
T
