// CMF Studio's own object studio, built from tooling/cmf-object-studio.json into a prefiltered specular chain.
//
// The parameters rebuild the light positions and levels of RealityKit's object-mode studio (what AR Quick Look
// lights a model with): one round key, two arc strips, posts and cards in a black backdrop band, a soft sky and a
// floor as low-order spherical harmonics. They were fitted to that studio (see the JSON's "about"); the output holds
// none of its pixels. Directions are in camera space, three.js's equirect convention: u = atan2(z, x) / 2pi + 0.5,
// the top row is +Y, the viewer looks down -Z.
//
// Like RealityKit's prefiltered specular map, level k of the chain is the studio convolved with GGX at roughness
// r = k / 7 (alpha = r^2, split sum with N = V = R), integrated exactly rather than sampled: three's PMREM filters
// level by level and loses the lobe's long tail, which left surfaces facing the camera too dark next to a black
// backdrop. Levels halve from 512 x 256 to 1 x 1 (10 levels, levels 8 and 9 only complete the mip chain).
// object-studio.bin: those levels in order, rows top to bottom, one IEEE half float (grey radiance) per texel.
//
//   node tooling/cmf-studio-light.mjs [--hdr <path>]   (--hdr also writes level 0 as a Radiance .hdr to look at)

import fs from "node:fs/promises";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const PARAMS = path.join(root, "tooling", "cmf-object-studio.json");
const OUTPUT = path.join(root, "packages", "cmf-studio", "public", "assets", "environment", "object-studio.bin");
export const CHAIN_LEVELS = 10;
const DEG = 180 / Math.PI;

const smooth = (x, edge) => 1 / (1 + Math.exp(Math.min(50, Math.max(-50, x / Math.max(edge, 1e-4)))));
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const unit = (a) => {
  const n = Math.hypot(...a);
  return a.map((v) => v / n);
};
const direction = (u, latDeg) => {
  const phi = (u - 0.5) * 2 * Math.PI;
  const lat = latDeg / DEG;
  return [Math.cos(lat) * Math.cos(phi), Math.sin(lat), Math.cos(lat) * Math.sin(phi)];
};

function factorial(n) {
  let f = 1;
  for (let i = 2; i <= n; i += 1) f *= i;
  return f;
}

/** Associated Legendre P_l^m(x) with the Condon-Shortley phase, m >= 0. */
function legendre(l, m, x) {
  let pmm = 1;
  const s = Math.sqrt(Math.max(0, 1 - x * x));
  for (let i = 1; i <= m; i += 1) pmm *= -(2 * i - 1) * s;
  if (l === m) return pmm;
  let pmm1 = x * (2 * m + 1) * pmm;
  if (l === m + 1) return pmm1;
  let pll = 0;
  for (let ll = m + 2; ll <= l; ll += 1) {
    pll = ((2 * ll - 1) * x * pmm1 - (ll + m - 1) * pmm) / (ll - m);
    pmm = pmm1;
    pmm1 = pll;
  }
  return pll;
}

/** Real spherical harmonics up to `order`, ordered l, then m from -l to l (sqrt2 Im for m < 0, sqrt2 Re for m > 0). */
export function realSh(order, theta, phi) {
  const out = [];
  const x = Math.cos(theta);
  for (let l = 0; l <= order; l += 1) {
    for (let m = -l; m <= l; m += 1) {
      const am = Math.abs(m);
      const norm = Math.sqrt(((2 * l + 1) / (4 * Math.PI)) * (factorial(l - am) / factorial(l + am)));
      const p = norm * legendre(l, am, x);
      out.push(m === 0 ? p : Math.SQRT2 * p * (m < 0 ? Math.sin(am * phi) : Math.cos(am * phi)));
    }
  }
  return out;
}

/** Radiance (grey) of the studio in direction d at latitude lat and azimuth phi. */
export function studioRadiance(params, d, lat, phi) {
  const latDeg = lat * DEG;
  let value = 0;
  for (const [region, inside] of [
    [params.sky, latDeg > params.sky.fromLat],
    [params.floor, latDeg < params.floor.toLat],
  ]) {
    if (!inside) continue;
    const basis = realSh(Math.round(Math.sqrt(region.sh.length)) - 1, Math.PI / 2 - lat, phi);
    value += Math.max(0, basis.reduce((sum, b, i) => sum + b * region.sh[i], 0));
  }
  const key = params.key;
  const angle = Math.acos(Math.min(1, Math.max(-1, dot(d, direction(key.u, key.lat))))) * DEG;
  value += key.level * smooth(angle - key.radius, key.edge);
  for (const arc of params.arcs) {
    const peak = direction(arc.peakU, arc.peakLat);
    const tangent = unit(cross([0, 1, 0], peak));
    const normal = unit(cross(peak, tangent));
    const distance = Math.abs(Math.asin(Math.min(1, Math.max(-1, dot(d, normal))))) * DEG;
    const along = Math.atan2(dot(d, tangent), dot(d, peak)) * DEG;
    const t = Math.min(1.5, Math.abs(along) / arc.halfSpan);
    const level = arc.levelMid + (arc.levelEnd - arc.levelMid) * t * t;
    value += level * Math.exp(-0.5 * (distance / arc.width) ** 2) * smooth(Math.abs(along) - arc.halfSpan, 0.5);
  }
  const posts = params.posts;
  for (const u of posts.u) {
    const dPhi = Math.atan2(Math.sin(phi - (u - 0.5) * 2 * Math.PI), Math.cos(phi - (u - 0.5) * 2 * Math.PI)) * DEG;
    value +=
      posts.level *
      smooth(Math.abs(dPhi) - posts.halfWidth, 0.15) *
      smooth(latDeg - posts.lat1, 0.4) *
      smooth(posts.lat0 - latDeg, 0.4);
  }
  const u = phi / (2 * Math.PI) + 0.5;
  for (const panel of params.panels) {
    value +=
      panel.level *
      smooth(panel.u0 - u, 0.002) *
      smooth(u - panel.u1, 0.002) *
      smooth(panel.lat0 - latDeg, 0.5) *
      smooth(latDeg - panel.lat1, 0.5);
  }
  return value;
}

/** The studio at width x width / 2, grey radiance, rows top to bottom. */
export function renderStudio(params, width) {
  const height = width / 2;
  const out = new Float32Array(width * height);
  for (let row = 0; row < height; row += 1) {
    const lat = (0.5 - (row + 0.5) / height) * Math.PI;
    for (let col = 0; col < width; col += 1) {
      const phi = ((col + 0.5) / width - 0.5) * 2 * Math.PI;
      const d = [Math.cos(lat) * Math.cos(phi), Math.sin(lat), Math.cos(lat) * Math.sin(phi)];
      out[row * width + col] = studioRadiance(params, d, lat, phi);
    }
  }
  return out;
}

function downsample(image, width, height, factor) {
  const w = width / factor;
  const h = height / factor;
  const out = new Float32Array(w * h);
  for (let y = 0; y < h; y += 1)
    for (let x = 0; x < w; x += 1) {
      let sum = 0;
      for (let j = 0; j < factor; j += 1) for (let i = 0; i < factor; i += 1) sum += image[(y * factor + j) * width + x * factor + i];
      out[y * w + x] = sum / (factor * factor);
    }
  return out;
}

function directions(width, height) {
  const dirs = new Float32Array(width * height * 3);
  const weight = new Float32Array(width * height);
  for (let row = 0; row < height; row += 1) {
    const lat = (0.5 - (row + 0.5) / height) * Math.PI;
    for (let col = 0; col < width; col += 1) {
      const phi = ((col + 0.5) / width - 0.5) * 2 * Math.PI;
      const i = row * width + col;
      dirs[i * 3] = Math.cos(lat) * Math.cos(phi);
      dirs[i * 3 + 1] = Math.sin(lat);
      dirs[i * 3 + 2] = Math.cos(lat) * Math.sin(phi);
      weight[i] = Math.cos(lat);
    }
  }
  return { dirs, weight };
}

/** GGX prefilter of an equirect (split sum, N = V = R) at `alpha`, into width x height. */
export function prefilter(image, inWidth, inHeight, alpha, width, height) {
  const source = directions(inWidth, inHeight);
  const target = directions(width, height);
  const a2 = alpha * alpha;
  const out = new Float32Array(width * height);
  for (let o = 0; o < width * height; o += 1) {
    const rx = target.dirs[o * 3];
    const ry = target.dirs[o * 3 + 1];
    const rz = target.dirs[o * 3 + 2];
    let sum = 0;
    let total = 0;
    for (let i = 0; i < inWidth * inHeight; i += 1) {
      const nl = rx * source.dirs[i * 3] + ry * source.dirs[i * 3 + 1] + rz * source.dirs[i * 3 + 2];
      if (nl <= 0) continue;
      // For unit l and R, n.h = sqrt((1 + l.R) / 2).
      const nh2 = (1 + nl) / 2;
      const denominator = nh2 * (a2 - 1) + 1;
      const w = (a2 / (denominator * denominator)) * nl * source.weight[i];
      sum += w * image[i];
      total += w;
    }
    out[o] = total > 0 ? sum / total : 0;
  }
  return out;
}

/** The chain's levels: [level 0 at 512 x 256, ..., 1 x 1]. */
export function specularChain(params) {
  const base = renderStudio(params, 1024);
  const level0 = downsample(base, 1024, 512, 2);
  const fine = downsample(base, 1024, 512, 4); // 256 x 128 input for the sharp lobes
  const coarse = downsample(base, 1024, 512, 8); // 128 x 64 for the wide ones
  const levels = [level0];
  for (let k = 1; k < CHAIN_LEVELS; k += 1) {
    const width = Math.max(1, 512 >> k);
    const height = Math.max(1, 256 >> k);
    const r = Math.min(1, k / 7);
    const [input, w, h] = k <= 2 ? [fine, 256, 128] : [coarse, 128, 64];
    levels.push(prefilter(input, w, h, r * r, width, height));
  }
  return levels;
}

function toHalf(value) {
  const f32 = new Float32Array([value]);
  const bits = new Uint32Array(f32.buffer)[0];
  const sign = (bits >> 16) & 0x8000;
  const exponent = ((bits >> 23) & 0xff) - 127 + 15;
  const mantissa = bits & 0x7fffff;
  if (exponent <= 0) return sign;
  if (exponent >= 31) return sign | 0x7c00;
  return sign | (exponent << 10) | Math.round(mantissa / 0x2000);
}

export function encodeChain(levels) {
  const count = levels.reduce((sum, level) => sum + level.length, 0);
  const out = Buffer.alloc(count * 2);
  let at = 0;
  for (const level of levels)
    for (const value of level) {
      out.writeUInt16LE(Math.min(0x7bff, toHalf(Math.max(0, value))), at);
      at += 2;
    }
  return out;
}

function radianceHdr(image, width, height) {
  const pixels = Buffer.alloc(width * height * 4);
  for (let i = 0; i < width * height; i += 1) {
    const value = image[i];
    if (value < 1e-32) continue;
    const exponent = Math.ceil(Math.log2(value));
    const mantissa = Math.min(255, Math.floor(value * (256 / 2 ** exponent)));
    pixels.fill(mantissa, i * 4, i * 4 + 3);
    pixels[i * 4 + 3] = exponent + 128;
  }
  return Buffer.concat([Buffer.from(`#?RADIANCE\nFORMAT=32-bit_rle_rgbe\n\n-Y ${height} +X ${width}\n`), pixels]);
}

async function main() {
  const flag = (name) => {
    const at = process.argv.indexOf(name);
    return at >= 0 ? process.argv[at + 1] : undefined;
  };
  const params = JSON.parse(await fs.readFile(PARAMS, "utf8"));
  const levels = specularChain(params);
  await fs.writeFile(OUTPUT, encodeChain(levels));
  const hdr = flag("--hdr");
  if (hdr) await fs.writeFile(hdr, radianceHdr(levels[0], 512, 256));
  console.log(`${path.basename(OUTPUT)}  ${levels.length} levels from 512x256`);
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? "").href) await main();
