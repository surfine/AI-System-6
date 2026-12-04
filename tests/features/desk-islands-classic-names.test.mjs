// A classic desk script put every top-level function and var on window, and
// every root.X / window.X it assigned. Other desk scripts, the ClioWorks
// adapters and the shell then call those names bare (draft-desk.js calls
// askClioTalk, stage-adapter.js calls hostWindow.setClioStageMode). When a
// window moves into apps/desktop/app/windows its module scope is private, so each
// of those names has to be put back on window by the window's installer, or the
// caller throws a ReferenceError (or, behind a typeof guard, silently does
// nothing).
//
// tests/fixtures/p3-classic-window-names.json pins, per TS window directory,
// the names the classic file exposed before P3 steps 2-9 moved it (read from
// 03791b69a). This contract fails when one of them is no longer installed, and
// when an installer lists a name its own module has no binding for (the
// installer then throws on load: Quick Draft's editor listed
// effectiveRouteFormat without importing it from its model).

import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { transformSync } from "esbuild";
import { createFeatureTest, forEachAstChild, parseJsSource, root } from "../helpers/feature-test-harness.mjs";

const test = createFeatureTest("desk-islands-classic-names");
const windowsRoot = join(root, "apps", "desktop", "app", "windows", "windows");
const fixture = JSON.parse(readFileSync(join(root, "tests", "fixtures", "p3-classic-window-names.json"), "utf8"));

function patternNames(pattern, out) {
  if (!pattern) return;
  if (pattern.type === "Identifier") out.add(pattern.name);
  else if (pattern.type === "ObjectPattern") pattern.properties.forEach((p) => patternNames(p.value || p.argument, out));
  else if (pattern.type === "ArrayPattern") pattern.elements.forEach((p) => patternNames(p, out));
  else if (pattern.type === "AssignmentPattern") patternNames(pattern.left, out);
  else if (pattern.type === "RestElement") patternNames(pattern.argument, out);
}

const isWindow = (node) => node?.type === "Identifier" && node.name === "window";

/** What the modules in one window directory install on window, and any installer entry with no binding behind it. */
function readDirectory(directory) {
  const installed = new Set();
  const unbound = [];
  for (const file of readdirSync(directory)) {
    if (!/\.tsx?$/.test(file) || file.endsWith(".d.ts")) continue;
    const code = transformSync(readFileSync(join(directory, file), "utf8"), {
      loader: file.endsWith(".tsx") ? "tsx" : "ts",
      jsx: "transform",
      jsxFactory: "h",
      jsxFragment: "Fragment",
      format: "esm",
    }).code;
    const ast = parseJsSource(code);
    const bound = new Set();
    for (let statement of ast.body) {
      if (statement.type === "ImportDeclaration") statement.specifiers.forEach((s) => bound.add(s.local.name));
      if (statement.type === "ExportNamedDeclaration" && statement.declaration) statement = statement.declaration;
      if ((statement.type === "FunctionDeclaration" || statement.type === "ClassDeclaration") && statement.id) bound.add(statement.id.name);
      if (statement.type === "VariableDeclaration") statement.declarations.forEach((d) => patternNames(d.id, bound));
    }
    const objects = new Map();
    const visit = (node) => {
      if (node.type === "VariableDeclarator" && node.id?.type === "Identifier" && node.init?.type === "ObjectExpression") objects.set(node.id.name, node.init);
      if (node.type === "CallExpression" && node.callee?.type === "MemberExpression" && node.callee.object?.name === "Object") {
        const method = node.callee.property?.name;
        if (method === "assign" && isWindow(node.arguments[0])) {
          for (const argument of node.arguments.slice(1)) {
            const object = argument.type === "ObjectExpression" ? argument : objects.get(argument.name);
            for (const property of object?.properties || []) {
              const name = property.key?.name ?? property.key?.value;
              if (typeof name !== "string") continue;
              installed.add(name);
              if (property.value?.type === "Identifier" && !bound.has(property.value.name)) unbound.push(`${file}: ${property.value.name}`);
            }
          }
        }
        if (method === "defineProperty" && isWindow(node.arguments[0]) && node.arguments[1]?.type === "Literal") installed.add(node.arguments[1].value);
      }
      if (node.type === "AssignmentExpression" && node.left?.type === "MemberExpression" && !node.left.computed && isWindow(node.left.object)) {
        installed.add(node.left.property.name);
      }
      forEachAstChild(node, visit);
    };
    visit(ast);
  }
  return { installed, unbound };
}

const directories = Object.keys(fixture.windows);
test.assert(directories.length === 17, `the fixture names the seventeen moved window directories (${directories.length})`);
let pinned = 0;
for (const directory of directories) {
  const expected = fixture.windows[directory];
  pinned += expected.length;
  const { installed, unbound } = readDirectory(join(windowsRoot, directory));
  const missing = expected.filter((name) => !installed.has(name));
  test.assert(
    missing.length === 0,
    missing.length
      ? `${directory} no longer puts these classic names on window: ${missing.join(", ")}`
      : `${directory} puts all ${expected.length} of its classic names back on window`,
  );
  test.assert(
    unbound.length === 0,
    unbound.length
      ? `${directory} installs names its module has no binding for (the installer throws on load): ${unbound.join(", ")}`
      : `${directory} installs only names its own modules bind`,
  );
}
test.assert(pinned > 900, `the fixture pins the classic surface, not a sample (${pinned} names)`);

test.finish();
