// The extracted-app boundary (plan section 6), as two counts.
//
// App side — must be zero at pin time. An app artifact talks to the desk
// through the bridge only; it may not name the desk's globals, the shared
// storage of the origin, or reach `parent` / `top` beyond postMessage. The
// kit's ais6-bridge.js is the single allow-listed file, and only while it is
// byte-identical to packages/app-kit/ais6-bridge.js or to an earlier kit-1
// client listed by hash in tooling/apps/bridge-clients.json.
//
// Host side — ratchets down per group. References under apps/desktop/app/ to
// a group's globals outside that group's own files and the generic host.
// The committed baseline is tooling/apps/boundary-baseline.json; a count may
// fall, never rise, and a group's extraction is done when it reads zero.
//
//   node tooling/apps/boundary-census.mjs                 host counts vs baseline
//   node tooling/apps/boundary-census.mjs --scan <dir>    app-side scan of a tree
//   node tooling/apps/boundary-census.mjs --write-baseline

import { readSource } from "../lib/desk-source.mjs";
import { createHash } from "node:crypto";
import { readFileSync, writeFileSync } from "node:fs";
import { join, relative, resolve, sep } from "node:path";
import { fileURLToPath } from "node:url";
import { baselinePath, desktopRoot, kitSourceRoot, listFiles, readJson, root } from "./lib.mjs";

// The app-side rules and the scan are the ais6-app package's, the same ones an
// app author runs with `ais6-app check`; this file adds what only the desk
// knows: the kit client it ships and the earlier clients it still accepts.
import { APP_SIDE_RULES, OWN_STORAGE, scanAppTree as scanWithRules } from "../../packages/ais6-app/src/boundary.mjs";
export { APP_SIDE_RULES, OWN_STORAGE };

const kitBridge = () => readSource(join(kitSourceRoot, "ais6-bridge.js"));
// Earlier kit-1 clients a pinned app may still carry (bridge-clients.json).
const acceptedClients = () => new Set(readJson(join(root, "tooling", "apps", "bridge-clients.json")).accepted.map((entry) => entry.sha256));
const sha256 = (data) => createHash("sha256").update(data).digest("hex");

/**
 * App-side findings for every text file under `dir`: [{ file, line, rule }].
 * `ownStorage` is the lock entry's list (see OWN_STORAGE); an unknown name
 * excuses nothing.
 */
export function scanAppTree(dir, { ownStorage = [], engineFiles = [] } = {}) {
  const allowed = kitBridge();
  const earlier = acceptedClients();
  // The kit's own client, or an earlier kit-1 client a pinned app may carry.
  const isBridgeClient = (rel, data) => data.equals(allowed) || earlier.has(sha256(data));
  return scanWithRules(dir, { ownStorage, engineFiles, isBridgeClient }).map(({ file, line, rule }) => ({ file, line, rule }));
}

/** Host-side reference counts per group, from the baseline's group table. */
export function hostCounts(groups = readJson(baselinePath).groups) {
  const appRoot = join(desktopRoot, "app");
  const files = listFiles(appRoot)
    .filter((file) => file.endsWith(".js"))
    // A JSDoc block names a global to type it, not to reach it: the any-zero
    // pass declared the shapes of existing accesses, and counting those
    // declarations would read typing as new coupling. Only /** … */ blocks are
    // dropped; code, strings and line comments still count.
    .map((file) => ({ rel: `app/${relative(appRoot, file).split(sep).join("/")}`, text: readSource(file, "utf8").replace(/\/\*\*[\s\S]*?\*\//g, "") }));
  const counts = {};
  for (const [groupId, group] of Object.entries(groups)) {
    const pattern = new RegExp(`\\b(?:${group.globals.map((name) => name.replace(/[$]/g, "\\$")).join("|")})[A-Za-z0-9_$]*\\b`, "g");
    const own = (rel) => rel === "app/features/app-bridge-host.js" || group.ownFiles.some((prefix) => rel.startsWith(prefix));
    let count = 0;
    const byFile = {};
    for (const { rel, text } of files) {
      if (own(rel)) continue;
      const hits = (text.match(pattern) || []).length;
      if (hits) { count += hits; byFile[rel] = hits; }
    }
    counts[groupId] = { count, byFile };
  }
  return counts;
}

/** Groups whose host-side count rose above the committed baseline. */
export function hostRegressions() {
  const baseline = readJson(baselinePath);
  const counts = hostCounts(baseline.groups);
  return Object.entries(counts)
    .filter(([groupId, { count }]) => count > baseline.groups[groupId].count)
    .map(([groupId, { count }]) => ({ groupId, count, baseline: baseline.groups[groupId].count }));
}

if (fileURLToPath(import.meta.url) === resolve(process.argv[1] || "")) {
  const args = process.argv.slice(2);
  if (args[0] === "--scan") {
    const dir = args[1] ? join(process.cwd(), args[1]) : null;
    if (!dir) { console.error("usage: --scan <dir>"); process.exit(2); }
    const own = args.indexOf("--own-storage");
    const eng = args.indexOf("--engine-files");
    const findings = scanAppTree(dir, {
      ownStorage: own >= 0 ? String(args[own + 1] || "").split(",") : [],
      engineFiles: eng >= 0 ? String(args[eng + 1] || "").split(",") : [],
    });
    findings.forEach((finding) => console.log(`NO  ${finding.file}:${finding.line} ${finding.rule}`));
    console.log(`${findings.length} app-side finding(s) in ${relative(root, dir) || dir}`);
    process.exit(findings.length ? 1 : 0);
  }
  const baseline = readJson(baselinePath);
  const counts = hostCounts(baseline.groups);
  if (args.includes("--write-baseline")) {
    for (const [groupId, { count }] of Object.entries(counts)) baseline.groups[groupId].count = count;
    writeFileSync(baselinePath, `${JSON.stringify(baseline, null, 2)}\n`);
  }
  let failed = false;
  for (const [groupId, { count, byFile }] of Object.entries(counts)) {
    const limit = baseline.groups[groupId].count;
    const rose = count > limit;
    failed ||= rose;
    console.log(`${rose ? "NO " : "OK "} ${groupId}: ${count} host reference(s) (baseline ${limit}) in ${Object.keys(byFile).length} file(s)`);
  }
  process.exit(failed ? 1 : 0);
}
