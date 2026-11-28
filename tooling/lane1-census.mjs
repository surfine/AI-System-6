// Lane 1 census: count source-reading assertions against
// packages/desk-islands/src/windows/<dir>/… in tests/features.
//
// A pin is an assertIncludes / assertMatches / assertNotIncludes (or a
// callsIn helper) whose subject resolves to a desk-islands window source
// (or a concatenation that includes one). Behaviour tests that boot the
// desk and assert on the live DOM are invisible here on purpose.
//
// Usage:
//   node tooling/lane1-census.mjs         # print the report
//   node tooling/lane1-census.mjs --json  # machine-readable

import { parse } from "acorn";
import { readdirSync, readFileSync } from "node:fs";
import { join, relative } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const ISLAND_PREFIX = "packages/desk-islands/src/windows/";
const ASSERT_NAMES = new Set(["assertIncludes", "assertMatches", "assertNotIncludes", "assertNotMatches"]);

function repoRoot() {
  return fileURLToPath(new URL("..", import.meta.url));
}

function windowFromIslandPath(path) {
  if (typeof path !== "string" || !path.startsWith(ISLAND_PREFIX)) return null;
  const rest = path.slice(ISLAND_PREFIX.length);
  const slash = rest.indexOf("/");
  return slash === -1 ? rest : rest.slice(0, slash);
}

function literalString(node) {
  if (!node) return null;
  if (node.type === "Literal" && typeof node.value === "string") return node.value;
  if (node.type === "TemplateLiteral" && node.expressions.length === 0) {
    return node.quasis[0]?.value?.cooked ?? null;
  }
  return null;
}

/** A read() path: plain string, or `packages/.../windows/<dir>/${file}`. */
function windowFromReadArg(node) {
  if (!node) return null;
  const lit = literalString(node);
  if (lit) return windowFromIslandPath(lit);
  if (node.type === "TemplateLiteral") {
    const head = node.quasis[0]?.value?.cooked || "";
    if (!head.startsWith(ISLAND_PREFIX)) return null;
    const rest = head.slice(ISLAND_PREFIX.length);
    const slash = rest.indexOf("/");
    return slash === -1 ? (rest || null) : rest.slice(0, slash) || null;
  }
  return null;
}

// Path bindings (`const stageSources = path.join(root, "packages/…/windows/clio-stage")`)
// for the file being measured; a read whose argument uses one reads that window.
let pathBindings = new Map();

/** Windows a path-like expression names: island literals anywhere in it, or a bound path variable. */
function windowsInPath(node, out = new Set()) {
  if (!node || typeof node !== "object") return out;
  const lit = literalString(node);
  if (lit && lit.includes(ISLAND_PREFIX)) {
    const win = windowFromIslandPath(lit.slice(lit.indexOf(ISLAND_PREFIX)));
    if (win) out.add(win);
  }
  if (node.type === "TemplateLiteral") {
    const win = windowFromReadArg(node);
    if (win) out.add(win);
  }
  if (node.type === "Identifier" && pathBindings.has(node.name)) for (const win of pathBindings.get(node.name)) out.add(win);
  for (const key of Object.keys(node)) {
    if (key === "start" || key === "end" || key === "loc") continue;
    const value = node[key];
    if (Array.isArray(value)) for (const item of value) windowsInPath(item, out);
    else if (value && typeof value.type === "string") windowsInPath(value, out);
  }
  return out;
}

/** read(), readFileSync(), fs.readFileSync(), readFile(), readSource()…: any call whose name reads. */
function isReadCall(node) {
  const name = resolveCalleeName(node.callee);
  return typeof name === "string" && /^read/i.test(name) && name !== "readFunction";
}

function collectReadWindows(node, out = new Set()) {
  if (!node || typeof node !== "object") return out;
  if (node.type === "CallExpression") {
    const callee = node.callee;
    if (isReadCall(node) && node.arguments.length) {
      for (const arg of node.arguments) for (const win of windowsInPath(arg)) out.add(win);
    }
    // tests/helpers readTeachTextWindow() joins packages/.../teachtext/{model,view,window}.
    if (callee.type === "Identifier" && callee.name === "readTeachTextWindow") {
      out.add("teachtext");
    }
  }
  for (const key of Object.keys(node)) {
    if (key === "start" || key === "end" || key === "loc") continue;
    const value = node[key];
    if (Array.isArray(value)) for (const item of value) collectReadWindows(item, out);
    else if (value && typeof value.type === "string") collectReadWindows(value, out);
  }
  return out;
}

function walk(node, visit) {
  if (!node || typeof node !== "object") return;
  visit(node);
  for (const key of Object.keys(node)) {
    if (key === "start" || key === "end" || key === "loc") continue;
    const value = node[key];
    if (Array.isArray(value)) for (const item of value) walk(item, visit);
    else if (value && typeof value.type === "string") walk(value, visit);
  }
}

function resolveCalleeName(node) {
  if (!node) return null;
  if (node.type === "Identifier") return node.name;
  if (node.type === "MemberExpression" && !node.computed && node.property.type === "Identifier") {
    return node.property.name;
  }
  return null;
}

function messageFromAssert(node, name) {
  const args = node.arguments || [];
  if (ASSERT_NAMES.has(name)) {
    const msgNode = args[2] || args[1];
    return literalString(msgNode) || "";
  }
  if (name === "assert") return literalString(args[1]) || "";
  return "";
}

function subjectWindows(node, bindings) {
  if (!node) return [];
  if (node.type === "Identifier") return bindings.get(node.name) || [];
  if (node.type === "CallExpression" && node.callee?.type === "MemberExpression" && !isReadCall(node)) {
    // src.slice(…), src.split(…)[n], src.replace(…): the text of src.
    const fromObject = subjectWindows(node.callee.object, bindings);
    if (fromObject.length) return fromObject;
  }
  if (node.type === "MemberExpression") return subjectWindows(node.object, bindings);
  if (node.type === "CallExpression") {
    const name = resolveCalleeName(node.callee);
    if (name === "read") {
      const win = windowFromReadArg(node.arguments[0]);
      return win ? [win] : [];
    }
  }
  return [...collectReadWindows(node)];
}

/** `[ "packages/.../windows/<dir>/…", … ].map((path) => read(path)).join("\n")` */
function windowsFromMapReadJoin(node) {
  if (!node || node.type !== "CallExpression") return [];
  if (resolveCalleeName(node.callee) !== "join") return [];
  const mapCall = node.callee?.object;
  if (!mapCall || mapCall.type !== "CallExpression" || resolveCalleeName(mapCall.callee) !== "map") {
    return [];
  }
  const arrayNode = mapCall.callee?.object;
  if (!arrayNode || arrayNode.type !== "ArrayExpression") return [];
  const wins = new Set();
  for (const el of arrayNode.elements || []) {
    const lit = literalString(el);
    const win = windowFromIslandPath(lit);
    if (win) wins.add(win);
  }
  return [...wins];
}

function recordBinding(bindings, id, init) {
  if (!id || !init) return;
  const fromMap = windowsFromMapReadJoin(init);
  if (fromMap.length) {
    bindings.set(id, fromMap);
    return;
  }
  const wins = new Set(collectReadWindows(init));
  // Derived from a source already read: `const body = src.slice(a, b)`,
  // `${model}\n${window}`, `src + other`.
  walk(init, (inner) => {
    if (inner.type === "Identifier" && bindings.has(inner.name)) for (const win of bindings.get(inner.name)) wins.add(win);
  });
  if (wins.size) {
    bindings.set(id, [...wins]);
    return;
  }
  // A path to a window's sources, read later.
  const paths = [...windowsInPath(init)];
  if (paths.length) pathBindings.set(id, paths);
}

// `has` counts: a Set built from a window's source text (ids matched out of it)
// and then asked `has(id)` is a source read in disguise.
const TEXT_METHODS = new Set(["includes", "match", "matchAll", "indexOf", "lastIndexOf", "search", "startsWith", "endsWith", "has"]);

/** Windows whose source text a test.assert(...) argument inspects: src.includes(…), /re/.test(src), … */
function textCheckWindows(arg, bindings) {
  const wins = new Set();
  walk(arg, (inner) => {
    if (inner.type !== "CallExpression" || inner.callee?.type !== "MemberExpression") return;
    const method = resolveCalleeName(inner.callee);
    if (TEXT_METHODS.has(method)) for (const win of subjectWindows(inner.callee.object, bindings)) wins.add(win);
    if (method === "test" && inner.arguments[0]) for (const win of subjectWindows(inner.arguments[0], bindings)) wins.add(win);
  });
  return [...wins];
}

/**
 * @returns {{ pins: Array<{ window: string, file: string, line: number, kind: string, message: string }>, byWindow: Record<string, number> }}
 */
export function measureLane1Pins(root = repoRoot()) {
  const testsDir = join(root, "tests", "features");
  const listAll = (dir, prefix = "") => readdirSync(join(testsDir, dir), { withFileTypes: true }).flatMap((entry) => {
    const rel = prefix ? `${prefix}/${entry.name}` : entry.name;
    if (entry.isDirectory()) return listAll(join(dir, entry.name), rel);
    return entry.name.endsWith(".mjs") ? [rel] : [];
  });
  const files = listAll("").sort();
  const pins = [];

  for (const name of files) {
    const abs = join(testsDir, name);
    const source = readFileSync(abs, "utf8");
    let ast;
    try {
      ast = parse(source, {
        ecmaVersion: "latest",
        sourceType: "module",
        locations: true,
        allowAwaitOutsideFunction: true,
      });
    } catch (err) {
      throw new Error(`lane1-census: parse failed for tests/features/${name}: ${err.message}`);
    }

    const bindings = new Map();
    pathBindings = new Map();
    const relFile = relative(root, abs).split("\\").join("/");

    // Table literals (`const apps = [["id", "packages/…/windows/<dir>/window.ts"], …]`)
    // so a `for (const [id, path] of apps) read(path)` loop is seen as a read of
    // each window the table names.
    const tables = new Map();
    walk(ast, (node) => {
      if (node.type === "VariableDeclarator" && node.id?.type === "Identifier" && node.init?.type === "ArrayExpression") {
        tables.set(node.id.name, node.init);
      }
    });
    const rowsOf = (right) => {
      const table = right?.type === "Identifier" ? tables.get(right.name) : right;
      return table?.type === "ArrayExpression" ? table.elements.filter(Boolean) : [];
    };
    const windowsAt = (rows, index) => {
      const wins = new Set();
      for (const row of rows) {
        const cell = index === null ? row : row.type === "ArrayExpression" ? row.elements[index] : null;
        const lit = literalString(cell);
        const win = lit && lit.includes(ISLAND_PREFIX) ? windowFromIslandPath(lit.slice(lit.indexOf(ISLAND_PREFIX))) : null;
        if (win) wins.add(win);
      }
      return [...wins];
    };

    walk(ast, (node) => {
      if (node.type === "ForOfStatement" && node.left?.type === "VariableDeclaration") {
        const id = node.left.declarations[0]?.id;
        const rows = rowsOf(node.right);
        if (id?.type === "Identifier") {
          const wins = windowsAt(rows, null);
          if (wins.length) pathBindings.set(id.name, wins);
        } else if (id?.type === "ArrayPattern") {
          id.elements.forEach((element, index) => {
            if (element?.type !== "Identifier") return;
            const wins = windowsAt(rows, index);
            if (wins.length) pathBindings.set(element.name, wins);
          });
        }
      }
      if (node.type === "VariableDeclarator" && node.id?.type === "Identifier") {
        recordBinding(bindings, node.id.name, node.init);
      }
      if (node.type === "AssignmentExpression" && node.left?.type === "Identifier") {
        recordBinding(bindings, node.left.name, node.right);
      }
    });

    walk(ast, (node) => {
      if (node.type !== "CallExpression") return;
      const callName = resolveCalleeName(node.callee);
      if (!callName) return;
      const line = node.loc?.start?.line || 0;

      if (ASSERT_NAMES.has(callName)) {
        const windows = subjectWindows(node.arguments[0], bindings);
        if (!windows.length) return;
        const message = messageFromAssert(node, callName);
        for (const win of windows) {
          pins.push({
            window: win,
            file: relFile,
            line,
            kind: callName,
            message,
          });
        }
        return;
      }

      if (callName === "callsIn") {
        const windows = subjectWindows(node.arguments[0], bindings);
        if (!windows.length) return;
        for (const win of windows) {
          pins.push({
            window: win,
            file: relFile,
            line,
            kind: "callsIn",
            message: literalString(node.arguments[2]) || literalString(node.arguments[1]) || "",
          });
        }
      }
    });

    // test.assert(Boolean(readFunction(islandSource, …))) — one pin per
    // island window when the assert argument has no callsIn (those are
    // already counted).
    walk(ast, (node) => {
      if (node.type !== "CallExpression") return;
      if (resolveCalleeName(node.callee) !== "assert") return;
      const arg = node.arguments[0];
      if (!arg) return;
      let hasCallsIn = false;
      const readFunctionWindows = new Set();
      walk(arg, (inner) => {
        if (inner.type !== "CallExpression") return;
        const innerName = resolveCalleeName(inner.callee);
        if (innerName === "callsIn") hasCallsIn = true;
        if (innerName === "readFunction") {
          for (const win of subjectWindows(inner.arguments[0], bindings)) {
            readFunctionWindows.add(win);
          }
        }
      });
      if (!hasCallsIn && readFunctionWindows.size === 0) {
        const textWindows = textCheckWindows(arg, bindings);
        if (!textWindows.length) return;
        const line = node.loc?.start?.line || 0;
        const message = messageFromAssert(node, "assert");
        for (const win of textWindows) pins.push({ window: win, file: relFile, line, kind: "assert/text", message });
        return;
      }
      if (hasCallsIn || readFunctionWindows.size === 0) return;
      const line = node.loc?.start?.line || 0;
      const message = messageFromAssert(node, "assert");
      for (const win of readFunctionWindows) {
        pins.push({
          window: win,
          file: relFile,
          line,
          kind: "assert/readFunction",
          message,
        });
      }
    });
  }

  pins.sort((a, b) => a.window.localeCompare(b.window) || a.file.localeCompare(b.file) || a.line - b.line);

  const byWindow = {};
  for (const pin of pins) byWindow[pin.window] = (byWindow[pin.window] || 0) + 1;

  return { pins, byWindow };
}

export function main() {
  const asJson = process.argv.includes("--json");
  const report = measureLane1Pins();
  if (asJson) {
    process.stdout.write(JSON.stringify(report, null, 2) + "\n");
    return report;
  }
  const windows = Object.keys(report.byWindow).sort((a, b) => report.byWindow[b] - report.byWindow[a] || a.localeCompare(b));
  console.log(`lane1-census: ${report.pins.length} source-reading pins across ${windows.length} windows`);
  for (const win of windows) {
    console.log(`  ${win}: ${report.byWindow[win]}`);
  }
  return report;
}

if (import.meta.url === pathToFileURL(process.argv[1]).href) {
  main();
}
