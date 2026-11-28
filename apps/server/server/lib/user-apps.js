// The writer's own apps: the folder outside the repository where installed
// user apps live, its installed.json record, and the small filesystem facts
// the installer and the static server share.
//
// Nothing here is a database and nothing is cached across a change of the
// folder: the record is read when asked, so an install or a remove is visible
// on the next request. The folder itself is the only state the local desk
// keeps for Get More (plan ruling S12).
//
// Never log or return the folder path: it is under the writer's home.

"use strict";

const crypto = require("node:crypto");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");

const INSTALLED_FILE = "installed.json";
const INSTALLED_VERSION = 1;
const STAGING_DIR = ".staging";
// Optional pinned apps the bundle leaves out (ruling S17): the downloaded,
// hash-checked tree of each lives here, beside the writer's own apps.
const PINNED_DIR = ".pinned";
const ID_PATTERN = /^[a-z][a-z0-9-]{1,40}$/;

/** Where a user app lives, from AI_SYSTEM6_USER_APPS_DIR or the platform default. */
function userAppsDir(env = process.env, platform = process.platform, home = os.homedir()) {
  const configured = String(env.AI_SYSTEM6_USER_APPS_DIR || "").trim();
  if (configured) return path.resolve(configured);
  return platform === "darwin"
    ? path.join(home, "Library", "Application Support", "AI System 6", "apps")
    : path.join(home, ".ai-system-6", "apps");
}

function installedPath(dir) {
  return path.join(dir, INSTALLED_FILE);
}

/** The installed.json record, or an empty one when the file is absent or not readable. */
function readInstalled(dir) {
  const empty = { installedVersion: INSTALLED_VERSION, apps: [] };
  try {
    const parsed = JSON.parse(fs.readFileSync(installedPath(dir), "utf8"));
    if (!parsed || typeof parsed !== "object" || !Array.isArray(parsed.apps)) return empty;
    return {
      installedVersion: Number(parsed.installedVersion) || INSTALLED_VERSION,
      apps: parsed.apps.filter((entry) => entry && typeof entry.id === "string" && ID_PATTERN.test(entry.id)),
    };
  } catch {
    return empty;
  }
}

function writeInstalled(dir, record) {
  fs.mkdirSync(dir, { recursive: true });
  const temporary = `${installedPath(dir)}.${process.pid}.${Date.now()}.tmp`;
  fs.writeFileSync(temporary, `${JSON.stringify(record, null, 2)}\n`, "utf8");
  fs.renameSync(temporary, installedPath(dir));
}

function installedApp(dir, id) {
  return readInstalled(dir).apps.find((entry) => entry.id === id) || null;
}

/** Is this id an installed user app (not a built-in, not a pending stage)? */
function isUserApp(id, dir = userAppsDir()) {
  return Boolean(installedApp(dir, id));
}

function userAppPath(dir, id) {
  if (!ID_PATTERN.test(String(id || ""))) return "";
  return path.join(dir, id);
}

/** Where an optional pinned app's downloaded tree lives. */
function pinnedAppPath(dir, id) {
  if (!ID_PATTERN.test(String(id || ""))) return "";
  return path.join(dir, PINNED_DIR, id);
}

function stagingRoot(dir) {
  return path.join(dir, STAGING_DIR);
}

function stagingPath(dir, stagingId) {
  if (!/^[a-f0-9-]{36}$/.test(String(stagingId || ""))) return "";
  return path.join(stagingRoot(dir), stagingId);
}

function listFiles(dir, ignore = new Set(["node_modules", ".git", STAGING_DIR])) {
  const out = [];
  const walk = (current) => {
    for (const name of fs.readdirSync(current).sort()) {
      if (ignore.has(name)) continue;
      const full = path.join(current, name);
      const stat = fs.statSync(full);
      if (stat.isDirectory()) walk(full);
      else if (stat.isFile()) out.push(full);
    }
  };
  if (fs.existsSync(dir)) walk(dir);
  return out;
}

/**
 * SHA-256 of a tree, by the same rule tooling/apps/lib.mjs uses: one sorted
 * line per file, `relative-path<TAB>sha256-of-its-bytes`.
 */
function treeSha256(dir) {
  const lines = [];
  let bytes = 0;
  for (const file of listFiles(dir)) {
    const data = fs.readFileSync(file);
    bytes += data.length;
    const relative = path.relative(dir, file).split(path.sep).join("/");
    lines.push(`${relative}\t${crypto.createHash("sha256").update(data).digest("hex")}\n`);
  }
  lines.sort();
  return {
    treeSha256: crypto.createHash("sha256").update(lines.join("")).digest("hex"),
    files: lines.length,
    bytes,
  };
}

function manifestName(manifest, fallback) {
  const strings = manifest?.strings || {};
  const first = Array.isArray(manifest?.windows) ? manifest.windows[0] : null;
  const key = first?.titleKey;
  return {
    en: String(strings.en?.app_title || (key ? strings.en?.[key] : "") || fallback || "App"),
    zh: String(strings.zh?.app_title || (key ? strings.zh?.[key] : "") || strings.en?.app_title || (key ? strings.en?.[key] : "") || fallback || "App"),
  };
}

function manifestIcon(manifest) {
  const icon = manifest?.icon;
  if (typeof icon !== "string" || !icon) return null;
  // An icon is a path inside the app's own tree, never a URL or a traversal.
  if (/^(?:[a-z]+:|\/)/i.test(icon) || icon.includes("..") || icon.includes("\\")) return null;
  return icon;
}

/** The window summary the desk's generated admission needs, from the manifest. */
function manifestWindows(manifest) {
  if (!Array.isArray(manifest?.windows)) return [];
  return manifest.windows
    .filter((win) => win && typeof win.window === "string")
    .map((win) => ({
      window: win.window,
      app: typeof win.app === "string" ? win.app : win.window,
      titleKey: typeof win.titleKey === "string" ? win.titleKey : "",
      capabilities: Array.isArray(win.capabilities) ? win.capabilities.map(String) : [],
      services: Array.isArray(win.services) ? win.services.map(String) : [],
    }));
}

function readManifest(dir, id) {
  try {
    const manifest = JSON.parse(fs.readFileSync(path.join(userAppPath(dir, id), "app.manifest.json"), "utf8"));
    return manifest && typeof manifest === "object" ? manifest : null;
  } catch {
    return null;
  }
}

/** Installed user apps, each with the manifest facts the desk needs. */
function listUserApps(dir = userAppsDir()) {
  return readInstalled(dir).apps.map((record) => {
    const manifest = readManifest(dir, record.id);
    return {
      id: record.id,
      version: String(record.version || ""),
      builtIn: false,
      source: record.source === "catalog" ? "catalog" : "unpublished",
      capabilities: Array.isArray(record.capabilities) ? record.capabilities.map(String) : [],
      services: Array.isArray(record.services) ? record.services.map(String) : [],
      installedAt: String(record.installedAt || ""),
      sha256: String(record.sha256 || ""),
      name: manifestName(manifest, record.id),
      icon: manifestIcon(manifest),
      windows: manifestWindows(manifest),
    };
  });
}

/** Built-ins come from the lock; the manifest supplies a name when it carries one. */
function listBuiltIns(lockPath, appsRoot) {
  let lock;
  try {
    lock = JSON.parse(fs.readFileSync(lockPath, "utf8"));
  } catch {
    return [];
  }
  return (Array.isArray(lock?.apps) ? lock.apps : []).map((entry) => {
    let manifest = null;
    try {
      manifest = JSON.parse(fs.readFileSync(path.join(appsRoot, entry.id, "app.manifest.json"), "utf8"));
    } catch {
      manifest = null;
    }
    return {
      id: entry.id,
      version: String(manifest?.version || ""),
      optional: entry.optional === true,
      builtIn: true,
      source: "builtin",
      name: manifestName(manifest, entry.id),
      icon: manifestIcon(manifest),
    };
  });
}

module.exports = {
  ID_PATTERN,
  INSTALLED_FILE,
  INSTALLED_VERSION,
  STAGING_DIR,
  installedApp,
  installedPath,
  isUserApp,
  listBuiltIns,
  listFiles,
  listUserApps,
  pinnedAppPath,
  manifestIcon,
  manifestName,
  manifestWindows,
  readInstalled,
  readManifest,
  stagingPath,
  stagingRoot,
  treeSha256,
  userAppPath,
  userAppsDir,
  writeInstalled,
};
