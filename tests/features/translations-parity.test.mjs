// English and Chinese are one interface with two independently written voices.
// This contract evaluates the real tables (including quoted/hyphenated keys),
// walks runtime translation calls, and audits Balloon Help targets. A missing
// key is user-visible because t() falls back to the raw identifier.

import { readdirSync, readFileSync } from "node:fs";
import { readSource } from "../helpers/desk-source.mjs";
import { installTrBridge } from "../helpers/i18n-bridge.mjs";
import { join, relative } from "node:path";
import vm from "node:vm";
import { transformSync } from "esbuild";
import {
  createFeatureTest,
  desktopRoot,
  forEachAstChild,
  parseJsSource,
  readAppStrings,
  root,
} from "../helpers/feature-test-harness.mjs";

const test = createFeatureTest("translations-parity");
const enPath = join(desktopRoot, "app/data/translations-en.js");
const zhPath = join(desktopRoot, "app/data/translations-zh.js");
const enSource = readSource(enPath, "utf8");
const zhSource = readSource(zhPath, "utf8");

function evaluateTable(source, globalName) {
  const context = vm.createContext({ window: {}, t: (key) => key })
installTrBridge(context);;
  vm.runInContext(source, context, { timeout: 2000 });
  return context.window[globalName] || {};
}

const enBase = evaluateTable(enSource, "AISystem6TranslationsEn");
const zhBase = evaluateTable(zhSource, "AISystem6TranslationsZh");
const lazyContext = vm.createContext({
  window: {
    AISystem6TranslationsEn: { ...enBase },
    AISystem6TranslationsZh: { ...zhBase },
  },
})
installTrBridge(lazyContext);;
// Game strings live in the extracted app's own tables (replacing the old
// desk module bonsai-translations.js), bundled into its pinned build since
// 1.1.0. Merge them the way the host merges manifest strings, so parity still
// covers both desk and Bonsai City keys.
const bonsaiStrings = readAppStrings("bonsai-city", "bonsai_city_title", { en: "Bonsai City", zh: "盆景城市" });
Object.assign(lazyContext.window.AISystem6TranslationsEn, bonsaiStrings.en);
Object.assign(lazyContext.window.AISystem6TranslationsZh, bonsaiStrings.zh);
const en = lazyContext.window.AISystem6TranslationsEn;
const zh = lazyContext.window.AISystem6TranslationsZh;
const enKeys = new Set(Object.keys(en));
const zhKeys = new Set(Object.keys(zh));
const missingZh = [...enKeys].filter((key) => !zhKeys.has(key)).sort();
const missingEn = [...zhKeys].filter((key) => !enKeys.has(key)).sort();

test.assert(missingZh.length === 0, `every English key has Chinese copy (missing: ${missingZh.join(", ")})`);
test.assert(missingEn.length === 0, `every Chinese key has English copy (missing: ${missingEn.join(", ")})`);

const typeMismatches = [...enKeys]
  .filter((key) => zhKeys.has(key) && typeof en[key] !== typeof zh[key])
  .map((key) => `${key}:${typeof en[key]}/${typeof zh[key]}`)
  .sort();
test.assert(typeMismatches.length === 0, `both languages use the same value type (mismatch: ${typeMismatches.join(", ")})`);

// t() spreads call-site arguments into a function-valued string. Two functions
// have the same type and can still disagree about how many arguments they
// read, so one language drops a name the other interpolates. function.length
// ignores rest parameters and parameters with defaults; a deliberate
// (...args) pair would need a different comparison.
const arityMismatches = [...enKeys]
  .filter((key) => typeof en[key] === "function" && typeof zh[key] === "function" && en[key].length !== zh[key].length)
  .map((key) => `${key}:en=${en[key].length}/zh=${zh[key].length}`)
  .sort();
test.assert(
  arityMismatches.length === 0,
  arityMismatches.length === 0
    ? "function-valued strings take the same number of arguments in both languages"
    : `function-valued strings disagree on argument count: ${arityMismatches.join(", ")}`,
);

function walkFiles(directory) {
  const rows = [];
  for (const entry of readdirSync(directory, { withFileTypes: true })) {
    // app/windows (TypeScript and TSX windows) is scanned on its own below,
    // as source; the desk's static markup and classic source are what this
    // walk owns.
    if (["generated", "vendor", "warfarin-missions-lines", "windows"].includes(entry.name)) continue;
    const full = join(directory, entry.name);
    if (entry.isDirectory()) rows.push(...walkFiles(full));
    // A desk module is .ts; readSource() takes its module (.js) name and returns its module text.
    else if (entry.isFile() && /\.(js|ts)$/.test(entry.name) && !entry.name.endsWith(".d.ts")) rows.push(full.replace(/\.ts$/, ".js"));
  }
  return rows;
}

const appFiles = [...new Set([join(desktopRoot, "app.js"), ...walkFiles(join(desktopRoot, "app"))])]
  .filter((path) => !/translations-(?:en|zh)\.js$/.test(path));
const referenced = new Map();

function record(key, path, kind) {
  if (!key) return;
  const label = `${relative(desktopRoot, path)} (${kind})`;
  if (!referenced.has(key)) referenced.set(key, new Set());
  referenced.get(key).add(label);
}

function walkAst(node, path) {
  if (node.type === "CallExpression"
    && node.callee?.type === "Identifier"
    && ["t", "tr"].includes(node.callee.name)
    && node.arguments?.[0]?.type === "Literal"
    && typeof node.arguments[0].value === "string") {
    record(node.arguments[0].value, path, `${node.callee.name}()`);
  }
  forEachAstChild(node, (child) => walkAst(child, path));
}

// The windows moved into apps/desktop/app/windows carry their keys in TS.
// The generated bundle is skipped above, so its sources are scanned here:
// types are stripped (JSX becomes h() calls) for the t()/tr() walk, and the
// attribute scans read the source as written, where JSX keeps data-i18n="...".
function walkIslandSources(directory) {
  const rows = [];
  for (const entry of readdirSync(directory, { withFileTypes: true })) {
    const full = join(directory, entry.name);
    if (entry.isDirectory()) rows.push(...walkIslandSources(full));
    else if (entry.isFile() && /\.tsx?$/.test(entry.name) && !entry.name.endsWith(".d.ts")) rows.push(full);
  }
  return rows;
}
const islandFiles = walkIslandSources(join(root, "apps", "desktop", "app", "windows"));
function scriptOf(path, source) {
  if (!/\.tsx?$/.test(path)) return source;
  return transformSync(source, {
    loader: path.endsWith(".tsx") ? "tsx" : "ts",
    jsx: "transform",
    jsxFactory: "h",
    jsxFragment: "Fragment",
    format: "esm",
  }).code;
}

for (const path of [...appFiles, ...islandFiles]) {
  const source = readSource(path, "utf8");
  walkAst(parseJsSource(scriptOf(path, source)), path);
  for (const match of source.matchAll(/(?:data-i18n(?:-aria-label|-placeholder|-title|-count|-drop-label)?|data-status-key)=["']([A-Za-z0-9_-]+)["']/g)) {
    record(match[1], path, "data-i18n");
  }
  for (const match of source.matchAll(/data-balloon-help(?:-disabled)?=["']([A-Za-z0-9_-]+)["']/g)) {
    record(match[1], path, "Balloon Help");
  }
}

const htmlPath = join(desktopRoot, "index.html");
const html = readSource(htmlPath, "utf8");
for (const match of html.matchAll(/(?:data-i18n(?:-aria-label|-placeholder|-title|-count|-drop-label)?|data-status-key)="([A-Za-z0-9_-]+)"/g)) {
  record(match[1], htmlPath, "data-i18n");
}
for (const match of html.matchAll(/data-balloon-help(?:-disabled)?="([A-Za-z0-9_-]+)"/g)) {
  record(match[1], htmlPath, "Balloon Help");
}

// Control Strip modules derive balloon_${labelKey} at runtime.
const controlStripPath = join(desktopRoot, "app/features/control-strip-modules.js");
const controlStrip = readSource(controlStripPath, "utf8");
if (controlStrip.includes("balloon_${descriptor.labelKey}")) {
  for (const match of controlStrip.matchAll(/labelKey:\s*"([A-Za-z0-9_-]+)"/g)) {
    record(`balloon_${match[1]}`, controlStripPath, "dynamic Balloon Help");
  }
}

// A lazy feature may keep its own copy in LOCAL_STRINGS so the boot bundle does
// not carry it. Those keys are still resolved by tr(); the app's own contract
// proves the two language maps carry the same keys.
const localTranslationKeys = new Set();
for (const path of appFiles) {
  const source = readSource(path, "utf8");
  const start = source.indexOf("const LOCAL_STRINGS");
  if (start < 0) continue;
  const end = source.indexOf("const language =", start);
  const block = source.slice(start, end > start ? end : undefined);
  for (const match of block.matchAll(/(?:^|[\s,{])([a-z][a-z0-9_]*):/g)) localTranslationKeys.add(match[1]);
}
// A TS window names its table <APP>_LOCAL_STRINGS (Chooser) and lists the
// same two language maps; read only that object literal's keys.
for (const path of islandFiles) {
  const ast = parseJsSource(scriptOf(path, readSource(path, "utf8")));
  const visit = (node) => {
    if (node.type === "VariableDeclarator"
      && /(?:^|_)LOCAL_STRINGS$/.test(node.id?.name || "")
      && node.init?.type === "ObjectExpression") {
      for (const languageMap of node.init.properties) {
        if (languageMap.value?.type !== "ObjectExpression") continue;
        for (const entry of languageMap.value.properties) {
          const key = entry.key?.name ?? entry.key?.value;
          if (typeof key === "string") localTranslationKeys.add(key);
        }
      }
      return;
    }
    forEachAstChild(node, visit);
  };
  visit(ast);
}

const unresolved = [...referenced]
  .filter(([key]) => (
    (!enKeys.has(key) && !localTranslationKeys.has(key))
    || (!zhKeys.has(key) && !localTranslationKeys.has(key))
  ))
  .map(([key, paths]) => `${key} <- ${[...paths].join("; ")}`)
  .sort();
test.assert(unresolved.length === 0, `all static translation and Balloon Help references resolve (missing: ${unresolved.join(" | ")})`);

// A ratchet on the parity gate's own blind spot.
//
// `currentLanguage === "zh" ? "..." : "..."` at a call site produces correct
// text in both languages and is completely invisible to everything above: the
// strings are not keys, so a missing or drifted one cannot be detected, and no
// reviewer reading the tables can tell the string exists at all. 51 of these
// were writing user-visible text straight into setStatus, textContent,
// innerHTML and Error messages. They are keys now.
//
// A ternary is still the right tool for the cases this does NOT count: a
// number (`zh ? 34 : 90`), a locale code, or prompt text written for the model
// rather than for the reader. The budget covers only the sinks a person reads.
const LANGUAGE_TERNARY = /currentLanguage === "zh" \? ("(?:[^"\\]|\\.)*"|`(?:[^`\\]|\\.)*`) : ("(?:[^"\\]|\\.)*"|`(?:[^`\\]|\\.)*`)/;
const READER_FACING_SINK = /(setStatus\s*\(|\.textContent\s*=|\.innerHTML\s*=|\.title\s*=|\.placeholder\s*=|throw new Error\(|\.label\s*=|setAttribute\(\s*"aria-label")/;
const INLINE_UI_STRING_BUDGET = 0;

const inlineUiStrings = [];
for (const path of [...appFiles, ...islandFiles]) {
  const lines = readSource(path, "utf8").split("\n");
  lines.forEach((line, index) => {
    if (!READER_FACING_SINK.test(line) || !LANGUAGE_TERNARY.test(line)) return;
    inlineUiStrings.push(`${relative(desktopRoot, path)}:${index + 1}`);
  });
}
test.assert(
  inlineUiStrings.length <= INLINE_UI_STRING_BUDGET,
  inlineUiStrings.length <= INLINE_UI_STRING_BUDGET
    ? `no reader-facing text is written as an inline language ternary (budget ${INLINE_UI_STRING_BUDGET})`
    : `reader-facing text written as an inline language ternary, which no parity check can see: ${inlineUiStrings.join(", ")}`,
);

// A window its module builds names its title through `titleKey`, and nothing
// else checks that key exists. When it does not, t() falls back to the raw
// identifier and the window opens with `liquid_cover` painted across its title
// bar -- which is exactly what Cover Glass did the first time it built its own
// window. The literal beside the key is only a pre-i18n default, so it cannot
// cover for a key that resolves to nothing.
// The windows moved whole into apps/desktop/app/windows keep their title key
// there; read those sources too, never the generated bundles.
function walkDeskWindowSources(directory) {
  const rows = [];
  for (const entry of readdirSync(directory, { withFileTypes: true })) {
    const full = join(directory, entry.name);
    if (entry.isDirectory()) rows.push(...walkDeskWindowSources(full));
    else if (entry.isFile() && /\.tsx?$/.test(entry.name) && !entry.name.endsWith(".d.ts")) rows.push(full);
  }
  return rows;
}
const titleSources = [
  ...appFiles,
  ...walkDeskWindowSources(join(root, "apps", "desktop", "app", "windows", "windows")),
];
const titleKeys = [];
for (const path of titleSources) {
  const source = readSource(path, "utf8");
  for (const match of source.matchAll(/titleKey:\s*"([^"]+)"/g)) {
    titleKeys.push({ key: match[1], where: relative(root, path) });
  }
}
test.assert(titleKeys.length > 8, `module-built windows name their titles through a key (${titleKeys.length} found)`);
const unresolvedTitles = titleKeys
  .filter(({ key }) => !enKeys.has(key) || !zhKeys.has(key))
  .map(({ key, where }) => `${key} <- ${where}`);
test.assert(
  unresolvedTitles.length === 0,
  unresolvedTitles.length === 0
    ? "every window title key resolves in both tables, so no window opens showing its own key"
    : `window title keys that would paint the raw identifier into the title bar: ${unresolvedTitles.join(", ")}`,
);

test.finish();
