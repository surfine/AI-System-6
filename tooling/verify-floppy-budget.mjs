import { readSource, sourceExists } from "./lib/desk-source.mjs";
import { existsSync, mkdirSync, readFileSync, statSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { appRuntimePaths, coreFiles, floppyBudgetBytes, lazyStartupExclusions } from "./runtime-manifest.mjs";
import { lazyStyleBundles } from "./style-manifest.mjs";
import { checkStamp } from "./lib/check-stamp.mjs";
import { resolveProjectPath } from "./lib/paths.mjs";
import * as shellHtml from "../apps/server/server/lib/shell-html.ts";

const { shipShellHtml } = shellHtml;

const root = dirname(dirname(fileURLToPath(import.meta.url)));

let total = 0;
const rows = [];
const failures = [];

for (const path of coreFiles) {
  const absolutePath = resolveProjectPath(path);
  if (!sourceExists(absolutePath)) {
    failures.push(`${path} is missing`);
    continue;
  }
  // The shell page is measured as it ships (apps/server/server/lib/shell-html.ts),
  // not as it is written: the indentation and comments never reach a browser.
  const bytes = path === "index.html"
    ? Buffer.byteLength(shipShellHtml(readSource(absolutePath, "utf8")))
    : statSync(absolutePath).size;
  total += bytes;
  rows.push({ path, bytes });
}

// app.bundle.js is the entry of the Vite build; the boot downloads the
// chunks it imports too (the build lists them in chunks/boot-assets.js), and
// every one of their bytes is boot cost.
{
  const assetsPath = resolveProjectPath("chunks/boot-assets.js");
  if (!existsSync(assetsPath)) failures.push("chunks/boot-assets.js is missing (run npm run build:app)");
  else {
    const sandbox = {};
    new Function("self", readFileSync(assetsPath, "utf8"))(sandbox);
    for (const file of sandbox.AISystem6BootChunks?.boot || []) {
      const bytes = statSync(resolveProjectPath(file)).size;
      total += bytes;
      rows.push({ path: file, bytes });
    }
  }
}

const indexSource = readSource(join(root, "apps/desktop/index.html"), "utf8");
lazyStartupExclusions.forEach((src) => {
  if (indexSource.includes(src)) failures.push(`${src} must be lazy-loaded, not loaded by index.html`);
});

rows.forEach(({ path, bytes }) => {
  console.log(`${path.padEnd(24)} ${String(bytes).padStart(9)} bytes`);
});
console.log("top app modules");
appRuntimePaths
  .map((path) => ({ path, bytes: Buffer.byteLength(readSource(resolveProjectPath(path), "utf8")) }))
  .sort((a, b) => b.bytes - a.bytes)
  .slice(0, 10)
  .forEach(({ path, bytes }) => {
    console.log(`${path.padEnd(36)} ${String(bytes).padStart(9)} bytes`);
  });
// Reported, not counted: a lazy stylesheet is downloaded by the window that
// needs it, so it does not belong in the boot budget. It stays on screen here
// so the size can never quietly grow out of sight.
lazyStyleBundles.forEach(({ output }) => {
  const absolutePath = resolveProjectPath(output);
  if (!sourceExists(absolutePath)) {
    failures.push(`${output} is missing`);
    return;
  }
  console.log(`${`${output} (lazy)`.padEnd(24)} ${String(statSync(absolutePath).size).padStart(9)} bytes`);
});
console.log(`${"core total".padEnd(24)} ${String(total).padStart(9)} bytes`);
console.log(`${"floppy budget".padEnd(24)} ${String(floppyBudgetBytes).padStart(9)} bytes`);

const remaining = floppyBudgetBytes - total;
// The room the gate insists on keeping free. It was 512 bytes while the total
// sat a few hundred bytes under the budget, which made every boot-path change
// start by finding bytes. Owner ruling 2026-11-16: 8 KiB, so ordinary work does
// not touch the ceiling, and falling under it is the signal to schedule a
// clean-up rather than to squeeze one more feature in.
const reserveBytes = 8192;
if (remaining < 0) {
  failures.push(`System Floppy Budget exceeded by ${Math.abs(remaining)} bytes.`);
} else {
  console.log(`${"remaining".padEnd(24)} ${String(remaining).padStart(9)} bytes`);
  console.log(`${"reserve floor".padEnd(24)} ${String(reserveBytes).padStart(9)} bytes`);
  if (remaining < reserveBytes) failures.push(`System Floppy Budget reserve is below ${reserveBytes} bytes.`);
}

if (failures.length) {
  failures.forEach((failure) => console.error(`NO  ${failure}`));
  process.exit(1);
}

// The measured payload is a fact the gate already owns. Publishing it here
// means the website and the README quote a number that was checked, instead
// of two hand-copied constants that drift apart between releases.
const receiptDir = join(root, "site", "data");
const receiptPath = join(receiptDir, "floppy-budget.json");
mkdirSync(receiptDir, { recursive: true });
let previousReceipt = null;
try {
  previousReceipt = JSON.parse(readSource(receiptPath, "utf8"));
} catch {}
const receiptFacts = {
  bytes: total,
  budgetBytes: floppyBudgetBytes,
  twoFloppyBytes: 2 * 1_474_560,
  gate: "npm run verify:floppy",
};
const factsUnchanged = previousReceipt
  && Object.entries(receiptFacts).every(([key, value]) => previousReceipt[key] === value);
const receipt = {
  measuredAt: factsUnchanged && previousReceipt.measuredAt
    ? previousReceipt.measuredAt
    : new Date().toISOString(),
  ...receiptFacts,
};
const serializedReceipt = `${JSON.stringify(receipt, null, 2)}\n`;
if (!sourceExists(receiptPath) || readSource(receiptPath, "utf8") !== serializedReceipt) {
  writeFileSync(receiptPath, serializedReceipt);
}

console.log(checkStamp());
console.log("OK  System Floppy Budget");
