// 明文 / Plaintext is a summoned visual novel and the first extracted app
// (internal/plans/APP-EXTRACTION-PLAN-2026-11-11.md, phase 1A). The novel is a
// pinned tree under /apps/plaintext/; its admission row names the group, and
// the generic extracted-app host builds the window from the tree's manifest.
//
// This contract boots the real eager bundle, opens the window through the
// desk's own on-demand path, and then plays the app's half of the bridge by
// hand on a real MessagePort: it says hello, pushes menu state, answers menu
// commands and the dispose request. Every assertion is read back from the
// running desk — the window, the status line, the command registry, the
// admission table, the lifecycle — or from what reached the app's port. No
// assertion reads source as text.

import { readFileSync } from "node:fs";
import { readSource } from "../helpers/desk-source.mjs";
import { join } from "node:path";
import { createFeatureTest, root } from "../helpers/feature-test-harness.mjs";
import { createAppBoot } from "../helpers/app-boot.mjs";
import { appModulePaths, lazyRuntimePaths } from "../../tooling/runtime-manifest.mjs";
import { scanAppTree } from "../../tooling/apps/boundary-census.mjs";

const test = createFeatureTest("mingwen");
const appRoot = join(root, "apps", "desktop", "apps", "plaintext");
const manifest = JSON.parse(readSource(join(appRoot, "app.manifest.json"), "utf8"));
const lock = JSON.parse(readSource(join(root, "apps", "desktop", "apps.lock.json"), "utf8"));

const vmw = await createAppBoot();
const ctx = vmw.context;
const run = (code) => vmw.run(code);
await vmw.settleBoot();

// The desk serves the vendored tree; here the manifest comes from disk. Real
// MessagePorts carry the bridge.
const fetched = [];
ctx.fetch = async (url) => {
  fetched.push(String(url));
  const path = String(url).split("?")[0].replace(/^\//, "");
  const match = /^apps\/plaintext\/(.+)$/.exec(path);
  if (!match) return { ok: false, status: 404, json: async () => ({}) };
  const body = readSource(join(appRoot, match[1]), "utf8");
  return { ok: true, status: 200, json: async () => JSON.parse(body) };
};
ctx.MessageChannel = MessageChannel;
if (typeof ctx.addEventListener !== "function") {
  const listeners = {};
  ctx.addEventListener = (type, handler) => { (listeners[type] ||= []).push(handler); };
  ctx.removeEventListener = (type, handler) => { listeners[type] = (listeners[type] || []).filter((entry) => entry !== handler); };
  ctx.__fireWindow = (event) => (listeners[event.type] || []).forEach((handler) => handler(event));
} else {
  ctx.__fireWindow = (event) => ctx.dispatchEvent(event);
}
const statusLine = [];
// The status line is the desk's own #status element: record every line it is
// given, so "loading speaks on the status line" reads back what was shown.
run(`(() => {
  const el = document.querySelector("#status");
  window.__statusLines = [];
  let text = el.textContent;
  Object.defineProperty(el, "textContent", {
    configurable: true,
    get() { return text; },
    set(value) { text = value; window.__statusLines.push(String(value)); },
  });
})()`);
const tick = () => new Promise((resolve) => setImmediate(resolve));
const settle = async (n = 20) => { for (let i = 0; i < n; i += 1) await tick(); };

// --- Before the novel is summoned -----------------------------------------
test.assert(run("!document.querySelector('[data-window=\"mingwen\"]')"), "the 明文 window stays off the startup disk");
test.assert(typeof ctx.window.AISystem6AppFrames === "undefined" && typeof ctx.window.AISystem6AppBridgeHost === "undefined",
  "nothing of the extracted-app host is loaded at boot");
test.assert(run("AISystem6Admissions.windowRecord('mingwen').extracted") === "plaintext",
  "the admission row names its extracted group");
test.assert(run("typeof AISystem6Admissions.windowRecord('mingwen').api") === "undefined",
  "the row has no module API of its own any more");
test.assert(run("AISystem6Admissions.windowRecord('mingwen').applicationGroup") === "games"
  && run("AISystem6Admissions.applicationItems('games').some((item) => item.action === 'open-mingwen')"),
  "the Games folder lists 明文 from the row");
test.assert(run("AISystem6Admissions.windowRecord('mingwen').app") === "mingwen", "the window keeps its app id");
test.assert(run("AISystem6Admissions.windowRecord('mingwen').phone") === 2, "phones give the novel one foreground work area");
test.assert(run("AISystem6Admissions.multiFinderLabels().mingwen") === run("tr('mingwen_title')"),
  "MultiFinder names the novel through the eager title key");

// --- Open it the way the desk does ------------------------------------------
await run("window.AISystem6WindowManager.openWindow('mingwen')");
await vmw.waitFor(() => run("!!document.querySelector('[data-window=\"mingwen\"] iframe')"));
const win = ctx.AISystem6WindowManager.getWindow("mingwen");
const frame = run("document.querySelector('[data-window=\"mingwen\"] iframe')");
test.assert(!!win && win.dataset.window === "mingwen", "the window is built with its managed identity");
test.assert(win.classList.contains("mingwen-window") && win.classList.contains("openttd-window") && win.classList.contains("extracted-app-window"),
  "the window keeps its manifest's classes and wears the generic framed-window class");
test.assert(!!win.applicationPane && !!win.querySelector(".title-bar"), "the frame comes from the shared shell");
test.assert(win.applicationStatusBar === null && !win.querySelector(".details-bar"), "the window has no details bar");
test.assert(fetched.some((url) => url.startsWith("apps/plaintext/app.manifest.json")), "the window is built from the pinned tree's manifest");
test.assert(frame.className === "openttd-frame extracted-app-frame" && frame.title === run("tr('mingwen_title')"), "the frame keeps its manifest class, wears the generic frame class, and is titled");

// Host honesty: no Wasm, loading spoken on the desk status line.
test.assert(win.dataset.wasm === "0" && win.dataset.binary === "0", "明文 is declared a non-Wasm host");
test.assert(win.dataset.host === "loading", "the host contract says loading until the app reports in");
await settle();
const src = String(frame.src || "");
test.assert(src.startsWith(`apps/plaintext/index.html?v=${manifest.version}&lang=`), "the frame loads the pinned version of the novel");
const loadingText = run("tr('mingwen_status_loading')");
test.assert(loadingText !== "mingwen_status_loading" && run("window.__statusLines").includes(loadingText),
  "loading speaks on the status line, in words the manifest supplied");

// --- The app's half: hello, welcome, a port ---------------------------------
let appPort = null;
let welcome = null;
frame.contentWindow = {
  postMessage(message, _origin, transfer = []) {
    if (message?.ais6 === "welcome") { welcome = message.welcome; appPort = transfer[0]; }
  },
};
const requests = [];
const send = (message) => appPort.postMessage({ v: 1, ...message });
ctx.__fireWindow({ type: "message", data: { ais6: "hello", protocol: 1, appId: "mingwen", window: "mingwen" }, origin: run("location.origin"), source: frame.contentWindow });
await vmw.waitFor(() => !!appPort);
appPort.onmessage = (event) => {
  const message = event.data;
  if (message?.kind !== "request") return;
  requests.push(message);
  const result = message.method === "menu.command" ? { handled: true } : {};
  send({ id: message.id, kind: "response", ok: true, result });
};
appPort.start?.();
test.assert(welcome?.appId === "mingwen" && welcome.window === "mingwen" && welcome.version === manifest.version,
  "the desk welcomes the novel as window mingwen at the pinned version");
test.assert(JSON.stringify(welcome.capabilities) === JSON.stringify(manifest.windows[0].capabilities),
  "the novel is granted exactly what its manifest declares");

const command = (action) => run(`AISystem6Runtime.getCommand(${JSON.stringify(action)})`);
const available = (action) => run(`AISystem6Runtime.getCommand(${JSON.stringify(action)}).isAvailable()`);
test.assert(!available("mingwen-new"), "before the novel is ready its menu verbs are unavailable");

send({ kind: "event", method: "app.ready", params: {} });
send({ kind: "event", method: "menu.state", params: {
  available: { "mingwen-new": true, "mingwen-continue": false, "mingwen-save": false, "mingwen-debug-overlay": true },
  checked: { "mingwen-debug-overlay": false },
  reasons: { "mingwen-continue": "balloon_disabled_menu_context" },
} });
await settle();
test.assert(win.dataset.host === "ready", "app.ready turns the host contract to ready");
test.assert(available("mingwen-new") && !available("mingwen-continue") && !available("mingwen-save"),
  "menu availability is the state the novel pushed");
test.assert(run("AISystem6Runtime.commandAvailability('mingwen-continue').reason") === "balloon_disabled_menu_context",
  "an unavailable verb carries the reason the novel gave");
test.assert(run("AISystem6AppFrames.checked('mingwen-debug-overlay')") === false, "the overlay row is unchecked while the novel says so");

send({ kind: "event", method: "menu.state", params: {
  available: { "mingwen-new": true, "mingwen-continue": true, "mingwen-save": true, "mingwen-debug-overlay": true },
  checked: { "mingwen-debug-overlay": true },
} });
await settle();
test.assert(available("mingwen-continue") && available("mingwen-save"), "a later push updates availability without asking the frame");
test.assert(run("AISystem6AppFrames.checked('mingwen-debug-overlay')") === true, "and the check mark follows it");

// Commands travel as menu.command with the menu's action.
await run("AISystem6Runtime.getCommand('mingwen-jump-3').handler()");
await settle();
test.assert(requests.some((request) => request.method === "menu.command" && request.params.action === "mingwen-jump-3"),
  "a menu verb reaches the novel as menu.command with its action");
test.assert(run("typeof getApplicationCommandRegistry().get('close-active-window').handler") === "function"
  && !requests.some((request) => request.params?.action === "close-active-window"),
  "Close stays the desk's own command, never routed into the frame");

// --- The menu set comes from the manifest -----------------------------------
const walk = (items, out = []) => {
  for (const item of items || []) {
    if (item.type === "submenu") walk(item.items, out);
    else if (item.type === "item") out.push(item);
  }
  return out;
};
const menus = manifest.windows[0].menus;
const items = walk(menus.flatMap((menu) => menu.items));
test.assert(JSON.stringify(menus.map((menu) => menu.id)) === JSON.stringify(["file", "story", "debug"]), "File, Story and Debug, in that order");
test.assert(items.filter((item) => item.action.startsWith("mingwen-")).every((item) => typeof command(item.action)?.handler === "function"),
  "every 明文 menu verb has a registered command");
// The host has already merged the manifest's zh strings into a partial table;
// the desk's language loader completes it, as the language switch does.
await run("ensureLanguageFor('zh')");
await vmw.waitFor(() => !!ctx.window.AISystem6TranslationsZh?.menu_special);
const en = ctx.window.AISystem6TranslationsEn;
const zh = ctx.window.AISystem6TranslationsZh;
const keys = [...new Set([...menus.map((menu) => menu.labelKey), ...walk(menus.flatMap((menu) => menu.items)).map((item) => item.labelKey),
  ...menus.flatMap((menu) => menu.items).filter((item) => item.type === "submenu").map((item) => item.labelKey),
  ...Object.values(manifest.windows[0].status)])];
test.assert(keys.every((key) => typeof en[key] === "string" && typeof zh[key] === "string"),
  `every menu and status key resolves in both languages (${keys.length})`);
test.assert(Object.keys(manifest.strings.en).every((key) => key in manifest.strings.zh) && Object.keys(manifest.strings.zh).every((key) => key in manifest.strings.en),
  "the manifest's strings are the same keys in both languages");
test.assert(zh.mingwen_label === "明文" && en.mingwen_label === "Plaintext", "the Applications label stays in the desk's tables");

// --- Quit flushes the novel and tears the frame down ------------------------
const disposing = run("AISystem6ApplicationRegistry.disposeApplication('mingwen')");
await settle(40);
await disposing;
test.assert(requests.some((request) => request.method === "lifecycle.dispose"), "quit asks the novel to flush before the frame goes");
test.assert(run("AISystem6AppFrames.isLoaded('mingwen')") === false && !run("!!document.querySelector('[data-window=\"mingwen\"] iframe')"),
  "quit disposes the frame through the lifecycle");

// --- The tree, the lock and the boot bundle ---------------------------------
test.assert(lock.apps.some((entry) => entry.id === "plaintext" && entry.protocol === manifest.protocol), "the tree has a lock entry");
test.assert(manifest.id === "plaintext" && manifest.windows.length === 1 && manifest.windows[0].window === "mingwen" && manifest.windows[0].app === "mingwen",
  "the group is plaintext; the window and app stay mingwen");
test.assert(scanAppTree(appRoot).length === 0, "the novel reaches the desk only through ais6-bridge.js");
const entry = (value) => (typeof value === "string" ? value : value?.path || "");
test.assert(!appModulePaths.map(entry).some((path) => /app-bridge-host|extracted-apps/.test(path)), "the extracted-app host stays out of the boot bundle");
test.assert(["app/features/app-bridge-host.js", "app/features/extracted-apps.js"].every((path) => lazyRuntimePaths.map(entry).includes(path)),
  "and rides the lazy manifest");

test.finish();
