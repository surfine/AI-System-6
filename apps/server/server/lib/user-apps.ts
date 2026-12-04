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



import crypto from "node:crypto";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

const INSTALLED_FILE = "installed.json";
const INSTALLED_VERSION = 1;
const STAGING_DIR = ".staging";
// Optional pinned apps the bundle leaves out (ruling S17): the downloaded,
// hash-checked tree of each lives here, beside the writer's own apps.
const PINNED_DIR = ".pinned";
const ID_PATTERN = /^[a-z][a-z0-9-]{1,40}$/;

/** One app in installed.json. Only `id` is checked on read; the rest is as written. */
interface InstalledAppRecord {
  id: string;
  version?: unknown;
  source?: unknown;
  sha256?: unknown;
  capabilities?: unknown;
  services?: unknown;
  installedAt?: unknown;
  [key: string]: unknown;
}

interface InstalledRecord {
  installedVersion: number;
  apps: InstalledAppRecord[];
}

/** app.manifest.json as this module reads it: untrusted JSON, every field checked at use. */
interface UserAppManifest {
  id?: unknown;
  version?: unknown;
  icon?: unknown;
  windows?: unknown;
  strings?: Record<string, Record<string, unknown> | undefined>;
  [key: string]: unknown;
}

interface ManifestWindowEntry {
  window?: unknown;
  app?: unknown;
  titleKey?: unknown;
  capabilities?: unknown;
  services?: unknown;
}

/** Where a user app lives, from AI_SYSTEM6_USER_APPS_DIR or the platform default. */
function userAppsDir(env: NodeJS.ProcessEnv = process.env, platform: string = process.platform, home: string = os.homedir()): string {
  const configured = String(env.AI_SYSTEM6_USER_APPS_DIR || "").trim();
  if (configured) return path.resolve(configured);
  return platform === "darwin"
    ? path.join(home, "Library", "Application Support", "AI System 6", "apps")
    : path.join(home, ".ai-system-6", "apps");
}

function installedPath(dir: string): string {
  return path.join(dir, INSTALLED_FILE);
}

/** The installed.json record, or an empty one when the file is absent or not readable. */
function readInstalled(dir: string): InstalledRecord {
  const empty: InstalledRecord = { installedVersion: INSTALLED_VERSION, apps: [] };
  try {
    const parsed = JSON.parse(fs.readFileSync(installedPath(dir), "utf8"));
    if (!parsed || typeof parsed !== "object" || !Array.isArray(parsed.apps)) return empty;
    return {
      installedVersion: Number(parsed.installedVersion) || INSTALLED_VERSION,
      apps: parsed.apps.filter((entry: { id?: unknown } | null) => entry && typeof entry.id === "string" && ID_PATTERN.test(entry.id)),
    };
  } catch {
    return empty;
  }
}

function writeInstalled(dir: string, record: InstalledRecord): void {
  fs.mkdirSync(dir, { recursive: true });
  const temporary = `${installedPath(dir)}.${process.pid}.${Date.now()}.tmp`;
  fs.writeFileSync(temporary, `${JSON.stringify(record, null, 2)}\n`, "utf8");
  fs.renameSync(temporary, installedPath(dir));
}

function installedApp(dir: string, id: unknown): InstalledAppRecord | null {
  return readInstalled(dir).apps.find((entry) => entry.id === id) || null;
}

/** Is this id an installed user app (not a built-in, not a pending stage)? */
function isUserApp(id: unknown, dir: string = userAppsDir()): boolean {
  return Boolean(installedApp(dir, id));
}

function userAppPath(dir: string, id: unknown): string {
  if (!ID_PATTERN.test(String(id || ""))) return "";
  return path.join(dir, id as string); // the pattern test passed, so id is a string
}

/** Where an optional pinned app's downloaded tree lives. */
function pinnedAppPath(dir: string, id: unknown): string {
  if (!ID_PATTERN.test(String(id || ""))) return "";
  return path.join(dir, PINNED_DIR, id as string); // the pattern test passed, so id is a string
}

function stagingRoot(dir: string): string {
  return path.join(dir, STAGING_DIR);
}

function stagingPath(dir: string, stagingId: unknown): string {
  if (!/^[a-f0-9-]{36}$/.test(String(stagingId || ""))) return "";
  return path.join(stagingRoot(dir), stagingId as string); // the pattern test passed, so it is a string
}

function listFiles(dir: string, ignore: Set<string> = new Set(["node_modules", ".git", STAGING_DIR])): string[] {
  const out: string[] = [];
  const walk = (current: string) => {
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
function treeSha256(dir: string): { treeSha256: string; files: number; bytes: number } {
  const lines: string[] = [];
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

function manifestName(raw: unknown, fallback: unknown): { en: string; zh: string } {
  const manifest = raw as UserAppManifest | null | undefined;
  const strings = manifest?.strings || {};
  const first = (Array.isArray(manifest?.windows) ? manifest.windows[0] : null) as ManifestWindowEntry | null | undefined;
  const key = first?.titleKey;
  // A property lookup converts the key to a string anyway; String() says so to the checker.
  return {
    en: String(strings.en?.app_title || (key ? strings.en?.[String(key)] : "") || fallback || "App"),
    zh: String(strings.zh?.app_title || (key ? strings.zh?.[String(key)] : "") || strings.en?.app_title || (key ? strings.en?.[String(key)] : "") || fallback || "App"),
  };
}

function manifestIcon(manifest: unknown): string | null {
  const icon = (manifest as UserAppManifest | null | undefined)?.icon;
  if (typeof icon !== "string" || !icon) return null;
  // An icon is a path inside the app's own tree, never a URL or a traversal.
  if (/^(?:[a-z]+:|\/)/i.test(icon) || icon.includes("..") || icon.includes("\\")) return null;
  return icon;
}

/** The window summary the desk's generated admission needs, from the manifest. */
function manifestWindows(raw: unknown): Array<{ window: string; app: string; titleKey: string; capabilities: string[]; services: string[] }> {
  const manifest = raw as UserAppManifest | null | undefined;
  if (!Array.isArray(manifest?.windows)) return [];
  return (manifest.windows as Array<ManifestWindowEntry | null>)
    .filter((win): win is ManifestWindowEntry & { window: string } => Boolean(win) && typeof win?.window === "string")
    .map((win) => ({
      window: win.window,
      app: typeof win.app === "string" ? win.app : win.window,
      titleKey: typeof win.titleKey === "string" ? win.titleKey : "",
      capabilities: Array.isArray(win.capabilities) ? win.capabilities.map(String) : [],
      services: Array.isArray(win.services) ? win.services.map(String) : [],
    }));
}

function readManifest(dir: string, id: unknown): UserAppManifest | null {
  try {
    const manifest = JSON.parse(fs.readFileSync(path.join(userAppPath(dir, id), "app.manifest.json"), "utf8"));
    return manifest && typeof manifest === "object" ? manifest : null;
  } catch {
    return null;
  }
}

/** Installed user apps, each with the manifest facts the desk needs. */
function listUserApps(dir: string = userAppsDir()) {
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
function listBuiltIns(lockPath: string, appsRoot: string) {
  let lock;
  try {
    lock = JSON.parse(fs.readFileSync(lockPath, "utf8"));
  } catch {
    return [];
  }
  return ((Array.isArray(lock?.apps) ? lock.apps : []) as Array<{ id?: unknown; optional?: unknown }>).map((entry) => {
    let manifest: UserAppManifest | null = null;
    try {
      // A non-string id throws in path.join and lands in the catch, as it always did.
      manifest = JSON.parse(fs.readFileSync(path.join(appsRoot, entry.id as string, "app.manifest.json"), "utf8"));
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

export type { InstalledAppRecord, InstalledRecord, UserAppManifest };
export {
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
