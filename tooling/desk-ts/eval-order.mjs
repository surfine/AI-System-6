// What the boot modules read while they are being evaluated, against the
// order they are evaluated in (DESK-TS-PREACT-MIGRATION-2026-12-02, M5).
//
// The boot modules are ES modules: a module is evaluated after the modules it
// imports, except inside an import cycle, where one of them runs first with
// the others' `const`/`let`/`class` bindings still uninitialised (reading one
// throws) and their global-object properties not yet installed. This walks
// the code each module runs at evaluation (its top-level statements, the
// functions those call, across modules) and reports every read of
//   - a top-level const/let/class of a module evaluated later  (throws), and
//   - a global-object property only later modules install       (undefined).
//
// The order is the one the build produced:
//   AIS6_DESK_EVAL_ORDER=/tmp/order.json npm run build:app
//   node tooling/desk-ts/eval-order.mjs /tmp/order.json
// Exit 1 when a finding is not in tooling/desk-ts/eval-order-allow.json.
import { existsSync, readFileSync } from "node:fs";
import { dirname, join, relative } from "node:path";
import { fileURLToPath } from "node:url";
import * as acorn from "acorn";
import { analyze } from "eslint-scope";
import { transformSync } from "esbuild";

const desk = fileURLToPath(new URL("../../apps/desktop/", import.meta.url));
const orderFile = process.argv[2];
if (!orderFile) { console.error("usage: node tooling/desk-ts/eval-order.mjs <order.json>"); process.exit(2); }
const order = JSON.parse(readFileSync(orderFile, "utf8"));
const BOOT_WINDOW = "\0desk-boot-window:";
const rel = (id) => (id.startsWith(desk) ? relative(desk, id) : id.replace(/\0/g, ""));
const GLOBAL_ROOTS = new Set(["window", "globalThis", "self"]);
const SYNC_CALLBACKS = new Set(["forEach", "map", "filter", "reduce", "some", "every", "find", "findIndex", "flatMap", "sort", "fromEntries", "from"]);

function parseModule(id) {
  let js;
  if (id.startsWith(BOOT_WINDOW)) js = `import { bootWindow } from ${JSON.stringify(join(desk, id.slice(BOOT_WINDOW.length)))};\nbootWindow();\n`;
  else if (!id.startsWith(desk) || !existsSync(id)) return null;
  else if (/\.tsx?$/.test(id)) {
    js = transformSync(readFileSync(id, "utf8"), {
      loader: id.endsWith(".tsx") ? "tsx" : "ts", jsx: "automatic", jsxImportSource: "preact",
      format: "esm", target: "es2022", tsconfigRaw: { compilerOptions: { verbatimModuleSyntax: false } },
    }).code;
  } else if (id.endsWith(".js")) js = readFileSync(id, "utf8");
  else return null;
  let ast;
  try { ast = acorn.parse(js, { ecmaVersion: "latest", sourceType: "module", ranges: true, locations: true }); } catch { return null; }
  const scopes = analyze(ast, { ecmaVersion: 2022, sourceType: "module" });
  const refs = new Map();
  for (const scope of scopes.scopes) for (const ref of scope.references) refs.set(ref.identifier, ref);
  const moduleScope = scopes.scopes.find((s) => s.type === "module");
  const reexports = new Map();
  const exportsLocal = new Map();
  for (const node of ast.body) {
    if (node.type === "ExportNamedDeclaration" && node.source) for (const s of node.specifiers) reexports.set(s.exported.name, { source: node.source.value, name: s.local.name });
    else if (node.type === "ExportNamedDeclaration" && !node.declaration) for (const s of node.specifiers) exportsLocal.set(s.exported.name, s.local.name);
  }
  const dir = id.startsWith(BOOT_WINDOW) ? desk : dirname(id);
  return { id, js, ast, refs, moduleScope, reexports, exportsLocal, dir };
}

const modules = new Map();
const indexOf = new Map();
order.forEach((id, i) => { indexOf.set(id, i); const m = parseModule(id); if (m) modules.set(id, m); });

// global-object properties: the first module (in evaluation order) that installs each
const installedAt = new Map();
function walkAll(node, visit, parents = []) {
  if (!node || typeof node.type !== "string") return;
  visit(node, parents);
  parents.push(node);
  for (const key of Object.keys(node)) {
    const value = node[key];
    if (Array.isArray(value)) value.forEach((child) => walkAll(child, visit, parents));
    else if (value && typeof value.type === "string") walkAll(value, visit, parents);
  }
  parents.pop();
}
const keyName = (node, computed) => (!computed && node?.type === "Identifier" ? node.name : node?.type === "Literal" && typeof node.value === "string" ? node.value : null);
// a window module installs when its boot window's bootWindow() runs
const installIndex = new Map();
for (const [id] of modules) {
  if (!id.startsWith(BOOT_WINDOW)) continue;
  const entry = join(desk, id.slice(BOOT_WINDOW.length));
  const seen = new Set();
  const visit = (file) => {
    if (seen.has(file) || !modules.has(file) || !file.includes("/app/windows/")) return;
    seen.add(file);
    if (!installIndex.has(file)) installIndex.set(file, indexOf.get(id));
    const m = modules.get(file);
    for (const node of m.ast.body) if ((node.type === "ImportDeclaration" || node.type === "ExportNamedDeclaration") && node.source) visit(join(m.dir, node.source.value));
  };
  visit(entry);
}
for (const [id, m] of modules) {
  const at = installIndex.get(id) ?? indexOf.get(id);
  const note = (name) => { if (name && (!installedAt.has(name) || installedAt.get(name) > at)) installedAt.set(name, at); };
  const objects = new Map();
  walkAll(m.ast, (node) => {
    if (node.type === "VariableDeclarator" && node.id.type === "Identifier" && node.init?.type === "ObjectExpression") objects.set(node.id.name, node.init);
  });
  const keys = (arg) => { const o = arg?.type === "Identifier" ? objects.get(arg.name) : arg; if (o?.type === "ObjectExpression") for (const p of o.properties) note(p.key && keyName(p.key, p.computed)); };
  walkAll(m.ast, (node) => {
    if (node.type === "AssignmentExpression" && node.left.type === "MemberExpression" && node.left.object.type === "Identifier" && GLOBAL_ROOTS.has(node.left.object.name)) note(keyName(node.left.property, node.left.computed));
    if (node.type !== "CallExpression") return;
    if (node.callee.type === "Identifier" && node.callee.name === "exposeDeskGlobals") keys(node.arguments[0]);
    if (node.callee.type === "MemberExpression" && node.callee.object.type === "Identifier" && node.callee.object.name === "Object" && node.arguments[0]?.type === "Identifier" && GLOBAL_ROOTS.has(node.arguments[0].name)) {
      const method = keyName(node.callee.property, node.callee.computed);
      if (method === "defineProperty") note(keyName(node.arguments[1], true));
      if (method === "assign") node.arguments.slice(1).forEach(keys);
    }
  });
}

// where a top-level binding of a module really lives (through imports and re-exports)
function origin(m, variable, depth = 0) {
  const def = variable.defs[0];
  if (!def || depth > 8) return null;
  if (def.type === "ImportBinding") {
    if (def.node.type !== "ImportSpecifier") return null;
    return exported(join(m.dir, def.parent.source.value), def.node.imported.name, depth + 1);
  }
  return { module: m, variable, def };
}
function exported(file, name, depth = 0) {
  const m = modules.get(file);
  if (!m || depth > 8) return null;
  const re = m.reexports.get(name);
  if (re) return exported(join(m.dir, re.source), re.name, depth + 1);
  const local = m.exportsLocal.get(name) || name;
  const variable = m.moduleScope.set.get(local);
  return variable ? origin(m, variable, depth + 1) : null;
}

const isFunction = (node) => node.type === "FunctionDeclaration" || node.type === "FunctionExpression" || node.type === "ArrowFunctionExpression";
const findings = new Map();
function report(kind, root, m, node, name, owner) {
  const key = `${kind} ${rel(root.id)} reads ${name}${owner ? ` of ${rel(owner)}` : ""} (in ${rel(m.id)})`;
  if (!findings.has(key)) findings.set(key, m.js.slice(Math.max(0, node.start - 50), node.end + 50).replace(/\s+/g, " "));
}

function guardedMember(parents, node) {
  const parent = parents[parents.length - 1];
  // window.X?.y, window.X || fallback, typeof window.X, if (window.X) ...
  const grand = parents[parents.length - 2];
  if (parent?.type === "MemberExpression" && parent.object === node && parent.optional) return true;
  if (parent?.type === "ChainExpression" || grand?.type === "ChainExpression") return true;
  if (parent?.type === "UnaryExpression" || parent?.type === "LogicalExpression" || parent?.type === "IfStatement" || parent?.type === "ConditionalExpression") return true;
  if (parent?.type === "CallExpression" && parent.callee === node && parent.optional) return true;
  return false;
}

function execute(root, m, node, seen) {
  const rootIndex = indexOf.get(root.id);
  walkExecuted(node, [], (n, parents) => {
    if (n.type === "Identifier") {
      const ref = m.refs.get(n);
      if (!ref) return;
      if (!ref.resolved) {
        // a bare global
        if (!ref.isRead()) return;
        const at = installedAt.get(n.name);
        const typeofOperand = parents[parents.length - 1]?.type === "UnaryExpression";
        if (at !== undefined && at > rootIndex && !typeofOperand) report("LATE-GLOBAL", root, m, n, n.name, order[at]);
        return;
      }
      if (ref.resolved.scope !== m.moduleScope) return;
      const o = origin(m, ref.resolved);
      if (!o) return;
      const kind = o.def.type === "FunctionName" ? "function" : o.def.type === "ClassName" ? "class" : o.def.parent?.kind || "other";
      const ownerIndex = indexOf.get(o.module.id);
      if (ref.isRead() && (kind === "const" || kind === "let" || kind === "class") && ownerIndex > rootIndex) report("TDZ", root, m, n, o.variable.name, o.module.id);
      // a call: run the callee's body too
      const parent = parents[parents.length - 1];
      if (parent?.type === "CallExpression" && parent.callee === n) {
        let body = null;
        if (o.def.type === "FunctionName") body = o.def.node;
        else if (o.def.type === "Variable" && o.def.node.init && isFunction(o.def.node.init)) body = o.def.node.init;
        if (body && !seen.has(body)) { seen.add(body); execute(root, o.module, body.body, seen); }
      }
      return;
    }
    if (n.type === "MemberExpression" && n.object.type === "Identifier" && GLOBAL_ROOTS.has(n.object.name) && !m.refs.get(n.object)?.resolved) {
      const name = keyName(n.property, n.computed);
      const parent = parents[parents.length - 1];
      if (!name || (parent?.type === "AssignmentExpression" && parent.left === n)) return;
      const at = installedAt.get(name);
      if (at !== undefined && at > rootIndex) report(guardedMember(parents, n) ? "LATE-GLOBAL-GUARDED" : "LATE-GLOBAL", root, m, n, name, order[at]);
    }
  });
}

// Visit what runs when `node` runs: not the bodies of functions that are only
// defined, but those of functions called on the spot and of callbacks the
// array methods call synchronously.
function walkExecuted(node, parents, visit) {
  if (!node || typeof node.type !== "string") return;
  if (isFunction(node)) {
    const parent = parents[parents.length - 1];
    const immediate = parent?.type === "CallExpression" && (parent.callee === node
      || (parent.callee.type === "MemberExpression" && SYNC_CALLBACKS.has(keyName(parent.callee.property, parent.callee.computed))));
    if (!immediate) return;
    parents.push(node);
    walkExecuted(node.body, parents, visit);
    parents.pop();
    return;
  }
  if (node.type === "ClassDeclaration" || node.type === "ClassExpression") {
    if (node.superClass) { parents.push(node); walkExecuted(node.superClass, parents, visit); parents.pop(); }
    return;
  }
  if (node.type === "ImportDeclaration" || node.type === "ExportAllDeclaration") return;
  if (node.type === "ExportNamedDeclaration") { if (node.declaration) walkExecuted(node.declaration, parents, visit); return; }
  if (node.type === "FunctionDeclaration") return;
  visit(node, parents);
  parents.push(node);
  for (const key of Object.keys(node)) {
    if (node.type === "MemberExpression" && key === "property" && !node.computed) continue;
    if (node.type === "Property" && key === "key" && !node.computed) continue;
    const value = node[key];
    if (Array.isArray(value)) value.forEach((child) => walkExecuted(child, parents, visit));
    else if (value && typeof value.type === "string") walkExecuted(value, parents, visit);
  }
  parents.pop();
}

for (const id of order) {
  const m = modules.get(id);
  if (!m) continue;
  execute(m, m, m.ast, new Set());
}

const allowFile = fileURLToPath(new URL("./eval-order-allow.json", import.meta.url));
const allow = existsSync(allowFile) ? JSON.parse(readFileSync(allowFile, "utf8")) : {};
const open = [...findings].filter(([key]) => !(key in allow));
const count = (kind) => open.filter(([key]) => key.startsWith(`${kind} `)).length;
console.log(`eval-order: ${order.length} modules in the boot chunk; ${count("TDZ")} uninitialised reads, ${count("LATE-GLOBAL")} late globals, ${count("LATE-GLOBAL-GUARDED")} guarded late globals (${Object.keys(allow).length} allowed)`);
for (const [key, where] of open) {
  if (key.startsWith("LATE-GLOBAL-GUARDED") && !process.argv.includes("--all")) continue;
  console.log(`  ${key}\n      ${where}`);
}
process.exit(open.some(([key]) => !key.startsWith("LATE-GLOBAL-GUARDED")) ? 1 : 0);
