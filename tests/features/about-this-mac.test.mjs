// About This Mac (关于本机, 2026-10-31): the Apple menu's first row, the
// agent-era facts window the 2026-10-30 board gives the desk. Its facts are
// the board's sections — what this desk is running, the model and its local/
// cloud word, the agent engine and its sandbox, Project Hard Disk's storage,
// and the per-boot token's state — every one of them read only, the token a
// fact about itself and never a value, and the whole window riding no boot
// byte beyond one admission row.
import { createAppBootVm } from "../helpers/app-boot-vm.mjs";
import { createFeatureTest, read } from "../helpers/feature-test-harness.mjs";

const test = createFeatureTest("about-this-mac");
const about = read("app/features/about-this-mac.js");
const html = read("index.html");
const registry = read("app/core/window-registry.js");
const admissions = read("app/core/app-admissions.js");
const config = read("app/core/config.js");
const actions = read("app/core/actions.js");
const runtimeManifest = read("tooling/runtime-manifest.mjs");
const styleManifest = read("tooling/style-manifest.mjs");
const sheet = read("styles/99-about-this-mac.css");
const translationsEn = read("app/data/translations-en.js");
const translationsZh = read("app/data/translations-zh.js");
const agentRoutes = read("apps/server/server/routes/agent.js");
const router = read("apps/server/server/router.js");

// --- Lazy, ordinary window ---------------------------------------------------

test.assertNotIncludes(html, 'data-window="aboutThisMac"', "About This Mac's markup rides no boot HTML");
test.assertMatches(
  registry,
  /aboutThisMac: \{\s*\n\s*builtByModule: true,[\s\S]*?onOpen: \(\) => window\.AISystem6AboutThisMac\?\.render\?\.\(\),[\s\S]*?lazy: \{ ensure: \(\) => (?:window\.AISystem6LazyLoader\.)?ensureAboutThisMacModule\(\) \}/,
  "the registry builds About This Mac on demand and repaints it on open",
);
test.assertIncludes(config, 'createLazyModuleLoader("AISystem6AboutThisMacLoaded", ["app/islands/desk-islands.js", "app/core/application-shell.js", "app/features/about-this-mac.js"], false, ["styles.about-this-mac.css"])', "the loader brings the window and its sheet together");
test.assertMatches(runtimeManifest, /"app\/features\/about-this-mac\.js"/, "the module is a declared lazy runtime file");
test.assertMatches(styleManifest, /id: "about-this-mac"/, "the sheet is a declared lazy style bundle");
test.assertNotIncludes(read("tooling/style-manifest.mjs").match(/styleRuntimePaths = \[[\s\S]*?\]/)?.[0] || "", "styles/99-about-this-mac.css", "the sheet is out of the boot style bundle");
test.assertMatches(admissions, /aboutThisMac: \{ app: "system", load: (?:window\.AISystem6LazyLoader\.)?ensureAboutThisMacModule, repaint: "renderAboutThisMacLanguage" \}/, "the admission table owns the window and its language repaint");
test.assertIncludes(actions, '"open-about-this-mac":"aboutThisMac"', "the opener command answers by opening the window");
test.assertIncludes(html, '<button data-action="open-about-this-mac" data-i18n="about_this_mac_menu">About This Mac…</button>', "the Apple menu carries the board's first row");
test.assertIncludes(about, "installAboutThisMacWindow();", "the lazy module installs the window when it loads");

// --- The board's sections, in both voices -------------------------------------

const sections = [
  "about_this_mac_appearance",
  "about_this_mac_model",
  "about_this_mac_engine",
  "about_this_mac_sandbox",
  "about_this_mac_storage",
  "about_this_mac_token",
];
for (const key of sections) {
  test.assertIncludes(translationsEn, `${key}:`, `English copy for ${key}`);
  test.assertIncludes(translationsZh, `${key}:`, `Chinese copy for ${key}`);
}
for (const key of ["about_this_mac_menu", "about_this_mac", "about_this_mac_note"]) {
  test.assertIncludes(translationsEn, `${key}:`, `English copy for ${key}`);
  test.assertIncludes(translationsZh, `${key}:`, `Chinese copy for ${key}`);
}

// --- Read-only facts, no secrets ------------------------------------------------

test.assertNotMatches(
  about,
  /setItem|removeItem|replaceState|indexedDB|openRequest|saveDeskState|createReceipt|localStorage/,
  "the window writes nothing of its own",
);
test.assertMatches(read("app/core/service-providers.js"), /\/api\\\/agent\\\/\(\?:status\|folders\|runs\|tasks/, "the agent.harness provider admits the status route by path");
test.assertMatches(agentRoutes, /engine: \{ installed: engine\.installed, version: engine\.version \}/, "the route reports the engine, not its path");
const statusHandler = agentRoutes.slice(agentRoutes.indexOf("async function handleAgentStatus"), agentRoutes.indexOf("async function handleAgentFoldersChoose"));
test.assertMatches(statusHandler, /guarded\(req, res,/, "the status route answers behind the same per-boot admission as the rest of the engine host");
test.assertNotIncludes(statusHandler, "agentToken", "the status answer carries no token");
test.assertNotMatches(statusHandler, /path:/, "the status answer carries no filesystem location");
test.assertIncludes(router, '["GET /api/agent/status", handleAgentStatus]', "the router serves the status route");

// --- The sheet -------------------------------------------------------------------

test.assertNotMatches(sheet, /z-index|!important|:root/, "the lazy sheet owns no layers, overrides or tokens");
test.assertMatches(sheet, /\.about-this-mac-window \{/, "the sheet dresses its own window only");

// --- The executed half: the real module, loaded and opened like the desk does ----
//
// The desk opens the Apple menu's first row through the registry's lazy ensure
// and openWindow; the facts render from the desk's own runtime state, and this
// harness holds none of it — so every row answers its honest unknown, and the
// one thing that must never be true is a token value on the page.

const boot = createAppBootVm();
await boot.run("windowRegistry.aboutThisMac.lazy.ensure()");
await boot.run("window.AISystem6WindowManager.openWindow('aboutThisMac')");
await boot.waitFor(() => {
  const win = boot.document.querySelector('[data-window="aboutThisMac"]');
  return Boolean(win && !win.classList.contains("is-hidden"));
});
const renderedRows = JSON.parse(boot.run(`
  JSON.stringify({
    rows: [...document.querySelectorAll('[data-window="aboutThisMac"] .about-this-mac-row')].map((row) => ({
      label: row.querySelector(".about-this-mac-label").textContent,
      value: row.querySelector(".about-this-mac-value").textContent,
    })),
    expectedLabels: [
      tr("about_this_mac_appearance"),
      tr("about_this_mac_model"),
      tr("about_this_mac_engine"),
      tr("about_this_mac_sandbox"),
      tr("about_this_mac_storage"),
      tr("about_this_mac_token"),
    ],
  })
`));
const expectedLabels = renderedRows.expectedLabels;
test.assert(
  JSON.stringify(renderedRows.rows.map((row) => row.label)) === JSON.stringify(expectedLabels),
  `the opened window draws the six board sections in order (got: ${renderedRows.rows.map((row) => row.label).join(" | ")})`,
);
const windowText = boot.run(`document.querySelector('[data-window="aboutThisMac"]').textContent`);
test.assertMatches(String(windowText), /the local engine is not reachable from this page/, "without the desk's state the engine row answers unknown instead of inventing a fact");
test.assertNotMatches(String(windowText), /[a-f0-9]{64}/, "no 64-hex token value is anywhere in the rendered window");
const heading = boot.run(`document.querySelector('[data-window="aboutThisMac"] .about-this-mac-heading').textContent`);
test.assertMatches(String(heading), /AI System 6 /, "the heading names the desk and its version");

// --- Read-only facts, no secrets: the executed half ----------------------------------
//
// The status request leaves the window through the desk's service boundary with the per-boot token
// in one header, the token's state is a yes/no on the page, and no token value ever reaches a node.

const HEX = "a1".repeat(32);
const HEX_SESSION = "b2".repeat(32);
const hexLike = /[a-f0-9]{32}/;
const pageText = () => String(boot.run(`document.querySelector('[data-window="aboutThisMac"]').textContent`));
// Every attribute value and text node under the window: a token must not hide in an attribute either.
const everything = () => String(boot.run(`
  (() => {
    const out = [];
    const walk = (node) => {
      for (const [name, value] of Object.entries(node.attributes || {})) out.push(name + "=" + value);
      out.push(node.textContent && !node.children?.length ? node.textContent : "");
      for (const child of node.children || []) walk(child);
    };
    walk(document.querySelector('[data-window="aboutThisMac"]'));
    return out.join("\\n");
  })()
`));
const rowValue = (labelKey) => String(boot.run(`
  (() => {
    const label = tr(${JSON.stringify(labelKey)});
    const row = [...document.querySelectorAll('[data-window="aboutThisMac"] .about-this-mac-row')]
      .find((r) => r.querySelector(".about-this-mac-label").textContent === label);
    return row ? row.querySelector(".about-this-mac-value").textContent : "(no row)";
  })()
`));
const expected = (key, ...args) => String(boot.run(`tr(${JSON.stringify(key)}${args.map((a) => "," + JSON.stringify(a)).join("")})`));
const statusAnswer = { engine: { installed: true, version: "9.9.9" }, sandbox: { seatbelt: true } };
const installService = (answer = statusAnswer) => boot.run(`
  window.__calls = [];
  window.AISystem6Capabilities = {
    ...window.AISystem6Capabilities,
    requestService: async (service, request) => {
      window.__calls.push({ service, request });
      return { ok: true, json: async () => (${JSON.stringify(answer)}) };
    },
  };
`);
const setToken = ({ win = "", session = "", hash = "" } = {}) => boot.run(`
  window.__calls = [];
  window.AISystem6AgentToken = ${win ? JSON.stringify(win) : "undefined"};
  window.sessionStorage = { getItem: () => ${session ? JSON.stringify(session) : "null"}, setItem() {}, removeItem() {} };
  window.location.hash = ${JSON.stringify(hash)};
`);
const reopen = async () => {
  boot.run("window.AISystem6WindowManager.closeWindow('aboutThisMac')");
  await boot.run("window.AISystem6WindowManager.openWindow('aboutThisMac')");
  await boot.settleBoot();
};
// Other windows ask other services (system.version); this window owns agent.harness.
const calls = () => JSON.parse(boot.run(`JSON.stringify(window.__calls.filter((call) => call.service === "agent.harness"))`));

installService();
setToken();
await reopen();
test.assert(calls().length === 0, "with no token the window makes no status request at all");
test.assert(rowValue("about_this_mac_token") === expected("about_this_mac_token_none"), "and the token row says none is held");
test.assert(rowValue("about_this_mac_engine") === expected("about_this_mac_engine_unreachable"), "and the engine row answers unreachable");

setToken({ win: HEX });
await reopen();
test.assert(calls().length === 1, "a page that holds the token asks the status route once per opening");
test.assert(
  JSON.stringify(calls()[0]) === JSON.stringify({ service: "agent.harness", request: { path: "/api/agent/status", init: { headers: { "X-AI-System6-Agent-Token": HEX }, cache: "no-store" } } }),
  "the request crosses the service boundary to agent.harness, with the token as its only header and no caching",
);
test.assert(rowValue("about_this_mac_engine") === expected("about_this_mac_engine_value", "9.9.9"), "the engine row shows what the route answered");
test.assert(rowValue("about_this_mac_sandbox") === expected("about_this_mac_sandbox_seatbelt"), "the sandbox row shows what the route answered");
test.assert(rowValue("about_this_mac_token") === expected("about_this_mac_token_ok"), "the token row says one is held");
test.assert(!everything().includes(HEX) && !hexLike.test(everything()), "and the token value appears nowhere in the window, text or attribute");

setToken({ session: HEX_SESSION });
await reopen();
test.assert(calls().length === 1 && calls()[0].request.init.headers["X-AI-System6-Agent-Token"] === HEX_SESSION, "a token the tab keeps in sessionStorage is sent the same way");
test.assert(!everything().includes(HEX_SESSION), "and is never drawn");

for (const [label, hash, held] of [
  ["a well-formed fragment", `#x=1&ais6-agent-token=${HEX}&y=2`, true],
  ["a fragment with a malformed value", `#ais6-agent-token=${HEX}zz`, false],
  ["a fragment with a short value", "#ais6-agent-token=abcd", false],
]) {
  setToken({ hash });
  await reopen();
  test.assert(
    rowValue("about_this_mac_token") === expected(held ? "about_this_mac_token_ok" : "about_this_mac_token_none"),
    `${label} reads as ${held ? "held" : "not held"}`,
  );
  test.assert(!everything().includes(HEX), `${label}: the fragment's value is never drawn`);
  test.assert(calls().length === 0, `${label}: the fragment alone sends no status request`);
}

setToken({ win: HEX });
boot.run("window.AISystem6Capabilities = { ...window.AISystem6Capabilities, requestService: undefined }");
let threw = false;
try { await reopen(); } catch { threw = true; }
test.assert(!threw && rowValue("about_this_mac_engine") === expected("about_this_mac_engine_unreachable"), "a page without the service boundary answers unknown instead of throwing");

installService();
setToken({ win: HEX });
await reopen();
await reopen();
test.assert(calls().length === 2, "each opening asks the route once");
boot.run("window.AISystem6AboutThisMac.render(); window.renderAboutThisMacLanguage()");
await boot.settleBoot();
test.assert(calls().length === 2, "a repaint or language switch asks nothing");

test.finish();
