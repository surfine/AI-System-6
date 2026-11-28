// Every route module must load in the iOS page: bundle each one on its own with the iOS shims and
// evaluate it in a require-less vm context shaped like the WKWebView page (no require, process,
// Buffer or SharedArrayBuffer). A module that throws at load would take the whole in-process server
// down on first use. Usage: node tooling/ios-routes/load-each-route-module.mjs [out.json] [files...]
// Exit 1 when any module fails to load.
import { build } from "esbuild";
import vm from "node:vm";
import fs from "node:fs";
import path from "node:path";
import { buildOptions } from "./build-ios-routes.mjs";

const { root, esbuildOptions } = buildOptions;
const routesDir = path.join(root, "apps/server/server/routes");
const outPath = process.argv[2] && process.argv[2].endsWith(".json") ? process.argv[2] : null;
const named = process.argv.slice(outPath ? 3 : 2);
const files = named.length ? named : fs.readdirSync(routesDir).filter((f) => f.endsWith(".js")).sort();

export function pageContext() {
  const ctx = vm.createContext({
    window: {}, performance, console: { log() {}, warn() {}, error() {}, info() {}, debug() {} },
    setTimeout, clearTimeout, setInterval, clearInterval, queueMicrotask, TextEncoder, TextDecoder, URL, URLSearchParams,
    Headers, Response, Request, AbortController, AbortSignal, DOMException, ReadableStream, Blob, FormData,
    atob, btoa, crypto: globalThis.crypto, structuredClone, fetch: async () => { throw new Error("page fetch"); },
    location: { href: "ais6://desk/index.html" },
  });
  vm.runInContext("globalThis.self = globalThis; globalThis.window = globalThis;", ctx);
  return ctx;
}

const out = [];
for (const file of files) {
  const rec = { module: `routes/${file}` };
  try {
    const r = await build(esbuildOptions({
      stdin: { contents: `__ais6Buffer = require("buffer").Buffer; require(${JSON.stringify(path.join(routesDir, file))});`, resolveDir: root, loader: "js" },
      write: false, logLevel: "silent",
    }));
    rec.bundleOk = true;
    rec.kb = Math.round(r.outputFiles[0].text.length / 1024);
    rec.serverModules = Object.keys(r.metafile.inputs).filter((k) => k.includes("apps/server")).length;
    try {
      vm.runInContext(r.outputFiles[0].text, pageContext(), { timeout: 20000 });
      rec.loadOk = true;
    } catch (e) {
      rec.loadOk = false;
      rec.error = String((e && e.message) || e).slice(0, 300);
    }
  } catch (e) {
    rec.bundleOk = false;
    rec.error = String(e.message).slice(0, 300);
  }
  out.push(rec);
  console.log(`${rec.bundleOk ? (rec.loadOk ? "LOAD " : "FAIL ") : "NOBND"} ${rec.module.padEnd(36)} ${rec.kb ?? "-"}KB mods=${rec.serverModules ?? "-"} ${rec.error || ""}`);
}
if (outPath) fs.writeFileSync(outPath, JSON.stringify(out, null, 2));
const ok = out.filter((x) => x.loadOk).length;
console.log(`\nload ok: ${ok}/${out.length}`);
process.exit(ok === out.length ? 0 : 1);
