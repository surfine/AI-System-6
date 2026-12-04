// Bundles the shared server route handlers for the iOS WKWebView: the in-process server the shell
// injects at document start (platform/ios/AISystem6Shell/Routes/entry.js).
// Usage: node tooling/ios-routes/build-ios-routes.mjs [--out path] [--no-minify] [--meta path]
import { build } from "esbuild";
import path from "node:path";
import fs from "node:fs";
import { pathToFileURL } from "node:url";
import { createRequire } from "node:module";
const require = createRequire(import.meta.url);
import { readRouteTable } from "./route-table-source.mjs";

const root = path.resolve(import.meta.dirname, "../..");
const src = path.join(root, "platform/ios/AISystem6Shell/Routes");
const serverDir = path.join(root, "apps/server/server");
const sh = (f) => path.join(src, "shims", f);
const alias = {
  fs: sh("fs.js"), "fs/promises": sh("fs-promises.js"), path: sh("path.js"), os: sh("os.js"), crypto: sh("crypto.js"),
  child_process: sh("child_process.js"), net: sh("net.js"), "dns/promises": sh("dns-promises.js"), dns: sh("dns-promises.js"),
  http: sh("http-request.js"), https: sh("https.js"), events: sh("events.js"), stream: sh("stream.js"), util: sh("util.js"),
  zlib: sh("zlib.js"), string_decoder: sh("string_decoder.js"), url: sh("url.js"), process: sh("process.js"),
  canvas: sh("canvas.js"),
};
const macOnlyBuiltins = ["worker_threads", "readline", "tls", "http2", "dgram", "cluster", "vm", "v8", "perf_hooks", "module", "tty", "assert", "timers", "timers/promises", "stream/promises", "querystring"];

/** The generated route table: every router.js key, with a lazy loader for the ones iOS runs in JS. */
export function routeTableModule(entries = readRouteTable()) {
  const lines = entries.map((e) => {
    const meta = JSON.stringify({ key: e.key, method: e.method, path: e.path, prefix: e.prefix, module: e.iosModule || e.module, class: e.class, run: e.run, macOnly: e.macOnly, preload: e.preload });
    if (e.run !== "js") return `  ${meta},`;
    const file = JSON.stringify(e.iosModule ? path.join(root, e.iosModule) : path.join(serverDir, e.module));
    return `  { ...${meta}, load: () => { const fn = require(${file})[${JSON.stringify(e.exportName)}]; if (typeof fn !== "function") throw new TypeError(${JSON.stringify(`${e.module} does not export ${e.exportName}.`)}); return fn; } },`;
  });
  return `module.exports = [\n${lines.join("\n")}\n];\n`;
}

export const nodeBuiltins = {
  name: "node-builtins",
  setup(b) {
    b.onResolve({ filter: /^ais6:route-table$/ }, () => ({ path: "route-table", namespace: "ais6" }));
    b.onLoad({ filter: /.*/, namespace: "ais6" }, () => ({ contents: routeTableModule(), loader: "js", resolveDir: root }));
    b.onResolve({ filter: /^(node:)?[a-z_/]+$/ }, (a) => {
      const id = a.path.replace(/^node:/, "");
      if (alias[id]) return { path: alias[id] };
      if (id === "buffer") return { path: path.join(root, "node_modules/buffer/index.js") };
      if (macOnlyBuiltins.includes(id)) return { path: sh("native.js"), namespace: "macOnly", pluginData: id };
      return null;
    });
    // Modules whose Node original reads the repo or git at load time get an iOS twin (same exports).
    b.onResolve({ filter: /build-info\.ts$/ }, (a) => (a.resolveDir.includes("apps/server/server") ? { path: path.join(src, "overrides/build-info.js") } : null));
    b.onResolve({ filter: /^(https-proxy-agent|http-proxy-agent|undici|ws)$/ }, (a) => ({ path: a.path, namespace: "macOnly", pluginData: a.path }));
    // The JS OCR engines the Mac runs in Node (Tesseract, PaddleOCR) need workers, WASM and model
    // files the app does not carry; on iOS the ladder's native rung (Vision) reads images, and
    // these fail at once so the ladder moves on instead of waiting on a model that never loads.
    b.onResolve({ filter: /^(tesseract\.js|@paddlejs-models\/ocr)$/ }, (a) => ({ path: a.path, namespace: "macOnly", pluginData: a.path }));
    // Each module's __dirname/__filename is its place in the repository under /bundle, the way
    // the fs shim and the bridge's resource.read address bundled files (/bundle mirrors the repo).
    b.onLoad({ filter: /\.(c?js|mjs|ts)$/ }, async (a) => {
      if (!a.path.startsWith(root + path.sep) || a.path.includes(`${path.sep}node_modules${path.sep}`)) return null;
      let source = await fs.promises.readFile(a.path, "utf8");
      if (a.path.startsWith(serverDir + path.sep)) {
        source = source.replace(/\bimport\.meta\.(dirname|filename)\b/g, "__$1");
      }
      const usesDir = /\b__(dirname|filename)\b/.test(source);
      // require.resolve("pkg/file") names a file on the Mac's disk; here it is that file's place
      // under /bundle (the page has no module resolver).
      const resolves = /\brequire\.resolve\(\s*["'][^"']+["']\s*\)/.test(source);
      if (!usesDir && !resolves) return null;
      if (resolves) {
        source = source.replace(/\brequire\.resolve\(\s*["']([^"']+)["']\s*\)/g, (_, id) => {
          try { return JSON.stringify(`/bundle/${path.relative(root, require.resolve(id, { paths: [path.dirname(a.path)] })).split(path.sep).join("/")}`); }
          catch { return JSON.stringify(`/bundle/node_modules/${id}`); }
        });
      }
      const rel = path.relative(root, a.path).split(path.sep).join("/");
      const header = usesDir ? `var __dirname = ${JSON.stringify(`/bundle/${path.posix.dirname(rel)}`)}, __filename = ${JSON.stringify(`/bundle/${rel}`)};\n` : "";
      return { contents: `${header}${source}`, loader: a.path.endsWith(".ts") ? "ts" : "js", resolveDir: path.dirname(a.path) };
    });
    b.onLoad({ filter: /.*/, namespace: "macOnly" }, (a) => ({ contents: `import { macOnlyModule } from ${JSON.stringify(sh("native.js"))}; const m = macOnlyModule(${JSON.stringify(a.pluginData || a.path)}); module.exports = m; module.exports.default = m;`, loader: "js", resolveDir: root }));
  },
};

export const esbuildOptions = (overrides = {}) => ({
  bundle: true, format: "iife", platform: "browser", target: "safari17", logLevel: "warning", legalComments: "none", metafile: true,
  inject: [sh("native-fetch.js"), sh("process-global.js")],
  define: {
    "process.env.NODE_ENV": '"production"', global: "globalThis", Buffer: "__ais6Buffer", SharedArrayBuffer: "__ais6SAB",
    "import.meta.url": '"file:///bundle/ios-routes.js"',
  },
  // WKWebView pages are not cross-origin isolated: no SharedArrayBuffer. shared-cloud-budget.js
  // (the public deployment's lock) allocates one at load and never waits on it here.
  banner: { js: "var __ais6Buffer; var __ais6SAB = globalThis.SharedArrayBuffer || ArrayBuffer;" },
  plugins: [nodeBuiltins],
  ...overrides,
});

export const buildOptions = { src, root, nodeBuiltins, esbuildOptions };
export const defaultOutfile = path.join(root, "platform/ios/AISystem6Shell/Generated/ios-routes.js");

/** Builds the in-process server bundle; minified for the app, readable for the Node harness. */
export async function buildIosRoutes({ outfile = defaultOutfile, minify = true, meta = null } = {}) {
  fs.mkdirSync(path.dirname(outfile), { recursive: true });
  const result = await build(esbuildOptions({ entryPoints: [path.join(src, "entry.js")], outfile, minify }));
  if (meta) fs.writeFileSync(meta, JSON.stringify(result.metafile));
  const bytes = fs.statSync(outfile).size;
  const serverModules = Object.keys(result.metafile.inputs).filter((k) => k.includes("apps/server")).length;
  return { outfile: path.relative(root, outfile), bytes, serverModules, inputs: Object.keys(result.metafile.inputs).length };
}

if (import.meta.url === pathToFileURL(process.argv[1]).href) {
  const arg = (name) => { const i = process.argv.indexOf(name); return i > 0 ? process.argv[i + 1] : null; };
  console.log(JSON.stringify(await buildIosRoutes({ outfile: arg("--out") || defaultOutfile, minify: !process.argv.includes("--no-minify"), meta: arg("--meta") })));
}
