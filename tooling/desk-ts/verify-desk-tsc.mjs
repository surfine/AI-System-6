// The desk's type check (DESK-TS-PREACT-MIGRATION-2026-12-02, M1 -> M3).
// `tsc -p apps/desktop` over the converted TypeScript reports errors that
// checkJs never did (JavaScript parameters are optional, object literals are
// open, some files were never opted in). They are held per file in
// tooling/desk-ts/tsc-ledger.json: a file's count may only fall, a file not in
// the ledger must have none, and a file at 0 stays at 0. M3 drives every
// count to 0 and then this becomes a plain `tsc` gate.
//   node tooling/desk-ts/verify-desk-tsc.mjs           # check
//   node tooling/desk-ts/verify-desk-tsc.mjs --update  # record falls only
import { spawnSync } from "node:child_process";
import { readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

const root = fileURLToPath(new URL("../..", import.meta.url));
const ledgerPath = join(root, "tooling/desk-ts/tsc-ledger.json");
const tsc = spawnSync(process.execPath, [join(root, "node_modules/typescript/bin/tsc"), "-p", "apps/desktop/tsconfig.json"], { cwd: root, encoding: "utf8", maxBuffer: 64 * 1024 * 1024 });
const counts = {};
for (const line of `${tsc.stdout}${tsc.stderr}`.split("\n")) {
  const m = /^(apps\/desktop\/[^(]+)\(\d+,\d+\): error TS\d+/.exec(line) || /^([^(\s]+)\(\d+,\d+\): error TS\d+/.exec(line);
  if (!m) continue;
  const file = m[1].startsWith("apps/") ? m[1] : `apps/desktop/${m[1]}`;
  counts[file] = (counts[file] || 0) + 1;
}
const total = Object.values(counts).reduce((a, b) => a + b, 0);
if (tsc.status !== 0 && total === 0) {
  console.error(tsc.stdout || tsc.stderr);
  console.error("NO  tsc failed without per-file errors (configuration?)");
  process.exit(1);
}
let ledger = { total: 0, files: {} };
try { ledger = JSON.parse(readFileSync(ledgerPath, "utf8")); } catch {}
const rises = Object.entries(counts).filter(([file, n]) => n > (ledger.files[file] || 0)).map(([file, n]) => `${file}: ${ledger.files[file] || 0} -> ${n}`);
if (process.argv.includes("--update")) {
  if (rises.length && Object.keys(ledger.files).length) {
    console.error(`NO  the ledger only records falls:\n  ${rises.join("\n  ")}`);
    process.exit(1);
  }
  writeFileSync(ledgerPath, `${JSON.stringify({ note: "Desk tsc errors per file; only falls (tooling/desk-ts/verify-desk-tsc.mjs).", total, files: Object.fromEntries(Object.entries(counts).sort()) }, null, 1)}\n`);
  console.log(`OK  desk tsc ledger recorded: ${total} errors in ${Object.keys(counts).length} files`);
  process.exit(0);
}
if (rises.length) {
  console.error(`NO  desk type errors rose:\n  ${rises.join("\n  ")}\nFix the types (or run --update after a fall).`);
  process.exit(1);
}
console.log(`OK  desk tsc held: ${total} errors (ledger ${ledger.total}); no file rose`);
