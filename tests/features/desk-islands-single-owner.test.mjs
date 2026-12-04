// A window moved into apps/desktop/app/windows installs its names on window
// (Object.assign(window, <the window's object>)). The desk is one concatenated
// classic script, so a classic module that still declares the same top-level
// name is hoisted, then silently replaced by the island: two owners, one of
// them dead, and a fix made to the dead copy changes nothing. This contract
// reads every installed name from the TS sources and fails when a classic
// module under apps/desktop still declares it.

import { readdirSync, readFileSync } from "node:fs";
import { readSource } from "../helpers/desk-source.mjs";
import { join, relative } from "node:path";
import { transformSync } from "esbuild";
import {
  createFeatureTest,
  desktopRoot,
  forEachAstChild,
  parseJsSource,
  root,
} from "../helpers/feature-test-harness.mjs";

const test = createFeatureTest("desk-islands-single-owner");

function walk(directory, pattern, skip = []) {
  const rows = [];
  for (const entry of readdirSync(directory, { withFileTypes: true })) {
    if (skip.includes(entry.name)) continue;
    const full = join(directory, entry.name);
    if (entry.isDirectory()) rows.push(...walk(full, pattern, skip));
    else if (entry.isFile() && pattern.test(entry.name) && !entry.name.endsWith(".d.ts")) rows.push(full);
  }
  return rows;
}

const installed = new Map();
for (const path of walk(join(root, "apps", "desktop", "app", "windows"), /\.tsx?$/)) {
  const code = transformSync(readSource(path, "utf8"), {
    loader: path.endsWith(".tsx") ? "tsx" : "ts",
    jsx: "transform",
    jsxFactory: "h",
    jsxFragment: "Fragment",
    format: "esm",
  }).code;
  const ast = parseJsSource(code);
  const objects = new Map();
  const collectObjects = (node) => {
    if (node.type === "VariableDeclarator" && node.id?.type === "Identifier" && node.init?.type === "ObjectExpression") {
      objects.set(node.id.name, node.init);
    }
    forEachAstChild(node, collectObjects);
  };
  collectObjects(ast);
  const collectInstalls = (node) => {
    if (node.type === "CallExpression"
      && node.callee?.type === "MemberExpression"
      && node.callee.object?.name === "Object"
      && node.callee.property?.name === "assign"
      && node.arguments[0]?.type === "Identifier"
      && node.arguments[0].name === "window") {
      for (const argument of node.arguments.slice(1)) {
        const object = argument.type === "ObjectExpression" ? argument : objects.get(argument.name);
        for (const property of object?.properties || []) {
          const name = property.key?.name ?? property.key?.value;
          if (typeof name === "string") installed.set(name, relative(root, path));
        }
      }
    }
    forEachAstChild(node, collectInstalls);
  };
  collectInstalls(ast);
}
test.assert(
  installed.has("mountCalculatorRuntime") && installed.size > 500,
  `the scan reads the names the TS windows install (${installed.size} found)`,
);

const classicFiles = [
  join(desktopRoot, "app.js"),
  ...walk(join(desktopRoot, "app"), /\.js$/, ["generated", "vendor", "islands", "warfarin-missions-lines"]),
];
const collisions = [];
for (const path of classicFiles) {
  const ast = parseJsSource(readSource(path, "utf8"));
  for (const statement of ast.body) {
    const names = [];
    if (statement.type === "FunctionDeclaration") names.push(statement.id.name);
    if (statement.type === "VariableDeclaration") {
      for (const declaration of statement.declarations) {
        if (declaration.id.type === "Identifier") names.push(declaration.id.name);
      }
    }
    for (const name of names) {
      if (installed.has(name)) collisions.push(`${name} <- ${relative(root, path)} vs ${installed.get(name)}`);
    }
  }
}

// The three Doc Map / Scrapbook collisions that were recorded here (a classic
// top-level declaration hoisted over by the TS window) are gone: docmap.js and
// scrapbook.js now keep their names inside a wrapper, so nothing at the top
// level can be hoisted over any more. The list stays so an entry that is added
// has to be removed the day it is fixed.
const KNOWN = new Set([]);
const unexpected = collisions.filter((row) => !KNOWN.has(row));
const stale = [...KNOWN].filter((row) => !collisions.includes(row));
test.assert(
  unexpected.length === 0,
  unexpected.length === 0
    ? "no classic module still declares a name a TS window installs"
    : `classic declarations a TS window replaces (two owners, one dead): ${unexpected.join(" | ")}`,
);
test.assert(
  stale.length === 0,
  stale.length === 0
    ? "the known pre-existing collisions are all still real (the list stays exact)"
    : `known collisions that are gone; remove them from KNOWN: ${stale.join(" | ")}`,
);

test.finish();
