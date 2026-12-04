// npm run verify:apps — offline, milliseconds (plan section 4.2).
//
// Every lock entry's tree hash matches its vendored bytes; its manifest agrees
// with the lock on id, version, protocol and kit; the app-side boundary scan
// is clean; nothing is vendored without a lock entry; the served kit equals
// packages/app-kit; every admitted window marked `extracted` has a lock entry;
// the host-side census has not risen; the vhost snippet is current.
// `unpublished` entries are reported; with --release they fail.

import { readSource, sourceExists } from "../lib/desk-source.mjs";
import { existsSync, readFileSync, readdirSync, statSync } from "node:fs";
import { join } from "node:path";
import {
  ID_PATTERN, KIT_FILES, RESERVED_IDS, allowProblems, appsRoot, deskKitMajor, desktopRoot, kitRangeAllows,
  kitServedRoot, kitSourceRoot, readJson, readLock, treeHash,
} from "./lib.mjs";
import { OWN_STORAGE, hostRegressions, scanAppTree } from "./boundary-census.mjs";
import { vhostIsCurrent } from "./vhost.mjs";

const release = process.argv.includes("--release");
const failures = [];
const notes = [];
const fail = (message) => failures.push(message);

let lock;
try {
  lock = readLock();
} catch (error) {
  console.error(`NO  apps.lock.json: ${error.message}`);
  process.exit(1);
}

const kitMajor = deskKitMajor();
if (lock.lockVersion !== 1) fail(`lockVersion is ${lock.lockVersion}, expected 1`);
if (!Array.isArray(lock.protocols) || !lock.protocols.length || !lock.protocols.every(Number.isInteger)) fail("protocols must be a non-empty list of integers");
if (lock.kit !== kitMajor) fail(`lock kit ${lock.kit} is not the desk's kit major ${kitMajor}`);

const seen = new Set();
for (const entry of lock.apps) {
  const label = `app ${entry?.id || "(no id)"}`;
  if (!ID_PATTERN.test(String(entry?.id || "")) || RESERVED_IDS.includes(entry.id)) { fail(`${label}: invalid id`); continue; }
  if (seen.has(entry.id)) fail(`${label}: listed twice`);
  seen.add(entry.id);
  if (!["tag", "unpublished"].includes(entry.source)) fail(`${label}: source must be tag or unpublished`);
  if (entry.source === "tag" && (!/^[0-9a-f]{40}$/.test(String(entry.commit)) || !entry.tag || !entry.repo)) fail(`${label}: a tag pin needs repo, tag and a 40-hex commit`);
  if (entry.source === "unpublished") (release ? fail : notes.push.bind(notes))(`${label}: pinned from a local build (unpublished)`);
  if (!lock.protocols.includes(entry.protocol)) fail(`${label}: protocol ${entry.protocol} is not one the desk supports`);
  if (entry.kit !== lock.kit) fail(`${label}: kit ${entry.kit} is not the lock's kit ${lock.kit}`);
  const dir = join(appsRoot, entry.id);
  if (!sourceExists(dir)) { fail(`${label}: apps/desktop/apps/${entry.id}/ is missing`); continue; }
  const tree = treeHash(dir);
  if (tree.treeSha256 !== entry.treeSha256 || tree.files !== entry.files || tree.bytes !== entry.bytes) {
    fail(`${label}: vendored bytes do not match the lock (${tree.files} files, ${tree.bytes} bytes, ${tree.treeSha256.slice(0, 12)})`);
  }
  const manifestPath = join(dir, "app.manifest.json");
  if (!sourceExists(manifestPath)) { fail(`${label}: app.manifest.json is missing`); continue; }
  const manifest = readJson(manifestPath);
  if (manifest.id !== entry.id) fail(`${label}: manifest id is ${manifest.id}`);
  if (manifest.protocol !== entry.protocol) fail(`${label}: manifest protocol ${manifest.protocol} disagrees with the lock`);
  for (const problem of allowProblems(manifest)) fail(`${label}: ${problem}`);
  if (entry.source === "tag" && `v${manifest.version}` !== entry.tag) fail(`${label}: manifest version ${manifest.version} is not tag ${entry.tag}`);
  if (!kitRangeAllows(manifest.kit, kitMajor)) fail(`${label}: manifest kit range ${manifest.kit} excludes the desk's kit ${kitMajor}`);
  const unknownStorage = (entry.ownStorage || []).filter((name) => !Object.hasOwn(OWN_STORAGE, name));
  if (unknownStorage.length) fail(`${label}: lock names unknown ownStorage ${unknownStorage.join(", ")}`);
  if ((entry.engineFiles || []).length && !(entry.ownStorage || []).length) fail(`${label}: engineFiles without ownStorage`);
  const findings = scanAppTree(dir, { ownStorage: entry.ownStorage || [], engineFiles: entry.engineFiles || [] });
  findings.slice(0, 10).forEach((finding) => fail(`${label}: ${finding.file}:${finding.line} names ${finding.rule}`));
  if (findings.length > 10) fail(`${label}: ${findings.length - 10} more boundary finding(s)`);
  console.log(`    ${entry.id} ${entry.source === "tag" ? entry.tag : "unpublished"}: ${tree.files} files, ${tree.bytes} bytes vendored`);
}

// Nothing vendored without a lock entry.
if (sourceExists(appsRoot)) {
  for (const name of readdirSync(appsRoot)) {
    if (!statSync(join(appsRoot, name)).isDirectory()) continue;
    if (!RESERVED_IDS.includes(name) && !seen.has(name)) fail(`apps/desktop/apps/${name}/ has no lock entry`);
  }
}

// The served kit is the kit source, byte for byte.
for (const file of KIT_FILES) {
  const source = join(kitSourceRoot, file);
  const served = join(kitServedRoot, file);
  if (!sourceExists(served) || !sourceExists(source) || !readSource(served).equals(readSource(source))) {
    fail(`apps/desktop/apps/_kit/${file} differs from packages/app-kit/${file}; run npm run apps:pin -- --kit`);
  }
}

// The conformance page obeys the same boundary as any app.
const conformance = join(appsRoot, "_conformance");
if (sourceExists(conformance)) {
  scanAppTree(conformance).forEach((finding) => fail(`_conformance: ${finding.file}:${finding.line} names ${finding.rule}`));
}

// Admitted windows marked extracted need a pin.
const admissions = readSource(join(desktopRoot, "app", "core", "app-admissions.js"), "utf8");
for (const match of admissions.matchAll(/\bextracted:\s*["']([^"']+)["']/g)) {
  if (!seen.has(match[1])) fail(`app-admissions.js admits extracted group ${match[1]} with no lock entry`);
}

hostRegressions().forEach(({ groupId, count, baseline }) => fail(`host references to ${groupId} rose to ${count} (baseline ${baseline})`));
if (!vhostIsCurrent()) fail("platform/web/apps-locations.generated.conf is stale; run node tooling/apps/vhost.mjs");

notes.forEach((note) => console.log(`NOTE ${note}`));
failures.forEach((message) => console.error(`NO  ${message}`));
if (failures.length) {
  console.error(`\nverify:apps failed: ${failures.length} issue(s).`);
  process.exit(1);
}
console.log(`OK  verify:apps: ${lock.apps.length} pinned app(s), kit ${kitMajor}, protocol(s) ${lock.protocols.join(", ")}${release ? " (release)" : ""}`);
