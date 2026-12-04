// Bridge contract v1 (internal/plans/APP-EXTRACTION-PLAN-2026-11-11.md
// sections 3.1–3.5 and 3.7): the desk's host and the app's client, driven
// against each other through real MessagePorts.
//
// The host runs in one VM context with the real run-receipts and application
// registry modules; the client runs in a second context that stands in for
// the iframe. Window messages between the two are delivered the way a browser
// delivers them (origin, source, transferred ports). Every assertion is about
// behaviour: what the app is told, what the desk records, what is refused.

import vm from "node:vm";
import { installTrBridge } from "../helpers/i18n-bridge.mjs";
import { webcrypto } from "node:crypto";
import { readFileSync } from "node:fs";
import { readSource } from "../helpers/desk-source.mjs";
import { join } from "node:path";
import { createFeatureTest, read, root } from "../helpers/feature-test-harness.mjs";
import { compileDesk, installDeskStateBridge } from "../helpers/desk-state-bridge.mjs";

const test = createFeatureTest("app-bridge");
const clientSource = readSource(join(root, "packages", "app-kit", "ais6-bridge.js"), "utf8");
// The real modules: run receipts, the application registry and the bridge host
// (host.ts and model.ts for real, every other desk import is the world's own
// stub), compiled once and run in each desk world.
const deskCode = await compileDesk([
  "app/core/run-receipts.ts",
  "app/core/application-registry.ts",
  "app/windows/windows/app-bridge-host/host.ts",
], {}, false, ["app/windows/windows/app-bridge-host/model.ts"]);
const lock = JSON.parse(readSource(join(root, "apps", "desktop", "apps.lock.json"), "utf8"));
const kitTokens = JSON.parse(readSource(join(root, "packages", "app-kit", "kit-tokens.json"), "utf8")).tokens;

const codecSource = await compileDesk(["app/features/micropolis-cty-codec.ts"]);
const ORIGIN = "http://desk.test";
const tick = (ms = 0) => new Promise((resolve) => setTimeout(resolve, ms));
const openPorts = [];

// --- A small IndexedDB: Maps behind the request/transaction event shape. ----
function fakeIndexedDb() {
  const databases = new Map();
  const opened = [];
  const keyOf = (key) => JSON.stringify(key);
  const compare = (a, b) => {
    if (Array.isArray(a) && Array.isArray(b)) {
      for (let i = 0; i < Math.min(a.length, b.length); i += 1) {
        const c = compare(a[i], b[i]);
        if (c) return c;
      }
      return a.length - b.length;
    }
    return a < b ? -1 : a > b ? 1 : 0;
  };
  const request = (tx, produce) => {
    const req = {};
    tx.pending += 1;
    setTimeout(() => {
      try { req.result = produce(); req.onsuccess?.({ target: req }); } catch (error) { req.error = error; tx.error = error; }
      tx.pending -= 1;
      if (!tx.pending) setTimeout(() => (tx.error ? tx.onabort?.() : tx.oncomplete?.()), 0);
    }, 0);
    return req;
  };
  const indexedDB = {
    open(name, version) {
      opened.push(name);
      const req = {};
      setTimeout(() => {
        let db = databases.get(name);
        const fresh = !db;
        if (!db) { db = { version, stores: new Map() }; databases.set(name, db); }
        req.result = {
          objectStoreNames: { contains: (store) => db.stores.has(store) },
          createObjectStore: (store) => { db.stores.set(store, new Map()); },
          close() {},
          transaction(storeName, mode) {
            const tx = { pending: 0, mode };
            tx.objectStore = () => {
              const data = db.stores.get(storeName);
              return {
                get: (key) => request(tx, () => (data.has(keyOf(key)) ? structuredClone(data.get(keyOf(key)).value) : undefined)),
                put: (value, key) => request(tx, () => { data.set(keyOf(key), { key, value: structuredClone(value) }); return key; }),
                delete: (key) => request(tx, () => { data.delete(keyOf(key)); }),
                getAll: () => request(tx, () => [...data.values()].map((entry) => structuredClone(entry.value))),
                getAllKeys: (range) => request(tx, () => [...data.values()].map((entry) => entry.key)
                  .filter((key) => !range || (compare(key, range.lower) >= 0 && compare(key, range.upper) <= 0))
                  .sort(compare)),
              };
            };
            return tx;
          },
        };
        if (fresh) req.onupgradeneeded?.();
        req.onsuccess?.();
      }, 0);
      return req;
    },
  };
  const IDBKeyRange = { bound: (lower, upper) => ({ lower, upper }) };
  return { indexedDB, IDBKeyRange, opened, databases };
}

// --- The desk: host context with the real receipts and registry. ----------
function createDesk({ readOnly = false } = {}) {
  const listeners = new Map();
  const statusLines = [];
  const lease = { readOnly, listeners: [] };
  const idb = fakeIndexedDb();
  const documentElement = { dataset: { theme: "platinum", colorMode: "dark" } };
  const documentListeners = new Map();
  const context = vm.createContext({
    console,
    atob,
    crypto: webcrypto,
    structuredClone,
    setTimeout, clearTimeout,
    MessageChannel,
    AbortController,
    Blob,
    File,
    URL,
    location: { origin: ORIGIN },
    indexedDB: idb.indexedDB,
    IDBKeyRange: idb.IDBKeyRange,
    currentLanguage: "zh",
    workspaceProfile: "writing",
    activeProjectId: "project-1",
    getActiveProject: () => ({ id: "project-1" }),
    isInActiveProject: (file) => file?.projectId === "project-1",
    ensureFinderObjectsModule: async () => {},
    friendlyErrorDetail: (error) => String(error?.message || error),
    chatFiles: [],
    contentHash: (text) => `h-${String(text).length}-${[...String(text)].reduce((sum, ch) => (sum * 31 + ch.charCodeAt(0)) >>> 0, 7)}`,
    nextAvailableFileName: (name) => name,
    ensureFolder: (name) => ({ id: `folder-${name}`, name }),
    markDeskDirty: () => {},
    markDeskDeleted: () => {},
    saveDeskState: async () => true,
    renderDocuments: () => {},
    renderProjectDisks: () => {},
    setStatus: (text) => statusLines.push(String(text)),
    t: (key) => key,
    getComputedStyle: () => ({
      getPropertyValue: (name) => ({ "--ink": " #111111", "--paper": "#fefefe", "--ui-font": "Chicago_12, serif", "--btn-radius": "8px" })[name] || "",
    }),
    matchMedia: () => ({ matches: false }),
    document: {
      documentElement,
      baseURI: `${ORIGIN}/`,
      addEventListener(type, fn) { (documentListeners.get(type) || documentListeners.set(type, []).get(type)).push(fn); },
    },
    addEventListener(type, fn) { (listeners.get(type) || listeners.set(type, []).get(type)).push(fn); },
    removeEventListener(type, fn) { listeners.set(type, (listeners.get(type) || []).filter((item) => item !== fn)); },
  })
installTrBridge(context);;
  context.window = context;
  installDeskStateBridge(context);
  context.AISystem6WriteLease = {
    isReadOnly: () => lease.readOnly,
    on: (fn) => { lease.listeners.push(fn); return () => {}; },
  };
  const appState = new Map();
  const stateKey = (groupId, key) => `${groupId}\u0000${key}`;
  context.AISystem6StoragePort = {
    appState: {
      get: async (groupId, key) => structuredClone(appState.get(stateKey(groupId, key))),
      getMany: async (groupId, keys) => Object.fromEntries(keys.map((key) => [key, structuredClone(appState.get(stateKey(groupId, key)))])),
      keys: async (groupId) => [...appState.keys()]
        .filter((entry) => entry.startsWith(`${groupId}\u0000`))
        .map((entry) => entry.slice(groupId.length + 1)),
      put: async (groupId, key, value) => { appState.set(stateKey(groupId, key), structuredClone(value)); },
      putMany: async (groupId, entries) => {
        for (const entry of entries) appState.set(stateKey(groupId, entry.key), structuredClone(entry.value));
      },
      delete: async (groupId, key) => { appState.delete(stateKey(groupId, key)); },
    },
    legacyAppRecord: async () => undefined,
    legacyAppDatabaseExists: async () => false,
  };
  vm.runInContext(deskCode, context, { filename: "app-bridge-desk.js" });
  context.installAppBridgeHost();
  const deliver = (event) => (listeners.get("message") || []).slice().forEach((fn) => fn(event));
  return {
    context,
    host: context.AISystem6AppBridgeHost,
    registry: context.AISystem6ApplicationRegistry,
    statusLines,
    idb,
    deliver,
    fireDocument: (type, detail) => (documentListeners.get(type) || []).slice().forEach((fn) => fn({ type, detail })),
    setReadOnly(value) { lease.readOnly = value; lease.listeners.forEach((fn) => fn({ type: "change" })); },
  };
}

// --- An iframe: a second context whose parent is the desk. ----------------
function createFrame(desk, { origin = ORIGIN, standalone = false, session = null, sandboxed = false } = {}) {
  const listeners = new Map();
  const storage = new Map();
  const memoryStorage = () => ({
    getItem: (key) => (storage.has(key) ? storage.get(key) : null),
    setItem: (key, value) => storage.set(key, String(value)),
    removeItem: (key) => storage.delete(key),
    key: (index) => [...storage.keys()][index] ?? null,
    get length() { return storage.size; },
  });
  const sessionStore = new Map();
  const frame = vm.createContext({
    console, setTimeout, clearTimeout, URL, URLSearchParams,
    location: { origin, href: `${origin}/apps/_conformance/index.html`, reloads: 0, reload() { this.reloads += 1; } },
    navigator: { language: "zh-TW" },
    localStorage: memoryStorage(),
    sessionStorage: {
      getItem: (key) => sessionStore.get(key) ?? null,
      setItem: (key, value) => sessionStore.set(key, String(value)),
      removeItem: (key) => sessionStore.delete(key),
    },
    addEventListener(type, fn) { (listeners.get(type) || listeners.set(type, []).get(type)).push(fn); },
    removeEventListener(type, fn) { listeners.set(type, (listeners.get(type) || []).filter((item) => item !== fn)); },
  })
installTrBridge(frame);;
  frame.window = frame;
  if (standalone) {
    frame.parent = frame;
  } else {
    // What the frame sees as `parent`: posting to it reaches the desk with
    // this frame as the source. A sandboxed frame's messages report the
    // opaque origin "null" to the desk, as a browser does.
    const parent = {
      postMessage: (data, targetOrigin, transfer = []) => setTimeout(() => desk.deliver({ data, origin: sandboxed ? "null" : origin, source: frame, ports: transfer }), 0),
    };
    frame.parent = parent;
    // What the desk sees as the frame's window: posting to it reaches the
    // frame with the desk as the source. The target origin is recorded: a
    // sandboxed frame must be answered with "*", a built-in with the desk's.
    frame.postMessage = (data, targetOrigin, transfer = []) => {
      transfer.forEach((port) => openPorts.push(port));
      if (data?.ais6 === "welcome" || data?.ais6 === "refused") {
        frame.welcomeTarget = targetOrigin;
        frame.welcomePorts = transfer.length;
      }
      setTimeout(() => (listeners.get("message") || []).slice().forEach((fn) => fn({ data, origin: ORIGIN, source: parent, ports: transfer })), 0);
    };
  }
  vm.runInContext(clientSource, frame);
  frame.__session = session;
  return frame;
}

function windowElement(appearance = { theme: "platinum", colorMode: "dark" }) {
  const heading = { textContent: "Conformance", attrs: { "data-i18n": "x" }, removeAttribute(name) { delete this.attrs[name]; } };
  const pane = {
    dataset: { theme: appearance.theme, colorMode: appearance.colorMode },
    closest: (selector) => (selector === "[data-theme]" || selector === "[data-color-mode]" ? { dataset: pane.dataset } : null),
  };
  return {
    dataset: {},
    heading,
    applicationPane: pane,
    querySelector: (selector) => (selector.includes("title-bar") ? heading : null),
    closest: pane.closest,
  };
}

async function connected(desk, attachOptions = {}, clientOptions = {}) {
  const windowEl = attachOptions.windowEl || windowElement(attachOptions.appearance);
  const frame = createFrame(desk);
  const shortcuts = [];
  const activations = [];
  const exports = [];
  const groupId = attachOptions.groupId || "conformance";
  const appId = attachOptions.appId || "conformance";
  const windowName = attachOptions.windowName || "appConformance";
  const { appearance: _appearance, windowEl: _windowEl, ...attachRest } = attachOptions;
  const session = desk.host.attach({
    frame: { contentWindow: frame },
    windowEl,
    groupId,
    appId,
    windowName,
    version: "0.0.0-phase0",
    capabilities: ["state", "files", "receipts", "intents", "snapshot", "warp-drive"],
    kitTokens,
    strings: { zh: { busy: "忙碌中" }, en: { busy: "Busy" } },
    onShortcut: (init) => shortcuts.push(init),
    activate: () => activations.push(true),
    exportFile: (params) => exports.push(params),
    ...attachRest,
  });
  const bridge = await frame.AIS6Bridge.connect({ appId, window: windowName, applyAppearance: false, ...clientOptions });
  return { frame, session, bridge, windowEl, shortcuts, activations, exports };
}

async function code(promise) {
  try { await promise; return "ok"; } catch (error) { return error.code || `untyped:${error.message}`; }
}

// =========================================================================
// 3.1 Transport.

{
  const desk = createDesk();
  test.assert(JSON.stringify([...desk.host.protocols]) === JSON.stringify(lock.protocols), "the host supports exactly the protocol versions apps.lock.json lists");
  const frame = createFrame(desk);
  test.assert(JSON.stringify([...frame.AIS6Bridge.errorCodes]) === JSON.stringify([...desk.host.errorCodes]), "client and host share one closed set of error codes");

  // Wrong origin: a hello from another origin is never answered.
  const foreign = createFrame(desk, { origin: "http://evil.test" });
  const foreignSession = desk.host.attach({ frame: { contentWindow: foreign }, groupId: "g", appId: "a", windowName: "w", capabilities: [], kitTokens: [], timeouts: { hello: 200 } });
  test.assert(await code(foreign.AIS6Bridge.connect({ appId: "a", window: "w", timeout: 120, applyAppearance: false })) === "timeout", "a hello from a foreign origin gets no welcome");
  await foreignSession.dispose();

  // Wrong source: a same-origin window the host did not create is ignored.
  const stranger = createFrame(desk);
  const decoy = createFrame(desk);
  const decoySession = desk.host.attach({ frame: { contentWindow: decoy }, groupId: "g", appId: "a", windowName: "w", capabilities: [], kitTokens: [], timeouts: { hello: 200 } });
  test.assert(await code(stranger.AIS6Bridge.connect({ appId: "a", window: "w", timeout: 120, applyAppearance: false })) === "timeout", "a hello from a frame the desk did not create gets no welcome");
  await decoySession.dispose();

  // A sandboxed user-app frame: its hello reports origin "null", so only the
  // source window can identify it. The desk answers with target "*" (a
  // specific origin is dropped for an opaque-origin window) and one port.
  const sandboxedFrame = createFrame(desk, { sandboxed: true });
  const sandboxedSession = desk.host.attach({
    frame: { contentWindow: sandboxedFrame }, groupId: "hostile-app", appId: "hostileApp", windowName: "hostileApp",
    capabilities: ["state"], kitTokens: [], sandboxed: true,
  });
  const sandboxedBridge = await sandboxedFrame.AIS6Bridge.connect({ appId: "hostileApp", window: "hostileApp", applyAppearance: false });
  test.assert(sandboxedBridge.standalone === false && sandboxedFrame.welcomeTarget === "*" && sandboxedFrame.welcomePorts === 1,
    "a sandboxed frame's hello is welcomed by source with target \"*\" and exactly one MessagePort");
  test.assert(sandboxedSession.status === "connected" && sandboxedSession.capabilities.join(",") === "state",
    "the sandboxed session is connected with the granted capability");
  await sandboxedSession.dispose();

  // A hello with origin "null" is not enough for a built-in: its frame is
  // same-origin, so the origin check still applies.
  const opaqueBuiltIn = createFrame(desk, { sandboxed: true });
  const opaqueSession = desk.host.attach({
    frame: { contentWindow: opaqueBuiltIn }, groupId: "g", appId: "a", windowName: "w",
    capabilities: [], kitTokens: [], timeouts: { hello: 200 },
  });
  test.assert(await code(opaqueBuiltIn.AIS6Bridge.connect({ appId: "a", window: "w", timeout: 120, applyAppearance: false })) === "timeout",
    "a built-in frame's hello is still refused when its origin is opaque");
  await opaqueSession.dispose();

  // The same opaque origin from another window is refused: source identity,
  // never an origin string, is what admits a sandboxed frame.
  const sandboxedDecoy = createFrame(desk, { sandboxed: true });
  const sandboxedStranger = createFrame(desk, { sandboxed: true });
  const sandboxedDecoySession = desk.host.attach({
    frame: { contentWindow: sandboxedDecoy }, groupId: "hostile-app", appId: "hostileApp", windowName: "hostileApp",
    capabilities: [], kitTokens: [], sandboxed: true, timeouts: { hello: 200 },
  });
  test.assert(await code(sandboxedStranger.AIS6Bridge.connect({ appId: "hostileApp", window: "hostileApp", timeout: 120, applyAppearance: false })) === "timeout",
    "a sandboxed hello from a window the desk did not create gets no welcome");
  await sandboxedDecoySession.dispose();

  // Right frame, wrong app: refused, not silently ignored.
  const wrongApp = createFrame(desk);
  const wrongSession = desk.host.attach({ frame: { contentWindow: wrongApp }, groupId: "g", appId: "a", windowName: "w", capabilities: [], kitTokens: [] });
  test.assert(await code(wrongApp.AIS6Bridge.connect({ appId: "someone-else", window: "w", applyAppearance: false })) === "not-permitted", "a frame claiming another app id is refused with not-permitted");
  await wrongSession.dispose();

  // Unsupported protocol: refused as invalid, and the window reports fail.
  const old = createFrame(desk);
  const oldEl = windowElement();
  const oldSession = desk.host.attach({ frame: { contentWindow: old }, windowEl: oldEl, groupId: "g", appId: "a", windowName: "w", capabilities: [], kitTokens: [] });
  const refused = await new Promise((resolve) => {
    old.addEventListener("message", (event) => resolve(event.data));
    old.parent.postMessage({ ais6: "hello", protocol: 99, appId: "a", window: "w" }, ORIGIN);
  });
  test.assert(refused.ais6 === "refused" && refused.code === "invalid" && oldEl.dataset.host === "fail", "an unsupported protocol is refused as invalid and the window says fail");
  await oldSession.dispose();

  // No hello in time: fail, and a late hello never turns it into success.
  const late = createFrame(desk);
  const lateEl = windowElement();
  const lateSession = desk.host.attach({ frame: { contentWindow: late }, windowEl: lateEl, groupId: "g", appId: "a", windowName: "w", capabilities: [], kitTokens: [], timeouts: { hello: 20 } });
  await tick(40);
  test.assert(lateEl.dataset.host === "fail" && lateSession.status === "failed", "no hello within the deadline marks the window failed");
  test.assert(await code(late.AIS6Bridge.connect({ appId: "a", window: "w", applyAppearance: false })) === "timeout" && lateEl.dataset.host === "fail", "a hello after the deadline is refused and fail is not overwritten");
  await lateSession.dispose();
}

// =========================================================================
// 3.2 Welcome and lifecycle.

const desk = createDesk();
const main = await connected(desk, { launch: { intent: "open", items: [], receiptId: "", options: {} }, phone: 1 });
const welcome = main.bridge.welcome;
test.assert(main.bridge.standalone === false && welcome.protocol === 1 && welcome.appId === "conformance" && welcome.window === "appConformance", "the welcome names the protocol, app and window");
test.assert(main.frame.welcomeTarget === ORIGIN && main.frame.welcomePorts === 1,
  "a built-in's welcome keeps the exact desk origin and one MessagePort");
test.assert(welcome.version === "0.0.0-phase0", "the welcome carries the version the desk pinned");
test.assert(welcome.language === "zh" && welcome.profile === "writing" && welcome.phone === 1 && welcome.readOnly === false, "the welcome carries language, profile, phone level and the write lease");
test.assert(welcome.launch?.intent === "open", "the welcome carries the launch request");
test.assert(JSON.stringify([...welcome.capabilities].sort()) === JSON.stringify(["files", "intents", "receipts", "snapshot", "state"]), "granted capabilities are the declared ones the desk knows; an unknown one is dropped");
test.assert(welcome.appearance.id === "platinum" && welcome.appearance.colorMode === "dark" && welcome.appearance.kitUrl === "/apps/_kit/kit.css", "the appearance names the window's appearance, colour mode and the desk's kit");
test.assert(welcome.appearance.tokens["--kit-ink"] === "#111111" && Object.keys(welcome.appearance.tokens).every((name) => kitTokens.some((entry) => entry.name === name)), "appearance tokens are resolved values for the closed kit list only");

main.bridge.status({ host: "loading", key: "busy" });
await tick(5);
test.assert(main.windowEl.dataset.host === "loading" && desk.statusLines.includes("忙碌中"), "app.status reaches the desk status line in the desk's language");
let readySeen = false;
main.session.whenReady().then(() => { readySeen = true; });
main.bridge.ready();
await tick(5);
test.assert(readySeen && main.windowEl.dataset.host === "ready" && main.session.status === "ready", "app.ready marks the window ready");

main.bridge.menuState({ available: { "conf-run": true, "conf-off": false }, checked: { "conf-mark": true } });
await tick(5);
test.assert(main.session.commandAvailable("conf-run") === true && main.session.commandAvailable("conf-off") === false && main.session.commandChecked("conf-mark") === true, "menu availability is answered synchronously from the pushed cache");
test.assert(main.session.commandAvailable("never-pushed") === false, "an action the app never pushed is unavailable");
const commands = [];
main.bridge.handle("menu.command", ({ action, arg }) => { commands.push([action, arg]); return { handled: true }; });
const handled = await main.session.command("conf-run", 3);
test.assert(handled.handled === true && commands[0][0] === "conf-run" && commands[0][1] === 3, "menu.command reaches the app and its answer comes back");

main.bridge.setTitle("Conformance — run 1");
await tick(5);
test.assert(main.windowEl.heading.textContent === "Conformance — run 1" && !("data-i18n" in main.windowEl.heading.attrs), "window.setTitle sets the title and stops the language sweep from overwriting it");
main.bridge.emit("window.activate", {});
main.bridge.emit("input.shortcut", { key: "w", metaKey: true });
main.bridge.emit("input.shortcut", { key: "w" });
await tick(5);
test.assert(main.activations.length === 1, "window.activate raises the window");
test.assert(main.shortcuts.length === 1 && main.shortcuts[0].key === "w" && main.shortcuts[0].metaKey === true, "a modified key is forwarded to the desk; an unmodified one is not");

const events = [];
main.bridge.on("language.changed", (params) => events.push(["language", params.language]));
main.bridge.on("appearance.changed", (params) => events.push(["appearance", params.colorMode]));
main.bridge.on("lease.changed", (params) => events.push(["lease", params.readOnly]));
desk.context.currentLanguage = "en";
desk.host.broadcastLanguage();
desk.host.broadcastAppearance();
desk.setReadOnly(true);
desk.setReadOnly(false);
desk.context.currentLanguage = "zh";
await tick(5);
test.assert(JSON.stringify(events) === JSON.stringify([["language", "en"], ["appearance", "dark"], ["lease", true], ["lease", false]]), "language, appearance and lease changes are pushed to the app");

const lifecycleSeen = [];
const suspendParams = [];
main.bridge.handle("lifecycle.suspend", (params) => { lifecycleSeen.push("suspend"); suspendParams.push(params); return {}; });
main.bridge.handle("lifecycle.resume", () => { lifecycleSeen.push("resume"); return {}; });
test.assert((await main.session.suspend({ cause: "away" })).ok && (await main.session.resume()).ok && lifecycleSeen.join() === "suspend,resume", "suspend and resume reach the app and wait for its reply");
test.assert(suspendParams[0]?.cause === "away", "lifecycle.suspend carries the cause the desk passed");

{
  const slow = await connected(createDesk(), { timeouts: { lifecycle: 30 } });
  slow.bridge.handle("lifecycle.suspend", () => new Promise(() => {}));
  const started = Date.now();
  const result = await slow.session.suspend({ cause: "close" });
  test.assert(result.ok === false && result.reason === "timeout" && Date.now() - started < 500, "a suspend the app never answers is given up after the grace period and the desk proceeds");
  await slow.session.dispose();
}

{
  const refusing = await connected(createDesk());
  refusing.bridge.handle("lifecycle.suspend", (params) => (params?.cause === "close" ? { keepOpen: true } : {}));
  const kept = await refusing.session.suspend({ cause: "close" });
  test.assert(kept.ok && kept.result?.keepOpen === true, "close + keepOpen reaches the desk as the suspend result");
  const away = await refusing.session.suspend({ cause: "away" });
  test.assert(away.ok && away.result?.keepOpen !== true, "away does not answer keepOpen");
  await refusing.session.dispose();
  refusing.bridge.close();
}

test.assert(await code(main.bridge.call("teleport.now", {})) === "unknown-method", "an unknown method answers unknown-method");
test.assert(await code(main.bridge.call("model.request", {})) === "not-permitted", "a method whose capability was not granted answers not-permitted");

// =========================================================================
// 3.3 State.

await main.bridge.call("state.set", { key: "save/slot-1", value: { chapter: 3, flags: ["a"] } });
await main.bridge.call("state.set", { key: "prefs", value: "dark" });
const slot = await main.bridge.call("state.get", { key: "save/slot-1" });
test.assert(slot.value?.chapter === 3 && slot.value.flags[0] === "a", "state.set then state.get round-trips a structured value");
test.assert((await main.bridge.call("state.get", { key: "missing" })).value === null, "a missing key reads as null");
test.assert(JSON.stringify((await main.bridge.call("state.keys", { prefix: "save/" })).keys) === JSON.stringify(["save/slot-1"]), "state.keys filters by prefix");
test.assert(await code(main.bridge.call("state.get", { key: "" })) === "invalid", "an empty key is invalid");

const sibling = await connected(desk, { windowName: "appConformanceTwo" }, { window: "appConformanceTwo" });
const stranger = await connected(desk, { groupId: "other-group", appId: "other", windowName: "otherWindow" }, { appId: "other", window: "otherWindow" });
const changes = { main: [], sibling: [], stranger: [] };
main.bridge.on("state.changed", (params) => changes.main.push(params.key));
sibling.bridge.on("state.changed", (params) => changes.sibling.push(params.key));
stranger.bridge.on("state.changed", (params) => changes.stranger.push(params.key));
await main.bridge.call("state.set", { key: "city", value: 1 });
await tick(5);
test.assert(changes.sibling.join() === "city" && !changes.main.length && !changes.stranger.length, "state.changed reaches the other windows of the same group only");
test.assert((await sibling.bridge.call("state.get", { key: "city" })).value === 1, "windows of one group share state");
test.assert((await stranger.bridge.call("state.get", { key: "city" })).value === null && (await stranger.bridge.call("state.keys", {})).keys.length === 0, "another group cannot read this group's state");
await main.bridge.call("state.remove", { key: "prefs" });
test.assert((await main.bridge.call("state.get", { key: "prefs" })).value === null, "state.remove deletes the key");

desk.setReadOnly(true);
test.assert(await code(main.bridge.call("state.set", { key: "x", value: 1 })) === "read-only", "state.set under a read-only lease is refused read-only");
test.assert((await main.bridge.call("state.get", { key: "city" })).value === 1, "reads still work under a read-only lease");
desk.setReadOnly(false);
test.assert(desk.idb.opened.length === 0, "the desk host opens no IndexedDB itself; app state goes through the port");
test.assert(typeof desk.context.AISystem6StoragePort?.appState?.get === "function", "the host reads and writes app state through the storage port");

// =========================================================================
// 3.3 Project files.

const foreignFile = { id: "file-desk", projectId: "project-1", type: "text", name: "Writer's draft", body: "mine", hash: desk.context.contentHash("mine") };
const editFile = { id: "file-edit", projectId: "project-1", type: "text", name: "Handed for editing", body: "edit me", hash: desk.context.contentHash("edit me") };
const readFile = { id: "file-read", projectId: "project-1", type: "text", name: "Handed for reading", body: "read me", hash: desk.context.contentHash("read me") };
desk.context.chatFiles.push(foreignFile, editFile, readFile);

const created = await main.bridge.call("files.create", { name: "Run notes", kind: "text", body: "first body", artifactKind: "app-note", projectId: "project-evil" });
const stored = desk.context.chatFiles.find((file) => file.id === created.id);
test.assert(stored && stored.projectId === "project-1" && stored.source === "conformance" && stored.artifactKind === "app-note" && created.hash === stored.hash, "files.create commits a project file stamped with the desk's project and the app, never the app's claim");
const readBack = await main.bridge.call("files.read", { id: created.id });
test.assert(readBack.item.body === "first body" && readBack.item.kind === "text" && readBack.item.hash === created.hash, "files.read returns the descriptor with the registry's kind");
test.assert(await code(main.bridge.call("files.read", { id: "file-desk" })) === "not-permitted", "a file id the desk never handed over is refused (foreign file id)");
test.assert(await code(main.bridge.call("files.save", { id: created.id, body: "x" })) === "invalid", "files.save without baseHash is invalid");
test.assert(await code(main.bridge.call("files.save", { id: created.id, body: "second", baseHash: "stale" })) === "conflict", "files.save with a stale baseHash is a conflict");
const saved = await main.bridge.call("files.save", { id: created.id, body: "second body", baseHash: created.hash });
test.assert(saved.hash === desk.context.contentHash("second body") && stored !== null && desk.context.chatFiles.find((file) => file.id === created.id).body === "second body", "files.save with the current baseHash writes and returns the new hash");
test.assert(await code(main.bridge.call("files.save", { id: "file-desk", body: "x", baseHash: foreignFile.hash })) === "not-permitted", "the app cannot overwrite a document it neither created nor was handed for editing");
test.assert(await code(main.bridge.call("files.create", { name: "Bin", bytes: new ArrayBuffer(4) })) === "invalid", "binary files are refused in protocol 1 until their first consumer");

desk.setReadOnly(true);
test.assert(await code(main.bridge.call("files.create", { name: "x", body: "y" })) === "read-only", "files.create under a read-only lease is refused read-only");
test.assert(await code(main.bridge.call("files.save", { id: created.id, body: "z", baseHash: saved.hash })) === "read-only", "files.save under a read-only lease is refused read-only");
desk.setReadOnly(false);

test.assert(await code(main.bridge.call("files.pick", { kinds: ["text"] })) === "unavailable", "files.pick answers unavailable on a desk without a project picker");
{
  const pickDesk = createDesk();
  pickDesk.context.chatFiles.push({ id: "file-a", projectId: "project-1", type: "text", name: "Picked", body: "p" });
  const picking = await connected(pickDesk, { pickFiles: async ({ kinds }) => (kinds.includes("text") ? ["file-a"] : []) });
  const picked = await picking.bridge.call("files.pick", { kinds: ["text"] });
  test.assert(picked.items.length === 1 && picked.items[0].id === "file-a" && picked.items[0].body === "p", "files.pick returns what the desk's picker chose");
  test.assert((await picking.bridge.call("files.read", { id: "file-a" })).item.name === "Picked", "a picked file becomes readable by the app");
  test.assert(await code(picking.bridge.call("files.save", { id: "file-a", body: "q", baseHash: "x" })) === "not-permitted", "a picked file is read-only to the app");
  await picking.session.dispose();
}
await main.bridge.call("files.export", { name: "notes.txt", mime: "text/plain", body: "export" });
test.assert(main.exports.length === 1 && main.exports[0].name === "notes.txt", "files.export hands the bytes to a download, not the project");

// =========================================================================
// 3.5 Run receipts.

desk.context.chatFiles.push({ id: "receipt-desk", projectId: "project-1", type: "text", artifactKind: "clio-run-record", runReceipt: { status: "running", sourceAppId: "teachText" } });
const begun = await main.bridge.call("receipts.begin", { intent: "chart", inputObjectIds: [created.id], projectId: "project-evil", sourceAppId: "teachText" });
const receiptFile = desk.context.chatFiles.find((file) => file.id === begun.receiptId);
test.assert(receiptFile?.runReceipt?.sourceAppId === "conformance" && receiptFile.runReceipt.projectId === "project-1", "receipts.begin stamps the desk's project and the app; the app's own claims are ignored");
test.assert((await code(main.bridge.call("receipts.update", { receiptId: begun.receiptId, proposal: "draft", provider: "local" }))) === "ok", "receipts.update on the app's own receipt succeeds");
test.assert(await code(main.bridge.call("receipts.update", { receiptId: "receipt-desk", proposal: "x" })) === "not-permitted", "a receipt the app did not begin is refused (foreign receipt)");
test.assert(await code(main.bridge.call("receipts.finish", { receiptId: "receipt-desk", status: "completed" })) === "not-permitted", "the app cannot finish a receipt it did not begin");
await main.bridge.call("receipts.finish", { receiptId: begun.receiptId, status: "completed", outputObjectIds: [created.id] });
test.assert(desk.context.chatFiles.find((file) => file.id === begun.receiptId).runReceipt.status === "completed", "receipts.finish ends the receipt");
const answered = await main.bridge.call("receipts.recordModelAnswer", { intent: "chart", answerText: "answer", provider: "local", model: "m" });
test.assert(desk.context.chatFiles.find((file) => file.id === answered.receiptId)?.runReceipt?.sourceAppId === "conformance", "receipts.recordModelAnswer records a finished receipt for the app");
test.assert(await code(main.bridge.call("receipts.recordUserAction", { receiptId: answered.receiptId, action: "accept" })) === "ok", "receipts.recordUserAction on the app's receipt succeeds");
test.assert(await code(main.bridge.call("receipts.recordUserAction", { receiptId: answered.receiptId, action: "shrug" })) === "invalid", "an unknown user action is invalid");
desk.setReadOnly(true);
test.assert(await code(main.bridge.call("receipts.begin", { intent: "chart" })) === "read-only", "receipts.begin under a read-only lease is refused read-only");
desk.setReadOnly(false);

// =========================================================================
// 3.4 Intents: desk → app through the generic handler, app → desk.

const deliveries = [];
main.bridge.handle("intent.deliver", ({ intent, items, receiptId }) => {
  deliveries.push({ intent, ids: items.map((item) => item.id), receiptId, body: items[0]?.body });
  return { ok: true, outputObjectIds: [created.id], destination: "conformance" };
});
desk.registry.registerApplication({
  id: "conformance",
  labelKey: "conformance",
  windowName: "appConformance",
  acceptedItemKinds: ["text"],
  acceptedIntents: ["edit", "chart"],
  recordsRuns: ["chart"],
  handler: desk.host.createIntentHandler({ open: async () => {}, session: () => main.session }),
});
const dispatched = await desk.registry.dispatchApplicationIntent("conformance", { intent: "chart", items: [readFile] });
test.assert(dispatched.ok === true && deliveries[0]?.intent === "chart" && deliveries[0].ids[0] === "file-read" && deliveries[0].body === "read me", "a desk intent is delivered to the app with the item's descriptor");
test.assert(dispatched.receiptId && deliveries[0].receiptId === dispatched.receiptId && desk.context.chatFiles.find((file) => file.id === dispatched.receiptId)?.runReceipt?.status === "completed", "the registry's receipt is created around the delivery and finished from the app's reply");
test.assert(await code(main.bridge.call("files.save", { id: "file-read", body: "x", baseHash: readFile.hash })) === "not-permitted", "a file delivered for reading cannot be overwritten");
await desk.registry.dispatchApplicationIntent("conformance", { intent: "edit", items: [editFile] });
test.assert(await code(main.bridge.call("files.save", { id: "file-edit", body: "edited", baseHash: editFile.hash })) === "ok", "a file delivered with intent edit can be saved by the app");

main.bridge.handle("intent.deliver", () => ({ ok: false, reason: "busy", publicErrorReason: "Busy." }));
const rejected = await desk.registry.dispatchApplicationIntent("conformance", { intent: "chart", items: [readFile] });
test.assert(rejected.ok === false && rejected.reason === "busy", "the app's refusal is the handler result");

{
  const slowDesk = createDesk();
  slowDesk.context.chatFiles.push(readFile);
  const waiting = await connected(slowDesk, { timeouts: { ready: 20 } });
  const handler = slowDesk.host.createIntentHandler({ open: async () => {}, session: () => waiting.session });
  const result = await handler([readFile], { intent: "chart", receiptId: "", options: {} });
  test.assert(result.ok === false && result.reason === "app-timeout", "an app that never says ready answers app-timeout");
  await waiting.session.dispose();
}

// Phase 3A: the reader asks the desk's assistant about what it shows
// (intent.dispatch { appId: "sideAsk", source }); the desk anchor does the pairing.
{
  const askDesk = createDesk();
  const asked = [];
  askDesk.context.AISystem6SideAskAnchors = { conformance: { ask: async (source, info) => { asked.push({ source, windowName: info.windowName }); return source.postId !== "none"; } } };
  const reader = await connected(askDesk);
  const ok = await reader.bridge.call("intent.dispatch", { intent: "ask", appId: "sideAsk", source: { scope: "post", postId: "p1", quote: "q" } });
  test.assert(ok.ok === true && asked[0]?.source.postId === "p1" && asked[0].windowName === "appConformance", "the ask hand-over reaches the app's own assistant anchor with its window");
  const unpaired = await reader.bridge.call("intent.dispatch", { intent: "ask", appId: "sideAsk", source: { postId: "none" } });
  test.assert(unpaired.ok === false && unpaired.reason === "not-paired", "a pairing the desk declined comes back as not-paired");
  test.assert(await code(reader.bridge.call("intent.dispatch", { intent: "open", appId: "teachText", source: {} })) === "not-permitted", "a source is taken by no other intent or application");
  const other = await connected(createDesk());
  test.assert(await code(other.bridge.call("intent.dispatch", { intent: "ask", appId: "sideAsk", source: {} })) === "unavailable", "an app with no registered anchor cannot ask");
  const bare = await connected(createDesk(), { capabilities: ["state"] });
  test.assert(await code(bare.bridge.call("intent.dispatch", { intent: "ask", appId: "sideAsk", source: {} })) === "not-permitted", "asking needs the intents capability");
  await Promise.all([reader, other, bare].map((app) => app.session.dispose()));
}

const targets = [];
desk.registry.registerApplication({
  id: "otherTool",
  labelKey: "other",
  acceptedItemKinds: ["text"],
  acceptedIntents: ["review"],
  handler: async (items, context) => { targets.push({ ids: items.map((item) => item.id), source: context.sourceAppId }); return { ok: true }; },
});
const sent = await main.bridge.call("intent.dispatch", { intent: "review", itemIds: [created.id], appId: "otherTool" });
test.assert(sent.ok === true && sent.appId === "otherTool" && targets[0]?.source === "conformance" && targets[0].ids[0] === created.id, "intent.dispatch routes through the registry with the app as the source");
test.assert(await code(main.bridge.call("intent.dispatch", { intent: "review", itemIds: ["file-desk"], appId: "otherTool" })) === "not-permitted", "intent.dispatch cannot name a file the app does not hold");
const availability = await main.bridge.call("intent.available", { intent: "review", itemId: created.id, appId: "otherTool" });
test.assert(availability.available === true && availability.appId === "otherTool", "intent.available answers with the registry's availability");

// =========================================================================
// 3.7 Snapshots (host side): one picture held per window.

main.bridge.enableSnapshots({ producer: async () => ({ bitmap: new ArrayBuffer(16), width: 640, height: 400, scale: 2 }) });
await main.bridge.snapshotNow();
await tick(5);
const first = main.session.heldSnapshot();
test.assert(first?.width === 640 && first.scale === 2 && desk.host.heldSnapshot(main.windowEl) === first, "window.snapshot is held for the window and answered without asking the frame");
const refreshed = await main.session.refreshSnapshot();
test.assert(refreshed && refreshed !== first && main.session.heldSnapshot() === refreshed, "window.snapshotRequest replaces the held picture with a fresh one");
{
  const withheld = await connected(createDesk(), { withhold: ["snapshot"] });
  withheld.bridge.enableSnapshots({ producer: async () => ({ bitmap: new ArrayBuffer(16), width: 10, height: 10, scale: 1 }) });
  withheld.bridge.ready();
  await withheld.bridge.snapshotNow();
  await tick(5);
  test.assert(withheld.session.heldSnapshot() === null && !withheld.bridge.welcome.capabilities.includes("snapshot"), "with the snapshot capability withheld no picture is held");
  await withheld.session.dispose();
}
{
  const busy = await connected(createDesk(), { timeouts: { snapshot: 30 } });
  busy.bridge.enableSnapshots({ producer: async () => ({ bitmap: new ArrayBuffer(8), width: 5, height: 5, scale: 1 }) });
  busy.bridge.ready();
  await busy.bridge.snapshotNow();
  await tick(5);
  const held = busy.session.heldSnapshot();
  busy.bridge.handle("window.snapshotRequest", () => new Promise(() => {}));
  // Ordered, not timed: the 30 ms reply window is due long before a 1 s
  // sentinel, and Node runs due timers in order however late the loop is, so
  // a load spike cannot reorder them; waiting on the frame (or on the 15 s
  // request timeout) would let the sentinel win.
  const answer = await Promise.race([busy.session.refreshSnapshot(), tick(1000).then(() => "sentinel")]);
  test.assert(answer === held, "a busy frame does not hold up a request: the held picture answers after the reply window", String(answer));
  await busy.session.dispose();
}

// =========================================================================
// Dispose: running receipts end interrupted; the picture is dropped.

const running = await main.bridge.call("receipts.begin", { intent: "chart" });
await main.session.dispose();
test.assert(desk.context.chatFiles.find((file) => file.id === running.receiptId).runReceipt.status === "interrupted", "dispose finishes the frame's running receipts as interrupted");
test.assert(main.session.heldSnapshot() === null && desk.host.heldSnapshot(main.windowEl) === null, "dispose drops the held picture");
test.assert(main.session.status === "disposed" && main.session.emit("lease.changed", {}) === false, "after dispose the session sends nothing more");

// =========================================================================
// Client: version pinning and the standalone adapter.

{
  const vDesk = createDesk();
  const frame = createFrame(vDesk);
  const vSession = vDesk.host.attach({ frame: { contentWindow: frame }, groupId: "g", appId: "a", windowName: "w", version: "1.0.0", capabilities: [], kitTokens: [], timeouts: { lifecycle: 30 } });
  frame.AIS6Bridge.connect({ appId: "a", window: "w", version: "0.9.0", applyAppearance: false, timeout: 100 }).catch(() => {});
  await tick(20);
  test.assert(frame.location.reloads === 1, "a version other than the pinned one reloads the frame once");
  const second = await code(frame.AIS6Bridge.connect({ appId: "a", window: "w", version: "0.9.0", applyAppearance: false }));
  test.assert(second === "invalid" && frame.location.reloads === 1, "after one reload a mismatch fails instead of reloading again");
  await vSession.dispose();
}
{
  const alone = createFrame(null, { standalone: true });
  const bridge = await alone.AIS6Bridge.connect({ appId: "solo", window: "w", applyAppearance: false });
  test.assert(bridge.standalone === true && bridge.welcome.readOnly === false && bridge.welcome.language === "zh", "outside a desk the client answers with the standalone adapter");
  await bridge.call("state.set", { key: "k", value: { n: 1 } });
  test.assert((await bridge.call("state.get", { key: "k" })).value.n === 1 && alone.localStorage.getItem("ais6:solo:k") !== null, "standalone state lives in the app's own localStorage prefix");
  test.assert(await code(bridge.call("receipts.begin", {})) === "unavailable" && await code(bridge.call("nonsense", {})) === "unknown-method", "standalone answers unavailable for desk-only methods and unknown-method otherwise");
}

// =========================================================================
// One More's additions to v1 (plan 9.5): window.open, appearance.visit,
// access.session and access.verify. Each needs its own capability.

{
  const desk = createDesk();
  const ctx = desk.context;
  let theme = "platinum";
  const applied = [];
  ctx.getCurrentTheme = () => theme;
  ctx.applyTheme = (id, opts) => { applied.push([id, opts?.persist, opts]); theme = id; };
  ctx.AISystem6Theme = { getCommittedTheme: () => "platinum", normalizeThemeId: (id) => (["platinum", "classic", "aqua"].includes(id) ? id : "classic") };
  let verifySheets = 0;
  let sessionOk = false;
  ctx.AISystem6PublicAccess = { hasSession: async () => sessionOk, ensureSession: async () => { verifySheets += 1; sessionOk = true; } };
  ctx.document.documentElement.dataset.deploymentProfile = "public";
  const opened = [];
  const full = await connected(desk, {
    capabilities: ["state", "windows", "appearance", "access"],
    openWindow: (name) => { if (name !== "sibling") return false; opened.push(name); return true; },
  });
  const bare = await connected(desk, { capabilities: ["state"] });
  test.assert(JSON.stringify([...full.bridge.welcome.capabilities].sort()) === JSON.stringify(["access", "appearance", "state", "windows"]), "windows, appearance and access are capabilities the desk grants when declared");

  test.assert((await full.bridge.call("window.open", { window: "sibling" })).opened === true && opened.join() === "sibling", "window.open opens a window the desk says belongs to the app");
  test.assert(await code(full.bridge.call("window.open", { window: "finder" })) === "not-permitted", "window.open refuses a window outside the app's group");
  test.assert(await code(bare.bridge.call("window.open", { window: "sibling" })) === "not-permitted", "window.open without the windows capability is not permitted");
  const launchArgs = [];
  const withLaunch = await connected(desk, {
    capabilities: ["windows"],
    openWindow: (name, _session, launch) => { if (name !== "sibling") return false; launchArgs.push(launch); return true; },
  });
  await withLaunch.bridge.call("window.open", { window: "sibling", launch: { cityId: "city-7" } });
  test.assert(launchArgs[0]?.cityId === "city-7", "window.open passes an optional launch object to the desk opener");
  // App-supplied launch: items/intent are dropped (they would grant file access);
  // the rest of the launch still reaches the opener.
  launchArgs.length = 0;
  desk.context.chatFiles = [{ id: "secret-file", projectId: "project-1", name: "secret.md", type: "text", body: "x", hash: "h" }];
  let siblingRead = null;
  const grantProbe = await connected(desk, {
    capabilities: ["windows", "files"],
    openWindow: async (name, _session, launch) => {
      if (name !== "sibling") return false;
      launchArgs.push(launch);
      const sib = await connected(desk, {
        groupId: "bonsai-city", appId: "joyride", windowName: "joyride",
        capabilities: ["files"], launch,
      }, { appId: "joyride", window: "joyride" });
      siblingRead = await code(sib.bridge.call("files.read", { id: "secret-file" }));
      await sib.session.dispose();
      sib.bridge.close();
      return true;
    },
  });
  await grantProbe.bridge.call("window.open", {
    window: "sibling",
    launch: { cityId: "city-9", items: [{ id: "secret-file" }], intent: "edit", note: "keep-me" },
  });
  test.assert(launchArgs[0]?.cityId === "city-9" && launchArgs[0]?.note === "keep-me" && launchArgs[0]?.items === undefined && launchArgs[0]?.intent === undefined, "an app-supplied launch drops items and intent but keeps the rest");
  test.assert(siblingRead === "not-permitted", "an app-supplied launch grants the sibling no project file access");
  test.assert(await code(grantProbe.bridge.call("window.open", { window: "sibling", launch: { when: new Date(0) } })) === "invalid"
    && await code(grantProbe.bridge.call("window.open", { window: "sibling", launch: ["city-9"] })) === "invalid"
    && await code(grantProbe.bridge.call("window.open", { window: "sibling", launch: "city-9" })) === "invalid",
    "an app-supplied launch that is not a plain object of plain data is refused, not coerced");
  // A city handed from one game window to another travels as bytes.
  launchArgs.length = 0;
  const tiles = new Uint8Array(1024 * 1024).fill(7);
  await grantProbe.bridge.call("window.open", { window: "sibling", launch: { kind: "pot", pot: { tiles } } });
  test.assert(launchArgs[0]?.pot?.tiles?.byteLength === 1024 * 1024 && launchArgs[0].pot.tiles[1234] === 7, "a launch may carry a city's bytes (1 MB) and they arrive intact");
  const oversize = { pad: new Uint8Array(8 * 1024 * 1024 + 1) };
  test.assert(await code(grantProbe.bridge.call("window.open", { window: "sibling", launch: oversize })) === "invalid", "an oversized app-supplied launch is refused as invalid");
  await grantProbe.session.dispose();
  grantProbe.bridge.close();
  await withLaunch.session.dispose();
  withLaunch.bridge.close();

  test.assert((await full.bridge.call("appearance.visit", { theme: "classic" })).theme === "classic" && theme === "classic" && applied.at(-1)[1] === false, "appearance.visit previews a desk appearance without persisting it");
  test.assert(desk.host.visiting() === "classic", "the host holds the visit");
  test.assert(JSON.stringify(applied.at(-1)[2]) === JSON.stringify({ persist: false, announce: false, saveDesk: false }),
    "the visit previews the Appearance instead of becoming it: not persisted, not announced, not saved with the desk");
  test.assert(await code(full.bridge.call("appearance.visit", { theme: "no-such-era" })) === "invalid", "an appearance the desk does not have is invalid");
  await full.bridge.call("appearance.visit", { theme: null });
  test.assert(theme === "platinum" && desk.host.visiting() === null, "a visit of null gives the writer's own appearance back");
  await full.bridge.call("appearance.visit", { theme: "aqua" });
  desk.fireDocument("ai-system6-themechange", { committed: true });
  await full.bridge.call("appearance.visit", { theme: null });
  test.assert(theme === "aqua", "a committed change by the writer ends the visit: nothing puts the old appearance back over it");
  theme = "platinum";
  await full.bridge.call("appearance.visit", { theme: "classic" });
  test.assert(await code(bare.bridge.call("appearance.visit", { theme: "aqua" })) === "not-permitted" && theme === "classic", "appearance.visit without the appearance capability is not permitted");

  const before = await full.bridge.call("access.session", {});
  test.assert(before.profile === "public" && before.verified === false && verifySheets === 0, "access.session reports the public profile without opening the verification sheet");
  test.assert((await full.bridge.call("access.verify", {})).verified === true && verifySheets === 1, "access.verify runs the desk's own verification");
  test.assert((await full.bridge.call("access.session", {})).verified === true, "after it the session is verified");
  ctx.document.documentElement.dataset.deploymentProfile = "local";
  test.assert(JSON.stringify(await full.bridge.call("access.session", {})) === JSON.stringify({ profile: "local", verified: true }), "a local desk needs no verification");
  test.assert(await code(bare.bridge.call("access.session", {})) === "not-permitted", "access.* without the access capability is not permitted");

  await full.session.dispose();
  test.assert(theme === "platinum" && desk.host.visiting() === null, "a frame that goes takes its visit with it");
  await bare.session.dispose();
  full.bridge.close();
  bare.bridge.close();

  const alone = createFrame(null, { standalone: true });
  const solo = await alone.AIS6Bridge.connect({ appId: "solo2", window: "w", applyAppearance: false });
  test.assert((await solo.call("access.session", {})).verified === true && (await solo.call("appearance.visit", { theme: "aqua" })).theme === null, "standalone: no gate to pass and no desk appearance to visit");
  test.assert(await code(solo.call("window.open", { window: "x" })) === "unavailable", "standalone: window.open is unavailable");
}

// A second hello from the same frame (a reload, or a second client): the
// newest connection is the session's only one.
{
  const desk = createDesk();
  const first = await connected(desk);
  await first.bridge.call("state.set", { key: "who", value: "first" });
  const second = await first.frame.AIS6Bridge.connect({ appId: "conformance", window: "appConformance", version: first.bridge.welcome.version, applyAppearance: false });
  test.assert((await second.call("state.get", { key: "who" })).value === "first", "a second hello from the same frame is welcomed and reads the same state");
  test.assert(await code(first.bridge.call("state.set", { key: "who", value: "stale" }, { timeout: 150 })) === "timeout", "the earlier connection is closed by the newer hello: its calls no longer reach the desk");
  test.assert((await second.call("state.get", { key: "who" })).value === "first", "a write on the superseded connection never lands");
  await first.session.dispose();
  first.bridge.close();
  second.close();
}

// Two hellos from one frame while the desk is still fetching kit-tokens.json
// (the first hello of a page load waits on it): only the newer hello is
// welcomed, its port answers on itself, and the older one's channel never
// opens.
{
  const desk = createDesk();
  let releaseTokens;
  desk.context.fetch = () => new Promise((resolve) => { releaseTokens = () => resolve({ ok: true, json: async () => ({ tokens: kitTokens }) }); });
  const frame = createFrame(desk);
  const welcomes = [];
  frame.addEventListener("message", (event) => { if (event.data?.ais6 === "welcome") welcomes.push(event.ports[0]); });
  const session = desk.host.attach({ frame: { contentWindow: frame }, groupId: "race", appId: "race", windowName: "race", capabilities: ["state"] });
  frame.parent.postMessage({ ais6: "hello", protocol: 1, appId: "race", window: "race" }, ORIGIN);
  await tick(5);
  frame.parent.postMessage({ ais6: "hello", protocol: 1, appId: "race", window: "race" }, ORIGIN);
  await tick(5);
  releaseTokens();
  await tick(20);
  const ask = (port) => new Promise((resolve) => {
    const timer = setTimeout(() => resolve("silent"), 150);
    port.onmessage = (event) => { if (event.data?.id === "f1") { clearTimeout(timer); resolve(event.data.ok === true ? "answered" : "refused"); } };
    port.postMessage({ v: 1, id: "f1", kind: "request", method: "state.keys", params: {} });
  });
  const answers = [];
  for (const port of welcomes) answers.push(await ask(port));
  test.assert(welcomes.length === 1 && answers[0] === "answered",
    `overlapping hellos during the kit-token fetch welcome only the newer one, whose port answers on itself (${welcomes.length} welcome(s): ${answers.join(", ")})`);
  welcomes.forEach((port) => port.close());
  await session.dispose();
}

// A connected frame that then says hello with a protocol the desk does not
// speak fails the session, and the failed session's port goes quiet: no
// state, no lifecycle, no events over it.
{
  const desk = createDesk();
  const main = await connected(desk, { groupId: "gone", appId: "gone", windowName: "gone" });
  main.bridge.ready();
  await main.session.whenReady();
  await new Promise((resolve) => {
    main.frame.addEventListener("message", (event) => { if (event.data?.ais6 === "refused") resolve(); });
    main.frame.parent.postMessage({ ais6: "hello", protocol: 99, appId: "gone", window: "gone" }, ORIGIN);
  });
  const keys = await code(main.bridge.call("state.keys", {}, { timeout: 150 }));
  const suspended = await main.session.suspend();
  const emitted = main.session.emit("language.changed", { language: "en" });
  test.assert(main.session.status === "failed" && keys !== "ok" && suspended.ok === false && emitted === false,
    `a failed session's port no longer answers or speaks (state.keys ${keys}, suspend ${JSON.stringify(suspended)}, event sent ${emitted})`);
  await main.session.dispose();
  main.bridge.close();
}


// =========================================================================
// G.5 — host additions for the GPL games (plan 9.9).

// Quit waits for the app's lifecycle.dispose reply (the page cannot close
// its own window, so its leave-save runs there), and gives up at the grace
// period when the app never answers. keepOpen on dispose is ignored.
{
  const waits = await connected(createDesk());
  let flushed = false;
  waits.bridge.handle("lifecycle.dispose", async () => { await tick(60); flushed = true; return {}; });
  await waits.session.dispose();
  test.assert(flushed === true, "dispose waits for the app's lifecycle.dispose reply (the leave-save finishes before the frame goes)");
  const stuck = await connected(createDesk(), { timeouts: { lifecycle: 30 } });
  stuck.bridge.handle("lifecycle.dispose", () => new Promise(() => {}));
  const began = Date.now();
  await stuck.session.dispose();
  test.assert(Date.now() - began < 500 && stuck.session.status === "disposed", "a dispose the app never answers is given up after the grace period, and the frame still goes");
  const stubborn = await connected(createDesk());
  stubborn.bridge.handle("lifecycle.dispose", () => ({ keepOpen: true }));
  await stubborn.session.dispose();
  test.assert(stubborn.session.status === "disposed", "dispose + keepOpen → still disposes");
  waits.bridge.close();
  stuck.bridge.close();
  stubborn.bridge.close();
}

test.assert(desk.host.capabilities.includes("wake"), "wake joins the host's closed list of capabilities");

// files.pick hands the bytes of a binary project file (.cty) to the app;
// text files are unchanged.
{
  const deskBin = createDesk();
  deskBin.context.chatFiles.push(
    { id: "city-bin", name: "Quietwater.cty", type: "binary", bytes: new Uint8Array([0, 1, 2, 255]), projectId: "project-1" },
    { id: "city-b64", name: "Other.cty", type: "binary", dataBase64: "AAEC/w==", projectId: "project-1" },
    { id: "note", name: "note.md", type: "text", body: "hello", projectId: "project-1" },
  );
  const bin = await connected(deskBin, { pickFiles: async () => ["city-bin", "city-b64", "note"] });
  const picked = (await bin.bridge.call("files.pick", { kinds: [], multiple: true })).items;
  const bytesOf = (id) => [...(picked.find((item) => item.id === id)?.bytes || [])].join();
  test.assert(bytesOf("city-bin") === "0,1,2,255" && bytesOf("city-b64") === "0,1,2,255", "files.pick returns bytes for a binary project file, whether the project holds them as bytes or base64");
  test.assert(picked.find((item) => item.id === "note").body === "hello" && picked.find((item) => item.id === "note").bytes === undefined, "a text file still arrives as a body with no bytes");
  test.assert([...(await bin.bridge.call("files.read", { id: "city-bin" })).item.bytes].join() === "0,1,2,255", "files.read of a picked binary file returns the same bytes");
  test.assert(await code(bin.bridge.call("files.create", { name: "x.cty", bytes: new Uint8Array(4) })) === "invalid", "writing a binary project file is still refused");
  await bin.session.dispose();
  bin.bridge.close();
}

// The exchange with Bonsai City: the micropolis-city file kind, answered from
// the Micropolis group's own state.
{
  const deskCity = createDesk();
  vm.runInContext(codecSource, deskCity.context);
  const asker = await connected(deskCity, { pickCity: async (cities) => cities[0].id });
  test.assert(await code(asker.bridge.call("files.pick", { kind: "micropolis-city" })) === "unavailable", "the micropolis-city kind is unavailable when the micropolis group is not admitted (the store build)");
  test.assert(await code(asker.bridge.call("files.pick", { kind: "no-such-kind" })) === "invalid", "an unknown file kind is refused as invalid");
  deskCity.context.AISystem6Admissions = { windowRecord: (name) => (name === "micropolis" ? { extracted: "micropolis" } : null) };
  test.assert((await asker.bridge.call("files.pick", { kind: "micropolis-city" })).items.length === 0, "with no saved city the picker answers an empty list");
  const empty = new Uint8Array(deskCity.context.AISystem6MicropolisCtyCodec.FILE_SIZE);
  test.assert(await code(asker.bridge.call("files.save", { kind: "micropolis-city", name: "Bad", bytes: new Uint8Array(10) })) === "invalid", "files.save of something that is not a classic city file is refused");
  const saved = await asker.bridge.call("files.save", { kind: "micropolis-city", name: "Sent from Bonsai", bytes: empty });
  const listed = await deskCity.host.cityExchange.list();
  test.assert(typeof saved.id === "string" && listed.length === 1 && listed[0].id === saved.id && listed[0].name === "Sent from Bonsai", "files.save adds the city to Micropolis's state (cities:index) and answers its id");
  const record = await deskCity.host.readState("micropolis", `city:${saved.id}`);
  test.assert(record?.saveData?.map?.length === 12000 && record.schemaVersion === 1, "the city is stored as Micropolis's own record (city:<id> with its engine save)");
  const picked = (await asker.bridge.call("files.pick", { kind: "micropolis-city" })).items[0];
  test.assert(picked.id === saved.id && picked.name === "Sent from Bonsai" && picked.bytes.length === empty.length, "files.pick answers { id, name, bytes } with the city as .cty bytes");
  const frameOfMicropolis = await connected(deskCity, { groupId: "micropolis", appId: "micropolis", windowName: "micropolis", capabilities: ["state"] }, { appId: "micropolis", window: "micropolis" });
  const seen = [];
  frameOfMicropolis.bridge.on("state.changed", ({ key }) => seen.push(key));
  await deskCity.host.cityExchange.save({ name: "Second", bytes: empty });
  await tick(20);
  test.assert(seen.includes("cities:index"), "a city saved through the exchange is announced to an open Micropolis window");
  const bare = await connected(createDesk(), { capabilities: ["state"] });
  test.assert(await code(bare.bridge.call("files.pick", { kind: "micropolis-city" })) === "not-permitted", "the exchange needs the files capability");
  await Promise.all([asker, frameOfMicropolis, bare].map((entry) => entry.session.dispose()));
  [asker, frameOfMicropolis, bare].forEach((entry) => entry.bridge.close());
}

// =========================================================================
// Bonsai City host additions (phase 4.5): oneBit, launch.changed path via
// openWindow callback, clip intent, and bonsai-city legacy stores/sources.

{
  // oneBit follows the WINDOW's appearance id, not the desk's committed theme.
  const deskBit = createDesk();
  deskBit.context.document.documentElement.dataset.theme = "platinum";
  deskBit.context.AISystem6Theme = {
    hasCapability: (name, id) => name === "one-bit-chrome" && id === "classic-1bit",
  };
  const bit = await connected(deskBit, {
    capabilities: ["state"],
    appearance: { theme: "classic-1bit", colorMode: "light" },
  });
  test.assert(bit.bridge.welcome.appearance.oneBit === true && bit.bridge.welcome.appearance.id === "classic-1bit", "a window previewing a one-bit appearance gets oneBit true while the desk theme is not one-bit");
  const seenBit = [];
  bit.bridge.on("appearance.changed", (params) => seenBit.push(params));
  bit.session.notifyAppearance();
  await tick(20);
  test.assert(seenBit[0]?.oneBit === true && seenBit[0]?.id === "classic-1bit", "appearance.changed oneBit follows the window's appearance id");
  await bit.session.dispose();
  bit.bridge.close();

  const deskPlain = createDesk();
  deskPlain.context.document.documentElement.dataset.theme = "classic-1bit";
  deskPlain.context.AISystem6Theme = {
    hasCapability: (name, id) => name === "one-bit-chrome" && id === "classic-1bit",
  };
  const plain = await connected(deskPlain, {
    capabilities: ["state"],
    appearance: { theme: "platinum", colorMode: "dark" },
  });
  test.assert(plain.bridge.welcome.appearance.oneBit === false && plain.bridge.welcome.appearance.id === "platinum", "a window on a non-one-bit appearance gets oneBit false even when the desk theme is one-bit");
  await plain.session.dispose();
  plain.bridge.close();
}

{
  const deskClip = createDesk();
  const images = [];
  const floppy = [];
  let writes = 0;
  deskClip.context.buildImageAttachments = async (files, options) => {
    images.push({ files, options });
    return [{ id: "img-1", projectId: options.projectId, name: files[0]?.name || "photo.png" }];
  };
  deskClip.context.saveImageAttachments = (records) => { images.push({ saved: records }); writes += 1; };
  deskClip.context.insertFilesIntoFileFloppy = async (files, options) => {
    floppy.push({ names: files.map((file) => file?.name || ""), source: options?.source });
    writes += 1;
    return { mountedFileNames: files.map((file) => file?.name || "card.md") };
  };
  const clipper = await connected(deskClip, {
    groupId: "bonsai-city", appId: "joyride", windowName: "joyride", capabilities: ["intents"],
  }, { appId: "joyride", window: "joyride" });
  const bareClip = await connected(deskClip, { capabilities: ["state"] });
  const photo = new Blob([new Uint8Array([1, 2, 3, 4])], { type: "image/png" });
  const card = new Blob(["# photo\n"], { type: "text/markdown" });
  const clipped = await clipper.bridge.call("intent.dispatch", {
    intent: "clip",
    appId: "fileFloppy",
    items: [
      { kind: "image", name: "Town 12.00.png", type: "image/png", blob: photo, alt: "Basin at noon", meta: { cityId: "city-1", cityName: "Basin" } },
      { kind: "text", name: "Town 12.00.md", type: "text/markdown", blob: card },
    ],
  });
  test.assert(clipped.ok === true && clipped.appId === "fileFloppy" && clipped.persisted === true && clipped.carded === true && typeof clipped.receiptId === "string" && clipped.receiptId.length > 0, "clip accept path returns ok with persisted, carded and a receipt");
  const saved = images.find((entry) => entry.saved)?.saved?.[0];
  test.assert(saved?.alt === "Basin at noon" && saved?.cityId === "city-1" && saved?.cityName === "Basin", "clip sets alt, cityId and cityName on the image record");
  test.assert(images[0]?.options?.surface === "joyride" && floppy[0]?.source === "joyride", "clip records the sending window as surface and File Floppy source");
  test.assert(images[0]?.options?.maxEdge === 1280 && images[0]?.options?.limit === 1, "clip reuses Joyride's image limit (1) and maxEdge (1280)");

  deskClip.context.getActiveProject = () => null;
  deskClip.context.activeProjectId = "";
  const noProject = await clipper.bridge.call("intent.dispatch", {
    intent: "clip", appId: "fileFloppy",
    items: [{ kind: "text", name: "x.md", type: "text/markdown", blob: card }],
  });
  test.assert(noProject.ok === false && noProject.reason === "no-project", "clip without an active project answers no-project");

  deskClip.context.getActiveProject = () => ({ id: "project-1" });
  deskClip.context.activeProjectId = "project-1";
  writes = 0;
  deskClip.setReadOnly(true);
  test.assert(await code(clipper.bridge.call("intent.dispatch", {
    intent: "clip", appId: "fileFloppy",
    items: [{ kind: "text", name: "ro.md", type: "text/markdown", blob: card }],
  })) === "read-only" && writes === 0, "clip refuses read-only before anything is written");
  deskClip.setReadOnly(false);

  test.assert(await code(clipper.bridge.call("intent.dispatch", {
    intent: "clip", appId: "fileFloppy",
    items: [{ kind: "audio", name: "x.wav", type: "audio/wav", blob: photo }],
  })) === "invalid", "clip refuses an item kind other than image or text");
  test.assert(await code(clipper.bridge.call("intent.dispatch", {
    intent: "clip", appId: "fileFloppy",
    items: [{ kind: "image", name: "x.bin", type: "application/octet-stream", blob: photo }],
  })) === "invalid", "clip refuses an image whose type is not image/*");
  test.assert(await code(clipper.bridge.call("intent.dispatch", {
    intent: "clip", appId: "fileFloppy",
    items: [{ kind: "text", name: "x.html", type: "text/html", blob: card }],
  })) === "invalid", "clip refuses a text item whose type is not text/plain or text/markdown");
  test.assert(await code(clipper.bridge.call("intent.dispatch", {
    intent: "clip", appId: "fileFloppy",
    items: [{ kind: "text", name: "a/b.md", type: "text/markdown", blob: card }],
  })) === "invalid", "clip refuses a name that is not a plain file name");
  test.assert(await code(clipper.bridge.call("intent.dispatch", {
    intent: "clip", appId: "fileFloppy",
    items: [{ kind: "text", name: "x.md", type: "text/markdown", blob: card, meta: { cityId: "c" } }],
  })) === "invalid", "clip refuses meta on a text item");
  test.assert(await code(clipper.bridge.call("intent.dispatch", {
    intent: "clip", appId: "fileFloppy",
    items: Array.from({ length: 5 }, (_, i) => ({ kind: "text", name: `n${i}.md`, type: "text/plain", blob: card })),
  })) === "invalid", "clip refuses more than 4 items");
  const huge = new Blob([new Uint8Array(8 * 1024 * 1024 + 1)]);
  test.assert(await code(clipper.bridge.call("intent.dispatch", {
    intent: "clip", appId: "fileFloppy",
    items: [{ kind: "text", name: "big.md", type: "text/plain", blob: huge }],
  })) === "invalid", "clip refuses items that exceed 8 MB total");
  test.assert(await code(bareClip.bridge.call("intent.dispatch", {
    intent: "clip", appId: "fileFloppy",
    items: [{ kind: "text", name: "x.md", type: "text/markdown", blob: card }],
  })) === "not-permitted", "clip without the intents capability is not permitted");

  writes = 0;
  const realReceipts = deskClip.context.AISystem6RunReceipts;
  deskClip.context.AISystem6RunReceipts = {
    ...realReceipts,
    createReceipt: async () => ({ ok: false, reason: "blocked" }),
  };
  test.assert(await code(clipper.bridge.call("intent.dispatch", {
    intent: "clip", appId: "fileFloppy",
    items: [{ kind: "text", name: "x.md", type: "text/markdown", blob: card }],
  })) === "unavailable" && writes === 0, "clip refuses when a run receipt cannot be created and writes nothing");
  deskClip.context.AISystem6RunReceipts = realReceipts;

  const dropDesk = createDesk();
  dropDesk.context.buildImageAttachments = async () => [];
  dropDesk.context.saveImageAttachments = () => { writes += 1; };
  const dropper = await connected(dropDesk, {
    groupId: "bonsai-city", appId: "joyride", windowName: "joyride", capabilities: ["intents"],
  }, { appId: "joyride", window: "joyride" });
  writes = 0;
  const dropped = await dropper.bridge.call("intent.dispatch", {
    intent: "clip", appId: "fileFloppy",
    items: [{ kind: "image", name: "gone.png", type: "image/png", blob: photo }],
  });
  test.assert(dropped.ok === false && writes === 0, "clip is not ok when the attachment builder drops the image");
  await dropper.session.dispose();
  dropper.bridge.close();

  // A refused clip writes nothing and leaves no receipt begun.
  const running = () => deskClip.context.chatFiles.filter((file) => file.runReceipt?.status === "running").length;
  const runningBefore = running();
  writes = 0;
  test.assert(await code(clipper.bridge.call("intent.dispatch", {
    intent: "clip", appId: "fileFloppy",
    items: [
      { kind: "image", name: "ok.png", type: "image/png", blob: photo },
      { kind: "text", name: "bad/name.md", type: "text/markdown", blob: card },
    ],
  })) === "invalid" && writes === 0 && running() === runningBefore, "a clip with one bad item among good ones writes nothing and begins no receipt");
  test.assert(await code(clipper.bridge.call("intent.dispatch", {
    intent: "clip", appId: "fileFloppy",
    items: [{ kind: "image", name: "fake.png", type: "image/png", blob: { size: 1 } }],
  })) === "invalid" && writes === 0, "clip refuses a blob that is not a Blob");
  test.assert(await code(clipper.bridge.call("intent.dispatch", {
    intent: "clip", appId: "fileFloppy",
    items: [{ kind: "image", name: "long.png", type: "image/png", blob: photo, alt: "a".repeat(301) }],
  })) === "invalid", "clip refuses an alt longer than 300 characters");

  // The builder keeps one of two images: refused, nothing saved, no receipt.
  const halfDesk = createDesk();
  halfDesk.context.buildImageAttachments = async (files) => [{ id: "only-one", name: files[0].name }];
  halfDesk.context.saveImageAttachments = () => { writes += 1; };
  const halver = await connected(halfDesk, {
    groupId: "bonsai-city", appId: "joyride", windowName: "joyride", capabilities: ["intents"],
  }, { appId: "joyride", window: "joyride" });
  writes = 0;
  const half = await halver.bridge.call("intent.dispatch", {
    intent: "clip", appId: "fileFloppy",
    items: [
      { kind: "image", name: "a.png", type: "image/png", blob: photo, meta: { cityId: "a" } },
      { kind: "image", name: "b.png", type: "image/png", blob: photo, meta: { cityId: "b" } },
    ],
  });
  test.assert(half.ok === false && writes === 0 && !halfDesk.context.chatFiles.some((file) => file.runReceipt),
    "clip refuses when the builder keeps fewer images than it was given, so no city lands on the wrong picture");
  await halver.session.dispose();
  halver.bridge.close();

  // The photo is saved but the card fails: still a saved photo, without a card.
  const cardDesk = createDesk();
  cardDesk.context.buildImageAttachments = async (files) => [{ id: "img-9", name: files[0].name }];
  cardDesk.context.saveImageAttachments = () => {};
  cardDesk.context.insertFilesIntoFileFloppy = async () => { throw new Error("floppy full"); };
  const carder = await connected(cardDesk, {
    groupId: "bonsai-city", appId: "joyride", windowName: "joyride", capabilities: ["intents"],
  }, { appId: "joyride", window: "joyride" });
  const noCard = await carder.bridge.call("intent.dispatch", {
    intent: "clip", appId: "fileFloppy",
    items: [
      { kind: "image", name: "p.png", type: "image/png", blob: photo },
      { kind: "text", name: "p.md", type: "text/markdown", blob: card },
    ],
  });
  const noCardReceipt = cardDesk.context.chatFiles.find((file) => file.id === noCard.receiptId)?.runReceipt;
  test.assert(noCard.ok === true && noCard.persisted === true && noCard.carded === false && noCardReceipt?.status === "completed",
    "a saved photo whose card fails is reported saved without a card, and its receipt completes");
  await carder.session.dispose();
  carder.bridge.close();

  await clipper.session.dispose();
  await bareClip.session.dispose();
  clipper.bridge.close();
  bareClip.bridge.close();
}

{
  const deskBonsai = createDesk();
  const lsStore = new Map([
    ["ai-system6-pot-letters", JSON.stringify({ b1: [{ id: "L1" }] })],
    ["ai-system6-joyride-prefs", JSON.stringify({ style: "mono" })],
    ["ai-system6-joyride-scores", JSON.stringify([{ score: 3 }])],
    ["ai-system6-joyride-career", JSON.stringify({ rep: 1 })],
    ["ai-system6-joyride-last-town", JSON.stringify({ id: "b1" })],
    ["ai-system6-joyride-letters", JSON.stringify([{ from: "joyride" }])],
  ]);
  deskBonsai.context.localStorage = {
    getItem(key) { return lsStore.has(key) ? lsStore.get(key) : null; },
    setItem(key, value) { lsStore.set(key, String(value)); },
    removeItem(key) { lsStore.delete(key); },
    key(index) { return [...lsStore.keys()][index] ?? null; },
    get length() { return lsStore.size; },
  };
  const sources = {
    "joyride:pot-letters": [{ local: "ai-system6-pot-letters" }],
    "joyride:letters-queue": [{ local: "ai-system6-joyride-letters" }],
    "joyride:prefs": [{ local: "ai-system6-joyride-prefs" }],
    "joyride:scores": [{ local: "ai-system6-joyride-scores" }],
    "joyride:career": [{ local: "ai-system6-joyride-career" }],
    "joyride:last-town": [{ local: "ai-system6-joyride-last-town" }],
  };
  const got = await deskBonsai.host.importLegacySources("bonsai-city", sources);
  test.assert(got.imported === 6 && (await deskBonsai.host.readState("bonsai-city", "joyride:prefs")).style === "mono", "bonsai-city localStorage prefs and letters copy into joyride:* state keys once");
  test.assert(Array.isArray(await deskBonsai.host.readState("bonsai-city", "joyride:letters-queue")), "ai-system6-joyride-letters reaches joyride:letters-queue");
  test.assert((await deskBonsai.host.readState("bonsai-city", "joyride:letters")) === undefined, "joyride letters import into letters-queue only, not a second joyride:letters key");

  // Copy-once, key by key, and the old record kept (One More's tune:progress
  // rides the same importer). A key the bridged state already holds is never
  // overwritten; a key tried once is not tried again, so a save the app later
  // removes is not brought back; the legacy records stay where they were.
  test.assert(lsStore.size === 6 && JSON.parse(lsStore.get("ai-system6-joyride-prefs")).style === "mono", "the old localStorage records are kept: they are the only copy if the new store stops opening");
  test.assert((await deskBonsai.host.importLegacySources("bonsai-city", sources)).reason === "done", "a second import of the same keys copies nothing");
  const appState = deskBonsai.context.AISystem6StoragePort.appState;
  await appState.delete("bonsai-city", "joyride:prefs");
  lsStore.set("ai-system6-joyride-prefs", JSON.stringify({ style: "colour" }));
  test.assert((await deskBonsai.host.importLegacySources("bonsai-city", sources)).reason === "done" && (await deskBonsai.host.readState("bonsai-city", "joyride:prefs")) === undefined,
    "each key is tried once: a save the app removed is not brought back from the old record");
  await appState.put("bonsai-city", "progress:new", { mine: true });
  lsStore.set("ai-system6-progress-old", JSON.stringify({ mine: false }));
  const fresh = await deskBonsai.host.importLegacySources("bonsai-city", { "progress:new": [{ local: "ai-system6-progress-old" }] });
  test.assert(fresh.imported === 0 && (await deskBonsai.host.readState("bonsai-city", "progress:new")).mine === true,
    "a key the bridged state already holds is never overwritten by an old record");
  const meta = await deskBonsai.host.readState("bonsai-city", "_import");
  test.assert(meta.keys.includes("progress:new") && meta.keys.includes("joyride:prefs") && lsStore.has("ai-system6-progress-old"),
    "and that key is recorded as tried while its old record stays in place");
}

// Micropolis → Bonsai City hand-off: intent.open with a micropolis-city item,
// a one-time files.read grant, and refusals for every gate (plan 3.3 / 3.4).
{
  const deskHand = createDesk();
  vm.runInContext(codecSource, deskHand.context);
  deskHand.context.AISystem6Admissions = {
    windowRecord: (name) => {
      if (name === "micropolis") return { extracted: "micropolis" };
      if (name === "bonsaiCity") return { extracted: "bonsai-city" };
      return null;
    },
  };
  const deskOpens = [];
  deskHand.context.AISystem6AppFrames = {
    openWithLaunch: async (windowName, launch) => {
      deskOpens.push({ windowName, launch });
      return true;
    },
  };
  const emptyCty = new Uint8Array(deskHand.context.AISystem6MicropolisCtyCodec.FILE_SIZE);
  const seedCity = await deskHand.host.cityExchange.save({ name: "Hand-off Town", bytes: emptyCty });

  const micro = await connected(deskHand, {
    groupId: "micropolis", appId: "micropolis", windowName: "micropolis",
    capabilities: ["state", "files", "intents"],
  }, { appId: "micropolis", window: "micropolis" });
  const openParams = { intent: "open", appId: "bonsaiCity", items: [{ kind: "micropolis-city", id: seedCity.id }] };
  const accepted = await micro.bridge.call("intent.dispatch", openParams);
  test.assert(accepted.ok === true && deskOpens[0]?.windowName === "bonsaiCity" && deskOpens[0]?.launch?.micropolisRecordId === seedCity.id,
    "Micropolis intent.open opens bonsaiCity with a desk-made { micropolisRecordId } launch");

  const bonsai = await connected(deskHand, {
    groupId: "bonsai-city", appId: "bonsaiCity", windowName: "bonsaiCity",
    capabilities: ["files"],
  }, { appId: "bonsaiCity", window: "bonsaiCity" });
  // Re-dispatch so the grant lands on this live bonsaiCity session.
  deskOpens.length = 0;
  test.assert((await micro.bridge.call("intent.dispatch", openParams)).ok === true, "a second Open in Bonsai City from Micropolis is accepted");
  const once = await bonsai.bridge.call("files.read", { kind: "micropolis-city", id: seedCity.id });
  test.assert(once.item?.id === seedCity.id && once.item?.kind === "micropolis-city" && once.item?.bytes?.length === emptyCty.length,
    "files.read of micropolis-city with a grant returns the city as .cty bytes once");
  test.assert(await code(bonsai.bridge.call("files.read", { kind: "micropolis-city", id: seedCity.id })) === "not-permitted",
    "a second files.read of the same Micropolis city is not-permitted (grant spent)");

  const noGrant = await connected(deskHand, {
    groupId: "bonsai-city", appId: "bonsaiCity", windowName: "bonsaiCity",
    capabilities: ["files"],
  }, { appId: "bonsaiCity", window: "bonsaiCity" });
  test.assert(await code(noGrant.bridge.call("files.read", { kind: "micropolis-city", id: seedCity.id })) === "not-permitted",
    "files.read of a Micropolis city without a grant is not-permitted");

  deskOpens.length = 0;
  test.assert((await micro.bridge.call("intent.dispatch", openParams)).ok === true, "Open in Bonsai City grants again after a spent read");
  test.assert(await code(bonsai.bridge.call("files.read", { kind: "micropolis-city", id: "other-id" })) === "not-permitted",
    "files.read of a Micropolis city id the grant is not for is not-permitted");
  // The mismatched read must not spend the grant for the real id.
  const still = await bonsai.bridge.call("files.read", { kind: "micropolis-city", id: seedCity.id });
  test.assert(still.item?.id === seedCity.id, "a mismatched files.read leaves the grant for the granted id");

  deskOpens.length = 0;
  test.assert((await micro.bridge.call("intent.dispatch", openParams)).ok === true, "Open in Bonsai City grants for the lapse check");
  const deskDate = vm.runInContext("Date", deskHand.context);
  const realNow = deskDate.now.bind(deskDate);
  deskDate.now = () => realNow() + 61_000;
  try {
    test.assert(await code(bonsai.bridge.call("files.read", { kind: "micropolis-city", id: seedCity.id })) === "not-permitted",
      "files.read after the 60 s city-read grant lapses is not-permitted");
  } finally {
    deskDate.now = realNow;
  }

  // An open that fails withdraws the grant it made: no Bonsai City may read
  // the city afterwards on the strength of a hand-off that did not happen.
  const workingOpener = deskHand.context.AISystem6AppFrames.openWithLaunch;
  deskHand.context.AISystem6AppFrames.openWithLaunch = async () => false;
  test.assert(await code(micro.bridge.call("intent.dispatch", openParams)) === "unavailable"
    && await code(bonsai.bridge.call("files.read", { kind: "micropolis-city", id: seedCity.id })) === "not-permitted",
    "a hand-off whose Bonsai City window cannot be opened leaves no read grant behind");
  deskHand.context.AISystem6AppFrames.openWithLaunch = workingOpener;

  const wrongGroup = await connected(deskHand, {
    groupId: "bonsai-city", appId: "joyride", windowName: "joyride",
    capabilities: ["intents", "files"],
  }, { appId: "joyride", window: "joyride" });
  test.assert(await code(wrongGroup.bridge.call("intent.dispatch", openParams)) === "not-permitted",
    "intent.open to bonsaiCity from a non-micropolis group is not-permitted");

  const noIntent = await connected(deskHand, {
    groupId: "micropolis", appId: "micropolis", windowName: "micropolis",
    capabilities: ["state", "files"],
  }, { appId: "micropolis", window: "micropolis" });
  test.assert(await code(noIntent.bridge.call("intent.dispatch", openParams)) === "not-permitted",
    "intent.open without the intents capability is not-permitted");

  test.assert(await code(micro.bridge.call("intent.dispatch", {
    intent: "open", appId: "bonsaiCity", items: [{ kind: "micropolis-city", id: 12 }],
  })) === "invalid"
    && await code(micro.bridge.call("intent.dispatch", {
      intent: "open", appId: "bonsaiCity", items: [],
    })) === "invalid"
    && await code(micro.bridge.call("intent.dispatch", {
      intent: "open", appId: "bonsaiCity", items: [{ kind: "text", id: seedCity.id }],
    })) === "invalid"
    && await code(micro.bridge.call("intent.dispatch", {
      intent: "open", appId: "bonsaiCity",
      items: [{ kind: "micropolis-city", id: seedCity.id }, { kind: "micropolis-city", id: seedCity.id }],
    })) === "invalid",
    "intent.open with a bad micropolis-city item is invalid");

  const noBonsai = createDesk();
  vm.runInContext(codecSource, noBonsai.context);
  noBonsai.context.AISystem6Admissions = {
    windowRecord: (name) => (name === "micropolis" ? { extracted: "micropolis" } : null),
  };
  noBonsai.context.AISystem6AppFrames = { openWithLaunch: async () => true };
  const savedAlone = await noBonsai.host.cityExchange.save({
    name: "Alone", bytes: new Uint8Array(noBonsai.context.AISystem6MicropolisCtyCodec.FILE_SIZE),
  });
  const alone = await connected(noBonsai, {
    groupId: "micropolis", appId: "micropolis", windowName: "micropolis",
    capabilities: ["intents"],
  }, { appId: "micropolis", window: "micropolis" });
  test.assert(await code(alone.bridge.call("intent.dispatch", {
    intent: "open", appId: "bonsaiCity", items: [{ kind: "micropolis-city", id: savedAlone.id }],
  })) === "unavailable", "intent.open when Bonsai City is not admitted is unavailable");

  test.assert(await code(micro.bridge.call("intent.dispatch", {
    intent: "open", appId: "bonsaiCity", items: [{ kind: "micropolis-city", id: "no-such-city" }],
  })) === "not-found", "intent.open for an unknown Micropolis city is not-found");

  // An app-made window.open launch that names micropolisRecordId still grants
  // no city read — only the desk intent path records a grant.
  const smuggleOpens = [];
  let smuggleRead = null;
  const smuggler = await connected(deskHand, {
    groupId: "bonsai-city", appId: "rootline", windowName: "rootline",
    capabilities: ["windows", "files"],
    openWindow: async (name, _session, launch) => {
      if (name !== "bonsaiCity") return false;
      smuggleOpens.push(launch);
      const sib = await connected(deskHand, {
        groupId: "bonsai-city", appId: "bonsaiCity", windowName: "bonsaiCity",
        capabilities: ["files"], launch,
      }, { appId: "bonsaiCity", window: "bonsaiCity" });
      smuggleRead = await code(sib.bridge.call("files.read", { kind: "micropolis-city", id: seedCity.id }));
      await sib.session.dispose();
      sib.bridge.close();
      return true;
    },
  }, { appId: "rootline", window: "rootline" });
  await smuggler.bridge.call("window.open", {
    window: "bonsaiCity",
    launch: { micropolisRecordId: seedCity.id, cityId: "ignore" },
  });
  test.assert(smuggleOpens[0]?.micropolisRecordId === seedCity.id && smuggleRead === "not-permitted",
    "an app-made launch that carries micropolisRecordId still grants no Micropolis city read");

  await Promise.all([micro, bonsai, noGrant, wrongGroup, noIntent, alone, smuggler].map((entry) => entry.session.dispose()));
  [micro, bonsai, noGrant, wrongGroup, noIntent, alone, smuggler].forEach((entry) => entry.bridge.close());
}

// Desk-made launch with a non-array items must not break the handshake.
// Kept last: on a host that still does `(launch.items || []).forEach`, a
// non-array items throws inside acceptHello (async) and would abort the suite.
{
  const deskOdd = createDesk();
  const oddItems = await connected(deskOdd, {
    capabilities: ["files"],
    launch: { intent: "open", items: { id: "not-an-array" }, receiptId: "", options: {} },
  });
  test.assert(oddItems.bridge.welcome.launch?.intent === "open", "a desk launch with a non-array items still completes the handshake");
  await oddItems.session.dispose();
  oddItems.bridge.close();
}

// =========================================================================
// 3.8 Desk services / 3.9 Published context.
// Each assertion below answers unknown-method (or misses publishedContext)
// on the host before this order; checked against HEAD's app-bridge-host.js (now the TypeScript host, apps/desktop/app/windows/windows/app-bridge-host/).

{
  test.assert(desk.host.capabilities.includes("services") && desk.host.capabilities.includes("context"),
    "services and context join the host's closed list of capabilities");

  // Stub table: a listed name with an adapter is accepted.
  const deskSvc = createDesk();
  deskSvc.context.AISystem6AppServices = Object.freeze({
    "demo.echo": async (params) => ({ echo: String(params?.text || "") }),
  });
  const withSvc = await connected(deskSvc, {
    capabilities: ["services"],
    services: ["demo.echo", "demo.missing"],
  });
  const echoed = await withSvc.bridge.call("service.request", { name: "demo.echo", params: { text: "hi" } });
  test.assert(echoed.echo === "hi", "service.request is accepted for a listed name with an adapter");
  test.assert(await code(withSvc.bridge.call("service.request", { name: "demo.missing", params: {} })) === "unavailable",
    "service.request answers unavailable for a listed name with no adapter");
  test.assert(await code(withSvc.bridge.call("service.request", { name: "demo.other", params: {} })) === "not-permitted",
    "service.request answers not-permitted for a name not in the manifest list");
  await withSvc.session.dispose();
  withSvc.bridge.close();

  const bareSvc = await connected(createDesk(), { capabilities: ["state"], services: ["demo.echo"] });
  test.assert(await code(bareSvc.bridge.call("service.request", { name: "demo.echo", params: {} })) === "not-permitted",
    "service.request without the services capability is not-permitted");
  await bareSvc.session.dispose();
  bareSvc.bridge.close();

  // bureaucracyMeme.captions: cloud branch builds modelRoute from desk settings;
  // the reply never carries credential id, key, base URL or endpoint.
  const servicesSource = await compileDesk(["app/features/app-services.ts"]);
  const deskCap = createDesk();
  vm.runInContext(servicesSource, deskCap.context);
  const secretCredential = "cred-secret-xyz";
  const secretKey = "sk-never-return-this";
  const secretBase = "https://secret.example/v1";
  const secretEndpoint = "http://127.0.0.1:1234/v1";
  let capturedRoute = null;
  deskCap.context.cloudConfig = {
    active: true,
    provider: "deepseek",
    credentialId: secretCredential,
    baseUrl: secretBase,
    model: "deepseek-chat",
  };
  deskCap.context.cloudCredentialReady = () => true;
  deskCap.context.isPublicCloudCredentialMode = () => true;
  deskCap.context.cloudRuntimeApiKey = secretKey;
  deskCap.context.endpointInput = { value: secretEndpoint };
  deskCap.context.modelInput = { value: "local-should-not-leak" };
  deskCap.context.document.getElementById = () => ({ value: "lm-studio" });
  deskCap.context.AISystem6Capabilities = {
    requestService: async (name, input) => {
      test.assert(name === "bureaucracyMeme.captions", "cloud captions call the bureaucracyMeme.captions service");
      const body = JSON.parse(input.init.body);
      capturedRoute = body.modelRoute;
      return {
        ok: true,
        json: async () => ({
          provider: "llm",
          captions: [
            { id: "1", zh: "甲", en: "A", archetype: "senior_civil_servant" },
            { id: "2", zh: "乙", en: "B", archetype: "senior_civil_servant" },
          ],
        }),
      };
    },
  };
  const capApp = await connected(deskCap, {
    capabilities: ["services"],
    services: ["bureaucracyMeme.captions"],
  });
  const cloudReply = await capApp.bridge.call("service.request", {
    name: "bureaucracyMeme.captions",
    params: { topic: "加班", tone: "dry", templateId: "t1", mood: "stoic", imageDataUrl: "" },
  });
  test.assert(capturedRoute?.cloud?.active === true
    && capturedRoute.cloud.credentialId === secretCredential
    && capturedRoute.cloud.apiKey === secretKey
    && capturedRoute.cloud.baseUrl === secretBase,
    "bureaucracyMeme.captions cloud branch sends a modelRoute built from the desk's settings");
  test.assert(cloudReply.provider === "llm" && cloudReply.captions?.length === 2 && cloudReply.model === "deepseek-chat",
    "bureaucracyMeme.captions cloud reply carries captions, provider and model");
  const cloudSerialized = JSON.stringify(cloudReply);
  test.assert(!cloudSerialized.includes(secretCredential)
    && !cloudSerialized.includes(secretKey)
    && !cloudSerialized.includes(secretBase)
    && !cloudSerialized.includes(secretEndpoint),
    "bureaucracyMeme.captions cloud reply contains no credential id, key, base URL or endpoint");
  // A server failure whose detail names the address it could not reach.
  deskCap.context.AISystem6Capabilities.requestService = async () => ({
    ok: false,
    status: 502,
    json: async () => ({ detail: `upstream refused at ${secretEndpoint}` }),
  });
  const failedReply = await capApp.bridge.call("service.request", {
    name: "bureaucracyMeme.captions",
    params: { topic: "加班", tone: "dry", templateId: "t1", mood: "stoic", imageDataUrl: "" },
  });
  test.assert(failedReply?.ok === false && !JSON.stringify(failedReply).includes(secretEndpoint),
    "a failed service reply names no endpoint the server reported");
  await capApp.session.dispose();
  capApp.bridge.close();

  // Local branch: sendLocalModelTask with messages from buildBureaucracyMessages.
  const deskLocal = createDesk();
  vm.runInContext(servicesSource, deskLocal.context);
  deskLocal.context.cloudConfig = { active: false };
  deskLocal.context.cloudCredentialReady = () => false;
  deskLocal.context.getLocalModelRequestName = () => "local-model";
  deskLocal.context.getLocalModelDisplayName = () => "local-model";
  deskLocal.context.document.getElementById = () => ({ value: "lm-studio" });
  deskLocal.context.endpointInput = { value: secretEndpoint };
  deskLocal.context.modelInput = { value: "local-model" };
  let localMessages = null;
  deskLocal.context.AISystem6ModelTaskRuntime = {
    buildBureaucracyMessages: (input) => {
      localMessages = input;
      return [{ role: "user", content: `topic:${input.topic}` }];
    },
    // The page's boot-time JSON reader (app/shared/model-task-runtime.js); the
    // local LM Studio client is lazy and not loaded for a cloud or built-in model.
    parseJsonText: () => ({
      captions: Array.from({ length: 6 }, (_, index) => ({
        zh: `中${index}`, en: `en${index}`, archetype: "senior_civil_servant",
      })),
    }),
  };
  deskLocal.context.sendLocalModelTask = async (opts) => {
    test.assert(opts.taskKind === "bureaucracy_meme_caption", "local captions use the bureaucracy task kind");
    test.assert(Array.isArray(opts.payload.messages) && opts.payload.messages[0].content.includes("topic:本地"),
      "local captions call sendLocalModelTask with the built messages");
    return { text: "{}" };
  };
  const localApp = await connected(deskLocal, {
    capabilities: ["services"],
    services: ["bureaucracyMeme.captions"],
  });
  const localReply = await localApp.bridge.call("service.request", {
    name: "bureaucracyMeme.captions",
    params: { topic: "本地", tone: "dry", templateId: "t1", mood: "stoic", imageDataUrl: "" },
  });
  test.assert(localMessages?.topic === "本地" && localMessages?.mood === "stoic" && localReply.captions?.length === 6,
    "bureaucracyMeme.captions local branch builds messages and returns six captions");
  const localSerialized = JSON.stringify(localReply);
  test.assert(!localSerialized.includes(secretEndpoint),
    "bureaucracyMeme.captions local reply contains no endpoint");
  test.assert(await code(localApp.bridge.call("service.request", {
    name: "bureaucracyMeme.captions",
    params: {
      topic: "x", tone: "dry", templateId: "t1", mood: "stoic",
      imageDataUrl: `data:image/jpeg;base64,${"A".repeat(1024 * 1024)}`,
    },
  })) === "invalid", "bureaucracyMeme.captions refuses an oversized image as invalid");
  await localApp.session.dispose();
  localApp.bridge.close();

  // desk.modelLabel: the model's display name and nothing else.
  const deskLabel = createDesk();
  vm.runInContext(servicesSource, deskLabel.context);
  deskLabel.context.cloudConfig = { active: true, provider: "deepseek", model: "deepseek-chat", baseUrl: secretBase, credentialId: secretCredential };
  deskLabel.context.cloudRuntimeApiKey = secretKey;
  const labelApp = await connected(deskLabel, { capabilities: ["services"], services: ["desk.modelLabel"] });
  const cloudLabel = await labelApp.bridge.call("service.request", { name: "desk.modelLabel", params: {} });
  test.assert(JSON.stringify(cloudLabel) === JSON.stringify({ model: "deepseek-chat" }),
    "desk.modelLabel answers the cloud model's name and no other field");
  deskLabel.context.cloudConfig = { active: false };
  deskLabel.context.getLocalModelDisplayName = () => "qwen3-local";
  deskLabel.context.endpointInput = { value: secretEndpoint };
  const localLabel = await labelApp.bridge.call("service.request", { name: "desk.modelLabel", params: {} });
  test.assert(JSON.stringify(localLabel) === JSON.stringify({ model: "qwen3-local" }),
    "desk.modelLabel answers the local model's display name and no endpoint");
  await labelApp.session.dispose();
  labelApp.bridge.close();

  // endfield.answer runs the local model only when the feature would: cloud
  // off and the local model ready; otherwise the frame asks the server.
  const deskEf = createDesk();
  vm.runInContext(servicesSource, deskEf.context);
  let efLocalCalls = 0;
  deskEf.context.cloudConfig = { active: true, provider: "deepseek", model: "m" };
  deskEf.context.cloudCredentialReady = () => true;
  deskEf.context.isLocalModelIndicatorReady = () => true;
  deskEf.context.getLocalModelRequestName = () => "local-model";
  deskEf.context.sendLocalModelTask = async (opts) => {
    efLocalCalls += 1;
    test.assert(opts.taskKind === "endfield_rag", "the local Endfield answer uses the endfield_rag task kind");
    return { text: "answer【1】" };
  };
  const efApp = await connected(deskEf, {
    capabilities: ["services"],
    services: ["endfield.answer"],
    windowName: "endfieldTerminal",
  });
  const efParams = { query: "q", results: [{ missionTitle: "m", text: "line", lineIndex: 0 }] };
  const efCloud = await efApp.bridge.call("service.request", { name: "endfield.answer", params: efParams });
  test.assert(efCloud?.ok === false && efCloud.reason === "unavailable" && efLocalCalls === 0,
    "endfield.answer is unavailable while cloud is active, so the frame asks the server");
  deskEf.context.cloudConfig = { active: false };
  deskEf.context.isLocalModelIndicatorReady = () => false;
  const efNotReady = await efApp.bridge.call("service.request", { name: "endfield.answer", params: efParams });
  test.assert(efNotReady?.ok === false && efNotReady.reason === "unavailable" && efLocalCalls === 0,
    "endfield.answer is unavailable while the local model is not ready");
  deskEf.context.isLocalModelIndicatorReady = () => true;
  const efLocal = await efApp.bridge.call("service.request", { name: "endfield.answer", params: efParams });
  test.assert(efLocal?.answer === "answer【1】" && efLocal.provider === "lmstudio" && efLocalCalls === 1,
    "endfield.answer answers on the local model when cloud is off and the model is ready");
  await efApp.session.dispose();
  efApp.bridge.close();

  // endfield.ask takes the feature's whole branch on the desk: cloud → the
  // server ask only; local ready → search, then the local answer; no evidence
  // → the no-evidence answer; a failed local answer → the server ask.
  const deskAsk = createDesk();
  vm.runInContext(servicesSource, deskAsk.context);
  deskAsk.context.t = (key) => (key === "endfield_no_evidence" ? "NO-EVIDENCE" : key);
  deskAsk.context.getLocalModelRequestName = () => "local-model";
  deskAsk.context.document.querySelector = () => ({ value: "lm-studio" });
  let askCalls = [];
  let searchResults = [{ missionTitle: "m", text: "line", lineIndex: 0 }];
  let localAnswer = async () => ({ text: "local answer" });
  deskAsk.context.sendLocalModelTask = (opts) => localAnswer(opts);
  deskAsk.context.AISystem6Capabilities = {
    requestService: async (name, input) => {
      const body = input?.init?.body ? JSON.parse(input.init.body) : {};
      askCalls.push({ name, body });
      if (name === "endfield.search") return { ok: true, json: async () => ({ results: searchResults }) };
      return { ok: true, json: async () => ({ query: body.query, answer: "server answer", results: [] }) };
    },
  };
  const askApp = await connected(deskAsk, {
    capabilities: ["services"],
    services: ["endfield.ask"],
    windowName: "endfieldTerminal",
  });
  const ask = () => askApp.bridge.call("service.request", { name: "endfield.ask", params: { query: "q", progress: "all" } });
  deskAsk.context.cloudConfig = { active: true, provider: "deepseek", model: "m", baseUrl: secretBase };
  deskAsk.context.cloudCredentialReady = () => true;
  deskAsk.context.isLocalModelIndicatorReady = () => true;
  askCalls = [];
  const askCloud = await ask();
  test.assert(askCalls.map((call) => call.name).join() === "endfield.ask" && askCloud.answer === "server answer"
    && !JSON.stringify(askCloud).includes(secretBase),
    "endfield.ask with cloud active calls the server ask only, and the reply names no base URL");
  deskAsk.context.cloudConfig = { active: false };
  askCalls = [];
  const askLocal = await ask();
  test.assert(askCalls.map((call) => call.name).join() === "endfield.search" && askLocal.answer === "local answer"
    && askLocal.ai_system6_metrics?.provider === "lmstudio",
    "endfield.ask with a ready local model searches, then answers locally");
  searchResults = [];
  askCalls = [];
  const askEmpty = await ask();
  test.assert(askCalls.map((call) => call.name).join() === "endfield.search" && askEmpty.answer === "NO-EVIDENCE"
    && askEmpty.ai_system6_metrics?.finish_reason === "no_evidence",
    "endfield.ask without evidence gives the feature's no-evidence answer");
  searchResults = [{ missionTitle: "m", text: "line", lineIndex: 0 }];
  localAnswer = async () => { throw new Error("context overflow"); };
  askCalls = [];
  const askFallback = await ask();
  test.assert(askCalls.map((call) => call.name).join() === "endfield.search,endfield.ask" && askFallback.answer === "server answer",
    "endfield.ask falls back to the server ask when the local answer fails");
  await askApp.session.dispose();
  askApp.bridge.close();

  // service.cancel: a frame stops its own pending request on the desk; the
  // adapter's network request sees the abort, and the reply says cancelled.
  const deskCancel = createDesk();
  vm.runInContext(servicesSource, deskCancel.context);
  deskCancel.context.cloudConfig = { active: true, provider: "deepseek", model: "m" };
  deskCancel.context.cloudCredentialReady = () => true;
  deskCancel.context.document.querySelector = () => ({ value: "lm-studio" });
  let seenSignal = null;
  deskCancel.context.AISystem6Capabilities = {
    requestService: (name, input) => new Promise((resolve, reject) => {
      seenSignal = input?.init?.signal || null;
      seenSignal?.addEventListener("abort", () => {
        const error = new Error("aborted");
        error.name = "AbortError";
        reject(error);
      });
    }),
  };
  const cancelApp = await connected(deskCancel, {
    capabilities: ["services"],
    services: ["endfield.ask"],
    windowName: "endfieldTerminal",
  });
  const pendingAsk = cancelApp.bridge.call("service.request", { name: "endfield.ask", requestId: "ask-1", params: { query: "q" } });
  await new Promise((resolve) => setTimeout(resolve, 5));
  test.assert(await code(cancelApp.bridge.call("service.request", { name: "endfield.ask", requestId: "ask-1", params: { query: "q" } })) === "invalid",
    "service.request refuses a requestId that is already pending as invalid");
  const cancelled = await cancelApp.bridge.call("service.cancel", { requestId: "ask-1" });
  const askReply = await pendingAsk;
  test.assert(cancelled.cancelled === true && seenSignal?.aborted === true && askReply?.ok === false && askReply.reason === "cancelled",
    "service.cancel aborts the adapter's request and the reply says cancelled");
  const again = await cancelApp.bridge.call("service.cancel", { requestId: "ask-1" });
  test.assert(again.cancelled === false, "service.cancel of a finished or unknown request answers cancelled: false");
  const stillPending = cancelApp.bridge.call("service.request", { name: "endfield.ask", requestId: "ask-2", params: { query: "q" } });
  await new Promise((resolve) => setTimeout(resolve, 5));
  const disposedSignal = seenSignal;
  await cancelApp.session.dispose();
  stillPending.catch(() => {});
  test.assert(disposedSignal?.aborted === true, "disposing the frame aborts its pending service requests");
  cancelApp.bridge.close();
  const noCapCancel = await connected(createDesk(), { capabilities: ["state"] });
  test.assert(await code(noCapCancel.bridge.call("service.cancel", { requestId: "x" })) === "not-permitted",
    "service.cancel without the services capability is not-permitted");
  await noCapCancel.session.dispose();
  noCapCancel.bridge.close();

  // context.publish
  const deskCtx = createDesk();
  const withCtx = await connected(deskCtx, {
    capabilities: ["context"],
    windowName: "endfieldTerminal",
  }, { window: "endfieldTerminal" });
  const published = await withCtx.bridge.call("context.publish", {
    kind: "endfield",
    value: { query: "q", answer: "a", results: [{ n: 1, text: "hit" }] },
  });
  test.assert(published.ok === true
    && deskCtx.host.publishedContext("endfieldTerminal")?.query === "q"
    && deskCtx.host.publishedContext("endfieldTerminal")?.answer === "a",
    "context.publish is accepted for endfield and publishedContext returns the latest");
  test.assert(await code(withCtx.bridge.call("context.publish", {
    kind: "other",
    value: { query: "q" },
  })) === "invalid", "context.publish answers invalid for another kind");
  test.assert(await code(withCtx.bridge.call("context.publish", {
    kind: "endfield",
    value: { query: "x".repeat(300 * 1024) },
  })) === "invalid", "context.publish answers invalid for an oversized value");
  await withCtx.session.dispose();
  test.assert(deskCtx.host.publishedContext("endfieldTerminal") === null,
    "disposal clears published context");
  withCtx.bridge.close();

  const bareCtx = await connected(createDesk(), { capabilities: ["state"] });
  test.assert(await code(bareCtx.bridge.call("context.publish", {
    kind: "endfield",
    value: { query: "q", answer: "", results: [] },
  })) === "not-permitted", "context.publish without the context capability is not-permitted");
  await bareCtx.session.dispose();
  bareCtx.bridge.close();
}

await sibling.session.dispose();
await stranger.session.dispose();
[main, sibling, stranger].forEach((entry) => entry.bridge.close());

// The protocol's own bounds, with no contract-shortened timeouts: the waits a
// hung frame meets are the host's, not the caller's (DOOM's Quit fallback and
// its visible load timeout ride them). The desk's scheduler is watched, and
// every wait it is handed fires at once, so the bounds are read off the calls
// the host makes rather than waited out.
{
  const boundDesk = createDesk();
  const delays = [];
  let fast = true;
  boundDesk.context.setTimeout = (fn, ms, ...rest) => { delays.push(Number(ms) || 0); return setTimeout(fn, fast ? 1 : ms, ...rest); };
  const lonely = boundDesk.host.attach({ frame: { contentWindow: {} }, groupId: "g", appId: "a", windowName: "w", capabilities: [], kitTokens: [] });
  test.assert(delays.at(-1) === 10000, `a frame that never says hello is waited for 10 s, the protocol's hello bound (${delays.at(-1)})`);
  await tick(20);
  test.assert(lonely.status === "failed" && await code(lonely.whenReady()) === "unavailable", "and when that wait runs out the session fails and stops waiting");
  await lonely.dispose();
  fast = false;
  const hung = await connected(boundDesk, { timeouts: undefined });
  fast = true;
  delays.length = 0;
  const waiting = hung.session.whenReady();
  test.assert(delays.at(-1) === 30000, `an app that never says ready is waited for 30 s, the protocol's ready bound (${delays.at(-1)})`);
  test.assert(await code(waiting) === "timeout", "and then the wait ends in a timeout the window can show");
  hung.bridge.handle("lifecycle.suspend", () => new Promise(() => {}));
  hung.bridge.handle("lifecycle.dispose", () => new Promise(() => {}));
  delays.length = 0;
  const away = await hung.session.suspend({ cause: "away" });
  test.assert(delays.includes(3000) && away.ok === false && away.reason === "timeout", `a suspend the app never answers is given up after the protocol's 3 s grace (${delays.join(",")})`);
  delays.length = 0;
  await hung.session.dispose();
  test.assert(delays.includes(3000) && hung.session.status === "disposed", `Quit has the same bounded fallback: a dispose the app never answers is given up after 3 s and the frame still goes (${delays.join(",")})`);
  hung.bridge.close();
}

// Media capability (host audio hub for Pocket Player & Dancer)
{
  const mediaDesk = createDesk();
  test.assert(mediaDesk.host.capabilities.includes("media"), "media joins the host's closed list of capabilities");
  const denied = await connected(mediaDesk, { capabilities: ["state"] });
  test.assert(await code(denied.bridge.call("media.snapshot")) === "not-permitted", "media.snapshot without media capability is not-permitted");
  test.assert(await code(denied.bridge.call("media.command", { action: "toggle-play" })) === "not-permitted", "media.command without media capability is not-permitted");
  denied.bridge.close();
  await denied.session.dispose();

  const allowed = await connected(mediaDesk, { capabilities: ["state", "media"] });
  const snap = await allowed.bridge.call("media.snapshot");
  test.assert(snap && typeof snap === "object" && "playing" in snap, "media.snapshot returns a media state object");
  const beat = await allowed.bridge.call("media.beat");
  test.assert(beat && typeof beat === "object" && "energy" in beat, "media.beat returns beat/energy telemetry");
  allowed.bridge.close();
  await allowed.session.dispose();
}

openPorts.forEach((port) => { try { port.close(); } catch { /* closed */ } });
test.finish();
process.exit(process.exitCode || 0);
