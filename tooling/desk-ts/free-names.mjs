// Free names across the desk's modules (DESK-TS-PREACT-MIGRATION-2026-12-02, M5).
//
// Desk files are ES modules. A name a module reads and neither declares nor
// imports must be a property of the global object at the moment it is read.
// On 2026-12-03 deleting the boot link left core files reading
// `getTeachTextDocumentName`, which no module published, and the built desk
// could not start. This is the census behind the gate that keeps that class
// out (tests/features/desk-free-names.test.mjs).
//
// For every desk module it lists each free name the module reads (scope
// analysis of the module with types stripped) that the browser does not
// provide, and says where the name comes from:
//   boot       a boot-graph module declares it at top level   -> import it
//   published  some module (or classic script) puts it on the
//              global object: exposeDeskGlobals({...}),
//              window.x = ..., Object.defineProperty(window, "x"),
//              Object.assign(window, {...}), or a top-level
//              declaration of a classic script                -> a global
//   lazy       only a lazy module declares it and nothing
//              publishes it                                   -> defect
//   none       nothing declares or publishes it               -> defect
//
//   node tooling/desk-ts/free-names.mjs [--json out.json]
import { existsSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { join, relative } from "node:path";
import { fileURLToPath } from "node:url";
import * as acorn from "acorn";
import { analyze } from "eslint-scope";
import { buildSync, transformSync } from "esbuild";
import { appRuntimePaths } from "../runtime-manifest.mjs";
import { deskSource } from "./desk-paths.mjs";

export const desk = fileURLToPath(new URL("../../apps/desktop/", import.meta.url));
const root = fileURLToPath(new URL("../../", import.meta.url));

// Names every browser provides: tooling/desk-ts/browser-globals.json, the own
// and inherited property names of a blank page's window in Chromium and
// WebKit, plus the language's own.
export function browserGlobalNames() {
  const file = process.env.AIS6_BROWSER_GLOBALS || fileURLToPath(new URL("./browser-globals.json", import.meta.url));
  const names = new Set(JSON.parse(readFileSync(file, "utf8")));
  for (const name of ["undefined", "NaN", "Infinity", "globalThis", "arguments"]) names.add(name);
  return names;
}

export function deskModuleFiles() {
  return [join(desk, "app.ts"), ...readdirSync(join(desk, "app"), { recursive: true })
    .filter((name) => /\.tsx?$/.test(name) && !name.endsWith(".d.ts"))
    .map((name) => join(desk, "app", name))]
    .filter((file) => !/\/(vendor|chunks|generated)\//.test(file))
    .sort();
}

// Classic scripts of the desk: their top-level `function` and `var` become
// properties of the global object when a <script> runs them, and their
// top-level `const`/`let` are global lexical names every module sees.
export function classicScriptFiles() {
  return readdirSync(join(desk, "app"), { recursive: true })
    .filter((name) => name.endsWith(".js") && !/(^|\/)(vendor|chunks|islands)\//.test(name))
    .filter((name) => !existsSync(join(desk, "app", `${name.slice(0, -3)}.ts`)))
    .map((name) => join(desk, "app", name))
    .sort();
}

// The boot graph: every module statically reachable from the boot list.
export function bootGraph() {
  const bootEntries = [...appRuntimePaths.map(deskSource).filter((p) => /\.tsx?$/.test(p)).map((p) => join(desk, p)), join(desk, "app.ts")];
  const meta = buildSync({
    stdin: { contents: bootEntries.map((p) => `import ${JSON.stringify(p)};`).join("\n"), resolveDir: desk, loader: "ts" },
    bundle: true, write: false, metafile: true, format: "esm", platform: "browser",
    jsx: "automatic", jsxImportSource: "preact", logLevel: "silent",
    external: ["preact", "preact/*", "@preact/*"],
  }).metafile;
  return new Set(Object.keys(meta.inputs).map((p) => join(root, p)));
}

function patternNames(p, out) {
  if (!p) return;
  if (p.type === "Identifier") out.push(p.name);
  else if (p.type === "ObjectPattern") p.properties.forEach((q) => patternNames(q.type === "RestElement" ? q.argument : q.value, out));
  else if (p.type === "ArrayPattern") p.elements.forEach((q) => patternNames(q, out));
  else if (p.type === "AssignmentPattern") patternNames(p.left, out);
  else if (p.type === "RestElement") patternNames(p.argument, out);
}

function declarationNames(node, out) {
  if (!node) return;
  if (node.type === "FunctionDeclaration" || node.type === "ClassDeclaration") { if (node.id) out.push(node.id.name); }
  else if (node.type === "VariableDeclaration") node.declarations.forEach((d) => patternNames(d.id, out));
}

const GLOBAL_ROOTS = new Set(["window", "globalThis", "self"]);
const keyName = (node, computed) => {
  if (!node) return null;
  if (!computed && node.type === "Identifier") return node.name;
  if (node.type === "Literal" && typeof node.value === "string") return node.value;
  return null;
};

function walk(node, visit, parents = []) {
  if (!node || typeof node.type !== "string") return;
  visit(node, parents);
  parents.push(node);
  for (const key of Object.keys(node)) {
    if (key === "parent") continue;
    const value = node[key];
    if (Array.isArray(value)) value.forEach((child) => walk(child, visit, parents));
    else if (value && typeof value.type === "string") walk(value, visit, parents);
  }
  parents.pop();
}

// Does `test` hold a presence check of `name` (`typeof name`, `window.name`,
// `globalThis.name`)?
function testsPresence(test, name) {
  let found = false;
  walk(test, (node) => {
    if (node.type === "UnaryExpression" && node.operator === "typeof" && node.argument.type === "Identifier" && node.argument.name === name) found = true;
    if (node.type === "MemberExpression" && node.object.type === "Identifier" && GLOBAL_ROOTS.has(node.object.name) && keyName(node.property, node.computed) === name) found = true;
  });
  return found;
}

const isFunction = (node) => node.type === "FunctionDeclaration" || node.type === "FunctionExpression" || node.type === "ArrowFunctionExpression";

// A read is guarded when it is the operand of `typeof`, or sits where a
// presence check of the same name decides whether it runs: the branch of an
// `if`/`?:`, the right side of `&&`/`||`/`??`, or after an earlier
// `if (<presence check>) return/throw/continue/break` in an enclosing block.
function guarded(node, parents, name) {
  const parent = parents[parents.length - 1];
  if (parent?.type === "UnaryExpression" && parent.operator === "typeof") return true;
  let child = node;
  for (let i = parents.length - 1; i >= 0; i -= 1) {
    const p = parents[i];
    if ((p.type === "IfStatement" || p.type === "ConditionalExpression") && child !== p.test && testsPresence(p.test, name)) return true;
    if (p.type === "LogicalExpression" && child === p.right && testsPresence(p.left, name)) return true;
    if (p.type === "BlockStatement" || p.type === "Program") {
      for (const statement of p.body) {
        if (statement === child) break;
        if (statement.type === "IfStatement" && testsPresence(statement.test, name)) return true;
      }
    }
    if (p.type === "TryStatement" && child === p.block) return true;
    child = p;
  }
  return false;
}

/**
 * One module: its top-level declarations, exports, imports, the names it puts
 * on the global object, and its free reads.
 */
export function analyzeModule(file, text, { classic = false } = {}) {
  const js = classic ? text : transformSync(text, {
    loader: file.endsWith(".tsx") ? "tsx" : "ts", jsx: "automatic", jsxImportSource: "preact",
    format: "esm", target: "es2022", tsconfigRaw: { compilerOptions: { verbatimModuleSyntax: false } },
  }).code;
  const ast = acorn.parse(js, { ecmaVersion: "latest", sourceType: classic ? "script" : "module", ranges: true, allowReturnOutsideFunction: classic });
  const declared = [];
  const exported = [];
  const imported = new Map();
  for (const node of ast.body) {
    if (node.type === "ImportDeclaration") {
      for (const s of node.specifiers) imported.set(s.local.name, node.source.value);
    } else if (node.type === "ExportNamedDeclaration") {
      if (node.declaration) { declarationNames(node.declaration, declared); declarationNames(node.declaration, exported); }
      else if (!node.source) for (const s of node.specifiers) exported.push(s.exported.name);
      else for (const s of node.specifiers) exported.push(s.exported.name);
    } else {
      declarationNames(node, declared);
    }
  }
  // names placed on the global object
  const roots = new Set(GLOBAL_ROOTS);
  // `const bag = window`, and the parameter of `(function (root) { ... })(window)`
  // or `(typeof globalThis !== "undefined" ? globalThis : window)`
  const namesGlobal = (node) => {
    if (!node) return false;
    if (node.type === "Identifier") return roots.has(node.name);
    if (node.type === "ConditionalExpression") return namesGlobal(node.consequent) || namesGlobal(node.alternate);
    if (node.type === "LogicalExpression") return namesGlobal(node.left) || namesGlobal(node.right);
    return false;
  };
  walk(ast, (node) => {
    if (node.type === "VariableDeclarator" && node.id.type === "Identifier" && namesGlobal(node.init)) roots.add(node.id.name);
    if (node.type === "CallExpression" && (node.callee.type === "FunctionExpression" || node.callee.type === "ArrowFunctionExpression")) {
      node.callee.params.forEach((param, index) => { if (param.type === "Identifier" && namesGlobal(node.arguments[index])) roots.add(param.name); });
    }
  });
  const published = new Set();
  // `const surface = { a, b }` anywhere in the module, for Object.assign(window, surface)
  const objects = new Map();
  walk(ast, (node) => {
    if (node.type === "VariableDeclarator" && node.id.type === "Identifier" && node.init) {
      let init = node.init;
      if (init.type === "CallExpression" && init.callee.type === "MemberExpression" && init.callee.object.type === "Identifier" && init.callee.object.name === "Object" && keyName(init.callee.property, false) === "freeze") init = init.arguments[0];
      if (init?.type === "ObjectExpression") objects.set(node.id.name, init);
    }
  });
  const publishKeys = (arg) => {
    const object = arg?.type === "Identifier" ? objects.get(arg.name) : arg;
    if (object?.type !== "ObjectExpression") return;
    for (const p of object.properties) { const name = p.key && keyName(p.key, p.computed); if (name) published.add(name); }
  };
  const isRoot = (node) => node?.type === "Identifier" && roots.has(node.name);
  walk(ast, (node) => {
    if (node.type === "AssignmentExpression" && node.left.type === "MemberExpression" && isRoot(node.left.object)) {
      const name = keyName(node.left.property, node.left.computed);
      if (name) published.add(name);
    }
    if (node.type !== "CallExpression") return;
    const callee = node.callee;
    const [first, second] = node.arguments;
    if (callee.type === "Identifier" && callee.name === "exposeDeskGlobals") publishKeys(first);
    if (callee.type === "MemberExpression" && callee.object.type === "Identifier" && callee.object.name === "Object" && isRoot(first)) {
      const method = keyName(callee.property, callee.computed);
      if (method === "defineProperty") { const name = keyName(second, true); if (name) published.add(name); }
      if (method === "assign") {
        for (const arg of node.arguments.slice(1)) publishKeys(arg);
      }
      if (method === "defineProperties") publishKeys(second);
    }
  });
  // free reads
  const scopes = analyze(ast, { ecmaVersion: 2022, sourceType: classic ? "script" : "module" });
  const free = new Map();
  const refNodes = new Map();
  for (const ref of scopes.globalScope.through) {
    const name = ref.identifier.name;
    const entry = free.get(name) || { read: false, write: false, guarded: true, loadTime: false };
    if (ref.isWrite()) entry.write = true;
    if (ref.isRead() || !ref.isWrite()) entry.read = true;
    free.set(name, entry);
    refNodes.set(ref.identifier, name);
  }
  walk(ast, (node, parents) => {
    const name = refNodes.get(node);
    if (!name) return;
    const entry = free.get(name);
    if (!guarded(node, parents, name)) entry.guarded = false;
    if (!parents.some(isFunction)) entry.loadTime = true;
  });
  if (classic) for (const name of declared) free.delete(name);
  return { declared, exported, imported, published, free };
}

/** The whole desk: every module's analysis plus who declares and publishes what. */
export function census() {
  const browser = browserGlobalNames();
  const files = deskModuleFiles();
  const boot = bootGraph();
  const modules = new Map();
  for (const file of files) modules.set(file, analyzeModule(file, readFileSync(file, "utf8")));
  const declarers = new Map();   // name -> files declaring at top level
  const publishers = new Map();  // name -> files (or classic scripts) publishing
  const push = (map, name, file) => { if (!map.has(name)) map.set(name, []); map.get(name).push(file); };
  for (const [file, info] of modules) {
    for (const name of info.declared) push(declarers, name, file);
    for (const name of info.published) push(publishers, name, file);
  }
  for (const file of classicScriptFiles()) {
    let info;
    try { info = analyzeModule(file, readFileSync(file, "utf8"), { classic: true }); } catch { continue; }
    // a UMD file is bundled as a module in the page: only what it assigns
    const umd = /\bmodule\.exports\b/.test(readFileSync(file, "utf8"));
    if (!umd) for (const name of info.declared) push(publishers, name, file);
    for (const name of info.published) push(publishers, name, file);
  }
  const rows = [];
  for (const [file, info] of modules) {
    for (const [name, use] of info.free) {
      if (browser.has(name)) continue;
      const declaredIn = (declarers.get(name) || []).filter((f) => f !== file);
      const bootDecl = declaredIn.filter((f) => boot.has(f));
      const publishedIn = publishers.get(name) || [];
      const kind = bootDecl.length ? "boot" : publishedIn.length ? "published" : declaredIn.length ? "lazy" : "none";
      rows.push({
        file: relative(desk, file), boot: boot.has(file), name, kind,
        from: (bootDecl.length ? bootDecl : declaredIn).map((f) => relative(desk, f)),
        exported: bootDecl.some((f) => modules.get(f).exported.includes(name)),
        publishedBy: publishedIn.map((f) => relative(desk, f)),
        publishedByBoot: publishedIn.some((f) => boot.has(f)),
        write: use.write, guarded: use.guarded, loadTime: use.loadTime,
      });
    }
  }
  return { rows, modules, boot, files, declarers, publishers, browser };
}

// --- the gate -----------------------------------------------------------------
// tooling/desk-ts/published-globals.json is the explicit list:
//   published   every name desk modules still read bare, with the files that
//               put it on the global object;
//   afterLoad   per boot module, the names it reads WITHOUT a presence check
//               although only lazy modules publish them: each is read after
//               that module's loader has run (a command of a lazily loaded
//               window, a window-registry render hook);
//   unprovided  names nothing declares or publishes: defects on record.
// The list may only shrink. A new bare read must become an import; a name that
// has to stay global is added to the list by hand, in a reviewed diff.
export const publishedGlobalsFile = fileURLToPath(new URL("./published-globals.json", import.meta.url));

/** What the list would be for the desk as it is. */
export function describeFreeNames(c) {
  const published = {};
  const afterLoad = {};
  const unprovided = {};
  for (const row of c.rows) {
    if (row.kind === "published") {
      published[row.name] = [...new Set(row.publishedBy)].sort();
      if (row.boot && !row.publishedByBoot && !row.guarded) (afterLoad[row.file] ||= []).push(row.name);
    } else if (row.kind !== "boot") {
      const entry = (unprovided[row.name] ||= { readers: [], throws: false });
      entry.readers.push(row.file);
      if (!row.guarded) entry.throws = true;
    }
  }
  const sorted = (object) => Object.fromEntries(Object.keys(object).sort().map((key) => [key, Array.isArray(object[key]) ? [...object[key]].sort() : object[key]]));
  for (const entry of Object.values(unprovided)) entry.readers.sort();
  return { published: sorted(published), afterLoad: sorted(afterLoad), unprovided: sorted(unprovided) };
}

/** Every way the desk's bare reads differ from the list; empty when the gate holds. */
export function checkFreeNames(c, list) {
  const problems = [];
  const now = describeFreeNames(c);
  for (const row of c.rows) {
    if (row.kind === "boot") problems.push(`${row.file} reads ${row.name} without importing it (${row.from.join(", ")} declares it): run node tooling/desk-ts/bare-imports.mjs`);
  }
  for (const [name, publishers] of Object.entries(now.published)) {
    const listed = list.published[name];
    const readers = c.rows.filter((row) => row.name === name).map((row) => row.file).join(", ");
    if (!listed) problems.push(`${readers} read${readers.includes(",") ? "" : "s"} the global ${name} (published by ${publishers.join(", ")}), which is not in the list of published globals`);
    else if (!listed.every((file) => publishers.includes(file))) problems.push(`${name}: the list says ${listed.join(", ")} publishes it; ${publishers.join(", ")} does`);
  }
  for (const name of Object.keys(list.published)) if (!now.published[name]) problems.push(`${name} is listed as a published global but no desk module reads it bare (or nothing publishes it) any more: remove it from the list`);
  for (const [file, names] of Object.entries(now.afterLoad)) {
    for (const name of names) {
      if (!(list.afterLoad[file] || []).includes(name)) problems.push(`${file} (a boot module) reads ${name} without a presence check, and only a lazy module publishes it (${now.published[name].join(", ")}): guard the read, or list it under afterLoad when it can only run after that module's loader`);
    }
  }
  for (const [file, names] of Object.entries(list.afterLoad)) {
    for (const name of names) if (!(now.afterLoad[file] || []).includes(name)) problems.push(`${file}: ${name} is listed under afterLoad but is no longer read that way: remove it from the list`);
  }
  for (const [name, entry] of Object.entries(now.unprovided)) {
    const listed = list.unprovided[name];
    for (const reader of entry.readers) {
      if (!listed?.readers.includes(reader)) problems.push(`${reader} reads ${name}, which no desk module declares or publishes and no browser provides`);
    }
    if (listed && entry.throws && !listed.throws) problems.push(`${name} is now read without a presence check: the read throws`);
  }
  for (const [name, entry] of Object.entries(list.unprovided)) {
    for (const reader of entry.readers) if (!now.unprovided[name]?.readers.includes(reader)) problems.push(`${name} in ${reader} is listed as unprovided but is no longer read (or is provided now): remove it from the list`);
  }
  return problems;
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const c = census();
  const { rows, boot, files } = c;
  const count = (pred) => rows.filter(pred).length;
  console.log(`free-names: ${files.length} modules (${files.filter((f) => boot.has(f)).length} boot), ${rows.length} free names read`);
  for (const kind of ["boot", "published", "lazy", "none"]) {
    console.log(`  ${kind}: ${count((r) => r.kind === kind)} (unguarded ${count((r) => r.kind === kind && !r.guarded)}; in boot modules ${count((r) => r.kind === kind && r.boot)}; written ${count((r) => r.kind === kind && r.write)})`);
  }
  console.log(`  published only by lazy modules, read unguarded in a boot module: ${count((r) => r.kind === "published" && r.boot && !r.publishedByBoot && !r.guarded)}`);
  const out = process.argv.indexOf("--json");
  if (out > 0) writeFileSync(process.argv[out + 1], JSON.stringify(rows, null, 1));
  // --write-list: regenerate the list from the desk as it is, keeping the
  // notes on unprovided names. For shrinking it; an addition is a reviewed edit.
  if (process.argv.includes("--write-list")) {
    const next = describeFreeNames(c);
    const previous = existsSync(publishedGlobalsFile) ? JSON.parse(readFileSync(publishedGlobalsFile, "utf8")) : { unprovided: {} };
    for (const [name, entry] of Object.entries(next.unprovided)) entry.note = previous.unprovided?.[name]?.note || "";
    // one entry per line
    const section = (object) => `{\n${Object.entries(object).map(([key, value]) => `    ${JSON.stringify(key)}: ${JSON.stringify(value)}`).join(",\n")}\n  }`;
    writeFileSync(publishedGlobalsFile, `{\n  "published": ${section(next.published)},\n  "afterLoad": ${section(next.afterLoad)},\n  "unprovided": ${section(next.unprovided)}\n}\n`);
    console.log(`  wrote ${Object.keys(next.published).length} published globals, ${Object.values(next.afterLoad).flat().length} after-load reads, ${Object.keys(next.unprovided).length} unprovided names`);
  }
}
