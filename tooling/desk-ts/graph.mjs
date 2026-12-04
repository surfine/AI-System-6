// Desk symbol graph (DESK-TS-PREACT-MIGRATION-2026-12-02, M0): top-level
// declarations per file, cross-file references and writes, wrappers, seamBind.
// Usage: node tooling/desk-ts/graph.mjs [out.json]
import { readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import * as acorn from "acorn";
import { analyze } from "eslint-scope";
import { appRuntimePaths, lazyRuntimePaths, clioWorksNativeRuntimePaths } from "../runtime-manifest.mjs";
const D = join(fileURLToPath(new URL("../..", import.meta.url)), "apps/desktop");
const all = [...new Set([...appRuntimePaths, ...lazyRuntimePaths, ...clioWorksNativeRuntimePaths])];
const isApp = (p) => /^(app\.js|app\/(core|features|shared|dev|data|generated|islands)\/)/.test(p);
const files = all.filter(isApp);
const info = {};
const declOwner = new Map(); const dups = [];
for (const p of files) {
  const src = readFileSync(join(D, p), "utf8");
  let ast; try { ast = acorn.parse(src, { ecmaVersion: "latest", sourceType: "script", allowHashBang: true, ranges: true }); } catch (e) { info[p] = { err: e.message }; continue; }
  const decls = []; let iife = 0;
  for (const n of ast.body) {
    if (n.type === "FunctionDeclaration" || n.type === "ClassDeclaration") decls.push([n.id.name, n.type[0]]);
    else if (n.type === "VariableDeclaration") for (const d of n.declarations) { if (d.id.type === "Identifier") decls.push([d.id.name, n.kind]); else decls.push(["<pattern>", n.kind]); }
    else if (n.type === "ExpressionStatement" && /CallExpression|UnaryExpression/.test(n.expression.type)) iife++;
  }
  const sm = analyze(ast, { ecmaVersion: 2022, sourceType: "script" });
  const g = sm.globalScope;
  const through = g.through.map((r) => ({ name: r.identifier.name, write: r.isWrite() }));
  info[p] = { lines: src.split("\n").length, decls, iife, through, seamBind: (src.match(/seamBind\(/g) || []).length, eager: appRuntimePaths.includes(p) };
  for (const [name, k] of decls) { if (declOwner.has(name)) dups.push([name, declOwner.get(name), p]); else declOwner.set(name, p); }
}
let crossRefs = 0, crossWrites = [], unresolved = new Map(), importEdges = new Map();
for (const [p, i] of Object.entries(info)) {
  if (i.err) continue;
  const mine = new Set(i.decls.map((d) => d[0]));
  for (const r of i.through) {
    if (mine.has(r.name)) continue;
    const owner = declOwner.get(r.name);
    if (owner) { crossRefs++; if (r.write) crossWrites.push([p, r.name, owner]); const k = p; if (!importEdges.has(k)) importEdges.set(k, new Set()); importEdges.get(k).add(owner); }
    else unresolved.set(r.name, (unresolved.get(r.name) || 0) + 1);
  }
}
const errs = Object.entries(info).filter(([, i]) => i.err);
const kinds = {}; for (const i of Object.values(info)) for (const [, k] of i.decls || []) kinds[k] = (kinds[k] || 0) + 1;
console.log({ files: files.length, eager: files.filter((p) => appRuntimePaths.includes(p)).length, parseErrors: errs.length, topDecls: declOwner.size, kinds, dups: dups.length, crossRefs, crossWriteSites: crossWrites.length, crossWrittenNames: new Set(crossWrites.map((w) => w[1])).size, wrappedFiles: Object.values(info).filter((i) => i.iife && i.decls.length < 3).length, seamBind: Object.values(info).reduce((a, i) => a + (i.seamBind || 0), 0) });
console.log("parse errors", errs.slice(0, 5));
console.log("dups sample", dups.slice(0, 15));
console.log("crossWrites sample", [...new Set(crossWrites.map((w) => w[1] + " <- " + w[0].split("/").pop() + " (own " + w[2].split("/").pop() + ")"))].slice(0, 30));
console.log("top unresolved", [...unresolved].sort((a, b) => b[1] - a[1]).slice(0, 60).map((x) => x.join(":")).join(" "));
if (process.argv[2]) writeFileSync(process.argv[2], JSON.stringify({ info, dups, crossWrites, unresolved: [...unresolved], edges: [...importEdges].map(([k, v]) => [k, [...v]]) }, null, 1));
