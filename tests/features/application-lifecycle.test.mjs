// Application lifecycle: optional suspend / resume / dispose.
//
// The product rule this serves is the phone and tablet orientation contract —
// every supported surface has to stay usable on a device that will kill a page
// which keeps a game loop, a WebGL context, an audio poll and several editors
// running at once. The contract here is that a heavy application stops costing
// anything the moment it leaves the foreground, comes back running rather than
// re-initialized, and that an application which declared no lifecycle behaves
// exactly as it did before.

import { loadDeskScripts } from "../helpers/desk-source.mjs"; // first: it and the harness import each other
import vm from "node:vm";
import { installTrBridge } from "../helpers/i18n-bridge.mjs";
import { createAppBoot } from "../helpers/app-boot.mjs";
import { createFeatureTest, read, readAppBuild } from "../helpers/feature-test-harness.mjs";
import { windowSource } from "../helpers/desk-source.mjs";

const test = createFeatureTest("application-lifecycle");

const registrySource = read("app/core/application-registry.js");
const multiFinder = read("app/core/multi-finder.js");
const windowManager = read("app/core/window-manager.js");
const boot = read("app/core/boot.js");
const webPlatform = read("app/core/web-platform.js");
const persistence = read("app/core/persistence-status.js");
const html = read("index.html");
const en = read("app/data/translations-en.js");
const zh = read("app/data/translations-zh.js");

// --- the interface lives in the registry, and stays DOM-free -----------------

test.assertIncludes(registrySource, "function registerApplicationLifecycle", "apps register a lifecycle through the registry");
test.assertIncludes(registrySource, "async function suspendApplication", "the registry owns suspend");
test.assertIncludes(registrySource, "async function resumeApplication", "the registry owns resume");
test.assertIncludes(registrySource, "async function disposeApplication", "the registry owns dispose");
test.assertIncludes(registrySource, "async function syncApplicationLifecycle", "one pass reconciles every registered app");
test.assertNotIncludes(registrySource, "querySelector", "the registry never reads the DOM to decide lifecycle state");
test.assertNotIncludes(registrySource, "document.hidden", "the caller supplies page visibility; the registry does not read it");

// --- the state machine ------------------------------------------------------

async function createLifecycleContext() {
  const context = vm.createContext({
    console: { warn() {}, error() {} },
    t: (key) => key,
    window: {},
  })
installTrBridge(context);;
  await loadDeskScripts(context, ["app/core/application-registry.js"]);
  return context.window.AISystem6ApplicationRegistry;
}

const registry = await createLifecycleContext();

// Optional: an app that registered nothing is never touched.
test.assert(registry.getApplicationLifecycleState("teachText") === "", "an app with no lifecycle has no lifecycle state");
test.assert((await registry.suspendApplication("teachText")) === false, "suspending an app with no lifecycle is a no-op");
test.assert((await registry.resumeApplication("teachText")) === false, "resuming an app with no lifecycle is a no-op");

const calls = [];
registry.registerApplicationLifecycle("game", {
  onSuspend: ({ reason }) => calls.push(`suspend:${reason}`),
  onResume: ({ reason }) => calls.push(`resume:${reason}`),
  onDispose: ({ reason }) => calls.push(`dispose:${reason}`),
});
test.assert(registry.getApplicationLifecycleState("game") === "active", "a freshly registered app starts active");

await registry.suspendApplication("game", "window-hidden");
test.assert(registry.getApplicationLifecycleState("game") === "suspended", "suspend moves the app to suspended");
await registry.suspendApplication("game", "again");
test.assert(calls.filter((entry) => entry.startsWith("suspend:")).length === 1, "suspending twice never runs onSuspend twice");

await registry.resumeApplication("game", "foreground");
test.assert(registry.getApplicationLifecycleState("game") === "active", "resume brings the app back to active");
test.assert(calls.join(",") === "suspend:window-hidden,resume:foreground", "hooks receive the reason they were called with");

await registry.disposeApplication("game", "quit");
test.assert(registry.getApplicationLifecycleState("game") === "disposed", "dispose is terminal");
await registry.resumeApplication("game", "foreground");
test.assert(registry.getApplicationLifecycleState("game") === "disposed", "nothing resumes a disposed app");
registry.registerApplicationLifecycle("game", {});
test.assert(registry.getApplicationLifecycleState("game") === "active", "registering again is what makes a disposed app live");

// A throwing hook must not wedge the app in a state it can never leave.
registry.registerApplicationLifecycle("brittle", {
  onSuspend: () => { throw new Error("engine refused"); },
  onResume: () => true,
});
test.assert((await registry.suspendApplication("brittle", "hide")) === false, "a throwing hook reports failure");
test.assert(registry.getApplicationLifecycleState("brittle") === "suspended", "a throwing suspend still advances the state");
await registry.resumeApplication("brittle", "show");
test.assert(registry.getApplicationLifecycleState("brittle") === "active", "an app whose suspend failed can still be resumed");

// syncApplicationLifecycle is the single reconciliation pass.
const synced = [];
registry.registerApplicationLifecycle("front", { onSuspend: () => synced.push("front:suspend"), onResume: () => synced.push("front:resume") });
registry.registerApplicationLifecycle("back", { onSuspend: () => synced.push("back:suspend"), onResume: () => synced.push("back:resume") });
await registry.syncApplicationLifecycle({ foregroundAppIds: new Set(["front"]) });
test.assert(synced.join(",") === "back:suspend", "a background app suspends and a foreground app is left alone");
await registry.syncApplicationLifecycle({ foregroundAppIds: ["front", "back"], documentHidden: true });
test.assert(
  registry.getApplicationLifecycleState("front") === "suspended",
  "a hidden page suspends even the foreground app",
);
await registry.syncApplicationLifecycle({ foregroundAppIds: ["front", "back"], documentHidden: false });
test.assert(
  registry.getApplicationLifecycleState("front") === "active" && registry.getApplicationLifecycleState("back") === "active",
  "coming back to the foreground resumes both",
);

// --- the driver decides foreground from window state, once -------------------

test.assertIncludes(multiFinder, "function foregroundApplicationIds", "one helper answers which apps are on screen");
test.assertIncludes(multiFinder, "hiddenAppIds.has(appId)", "a MultiFinder-hidden app is background even with an open window");
test.assertIncludes(multiFinder, "function installApplicationLifecycleWatch", "the driver installs one watch");
test.assertIncludes(multiFinder, '"pagehide"', "pagehide suspends every application");
test.assertIncludes(multiFinder, '"visibilitychange"', "a backgrounded Home Screen App suspends every application");
test.assertIncludes(multiFinder, "requestAnimationFrame", "window class bursts are coalesced into one pass");
test.assertIncludes(boot, "installApplicationLifecycleWatch();", "boot installs the lifecycle watch");
test.assertIncludes(windowManager, 'scheduleApplicationLifecycleRefresh?.("open-window")', "opening a window reconciles the lifecycle");
test.assertIncludes(windowManager, 'disposeApplication?.(appId, "quit")', "quitting an app disposes it");
{
  // Quit, in order: framed apps are asked window by window (as a close asks
  // them), then the lifecycle disposes, then the windows hide.
  const quitBody = windowManager.slice(windowManager.indexOf("async function quitApp("), windowManager.indexOf("\nfunction ", windowManager.indexOf("async function quitApp(")));
  const asks = quitBody.indexOf("if (await window.AISystem6AppFrames?.beforeClose?.(name) === false) return;");
  const disposes = quitBody.indexOf('await window.AISystem6ApplicationRegistry?.disposeApplication?.(appId, "quit");');
  const hides = quitBody.indexOf('win.classList.add("is-hidden");');
  test.assert(asks >= 0 && disposes >= 0 && hides >= 0 && asks < disposes && disposes < hides, "Quit asks each framed window first, awaits lifecycle disposal, then hides the windows");
  test.assert(!quitBody.includes('appId === "bonsaiCity"'), "Quit has no Bonsai-specific branch now that Bonsai City runs in a frame");
}
{
  // A framed game that cannot let go keeps Quit from tearing its frame down:
  // its runtime answers a failed close with keepOpen.
  // The runtime is bundled into the pinned build since 1.1.0 (one shared chunk
  // for the three pages); minified, the handler keeps its shape.
  const bonsaiRuntime = readAppBuild("bonsai-city", "js");
  test.assertMatches(bonsaiRuntime, /\w+\.handle\(`lifecycle\.suspend`,async\((\w+)=\{\}\)=>\{try\{await \w+\.onSuspend\?\.\(\1\)\}catch\((\w+)\)\{if\(console\.error\(\2\),\1\.cause===`close`\)return\{keepOpen:!0\}\}return\{\}\}\)/, "Bonsai City's runtime keeps the window open when a close cannot save");
}

// The real foreground selector drives the real lifecycle registry; class
// transitions of two windows belonging to one app determine hook calls.
{
  const h = await createAppBoot();
  await h.settleBoot();
  const changes = [];
  h.context.AISystem6ApplicationRegistry.registerApplicationLifecycle("lifecycleContract", {
    onSuspend: () => changes.push("suspend"),
    onResume: () => changes.push("resume"),
  });
  const desktop = h.document.querySelector(".desktop");
  const windows = [1, 2].map((index) => {
    const win = h.document.createElement("section");
    win.className = "window";
    win.dataset.window = `lifecycle-contract-${index}`;
    win.dataset.app = "lifecycleContract";
    desktop.append(win);
    return win;
  });
  await h.context.refreshApplicationLifecycle("initial");
  windows[0].classList.add("is-minimized");
  await h.context.refreshApplicationLifecycle("one-minimized");
  test.assert(changes.length === 0, "another visible window keeps the same app active");
  windows[1].classList.add("is-minimized");
  await h.context.refreshApplicationLifecycle("last-minimized");
  test.assert(changes.join() === "suspend", "minimizing the last visible window suspends its app");
  windows[0].classList.remove("is-minimized");
  await h.context.refreshApplicationLifecycle("restored");
  await h.context.refreshApplicationLifecycle("repeat");
  test.assert(changes.join() === "suspend,resume", "restore resumes once and repeated reconciliation does not resume again");
  for (const state of ["is-collapsed", "is-app-hidden", "is-slide-hidden", "is-hidden"]) {
    windows[0].classList.add(state);
    await h.context.refreshApplicationLifecycle(state);
    test.assert(!h.context.foregroundApplicationIds().has("lifecycleContract"), `${state} is excluded by the real foreground selector`);
    test.assert(changes.at(-1) === "suspend", `${state} suspends the app when its other window is minimized`);
    windows[0].classList.remove(state);
    await h.context.refreshApplicationLifecycle(`${state}-restored`);
    const count = changes.length;
    await h.context.refreshApplicationLifecycle(`${state}-repeat`);
    test.assert(h.context.foregroundApplicationIds().has("lifecycleContract") && changes.at(-1) === "resume" && changes.length === count, `${state} restores once without duplicate lifecycle hooks`);
  }
  windows[0].classList.add("is-slide-hidden");
  windows[1].classList.remove("is-minimized");
  const count = changes.length;
  await h.context.refreshApplicationLifecycle("visible-sibling-of-side-hidden");
  test.assert(h.context.foregroundApplicationIds().has("lifecycleContract") && changes.length === count, "a visible sibling keeps a side-hidden application's foreground lifecycle active");

}

// A real heavyweight client: its actual hooks stop/resume the actual loop
// against a real vendored Simulation. Micropolis now lives in the extracted
// tree (apps/desktop/apps/micropolis/) and hands the desk its lifecycle through
// the bridge (lifecycle.suspend / resume / dispose reach micropolisLifecycle());
// the page's own scripts run here in a fake DOM exactly as the page loads them.
// Expose only private state for fixture seeding and identity checks; no
// lifecycle or loop implementation is replaced. Which window event becomes which
// lifecycle call is the generic host's job and is held further down.
const MICROPOLIS_TREE = "apps/desktop/apps/micropolis";
{
  const h = await createAppBoot();
  await h.settleBoot();
  const frames = new Map();
  let frameId = 0;
  h.context.requestAnimationFrame = (callback) => { frames.set(++frameId, callback); return frameId; };
  h.context.cancelAnimationFrame = (id) => frames.delete(id);
  const win = h.document.createElement("section");
  win.className = "window";
  win.dataset.window = "micropolis";
  win.dataset.app = "micropolis";
  h.document.querySelector(".desktop").append(win);
  for (const file of ["strings-en.js", "strings-zh.js", "shared/runtime.js"]) h.run(read(`${MICROPOLIS_TREE}/${file}`));
  h.run(read(`${MICROPOLIS_TREE}/engine/micropolis-engine.js`) + "\nwindow.MicropolisEngine = MicropolisEngine;");
  for (const file of ["micropolis-views.js", "micropolis-audio.js", "micropolis-scenarios.js", "micropolis-cty-codec.js", "city-demand-gauge.js"]) h.run(read(`${MICROPOLIS_TREE}/${file}`));
  const shell = read(`${MICROPOLIS_TREE}/micropolis.js`);
  const apiMarker = "  window.Micropolis = Object.freeze({";
  test.assert(shell.split(apiMarker).length === 2, "Micropolis fixture exposes state at the unique public API boundary");
  h.run(shell.replace(apiMarker, "  window.__micropolisLifecycleState = micropolisState;\n" + apiMarker));
  const engine = h.context.MicropolisEngine;
  const simulation = new engine.Simulation(engine.MapGenerator(120, 100), engine.Simulation.LEVEL_EASY, engine.Simulation.SPEED_FAST);
  for (let step = 0; step < 5; step++) simulation.simTick();
  const cityState = h.context.__micropolisLifecycleState;
  cityState.sim = simulation;
  // An unnamed city stays in memory; suspension must not invent a disk record.
  cityState.cityId = null;
  cityState.dirty = true;
  const savedBefore = {};
  simulation.save(savedBefore);
  const cityBytes = JSON.stringify(savedBefore);
  const pendingLoops = () => [...frames.values()].filter((callback) => callback.name === "micropolisFrame").length;
  const lifecycle = h.context.Micropolis.lifecycle();
  test.assert(["onSuspend", "onResume", "onDispose"].every((hook) => typeof lifecycle[hook] === "function"), "the page hands the runtime all three lifecycle hooks");
  h.context.Micropolis.attach();
  test.assert(pendingLoops() === 1, "the real Micropolis attachment schedules one simulation loop");
  await lifecycle.onSuspend();
  test.assert(pendingLoops() === 0 && cityState.rafId === 0, "the host suspending the window (minimized) cancels Micropolis's scheduled animation frame");
  test.assert(cityState.sim === simulation && cityState.dirty && !cityState.cityId, "suspension preserves the exact unsaved simulation without inventing a city record");
  await lifecycle.onResume();
  await lifecycle.onResume();
  test.assert(pendingLoops() === 1 && cityState.sim === simulation, "resuming restarts that simulation once, without duplicate animation loops");
  await lifecycle.onSuspend();
  await lifecycle.onSuspend();
  test.assert(pendingLoops() === 0 && cityState.rafId === 0, "a second suspend (the side window collapsing) keeps Micropolis's real animation loop paused");
  test.assert(cityState.sim === simulation && cityState.dirty && !cityState.cityId, "repeated suspension preserves the exact unsaved city and simulation identity");
  await lifecycle.onResume();
  await lifecycle.onResume();
  test.assert(pendingLoops() === 1 && cityState.sim === simulation, "resume after repeated suspension restarts exactly one animation frame without recreating the city");

  const savedAfter = {};
  simulation.save(savedAfter);
  test.assert(JSON.stringify(savedAfter) === cityBytes, "tiles, funds, time and simulation save state survive suspend and resume unchanged");
  await lifecycle.onDispose();
  test.assert(pendingLoops() === 0 && cityState.rafId === 0 && cityState.sim === simulation, "dispose (Quit or close) stops the loop and, for an unnamed city, writes nothing");
}

// The desk side of that contract is the generic host: it registers one
// lifecycle per extracted app and turns the window leaving, returning and
// closing into suspend / resume / dispose calls on every frame of the group.
const extractedHost = read("app/features/extracted-apps.js");
test.assertIncludes(extractedHost, "onSuspend: () => each((name, other) => other && suspendFrame(other))", "the generic host suspends every frame of an extracted app");
test.assertIncludes(extractedHost, "onResume: () => each((name, other) => other && !windowAway(name) && resumeFrame(other))", "and resumes only the frames whose window is not away");
test.assertIncludes(extractedHost, "onDispose: () => each((name) => quit(name))", "and quits each frame when the application is disposed");
// The bridge host awaiting the page's lifecycle.dispose before the frame goes
// is run in tests/features/app-bridge.test.mjs ("dispose waits for the app's
// lifecycle.dispose reply").

// --- the seven applications --------------------------------------------------

// Each of the three loads its module on the booted desk and is then a registered application: it
// starts active and follows suspend, resume and dispose. What its hooks do is held where each one is
// measured: Soundscape above, ClioStage's cue clock above, Cover Glass in tests/e2e/lane1-tail-stickies-cover.spec.mjs.
{
  const { createAppBoot } = await import("../helpers/app-boot.mjs");
  const desk = await createAppBoot();
  await desk.settleBoot();
  const stateOf = (appId) => desk.run(`AISystem6ApplicationRegistry.getApplicationLifecycleState(${JSON.stringify(appId)})`);
  for (const appId of ["liquidCover", "clioStage", "soundscape"]) {
    test.assert(stateOf(appId) === "", `${appId} has no lifecycle before its module loads`);
    await desk.run(`windowRegistry.${appId}.lazy.ensure()`);
    await desk.settleBoot();
    test.assert(stateOf(appId) === "active", `${appId} registers a lifecycle when its module loads (${stateOf(appId)})`);
    await desk.run(`suspendApplication(${JSON.stringify(appId)}, "background")`);
    test.assert(stateOf(appId) === "suspended", `${appId} suspends`);
    await desk.run(`resumeApplication(${JSON.stringify(appId)}, "foreground")`);
    test.assert(stateOf(appId) === "active", `${appId} resumes`);
    await desk.run(`disposeApplication(${JSON.stringify(appId)}, "closed")`);
    test.assert(stateOf(appId) === "disposed", `${appId} disposes`);
  }
}

// DOOM, OpenTTD and Micropolis are extracted apps: the generic host registers
// their lifecycle with the registry (held above) and the page answers
// lifecycle.suspend / resume / dispose through the bridge.
for (const [gameId, shellPath] of [["doom", "apps/desktop/apps/doom/shell.js"], ["openttd", "apps/desktop/apps/openttd/shell.js"]]) {
  const shellScript = read(shellPath);
  test.assertIncludes(shellScript, 'handle("lifecycle.suspend"', `${gameId} answers lifecycle.suspend`);
  test.assertIncludes(shellScript, 'handle("lifecycle.resume"', `${gameId} answers lifecycle.resume`);
  test.assertIncludes(shellScript, 'handle("lifecycle.dispose"', `${gameId} answers lifecycle.dispose`);
}
const micropolisMain = read("apps/desktop/apps/micropolis/main.js");
const micropolisPage = read("apps/desktop/apps/micropolis/micropolis.js");
test.assertIncludes(micropolisMain, "MicropolisRuntime.lifecycle(game.lifecycle())", "micropolis hands the runtime its lifecycle");
for (const hook of ["onSuspend", "onResume", "onDispose"]) test.assertIncludes(micropolisPage, `${hook}:`, `micropolis declares ${hook}`);
test.assertIncludes(read("apps/desktop/apps/micropolis/shared/runtime.js"), "lifecycle.suspend", "the page runtime routes the host's lifecycle.suspend to the page's hook");

// Each app stops its own kind of continuing cost, and none of them re-inits.
const doom = read("apps/desktop/apps/doom/shell.js");
const doomSuspend = doom.match(/handle\("lifecycle\.suspend", function \(\) \{([\s\S]*?)\n    \}\);/)?.[1] || "";
const doomPause = doom.match(/function pauseEngine\(reason\) \{([\s\S]*?)\n  \}/)?.[1] || "";
test.assertIncludes(doomSuspend, 'pauseEngine("host-pause")', "DOOM pauses its engine when the host suspends it");
test.assert(doomPause.indexOf('releaseInputs(reason || "pause")') > -1 && doomPause.indexOf('releaseInputs(reason || "pause")') < doomPause.indexOf("nativePause()"), "DOOM releases held SDL input before pausing");
test.assertIncludes(doomSuspend, "hostPaused = true;", "DOOM keeps a host-paused flag, so a paused engine is not resumed while the host holds it");
test.assertIncludes(doom, "if (!document.hidden) resumeEngine();", "DOOM resumes only a visible page");
test.assertIncludes(doomSuspend, 'requestStorageReceipt("synced")', "DOOM flushes its storage on suspend");

const openttdShell = read("apps/desktop/apps/openttd/shell.js");
const openttdSuspend = openttdShell.match(/handle\("lifecycle\.suspend", function \(\) \{([\s\S]*?)\n    \}\);/)?.[1] || "";
test.assertIncludes(openttdSuspend, "pauseGame();", "OpenTTD stops the wasm main loop when the host suspends it");
test.assertIncludes(openttdShell, "Module.pauseMainLoop", "the OpenTTD shell stops the emscripten main loop, not just the canvas");
test.assertIncludes(openttdShell, "Module.resumeMainLoop", "the OpenTTD shell can restart the main loop");
test.assertIncludes(openttdShell, "function releaseHeldButtons", "a suspended OpenTTD never leaves SDL holding a mouse button");
test.assertIncludes(openttdShell, 'bridge.handle("lifecycle.suspend"', "the shell honours the host suspend (pause) command");
test.assertIncludes(openttdShell, 'bridge.handle("lifecycle.resume"', "the shell honours the host resume command");

const micropolis = micropolisPage;
test.assertIncludes(micropolis, "stopMicropolisLoop();", "Micropolis stops its animation loop on suspend");
// Read the leave-flush function itself: the guard may be written as an early
// return or as a positive condition, and pinning one sentence in the whole file
// let an equivalent rewrite read as a regression.
const leaveFlush = micropolis.match(/async function flushMicropolisLeaveSave\(\) \{([\s\S]*?)\n {2}\}/)?.[1] || "";
test.assertIncludes(leaveFlush, "!micropolisState.cityId", "Micropolis writes back only a city the player already named");
test.assertIncludes(leaveFlush, "!micropolisState.dirty", "and only when that city has unsaved edits");
test.assertIncludes(micropolis, "if (micropolisState.sim) startMicropolisLoop();", "a resumed city restarts its loop instead of rebuilding");

// CMF Studio is an extracted app: the generic host registers its lifecycle and
// sends lifecycle.suspend; the page takes the loop off its renderer. Measured by
// packages/cmf-studio tests/e2e › suspend stops drawing and resume repaints.
const cmf = read("packages/cmf-studio/src/render/studio.ts");
test.assertIncludes(cmf, "stop(): void {", "CMF Studio takes the render loop off the renderer");
test.assertIncludes(cmf, "setAnimationLoop(null)", "a suspended CMF Studio schedules no frames at all");
test.assertIncludes(read("packages/cmf-studio/src/app/controller.ts"), "studio.start();", "resume reinstalls the same loop");

// Cover Glass is WebGL: its suspend (the motion preview stops; an export in progress is never interrupted)
// and its dispose (the GPU context is given back) are measured in a real Chromium by
// tests/e2e/lane1-tail-stickies-cover.spec.mjs, where a context exists to lose.

{
  // The cue clock is a real interval: suspend clears it, resume rebuilds it.
  // The layer page host uses shadow roots, which the boot DOM does not model;
  // the two-line shim is the browser API it is standing in for.
  const { createAppBoot } = await import("../helpers/app-boot.mjs");
  const vmw = await createAppBoot();
  await vmw.settleBoot();
  const clocks = await vmw.run(`(async () => {
    const probe = document.createElement("div");
    const proto = Object.getPrototypeOf(probe);
    const added = !proto.attachShadow;
    if (added) proto.attachShadow = function () { return document.createElement("div"); };
    await AISystem6LazyLoader.ensureClioStageModule();
    await window.AISystem6ClioStage.load({ markdown: "---\\nmarp: true\\ntheme: default\\nsize: 16:9\\n---\\n<!-- clio-deck: {\\"mode\\":\\"briefing\\",\\"era\\":\\"classic\\",\\"canvas\\":\\"16:9\\",\\"reading\\":\\"balanced\\"} -->\\n\\n# One\\n\\n---\\n\\n# Two\\n", title: "cue.md", temporary: true });
    window.AISystem6ClioStage.setMode("cue");
    const state = () => window.AISystem6ClioStage.auditContext().state;
    const running = state().timerId;
    await suspendApplication("clioStage");
    const suspended = state().timerId;
    await resumeApplication("clioStage");
    const resumed = state().timerId;
    if (added) delete proto.attachShadow;
    return JSON.stringify({ running, suspended, resumed });
  })()`);
  const { running, suspended, resumed } = JSON.parse(clocks);
  test.assert(running !== 0 && suspended === 0, "ClioStage stops the cue clock on suspend");
  test.assert(resumed !== 0, "the cue clock restarts on resume");
}

{
  // Soundscape on the booted desk: a window sent to the background keeps playing unless the writer chose
  // otherwise in the Control Panel, and its system-music poll survives only while something is playing.
  const { audioFile, bootSoundscapeDesk } = await import("../helpers/soundscape-desk.mjs");
  const desk = await bootSoundscapeDesk();
  await desk.chooseLocal([audioFile("a.mp3")]);
  test.assert(desk.audio().paused === false && desk.windowIntervals().length === 1, "a local track is playing and the poll is running");
  await desk.vm.run("suspendApplication('soundscape', 'background')");
  test.assert(desk.audio().paused === false, "pausing audio is a user preference, not a default: the track keeps playing in the background");
  test.assert(desk.windowIntervals().length === 1, "and the poll survives while something is playing");
  await desk.vm.run("resumeApplication('soundscape', 'foreground')");
  desk.doc.getElementById("pause-audio-in-background").checked = true;
  await desk.vm.run("suspendApplication('soundscape', 'background')");
  test.assert(desk.audio().paused === true && desk.api().getPlayerSnapshot().playerState === "paused", "with the preference on, the background pauses the track");
  test.assert(desk.windowIntervals().length === 0, "and, nothing playing, the poll stops");
  await desk.vm.run("resumeApplication('soundscape', 'foreground')");
  test.assert(desk.audio().paused === false && desk.windowIntervals().length === 1, "coming back resumes what the background paused, and the poll restarts");
  desk.doc.getElementById("pause-audio-in-background").checked = false;
  desk.audio().pause();
  await desk.vm.run("suspendApplication('soundscape', 'background')");
  test.assert(desk.windowIntervals().length === 0, "a window with nothing playing stops polling when it is sent to the background, whatever the preference");
}

// --- Screen Wake Lock --------------------------------------------------------

test.assertIncludes(webPlatform, "function holdScreenWakeLock", "a surface can hold the screen awake");
test.assertIncludes(webPlatform, "function releaseScreenWakeLock", "a surface can give the screen back");
test.assertIncludes(webPlatform, "function isScreenWakeLockAllowed", "the wake lock is gated on a preference");
test.assertIncludes(webPlatform, 'document.getElementById("keep-screen-awake")', "the preference is the Control Panel checkbox");
test.assertIncludes(webPlatform, "screenWakeLockHolders.size > 0", "the lock is released once the last holder leaves");
test.assertIncludes(html, 'id="keep-screen-awake"', "Control Panel offers the wake-lock preference");
test.assertIncludes(html, 'id="pause-audio-in-background"', "Control Panel offers the background-audio preference");
test.assertIncludes(persistence, "keepScreenAwake:", "the wake-lock preference is saved");
test.assertIncludes(persistence, "pauseAudioInBackground:", "the background-audio preference is saved");
test.assertIncludes(persistence, "settings.keepScreenAwake === true", "both preferences default off on restore");

{
  // ClioStage holds the screen awake only while a deck is being presented (slide or cue), lets go on the
  // way out of those modes, on suspend and on dispose, and takes it back on resume. Booted desk, read from the
  // platform's own list of who holds the lock.
  const { bootClioStageDesk } = await import("../helpers/clio-stage-desk.mjs");
  const desk = await bootClioStageDesk();
  await desk.openDeck();
  const holders = () => desk.vm.run("AISystem6WebPlatform.screenWakeLockHolderIds()");
  const held = () => holders().includes("clioStage");
  test.assert(!held(), "reading a deck does not hold the screen awake");
  desk.stage().setMode("slide");
  test.assert(held(), "clioStage can hold the screen awake: presenting a slide holds it");
  desk.stage().setMode("document");
  test.assert(!held(), "clioStage releases the screen when it leaves presenting");
  desk.stage().setMode("cue");
  test.assert(held(), "the cue view holds it too");
  await desk.vm.run('suspendApplication("clioStage", "background")');
  test.assert(!held(), "a suspended ClioStage gives the screen back");
  await desk.vm.run('resumeApplication("clioStage", "foreground")');
  test.assert(held(), "and takes it back on resume while still presenting");
  await desk.vm.run('disposeApplication("clioStage", "closed")');
  test.assert(!held(), "a disposed ClioStage holds nothing");
}
for (const gameId of ["doom", "openttd", "micropolis"]) {
  const gamePage = read({ doom: "apps/desktop/apps/doom/shell.js", openttd: "apps/desktop/apps/openttd/shell.js", micropolis: "apps/desktop/apps/micropolis/micropolis.js" }[gameId]);
  // A framed game cannot reach the desk's web platform (the page names no
  // desk global), so it holds no screen wake lock: the desk module that did is gone.
  test.assertNotIncludes(gamePage, "holdScreenWakeLock", `${gameId}'s extracted page holds no screen wake lock (it cannot reach the desk's web platform)`);
  test.assertNotIncludes(gamePage, "releaseScreenWakeLock", `${gameId}'s extracted page releases no screen wake lock either`);
}
// Reader wake lock: install lives in the desk-reader island bundle (not a
// apps/desktop/app/windows source pin; behaviour also covered by reader boot).
{
  const deskReader = windowSource("app/windows/reader.js");
  test.assert(
    deskReader.includes('holdScreenWakeLock') && deskReader.includes('"reader"'),
    "reader can hold the screen awake",
  );
  test.assert(
    deskReader.includes('releaseScreenWakeLock') && deskReader.includes('"reader"'),
    "reader releases the screen when it leaves",
  );
}

for (const [language, table] of [["en", en], ["zh", zh]]) {
  test.assertIncludes(table, "keep_screen_awake:", `${language} names the wake-lock preference`);
  test.assertIncludes(table, "pause_audio_background:", `${language} names the background-audio preference`);
  test.assertIncludes(table, "balloon_keep_screen_awake:", `${language} explains the wake-lock preference`);
  test.assertIncludes(table, "balloon_pause_audio_background:", `${language} explains the background-audio preference`);
}
// OpenTTD's strings travel with the app (its manifest), not the desk tables.
const openttdManifest = read("apps/desktop/apps/openttd/app.manifest.json");
for (const language of ["Paused", "已暂停"]) test.assertIncludes(openttdManifest, `"openttd_status_paused": "${language}`, `OpenTTD carries a paused status (${language})`);

test.finish();
