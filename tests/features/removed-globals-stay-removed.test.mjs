// P4 pre-B moved bare desk globals behind namespaces and removed them from the
// page (openWindow and the rest of the window manager, the window registry's
// read face, Balloon Help, the working session's save names, the global t).
// A caller that still reaches for one of them does not throw at the call: it
// reads `window.openWindow` as undefined behind a typeof guard and silently
// does nothing, or shows the raw translation key (`typeof root.t === "function"
// ? root.t(k) : k`). The contracts did not see it, because test worlds put the
// names back. This contract reads every source that runs in the page and fails
// when one of the removed names is reached as a global.
//
// The removed names are derived, not listed: every legacy name in
// tooling/imports-budget.json that no desk source still defines as a global.

import { existsSync, readFileSync } from "node:fs";
import { readSource } from "../helpers/desk-source.mjs";
import { execFileSync } from "node:child_process";
import { join } from "node:path";
import { createFeatureTest, parseJsSource, root } from "../helpers/feature-test-harness.mjs";
import { topLevelDeclarations, windowAssignments } from "../../tooling/lib/top-level-names.mjs";

const test = createFeatureTest("removed-globals-stay-removed");
const git = (...args) => execFileSync("git", args, { cwd: root, encoding: "utf8", maxBuffer: 1 << 26 });
// Tracked and still on disk: a file deleted in the working tree is not read.
const tracked = (...paths) => git("ls-files", ...paths).split("\n").filter((path) => path && existsSync(join(root, path)));
const read = (path) => readSource(join(root, path), "utf8");
const escape = (name) => name.replace(/[$]/g, "\\$");

const deskSources = [...new Set(tracked("apps/desktop/app", "apps/desktop/app.js", "apps/desktop/app.ts")
  .filter((path) => /\.(js|ts)$/.test(path) && !path.endsWith(".d.ts") && !/\/(islands|vendor)\//.test(path))
  // a desk module is .ts; read() takes its module (.js) name and returns its module text
  .map((path) => path.replace(/\.ts$/, ".js")))];
const budget = JSON.parse(read("tooling/imports-budget.json"));
const legacy = [...new Set(budget.seams.flatMap((seam) => seam.legacy || []))];
// A name is still global when any desk source declares it at top level (a
// classic script's top-level function, class, var, let and const are visible to
// every later script) or assigns it to window. A module that wraps its body in
// a function keeps the name private, which is what "removed" means.
function moduleWindowAssignments(source) {
  const names = [];
  for (const node of parseJsSource(source).body) {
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

const globalNames = new Set();
for (const path of deskSources) {
  const text = read(path);
  const isModule = existsSync(join(root, path.replace(/\.js$/, ".ts")));
  if (isModule) {
    for (const name of moduleWindowAssignments(text)) globalNames.add(name);
  } else {
    for (const { name } of topLevelDeclarations(text)) globalNames.add(name);
    for (const name of windowAssignments(text)) globalNames.add(name);
  }
}
const stillGlobal = (name) => globalNames.has(name);
const removed = legacy.filter((name) => !stillGlobal(name));
test.assert(removed.includes("openWindow") && removed.includes("t") && removed.length >= 25, `the removed names are read from the budget (${removed.length}, openWindow and t among them)`);

// Sources that run in the page: the desk's classic scripts, the TS windows,
// the page itself, the platform shells' page scripts, and the page-side code
// the e2e suite and the browser instruments evaluate.
const pageSources = [
  ...deskSources,
  "apps/desktop/index.html",
  ...tracked("apps/desktop/app/windows").filter((path) => /\.tsx?$/.test(path) && !path.endsWith(".d.ts")),
  ...tracked("platform").filter((path) => path.endsWith(".js")),
  // The vendored writing editor's sources (built into app/vendor/writing-editor.js).
  ...tracked("tooling/vendor").filter((path) => /\.m?js$/.test(path)),
];
const instrumentSources = tracked("tooling", "tests/e2e").filter((path) => /\.m?js$/.test(path) && !path.startsWith("tooling/vendor/"));
test.assert(pageSources.length > 400 && instrumentSources.length > 100, `the scan reads the page's sources (${pageSources.length}) and the instruments (${instrumentSources.length})`);

const alt = removed.map(escape).sort((a, b) => b.length - a.length).join("|");
// Reached as a property of the global object, under any of the names the desk
// gives it, TypeScript casts included; or guarded with typeof.
const member = new RegExp(`(?:\\b(?:window|root|globalThis|self)|\\((?:window|root|globalThis|self)\\s+as\\s+any\\))\\s*\\??\\.\\s*(${alt})\\b(?!\\s*[:=](?!=))`, "g");
const typeofBare = new RegExp(`typeof\\s+(${alt})\\b`, "g");
// A bare call in page-side instrument code (the instruments' own Node helpers
// take the page as their first argument, so those are not page calls).
const bareCall = new RegExp(`(?<![\\w$.'"\`])(${alt})\\s*\\((?!\\s*page\\b)`, "g");

const strip = (text) => text.replace(/\/\*[\s\S]*?\*\//g, (m) => m.replace(/[^\n]/g, " ")).replace(/(^|[^:\\])\/\/[^\n]*/g, "$1");
const findings = [];
function scan(path, patterns) {
  const text = strip(read(path));
  const lines = text.split("\n");
  const ownDefinitions = new Set(removed.filter((name) => new RegExp(`(?:function\\s+${escape(name)}\\s*\\(|(?:const|let)\\s+${escape(name)}\\s*=)`).test(text)));
  lines.forEach((line, index) => {
    for (const pattern of patterns) {
      pattern.lastIndex = 0;
      for (const match of line.matchAll(pattern)) {
        const name = match[1];
        if (ownDefinitions.has(name)) continue;
        // A one-letter t is a common local (a time, a theme, a token); only the
        // translation shapes count for it.
        if (name === "t" && pattern === bareCall) continue;
        if (name === "t" && pattern === typeofBare && !/typeof\s+t\s*[!=]==\s*["']function["']/.test(line)) continue;
        findings.push(`${path}:${index + 1} ${name} — ${line.trim().slice(0, 120)}`);
      }
    }
  });
}
for (const path of pageSources) scan(path, [member, typeofBare]);
for (const path of instrumentSources) scan(path, [member, typeofBare, bareCall]);

test.assert(
  findings.length === 0,
  findings.length
    ? `removed globals are still reached (${findings.length}):\n    ${findings.slice(0, 40).join("\n    ")}`
    : "no page source or instrument reaches a removed global",
);

test.finish();
