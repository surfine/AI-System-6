// Catalogue apps on the hosted desk (plan ruling S16).
//
// The web desk has no folder to install into, so it serves the catalogue's
// installable apps itself: this step puts each one under /apps/<id>/ in the
// Pages tree, from the same dist.zip the Mac desk downloads, after the same
// three checks (size, SHA-256, ais6-app). The browser never stores an app's
// bytes; "getting" an app there records only the capabilities the visitor
// approved (app/features/user-apps.js).
//
// It also writes the two small tables the hosted desk reads:
//   apps/hosted.json          what can be got here, with the manifest facts
//                             the admission rows need
//   apps/frame-policies.json  the framed policy of every /apps/<id>/ tree,
//                             read by functions/_middleware.js (a _headers
//                             rule cannot replace the blanket frame denial)
//
// The download is cached by hash outside the repository, so a frozen release
// worktree builds without the network once the machine has the file.
//
// Contract: tests/features/get-more.test.mjs

import { createHash } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { homedir } from "node:os";
import { dirname, join, sep } from "node:path";
import { fileURLToPath } from "node:url";
import { runCheck, CAPABILITIES } from "../../packages/ais6-app/src/index.mjs";

const require = createRequire(import.meta.url);
const { readZip } = require("../../apps/server/server/lib/zip.ts");
const { ID_PATTERN, manifestIcon, manifestName, manifestWindows } = require("../../apps/server/server/lib/user-apps.ts");
const { BASE_POLICY, RESERVED_IDS, cspFor, readLock } = require("../../apps/server/server/lib/extracted-apps.ts");

const root = fileURLToPath(new URL("../../", import.meta.url));
const MAX_BUNDLE_BYTES = 128 * 1024 * 1024;
const MAX_FILES = 5000;

// The same flags the local desk's static server sends for an installed app
// (apps/server/server/static.ts USER_APP_SANDBOX); the contract compares them.
export const HOSTED_SANDBOX = "sandbox allow-scripts allow-downloads allow-forms";
export const HOSTED_POLICY = `${BASE_POLICY}; ${HOSTED_SANDBOX}`;

export function cacheDirectory(env = process.env) {
  const configured = String(env.AI_SYSTEM6_CATALOG_CACHE || "").trim();
  return configured || join(homedir(), "Library", "Caches", "ai-system6", "catalog");
}

function sha256(bytes) {
  return createHash("sha256").update(bytes).digest("hex");
}

/** The catalogue entries a hosted desk serves: not built in, with a usable dist. */
export function hostableEntries(catalog) {
  return (Array.isArray(catalog?.apps) ? catalog.apps : []).filter((entry) => (
    entry && entry.builtIn === false && ID_PATTERN.test(String(entry.id || ""))
    && !RESERVED_IDS.includes(entry.id)
    && /^https:\/\//.test(String(entry.dist?.url || ""))
    && Number.isSafeInteger(entry.dist?.bytes)
    && /^[a-f0-9]{64}$/.test(String(entry.dist?.sha256 || ""))
  ));
}

async function distBytes(entry, { cacheDir, fetchImpl }) {
  const cached = join(cacheDir, `${entry.dist.sha256}.zip`);
  if (existsSync(cached)) {
    const bytes = readFileSync(cached);
    if (bytes.length === entry.dist.bytes && sha256(bytes) === entry.dist.sha256) return bytes;
    rmSync(cached, { force: true });
  }
  if (entry.dist.bytes > MAX_BUNDLE_BYTES) throw new Error(`${entry.id}: the catalogue app is too large`);
  let response;
  try {
    response = await fetchImpl(entry.dist.url, { redirect: "follow" });
  } catch (error) {
    throw new Error(`${entry.id}: ${entry.dist.url} could not be downloaded (${error?.message || error}) and is not in the catalogue cache`);
  }
  if (!response.ok) throw new Error(`${entry.id}: ${entry.dist.url} answered ${response.status}`);
  const bytes = Buffer.from(await response.arrayBuffer());
  if (bytes.length !== entry.dist.bytes) throw new Error(`${entry.id}: the download is ${bytes.length} bytes; the catalogue says ${entry.dist.bytes}`);
  if (sha256(bytes) !== entry.dist.sha256) throw new Error(`${entry.id}: the download does not match the catalogue's SHA-256`);
  mkdirSync(cacheDir, { recursive: true });
  writeFileSync(cached, bytes);
  return bytes;
}

/** Zip entries with a single wrapping folder removed, so the manifest is at the root. */
function rootedFiles(id, files) {
  const manifests = files.filter((file) => file.path === "app.manifest.json" || file.path.endsWith("/app.manifest.json"));
  if (!manifests.length) throw new Error(`${id}: the bundle has no app.manifest.json`);
  if (manifests.some((file) => file.path === "app.manifest.json")) return files;
  const prefixes = new Set(manifests.map((file) => file.path.slice(0, -"app.manifest.json".length)));
  const prefix = [...prefixes][0];
  if (prefixes.size !== 1 || prefix.split("/").filter(Boolean).length !== 1) throw new Error(`${id}: the bundle does not hold exactly one app`);
  return files.filter((file) => file.path.startsWith(prefix)).map((file) => ({ ...file, path: file.path.slice(prefix.length) }));
}

function asked(manifest) {
  const windows = Array.isArray(manifest?.windows) ? manifest.windows : [];
  const capabilities = new Set(windows.flatMap((win) => (Array.isArray(win.capabilities) ? win.capabilities : [])));
  const services = [];
  for (const win of windows) {
    for (const name of Array.isArray(win.services) ? win.services : []) {
      if (typeof name === "string" && name && !services.includes(name)) services.push(name);
    }
  }
  return { capabilities: CAPABILITIES.filter((name) => capabilities.has(name)), services };
}

/**
 * Put every hostable catalogue app under <output>/apps/<id>/ and write the two
 * tables. Returns the hosted list.
 */
export async function hostCatalogApps({
  output,
  catalogPath = join(root, "site", "sdk", "catalog.json"),
  lockPath = join(root, "apps", "desktop", "apps.lock.json"),
  cacheDir = cacheDirectory(),
  fetchImpl = fetch,
  log = console.log,
} = {}) {
  if (!output) throw new Error("hostCatalogApps needs the Pages output folder");
  const catalog = JSON.parse(readFileSync(catalogPath, "utf8"));
  const lock = readLock(lockPath);
  const builtIns = new Set((lock.apps || []).map((app) => app.id));
  const appsRoot = join(output, "apps");
  const hosted = [];

  for (const entry of hostableEntries(catalog)) {
    // An optional pinned app (ruling S17) is already in the Pages tree, copied
    // from the repository's pinned bytes with its lock policy: it is listed so
    // the web desk can offer it, and nothing is downloaded or sandboxed.
    if (entry.optional === true && (lock.apps || []).some((app) => app.id === entry.id && app.optional === true)) {
      const manifest = JSON.parse(readFileSync(join(appsRoot, entry.id, "app.manifest.json"), "utf8"));
      hosted.push({
        id: entry.id,
        version: String(manifest.version || ""),
        builtIn: false,
        optional: true,
        source: "pinned",
        name: manifestName(manifest, entry.id),
        summary: entry.summary || null,
        licence: String(entry.licence || ""),
        icon: manifestIcon(manifest),
        windows: manifestWindows(manifest),
        ...asked(manifest),
      });
      log(`Optional pinned app listed: ${entry.id} ${manifest.version}`);
      continue;
    }
    if (builtIns.has(entry.id)) throw new Error(`${entry.id} is both built in and listed as installable`);
    const tree = join(appsRoot, entry.id);
    if (existsSync(tree)) throw new Error(`${entry.id}: /apps/${entry.id}/ already exists in the Pages tree`);
    const bytes = await distBytes(entry, { cacheDir, fetchImpl });
    const files = rootedFiles(entry.id, readZip(bytes, { maxBytes: MAX_BUNDLE_BYTES, maxFiles: MAX_FILES }).files);
    for (const file of files) {
      const target = join(tree, ...file.path.split("/"));
      if (!target.startsWith(`${tree}${sep}`)) throw new Error(`${entry.id}: a bundle path escaped its folder`);
      mkdirSync(dirname(target), { recursive: true });
      writeFileSync(target, file.data);
    }
    const manifest = JSON.parse(readFileSync(join(tree, "app.manifest.json"), "utf8"));
    if (manifest.id !== entry.id) throw new Error(`${entry.id}: the bundle's manifest names ${manifest.id}`);
    if (String(manifest.version || "") !== String(entry.version || "")) {
      throw new Error(`${entry.id}: the bundle is ${manifest.version}; the catalogue says ${entry.version}`);
    }
    const result = runCheck(tree, { log: () => {} });
    if (!result.ok) {
      const problems = result.sections.flatMap((section) => (section.problems || []).map((problem) => `${section.name}: ${problem}`));
      throw new Error(`${entry.id} did not pass ais6-app check: ${problems.slice(0, 3).join(" · ")}`);
    }
    hosted.push({
      id: entry.id,
      version: String(manifest.version || ""),
      builtIn: false,
      source: "catalog",
      name: manifestName(manifest, entry.id),
      summary: entry.summary || null,
      licence: String(entry.licence || ""),
      icon: manifestIcon(manifest),
      windows: manifestWindows(manifest),
      ...asked(manifest),
      sha256: entry.dist.sha256,
    });
    log(`Hosted catalogue app: ${entry.id} ${manifest.version} (${files.length} files)`);
  }

  const policies = {};
  for (const app of lock.apps || []) policies[app.id] = { csp: cspFor(app) };
  for (const id of RESERVED_IDS) policies[id] = { csp: BASE_POLICY, shared: true };
  for (const app of hosted) if (!app.optional) policies[app.id] = { csp: HOSTED_POLICY, sandboxed: true };

  mkdirSync(appsRoot, { recursive: true });
  writeFileSync(join(appsRoot, "hosted.json"), `${JSON.stringify({ hostedVersion: 1, apps: hosted }, null, 2)}\n`);
  writeFileSync(join(appsRoot, "frame-policies.json"), `${JSON.stringify({ policyVersion: 1, apps: policies }, null, 2)}\n`);
  return hosted;
}
