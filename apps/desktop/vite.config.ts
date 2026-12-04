// The desk's build (DESK-TS-PREACT-MIGRATION-2026-12-02, D5/D6).
//
// tooling/runtime-manifest.mjs stays the one list of what boots and what
// waits: the entry is generated from appRuntimePaths in that order, and every
// lazy desk module becomes a dynamic import keyed by the path the desk's
// loaders already ask for (`app/features/x.js`). The output keeps the served
// layout: app.bundle.js at the desk root, chunks under chunks/ (git-ignored;
// the server publishes the prefix).
import { writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import preact from "@preact/preset-vite";
import { defineConfig, type Plugin } from "vite";
import { deskSource, isWindowEntry } from "../../tooling/desk-ts/desk-paths.mjs";
import { appRuntimePaths, clioWorksNativeRuntimePaths, lazyRuntimePaths } from "../../tooling/runtime-manifest.mjs";

const desk = dirname(fileURLToPath(import.meta.url));
const ENTRY = "\0desk-entry";
const LAZY = "\0desk-lazy-modules";
const EAGER = "\0desk-boot-modules";
const BOOT_WINDOW = "\0desk-boot-window:";
// The boot files: what tooling/runtime-manifest.mjs lists in appRuntimePaths.
const bootFiles = new Set(appRuntimePaths.map(deskSource).map((path) => join(desk, path)));
// Every module the boot reaches through static imports (the boot files, the
// window modules behind the boot windows, Preact): measured once the graph is
// built, so the chunking below keeps them in the boot chunk. Left to the
// default they would land in app.bundle.js, and a lazy chunk sharing one
// would import that file.
const bootModules = new Set<string>();

// The boot modules are real ES modules: each imports the names it reads, and
// lazy chunks import the same modules. They are evaluated in the order of the
// list, which is what the list is for (tooling/runtime-manifest.mjs owns
// module order). ES evaluates a module after the modules it imports, and the
// boot modules import each other in cycles (config.ts, first in the list,
// calls into app.ts, last in it), so the graph alone would run them in an
// order nobody chose. The build therefore gives every boot module one more
// import, first in the file: the module before it in the list. The entry
// imports the last one; evaluation walks that chain down to the first module
// before any other import is followed, every other boot module is then
// already on the way, and the modules run first to last. No source file names
// its neighbour: the list stays the one place that says the order.
//
// A boot window (an entry under app/windows, D7) takes its place in the chain
// as a small module that imports the entry and calls its bootWindow(). All of
// them land in one chunk, desk-<hash>.js; app.bundle.js only imports it. Lazy
// chunks import that chunk by its hashed name. Were the boot code in
// app.bundle.js itself, they would import "app.bundle.js" without the ?v=
// stamp index.html uses, and the browser would run the whole desk twice.
const bootChain = appRuntimePaths.map(deskSource).map((path) => (isWindowEntry(path) ? `virtual:desk-boot-window:${path}` : join(desk, path)));
const previousInChain = new Map(bootChain.map((id, index) => [id, bootChain[index - 1]]));
const chainImport = (id: string) => (previousInChain.get(id) ? `import ${JSON.stringify(previousInChain.get(id))};\n` : "");

function deskManifest(): Plugin {
  const lazyDesk = [...new Set([...lazyRuntimePaths, ...clioWorksNativeRuntimePaths])]
    .filter((path) => deskSource(path).endsWith(".ts"));
  return {
    name: "desk-manifest",
    enforce: "pre",
    resolveId(id) {
      if (id === "virtual:desk-entry") return ENTRY;
      if (id === "virtual:desk-lazy-modules") return LAZY;
      if (id === "virtual:desk-boot-modules") return EAGER;
      if (id.startsWith("virtual:desk-boot-window:")) return BOOT_WINDOW + id.slice("virtual:desk-boot-window:".length);
      return null;
    },
    load(id) {
      if (id === ENTRY) {
        return `import "virtual:desk-lazy-modules";\nimport "virtual:desk-boot-modules";\n`;
      }
      if (id === EAGER) {
        return `import ${JSON.stringify(bootChain[bootChain.length - 1])};\n`;
      }
      if (id.startsWith(BOOT_WINDOW)) {
        const path = id.slice(BOOT_WINDOW.length);
        return `${chainImport(`virtual:desk-boot-window:${path}`)}import { bootWindow } from ${JSON.stringify(join(desk, path))};\nbootWindow();\n`;
      }
      if (id === LAZY) {
        const rows = lazyDesk.map((path) => `  ${JSON.stringify(path)}: () => import(${JSON.stringify(join(desk, deskSource(path)))}),`);
        return `window.AISystem6LazyModules = {\n${rows.join("\n")}\n};\n`;
      }
      return null;
    },
    buildEnd() {
      const visit = (id: string) => {
        if (bootModules.has(id)) return;
        bootModules.add(id);
        for (const next of this.getModuleInfo(id)?.importedIds || []) visit(next);
      };
      visit(EAGER);
    },
    // A boot file inside any other chunk would be a second copy of it, run a
    // second time when that chunk loads. Refuse such a build.
    generateBundle(_options, bundle) {
      for (const chunk of Object.values(bundle)) {
        if (chunk.type !== "chunk") continue;
        if (chunk.moduleIds.includes(EAGER)) {
          // the order the boot modules are evaluated in, for tooling/desk-ts/eval-order.mjs
          if (process.env.AIS6_DESK_EVAL_ORDER) writeFileSync(process.env.AIS6_DESK_EVAL_ORDER, JSON.stringify(chunk.moduleIds, null, 1));
          continue;
        }
        const copies = chunk.moduleIds.filter((id) => bootFiles.has(id));
        if (copies.length) this.error(`${chunk.fileName} carries boot modules outside the boot chunk: ${copies.join(", ")}`);
      }
    },
    transform(code, id) {
      let out = code;
      if (previousInChain.get(id)) out = `${chainImport(id)}${out}`;
      return out === code ? null : { code: out, map: null };
    },
  };
}

export default defineConfig({
  root: desk,
  base: "./",
  publicDir: false,
  logLevel: "warn",
  // Preact's JSX for the windows (app/windows, D7); no dev-only refresh hooks.
  plugins: [deskManifest(), preact({ prefreshEnabled: false, devToolsEnabled: false })],
  build: {
    outDir: desk,
    emptyOutDir: false,
    copyPublicDir: false,
    target: "es2022",
    minify: true,
    sourcemap: false,
    reportCompressedSize: false,
    modulePreload: { polyfill: false },
    manifest: "chunks/manifest.json",
    chunkSizeWarningLimit: 4096,
    rollupOptions: {
      input: { app: "virtual:desk-entry" },
      output: {
        codeSplitting: {
          groups: [{ name: "desk", test: (id: string) => id === LAZY || bootModules.has(id) }],
        },
        format: "es",
        entryFileNames: "app.bundle.js",
        chunkFileNames: "chunks/[name]-[hash].js",
        assetFileNames: "chunks/[name]-[hash][extname]",
      },
    },
  },
});
