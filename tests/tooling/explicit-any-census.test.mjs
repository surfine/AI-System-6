// The explicit-`any` census and ratchet, tested the way the gate fails.
//
// The unit cases pin the parser: every JSDoc type form the old `{any}` pattern
// could not see must be charged, and prose must not. The end-to-end case is the
// canary the plan asks for: a temporary repository where one file gains an
// `any`, run against a ceiling of zero, and the ratchet must exit 1.

import test from "node:test";
import assert from "node:assert/strict";
import { cpSync, mkdirSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { spawnSync } from "node:child_process";
import { countJsdocAny, measureExplicitAny } from "../../tooling/explicit-any-census.mjs";
import { compareAnyBudget } from "../../tooling/lib/explicit-any-budget.mjs";

const root = join(dirname(fileURLToPath(import.meta.url)), "..", "..");

test("a bare {any} is charged", () => {
  assert.equal(countJsdocAny("/** @type {any} */\nlet value;"), 1);
});

test("Array<any>, any[] and Record<string, any> are charged", () => {
  assert.equal(countJsdocAny("/** @param {Array<any>} list */\nfunction f(list) {}"), 1);
  assert.equal(countJsdocAny("/** @param {any[]} list */\nfunction f(list) {}"), 1);
  assert.equal(countJsdocAny("/** @type {Record<string, any>} */\nlet map;"), 1);
});

test("an object type charges each any inside it", () => {
  assert.equal(countJsdocAny("/** @type {{ a: any, b: string }} */\nlet value;"), 1);
  assert.equal(countJsdocAny("/** @param {{ list: any[], meta: { x: any } }} payload */\nfunction f(payload) {}"), 2);
});

test("two tags on one line charge twice", () => {
  assert.equal(countJsdocAny("/** @param {any} a @param {any} b */\nfunction f(a, b) {}"), 2);
});

test("prose and brace-less tags are not charged", () => {
  assert.equal(countJsdocAny("// any value is fine here\nlet value;"), 0);
  assert.equal(countJsdocAny("/** @template T\n * @param {T} value\n */\nfunction f(value) {}"), 0);
  assert.equal(countJsdocAny("/** Splits any list. */\nfunction f() {}"), 0);
});

test("the census measures a tree without the repository", (t) => {
  const tree = mkdtempSync(join(tmpdir(), "any-census-"));
  t.after(() => rmTree(tree));
  const desktop = join(tree, "apps", "desktop", "app");
  mkdirSync(desktop, { recursive: true });
  writeFileSync(join(desktop, "a.js"), "/** @type {any} */\nlet value;\n// any prose stays free\n");
  const server = join(tree, "apps", "server", "server");
  mkdirSync(server, { recursive: true });
  writeFileSync(join(server, "b.js"), "/** @param {any[]} rows */\nfunction f(rows) {}\n");
  writeFileSync(join(desktop, "c.js"), "/** @param {string} value */\nfunction g(value) {}\n// @ts-expect-error: fixture\n");
  // the desk's TypeScript: a typed any counts, prose and a .d.ts do not
  writeFileSync(join(desktop, "d.ts"), "export const rows: any[] = [];\n// any prose stays free\n");
  writeFileSync(join(desktop, "e.d.ts"), "declare const x: any;\n");

  const report = measureExplicitAny({ root: tree, packages: [] });
  assert.equal(report.scopes["desk-jsdoc"].total, 1);
  assert.equal(report.scopes["desk-ts"].total, 1);
  assert.equal(report.scopes["server-jsdoc"].total, 1);
  assert.equal(report.scopes.suppressions.total, 1);
  assert.equal(report.total, 4);
  rmTree(tree);
});

test("the ratchet fails on a rise and on an unrecorded scope", () => {
  const report = { scopes: { "desk-jsdoc": { total: 2, files: {} } } };
  const rising = compareAnyBudget(report, { scopes: { "desk-jsdoc": { total: 1, files: {} } } });
  assert.equal(rising.failures.length, 1);
  assert.match(rising.failures[0], /desk-jsdoc: 1 -> 2/);

  const added = compareAnyBudget(
    { scopes: { "desk-jsdoc": { total: 0, files: {} }, "server-jsdoc": { total: 3, files: {} } } },
    { scopes: { "desk-jsdoc": { total: 0, files: {} } } },
  );
  assert.equal(added.failures.length, 1);
  assert.match(added.failures[0], /absent from the budget/);

  const allowed = compareAnyBudget(
    { scopes: { "desk-jsdoc": { total: 0, files: {} }, "server-jsdoc": { total: 3, files: {} } } },
    { scopes: { "desk-jsdoc": { total: 0, files: {} } } },
    { allowNewScopes: true },
  );
  assert.equal(allowed.failures.length, 0);
  assert.deepEqual(allowed.addedScopes, ["server-jsdoc"]);
});

test("the ratchet passes at the ceiling and reports a fall", () => {
  const atCeiling = compareAnyBudget(
    { scopes: { "desk-jsdoc": { total: 5, files: {} }, "packages-ts": { total: 0, files: {} } } },
    { scopes: { "desk-jsdoc": { total: 5, files: {} }, "packages-ts": { total: 1, files: { "packages/x/src/a.ts": 1 } } } },
  );
  assert.equal(atCeiling.failures.length, 0);
  assert.equal(atCeiling.lowered, true);
});

test("canary: one new any in a temporary repository turns the gate red", (t) => {
  const tree = mkdtempSync(join(tmpdir(), "any-canary-"));
  t.after(() => rmTree(tree));
  for (const file of ["explicit-any-census.mjs", "verify-explicit-any-budget.mjs", "lib/explicit-any-budget.mjs"]) {
    mkdirSync(join(tree, "tooling", dirname(file)), { recursive: true });
    cpSync(join(root, "tooling", file), join(tree, "tooling", file));
  }
  const app = join(tree, "apps", "desktop", "app");
  mkdirSync(app, { recursive: true });
  writeFileSync(join(app, "a.js"), "let value;\n");
  writeFileSync(join(tree, "tooling", "explicit-any-budget.json"), JSON.stringify({
    note: "canary",
    scopes: {
      "desk-jsdoc": { total: 0, files: {} },
      "desk-ts": { total: 0, files: {} },
      "server-jsdoc": { total: 0, files: {} },
      "packages-ts": { total: 0, files: {} },
      "desk-types": { total: 0, files: {} },
      suppressions: { total: 0, files: {} },
    },
  }, null, 2));

  const clean = spawnSync(process.execPath, [join(tree, "tooling", "verify-explicit-any-budget.mjs")], { encoding: "utf8" });
  assert.equal(clean.status, 0, clean.stderr || clean.stdout);

  writeFileSync(join(app, "a.js"), "/** @type {any} */\nlet value;\n");
  const dirty = spawnSync(process.execPath, [join(tree, "tooling", "verify-explicit-any-budget.mjs")], { encoding: "utf8" });
  assert.equal(dirty.status, 1, dirty.stdout);
  assert.match(dirty.stderr, /desk-jsdoc: 0 -> 1/);
  assert.match(readFileSync(join(tree, "tooling", "explicit-any-budget.json"), "utf8"), /"total": 0/);
});

function rmTree(path) {
  spawnSync("rm", ["-rf", path]);
}
