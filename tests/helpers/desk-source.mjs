// Moved to tooling/lib/desk-source.mjs so tooling and contracts share it.
export { deskScriptPath, readSource, sourceExists } from "../../tooling/lib/desk-source.mjs";

import { dirname, join, resolve as resolvePath } from "node:path";
import { fileURLToPath } from "node:url";

const desktopRoot = fileURLToPath(new URL("../../apps/desktop", import.meta.url));

// ---- Real desk modules in a vm world ------------------------------------------
// A contract that needs a bare vm context (its own globals, no page) runs a
// desk module by bundling that ONE entry file with esbuild and evaluating the
// bundle in the context. The module's imports of other desk modules are not
// followed: the context supplies those names as globals (the test defines the
// stubs it wants before loading), so the module under test is the real file
// and nothing else comes with it. An `export` is published on the context's
// globalThis, the way the desk publishes a module's names.
import { existsSync as fileExists, readFileSync as readText } from "node:fs";
import { runInContext } from "node:vm";
import { stripTypeScriptTypes } from "node:module";
import { build } from "esbuild";
import { readSource as readModuleText } from "../../tooling/lib/desk-source.mjs";
import { unwrapSeamModule } from "./seam-unwrap.mjs";

const importDeclaration = /^import\s+(?!type\b)([\s\S]*?)\s+from\s+["'][^"']+["'];?[ \t]*$/gm;
const sideEffectImport = /^import\s+["'][^"']+["'];?[ \t]*$/gm;

function importToGlobals(clause) {
  const lines = [];
  const namespace = clause.match(/\*\s+as\s+([\w$]+)/);
  if (namespace) lines.push(`const ${namespace[1]} = globalThis;`);
  const named = clause.match(/\{([\s\S]*)\}/);
  if (named) {
    for (const part of named[1].split(",").map((item) => item.trim()).filter(Boolean)) {
      if (/^type\s/.test(part)) continue;
      const [name, alias] = part.split(/\s+as\s+/);
      if (alias) lines.push(`const ${alias} = (...args) => globalThis.${name}(...args);`);
    }
  }
  return lines.join(" ");
}

const windowsRoot = join(desktopRoot, "app", "windows");
const inWindows = (file) => file === windowsRoot || file.startsWith(`${windowsRoot}/`);
const bundles = new Map();
const WINDOW_FILE = /[/\\]windows[/\\]windows[/\\]([^/\\]+)[/\\]/;
const isOtherWindow = (from, target) => {
  const own = from.match(WINDOW_FILE);
  const other = target.match(WINDOW_FILE);
  return Boolean(own && other && /[/\\]window\.tsx?$/.test(target) && own[1] !== other[1]);
};

// Bundles one desk entry. A module the entry imports from app/windows/ (a
// window's own parts) comes along; every other import is a global the world
// supplies. esbuild resolves nothing outside the window's own folder.
//
// `expose` names module-private bindings a contract reads directly (a const the
// module keeps to itself): they are published on the context's globalThis under
// the same name, from inside the module, with no change to the module's file.
//
// `alone` keeps the window's own parts out too: the module is its one file and
// every desk name it imports is read from the world, the way the server and a
// bare vm share one of the former UMD runtimes.
//
// `ownWindow` keeps another window out of a window's script: a window file
// (app/windows/windows/<name>/) that imports a different window's window.ts
// reads those names from the world, so an entry brings its own windows only
// and a window's module top level never runs against a world that has not
// loaded the other window's desk.
export function bundleDeskModule(relPath, { expose = [], alone = false, ownWindow = false } = {}) {
  const key = `${relPath}|${expose.join(",")}|${alone}|${ownWindow}`;
  if (bundles.has(key)) return bundles.get(key);
  const entry = join(desktopRoot, relPath);
  const job = build({
    entryPoints: [entry],
    bundle: true,
    write: false,
    format: "iife",
    globalName: "__deskModule",
    platform: "browser",
    charset: "utf8",
    target: "es2022",
    jsx: "automatic",
    jsxImportSource: "preact",
    logLevel: "silent",
    plugins: [{
      name: "desk-imports-are-globals",
      setup(b) {
        b.onLoad({ filter: /\.tsx?$/ }, (args) => {
          // A package (preact, signals) is the module's own dependency and comes along.
          const keep = (specifier) => {
            if (!specifier.startsWith(".")) return true;
            const target = resolvePath(dirname(args.path), specifier);
            if (alone || !inWindows(target)) return false;
            return !(ownWindow && isOtherWindow(args.path, target));
          };
          const raw = readText(args.path, "utf8");
          // A module that keeps its names inside one wrapper function: a contract
          // that asks for a private name reads the module's body at top level.
          const source = (args.path === entry && expose.length ? unwrapSeamModule(raw) : raw)
            .replace(importDeclaration, (all, clause) => {
              const specifier = all.match(/from\s+["']([^"']+)["']/)[1];
              return keep(specifier) ? all : importToGlobals(clause);
            })
            .replace(sideEffectImport, (all) => (keep(all.match(/["']([^"']+)["']/)[1]) ? all : ""));
          const tail = args.path === entry && expose.length ? `\n;Object.assign(globalThis, { ${expose.join(", ")} });` : "";
          return { contents: source + tail, loader: args.path.endsWith(".tsx") ? "tsx" : "ts" };
        });
      },
    }],
  }).then((result) => result.outputFiles[0].text);
  bundles.set(key, job);
  return job;
}

// The windows that live in app/windows/apps install from their own entry; a
// world that loads a feature module for one of them loads the entry first, the
// way the desk's lazy loader does.
const windowEntryFor = new Map([
  ["app/features/clio-write.js", "app/windows/apps/clio-write.js"],
  ["app/features/clio-project-window.js", "app/windows/apps/clio-project.js"],
  ["app/features/cliotalk-agent.js", "app/windows/apps/cliotalk-agent.js"],
  ["app/features/cliotalk-shell.js", "app/windows/apps/cliotalk-shell.js"],
  ["app/features/cliotalk-agent-cloud.js", "app/windows/apps/cliotalk-cloud.js"],
]);

function runDeskPath(context, path, expose = []) {
  const file = join(desktopRoot, path);
  if (fileExists(file)) {
    runInContext(readText(file, "utf8"), context, { filename: path });
    return Promise.resolve();
  }
  const base = path.slice(0, -3);
  const source = fileExists(join(desktopRoot, `${base}.ts`)) ? `${base}.ts` : fileExists(join(desktopRoot, `${base}.tsx`)) ? `${base}.tsx` : null;
  if (!source) throw new Error(`no desk source for ${path}`);
  return bundleDeskModule(source, { expose }).then((code) => {
    runInContext(`${code}\nObject.assign(globalThis, __deskModule);`, context, { filename: source });
  });
}

// Same name and order as the old loadScripts(context, paths), but async: a desk
// `.js` path with a TypeScript source runs that module's real code; any other
// path (a vendored classic script) runs as the page loads it.
export async function loadDeskScripts(context, paths, { expose = [] } = {}) {
  context.__loadedDeskBundles ||= new Set();
  // Every module that publishes names does it through this one leaf module.
  if (!context.__deskGlobalsLoaded) {
    context.__deskGlobalsLoaded = true;
    await runDeskPath(context, "app/core/desk-globals.js");
  }
  for (const path of [].concat(paths)) {
    const entry = windowEntryFor.get(path);
    if (entry && !context.__loadedDeskBundles.has(entry)) {
      context.__loadedDeskBundles.add(entry);
      await runDeskPath(context, entry);
    }
    await runDeskPath(context, path, expose);
  }
}

// Synchronous form for a world made only of scripts that need no module graph:
// vendored classic scripts (real .js files the page loads as they are) and desk
// data files that are plain TypeScript statements (no import, no export). A
// desk module that imports another goes through loadDeskScripts instead.
export function loadVendorScripts(context, paths) {
  for (const path of [].concat(paths)) {
    const file = join(desktopRoot, path);
    if (fileExists(file)) {
      runInContext(readText(file, "utf8"), context, { filename: path });
      continue;
    }
    const twin = `${file.slice(0, -3)}.ts`;
    if (!fileExists(twin)) throw new Error(`no desk source for ${path}`);
    const text = stripTypeScriptTypes(readText(twin, "utf8"));
    if (/^(?:import|export)\s/m.test(text)) throw new Error(`${path} is a module; load it with loadDeskScripts`);
    runInContext(text, context, { filename: path });
  }
}

// ---- A real desk module, re-run inside a booted desk ---------------------------
// A contract that needs to stand in for what a module imports (the lazy loader,
// the translation function, another window's API) cannot reach into a module's
// import bindings. This compiles the ONE real module with its imports of other
// desk modules left to the names on the desk's global object and runs it in the
// booted desk (tests/helpers/app-boot.mjs): the test sets the stand-in on
// `boot.context` and the module reads it there. `clear` names globals the
// module guards itself with (`if (window.X) return`), dropped first so the
// module installs a fresh copy instead of keeping the booted one.
export async function replaceDeskModule(boot, relPath, { clear = [] } = {}) {
  const { compileDeskStubbedIife } = await import("./esm-desk-host.mjs");
  for (const name of clear) {
    try { delete boot.context[name]; } catch { /* a non-configurable name stays */ }
  }
  const code = await compileDeskStubbedIife(relPath);
  boot.run(code);
}

// One desk module as a script for a bare vm context, by its module (`.js`)
// name: the module's own code only, every desk name it imports read from the
// context's globals. Evaluating it runs the module's top level (what it
// publishes on `window`) and leaves its exports on the context's
// `__deskModule`.
export function deskModuleScript(path) {
  const base = path.replace(/\.js$/, "");
  const source = [".ts", ".tsx"].map((ext) => `${base}${ext}`).find((rel) => fileExists(join(desktopRoot, rel)));
  if (!source) throw new Error(`no desk module for ${path}`);
  return bundleDeskModule(source, { alone: true });
}

// A window entry (app/windows/*.ts, app/windows/apps/*.ts) as one script for a
// bare vm context, by its module (`.js`) name: the entry with its window's own
// parts and Preact, every other desk name read from the context's globals. An
// entry that exports bootWindow() (the boot-time windows) installs when the
// script runs, at the place the desk's boot calls it.
export async function windowEntryScript(path) {
  const base = path.replace(/\.js$/, "");
  const source = [".ts", ".tsx"].map((ext) => `${base}${ext}`).find((rel) => fileExists(join(desktopRoot, rel)));
  if (!source || !source.startsWith("app/windows/")) throw new Error(`no window entry for ${path}`);
  return `${await bundleDeskModule(source, { ownWindow: true })}\n;if (typeof __deskModule !== "undefined" && typeof __deskModule?.bootWindow === "function") __deskModule.bootWindow();\n`;
}

// A window entry's source text for a static reader, by its module (`.js`)
// name: the entry's module text followed by every app/windows module it
// imports, transitively (another window's window.ts excepted, as in
// windowEntryScript): the sources the entry's bundle is made of, each read as
// module text (readSource(); a .tsx compiled).
export function windowSource(path) {
  const base = path.replace(/\.js$/, "");
  const first = [".ts", ".tsx"].map((ext) => join(desktopRoot, `${base}${ext}`)).find((file) => fileExists(file));
  if (!first || !inWindows(first)) throw new Error(`no window entry for ${path}`);
  const seen = new Set();
  const texts = [];
  const visit = (file) => {
    if (seen.has(file)) return;
    seen.add(file);
    const raw = readText(file, "utf8");
    texts.push(readModuleText(file.replace(/\.tsx?$/, ".js"), "utf8"));
    for (const match of raw.matchAll(/^(?:import|export)\s[^;]*?\sfrom\s*["'](\.[^"']+)["']/gm)) {
      const target = resolvePath(dirname(file), match[1]);
      if (inWindows(target) && fileExists(target) && !target.endsWith(".d.ts") && !isOtherWindow(file, target)) visit(target);
    }
  };
  visit(first);
  return texts.join("\n");
}
