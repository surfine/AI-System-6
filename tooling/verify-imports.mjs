#!/usr/bin/env node

// The module-boundary ratchet (P4 pre-B).
//
// The desk is concatenated classic scripts, so "import" is a namespace on
// window (`AISystem6<Seam>`) rather than ESM. Each seam keeps its bare globals
// for a while (dual track); this gate counts how many call sites still use the
// bare name outside the defining file, and how many bare names the defining
// file still assigns, so the count can only fall. Zero bare call sites is the
// point at which the seam's legacy names can be deleted.
//
// tools/imports-budget.json declares the seams and their current allowance.
// The gate is deliberately approximate: it strips comments and strings, then
// counts word-boundary references, so it can over-count a same-named local
// variable; the budget absorbs that until a migration clears it.

import { readSource } from "./lib/desk-source.mjs";
import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import { transformSync } from "esbuild";
import { repositoryRoot } from "./lib/paths.mjs";
import { countBareReferences, countFreeReferences, namespaceMembers, topLevelDeclarations } from "./lib/top-level-names.mjs";

const APP_ROOT = join(repositoryRoot, "apps", "desktop", "app");
const BUDGET_FILE = join(repositoryRoot, "tooling", "imports-budget.json");

const budget = JSON.parse(readSource(BUDGET_FILE, "utf8"));
const seams = Array.isArray(budget.seams) ? budget.seams : [];
const allowlist = Array.isArray(budget.allowlist) ? budget.allowlist : [];

function walk(dir, out = [], extensions = [".js"]) {
  for (const entry of readdirSync(dir)) {
    // Vendor bundles are third-party code with their own single-letter locals;
    // they cannot be migrated to the desk's namespaces and are not call sites.
    if (entry === "islands" || entry === "vendor") continue;
    const path = join(dir, entry);
    if (statSync(path).isDirectory()) walk(path, out, extensions);
    else if (extensions.some((extension) => entry.endsWith(extension))) out.push(path);
  }
  return out;
}

/** Remove comments and string/template literals so names in prose do not count. */
function stripNoise(source) {
  let out = "";
  let i = 0;
  while (i < source.length) {
    const ch = source[i];
    const next = source[i + 1];
    if (ch === "/" && next === "/") {
      while (i < source.length && source[i] !== "\n") i += 1;
      continue;
    }
    if (ch === "/" && next === "*") {
      i += 2;
      while (i < source.length && !(source[i] === "*" && source[i + 1] === "/")) i += 1;
      i += 2;
      continue;
    }
    if (ch === '"' || ch === "'" || ch === "`") {
      const quote = ch;
      i += 1;
      while (i < source.length && source[i] !== quote) {
        if (source[i] === "\\") i += 1;
        i += 1;
      }
      i += 1;
      out += " ";
      continue;
    }
    out += ch;
    i += 1;
  }
  return out;
}

function countName(source, name) {
  // A property key (`openWindow:`) names the host option, not the window
  // manager; the ratchet counts call sites and values, so keys are skipped.
  const pattern = new RegExp(`(?<![\\w$\\\\])(?:(?<!\\.)|(?<=\\.\\.\\.))${name.replace(/[$]/g, "\\$")}(?![\\w$])(?!\\s*:)`, "g");
  return (source.match(pattern) || []).length;
}

// The TypeScript window sources (apps/desktop/app/windows) are read as the
// JavaScript esbuild makes of them, so the token count and the namespace
// parse below see them the way they see a classic script: types gone, JSX as
// calls, every name where the bundle will have it.
function scriptOf(path, raw) {
  if (!/\.tsx?$/.test(path)) return raw;
  return transformSync(raw, { loader: path.endsWith(".tsx") ? "tsx" : "ts", sourcefile: path }).code;
}

function relative(path) {
  return path.slice(repositoryRoot.length + 1);
}

const files = walk(APP_ROOT).map((path) => ({ path, raw: readSource(path, "utf8"), text: stripNoise(readSource(path, "utf8")) }));
// A seam may declare extra source roots (the TypeScript island sources count
// their own t() call sites; the generated island bundles stay out of the gate).
const sourceFiles = (scan) => scan.flatMap((dir) => walk(join(repositoryRoot, dir), [], [".js", ".ts", ".tsx"]))
  .map((path) => ({ path, raw: scriptOf(path, readSource(path, "utf8")), text: stripNoise(readSource(path, "utf8")) }));
// The desk entry point is a classic script outside app/ and calls the same
// coordination seams; it is part of the surface this gate counts.
files.push({
  path: join(repositoryRoot, "apps", "desktop", "app.js"),
  raw: readSource(join(repositoryRoot, "apps", "desktop", "app.js"), "utf8"),
  text: stripNoise(readSource(join(repositoryRoot, "apps", "desktop", "app.js"), "utf8")),
});
const defining = (path) => relative(path);

const failures = [];
const rows = [];
let totalDebt = 0;
let totalAllow = 0;

for (const seam of seams) {
  const filePath = join(repositoryRoot, seam.file);
  const raw = readSource(filePath, "utf8");
  const namespacePattern = new RegExp(String.raw`(?:window|global|\(window\s*\))\.${seam.namespace}\s*=`, "g");
  const definitions = (raw.match(namespacePattern) || []).length;
  if (definitions !== 1) {
    failures.push(`${seam.id}: window.${seam.namespace} must be defined exactly once in ${seam.file} (found ${definitions})`);
  }
  let bareCalls = 0;
  const details = [];
  const seamFiles = Array.isArray(seam.scan) && seam.scan.length ? sourceFiles(seam.scan) : files;
  for (const name of seam.legacy || []) {
    for (const file of seamFiles) {
      if (defining(file.path) === seam.file) continue;
      // Token-based (a regex literal with a quote in it used to blind the
      // string-stripping pass for the rest of the file); TypeScript is read
      // as its esbuild output, a module, where a local binding of the name
      // (`const t = e.target`) is not the global. The text pass is the
      // fallback for a file the parser cannot read.
      const hits = (/\.tsx?$/.test(file.path) ? countFreeReferences(file.raw, name) : countBareReferences(file.raw, name)) ?? countName(file.text, name);
      if (hits) {
        bareCalls += hits;
        details.push(`${name} x${hits} in ${relative(file.path)}`);
      }
    }
  }
  // A legacy name still counts as global when the defining file assigns it to
  // `window` or declares it at top level (a classic script's top-level function,
  // class, var, let and const are visible to every later script): the module
  // keeps it private by wrapping its body, and only the namespace is public.
  // A seam whose namespace is defined in TypeScript (apps/desktop/app/windows)
  // has no classic top level: its bundle is an IIFE, so only the namespace
  // assignment is public.
  // A desk `.js` path whose `.ts` file now stands beside it is an ES module too
  // (its top level is module scope, not the page's global scope).
  const isModule = seam.file.endsWith(".ts") || (seam.file.endsWith(".js") && existsSync(`${filePath.slice(0, -3)}.ts`));
  const declaredAtTopLevel = isModule ? 0 : topLevelDeclarations(raw).filter(({ name }) => (seam.legacy || []).includes(name)).length;
  const pendingRemoval = declaredAtTopLevel + (seam.legacy || []).reduce((total, name) => {
    const assignments = stripNoise(raw).match(new RegExp(`window\\.${name}\\s*=`, "g")) || [];
    return total + assignments.length;
  }, 0);
  const debt = bareCalls + (seam.done ? pendingRemoval : 0);
  const allowance = Number(seam.budget) || 0;
  totalDebt += debt;
  const clean = debt <= allowance;
  if (!clean) failures.push(`${seam.id}: debt ${debt} exceeds budget ${allowance}`);
  if (seam.done && pendingRemoval > 0) {
    failures.push(`${seam.id}: marked done but still declares or assigns ${pendingRemoval} legacy name(s) as globals`);
  }
  rows.push({ seam, debt, allowance, pendingRemoval, details });
}

// Every `window.AISystem6X.member` a source reads must be a member the seam's
// namespace object really defines (a renamed or missing member reads undefined
// and the call silently does nothing). The scan covers the desk, the TS
// windows and the page-side code of tooling and e2e.
{
  // A seam defined in TypeScript is checked whether or not it still has
  // legacy names: its namespace is the only door its window has.
  const memberMap = new Map(seams
    .filter((seam) => (seam.legacy || []).length || /\.tsx?$/.test(seam.file))
    .map((seam) => {
      const path = join(repositoryRoot, seam.file);
      const module = /\.tsx?$/.test(seam.file);
      return [seam.namespace, namespaceMembers(scriptOf(path, readSource(path, "utf8")), seam.namespace, { module })];
    }));
  const readers = [
    ...walk(APP_ROOT),
    join(repositoryRoot, "apps", "desktop", "app.js"),
    ...sourceFiles(["apps/desktop/app/windows"]).map((file) => file.path),
    ...sourceFiles(["tooling", "tests/e2e"]).map((file) => file.path),
  ];
  for (const path of readers) {
    const text = readSource(path, "utf8");
    for (const match of text.replace(/^\s*(?:\/\/|\*|\/\*).*$/gm, "").matchAll(/(?:window|root|globalThis|self)\??\.(AISystem6\w+)\??\.(\w+)/g)) {
      const members = memberMap.get(match[1]);
      if (members && members.size && !members.has("*") && !members.has(match[2])) {
        failures.push(`${relative(path)}: ${match[1]}.${match[2]} is not a member the namespace defines`);
      }
    }
  }
}

for (const entry of allowlist) {
  const matched = rows.some(({ details }) => details.some((detail) => detail.startsWith(`${entry.name} `) && detail.includes(entry.file)));
  const isClassic = entry.kind === "classic" || entry.kind === "external";
  totalAllow += 1;
  if (!matched) failures.push(`allowlist entry not matched: ${entry.file} ${entry.name}`);
  if (!isClassic) failures.push(`allowlist kind "${entry.kind}" is not classic/external`);
  if (!String(entry.reason || "").trim()) failures.push(`allowlist entry without a reason: ${entry.file} ${entry.name}`);
}

for (const row of rows) {
  const status = row.debt === 0 ? "OK     " : row.debt <= row.allowance ? "BUDGET " : "NO     ";
  console.log(`${status} ${row.seam.id}: debt=${row.debt} budget=${row.allowance} pendingRemoval=${row.pendingRemoval}`);
  if (row.debt && row.debt !== row.allowance) {
    for (const detail of row.details.slice(0, 40)) console.log(`         ${detail}`);
  }
}
console.log(`verify-imports: ${rows.length} seam(s), debt ${totalDebt}, allowlisted ${totalAllow}`);

if (failures.length) {
  for (const failure of failures) console.error(`NO  ${failure}`);
  console.error(`verify:imports failed with ${failures.length} issue(s).`);
  process.exitCode = 1;
} else {
  console.log("OK  verify:imports");
}
