// P4 iOS spike: classify every server route by the Node surface its handler really reaches.
// Static: route table (router.js) -> handler module -> transitive relative require closure -> Node builtins.
// Usage: node tooling/ios-spike/classify-routes.mjs [--json out.json]
import fs from "node:fs";
import path from "node:path";
import { createRequire } from "node:module";
const root = path.resolve(import.meta.dirname, "../..");
const serverDir = path.join(root, "apps/server/server");
const routerSrc = fs.readFileSync(path.join(serverDir, "router.js"), "utf8");

// handler const -> module file
const handlerModule = new Map();
for (const m of routerSrc.matchAll(/const (\w+) = lazyHandler\(\(\) => require\("(\.\/[^"]+)"\), "[^"]+", "(\w+)"\)/g)) {
  handlerModule.set(m[1], path.join(serverDir, m[2]));
}
// route keys
const routes = [];
const exactBlock = routerSrc.slice(routerSrc.indexOf("localExactRoutes"), routerSrc.indexOf("const publicExactRouteKeys"));
for (const m of exactBlock.matchAll(/\["(GET|POST|PUT|DELETE|OPTIONS|PATCH) ([^"]+)", (\w+)\]/g)) routes.push({ key: `${m[1]} ${m[2]}`, handler: m[3], kind: "exact" });
const prefBlock = routerSrc.slice(routerSrc.indexOf("const localPrefixRoutes"), routerSrc.indexOf("const publicPrefixRouteKeys"));
for (const m of prefBlock.matchAll(/method: "(\w+)", prefix: "([^"]+)", handler: (\w+)/g)) routes.push({ key: `${m[1]} ${m[2]}*`, handler: m[3], kind: "prefix" });

const BUILTINS = new Set(["fs","fs/promises","path","os","crypto","child_process","net","http","https","http2","dgram","dns","tls","stream","zlib","util","url","events","buffer","readline","worker_threads","cluster","vm","string_decoder","timers","timers/promises","assert","querystring","perf_hooks","process","module","v8","stream/promises","tty"]);
const closureCache = new Map();
function resolveFile(from, spec) {
  const base = path.resolve(path.dirname(from), spec);
  for (const c of [base, base + ".js", path.join(base, "index.js"), base + ".json"]) if (fs.existsSync(c) && fs.statSync(c).isFile()) return c;
  return null;
}
function scan(file, seen = new Set(), acc = { builtins: new Set(), external: new Set(), files: new Set() }) {
  if (seen.has(file)) return acc; seen.add(file); acc.files.add(file);
  if (!file.endsWith(".js")) return acc;
  const src = fs.readFileSync(file, "utf8");
  for (const m of src.matchAll(/require\(\s*["']([^"']+)["']\s*\)|(?:^|\n)\s*import\s[^"'\n]*["']([^"']+)["']/g)) {
    const spec = m[1] || m[2];
    if (spec.startsWith(".")) { const r = resolveFile(file, spec); if (r) scan(r, seen, acc); }
    else { const n = spec.replace(/^node:/, ""); (BUILTINS.has(n) ? acc.builtins : acc.external).add(n); }
  }
  // dynamic Node surface that is not a require
  for (const [re, tag] of [[/process\.(env|platform|cwd|spawn|argv|execPath)/, "process"], [/\bspawn\(|execFile\(|exec\(/, "spawn"], [/\bBuffer\b/, "Buffer"], [/\bfs\.\w+Sync|readFileSync/, "fs-sync"], [/\.listen\(|createServer\(/, "socket-server"]]) if (re.test(src)) acc.builtins.add(`~${tag}`);
  return acc;
}
const out = routes.map((r) => {
  const file = handlerModule.get(r.handler);
  const acc = scan(file);
  const b = [...acc.builtins].sort(), e = [...acc.external].sort();
  return { route: r.key, handler: r.handler, module: path.relative(serverDir, file), files: acc.files.size, builtins: b, external: e };
});
// classification rules (see report for rationale)
const MAC_ONLY = /^(GET|POST|DELETE) \/api\/(music\/|typecycle\/audio|lmstudio|models\/load|local-model|cmf\/(export-usdz|render)|time-machine|agent\/|agent-cloud\/|cliocode|mcp|aaron-blog|wensi|import\/(ocr|iwork)|gamdl|subscription)/;
for (const o of out) {
  const hard = o.builtins.filter((x) => ["child_process","net","dgram","worker_threads","cluster","~spawn","~socket-server"].includes(x));
  const fsy = o.builtins.some((x) => ["fs","fs/promises","~fs-sync"].includes(x));
  o.hardNode = hard;
  o.class = hard.length ? "mac-only-or-native" : fsy ? "native-capability" : "portable";
}
if (process.argv.includes("--json")) fs.writeFileSync(process.argv[process.argv.indexOf("--json") + 1], JSON.stringify(out, null, 2));
const by = Object.groupBy(out, (o) => o.class);
for (const [k, v] of Object.entries(by)) { console.log(`\n## ${k} (${v.length})`); for (const o of v) console.log(`${o.route.padEnd(48)} ${o.module.padEnd(34)} files=${String(o.files).padStart(3)} ${o.builtins.join(",")}`); }
console.log(`\ntotal routes: ${out.length}`);
