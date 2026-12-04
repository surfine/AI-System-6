// Extracted-app hosting (internal/plans/APP-EXTRACTION-PLAN-2026-11-11.md
// sections 4–6): what /apps/ serves and with which headers, what the lock and
// the pin tooling accept, the app-side boundary, the kit's closed token list,
// and that the conformance page is never admitted to the desk.

import vm from "node:vm";
import { runAppBridgeHost } from "../helpers/app-bridge-host.mjs";
import { installTrBridge } from "../helpers/i18n-bridge.mjs";
import { createRequire } from "node:module";
import { cpSync, existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { bundleDeskModule, loadDeskScripts, readSource, sourceExists } from "../helpers/desk-source.mjs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { Readable, Writable } from "node:stream";
import { admissionRows, createFeatureTest, read, root } from "../helpers/feature-test-harness.mjs";
import { FRAME_PERMISSIONS, allowProblems, kitRangeAllows, readLock, treeHash } from "../../tooling/apps/lib.mjs";
import { scanAppTree } from "../../tooling/apps/boundary-census.mjs";
import { vhostIsCurrent, vhostSnippet } from "../../tooling/apps/vhost.mjs";
import { classifyVerificationImpact } from "../../tooling/verification-impact.mjs";

const require = createRequire(import.meta.url);
const test = createFeatureTest("extracted-app-host");
// The desk's extracted-app loader, the real ES module: compiled once, run in each world with
// the desk's other modules left to the names the world supplies.
const extractedAppsCode = await Promise.all(["app/core/desk-globals.ts", "app/features/extracted-apps.ts"].map(async (path) => [path, `${await bundleDeskModule(path)}\nObject.assign(globalThis, __deskModule);`]));
function runExtractedApps(context) {
  for (const [path, code] of extractedAppsCode) vm.runInContext(code, context, { filename: path });
}
const staticServer = require("../../apps/server/server/static.js");
const apps = require("../../apps/server/server/lib/extracted-apps.js");

// --- /apps/ serving ---------------------------------------------------------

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
    const finish = () => resolve({ status: status || res.statusCode, headers });
    res.on("finish", finish);
    const end = res.end.bind(res);
    res.end = (...args) => { end(...args); };
    staticServer.handleStatic(req, res);
  });
}

const conformance = await get("/apps/_conformance/index.html");
test.assert(conformance.status === 200, "GET /apps/_conformance/index.html is served");
test.assert(conformance.headers["X-Frame-Options"] === "SAMEORIGIN", "an /apps/ page may be framed by the desk (X-Frame-Options SAMEORIGIN)");
test.assert(conformance.headers["Content-Security-Policy"] === apps.BASE_POLICY && /frame-ancestors 'self'/.test(apps.BASE_POLICY), "an /apps/ page carries the framed CSP with frame-ancestors 'self'");
test.assert((await get("/assets/mingwen/index.html")).headers["Content-Security-Policy"] === apps.BASE_POLICY, "the legacy game shells keep the same framed policy");
const kitCssResponse = await get("/apps/_kit/kit.css");
test.assert(kitCssResponse.status === 200, "the kit is served from /apps/_kit/");
test.assert(kitCssResponse.headers["Cross-Origin-Resource-Policy"] === "cross-origin" && !kitCssResponse.headers["Access-Control-Allow-Origin"],
  "the public kit stylesheet is CORP-readable by a sandboxed app, with no CORS header");
const pinnedPage = await get("/apps/typecycle/index.html");
test.assert(pinnedPage.status === 200
  && pinnedPage.headers["Content-Security-Policy"] === apps.extractedAppFor("apps/typecycle/index.html", join(root, "apps", "desktop", "apps.lock.json")).csp
  && !pinnedPage.headers["Access-Control-Allow-Origin"] && !pinnedPage.headers["Cross-Origin-Resource-Policy"],
"a built-in keeps its lock CSP and gains no CORS/CORP header: only installed user apps are sandboxed");
test.assert((await get("/apps/server/server.js")).status === 404, "GET /apps/server/server.js is 404: apps/ never reaches the server's tree");
test.assert(!staticServer.publicRelativePath("/apps/server/server.js"), "apps/server/… is not a public path");
test.assert((await get("/apps/not-pinned/index.html")).status === 404, "an id with no lock entry is 404");
test.assert((await get("/apps.lock.json")).status === 404, "the lock itself is not served");
test.assert(!(await get("/index.html")).headers["X-Frame-Options"], "the desk shell is not given the framed policy");

// --- the lock decides an app's extra sources -------------------------------

const extended = apps.cspFor({ csp: { "media-src": ["https://audio-ssl.itunes.apple.com"], "connect-src": ["https://audio-ssl.itunes.apple.com"], "script-src": ["https://evil.test"], "frame-ancestors": ["*"], "img-src": ["javascript:alert(1)"] } });
test.assert(/media-src 'self' https:\/\/audio-ssl\.itunes\.apple\.com/.test(extended) && /connect-src 'self' https:\/\/audio-ssl/.test(extended), "a lock entry may add sources to connect-src and media-src");
test.assert(!extended.includes("evil.test") && /frame-ancestors 'self'(;|$)/.test(extended) && !extended.includes("javascript:"), "no lock entry can add a script host the desk does not grant, loosen frame-ancestors, or add a non-URL source");
const scripted = apps.cspFor({ csp: { "script-src": ["https://www.youtube.com", "https://challenges.cloudflare.com"] } });
test.assert(/script-src 'self' 'wasm-unsafe-eval' https:\/\/www\.youtube\.com(;|$)/.test(scripted) && !scripted.includes("challenges.cloudflare.com"), "a script host enters a lock entry only if it is on the desk's own short list (One More's YouTube player)");
const deskPolicy = readSource(join(root, "apps", "server", "server", "security", "local-request.js"), "utf8");
test.assert(apps.SCRIPT_SOURCES.every((source) => deskPolicy.includes(source)), "every script host a lock entry may add is one the desk's own policy already grants");
const oneMore = readLock().apps.find((entry) => entry.id === "one-more-thing");
if (oneMore) {
  const policy = apps.cspFor(oneMore);
  test.assert(["https://audio-ssl.itunes.apple.com", "https://itunes.apple.com", "https://www.youtube-nocookie.com", "https://www.youtube.com"].every((source) => policy.includes(source)), "One More's frame may reach the store previews, the catalogue and YouTube's player, as the desk itself may");
}
{
  const dir = mkdtempSync(join(tmpdir(), "ais6-lock-"));
  const lockPath = join(dir, "apps.lock.json");
  writeFileSync(lockPath, JSON.stringify({ lockVersion: 1, protocols: [1], kit: 1, apps: [{ id: "one-more-thing", csp: { "media-src": ["https://audio-ssl.itunes.apple.com"] } }] }));
  const pinned = apps.extractedAppFor("apps/one-more-thing/tune/index.html", lockPath);
  test.assert(pinned?.id === "one-more-thing" && pinned.csp.includes("https://audio-ssl.itunes.apple.com"), "a pinned id is served with the CSP its lock entry names");
  test.assert(apps.extractedAppFor("apps/one-more-thing-x/index.html", lockPath) === null && apps.extractedAppFor("apps/one-more-thing", lockPath) === null, "an unpinned id, or the bare directory, is not an app path");
  rmSync(dir, { recursive: true, force: true });
}
test.assert(apps.devOverrides({ AIS6_APP_DEV: "one-more-thing=/tmp/one-more-thing" }).get("one-more-thing") === "/tmp/one-more-thing", "AIS6_APP_DEV maps an id to a local checkout");
test.assert(apps.devOverrides({ AIS6_APP_DEV: "one-more-thing=/tmp/one-more-thing", AI_SYSTEM6_BUILD: "1" }).size === 0 && apps.devOverrides({ AIS6_APP_DEV: "one-more-thing=/tmp/x" }, { shellOwned: true }).size === 0, "the dev override is ignored in a build and on a shell-owned server");
test.assert(apps.devOverrides({ AIS6_APP_DEV: "one-more-thing=relative/path,../x=/tmp" }).size === 0, "the dev override takes only a valid id and an absolute path");

// --- lock, kit range, tree hash, vhost -------------------------------------

const lock = readLock();
test.assert(lock.lockVersion === 1 && Array.isArray(lock.apps) && lock.protocols.includes(1), "apps.lock.json is version 1 and lists protocol 1");
test.assert(kitRangeAllows(">=1 <2", 1) && kitRangeAllows("1", 1) && !kitRangeAllows(">=2", 1) && !kitRangeAllows("", 1), "the kit range check reads >=/< ranges and exact majors");
{
  const dir = mkdtempSync(join(tmpdir(), "ais6-tree-"));
  writeFileSync(join(dir, "b.txt"), "b");
  writeFileSync(join(dir, "a.txt"), "a");
  const first = treeHash(dir);
  writeFileSync(join(dir, "a.txt"), "A");
  const second = treeHash(dir);
  test.assert(first.files === 2 && first.bytes === 2 && first.treeSha256 !== second.treeSha256, "the tree hash covers every file's bytes");
  rmSync(dir, { recursive: true, force: true });
}
const snippet = vhostSnippet();
test.assert(snippet.includes("location ^~ /apps/_kit/") && snippet.includes("location ^~ /apps/_conformance/") && /location \^~ \/apps\/ \{\n {4}return 404;/.test(snippet), "the vhost snippet frames the served trees and 404s every other /apps/ path");
test.assert(snippet.includes(`add_header Content-Security-Policy "${apps.BASE_POLICY}" always;`), "the vhost snippet sends the same CSP as the static server");
test.assert(vhostIsCurrent(), "platform/web/apps-locations.generated.conf is current with the lock");
test.assert(readSource(join(root, "platform", "web", "system6.aaronlau.me.nginx.conf"), "utf8").includes("include /etc/nginx/snippets/ai-system6-apps-locations.conf;"), "the public vhost includes the generated snippet");

// --- the app-side boundary --------------------------------------------------

{
  const dir = mkdtempSync(join(tmpdir(), "ais6-scan-"));
  cpSync(join(root, "packages", "app-kit", "ais6-bridge.js"), join(dir, "ais6-bridge.js"));
  writeFileSync(join(dir, "ok.js"), "if (window.parent !== window) window.parent.postMessage({}, location.origin);\n");
  test.assert(scanAppTree(dir).length === 0, "the kit's bridge and parent.postMessage pass the boundary scan");
  writeFileSync(join(dir, "bad.js"), [
    "window.parent.AISystem6Mingwen.snapshot();",
    "localStorage.setItem('x', 1);",
    "indexedDB.open('ai-system-6-db');",
    "top.location.href = '/';",
    "new BroadcastChannel('x'); document.cookie;",
  ].join("\n"));
  const rules = new Set(scanAppTree(dir).map((finding) => finding.rule));
  test.assert(["parent-or-top", "desk-global", "localStorage", "indexedDB", "BroadcastChannel", "cookie"].every((rule) => rules.has(rule)), "the scan names parent/top reach-through, desk globals, origin storage, broadcast and cookies");
  rmSync(join(dir, "bad.js"));
  writeFileSync(join(dir, "ais6-bridge.js"), `${readSource(join(dir, "ais6-bridge.js"), "utf8")}\nlocalStorage.clear();\n`);
  test.assert(scanAppTree(dir).some((finding) => finding.file === "ais6-bridge.js"), "a modified copy of ais6-bridge.js loses its allow-listing");
  rmSync(dir, { recursive: true, force: true });
}
test.assert(scanAppTree(join(root, "apps", "desktop", "apps", "_conformance")).length === 0, "the conformance page obeys the same boundary as an app");

// --- the kit ---------------------------------------------------------------

const kitTokens = JSON.parse(readSource(join(root, "packages", "app-kit", "kit-tokens.json"), "utf8"));
const kitCss = readSource(join(root, "packages", "app-kit", "kit.css"), "utf8");
const foundation = readSource(join(root, "apps", "desktop", "styles", "00-foundation.css"), "utf8");
const tokenNames = new Set(kitTokens.tokens.map((entry) => entry.name));
const used = new Set([...kitCss.matchAll(/var\((--kit-[a-z0-9-]+)/g)].map((match) => match[1]));
test.assert(kitTokens.kit === 1 && kitTokens.tokens.length > 0 && kitTokens.tokens.length <= 160, "the kit's closed token list is versioned and at most 160 tokens");
test.assert([...used].every((name) => tokenNames.has(name)), "every token kit.css reads is on the closed list");
const rootBlock = /:root \{([\s\S]*?)\n\}/.exec(kitCss)?.[1] || "";
test.assert(kitTokens.tokens.every((entry) => rootBlock.includes(`${entry.name}: ${entry.fallback};`)), "every listed token has its standalone fallback in kit.css");
test.assert(kitTokens.tokens.filter((entry) => entry.from).every((entry) => new RegExp(`^\\s*${entry.from}:`, "m").test(foundation)), "every custom-property token derives from a token the desk's foundation declares");
test.assert(kitTokens.tokens.every((entry) => Boolean(entry.from) !== Boolean(entry.specimen)), "each token has one source: a desk token or a specimen control");
test.assert(kitTokens.tokens.filter((entry) => entry.specimen).every((entry) => /^[a-z]+(\.[a-z][a-z0-9-]*)*(>[a-z]+(\.[a-z][a-z0-9-]*)*)*$/.test(entry.specimen) && /\./.test(entry.specimen) && /^[a-z-]+$/.test(entry.property || "")), "a specimen token names a desk control (tag.class) and the CSS property read from it");
test.assert(!/\[data-(appearance|theme)/.test(kitCss), "kit.css has no appearance selector: era differences arrive as token values");
for (const file of ["ais6-bridge.js", "kit.css", "kit-tokens.json"]) {
  test.assert(readSource(join(root, "apps", "desktop", "apps", "_kit", file)).equals(readSource(join(root, "packages", "app-kit", file))), `the served kit's ${file} is the kit source, byte for byte`);
}

// --- never admitted --------------------------------------------------------

const manifest = JSON.parse(readSource(join(root, "apps", "desktop", "apps", "_conformance", "app.manifest.json"), "utf8"));
const conformanceWindows = manifest.windows.map((entry) => entry.window);
const admitted = Object.entries(admissionRows());
test.assert(admitted.length > 0 && !admitted.some(([windowName, row]) => conformanceWindows.includes(windowName) || conformanceWindows.includes(row.app) || /conformance/i.test(String(row.command || ""))), "the conformance window is never admitted to the desk");
test.assert(manifest.id === "_conformance" && !lock.apps.some((entry) => entry.id === manifest.id), "the conformance page is host-owned, not a lock entry");

// --- peek holds a bridged app's picture (plan 3.7) -------------------------

{
  const vm = await import("node:vm");
  const makeStyle = () => {
    const values = new Map();
    return { cssText: "", getPropertyValue: (name) => values.get(name) || "", setProperty: (name, value) => values.set(name, value), removeProperty: (name) => values.delete(name) };
  };
  const makeWindow = ({ frame = null } = {}) => {
    const classes = new Set(["window", "is-collapsed"]);
    const inserted = [];
    if (frame) frame.after = (node) => inserted.push(node);
    return {
      inserted,
      frame,
      isConnected: true,
      dataset: { shadeRestoreHeight: "560px" },
      classList: { contains: (name) => classes.has(name), add: (name) => classes.add(name), remove: (name) => classes.delete(name) },
      matches: () => false,
      querySelector: (selector) => (selector === "iframe" ? frame : selector === ":scope > .title-bar" ? {} : null),
      querySelectorAll: (selector) => (selector === "iframe" && frame ? [frame] : []),
    };
  };
  let held = null;
  const context = vm.createContext({
    performance: { now: () => 0 },
    setInlineStyleValue: () => {},
    document: {
      addEventListener: () => {},
      createElement: () => {
        const node = { style: makeStyle(), attributes: {}, removed: false, setAttribute(name, value) { this.attributes[name] = value; }, remove() { this.removed = true; } };
        return node;
      },
    },
  })
installTrBridge(context);;
  context.window = context;
  context.addEventListener = () => {};
  await loadDeskScripts(context, "app/core/window-peek.js");
  const peek = context.AISystem6WindowPeek;
  const doom = makeWindow({ frame: { style: makeStyle() } });
  test.assert(peek.canPeekWindow(doom) === false, "a window holding an iframe does not peek when no bridge host is loaded (DOOM, OpenTTD)");
  context.AISystem6AppBridgeHost = { heldSnapshot: (win) => (win === bridged && held) || null, heldSnapshotUrl: (win) => (win === bridged && held ? "data:image/png;base64,AAAA" : null) };
  const bridged = makeWindow({ frame: { style: makeStyle() } });
  test.assert(peek.canPeekWindow(bridged) === false && peek.canPeekWindow(doom) === false, "a bridged window with no picture held, or an unbridged frame, still does not peek");
  held = { width: 600, height: 500, scale: 2 };
  test.assert(peek.canPeekWindow(bridged) === true && peek.canPeekWindow(doom) === false, "a bridged window peeks once its app has handed over a picture; an unbridged frame never does");
  test.assert(peek.beginPeek(bridged) === true && bridged.inserted.length === 1 && bridged.inserted[0].src === "data:image/png;base64,AAAA", "the peek stands the held picture where the frame is");
  test.assert(bridged.frame.style.getPropertyValue("display") === "none" && bridged.inserted[0].attributes["aria-hidden"] === "true", "the frame is hidden behind the picture and the picture is not announced");
  test.assert(peek.endPeek(bridged) === true && bridged.inserted[0].removed && bridged.frame.style.getPropertyValue("display") === "", "ending the peek removes the picture and gives the frame back its display");
  // A peek taken away by something other than endPeek must still give the
  // frame back: a cover with no peek behind it would hide the app for good.
  peek.beginPeek(bridged);
  bridged.classList.remove("is-shade-peeking");
  peek.endPeek(bridged);
  test.assert(bridged.inserted.every((cover) => cover.removed) && bridged.frame.style.getPropertyValue("display") === "", "a peek that lost its class some other way still uncovers the frame");
  const plain = makeWindow();
  test.assert(peek.canPeekWindow(plain) === true, "a window without a frame peeks as before");
}

// --- the desk's Window menu (phase 3A) -----------------------------------------

{
  const hostSource = readSource(join(root, "apps", "desktop", "app", "features", "extracted-apps.js"), "utf8");
  const manifests = ["tidal-letters", "one-more-thing", "plaintext"].map((id) => JSON.parse(readSource(join(root, "apps", "desktop", "apps", id, "app.manifest.json"), "utf8")));
  const hostMenus = (manifest) => manifest.windows.flatMap((entry) => (entry.menus || []).filter((menu) => menu.hostMenu).map((menu) => `${entry.window}:${menu.hostMenu}`));
  test.assert(JSON.stringify(hostMenus(manifests[0])) === JSON.stringify(["aaronBlog:window"]), "the reader's manifest places the desk's Window menu (it had one before extraction)");
  test.assert(hostMenus(manifests[1]).length === 0 && hostMenus(manifests[2]).length === 0, "One More's windows and 明文 declare no host menu: they never had a Window menu and gain none");
  test.assert(/hostMenu \? deskMenus\[menu\.hostMenu\]\?\.\(\) : menu/.test(hostSource.replace(/\s+/g, " ")) && hostSource.includes("AISystem6MenuInternals?.windowMenu?.()"), "the host swaps a declared hostMenu for the desk's own windowMenu() and passes every other entry through unchanged");
}

// --- verification ownership -------------------------------------------------

const impact = classifyVerificationImpact(["apps/desktop/apps/_conformance/conformance.js", "packages/app-kit/kit.css"]);
const quick = impact.checks.find((check) => check.id === "verify-quick-scoped");
test.assert(impact.mode === "scoped" && impact.checks.some((check) => check.id === "verify-apps"), "a change under /apps/ or the kit runs verify:apps");
test.assert(quick?.args.join(" ").includes("--feature app-bridge") && quick.args.join(" ").includes("--feature extracted-app-host"), "a change under /apps/ or the kit runs both bridge contracts");
test.assert(sourceExists(join(root, "tooling", "apps", "boundary-baseline.json")), "the host-side census baseline is committed");

// Storage an app owns by exception (owner ruling G1): a compiled engine's own
// file system. The lock grants it, entry by entry, and it excuses one rule.
{
  const { scanAppTree, OWN_STORAGE } = await import("../../tooling/apps/boundary-census.mjs");
  const engineTree = mkdtempSync(join(tmpdir(), "ais6-own-storage-"));
  writeFileSync(join(engineTree, "engine.js"), "var db = indexedDB.open('/saves');\nvar note = localStorage.getItem('x');\n");
  const strict = scanAppTree(engineTree).map((finding) => finding.rule).sort().join();
  const engine = scanAppTree(engineTree, { ownStorage: ["idbfs"] }).map((finding) => finding.rule).join();
  test.assert(strict === "indexedDB,localStorage", "without the exception an app tree may not name indexedDB");
  test.assert(engine === "localStorage", "idbfs excuses indexedDB and nothing else");
  test.assert(scanAppTree(engineTree, { ownStorage: ["everything"] }).length === 2, "an unknown name excuses nothing");
  test.assert(JSON.stringify(Object.keys(OWN_STORAGE)) === '["idbfs","page"]', "the closed list of exceptions is idbfs and page");
  // page (CMF Studio, Apple's scene runtime): it excuses no rule; only the
  // engine files the lock names go unread. The app's own code still fails.
  const pageTree = mkdtempSync(join(tmpdir(), "ais6-page-storage-"));
  writeFileSync(join(pageTree, "vendor-engine.js"), "localStorage.setItem('k', 1);\nsessionStorage.clear();\n");
  writeFileSync(join(pageTree, "app.js"), "localStorage.setItem('mine', 1);\nsessionStorage.getItem('mine');\n");
  const page = scanAppTree(pageTree, { ownStorage: ["page"], engineFiles: ["vendor-engine.js"] });
  test.assert(page.length === 2 && page.every((finding) => finding.file === "app.js"), "with --own-storage page, storage use outside the named engine files still fails the scan");
  test.assert(scanAppTree(pageTree, { ownStorage: ["page"] }).length === 4, "page with no engine files excuses nothing");
  rmSync(pageTree, { recursive: true, force: true });
  test.assert(readLock().apps.every((entry) => (entry.ownStorage || []).every((name) => Object.hasOwn(OWN_STORAGE, name))), "every exception in the lock is a known one");
}

// --- the GPL games on the generic host (plan 9.9) -----------------------------

// The old URLs answer from the new trees for one release, framed by the lock.
test.assert(staticServer.publicRelativePath("/assets/doom/index.html") === "apps/doom/index.html" && staticServer.publicRelativePath("/assets/openttd/openttd.wasm") === "apps/openttd/openttd.wasm", "/assets/doom/ and /assets/openttd/ answer from the extracted trees (publicDirectoryAliases)");
test.assert((await get("/assets/doom/index.html")).headers["Content-Security-Policy"] === apps.BASE_POLICY && (await get("/assets/openttd/index.html")).headers["X-Frame-Options"] === "SAMEORIGIN", "the aliased game URLs keep the framed policy and wasm-unsafe-eval");

// Manifest fields the host reads: allow (a closed list) and statusClass.
{
  const manifest = (windows) => ({ windows });
  test.assert(allowProblems(manifest([{ window: "w", allow: "fullscreen; gamepad", statusClass: "openttd-details-bar" }])).length === 0, "fullscreen and gamepad are permitted frame permissions");
  test.assert(allowProblems(manifest([{ window: "w", allow: "fullscreen; camera" }])).length === 1, "pin and verify refuse a permission outside the closed list (camera)");
  test.assert(allowProblems(manifest([{ window: "w", allow: "fullscreen https://evil.test" }])).length === 1 && allowProblems(manifest([{ window: "w", allow: ["fullscreen"] }])).length === 1, "a permission with an origin, or a non-string allow, is refused");
  test.assert(allowProblems(manifest([{ window: "w", statusClass: "x\"><script>" }])).length === 1, "statusClass is class names only");
  const mainSource = readSource(join(root, "apps", "desktop", "app", "features", "extracted-apps.js"), "utf8");
  test.assert(new RegExp(`FRAME_PERMISSIONS = Object.freeze\\(${JSON.stringify(FRAME_PERMISSIONS).replace(/,/g, ", ")
    .replace(/[[\]()]/g, "\\$&")}\\)`).test(mainSource), "the host's list of frame permissions is the tooling's list");
  for (const id of ["doom", "openttd", "micropolis"]) {
    const m = JSON.parse(readSource(join(root, "apps", "desktop", "apps", id, "app.manifest.json"), "utf8"));
    test.assert(allowProblems(m).length === 0, `${id}: the shipped manifest passes the permission and status checks`);
  }
}

// extracted-apps.js against a small DOM: allow on the frame, the details bar,
// suspend and resume on every way a window leaves and returns, and the close
// paths waiting for the app.
{
  const source = readSource(join(root, "apps", "desktop", "app", "features", "extracted-apps.js"), "utf8");
  const element = (tag) => {
    const el = {
      tag, attrs: {}, children: [], classes: new Set(), style: { setProperty() {} }, textContent: "", className: "",
      classList: { contains: (n) => el.classes.has(n), add: (n) => { el.classes.add(n); fire(); }, remove: (n) => { el.classes.delete(n); fire(); } },
      setAttribute(k, v) { el.attrs[k] = String(v); },
      appendChild(c) { el.children.push(c); c.parent = el; return c; },
      append(...c) { c.forEach((x) => el.appendChild(x)); },
      remove() { if (el.parent) el.parent.children = el.parent.children.filter((x) => x !== el); },
      contains: (c) => el.children.includes(c),
      querySelector: (sel) => (sel === "[data-extracted-status]" ? el.statusEl || null : sel === "iframe" ? el.children.find((c) => c.tag === "iframe") || null : null),
    };
    return el;
  };
  let observer = null;
  const fire = () => observer && observer();
  const win = element("section");
  win.classes.add("is-hidden");
  const pane = element("div");
  win.applicationPane = pane;
  const log = [];
  const sessions = [];
  const createdWith = [];
  let made = false;
  const ctx = vm.createContext({
    console, setTimeout, clearTimeout, URLSearchParams,
    document: { querySelector: (sel) => (made && sel.includes('data-window="game"') ? win : null), createElement: (tag) => element(tag), documentElement: element("html") },
    MutationObserver: class { constructor(cb) { this.cb = cb; } observe(target) { if (target === win) observer = this.cb; } },
    fetch: async () => ({ ok: true, json: async () => ({ version: "1.0.0", windows: [{ window: "game", app: "game", titleKey: "game_title", entry: "index.html", allow: "fullscreen; gamepad; camera; microphone", statusClass: "openttd-details-bar", capabilities: ["state"], menus: [] }], strings: {} }) }),
    loadClassicScriptOnce: async () => {}, loadStylesheetOnce: async () => {},
    t: (k) => k, currentLanguage: "en", setStatus: () => {},
  })
installTrBridge(ctx);;
  ctx.window = ctx;
  ctx.AISystem6WindowManager = { openWindow: ctx.openWindow };
  ctx.AISystem6Admissions = { windowRecord: () => ({ extracted: "game", app: "game" }) };
  ctx.AISystem6ApplicationShell = { createWindow: (options) => { made = true; createdWith.push(options); win.statusEl = element("span"); return win; } };
  ctx.AISystem6AppBridgeHost = {
    importLegacyState: async () => null, importLegacySources: async () => null, importLegacyStores: async () => null, broadcastLanguage() {},
    attach: () => {
      const session = {
        status: "ready", suspended: 0, resumed: 0, replyAfter: 0, disposed: 0, lastCause: "",
        suspend: async (params) => {
          session.suspended += 1;
          session.lastCause = params?.cause || "";
          log.push("suspend");
          if (session.forceTimeout) return { ok: false, reason: "timeout" };
          if (session.replyAfter) await new Promise((r) => setTimeout(r, session.replyAfter));
          log.push("suspend-reply");
          const result = typeof session.suspendReply === "function" ? session.suspendReply(params) : (session.suspendReply || {});
          return { ok: true, result };
        },
        resume: async () => { session.resumed += 1; log.push("resume"); },
        dispose: async () => { session.disposed += 1; },
        menuState: () => ({}), commandAvailable: () => false, commandChecked: () => false, command: async () => ({ handled: false }),
      };
      sessions.push(session);
      return session;
    },
  };
  runExtractedApps(ctx);
  const frames = ctx.AISystem6AppFrames;
  await frames.ensure("game");
  test.assert(createdWith[0].statusClass === "openttd-details-bar extracted-app-status" && /data-extracted-status/.test(createdWith[0].statusHtml), "a manifest statusClass gives the window its details bar, with the generic class the desk styles");
  test.assert(/\bextracted-app-window\b/.test(createdWith[0].windowClass) && /\bextracted-app-pane\b/.test(createdWith[0].paneClass),
    "every framed window and pane wears the generic classes, even when its manifest names none");
  win.classes.delete("is-hidden"); fire();
  await new Promise((r) => setTimeout(r, 5));
  const frame = pane.children.find((c) => c.tag === "iframe");
  test.assert(frame && frame.attrs.allow === "fullscreen; gamepad", "the frame gets exactly the permitted tokens of allow (camera and microphone are dropped)");
  test.assert(frame?.className === "extracted-app-frame", "a frame whose manifest names no frame class still wears the generic class the desk styles");
  const session = sessions[0];
  for (const [name, label] of [["is-collapsed", "collapsed"], ["is-minimized", "minimised"], ["is-app-hidden", "hidden with its application"], ["is-hidden", "closed"]]) {
    log.length = 0;
    win.classList.add(name);
    await new Promise((r) => setTimeout(r, 2));
    test.assert(log.join() === "suspend,suspend-reply", `a window ${label} is told lifecycle.suspend`);
    test.assert(session.lastCause === "away", `a window ${label} is suspended with cause away`);
    win.classList.remove(name);
    await new Promise((r) => setTimeout(r, 2));
    test.assert(log.join() === "suspend,suspend-reply,resume", `a window ${label} and shown again is told lifecycle.resume`);
  }
  log.length = 0;
  win.classList.add("is-collapsed"); win.classList.add("is-minimized");
  await new Promise((r) => setTimeout(r, 2));
  test.assert(log.filter((entry) => entry === "suspend").length === 1, "a window that leaves in two ways is suspended once");
  win.classList.remove("is-collapsed");
  await new Promise((r) => setTimeout(r, 2));
  test.assert(log.includes("resume") === false, "a window that is still minimised is not resumed when it uncollapses");
  win.classList.remove("is-minimized");
  await new Promise((r) => setTimeout(r, 2));
  // The close paths (close box, File → Close, ⌘W) ask beforeClose and wait for the app's reply.
  log.length = 0;
  session.replyAfter = 40;
  session.suspendReply = {};
  const closing = frames.beforeClose("game");
  await new Promise((r) => setTimeout(r, 10));
  test.assert(!log.includes("suspend-reply"), "closing has not finished while the app is still answering");
  test.assert(await closing === true, "beforeClose with an ordinary reply lets the close proceed");
  test.assert(log.join() === "suspend,suspend-reply" && session.lastCause === "close", "beforeClose resolves only after the app's suspend reply with cause close");
  const wmSource = read("app/core/window-manager.js");
  test.assert(/windowRecord\?\.\(name\)\?\.extracted\) \{\s*\n\s*if \(await window\.AISystem6AppFrames\?\.beforeClose\?\.\(name\) === false\) return false;\s*\n\s*\}\s*\n\s*\/\/ A closed window must not be moved/.test(wmSource), "closeWindow waits for beforeClose before it hides an extracted window, and keeps the window when beforeClose returns false (close box, File → Close, ⌘W)");
  // A closed window comes back the way the desk brings it back: hidden, then
  // shown again, which resumes its frame.
  const reopen = async () => {
    win.classList.add("is-hidden");
    await new Promise((r) => setTimeout(r, 2));
    win.classList.remove("is-hidden");
    await new Promise((r) => setTimeout(r, 2));
  };
  await reopen();
  // keepOpen on close: window stays, frame resumes; a later close works.
  log.length = 0;
  session.replyAfter = 0;
  session.suspendReply = { keepOpen: true };
  test.assert(await frames.beforeClose("game") === false && log.join() === "suspend,suspend-reply,resume", "close + keepOpen leaves the window open and resumes the frame");
  session.suspendReply = {};
  log.length = 0;
  test.assert(await frames.beforeClose("game") === true && log.join() === "suspend,suspend-reply", "a later close after keepOpen still closes");
  // Back to a live frame, then away + keepOpen is ignored (MutationObserver path).
  await reopen();
  log.length = 0;
  session.suspendReply = { keepOpen: true };
  win.classList.add("is-collapsed");
  await new Promise((r) => setTimeout(r, 2));
  test.assert(log.join() === "suspend,suspend-reply" && session.lastCause === "away" && !log.includes("resume"), "away + keepOpen is ignored: the frame stays suspended");
  // Closed while collapsed and refused: the window stays, and stays away.
  log.length = 0;
  session.suspendReply = { keepOpen: true };
  test.assert(await frames.beforeClose("game") === false && session.lastCause === "close" && !log.includes("resume"), "a refused close of a window that was already away does not resume it");
  session.suspendReply = {};
  win.classList.remove("is-collapsed");
  await new Promise((r) => setTimeout(r, 2));
  session.forceTimeout = true;
  test.assert(await frames.beforeClose("game") === true, "no reply within the grace period → closes");
  session.forceTimeout = false;
  const quitLog = session.disposed;
  await frames.quit("game");
  test.assert(session.disposed === quitLog + 1, "Quit disposes the session (the bridge waits for lifecycle.dispose up to its grace period)");
}

// Capability wake: hold and release on the same ready / suspend / resume /
// dispose edges, balanced per window, never without the capability.
{
  const source = readSource(join(root, "apps", "desktop", "app", "features", "extracted-apps.js"), "utf8");
  const observers = new Map();
  const wakeHarness = (windowName, capabilities, { failBeforeReady = false } = {}) => {
    const wakeLog = [];
    const holders = new Set();
    const element = (tag) => {
      const el = {
        tag, attrs: {}, children: [], classes: new Set(), style: { setProperty() {} }, textContent: "", className: "",
        classList: {
          contains: (n) => el.classes.has(n),
          add: (n) => { el.classes.add(n); observers.get(el)?.(); },
          remove: (n) => { el.classes.delete(n); observers.get(el)?.(); },
        },
        setAttribute(k, v) { el.attrs[k] = String(v); },
        appendChild(c) { el.children.push(c); c.parent = el; return c; },
        append(...c) { c.forEach((x) => el.appendChild(x)); },
        remove() { if (el.parent) el.parent.children = el.parent.children.filter((x) => x !== el); },
        contains: (c) => el.children.includes(c),
        querySelector: (sel) => (sel === "[data-extracted-status]" ? el.statusEl || null : sel === "iframe" ? el.children.find((c) => c.tag === "iframe") || null : null),
      };
      return el;
    };
    const win = element("section");
    win.classes.add("is-hidden");
    win.applicationPane = element("div");
    win.statusEl = element("span");
    const ctx = vm.createContext({
      console, setTimeout, clearTimeout, URLSearchParams,
      document: {
        querySelector: (sel) => (sel.includes(`data-window="${windowName}"`) ? win : null),
        createElement: (tag) => element(tag),
        documentElement: element("html"),
      },
      MutationObserver: class {
        constructor(cb) { this.cb = cb; }
        observe(target) { if (target === win) observers.set(win, this.cb); }
      },
      fetch: async () => ({
        ok: true,
        json: async () => ({
          version: "1.0.0",
          windows: [{ window: windowName, app: windowName, titleKey: "t", entry: "index.html", capabilities, menus: [] }],
          strings: {},
        }),
      }),
      loadClassicScriptOnce: async () => {}, loadStylesheetOnce: async () => {},
      t: (k) => k, currentLanguage: "en", setStatus: () => {},
      AISystem6WebPlatform: {
        holdScreenWakeLock: (id) => { holders.add(id); wakeLog.push(["hold", id]); },
        releaseScreenWakeLock: (id) => { holders.delete(id); wakeLog.push(["release", id]); },
      },
    })
installTrBridge(ctx);;
    ctx.window = ctx;
  ctx.AISystem6WindowManager = { openWindow: ctx.openWindow };
    ctx.AISystem6Admissions = { windowRecord: () => ({ extracted: windowName, app: windowName }) };
    ctx.AISystem6ApplicationShell = { createWindow: () => win };
    ctx.AISystem6AppBridgeHost = {
      importLegacyState: async () => null, importLegacySources: async () => null, importLegacyStores: async () => null, broadcastLanguage() {},
      attach: (options) => {
        options.onHost?.(failBeforeReady ? "fail" : "ready");
        return {
          status: failBeforeReady ? "failed" : "ready",
          suspend: async () => ({ ok: true, result: {} }),
          resume: async () => {},
          dispose: async () => {},
          menuState: () => ({}), commandAvailable: () => false, commandChecked: () => false, command: async () => ({ handled: false }),
        };
      },
    };
    runExtractedApps(ctx);
    return { frames: ctx.AISystem6AppFrames, win, wakeLog, holders, fire: () => observers.get(win)?.() };
  };

  const one = wakeHarness("wakeGame", ["state", "wake"]);
  await one.frames.ensure("wakeGame");
  one.win.classes.delete("is-hidden"); one.fire();
  await new Promise((r) => setTimeout(r, 5));
  test.assert(one.wakeLog.filter((e) => e[0] === "hold").length === 1 && one.wakeLog[0][1] === "extracted:wakeGame", "with wake, ready → one hold under extracted:<window>");
  one.win.classList.add("is-collapsed");
  await new Promise((r) => setTimeout(r, 2));
  test.assert(one.wakeLog.filter((e) => e[0] === "release").length === 1 && one.holders.size === 0, "suspend → one release");
  one.win.classList.remove("is-collapsed");
  await new Promise((r) => setTimeout(r, 2));
  test.assert(one.wakeLog.filter((e) => e[0] === "hold").length === 2 && one.holders.has("extracted:wakeGame"), "resume → one hold");
  await one.frames.quit("wakeGame");
  test.assert(one.holders.size === 0 && one.wakeLog.filter((e) => e[0] === "release").length === 2, "dispose → released, and the count never goes negative");

  // Two windows hold under two ids (shared platform mock).
  const sharedLog = [];
  const sharedHolders = new Set();
  const element = (tag) => {
    const el = {
      tag, attrs: {}, children: [], classes: new Set(), style: { setProperty() {} }, textContent: "", className: "",
      classList: {
        contains: (n) => el.classes.has(n),
        add: (n) => { el.classes.add(n); observers.get(el)?.(); },
        remove: (n) => { el.classes.delete(n); observers.get(el)?.(); },
      },
      setAttribute(k, v) { el.attrs[k] = String(v); },
      appendChild(c) { el.children.push(c); c.parent = el; return c; },
      append(...c) { c.forEach((x) => el.appendChild(x)); },
      remove() { if (el.parent) el.parent.children = el.parent.children.filter((x) => x !== el); },
      contains: (c) => el.children.includes(c),
      querySelector: (sel) => (sel === "iframe" ? el.children.find((c) => c.tag === "iframe") || null : null),
    };
    return el;
  };
  const winA = element("section"); winA.classes.add("is-hidden"); winA.applicationPane = element("div");
  const winB = element("section"); winB.classes.add("is-hidden"); winB.applicationPane = element("div");
  const twin = vm.createContext({
    console, setTimeout, clearTimeout, URLSearchParams,
    document: {
      querySelector: (sel) => (sel.includes('data-window="wakeA"') ? winA : sel.includes('data-window="wakeB"') ? winB : null),
      createElement: (tag) => element(tag),
      documentElement: element("html"),
    },
    MutationObserver: class {
      constructor(cb) { this.cb = cb; }
      observe(target) { observers.set(target, this.cb); }
    },
    fetch: async () => ({
      ok: true,
      json: async () => ({
        version: "1.0.0",
        windows: [
          { window: "wakeA", app: "twin", titleKey: "t", entry: "a.html", capabilities: ["wake"], menus: [] },
          { window: "wakeB", app: "twin", titleKey: "t", entry: "b.html", capabilities: ["wake"], menus: [] },
        ],
        strings: {},
      }),
    }),
    loadClassicScriptOnce: async () => {}, loadStylesheetOnce: async () => {},
    t: (k) => k, currentLanguage: "en", setStatus: () => {},
    AISystem6WebPlatform: {
      holdScreenWakeLock: (id) => { sharedHolders.add(id); sharedLog.push(["hold", id]); },
      releaseScreenWakeLock: (id) => { sharedHolders.delete(id); sharedLog.push(["release", id]); },
    },
  })
installTrBridge(twin);;
  twin.window = twin;
  twin.AISystem6Admissions = { windowRecord: () => ({ extracted: "twin", app: "twin" }) };
  twin.AISystem6ApplicationShell = {
    createWindow: (options) => (options.windowName === "wakeA" ? winA : winB),
  };
  twin.AISystem6AppBridgeHost = {
    importLegacyState: async () => null, importLegacySources: async () => null, importLegacyStores: async () => null, broadcastLanguage() {},
    attach: (options) => {
      options.onHost?.("ready");
      return {
        status: "ready",
        suspend: async () => ({ ok: true, result: {} }),
        resume: async () => {},
        dispose: async () => {},
        menuState: () => ({}), commandAvailable: () => false, commandChecked: () => false, command: async () => ({ handled: false }),
      };
    },
  };
  runExtractedApps(twin);
  await twin.AISystem6AppFrames.ensure("wakeA");
  await twin.AISystem6AppFrames.ensure("wakeB");
  winA.classes.delete("is-hidden"); observers.get(winA)?.();
  winB.classes.delete("is-hidden"); observers.get(winB)?.();
  await new Promise((r) => setTimeout(r, 5));
  test.assert(sharedHolders.has("extracted:wakeA") && sharedHolders.has("extracted:wakeB"), "two windows hold under two ids");

  const bare = wakeHarness("bareGame", ["state"]);
  await bare.frames.ensure("bareGame");
  bare.win.classes.delete("is-hidden"); bare.fire();
  await new Promise((r) => setTimeout(r, 5));
  bare.win.classList.add("is-collapsed");
  await new Promise((r) => setTimeout(r, 2));
  bare.win.classList.remove("is-collapsed");
  await new Promise((r) => setTimeout(r, 2));
  test.assert(bare.wakeLog.length === 0, "without wake → zero wake-lock calls");

  const failed = wakeHarness("failGame", ["state", "wake"], { failBeforeReady: true });
  await failed.frames.ensure("failGame");
  failed.win.classes.delete("is-hidden"); failed.fire();
  await new Promise((r) => setTimeout(r, 5));
  test.assert(failed.wakeLog.length === 0, "a session that fails before ready never holds");
}

// window.open launch: a sibling already open hears launch.changed (plan 5.5);
// first-open puts launch on welcome; a failed open clears the pending launch.
{
  const source = readSource(join(root, "apps", "desktop", "app", "features", "extracted-apps.js"), "utf8");
  const launches = [];
  const welcomes = [];
  let openFromBonsai = null;
  const observers = new Map();
  const element = (tag) => {
    const el = {
      tag, attrs: {}, children: [], classes: new Set(), style: { setProperty() {} }, textContent: "", className: "",
      classList: {
        contains: (n) => el.classes.has(n),
        add: (n) => { el.classes.add(n); observers.get(el)?.(); },
        remove: (n) => { el.classes.delete(n); observers.get(el)?.(); },
      },
      setAttribute(k, v) { el.attrs[k] = String(v); },
      appendChild(c) { el.children.push(c); c.parent = el; return c; },
      remove() {
        if (!el.parent?.children) return;
        el.parent.children = el.parent.children.filter((child) => child !== el);
        el.parent = null;
      },
      contains: (c) => el.children.includes(c),
      querySelector: () => null,
    };
    return el;
  };
  const winCity = element("section");
  winCity.classes.add("is-hidden");
  winCity.applicationPane = element("div");
  const winRide = element("section");
  winRide.classes.add("is-hidden");
  winRide.applicationPane = element("div");
  const winRoot = element("section");
  winRoot.classes.add("is-hidden");
  winRoot.applicationPane = element("div");
  const winGhost = element("section");
  winGhost.classes.add("is-hidden");
  winGhost.applicationPane = element("div");
  let made = new Set();
  const windowsByName = { bonsaiCity: winCity, joyride: winRide, rootline: winRoot, ghost: winGhost };
  const ctx = vm.createContext({
    console, setTimeout, clearTimeout, URLSearchParams,
    document: {
      querySelector: (sel) => {
        for (const name of Object.keys(windowsByName)) {
          if (sel.includes(`data-window="${name}"`) && made.has(name)) return windowsByName[name];
        }
        return null;
      },
      createElement: (tag) => element(tag),
      documentElement: element("html"),
    },
    MutationObserver: class {
      constructor(cb) { this.cb = cb; }
      observe(target) { observers.set(target, this.cb); }
    },
    fetch: async () => ({
      ok: true,
      json: async () => ({
        version: "0.0.1",
        windows: [
          { window: "bonsaiCity", app: "bonsaiCity", titleKey: "t", entry: "city/index.html", capabilities: ["windows"], menus: [] },
          { window: "joyride", app: "joyride", titleKey: "t", entry: "joyride/index.html", capabilities: ["windows"], menus: [] },
          { window: "rootline", app: "rootline", titleKey: "t", entry: "rootline/index.html", capabilities: ["windows"], menus: [] },
          { window: "ghost", app: "ghost", titleKey: "t", entry: "ghost/index.html", capabilities: ["windows"], menus: [] },
        ],
        strings: {},
      }),
    }),
    loadClassicScriptOnce: async () => {}, loadStylesheetOnce: async () => {},
    t: (k) => k, currentLanguage: "en", setStatus: () => {},
    openWindow: async (name) => {
      const win = windowsByName[name];
      if (!win) return;
      win.classes.delete("is-hidden");
      observers.get(win)?.();
    },
  })
installTrBridge(ctx);;
  ctx.window = ctx;
  ctx.AISystem6WindowManager = { openWindow: ctx.openWindow };
  ctx.AISystem6Admissions = {
    windowRecord: (name) => (windowsByName[name] ? { extracted: "bonsai-city", app: name, phone: 2 } : null),
  };
  let shellBroken = false;
  ctx.AISystem6ApplicationShell = {
    createWindow: (options) => {
      if (shellBroken && options.windowName === "ghost") throw new Error("no shell for ghost");
      made.add(options.windowName);
      return windowsByName[options.windowName];
    },
  };
  ctx.AISystem6AppBridgeHost = {
    importLegacyState: async () => null, importLegacySources: async () => null, importLegacyStores: async () => null, broadcastLanguage() {},
    attach: (options) => {
      welcomes.push({ window: options.windowName, launch: options.launch ?? null });
      const session = {
        status: "ready",
        emit: (method, params) => { launches.push({ window: options.windowName, method, params }); return true; },
        suspend: async () => ({ ok: true, result: {} }),
        resume: async () => {},
        dispose: async () => {},
        menuState: () => ({}), commandAvailable: () => false, commandChecked: () => false, command: async () => ({ handled: false }),
      };
      if (options.windowName === "bonsaiCity") {
        openFromBonsai = (target, launch) => options.openWindow(target, session, launch);
      }
      options.onHost?.("ready");
      return session;
    },
  };
  runExtractedApps(ctx);
  test.assert(ctx.AISystem6AppFrames.legacySources["bonsai-city"]["joyride:letters-queue"]
    && !ctx.AISystem6AppFrames.legacySources["bonsai-city"]["joyride:letters"],
    "LEGACY_SOURCES for bonsai-city maps ai-system6-joyride-letters to joyride:letters-queue only");
  test.assert(JSON.stringify(ctx.AISystem6AppFrames.legacySources["endfield-terminal"]?.recent)
    === JSON.stringify([{ local: "ai-system6-endfield-recent" }]),
    "LEGACY_SOURCES for endfield-terminal carries the old recent queries into state key recent");

  await ctx.AISystem6AppFrames.ensure("bonsaiCity");
  winCity.classes.delete("is-hidden"); observers.get(winCity)?.();
  await new Promise((r) => setTimeout(r, 5));
  test.assert(typeof openFromBonsai === "function", "bonsaiCity's attach exposes window.open to the host");

  // First-open path: openWindow shows the sibling so attach puts launch on welcome.
  await openFromBonsai("rootline", { cityId: "city-first" });
  await new Promise((r) => setTimeout(r, 5));
  test.assert(welcomes.some((entry) => entry.window === "rootline" && entry.launch?.cityId === "city-first"), "a first-open sibling receives the launch on welcome.launch");

  // Already-open path (kept): launch.changed.
  await ctx.AISystem6AppFrames.ensure("joyride");
  winRide.classes.delete("is-hidden"); observers.get(winRide)?.();
  await new Promise((r) => setTimeout(r, 5));
  await openFromBonsai("joyride", { cityId: "city-42" });
  test.assert(launches.some((entry) => entry.window === "joyride" && entry.method === "launch.changed" && entry.params?.launch?.cityId === "city-42"), "an already-open sibling receives launch.changed with the launch object");

  // Failure path: ensure throws after pending is set; later open has no stale launch.
  shellBroken = true;
  let failed = false;
  try {
    await openFromBonsai("ghost", { cityId: "stale-should-clear" });
  } catch (error) {
    failed = true;
  }
  test.assert(failed, "opening a sibling whose ensure fails throws");
  shellBroken = false;
  launches.length = 0;
  await openFromBonsai("joyride", { cityId: "city-fresh" });
  test.assert(launches.some((entry) => entry.params?.launch?.cityId === "city-fresh")
    && !launches.some((entry) => entry.params?.launch?.cityId === "stale-should-clear"),
    "after a failed open a later open has no stale pending launch");

  // Cross-group desk-made open (Micropolis → Bonsai): openWithLaunch puts
  // { micropolisRecordId } on welcome or launch.changed. An app-made
  // window.open may carry the same field as plain data; this host never
  // turns a launch into a city-read grant (grants live only in the bridge).
  welcomes.length = 0;
  launches.length = 0;
  test.assert(typeof ctx.AISystem6AppFrames.openWithLaunch === "function", "the extracted-app host exposes desk-made openWithLaunch");
  await ctx.AISystem6AppFrames.quit("bonsaiCity");
  await ctx.AISystem6AppFrames.openWithLaunch("bonsaiCity", { micropolisRecordId: "city-from-micro" });
  await new Promise((r) => setTimeout(r, 5));
  test.assert(welcomes.some((entry) => entry.window === "bonsaiCity" && entry.launch?.micropolisRecordId === "city-from-micro"),
    "a desk-made openWithLaunch delivers { micropolisRecordId } on bonsaiCity welcome on first open");

  launches.length = 0;
  await ctx.AISystem6AppFrames.openWithLaunch("bonsaiCity", { micropolisRecordId: "city-again" });
  test.assert(launches.some((entry) => entry.window === "bonsaiCity" && entry.method === "launch.changed" && entry.params?.launch?.micropolisRecordId === "city-again"),
    "a desk-made openWithLaunch delivers { micropolisRecordId } as launch.changed when bonsaiCity is already open");

  launches.length = 0;
  await openFromBonsai("joyride", { micropolisRecordId: "smuggled", cityId: "city-42" });
  test.assert(launches.some((entry) => entry.window === "joyride" && entry.params?.launch?.micropolisRecordId === "smuggled" && entry.params?.launch?.cityId === "city-42"),
    "an app-made launch may carry micropolisRecordId as plain data but the extracted-app host creates no city-read grant from it");
}

// legacyImport is copy-once across both tables: sources then stores, one `_import`.
{
  const appsSource = readSource(join(root, "apps", "desktop", "app", "features", "extracted-apps.js"), "utf8");
  const databases = new Map();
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
      const req = {};
      setTimeout(() => {
        let db = databases.get(name);
        const fresh = !db;
        if (!db) { db = { version, stores: new Map() }; databases.set(name, db); }
        req.result = {
          objectStoreNames: { contains: (store) => db.stores.has(store) },
          createObjectStore: (store) => { db.stores.set(store, new Map()); },
          close() {},
          transaction(storeName, mode = "readonly") {
            const tx = { pending: 0, mode };
            tx.objectStore = () => {
              const data = db.stores.get(storeName) || (db.stores.set(storeName, new Map()), db.stores.get(storeName));
              return {
                get: (key) => request(tx, () => (data.has(keyOf(key)) ? structuredClone(data.get(keyOf(key)).value) : undefined)),
                put: (value, key) => request(tx, () => {
                  if (name === "ai-system-6-db" && mode === "readwrite" && tx._importing) tx._wroteMain = true;
                  data.set(keyOf(key), { key, value: structuredClone(value) });
                  return key;
                }),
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
  const lsStore = new Map([
    ["ai-system6-joyride-prefs", JSON.stringify({ style: "mono" })],
    ["ai-system6-joyride-letters", JSON.stringify([{ from: "joyride" }])],
    ["ai-system6-pot-letters", JSON.stringify({})],
    ["ai-system6-joyride-scores", JSON.stringify([])],
    ["ai-system6-joyride-career", JSON.stringify({})],
    ["ai-system6-joyride-last-town", JSON.stringify({ id: "b1" })],
  ]);
  const ctx = vm.createContext({
    console, setTimeout, clearTimeout, structuredClone, Blob, URL,
    MessageChannel, crypto: globalThis.crypto,
    indexedDB,
    IDBKeyRange: { bound: (lower, upper) => ({ lower, upper }) },
    localStorage: {
      getItem(key) { return lsStore.has(key) ? lsStore.get(key) : null; },
      setItem(key, value) { lsStore.set(key, String(value)); },
      removeItem(key) { lsStore.delete(key); },
      key(index) { return [...lsStore.keys()][index] ?? null; },
      get length() { return lsStore.size; },
    },
    location: { origin: "http://desk.test" },
    document: { documentElement: { dataset: {} }, addEventListener() {}, baseURI: "http://desk.test/" },
    addEventListener() {}, removeEventListener() {},
    matchMedia: () => ({ matches: false }),
    getComputedStyle: () => ({ getPropertyValue: () => "" }),
    currentLanguage: "en", workspaceProfile: "desktop",
    AISystem6WriteLease: { isReadOnly: () => false, on: () => () => {} },
  })
installTrBridge(ctx);;
  ctx.window = ctx;
  ctx.AISystem6WindowManager = { openWindow: ctx.openWindow };
  const appState = new Map();
  const stateKey = (groupId, key) => `${groupId}\u0000${key}`;
  ctx.AISystem6StoragePort = {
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
  runAppBridgeHost(ctx);

  runExtractedApps(ctx);
  const tables = ctx.AISystem6AppFrames;
  test.assert(Boolean(tables.legacySources["bonsai-city"]) && !("legacyStores" in tables),
    "the host exposes the real LEGACY_SOURCES table and carries no legacy store copy");
  // The three windows of the group attach together on a restore: one import runs.
  const readGetItem = ctx.localStorage.getItem;
  let prefsReads = 0;
  ctx.localStorage.getItem = (key) => { if (key === "ai-system6-joyride-prefs") prefsReads += 1; return readGetItem(key); };
  await Promise.all([tables.legacyImport("bonsai-city"), tables.legacyImport("bonsai-city"), tables.legacyImport("bonsai-city")]);
  ctx.localStorage.getItem = readGetItem;
  test.assert(prefsReads === 1, "three windows of a group attaching together run the legacy import once");
  const meta = await ctx.AISystem6AppBridgeHost.readState("bonsai-city", "_import");
  test.assert(Array.isArray(meta?.keys) && meta.keys.includes("joyride:letters-queue") && meta.mainStores === undefined,
    "after legacyImport, _import names the copied source keys and no main-database stores");
  test.assert((await ctx.AISystem6AppBridgeHost.readState("bonsai-city", "joyride:prefs"))?.style === "mono",
    "the localStorage prefs copy into group state");
  const afterFirst = JSON.stringify(await ctx.AISystem6AppBridgeHost.readState("bonsai-city", "_import"));
  await tables.legacyImport("bonsai-city");
  test.assert(JSON.stringify(await ctx.AISystem6AppBridgeHost.readState("bonsai-city", "_import")) === afterFirst,
    "a second legacyImport changes nothing: sources are copied once");
}

// Manifest `services` list is handed to the bridge host on attach (plan 3.8).
{
  const source = readSource(join(root, "apps", "desktop", "app", "features", "extracted-apps.js"), "utf8");
  const element = (tag = "div") => {
    const el = {
      tag, children: [], parent: null, attrs: {}, classes: new Set(),
      dataset: {}, textContent: "", statusEl: null,
      classList: {
        add: (...n) => n.forEach((x) => el.classes.add(x)),
        remove: (...n) => n.forEach((x) => el.classes.delete(x)),
        contains: (n) => el.classes.has(n),
      },
      setAttribute(name, value) { el.attrs[name] = String(value); },
      getAttribute(name) { return Object.prototype.hasOwnProperty.call(el.attrs, name) ? el.attrs[name] : null; },
      appendChild(child) { child.parent = el; el.children.push(child); return child; },
      append(...c) { c.forEach((x) => el.appendChild(x)); },
      remove() { if (el.parent) el.parent.children = el.parent.children.filter((x) => x !== el); },
      contains: (c) => el.children.includes(c),
      querySelector: (sel) => (sel === "iframe" ? el.children.find((c) => c.tag === "iframe") || null : null),
    };
    return el;
  };
  const win = element("section");
  win.classes.add("is-hidden");
  const pane = element("div");
  win.applicationPane = pane;
  const attachOptions = [];
  let made = false;
  let observer = null;
  const ctx = vm.createContext({
    console, setTimeout, clearTimeout, URLSearchParams,
    document: {
      querySelector: (sel) => (made && sel.includes('data-window="meme"') ? win : null),
      createElement: (tag) => element(tag),
      documentElement: element("html"),
    },
    MutationObserver: class { constructor(cb) { this.cb = cb; } observe() { observer = this.cb; } },
    fetch: async () => ({
      ok: true,
      json: async () => ({
        version: "1.0.0",
        windows: [{
          window: "meme",
          app: "meme",
          titleKey: "t",
          entry: "index.html",
          capabilities: ["services", "state"],
          services: ["bureaucracyMeme.captions"],
          menus: [],
        }],
        strings: {},
      }),
    }),
    loadClassicScriptOnce: async () => {}, loadStylesheetOnce: async () => {},
    t: (k) => k, currentLanguage: "en", setStatus: () => {},
  })
installTrBridge(ctx);;
  ctx.window = ctx;
  ctx.AISystem6WindowManager = { openWindow: ctx.openWindow };
  ctx.AISystem6Admissions = { windowRecord: () => ({ extracted: "meme", app: "meme" }) };
  ctx.AISystem6ApplicationShell = {
    createWindow: () => { made = true; return win; },
  };
  ctx.AISystem6AppBridgeHost = {
    importLegacyState: async () => null, importLegacySources: async () => null, importLegacyStores: async () => null, broadcastLanguage() {},
    attach: (options) => {
      attachOptions.push(options);
      return {
        status: "ready",
        suspend: async () => ({ ok: true, result: {} }),
        resume: async () => {},
        dispose: async () => {},
        menuState: () => ({}), commandAvailable: () => false, commandChecked: () => false, command: async () => ({ handled: false }),
      };
    },
  };
  runExtractedApps(ctx);
  await ctx.AISystem6AppFrames.ensure("meme");
  win.classes.delete("is-hidden");
  observer?.();
  await new Promise((r) => setTimeout(r, 5));
  test.assert(JSON.stringify(attachOptions[0]?.services) === JSON.stringify(["bureaucracyMeme.captions"]),
    "the extracted-app host passes the manifest services list to the bridge attach");
  test.assert(JSON.stringify(attachOptions[0]?.capabilities) === JSON.stringify(["services", "state"]),
    "the extracted-app host still passes the manifest capabilities list beside services");
  // A user app is admitted with the writer's approvals (plan step 6): the
  // manifest may ask for more, and the attach withholds what was not approved.
  test.assertIncludes(source, "const approved = record.userApp", "the attach reads a user app's approved capabilities and services");
  test.assertIncludes(source, "const withhold = approved", "the attach withholds a capability the writer did not approve");
  test.assertIncludes(source, "? declaredServices.filter((name) => approved.services.includes(name))", "the attach passes only the approved services");
}

// CMF Studio's View menu: the desk no longer asks a desk module which view is
// current. Its manifest marks the three View rows checkable, and the host draws
// a check only where the frame's last menu.state put one.
{
  const source = readSource(join(root, "apps", "desktop", "app", "features", "extracted-apps.js"), "utf8");
  const manifest = JSON.parse(readSource(join(root, "apps", "desktop", "apps", "cmf-studio", "app.manifest.json"), "utf8"));
  const viewRows = manifest.windows[0].menus.flatMap((menu) => menu.items || []).filter((item) => item.checkable).map((item) => item.action);
  test.assert(JSON.stringify(viewRows) === JSON.stringify(["cmf-view-front", "cmf-view-back", "cmf-view-side"]), "CMF Studio's manifest marks its three View rows checkable");
  const element = () => {
    const el = { attrs: {}, children: [], classes: new Set(["is-hidden"]), style: { setProperty() {} },
      classList: { contains: (n) => el.classes.has(n), add: (n) => el.classes.add(n), remove: (n) => el.classes.delete(n) },
      setAttribute(k, v) { el.attrs[k] = String(v); }, appendChild(c) { el.children.push(c); return c; }, append() {}, remove() {},
      contains: () => false, querySelector: () => null };
    return el;
  };
  const win = element();
  win.applicationPane = element();
  let made = false;
  let shown = () => {};
  const menuCache = { checked: {} };
  const ctx = vm.createContext({
    console, setTimeout, clearTimeout, URLSearchParams,
    document: { querySelector: (sel) => (made && sel.includes('data-window="cmfStudio"') ? win : null), createElement: () => element(), documentElement: element() },
    MutationObserver: class { constructor(cb) { shown = cb; } observe() {} },
    fetch: async () => ({ ok: true, json: async () => manifest }),
    loadClassicScriptOnce: async () => {}, loadStylesheetOnce: async () => {},
    t: (k) => k, currentLanguage: "en", setStatus: () => {},
  })
installTrBridge(ctx);;
  ctx.window = ctx;
  ctx.AISystem6WindowManager = { openWindow: ctx.openWindow };
  ctx.AISystem6Admissions = { windowRecord: () => ({ extracted: "cmf-studio", app: "cmfStudio" }) };
  ctx.AISystem6ApplicationShell = { createWindow: () => { made = true; return win; } };
  ctx.AISystem6AppBridgeHost = {
    importLegacyState: async () => null, importLegacySources: async () => null, importLegacyStores: async () => null, broadcastLanguage() {},
    attach: () => ({
      status: "ready", suspend: async () => ({ ok: true, result: {} }), resume: async () => {}, dispose: async () => {},
      menuState: () => menuCache, commandAvailable: () => true,
      commandChecked: (action) => menuCache.checked[action] === true, command: async () => ({ handled: true }),
    }),
  };
  runExtractedApps(ctx);
  await ctx.AISystem6AppFrames.ensure("cmfStudio");
  win.classes.delete("is-hidden");
  shown();
  await new Promise((r) => setTimeout(r, 5));
  menuCache.checked = { "cmf-view-back": true, "cmf-view-front": false };
  test.assert(ctx.AISystem6AppFrames.checked("cmf-view-back") === true, "a View row the frame marked in menu.state is drawn checked");
  test.assert(ctx.AISystem6AppFrames.checked("cmf-view-front") === false, "a View row the frame did not mark is drawn unchecked");
  test.assert(ctx.AISystem6AppFrames.checked("cmf-shuffle") === false, "a row the manifest does not mark checkable is never checked");
}

test.finish();
