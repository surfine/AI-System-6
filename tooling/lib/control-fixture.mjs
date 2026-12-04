// Source-only browser fixture: production CSS, theme registry and select runtime,
// without booting apps, generating assets, opening a port or making network calls.
import { readFile } from "node:fs/promises";
import { readSource } from "./desk-source.mjs";
import { resolve, sep } from "node:path";
import { parse } from "acorn";
import { allStylePaths, styleLayerOrder } from "../style-manifest.mjs";
import { desktopRoot, repositoryRoot } from "./paths.mjs";

export const controlFixtureUrl = "http://controls.test/";

// The fixture page loads one classic script, so a desk module's text keeps its
// declarations and top-level statements without the import and export syntax;
// the exposeDeskGlobals hand-off to the module graph has nothing to publish to.
function moduleAsScript(source) {
  const kept = [];
  for (const outer of parse(source, { ecmaVersion: "latest", sourceType: "module" }).body) {
    if (outer.type === "ImportDeclaration" || (outer.type === "ExportNamedDeclaration" && !outer.declaration)) continue;
    const node = outer.type === "ExportNamedDeclaration" ? outer.declaration : outer;
    if (node.type === "ExpressionStatement" && node.expression.type === "CallExpression" && node.expression.callee.name === "exposeDeskGlobals") continue;
    kept.push(source.slice(node.start, node.end));
  }
  return kept.join("\n");
}

export async function installControlFixture(context) {
  const readDesktop = async (path) => readSource(resolve(desktopRoot, path), "utf8");
  const app = await readDesktop("app.js");
  const functionNames = new Set([
    "closeSystemSelectMenus", "systemSelectOptionText", "systemSelectAccessibleName",
    "refreshSystemSelectControl", "renderSystemSelectMenu", "systemSelectEnabledOptions",
    "focusSystemSelectOption", "openSystemSelect", "handleSystemSelectTypeahead",
    "initSystemSelectControls", "refreshSystemSelectControls",
  ]);
  const variableNames = new Set(["systemSelectControlSequence", "systemSelectTypeaheadState"]);
  const parts = [];
  for (const outer of parse(app, { ecmaVersion: "latest", sourceType: "module" }).body) {
    const node = outer.type === "ExportNamedDeclaration" && outer.declaration ? outer.declaration : outer;
    if (node.type === "FunctionDeclaration" && functionNames.delete(node.id.name)) parts.push(app.slice(node.start, node.end));
    if (node.type === "VariableDeclaration") for (const declaration of node.declarations) {
      if (variableNames.delete(declaration.id.name)) parts.push(`${node.kind} ${app.slice(declaration.start, declaration.end)};`);
    }
  }
  if (functionNames.size || variableNames.size) throw new Error("Select runtime moved; update the source fixture extraction instead of mocking its behavior");
  const scripts = [await readDesktop("app/core/theme-registry.js"), moduleAsScript(await readDesktop("app/core/input-guard.js")), ...parts].join("\n");
  const css = `@layer ${styleLayerOrder.join(",")};\n` + (await Promise.all(allStylePaths.map(readDesktop))).join("\n");
  const html = '<!doctype html><html lang="zh-Hans"><head><link rel="stylesheet" href="/fixture.css"></head><body><script src="/fixture.js"></script></body></html>';
  const types = { svg: "image/svg+xml", png: "image/png", woff: "font/woff", woff2: "font/woff2", ttf: "font/ttf" };
  await context.route("**/*", async (route) => {
    const url = new URL(route.request().url());
    if (url.origin !== new URL(controlFixtureUrl).origin) return route.abort();
    if (url.pathname === "/") return route.fulfill({ contentType: "text/html", body: html });
    if (url.pathname === "/fixture.css") return route.fulfill({ contentType: "text/css", body: css });
    if (url.pathname === "/fixture.js") return route.fulfill({ contentType: "text/javascript", body: scripts });
    // An appearance's own lazy sheet (styles.<bundle>.css): its rules are
    // already in /fixture.css, which concatenates every source, so the
    // registry's request only has to succeed for the appearance to apply.
    if (/^\/styles\.[a-z0-9-]+\.css$/.test(url.pathname)) return route.fulfill({ contentType: "text/css", body: "" });
    const referenceRequest = url.pathname.startsWith("/system.css-reference/");
    const prefix = referenceRequest ? "system.css-reference" : "assets";
    // The public URL kept its name when the tree moved under vendor/.
    const base = referenceRequest
      ? resolve(repositoryRoot, "vendor", "system.css-reference")
      : resolve(desktopRoot, prefix);
    const path = resolve(base, decodeURIComponent(url.pathname).slice(prefix.length + 2));
    if (!url.pathname.startsWith(`/${prefix}/`) || !path.startsWith(base + sep)) return route.abort();
    try {
      return await route.fulfill({ contentType: types[path.split(".").at(-1)] || "application/octet-stream", body: await readFile(path) });
    } catch { return route.fulfill({ status: 404, body: "Missing fixture asset" }); }
  });
}
