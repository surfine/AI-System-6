// M1 step 1 of DESK-TS-PREACT-MIGRATION-2026-12-02: the concatenated desk
// becomes ES modules. Works on the classic .js sources in place and writes
// the result back as .js (step 2, jsdoc-to-ts.cjs, renames to .ts).
//
//   - every top-level declaration gets `export`
//   - every free name another converted file declares gets an import
//     (specifiers carry the .ts extension the files will have after step 2)
//   - a name owned by a LAZY file is read through `window` when the reader is
//     eager or asks `typeof name` (the old dynamic-presence semantics); the
//     owner then exposes it
//   - assignments to another file's binding go through a generated setter
//     `assign<Name>(value)` exported by the owner (ES imports are read-only)
//   - names outside code reads (islands bundles, vendor scripts, head scripts,
//     content, Swift shells, `window.name` reads) are exposed by the owner with
//     exposeDeskGlobals() at the end of the module
//
// No name is renamed and no import is aliased, so stripping the import lines
// and `export` keywords gives back the old program text plus the setter and
// exposure lines: that is what the contracts' vm bridge runs.
//
// Usage: node tooling/desk-ts/codemod-modules.mjs [--dry]
import { readFileSync, writeFileSync } from "node:fs";
import { execSync } from "node:child_process";
import { dirname, join, relative } from "node:path";
import { fileURLToPath } from "node:url";
import * as acorn from "acorn";
import { analyze } from "eslint-scope";
import { appRuntimePaths, lazyRuntimePaths, clioWorksNativeRuntimePaths } from "../runtime-manifest.mjs";

const repo = fileURLToPath(new URL("../..", import.meta.url));
const desk = join(repo, "apps/desktop");
const dry = process.argv.includes("--dry");
const read = (p) => readFileSync(join(desk, p), "utf8");
const parse = (src) => acorn.parse(src, { ecmaVersion: "latest", sourceType: "script", ranges: true, allowHashBang: true });

const manifest = [...new Set([...appRuntimePaths, ...lazyRuntimePaths, ...clioWorksNativeRuntimePaths])];
const eager = new Set(appRuntimePaths);
const convertible = (p) => /^(app\.js|app\/(core|features|shared|dev|data)\/)/.test(p);
// Read as script text by apps/server (injected into the native shell page).
const serverRead = ["app/core/storage-fingerprint.js"];
const isUmd = (p) => /\bmodule\.exports\b/.test(read(p)) || serverRead.includes(p);
export const umdFiles = manifest.filter((p) => convertible(p) && isUmd(p));
const files = manifest.filter((p) => convertible(p) && !umdFiles.includes(p));

// Classic scripts that stay classic and read desk names as globals.
const tracked = execSync("git ls-files apps/desktop", { cwd: repo, encoding: "utf8" }).trim().split("\n").map((p) => p.slice("apps/desktop/".length));
const externalScripts = tracked.filter((p) => p.endsWith(".js") && !files.includes(p) && (
  p.startsWith("app/windows/") || p.startsWith("app/content/") || p.startsWith("app/generated/")
  || (p.startsWith("app/vendor/") && manifest.includes(p))
  || umdFiles.includes(p)
  || (convertible(p) && !manifest.includes(p))
));

const parsed = new Map();
const declOwner = new Map();
const declKind = new Map();
for (const p of files) {
  const src = read(p);
  const ast = parse(src);
  const decls = [];
  for (const n of ast.body) {
    if (n.type === "FunctionDeclaration" || n.type === "ClassDeclaration") decls.push([n.id.name, n.type === "ClassDeclaration" ? "class" : "function"]);
    else if (n.type === "VariableDeclaration") for (const d of n.declarations) for (const id of patternIds(d.id)) decls.push([id, n.kind]);
  }
  for (const [name, kind] of decls) {
    if (declOwner.has(name)) throw new Error(`${name} declared in ${declOwner.get(name)} and ${p}`);
    declOwner.set(name, p);
    declKind.set(name, kind);
  }
  parsed.set(p, { src, ast, mine: new Set(decls.map((d) => d[0])) });
}

function patternIds(node) {
  if (!node) return [];
  if (node.type === "Identifier") return [node.name];
  if (node.type === "ObjectPattern") return node.properties.flatMap((pr) => patternIds(pr.type === "RestElement" ? pr.argument : pr.value));
  if (node.type === "ArrayPattern") return node.elements.flatMap(patternIds);
  if (node.type === "AssignmentPattern") return patternIds(node.left);
  if (node.type === "RestElement") return patternIds(node.argument);
  return [];
}

function parents(ast) {
  const map = new Map();
  const visit = (node, parent) => {
    if (!node || typeof node.type !== "string") return;
    map.set(node, parent);
    for (const key of Object.keys(node)) {
      if (key === "range" || key === "start" || key === "end") continue;
      const v = node[key];
      if (Array.isArray(v)) v.forEach((c) => c && typeof c.type === "string" && visit(c, node));
      else if (v && typeof v.type === "string") visit(v, node);
    }
  };
  visit(ast, null);
  return map;
}

function throughRefs(ast) {
  const sm = analyze(ast, { ecmaVersion: 2022, sourceType: "script" });
  return sm.globalScope.through;
}

// Names read from outside the module graph.
const exposed = new Map(); // owner -> Set(name)
const expose = (name, why) => {
  const owner = declOwner.get(name);
  if (!owner) return;
  if (!exposed.has(owner)) exposed.set(owner, new Map());
  exposed.get(owner).set(name, why);
};
for (const p of externalScripts) {
  let ast;
  try { ast = parse(read(p)); } catch { continue; }
  let refs;
  try { refs = throughRefs(ast); } catch { continue; }
  for (const r of refs) if (declOwner.has(r.identifier.name)) expose(r.identifier.name, p);
}
const memberRead = /\b(?:window|globalThis|self)\s*\??\.\s*([A-Za-z_$][\w$]*)|\b(?:window|globalThis)\[\s*["']([A-Za-z_$][\w$]*)["']\s*\]/g;
const scanTexts = [
  ...files.map((p) => [p, read(p)]),
  ...execSync("git ls-files apps/desktop/app/windows platform | grep -E '\\.(ts|tsx|swift|m|html)$' || true", { cwd: repo, encoding: "utf8", shell: "/bin/bash" }).trim().split("\n").filter(Boolean).map((p) => [p, readFileSync(join(repo, p), "utf8")]),
  ["index.html", read("index.html")],
];
for (const [p, text] of scanTexts) for (const m of text.matchAll(memberRead)) { const n = m[1] || m[2]; if (declOwner.has(n)) expose(n, `window.${n} in ${p}`); }

// Rewrites.
const setterName = (n) => `assign${n[0].toUpperCase()}${n.slice(1)}`;
const setters = new Map(); // owner -> Set(name)
const needSetter = (n) => { const o = declOwner.get(n); if (!setters.has(o)) setters.set(o, new Set()); setters.get(o).add(n); };
const lazyReads = new Set();
const report = { implicitGlobals: new Map(), manual: [], windowReads: 0, imports: 0 };

const plans = new Map();
for (const p of files) {
  const { src, ast, mine } = parsed.get(p);
  const par = parents(ast);
  const edits = [];
  const imports = new Map(); // owner -> Set(name)
  for (const n of ast.body) {
    if (/^(FunctionDeclaration|ClassDeclaration|VariableDeclaration)$/.test(n.type)) edits.push([n.start, n.start, "export "]);
  }
  for (const ref of throughRefs(ast)) {
    const id = ref.identifier;
    const name = id.name;
    if (mine.has(name)) continue;
    const owner = declOwner.get(name);
    const parent = par.get(id);
    if (!owner) {
      if (ref.isWrite() || report.implicitGlobals.has(name)) {
        report.implicitGlobals.set(name, (report.implicitGlobals.get(name) || new Set()).add(p));
      }
      continue;
    }
    const inTypeof = parent?.type === "UnaryExpression" && parent.operator === "typeof";
    const viaWindow = !eager.has(owner) && (eager.has(p) || inTypeof);
    if (viaWindow) {
      expose(name, `lazy read from ${p}`);
      lazyReads.add(name);
      report.windowReads++;
      // `globalThis.` (not `window.`) marks the rewrite, so the contracts'
      // bridge can turn exactly these back into the bare name.
      if (parent?.type === "Property" && parent.shorthand && parent.value === id) edits.push([id.start, id.end, `${name}: globalThis.${name}`]);
      else edits.push([id.start, id.end, `globalThis.${name}`]);
      continue;
    }
    if (!imports.has(owner)) imports.set(owner, new Set());
    imports.get(owner).add(name);
    if (!ref.isWrite()) continue;
    if (parent?.type === "AssignmentExpression" && parent.left === id) {
      needSetter(name);
      const setter = setterName(name);
      imports.get(owner).add(setter);
      const op = parent.operator;
      // The operator ends where the source says, after the left side; the
      // right side may sit in parentheses, which the node's own end includes.
      const opEnd = src.indexOf(op, id.end) + op.length;
      if (op === "=") { edits.push([parent.start, opEnd, `${setter}(`]); edits.push([parent.end, parent.end, ")"]); }
      else if (op === "||=" || op === "&&=" || op === "??=") { edits.push([parent.start, opEnd, `(${name} ${op.slice(0, -1)} ${setter}(`]); edits.push([parent.end, parent.end, "))"]); }
      else { edits.push([parent.start, opEnd, `${setter}(${name} ${op.slice(0, -1)} (`]); edits.push([parent.end, parent.end, "))"]); }
    } else if (parent?.type === "UpdateExpression" && par.get(parent)?.type === "ExpressionStatement") {
      needSetter(name);
      const setter = setterName(name);
      imports.get(owner).add(setter);
      edits.push([parent.start, parent.end, `${setter}(${name} ${parent.operator[0]} 1)`]);
    } else {
      report.manual.push(`${p}: write to ${name} at ${src.slice(0, id.start).split("\n").length} (${parent?.type})`);
    }
  }
  plans.set(p, { src, ast, edits, imports });
}

const spec = (from, to) => {
  let r = relative(dirname(join(desk, from)), join(desk, to)).replace(/\.js$/, ".ts");
  if (!r.startsWith(".")) r = `./${r}`;
  return r;
};
const deskGlobals = "app/core/desk-globals.js";

for (const [p, plan] of plans) {
  const { src, ast, edits, imports } = plan;
  const lines = [];
  for (const [owner, names] of [...imports].sort((a, b) => a[0].localeCompare(b[0]))) {
    lines.push(`import { ${[...names].sort().join(", ")} } from "${spec(p, owner)}";`);
    report.imports += names.size;
  }
  const mySetters = setters.get(p);
  const myExposed = exposed.get(p);
  if (myExposed?.size) lines.push(`import { exposeDeskGlobals } from "${spec(p, deskGlobals)}";`);
  const first = ast.body.find((n) => !(n.type === "ExpressionStatement" && n.directive)) || ast.body[0];
  const at = first ? first.start : src.length;
  if (lines.length) edits.push([at, at, `${lines.join("\n")}\n\n`]);
  const tail = [];
  for (const name of [...(mySetters || [])].sort()) {
    tail.push(`/** @param {typeof ${name}} value */\nexport function ${setterName(name)}(value) {\n  ${name} = value;\n  return value;\n}`);
    if (declOwner.has(setterName(name))) throw new Error(`setter name taken: ${setterName(name)}`);
  }
  if (myExposed?.size) {
    const props = [...myExposed.keys()].sort().map((name) => {
      // live state only: a function, class or const assigned through window
      // becomes a plain property (exposeDeskGlobals), which is what the old
      // global did for every name the desk itself ever assigns that way
      const mutable = declKind.get(name) === "let" || declKind.get(name) === "var";
      return `  get ${name}() { return ${name}; },${mutable ? `\n  set ${name}(value) { ${name} = value; },` : ""}`;
    });
    tail.push(`// Read by code outside the module graph (islands bundles, vendor and head\n// scripts, Swift shells, lazy presence checks).\nexposeDeskGlobals({\n${props.join("\n")}\n});`);
  }
  if (tail.length) edits.push([src.length, src.length, `\n\n${tail.join("\n\n")}\n`]);
  edits.sort((a, b) => b[0] - a[0] || b[1] - a[1]);
  let out = src;
  let lastStart = Infinity;
  for (const [s, e, text] of edits) {
    if (e > lastStart) throw new Error(`overlapping edit in ${p} at ${s}`);
    out = out.slice(0, s) + text + out.slice(e);
    lastStart = s;
  }
  plan.out = out;
}

console.log({
  converted: files.length,
  umd: umdFiles,
  externalScripts: externalScripts.length,
  imports: report.imports,
  windowReads: report.windowReads,
  setters: [...setters.values()].reduce((a, s) => a + s.size, 0),
  exposed: [...exposed.values()].reduce((a, s) => a + s.size, 0),
  implicitGlobals: [...report.implicitGlobals].map(([n, f]) => `${n}(${[...f].map((x) => x.split("/").pop()).join(",")})`),
  manual: report.manual,
});
if (!dry) {
  for (const [p, plan] of plans) writeFileSync(join(desk, p), plan.out);
  writeFileSync(join(repo, "tooling/desk-ts/lazy-reads.json"), `${JSON.stringify([...lazyReads].sort(), null, 1)}\n`);
  writeFileSync(join(repo, "tooling/desk-ts/exposed.json"), `${JSON.stringify(Object.fromEntries([...exposed].map(([o, m]) => [o, Object.fromEntries(m)])), null, 1)}\n`);
}
