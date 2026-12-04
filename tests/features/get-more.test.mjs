// Get More (work order G.1): the catalogue, the local install API, the desk's
// generated admission and approval sheet.
//
// Everything below runs real code: the server handlers in process against a
// temp user-apps folder and a loopback fixture for the catalogue and its
// dist.zip; extracted-apps.js and the real bridge host in a VM for the
// withheld capability; get-more.js in a VM for the two lists and the approval
// sheet. The public profile is a child process, because the deployment profile
// is read once at module load.
import { spawnSync } from "node:child_process";
import { installHttpApiOrigin } from "../helpers/api-origin-port.mjs";
import { installTrBridge } from "../helpers/i18n-bridge.mjs";
import { installActionsBridge } from "../helpers/actions-bridge.mjs";
import { createRequire } from "node:module";
import { createHash } from "node:crypto";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, statSync, writeFileSync } from "node:fs";
import { bundleDeskModule, readSource, sourceExists } from "../helpers/desk-source.mjs";
import { createServer } from "node:http";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { Readable, Writable } from "node:stream";
import vm from "node:vm";
import { runAppBridgeHost } from "../helpers/app-bridge-host.mjs";

import { createFeatureTest, read, root } from "../helpers/feature-test-harness.mjs";
import { buildCatalog } from "../../tooling/sdk/build-catalog.mjs";
import { runCheck } from "../../packages/ais6-app/src/check.mjs";
import { scanAppTree } from "../../packages/ais6-app/src/boundary.mjs";

const require = createRequire(import.meta.url);
const test = createFeatureTest("get-more");

// The desk modules these worlds run are the real ES modules, compiled once; each world gets them with
// the desk's other modules left to the names the world supplies.
const deskModuleCode = new Map(await Promise.all(["app/core/desk-globals.ts", "app/features/extracted-apps.ts", "app/features/get-more.ts", "app/core/launch-intent.ts"]
  .map(async (path) => [path, `${await bundleDeskModule(path)}\nObject.assign(globalThis, __deskModule);`])));
function runDeskModules(context, ...paths) {
  for (const path of ["app/core/desk-globals.ts", ...paths]) vm.runInContext(deskModuleCode.get(path), context, { filename: path });
}

const SRC_ROOT = tmpdir();
const scratch = mkdtempSync(join(SRC_ROOT, "get-more-test-"));
const userApps = join(scratch, "user-apps");
mkdirSync(userApps, { recursive: true });
process.env.AI_SYSTEM6_USER_APPS_DIR = userApps;

const appsRoute = require("../../apps/server/server/routes/apps.js");
const staticServer = require("../../apps/server/server/static.js");
const extractedApps = require("../../apps/server/server/lib/extracted-apps.js");
const localRequest = require("../../apps/server/server/security/local-request.js");
const { readInstalled } = require("../../apps/server/server/lib/user-apps.js");
const { zipDirectory } = require("../../packages/ais6-app/src/zip.mjs");
const { deflateRawSync } = require("node:zlib");

const cleanups = [];
function cleanupAfter(fn) { cleanups.push(fn); }
cleanupAfter(() => rmSync(scratch, { recursive: true, force: true }));

// ---- fixture app tree and zip ---------------------------------------------

function appTree(dir, { id = "word-count", windowName = "wordCount", capabilities = ["state", "files"], services = [], bridge = true } = {}) {
  mkdirSync(dir, { recursive: true });
  const manifest = {
    id,
    version: "1.0.0",
    protocol: 1,
    kit: ">=1 <2",
    windows: [{
      window: windowName,
      app: windowName,
      entry: "index.html",
      titleKey: "app_title",
      capabilities,
      ...(services.length ? { services } : {}),
      menus: [],
    }],
    strings: { en: { app_title: "Word Count" }, zh: { app_title: "字数便条" } },
  };
  writeFileSync(join(dir, "app.manifest.json"), JSON.stringify(manifest, null, 2));
  writeFileSync(join(dir, "index.html"), "<!doctype html><title>Word Count</title>");
  if (bridge) {
    writeFileSync(join(dir, "ais6-bridge.js"), readSource(join(root, "packages/app-kit/ais6-bridge.js")));
    writeFileSync(join(dir, "kit.css"), readSource(join(root, "packages/app-kit/kit.css")));
  }
  return dir;
}

const cleanTree = appTree(join(scratch, "clean"));
const cleanZip = zipDirectory(cleanTree);
const cleanSha = createHash("sha256").update(cleanZip).digest("hex");

const noBridgeTree = appTree(join(scratch, "no-bridge"), { bridge: false });
const noBridgeZip = zipDirectory(noBridgeTree);
const builtInTree = appTree(join(scratch, "builtin-id"), { id: "doom", windowName: "doom" });
const builtInZip = zipDirectory(builtInTree);

// A zip with arbitrary entry names and modes, for the traversal and link
// refusals (zipDirectory cannot produce either).
function makeZip(entries) {
  const locals = [];
  const centrals = [];
  let offset = 0;
  for (const entry of entries) {
    const name = Buffer.from(entry.path, "utf8");
    const data = Buffer.from(entry.data || "");
    const payload = deflateRawSync(data);
    const method = 8;
    const crc = (() => {
      let value = 0xffffffff;
      for (const byte of data) {
        value ^= byte;
        for (let bit = 0; bit < 8; bit += 1) value = value & 1 ? 0xedb88320 ^ (value >>> 1) : value >>> 1;
      }
      return (value ^ 0xffffffff) >>> 0;
    })();
    const local = Buffer.alloc(30);
    local.writeUInt32LE(0x04034b50, 0);
    local.writeUInt16LE(20, 4);
    local.writeUInt16LE(method, 8);
    local.writeUInt32LE(crc, 14);
    local.writeUInt32LE(payload.length, 18);
    local.writeUInt32LE(data.length, 22);
    local.writeUInt16LE(name.length, 26);
    locals.push(local, name, payload);
    const central = Buffer.alloc(46);
    central.writeUInt32LE(0x02014b50, 0);
    central.writeUInt16LE(0x0314, 4);
    central.writeUInt16LE(20, 6);
    central.writeUInt16LE(method, 10);
    central.writeUInt32LE(crc, 16);
    central.writeUInt32LE(payload.length, 20);
    central.writeUInt32LE(data.length, 24);
    central.writeUInt16LE(name.length, 28);
    central.writeUInt32LE(entry.mode ? (entry.mode << 16) >>> 0 : 0, 38);
    central.writeUInt32LE(offset, 42);
    centrals.push(central, name);
    offset += 30 + name.length + payload.length;
  }
  const central = Buffer.concat(centrals);
  const eocd = Buffer.alloc(22);
  eocd.writeUInt32LE(0x06054b50, 0);
  eocd.writeUInt16LE(entries.length, 8);
  eocd.writeUInt16LE(entries.length, 10);
  eocd.writeUInt32LE(central.length, 12);
  eocd.writeUInt32LE(offset, 16);
  return Buffer.concat([...locals, central, eocd]);
}

const traversalZip = makeZip([{ path: "../evil.txt", data: "no" }, { path: "index.html", data: "no" }]);
const linkZip = makeZip([{ path: "link.txt", data: "/etc/passwd", mode: 0o120777 }]);

// ---- request/response fakes ----------------------------------------------

function request(body) {
  const payload = Buffer.from(JSON.stringify(body));
  const req = Readable.from([payload]);
  req.method = "POST";
  req.headers = { "content-type": "application/json", "content-length": String(payload.length) };
  return req;
}

function capture() {
  const captured = { status: 0, headers: {}, body: "" };
  const res = {
    destroyed: false,
    writableEnded: false,
    setHeader(name, value) { captured.headers[name] = value; },
    writeHead(status, headers) { captured.status = status; Object.assign(captured.headers, headers || {}); },
    end(body) { captured.body = String(body ?? ""); res.writableEnded = true; },
    once() {},
    on() {},
  };
  return { res, captured };
}

async function call(handler, body) {
  const { res, captured } = capture();
  await handler(request(body), res);
  let json = null;
  try { json = JSON.parse(captured.body); } catch { json = null; }
  return { status: captured.status, json, body: captured.body };
}

function get(pathname) {
  return new Promise((resolve) => {
    const req = Object.assign(Readable.from([]), { url: pathname, method: "GET", headers: { host: "desk.test" } });
    const chunks = [];
    const res = new Writable({ write(chunk, _encoding, done) { chunks.push(chunk); done(); } });
    let status = 0;
    let headers = {};
    res.writeHead = (code, values) => { status = code; headers = { ...headers, ...(values || {}) }; return res; };
    res.setHeader = (name, value) => { headers[name] = value; };
    res.headersSent = false;
    res.on("finish", () => resolve({ status: status || res.statusCode, headers, body: Buffer.concat(chunks).toString() }));
    const end = res.end.bind(res);
    res.end = (...args) => { end(...args); };
    staticServer.handleStatic(req, res);
  });
}

function bundle(data) {
  return { bundle: { kind: "zip", data: Buffer.from(data).toString("base64") } };
}

// ---- the catalogue fixture on loopback ------------------------------------

const catalogState = {
  catalog: null,
};
const fixtureServer = createServer((req, res) => {
  if (req.url === "/catalog.json") {
    res.writeHead(200, { "Content-Type": "application/json" });
    res.end(JSON.stringify(catalogState.catalog));
    return;
  }
  if (req.url === "/dist.zip") {
    res.writeHead(200, { "Content-Type": "application/zip", "Content-Length": cleanZip.length });
    res.end(cleanZip);
    return;
  }
  res.writeHead(404).end();
});
await new Promise((resolve) => fixtureServer.listen(0, "127.0.0.1", resolve));
const fixturePort = fixtureServer.address().port;
cleanupAfter(() => fixtureServer.close());
process.env.AI_SYSTEM6_CATALOG_URL = `http://127.0.0.1:${fixturePort}/catalog.json`;

const catalogEntry = (overrides = {}) => ({
  id: "word-count",
  name: { en: "Word Count", zh: "字数便条" },
  summary: { en: "Counts the words you keep.", zh: "数一数你留下的字。" },
  repo: "surfine/word-count",
  tag: "v1.0.0",
  version: "1.0.0",
  licence: "MIT",
  dist: { url: `http://127.0.0.1:${fixturePort}/dist.zip`, bytes: cleanZip.length, sha256: cleanSha },
  protocol: 1,
  kit: ">=1 <2",
  capabilities: ["state", "files"],
  services: [],
  icon: null,
  builtIn: false,
  ...overrides,
});
catalogState.catalog = { catalogVersion: 1, apps: [catalogEntry()] };

// ---- the server: catalogue install end to end ----------------------------

{
  const staged = await call(appsRoute.handleAppsInstall, { catalogId: "word-count" });
  test.assert(staged.status === 200 && staged.json?.ok === true && staged.json?.id === "word-count",
    `a catalogue app stages after its bytes and SHA-256 check (${staged.status} ${staged.json?.code || "ok"})`);
  test.assert(staged.json.capabilities.join(",") === "state,files" && staged.json.services.length === 0,
    "the stage reports the capabilities and services the manifest asks for");
  test.assert(staged.json.checks?.every((section) => !section.problems.length), "the staged tree passed runCheck");

  // Nothing is installed before the writer confirms.
  const before = readInstalled(userApps);
  test.assert(before.apps.length === 0, "staging alone installs nothing");

  const confirmed = await call(appsRoute.handleAppsInstallConfirm, {
    stagingId: staged.json.stagingId,
    capabilities: ["state"],
    services: [],
  });
  test.assert(confirmed.status === 200 && confirmed.json?.installed === true, "confirm installs the staged tree");
  const record = readInstalled(userApps).apps.find((entry) => entry.id === "word-count");
  test.assert(record && record.source === "catalog" && record.capabilities.join(",") === "state",
    "installed.json records the catalogue source and only the approved capability");
  test.assert(/^[a-f0-9]{64}$/.test(String(record.sha256 || "")), "installed.json records the tree's SHA-256");
  test.assert(sourceExists(join(userApps, "word-count", "app.manifest.json")), "the tree moved into the user apps folder");

  const installed = await call(appsRoute.handleAppsInstalled, {});
  const listed = installed.json.apps.find((entry) => entry.id === "word-count");
  test.assert(listed && listed.builtIn === false && listed.source === "catalog" && listed.windows[0].window === "wordCount",
    "GET /api/apps/installed lists the user app with its manifest windows");
  test.assert(installed.json.apps.some((entry) => entry.id === "doom" && entry.builtIn === true),
    "GET /api/apps/installed lists the built-ins from the lock as builtIn");

  const served = await get("/apps/word-count/index.html");
  test.assert(served.status === 200 && served.headers["Content-Security-Policy"] === staticServer.USER_APP_POLICY,
    "a user app is served at /apps/<id>/ with the sandboxed policy");
  test.assert(staticServer.USER_APP_POLICY === `${extractedApps.BASE_POLICY}; sandbox allow-scripts allow-downloads allow-forms`,
    "the user-app policy is BASE_POLICY plus exactly the three frame flags, never allow-same-origin");
  test.assert(served.headers["Access-Control-Allow-Origin"] === "*" && served.headers["Cross-Origin-Resource-Policy"] === "cross-origin",
    "a user app's file is CORS/CORP-readable by its own opaque origin");
  test.assert((await get("/apps/word-count/../../package.json")).status === 404, "a user app path cannot climb out of its tree");

  // A built-in keeps its lock policy and gets no CORS header: the sandbox is
  // for installed apps only.
  const lockPath = join(root, "apps/desktop/apps.lock.json");
  const typecycleCsp = extractedApps.extractedAppFor("apps/typecycle/index.html", lockPath)?.csp;
  const builtIn = await get("/apps/typecycle/index.html");
  test.assert(builtIn.status === 200 && builtIn.headers["Content-Security-Policy"] === typecycleCsp && !/sandbox/.test(typecycleCsp),
    "a built-in is still served with its pinned lock CSP");
  test.assert(!builtIn.headers["Access-Control-Allow-Origin"] && !builtIn.headers["Cross-Origin-Resource-Policy"],
    "a built-in's files get no CORS/CORP header");
  const kitCss = await get("/apps/_kit/kit.css");
  test.assert(kitCss.status === 200 && kitCss.headers["Cross-Origin-Resource-Policy"] === "cross-origin" && !kitCss.headers["Access-Control-Allow-Origin"],
    "the public appearance kit stylesheet is CORP-readable by a sandboxed app, with no CORS needed");
  const font = await get("/system.css-reference/fonts/ChicagoFLF.woff2");
  test.assert(font.status === 200 && font.headers["Access-Control-Allow-Origin"] === "*" && font.headers["Cross-Origin-Resource-Policy"] === "cross-origin",
    "the desk's public era fonts are CORS/CORP-readable by a sandboxed app");

  const removed = await call(appsRoute.handleAppsRemove, { id: "word-count" });
  test.assert(removed.status === 200 && removed.json?.ok === true, "a user app can be removed");
  test.assert((await get("/apps/word-count/index.html")).status === 404, "after removal /apps/<id>/ answers 404");
  test.assert(readInstalled(userApps).apps.length === 0, "after removal installed.json is empty");
}

// ---- the server: refusals ------------------------------------------------

{
  catalogState.catalog = { catalogVersion: 1, apps: [catalogEntry({ dist: { ...catalogEntry().dist, sha256: "0".repeat(64) } })] };
  const mismatch = await call(appsRoute.handleAppsInstall, { catalogId: "word-count" });
  test.assert(mismatch.status === 400 && mismatch.json?.code === "hash_mismatch",
    "a catalogue download whose SHA-256 does not match is refused (hash_mismatch)");
  catalogState.catalog = { catalogVersion: 1, apps: [catalogEntry()] };
}

{
  const failed = await call(appsRoute.handleAppsInstall, bundle(noBridgeZip));
  test.assert(failed.status === 400 && failed.json?.code === "check_failed",
    "a bundle that fails runCheck is refused (check_failed)");
  test.assert(readInstalled(userApps).apps.length === 0, "a refused bundle installs nothing");
}

{
  const builtIn = await call(appsRoute.handleAppsInstall, bundle(builtInZip));
  test.assert(builtIn.status === 403 && builtIn.json?.code === "builtin_protected",
    "a bundle that takes a built-in's id is refused (builtin_protected)");
  const removal = await call(appsRoute.handleAppsRemove, { id: "doom" });
  test.assert(removal.status === 403 && removal.json?.code === "builtin_protected",
    "removing a built-in is refused (builtin_protected)");
}

{
  const staged = await call(appsRoute.handleAppsInstall, bundle(cleanZip));
  test.assert(staged.status === 200, "a clean unpublished bundle stages");
  const overreach = await call(appsRoute.handleAppsInstallConfirm, {
    stagingId: staged.json.stagingId,
    capabilities: ["state", "model"],
    services: [],
  });
  test.assert(overreach.status === 400 && overreach.json?.code === "capability_not_requested",
    "approving a capability the manifest never asked for is refused (capability_not_requested)");
  const noServicesCap = await call(appsRoute.handleAppsInstallConfirm, {
    stagingId: staged.json.stagingId,
    capabilities: ["state"],
    services: ["not.a.service"],
  });
  test.assert(noServicesCap.status === 400 && noServicesCap.json?.code === "capability_not_requested",
    "approving a service the app never asked for is refused");

  for (const [name, zip] of [["..", traversalZip], ["a link", linkZip]]) {
    const refused = await call(appsRoute.handleAppsInstall, {
      bundle: { kind: "zip", data: Buffer.from(zip).toString("base64") },
    });
    test.assert(refused.status === 400 && refused.json?.code === "bundle_invalid",
      `a zip with ${name} is refused (bundle_invalid)`);
  }
  const cleaned = await call(appsRoute.handleAppsInstallConfirm, {
    stagingId: staged.json.stagingId,
    capabilities: ["state"],
    services: [],
  });
  test.assert(cleaned.status === 200, "the staged app can still be approved after refused overreaches");
  await call(appsRoute.handleAppsRemove, { id: "word-count" });
}

// ---- the desk: an unapproved capability never reaches the bridge ----------

{
  const element = (tag) => {
    const el = {
      tag, attrs: {}, children: [], classes: new Set(), style: { setProperty() {} }, textContent: "", className: "",
      classList: {
        contains: (name) => el.classes.has(name),
        add: (name) => { el.classes.add(name); fire(); },
        remove: (name) => { el.classes.delete(name); fire(); },
      },
      setAttribute(key, value) { el.attrs[key] = String(value); },
      appendChild(child) { el.children.push(child); child.parent = el; return child; },
      append(...children) { children.forEach((child) => el.appendChild(child)); },
      remove() { if (el.parent) el.parent.children = el.parent.children.filter((item) => item !== el); },
      contains: (child) => el.children.includes(child),
      querySelector(selector) {
        if (selector === "[data-extracted-status]") return el.statusEl || null;
        if (selector === "iframe") return el.children.find((child) => child.tag === "iframe") || null;
        return null;
      },
    };
    return el;
  };
  let observer = null;
  const fire = () => observer && observer();
  const win = element("section");
  win.classes.add("is-hidden");
  win.applicationPane = element("div");
  const captured = [];
  const ctx = vm.createContext({
    console, setTimeout, clearTimeout, URLSearchParams,
    document: { querySelector: (selector) => (selector.includes('data-window="wordCount"') ? win : null), createElement: element, documentElement: element("html") },
    MutationObserver: class { constructor(callback) { this.callback = callback; } observe(target) { if (target === win) observer = this.callback; } },
    fetch: async () => ({
      ok: true,
      json: async () => ({
        version: "1.0.0",
        windows: [{ window: "wordCount", app: "wordCount", titleKey: "app_title", entry: "index.html", capabilities: ["state", "files"], services: [], menus: [] }],
        strings: { en: { app_title: "Word Count" }, zh: { app_title: "字数便条" } },
      }),
    }),
    loadClassicScriptOnce: async () => {}, loadStylesheetOnce: async () => {},
    t: (key) => key, currentLanguage: "en", setStatus: () => {},
  })
installTrBridge(ctx);;
  ctx.window = ctx;
  ctx.AISystem6Admissions = {
    windowRecord: () => ({
      extracted: "word-count",
      app: "wordCount",
      userApp: { id: "word-count", source: "unpublished", capabilities: ["state"], services: [] },
    }),
  };
  ctx.AISystem6ApplicationShell = { createWindow: () => win };
  ctx.AISystem6AppBridgeHost = {
    importLegacyState: async () => null, importLegacySources: async () => null, importLegacyStores: async () => null, broadcastLanguage() {},
    attach: (options) => { captured.push(options); return { status: "ready", suspend: async () => ({}), resume: async () => {}, dispose: async () => {}, menuState: () => ({}), commandAvailable: () => false, commandChecked: () => false, command: async () => ({ handled: false }) }; },
  };
  runDeskModules(ctx, "app/features/extracted-apps.ts");
  const frames = ctx.AISystem6AppFrames;
  await frames.ensure("wordCount");
  win.classes.delete("is-hidden");
  fire();
  await new Promise((resolve) => setTimeout(resolve, 5));
  const options = captured[0] || {};
  test.assert(JSON.stringify(options.capabilities) === JSON.stringify(["state"]) && JSON.stringify(options.withhold) === JSON.stringify(["files"]),
    "extracted-apps passes only the approved capability and withholds the rest");

  // The real bridge host, with those options, grants only state.
  const hostContext = vm.createContext({ console, setTimeout, clearTimeout, location: { origin: "http://desk.test" }, MessageChannel: require("node:worker_threads").MessageChannel })
installTrBridge(hostContext);;
  hostContext.window = hostContext;
  hostContext.addEventListener = () => {};
  runAppBridgeHost(hostContext);
  const session = hostContext.AISystem6AppBridgeHost.attach({
    frame: {},
    groupId: "word-count",
    appId: "wordCount",
    windowName: "wordCount",
    capabilities: options.capabilities,
    withhold: options.withhold,
    services: options.services,
  });
  test.assert(JSON.stringify(session.capabilities) === JSON.stringify(["state"]),
    "the bridge host grants the approved capability and refuses the withheld one");
  session.dispose();
}

// ---- the desk: Get More's two lists and the approval sheet (in a VM) ------

function deskHarness({ publicDeployment = false } = {}) {
  const listeners = {};
  const grid = {
    innerHTML: "",
    listeners: {},
    addEventListener(type, handler) { (this.listeners[type] ||= []).push(handler); },
    querySelector() { return null; },
  };
  const count = { textContent: "" };
  const win = { querySelector: (selector) => (selector === ".details-bar > span:first-child" ? count : null) };
  const localListeners = {};
  function fakeElement() {
    return {
      className: "", innerHTML: "", open: false, hidden: false, textContent: "", disabled: false,
      listeners: {},
      setAttribute() {}, removeAttribute() {},
      addEventListener(type, handler) { (this.listeners[type] ||= []).push(handler); },
      showModal() { this.open = true; },
      close() { this.open = false; },
    };
  }
  const confirmButton = fakeElement();
  const cancelButton = fakeElement();
  const errorLine = fakeElement();
  const sheet = fakeElement();
  sheet.querySelector = (selector) => {
    if (selector.includes("data-get-more-confirm")) return confirmButton;
    if (selector.includes("data-get-more-cancel")) return cancelButton;
    if (selector.includes("get-more-sheet-error")) return errorLine;
    if (selector.includes("data-get-more-services")) return { querySelectorAll: () => [] };
    if (selector.includes("data-get-more-caps")) return fakeElement();
    return null;
  };
  sheet.querySelectorAll = (selector) => {
    if (selector.includes("data-get-more-caps") && selector.includes(":checked")) return [{ value: "state" }, { value: "files" }];
    return [];
  };
  const posted = [];
  const actions = [];
  const approvals = {};
  const fetched = [];
  const installedReply = {
    ok: true,
    apps: [
      { id: "doom", builtIn: true, source: "builtin", version: "1.0.0", name: { en: "DOOM", zh: "DOOM" } },
      { id: "word-count", builtIn: false, source: "catalog", version: "1.0.0", name: { en: "Word Count", zh: "字数便条" }, capabilities: ["state"], windows: [] },
    ],
    pending: [{ stagingId: "11111111-1111-1111-1111-111111111111", id: "waiting", version: "0.1.0", name: { en: "Waiting App", zh: "等待" }, capabilities: ["state"], services: [], checks: [] }],
  };
  const catalogReply = {
    ok: true,
    catalogVersion: 1,
    apps: [{
      id: "word-count", name: { en: "Word Count", zh: "字数便条" }, summary: { en: "Counts words.", zh: "数字数。" },
      version: "1.0.0", licence: "MIT", capabilities: ["state", "files"], services: [], builtIn: false,
    }, {
      id: "new-app", name: { en: "New App", zh: "新应用" }, summary: { en: "Something new.", zh: "新东西。" },
      version: "1.0.0", licence: "MIT", capabilities: ["state", "files"], services: [], builtIn: false,
    }],
  };
  const fetchStub = async (url) => {
    fetched.push(url);
    if (url === "/api/apps/installed") return { ok: true, status: 200, json: async () => installedReply };
    if (url === "/api/apps/catalog") return { ok: true, status: 200, json: async () => catalogReply };
    if (url === "/api/apps/install") {
      return {
        ok: true,
        status: 200,
        json: async () => ({
          ok: true, stagingId: "22222222-2222-2222-2222-222222222222", id: "new-app", version: "1.0.0",
          source: "catalog", name: { en: "New App", zh: "新应用" }, capabilities: ["state", "files"], services: [],
          checks: [{ name: "manifest", problems: [], warnings: [] }], windows: [{ window: "newApp" }],
        }),
      };
    }
    if (url === "/api/apps/install/confirm" || url === "/api/apps/remove") {
      return { ok: true, status: 200, json: async () => ({ ok: true, installed: true, app: { id: "new-app" } }) };
    }
    return { ok: false, status: 404, json: async () => ({ ok: false, code: "not_found" }) };
  };
  const html = (strings, ...values) => {
    const escape = (value) => String(value).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
    const valueOf = (value) => {
      if (value == null) return "";
      if (Array.isArray(value)) return value.map(valueOf).join("");
      if (value && typeof value === "object" && typeof value.safeHtml === "string") return value.safeHtml;
      return escape(value);
    };
    return strings.map((part, index) => part + (index < values.length ? valueOf(values[index]) : "")).join("");
  };
  html.raw = (value) => ({ safeHtml: Array.isArray(value) ? value.map((part) => String(part ?? "")).join("") : String(value ?? "") });
  const context = vm.createContext({
    console, setTimeout, clearTimeout, btoa: (value) => Buffer.from(value, "binary").toString("base64"),
    currentLanguage: "en",
    document: {
      documentElement: { dataset: { deploymentProfile: publicDeployment ? "public" : "local" } },
      body: { appendChild() {} },
      createElement: () => sheet,
    },
    html, escapeHtml: (value) => String(value ?? "").replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;"),
    renderSystemIcon: () => '<span class="sys-icon"></span>',
    fetch: fetchStub,
    t: (key, ...args) => (key === "items_count" ? `${args[0]} items` : key),
    AISystem6Admissions: {
      windowRecord: () => null,
    },
    AISystem6UserApps: {
      extractedBuiltIns: () => [{ id: "doom", label: "DOOM", icon: "doom" }, { id: "plaintext", label: "明文", icon: "mingwen" }],
      refresh: async () => null,
      load: async () => null,
      // The hosted desk's store (user-apps.js): what this deployment serves
      // and what the visitor approved. No /api route is involved.
      hosted: {
        enabled: async () => publicDeployment,
        catalog: async () => catalogReply.apps.map((app) => ({ ...app, windows: [{ window: `${app.id}Window` }] })),
        installed: async () => catalogReply.apps.filter((app) => approvals[app.id]).map((app) => ({ ...app, windows: [] })),
        approve: (id, capabilities, services) => { approvals[id] = { capabilities, services }; },
        forget: (id) => { delete approvals[id]; },
      },
    },
    handleAction: async (action) => { actions.push(action); },
    openWindow: (name) => { actions.push(`window:${name}`); },
    AISystem6WindowManager: { openWindow: (name) => { actions.push(`window:${name}`); } },
    AISystem6PublicAccess: { getCapabilities: async () => ({ public_deployment: publicDeployment }) },
    CustomEvent: class { constructor(type, options) { this.type = type; this.detail = options?.detail; } },
    dispatchEvent: () => true,
  });
  context.window = context;
  installActionsBridge(context);
  installHttpApiOrigin(context);
  runDeskModules(context, "app/features/get-more.ts");
  return {
    context, grid, win, count, posted, actions, approvals, fetched, confirmButton, cancelButton, sheet, localListeners,
    async render() { await context.AISystem6GetMore.render(win, grid); },
    click(action, data = {}) {
      const button = { dataset: { getMoreAction: action, ...data } };
      const event = { target: { closest: (selector) => (selector === "[data-get-more-action]" ? button : null) } };
      for (const handler of grid.listeners.click || []) handler(event);
    },
  };
}

{
  const desk = deskHarness();
  await desk.render();
  const htmlOut = desk.grid.innerHTML;
  test.assert(htmlOut.includes("get-more-installed") && htmlOut.includes("get-more-available"),
    "Get More draws an Installed and an Available section");
  test.assert(htmlOut.includes("data-get-more-app=\"doom\"") && htmlOut.includes("data-get-more-app=\"word-count\""),
    "Installed lists a built-in and a user app")
  test.assert(/data-get-more-app="doom"[\s\S]*?data-get-more-app="word-count"/.test(htmlOut)
    && !/data-get-more-app="doom"[\s\S]*?data-get-more-action="remove"[^>]*>[^<]*<\/button>[\s\S]*?data-get-more-app="word-count"/.test(htmlOut),
    "a built-in carries no Remove button and a user app does");
  test.assert(htmlOut.includes("data-get-more-action=\"install\" data-get-more-catalog-id=\"new-app\""),
    "Available offers an Install button for a catalogue app not installed");
  test.assert(htmlOut.includes("data-get-more-action=\"review\""), "a CLI staging waits for Review in Get More");
  test.assert(desk.count.textContent === "4 items", `the details bar counts the lists (${desk.count.textContent})`);

  // The approval sheet: staging happens first; the capability list is what the
  // writer approves, and the confirm call is the only install.
  desk.click("install", { getMoreCatalogId: "new-app" });
  await new Promise((resolve) => setTimeout(resolve, 5));
  test.assert(desk.sheet.innerHTML.includes("data-get-more-caps") && desk.sheet.innerHTML.includes("value=\"state\"") && desk.sheet.innerHTML.includes("value=\"files\""),
    "the approval sheet lists the capabilities the staged app asks for");
  test.assert(desk.confirmButton.listeners.click?.length === 1, "the approval sheet has one confirm action");
  await desk.confirmButton.listeners.click[0]();
  test.assert(desk.sheet.innerHTML.includes("get-more-sheet-title"), "the approval sheet stayed a desk dialog");
}

// ---- the hosted desk (ruling S16) ------------------------------------------
// The web desk serves the catalogue's apps itself. Getting one asks for the
// same approval and records it in the browser; no install route is called.
{
  const desk = deskHarness({ publicDeployment: true });
  await desk.render();
  let htmlOut = desk.grid.innerHTML;
  test.assert(htmlOut.includes("data-get-more-action=\"install\" data-get-more-catalog-id=\"new-app\""),
    "the web desk offers Install for an app this deployment hosts");
  test.assert(htmlOut.includes("get_more_from_mac") && !htmlOut.includes("data-get-more-bundle"),
    "the web desk has no Choose for an unpublished app and says that needs the Mac desk");
  test.assert(htmlOut.includes("data-get-more-app=\"doom\"") && !htmlOut.includes("data-get-more-action=\"remove\""),
    "the web desk lists the built-ins and offers no Remove for them");
  desk.click("install", { getMoreCatalogId: "new-app" });
  await new Promise((resolve) => setTimeout(resolve, 5));
  test.assert(desk.sheet.innerHTML.includes("value=\"state\"") && desk.sheet.innerHTML.includes("get_more_approve") && desk.sheet.innerHTML.includes("get_more_hosted_note"),
    "the web desk asks for the same approval before an app is got, and says nothing is downloaded");
  test.assert(!desk.approvals["new-app"], "nothing is recorded before the visitor approves");
  await desk.confirmButton.listeners.click[0]();
  test.assert(JSON.stringify(desk.approvals["new-app"]?.capabilities) === JSON.stringify(["state", "files"]),
    "approving records exactly the capabilities the visitor left ticked");
  test.assert(!desk.fetched.some((url) => String(url).startsWith("/api/apps/")),
    `the web desk calls no /api/apps route at all (${JSON.stringify(desk.fetched)})`);
  htmlOut = desk.grid.innerHTML;
  test.assert(htmlOut.includes("data-get-more-app=\"new-app\"") && htmlOut.includes("data-get-more-action=\"remove\" data-get-more-id=\"new-app\""),
    "an app the visitor got is listed as installed and can be removed");
}

// ---- /go/<id> for an app that is not built in ------------------------------
{
  const linked = (id) => {
    const desk = deskHarness();
    desk.context.AISystem6Admissions.windowForUserApp = () => "";
    // Applications is not open yet: the link opens it on Get More.
    desk.context.handleAction = async (action) => {
      desk.actions.push(action);
      if (action === "open-applications-folder-path:getMore") await desk.render();
    };
    return desk.context.AISystem6GetMore.openFromLink(id).then(() => new Promise((resolve) => setTimeout(() => resolve(desk), 5)));
  };
  const desk = await linked("new-app");
  test.assert(desk.actions[0] === "window:applications" && desk.actions[1] === "open-applications-folder-path:getMore",
    `a link to an app that is not here opens Applications on Get More (${JSON.stringify(desk.actions)})`);
  test.assert(desk.sheet.innerHTML.includes("get_more_get_and_open") && desk.sheet.innerHTML.includes("value=\"state\""),
    "the link asks once, on the approval sheet, and its button says it will open the app");
  test.assert(!desk.actions.includes("open-user-app:new-app"), "the app does not open before the approval");
  await desk.confirmButton.listeners.click[0]();
  test.assert(desk.actions.at(-1) === "open-user-app:new-app", "approving on the link's sheet opens the app");

  const here = deskHarness();
  here.context.AISystem6Admissions.windowForUserApp = (id) => (id === "word-count" ? "wordCount" : "");
  await here.context.AISystem6GetMore.openFromLink("word-count");
  test.assert(JSON.stringify(here.actions) === JSON.stringify(["open-user-app:word-count"]),
    `a link to an app already here opens it and nothing else (${JSON.stringify(here.actions)})`);

  const missing = await linked("no-such-app");
  test.assert(missing.grid.innerHTML.includes("get_more_link_missing") && !missing.actions.some((action) => action.startsWith("open-user-app")),
    "a link to an id the catalogue does not have says so and opens nothing");
}

// ---- the hostile fixture is a real app the desk's own checks accept -------

{
  const dir = join(root, "tests/fixtures/get-more/hostile-app");
  const checked = runCheck(dir);
  const problems = checked.sections.flatMap((section) => section.problems);
  test.assert(checked.ok && problems.length === 0,
    `the hostile fixture passes every desk check a local install runs${problems.length ? ` (${problems.join(" / ")})` : ""}`);
  test.assert(scanAppTree(dir).length === 0,
    "the hostile fixture passes the bridge-only source scan: its property names are built at run time, as a hostile author would");
  test.assert(sourceExists(join(dir, "app.manifest.json")) && sourceExists(join(dir, "ais6-bridge.js")) && sourceExists(join(dir, "index.html")),
    "the hostile fixture is a built tree with a manifest, the kit and a page");
  test.assert(readSource(join(dir, "ais6-bridge.js")).equals(readSource(join(root, "packages/app-kit/ais6-bridge.js")))
    && readSource(join(dir, "kit.css")).equals(readSource(join(root, "packages/app-kit/kit.css"))),
  "the hostile fixture carries the current kit byte for byte");
}

// ---- a user app's frame is sandboxed; a built-in's frame is not -----------

{
  // Runs the real extracted-apps module in a VM for the two admissions. The
  // manifest fetch and the bridge host are stubs: what is asserted is the
  // frame the module creates and the options it hands the host.
  async function frameFor({ admission, windowName, appId, groupId }) {
    let observer = null;
    const fire = () => observer && observer();
    const element = (tag) => {
      const el = {
        tag, attrs: {}, children: [], classes: new Set(), style: { setProperty() {} }, textContent: "", className: "",
        classList: {
          contains: (name) => el.classes.has(name),
          add: (name) => { el.classes.add(name); fire(); },
          remove: (name) => { el.classes.delete(name); fire(); },
        },
        setAttribute(key, value) { el.attrs[key] = String(value); },
        appendChild(child) { el.children.push(child); child.parent = el; return child; },
        append(...children) { children.forEach((child) => el.appendChild(child)); },
        remove() { if (el.parent) el.parent.children = el.parent.children.filter((item) => item !== el); },
        contains: (child) => el.children.includes(child),
        querySelector(selector) {
          if (selector === "[data-extracted-status]") return el.statusEl || null;
          if (selector === "iframe") return el.children.find((child) => child.tag === "iframe") || null;
          return null;
        },
      };
      return el;
    };
    const win = element("section");
    win.classes.add("is-hidden");
    win.applicationPane = element("div");
    const captured = [];
    const ctx = vm.createContext({
      console, setTimeout, clearTimeout, URLSearchParams,
      document: {
        querySelector: (selector) => (selector.includes(`data-window="${windowName}"`) ? win : null),
        createElement: element,
        documentElement: element("html"),
      },
      MutationObserver: class { constructor(callback) { this.callback = callback; } observe(target) { if (target === win) observer = this.callback; } },
      fetch: async () => ({
        ok: true,
        json: async () => ({
          version: "1.0.0",
          windows: [{ window: windowName, app: appId, titleKey: "app_title", entry: "index.html", capabilities: ["state"], services: [], menus: [] }],
          strings: { en: { app_title: "Test App" }, zh: { app_title: "測試應用" } },
        }),
      }),
      loadClassicScriptOnce: async () => {}, loadStylesheetOnce: async () => {},
      t: (key) => key, currentLanguage: "en", setStatus: () => {},
    })
installTrBridge(ctx);;
    ctx.window = ctx;
    ctx.AISystem6Admissions = { windowRecord: (name) => (name === windowName ? admission : null) };
    ctx.AISystem6ApplicationShell = { createWindow: () => win };
    ctx.AISystem6AppBridgeHost = {
      importLegacyState: async () => null, importLegacySources: async () => null, importLegacyStores: async () => null, broadcastLanguage() {},
      attach: (options) => {
        captured.push(options);
        return { status: "ready", suspend: async () => ({}), resume: async () => {}, dispose: async () => {}, menuState: () => ({}), commandAvailable: () => false, commandChecked: () => false, command: async () => ({ handled: false }) };
      },
    };
    runDeskModules(ctx, "app/features/extracted-apps.ts");
    await ctx.AISystem6AppFrames.ensure(windowName);
    win.classes.delete("is-hidden");
    fire();
    await new Promise((resolve) => setTimeout(resolve, 20));
    return {
      frame: win.applicationPane.children.find((child) => child.tag === "iframe") || null,
      options: captured[0] || {},
      sandbox: ctx.AISystem6AppFrames.userAppSandbox,
    };
  }

  const user = await frameFor({
    admission: { extracted: "hostile-app", app: "hostileApp", userApp: { id: "hostile-app", capabilities: ["state"], services: [] } },
    windowName: "hostileApp", appId: "hostileApp", groupId: "hostile-app",
  });
  test.assert(user.frame?.attrs.sandbox === user.sandbox && user.sandbox === "allow-scripts allow-downloads allow-forms",
    "an app admitted from installed.json gets sandbox=\"allow-scripts allow-downloads allow-forms\"");
  test.assert(!/allow-same-origin|allow-top-navigation|allow-popups-to-escape-sandbox|allow-modals/.test(user.frame?.attrs.sandbox || ""),
    "the user-app frame carries none of the flags that would undo the sandbox");
  test.assert(user.options.sandboxed === true, "the host is told the frame is sandboxed");

  const builtIn = await frameFor({
    admission: { extracted: "typecycle", app: "typecycle" },
    windowName: "typecycle", appId: "typecycle", groupId: "typecycle",
  });
  test.assert(builtIn.frame?.attrs.sandbox === undefined && builtIn.options.sandboxed === false,
    "a built-in frame has no sandbox attribute and the host is not told it is sandboxed");
}

// ---- the bridge hello from the sandboxed frame, by source -----------------

{
  // The real host, driven by real window-message events. A sandboxed frame's
  // messages report origin "null"; the host must answer the frame it created
  // and no other, with target "*" (a specific origin is dropped in a browser).
  const listeners = [];
  const ctx = vm.createContext({
    console, setTimeout, clearTimeout,
    location: { origin: "http://desk.test" },
    document: {
      documentElement: { dataset: { theme: "platinum", colorMode: "dark" } },
      baseURI: "http://desk.test/",
      styleSheets: [],
      createElement: () => ({ classList: { add() {} }, setAttribute() {}, style: {}, appendChild() {}, remove() {}, textContent: "" }),
    },
    matchMedia: () => ({ matches: false }),
    MessageChannel: require("node:worker_threads").MessageChannel,
  })
installTrBridge(ctx);;
  ctx.window = ctx;
  ctx.addEventListener = (type, fn) => { if (type === "message") listeners.push(fn); };
  runAppBridgeHost(ctx);
  const host = ctx.AISystem6AppBridgeHost;
  const deliver = (event) => listeners.slice().forEach((fn) => fn(event));
  const fakeWindow = () => ({
    posted: [],
    postMessage(data, targetOrigin, transfer = []) { this.posted.push({ data, targetOrigin, ports: transfer.length }); },
  });
  const tick = (ms = 20) => new Promise((resolve) => setTimeout(resolve, ms));
  const hello = { ais6: "hello", protocol: 1, appId: "hostileApp", window: "hostileApp" };

  const sandboxed = fakeWindow();
  const sandboxedSession = host.attach({
    frame: { contentWindow: sandboxed }, groupId: "hostile-app", appId: "hostileApp", windowName: "hostileApp",
    capabilities: ["state"], services: [], kitTokens: [], sandboxed: true,
  });
  deliver({ data: hello, origin: "null", source: sandboxed, ports: [] });
  await tick();
  test.assert(sandboxedSession.status === "connected"
    && sandboxed.posted.length === 1
    && sandboxed.posted[0].data.ais6 === "welcome"
    && sandboxed.posted[0].targetOrigin === "*"
    && sandboxed.posted[0].ports === 1,
  "the sandboxed frame's hello is accepted by source and answered with one MessagePort, target \"*\"");

  const stranger = fakeWindow();
  deliver({ data: hello, origin: "null", source: stranger, ports: [] });
  await tick();
  test.assert(sandboxed.posted.length === 1 && sandboxedSession.status === "connected",
    "a hello from any other window is refused, even with the same opaque origin");

  const strict = fakeWindow();
  const strictHello = { ...hello, appId: "typecycle", window: "typecycle" };
  const strictSession = host.attach({
    frame: { contentWindow: strict }, groupId: "typecycle", appId: "typecycle", windowName: "typecycle",
    capabilities: ["state"], services: [], kitTokens: [],
  });
  deliver({ data: strictHello, origin: "null", source: strict, ports: [] });
  await tick();
  test.assert(strict.posted.length === 0 && strictSession.status !== "connected",
    "a built-in frame's hello is still refused when its origin is opaque");
  deliver({ data: strictHello, origin: "http://desk.test", source: strict, ports: [] });
  await tick();
  test.assert(strict.posted.length === 1 && strict.posted[0].targetOrigin === "http://desk.test" && strict.posted[0].ports === 1,
    "a built-in's same-origin hello is welcomed with the exact origin, unchanged");

  await sandboxedSession.dispose();
  await strictSession.dispose();
}

// ---- the /api guard refuses a sandboxed frame, Time Machine still works ---

{
  const policy = localRequest.configuredLocalRequestPolicy(4231);
  const baseHeaders = {
    host: "127.0.0.1:4231",
    origin: "null",
    "sec-fetch-site": "cross-site",
    "sec-fetch-dest": "empty",
  };
  const sandboxedGet = { method: "GET", url: "/api/apps/installed", headers: baseHeaders, socket: { remoteAddress: "127.0.0.1" } };
  const sandboxedPost = { method: "POST", url: "/api/apps/remove", headers: { ...baseHeaders, "content-type": "application/json" }, socket: { remoteAddress: "127.0.0.1" } };
  test.assert(!localRequest.requestOriginIsTrusted(sandboxedGet, policy),
    "a sandboxed frame's GET /api/apps/installed is refused (Sec-Fetch-Site cross-site), even from loopback with Origin null");
  test.assert(!localRequest.requestOriginIsTrusted(sandboxedPost, policy),
    "a sandboxed frame's POST /api/apps/remove is refused");

  const timeMachine = {
    method: "GET",
    url: "/api/time-machine/render",
    headers: { ...baseHeaders, "sec-fetch-dest": "iframe" },
    socket: { remoteAddress: "127.0.0.1" },
  };
  test.assert(localRequest.requestOriginIsTrusted(timeMachine, policy),
    "the Time Machine render-frame exception still passes: cross-site, iframe, its own path");

  const sameOrigin = {
    method: "GET",
    url: "/api/apps/installed",
    headers: { host: "127.0.0.1:4231", origin: "http://127.0.0.1:4231", "sec-fetch-site": "same-origin", "sec-fetch-dest": "empty" },
    socket: { remoteAddress: "127.0.0.1" },
  };
  test.assert(localRequest.requestOriginIsTrusted(sameOrigin, policy),
    "the desk's own same-origin /api call still passes");

  const { res, captured } = capture();
  let handled = false;
  await localRequest.runWithLocalRequestGuard(sandboxedGet, res, policy, async () => { handled = true; });
  test.assert(captured.status === 403 && JSON.parse(captured.body || "{}").code === "untrusted_local_request" && !handled,
    "the guard answers 403 untrusted_local_request and never reaches the route");
}

// ---- catalogue = lock, in both directions --------------------------------

{
  const lockPath = join(root, "apps/desktop/apps.lock.json");
  const sourcesPath = join(root, "packages/app-kit/catalog-sources.json");
  const lock = JSON.parse(readSource(lockPath, "utf8"));
  const sources = JSON.parse(readSource(sourcesPath, "utf8"));
  const catalog = JSON.parse(readSource(join(root, "site/sdk/catalog.json"), "utf8"));

  const pinned = lock.apps.filter((entry) => entry.tag);
  const missing = pinned.filter((entry) => !sources.apps.some((source) => source.id === entry.id));
  test.assert(pinned.length === 12 && missing.length === 0,
    `every pinned app is in the catalogue${missing.length ? ` (missing: ${missing.map((entry) => entry.id).join(", ")})` : ""}`);
  const unpinned = catalog.apps.filter((app) => app.builtIn && !lock.apps.some((entry) => entry.id === app.id));
  test.assert(unpinned.length === 0, `every catalogue built-in is still pinned${unpinned.length ? ` (${unpinned.map((app) => app.id).join(", ")})` : ""}`);

  const typecycle = catalog.apps.find((app) => app.id === "typecycle");
  test.assert(typecycle?.tag === "v1.0.2" && typecycle?.name?.en === "Typecycle" && typecycle?.name?.zh === "字行车"
    && typecycle?.summary?.en && typecycle?.summary?.zh && typecycle?.licence === "MIT",
  "Typecycle is catalogued from its pinned tag, with name and summary in both languages and its licence");

  const dir = mkdtempSync(join(SRC_ROOT, "get-more-catalog-"));
  try {
    writeFileSync(join(dir, "missing.json"), JSON.stringify({ ...sources, apps: sources.apps.filter((source) => source.id !== "typecycle") }));
    let missingMessage = "";
    try { buildCatalog({ sourcesPath: join(dir, "missing.json"), lockPath }); } catch (error) { missingMessage = String(error.message || error); }
    test.assert(missingMessage.includes("typecycle") && missingMessage.includes("pinned"),
      "buildCatalog refuses a catalogue that omits a pinned app");

    writeFileSync(join(dir, "unpinned.json"), JSON.stringify({
      sourcesVersion: 1,
      apps: [...sources.apps, { ...sources.apps.find((app) => app.builtIn !== false), id: "not-pinned-app" }],
    }));
    let unpinnedMessage = "";
    try { buildCatalog({ sourcesPath: join(dir, "unpinned.json"), lockPath }); } catch (error) { unpinnedMessage = String(error.message || error); }
    test.assert(unpinnedMessage.includes("not-pinned-app") && unpinnedMessage.includes("not pinned"),
      "buildCatalog refuses a built-in the lock does not pin");
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }

  const check = spawnSync(process.execPath, [join(root, "tooling/sdk/build-catalog.mjs"), "--check"], { encoding: "utf8" });
  test.assert(check.status === 0 && /13 apps/.test(String(check.stdout || "")),
    `build-catalog --check passes with the thirteen apps, nine built in and four to install (${String(check.stdout || check.stderr).trim()})`);
}

// ---- the public profile refuses every install route ----------------------

{
  const script = [
    "process.env.AI_SYSTEM6_DEPLOYMENT_PROFILE='public';",
    "const r=require('./apps/server/server/router.js');",
    "process.stdout.write(JSON.stringify(r.listMigratedRoutes()));",
  ].join("");
  const routes = spawnSync(process.execPath, ["-e", script], { cwd: root, encoding: "utf8" });
  const list = JSON.parse(routes.stdout || "[]");
  test.assert(routes.status === 0 && list.includes("GET /api/apps/catalog"),
    "the public profile serves the read-only catalogue");
  for (const route of ["GET /api/apps/installed", "POST /api/apps/install", "POST /api/apps/install/confirm", "POST /api/apps/remove"]) {
    test.assert(!list.includes(route), `the public profile does not register ${route}`);
  }

  const probe = [
    "process.env.AI_SYSTEM6_DEPLOYMENT_PROFILE='public';",
    "const {Readable}=require('node:stream');",
    "const apps=require('./apps/server/server/routes/apps.js');",
    "const body=Buffer.from(JSON.stringify({catalogId:'x',id:'doom',stagingId:'33333333-3333-3333-3333-333333333333'}));",
    "const req=()=>{const r=Readable.from([body]);r.method='POST';r.headers={'content-type':'application/json','content-length':String(body.length)};return r;};",
    "const out=[];",
    "const call=(handler)=>new Promise((resolve)=>{const res={destroyed:false,writableEnded:false,setHeader(){},writeHead(status){this.status=status;},end(text){resolve({status:this.status,json:JSON.parse(String(text||'{}'))});},once(){},on(){}};handler(req(),res);});",
    "(async()=>{",
    "  for (const handler of [apps.handleAppsInstalled, apps.handleAppsInstall, apps.handleAppsInstallConfirm, apps.handleAppsRemove]) {",
    "    const reply=await call(handler); out.push([reply.status, reply.json.code]);",
    "  }",
    "  process.stdout.write(JSON.stringify(out));",
    "})();",
  ].join("\n");
  const refused = spawnSync(process.execPath, ["-e", probe], { cwd: root, encoding: "utf8", timeout: 20000 });
  const replies = JSON.parse(refused.stdout || "[]");
  test.assert(refused.status === 0 && replies.length === 4
    && replies.every(([status, code]) => status === 404 && code === "public_profile"),
    `every install route answers 404 public_profile on the public profile (${JSON.stringify(replies)})`);
}

// The Mac app ships the server from a payload, not the repository: every
// folder the Get More route requires outside apps/server must be copied there.
{
  const route = readSource(join(root, "apps/server/server/routes/apps.js"), "utf8");
  const payload = readSource(join(root, "tooling/build-mac-server-payload.mjs"), "utf8");
  const copied = /for \(const relative of \[([^\]]+)\]\)/.exec(payload)?.[1].match(/"([^"]+)"/g)?.map((entry) => entry.slice(1, -1)) || [];
  const outside = [...route.matchAll(/require\("((?:\.\.\/){4}[^"]+)"\)/g)].map((match) => match[1].replace(/^(?:\.\.\/){4}/, ""));
  const missing = outside.filter((rel) => !copied.some((dir) => rel === dir || rel.startsWith(`${dir}/`)));
  test.assert(outside.length > 0 && missing.length === 0, `the Mac server payload carries what the Get More route requires from outside apps/server${missing.length ? ` (missing: ${missing.join(", ")})` : ""}`);
}

// ---- the hosted desk's build step, its framed policies and /go/<id> --------
{
  const { hostCatalogApps, HOSTED_POLICY } = await import("../../tooling/apps/host-catalog.mjs");
  const { USER_APP_POLICY } = require("../../apps/server/server/static.js");
  const work = mkdtempSync(join(tmpdir(), "ais6-hosted-"));
  cleanups.push(() => rmSync(work, { recursive: true, force: true }));
  const catalogPath = join(work, "catalog.json");
  const entry = (sha = cleanSha) => ({
    catalogVersion: 1,
    apps: [
      { id: "doom", builtIn: true, version: "1.0.0" },
      {
        id: "word-count", builtIn: false, version: "1.0.0", licence: "MIT", summary: { en: "Counts words.", zh: "数字数。" },
        dist: { url: "https://example.test/dist.zip", bytes: cleanZip.length, sha256: sha },
      },
    ],
  });
  writeFileSync(catalogPath, JSON.stringify(entry()));
  let downloads = 0;
  const fetchImpl = async () => { downloads += 1; return { ok: true, status: 200, arrayBuffer: async () => cleanZip.buffer.slice(cleanZip.byteOffset, cleanZip.byteOffset + cleanZip.length) }; };
  const output = join(work, "pages");
  const hostedApps = await hostCatalogApps({ output, catalogPath, cacheDir: join(work, "cache"), fetchImpl, log: () => {} });
  test.assert(hostedApps.length === 1 && hostedApps[0].id === "word-count" && sourceExists(join(output, "apps/word-count/index.html")),
    "the Pages build serves an installable catalogue app from /apps/<id>/ and leaves the built-ins alone");
  const hostedTable = JSON.parse(readSource(join(output, "apps/hosted.json"), "utf8"));
  test.assert(hostedTable.hostedVersion === 1 && hostedTable.apps[0].windows[0]?.window && hostedTable.apps[0].capabilities.includes("state") && hostedTable.apps[0].source === "catalog",
    "apps/hosted.json carries the window and capability facts the desk's admission rows need");
  const policies = JSON.parse(readSource(join(output, "apps/frame-policies.json"), "utf8")).apps;
  test.assert(HOSTED_POLICY === USER_APP_POLICY && policies["word-count"].csp === USER_APP_POLICY && policies["word-count"].sandboxed === true,
    "a hosted app gets the sandboxed policy the local desk sends for an installed app, word for word");
  test.assert(policies.doom?.csp.includes("frame-ancestors 'self'") && !policies.doom.sandboxed && policies._kit?.shared === true,
    "every built-in is in the framed-policy table with its lock policy, and the kit is marked shared");

  await hostCatalogApps({ output: join(work, "pages-2"), catalogPath, cacheDir: join(work, "cache"), fetchImpl: async () => { throw new Error("offline"); }, log: () => {} });
  test.assert(downloads === 1 && sourceExists(join(work, "pages-2/apps/word-count/app.manifest.json")),
    "a second build takes the verified zip from the hash-named cache, with no network");

  writeFileSync(catalogPath, JSON.stringify(entry("0".repeat(64))));
  const refused = await hostCatalogApps({ output: join(work, "pages-3"), catalogPath, cacheDir: join(work, "cache-3"), fetchImpl, log: () => {} }).then(() => "", (error) => String(error.message));
  test.assert(/SHA-256/.test(refused) && !sourceExists(join(work, "pages-3/apps/word-count")),
    `a download that does not match the catalogue's hash stops the build and hosts nothing (${refused})`);

  // The Pages middleware stamps the table's policy over the blanket denial.
  const middleware = read("functions/_middleware.js");
  test.assert(middleware.includes("const APP_PATH = /^\\/apps\\/([^/]+)\\//;"),
    "the middleware matches /apps/<id>/ itself: Pages redirects index.html to the directory address, and that is the page a frame lands on");
  const { restampAppResponse } = await import("../../functions/_middleware.js");
  const denied = () => new Response("x", { headers: { "X-Frame-Options": "DENY", "Content-Security-Policy": "frame-ancestors 'none'", "Cross-Origin-Resource-Policy": "same-origin" } });
  const framed = restampAppResponse(denied(), policies.doom, false);
  test.assert(framed.headers.get("X-Frame-Options") === "SAMEORIGIN" && framed.headers.get("Content-Security-Policy") === policies.doom.csp && framed.headers.get("Cross-Origin-Resource-Policy") === "same-origin",
    "a built-in's files can be framed by the desk and stay same-origin resources");
  const sandboxed = restampAppResponse(denied(), policies["word-count"], false);
  test.assert(sandboxed.headers.get("Content-Security-Policy").includes("sandbox allow-scripts") && sandboxed.headers.get("Access-Control-Allow-Origin") === "*" && sandboxed.headers.get("Cross-Origin-Resource-Policy") === "cross-origin",
    "a hosted app's files carry the sandbox and can be loaded from its opaque origin");
  const unknown = restampAppResponse(denied(), null, false);
  test.assert(unknown.headers.get("X-Frame-Options") === "DENY" && unknown.headers.get("Content-Security-Policy") === "frame-ancestors 'none'",
    "an /apps/ id that is not in the table keeps the blanket denial");
  test.assert(restampAppResponse(denied(), null, true).headers.get("Cross-Origin-Resource-Policy") === "cross-origin",
    "a font file can be loaded by a sandboxed app");

  // /go/<id> on Pages: a hosted app redirects to the desk, anything else is 404.
  const { onRequest: pagesGoRoute } = await import("../../functions/go/[route].js");
  const assets = { fetch: async () => new Response(JSON.stringify(hostedTable), { headers: { "Content-Type": "application/json" } }) };
  const goTo = (route) => pagesGoRoute({ params: { route }, request: new Request(`https://aisystem6.aaronlau.me/go/${route}`), env: { ASSETS: assets } });
  const hostedGo = await goTo("word-count");
  test.assert(hostedGo.status === 302 && hostedGo.headers.get("Location") === "https://system6.aaronlau.me/?launch=word-count",
    `/go/<hosted id> redirects to the desk with the id in ?launch= (${hostedGo.status} ${hostedGo.headers.get("Location")})`);
  test.assert((await goTo("no-such-app")).status === 404 && (await goTo("doom")).status === 302,
    "/go/<unknown id> is still a 404 and a built-in route still redirects");

  // The desk reads ?launch=<id> for an id it has no built-in route for as "get".
  const intentContext = vm.createContext({ URLSearchParams })
installTrBridge(intentContext);;
  intentContext.window = intentContext;
  runDeskModules(intentContext, "app/core/launch-intent.ts");
  const parsed = (search) => intentContext.AISystem6LaunchIntent.parse(search);
  test.assert(parsed("?launch=word-count").get === "word-count" && parsed("?launch=word-count").launch === null,
    "?launch=<id> for an app that is not built in is a get intent, not a launch command");
  test.assert(parsed("?launch=doom").get === "" && parsed("?launch=doom").launch?.command === "open-doom" && parsed("?launch=../x").get === "",
    "a built-in route is never a get intent, and an id that is not an app id is dropped");
  test.assert(read("apps/desktop/app.js").includes("window.AISystem6GetMore.openFromLink(i.get)"),
    "the boot hands a get intent to Get More");
}

for (const cleanup of cleanups) cleanup();
test.finish();
