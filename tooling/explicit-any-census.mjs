// Census: where explicit `any` still lives, per scope.
//
// A scope is a surface with its own checker, because the count has to come from
// the same machine that gates it:
//
//   desk-jsdoc     The checkJs surface (apps/desktop/app/**/*.js): every `any`
//                  token inside a JSDoc type brace, not just the bare `{any}`.
//                  `{Array<any>}`, `{any[]}`, `{Record<string, any>}` and
//                  `{{ a: any }}` are the same escape hatch and used to be
//                  invisible to this census. Counted by parsing the balanced
//                  braces after each type tag, so prose that says "any" is not
//                  charged.
//   server-jsdoc    The same measure over apps/server/server/**/*.js, which
//                  `tsc -p apps/server/tsconfig.json` checks with checkJs.
//   packages-ts     Biome's own `suspicious/noExplicitAny` diagnostics over the
//                  TypeScript packages (packages/*/src). Where a package has no
//                  local Biome (dependencies not installed), a pattern count is
//                  used and the report says so; the ratchet still holds.
//   desk-types      The desk's global declaration files (apps/desktop/types),
//                  counted by pattern: any in a `.d.ts` is the same escape.
//   suppressions    `biome-ignore lint/suspicious/noExplicitAny`, `@ts-ignore`
//                  and `@ts-expect-error` in the checked surfaces. A new
//                  suppression is a new hole in every scope above, so it gets
//                  its own ceiling.
//
// The count is a ceiling, never a target: tooling/explicit-any-budget.json holds
// it, and tooling/verify-explicit-any-budget.mjs fails when a scope rises.
//
// Usage:
//   node tooling/explicit-any-census.mjs            # human report
//   node tooling/explicit-any-census.mjs --json     # machine report

import { existsSync, readdirSync, readFileSync } from "node:fs";
import { dirname, join, relative, resolve } from "node:path";
import { spawnSync } from "node:child_process";
import { fileURLToPath, pathToFileURL } from "node:url";

const repositoryRoot = dirname(dirname(fileURLToPath(import.meta.url)));
export const baselinePath = join(repositoryRoot, "tooling", "explicit-any-budget.json");
export { repositoryRoot };

const SKIP_DIRS = new Set(["node_modules", "dist", "vendor"]);
const ANY_PATTERN = /:\s*any\b|\bas\s+any\b|<any>|any\[\]/g;
const TYPES_ANY_PATTERN = /:\s*any\b|\bas\s+any\b|<any>/g;
const SUPPRESSION_PATTERN = /biome-ignore\s+lint\/suspicious\/noExplicitAny|@ts-ignore|@ts-expect-error/g;
// A JSDoc type tag whose `{...}` is the type expression. `@template` has no
// braces and carries no `any` type of its own, so it needs no entry.
const TYPE_TAG = /@(param|arg|argument|type|returns|return|property|prop|typedef|cast|this|extends|implements|satisfies|yields|enum|callback|overload)\b/g;

/** Every TS package whose source carries types, with its `src` root. */
export const TS_PACKAGES = [
  "packages/beijing-fusheng",
  "packages/cmf-studio",
  "packages/typecycle",
];

function walk(directory, filter) {
  const out = [];
  const visit = (current) => {
    for (const entry of readdirSync(current, { withFileTypes: true })) {
      const path = join(current, entry.name);
      if (entry.isDirectory()) {
        if (SKIP_DIRS.has(entry.name)) continue;
        visit(path);
        continue;
      }
      if (filter(entry.name)) out.push(path);
    }
  };
  visit(directory);
  return out.sort();
}

/**
 * Count `any` tokens inside the balanced `{...}` after each JSDoc type tag.
 * Prose is never charged: only the type expression is scanned.
 * @param {string} text
 * @returns {number}
 */
export function countJsdocAny(text) {
  let count = 0;
  for (const block of String(text).matchAll(/\/\*\*[\s\S]*?\*\//g)) {
    const body = block[0];
    for (const tag of body.matchAll(TYPE_TAG)) {
      const rest = body.slice(tag.index + tag[0].length);
      // The type brace follows the tag directly; a small window still lets
      // `@param {T} name` and `@typedef {T} Name` through.
      const open = rest.indexOf("{");
      if (open < 0 || open > 8) continue;
      let depth = 0;
      let end = -1;
      for (let index = open; index < rest.length; index += 1) {
        const character = rest[index];
        if (character === "{") depth += 1;
        else if (character === "}") {
          depth -= 1;
          if (!depth) {
            end = index;
            break;
          }
        }
      }
      if (end < 0) continue;
      count += (rest.slice(open, end + 1).match(/\bany\b/g) || []).length;
    }
  }
  return count;
}

function jsdocCounts(directory, root) {
  const files = {};
  for (const path of walk(directory, (name) => name.endsWith(".js"))) {
    const count = countJsdocAny(readFileSync(path, "utf8"));
    if (!count) continue;
    files[relative(root, path).split("\\").join("/")] = count;
  }
  return { files, total: Object.values(files).reduce((sum, count) => sum + count, 0) };
}

// Drop // and /* */ comments and the contents of quoted strings so prose
// ("any GFM table: any row", a prompt that says "first: any line") is not
// charged. One left-to-right pass, so a quote inside a comment or a `//` inside
// a string is read in order. Not a parser: a quote inside a regex literal can
// blank the rest of that line, which can only under-count, never invent an `any`.
function stripComments(text) {
  return text.replace(
    /\/\*[\s\S]*?\*\/|(^|[^:\\])\/\/.*$|"(?:[^"\\\n]|\\.)*"|'(?:[^'\\\n]|\\.)*'/gm,
    (match, lead) => (match.startsWith("/*") ? "" : lead !== undefined ? lead : "\"\""),
  );
}

function patternCounts(directory, filter, pattern, root, prefix = "", { code = false } = {}) {
  const files = {};
  for (const path of walk(directory, filter)) {
    const raw = readFileSync(path, "utf8");
    const text = code ? stripComments(raw) : raw;
    // `String.match` with /g counts occurrences, not lines.
    const count = (text.match(pattern) || []).length;
    if (!count) continue;
    const key = prefix ? `${prefix}/${relative(directory, path).split("\\").join("/")}` : relative(root, path).split("\\").join("/");
    files[key] = count;
  }
  return { files, total: Object.values(files).reduce((sum, count) => sum + count, 0) };
}

function biomeBinary(packageDir) {
  const name = process.platform === "win32" ? "biome.cmd" : "biome";
  return join(packageDir, "node_modules", ".bin", name);
}

function biomePackageCounts(packageDir, root) {
  const binary = biomeBinary(packageDir);
  if (!existsSync(binary)) return null;
  const result = spawnSync(binary, ["lint", "--only=suspicious/noExplicitAny", "--reporter=json", "src"], {
    cwd: packageDir,
    encoding: "utf8",
    maxBuffer: 64 * 1024 * 1024,
  });
  if (result.status !== 0 && !String(result.stdout).trim().startsWith("{")) {
    throw new Error(`biome census failed in ${packageDir}: ${result.stderr || result.stdout || `exit ${result.status}`}`);
  }
  let payload;
  try {
    payload = JSON.parse(result.stdout);
  } catch {
    throw new Error(`biome census returned no JSON in ${packageDir}: ${String(result.stderr || result.stdout).slice(0, 400)}`);
  }
  const files = {};
  for (const diagnostic of payload.diagnostics || []) {
    if (diagnostic.category !== "lint/suspicious/noExplicitAny") continue;
    const key = relative(root, join(packageDir, diagnostic.location.path)).split("\\").join("/");
    files[key] = (files[key] || 0) + 1;
  }
  return { files, total: Object.values(files).reduce((sum, count) => sum + count, 0), measuredBy: "biome" };
}

function packageCounts(packageDir, root) {
  const biome = biomePackageCounts(packageDir, root);
  if (biome) return biome;
  // No local Biome (a fresh or frozen worktree): count the same type forms by
  // pattern over the code with its comments removed. The report marks it.
  const measured = patternCounts(join(packageDir, "src"), (name) => /\.(ts|tsx|mts|cts)$/.test(name), ANY_PATTERN, root, "", { code: true });
  return { ...measured, measuredBy: "pattern" };
}

function suppressions(directory, filter, root) {
  return patternCounts(directory, filter, SUPPRESSION_PATTERN, root);
}

/**
 * Measure every scope. `options.root` lets a test point the census at a fixture
 * tree; the CLI always uses the repository root.
 * @param {{ root?: string, packages?: string[] }} [options]
 */
export function measureExplicitAny(options = {}) {
  const root = options.root ? resolve(options.root) : repositoryRoot;
  const packages = options.packages || TS_PACKAGES;

  const deskApp = join(root, "apps", "desktop", "app");
  const server = join(root, "apps", "server", "server");
  const deskTypes = join(root, "apps", "desktop", "types");

  const deskJsdoc = existsSync(deskApp) ? jsdocCounts(deskApp, root) : { files: {}, total: 0 };
  const serverJsdoc = existsSync(server) ? jsdocCounts(server, root) : { files: {}, total: 0 };

  const packageFiles = {};
  const packageMeasures = new Set();
  for (const packageDir of packages) {
    const absolute = join(root, packageDir);
    if (!existsSync(join(absolute, "src"))) continue;
    const measured = packageCounts(absolute, root);
    packageMeasures.add(measured.measuredBy);
    for (const [path, count] of Object.entries(measured.files)) packageFiles[path] = count;
  }
  const packagesTs = {
    files: packageFiles,
    total: Object.values(packageFiles).reduce((sum, count) => sum + count, 0),
    measuredBy: [...packageMeasures].sort().join("+") || "pattern",
  };

  // The desk's own TypeScript (DESK-TS-PREACT-MIGRATION-2026-12-02): the
  // files that were desk-jsdoc until they became .ts, and the windows in
  // app/windows (D7). Same type forms as the packages' pattern measure,
  // comments removed.
  const deskTsFilter = (name) => /\.tsx?$/.test(name) && !name.endsWith(".d.ts");
  const deskTs = existsSync(deskApp)
    ? patternCounts(deskApp, deskTsFilter, ANY_PATTERN, root, "", { code: true })
    : { files: {}, total: 0 };
  const deskEntry = join(root, "apps", "desktop", "app.ts");
  if (existsSync(deskEntry)) {
    const count = (stripComments(readFileSync(deskEntry, "utf8")).match(ANY_PATTERN) || []).length;
    if (count) { deskTs.files["apps/desktop/app.ts"] = count; deskTs.total += count; }
  }
  deskTs.measuredBy = "pattern";

  const deskTypeFiles = existsSync(deskTypes)
    ? patternCounts(deskTypes, (name) => name.endsWith(".d.ts"), TYPES_ANY_PATTERN, root)
    : { files: {}, total: 0 };

  const suppressionFiles = {};
  const addSuppressions = (scope) => {
    for (const [path, count] of Object.entries(scope.files)) suppressionFiles[path] = (suppressionFiles[path] || 0) + count;
  };
  if (existsSync(deskApp)) addSuppressions(suppressions(deskApp, (name) => name.endsWith(".js") || deskTsFilter(name), root));
  if (existsSync(deskEntry)) addSuppressions(patternCounts(join(root, "apps", "desktop"), (name) => name === "app.ts", SUPPRESSION_PATTERN, root));
  if (existsSync(server)) addSuppressions(suppressions(server, (name) => name.endsWith(".js"), root));
  for (const packageDir of packages) {
    const source = join(root, packageDir, "src");
    if (existsSync(source)) addSuppressions(suppressions(source, (name) => /\.(ts|tsx|mts|cts)$/.test(name), root));
  }

  const scopes = {
    "desk-jsdoc": deskJsdoc,
    "desk-ts": deskTs,
    "server-jsdoc": serverJsdoc,
    "packages-ts": packagesTs,
    "desk-types": deskTypeFiles,
    suppressions: { files: suppressionFiles, total: Object.values(suppressionFiles).reduce((sum, count) => sum + count, 0) },
  };
  const total = Object.values(scopes).reduce((sum, scope) => sum + scope.total, 0);
  return { scopes, total };
}

function sortFiles(files) {
  return Object.fromEntries(Object.entries(files).sort(([a], [b]) => a.localeCompare(b)));
}

const invokedDirectly = process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href;

if (invokedDirectly && process.argv.includes("--json")) {
  const report = measureExplicitAny();
  console.log(JSON.stringify({
    scopes: Object.fromEntries(Object.entries(report.scopes).map(([name, scope]) => [name, {
      total: scope.total,
      ...(scope.measuredBy ? { measuredBy: scope.measuredBy } : {}),
      files: sortFiles(scope.files),
    }])),
    total: report.total,
  }, null, 2));
} else if (invokedDirectly) {
  const report = measureExplicitAny();
  for (const [name, scope] of Object.entries(report.scopes)) {
    console.log(`${name}: ${scope.total}${scope.measuredBy ? ` (${scope.measuredBy})` : ""}`);
    for (const [path, count] of Object.entries(sortFiles(scope.files))) {
      console.log(`  ${String(count).padStart(5)}  ${path}`);
    }
  }
  console.log(`total: ${report.total}`);
}
