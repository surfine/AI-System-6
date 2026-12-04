// Native-ESM desk module loader for feature contracts (replaces D8 vm/classicScript).
// Uses esbuild to compile TypeScript/TSX modules (with Preact JSX) into real ESM
// and imports them via Node's native ES module loader over a minimal DOM/global host.
import { readFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { build, buildSync, stop } from "esbuild";
import { parseHTML } from "linkedom";
import { installTrBridge } from "./i18n-bridge.mjs";

const desktopDir = resolve(dirname(fileURLToPath(import.meta.url)), "..", "..", "apps", "desktop");

export function installMinimalDomGlobals(overrides = {}) {
  if (!globalThis.document) {
    const html = readFileSync(resolve(desktopDir, "index.html"), "utf8");
    const { window: dom, document } = parseHTML(html);
    if (dom.HTMLSelectElement?.prototype) {
      const desc = Object.getOwnPropertyDescriptor(dom.HTMLSelectElement.prototype, "value");
      if (desc && desc.get && !desc.set) {
        Object.defineProperty(dom.HTMLSelectElement.prototype, "value", {
          get() { return this._ais6Value ?? desc.get.call(this); },
          set(v) { this._ais6Value = String(v); },
          configurable: true,
        });
      }
    }
    for (const proto of [document, dom.Element?.prototype].filter(Boolean)) {
      for (const method of ["querySelector", "querySelectorAll", "matches", "closest"]) {
        const orig = proto[method];
        if (typeof orig !== "function") continue;
        proto[method] = function (sel, ...rest) {
          try {
            return orig.call(this, sel, ...rest);
          } catch {
            return method === "querySelectorAll" ? [] : method === "matches" ? false : null;
          }
        };
      }
    }
    const storage = new Map();
    const winListeners = new Map();
    Object.assign(globalThis, {
      document,
      window: globalThis,
      self: globalThis,
      addEventListener: (type, fn) => {
        if (!winListeners.has(type)) winListeners.set(type, new Set());
        winListeners.get(type).add(fn);
      },
      removeEventListener: (type, fn) => winListeners.get(type)?.delete(fn),
      dispatchEvent: (ev) => {
        for (const fn of [...(winListeners.get(ev?.type) || [])]) fn(ev);
        return true;
      },
      HTMLElement: dom.HTMLElement,
      Element: dom.Element,
      Node: dom.Node,
      Event: dom.Event,
      CustomEvent: dom.CustomEvent,
      localStorage: {
        getItem: (k) => (storage.has(k) ? storage.get(k) : null),
        setItem: (k, v) => storage.set(k, String(v)),
        removeItem: (k) => storage.delete(k),
      },
      sessionStorage: { getItem: () => null, setItem: () => {}, removeItem: () => {} },
      location: globalThis.location || { href: "http://localhost/", search: "", reload: () => {} },
      matchMedia: globalThis.matchMedia || (() => ({ matches: false, addEventListener: () => {}, removeEventListener: () => {} })),
      getComputedStyle: globalThis.getComputedStyle || (() => ({ getPropertyValue: () => "", display: "block" })),
      requestAnimationFrame: globalThis.requestAnimationFrame || ((cb) => { cb(0); return 1; }),
      cancelAnimationFrame: globalThis.cancelAnimationFrame || (() => {}),
      innerWidth: 1024,
      innerHeight: 768,
      devicePixelRatio: 1,
      getSelection: globalThis.getSelection || (() => ({ toString: () => "", rangeCount: 0, removeAllRanges: () => {}, addRange: () => {}, getRangeAt: () => null })),
      speechSynthesis: globalThis.speechSynthesis || { getVoices: () => [], speak: () => {}, cancel: () => {}, pause: () => {}, resume: () => {}, addEventListener: () => {}, removeEventListener: () => {} },
    });
    const preScripts = [...html.matchAll(/<script src="([^"?]+)/g)]
      .map((m) => m[1])
      .filter((p) => p !== "app.bundle.js");
    for (const rel of preScripts) {
      const src = readFileSync(resolve(desktopDir, rel), "utf8");
      (0, eval)(src);
    }
  }
  if (typeof globalThis.tr !== "function") installTrBridge(globalThis);
  if (!globalThis.window) globalThis.window = globalThis;
  for (const [k, v] of Object.entries(overrides)) {
    globalThis[k] = v;
    globalThis.window[k] = v;
  }
}

export async function importDeskModule(relPath, { globals = {}, dom = true, bundle = true } = {}) {
  if (dom) installMinimalDomGlobals(globals);
  else {
    if (typeof globalThis.tr !== "function") installTrBridge(globalThis);
    if (!globalThis.window) globalThis.window = globalThis;
    for (const [k, v] of Object.entries(globals)) {
      globalThis[k] = v;
      globalThis.window[k] = v;
    }
  }
  const entry = resolve(desktopDir, relPath);
  const res = buildSync({
    entryPoints: [entry],
    bundle,
    write: false,
    format: "esm",
    platform: "browser",
    target: "es2022",
    jsx: "automatic",
    jsxImportSource: "preact",
  });
  const code = res.outputFiles[0].text;
  const url = `data:text/javascript;base64,${Buffer.from(code).toString("base64")}`;
  return await import(url);
}

export async function compileDeskStubbedIife(relPaths) {
  const entries = (Array.isArray(relPaths) ? relPaths : [relPaths]).map((p) => resolve(desktopDir, p));
  const stdinContents = entries
    .map((p, i) => `import * as __m${i} from ${JSON.stringify(p)};\nObject.assign(globalThis, __m${i});`)
    .join("\n") + "\n";
  const entrySet = new Set(entries);
  const res = await build({
    stdin: { contents: stdinContents, resolveDir: desktopDir, loader: "ts" },
    bundle: true,
    write: false,
    format: "iife",
    platform: "browser",
    target: "es2022",
    jsx: "automatic",
    jsxImportSource: "preact",
    plugins: [{
      name: "global-stubs",
      setup(b) {
        b.onResolve({ filter: /^\./ }, (args) => {
          if (!args.importer) return null;
          const resolved = resolve(dirname(args.importer), args.path);
          if (entrySet.has(resolved)) return null;
          return { path: resolved, namespace: "global-stub" };
        });
        b.onLoad({ filter: /.*/, namespace: "global-stub" }, () => ({
          contents: "module.exports = globalThis;",
          loader: "js",
        }));
      },
    }],
  });
  await stop();
  return res.outputFiles[0].text;
}
