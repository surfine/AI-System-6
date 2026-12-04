// Names a classic script declares at its top level, read with the TypeScript
// parser (no regex over braces and quotes). In a concatenated classic script a
// top-level function, class, var, let or const is visible to every later file
// (functions and var also sit on `window`), so a module that wants to keep a
// name private wraps its body in a function; whatever is declared inside that
// wrapper is not top level and is not listed here.
//
// Shared by tooling/verify-imports.mjs (a `done` seam must not declare its
// legacy names at top level) and the removed-globals-stay-removed contract.

import { parse, tokenizer } from "acorn";

// Desk sources are ES modules now (readSource strips types and keeps the
// imports); a text with import or export syntax parses as a module, where no
// top-level binding is global.
const parseScript = (source) => {
  try {
    return parse(source, { ecmaVersion: "latest", sourceType: "script", allowHashBang: true });
  } catch (error) {
    const program = parse(source, { ecmaVersion: "latest", sourceType: "module", allowHashBang: true });
    program.isModule = true;
    return program;
  }
};

/**
 * @param {string} source JavaScript text of one classic script
 * @returns {{ name: string, kind: "function" | "class" | "var" | "let" | "const" }[]}
 */
export function topLevelDeclarations(source) {
  const found = [];
  const program = parseScript(source);
  if (program.isModule) return found;
  for (const node of program.body) {
    if (node.type === "FunctionDeclaration") found.push({ name: node.id.name, kind: "function" });
    else if (node.type === "ClassDeclaration") found.push({ name: node.id.name, kind: "class" });
    else if (node.type === "VariableDeclaration") {
      for (const declaration of node.declarations) {
        collectBindingNames(declaration.id, (name) => found.push({ name, kind: node.kind }));
      }
    }
  }
  return found;
}

/**
 * Top-level `window.NAME = ...` assignments (the bare-name aliases a module
 * puts on the page).
 * @param {string} source
 * @returns {string[]}
 */
export function windowAssignments(source) {
  const names = [];
  for (const node of parseScript(source).body) {
    if (node.type !== "ExpressionStatement") continue;
    let expression = node.expression;
    while (expression.type === "AssignmentExpression" && expression.operator === "=") {
      const left = expression.left;
      if (left.type === "MemberExpression" && !left.computed && left.object.type === "Identifier" && left.object.name === "window") {
        names.push(left.property.name);
      }
      expression = expression.right;
    }
  }
  return names;
}

function collectBindingNames(pattern, push) {
  if (!pattern) return;
  if (pattern.type === "Identifier") push(pattern.name);
  else if (pattern.type === "ObjectPattern") for (const property of pattern.properties) collectBindingNames(property.value || property.argument, push);
  else if (pattern.type === "ArrayPattern") for (const element of pattern.elements) collectBindingNames(element, push);
  else if (pattern.type === "AssignmentPattern") collectBindingNames(pattern.left, push);
  else if (pattern.type === "RestElement") collectBindingNames(pattern.argument, push);
}

/**
 * Count the places a script reads or calls `name` as a bare identifier: names
 * after `.` or `?.` are properties, `{ name: value }` keys are not references,
 * and `...name(...)` (spread) is a reference. Comments and strings never count.
 * Returns null when the text is not plain JavaScript (TypeScript sources).
 * @param {string} source
 * @param {string} name
 * @returns {number | null}
 */
export function countBareReferences(source, name) {
  if (!source.includes(name)) return 0;
  let count = 0;
  let previous = null;
  let beforePrevious = null;
  /** @type {any} */
  let pending = null;
  try {
    for (const token of tokenizer(source, { ecmaVersion: "latest", sourceType: "script", allowHashBang: true })) {
      if (pending) {
        const isKey = token.type.label === ":" && pending.before && (pending.before.type.label === "{" || pending.before.type.label === ",");
        if (!isKey) count += 1;
        pending = null;
      }
      if (token.type.label === "name" && token.value === name) {
        const label = previous ? previous.type.label : "";
        if (label !== "." && label !== "?.") pending = { before: previous };
      }
      beforePrevious = previous;
      previous = token;
    }
    if (pending) count += 1;
    return count;
  } catch {
    return null;
  }
}

/**
 * The member names of `window.NAMESPACE = Object.freeze({...})` (or a plain
 * object literal) in one script; "*" is present when the literal spreads.
 * @param {string} source
 * @param {string} namespace
 * @param {{ module?: boolean }} [options] module: the source is an ES module
 *   (a TypeScript window's esbuild output), not a classic script
 * @returns {Set<string>}
 */
export function namespaceMembers(source, namespace, { module = false } = {}) {
  const keys = new Set();
  const visit = (node) => {
    if (!node || typeof node.type !== "string") return;
    if (node.type === "AssignmentExpression" && node.left.type === "MemberExpression" && node.left.property.name === namespace) {
      let value = node.right;
      while (value && value.type === "CallExpression" && value.arguments[0]) value = value.arguments[0];
      if (value && value.type === "ObjectExpression") {
        for (const property of value.properties) keys.add(property.key ? property.key.name || property.key.value : "*");
      }
    }
    for (const key in node) {
      const child = node[key];
      if (Array.isArray(child)) child.forEach(visit);
      else if (child && typeof child === "object") visit(child);
    }
  };
  visit(module ? parse(source, { ecmaVersion: "latest", sourceType: "module" }) : parseScript(source));
  return keys;
}

/**
 * countBareReferences for an ES module (a TypeScript window's esbuild
 * output), minus the references a local binding of the same name shadows: a
 * `const t = e.target` inside a handler is not the desk's global t, and in a
 * module even a top-level binding is the module's own. A scope that binds the
 * name (a function by its parameters or a hoisted var, a block by let, const,
 * class or function, a catch clause, a for head, the module by an import or a
 * top-level declaration) takes every token inside it out of the count.
 * Returns null when the text does not parse.
 * @param {string} source
 * @param {string} name
 * @returns {number | null}
 */
export function countFreeReferences(source, name) {
  if (!source.includes(name)) return 0;
  let ast;
  try {
    ast = parse(source, { ecmaVersion: "latest", sourceType: "module" });
  } catch {
    return null;
  }
  const shadowed = [];
  const binds = (pattern) => {
    let found = false;
    collectBindingNames(pattern, (bound) => { if (bound === name) found = true; });
    return found;
  };
  const isFunction = (node) => node.type === "FunctionDeclaration" || node.type === "FunctionExpression" || node.type === "ArrowFunctionExpression";
  // var declarations hoist to the nearest function (or the module).
  const hoistedVar = (body) => {
    let found = false;
    const visit = (node) => {
      if (found || !node || typeof node.type !== "string" || isFunction(node)) return;
      if (node.type === "VariableDeclaration" && node.kind === "var" && node.declarations.some((d) => binds(d.id))) { found = true; return; }
      for (const key in node) {
        const child = node[key];
        if (Array.isArray(child)) child.forEach(visit);
        else if (child && typeof child === "object") visit(child);
      }
    };
    visit(body);
    return found;
  };
  const blockBinds = (statements) => statements.some((statement) => (
    (statement.type === "VariableDeclaration" && statement.kind !== "var" && statement.declarations.some((d) => binds(d.id)))
    || ((statement.type === "FunctionDeclaration" || statement.type === "ClassDeclaration") && statement.id?.name === name)
    || (statement.type === "ImportDeclaration" && statement.specifiers.some((s) => s.local.name === name))
    || ((statement.type === "ExportNamedDeclaration" || statement.type === "ExportDefaultDeclaration") && statement.declaration
      && blockBinds([statement.declaration]))
  ));
  const visit = (node) => {
    if (!node || typeof node.type !== "string") return;
    let shadows = false;
    if (node.type === "Program") shadows = blockBinds(node.body) || hoistedVar(node);
    else if (isFunction(node)) {
      shadows = node.params.some(binds) || (node.type === "FunctionExpression" && node.id?.name === name)
        || hoistedVar(node.body) || (node.body.type === "BlockStatement" && blockBinds(node.body.body));
    } else if (node.type === "BlockStatement" || node.type === "StaticBlock") shadows = blockBinds(node.body);
    else if (node.type === "SwitchStatement") shadows = blockBinds(node.cases.flatMap((c) => c.consequent));
    else if (node.type === "CatchClause") shadows = Boolean(node.param && binds(node.param));
    else if (node.type === "ForStatement" || node.type === "ForInStatement" || node.type === "ForOfStatement") {
      const head = node.type === "ForStatement" ? node.init : node.left;
      shadows = Boolean(head && head.type === "VariableDeclaration" && head.kind !== "var" && head.declarations.some((d) => binds(d.id)));
    } else if (node.type === "ClassExpression") shadows = node.id?.name === name;
    if (shadows) { shadowed.push([node.start, node.end]); return; }
    for (const key in node) {
      const child = node[key];
      if (Array.isArray(child)) child.forEach(visit);
      else if (child && typeof child === "object") visit(child);
    }
  };
  visit(ast);
  const free = shadowed.length
    ? (() => {
      // Blank the shadowed ranges out (same length, so positions hold) and
      // count what is left with the token rules above.
      let text = "";
      let cursor = 0;
      for (const [start, end] of shadowed.sort((a, b) => a[0] - b[0])) {
        if (start < cursor) continue;
        text += source.slice(cursor, start) + source.slice(start, end).replace(/[^\n]/g, " ");
        cursor = end;
      }
      return text + source.slice(cursor);
    })()
    : source;
  return countBareReferencesModule(free, name);
}

function countBareReferencesModule(source, name) {
  if (!source.includes(name)) return 0;
  let count = 0;
  let previous = null;
  /** @type {any} */
  let pending = null;
  try {
    for (const token of tokenizer(source, { ecmaVersion: "latest", sourceType: "module" })) {
      if (pending) {
        const isKey = token.type.label === ":" && pending.before && (pending.before.type.label === "{" || pending.before.type.label === ",");
        if (!isKey) count += 1;
        pending = null;
      }
      if (token.type.label === "name" && token.value === name) {
        const label = previous ? previous.type.label : "";
        if (label !== "." && label !== "?.") pending = { before: previous };
      }
      previous = token;
    }
    if (pending) count += 1;
    return count;
  } catch {
    return null;
  }
}
