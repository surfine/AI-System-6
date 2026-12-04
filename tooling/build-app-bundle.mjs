import { spawnSync } from "node:child_process";
import { existsSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { appRuntimePaths, clioWorksNativeRuntimePaths, lazyRuntimePaths } from "./runtime-manifest.mjs";
import { deskSource } from "./desk-ts/desk-paths.mjs";
import { lazyStyleBundles, styleLayerOrder, styleRuntimePaths } from "./style-manifest.mjs";
import { generateBuildInfo } from "./lib/build-info.mjs";
import { buildHeadScripts } from "./lib/head-scripts.mjs";
import {
  bundleCacheHit,
  bundleInputsDigest,
  markBundleBuilt,
} from "./lib/incremental-bundle.mjs";
import { stampCssAssetUrls } from "./lib/css-asset-stamp.mjs";
import { minifyCss } from "./lib/minify-css.mjs";
import { desktopRoot, repositoryRoot } from "./lib/paths.mjs";
import { patchTesseractWorker } from "./patch-tesseract-worker.mjs";

const root = repositoryRoot;

// Regenerate the single source of version/build/commit and stamp the
// index.html cache-busters before the bundle is assembled, so every build
// path (dev, verify:release, web release, packaging) reports one identity.
const buildIdentity = generateBuildInfo();

// pkg needs the explicit worker entrypoint. The versioned patch verifies both
// dependency version and source hash, and fails the build on any drift.
patchTesseractWorker(root);
const cssBundlePath = "styles.bundle.css";

// Three kinds of output, three digests. They used to share one: editing one
// application's lazy stylesheet re-ran the JS minification (about 1.7 MB of
// concatenated classic scripts) and rewrote every other sheet byte-for-byte.
// Each part now answers for itself — byte-identical inputs and an intact
// output mean that part is skipped, and a change to one part cannot make
// another part's build decision. Every file that reaches a part, the build
// identity and the bundler version are in that part's digest, so a source
// change always rebuilds the part it belongs to.
const sharedInputs = [
  fileURLToPath(import.meta.url),
  join(root, "tooling", "patch-tesseract-worker.mjs"),
  join(root, "tooling", "lib", "css-asset-stamp.mjs"),
  join(root, "tooling", "lib", "minify-css.mjs"),
  join(root, "tooling", "runtime-manifest.mjs"),
  join(root, "tooling", "style-manifest.mjs"),
  join(root, "node_modules", "esbuild", "package.json"),
];
const cacheExtras = [
  JSON.stringify(buildIdentity),
  process.env.AI_SYSTEM6_SOURCE_COMMIT || "",
];
const appBundlePath = join(desktopRoot, "app.bundle.js");
const cssBundleOutputPath = join(desktopRoot, cssBundlePath);
// Every desk module reaches the Vite build, lazy ones included.
const deskModulePaths = [...new Set([...appRuntimePaths, ...lazyRuntimePaths, ...clioWorksNativeRuntimePaths])];
// The TypeScript windows (app/windows) are entries plus the modules they
// import, which the manifest does not list: the whole tree feeds the digest.
const windowSources = readdirSync(join(desktopRoot, "app", "windows"), { recursive: true })
  .filter((name) => /\.tsx?$/.test(name))
  .sort()
  .map((name) => join(desktopRoot, "app", "windows", name));
const jsDigest = bundleInputsDigest([
  ...deskModulePaths.map((path) => join(desktopRoot, deskSource(path))),
  ...windowSources,
  join(desktopRoot, "vite.config.ts"),
  join(root, "tooling", "desk-ts", "desk-paths.mjs"),
  join(root, "node_modules", "vite", "package.json"),
  join(root, "node_modules", "preact", "package.json"),
  join(root, "node_modules", "@preact", "signals", "package.json"),
  ...sharedInputs,
], cacheExtras);
const cssDigest = bundleInputsDigest([
  ...styleRuntimePaths.map((path) => join(desktopRoot, path)),
  ...sharedInputs,
], cacheExtras);
const lazyParts = lazyStyleBundles.map((bundle) => ({
  bundle,
  output: join(desktopRoot, bundle.output),
  digest: bundleInputsDigest([
    ...bundle.sources.map((path) => join(desktopRoot, path)),
    ...sharedInputs,
  ], cacheExtras),
}));
// boot-assets.js is written last, only by a build that succeeded; a failed
// build has already removed chunks/, so its absence means "build again".
const jsCached = bundleCacheHit("app-js", jsDigest) && existsSync(appBundlePath) && existsSync(join(desktopRoot, "chunks", "boot-assets.js"));
const cssCached = bundleCacheHit("app-css", cssDigest) && existsSync(cssBundleOutputPath);
lazyParts.forEach((part) => {
  part.cached = bundleCacheHit(`lazy-css-${part.bundle.id}`, part.digest) && existsSync(part.output);
});

// The service worker's view of the build (apps/desktop/sw.js imports it):
// which chunks the boot needs, and for each lazy desk module the chunk that
// carries it plus the chunks it imports. Chunk names are content hashes, so
// the worker can keep them cache-first; the lists come from Vite's manifest
// instead of hand-kept source paths.
function writeBootAssets() {
  const manifest = JSON.parse(readFileSync(join(desktopRoot, "chunks", "manifest.json"), "utf8"));
  const closure = (key, seen = new Set()) => {
    const entry = manifest[key];
    if (!entry || seen.has(entry.file)) return seen;
    seen.add(entry.file);
    for (const dep of entry.imports || []) closure(dep, seen);
    return seen;
  };
  const entryKey = Object.keys(manifest).find((key) => manifest[key].isEntry);
  const boot = [...closure(entryKey)].filter((file) => file !== "app.bundle.js");
  const lazy = {};
  for (const path of [...lazyRuntimePaths, ...clioWorksNativeRuntimePaths]) {
    const key = Object.keys(manifest).find((k) => k === deskSource(path) || k.endsWith(`/${deskSource(path)}`));
    if (key) lazy[path] = [...closure(key)];
  }
  writeFileSync(join(desktopRoot, "chunks", "boot-assets.js"), `self.AISystem6BootChunks = ${JSON.stringify({ boot, lazy })};\n`);
}

if (!jsCached) {
  // The desk is ES modules built by Vite (DESK-TS-PREACT-MIGRATION-2026-12-02,
  // D5): apps/desktop/vite.config.ts reads the runtime manifest for the boot
  // order and the lazy modules. app.bundle.js is a one-line entry that imports
  // the content-hashed desk chunk; lazy modules are chunks under chunks/.
  // Old chunks are removed first so the served tree holds one build.
  rmSync(join(desktopRoot, "chunks"), { recursive: true, force: true });
  const vite = spawnSync(process.execPath, [join(root, "node_modules", "vite", "bin", "vite.js"), "build", "--config", join(desktopRoot, "vite.config.ts")], {
    cwd: desktopRoot,
    encoding: "utf8",
    env: { ...process.env, NO_COLOR: "1", VITE_CONFIG_NATIVE_IGNORE_WARNING: "true" },
  });
  if (vite.status !== 0) {
    console.error(vite.stdout);
    console.error(vite.stderr);
    console.error("app.bundle.js was not replaced: the desk does not build.");
    process.exit(vite.status || 1);
  }
  writeBootAssets();
  markBundleBuilt("app-js", jsDigest);
  console.log(`Built app.bundle.js with Vite from ${appRuntimePaths.length} boot modules.`);
} else {
  console.log("app.bundle.js unchanged (cached).");
}
// The head scripts (index.html runs them before the module bundle) are
// compiled from TypeScript after the desk build, which empties chunks/.
console.log(`Built ${buildHeadScripts().length} head scripts into chunks/head/.`);

// The @layer statement pins the cascade-layer order for the whole document
// (lazy sheets included) before any rule loads. It is inert for rules that are
// not wrapped in a layer, so emitting it ahead of the migration is safe; the
// order itself is single-sourced in style-manifest.mjs.
const layerPreamble = `@layer ${styleLayerOrder.join(", ")};\n`;

if (!cssCached) {
  const cssSource = layerPreamble + styleRuntimePaths
    .map((path) => readFileSync(join(desktopRoot, path), "utf8"))
    .join("\n");
  const cssBundle = stampCssAssetUrls(minifyCss(cssSource), buildIdentity.build);
  writeFileSync(cssBundleOutputPath, `${cssBundle}\n`, "utf8");
  markBundleBuilt("app-css", cssDigest);
  console.log(`Built ${cssBundlePath} from ${styleRuntimePaths.length} source files.`);
} else {
  console.log(`${cssBundlePath} unchanged (cached).`);
}

// Lazy stylesheets are built the same way, just into their own files. They are
// requested by the window that needs them, so they never enter a boot.
for (const part of lazyParts) {
  if (part.cached) {
    console.log(`${part.bundle.output} unchanged (cached).`);
    continue;
  }
  const source = part.bundle.sources.map((path) => readFileSync(join(desktopRoot, path), "utf8")).join("\n");
  const built = stampCssAssetUrls(minifyCss(source), buildIdentity.build);
  writeFileSync(part.output, `${built}\n`, "utf8");
  markBundleBuilt(`lazy-css-${part.bundle.id}`, part.digest);
  console.log(`Built ${part.bundle.output} from ${part.bundle.sources.length} source file(s), loaded on demand.`);
}
