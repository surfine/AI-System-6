#!/usr/bin/env bash
# Re-runs the M1 conversion from the classic sources at the merge base, so a
# fix to the codemod is applied to every file the same way.
#   TS5=<dir>/node_modules/typescript tooling/desk-ts/run-m1.sh <base-ref>
# Hand edits on top of the generated files live in tooling/desk-ts/m1-hand.patch.
set -euo pipefail
cd "$(git rev-parse --show-toplevel)"
base="${1:-main}"
: "${TS5:?set TS5 to a TypeScript 5 install (the codefixes need its JS API)}"
list=$(mktemp)
git show "$base:tooling/runtime-manifest.mjs" > tooling/runtime-manifest.mjs
# every classic desk file at the base: restore it, drop any .ts made from it
git ls-tree -r --name-only "$base" -- apps/desktop/app/core apps/desktop/app/features apps/desktop/app/shared apps/desktop/app/dev apps/desktop/app/data apps/desktop/app.js \
  | grep '\.js$' > "$list"
while read -r f; do git show "$base:$f" > "$f"; rm -f "${f%.js}.ts"; done < "$list"
node tooling/desk-ts/codemod-modules.mjs > tooling/desk-ts/codemod-report.json
node tooling/desk-ts/list-converted.mjs > "$list"
tr '\n' '\0' < "$list" | xargs -0 node tooling/desk-ts/jsdoc-to-ts.cjs --write
sed 's/\.js$/.ts/' "$list" | tr '\n' '\0' | xargs -0 node tooling/desk-ts/fix-type-exports.cjs > /dev/null
while read -r f; do rm "$f"; done < "$list"
node tooling/desk-ts/manifest-to-ts.mjs
if [ -s tooling/desk-ts/m1-hand.patch ]; then git apply tooling/desk-ts/m1-hand.patch; fi
echo "converted $(wc -l < "$list") files"
