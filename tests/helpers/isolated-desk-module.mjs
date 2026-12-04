// Runs ONE real desk module with its desk collaborators replaced by recorders.
//
// The module under test is bundled for real (its own code, its own imports of
// third-party packages); every relative import -- app.ts state, config, other
// desk modules -- becomes a stub whose named exports read from the `stub`
// object a test passes at run time, so a test can seed what the module reads
// and record what it calls without booting the whole desk. Names the module
// imports but the test did not provide read as `undefined`.
//
// loadIsolatedModule(path) bundles once (async); run(stub, { window, ...globals })
// evaluates a fresh instance over that window and those globals (a name given in
// `globals` shadows the host's, e.g. Date or document) and returns the module's
// exports. Each run is its own instance, so module state never leaks between runs.
import { readFileSync } from "node:fs";
import { build } from "esbuild";
import { desktopRoot } from "./feature-test-harness.mjs";

const importedNames = (source) => {
  const names = new Set();
  for (const match of source.matchAll(/^import\s+(?!type\b)([^;]*?)\s+from\s+"(\.[^"]+)";/gms)) {
    const clause = match[1];
    const named = clause.match(/\{([^}]*)\}/s);
    if (named) {
      for (const part of named[1].split(",")) {
        const item = part.trim();
        if (!item || item.startsWith("type ")) continue;
        names.add(item.split(/\s+as\s+/)[0].trim());
      }
    }
    const rest = clause.replace(/\{[^}]*\}/s, "").replace(/,/g, " ").trim();
    if (rest && !rest.startsWith("*")) names.add("default");
  }
  return names;
};

export async function loadIsolatedModule(relPath) {
  const entry = `${desktopRoot}/${relPath}`;
  const collaborators = {
    name: "isolated-collaborators",
    setup(b) {
      b.onResolve({ filter: /^\.\.?\// }, (args) => {
        if (!args.importer || args.namespace === "stub") return null;
        const resolved = new URL(args.path, `file://${args.importer}`).pathname;
        return resolved === entry ? null : { path: resolved, namespace: "stub" };
      });
      b.onLoad({ filter: /.*/, namespace: "stub" }, () => ({ contents: stubExports, loader: "js" }));
    },
  };
  // One stub module serves every collaborator: it exports the union of the names
  // the module (and only it -- collaborators are not bundled) imports.
  const names = [...importedNames(readFileSync(entry, "utf8"))];
  const stubExports = names.map((name) => (name === "default"
    ? "export default __stub.default;"
    : `export const ${name} = typeof __stub.${name} === "function" ? (...args) => __stub.${name}(...args) : __stub.${name};`)).join("\n");
  const result = await build({
    entryPoints: [entry], bundle: true, write: false, format: "iife", globalName: "__isolatedModule",
    platform: "browser", target: "es2022", jsx: "automatic", jsxImportSource: "preact", plugins: [collaborators],
  });
  const code = `${result.outputFiles[0].text}\nreturn __isolatedModule;`;
  return {
    run(stub = {}, { window = {}, ...globals } = {}) {
      return new Function("window", "__stub", ...Object.keys(globals), code)(window, { exposeDeskGlobals: () => {}, ...stub }, ...Object.values(globals));
    },
  };
}
