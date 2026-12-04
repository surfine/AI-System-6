// For each route module: which Mac-only surfaces does its server-side closure actually name?
// (executables spawned, listening sockets, home-directory / user-folder reads, worker threads).
import fs from "node:fs"; import path from "node:path";
const root = path.resolve(import.meta.dirname, "../..");
const serverDir = path.join(root, "apps/server/server");
const resolveFile = (from, spec) => { const b = path.resolve(path.dirname(from), spec); for (const c of [b, b + ".js", path.join(b, "index.js")]) if (fs.existsSync(c) && fs.statSync(c).isFile()) return c; return null; };
const closure = (file, seen = new Set()) => { if (seen.has(file) || !file.endsWith(".ts")) return seen; seen.add(file); const s = fs.readFileSync(file, "utf8"); for (const m of s.matchAll(/require\(\s*["'](\.[^"']+)["']\s*\)/g)) { const r = resolveFile(file, m[1]); if (r) closure(r, seen); } return seen; };
const sigs = [
  ["exec:" , /(?:execFile|execFileSync|spawn|spawnSync)\(\s*(?:["'`]([^"'`]+)["'`]|([A-Za-z_.]+))/g],
  ["listen", /\.listen\(|createServer\(/g], ["worker_threads", /worker_threads/g], ["homedir", /os\.homedir\(\)|process\.env\.HOME/g],
  ["osascript", /osascript/g], ["child-proc-module", /node:child_process/g],
];
const out = {};
for (const f of fs.readdirSync(path.join(serverDir, "routes")).filter((x) => x.endsWith(".ts")).sort()) {
  const files = [...closure(path.join(serverDir, "routes", f))];
  const found = new Map();
  for (const file of files) {
    const s = fs.readFileSync(file, "utf8"); const rel = path.relative(serverDir, file);
    for (const [name, re] of sigs) for (const m of s.matchAll(re)) {
      const label = name === "exec:" ? `exec:${m[1] || m[2]}` : name;
      if (label === "exec:/usr/bin/security" || label === "exec:undefined") continue;
      (found.get(label) || found.set(label, new Set()).get(label)).add(rel);
    }
  }
  out[f] = Object.fromEntries([...found].map(([k, v]) => [k, [...v].slice(0, 3)]));
}
for (const [f, v] of Object.entries(out)) console.log(f.padEnd(30), Object.keys(v).filter((k) => k !== "child-proc-module").join(" ") || "-");
fs.writeFileSync(path.join(root, "internal/evidence/p4-ios-spike/native-surface.json"), JSON.stringify(out, null, 2));
