// Ratchet: explicit `any` may only fall.
//
// Same shape as the repo's other budget ratchets (tooling/verify-inner-html-census.mjs,
// tooling/verify-css.mjs): a small committed JSON file holds the ceiling, this
// script re-measures with tooling/explicit-any-census.mjs and fails when the
// ceiling rose. The comparison itself lives in tooling/lib/explicit-any-budget.mjs
// so the tests can exercise it without a repository.
//
// `--update` lowers the ceiling to the measured counts. It refuses to raise one:
// converting `any` to a real type is the only way the budget moves up.
//
// `--rebaseline` is the one exception, and only for a change of the measurement
// itself (a new scope, or a wider pattern that finds forms the old census could
// not see). It says REBASELINE on every scope it rewrites; the commit that runs
// it must explain the metric change, because the old and new totals are not
// comparable.
//
// Usage:
//   node tooling/verify-explicit-any-budget.mjs               # measure + compare
//   node tooling/verify-explicit-any-budget.mjs --update      # lower to measured
//   node tooling/verify-explicit-any-budget.mjs --rebaseline  # rewrite after a metric change

import { readFileSync, writeFileSync } from "node:fs";
import { baselinePath, measureExplicitAny } from "./explicit-any-census.mjs";
import { budgetFromReport, compareAnyBudget, DEFAULT_TOTAL_ONLY_SCOPES } from "./lib/explicit-any-budget.mjs";

const update = process.argv.includes("--update");
const rebaseline = process.argv.includes("--rebaseline");
const report = measureExplicitAny();

let budget;
try {
  budget = JSON.parse(readFileSync(baselinePath, "utf8"));
} catch (error) {
  if (!update && !rebaseline) {
    console.error(`NO  cannot read ${baselinePath}: ${error.message}. Run with --update to record the first baseline.`);
    process.exit(1);
  }
  budget = { note: "Explicit `any` ceilings, per scope. Only falls; see tooling/verify-explicit-any-budget.mjs.", scopes: {} };
}

const { failures, lowered, addedScopes } = compareAnyBudget(report, budget, {
  allowNewScopes: update || rebaseline,
});

const summary = () => Object.keys(report.scopes)
  .map((name) => `${name} ${report.scopes[name].total}`)
  .join(", ");

if (rebaseline) {
  const before = budget.scopes || {};
  const next = budgetFromReport(report, budget.note, DEFAULT_TOTAL_ONLY_SCOPES);
  writeFileSync(baselinePath, JSON.stringify(next, null, 2) + "\n");
  for (const name of Object.keys(report.scopes)) {
    const old = before[name]?.total;
    const now = report.scopes[name].total;
    console.log(`REBASELINE  ${name}: ${old === undefined ? "(new scope)" : old} -> ${now}`);
  }
  if (addedScopes.length) console.log(`REBASELINE  added scopes: ${addedScopes.join(", ")}`);
  console.log(`REBASELINE  recorded ${summary()} (total ${report.total}); explain the metric change in the commit message`);
  process.exit(0);
}

if (failures.length) {
  console.error("NO  explicit `any` rose. A value without a type is unknown until it is narrowed:");
  for (const failure of failures) console.error(`    - ${failure}`);
  console.error("    Use a real type, import the model's type, or `unknown` plus a guard. Do not widen to any.");
  process.exit(1);
}

if (update) {
  const next = budgetFromReport(report, budget.note, DEFAULT_TOTAL_ONLY_SCOPES);
  writeFileSync(baselinePath, JSON.stringify(next, null, 2) + "\n");
  console.log(`OK  budget recorded: ${summary()} (total ${report.total})`);
  process.exit(0);
}

if (lowered) {
  console.log(`OK  explicit any held at the ceiling (it can fall: run with --update to lower ${
    Object.keys(report.scopes)
      .map((name) => `${name} ${budget.scopes[name]?.total} -> ${report.scopes[name].total}`)
      .join(", ")
  })`);
} else {
  console.log(`OK  explicit any held at the ceiling: ${summary()} (total ${report.total})`);
}
