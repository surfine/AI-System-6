// One desk module, alone, in a vm world (a contract's own page, with the globals
// it chooses). The module's TypeScript is stripped by esbuild and parsed; its
// imports of other desk modules are not followed (the world supplies those
// names as globals, the way the page's one scope once did); an `export` and
// every top-level name of the file is published on the world's global object
// as a live view, so a contract can call a private function or read private
// state (`let`) of the real file. A file wrapped in `(() => { ... })();` (the
// seam modules keep their names private that way) is read without the wrapper.
// Nothing here edits a desk file; it reads the same text the page builds.
import { readFileSync } from "node:fs";
import { dirname, join, resolve as resolvePath } from "node:path";
import { fileURLToPath } from "node:url";
import { runInContext } from "node:vm";
import { parse } from "acorn";
import { build, transformSync } from "esbuild";

const desktopDir = join(dirname(fileURLToPath(import.meta.url)), "..", "..", "apps", "desktop");
const sourceFor = (relPath) => {
  const base = relPath.replace(/\.js$/, "");
  for (const ext of [".ts", ".tsx"]) {
    try { return { file: join(desktopDir, base + ext), text: readFileSync(join(desktopDir, base + ext), "utf8"), ext }; } catch {}
  }
  return { file: join(desktopDir, relPath), text: readFileSync(join(desktopDir, relPath), "utf8"), ext: ".js" };
};

function patternNames(node, into) {
  if (!node) return;
  if (node.type === "Identifier") into.push(node.name);
  else if (node.type === "ObjectPattern") node.properties.forEach((p) => patternNames(p.value || p.argument, into));
  else if (node.type === "ArrayPattern") node.elements.forEach((e) => patternNames(e, into));
  else if (node.type === "AssignmentPattern") patternNames(node.left, into);
  else if (node.type === "RestElement") patternNames(node.argument, into);
}

/** The JS (types stripped, imports and exports resolved to globals) and the names it declares. */
export function deskModuleProgram(relPath) {
  const { file, text, ext } = sourceFor(relPath);
  const js = ext === ".js" ? text : transformSync(text, { loader: ext.slice(1), format: "esm", target: "es2022", sourcefile: file, jsx: "automatic", jsxImportSource: "preact" }).code;
  const ast = parse(js, { ecmaVersion: "latest", sourceType: "module" });
  const edits = []; // [start, end, replacement]
  const names = [];
  let bodyStart = 0;
  let bodyEnd = js.length;
  const visitTop = (statements, offsetEdits) => {
    for (const node of statements) {
      if (node.type === "ImportDeclaration") {
        const lines = [];
        for (const spec of node.specifiers) {
          if (spec.type === "ImportNamespaceSpecifier") lines.push(`const ${spec.local.name} = globalThis;`);
          else if (spec.type === "ImportSpecifier" && spec.local.name !== spec.imported.name) {
            lines.push(`const ${spec.local.name} = (...args) => globalThis.${spec.imported.name}(...args);`);
          }
        }
        offsetEdits.push([node.start, node.end, lines.join(" ")]);
      } else if (node.type === "ExportNamedDeclaration") {
        if (node.declaration) {
          offsetEdits.push([node.start, node.declaration.start, ""]);
          collect(node.declaration);
        } else if (node.source) {
          offsetEdits.push([node.start, node.end, ""]);
        } else {
          for (const spec of node.specifiers) names.push(spec.exported.name === spec.local.name ? spec.local.name : `${spec.exported.name}=${spec.local.name}`);
          offsetEdits.push([node.start, node.end, ""]);
        }
      } else if (node.type === "ExportDefaultDeclaration" || node.type === "ExportAllDeclaration") {
        offsetEdits.push([node.start, node.end, ""]);
      } else {
        collect(node);
      }
    }
  };
  const collect = (node) => {
    if (node.type === "FunctionDeclaration" || node.type === "ClassDeclaration") names.push(node.id.name);
    else if (node.type === "VariableDeclaration") node.declarations.forEach((d) => patternNames(d.id, names));
  };
  const top = ast.body;
  const iife = top.find((node) => node.type === "ExpressionStatement"
    && node.expression.type === "CallExpression" && node.expression.arguments.length === 0
    && (node.expression.callee.type === "ArrowFunctionExpression" || node.expression.callee.type === "FunctionExpression")
    && node.expression.callee.body.type === "BlockStatement");
  const outside = iife ? top.filter((node) => node !== iife) : top;
  visitTop(outside, edits);
  let inner = "";
  if (iife) {
    const block = iife.expression.callee.body;
    const innerEdits = [];
    visitTop(block.body, innerEdits);
    edits.push([iife.start, iife.end, ""]);
    const innerText = (() => {
      let out = "";
      let cursor = block.start + 1;
      for (const [s, e, r] of innerEdits.sort((a, b) => a[0] - b[0])) { out += js.slice(cursor, s) + r; cursor = e; }
      return out + js.slice(cursor, block.end - 1);
    })();
    inner = `\n${innerText}\n`;
  }
  let out = "";
  let cursor = 0;
  for (const [s, e, r] of edits.sort((a, b) => a[0] - b[0])) { out += js.slice(cursor, s) + r; cursor = e; }
  out += js.slice(cursor) + inner;
  return { code: out, names: [...new Set(names)], file };
}

/** Run the module in `context`; its names become live globals of the context. */
export function loadDeskModuleAlone(context, relPath, { expose = true } = {}) {
  const { code, names, file } = deskModuleProgram(relPath);
  const getters = names.map((entry) => {
    const [outer, inner] = entry.includes("=") ? entry.split("=") : [entry, entry];
    return `${JSON.stringify(outer)}: () => { try { return ${inner}; } catch { return undefined; } }`;
  });
  const wrapped = `(() => {\n${code}\n;return { ${getters.join(", ")} };\n})()`;
  const views = runInContext(wrapped, context, { filename: file });
  if (!expose) return views;
  const global = runInContext("globalThis", context);
  for (const [name, get] of Object.entries(views)) {
    Object.defineProperty(global, name, {
      configurable: true,
      enumerable: true,
      get,
      set(value) { Object.defineProperty(global, name, { value, writable: true, configurable: true, enumerable: true }); },
    });
  }
  return views;
}

const importDeclaration = /^import\s+(?!type\b)([\s\S]*?)\s+from\s+["'][^"']+["'];?[ \t]*$/gm;
const sideEffectImport = /^import\s+["'][^"']+["'];?[ \t]*$/gm;
function importToGlobals(clause) {
  const lines = [];
  const namespace = clause.match(/\*\s+as\s+([\w$]+)/);
  if (namespace) lines.push(`const ${namespace[1]} = globalThis;`);
  const named = clause.match(/\{([\s\S]*)\}/);
  if (named) {
    for (const part of named[1].split(",").map((item) => item.trim()).filter(Boolean)) {
      if (/^type\s/.test(part)) continue;
      const [name, alias] = part.split(/\s+as\s+/);
      if (alias) lines.push(`const ${alias} = (...args) => globalThis.${name}(...args);`);
    }
  }
  return lines.join(" ");
}

/**
 * The window bundle the page loads for an app (app/windows/apps/<app>.js), in a
 * vm world: the app's own window folders (`windowFolders`, under
 * app/windows/windows/) come along as the real files; every other desk import
 * (another window's renderer, a core module) is a global the world supplies, so
 * the world holds exactly the code under test. Package imports (Preact and its
 * signals) are supplied from the packages. A desk name the world does not
 * define yet and the bundle needs while it loads is given an inert function
 * and the load goes again.
 */
export async function loadWindowBundle(context, path, windowFolders) {
  const windowsDir = join(desktopDir, "app", "windows");
  const keepDirs = [join(windowsDir, "apps") + "/", ...windowFolders.map((folder) => join(windowsDir, "windows", folder) + "/")];
  const entry = sourceFor(path).file;
  const result = await build({
    entryPoints: [entry],
    bundle: true,
    write: false,
    format: "iife",
    globalName: "__deskModule",
    platform: "browser",
    target: "es2022",
    jsx: "automatic",
    jsxImportSource: "preact",
    logLevel: "silent",
    plugins: [{
      name: "desk-imports-are-globals",
      setup(b) {
        b.onLoad({ filter: /\.tsx?$/ }, (args) => {
          const keep = (specifier) => {
            // Preact and its signals are bundled in, so they draw into this world's document.
            if (/^(?:@preact\/|preact)/.test(specifier)) return true;
            if (!specifier.startsWith(".")) return false;
            const target = resolvePath(dirname(args.path), specifier);
            return (dirname(target) === windowsDir && /^(?:slot|composition)\.ts$/.test(target.slice(windowsDir.length + 1))) || keepDirs.some((dir) => `${target}/`.startsWith(dir) || target.startsWith(dir));
          };
          const source = readFileSync(args.path, "utf8")
            .replace(importDeclaration, (all, clause) => (keep(all.match(/from\s+["']([^"']+)["']/)[1]) ? all : importToGlobals(clause)))
            .replace(sideEffectImport, (all) => (keep(all.match(/["']([^"']+)["']/)[1]) ? all : ""));
          return { contents: source, loader: args.path.endsWith(".tsx") ? "tsx" : "ts" };
        });
      },
    }],
  });
  const code = `${result.outputFiles[0].text}\nObject.assign(globalThis, __deskModule);`;
  for (let attempt = 0; attempt < 300; attempt += 1) {
    try {
      runInContext(code, context, { filename: path });
      return;
    } catch (error) {
      const missing = /^([\w$]+) is not defined$/.exec(String(error?.message))?.[1];
      if (!missing || attempt === 299) throw error;
      context[missing] = () => undefined;
    }
  }
}
