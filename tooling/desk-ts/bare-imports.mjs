// Bare cross-module names become imports (DESK-TS-PREACT-MIGRATION-2026-12-02, M5).
//
// A desk module that reads another boot module's top-level name without
// importing it only worked while the boot modules ran as one scope (the boot
// link) or because the owner also put the name on the global object. This
// rewrites every such read (free-names.mjs finds them) into an import:
//
//   - the name is declared at the top of a boot file of the manifest: import
//     it from that file;
//   - else it is declared at the top of a boot window module, and that module
//     or a sibling puts the same name on the global object: import it from
//     the declaring module (`export` is added when it was missing);
//   - a module that ASSIGNS such a name calls the owner's generated setter
//     instead (`assign<Name>(value)`, added to the owner when missing; the
//     contracts' bridge turns the call back into the assignment).
//
// Names only a lazy module provides, and names that exist only as properties
// of the global object, stay bare: the gate (tests/features/desk-free-names)
// holds them to tooling/desk-ts/published-globals.json.
//
//   node tooling/desk-ts/bare-imports.mjs           rewrite in place
//   node tooling/desk-ts/bare-imports.mjs --check   exit 1 if a rewrite is due
import { readFileSync, writeFileSync } from "node:fs";
import { stripTypeScriptTypes } from "node:module";
import { dirname, join, relative } from "node:path";
import { fileURLToPath } from "node:url";
import * as acorn from "acorn";
import { analyze } from "eslint-scope";
import { appRuntimePaths } from "../runtime-manifest.mjs";
import { deskSource, isWindowEntry } from "./desk-paths.mjs";
import { census, desk } from "./free-names.mjs";

const check = process.argv.includes("--check");
const rel = (file) => relative(desk, file);

function strip(file, text) {
  const warn = process.emitWarning;
  process.emitWarning = () => {};
  try { return stripTypeScriptTypes(text, { mode: "strip", sourceUrl: file }); } finally { process.emitWarning = warn; }
}

/** Where each bare name of each module comes from: Map<file, Map<name, ownerFile>>. */
export function resolveBareNames(c = census()) {
  const linked = new Set(appRuntimePaths.map(deskSource).filter((p) => p.endsWith(".ts") && !isWindowEntry(p)).map((p) => join(desk, p)));
  const plan = new Map();
  for (const row of c.rows) {
    if (row.kind !== "boot") continue;
    const file = join(desk, row.file);
    const declared = (c.declarers.get(row.name) || []).filter((f) => c.boot.has(f) && f !== file);
    const inLinked = declared.filter((f) => linked.has(f));
    let owner = null;
    if (inLinked.length === 1) owner = inLinked[0];
    else if (inLinked.length > 1) throw new Error(`${row.name}: declared by ${inLinked.map(rel).join(", ")}`);
    else {
      // a boot window's name: the declaring module, when the window publishes that name
      const published = (c.publishers.get(row.name) || []).some((f) => c.boot.has(f));
      if (published && declared.length === 1) owner = declared[0];
      else if (published && declared.length > 1) throw new Error(`${row.name}: declared by ${declared.map(rel).join(", ")}`);
    }
    if (!owner) continue;
    if (!plan.has(file)) plan.set(file, new Map());
    plan.get(file).set(row.name, { owner, write: row.write });
  }
  return plan;
}

const setterName = (name) => `assign${name[0].toUpperCase()}${name.slice(1)}`;

function importSpec(from, to) {
  let spec = relative(dirname(from), to);
  if (!spec.startsWith(".")) spec = `./${spec}`;
  return spec;
}

// Replace each assignment to one of `names` with the setter call. Positions
// come from the type-stripped text, which keeps every character in place.
function rewriteWrites(file, text, names) {
  if (file.endsWith(".tsx")) throw new Error(`${rel(file)}: assigns ${[...names].join(", ")} in a .tsx file; rewrite by hand`);
  const js = strip(file, text);
  const ast = acorn.parse(js, { ecmaVersion: "latest", sourceType: "module", ranges: true });
  const scopes = analyze(ast, { ecmaVersion: 2022, sourceType: "module" });
  const targets = new Set();
  for (const ref of scopes.globalScope.through) if (ref.isWrite() && names.has(ref.identifier.name)) targets.add(ref.identifier);
  const edits = [];
  const visit = (node, parent) => {
    if (!node || typeof node.type !== "string") return;
    if (node.type === "AssignmentExpression" && targets.has(node.left)) {
      const name = node.left.name;
      const setter = setterName(name);
      const op = node.operator;
      if (op === "=") {
        edits.push([node.start, node.right.start, `${setter}(`]);
        edits.push([node.end, node.end, ")"]);
      } else if (op === "||=" || op === "&&=" || op === "??=") {
        edits.push([node.start, node.right.start, `(${name} ${op.slice(0, -1)} ${setter}(`]);
        edits.push([node.end, node.end, "))"]);
      } else {
        edits.push([node.start, node.right.start, `${setter}(${name} ${op.slice(0, -1)} (`]);
        edits.push([node.end, node.end, "))"]);
      }
      targets.delete(node.left);
      visit(node.right, node);
      return;
    }
    if (node.type === "UpdateExpression" && targets.has(node.argument)) {
      const name = node.argument.name;
      const sign = node.operator === "++" ? "+" : "-";
      const used = parent.type !== "ExpressionStatement";
      const undo = node.operator === "++" ? "-" : "+";
      edits.push([node.start, node.end, !node.prefix && used ? `(${setterName(name)}(${name} ${sign} 1) ${undo} 1)` : `${setterName(name)}(${name} ${sign} 1)`]);
      targets.delete(node.argument);
      return;
    }
    for (const key of Object.keys(node)) {
      const value = node[key];
      if (Array.isArray(value)) value.forEach((child) => visit(child, node));
      else if (value && typeof value.type === "string") visit(value, node);
    }
  };
  visit(ast, null);
  if (targets.size) throw new Error(`${rel(file)}: a write of ${[...targets].map((t) => t.name).join(", ")} is not a plain assignment; rewrite by hand`);
  let out = text;
  for (const [start, end, replacement] of edits.sort((a, b) => b[0] - a[0] || b[1] - a[1])) out = out.slice(0, start) + replacement + out.slice(end);
  return out;
}

// Add `names` to the module's import of `spec`, or add the import.
function addImports(file, text, bySpec) {
  let out = text;
  const fresh = [];
  for (const [spec, names] of [...bySpec].sort(([a], [b]) => a.localeCompare(b))) {
    const escaped = spec.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    const existing = new RegExp(`^import \\{([^}]*)\\} from "${escaped}";`, "m").exec(out);
    if (existing) {
      const have = existing[1].split(",").map((part) => part.trim()).filter(Boolean);
      const merged = [...have, ...names.filter((name) => !have.includes(name))];
      out = out.slice(0, existing.index) + `import { ${merged.join(", ")} } from "${spec}";` + out.slice(existing.index + existing[0].length);
    } else {
      fresh.push(`import { ${names.join(", ")} } from "${spec}";`);
    }
  }
  if (!fresh.length) return out;
  const lines = out.split("\n");
  // after the last top-level import (a statement may span lines)
  let at = -1;
  for (let i = 0; i < lines.length; i += 1) {
    if (/^import\s/.test(lines[i])) {
      let end = i;
      while (end < lines.length && !/from\s+["'][^"']+["'];?\s*$|^import\s+["'][^"']+["'];?\s*$/.test(lines[end])) end += 1;
      at = end;
      i = end;
    }
  }
  if (at < 0) {
    at = 0;
    while (at < lines.length && (/^\s*\/\//.test(lines[at]) || lines[at].trim() === "")) at += 1;
    at -= 1;
  }
  lines.splice(at + 1, 0, ...fresh);
  return lines.join("\n");
}

function ensureExport(text, name, file) {
  const pattern = new RegExp(`^((?:async )?function\\*? ${name}\\b|(?:const|let|var|class) ${name}\\b)`, "m");
  if (!pattern.test(text)) throw new Error(`${rel(file)}: cannot find the top-level declaration of ${name} to export`);
  return text.replace(pattern, "export $1");
}

function ensureSetter(text, name, file) {
  const setter = setterName(name);
  if (new RegExp(`^export function ${setter}\\(`, "m").test(text)) return text;
  if (!new RegExp(`^(?:export )?let [^;\\n]*\\b${name}\\b`, "m").test(text)) throw new Error(`${rel(file)}: ${name} is assigned from another module but is not a top-level let`);
  const body = `export function ${setter}(value: typeof ${name}) {\n  ${name} = value;\n  return value;\n}\n`;
  const surface = text.lastIndexOf("\nexposeDeskGlobals(");
  return surface < 0 ? `${text.replace(/\n*$/, "\n")}\n${body}` : `${text.slice(0, surface)}\n${body}${text.slice(surface)}`;
}

// --- the windows' global declarations -------------------------------------------
// app/windows/classic-desk.d.ts declares, for tsc, the desk names the windows
// read as globals. A name that is imported now has no business there: a
// declaration that outlives the global is how tsc stayed clean on 2026-12-03
// while the built desk could not start. It keeps only the names some module
// still reads bare. (restored-globals.d.ts, its sibling, is gone since M5:
// those names are imports or declared window properties now.)
export const seamFiles = ["app/windows/classic-desk.d.ts"].map((path) => join(desk, path));
const DECL = /^ {2}(?:function|const|let|var) ([A-Za-z_$][\w$]*)/;
export function seamDeclarations(text) {
  const lines = text.split("\n");
  const decls = [];
  for (let i = 0; i < lines.length; i += 1) {
    const m = DECL.exec(lines[i]);
    if (!m) continue;
    // the declaration runs to the line ending in `;` at bracket depth 0
    let depth = 0;
    let end = i;
    for (let j = i; j < lines.length; j += 1) {
      for (const ch of lines[j].replace(/\/\/.*$/, "")) {
        if ("({[".includes(ch)) depth += 1;
        else if (")}]".includes(ch)) depth -= 1;
      }
      if (/;\s*$/.test(lines[j]) && depth <= 0) { end = j; break; }
    }
    // with the JSDoc block right above it
    let start = i;
    if (/^\s*\*\/\s*$/.test(lines[i - 1] || "")) {
      start = i - 1;
      while (start > 0 && !/^\s*\/\*\*/.test(lines[start])) start -= 1;
    }
    decls.push({ name: m[1], start, end });
    i = end;
  }
  return decls;
}

/** Declarations in the seam files of names no module reads bare: [{ file, name }]. */
export function staleSeamDeclarations(c) {
  const bare = new Set(c.rows.map((row) => row.name));
  const stale = [];
  for (const file of seamFiles) {
    for (const decl of seamDeclarations(readFileSync(file, "utf8"))) if (!bare.has(decl.name)) stale.push({ file, ...decl });
  }
  return stale;
}

function pruneSeams(c, write) {
  const stale = staleSeamDeclarations(c);
  if (!write) return stale.length;
  for (const file of seamFiles) {
    const drop = stale.filter((decl) => decl.file === file).sort((a, b) => b.start - a.start);
    if (!drop.length) continue;
    const lines = readFileSync(file, "utf8").split("\n");
    for (const decl of drop) lines.splice(decl.start, decl.end - decl.start + 1);
    writeFileSync(file, lines.join("\n").replace(/\n{3,}/g, "\n\n"));
  }
  return stale.length;
}

export function run({ write }) {
  const c = census();
  const plan = resolveBareNames(c);
  const texts = new Map();
  const read = (file) => { if (!texts.has(file)) texts.set(file, readFileSync(file, "utf8")); return texts.get(file); };
  let imports = 0;
  let writes = 0;
  // owners first: exports and setters
  for (const [, names] of plan) {
    for (const [name, { owner, write: assigned }] of names) {
      if (!c.modules.get(owner).exported.includes(name)) {
        texts.set(owner, ensureExport(read(owner), name, owner));
        c.modules.get(owner).exported.push(name);
      }
      if (assigned) texts.set(owner, ensureSetter(read(owner), name, owner));
    }
  }
  for (const [file, names] of plan) {
    let text = read(file);
    const written = new Set([...names].filter(([, v]) => v.write).map(([name]) => name));
    if (written.size) { text = rewriteWrites(file, text, written); writes += written.size; }
    const bySpec = new Map();
    for (const [name, { owner, write: assigned }] of names) {
      const spec = importSpec(file, owner);
      if (!bySpec.has(spec)) bySpec.set(spec, []);
      bySpec.get(spec).push(name);
      if (assigned) bySpec.get(spec).push(setterName(name));
      imports += 1;
    }
    for (const list of bySpec.values()) list.sort();
    texts.set(file, addImports(file, text, bySpec));
  }
  let changed = 0;
  for (const [file, text] of texts) {
    if (text === readFileSync(file, "utf8")) continue;
    changed += 1;
    if (write) writeFileSync(file, text);
  }
  // the declarations follow the names: measured on the rewritten desk
  const seams = pruneSeams(write && changed ? census() : c, write);
  return { imports, writes, changed, seams };
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const result = run({ write: !check });
  console.log(`bare-imports: ${result.imports} names in ${result.changed} files${check ? " are due" : " rewritten"} (${result.writes} assigned through setters); ${result.seams} stale global declarations${check ? "" : " removed"}`);
  if (check && (result.changed || result.seams)) {
    console.error("bare-imports: a rewrite is due (run node tooling/desk-ts/bare-imports.mjs)");
    process.exit(1);
  }
}
