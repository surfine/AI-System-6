// 文思泉涌 P7 · the public boundary (D8).
//
// Two independent proofs. The router, booted under the public profile, must not
// resolve a single /api/wensi-quanyong path — the desktop's site folders, the
// fixed command table and the Micropub token are not public material. The
// client's demo library, in public mode, must refuse every write by name while
// its articles stay readable; the local offline demo (server down) stays
// editable, because it is not the public page.

import { createRequire } from "node:module";
import { installTrBridge } from "../helpers/i18n-bridge.mjs";
import vm from "node:vm";

import { createFeatureTest, read } from "../helpers/feature-test-harness.mjs";

const require = createRequire(import.meta.url);
const test = createFeatureTest("wensi-c8-public");
import { FakeElement, FakeText, buildShell } from "../helpers/wensi-fake-dom.mjs";

// ---- The server: the whole group is absent from the public route table. ----

const routerPath = require.resolve("../../apps/server/server/router.js");
const profilePath = require.resolve("../../apps/server/server/runtime-profile.js");

function resolveFor(profile, method, url) {
  process.env.AI_SYSTEM6_DEPLOYMENT_PROFILE = profile;
  delete require.cache[routerPath];
  delete require.cache[profilePath];
  const router = require(routerPath);
  return router.resolveRoute({ method, url, headers: { host: "localhost" } });
}

try {
  const publicPaths = [
    ["GET", "/api/wensi-quanyong/sites"],
    ["GET", "/api/wensi-quanyong/sites/templates"],
    ["GET", "/api/wensi-quanyong/sites/probe/article?type=posts&path=x.md"],
    ["PUT", "/api/wensi-quanyong/sites/probe/article"],
    ["POST", "/api/wensi-quanyong/sites"],
    ["POST", "/api/wensi-quanyong/sites/probe/publish"],
    ["POST", "/api/wensi-quanyong/sites/probe/micropub/token"],
    ["DELETE", "/api/wensi-quanyong/sites/probe/micropub/token"],
    ["POST", "/api/wensi-quanyong/sites/probe/micropub/media"],
  ];
  for (const [method, url] of publicPaths) {
    test.assert(resolveFor("public", method, url) === null,
      `the public profile does not resolve ${method} ${url}`);
  }
  const capabilities = resolveFor("public", "GET", "/api/capabilities");
  test.assert(typeof capabilities === "function",
    "the public profile still answers /api/capabilities (the flag the client reads)");

  const localSites = resolveFor("local", "GET", "/api/wensi-quanyong/sites");
  const localCreate = resolveFor("local", "POST", "/api/wensi-quanyong/sites");
  test.assert(typeof localSites === "function" && typeof localCreate === "function",
    "the local profile still resolves the group (the desktop's own door)");
} finally {
  delete process.env.AI_SYSTEM6_DEPLOYMENT_PROFILE;
  delete require.cache[routerPath];
  delete require.cache[profilePath];
}

// ---- The client helpers, in a bare VM (no DOM needed for these). ----

// The shipped bundle, run the way the page loads it: the islands runtime
// (Preact), the window's bundle, then its installer. The desk's command
// registry is a recorder, so the menu rows' availability can be asked of the
// commands the module really registered; the capabilities loader answers
// "public" the way the public page's does.
const registered = new Map();
const shell = buildShell();
let menuStateUpdates = 0;
const context = vm.createContext({
  document: {
    documentElement: { lang: "zh", dataset: {} },
    createElement: (tagName) => new FakeElement(tagName),
    createElementNS: (namespace, tagName) => new FakeElement(tagName, namespace),
    createTextNode: (data) => new FakeText(data),
    addEventListener: () => {},
    querySelectorAll: () => [],
    querySelector: (selector) => (shell.win.matches(selector) ? shell.win : shell.win.querySelector(selector)),
  },
  console,
  setTimeout,
  clearTimeout,
  fetch: () => Promise.reject(new Error("the public page must not fetch the wensi API")),
  // The desk's own menu-state refresh, a free global the window calls.
  updateMenuState: () => { menuStateUpdates += 1; },
});
context.window = context;
context.addEventListener = () => {};
context.AISystem6PublicAccess = { loadCapabilities: async () => ({ deployment_profile: "public" }) };
context.AISystem6Runtime = {
  registerCommand: (action, definition) => registered.set(action, definition),
  registerApplication: () => {},
};
installTrBridge(context);
for (const file of ["app/islands/desk-runtime.js", "app/islands/desk-wensi-quanyong.js"]) {
  vm.runInContext(read(`apps/desktop/${file}`), context, { filename: file, timeout: 5000 });
}
context.window.AISystem6DeskApps.installWensiQuanyongModule();
const api = context.window.AISystem6WensiQuanyong;

test.assert(api.isPublicCapabilities({ deployment_profile: "public" }, undefined) === true,
  "capabilities say public");
test.assert(api.isPublicCapabilities({ deployment_profile: "local" }, "public") === false,
  "an explicit local profile wins over a stale DOM flag");
test.assert(api.isPublicCapabilities({ public_deployment: true }, undefined) === true,
  "the older public_deployment field is honored");
test.assert(api.isPublicCapabilities(null, "public") === true,
  "without capabilities the DOM flag still decides");
test.assert(api.isPublicCapabilities(null, "local") === false,
  "a local/static page is not public");

const publicResolved = api.resolveSites({ sites: [{ id: "real", contentTypes: { posts: {} } }] }, { publicDeployment: true });
test.assert(publicResolved.demoMode === true && publicResolved.readOnly === true
  && publicResolved.sites.length === 1 && publicResolved.sites[0].id === "demo",
  "public mode ignores any remote list and uses the read-only demo site");

const offlineResolved = api.resolveSites(null);
test.assert(offlineResolved.demoMode === true && offlineResolved.readOnly === undefined,
  "the local offline demo is demo mode but not read-only");

// ---- The demo store: public refuses every write, reads stay. ----

const publicStore = api.createDemoStore({ readOnly: true });
const publicRows = publicStore.listArticles("daily");
test.assert(publicRows.length === 2, "the public demo still lists its sample articles");
const publicRead = publicStore.loadArticle({ type: "daily", path: publicRows[0].path });
test.assert(publicRead?.body && publicRead?.frontMatter?.title,
  "a public demo article still opens with its body and fields");
const publicSave = publicStore.saveArticle({
  type: "daily",
  path: publicRows[0].path,
  frontMatter: { ...publicRead.frontMatter, title: "改过的标题" },
  body: "改过的正文。",
});
test.assert(publicSave.ok === false && publicSave.code === "public_read_only",
  "saving in public mode is refused by name");
test.assert(publicStore.loadArticle({ type: "daily", path: publicRows[0].path }).frontMatter.title !== "改过的标题",
  "the refused save left the demo article untouched");
const publicCreate = publicStore.saveArticle({
  type: "daily",
  path: "",
  frontMatter: { title: "新稿", date: "2026-11-09", slug: "new" },
  body: "新正文。",
});
test.assert(publicCreate.ok === false && publicCreate.code === "public_read_only",
  "creating a demo draft in public mode is refused too");

// The menu row itself: the desk hides a row whose command reports unavailable,
// so public mode must make 添加站点 report false. The flag is set after boot,
// which is why the command reads state.readOnly rather than a load-time constant.
const addSite = registered.get("wensi-add-site");
test.assert(typeof addSite?.isAvailable === "function" && registered.get("wensi-save")?.isAvailable() === true,
  "the module registers the add-site command, and an ordinary row is available");
test.assert(addSite.isAvailable() === true, "before the public flag arrives the add-site row is still offered");
const updatesBefore = menuStateUpdates;
context.window.AISystem6WensiQuanyong.attach();
await context.window.AISystem6WensiQuanyong.open();
test.assert(context.window.AISystem6WensiQuanyong.state().readOnly === true, "the public capabilities put the window in read-only mode");
test.assert(addSite.isAvailable() === false,
  "the add-site menu command is unavailable when the library is read-only");
test.assert(registered.get("wensi-save").isAvailable() === true, "only the add-site row goes; the others stay available");
test.assert(menuStateUpdates > updatesBefore,
  "the bar is re-evaluated once the public flag arrives (the row disappears, not greys late)");

const localStore = api.createDemoStore();
const localSave = localStore.saveArticle({
  type: "daily",
  path: publicRows[0].path,
  frontMatter: { ...publicRead.frontMatter, title: "本地改过的标题" },
  body: "本地改过的正文。",
});
test.assert(localSave.ok === true, "the local offline demo still saves in memory");
test.assert(localStore.loadArticle({ type: "daily", path: publicRows[0].path }).frontMatter.title === "本地改过的标题",
  "the local save is visible (memory only, as before)");

test.finish();
