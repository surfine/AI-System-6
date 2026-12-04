// Get More's local API: what the writer has installed, what the catalogue
// offers, staging an app for approval, confirming it, and removing a user app.
//
// Local profile only except GET /api/apps/catalog, which serves the public
// catalogue the store already publishes. Nothing installs from a request
// alone: POST /api/apps/install stages and checks a tree, and
// POST /api/apps/install/confirm is the writer's approval. The CLI only calls
// the first.
//
// State is the user apps folder and nothing else (plan ruling S12):
//   <AI_SYSTEM6_USER_APPS_DIR>/installed.json   the record
//   <AI_SYSTEM6_USER_APPS_DIR>/<id>/            an installed tree
//   <AI_SYSTEM6_USER_APPS_DIR>/.staging/<uuid>/ a tree waiting for approval
//
// Contract: tests/features/get-more.test.mjs



import type { IncomingMessage, ServerResponse } from "node:http";
import crypto from "node:crypto";
import fs from "node:fs";
import { createRequire } from "node:module";
import path from "node:path";

import { sendJson } from "../lib/http.ts";
import { readJsonBody } from "../lib/http.ts";
import { readZip, safeEntryPath } from "../lib/zip.ts";
import {
  ID_PATTERN,
  installedApp,
  listBuiltIns,
  listUserApps,
  manifestIcon,
  pinnedAppPath,
  readInstalled,
  readManifest,
  stagingPath,
  stagingRoot,
  treeSha256,
  userAppPath,
  userAppsDir,
  writeInstalled,
} from "../lib/user-apps.ts";
import { desktopRoot } from "../lib/build-info.ts";
import { isPublicDeployment } from "../runtime-profile.ts";
import { readLock } from "../lib/extracted-apps.ts";

// Loaded by require(esm): Node >= 24 reads the package's ESM entry here, so the
// desk and the installer run the same checker. The package is plain .mjs with
// no declarations, so the two exports this route uses are typed here.
interface CheckSection { name: string; problems: string[]; warnings?: string[] }
interface Ais6AppChecker {
  runCheck: (dir: string, options: { log: (line: string) => void }) => { ok: boolean; sections: CheckSection[] };
  CAPABILITIES: readonly string[];
}
const require = createRequire(import.meta.url);
const { runCheck, CAPABILITIES } = require("../../../../packages/ais6-app/src/index.mjs") as Ais6AppChecker;

// Untrusted JSON as this route reads it: a manifest, a catalogue, a staged record.
interface ManifestWindow { window?: unknown; app?: unknown; titleKey?: unknown; capabilities?: unknown; services?: unknown }
interface AppManifest {
  id?: unknown;
  version?: unknown;
  windows?: unknown;
  strings?: Record<string, Record<string, unknown> | undefined>;
}
interface CatalogDist { url?: unknown; bytes?: number; sha256?: unknown }
interface CatalogApp { id?: unknown; builtIn?: unknown; dist?: CatalogDist; repo?: unknown; tag?: unknown; licence?: unknown }
interface Catalog { catalogVersion: 1; apps: Array<CatalogApp | null | undefined> }
interface BundleFile { path: string; data: Buffer }
interface CheckSummary { name: string; problems: string[]; warnings: string[] }
interface StagingMeta {
  stagingId: string;
  id: string;
  version: string;
  source: string;
  name: { en: string; zh: string };
  icon: string | null;
  capabilities: string[];
  services: string[];
  windows: ReturnType<typeof treeWindows>;
  checks: CheckSummary[];
  catalogue: { repo: unknown; tag: unknown; licence: unknown } | null;
  addedAt: string;
}
// A thrown value as these handlers read it.
type RouteError = Error & { statusCode?: number; code?: string; detail?: string };

const MAX_BUNDLE_BYTES = 128 * 1024 * 1024;
const MAX_JSON_BYTES = 180 * 1024 * 1024;
const MAX_CATALOG_BYTES = 2 * 1024 * 1024;
const MAX_FILES = 5000;
const RESERVED_IDS = Object.freeze(["_kit", "_conformance"]);
const INSTALL_RETENTION_MS = 24 * 60 * 60 * 1000;
const DEFAULT_CATALOG_URL = "https://aisystem6.aaronlau.me/sdk/catalog.json";

const lockPath = path.join(desktopRoot, "apps.lock.json");
const appsRoot = path.join(desktopRoot, "apps");

function refusal(res: ServerResponse, status: number, code: string, detail: unknown) {
  sendJson(res, status, { ok: false, code, detail: String(detail || "") }, { "Cache-Control": "no-store" });
}

function publicRefusal(res: ServerResponse) {
  refusal(res, 404, "public_profile", "Installing apps needs the Mac desk.");
}

function catalogUrl(env = process.env) {
  return String(env.AI_SYSTEM6_CATALOG_URL || "").trim() || DEFAULT_CATALOG_URL;
}

/** Only https, or http on loopback for the fixture a test or a developer serves. */
function readableUrl(raw: unknown) {
  let url;
  try {
    url = new URL(String(raw));
  } catch {
    return null;
  }
  if (url.protocol === "https:") return url;
  if (url.protocol === "http:" && ["127.0.0.1", "localhost", "::1"].includes(url.hostname)) return url;
  return null;
}

async function fetchBytes(url: URL, limitBytes: number) {
  const response = await fetch(url, {
    redirect: "follow",
    signal: AbortSignal.timeout(120000),
    headers: { accept: "application/zip, application/octet-stream, application/json" },
  });
  if (!response.ok) throw Object.assign(new Error(`HTTP ${response.status}`), { code: "catalog_unavailable" });
  const declared = Number(response.headers.get("content-length") || 0);
  if (declared > limitBytes) throw Object.assign(new Error("the download is too large"), { code: "bundle_invalid" });
  const reader = response.body?.getReader();
  if (!reader) throw Object.assign(new Error("the download has no body"), { code: "catalog_unavailable" });
  const chunks: Buffer[] = [];
  let total = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    total += value.byteLength;
    if (total > limitBytes) {
      await reader.cancel().catch(() => {});
      throw Object.assign(new Error("the download is too large"), { code: "bundle_invalid" });
    }
    chunks.push(Buffer.from(value));
  }
  return Buffer.concat(chunks);
}

async function fetchCatalog(): Promise<Catalog> {
  const url = readableUrl(catalogUrl());
  if (!url) throw Object.assign(new Error("AI_SYSTEM6_CATALOG_URL is not an https URL"), { code: "catalog_unavailable" });
  const bytes = await fetchBytes(url, MAX_CATALOG_BYTES);
  let catalog;
  try {
    catalog = JSON.parse(bytes.toString("utf8"));
  } catch {
    throw Object.assign(new Error("the catalogue is not JSON"), { code: "catalog_unavailable" });
  }
  if (catalog?.catalogVersion !== 1 || !Array.isArray(catalog.apps)) {
    throw Object.assign(new Error("the catalogue is not catalogVersion 1"), { code: "catalog_unavailable" });
  }
  return catalog;
}

function decodeBase64(value: unknown, what: string) {
  if (typeof value !== "string" || !/^[A-Za-z0-9+/]*={0,2}$/.test(value) || value.length % 4 !== 0) {
    throw Object.assign(new Error(`${what} is not base64`), { code: "bundle_invalid" });
  }
  return Buffer.from(value, "base64");
}

/** A bundle as files in memory: a zip's entries or a folder's file list. */
function filesFromZip(bytes: Buffer): BundleFile[] {
  if (bytes.length > MAX_BUNDLE_BYTES) throw Object.assign(new Error("the bundle is too large"), { code: "bundle_invalid" });
  return readZip(bytes, { maxBytes: MAX_BUNDLE_BYTES, maxFiles: MAX_FILES }).files;
}

function decodeBundle(bundle: unknown): { files: BundleFile[]; source: string } {
  if (!bundle || typeof bundle !== "object" || Array.isArray(bundle)) {
    throw Object.assign(new Error("a bundle is required"), { code: "bundle_invalid" });
  }
  const { kind, data, files: list } = bundle as { kind?: unknown; data?: unknown; files?: unknown };
  if (kind === "zip") {
    return { files: filesFromZip(decodeBase64(data, "the zip")), source: "unpublished" };
  }
  if (kind === "folder") {
    if (!Array.isArray(list) || !list.length) {
      throw Object.assign(new Error("the folder is empty"), { code: "bundle_invalid" });
    }
    if (list.length > MAX_FILES) throw Object.assign(new Error("the folder has too many files"), { code: "bundle_invalid" });
    let total = 0;
    const files = list.map((file: { path?: unknown; data?: unknown } | null | undefined) => {
      const entry = safeEntryPath(file?.path);
      if (!entry) throw Object.assign(new Error(`"${file?.path}" is not a safe path inside the bundle`), { code: "bundle_invalid" });
      const data = decodeBase64(file?.data, entry);
      total += data.length;
      if (total > MAX_BUNDLE_BYTES) throw Object.assign(new Error("the bundle is too large"), { code: "bundle_invalid" });
      return { path: entry, data };
    });
    return { files, source: "unpublished" };
  }
  throw Object.assign(new Error("bundle.kind must be zip or folder"), { code: "bundle_invalid" });
}

/** Write a bundle into an empty staging tree; return the tree's own root. */
function unpack(files: BundleFile[], tree: string) {
  for (const file of files) {
    const target = path.join(tree, ...file.path.split("/"));
    if (!target.startsWith(`${tree}${path.sep}`)) {
      throw Object.assign(new Error("a bundle path escaped the staging folder"), { code: "bundle_invalid" });
    }
    fs.mkdirSync(path.dirname(target), { recursive: true });
    fs.writeFileSync(target, file.data);
  }
  const manifests = files.filter((file) => file.path === "app.manifest.json" || file.path.endsWith("/app.manifest.json"));
  if (!manifests.length) throw Object.assign(new Error("the bundle has no app.manifest.json"), { code: "bundle_invalid" });
  const root = manifests.find((file) => file.path === "app.manifest.json");
  if (root) return tree;
  const prefixes = new Set(manifests.map((file) => file.path.slice(0, file.path.length - "app.manifest.json".length)));
  if (prefixes.size !== 1) throw Object.assign(new Error("the bundle has more than one app"), { code: "bundle_invalid" });
  // prefixes.size is 1 here, so the first entry exists.
  const prefix = [...prefixes][0] as string;
  if (prefix.split("/").filter(Boolean).length !== 1) {
    throw Object.assign(new Error("the bundle nests its app too deeply"), { code: "bundle_invalid" });
  }
  // A release zip that wrapped dist/ in one folder: move that folder's
  // contents up, one entry at a time, so the staged root is the app root.
  const source = path.join(tree, prefix);
  for (const name of fs.readdirSync(source)) {
    fs.renameSync(path.join(source, name), path.join(tree, name));
  }
  fs.rmdirSync(source);
  return tree;
}

function windowsOf(manifest: AppManifest | null | undefined): ManifestWindow[] {
  return Array.isArray(manifest?.windows) ? (manifest.windows as ManifestWindow[]) : [];
}

function askedCapabilities(manifest: AppManifest) {
  const asked = new Set(windowsOf(manifest).flatMap((win) => (Array.isArray(win.capabilities) ? win.capabilities : [])));
  return CAPABILITIES.filter((name) => asked.has(name));
}

function askedServices(manifest: AppManifest) {
  const out: string[] = [];
  for (const win of windowsOf(manifest)) {
    for (const name of Array.isArray(win.services) ? win.services : []) {
      if (typeof name === "string" && name && !out.includes(name)) out.push(name);
    }
  }
  return out;
}

function treeWindows(manifest: AppManifest) {
  return windowsOf(manifest).map((win) => ({
    window: String(win.window || ""),
    app: String(win.app || win.window || ""),
    titleKey: String(win.titleKey || ""),
    capabilities: Array.isArray(win.capabilities) ? win.capabilities.map(String) : [],
    services: Array.isArray(win.services) ? win.services.map(String) : [],
  })).filter((win) => win.window);
}

function builtInIds() {
  return new Set((readLock(lockPath).apps || []).map((entry: { id?: unknown }) => entry.id));
}

function readManifestFrom(id: string): AppManifest | null {
  try {
    return JSON.parse(fs.readFileSync(path.join(appsRoot, id, "app.manifest.json"), "utf8"));
  } catch {
    return null;
  }
}

function builtInWindowNames() {
  const names = new Set<string>();
  for (const entry of (readLock(lockPath).apps || []) as Array<{ id: string }>) {
    for (const win of windowsOf(readManifestFrom(entry.id))) if (win.window) names.add(String(win.window));
  }
  return names;
}

function installedWindowNames(dir: string) {
  const names = new Set<string>();
  for (const record of readInstalled(dir).apps) {
    const manifest = readManifest(dir, record.id);
    for (const win of windowsOf(manifest)) if (win.window) names.add(String(win.window));
  }
  return names;
}

const checkLines = (checks: CheckSummary[]) => (Array.isArray(checks) ? checks : [])
  .flatMap((section) => (section.problems || []).map((problem) => `${section.name}: ${problem}`));

function cleanup(dir: string) {
  try { fs.rmSync(dir, { recursive: true, force: true }); } catch { /* already gone */ }
}

function writeStagingMeta(dir: string, meta: StagingMeta) {
  fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(path.join(dir, "staging.json"), `${JSON.stringify(meta, null, 2)}\n`, "utf8");
}

function readStagingMeta(dir: string): StagingMeta | null {
  try {
    const meta = JSON.parse(fs.readFileSync(path.join(dir, "staging.json"), "utf8"));
    return meta && typeof meta === "object" && typeof meta.stagingId === "string" ? meta : null;
  } catch {
    return null;
  }
}

function listPending(dir: string) {
  const root = stagingRoot(dir);
  if (!fs.existsSync(root)) return [];
  const pending: StagingMeta[] = [];
  for (const entry of fs.readdirSync(root, { withFileTypes: true })) {
    if (!entry.isDirectory()) continue;
    const location = path.join(root, entry.name);
    const meta = readStagingMeta(location);
    if (!meta) { cleanup(location); continue; }
    const age = Date.now() - Date.parse(String(meta.addedAt || 0));
    if (!Number.isFinite(age) || age > INSTALL_RETENTION_MS) { cleanup(location); continue; }
    pending.push(meta);
  }
  return pending.sort((a, b) => String(b.addedAt).localeCompare(String(a.addedAt)));
}

function stagingResponse(meta: StagingMeta) {
  return {
    ok: true,
    installed: false,
    stagingId: meta.stagingId,
    id: meta.id,
    version: meta.version,
    source: meta.source,
    name: meta.name,
    icon: meta.icon || null,
    capabilities: meta.capabilities,
    services: meta.services,
    windows: meta.windows,
    checks: meta.checks,
  };
}

async function stage({ files, source, catalogEntry }: { files: BundleFile[]; source: string; catalogEntry: CatalogApp | null }) {
  const dir = userAppsDir();
  fs.mkdirSync(stagingRoot(dir), { recursive: true });
  const stagingId = crypto.randomUUID();
  const location = stagingPath(dir, stagingId);
  const tree = path.join(location, "tree");
  fs.mkdirSync(tree, { recursive: true });
  try {
    unpack(files, tree);
    const manifest = readManifestFromTree(tree);
    if (!manifest) {
      throw Object.assign(new Error("the bundle has no readable app.manifest.json"), { code: "bundle_invalid" });
    }
    const id = String(manifest.id || "");
    if (!ID_PATTERN.test(id)) throw Object.assign(new Error(`"${id}" is not an app id`), { code: "bundle_invalid" });
    if (RESERVED_IDS.includes(id)) throw Object.assign(new Error(`"${id}" is a reserved id`), { code: "id_taken" });
    if (builtInIds().has(id)) throw Object.assign(new Error(`${id} is built into the desk`), { code: "builtin_protected" });
    if (installedApp(dir, id)) throw Object.assign(new Error(`${id} is already installed`), { code: "id_taken" });
    const takenWindows = new Set([...builtInWindowNames(), ...installedWindowNames(dir)]);
    const clash = treeWindows(manifest).find((win) => takenWindows.has(win.window));
    if (clash) throw Object.assign(new Error(`the window name "${clash.window}" is already in use`), { code: "window_taken" });

    const result = runCheck(tree, { log: () => {} });
    const checks = result.sections.map((section) => ({
      name: section.name,
      problems: section.problems,
      warnings: section.warnings || [],
    }));
    if (!result.ok) {
      throw Object.assign(new Error(checkLines(checks).slice(0, 3).join(" · ") || "the app did not pass its checks"), {
        code: "check_failed",
        detail: checkLines(checks).slice(0, 3).join(" · "),
      });
    }
    const meta = {
      stagingId,
      id,
      version: String(manifest.version || ""),
      source,
      name: {
        en: String(manifest.strings?.en?.app_title || manifest.strings?.en?.[String(treeWindows(manifest)[0]?.titleKey)] || id),
        zh: String(manifest.strings?.zh?.app_title || manifest.strings?.zh?.[String(treeWindows(manifest)[0]?.titleKey)] || id),
      },
      icon: manifestIcon(manifest),
      capabilities: askedCapabilities(manifest),
      services: askedServices(manifest),
      windows: treeWindows(manifest),
      checks,
      catalogue: catalogEntry ? { repo: catalogEntry.repo, tag: catalogEntry.tag, licence: catalogEntry.licence } : null,
      addedAt: new Date().toISOString(),
    };
    writeStagingMeta(location, meta);
    return meta;
  } catch (error) {
    cleanup(location);
    throw error;
  }
}

function readManifestFromTree(tree: string): AppManifest | null {
  try {
    const manifest = JSON.parse(fs.readFileSync(path.join(tree, "app.manifest.json"), "utf8"));
    return manifest && typeof manifest === "object" ? manifest : null;
  } catch {
    return null;
  }
}

/**
 * GET /api/apps/installed — built-ins from the lock plus installed user apps,
 * and every stage waiting for the writer's approval (the CLI leaves one).
 */
function handleAppsInstalled(_req: IncomingMessage, res: ServerResponse) {
  if (isPublicDeployment) return publicRefusal(res);
  const dir = userAppsDir();
  sendJson(res, 200, {
    ok: true,
    apps: [...listBuiltIns(lockPath, appsRoot), ...listUserApps(dir)],
    pending: listPending(dir),
  }, { "Cache-Control": "no-store" });
}

/** GET /api/apps/catalog — the public catalogue, same data as /sdk/catalog.json. */
async function handleAppsCatalog(_req: IncomingMessage, res: ServerResponse) {
  try {
    const catalog = await fetchCatalog();
    sendJson(res, 200, { ok: true, ...catalog }, { "Cache-Control": "no-store" });
  } catch (error) {
    refusal(res, 502, "catalog_unavailable", String((error as RouteError | null)?.message || error));
  }
}

/** POST /api/apps/install — stage a catalogue app or an uploaded bundle. */
async function handleAppsInstall(req: IncomingMessage, res: ServerResponse) {
  if (isPublicDeployment) return publicRefusal(res);
  let body;
  try {
    body = await readJsonBody(req, { limitBytes: MAX_JSON_BYTES });
  } catch (error) {
    return refusal(res, Number((error as RouteError | null)?.statusCode) || 400, "bundle_invalid", "The bundle could not be read.");
  }
  const catalogId = typeof body?.catalogId === "string" ? body.catalogId.trim() : "";
  if (catalogId && body?.bundle) return refusal(res, 400, "bundle_invalid", "Send a catalogue id or a bundle, not both.");
  try {
    if (catalogId) {
      const catalog = await fetchCatalog();
      const entry = catalog.apps.find((candidate) => candidate?.id === catalogId);
      if (!entry) return refusal(res, 404, "not_found", `${catalogId} is not in the catalogue.`);
      if (entry.builtIn === true) return refusal(res, 403, "builtin_protected", `${catalogId} is built into the desk.`);
      const dist = entry.dist;
      const distUrl = readableUrl(dist?.url);
      if (!dist || typeof dist.bytes !== "number" || !distUrl || !Number.isSafeInteger(dist.bytes) || !/^[a-f0-9]{64}$/.test(String(dist?.sha256 || ""))) {
        return refusal(res, 400, "catalog_unavailable", "The catalogue entry has no usable dist.zip.");
      }
      if (dist.bytes > MAX_BUNDLE_BYTES) return refusal(res, 400, "bundle_invalid", "The catalogue app is too large.");
      const bytes = await fetchBytes(distUrl, Math.min(MAX_BUNDLE_BYTES, dist.bytes + 1));
      if (bytes.length !== dist.bytes) {
        return refusal(res, 400, "hash_mismatch", `The download is ${bytes.length} bytes; the catalogue says ${dist.bytes}.`);
      }
      const sha256 = crypto.createHash("sha256").update(bytes).digest("hex");
      if (sha256 !== dist.sha256) return refusal(res, 400, "hash_mismatch", "The download does not match the catalogue's SHA-256.");
      const files = filesFromZip(bytes);
      const meta = await stage({ files, source: "catalog", catalogEntry: entry });
      return sendJson(res, 200, stagingResponse(meta), { "Cache-Control": "no-store" });
    }
    const bundle = decodeBundle(body?.bundle);
    const meta = await stage({ files: bundle.files, source: bundle.source, catalogEntry: null });
    return sendJson(res, 200, stagingResponse(meta), { "Cache-Control": "no-store" });
  } catch (error) {
    const err = error as RouteError | null;
    const code = ["bundle_invalid", "hash_mismatch", "check_failed", "id_taken", "builtin_protected", "window_taken", "catalog_unavailable"].includes(String(err?.code))
      ? String(err?.code)
      : "bundle_invalid";
    const status = code === "builtin_protected" ? 403
      : code === "catalog_unavailable" || code === "hash_mismatch" || code === "check_failed" ? 400
        : code === "id_taken" || code === "window_taken" ? 409
          : 400;
    return refusal(res, status, code, err?.detail || err?.message || "The bundle was refused.");
  }
}

/** POST /api/apps/install/confirm — the writer's approval: move the stage in. */
async function handleAppsInstallConfirm(req: IncomingMessage, res: ServerResponse) {
  if (isPublicDeployment) return publicRefusal(res);
  let body;
  try {
    body = await readJsonBody(req, { limitBytes: 1024 * 1024 });
  } catch {
    return refusal(res, 400, "bundle_invalid", "The approval could not be read.");
  }
  const stagingId = String(body?.stagingId || "");
  const location = stagingPath(userAppsDir(), stagingId);
  const meta = location ? readStagingMeta(location) : null;
  if (!location || !meta) return refusal(res, 404, "staging_not_found", "That app is no longer waiting for approval.");
  const approvedCapabilities = [...new Set<string>((Array.isArray(body?.capabilities) ? body.capabilities : []).map(String))];
  const approvedServices = [...new Set<string>((Array.isArray(body?.services) ? body.services : []).map(String))];
  const unknownCapability = approvedCapabilities.find((name) => !meta.capabilities.includes(name));
  if (unknownCapability) {
    return refusal(res, 400, "capability_not_requested", `${unknownCapability} was not requested by this app.`);
  }
  const unknownService = approvedServices.find((name) => !meta.services.includes(name));
  if (unknownService) {
    return refusal(res, 400, "capability_not_requested", `${unknownService} was not requested by this app.`);
  }
  if (approvedServices.length && !approvedCapabilities.includes("services")) {
    return refusal(res, 400, "capability_not_requested", "Services need the services capability.");
  }
  const dir = userAppsDir();
  if (builtInIds().has(meta.id)) return refusal(res, 403, "builtin_protected", `${meta.id} is built into the desk.`);
  if (installedApp(dir, meta.id)) return refusal(res, 409, "id_taken", `${meta.id} is already installed.`);
  const destination = userAppPath(dir, meta.id);
  if (!destination || fs.existsSync(destination)) return refusal(res, 409, "id_taken", `${meta.id} is already installed.`);
  const tree = path.join(location, "tree");
  if (!fs.existsSync(path.join(tree, "app.manifest.json"))) {
    cleanup(location);
    return refusal(res, 400, "bundle_invalid", "The staged tree is gone.");
  }
  try {
    fs.mkdirSync(dir, { recursive: true });
    fs.renameSync(tree, destination);
  } catch (_error) {
    return refusal(res, 500, "internal", "The app could not be moved into place.");
  }
  try {
    const hash = treeSha256(destination);
    const record = readInstalled(dir);
    record.apps = record.apps.filter((entry: { id?: unknown }) => entry.id !== meta.id);
    record.apps.push({
      id: meta.id,
      version: meta.version,
      source: meta.source === "catalog" ? "catalog" : "unpublished",
      sha256: hash.treeSha256,
      capabilities: approvedCapabilities,
      services: approvedServices,
      installedAt: new Date().toISOString(),
    });
    writeInstalled(dir, record);
  } catch (_error) {
    try { fs.renameSync(destination, tree); } catch { /* the stage stays where it can be retried */ }
    return refusal(res, 500, "internal", "The app could not be recorded.");
  }
  cleanup(location);
  const app = listUserApps(dir).find((entry: { id?: unknown }) => entry.id === meta.id) || null;
  return sendJson(res, 200, { ok: true, installed: true, app }, { "Cache-Control": "no-store" });
}

/** POST /api/apps/remove — user apps only; a built-in answers 403. */
async function handleAppsRemove(req: IncomingMessage, res: ServerResponse) {
  if (isPublicDeployment) return publicRefusal(res);
  let body;
  try {
    body = await readJsonBody(req, { limitBytes: 64 * 1024 });
  } catch {
    return refusal(res, 400, "bundle_invalid", "The request could not be read.");
  }
  const id = String(body?.id || "");
  if (!ID_PATTERN.test(id)) return refusal(res, 400, "not_found", "That is not an app id.");
  if (builtInIds().has(id)) return refusal(res, 403, "builtin_protected", `${id} is built into the desk and cannot be removed.`);
  const dir = userAppsDir();
  const record = installedApp(dir, id);
  if (!record) return refusal(res, 404, "not_found", `${id} is not a user app.`);
  const destination = userAppPath(dir, id);
  try {
    fs.rmSync(destination, { recursive: true, force: true });
  } catch (_error) {
    return refusal(res, 500, "internal", "The app could not be removed.");
  }
  try {
    const installed = readInstalled(dir);
    installed.apps = installed.apps.filter((entry: { id?: unknown }) => entry.id !== id);
    writeInstalled(dir, installed);
  } catch (_error) {
    return refusal(res, 500, "internal", "The app was removed but its record could not be.");
  }
  return sendJson(res, 200, { ok: true, id }, { "Cache-Control": "no-store" });
}

/**
 * POST /api/apps/optional { id, remove? } — an optional pinned app (ruling
 * S17: the GPL games). They are in the lock like every built-in, so this is
 * not an install of unknown bytes: when the bundle carries the tree there is
 * nothing to do, and when it does not, the catalogue's dist.zip is downloaded,
 * checked against the catalogue's hash and then against the lock's tree hash,
 * and kept under .pinned/<id>. The frame it runs in is the pinned one.
 */
async function handleAppsOptional(req: IncomingMessage, res: ServerResponse) {
  if (isPublicDeployment) return publicRefusal(res);
  let body;
  try {
    body = await readJsonBody(req, { limitBytes: 64 * 1024 });
  } catch {
    return refusal(res, 400, "bundle_invalid", "The request could not be read.");
  }
  const id = String(body?.id || "");
  const lockEntry = (readLock(lockPath).apps || []).find((app: { id?: unknown; optional?: unknown } | null) => app?.id === id && app.optional === true);
  if (!ID_PATTERN.test(id) || !lockEntry) return refusal(res, 404, "not_found", `${id} is not an optional app.`);
  const dir = userAppsDir();
  const pinned = pinnedAppPath(dir, id);
  const bundled = fs.existsSync(path.join(appsRoot, id, "app.manifest.json"));
  if (body?.remove === true) {
    try {
      fs.rmSync(pinned, { recursive: true, force: true });
    } catch {
      return refusal(res, 500, "internal", "The app could not be removed.");
    }
    return sendJson(res, 200, { ok: true, id, removed: true }, { "Cache-Control": "no-store" });
  }
  if (bundled || fs.existsSync(path.join(pinned, "app.manifest.json"))) {
    return sendJson(res, 200, { ok: true, id, present: true, downloaded: false }, { "Cache-Control": "no-store" });
  }
  const temporary = path.join(dir, ".pinned", `.${id}.${crypto.randomUUID()}`);
  try {
    const catalog = await fetchCatalog();
    const dist = catalog.apps.find((candidate) => candidate?.id === id)?.dist;
    const distUrl = readableUrl(dist?.url);
    if (!dist || typeof dist.bytes !== "number" || !distUrl || !Number.isSafeInteger(dist.bytes) || !/^[a-f0-9]{64}$/.test(String(dist?.sha256 || ""))) {
      return refusal(res, 400, "catalog_unavailable", "The catalogue entry has no usable dist.zip.");
    }
    if (dist.bytes > MAX_BUNDLE_BYTES) return refusal(res, 400, "bundle_invalid", "The catalogue app is too large.");
    const bytes = await fetchBytes(distUrl, Math.min(MAX_BUNDLE_BYTES, dist.bytes + 1));
    if (bytes.length !== dist.bytes || crypto.createHash("sha256").update(bytes).digest("hex") !== dist.sha256) {
      return refusal(res, 400, "hash_mismatch", "The download does not match the catalogue.");
    }
    fs.mkdirSync(temporary, { recursive: true });
    unpack(filesFromZip(bytes), temporary);
    if (treeSha256(temporary).treeSha256 !== lockEntry.treeSha256) {
      cleanup(temporary);
      return refusal(res, 400, "hash_mismatch", "The download is not the tree apps.lock.json pins.");
    }
    fs.rmSync(pinned, { recursive: true, force: true });
    fs.renameSync(temporary, pinned);
    return sendJson(res, 200, { ok: true, id, present: true, downloaded: true }, { "Cache-Control": "no-store" });
  } catch (error) {
    cleanup(temporary);
    const err = error as RouteError | null;
    const code = ["bundle_invalid", "hash_mismatch", "catalog_unavailable"].includes(String(err?.code)) ? String(err?.code) : "catalog_unavailable";
    return refusal(res, 400, code, err?.message || "The app could not be downloaded.");
  }
}

export {
  catalogUrl,
  fetchCatalog,
  handleAppsOptional,
  handleAppsCatalog,
  handleAppsInstall,
  handleAppsInstallConfirm,
  handleAppsInstalled,
  handleAppsRemove,
  MAX_BUNDLE_BYTES,
};
