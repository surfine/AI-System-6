// OpenTTD / 运输大亨 is a summoned game, one of at most three game ports.
// The wasm build (OpenTTD 15.3, GPLv2) is an extracted app: the pinned tree
// apps/desktop/apps/openttd/ (served at /apps/openttd/, with /assets/openttd/
// kept as an alias) loads inside an iframe that the generic extracted-app
// host draws from the tree's app.manifest.json. The game must never touch the
// boot bundles or the floppy budget.

import { admissionRows, admittedApplicationGroup, createFeatureTest, exists, read, readAppSurface, windowApp } from "../helpers/feature-test-harness.mjs";

const test = createFeatureTest("openttd");
const index = read("index.html");
const appJs = read("app.js");
const appManifest = JSON.parse(read("apps/desktop/apps/openttd/app.manifest.json"));
const openttdWindow = appManifest.windows[0];
const lock = JSON.parse(read("apps/desktop/apps.lock.json"));
const lockRow = lock.apps.find((row) => row.id === "openttd");
const extractedHost = read("app/features/extracted-apps.js");
const admissions = read("app/core/app-admissions.js");
// The shell page splits into markup and script: the strict CSP
// (script-src 'self') forbids inline scripts, so the logic lives in shell.js.
const shellHtml = read("apps/desktop/apps/openttd/index.html");
const shell = shellHtml + "\n" + read("apps/desktop/apps/openttd/shell.js");
const styles = read("styles/93-extracted-apps.css");
const manifest = read("tooling/runtime-manifest.mjs");
const styleManifest = read("tooling/style-manifest.mjs");
const releaseManifest = exists("tooling/web-release-manifest.mjs")
  ? read("tooling/web-release-manifest.mjs")
  : "";
const snapshotManifest = exists("tooling/public-snapshot-manifest.mjs")
  ? read("tooling/public-snapshot-manifest.mjs")
  : "";
const packageJson = read("package.json");
const app = readAppSurface([
  "app/core/config.js",
  "app/core/actions.js",
  "app/core/multi-finder.js",
  "app/core/window-manager.js",
  "app/core/system-icons.js",
]);
const bridgeVendored = read("apps/desktop/apps/openttd/ais6-bridge.js");
const en = read("app/data/translations-en.js");
const zh = read("app/data/translations-zh.js");
const menus = read("app/data/menus.js");

// --- app registration: the admission row names the extracted group ---
test.assertNotIncludes(index, 'data-window="openttd"', "OpenTTD window frame stays off the startup disk");
test.assertIncludes(extractedHost, "data-window", "the generic host (not a game module) installs the OpenTTD window frame from the manifest");
test.assert(openttdWindow.window === "openttd" && openttdWindow.app === "openttd" && openttdWindow.entry === "index.html", "the manifest declares the openttd window, app id and entry page");
test.assertNotIncludes(index, 'data-action="open-openttd"', "the dynamic Games folder avoids a duplicate boot-time launcher");
test.assert(admittedApplicationGroup("open-openttd") === "games", "Applications folder dynamic list includes OpenTTD");
test.assertIncludes(appJs, '"open-applications-folder-path:afterHours"', "After Hours (with the games) is reachable from the Applications root");
test.assertIncludes(appJs, 'applicationItems?.("games")', "After Hours lists the games from the admission table");
test.assertIncludes(admissions, 'multiFinder: "OpenTTD"', "MultiFinder labels the app from the admission table");
test.assert(windowApp("openttd") === "openttd", "window maps to its own app id");
test.assertIncludes(admissions, 'extracted: "openttd"', "the admission row names the extracted group instead of a lazy module");
test.assertNotIncludes(admissions, 'load: "openttd"', "the admission row has no desk module loader any more");
test.assert(admissionRows().openttd?.extracted === "openttd" && admissionRows().openttd?.command === "open-openttd", "the row opens the window through its registered command and the extracted host");
test.assert(lockRow && lockRow.repo === "surfine/openttd-web" && /^[0-9a-f]{64}$/.test(lockRow.treeSha256), "apps.lock.json pins the OpenTTD tree");
test.assert(lockRow.ownStorage?.includes("idbfs") && lockRow.engineFiles?.includes("openttd.js"), "the lock records the engine's own IDBFS storage and its engine file (G1)");
test.assertNotIncludes(app, "ensureOpenTTDModule", "no desk loader for OpenTTD remains: openWindow reaches the game through the extracted host");
test.assertNotIncludes(manifest, "app/features/openttd.js", "the desk module is gone from the runtime manifest");
test.assertIncludes(extractedHost, "AISystem6RegisterApplicationMenuSet", "the extracted host registers the manifest's menu set");
test.assert(openttdWindow.menus.some((menu) => menu.id === "file" && menu.items.some((item) => item.action === "close-active-window")), "the manifest declares the File menu with Close");
test.assertNotIncludes(menus, "const openttdMenus", "OpenTTD menu declarations stay off the startup floppy");
const lazyBlock = manifest.slice(manifest.indexOf("export const lazyRuntimePaths"));
test.assertIncludes(lazyBlock, '"app/features/extracted-apps.js"', "the host module stays lazy in lazyRuntimePaths");
test.assertIncludes(extractedHost, "window.AISystem6AppFrames =", "the host module installs the AISystem6AppFrames surface");
const shellJs = read("apps/desktop/apps/openttd/shell.js");
test.assert(!shellJs.includes("\nimport ") && !shellJs.includes("\nexport "), "the iframe shell script is a classic script, not an ES module");

// --- the game payload stays out of the boot path ---
test.assertNotIncludes(index, "openttd.js", "index.html never references the wasm loader");
test.assertNotIncludes(index, "assets/openttd", "index.html never preloads game assets");
test.assertNotIncludes(index, "apps/openttd", "index.html never preloads the extracted tree");
test.assertIncludes(shellHtml, '<script src="openttd.js"></script>', "the page (not the desk) loads the wasm loader");
test.assert(openttdWindow.entry === "index.html" && extractedHost.includes("frame.src"), "the iframe loads the tree's entry page, set only when the host attaches the frame");
test.assertIncludes(styleManifest, "styles.extracted-apps.css", "styles ship as a lazy bundle, not in the boot CSS");
test.assertIncludes(styles, ".extracted-app-window .extracted-app-frame", "the frame styling is scoped to a framed window");
test.assert(openttdWindow.statusClass === "openttd-details-bar", "the OpenTTD manifest still gives its window a details bar");
test.assertIncludes(styles, ".extracted-app-status", "the details bar a manifest's statusClass asks for is styled");

// --- mobile: full-screen app page ---
test.assert(admissionRows().openttd?.phone === 2, "appId opts into the mobile full-screen shell through its admission row");
test.assert(openttdWindow.phone === 2, "the manifest declares the same phone role as the admission row");

// --- quit handshake keeps saves safe, then frees the wasm loop ---
test.assertIncludes(extractedHost, "session?.dispose()", "quitting the window disposes the session, which asks the page to flush first");
test.assertIncludes(shell, 'bridge.handle("lifecycle.dispose"', "the page answers the dispose request by flushing IDBFS");
test.assertIncludes(shell, "return sync().then(", "dispose resolves only after the flush finishes");
test.assertIncludes(shell, 'bridge.handle("lifecycle.suspend"', "the page pauses on the bridge's suspend instead of a raw host message");
test.assertIncludes(shell, 'bridge.handle("lifecycle.resume"', "the page resumes on the bridge's resume");
test.assertIncludes(extractedHost, "record.session.suspend({ cause })", "the host suspends the frame when its window is hidden, collapsed or minimised");
test.assertIncludes(bridgeVendored, "ais6", "the page carries the vendored bridge, which validates the desk by its port");
test.assertIncludes(shell, "window.openttd_syncfs", "shell flushes persistent storage via the pre.js hook");
test.assertIncludes(shell, '"pagehide"', "shell syncs when the page goes away");
test.assertIncludes(shell, "syncInFlight", "lifecycle signals cannot overlap IDBFS writes");

// --- honest host contract: the page reports through the bridge ---
test.assertIncludes(extractedHost, "AISystem6WasmHostContract", "the host applies the shared honesty contract");
test.assertIncludes(read("app/core/wasm-host-contract.js"), "binary", "the shared contract still carries the binary flag");
test.assertIncludes(extractedHost, "wasm: 0, binary: 0", "the extracted host declares a plain framed page; the engine's honesty comes from the page's own reports");
test.assert(openttdWindow.status.failed === "openttd_status_timeout" && openttdWindow.status.loading === "openttd_status_loading", "a hung page becomes a visible timeout status through the manifest's status keys");
test.assertIncludes(extractedHost, 'state === "fail" || state === "crash"', "fail/crash map into the failed status key through the host");
test.assertIncludes(shell, "bridge.ready()", "the page tells the desk it is ready through the bridge");
test.assertIncludes(shell, "bridge.status(queued[i])", "the page speaks its status through bridge.status");
test.assertIncludes(shell, 'host: "crash", key: "openttd_status_crashed"', "a crash reports the crash host state with its status key");
test.assertIncludes(shell, 'host: "ready", key: "openttd_status_paused"', "pause reports its own status key");
test.assertIncludes(shell, 'key: "openttd_status_running"', "running reports its own status key");
test.assertIncludes(shell, 'key: "openttd_status_exited"', "an exited game reports its own status key");
test.assert(appManifest.strings.en.openttd_status_missing_binary.includes("build/build.md") && appManifest.strings.zh.openttd_status_missing_binary, "missing-binary text lives in the manifest strings and documents the required rebuild (build/build.md)");
test.assertIncludes(shell, "openttd_status_loading", "the page announces loading through the bridge");

// --- Chinese + touch are the point of this port ---
test.assertIncludes(shell, "simplified_chinese.lng", "first-run config starts the game in Chinese");
test.assertIncludes(shell, "fusion-pixel-12px-proportional-zh_hans.ttf", "first-run config wires the CJK pixel font");
test.assertIncludes(shell, "touchstart", "shell owns the touch layer");
test.assertIncludes(shell, "WheelEvent", "pinch maps to wheel zoom");
test.assertIncludes(shell, "LONG_PRESS_MS", "long-press maps to the right button");
test.assertIncludes(shell, "touch-action: none", "browser gestures are suppressed on the canvas");
test.assertIncludes(shell, "em_openttd_set_resolution", "viewport changes resize the game surface live");
test.assertIncludes(shell, "width: 100% !important", "canvas stays glued to the pane; no black bars while the surface catches up");
test.assertIncludes(shell, "rotate-hint", "narrow portrait suggests landscape without blocking play");
test.assertIncludes(shell, "rotateHintSeen", "the landscape hint is remembered only for the life of the page");
test.assert(!/rotate-hint["']\s*,\s*value|key:\s*["']rotate-hint["']|state\.get\(\s*\{\s*key:\s*["']rotate-hint/.test(shell) && !shell.includes("loadRotateHint"), "the landscape hint is not stored in bridge state (once per page, not once ever)");

// --- release plumbing ---
if (releaseManifest && snapshotManifest) {
  test.assertIncludes(releaseManifest, '"apps"', "web release ships the extracted trees, the game directory among them");
  test.assertIncludes(releaseManifest, '"styles.extracted-apps.css"', "web release ships the lazy style bundle");
  test.assertIncludes(snapshotManifest, "apps/desktop/apps/openttd/openttd.wasm", "public snapshot excludes the wasm binary (N6 omit policy)");
  test.assertIncludes(snapshotManifest, "apps/desktop/apps/openttd/openttd.js", "public snapshot excludes the js glue (N6 omit policy)");
  test.assertIncludes(snapshotManifest, "apps/desktop/apps/openttd/openttd.data", "public snapshot excludes the data pack (N6 omit policy)");
  test.assertIncludes(read("apps/desktop/apps/openttd/build/build.md"), "N6", "the build notes document the N6 public omit -> missing binary policy");
  test.assertIncludes(packageJson, '"apps/desktop/apps/**/*"', "native packaging includes the complete wasm payload with the extracted trees");
  test.assertIncludes(packageJson, '"apps/desktop/styles.extracted-apps.css"', "native packaging includes the lazy stylesheet");
} else {
  // Publishing and deployment manifests are intentionally absent from the
  // public source. Verify that public source directly: the rebuildable shell
  // and lazy style ship, while all three generated wasm outputs stay out.
  test.assert(exists("apps/desktop/apps/openttd/index.html"), "public source ships the OpenTTD shell page");
  test.assert(exists("apps/desktop/apps/openttd/shell.js"), "public source ships the OpenTTD shell logic");
  test.assert(exists("apps/desktop/styles.extracted-apps.css"), "the public build emits the lazy stylesheet");
  for (const binary of ["openttd.js", "openttd.wasm", "openttd.data"]) {
    test.assert(!exists(`apps/desktop/apps/openttd/${binary}`), `public source excludes generated ${binary}`);
  }
}
test.assertIncludes(
  read("apps/desktop/apps/openttd/build/patches/emscripten-zh.patch"),
  "if (key == 0x00A0 || key == 0x2003) key = U' ';",
  "the reproducible engine patch maps Fusion Pixel's blank spacing characters to a real space glyph",
);
test.assert(exists("apps/desktop/apps/openttd/SOURCE.txt") && exists("apps/desktop/apps/openttd/build/build-openttd.sh"), "the source note and the build script travel with the tree");

// --- localization parity for the visible chrome ---
["openttd_label", "app_desc_openttd", "applications_after_hours"].forEach((key) => {
  test.assertIncludes(en, `${key}:`, `en table has ${key}`);
  test.assertIncludes(zh, `${key}:`, `zh table has ${key}`);
});
// The game's own chrome strings travel in the manifest, in both languages.
["openttd_title", "openttd_status_loading", "openttd_status_timeout", "openttd_status_missing_binary", "openttd_retry"].forEach((key) => {
  test.assert(typeof appManifest.strings.en[key] === "string" && appManifest.strings.en[key], `manifest en strings have ${key}`);
  test.assert(typeof appManifest.strings.zh[key] === "string" && appManifest.strings.zh[key], `manifest zh strings have ${key}`);
});
test.assertNotIncludes(en, "openttd_status_loading:", "the desk en table no longer carries the game's chrome strings");
test.assertNotIncludes(zh, "openttd_status_loading:", "the desk zh table no longer carries the game's chrome strings");
test.assertIncludes(zh, 'openttd_label: "运输大亨"', "Chinese label is 运输大亨");

// The page tells the bridge which version it is, and the bridge refuses a
// page that is not the pinned one (a stale cached copy). The literal is a
// second place the version lives, so it is held to the manifest here.
test.assert(new RegExp(`version: "${appManifest.version}"`).test(shell), "OpenTTD's page announces the version its manifest pins");

test.finish();
