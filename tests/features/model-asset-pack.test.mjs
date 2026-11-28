// The built-in model reaches an App Store build as an Apple-hosted Background
// Assets asset pack (ClioModelKit AssetPackDelivery), never in the app bundle.
// Three files describe the same pack and must agree: the catalogue
// (ModelCatalog.swift, what the writer consents to), the asset-pack manifest
// (platform/apple/AssetPacks/bonsai-2-4b-ternary.json, what ba-package packs)
// and the packaging script's expected sizes and hashes.

import { createFeatureTest, root } from "../helpers/feature-test-harness.mjs";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { EXPECTED, PLATFORMS } from "../../tooling/build-model-asset-pack.mjs";

const test = createFeatureTest("model-asset-pack");
const catalog = readFileSync(join(root, "platform/apple/ClioModelKit/Sources/ClioModelKit/ModelCatalog.swift"), "utf8");
const manifest = JSON.parse(readFileSync(join(root, "platform/apple/AssetPacks/bonsai-2-4b-ternary.json"), "utf8"));

// ModelFile(path: "x", bytes: 1_000[, sha256: "…"]) lines of the one curated pack.
const files = Object.fromEntries([...catalog.matchAll(/ModelFile\(\s*path: "([^"]+)", bytes: ([\d_]+)(?:,\s*sha256: "([0-9a-f]{64})")?\)/g)]
  .map((m) => [m[1], { bytes: Number(m[2].replace(/_/g, "")), ...(m[3] ? { sha256: m[3] } : {}) }]));

test.assert(Object.keys(files).length === 8 && catalog.includes('bonsaiID = "bonsai-2-4b-ternary"'), "the catalogue names one pack of eight files");
test.assert(JSON.stringify(files) === JSON.stringify(EXPECTED), "the packaging script expects exactly the catalogue's files, sizes and hashes");
test.assert(manifest.assetPackID === "bonsai-2-4b-ternary", "the asset pack's id is the pack id AssetPackDelivery asks for");
test.assert(JSON.stringify(manifest.downloadPolicy) === JSON.stringify({ onDemand: {} }),
  "on demand only: nothing is fetched at install, before the writer agrees to the size");
test.assert(JSON.stringify(manifest.fileSelectors.map((s) => s.fileSource).sort()) === JSON.stringify(Object.keys(files).sort()),
  "the manifest packs exactly the catalogue's files");
test.assert(manifest.fileSelectors.every((s) => s.fileDestination === `bonsai-2-4b-ternary/${s.fileSource}`),
  "each file lands under <pack id>/, where AssetPackDelivery.path(of:in:) looks");
// macOS returns only once the App Store Connect app record carries macOS
// (ITMS-91139 rejected version 1 for naming it).
test.assert(JSON.stringify(manifest.platforms) === JSON.stringify(["iOS"]) && JSON.stringify(PLATFORMS) === JSON.stringify(["iOS"]),
  "iOS only, matching the App Store Connect app record");
test.assert(!("userInfo" in manifest), "no userInfo (Apple-hosted packs reject it)");
const delivery = readFileSync(join(root, "platform/apple/ClioModelKit/Sources/ClioModelKit/AssetPackDelivery.swift"), "utf8");
test.assert(/"\\\(pack\.id\)\/\\\(file\.path\)"/.test(delivery), "AssetPackDelivery reads files at <pack id>/<file>");
test.assert(/guard consent\.covers\(pack\) else \{ throw DownloadError\.consentMissing \}/.test(delivery),
  "the asset-pack download needs the same exact-size consent as the Hugging Face one");

test.finish();
