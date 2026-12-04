// The ratchet's pure comparison, shared by the CLI and the tests.
//
// Two levels, so a regression cannot hide behind an improvement elsewhere:
//   - every scope's total must not exceed its recorded total;
//   - when a scope records per-file ceilings, no file may exceed its own.
// A scope with an empty `files` map is enforced on its total only (the JSDoc
// surfaces are large; a per-file ledger there would be noise, and their totals
// are how the debt is measured).
//
// Scopes that a budget has never recorded are new debt the budget never
// approved: they fail until `--update` (or `--rebaseline`) records them.

export const DEFAULT_TOTAL_ONLY_SCOPES = ["desk-jsdoc", "server-jsdoc", "suppressions"];

/**
 * @param {{ scopes: Record<string, { total: number, files: Record<string, number> }> }} report
 * @param {{ scopes?: Record<string, { total: number, files?: Record<string, number> }> } | null} budget
 * @param {{ totalOnlyScopes?: Set<string> | string[], allowNewScopes?: boolean }} [options]
 * @returns {{ failures: string[], lowered: boolean, addedScopes: string[] }}
 */
export function compareAnyBudget(report, budget, options = {}) {
  const totalOnly = new Set(options.totalOnlyScopes || DEFAULT_TOTAL_ONLY_SCOPES);
  const failures = [];
  const addedScopes = [];
  const budgetScopes = budget?.scopes || {};
  const reportScopes = report.scopes || {};

  for (const name of Object.keys(budgetScopes)) {
    if (!reportScopes[name]) failures.push(`scope ${name} is in the budget but no longer measured`);
  }

  let lowered = false;
  for (const [name, scope] of Object.entries(reportScopes)) {
    const recorded = budgetScopes[name];
    if (!recorded) {
      addedScopes.push(name);
      if (!options.allowNewScopes) failures.push(`scope ${name} is measured but absent from the budget; run with --update to record it`);
      continue;
    }
    const ceiling = Number(recorded.total);
    if (scope.total > ceiling) failures.push(`${name}: ${ceiling} -> ${scope.total} (+${scope.total - ceiling})`);
    if (scope.total < ceiling) lowered = true;
    if (totalOnly.has(name)) continue;
    const fileCeilings = recorded.files || {};
    for (const [path, count] of Object.entries(scope.files || {})) {
      const fileCeiling = fileCeilings[path];
      if (fileCeiling === undefined) {
        failures.push(`${name}: new explicit any in ${path} (${count}); give the value a real type or narrow it with unknown`);
      } else if (count > Number(fileCeiling)) {
        failures.push(`${name}: ${path} ${fileCeiling} -> ${count} (+${count - Number(fileCeiling)})`);
      }
    }
  }

  return { failures, lowered, addedScopes };
}

/** The budget object `--update` / `--rebaseline` write. */
export function budgetFromReport(report, note, totalOnlyScopes = DEFAULT_TOTAL_ONLY_SCOPES) {
  const totalOnly = new Set(totalOnlyScopes);
  return {
    note,
    scopes: Object.fromEntries(Object.entries(report.scopes).map(([name, scope]) => [name, {
      total: scope.total,
      files: totalOnly.has(name)
        ? {}
        : Object.fromEntries(Object.entries(scope.files).sort(([a], [b]) => a.localeCompare(b))),
    }])),
  };
}
