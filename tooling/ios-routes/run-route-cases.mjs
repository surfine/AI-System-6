// Runs the iOS route cases in the Node harness (route-harness.mjs) against the upstream fixtures.
// Usage: node tooling/ios-routes/run-route-cases.mjs [--only text] [--key "METHOD /path"] [--mutate-each] [--json out]
//        [--no-build]
// --mutate-each: for every key with cases, stub the key and require all its cases to fail.
// --module routes/a.js,routes/b.js  --key "GET /api/x"  --bundle path (skip the build)
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import vm from "node:vm";
import { execFileSync } from "node:child_process";
import { startUpstreams } from "./upstream-fixtures.mjs";
import { ROUTE_RESOURCES } from "./route-resources.mjs";
import { createFakeBridge, createPage, loadBundle, tempStorage } from "./route-harness.mjs";

const root = path.resolve(import.meta.dirname, "../..");
const testsDir = path.join(root, "platform/ios/AISystem6Shell/RouteTests");
const arg = (n) => { const i = process.argv.indexOf(n); return i > 0 ? process.argv[i + 1] : null; };
// Each run bundles into its own temp file, so parallel runs never read each other's half-written bundle.
const bundlePath = arg("--bundle") || path.join(os.tmpdir(), `ais6-ios-routes-${process.pid}.js`);
if (!arg("--bundle")) execFileSync(process.execPath, [path.join(root, "tooling/ios-routes/build-ios-routes.mjs"), "--no-minify", "--out", bundlePath], { stdio: "pipe" });

export function caseSources() {
  const files = fs.readdirSync(path.join(testsDir, "cases")).filter((f) => f.endsWith(".js")).sort();
  return [path.join(testsDir, "runner.js"), ...files.map((f) => path.join(testsDir, "cases", f))];
}

const upstreams = await startUpstreams();
const storageDir = tempStorage();
const bridge = createFakeBridge({ upstreamPort: upstreams.port, storageDir, resourceList: ROUTE_RESOURCES.map(([p]) => p) });
const page = createPage({ bridge, env: { AISYSTEM6_TEST_MODE: "1" } });
loadBundle(page, bundlePath);
for (const file of caseSources()) vm.runInContext(fs.readFileSync(file, "utf8"), page, { filename: path.relative(root, file) });

// --key "METHOD /path" (repeatable via comma) or --module routes/x.js picks the cases to run.
const table = page.AISystem6InProcessRoutes.table;
let keys = arg("--key") ? arg("--key").split(",") : null;
if (arg("--module")) keys = table.filter((e) => arg("--module").split(",").includes(e.module)).map((e) => e.key);
const report = await page.AISystem6RouteCases.run({ only: arg("--only"), keys });
const failed = report.results.filter((r) => !r.ok);
for (const r of report.results) console.log(`${r.skipped ? "SKIP" : r.ok ? "OK " : "NO "} [${r.kind}] ${r.key} — ${r.name}${r.ok ? "" : `\n      ${r.detail}`}`);
let mutationFailures = [];
if (process.argv.includes("--mutate-each")) {
  const mutateKeys = [...new Set(report.results.map((r) => r.key))].filter((k) => !k.startsWith("("));
  for (const key of mutateKeys) {
    const m = await page.AISystem6RouteCases.run({ mutate: key });
    const survivors = m.results.filter((r) => r.ok && !r.skipped);
    console.log(`${survivors.length ? "SURVIVED" : "RED     "} mutate ${key} (${m.results.length} cases)${survivors.map((s) => `\n      still green: ${s.name}`).join("")}`);
    if (survivors.length) mutationFailures.push({ key, survivors: survivors.map((s) => s.name) });
  }
}
const skipped = report.results.filter((r) => r.skipped).length;
console.log(`\n${report.results.length - failed.length - skipped}/${report.results.length - skipped} cases passed${skipped ? ` (${skipped} need the iOS bridge: run in the simulator)` : ""}${process.argv.includes("--mutate-each") ? `; ${mutationFailures.length} keys with surviving mutations` : ""}`);
if (arg("--json")) fs.writeFileSync(arg("--json"), JSON.stringify({ ...report, mutationFailures }, null, 2));
await upstreams.close();
fs.rmSync(storageDir, { recursive: true, force: true });
if (!arg("--bundle")) fs.rmSync(bundlePath, { force: true });
process.exit(failed.length || mutationFailures.length ? 1 : 0);
