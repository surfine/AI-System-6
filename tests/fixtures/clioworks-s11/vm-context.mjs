// Shared by manifest.mjs and the S11 workbook contract: a bare vm context in which the
// vendored classic scripts load the way the browser loads them, through the script-tag
// emulation of document.head.appendChild. Ledger and Lectern both own the global `L`,
// so each codec gets its own context.
import vm from "node:vm";
import { readFileSync } from "node:fs";
import { bundleDeskModule, readSource } from "../../helpers/desk-source.mjs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { installDeskStateBridge } from "../../helpers/desk-state-bridge.mjs";
import { installTrBridge } from "../../helpers/i18n-bridge.mjs";

const desktop = join(dirname(fileURLToPath(import.meta.url)), "..", "..", "..", "apps", "desktop");
export const readApp = (path) => readSource(join(desktop, path), "utf8");

const REAL_LAZY_LOADERS = (() => {
  const config = readApp("app/core/config.js");
  const at = config.indexOf("window.AISystem6LazyLoader = Object.freeze({");
  const body = config.slice(at, config.indexOf("});", at));
  return [...body.matchAll(/\b(ensure\w+)\b/g)].map((match) => match[1]).filter((name, index, all) => all.indexOf(name) === index);
})();

export function makeContext() {
  const context = {
    console, crypto, TextEncoder, TextDecoder, DecompressionStream, CompressionStream,
    setTimeout, clearTimeout, queueMicrotask, structuredClone, URL, URLSearchParams, Blob,
    ArrayBuffer, Uint8Array, DataView, Promise, Map, Set, WeakMap, JSON, Math, Date, Intl,
    RegExp, Error, Object, Array, String, Number, Boolean, Symbol, Proxy, Reflect,
    navigator: { platform: "MacIntel", userAgent: "clioworks-s11-fixture" },
    localStorage: { getItem: () => null, setItem() {}, removeItem() {} },
    location: { href: "http://localhost/" },
    addEventListener() {}, removeEventListener() {},
  };
  context.globalThis = context;
  context.window = context;
  // The lazy loaders moved to a namespace (P4 pre-B). The fixture answers only
  // the names the real namespace (app/core/config.js) offers, each with the
  // world's own stub, so a script asking for a loader the page does not have
  // fails here as it would on the desk.
  context.window.AISystem6LazyLoader = Object.freeze(Object.fromEntries(REAL_LAZY_LOADERS.map((key) => [key, (...args) => (typeof context[key] === "function" ? context[key](...args) : Promise.resolve(undefined))])));
  context.Node = function Node() {};
  const stub = (tag) => ({ tagName: tag, style: {}, setAttribute() {}, appendChild() {}, addEventListener() {}, children: [], dataset: {} });
  context.document = {
    createElement: stub,
    createElementNS: (ns, tag) => ({ ...stub(tag), namespaceURI: ns }),
    createTextNode: (text) => ({ text }),
    addEventListener() {},
    body: { appendChild() {}, removeChild() {} },
    documentElement: { style: { setProperty() {} } },
    head: {
      appendChild(el) {
        queueMicrotask(() => {
          try {
            vm.runInContext(readApp(el.src), context, { filename: el.src });
            el.onload();
          } catch (error) {
            el.onerror(new Error(String(error && error.message || error)));
          }
        });
      },
    },
  };
  vm.createContext(context);
  installDeskStateBridge(context);
  installTrBridge(context);
  return context;
}

// The windows that moved to TypeScript (stack plan P3) install from their own
// lazy chunk (apps/desktop/app/windows/apps); a world that loads one loads
// that entry first, the way the desk's loader does. The entry is the real
// module with its window's own parts and Preact (tests/helpers/desk-source.mjs
// bundleDeskModule); its other desk imports are the world's globals. The five
// entries compile once here (a few tens of milliseconds) so loadScripts stays
// synchronous.
const INSTALLERS = new Map([
  ["app/features/clio-write.js", "app/windows/apps/clio-write.ts"],
  ["app/features/clio-project-window.js", "app/windows/apps/clio-project.ts"],
  ["app/features/cliotalk-agent.js", "app/windows/apps/cliotalk-agent.ts"],
  ["app/features/cliotalk-shell.js", "app/windows/apps/cliotalk-shell.ts"],
  ["app/features/cliotalk-agent-cloud.js", "app/windows/apps/cliotalk-cloud.ts"],
]);
const INSTALLER_CODE = new Map(await Promise.all([...new Set(INSTALLERS.values())].map(async (entry) => [entry, await bundleDeskModule(entry)])));

export function loadScripts(context, paths) {
  context.__loadedDeskBundles ||= new Set();
  for (const path of paths) {
    const bundle = INSTALLERS.get(path);
    if (bundle) {
      if (!context.__loadedDeskBundles.has(bundle)) {
        vm.runInContext(INSTALLER_CODE.get(bundle), context, { filename: bundle });
        context.__loadedDeskBundles.add(bundle);
      }
    }
    vm.runInContext(readApp(path), context, { filename: path });
  }
}
