// Desk-state bridge for raw VM worlds (P4 pre-B).
//
// `saveDeskState` / `loadDeskState` moved behind `window.AISystem6DeskState`
// (defined in apps/desktop/app/core/persistence-status.js). A raw world that
// stubs the bare globals would otherwise call into nothing once core code
// asks the namespace, so every such world installs this bridge: the namespace
// delegates to the world's own stub at CALL time, which keeps a test free to
// replace `context.saveDeskState` after installing the bridge.
//
// A missing member resolves to `undefined`, never a no-op. A no-op would make
// `typeof window.AISystem6DeskState.saveDeskState === "function"` true in a
// world that never supplied a stub, and code would take a persistence branch
// that does not exist there (teachtext-autoarchive went red on exactly that).
//
// `window` is not always the context itself. Where it is a separate object,
// the namespace is installed on both; the lookup below still asks the context
// first, because that is where a raw world's bare stubs live.

import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { build, stop } from "esbuild";
import vm from "node:vm";
import { readFileSync } from "node:fs";

const desktop = join(dirname(fileURLToPath(import.meta.url)), "..", "..", "apps", "desktop");

/**
 * @param {Record<string, any>} context
 * @returns {{ saveDeskState: (...args: any[]) => any, loadDeskState: (...args: any[]) => any }}
 */
export function installDeskStateBridge(context) {
  const call = (name, args) => {
    const target = typeof context[name] === "function" ? context
      : (context.window && typeof context.window[name] === "function" ? context.window : null);
    return target ? target[name](...args) : undefined;
  };
  const bridge = {
    saveDeskState: (...args) => call("saveDeskState", args),
    loadDeskState: (...args) => call("loadDeskState", args),
  };
  context.AISystem6DeskState = bridge;
  if (context.window && typeof context.window === "object") context.window.AISystem6DeskState = bridge;
  return bridge;
}

// Desk modules as browser scripts for a vm world. Every module a desk module
// imports from the core runtime resolves to the vm's own globals (the world
// supplies the desk's parts as stubs); modules of the window's own tree (app/windows) are
// bundled for real when `windowsAreReal` is set. A module's exports are published on the world, the way a
// classic script's top-level names were, and its top-level code runs.
// What an import of another desk module becomes: a view that reads the world's
// global each time it is asked, so a stub the contract installs AFTER the
// module loaded is still the one the module calls (esbuild's interop would
// otherwise copy only the names that exist when the module first runs).
const LIVE_GLOBALS = "module.exports = Object.create(new Proxy({}, { get: (_, key) => globalThis[key], has: (_, key) => key in globalThis }));";

export async function compileDesk(relPaths, expose = {}, windowsAreReal = false, alsoReal = []) {
  const entries = relPaths.map((p) => join(desktop, p));
  const entrySet = new Set(entries);
  const realExtra = alsoReal.map((p) => join(desktop, p));
  const result = await build({
    stdin: {
      contents: entries.map((p, i) => `import ${JSON.stringify(p)};\nimport * as __m${i} from ${JSON.stringify(p)};\nObject.assign(globalThis, __m${i});`).join("\n") + "\n",
      resolveDir: desktop,
      loader: "ts",
    },
    bundle: true, write: false, format: "iife", platform: "browser", target: "es2022",
    jsx: "automatic", jsxImportSource: "preact",
    plugins: [{
      name: "global-stubs",
      setup(b) {
        b.onResolve({ filter: /^\./ }, (args) => {
          if (!args.importer) return null;
          const resolved = join(dirname(args.importer), args.path);
          if (entrySet.has(resolved) || realExtra.includes(resolved) || (windowsAreReal && resolved.startsWith(join(desktop, "app", "windows") + "/")) || resolved.endsWith("/core/desk-globals.ts")) return null;
          return { path: resolved, namespace: "global-stub" };
        });
        // A contract that tests a module's private logic names the top-level
        // bindings it needs; they are exported from the compiled copy only, so
        // the shipped file keeps its names private.
        b.onLoad({ filter: /\.tsx?$/ }, (args) => {
          const names = expose[args.path.slice(desktop.length + 1)];
          if (!names?.length) return undefined;
          // Some desk files keep their names inside one `(() => { ... })();`
          // wrapper; the lines go in front of its closing line so they can see
          // the private names, and publish them on the world.
          const text = readFileSync(args.path, "utf8");
          const publish = `Object.assign(globalThis, { ${names.join(", ")} });\n`;
          const wrapped = /^\(\(\) => \{$/m.test(text) && /\n\}\)\(\);\s*$/.test(text);
          const contents = wrapped ? text.replace(/\n\}\)\(\);\s*$/, `\n${publish}})();\n`) : `${text}\n${publish}`;
          return { contents, loader: args.path.endsWith("x") ? "tsx" : "ts", resolveDir: dirname(args.path) };
        });
        b.onLoad({ filter: /.*/, namespace: "global-stub" }, () => ({ contents: LIVE_GLOBALS, loader: "js" }));
      },
    }],
  });
  await stop();
  return result.outputFiles[0].text;
}

/**
 * Runs desk modules inside a bare vm world: each is compiled by compileDesk
 * (its desk imports are the world's own globals, its exports are published on
 * the world) and run in `context`.
 * @param {import("node:vm").Context} context
 * @param {string[]} relPaths desk paths under apps/desktop, e.g. "app/core/state-stores.ts"
 * @param {Record<string, string[]>} [expose] private top-level names to export per path
 */
export async function runDeskModules(context, relPaths, expose = {}) {
  for (const path of relPaths) vm.runInContext(await compileDesk([path], expose), context, { filename: path });
}

/**
 * The desk's shared state (app.ts) is written through `assign<Name>` seams.
 * A raw world that stubs the state as plain globals installs, for every seam
 * the named modules mention, the setter that writes the world's own global.
 * A seam the contract already defined is left alone.
 * @param {Record<string, any>} context
 * @param {string[]} relPaths desk paths under apps/desktop
 */
export function installAssignSeams(context, relPaths) {
  for (const path of relPaths) {
    const text = readFileSync(join(desktop, path), "utf8");
    for (const [, name] of text.matchAll(/\bassign([A-Z]\w*)\b/g)) {
      const seam = `assign${name}`;
      if (typeof context[seam] === "function") continue;
      const target = name[0].toLowerCase() + name.slice(1);
      context[seam] = (value) => { context[target] = value; };
    }
  }
}
