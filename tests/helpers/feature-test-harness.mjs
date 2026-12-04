// The desk's i18n shorthand is a hoisted function in the browser bundle. A
// contract that imports an app module directly in Node needs the same binding;
// it delegates to a test-provided global t, and returns the key when none was
// provided.
if (typeof globalThis.tr !== "function") {
  globalThis.tr = (key, ...args) => (typeof globalThis.t === "function" ? globalThis.t(key, ...args) : String(key));
}
import { readSource, sourceExists } from "./desk-source.mjs";
import vm from "node:vm";
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { dirname, join, relative } from "node:path";
import { fileURLToPath } from "node:url";
import { parse } from "acorn";

// Every VM world this suite creates gets the desk's i18n shorthand: `tr`
// resolves the world's own `t` at call time (or returns the key). Worlds that
// need a different binding can still overwrite it.
const installTrBridgeOnCreateContext = () => {
  const base = vm.createContext;
  vm.createContext = function patchedCreateContext(context, options) {
    const created = base.call(this, context, options);
    if (typeof created.tr !== "function") {
      created.tr = (key, ...args) => (typeof created.t === "function" ? created.t(key, ...args) : String(key));
    }
    if (created.window && typeof created.window === "object" && created.window !== created && typeof created.window.tr !== "function") {
      created.window.tr = created.tr;
    }
    return created;
  };
};
installTrBridgeOnCreateContext();

// runInNewContext bypasses createContext; give its sandbox the same shorthand.
const baseRunInNewContext = vm.runInNewContext;
vm.runInNewContext = function patchedRunInNewContext(code, sandbox, options) {
  if (sandbox && typeof sandbox === "object" && typeof sandbox.tr !== "function") {
    sandbox.tr = (key, ...args) => (typeof sandbox.t === "function" ? sandbox.t(key, ...args) : String(key));
  }
  return baseRunInNewContext.call(this, code, sandbox, options);
};

// Static contracts that read the shape of the app source parse it here.
//
// The parser is Acorn, not the TypeScript compiler API. TypeScript 7 is a
// native port whose main entry publishes only its version, and it offers an
// AST solely through an export named "unstable". A release gate must not


// stand on an API that says it can move.

/** Parse app source. The app files are classic scripts; a module parse is the fallback. */
export function parseJsSource(source) {
  const options = { ecmaVersion: "latest", allowReturnOutsideFunction: true };
  try {
    return parse(source, { ...options, sourceType: "script" });
  } catch {
    return parse(source, { ...options, sourceType: "module" });
  }
}

/** Visit every child node, whatever the shape of the parent's fields. */
export function forEachAstChild(node, visit) {
  for (const key of Object.keys(node)) {
    if (key === "type" || key === "start" || key === "end" || key === "loc") continue;
    const value = node[key];
    if (Array.isArray(value)) {
      for (const item of value) if (item && typeof item.type === "string") visit(item);
    } else if (value && typeof value.type === "string") {
      visit(value);
    }
  }
}

export const root = dirname(dirname(dirname(fileURLToPath(import.meta.url))));
export const desktopRoot = join(root, "apps", "desktop");
const desktopEntries = new Set([
  "index.html",
  "app.js",
  "app.bundle.js",
  "styles.css",
  "styles.bundle.css",
  "styles.theme-lab.css",
]);

export function resolveProjectPath(relativePath) {
  if (
    desktopEntries.has(relativePath)
    || /^(?:app|assets|data|styles)(?:\/|$)/.test(relativePath)
  ) {
    return join(desktopRoot, relativePath);
  }
  return join(root, relativePath);
}

// The desk's sources are TypeScript modules now (DESK-TS-PREACT-MIGRATION-
// 2026-12-02). Asked for a desk file by its old `.js` name, read() returns the
// module text of the `.ts` file — types stripped to whitespace, imports and
// exports kept — the text a static reader reads. A contract that runs desk
// code loads the module (tests/helpers/desk-source.mjs, app-boot.mjs,
// esm-desk-host.mjs). A `.ts` path returns the TypeScript as written.
export function read(path) {
  const resolved = resolveProjectPath(path);
  if (resolved === join(desktopRoot, "app.bundle.js")) return readSource(resolved, "utf8");
  if (resolved.endsWith(".js") && !sourceExists(resolved) && resolved.startsWith(desktopRoot)) {
    const ts = `${resolved.slice(0, -3)}.ts`;
    if (sourceExists(ts)) return readSource(resolved, "utf8");
  }
  return readSource(resolved, "utf8");
}

/**
 * An extracted app's pinned build: every file under apps/desktop/apps/<id>/assets
 * with the extension, joined in name order. The build is minified, so a contract
 * reading it pins what survives minification (string literals, class names,
 * selectors, CSS declarations), never local identifiers. Missing assets throw,
 * so a contract cannot pass by reading nothing.
 */
export function readAppBuild(id, extension) {
  const dir = join(desktopRoot, "apps", id, "assets");
  const files = readdirSync(dir).filter((name) => name.endsWith(`.${extension}`)).sort();
  if (!files.length) throw new Error(`apps/desktop/apps/${id}/assets has no .${extension} file`);
  return files.map((name) => readSource(join(dir, name), "utf8")).join("\n");
}

/**
 * One page's own entry chunk in an extracted app's pinned build: the file the
 * page's <script type="module" src="../assets/..."> names. A fact about one
 * page is read from its own entry, not from every chunk joined, so a string
 * that only some other page or a shared chunk carries cannot answer for it.
 * Missing pages or entries throw.
 */
export function readAppEntry(id, page) {
  const html = readSource(join(desktopRoot, "apps", id, page, "index.html"), "utf8");
  const src = /<script type="module"[^>]*\ssrc="\.\.\/(assets\/[^"]+\.js)"/.exec(html)?.[1];
  if (!src) throw new Error(`apps/desktop/apps/${id}/${page}/index.html names no module entry`);
  return readSource(join(desktopRoot, "apps", id, src), "utf8");
}

/**
 * An extracted app's string tables as its pinned build carries them: the
 * object literal holding `key: \`value\`` for a key whose value differs by
 * language (for Bonsai City, bonsai_city_title "Bonsai City" / "盆景城市"),
 * cut out of the joined chunks with a JavaScript-aware brace scan and
 * evaluated alone. Returns { en, zh } as plain objects; a table that cannot be
 * found throws, so a contract cannot pass by reading nothing.
 */
export function readAppStrings(id, key, values) {
  const build = readAppBuild(id, "js");
  const tables = {};
  for (const [language, value] of Object.entries(values)) {
    const at = build.indexOf(`${key}:\`${value}\``);
    if (at < 0) throw new Error(`apps/desktop/apps/${id}: no ${language} table carries ${key}`);
    tables[language] = vm.runInNewContext(`(${enclosingObject(build, at)})`, {});
  }
  return tables;
}

// The object literal around index `at`: scan from the start of the chunk,
// tracking strings, template literals (with nested \${}) and braces, and keep
// the innermost { that is still open at `at`.
function enclosingObject(source, at) {
  const stack = [];
  const modes = ["code"];
  let open = -1;
  for (let i = 0; i < source.length; i += 1) {
    const ch = source[i];
    const mode = modes[modes.length - 1];
    if (i === at) open = stack[stack.length - 1];
    if (mode === "'" || mode === '"') {
      if (ch === "\\") i += 1;
      else if (ch === mode) modes.pop();
      continue;
    }
    if (mode === "`") {
      if (ch === "\\") i += 1;
      else if (ch === "`") modes.pop();
      else if (ch === "$" && source[i + 1] === "{") { modes.push("code"); stack.push({ template: true, at: i }); i += 1; }
      continue;
    }
    if (ch === "'" || ch === '"' || ch === "`") modes.push(ch);
    else if (ch === "{") stack.push({ template: false, at: i });
    else if (ch === "}") {
      const top = stack.pop();
      if (top?.template) modes.pop();
      if (open && top === open) return source.slice(open.at, i + 1);
    }
  }
  throw new Error("no enclosing object literal");
}

/**
 * A module's source with its comments removed: what the file DOES, without what
 * its banner SAYS. The boot bundle strips comments, so a contract about a code
 * fact ("this view registers no data-action surface") must not be answered by a
 * sentence in the file's own header that names the very attribute it disclaims —
 * reader-instances.js's banner does exactly that, and kept two assertNotIncludes
 * checks failing in silence. Full-line comments and block comments only: a
 * trailing comment survives, which can only ever hide a violation, never invent
 * one, and keeps a string like "https://…" intact.
 */
export function codeOnly(source) {
  return String(source)
    .replace(/\/\*[\s\S]*?\*\//g, "")
    .replace(/^[ \t]*\/\/.*$/gm, "");
}

export function exists(path) {
  const resolved = resolveProjectPath(path);
  if (resolved.endsWith(".js") && resolved.startsWith(desktopRoot) && !sourceExists(resolved)) return sourceExists(`${resolved.slice(0, -3)}.ts`);
  return sourceExists(resolved);
}

// The TeachText window, TypeScript since stack plan P3: its sources, read
// together as the one file the classic teachtext-accessories.js half (and the
// editor/preview and export functions of documents-chat.js) used to be.
export const teachTextWindowPaths = ["model.ts", "view.tsx", "window.ts"]
  .map((file) => `apps/desktop/app/windows/windows/teachtext/${file}`);

export function readTeachTextWindow() {
  return teachTextWindowPaths.map((path) => read(path)).join("\n");
}

// The Dictation Pad, TypeScript since milestone M4: the lazy module that installs
// it (app/features/dictation-pad.js) and the window it installs, read together as
// the one file the pad used to be.
export const dictationPadWindowPaths = ["model.ts", "window.ts"]
  .map((file) => `apps/desktop/app/windows/windows/dictation/${file}`);

export function readDictationPad() {
  return [read("app/features/dictation-pad.js"), ...dictationPadWindowPaths.map((path) => read(path))].join("\n");
}

// 文字亮室's frame, TypeScript since stack plan M4: the JSX of windows/lightroom/
// view.tsx between LightroomStatus and the paper's views, read as one line of
// markup (the formatter wraps attributes; a contract pins the attributes, not
// where the line breaks). It is the text installLightroomWindow() used to carry
// in draft-desk.js, so the slices that started at "function installLightroomWindow"
// read it whole.
export function readLightroomFrame() {
  const source = read("apps/desktop/app/windows/windows/lightroom/view.tsx");
  const start = source.indexOf("export function LightroomStatus");
  const end = source.indexOf("function Runs(");
  return source
    .slice(start, end)
    .replace(/\s+/g, " ")
    .replace(/ >/g, ">")
    .replace(/ \/>/g, " />");
}

// Image Prompt Studio moved out of features/image-prompt-studio.js (M4): the
// installer file is three lines now, and the window is these three files.
export const imagePromptStudioWindowPaths = ["model.ts", "view.tsx", "window.ts"]
  .map((file) => `apps/desktop/app/windows/windows/image-prompt-studio/${file}`);

export function readImagePromptStudioWindow() {
  return imagePromptStudioWindowPaths.map((path) => read(path)).join("\n");
}

// The window registry, read as data rather than grepped as text.
//
// Contracts used to assert that a window was declared by searching
// window-manager.js for a substring, which pinned the *spelling* of a data
// structure rather than the fact it holds. When the declaration moved into
// core/window-registry.js, twenty-one contracts failed for the one reason a
// contract should never fail: the truth was unchanged and the text was not.
//
// Each record carries the literal fields as values, and the behavioural fields
// (hooks, lazy loaders) as their source text, so a test can still assert which
// call a hook makes without also pinning where the hook lives.
let windowRegistryCache = null;

/**
 * Which Applications folder a command is listed in, read from the admission
 * table (app/core/app-admissions.js) — the one place a listed window declares
 * its folder, its label and the icon it draws. An empty string means the window
 * is not listed in the Applications folder at all (a desk accessory, an alias of
 * a listed window, or a window that opens from somewhere else).
 */
export function admittedApplicationGroup(command) {
  const wanted = String(command || "");
  if (!wanted) return "";
  const source = read("app/core/app-admissions.js");
  const row = source
    .split("\n")
    .find((line) => line.includes(`command: "${wanted}"`) && line.includes("applicationGroup:"));
  return row ? (/applicationGroup: "([a-z]+)"/.exec(row)?.[1] || "") : "";
}

export function windowRegistryRecords() {
  if (windowRegistryCache) return windowRegistryCache;
  const source = read("app/core/window-registry.js");
  const ast = parseJsSource(source);
  let table = null;
  const visit = (node) => {
    if (
      node.type === "VariableDeclarator"
      && node.id?.name === "windowRegistry"
      && node.init?.type === "CallExpression"
      && node.init.arguments[0]?.type === "ObjectExpression"
    ) {
      table = node.init.arguments[0];
      return;
    }
    forEachAstChild(node, visit);
  };
  visit(ast);
  if (!table) throw new Error("window-registry.js does not declare a windowRegistry object");

  const records = {};
  for (const property of table.properties) {
    // `...window.AISystem6Admissions.windowRecords()`: the windows the
    // admission table declares whole. Spelled here as window-registry.js
    // would have spelled them; app-admissions.test.mjs runs the product's own
    // derivation and holds it to these records.
    if (property.type === "SpreadElement") {
      Object.assign(records, admittedWindowRecords());
      continue;
    }
    const name = property.key.name || property.key.value;
    const record = {};
    for (const field of property.value.properties) {
      const key = field.key.name || field.key.value;
      const value = field.value;
      if (value.type === "Literal") record[key] = value.value;
      else record[key] = source.slice(value.start, value.end);
    }
    records[name] = record;
  }
  windowRegistryCache = records;
  return records;
}

/**
 * The admission table's rows, read as data: window name -> literal fields, with
 * `load` as the loader's name. Only literal and identifier values are carried.
 */
export function admissionRows() {
  const source = read("app/core/app-admissions.js");
  const ast = parseJsSource(source);
  let table = null;
  const visit = (node) => {
    if (node.type === "VariableDeclarator" && node.id?.name === "WINDOWS" && node.init?.type === "ObjectExpression") {
      table = node.init;
      return;
    }
    forEachAstChild(node, visit);
  };
  visit(ast);
  if (!table) throw new Error("app-admissions.js does not declare a WINDOWS table");
  const rows = {};
  for (const property of table.properties) {
    const row = {};
    for (const field of property.value.properties) {
      const key = field.key.name || field.key.value;
      if (field.value.type === "Literal") row[key] = field.value.value;
      else if (field.value.type === "Identifier") row[key] = field.value.name;
      else if (field.value.type === "MemberExpression" && field.value.object?.type === "MemberExpression"
        && field.value.object.object?.name === "window"
        && field.value.object.property?.name === "AISystem6LazyLoader") {
        row[key] = `window.AISystem6LazyLoader.${field.value.property?.name || ""}`;
      }
    }
    rows[property.key.name || property.key.value] = row;
  }
  return rows;
}

/** The window records the admission table derives for its rows with an `api` or an `extracted` group. */
export function admittedWindowRecords() {
  const records = {};
  for (const [name, row] of Object.entries(admissionRows())) {
    if (!row.api && !row.extracted) continue;
    const attach = `() => window.${row.api}?.attach?.()`;
    records[name] = {
      app: row.app,
      builtByModule: true,
      ...(row.width ? { width: row.width } : {}),
      lazy: `{ ensure: () => ${row.load}(), attach: ${attach}${row.appearance ? `, appearanceAttach: ${attach}` : ""} }`,
    };
  }
  return records;
}

/** Which application owns a window, as the product itself declares it. */
export function windowApp(name) {
  return windowRegistryRecords()[name]?.app || null;
}

// A contract that cannot fail is worse than no contract: it prints a pass
// certificate for work nobody looked at.
//
// Two ways to build one were live in this tree. A file can run its assertions
// and never call finish(), because finish() is the only place the failures are
// read -- three contracts printed `NO ...` lines and still exited 0, so the
// suite counted them as passed. A file can also assert nothing at all, because
// the runner counts files, not checks.
//
// The harness closes both. It counts the checks it performs, and an exit hook
// holds the file to its own contract: finish() must run, and it must have
// something to report.
export function createFeatureTest(feature) {
  const failures = [];
  let assertions = 0;
  let finished = false;

  process.on("exit", (code) => {
    // Do not mask a failure the file already declared.
    if (code !== 0) return;
    if (!finished) {
      console.error(`\nNO  ${feature}: the contract never called test.finish(), so ${failures.length} failure(s) went unread.`);
      process.exitCode = 1;
      return;
    }
    if (!assertions) {
      console.error(`\nNO  ${feature}: the contract ran zero checks; a pass here proves nothing.`);
      process.exitCode = 1;
    }
  });

  function ok(message) {
    assertions += 1;
    console.log(`OK  ${feature}: ${message}`);
  }

  // An assertion without a message used to print "undefined", which named
  // neither the claim nor its location; the site is the useful part.
  function describeFailure(message) {
    if (message !== undefined && message !== null && String(message).trim()) return String(message);
    const frame = String(new Error().stack || "")
      .split("\n")
      .slice(1)
      .find((line) => line.includes("at ") && !line.includes("feature-test-harness.mjs"));
    return `(no message) ${String(frame || "").trim()}`;
  }

  function fail(message) {
    assertions += 1;
    failures.push(describeFailure(message));
    console.error(`NO  ${feature}: ${describeFailure(message)}`);
  }

  function assert(condition, message) {
    if (condition) ok(message);
    else fail(message);
  }

  function assertFile(path, message = `${path} exists`) {
    assert(exists(path), message);
  }

  function assertIncludes(source, needle, message) {
    assert(String(source).includes(needle), message);
  }

  function assertNotIncludes(source, needle, message) {
    assert(!String(source).includes(needle), message);
  }

  function assertMatches(source, pattern, message) {
    assert(pattern.test(String(source)), message);
  }

  function assertNotMatches(source, pattern, message) {
    assert(!pattern.test(String(source)), message);
  }

  function finish() {
    finished = true;
    if (failures.length) {
      console.error(`\n${feature} feature test failed: ${failures.length} issue(s).`);
      process.exit(1);
    }
    console.log(`\n${feature} feature test passed.`);
  }

  return {
    assert,
    assertFile,
    assertIncludes,
    assertNotIncludes,
    assertMatches,
    assertNotMatches,
    fail,
    finish,
    ok,
  };
}

export function readAppSurface(paths = []) {
  const defaultPaths = [
    "index.html",
    "app.js",
    "app/core/config.js",
    "app/core/desktop-runtime.js",
    "app/core/persistence-status.js",
    "app/core/window-manager.js",
    "app/core/wireup.js",
    "app/features/project-disk.js",
    "app/features/file-disk.js",
    "app/features/reader.js",
    "app/features/teachtext-accessories.js",
    ...teachTextWindowPaths,
    "app/features/documents-chat.js",
    "app/features/writing-flow.js",
    "tooling/runtime-manifest.mjs",
  ];
  // A missing path used to drop out of the surface silently. Twelve contracts
  // assert what this surface must NOT contain, and every one of those
  // assertions becomes vacuously true for whatever a rename removed: the
  // contract still passes, over a surface that no longer holds the file it
  // was written about. Say it instead.
  const requested = [...new Set([...defaultPaths, ...paths])];
  const missing = requested.filter((path) => !exists(path));
  if (missing.length) {
    throw new Error(
      `readAppSurface cannot read ${missing.join(", ")}. `
      + "A surface with a hole passes every assertNotIncludes written about it. "
      + "Update the path list in tests/helpers/feature-test-harness.mjs, or pass the file's new name.",
    );
  }
  return requested
    .map((path) => `\n// ===== ${path} =====\n${read(path)}`)
    .join("\n");
}
