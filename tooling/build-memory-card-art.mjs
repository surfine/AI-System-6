#!/usr/bin/env node
// Memory Cards card faces.
//
// The twelve product photographs are tracked at
// tooling/icon-generation/completion/memory-cards and were drawn once at
// 1254 px with roughly 80% object framing and a genuinely transparent
// background. The game shows a face at 48 px, so this builder writes the
// matching 2x 96 px transparent PNG for each card. Only scale and colour
// space change: the master's framing, lighting and contact shadow stay put,
// which leaves the deck's coloured border visible around the object.
//
// Usage: node tooling/build-memory-card-art.mjs [--check]
//   --check  rebuild in memory and fail if any committed PNG differs.

import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import sharp from "sharp";

const root = dirname(dirname(fileURLToPath(import.meta.url)));
const sourceDir = join(root, "tooling/icon-generation/completion/memory-cards");
const outputDir = join(root, "apps/desktop/assets/icons/memory-cards");
const FACE_SIZE = 96;

// The card keys in apps/desktop/app/core/config.js, and the release allowlist
// in tooling/web-release-manifest.mjs. Keep this list explicit: a stray file
// in the source directory must not silently become a runtime asset.
export const MEMORY_CARD_ART_IDS = Object.freeze([
  "adb-mouse",
  "apple-ii",
  "applecd-sc",
  "keyboard",
  "laserwriter",
  "lisa",
  "mac-128k",
  "mac-portable",
  "newton",
  "pippin",
  "powerbook-100",
  "quicktake",
]);

async function renderFace(id) {
  const source = join(sourceDir, `${id}.png`);
  if (!existsSync(source)) throw new Error(`Missing Memory Cards master: ${source}`);

  const metadata = await sharp(source).metadata();
  if (!metadata.width || metadata.width !== metadata.height) {
    throw new Error(`Memory Cards master is not square: ${source}`);
  }
  if (metadata.width < FACE_SIZE) {
    throw new Error(`Memory Cards master is smaller than ${FACE_SIZE}px: ${source}`);
  }
  if (!metadata.hasAlpha) throw new Error(`Memory Cards master has no alpha channel: ${source}`);

  return sharp(source)
    .resize(FACE_SIZE, FACE_SIZE, {
      fit: "contain",
      kernel: "lanczos3",
      background: { r: 0, g: 0, b: 0, alpha: 0 },
    })
    .toColourspace("srgb")
    .ensureAlpha()
    .png({ compressionLevel: 9, palette: false })
    .toBuffer();
}

export async function buildMemoryCardArt({ check = false } = {}) {
  // Build every face before writing one: a missing master cannot leave a
  // half-rebuilt deck behind.
  const faces = [];
  for (const id of MEMORY_CARD_ART_IDS) faces.push([id, await renderFace(id)]);

  if (!check) mkdirSync(outputDir, { recursive: true });
  let differences = 0;
  for (const [id, png] of faces) {
    const target = join(outputDir, `${id}.png`);
    if (check) {
      if (!existsSync(target) || !readFileSync(target).equals(png)) {
        differences += 1;
        console.error(`NO  ${id}.png differs from the master-derived build`);
      }
    } else {
      writeFileSync(target, png);
    }
  }

  if (check && differences) {
    console.error(`Memory Cards artwork: ${differences} file(s) differ; run node tooling/build-memory-card-art.mjs`);
    process.exitCode = 1;
    return;
  }
  console.log(`${check ? "OK  checked" : "Built"} ${MEMORY_CARD_ART_IDS.length} Memory Cards faces at ${FACE_SIZE} px`);
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  await buildMemoryCardArt({ check: process.argv.includes("--check") });
}
