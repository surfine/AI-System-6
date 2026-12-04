// Shared facts for the extracted-app tooling (plan section 4): where the lock,
// the vendored trees and the kit live, how a tree is hashed, and how a kit
// range is read. Everything here is offline.

import { readSource, sourceExists } from "../lib/desk-source.mjs";
import { createHash } from "node:crypto";
import { existsSync, readFileSync, readdirSync, statSync, writeFileSync } from "node:fs";
import { dirname, join, relative, sep } from "node:path";
import { fileURLToPath } from "node:url";
import { createRequire } from "node:module";

export const root = dirname(dirname(dirname(fileURLToPath(import.meta.url))));
export const desktopRoot = join(root, "apps", "desktop");
export const lockPath = join(desktopRoot, "apps.lock.json");
export const appsRoot = join(desktopRoot, "apps");
export const kitSourceRoot = join(root, "packages", "app-kit");
export const kitServedRoot = join(appsRoot, "_kit");
export const vhostSnippetPath = join(root, "platform", "web", "apps-locations.generated.conf");
export const baselinePath = join(root, "tooling", "apps", "boundary-baseline.json");

// The kit's published files, copied byte-for-byte into /apps/_kit/.
export const KIT_FILES = Object.freeze(["ais6-bridge.js", "kit.css", "kit-tokens.json"]);

// One policy source for the static server and the vhost generator.
const serverApps = createRequire(import.meta.url)("../../apps/server/server/lib/extracted-apps.ts");
export const { RESERVED_IDS, BASE_POLICY, cspFor } = serverApps;

export { ID_PATTERN } from "../../packages/ais6-app/src/manifest.mjs";

// The manifest rules a desk applies (frame permissions, status classes, the
// kit range) live in the ais6-app package, which app authors run too.
export { FRAME_PERMISSIONS, allowProblems, kitRangeAllows } from "../../packages/ais6-app/src/manifest.mjs";

export function readJson(path) {
  return JSON.parse(readSource(path, "utf8"));
}

export function readLock() {
  const lock = readJson(lockPath);
  if (!Array.isArray(lock.apps)) throw new Error("apps.lock.json has no apps array");
  return lock;
}

export function writeLock(lock) {
  const ordered = { ...lock, apps: [...lock.apps].sort((a, b) => a.id.localeCompare(b.id)) };
  writeFileSync(lockPath, `${JSON.stringify(ordered, null, 2)}\n`);
}

export function deskKitMajor() {
  return Number(readJson(join(kitSourceRoot, "kit-tokens.json")).kit);
}

export function listFiles(dir) {
  const out = [];
  const walk = (current) => {
    for (const name of readdirSync(current).sort()) {
      const full = join(current, name);
      const stat = statSync(full);
      if (stat.isDirectory()) walk(full);
      else if (stat.isFile()) out.push(full);
    }
  };
  if (sourceExists(dir)) walk(dir);
  return out;
}

// sha256 over the sorted "path\tsha256\n" list: the whole tree in one hash,
// independent of file order and mtime.
export function treeHash(dir) {
  const files = listFiles(dir);
  const lines = [];
  let bytes = 0;
  for (const file of files) {
    const data = readSource(file);
    bytes += data.length;
    const rel = relative(dir, file).split(sep).join("/");
    lines.push(`${rel}\t${createHash("sha256").update(data).digest("hex")}\n`);
  }
  lines.sort();
  return {
    treeSha256: createHash("sha256").update(lines.join("")).digest("hex"),
    files: files.length,
    bytes,
  };
}
