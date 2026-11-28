// RealityKit's object-mode studio light as an equirectangular .hdr for CMF Studio's `?light=rk` (macOS only).
//
// AR Quick Look and a non-AR ARView light a model with CoreRE's studio_lighting_objectmode.reibl: a grey HDR cube
// (a round key, arc strips, posts, a floor) prefiltered as specmap.ktx (KTX1, RGBA16F, 128 px, 8 mips). This copies
// mip 0 into three.js's equirectangular convention, in camera space (the viewer looks down -Z), so the studio can
// use it as its environment. The output is a macOS system resource: it is written into the package's public assets
// for local work and is git-ignored; it does not ship.
//
//   node tooling/cmf-realitykit-ibl.mjs [--width 512]

import fs from "node:fs/promises";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const SOURCE =
  "/System/Library/PrivateFrameworks/CoreRE.framework/Versions/A/Resources/studio_lighting_objectmode_specmap.ktx";
const OUTPUT = path.join(root, "packages", "cmf-studio", "public", "assets", "environment", "rk-objectmode.hdr");

function halfToFloat(h) {
  const s = h & 0x8000 ? -1 : 1;
  const e = (h >> 10) & 0x1f;
  const f = h & 0x3ff;
  if (e === 0) return s * 2 ** -14 * (f / 1024);
  if (e === 31) return f ? Number.NaN : s * Number.POSITIVE_INFINITY;
  return s * 2 ** (e - 15) * (1 + f / 1024);
}

/** Mip 0 of a KTX1 RGBA16F cube: six faces of size x size RGB floats, in GL face order (+X -X +Y -Y +Z -Z). */
export function readCubeMip0(buffer) {
  const view = new DataView(buffer.buffer, buffer.byteOffset, buffer.byteLength);
  const size = view.getUint32(12 + 4 * 6, true);
  const keyValueBytes = view.getUint32(12 + 4 * 12, true);
  let offset = 64 + keyValueBytes + 4;
  const faces = [];
  for (let face = 0; face < 6; face += 1) {
    const rgb = new Float32Array(size * size * 3);
    for (let i = 0; i < size * size; i += 1) {
      for (let c = 0; c < 3; c += 1) rgb[i * 3 + c] = halfToFloat(view.getUint16(offset + (i * 4 + c) * 2, true));
    }
    faces.push(rgb);
    offset += size * size * 8;
  }
  return { size, faces };
}

/** Radiance at a direction, nearest texel, GL cube conventions. */
export function sampleCube({ size, faces }, x, y, z) {
  const ax = Math.abs(x);
  const ay = Math.abs(y);
  const az = Math.abs(z);
  let face;
  let sc;
  let tc;
  let ma;
  if (ax >= ay && ax >= az) [face, sc, tc, ma] = x > 0 ? [0, -z, -y, ax] : [1, z, -y, ax];
  else if (ay > ax && ay >= az) [face, sc, tc, ma] = y > 0 ? [2, x, z, ay] : [3, x, -z, ay];
  else [face, sc, tc, ma] = z > 0 ? [4, x, -y, az] : [5, -x, -y, az];
  const s = Math.min(size - 1, Math.max(0, Math.round(((sc / ma + 1) / 2) * size - 0.5)));
  const t = Math.min(size - 1, Math.max(0, Math.round(((tc / ma + 1) / 2) * size - 0.5)));
  const i = (t * size + s) * 3;
  return [faces[face][i], faces[face][i + 1], faces[face][i + 2]];
}

/** Equirectangular RGBE (.hdr) in three's convention: u = atan2(z, x) / 2pi + 0.5, top row is +Y. */
export function toRadianceHdr(cube, width) {
  const height = width / 2;
  const pixels = Buffer.alloc(width * height * 4);
  for (let row = 0; row < height; row += 1) {
    const lat = (0.5 - (row + 0.5) / height) * Math.PI;
    for (let col = 0; col < width; col += 1) {
      const phi = ((col + 0.5) / width - 0.5) * 2 * Math.PI;
      const rgb = sampleCube(cube, Math.cos(lat) * Math.cos(phi), Math.sin(lat), Math.cos(lat) * Math.sin(phi));
      const max = Math.max(...rgb);
      const at = (row * width + col) * 4;
      if (max < 1e-32) continue;
      const exponent = Math.ceil(Math.log2(max));
      const scale = 256 / 2 ** exponent;
      for (let c = 0; c < 3; c += 1) pixels[at + c] = Math.min(255, Math.max(0, Math.floor(rgb[c] * scale)));
      pixels[at + 3] = exponent + 128;
    }
  }
  return Buffer.concat([Buffer.from(`#?RADIANCE\nFORMAT=32-bit_rle_rgbe\n\n-Y ${height} +X ${width}\n`), pixels]);
}

async function main() {
  const widthFlag = process.argv.indexOf("--width");
  const width = widthFlag >= 0 ? Number(process.argv[widthFlag + 1]) : 512;
  const cube = readCubeMip0(await fs.readFile(SOURCE));
  await fs.writeFile(OUTPUT, toRadianceHdr(cube, width));
  console.log(`rk-objectmode.hdr  ${width}x${width / 2} from ${cube.size}px cube (git-ignored, local use only)`);
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? "").href) await main();
