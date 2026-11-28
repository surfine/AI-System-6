import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdtempSync, readFileSync, readdirSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { root } from "../helpers/feature-test-harness.mjs";

const output = mkdtempSync(join(tmpdir(), "ais6-control-proof-"));
try {
  // A stuck step is caught inside the self-test: --primitives sets a 5 s
  // default on every page action (stylesheets 15 s, browser launch 180 s), so
  // a hang fails the child on its own. This outer limit is only a last-resort
  // backstop, not a speed budget: a total wall-clock cap failed healthy runs
  // (105 s wall, 8 s CPU) on a loaded machine (owner ruling 2026-11-20).
  const result = spawnSync(process.execPath, ["tooling/verify-liquid-shapes.mjs", "--primitives", "--self-test", "--output", output], {
    cwd: root, encoding: "utf8", timeout: 600000,
  });
  assert.equal(result.status, 0, result.error?.message || result.stderr || result.stdout);
  const report = JSON.parse(readFileSync(join(output, readdirSync(output)[0], "report.json"), "utf8"));
  assert.deepEqual(report.failures, []);
  // Six historical defect replays stay six; the select-scene themes below
  // grew with the appearance set (six -> twelve).
  assert.equal(report.selfTests.length, 6);
  assert.ok(report.selfTests.every(proof => proof.rejected), "each historical defect must trip the same browser checks used by CSS verification");
  assert.equal(new Set(report.checks.filter(check => check.scene.startsWith("select:")).map(check => check.scene.split(":")[1])).size, 12); // select:{theme}:... — the distinct theme count
  console.log("OK  shared-control gate rejects duplicate/missing arrows, font drift, hidden native ink and square glass across all twelve appearances");
} finally {
  rmSync(output, { recursive: true, force: true });
}
