// npm run apps:pin — vendor an app build under apps/desktop/apps/<id>/ and
// write its lock entry (plan section 4.2). The lock is written only here.
//
//   npm run apps:pin -- <id> <tag> [--repo owner/name]
//       shallow-clone the tag into a scratch directory, `npm run build`,
//       scan dist/, replace the vendored tree, rewrite the lock entry
//   npm run apps:pin -- <id> --from-dir <path>
//       pin a local build directory; the entry is stamped `unpublished`.
//       --from-dir apps/desktop/apps/<id> re-pins the vendored tree in place
//   … --own-storage idbfs   (or page: a vendored scene runtime's own page storage;
//       excuses nothing, only unlocks --engine-files for the files named)
//       the app keeps a compiled engine's own file system (lock field
//       `ownStorage`); the scan excuses indexedDB for this entry only
//   … --engine-files chocolate-doom.js
//       the engine's generated glue (lock field `engineFiles`), not scanned
//   npm run apps:pin -- --kit
//       copy packages/app-kit's published files into apps/desktop/apps/_kit/
//
// A pin is refused when the manifest's id, protocol or kit range disagree
// with the desk, or when the boundary scan finds anything.

import { sourceExists } from "../lib/desk-source.mjs";
import { execFileSync } from "node:child_process";
import { copyFileSync, cpSync, existsSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import {
  ID_PATTERN, KIT_FILES, RESERVED_IDS, allowProblems, appsRoot, deskKitMajor, kitRangeAllows, kitServedRoot,
  kitSourceRoot, readJson, readLock, treeHash, vhostSnippetPath, writeLock,
} from "./lib.mjs";
import { OWN_STORAGE, scanAppTree } from "./boundary-census.mjs";
import { vhostSnippet } from "./vhost.mjs";

const args = process.argv.slice(2);
const refuse = (message) => { console.error(`NO  apps:pin: ${message}`); process.exit(1); };
const run = (cmd, cmdArgs, cwd) => execFileSync(cmd, cmdArgs, { cwd, stdio: ["ignore", "pipe", "inherit"], encoding: "utf8" }).trim();

if (args[0] === "--kit") {
  mkdirSync(kitServedRoot, { recursive: true });
  KIT_FILES.forEach((file) => copyFileSync(join(kitSourceRoot, file), join(kitServedRoot, file)));
  console.log(`OK  apps/desktop/apps/_kit/ refreshed from packages/app-kit (${KIT_FILES.join(", ")})`);
  process.exit(0);
}

const id = args[0];
if (!ID_PATTERN.test(String(id || "")) || RESERVED_IDS.includes(id)) refuse(`"${id || ""}" is not a pinnable app id`);
const fromDirIndex = args.indexOf("--from-dir");
const repoIndex = args.indexOf("--repo");
const lock = readLock();
const previous = lock.apps.find((entry) => entry.id === id) || null;

let dist;
let commit;
let tag = "";
let source;
let repo = repoIndex >= 0 ? args[repoIndex + 1] : previous?.repo || `surfine/${id}`;
let scratch = "";

const target = join(appsRoot, id);
let inPlace = false;

if (fromDirIndex >= 0) {
  dist = resolve(args[fromDirIndex + 1] || "");
  if (!sourceExists(dist)) refuse(`${dist} does not exist`);
  // Phase A keeps an app's source in its vendored tree (plan section 7): the
  // tree pins itself, unpublished, with no commit of its own to name.
  inPlace = dist === target;
  if (inPlace) commit = "0".repeat(40);
  else try {
    commit = execFileSync("git", ["rev-parse", "HEAD"], { cwd: dist, stdio: ["ignore", "pipe", "ignore"], encoding: "utf8" }).trim();
  } catch {
    commit = "0".repeat(40);
  }
  source = "unpublished";
} else {
  tag = args[1];
  if (!tag || tag.startsWith("--")) refuse("give a tag, or --from-dir <path>");
  scratch = mkdtempSync(join(tmpdir(), `ais6-pin-${id}-`));
  const checkout = join(scratch, "repo");
  run("git", ["clone", "--quiet", "--depth", "1", "--branch", tag, `https://github.com/${repo}.git`, checkout], scratch);
  commit = run("git", ["rev-parse", "HEAD"], checkout);
  run("npm", [sourceExists(join(checkout, "package-lock.json")) ? "ci" : "install", "--no-audit", "--no-fund"], checkout);
  run("npm", ["run", "build"], checkout);
  dist = join(checkout, "dist");
  if (!sourceExists(dist)) refuse(`${repo}@${tag} built no dist/`);
  source = "tag";
}

const manifestPath = join(dist, "app.manifest.json");
if (!sourceExists(manifestPath)) refuse("the build has no app.manifest.json");
const manifest = readJson(manifestPath);
if (manifest.id !== id) refuse(`manifest id ${manifest.id} is not ${id}`);
if (!lock.protocols.includes(manifest.protocol)) refuse(`manifest protocol ${manifest.protocol} is not supported (${lock.protocols.join(", ")})`);
if (!kitRangeAllows(manifest.kit, deskKitMajor())) refuse(`manifest kit range ${manifest.kit} excludes the desk's kit ${deskKitMajor()}`);
for (const problem of allowProblems(manifest)) refuse(problem);
if (source === "tag" && `v${manifest.version}` !== tag) refuse(`manifest version ${manifest.version} is not tag ${tag}`);
// Storage the app owns by exception (owner ruling G1): named once on the
// command line, kept on every later pin, and it is the lock that carries it —
// an app cannot grant it to itself by publishing a build.
const ownStorageIndex = args.indexOf("--own-storage");
const ownStorage = ownStorageIndex >= 0
  ? String(args[ownStorageIndex + 1] || "").split(",").filter(Boolean)
  : previous?.ownStorage || [];
const unknownStorage = ownStorage.filter((name) => !Object.hasOwn(OWN_STORAGE, name));
if (unknownStorage.length) refuse(`unknown --own-storage ${unknownStorage.join(", ")} (known: ${Object.keys(OWN_STORAGE).join(", ")})`);
// The engine's generated glue, by path inside the tree: named once, kept on
// later pins, never read by the scan. Only for an entry that owns storage.
const engineFilesIndex = args.indexOf("--engine-files");
const engineFiles = engineFilesIndex >= 0
  ? String(args[engineFilesIndex + 1] || "").split(",").filter(Boolean)
  : previous?.engineFiles || [];
if (engineFiles.length && !ownStorage.length) refuse("--engine-files is only for an app pinned with --own-storage");
const missingEngine = engineFiles.filter((file) => !sourceExists(join(dist, file)));
if (missingEngine.length) refuse(`--engine-files names files the build does not have: ${missingEngine.join(", ")}`);
const findings = scanAppTree(dist, { ownStorage, engineFiles });
if (findings.length) {
  findings.slice(0, 20).forEach((finding) => console.error(`NO  ${finding.file}:${finding.line} names ${finding.rule}`));
  refuse(`${findings.length} boundary finding(s); the build may talk to the desk only through ais6-bridge.js`);
}

if (!inPlace) {
  rmSync(target, { recursive: true, force: true });
  mkdirSync(appsRoot, { recursive: true });
  cpSync(dist, target, { recursive: true });
}
const tree = treeHash(target);
const entry = {
  id,
  repo,
  tag,
  commit,
  treeSha256: tree.treeSha256,
  files: tree.files,
  bytes: tree.bytes,
  protocol: manifest.protocol,
  kit: lock.kit,
  source,
  csp: previous?.csp || {},
  ...(ownStorage.length ? { ownStorage } : {}),
  ...(engineFiles.length ? { engineFiles } : {}),
};
lock.apps = [...lock.apps.filter((app) => app.id !== id), entry];
writeLock(lock);
writeFileSync(vhostSnippetPath, vhostSnippet(readLock()));
if (scratch) rmSync(scratch, { recursive: true, force: true });
console.log(`OK  pinned ${id} ${source === "tag" ? tag : "(unpublished)"} ${commit.slice(0, 12)}: ${tree.files} files, ${tree.bytes} bytes`);
