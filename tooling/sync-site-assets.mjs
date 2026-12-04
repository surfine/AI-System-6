// Sync the official-site icon set from the canonical theme assets.
//
// The site (site/) is deployed as a direct upload to Cloudflare Pages and
// must stay self-contained. This script is the single source for every
// theme icon the site uses: it copies each icon from apps/desktop/assets/themes/<era>/
// into site/img/themes/<era>/ under a stable name, so the site never keeps
// hand-copied art that can drift from the app.
//
// Run: node tooling/sync-site-assets.mjs        (add --check for CI dry run)

import { readSource, sourceExists } from "./lib/desk-source.mjs";
import { copyFileSync, existsSync, mkdirSync, readFileSync, readdirSync, rmSync, statSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { SITE_ICON_ERAS, SITE_ICON_NAMES } from "./site-assets-manifest.mjs";

const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const require = createRequire(import.meta.url);
const sharp = require("sharp");
const themesRoot = path.join(repoRoot, "apps", "desktop", "assets", "themes");
const siteThemesRoot = path.join(repoRoot, "site", "img", "themes");

// One deployed file per era per icon: the smallest source that still renders
// sharp at the site's display sizes (32 px CSS, 2x displays). Classic and
// Platinum render pixelated on purpose, so their native small sizes win.

const checkOnly = process.argv.includes("--check");
const missing = [];
const drift = [];
const planned = new Map(); // era -> Set of expected file names

function filesMatch(left, right) {
  return sourceExists(left) && sourceExists(right) && readSource(left).equals(readSource(right));
}

async function siteAssetBytes(sourcePath, extension) {
  if (extension !== "webp") return readSource(sourcePath);
  // The app keeps full-colour masters. The official site displays these at at
  // most 64 CSS px, so a deterministic 256-colour PNG preserves the 128 px
  // Retina canvas and alpha edge while keeping the direct-upload site inside
  // its 4 MiB payload budget. Lossless WebP then stores exactly those
  // same palette pixels and alpha values in fewer bytes.
  const palette = await sharp(sourcePath).png({ palette: true, quality: 100, compressionLevel: 9, effort: 10 }).toBuffer();
  return sharp(palette).webp({ lossless: true, effort: 6 }).toBuffer();
}

for (const [era, source] of Object.entries(SITE_ICON_ERAS)) {
  const outDir = path.join(siteThemesRoot, era);
  if (!checkOnly) mkdirSync(outDir, { recursive: true });
  planned.set(era, new Set());
  for (const name of SITE_ICON_NAMES) {
    const from = path.join(themesRoot, source.pattern(name));
    const outName = `${name}.${source.ext}`;
    planned.get(era).add(outName);
    if (!sourceExists(from)) {
      missing.push(`${era}: ${source.pattern(name)}`);
      continue;
    }
    const to = path.join(outDir, outName);
    const expectedBytes = await siteAssetBytes(from, source.ext);
    if (checkOnly) {
      if (!sourceExists(to) || !expectedBytes.equals(readSource(to))) drift.push(path.relative(repoRoot, to));
    } else {
      writeFileSync(to, expectedBytes);
    }
  }
}

// Remove synced files whose manifest entry is gone, so deletions propagate.
if (!checkOnly && sourceExists(siteThemesRoot)) {
  for (const era of readdirSync(siteThemesRoot)) {
    const eraDir = path.join(siteThemesRoot, era);
    if (!statSync(eraDir).isDirectory()) continue;
    const expected = planned.get(era);
    for (const file of readdirSync(eraDir)) {
      if (!expected || !expected.has(file)) rmSync(path.join(eraDir, file));
    }
    if (!expected) rmSync(eraDir, { recursive: true });
  }
}

if (checkOnly && sourceExists(siteThemesRoot)) {
  for (const era of readdirSync(siteThemesRoot)) {
    const eraDir = path.join(siteThemesRoot, era);
    if (!statSync(eraDir).isDirectory()) {
      drift.push(path.relative(repoRoot, eraDir));
      continue;
    }
    const expected = planned.get(era);
    for (const file of readdirSync(eraDir)) {
      if (!expected || !expected.has(file)) drift.push(path.relative(repoRoot, path.join(eraDir, file)));
    }
  }
}

// App identity icons (favicon, Apple touch icon) come from the same source
// as the packaged app's.
const appIconDir = path.join(repoRoot, "apps", "desktop", "assets", "app-icon");
for (const file of ["app-icon-180.png", "app-icon-192.png"]) {
  const from = path.join(appIconDir, file);
  if (!sourceExists(from)) { missing.push(`app-icon: ${file}`); continue; }
  const to = path.join(repoRoot, "site", "img", file);
  if (checkOnly) {
    if (!filesMatch(from, to)) drift.push(path.relative(repoRoot, to));
  } else {
    copyFileSync(from, to);
  }
}

// The Classic faces (Chicago, ChiKareGo2, Monaco): the app, the site and the
// blog draw the same bytes, and the source is the vendor/system.css-reference
// submodule at its pinned commit (owner ruling 6, 2026-11-22,
// internal/plans/CLIO-UNIFY-WORKLINE-2026-11-22.md). Asap is Platinum's own
// subset and stays outside this check.
const classicFontDir = path.join(repoRoot, "vendor", "system.css-reference", "fonts");
for (const file of ["ChicagoFLF.woff2", "ChiKareGo2.woff2", "monaco.woff2"]) {
  const from = path.join(classicFontDir, file);
  if (!sourceExists(from)) { missing.push(`vendor/system.css-reference/fonts/${file} (git submodule update --init --recursive)`); continue; }
  const to = path.join(repoRoot, "site", "fonts", file);
  if (checkOnly) {
    if (!filesMatch(from, to)) drift.push(path.relative(repoRoot, to));
  } else {
    copyFileSync(from, to);
  }
}

if (missing.length) {
  console.error("sync-site-assets: missing sources:\n  " + missing.join("\n  "));
  process.exit(1);
}

if (drift.length) {
  console.error("sync-site-assets: generated site assets are stale:\n  " + drift.sort().join("\n  "));
  console.error("Run npm run site:sync and commit the result.");
  process.exit(1);
}

let total = 0;
let bytes = 0;
for (const era of Object.keys(SITE_ICON_ERAS)) {
  const eraDir = path.join(siteThemesRoot, era);
  if (!sourceExists(eraDir)) continue;
  for (const file of readdirSync(eraDir)) {
    total += 1;
    bytes += statSync(path.join(eraDir, file)).size;
  }
}
console.log(
  `sync-site-assets: ${checkOnly ? "verified" : "synced"} ${SITE_ICON_NAMES.length} icons × ${Object.keys(SITE_ICON_ERAS).length} eras, 3 Classic fonts` +
  (checkOnly ? "" : ` → ${total} files, ${(bytes / 1024).toFixed(0)} KB`)
);
