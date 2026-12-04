// The app catalogue: site/sdk/catalog.json, generated from a checked-in list
// of repositories and the manifest each pinned tag carries. Never hand-edit
// the JSON; edit packages/app-kit/catalog-sources.json and run this script
// (or node tooling/sdk/build-sdk-site.mjs, which calls buildCatalog()).
//
//   node tooling/sdk/build-catalog.mjs           write site/sdk/catalog.json
//   node tooling/sdk/build-catalog.mjs --check   fail if it is stale
//
// The apps that ship with the desk are builtIn: true and carry no dist.
// A catalogue-only app is not pinned: its source entry says builtIn: false,
// names its release asset (dist: { url, bytes, sha256 }) and names the
// manifest of that tag as a path in this repository (manifest: "packages/
// <id>/public/app.manifest.json"), since there is no vendored tree to read.
//
// The manifest read here is the pinned tree's own manifest: apps.lock.json
// proved that tree came from the tag named beside it, so this stays offline
// and deterministic while still being the tag's manifest.

import { readSource, sourceExists } from "../lib/desk-source.mjs";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

import { CAPABILITIES } from "../../packages/ais6-app/src/manifest.mjs";

const root = join(dirname(fileURLToPath(import.meta.url)), "..", "..");
const sourcesPath = join(root, "packages/app-kit/catalog-sources.json");
const lockPath = join(root, "apps/desktop/apps.lock.json");
const appsRoot = join(root, "apps/desktop/apps");
const outputPath = join(root, "site/sdk/catalog.json");

const ID_PATTERN = /^[a-z][a-z0-9-]{1,40}$/;
const SHA256_PATTERN = /^[a-f0-9]{64}$/;

function readJson(path) {
  return JSON.parse(readSource(path, "utf8"));
}

function refuse(message) {
  throw new Error(`catalog: ${message}`);
}

/** The name a manifest already carries; the source list covers what it does not. */
function manifestName(manifest, source) {
  const strings = manifest.strings || {};
  const firstTitleKey = manifest.windows?.[0]?.titleKey;
  const en = strings.en?.app_title || (firstTitleKey ? strings.en?.[firstTitleKey] : "");
  const zh = strings.zh?.app_title || (firstTitleKey ? strings.zh?.[firstTitleKey] : "");
  return {
    en: String(en || source.name?.en || source.id),
    zh: String(zh || source.name?.zh || source.name?.en || source.id),
  };
}

function uniqueCapabilities(manifest) {
  const asked = new Set((manifest.windows || []).flatMap((win) => (Array.isArray(win.capabilities) ? win.capabilities : [])));
  return CAPABILITIES.filter((name) => asked.has(name));
}

function uniqueServices(manifest) {
  const out = [];
  for (const win of manifest.windows || []) {
    for (const name of Array.isArray(win.services) ? win.services : []) {
      if (typeof name === "string" && name && !out.includes(name)) out.push(name);
    }
  }
  return out;
}

function validateDist(source, dist) {
  if (!dist || typeof dist !== "object" || Array.isArray(dist)) refuse(`${source.id}: dist must be { url, bytes, sha256 }`);
  if (typeof dist.url !== "string" || !/^https:\/\/[^\s]+$/.test(dist.url)) refuse(`${source.id}: dist.url must be an https URL`);
  if (!Number.isSafeInteger(dist.bytes) || dist.bytes <= 0) refuse(`${source.id}: dist.bytes must be a positive integer`);
  if (!SHA256_PATTERN.test(String(dist.sha256 || ""))) refuse(`${source.id}: dist.sha256 must be 64 lower-case hex characters`);
  return { url: dist.url, bytes: dist.bytes, sha256: dist.sha256 };
}

export function buildCatalog(options = {}) {
  const sourcesFile = options.sourcesPath || sourcesPath;
  const lockFile = options.lockPath || lockPath;
  const appsDir = options.appsRoot || appsRoot;
  const sources = readJson(sourcesFile);
  const lock = readJson(lockFile);
  if (sources.sourcesVersion !== 1) refuse("packages/app-kit/catalog-sources.json must be sourcesVersion 1");
  if (!Array.isArray(sources.apps) || !sources.apps.length) refuse("catalog-sources.json lists no apps");
  // Catalogue = lock: every app pinned in apps.lock.json must be listed, and
  // every built-in listed must still be pinned (the map below refuses that).
  for (const entry of lock.apps || []) {
    const id = String(entry?.id || "");
    if (!id || !entry.tag) continue;
    if (!sources.apps.some((source) => String(source.id || "") === id)) {
      refuse(`${id} is pinned in apps.lock.json but has no entry in catalog-sources.json`);
    }
  }
  const seen = new Set();
  const apps = sources.apps.map((source) => {
    const id = String(source.id || "");
    if (!ID_PATTERN.test(id)) refuse(`"${id}" is not an app id`);
    if (seen.has(id)) refuse(`${id} is listed twice`);
    seen.add(id);
    if (!/^[A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+$/.test(String(source.repo || ""))) refuse(`${id}: repo must be owner/name`);
    if (!/^v\d+\.\d+\.\d+(?:-[0-9A-Za-z.-]+)?$/.test(String(source.tag || ""))) refuse(`${id}: tag must be v<semver>`);
    if (typeof source.licence !== "string" || !source.licence.trim()) refuse(`${id}: licence is required`);
    if (!source.summary?.en || !source.summary?.zh) refuse(`${id}: summary needs en and zh`);
    if (!source.name?.en || !source.name?.zh) refuse(`${id}: name needs en and zh`);

    const lockEntry = lock.apps.find((entry) => entry.id === id) || null;
    if (lockEntry && (lockEntry.repo !== source.repo || lockEntry.tag !== source.tag)) {
      refuse(`${id}: catalog-sources.json says ${source.repo}@${source.tag}, apps.lock.json pins ${lockEntry.repo}@${lockEntry.tag}`);
    }
    if (!lockEntry && source.builtIn !== false) refuse(`${id}: not pinned in apps.lock.json, so it must say builtIn: false and name a dist`);
    let manifestPath = join(appsDir, id, "app.manifest.json");
    if (!lockEntry) {
      const named = String(source.manifest || "");
      if (!named || /^(?:[a-z]+:|\/)/i.test(named) || named.includes("..")) refuse(`${id}: a catalogue-only app must name its manifest as a path in this repository`);
      manifestPath = join(options.root || root, named);
      if (!sourceExists(manifestPath)) refuse(`${id}: no manifest at ${named}`);
    } else if (!sourceExists(manifestPath)) {
      refuse(`${id}: no pinned tree at apps/desktop/apps/${id}/app.manifest.json`);
    }
    const manifest = readJson(manifestPath);
    if (manifest.id !== id) refuse(`${id}: the pinned manifest says id ${manifest.id}`);
    if (String(manifest.version) !== source.tag.slice(1)) refuse(`${id}: manifest version ${manifest.version} is not tag ${source.tag}`);

    // An optional pinned app (ruling S17: the GPL games) is in the lock but is
    // not part of the desk a person first meets: it is listed as installable,
    // with the dist.zip a desk whose bundle leaves it out downloads.
    const optional = lockEntry?.optional === true;
    const builtIn = Boolean(lockEntry) && !optional;
    const entry = {
      id,
      name: manifestName(manifest, source),
      summary: { en: String(source.summary.en), zh: String(source.summary.zh) },
      repo: source.repo,
      tag: source.tag,
      version: String(manifest.version),
      licence: source.licence,
      protocol: Number(manifest.protocol),
      kit: String(manifest.kit),
      capabilities: uniqueCapabilities(manifest),
      services: uniqueServices(manifest),
      icon: typeof manifest.icon === "string" && manifest.icon ? manifest.icon : (source.icon || null),
      builtIn,
    };
    if (optional) entry.optional = true;
    if (!builtIn) entry.dist = validateDist(source, source.dist);
    return entry;
  });
  return { catalogVersion: 1, apps };
}

export function catalogText(options = {}) {
  return `${JSON.stringify(buildCatalog(options), null, 2)}\n`;
}

function main() {
  try {
    const text = catalogText();
    if (process.argv.includes("--check")) {
      if (!sourceExists(outputPath) || readSource(outputPath, "utf8") !== text) {
        console.log("NO  site/sdk/catalog.json is stale. Run node tooling/sdk/build-catalog.mjs");
        process.exitCode = 1;
        return;
      }
      console.log(`OK  site/sdk/catalog.json matches packages/app-kit/catalog-sources.json (${buildCatalog().apps.length} apps)`);
      return;
    }
    mkdirSync(dirname(outputPath), { recursive: true });
    writeFileSync(outputPath, text);
    console.log(`OK  wrote site/sdk/catalog.json (${buildCatalog().apps.length} apps)`);
  } catch (error) {
    console.log(`NO  ${error.message}`);
    process.exitCode = 1;
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) main();
