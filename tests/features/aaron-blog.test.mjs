// Aaron Lau — the blog reader is an extracted app (Tidal Letters) with a
// same-origin content door. These contracts keep it from drifting back into an
// eager bundle, a framed website, or a second project-database schema.
//
// Since 1.1.0 the desk pins a minified TypeScript + Preact build. The reader's
// own behaviour (reveal and cite, the pack cache under pack:*, intents, SideAsk,
// menus, the standalone demo door, sanitizing, both string tables, offline) is
// held by the app's tests: surfine/tidal-letters tests/unit/desk-aaron-blog.test.ts
// (carried assertion for assertion from this file), reader.test.ts,
// strings.test.ts and tests/e2e/reader.spec.mjs. This file keeps the desk's side.

import { createRequire } from "node:module";

import { admissionRows, createFeatureTest, read, readAppBuild, windowRegistryRecords } from "../helpers/feature-test-harness.mjs";
import { lazyRuntimePaths } from "../../tooling/runtime-manifest.mjs";
import { lazyStyleBundles } from "../../tooling/style-manifest.mjs";

const require = createRequire(import.meta.url);
const test = createFeatureTest("aaron-blog");
const TREE = "apps/desktop/apps/tidal-letters";
const source = readAppBuild("tidal-letters", "js");
const manifest = JSON.parse(read(`${TREE}/app.manifest.json`));
const config = read("app/core/config.js");
const html = read("index.html");
const admissions = read("app/core/app-admissions.js");
const windowRegistry = read("app/core/window-registry.js");
const { packPathname } = require("../../apps/server/server/routes/aaron-blog.js");

// ---- Extracted, and not in the boot payload ---------------------------------
const readerWindow = manifest.windows.find((entry) => entry.window === "aaronBlog");
const lock = JSON.parse(read("apps/desktop/apps.lock.json")).apps.find((entry) => entry.id === "tidal-letters");
test.assert(!lazyRuntimePaths.some((path) => path.includes("aaron-blog.js")) && !lazyStyleBundles.some((bundle) => bundle.id === "aaron-blog"),
  "no desk module or lazy stylesheet carries the reader any more");
test.assertNotIncludes(config, "AISystem6AaronBlogLoaded", "the desk has no loader for it: the extracted-app host opens the frame");
test.assert(readerWindow?.app === "aaronBlog" && readerWindow.entry === "reader/index.html", "the manifest declares the window and the page that draws it");
test.assert(["state", "snapshot", "windows", "intents"].every((capability) => readerWindow?.capabilities.includes(capability))
  && !readerWindow.capabilities.some((capability) => ["files", "receipts", "model", "access"].includes(capability)),
  "it asks for its state, its picture, windows and intents, and nothing that reaches project files, a model or a receipt");
test.assert(lock?.protocol === manifest.protocol && manifest.id === "tidal-letters", "the tree is pinned in apps.lock.json under the group's id");
test.assert(admissionRows().aaronBlog?.extracted === "tidal-letters", "the admission row names the extracted group");
test.assert(admissionRows().aaronBlog?.command === "open-aaron-blog", "the opener is declared in the admission row");
test.assert(admissionRows().aaronBlog?.appIcon === "manuscript", "the Applications row and Dock share a real icon id");
test.assert(!!windowRegistryRecords().aaronBlog, "the window is derived from the admission row");
test.assertNotIncludes(windowRegistry, "aaronBlog:", "the window is not hand-written in the registry a second time");
for (const page of ["reader/index.html"]) {
  const pageSource = read(`${TREE}/${page}`);
  test.assert(/href="\.\.\/assets\/reader-[\w-]+\.css"/.test(pageSource) && /src="\.\.\/assets\/reader-[\w-]+\.js"/.test(pageSource), "the reader page loads its own stylesheet and script");
}

test.assertIncludes(html, 'data-open="aaronBlog"', "a desktop icon opens the app");
test.assertIncludes(html, 'data-system-icon="manuscript"', "the desktop icon uses the declared icon");
test.assert(
  html.indexOf('id="desktop-tide-letters"') > -1
    && html.indexOf('id="desktop-tide-letters"') < html.indexOf('data-open="disk"'),
  "潮汐信笺 leads the first row of a desk that already had it"
);
test.assertIncludes(html, 'id="desktop-tide-letters" type="button" data-open="aaronBlog" data-desk-seed="full"', "a new desk starts without it (the icon is seeded only for desks that existed)");
test.assertNotIncludes(html, '<span data-i18n="lightroom_title">', "Text Lightroom has left the desktop");
test.assertIncludes(admissions, 'appAction: "open-lightroom"', "Text Lightroom is still reachable from Applications (Create)");
test.assertIncludes(admissions, 'multiFinder: "潮汐信笺"', "the application switcher carries the chosen name");

// ---- Facts of the app itself, as pinned -------------------------------------
test.assert(!/\bindexedDB\b/.test(source), "the reader opens no database of its own: its cache is the bridge's state");
test.assert(!/<iframe\b/i.test(source) && !/`iframe`/.test(source), "the app does not frame the website");

// ---- Menus are data: the manifest rows and the reader's answers agree ---------
const manifestActions = new Set();
const collect = (items = []) => items.forEach((item) => { if (item.action) manifestActions.add(item.action); if (item.items) collect(item.items); });
readerWindow.menus.forEach((menu) => collect(menu.items));
const readerCommands = [...source.matchAll(/[`"](blog-[a-z-]+)[`"]/g)].map((match) => match[1]);
test.assert(
  ["blog-sync", "blog-search", "blog-back", "blog-section-best", "blog-section-threads"].every((action) => manifestActions.has(action)),
  "the app contributes its menu set through the manifest"
);
test.assert(
  [...manifestActions].filter((action) => action.startsWith("blog-")).every((action) => readerCommands.includes(action)),
  "every blog verb the manifest names is one the reader answers"
);
test.assertIncludes(read("app/core/actions.js"), 'action: "blog-search"', "⌘F is scoped to the app");

test.assert(packPathname("/api/aaron-blog/manifest") === "manifest.json", "manifest path");
test.assert(packPathname("/api/aaron-blog/chunk/2026") === "posts/2026.json", "year chunk path");
test.assert(packPathname("/api/aaron-blog/chunk/not-a-year") === null, "non-year chunks are refused");
test.assert(packPathname("/api/aaron-blog/../../etc/passwd") === null, "the proxy is not an open URL door");


test.assert(readerWindow.menus.at(-1)?.hostMenu === "window" && readerWindow.menus.map((menu) => menu.id).join() === "file,edit,view,window",
  "the reader's menu bar ends with the desk's Window menu, as its desk menu set did (file, edit, view, window)");

// ---- Standalone: the invented demo ------------------------------------------
//
// The public repository ships a demo/ folder written by
// tooling/apps/tidal-letters-demo.mjs; the app's tests read it with no desk and
// prove a desk never asks for it. The desk holds the generator.
{
  const { buildDemo } = await import("../../tooling/apps/tidal-letters-demo.mjs");
  const { files } = buildDemo();
  const again = buildDemo();
  test.assert(files.size === again.files.size && [...files].every(([name, text]) => again.files.get(name) === text),
    "the demo folder is byte-identical when generated twice: fixed dates do not drift");
}

test.finish();
