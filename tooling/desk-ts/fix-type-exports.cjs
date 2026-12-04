// Only module-level type aliases and interfaces are exported; one declared
// inside a wrapper function keeps no `export` (jsdoc-to-ts prints them all at
// column 0). Usage: TS5=... node tooling/desk-ts/fix-type-exports.cjs <file.ts>...
"use strict";
const fs = require("node:fs");
const ts = require(process.env.TS5 || "typescript");
for (const file of process.argv.slice(2)) {
  const text = fs.readFileSync(file, "utf8");
  const sf = ts.createSourceFile(file, text, ts.ScriptTarget.ESNext, true, ts.ScriptKind.TS);
  const edits = [];
  const visit = (node) => {
    if ((ts.isTypeAliasDeclaration(node) || ts.isInterfaceDeclaration(node)) && node.parent !== sf) {
      const mod = node.modifiers?.find((m) => m.kind === ts.SyntaxKind.ExportKeyword);
      if (mod) edits.push([mod.getStart(sf), node.name.getStart(sf) - (ts.isTypeAliasDeclaration(node) ? 5 : 10)]);
    }
    ts.forEachChild(node, visit);
  };
  visit(sf);
  if (!edits.length) continue;
  let out = text;
  for (const [s, e] of edits.sort((a, b) => b[0] - a[0])) out = out.slice(0, s) + out.slice(e);
  fs.writeFileSync(file, out);
  console.log(file, edits.length);
}
