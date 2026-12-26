#!/bin/sh
# Copies the open CompDesk packages this program uses, as source, from a checkout of compdesk.
# Usage: tools/vendor.sh [path to compdesk]
set -eu
cd "$(dirname "$0")/.."
FROM=${1:-../compdesk}
test -z "$(git -C "$FROM" status --porcelain -- open/packages)" || { echo "open/packages has uncommitted changes"; exit 1; }
rm -rf vendor/compdesk
for p in kernel rules mat-package sport-judo; do
  mkdir -p "vendor/compdesk/$p"
  cp -R "$FROM/open/packages/$p/src" "vendor/compdesk/$p/src"
  find "vendor/compdesk/$p" \( -name '*.test.ts' -o -name '*.test-data.ts' -o -name scenarios \) -exec rm -rf {} +
done
cp /usr/share/common-licenses/MPL-2.0 vendor/compdesk/LICENSE
cat > vendor/compdesk/README.md <<T
# CompDesk's open packages

Unchanged source of @compdesk/kernel, rules, mat-package and sport-judo, without their tests.
Licence: MPL-2.0 (LICENSE in this folder). It is not under this repository's own licence.

Copied by tools/vendor.sh from compdesk commit $(git -C "$FROM" rev-parse HEAD). Do not edit here.
T
