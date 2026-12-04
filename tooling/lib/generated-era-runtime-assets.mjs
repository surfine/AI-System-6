import { readSource, sourceExists } from "./desk-source.mjs";
import { createHash } from "node:crypto";
import { existsSync, readFileSync, readdirSync, statSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { ICON_IDS } from "./icon-family-inventory.mjs";
import { ADDED_APP_ICON_IDS } from "./added-app-icon-inventory.mjs";

export const GENERATED_COMPATIBILITY_MANIFEST_ERAS = Object.freeze(["aqua", "snow-leopard", "yosemite"]);
export const THEME_LAB_PACKAGED_ERAS = Object.freeze(["system-7", "aqua", "snow-leopard", "yosemite", "big-sur", "liquid-glass", "nextstep"]);
const COMPLETE_ICON_IDS = Object.freeze([...ICON_IDS, ...ADDED_APP_ICON_IDS]);
const EXTENDED_ICON_IDS = Object.freeze([
  "micropolis", "openttd", "doom", "bonsaiCity", "lightroom", "imagePromptStudio",
  "rootline", "joyride", "mingwen", "clioWrite", "typecycle",
]);
// Standalone PNGs referenced outside the complete per-era icon-family globs.
// Aqua/Snow sprites remain compatibility artifacts; contextual icon dispatch
// reads the 16/32/128 family PNGs packaged by themeLabPackagedAssetReport().
export const THEME_STANDALONE_PNG_PATHS = Object.freeze([
  "apps/desktop/assets/themes/platinum/azul-tile.png",
  "apps/desktop/assets/themes/aqua/aqua-sprite.png",
  "apps/desktop/assets/themes/snow-leopard/snow-leopard-sprite.png",
  "apps/desktop/assets/themes/aqua/lamp-close-edited.png",
  "apps/desktop/assets/themes/aqua/lamp-close.png",
  "apps/desktop/assets/themes/aqua/lamp-disabled.png",
  "apps/desktop/assets/themes/aqua/lamp-minimize.png",
  "apps/desktop/assets/themes/aqua/lamp-zoom.png",
  "apps/desktop/assets/themes/tiger/lamp-close-edited.png",
  "apps/desktop/assets/themes/tiger/lamp-close.png",
  "apps/desktop/assets/themes/tiger/lamp-disabled.png",
  "apps/desktop/assets/themes/tiger/lamp-inactive.png",
  "apps/desktop/assets/themes/tiger/lamp-minimize.png",
  "apps/desktop/assets/themes/tiger/lamp-zoom.png",
  "apps/desktop/assets/themes/snow-leopard/lamp-close.png",
  "apps/desktop/assets/themes/snow-leopard/lamp-disabled.png",
  "apps/desktop/assets/themes/snow-leopard/lamp-inactive.png",
  "apps/desktop/assets/themes/snow-leopard/lamp-minimize.png",
  "apps/desktop/assets/themes/snow-leopard/lamp-zoom.png",
  "apps/desktop/assets/themes/lion/lamp-close.png",
  "apps/desktop/assets/themes/lion/lamp-disabled.png",
  "apps/desktop/assets/themes/lion/lamp-inactive.png",
  "apps/desktop/assets/themes/lion/lamp-minimize.png",
  "apps/desktop/assets/themes/lion/lamp-zoom.png",
  "apps/desktop/assets/themes/yosemite/lamp-close.png",
  "apps/desktop/assets/themes/yosemite/lamp-disabled.png",
  "apps/desktop/assets/themes/yosemite/lamp-glyph-close.png",
  "apps/desktop/assets/themes/yosemite/lamp-glyph-minimize.png",
  "apps/desktop/assets/themes/yosemite/lamp-glyph-zoom.png",
  "apps/desktop/assets/themes/yosemite/lamp-inactive.png",
  "apps/desktop/assets/themes/yosemite/lamp-minimize.png",
  "apps/desktop/assets/themes/yosemite/lamp-zoom.png",
  "apps/desktop/assets/themes/big-sur/lamp-close.png",
  "apps/desktop/assets/themes/big-sur/lamp-disabled.png",
  "apps/desktop/assets/themes/big-sur/lamp-glyph-close.png",
  "apps/desktop/assets/themes/big-sur/lamp-glyph-minimize.png",
  "apps/desktop/assets/themes/big-sur/lamp-glyph-zoom.png",
  "apps/desktop/assets/themes/big-sur/lamp-inactive.png",
  "apps/desktop/assets/themes/big-sur/lamp-minimize.png",
  "apps/desktop/assets/themes/big-sur/lamp-zoom.png",
  "apps/desktop/assets/themes/liquid-glass/lamp-close.png",
  "apps/desktop/assets/themes/liquid-glass/lamp-disabled.png",
  "apps/desktop/assets/themes/liquid-glass/lamp-glyph-close.png",
  "apps/desktop/assets/themes/liquid-glass/lamp-glyph-minimize.png",
  "apps/desktop/assets/themes/liquid-glass/lamp-glyph-zoom.png",
  "apps/desktop/assets/themes/liquid-glass/lamp-inactive.png",
  "apps/desktop/assets/themes/liquid-glass/lamp-minimize.png",
  "apps/desktop/assets/themes/liquid-glass/lamp-zoom.png",
  "apps/desktop/assets/themes/lion/lamp-fullscreen.png",
]);

const moduleDirectory = dirname(fileURLToPath(import.meta.url));

function readCompletionEras(repositoryRoot) {
  return JSON.parse(readFileSync(join(repositoryRoot, "apps/desktop/assets/themes/completion-icon-extension.json"), "utf8")).eras;
}

export function generatedEraCompatibilityManifestReport(repositoryRoot = resolve(moduleDirectory, "../..")) {
  const completion = readCompletionEras(repositoryRoot);
  return GENERATED_COMPATIBILITY_MANIFEST_ERAS.map((eraId) => {
    const themeRoot = join(repositoryRoot, "apps/desktop/assets/themes", eraId);
    const manifestPath = join(themeRoot, `${eraId}-icon-manifest.json`);
    const manifest = JSON.parse(readSource(manifestPath, "utf8"));
    const entries = Object.entries(manifest);
    const tiers = new Set();
    const files = [];

    for (const [iconId, relativePath] of entries) {
      const match = new RegExp(`^icons/${iconId}-(\\d+)\\.png$`).exec(relativePath);
      if (!match) throw new Error(`${eraId}/${iconId}: compatibility manifest path is not a same-object PNG tier: ${relativePath}`);
      tiers.add(Number(match[1]));
      const absolutePath = join(themeRoot, relativePath);
      if (!sourceExists(absolutePath)) throw new Error(`${eraId}/${iconId}: compatibility asset is missing: ${relativePath}`);
      files.push({
        iconId,
        relativePath: `assets/themes/${eraId}/${relativePath}`,
        bytes: statSync(absolutePath).size,
      });
    }

    if (entries.length !== COMPLETE_ICON_IDS.length || COMPLETE_ICON_IDS.some((id) => !Object.hasOwn(manifest, id))) {
      throw new Error(`${eraId}: compatibility manifest must preserve the base 56 objects and include the three supplemental applications`);
    }
    if (tiers.size !== 1) throw new Error(`${eraId}: compatibility manifest mixes tiers: ${[...tiers].join(", ")}`);
    const [tier] = tiers;
    const pattern = `assets/themes/${eraId}/icons/*-${tier}.png`;
    const matchedNames = readdirSync(join(themeRoot, "icons"))
      .filter((name) => name.endsWith(`-${tier}.png`))
      .sort();
    const manifestNames = files.map((entry) => entry.relativePath.split("/").at(-1)).sort();
    const completionNames = Object.values(completion[eraId]?.icons || {})
      .map((entry) => entry.sizes?.[tier]?.split("/").at(-1)).filter(Boolean);
    const extensionNames = new Set([...EXTENDED_ICON_IDS.map((id) => `${id}-${tier}.png`), ...completionNames]);
    const unexpectedNames = matchedNames.filter((name) => !manifestNames.includes(name) && !extensionNames.has(name));
    const missingNames = [...manifestNames, ...completionNames].filter((name) => !matchedNames.includes(name));
    if (unexpectedNames.length || missingNames.length) {
      throw new Error(`${eraId}: ${pattern} does not match the base manifest assets and declared extensions`);
    }

    return {
      eraId,
      tier,
      pattern,
      files,
      bytes: files.reduce((sum, entry) => sum + entry.bytes, 0),
    };
  });
}

/**
 * Every PNG that the packaged Theme Lab can request.
 *
 * The contextual desktop renderer and Theme Lab both request files from these
 * complete families. The separate 32 px manifests are compatibility mappings,
 * not the authoritative runtime-size selector.
 */
/**
 * The partial-appearance coverage statement, read from the ledger that also
 * feeds the provenance matrix: `independentIconIds` is which objects own the
 * era's own artwork, and `runtimeObjectCount` is the denominator both reports
 * must share. Two hard-coded copies of "three applications" is how a batch of
 * authored object art keeps being reported as a fallback.
 */
const continuityCoverage = new Map();
function nextstepCoverage(repositoryRoot) {
  if (!continuityCoverage.has(repositoryRoot)) {
    const ledger = JSON.parse(readSource(join(repositoryRoot, "apps/desktop/assets/themes/icon-system-continuity.json"), "utf8"));
    continuityCoverage.set(repositoryRoot, ledger.runtimeCoverageByEra?.nextstep || {});
  }
  return continuityCoverage.get(repositoryRoot);
}

export function themeLabPackagedAssetReport(repositoryRoot = resolve(moduleDirectory, "../..")) {
  const completion = readCompletionEras(repositoryRoot);
  return THEME_LAB_PACKAGED_ERAS.map((eraId) => {
    const themeRoot = join(repositoryRoot, "apps/desktop/assets/themes", eraId);
    const familyPath = join(themeRoot, `${eraId}-icon-family.json`);
    const family = JSON.parse(readFileSync(familyPath, "utf8"));
    const supplement = completion[eraId]?.icons || {};
    family.icons = { ...family.icons, ...supplement };
    // Big Sur's family is complete. NeXTSTEP's is partial by design, and which
    // objects own artwork is stated once, in the continuity ledger's
    // runtimeCoverageByEra scope -- the same list the provenance matrix reads.
    // Keeping it here as a second hard-coded trio is how a batch of real
    // object art ends up reported as "the other 56 use Classic".
    const independentIds = eraId === "big-sur" ? [...COMPLETE_ICON_IDS, ...Object.keys(supplement)]
      : eraId === "nextstep" ? [...new Set([...(nextstepCoverage(repositoryRoot).independentIconIds || []), ...Object.keys(supplement)])]
        : null;
    if (independentIds) {
      const declaredIds = Object.keys(family.icons || {});
      if (declaredIds.length !== independentIds.length || independentIds.some((id) => !Object.hasOwn(family.icons || {}, id))) {
        throw new Error(`${eraId}: expected exactly ${independentIds.length} independent icon families`);
      }
    }
    const files = [];
    const expectedNames = new Set();

    for (const [iconId, entry] of Object.entries(family.icons || {})) {
      const declared = eraId === "liquid-glass" ? entry.appearanceSizes : entry.sizes;
      if (independentIds) {
        const expected = [16, 32, 64, 128].map((size) => `icons/${iconId}-${size}.png`).sort();
        const actual = Object.values(declared || {}).sort();
        if (JSON.stringify(actual) !== JSON.stringify(expected)) {
          throw new Error(`${eraId}/${iconId}: independent artwork requires exactly 16/32/64/128 default-only PNG tiers`);
        }
      }
      for (const relativePath of Object.values(declared || {})) {
        const match = new RegExp(`^icons/${iconId}-(?:\\d+)(?:-(?:default|dark|clear))?\\.png$`).exec(relativePath);
        if (!match) throw new Error(`${eraId}/${iconId}: Theme Lab asset is not a same-object PNG: ${relativePath}`);
        const name = relativePath.split("/").at(-1);
        if (expectedNames.has(name)) continue;
        expectedNames.add(name);
        const absolutePath = join(themeRoot, relativePath);
        if (!sourceExists(absolutePath)) throw new Error(`${eraId}/${iconId}: Theme Lab asset is missing: ${relativePath}`);
        const bytes = readSource(absolutePath);
        files.push({
          iconId,
          relativePath: `assets/themes/${eraId}/${relativePath}`,
          bytes: bytes.length,
          sha256: createHash("sha256").update(bytes).digest("hex"),
        });
      }
    }

    const packagedNames = readdirSync(join(themeRoot, "icons"))
      .filter((name) => name.endsWith(".png"))
      .sort();
    for (const name of packagedNames) {
      const extensionId = EXTENDED_ICON_IDS.find((id) => name.startsWith(`${id}-`));
      if (independentIds || !extensionId || expectedNames.has(name)) continue;
      expectedNames.add(name);
      const absolutePath = join(themeRoot, "icons", name);
      const bytes = readSource(absolutePath);
      files.push({
        iconId: extensionId,
        relativePath: `assets/themes/${eraId}/icons/${name}`,
        bytes: bytes.length,
        sha256: createHash("sha256").update(bytes).digest("hex"),
      });
    }
    const declaredNames = [...expectedNames].sort();
    if (JSON.stringify(packagedNames) !== JSON.stringify(declaredNames)) {
      throw new Error(`${eraId}: the broad package glob and complete-family ledger do not name the same PNG set`);
    }

    return {
      eraId,
      pattern: `apps/desktop/assets/themes/${eraId}/icons/*.png`,
      ...(independentIds ? {
        independentObjectCount: independentIds.length,
        tiers: [16, 32, 64, 128],
        // A partial appearance reports what it falls back to. Once every object
        // is authored, saying "falls back to classic" would be a claim about
        // nothing, so the fields are left out rather than printed as zero.
        ...(eraId === "nextstep"
          && (nextstepCoverage(repositoryRoot).runtimeObjectCount || ICON_IDS.length) - independentIds.length > 0
          ? {
            fallbackEra: "classic",
            fallbackObjectCount: (nextstepCoverage(repositoryRoot).runtimeObjectCount || ICON_IDS.length) - independentIds.length,
          }
          : {}),
      } : {}),
      files: files.sort((left, right) => left.relativePath.localeCompare(right.relativePath)),
      bytes: files.reduce((sum, entry) => sum + entry.bytes, 0),
    };
  });
}

export function themeStandalonePackagedAssets(repositoryRoot = resolve(moduleDirectory, "../..")) {
  return THEME_STANDALONE_PNG_PATHS.map((packagePath) => {
    const absolutePath = join(repositoryRoot, packagePath);
    if (!sourceExists(absolutePath)) throw new Error(`Standalone theme PNG is missing: ${packagePath}`);
    const bytes = readSource(absolutePath);
    return {
      packagePath,
      packagePattern: `${packagePath.slice(0, packagePath.lastIndexOf("/"))}/*.png`,
      relativePath: packagePath.replace(/^apps\/desktop\//, ""),
      bytes: bytes.length,
      sha256: createHash("sha256").update(bytes).digest("hex"),
    };
  });
}
