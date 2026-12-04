// M1 step 2 of DESK-TS-PREACT-MIGRATION-2026-12-02: JSDoc types become
// TypeScript syntax, file by file. Needs the TypeScript 5 language service
// (TypeScript 7, the repository's compiler, has no JS API):
//   npm install --prefix <tmp> typescript@5.9
//   TS5=<tmp>/node_modules/typescript node tooling/desk-ts/jsdoc-to-ts.cjs <file.js>... [--write]
// Prints the converted text for one file without --write; with --write it
// writes <file>.ts next to the source (the caller removes the .js).
//
// Order per file:
//   1. JSDoc casts `/** @type {T} */ (expr)` -> `(expr as T)` (read as JS).
//   2. `@typedef`/`@callback` -> `type` aliases (TypeScript's own fix).
//   3. `@param`/`@returns`/`@type`/`@template` -> annotations (TypeScript's
//      annotateWithTypeFromJSDoc fix).
//   4. The JSDoc type syntax those fixes copied over is left to tsc; the tags
//      themselves are removed from comments, descriptions are kept.
"use strict";
const fs = require("node:fs");
const ts = require(process.env.TS5 || "typescript");

function lsFor(name, getText) {
  const host = {
    getScriptFileNames: () => [name],
    getScriptVersion: () => String(getText().length) + getText().slice(0, 64),
    getScriptSnapshot: (f) => (f === name ? ts.ScriptSnapshot.fromString(getText()) : undefined),
    getCurrentDirectory: () => "/",
    getCompilationSettings: () => ({ noResolve: true, noLib: true, target: ts.ScriptTarget.ESNext, allowJs: true }),
    getDefaultLibFileName: () => "lib.d.ts",
    fileExists: (f) => f === name,
    readFile: (f) => (f === name ? getText() : undefined),
  };
  return ts.createLanguageService(host, ts.createDocumentRegistry());
}

function applyTextChanges(text, changes) {
  const sorted = [...changes].sort((a, b) => b.span.start - a.span.start || b.span.length - a.span.length);
  let out = text;
  let last = Infinity;
  for (const c of sorted) {
    if (c.span.start + c.span.length > last) continue; // overlapping: keep the later one
    out = out.slice(0, c.span.start) + c.newText + out.slice(c.span.start + c.span.length);
    last = c.span.start;
  }
  return out;
}

// 1. casts, on the JS parse where TypeScript recognises them.
function convertCasts(text) {
  const sf = ts.createSourceFile("/x.js", text, ts.ScriptTarget.ESNext, true, ts.ScriptKind.JS);
  const edits = [];
  const visit = (node) => {
    if (ts.isParenthesizedExpression(node) && node.jsDoc?.length) {
      const doc = node.jsDoc[node.jsDoc.length - 1];
      const tag = (doc.tags || []).find((t) => ts.isJSDocTypeTag(t) || t.tagName.text === "satisfies");
      if (tag && tag.typeExpression) {
        const typeText = tag.typeExpression.type.getText(sf);
        const kw = tag.tagName.text === "satisfies" ? "satisfies" : "as";
        const open = node.getStart(sf); // the "(" (getStart skips JSDoc)
        edits.push({ span: { start: doc.pos, length: open + 1 - doc.pos }, newText: "(" });
        // right after the expression: `as` may not follow a line break
        edits.push({ span: { start: node.expression.end, length: 0 }, newText: ` ${kw} ${parenType(typeText)}` });
      }
    }
    ts.forEachChild(node, visit);
  };
  visit(sf);
  return applyTextChanges(text, edits.map((e) => e));
}

function parenType(t) {
  // `x as A | B` binds fine; function types need parens after `as`? no — but
  // keep conditional/function types unambiguous.
  return /=>/.test(t) && !/^\(.*\)$/s.test(t) ? `(${t})` : t;
}

function combined(ls, name, fixId) {
  try {
    const fix = ls.getCombinedCodeFix({ type: "file", fileName: name }, fixId, {}, {});
    return fix.changes.flatMap((c) => c.textChanges);
  } catch (error) {
    return { error };
  }
}

// 4. remove the converted tags from comments.
function stripTypeTags(text) {
  const sf = ts.createSourceFile("/x.ts", text, ts.ScriptTarget.ESNext, true, ts.ScriptKind.TS);
  const comments = [];
  const seen = new Set();
  const visit = (node) => {
    for (const doc of node.jsDoc || []) {
      if (seen.has(doc.pos)) continue;
      seen.add(doc.pos);
      comments.push(doc);
    }
    ts.forEachChild(node, visit);
  };
  visit(sf);
  // Also loose /** */ blocks the parser did not attach (e.g. before parameters).
  const edits = [];
  for (const doc of comments) {
    const raw = text.slice(doc.pos, doc.end);
    const cleaned = cleanComment(raw);
    if (cleaned === raw) continue;
    if (cleaned === "") {
      // drop the comment and the line break after it when it stood alone
      let end = doc.end;
      let start = doc.pos;
      const after = text.slice(end).match(/^[ \t]*\n/);
      const lineStart = text.lastIndexOf("\n", start - 1) + 1;
      if (after && /^[ \t]*$/.test(text.slice(lineStart, start))) { start = lineStart; end += after[0].length; }
      else if (text[end] === " ") end += 1;
      edits.push({ span: { start, length: end - start }, newText: "" });
    } else edits.push({ span: { start: doc.pos, length: doc.end - doc.pos }, newText: cleaned });
  }
  let out = applyTextChanges(text, edits);
  // inline parameter comments: (/** @type {X} */ name: X) -> (name: X)
  out = out.replace(/\/\*\*\s*@type\s*\{(?:[^{}]|\{(?:[^{}]|\{[^{}]*\})*\})*\}\s*\*\/\s*(?=[\w$.[{]+\s*[?]?:)/g, "");
  out = out.replace(/\/\*\*\s*@type\s*\{(?:[^{}]|\{(?:[^{}]|\{[^{}]*\})*\})*\}\s*\*\/\s*(?=\.\.\.[\w$]+\s*:)/g, "");
  return out;
}

const BRACED = String.raw`\{(?:[^{}]|\{(?:[^{}]|\{(?:[^{}]|\{[^{}]*\})*\})*\})*\}`;
function cleanComment(raw) {
  if (!raw.startsWith("/**")) return raw;
  const single = !raw.includes("\n");
  let body = raw.slice(3, -2);
  // tags that carry only a type
  body = body.replace(new RegExp(String.raw`@(type|returns?|this|satisfies)\s*${BRACED}`, "g"), "@__drop__");
  body = body.replace(new RegExp(String.raw`@template\s*(${BRACED})?\s*[\w$, ]+`, "g"), "@__drop__");
  body = body.replace(new RegExp(String.raw`@param\s*${BRACED}\s*`, "g"), "@param ");
  // @param name (optional [name=default]) with nothing after it
  const rawLines = single ? body.split(/(?=\s@[a-z_])/) : body.split("\n");
  const lines = rawLines.map((line) => {
    if (/@__drop__/.test(line)) {
      const rest = line.replace(/@__drop__/, "").replace(/^\s*\*?\s*/, "").trim();
      return rest ? line.replace(/@__drop__\s*/, "") : null;
    }
    const m = line.match(/^(\s*\*?\s*)@param\s+(\[?[\w$.]+(?:=[^\]]*)?\]?)\s*(?:-\s*)?(.*)$/);
    if (m) return m[3].trim() ? `${m[1]}@param ${m[2].replace(/^\[|\]$/g, "").replace(/=.*$/, "")} ${m[3].trim()}` : null;
    return line;
  }).filter((l) => l !== null);
  const meaningful = lines.some((l) => l.replace(/^\s*\*?/, "").trim());
  if (!meaningful) return "";
  if (single) return `/**${lines.join(" ").replace(/\s+$/, "")} */`.replace(/\/\*\*\s+/, "/** ");
  return `/**${lines.join("\n")}*/`;
}

function convert(jsText) {
  let text = convertCasts(jsText);
  const name = "/x.ts";
  const ls = lsFor(name, () => text);
  const errors = [];
  for (const fixId of ["convertTypedefToType", "annotateWithTypeFromJSDoc"]) {
    const changes = combined(ls, name, fixId);
    if (changes.error) { errors.push(`${fixId}: ${changes.error.message}`); continue; }
    text = applyTextChanges(text, changes);
  }
  text = stripTypeTags(text);
  // top-level type aliases are shared across the desk as they were as globals
  text = text.replace(/^type ([A-Za-z_$][\w$]*)/gm, "export type $1").replace(/^interface /gm, "export interface ");
  return { text, errors };
}

module.exports = { convert };

if (require.main === module) {
  const args = process.argv.slice(2);
  const write = args.includes("--write");
  for (const file of args.filter((a) => a !== "--write")) {
    const { text, errors } = convert(fs.readFileSync(file, "utf8"));
    if (errors.length) console.error(file, errors);
    if (write) fs.writeFileSync(file.replace(/\.js$/, ".ts"), text);
    else process.stdout.write(text);
  }
}
