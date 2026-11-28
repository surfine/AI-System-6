// Ratchet: each gated desk-islands window may keep only allowlisted
// source-reading pins (loader / manifest / static-specimen). Any other pin
// against packages/desk-islands/src/windows/<dir> is lane-1 debt and fails
// the gate. See tooling/lane1-budget.json and
// internal/plans/P4-REMAINING-CURSOR-HANDOFF.md §2a / §3.
//
// Usage:
//   node tooling/verify-lane1.mjs
//   node tooling/verify-lane1.mjs --window control-strip
//   npm run verify:lane1

import { readFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { measureLane1Pins } from "./lane1-census.mjs";

const root = fileURLToPath(new URL("..", import.meta.url));
const budgetPath = join(root, "tooling", "lane1-budget.json");

function loadBudget() {
  return JSON.parse(readFileSync(budgetPath, "utf8"));
}

function matchingAllowlist(budget, pin) {
  return (budget.allowlist || []).find((entry) => (
    entry.window === pin.window
    && entry.file === pin.file
    && Number(entry.line) === Number(pin.line)
    && (entry.message == null || entry.message === pin.message)
  ));
}

export function main() {
  const onlyWindow = (() => {
    const idx = process.argv.indexOf("--window");
    return idx >= 0 ? process.argv[idx + 1] : null;
  })();

  const budget = loadBudget();
  const allowedKinds = new Set(budget.allowedKinds || ["loader", "manifest", "static-specimen"]);
  const gated = new Set(
    (budget.gatedWindows || []).filter((name) => !onlyWindow || name === onlyWindow),
  );

  for (const entry of budget.allowlist || []) {
    if (!allowedKinds.has(entry.kind)) {
      console.error(
        `NO  allowlist entry ${entry.file}:${entry.line} has kind "${entry.kind}"; `
        + `only ${[...allowedKinds].join(" / ")} are permitted`,
      );
      process.exit(1);
    }
  }

  const report = measureLane1Pins(root);
  const byWindow = new Map();
  for (const pin of report.pins) {
    if (onlyWindow && pin.window !== onlyWindow) continue;
    if (!byWindow.has(pin.window)) byWindow.set(pin.window, []);
    byWindow.get(pin.window).push(pin);
  }

  const windows = [...byWindow.keys()].sort((a, b) => a.localeCompare(b));
  const gatedList = [...gated].sort((a, b) => a.localeCompare(b));

  console.log(`verify-lane1: ${report.pins.length} pins measured; gating ${gatedList.length} window(s)`);

  let failed = 0;
  const seenAllow = new Set();

  for (const win of windows) {
    const pins = byWindow.get(win) || [];
    const allowed = [];
    const debt = [];
    for (const pin of pins) {
      const entry = matchingAllowlist(budget, pin);
      if (entry) {
        allowed.push({ pin, entry });
        seenAllow.add(`${entry.window}|${entry.file}|${entry.line}|${entry.message ?? ""}`);
      } else {
        debt.push(pin);
      }
    }
    const isGated = gated.has(win);
    // A gated window may carry recorded debt the census only learned to see
    // later (debtCeiling); it may fall, never rise. Done is still 0.
    const ceiling = Number(budget.debtCeiling?.[win] || 0);
    const status = !isGated
      ? "ungated"
      : debt.length <= ceiling
        ? (debt.length ? "CEILING" : "OK")
        : "NO";
    console.log(
      `  ${status.padEnd(7)} ${win}: total=${pins.length} allowlisted=${allowed.length} debt=${debt.length}`,
    );
    if (isGated && debt.length > ceiling) {
      failed += 1;
      for (const pin of debt.slice(0, 12)) {
        const msg = pin.message ? ` — ${pin.message}` : "";
        console.error(`         debt ${pin.file}:${pin.line} (${pin.kind})${msg}`);
      }
      if (debt.length > 12) console.error(`         … +${debt.length - 12} more`);
    }
  }

  for (const win of gatedList) {
    if (!byWindow.has(win)) {
      console.log(`  OK      ${win}: total=0 allowlisted=0 debt=0`);
    }
  }

  for (const entry of budget.allowlist || []) {
    if (onlyWindow && entry.window !== onlyWindow) continue;
    const key = `${entry.window}|${entry.file}|${entry.line}|${entry.message ?? ""}`;
    if (!seenAllow.has(key)) {
      console.error(
        `NO  allowlist entry not matched by any pin: ${entry.window} ${entry.file}:${entry.line} (${entry.kind})`,
      );
      failed += 1;
    }
  }

  if (failed) {
    console.error(
      `NO  verify:lane1 failed for ${failed} window(s)/allowlist row(s). `
      + `Convert behaviour pins to VM/browser assertions (with mutations), `
      + `or allowlist only loader / manifest / static-specimen.`,
    );
    process.exit(1);
  }

  console.log("OK  verify:lane1");
}

if (import.meta.url === pathToFileURL(process.argv[1]).href) {
  main();
}
