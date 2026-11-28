#!/usr/bin/env node
// Builds the Apple-hosted Background Assets archive of the built-in model pack
// (ClioModelKit AssetPackDelivery). The app bundle carries no weights; the
// archive is uploaded to App Store Connect as an on-demand asset pack and the
// app fetches it only after the writer agrees to the size.
//
//   node tooling/build-model-asset-pack.mjs --pack-dir <dir> --out <file.aar> [--manifest <json>] [--skip-hash]
//
// <dir> holds the pack's files at the pinned revision (a Hugging Face
// snapshot of prism-ml/Ternary-Bonsai-2-4B-mlx-2bit@dff2caaa23fa). Every file
// the manifest names is checked against the expected sizes and SHA-256 below,
// which must equal ModelCatalog.bonsai (BonsaiAssetPackTests in ClioModelKit
// holds the two together), before `xcrun ba-package` runs. No network, no
// upload: uploading needs the owner's App Store Connect account.

import { createHash } from "node:crypto";
import { createReadStream, existsSync, readFileSync, statSync } from "node:fs";
import { execFileSync } from "node:child_process";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const repoRoot = join(dirname(fileURLToPath(import.meta.url)), "..");
const arg = (name, fallback) => {
  const i = process.argv.indexOf(`--${name}`);
  return i > 0 && process.argv[i + 1] && !process.argv[i + 1].startsWith("--") ? process.argv[i + 1] : fallback;
};

// Platforms: the manifest lists iOS only. macOS comes back only after the App
// Store Connect app record (Apple ID 6840159033) carries the macOS platform;
// uploading a manifest that names a platform the record lacks is rejected with
// ITMS-91139 (version 1, 2026-11-28).
export const PLATFORMS = Object.freeze(["iOS"]);

// ModelCatalog.bonsai's files (sizes from the HF API at the pinned revision).
export const EXPECTED = Object.freeze({
  "LICENSE": { bytes: 10_174 },
  "NOTICE.txt": { bytes: 409 },
  "chat_template.jinja": { bytes: 7_756 },
  "config.json": { bytes: 29_911 },
  "generation_config.json": { bytes: 201 },
  "model.safetensors": { bytes: 1_871_365_704, sha256: "432f48d0edcb8da2e6a4e0c96078588362397e2603e7fdea99957babfe968259" },
  "tokenizer.json": { bytes: 12_807_982, sha256: "5f9e4d4901a92b997e463c1f46055088b6cca5ca61a6522d1b9f64c4bb81cb42" },
  "tokenizer_config.json": { bytes: 16_710 },
});

const sha256 = (file) => new Promise((done, fail) => {
  const hash = createHash("sha256");
  createReadStream(file).on("data", (chunk) => hash.update(chunk)).on("error", fail).on("end", () => done(hash.digest("hex")));
});

async function main() {
  const packDir = arg("pack-dir", "");
  const out = arg("out", "");
  const manifestPath = resolve(arg("manifest", join(repoRoot, "platform/apple/AssetPacks/bonsai-2-4b-ternary.json")));
  if (!packDir || !out) {
    console.error("usage: node tooling/build-model-asset-pack.mjs --pack-dir <dir> --out <file.aar> [--manifest <json>] [--skip-hash]");
    process.exit(2);
  }
  const manifest = JSON.parse(readFileSync(manifestPath, "utf8"));
  const sources = manifest.fileSelectors.map((selector) => selector.fileSource);
  const missing = Object.keys(EXPECTED).filter((name) => !sources.includes(name));
  const extra = sources.filter((name) => !Object.hasOwn(EXPECTED, name));
  if (missing.length || extra.length) throw new Error(`manifest and catalogue disagree: missing ${missing.join(", ") || "none"}, extra ${extra.join(", ") || "none"}`);
  if (JSON.stringify(manifest.platforms) !== JSON.stringify(PLATFORMS)) throw new Error(`manifest platforms ${JSON.stringify(manifest.platforms)}, expected ${JSON.stringify(PLATFORMS)} (see PLATFORMS)`);
  for (const [name, want] of Object.entries(EXPECTED)) {
    const file = join(packDir, name);
    if (!existsSync(file)) throw new Error(`${name} is not in ${packDir}`);
    const bytes = statSync(file).size;
    if (bytes !== want.bytes) throw new Error(`${name}: ${bytes} bytes, expected ${want.bytes}`);
    if (want.sha256 && !process.argv.includes("--skip-hash")) {
      const got = await sha256(file);
      if (got !== want.sha256) throw new Error(`${name}: SHA-256 ${got}, expected ${want.sha256}`);
    }
    console.log(`ok ${name} ${bytes}${want.sha256 ? " sha256" : ""}`);
  }
  execFileSync("xcrun", ["ba-package", "evaluate", manifestPath], { cwd: packDir, stdio: "inherit" });
  execFileSync("xcrun", ["ba-package", "package", manifestPath, "--output-path", resolve(out)], { cwd: packDir, stdio: "inherit" });
  console.log(`wrote ${resolve(out)} (${statSync(resolve(out)).size} bytes)`);
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  main().catch((error) => {
    console.error(String(error?.message || error));
    process.exit(1);
  });
}
