// Apple's own per-colour material recipe for a CMF Studio model (macOS only: needs Xcode's usdcat).
//
// Apple's AR assets carry every colour as a "Color" variant set: per material, the UsdPreviewSurface values and
// the textures wired into them. tooling/cmf-prepare-model.mjs flattens one variant into the shipped model (the
// server recolours that text). This script keeps the others: it flattens each variant of the same source, resolves
// mesh -> bound material -> surface inputs, and writes what differs between colours as
// packages/cmf-studio/public/assets/<model>.colors.json. Texture paths are the ones inside the shipped .usdz, which
// already packages every colour's textures.
//
//   node tooling/cmf-color-recipe.mjs iphone-18-pro [--source <usdz>]

import { execFile as execFileCallback } from "node:child_process";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { promisify } from "node:util";

const execFile = promisify(execFileCallback);
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const cacheDir = path.join(root, ".cache", "cmf-sources");
const assetDir = path.join(root, "packages", "cmf-studio", "public", "assets");

// Which colours a model offers and the device component kept in its shipped file (as in cmf-prepare-model.mjs).
const MODELS = {
  "iphone-18-pro": {
    source: "iphone-18-pro-e-sim.usdz",
    component: "UBGArkKGrAMRRnj",
    variants: ["Black", "Burgundy", "Glacier", "Silver"],
  },
};

/** Prims of a usda text layer: path -> { type, attrs }. Value blocks ({ ... } on their own lines) are skipped. */
export function parsePrims(text) {
  const prims = new Map();
  const stack = [];
  let pending = null;
  for (const raw of text.split("\n")) {
    const s = raw.trim();
    const def = s.match(/^(def|over|class)\s+(\w+\s+)?"([^"]+)"/);
    if (def) {
      pending = { type: (def[2] ?? "").trim(), name: def[3] };
      continue;
    }
    if (s === "{") {
      if (pending) {
        const parent = [...stack].reverse().find((entry) => entry !== null) ?? "";
        const primPath = `${parent}/${pending.name}`;
        prims.set(primPath, { type: pending.type, attrs: {} });
        stack.push(primPath);
        pending = null;
      } else stack.push(null);
      continue;
    }
    if (s.startsWith("}")) {
      stack.pop();
      continue;
    }
    if (s.endsWith("{")) {
      stack.push(null);
      continue;
    }
    const top = stack[stack.length - 1];
    if (!top || !s.includes("=")) continue;
    const attr = s.match(/^(?:uniform\s+|custom\s+|prepend\s+)?[\w[\]]+\s+([\w:.]+)\s*=\s*(.+?)\s*\(?$/);
    if (attr) prims.get(top).attrs[attr[1]] = attr[2];
  }
  return prims;
}

function value(raw) {
  const tuple = raw.match(/^\(([^)]*)\)$/);
  if (tuple) return tuple[1].split(",").map(Number);
  const number = Number(raw);
  return Number.isFinite(number) ? number : raw;
}

/** mesh name -> material name, and material name -> its surface inputs (textures as paths inside the package). */
export function readMaterials(prims, component, packageRoot) {
  const bindings = {};
  for (const [primPath, prim] of prims) {
    if (prim.type !== "Mesh" || !primPath.includes(`/${component}/`)) continue;
    const binding = prim.attrs["material:binding"];
    if (binding) bindings[primPath.split("/").pop()] = binding.replace(/[<>]/g, "");
  }
  const materials = {};
  for (const material of new Set(Object.values(bindings))) {
    const surface = [...prims].find(
      ([primPath, prim]) => primPath.startsWith(`${material}/`) && prim.attrs["info:id"] === '"UsdPreviewSurface"',
    );
    if (!surface) continue;
    const inputs = {};
    for (const [key, raw] of Object.entries(surface[1].attrs)) {
      if (!key.startsWith("inputs:")) continue;
      const name = key.slice(7);
      if (name.endsWith(".connect")) {
        const texture = prims.get(raw.replace(/[<>]/g, "").split(".outputs:")[0]);
        const file = texture?.attrs["inputs:file"]?.match(/@([^@]+)@/)?.[1];
        if (file) inputs[`${name.slice(0, -8)}Map`] = path.relative(packageRoot, file).split(path.sep).join("/");
      } else inputs[name] = value(raw);
    }
    materials[material.split("/").pop()] = inputs;
  }
  return {
    bindings: Object.fromEntries(Object.entries(bindings).map(([mesh, material]) => [mesh, material.split("/").pop()])),
    materials,
  };
}

/** What differs between colours: material -> { meshes, colours: { variant: { input: value } } }. */
export function colourRecipe(perVariant) {
  const names = Object.keys(perVariant);
  const first = perVariant[names[0]];
  const recipe = {};
  for (const material of Object.keys(first.materials)) {
    const keys = new Set(names.flatMap((name) => Object.keys(perVariant[name].materials[material] ?? {})));
    const varying = [...keys].filter(
      (key) => new Set(names.map((name) => JSON.stringify(perVariant[name].materials[material]?.[key]))).size > 1,
    );
    if (!varying.length) continue;
    recipe[material] = {
      meshes: Object.entries(first.bindings)
        .filter(([, bound]) => bound === material)
        .map(([mesh]) => mesh)
        .sort(),
      colours: Object.fromEntries(
        names.map((name) => [
          name,
          Object.fromEntries(varying.sort().map((key) => [key, perVariant[name].materials[material]?.[key] ?? null])),
        ]),
      ),
    };
  }
  return recipe;
}

async function main() {
  const [id, ...rest] = process.argv.slice(2);
  const model = MODELS[id];
  if (!model) throw new Error(`usage: node tooling/cmf-color-recipe.mjs <${Object.keys(MODELS).join("|")}>`);
  const sourceFlag = rest.indexOf("--source");
  const source = sourceFlag >= 0 ? rest[sourceFlag + 1] : path.join(cacheDir, model.source);
  const workdir = await fs.mkdtemp(path.join(os.tmpdir(), "ai6-cmf-colours-"));
  try {
    await execFile("unzip", ["-q", source, "-d", workdir]);
    const rootLayer = (await fs.readdir(workdir)).find((name) => name.endsWith(".usdc"));
    const text = path.join(workdir, "root.usda");
    await execFile("usdcat", ["-o", text, path.join(workdir, rootLayer)], { timeout: 300000 });
    const layer = await fs.readFile(text, "utf8");
    const perVariant = {};
    for (const variant of model.variants) {
      const chosen = path.join(workdir, `root-${variant}.usda`);
      const flat = path.join(workdir, `flat-${variant}.usda`);
      await fs.writeFile(chosen, layer.replace(/string Color = "[^"]+"/, `string Color = "${variant}"`));
      await execFile("usdcat", ["--flatten", "-o", flat, chosen], { timeout: 300000 });
      perVariant[variant] = readMaterials(parsePrims(await fs.readFile(flat, "utf8")), model.component, workdir);
    }
    const recipe = colourRecipe(perVariant);
    const output = path.join(assetDir, `${id}.colors.json`);
    await fs.writeFile(
      output,
      `${JSON.stringify({ source: model.source, component: model.component, materials: recipe }, null, 1)}\n`,
    );
    console.log(`${id}.colors.json  ${Object.keys(recipe).length} materials vary across ${model.variants.join(", ")}`);
  } finally {
    await fs.rm(workdir, { recursive: true, force: true });
  }
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? "").href) await main();
