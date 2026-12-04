// DOOM is an extracted app: the pinned tree apps/desktop/apps/doom/ (served at
// /apps/doom/, with /assets/doom/ kept as an alias) is drawn into a window by
// the generic extracted-app host from its app.manifest.json, and the page talks
// to the desk through the vendored ais6-bridge.js.
// DOOM phase two is a playable, local-only Chocolate Doom WebAssembly slice.
// The engine remains lazy and zero-WAD by default; a selected IWAD is
// validated, digested, and durably committed to iframe-owned IDBFS before an
// explicit Play gesture may start the browser main loop and audio.

import { createHash, webcrypto } from "node:crypto";
import { installTrBridge } from "../helpers/i18n-bridge.mjs";
import { readdirSync, readFileSync, statSync } from "node:fs";
import { readSource } from "../helpers/desk-source.mjs";
import { join } from "node:path";
import vm from "node:vm";
import { admissionRows, admittedApplicationGroup, createFeatureTest, desktopRoot, exists, read, readAppSurface, windowApp } from "../helpers/feature-test-harness.mjs";

const test = createFeatureTest("doom");
const index = read("index.html");
const appManifest = JSON.parse(read("apps/desktop/apps/doom/app.manifest.json"));
const doomWindow = appManifest.windows[0];
const lock = JSON.parse(read("apps/desktop/apps.lock.json"));
const lockRow = lock.apps.find((row) => row.id === "doom");
const extractedHost = read("app/features/extracted-apps.js");
const bridgeVendored = read("apps/desktop/apps/doom/ais6-bridge.js");
const admissions = read("app/core/app-admissions.js");
const shellHtml = read("apps/desktop/apps/doom/index.html");
const shell = read("apps/desktop/apps/doom/shell.js");
const wadPicker = read("apps/desktop/apps/doom/wad-picker.js");
const touchControls = read("apps/desktop/apps/doom/touch-controls.js");
const touchCss = read("apps/desktop/apps/doom/touch-controls.css");
const config = read("app/core/config.js");
const windowManager = read("app/core/window-manager.js");
const menus = read("app/data/menus.js");
const en = read("app/data/translations-en.js");
const zh = read("app/data/translations-zh.js");
const manifest = read("tooling/runtime-manifest.mjs");
const interfaceContract = read("tooling/interface-guidelines-contract.mjs");
const serverStatic = read("apps/server/server/static.ts");
// The public snapshot omits the release tooling and the engine binaries, so
// these reads are conditional exactly as they are in the OpenTTD contract.
const snapshotManifest = exists("tooling/public-snapshot-manifest.mjs")
  ? read("tooling/public-snapshot-manifest.mjs")
  : "";
const releaseManifest = exists("tooling/web-release-manifest.mjs")
  ? read("tooling/web-release-manifest.mjs")
  : "";
const releaseBuilder = exists("tooling/build-web-release.mjs")
  ? read("tooling/build-web-release.mjs")
  : "";
const releaseAssets = read("tooling/check-release-assets.mjs");
const packageJson = read("package.json");
const buildDoc = read("apps/desktop/apps/doom/build/build.md");
const buildScript = read("apps/desktop/apps/doom/build/build-doom.sh");
const runtimePatch = read("apps/desktop/apps/doom/build/patches/emscripten-runtime.patch");
const sourceReceipt = read("apps/desktop/apps/doom/SOURCE.txt");
const addedRuntimeSource = runtimePatch
  .split("\n")
  .filter((line) => line.startsWith("+") && !line.startsWith("+++"))
  .map((line) => line.slice(1))
  .join("\n");
const app = readAppSurface([
  "app/core/actions.js",
  "app/core/multi-finder.js",
  "app/core/window-manager.js",
]);

// --- application registration and one shared entry path --------------------

test.assertNotIncludes(index, 'data-window="doom"', "the DOOM window frame stays off the startup disk");
test.assert(doomWindow.window === "doom" && doomWindow.app === "doom" && doomWindow.entry === "index.html", "the manifest declares the doom window, app id and entry page (its managed window identity)");
test.assertIncludes(extractedHost, "AISystem6ApplicationShell.createWindow", "the generic host installs the frame through the shared six-appearance shell");
test.assertNotIncludes(index, 'data-action="open-doom"', "the dynamic Games folder avoids a duplicate boot-time launcher");
test.assert(admittedApplicationGroup("open-doom") === "games", "the dynamic Games folder includes DOOM");
test.assert(admissionRows().doom?.command === "open-doom" && admissionRows().doom?.extracted === "doom", "every launcher enters through the admission row's command, answered by the extracted host");
test.assertIncludes(admissions, 'multiFinder: "DOOM"', "MultiFinder labels the app from the admission table");
test.assert(windowApp("doom") === "doom", "the window declares its own app id");
test.assertIncludes(extractedHost, "AISystem6RegisterApplicationMenuSet", "the generic host registers the manifest's menu set");
test.assert(doomWindow.menus.some((menu) => menu.id === "file" && menu.items.some((item) => item.action === "close-active-window")), "the manifest declares the File menu with Close");
test.assertNotIncludes(menus, "const doomMenus", "DOOM menu declarations stay off the startup floppy");
test.assertIncludes(interfaceContract, "doom: creativeLab()", "DOOM remains a summoned immersive creative lab");
test.assert(admissionRows().doom?.extracted === "doom" && admissionRows().doom?.load === undefined && admissionRows().doom?.api === undefined,
  "session restore and direct opens share the extracted host: the window is declared whole by its admission row, with no desk loader or module API");
test.assert(admissionRows().doom?.phone === 2,
  "phones give the game one foreground work area, landscape too");
test.assert(doomWindow.phone === 2 && doomWindow.allow === "fullscreen; gamepad" && doomWindow.statusClass.includes("doom-details-bar"),
  "the manifest declares the same phone role, the frame permissions (fullscreen, gamepad) and its details bar class");
test.assert(lockRow && lockRow.repo === "surfine/chocolate-doom-web" && /^[0-9a-f]{64}$/.test(lockRow.treeSha256), "apps.lock.json pins the DOOM tree");
test.assert(lockRow.ownStorage?.includes("idbfs") && lockRow.engineFiles?.includes("chocolate-doom.js"), "the lock records the engine's own IDBFS storage (the player's IWAD and saves) and its engine file (G1)");

// --- lazy, versioned iframe boundary ----------------------------------------

test.assertNotIncludes(manifest, "app/features/doom.js", "the desk module is gone from the runtime manifest, eager and lazy");
test.assertNotIncludes(config, "AISystem6DoomLoaded", "config no longer owns a lazy loader for DOOM");
test.assertNotIncludes(config, "ensureDoomModule", "config has no DOOM module loader: the extracted host builds the window");
test.assertNotIncludes(windowManager, "AISystem6Doom", "no desk global for DOOM remains");
test.assertNotIncludes(index, "assets/doom", "desktop startup never preloads the engine payload");
test.assertNotIncludes(index, "apps/doom", "desktop startup never preloads the extracted tree");
test.assert(doomWindow.entry === "index.html" && extractedHost.includes("frame.src"), "the isolated shell is the manifest's entry page, and the iframe URL is assigned only when the host attaches");
test.assertNotIncludes(extractedHost, "Module.", "the desktop host never calls Emscripten Module APIs");
test.assertNotIncludes(extractedHost, "FS.", "the desktop host never calls the GPL filesystem API");

test.assert(appManifest.protocol === 1 && lockRow.protocol === 1, "the manifest and the lock speak bridge protocol 1");
test.assertIncludes(shell, "AIS6Bridge.connect", "the page connects through the vendored bridge");
test.assertIncludes(shell, 'appId: "doom"', "the page names its app id to the bridge");
test.assertNotIncludes(shell, "window.parent.postMessage", "the page no longer posts raw messages to the desk");
// The host's side of the same gate (origin, and the exact iframe it made) is
// run in tests/features/app-bridge.test.mjs: a foreign origin's hello, a frame
// the desk did not create, and a sandboxed stranger all get no welcome.
test.assertIncludes(bridgeVendored, "event.source !== parent || event.origin !== root.location.origin", "the page's bridge validates the exact parent and origin");
test.assertIncludes(bridgeVendored, "PROTOCOL", "the page's bridge validates the protocol");

// --- real engine, local WAD import, and persistence -------------------------

for (const asset of [
  "apps/desktop/apps/doom/wad-picker.js",
  "apps/desktop/apps/doom/touch-controls.js",
  "apps/desktop/apps/doom/touch-controls.css",
]) test.assertFile(asset, `${asset} exists`);

// The GPLv2 engine build ships wherever the binary ships — the web release and
// the packaged Mac app — but not in the public snapshot, which distributes no
// binary and therefore carries no corresponding source. Assert the real
// artifacts where they exist, and assert the deliberate exclusion where they
// do not, so an accidental disappearance can never read as "snapshot mode".
const enginePresent = exists("apps/desktop/apps/doom/chocolate-doom.wasm");
if (enginePresent) {
  for (const asset of [
    "apps/desktop/apps/doom/chocolate-doom.js",
    "apps/desktop/apps/doom/chocolate-doom.wasm",
  ]) test.assertFile(asset, `${asset} exists`);
  const wasmPath = join(desktopRoot, "apps/doom/chocolate-doom.wasm");
  const wasmHeader = readSource(wasmPath).subarray(0, 4).toString("hex");
  test.assert(wasmHeader === "0061736d", "the engine asset has the WebAssembly magic header");
  test.assert(statSync(wasmPath).size > 1_000_000, "the engine asset is a substantive build, not a placeholder");
} else if (snapshotManifest) {
  test.assertIncludes(snapshotManifest, "apps/desktop/apps/doom/chocolate-doom.wasm",
    "the engine is absent only because the public snapshot excludes it");
}
test.assertIncludes(shellHtml, '<script src="wad-picker.js"></script>', "WAD policy loads before the shell");
test.assertIncludes(shellHtml, '<script src="touch-controls.js"></script>', "touch policy loads before the shell");
test.assertIncludes(shellHtml, '<script src="shell.js"></script>', "the shell installs policy before fetching the engine");
test.assertIncludes(shell, 'engineScript.src = "chocolate-doom.js"', "the engine downloads only inside the opened iframe");
test.assertIncludes(shell, "noInitialRun: true", "the runtime never auto-starts main");
test.assertIncludes(shell, "Module.FS.filesystems.IDBFS", "the iframe owns IDBFS storage");
test.assertIncludes(shellHtml, 'id="wad-file" type="file"', "the local picker is a file input, not a network URL");
test.assertIncludes(shellHtml, 'accept=".wad,application/octet-stream"', "the local picker is scoped to WAD data");
test.assertIncludes(shellHtml, 'id="engine-play" type="button" disabled', "Play starts disabled without an IWAD");
test.assertIncludes(shell, "DoomWadPicker.create", "the shell uses the bounded WAD importer");

test.assertIncludes(wadPicker, "DEFAULT_MAX_BYTES = 128 * 1024 * 1024", "the local WAD limit is exactly 128 MiB");
test.assertIncludes(wadPicker, 'kind !== "IWAD" && kind !== "PWAD"', "the parser accepts only WAD header kinds");
test.assertIncludes(wadPicker, "directoryBytes > bytes.byteLength - directoryOffset", "the complete lump directory must stay in the file");
test.assertIncludes(wadPicker, "lumpBytes > bytes.byteLength - lumpOffset", "every lump must stay in the file");
test.assertIncludes(wadPicker, 'digestApi.digest(\n      "SHA-256"', "the browser computes SHA-256 before cataloguing data");
test.assertIncludes(wadPicker, "FS.writeFile(temporary", "WAD/catalog mutations first use temporary files");
test.assertIncludes(wadPicker, "FS.rename(temporary", "temporary files are atomically renamed");
test.assertIncludes(wadPicker, "await syncFs(false)", "an import is not reported durable before IDBFS sync");
test.assertIncludes(wadPicker, "mutationTail.then(run, run)", "WAD mutations and their sync receipts are serialized");
test.assertNotIncludes(wadPicker, "localStorage", "WAD bytes never enter desktop preference storage");
for (const networkPrimitive of ["fetch(", "XMLHttpRequest", "WebSocket", "sendBeacon(", "FormData("]) {
  test.assertNotIncludes(wadPicker, networkPrimitive, `the local WAD path does not use ${networkPrimitive}`);
}

function syntheticWad(kind = "IWAD") {
  const bytes = Buffer.alloc(12);
  bytes.write(kind, 0, 4, "ascii");
  bytes.writeUInt32LE(0, 4);
  bytes.writeUInt32LE(12, 8);
  return new Uint8Array(bytes);
}

function oneLumpWad({ lumpOffset = 28, lumpBytes = 0 } = {}) {
  const bytes = Buffer.alloc(28);
  bytes.write("IWAD", 0, 4, "ascii");
  bytes.writeUInt32LE(1, 4);
  bytes.writeUInt32LE(12, 8);
  bytes.writeUInt32LE(lumpOffset, 12);
  bytes.writeUInt32LE(lumpBytes, 16);
  bytes.write("TEST", 20, 4, "ascii");
  return new Uint8Array(bytes);
}

const wadContext = vm.createContext({
  ArrayBuffer,
  console: { warn: () => {} },
  crypto: webcrypto,
  DataView,
  TextDecoder,
  TextEncoder,
  Uint8Array,
})
installTrBridge(wadContext);;
vm.runInContext(wadPicker, wadContext);
const wadApi = wadContext.DoomWadPicker;
test.assert(wadApi.constants.defaultMaxBytes === 134_217_728, "the executable picker exports the 128 MiB cap");

const parsed = wadApi.parseWadHeader(syntheticWad());
test.assert(
  parsed.kind === "IWAD" && parsed.lumpCount === 0 && parsed.directoryOffset === 12,
  "the parser accepts a bounded local IWAD header",
);
const validLump = wadApi.parseWadHeader(oneLumpWad());
test.assert(validLump.lumpCount === 1, "the parser walks a contained lump directory");

function wadErrorCode(operation) {
  try {
    operation();
    return "";
  } catch (error) {
    return error && error.code;
  }
}

const badHeader = syntheticWad("NOPE");
const badDirectory = oneLumpWad();
new DataView(badDirectory.buffer, badDirectory.byteOffset, badDirectory.byteLength).setUint32(8, 13, true);
test.assert(wadErrorCode(() => wadApi.parseWadHeader(badHeader)) === "WAD_BAD_HEADER", "invalid WAD kinds are rejected");
test.assert(wadErrorCode(() => wadApi.parseWadHeader(badDirectory)) === "WAD_BAD_DIRECTORY", "truncated directories are rejected");
test.assert(
  wadErrorCode(() => wadApi.parseWadHeader(oneLumpWad({ lumpOffset: 27, lumpBytes: 2 }))) === "WAD_BAD_LUMP",
  "out-of-range lumps are rejected",
);
test.assert(
  wadErrorCode(() => wadApi.parseWadHeader(syntheticWad(), { maxBytes: 11 })) === "WAD_TOO_LARGE",
  "the parser enforces its configured byte cap before writing",
);

const validBytes = syntheticWad();
const browserDigest = await wadApi.sha256Hex(validBytes, webcrypto.subtle);
const nodeDigest = createHash("sha256").update(validBytes).digest("hex");
test.assert(browserDigest === nodeDigest, "the browser SHA-256 receipt covers the exact selected bytes");

function createMemoryFs() {
  const directories = new Set(["/"]);
  const files = new Map();
  const renames = [];
  return {
    files,
    renames,
    api: {
      analyzePath(path) {
        return { exists: directories.has(path) || files.has(path) };
      },
      stat(path) {
        if (!directories.has(path) && !files.has(path)) throw new Error(`ENOENT: ${path}`);
        return {};
      },
      mkdir(path) {
        directories.add(path);
      },
      writeFile(path, value) {
        files.set(path, typeof value === "string" ? value : Uint8Array.from(value));
      },
      readFile(path, options) {
        if (!files.has(path)) throw new Error(`ENOENT: ${path}`);
        const value = files.get(path);
        if (options && options.encoding === "utf8") {
          return typeof value === "string" ? value : new TextDecoder().decode(value);
        }
        return value;
      },
      rename(from, to) {
        if (!files.has(from)) throw new Error(`ENOENT: ${from}`);
        files.set(to, files.get(from));
        files.delete(from);
        renames.push([from, to]);
      },
      unlink(path) {
        if (!files.delete(path)) throw new Error(`ENOENT: ${path}`);
      },
    },
  };
}

const memoryFs = createMemoryFs();
let releasePersistentSync;
let markSyncStarted;
const syncStarted = new Promise((resolve) => { markSyncStarted = resolve; });
const persistentSync = new Promise((resolve) => { releasePersistentSync = resolve; });
const picker = wadApi.create({
  FS: memoryFs.api,
  subtle: webcrypto.subtle,
  now: () => "2026-08-13T00:00:00.000Z",
  randomToken: (() => {
    let serial = 0;
    return () => `test-${serial += 1}`;
  })(),
  userActivationActive: () => true,
  syncFs: (populate) => {
    test.assert(populate === false, "an import flushes toward IDBFS instead of repopulating from it");
    markSyncStarted();
    return persistentSync;
  },
});

const selectedFile = {
  name: "../Owned Local Data.wad",
  path: "/Users/example/secret/Owned Local Data.wad",
  size: validBytes.byteLength,
  arrayBuffer: async () => validBytes.buffer.slice(validBytes.byteOffset, validBytes.byteOffset + validBytes.byteLength),
};
let importSettled = false;
const importResultPromise = picker.importFile(selectedFile).then((result) => {
  importSettled = true;
  return result;
});
await syncStarted;
test.assert(importSettled === false, "the importer does not claim success while persistence is pending");
test.assert(
  memoryFs.renames.some(([from, to]) => from.includes(".aisystem6-import-") && to.startsWith("/doom/iwads/")),
  "the selected WAD is renamed from a hidden temporary path",
);
test.assert(
  memoryFs.renames.some(([from, to]) => from.includes(".aisystem6-catalog-") && to === "/doom/iwads/catalog.json"),
  "the catalog is atomically replaced before its sync receipt",
);
releasePersistentSync();
const importResult = await importResultPromise;
test.assert(importResult.ok === true && picker.active()?.kind === "IWAD", "a persisted IWAD becomes the active playable entry");
test.assert(
  !JSON.stringify(picker.list()).includes("/Users/example/secret"),
  "the safe catalog never records the device source path",
);
test.assert(
  [...memoryFs.files.keys()].every((path) => !path.includes(".aisystem6-")),
  "no import or catalog temporary remains after a successful receipt",
);

// --- explicit Play, browser main loop, SFX, and OPL -------------------------

test.assertIncludes(shell, "Module.callMain(", "the playable shell can invoke the engine main function");
test.assertMatches(shell, /(?:playEl|playButton|playButtonEl)\.addEventListener\("click"/,
  "only the iframe Play control owns the explicit start gesture");
test.assert(
  (shell.match(/\.callMain\(/g) || []).length === 1,
  "there is exactly one main invocation site inside the explicit Play path",
);
test.assertIncludes(shell, 'activeWad.kind === "IWAD"', "a selected PWAD cannot replace the playable base IWAD");
test.assertIncludes(shell, 'ensureDirectory("/tmp/aisystem6-doom-iwad")', "known IWAD aliases stay outside persistent IDBFS");
test.assertIncludes(shell, 'typeof window.Module.FS.symlink === "function"', "known IWAD aliases prefer a zero-copy filesystem link");
test.assertIncludes(shell, "window.Module.FS.symlink(entry.path, canonicalPath)", "the canonical alias links to the catalogued local IWAD");
test.assertIncludes(shell, "window.Module.FS.writeFile(canonicalPath, window.Module.FS.readFile(entry.path))",
  "older runtimes retain an explicit canonical-copy fallback");
test.assert(
  shell.indexOf("window.Module.FS.symlink(entry.path, canonicalPath)")
    < shell.indexOf("window.Module.FS.writeFile(canonicalPath, window.Module.FS.readFile(entry.path))"),
  "the mobile-friendly symlink path is attempted before the memory-copy fallback",
);
test.assertIncludes(shell, "selectedEnginePath = engineIwadPath(selected)", "Play passes Chocolate Doom the canonical alias when required");
test.assertIncludes(shell, '"-iwad"', "Play passes the selected local IWAD path as argv data");
test.assertIncludes(shell, '"-config"', "engine configuration stays below /doom/config");
test.assertIncludes(shell, '"-savedir"', "savegames stay below /doom/saves");
test.assertNotIncludes(extractedHost, "callMain", "desktop/session restore cannot start the engine main loop");
test.assertIncludes(runtimePatch, "emscripten_set_main_loop(D_RunFrame, 0, 1)", "the engine yields each frame to the browser loop");
test.assertIncludes(buildScript, "-DENABLE_SDL2_MIXER=ON", "the browser build enables SDL2_mixer SFX");
test.assertIncludes(runtimePatch, "USE_SDL_MIXER=2", "the Emscripten link uses SDL2_mixer");
test.assertIncludes(runtimePatch, "SDL2_MIXER_FORMATS=[]", "no compressed music decoder payload is fetched");
test.assertIncludes(buildScript, "-DCMAKE_DISABLE_FIND_PACKAGE_FluidSynth=TRUE", "the build introduces no SoundFont dependency");
test.assertMatches(buildDoc, /built-in OPL/i, "build documentation records Chocolate Doom's built-in OPL music path");
test.assertIncludes(buildScript, "-DENABLE_SDL2_NET=OFF", "multiplayer networking stays out of this slice");
for (const forbiddenRuntime of ["USE_PTHREADS", "SharedArrayBuffer", "USE_SDL_NET=2"]) {
  const addedRuntimeLine = new RegExp(`^\\+(?!\\+\\+\\+).*${forbiddenRuntime.replace(/[.*+?^${}()|[\\]\\]/g, "\\$&")}`, "m");
  test.assertNotMatches(runtimePatch, addedRuntimeLine, `${forbiddenRuntime} is not added by the engine patch`);
}

// --- normalized native input plus four touch compositions ------------------

const inputFields = ["move", "strafe", "turn", "fire", "use", "run", "map", "menu", "weaponDelta"];
for (const field of inputFields) {
  test.assertIncludes(touchControls, `"${field}"`, `the touch frame declares ${field}`);
  test.assertIncludes(shell, `.${field}`, `the shell forwards ${field}`);
}
test.assertIncludes(runtimePatch, "void AI_DoomWebInput(double move, double strafe, double turn", "the native bridge starts with three normalized axes");
test.assertIncludes(runtimePatch, "int fire, int use, int run", "the native bridge carries the three held actions");
test.assertIncludes(runtimePatch, "int map, int menu, int weapon_delta", "the native bridge carries map/menu/weapon pulses");
test.assertIncludes(runtimePatch, "D_PostEvent(&event)", "normalized input becomes native Doom events");
test.assertIncludes(runtimePatch, "_AI_DoomWebInput", "the browser build exports the native input bridge");
test.assertMatches(shell, /cwrap\(\s*"AI_DoomWebInput"\s*,\s*null\s*,\s*\[\s*"number"(?:\s*,\s*"number"){8}\s*,?\s*\]/,
  "the shell binds exactly nine native input values");

function cFunctionBlock(source, functionName) {
  var nameIndex = source.indexOf(functionName + "(");
  if (nameIndex < 0) return "";
  var openIndex = source.indexOf("{", nameIndex);
  if (openIndex < 0) return "";
  var depth = 0;
  for (var index = openIndex; index < source.length; index += 1) {
    if (source[index] === "{") depth += 1;
    if (source[index] === "}") depth -= 1;
    if (depth === 0) return source.slice(nameIndex, index + 1);
  }
  return "";
}

const nativeInputBlock = cFunctionBlock(addedRuntimeSource, "AI_DoomWebInput");
const releaseAllBlock = cFunctionBlock(addedRuntimeSource, "AI_DoomWebReleaseAll");
test.assertMatches(nativeInputBlock, /if\s*\(\s*menuactive\s*\)/,
  "the native bridge gives an active Chocolate Doom menu its own input path");
test.assertIncludes(addedRuntimeSource, "ev_joystick", "native menu controls use Chocolate Doom joystick events");
for (const direction of ["JOY_DIR_NONE", "JOY_DIR_UP", "JOY_DIR_DOWN", "JOY_DIR_LEFT", "JOY_DIR_RIGHT"]) {
  test.assertIncludes(addedRuntimeSource, direction, `native menu direction uses ${direction}`);
}
test.assertMatches(addedRuntimeSource, /\b[A-Za-z_]\w*\s*<<\s*DPAD_SHIFT/,
  "native menu direction is encoded in Chocolate Doom's D-pad field");

const directMapPulses = nativeInputBlock.match(
  /if\s*\(\s*map\s*!=\s*0\s*\)\s*\{\s*PulseKey\(key_map_toggle\);\s*\}/g,
) || [];
const directMenuPulses = nativeInputBlock.match(
  /if\s*\(\s*menu\s*!=\s*0\s*\)\s*\{\s*PulseKey\(key_menu_activate\);\s*\}/g,
) || [];
const directWeaponPulses = nativeInputBlock.match(
  /if\s*\(\s*weapon_delta\s*!=\s*0\s*\)\s*\{\s*PulseKey\(weapon_delta\s*>\s*0\s*\?\s*key_nextweapon\s*:\s*key_prevweapon\);\s*\}/g,
) || [];
test.assert(directMapPulses.length === 1,
  "each nonzero Map pulse call is consumed directly by the native bridge");
test.assert(directMenuPulses.length === 2,
  "each nonzero Menu pulse call is consumed directly in gameplay and native-menu paths");
test.assert(directWeaponPulses.length === 1,
  "each nonzero weaponDelta pulse call is consumed directly with its current sign");
for (const pulseField of ["map", "menu", "weapon_delta"]) {
  test.assertNotMatches(
    nativeInputBlock,
    new RegExp(`if\\s*\\([^)]*\\b${pulseField}\\b[^)]*&&\\s*!`),
    `${pulseField} is never coalesced behind a prior-frame latch`,
  );
}

function risingEdgeLatch(inputName) {
  const match = addedRuntimeSource.match(
    new RegExp(`\\b${inputName}\\s*&&\\s*!([A-Za-z_]\\w*)`),
  );
  return match ? match[1] : "";
}

function escapePattern(value) {
  return String(value).replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

const menuFireLatch = risingEdgeLatch("fire");
const menuUseLatch = risingEdgeLatch("use");
test.assert(!!menuFireLatch, "menu Fire emits only on a fresh press edge");
test.assert(!!menuUseLatch, "menu Use emits only on a fresh press edge");
if (menuFireLatch) {
  test.assertMatches(addedRuntimeSource, new RegExp(`\\b${escapePattern(menuFireLatch)}\\s*=\\s*fire\\s*;`),
    "the Fire edge latch tracks the current normalized input");
}
if (menuUseLatch) {
  test.assertMatches(addedRuntimeSource, new RegExp(`\\b${escapePattern(menuUseLatch)}\\s*=\\s*use\\s*;`),
    "the Use edge latch tracks the current normalized input");
}

const releaseHelpers = Array.from(releaseAllBlock.matchAll(/\b([A-Za-z_]\w*)\s*\(\s*\)\s*;/g), (match) => match[1]);
const releaseResetSource = [releaseAllBlock]
  .concat(releaseHelpers.map((name) => cFunctionBlock(addedRuntimeSource, name)))
  .join("\n");
for (const [inputName, latchName] of [["Fire", menuFireLatch], ["Use", menuUseLatch]]) {
  if (!latchName) continue;
  test.assertMatches(releaseResetSource, new RegExp(`\\b${escapePattern(latchName)}\\s*=\\s*0\\s*;`),
    `ReleaseAll resets the derived menu ${inputName} edge latch`);
}
test.assertNotIncludes(shell, "new KeyboardEvent", "the shell never fabricates DOM keyboard events");
test.assertNotIncludes(shell, "dispatchEvent(new KeyboardEvent", "native input is not routed through synthetic DOM events");
test.assertIncludes(shell, "navigator.getGamepads", "physical controllers join the same normalized input frame");
test.assertIncludes(shell, "menu: gamepadButton(buttons[9])", "the standard controller Start button enters the normalized Menu path");
test.assertIncludes(shell, "menu: current.menu && !previous.menu", "controller Start is emitted as one press edge, not every held frame");

for (const pointerContract of [
  '"pointerdown"',
  '"pointermove"',
  '"pointerup"',
  '"pointercancel"',
  '"lostpointercapture"',
  "setPointerCapture",
  "pointerOwners = new Map()",
]) test.assertIncludes(touchControls, pointerContract, `touch controls include ${pointerContract}`);
test.assertIncludes(touchControls, 'data-doom-analog="move"', "touch exposes a movement pad");
test.assertIncludes(touchControls, 'data-doom-analog="turn"', "touch exposes an independent turn pad");
test.assertIncludes(touchControls, 'data-doom-hold="fire"', "touch Fire can be held beside movement and turning");
test.assertIncludes(touchCss, "env(safe-area-inset-left)", "touch controls respect the left safe-area inset");
test.assertIncludes(touchCss, "env(safe-area-inset-right)", "touch controls respect the right safe-area inset");
test.assertIncludes(touchCss, '[data-orientation="portrait"]', "portrait has an explicit touch composition");
test.assertIncludes(touchCss, '[data-orientation="landscape"]', "landscape has an explicit touch composition");
test.assertNotIncludes(shell, "screen.orientation.lock", "portrait is never blocked by an orientation lock");
test.assertNotIncludes(shellHtml, "rotate-hint", "rotation is never an entry gate");
test.assertIncludes(shellHtml, "viewport-fit=cover", "the game shell opts into safe-area geometry");

const touchContext = vm.createContext({ window: {} })
installTrBridge(touchContext);;
vm.runInContext(touchControls, touchContext);
const touchApi = touchContext.window.DoomTouchControls;
test.assert(
  Array.from(touchApi.frameFields).join(",") === inputFields.join(","),
  "the executable touch API exports the exact nine-field frame",
);
const zeroFrame = touchApi.pure.zeroFrame();
test.assert(
  Object.values(zeroFrame).every((value) => value === 0 || value === false),
  "release produces an all-zero frame including map and menu",
);
for (const quadrant of [
  { name: "phone portrait", width: 390, height: 844, orientation: "portrait", size: "compact" },
  { name: "phone landscape", width: 844, height: 390, orientation: "landscape", size: "compact" },
  { name: "tablet portrait", width: 820, height: 1180, orientation: "portrait", size: "regular" },
  { name: "tablet landscape", width: 1180, height: 820, orientation: "landscape", size: "regular" },
]) {
  const viewport = touchApi.pure.normalizeViewport({ cssWidth: quadrant.width, cssHeight: quadrant.height });
  test.assert(
    viewport.orientation === quadrant.orientation && viewport.size === quadrant.size,
    `${quadrant.name} selects its intended touch composition`,
  );
}

// --- lifecycle, zeroing, and honest persistence receipts -------------------

for (const resetSignal of ["pointercancel", "orientationchange", "visibilitychange", '"resize"', '"blur"']) {
  test.assertIncludes(shell + touchControls, resetSignal, `${resetSignal} releases held input`);
}
for (const viewportField of ["cssWidth", "cssHeight", "dpr", "orientation"]) {
  test.assertIncludes(shell, `${viewportField}:`, `the atomic viewport declares ${viewportField}`);
}
test.assertIncludes(shell, 'releaseInputs("shutdown")', "disposing the window zeroes controls before the engine is paused");
test.assertIncludes(shell, 'next.handle("lifecycle.suspend"', "the desk's suspend (window hide, collapse, minimise) reaches the page through the bridge");
test.assertIncludes(shell, 'pauseEngine("host-pause")', "a suspended window pauses the engine");
test.assertIncludes(shell, 'requestStorageReceipt("synced")', "a hidden game flushes iframe-owned storage");
test.assertIncludes(extractedHost, "MutationObserver", "window hide and collapse are observed by the generic host");
test.assertIncludes(extractedHost, "void (nowHidden ? suspendFrame(record) : resumeFrame(record))", "hiding a window suspends its frame and showing it resumes");
test.assertIncludes(extractedHost, '["is-hidden", "is-app-hidden", "is-collapsed", "is-minimized"]', "hidden, collapsed and minimised windows all count as away from the user");
test.assertIncludes(shell, "if (bridge && !bridge.standalone && !hostPaused) resumeEngine();", "returning to the tab resumes only a window the desk still has open and has not suspended");
test.assertIncludes(shell, 'pauseEngine("document-hidden")', "a hidden document pauses the engine");
test.assertIncludes(shell, 'next.handle("lifecycle.dispose"', "Quit asks the iframe to shut down through the bridge");
test.assertIncludes(shell, "requestShutdownReceipt().then(", "dispose resolves only after the explicit storage receipt");
test.assertIncludes(extractedHost, "await session?.dispose()", "the host disposes the session when the window quits");
// Quit's bounded fallback in the bridge host (the protocol's 3 s grace on a
// dispose the page never answers) is run in tests/features/app-bridge.test.mjs.
test.assertIncludes(shell, "retryEl.addEventListener(\"click\"", "load failure has a visible retry path on the page");
// A hung iframe's visible timeout (the host's 30 s ready bound ending in a
// timeout) is run in tests/features/app-bridge.test.mjs.
test.assert(doomWindow.status.failed === "doom_status_timeout" && doomWindow.status.loading === "doom_status_loading", "the manifest names the loading and timeout status keys");
test.assertIncludes(extractedHost, "AISystem6WasmHostContract", "the host applies the shared honesty contract");
test.assertIncludes(extractedHost, "wasm: 0, binary: 0", "the extracted host declares a plain framed page; the engine's honesty comes from the page's own status reports");
test.assertIncludes(extractedHost, 'state === "fail" || state === "crash"', "crash/timeout map to the failed status and never advertise data-ready success");
// Harvest R18: missing binary / needs-data / Retry note / fail≠ready copy.
test.assert(appManifest.strings.en.doom_status_missing_binary.includes("build/") && appManifest.strings.zh.doom_status_missing_binary, "missing-binary text lives in the manifest strings and names the rebuild recipe");
test.assertIncludes(shell, '"doom_status_crashed"', "the page reports a failed engine start with its crash status key");
test.assertIncludes(shell, 'event === "needs-data") return { host: "ready", key: "doom_status_needs_data" }', "missing IWAD reports the honest needs-data status through the bridge");
test.assertIncludes(shell, "bridge.status(honesty)", "the page speaks its status through bridge.status instead of faking play-ready");
test.assertIncludes(shell, 'setState("needs-data")', "the shell enters needs-data when no IWAD is catalogued");
{
  const contractSource = read("app/core/wasm-host-contract.js");
  const attrs = new Map();
  const fakeWin = {
    setAttribute(name, value) { attrs.set(String(name), String(value)); },
    getAttribute(name) { return attrs.has(String(name)) ? attrs.get(String(name)) : null; },
  };
  const contractContext = vm.createContext({ window: {} })
installTrBridge(contractContext);;
  vm.runInContext(contractSource, contractContext);
  const contract = contractContext.window.AISystem6WasmHostContract;
  for (const failHost of ["fail", "crash"]) {
    attrs.clear();
    contract.apply(fakeWin, { kind: "doom", host: failHost, wasm: 1, binary: 1, fail: true, crash: true });
    test.assert(attrs.get("data-ready") === "0", `R18 ${failHost} never advertises data-ready success`);
  }
  attrs.clear();
  contract.apply(fakeWin, { kind: "doom", host: "fail", wasm: 1, binary: 0, fail: true, crash: true });
  test.assert(attrs.get("data-binary") === "0", "missing binary records data-binary=0");
  test.assert(attrs.get("data-ready") === "0", "missing binary never looks ready");
}
// §7 acceptance (wasm-engine-auth-brief v229): executable host contract —
// engine-present trees advertise data-wasm=1; fail/crash never set data-ready=1;
// missing IWAD stays an honest needs-data chooser, not a fake ready-to-play claim.
{
  const contractSource = read("app/core/wasm-host-contract.js");
  const attrs = new Map();
  const fakeWin = {
    setAttribute(name, value) { attrs.set(String(name), String(value)); },
    getAttribute(name) { return attrs.has(String(name)) ? attrs.get(String(name)) : null; },
  };
  const contractContext = vm.createContext({ window: {} })
installTrBridge(contractContext);;
  vm.runInContext(contractSource, contractContext);
  const contract = contractContext.window.AISystem6WasmHostContract;
  test.assert(!!contract?.apply, "the shared Wasm host contract exports apply()");

  function applied(options) {
    attrs.clear();
    contract.apply(fakeWin, options);
    return Object.fromEntries(attrs);
  }

  if (enginePresent) {
    const readyAttrs = applied({ kind: "doom", host: "ready", wasm: 1, binary: 1, fail: true, crash: true });
    test.assert(readyAttrs["data-contract"] === "1", "engine-present DOOM applies data-contract=1");
    test.assert(readyAttrs["data-wasm"] === "1", "engine-present DOOM advertises data-wasm=1");
    test.assert(readyAttrs["data-binary"] === "1", "engine-present DOOM claims data-binary=1 while loading/ready");
    test.assert(readyAttrs["data-ready"] === "1", "only host ready may set data-ready=1");
    test.assert(readyAttrs["data-adhd"] === "no-streak", "DOOM keeps ADHD no-streak chrome off failure");
  }

  for (const failHost of ["fail", "crash"]) {
    const failAttrs = applied({ kind: "doom", host: failHost, wasm: 1, binary: 1, fail: true, crash: true });
    test.assert(failAttrs["data-host"] === failHost, `${failHost} records data-host=${failHost}`);
    test.assert(failAttrs["data-ready"] === "0", `${failHost} never advertises data-ready success`);
    test.assert(failAttrs["data-wasm"] === "1", `${failHost} still records the Wasm host intent`);
  }
}

test.assertIncludes(shell, 'post("needs-data"', "missing IWAD posts an honest needs-data receipt");
test.assertIncludes(shell, "pendingHonesty = honesty", "a status reported before the bridge connects is held and delivered on connect");
test.assertIncludes(shell, 'setState("needs-data")', "the shell enters needs-data when no IWAD is catalogued");
test.assertIncludes(shell, 'cwrap("AI_DoomWebReleaseAll"', "zeroing reaches the native bridge");
test.assertIncludes(shell, 'cwrap("AI_DoomWebPause"', "backgrounding reaches the native main-loop pause");
test.assertIncludes(shell, 'cwrap("AI_DoomWebResume"', "foregrounding resumes only an existing game loop");
test.assertIncludes(shell, "suspendAudio()", "backgrounding suspends Web Audio");
test.assertIncludes(shell, "resumeAudio()", "foregrounding and Play resume Web Audio");
test.assertIncludes(shell, 'typeof context.suspend !== "function"', "audio suspension is guarded by runtime capability checks");
test.assertIncludes(shell, 'typeof context.resume !== "function"', "audio resumption is guarded by runtime capability checks");
test.assertIncludes(shell, "syncTail", "IDBFS writes share one serialized promise tail");
test.assertIncludes(shell, "requestShutdownReceipt()", "Quit requests a real storage receipt before acknowledgement");
test.assertMatches(shell, /return syncFs\(false\)\.then\(function \(\) \{\s*post\(eventName, \{ ok: true \}\)/,
  "ordinary storage receipts are posted only after IDBFS sync resolves");
test.assertMatches(shell, /function requestShutdownReceipt\(\)[\s\S]*?return syncFs\(false\)\.then\(function \(\) \{\s*post\("shutdown-ack", \{ ok: true \}\)/,
  "the iframe acknowledges Quit only after IDBFS sync resolves");
test.assertIncludes(shell, 'next.handle("menu.command"', "the desk's menu command has its own handler");
test.assertIncludes(shell, "return { handled: false }", "a menu command never starts the game: Play stays on the page's own button (no user gesture, no main, no Web Audio)");
test.assertIncludes(shell, "debugSnapshot", "the playable shell exposes read-only diagnostics for browser verification");

// --- zero shipped game data, license, provenance, and packaging ------------

function allFiles(directory) {
  return readdirSync(directory, { withFileTypes: true }).flatMap((entry) => {
    const path = join(directory, entry.name);
    return entry.isDirectory() ? allFiles(path) : [path];
  });
}
const shippedGameData = allFiles(join(desktopRoot, "apps/doom"))
  .filter((path) => /\.(?:wad|pk3)$/i.test(path));
test.assert(shippedGameData.length === 0, "the release tree contains no WAD or PK3 game data");
test.assertNotMatches(buildScript, /(?:freedoom|\.wad\b)/i, "the reproducible engine build never fetches or copies game data");

for (const asset of [
  "apps/desktop/apps/doom/ENGINE-COPYING.txt",
  "apps/desktop/apps/doom/SOURCE.txt",
  "apps/desktop/apps/doom/chocolate-doom-3.1.1-ai-system6.patch",
]) test.assertFile(asset, `${asset} ships`);
if (enginePresent) {
  test.assertFile("apps/desktop/apps/doom/chocolate-doom-3.1.1-source.tar.gz",
    "the corresponding source ships beside the engine binary");
} else if (snapshotManifest) {
  test.assertIncludes(snapshotManifest, "apps/desktop/apps/doom/chocolate-doom-3.1.1-source.tar.gz",
    "the corresponding source is excluded exactly where the binary is");
}
test.assertIncludes(sourceReceipt, "wad-picker.js", "the source receipt covers the GPL WAD adapter");
test.assertIncludes(sourceReceipt, "touch-controls.js", "the source receipt covers the GPL touch adapter");
test.assertIncludes(sourceReceipt, "shell.js", "the source receipt covers the GPL shell adapter");
test.assertIncludes(buildDoc, "410d96855b5df5410ff591a90efeafa889119224", "build docs pin the exact source commit");
test.assertIncludes(buildDoc, "Emscripten | 3.1.57", "build docs pin the toolchain");
test.assertIncludes(buildScript, 'git -C "$source_dir" archive', "the build emits corresponding upstream source");
test.assertIncludes(runtimePatch, "INVOKE_RUN=0", "the patch preserves delayed main");
test.assertIncludes(runtimePatch, "-lidbfs.js", "the patch links persistent storage");
test.assertIncludes(serverStatic, '["assets/doom/", "apps/doom/"]', "the old /assets/doom/ URL answers from the extracted tree (publicDirectoryAliases)");
test.assertIncludes(serverStatic, "extractedAppFor(normalized, appsLockPath)", "the server serves /apps/doom/ only because the lock pins it, and frames it with its lock entry's policy");
if (releaseManifest) {
  test.assertIncludes(releaseManifest, '"apps"', "the web release includes the complete engine directory with the extracted trees");
}
if (packageJson.includes('"macPackagedAssets"')) {
  test.assertIncludes(packageJson, '"apps/desktop/apps/**/*"', "native packaging includes engine, adapters, and source");
}
for (const requiredAsset of [
  "apps/desktop/apps/doom/chocolate-doom.wasm",
  "apps/desktop/apps/doom/wad-picker.js",
  "apps/desktop/apps/doom/touch-controls.js",
  "apps/desktop/apps/doom/touch-controls.css",
]) test.assertIncludes(releaseAssets, `"${requiredAsset}"`, `release verification requires ${requiredAsset}`);
if (releaseBuilder) {
  test.assertIncludes(releaseBuilder, "/^styles(?:\\.[a-z0-9-]+)?\\.css$/i", "lazy game styles resolve from the desktop root");
}
for (const key of ["doom_label", "app_desc_doom"]) {
  test.assertIncludes(en, `${key}:`, `English copy includes ${key}`);
  test.assertIncludes(zh, `${key}:`, `Chinese copy includes ${key}`);
}
// The game's own chrome strings travel in the manifest, in both languages.
for (const key of [
  "doom_label",
  "doom_title",
  "doom_status_loading",
  "doom_status_engine_ready",
  "doom_status_needs_data",
  "doom_status_importing",
  "doom_status_ready",
  "doom_status_starting",
  "doom_status_running",
  "doom_status_paused",
  "doom_status_import_failed",
  "doom_status_save_failed",
  "doom_status_crashed",
  "doom_status_timeout",
  "doom_status_missing_binary",
  "doom_retry",
]) {
  test.assert(typeof appManifest.strings.en[key] === "string" && appManifest.strings.en[key], `English copy includes ${key} (manifest strings)`);
  test.assert(typeof appManifest.strings.zh[key] === "string" && appManifest.strings.zh[key], `Chinese copy includes ${key} (manifest strings)`);
}
test.assertNotIncludes(en, "doom_status_loading:", "the desk English table no longer carries the game's chrome strings");
test.assertNotIncludes(zh, "doom_status_loading:", "the desk Chinese table no longer carries the game's chrome strings");

// A visitor with no IWAD used to reach a file picker and a dead end: the copy
// named Freedoom without saying where it lives. Name the path, and keep it a
// path -- the desk states where the data is, the visitor decides to go, and no
// game data is ever pulled down by a desk nobody asked to phone out.
test.assertIncludes(shellHtml, 'href="https://freedoom.github.io/download.html"', "the chooser names where a free IWAD actually lives");
test.assertIncludes(shellHtml, 'rel="noopener noreferrer"', "the outbound path cannot reach back into the engine page");
test.assertMatches(shell, /freedoom: "[^"]*Freedoom[^"]*"/, "English copy explains what Freedoom is, not just that it exists");
test.assertMatches(shell, /freedoom: "[^"]*自由授权[^"]*"/, "Chinese copy explains what Freedoom is, not just that it exists");
test.assertNotMatches(
  shell + wadPicker,
  /fetch\(\s*["'`]https?:\/\/|XMLHttpRequest[\s\S]{0,80}freedoom/i,
  "the desk hands over a path and never fetches game data on the visitor's behalf"
);

// The canvas id is load-bearing. Emscripten's SDL resolves its drawing
// surface with the default selector "#canvas"; under any other id every
// canvas-size query fails, SDL reads a 0x0 drawable, sets a zero present
// viewport, and the engine renders every frame into nothing while still
// reporting that it is running -- a black window with a working HUD of touch
// controls over it. It shipped that way. Nothing here may rename it back.
test.assertIncludes(shellHtml, '<canvas id="canvas"', "the engine canvas keeps the id Emscripten's SDL resolves");
test.assertNotMatches(shellHtml, /<canvas id="(?!canvas")/, "no engine canvas carries an id SDL cannot find");
test.assertIncludes(shell, 'querySelector("canvas.game-canvas")', "the shell addresses its canvas by class, leaving the id to SDL");

// The page tells the bridge which version it is, and the bridge refuses a
// page that is not the pinned one (a stale cached copy). The literal is a
// second place the version lives, so it is held to the manifest here.
test.assert(new RegExp(`version: "${appManifest.version}"`).test(shell), "DOOM's page announces the version its manifest pins");

test.finish();
