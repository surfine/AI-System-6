// Micropolis is an extracted app (apps/desktop/apps/micropolis/, drawn in a
// frame by the generic host) with a GPL engine behind a hard license boundary:
// the engine ships inside that tree and stays out of the boot bundle, and every
// user-facing string must be original AI System 6 copy from the app's own
// string tables, never upstream text.

import { createHash } from "node:crypto";
import { installTrBridge } from "../helpers/i18n-bridge.mjs";
import { existsSync, readFileSync } from "node:fs";
import { readSource, sourceExists } from "../helpers/desk-source.mjs";
import vm from "node:vm";
import { admissionRows, createFeatureTest, exists, read, resolveProjectPath, windowApp, windowRegistryRecords } from "../helpers/feature-test-harness.mjs";

const test = createFeatureTest("micropolis");

const TREE = "apps/desktop/apps/micropolis";
const engineSource = read(`${TREE}/engine/micropolis-engine.js`);
const shellSource = read(`${TREE}/micropolis.js`);
const gaugeSource = read(`${TREE}/city-demand-gauge.js`);
const runtimeSource = read(`${TREE}/shared/runtime.js`);
const pageHtml = read(`${TREE}/index.html`);
const pageMain = read(`${TREE}/main.js`);
const appManifest = JSON.parse(read(`${TREE}/app.manifest.json`));
const appLock = JSON.parse(read("apps/desktop/apps.lock.json")).apps.find((entry) => entry.id === "micropolis");
const config = read("app/core/config.js");
const manifest = read("tooling/runtime-manifest.mjs");
const styleManifest = read("tooling/style-manifest.mjs");
const packageJson = read("package.json");
const menus = read("app/data/menus.js");
const html = read("index.html");
const en = read(`${TREE}/strings-en.js`);
const zh = read(`${TREE}/strings-zh.js`);
const deskEn = read("app/data/translations-en.js");
const deskZh = read("app/data/translations-zh.js");
const css = read(`${TREE}/micropolis.css`);
const micropolisWindow = appManifest.windows.find((entry) => entry.window === "micropolis");
const manifestItems = [];
(function collect(items) { for (const item of items) { if (item.type !== "separator") manifestItems.push(item); if (item.items) collect(item.items); } })(micropolisWindow.menus.flatMap((menu) => menu.items));

// --- the engine bundle runs headless -----------------------------------------

// The page's own scripts run in one global that is also `window`: the runtime
// installs t, html and the rest there, as it does in the page.
const context = { console, TextEncoder };
context.window = context;
vm.createContext(context)
installTrBridge(context);;
for (const file of ["strings-en.js", "strings-zh.js", "shared/runtime.js"]) vm.runInContext(read(`${TREE}/${file}`), context);
vm.runInContext(`${engineSource}\nwindow.MicropolisEngine = MicropolisEngine;`, context);
const engine = context.window.MicropolisEngine;
test.assert(!!engine, "the engine bundle in the app tree installs MicropolisEngine");

const map = engine.MapGenerator(120, 100);
test.assert(map.width === 120 && map.height === 100, "MapGenerator yields the requested map size");

const sim = new engine.Simulation(map, engine.Simulation.LEVEL_EASY, engine.Simulation.SPEED_FAST);
test.assert(sim.budget.totalFunds === 20000, "a new city starts with the classic treasury");

const tools = engine.createTools(map);
// The query tool is the shell's own: the engine tool box carries no query
// (the upstream one is jQuery-bound UI), and the shell palette leads with it.
test.assert(!("query" in tools), "the engine tool box carries no query tool; the shell owns it");
// The map is random: find bare dirt so the road result is deterministic.
let dirt = null;
for (let y = 2; y < map.height - 2 && !dirt; y += 1) {
  for (let x = 2; x < map.width - 2 && !dirt; x += 1) {
    if (map.getTileValue(x, y) === engine.TileValues.DIRT) dirt = { x, y };
  }
}
test.assert(!!dirt, "a generated map contains bare dirt");
tools.road.doTool(dirt.x, dirt.y, sim.blockMaps);
tools.road.modifyIfEnoughFunding(sim.budget);
test.assert(tools.road.result === tools.road.TOOLRESULT_OK, "laying a road succeeds on bare dirt");
test.assert(sim.budget.totalFunds < 20000, "building a road charges the treasury");

for (let i = 0; i < 5; i += 1) sim.simTick();
const saveData = {};
sim.save(saveData);
test.assert(Array.isArray(saveData.map) && typeof saveData.totalFunds === "number",
  "Simulation.save emits plain JSON-ready city data");

// Save round-trip through the compact record format: a rebuilt Simulation must
// carry the same tiles, funds, and city time.
const compactMap = saveData.map.map((tile) => tile.value);
const restoredData = { ...saveData, map: compactMap.map((value) => ({ value })) };
const restoredMap = new engine.GameMap(saveData.width, saveData.height);
const restoredSim = new engine.Simulation(restoredMap, saveData._gameLevel, engine.Simulation.SPEED_PAUSED, restoredData);
test.assert(restoredSim.budget.totalFunds === sim.budget.totalFunds, "restored funds match the saved funds");
test.assert(restoredSim._cityTime === sim._cityTime, "restored city time matches the saved city time");
const roundTrip = {};
restoredSim.save(roundTrip);
test.assert(
  JSON.stringify(roundTrip.map.map((tile) => tile.value)) === JSON.stringify(compactMap),
  "map tiles survive the save round-trip byte for byte",
);

// --- the shell module has no top-level DOM dependency ------------------------

const shellContext = context;
vm.runInContext(gaugeSource, shellContext);
vm.runInContext(shellSource, shellContext);
const game = shellContext.window.Micropolis;
test.assert(!!game, "the shell installs window.Micropolis without touching the DOM at load");
test.assert(shellContext.window.AISystem6Micropolis === undefined, "the desk-named global window.AISystem6Micropolis is gone with the desk module");
test.assertNotMatches(shellSource, /AISystem6/, "the page's game code names no desk global: it meets the desk only through shared/runtime.js");
for (const member of ["open", "attach", "render", "runMenuCommand", "hasCity", "isPaused", "isDirty"]) {
  test.assert(typeof game[member] === "function", `the public API exposes ${member}`);
}
test.assert(game.hasCity() === false, "a freshly loaded module has no city yet");

// --- C1 query tool (shell-only, reads the map and block maps directly) --------

test.assert(game.toolIds[0] === "query", "the palette leads with the query tool");
test.assertIncludes(shellSource, '{ id: "query", cost: 0 }', "the query tool costs nothing");
const roadQuery = game.describeTile(sim, dirt.x, dirt.y);
test.assert(roadQuery && roadQuery.kind === "road", "querying the laid road names a road tile");
test.assert(roadQuery.power === "none", "a road neither conducts nor reports power");
for (const level of ["density", "landValue", "crime", "pollution", "traffic"]) {
  test.assert(["none", "low", "medium", "high"].includes(roadQuery.levels[level]), `the query rates ${level} on the classic four-word scale`);
}
test.assert(["declining", "steady", "growing", "booming"].includes(roadQuery.levels.growth), "growth reads as a trend word");
test.assert(game.tileKind(engine.TileValues.RIVER) === "water", "river tiles read as water");
test.assert(game.tileKind(engine.TileValues.COMCLR) === "commercial", "an empty commercial plot reads as a commercial zone");
test.assert(game.tileKind(engine.TileValues.NUCLEAR) === "nuclear", "the nuclear plant reads as nuclear");
test.assert(game.tileKind(engine.TileValues.HOSPITAL) === "hospital", "hospital tiles do not read as residential");
test.assert(game.describeTile(sim, -1, 0) === null, "an off-map query answers null, not a throw");
test.assertNotIncludes(shellSource, "queryTool", "the shell never names the upstream jQuery query tool");

// --- C2 RCI demand gauge ---------------------------------------------------------

const rci = game.rciBars({ residential: 2000, commercial: 0, industrial: -3000 });
test.assert(rci.length === 3 && rci[0].id === "residential" && rci[1].id === "commercial" && rci[2].id === "industrial",
  "the gauge carries the three classic demand bars in order");
test.assert(rci[0].fraction === 1 && rci[1].fraction === 0 && rci[2].fraction === -1,
  "bars are the valve's fraction of its engine range, clamped to -1..1");
test.assert(game.rciBars(null).every((bar) => bar.fraction === 0), "no valves yet draws three empty bars");
test.assertIncludes(shellSource, "Messages.VALVES_UPDATED", "the gauge follows the engine's valve updates");
test.assertIncludes(shellSource, 'data-micropolis-rci width="32" height="20"', "the gauge is the 32x20 instrument of the Bonsai gauge bar");
test.assertIncludes(css, ".micropolis-details-bar .micropolis-rci {", "the gauge has a scoped style in the details bar");
test.assertIncludes(css, "container-type: inline-size", "the details bar is a container (fixed cell drop order, no wrap)");
test.assert(!/\.micropolis-details-bar[^}]*flex-wrap\s*:/.test(css), "the details bar no longer wraps its cells");
test.assertIncludes(shellSource, 'data-micropolis-rci-panel width="58" height="36"', "the toolbar footer carries the 58x36 panel gauge");
test.assertIncludes(shellSource, "micropolis-toolbar-footer", "the palette gains a bottom footer");
test.assertIncludes(shellSource, "data-micropolis-tool-select", "tool wall collapsed to a System 6 select");
test.assertIncludes(shellSource, "flushMicropolisLeaveSave", "leave flushes a named dirty city before close/suspend");
test.assertIncludes(shellSource, "micropolis_status_leave_failed", "leave/flush failure stays visible on the status line");
test.assertMatches(shellSource, /onSuspend: async \(params\) => \{[\s\S]{0,300}flushMicropolisLeaveSave\(\)/, "suspending the page flushes a named dirty city (the close-box interceptor of the desk module is gone; the leave-save now runs in lifecycle.suspend)");
test.assertMatches(shellSource, /onDispose: async \(\) => \{[\s\S]{0,200}flushMicropolisLeaveSave\(\)/, "disposing the page flushes a named dirty city too");
// Ruling G3: the gauge is carried by each game, each under its own licence: the
// Micropolis carries the GPL line and sets its loaded flag; otherwise it is
// Bonsai City's v1.0.1 copy byte for byte (sha256 below, of
// surfine/bonsai-city v1.0.1:shared/city-demand-gauge.js, the copy main pinned
// until 1.1.0). Bonsai's 1.1.0 gauge is the TypeScript port of that file, and
// the app repo's city-demand-gauge contract runs it beside the v1.0.1 file.
test.assert(
  createHash("sha256").update(gaugeSource.replace(/^\/\/ SPDX-License-Identifier: GPL-3\.0-or-later\n/, "").replace(/\nwindow\.CityDemandGaugeLoaded = true;\n\n/, "\n")).digest("hex")
    === "522aae9ba8854cddb85b4f181ff96b298a5159d3a8571bad702e582916f441df",
  "Micropolis' demand gauge is Bonsai City's v1.0.1 gauge apart from the licence line and the loaded flag",
);
{
  const gaugeBox = { window: {} };
  vm.createContext(gaugeBox)
installTrBridge(gaugeBox);;
  vm.runInContext(gaugeSource, gaugeBox);
  test.assert(
    Object.keys(gaugeBox.window.CityDemandGauge).join() === ["bars", "draw", "TIERS"].join(),
    "both gauge copies expose the same API (bars, draw, TIERS, as Bonsai City's v1.0.1 copy and its port do)",
  );
}
test.assertMatches(shellSource, /JS bundle, not a Wasm binary[\s\S]{0,200}MicropolisRuntime\.hostState\(host\)/, "Micropolis host honesty: a JS GPL engine, not Wasm; the page reports only the runtime's four host phases (the data-binary/data-wasm attributes were the desk's wasm-host-contract and are gone)");
test.assert(!/WebAssembly|\.wasm\b/.test(engineSource), "the engine is plain JS: no WebAssembly in the bundle");
test.assert(!/\.wasm\b/.test(shellSource + runtimeSource), "neither the game nor the runtime loads a .wasm file");

// --- C3 data overlays and the city map (micropolis-views.js) -----------------

const viewsSource = read(`${TREE}/micropolis-views.js`);
vm.runInContext(viewsSource, shellContext);
const views = shellContext.window.MicropolisViews;
test.assert(!!views, "the views module installs window.MicropolisViews without a DOM");
test.assert(views.OVERLAY_KINDS.length === 8, "the eight classic data views exist");
const densitySample = views.overlaySampler(sim, "density")(dirt.x, dirt.y);
test.assert(densitySample >= 0 && densitySample <= 1, "block-map views sample to 0..1");
test.assert(views.overlaySampler(sim, "power")(dirt.x, dirt.y) === 0, "a road tile is not part of the power view");
test.assert(views.overlayColor("power", 1).startsWith("rgba("), "a powered tile paints a tint");
test.assert(views.overlayColor("crime", 0) === null, "a zero score paints nothing");
const fills = [];
const fakeContext = { fillStyle: "", clearRect() {}, fillRect: (...args) => fills.push(args), strokeRect() {}, strokeStyle: "", lineWidth: 1 };
views.drawOverlay(fakeContext, sim, "landValue", { originX: 0, originY: 0, tilesX: 8, tilesY: 8, tilePx: 16 });
test.assert(fills.every((call) => call[2] === 16 && call[3] === 16), "overlay fills are one tile each");
fills.length = 0;
views.drawMiniMap(fakeContext, sim, "", 2, game.tileKind);
test.assert(fills.length === 120 * 100, "the city map paints every tile once with no view selected");
test.assertIncludes(shellSource, 'data-micropolis-zoom-layer', "the engine canvas lives in a zoom layer");
test.assertIncludes(shellSource, 'data-micropolis-overlay aria-hidden="true"', "the overlay canvas is a second, non-interactive layer");
test.assertIncludes(shellSource, "paintMicropolisOverlay();", "the frame loop repaints the active view");
const menuItem = (menuId, action) => micropolisWindow.menus.find((menu) => menu.id === menuId)?.items.find((item) => item.action === action);
test.assert(menuItem("view", "micropolis-maps")?.labelKey === "micropolis_maps_title" && menuItem("view", "micropolis-maps").conditionId === "micropolis-maps", "Maps lives in the View menu (the manifest declares it with its conditionId)");
test.assertIncludes(css, ".micropolis-overlay {", "the overlay has a scoped style");
test.assertIncludes(css, "pointer-events: none;", "the overlay never takes input");
test.assertIncludes(pageHtml, '<script src="micropolis-views.js"></script>', "the page loads the views module its own tree carries");
test.assertMatches(pageHtml, /micropolis-views\.js[\s\S]*micropolis\.js/, "the views module loads before the game that calls it");
test.assertNotIncludes(manifest, "micropolis-views.js", "the desk's runtime manifest no longer lists the views module");
test.assertNotMatches(config, /ensureMicropolisModule/, "the desk has no Micropolis loader to name the views module or the host contract");
test.assertNotIncludes(config, "AISystem6MicropolisLoaded", "the desk keeps no loaded flag for the game");
test.assertMatches(shellSource, /JS bundle, not a Wasm binary/, "Micropolis is a JS engine host, not Wasm");
for (const kind of views.OVERLAY_KINDS) {
  const key = `micropolis_overlay_${kind.replace(/([A-Z])/g, "_$1").toLowerCase()}`;
  test.assertIncludes(en, `${key}:`, `English copy exists for ${key}`);
  test.assertIncludes(zh, `${key}:`, `Chinese copy exists for ${key}`);
}

// --- C4 graphs -------------------------------------------------------------------

test.assert(views.GRAPH_SERIES.length === 6 && views.GRAPH_RANGES.join() === "10,120", "the six classic series over 10 and 120 years");
const fakeCensus = { resHist10: [3, 2, 1], resHist120: [9, 8] };
test.assert(views.graphSeries(fakeCensus, "res", "10").join() === "1,2,3", "a series reads oldest to newest (the engine keeps newest first)");
test.assert(views.graphSeries(fakeCensus, "res", "120").join() === "8,9", "the 120-year range reads the long history");
test.assert(views.graphSeries(fakeCensus, "com", "10").length === 0, "a missing history is empty, not a throw");
fills.length = 0;
const drawnSeries = views.drawGraph(fakeContext, sim._census, ["res", "money"], "10", { width: 200, height: 100 }, "#000");
test.assert(drawnSeries === 2 && fills.length > 2, "the chart draws every requested series with one-bit lines");
test.assert(views.drawGraph(fakeContext, {}, ["res"], "10", { width: 200, height: 100 }, "#000") === 0, "no history draws no series");
test.assertIncludes(shellSource, 'addEventListener("change", handleMicropolisPanelChange)', "range and series controls change the chart");
test.assert(menuItem("view", "micropolis-graphs")?.labelKey === "micropolis_graphs_title" && menuItem("view", "micropolis-graphs").conditionId === "micropolis-graphs", "Graphs lives in the View menu (the manifest declares it with its conditionId)");
for (const id of views.GRAPH_SERIES) {
  test.assertIncludes(en, `micropolis_graph_${id}:`, `English copy exists for micropolis_graph_${id}`);
  test.assertIncludes(zh, `micropolis_graph_${id}:`, `Chinese copy exists for micropolis_graph_${id}`);
}

// --- C5 New City dialog ------------------------------------------------------------

const seededOnce = game.generateSeededMap(0xc0ffee);
const seededTwice = game.generateSeededMap(0xc0ffee);
test.assert(
  seededOnce._data.every((tile, index) => tile.value === seededTwice._data[index].value),
  "the shell reproduces a terrain from its seed",
);
const seededOther = game.generateSeededMap(0xc0ffef);
test.assert(seededOther._data.some((tile, index) => tile.value !== seededOnce._data[index].value), "a different seed is a different terrain");
test.assert(game.levelFunds.join() === "20000,10000,5000", "difficulty sets the classic starting funds");
test.assert(game.levelNames.join() === "easy,med,hard", "the three levels map to LEVEL_EASY, LEVEL_MED, LEVEL_HARD");
test.assertIncludes(shellSource, "sim.budget.setFunds(MICROPOLIS_LEVEL_FUNDS[level])", "a new city's treasury follows its difficulty");
test.assertIncludes(shellSource, "terrainSeed: micropolisState.terrainSeed", "the terrain seed is saved with the city");
test.assertIncludes(shellSource, 'data-micropolis-new-regenerate', "the dialog can regenerate the terrain before the player accepts");
test.assertIncludes(shellSource, 'data-micropolis-new-level', "the dialog offers the difficulty");
test.assertIncludes(shellSource, "cancelMicropolisNewCity()", "closing the dialog restores the running city");
test.assertIncludes(shellSource, '<div class="select-wrap"><select data-micropolis-new-level>', "difficulty uses the System 6 select harness");
for (const name of game.levelNames) {
  test.assertIncludes(en, `micropolis_level_${name}:`, `English copy exists for micropolis_level_${name}`);
  test.assertIncludes(zh, `micropolis_level_${name}:`, `Chinese copy exists for micropolis_level_${name}`);
}

// --- C6 notices log, options, keyboard -----------------------------------------------

game.recordNotice("micropolis_msg_need_roads");
game.recordNotice("micropolis_msg_need_roads");
game.recordNotice("micropolis_msg_high_crime");
const notices = game.notices();
test.assert(notices.length === 2 && notices[0].key === "micropolis_msg_high_crime", "the log keeps notices newest first and folds a repeat in the same month");
test.assert(typeof notices[0].year === "number" && typeof notices[0].month === "number", "every notice carries its city date");
test.assertIncludes(shellSource, "recordMicropolisNotice(key);", "every ticker message also enters the log");
test.assert(Object.values(game.keyTools).length === 16 && new Set(Object.values(game.keyTools)).size === 16, "every tool has exactly one key");
test.assert(game.toolIds.every((id) => Object.values(game.keyTools).includes(id)), "no palette tool is without a key");
test.assert(game.keyAction("r").toolId === "road" && game.keyAction("R").toolId === "road", "letter keys pick tools whatever the case");
test.assert(game.keyAction(" ").type === "pause", "space pauses");
test.assert(game.keyAction("ArrowLeft").dx < 0 && game.keyAction("ArrowDown").dy > 0, "arrows scroll the map");
test.assert(game.keyAction("r", { meta: true }) === null, "a Command shortcut is left to the menu bar");
test.assert(game.keyAction("x") === null, "an unbound key means nothing");
const bulldozeBefore = game.autoBulldoze();
game.setAutoBulldoze(!bulldozeBefore);
test.assert(game.autoBulldoze() === !bulldozeBefore && engine.BaseTool.getAutoBulldoze() === !bulldozeBefore, "auto-bulldoze flips the engine's tool-box flag");
game.setAutoBulldoze(bulldozeBefore);
test.assertIncludes(shellSource, "autoBulldoze: micropolisAutoBulldoze(),", "auto-bulldoze is saved with the city (the engine save omits it)");
test.assert(menuItem("city", "micropolis-options")?.labelKey === "micropolis_options_title" && menuItem("city", "micropolis-options").conditionId === "micropolis-options", "Options lives in the City menu (the manifest declares it with its conditionId)");
test.assert(menuItem("view", "micropolis-notices")?.labelKey === "micropolis_notices_title" && menuItem("view", "micropolis-notices").conditionId === "micropolis-notices", "Notices lives in the View menu (the manifest declares it with its conditionId)");
test.assertIncludes(shellSource, 'win.addEventListener("keydown", handleMicropolisKeyDown)', "shortcuts listen on the window, not the document");
test.assertIncludes(shellSource, 'closest("input, select, textarea, [contenteditable]")', "typing in a field never fires a shortcut");

// --- C8 sound: synthesized, zero assets ----------------------------------------------

const audioSource = read(`${TREE}/micropolis-audio.js`);
vm.runInContext(audioSource, shellContext);
const audio = shellContext.window.MicropolisAudio;
test.assert(!!audio, "the audio module installs window.MicropolisAudio without a DOM");
for (const cueName of ["SOUND_EXPLOSIONHIGH", "SOUND_EXPLOSIONLOW", "SOUND_HONKHONK", "SOUND_MONSTER", "SOUND_HEAVY_TRAFFIC"]) {
  test.assert(typeof engine.Messages[cueName] === "string", `the engine exports the ${cueName} cue`);
  test.assert(audio.SFX[audio.CUE_RECIPES[cueName]], `${cueName} has a recipe`);
}
const scheduled = [];
const fakeNode = () => ({ connect() {}, start: () => scheduled.push("start"), stop() {}, type: "", buffer: null,
  frequency: { setValueAtTime() {}, linearRampToValueAtTime() {} }, gain: { setValueAtTime() {}, exponentialRampToValueAtTime() {} } });
class FakeAudioContext {
  constructor() { this.currentTime = 0; this.sampleRate = 8000; this.state = "running"; this.destination = {}; }
  createOscillator() { return fakeNode(); }
  createGain() { return fakeNode(); }
  createBufferSource() { return fakeNode(); }
  createBuffer(channels, length) { return { getChannelData: () => new Float32Array(length) }; }
  close() {}
}
const audioEngine = audio.createEngine({ AudioContextCtor: FakeAudioContext });
test.assert(audioEngine.cue("SOUND_MONSTER") === true && scheduled.length === 2, "a monster cue schedules its two-step recipe on the audio clock");
test.assert(audioEngine.cue("SOUND_MONSTER") === false, "the same cue inside the gap window plays once, not per burning tile");
audioEngine.setSfxEnabled(false);
test.assert(audioEngine.sfx("build") === false, "sound off schedules nothing");
test.assert(audio.createEngine({ AudioContextCtor: null }).sfx("build") === false, "no AudioContext means silence, not a throw");
test.assertNotMatches(audioSource, /\.(mp3|wav|ogg|m4a)["'`]/, "no sound assets: every sound is a recipe");
test.assertNotIncludes(audioSource, "fetch(", "the audio module never fetches anything");
test.assertIncludes(shellSource, "sim.spriteManager.addEventListener(subject, play)", "the shell listens for cues on the sprite manager");
test.assertIncludes(shellSource, "tools.bulldozer.addEventListener(subject, play)", "the bulldozer's own explosion cues are heard too");
test.assertIncludes(shellSource, "micropolisState.audio?.dispose()", "disposing the app closes the audio context");
test.assertIncludes(pageHtml, '<script src="micropolis-audio.js"></script>', "the page loads the audio module its own tree carries");
test.assertMatches(pageHtml, /micropolis-audio\.js[\s\S]*micropolis\.js/, "the audio module loads before the game that calls it");
test.assertNotIncludes(manifest, "micropolis-audio.js", "the desk's runtime manifest no longer lists the audio module");

// --- C7 zoom -----------------------------------------------------------------------

test.assert(game.zoomLevels.join() === "1,2", "two zoom levels: the classic tile and the HD tile at one backing pixel per device pixel");
test.assert(game.nextZoom(1, 1) === 2 && game.nextZoom(2, 1) === 2 && game.nextZoom(2, -1) === 1 && game.nextZoom(1, -1) === 1, "zoom steps clamp to the two levels");
test.assert(game.pinchDirection(1.5) === 1 && game.pinchDirection(0.5) === -1 && game.pinchDirection(1.1) === 0, "a pinch past the threshold steps the zoom; a wobble does not");
test.assert(game.keyAction("+").type === "zoom" && game.keyAction("-").direction === -1, "plus and minus zoom");
test.assertIncludes(shellSource, 'setProperty("--micropolis-zoom"', "zoom is a CSS custom property, not an inline layout style");
test.assertIncludes(css, "calc(100% / var(--micropolis-zoom, 1))", "the zoom layer's layout size is the viewport over the zoom");
test.assertIncludes(css, "transform: scale(var(--micropolis-zoom, 1))", "the transform scales the layer back to the viewport");
test.assertIncludes(shellSource, "(event.clientX - rect.left) / zoom", "pointer math divides by the zoom");
test.assertIncludes(shellSource, "const tileWidth = micropolisScreenTileWidth();", "pan and wheel deltas use the on-screen tile width");
test.assertNotIncludes(shellSource, "const tileWidth = micropolisCssTileWidth();", "no pan path still uses the unzoomed tile width");
test.assertIncludes(shellSource, "checkMicropolisPinch();", "two fingers can pinch while panning");
test.assert(menuItem("view", "micropolis-zoom-in")?.labelKey === "micropolis_zoom_in" && menuItem("view", "micropolis-zoom-in").conditionId === "micropolis-zoom-in", "Zoom In lives in the View menu (the manifest declares it with its conditionId)");

// --- license boundary ---------------------------------------------------------

test.assertNotIncludes(manifest, "app/vendor/micropolis", "the engine no longer lives in the desk's vendor directory or its lazy runtime list");
test.assertIncludes(pageHtml, '<script src="engine/micropolis-engine.js"></script>', "the GPL engine ships inside the app tree and the page loads it from there");
test.assert(!sourceExists(resolveProjectPath("app/vendor/micropolis")), "the desk's old vendor directory is gone");
test.assertNotMatches(manifest, /appModulePaths = \[[^\]]*micropolis/,
  "no Micropolis file enters the boot bundle");
test.assertIncludes(engineSource, "GNU GPL v3", "the built engine bundle carries its license banner");
test.assertIncludes(engineSource, "registered trademark of Micropolis",
  "the Micropolis name notice stays intact");
test.assertFile(`${TREE}/engine/LICENSE`, "the engine directory ships the license text");
test.assertFile(`${TREE}/engine/COPYING`, "the engine directory ships the GPL text");
test.assertFile(`${TREE}/engine/NOTICE.md`, "the engine directory ships the provenance notice");
test.assertFile(`${TREE}/engine/NOTICE.zh-CN.md`, "the engine directory ships the Chinese provenance notice");
test.assertFile(`${TREE}/engine/tiles.png`, "the tile art ships beside the engine");
test.assertFile(`${TREE}/engine/sprites.png`, "the sprite sheet ships beside the engine");
// The licence files are listed for the release (tooling/check-release-assets.mjs).
const releaseAssets = read("tooling/check-release-assets.mjs");
for (const file of ["micropolis-engine.js", "LICENSE", "COPYING", "NOTICE.md"]) {
  test.assertIncludes(releaseAssets, `apps/desktop/apps/micropolis/engine/${file}`, `the release asset check lists engine/${file}`);
}
// Packaging: the whole apps tree ships, the engine, its licence and art with it.
test.assert(packageJson.includes('"apps/desktop/apps/**/*"'), "native packaging includes the apps tree (the engine, its license and art ride inside it)");
test.assert(!exists("styles/92-micropolis.css") && exists(`${TREE}/micropolis.css`), "no desk stylesheet source is kept: the game's CSS is micropolis.css in its tree");
test.assertNotIncludes(packageJson, "styles.micropolis.css", "packaging lists no desk stylesheet for the game");

// --- HD remaster --------------------------------------------------------------
//
// The @2x atlases derive deterministically from the 1x art
// (npm run build:micropolis-hd); the engine renders them on a scale-sized
// backing store while every caller-facing coordinate stays in CSS pixels and
// the logical tile stays 16px. These checks pin the whole geometry contract.

function pngSize(path) {
  const buffer = readSource(resolveProjectPath(path));
  return { width: buffer.readUInt32BE(16), height: buffer.readUInt32BE(20) };
}

const sdTiles = pngSize(`${TREE}/engine/tiles.png`);
test.assert(sdTiles.width === 512 && sdTiles.height === 512, "the classic 1x atlas stays the pipeline's source of truth");
const hdTiles = pngSize(`${TREE}/engine/tiles@2x.png`);
test.assert(hdTiles.width === 1024 && hdTiles.height === 1024, "the HD tile atlas is exactly 2x the 512px base");
const hdSnow = pngSize(`${TREE}/engine/tilessnow@2x.png`);
test.assert(hdSnow.width === hdTiles.width && hdSnow.height === hdTiles.height, "the HD snow atlas matches the HD tile scale");
const hdSprites = pngSize(`${TREE}/engine/sprites@2x.png`);
test.assert(hdSprites.width === 1536 && hdSprites.height === 768, "the HD sprite sheet is exactly 2x the 768x384 base");
test.assertFile("tooling/build-micropolis-hd-assets.mjs", "the HD atlases have a reproducible pipeline");
test.assertIncludes(packageJson, '"build:micropolis-hd"', "the HD pipeline is an npm script");
test.assertIncludes(read("tooling/build-micropolis-vendor.mjs"), 'join(desktopRoot, "apps", "micropolis", "engine")', "the vendor build writes into the app tree's engine directory");
test.assertIncludes(read("tooling/build-micropolis-hd-assets.mjs"), "apps/desktop/apps/micropolis/engine/{tiles,tilessnow,", "the HD pipeline names the app tree's engine directory as the source of truth");
test.assertIncludes(read("tooling/build-micropolis-vendor.mjs"), "micropolisHdPatchPlugin", "the vendor build applies the HD engine patch");
test.assertIncludes(engineSource, "this._tileSet.scale || 1", "the engine bundle carries the HD scale contract");
test.assertIncludes(engineSource, "take10Census(this.budget)",
  "the phase-9 census ReferenceError (undeclared `budget`) stays fixed");

// --- engine hooks added at bundle time (seedable random, sound relay) ---------

test.assert(typeof engine.Random?.setRandomSource === "function", "the engine exports Random with the AI System 6 seed hook");
function lcg(seed) {
  let value = seed >>> 0;
  return () => {
    value = (Math.imul(value, 1664525) + 1013904223) >>> 0;
    return value / 4294967296;
  };
}
engine.Random.setRandomSource(lcg(7));
const seededA = engine.MapGenerator(120, 100);
engine.Random.setRandomSource(lcg(7));
const seededB = engine.MapGenerator(120, 100);
engine.Random.setRandomSource(null);
test.assert(
  seededA._data.every((tile, index) => tile.value === seededB._data[index].value),
  "the same seed generates the same terrain twice",
);
test.assert(engine.Random.getRandom(10) >= 0, "resetting the source returns the engine to Math.random");
test.assertIncludes(engineSource, "newSprite.addEventListener(soundCues[s]", "sprites relay their sound cues to the sprite manager");
test.assertIncludes(read("tooling/build-micropolis-vendor.mjs"), "seedableRandomFix", "the seed hook is a vendor build patch, not a hand edit");
test.assertIncludes(read(`${TREE}/engine/NOTICE.md`), "Seedable random (AI System 6)", "the provenance notice records the seed hook");
test.assertIncludes(read(`${TREE}/engine/NOTICE.md`), "Sound relay (AI System 6)", "the provenance notice records the sound relay");

// Headless geometry: HD backing store, CSS-pixel APIs, logical 16px tiles.
const hdView = {
  _canvas: { parentNode: { clientWidth: 800, clientHeight: 600 }, style: {} },
  _tileSet: { tileWidth: 32, scale: 2 },
  _map: { width: 120, height: 100 },
  _allowScrolling: true,
};
engine.GameCanvas.prototype._calculateDimensions.call(hdView);
test.assert(hdView.canvasWidth === 1600 && hdView.canvasHeight === 1200, "the HD backing store is CSS size times scale");
test.assert(hdView._canvas.width === 1600 && hdView._canvas.style.width === "800px",
  "the canvas pins its CSS size while the backing store scales");
test.assert(hdView._wholeTilesInViewX === 50 && hdView._wholeTilesInViewY === 37,
  "the visible map range still counts 16-CSS-px logical tiles");
hdView.ready = true;
hdView._originX = 10;
hdView._originY = 5;
const hdTile = engine.GameCanvas.prototype.canvasCoordinateToTileCoordinate.call(hdView, 40, 40);
test.assert(hdTile.x === 12 && hdTile.y === 7, "pointer CSS pixels map to the same logical tile as the classic renderer");
const hdCss = engine.GameCanvas.prototype.tileToCanvasCoordinate.call(hdView, 12, 7);
test.assert(hdCss.x === 32 && hdCss.y === 32, "tile positions come back in CSS pixels");

// Sprite frames read from the sheet at 48 x scale and paint at world x scale;
// damage stays in logical 16px tiles.
const spriteCalls = [];
const spriteView = {
  _tileSet: { tileWidth: 32, scale: 2 },
  _spriteSheet: { hd: true },
  _originX: 10,
  _originY: 5,
};
const spriteDamage = engine.GameCanvas.prototype._processSprites.call(
  spriteView,
  { drawImage: (...args) => spriteCalls.push(args) },
  [{ frame: 3, type: 5, width: 48, height: 48, x: 200, y: 100, xOffset: -8, yOffset: -8 }],
);
test.assert(
  spriteCalls.length === 1
  && spriteCalls[0][1] === 192 && spriteCalls[0][2] === 384
  && spriteCalls[0][3] === 96 && spriteCalls[0][4] === 96
  && spriteCalls[0][5] === 64 && spriteCalls[0][6] === 24
  && spriteCalls[0][7] === 96 && spriteCalls[0][8] === 96,
  "sprites read 96px HD frames and paint at scaled world coordinates",
);
test.assert(
  spriteDamage[0].x === 2 && spriteDamage[0].xBound === 5
  && spriteDamage[0].y === 0 && spriteDamage[0].yBound === 4,
  "sprite damage rectangles stay in logical 16px tiles",
);

const legacyView = {
  _canvas: { parentNode: { clientWidth: 800, clientHeight: 600 }, style: {} },
  _tileSet: { tileWidth: 16 },
  _map: { width: 120, height: 100 },
  _allowScrolling: true,
};
engine.GameCanvas.prototype._calculateDimensions.call(legacyView);
test.assert(legacyView.canvasWidth === 800 && legacyView._wholeTilesInViewX === 50,
  "a classic 1x tile set still renders with the original geometry");

test.assertIncludes(shellSource, 'loadMicropolisImage("tiles@2x.png")', "the shell prefers the HD atlas");
test.assertMatches(shellSource, /catch\(\(\) => Promise\.all\(\[\s*loadMicropolisImage\("tiles\.png"\)/,
  "missing HD art falls back to the classic pair as a unit");
test.assertIncludes(shellSource, 'hd ? "tilessnow@2x.png" : "tilessnow.png"', "the snow set follows the active scale");
test.assertIncludes(shellSource, "micropolisCssTileWidth", "pan and wheel deltas use the CSS tile width");

// --- city saves are durable data, now kept through the bridge ------------------------

const projectDisk = read("app/features/project-disk.js");
const extractedApps = read("app/features/extracted-apps.js");
test.assertIncludes(config, 'citiesStoreName: "cities"', "the main database still declares the cities store (the old saves live there)");
const storagePort = read("app/core/storage-port.js");
test.assertIncludes(storagePort, 'cities: { keyPath: "id" }', "the storage port's new schema keeps the cities store");
test.assertIncludes(storagePort, "ai-system-6-store", "the port owns the new database name");
test.assertNotIncludes(projectDisk, "createObjectStore", "project-disk no longer carries a schema upgrade");
test.assertIncludes(read("app.js"), "citiesStoreName,", "app.js destructures the store name into the shared scope");
test.assertNotIncludes(shellSource, "AISystem6StorageTransactions", "the page no longer writes the desk's database or uses its write fence");
test.assertMatches(shellSource, /MicropolisRuntime\.state\.set\(micropolisCityKey\(record\.id\), record\)[\s\S]{0,200}MicropolisRuntime\.state\.set\(MICROPOLIS_CITIES_INDEX, nextIndex\)/, "city writes go through the bridge: the record under city:<id>, then the list under cities:index");
test.assertIncludes(shellSource, 'const MICROPOLIS_CITIES_INDEX = "cities:index";', "the saved-city list has one declared key");
test.assertNotIncludes(extractedApps, "LEGACY_STORES", "the clean break leaves no copy of the old main-database cities store");
test.assertNotIncludes(extractedApps, "mainStore", "no extracted app names a store of the abandoned database");
test.assert(!("ownStorage" in (appLock || {})), "the pin declares no ownStorage: saves live in the group state of ai-system-6-apps");
test.assertIncludes(micropolisWindow.capabilities.join(), "state", "the manifest asks for the state capability that carries the saves");

// --- wiring -------------------------------------------------------------------

test.assertNotIncludes(shellSource, "MicropolisLoaded", "the game module installs no loaded flag: the page's main.js starts it after the runtime");
test.assertNotIncludes(config, "AISystem6MicropolisLoaded", "the desk has no loaded flag or lazy loader for it: the extracted-app host opens the frame");
test.assertNotIncludes(config, "styles.micropolis.css", "no lazy loader pulls a Micropolis stylesheet with the module: the page links its own micropolis.css");
test.assertIncludes(pageHtml, '<link rel="stylesheet" href="micropolis.css">', "the page links the game's stylesheet from its own tree");
test.assertIncludes(pageMain, 'window.MicropolisRuntime.start({ appId: "micropolis", window: "micropolis" })', "the page starts the runtime for its app and window before the game");
test.assert(micropolisWindow.app === "micropolis" && micropolisWindow.entry === "index.html", "the manifest declares the window and the page that draws it");
test.assert(appLock?.protocol === appManifest.protocol && appManifest.id === "micropolis", "the tree is pinned in apps.lock.json under the group's id");
test.assert(appLock?.files > 0 && /^[0-9a-f]{64}$/.test(appLock?.treeSha256 || ""), "the pin carries a tree hash and a file count");
test.assert(
  admissionRows().micropolis?.extracted === "micropolis" && admissionRows().micropolis?.command === "open-micropolis",
  "the admission row names the extracted group and keeps the opener",
);
test.assert(admissionRows().micropolis?.phone === 2,
  "the phone shell treats Micropolis as a full-screen app (its admission row)");
test.assert(windowApp("micropolis") === "micropolis", "the window declares its owning app");
test.assert(windowRegistryRecords().micropolis?.builtByModule === true, "the window frame is built by the host, not shipped in index.html");
test.assertNotIncludes(html, 'data-window="micropolis"', "the window frame stays off the startup disk");
test.assertIncludes(shellSource, 'data-window="micropolis"', "the page installs the real window frame inside its own document");
test.assertIncludes(shellSource, 'windowName: "micropolis"', "the page draws the frame through the runtime's createWindow");
test.assert(!styleManifest.includes("micropolis") && !exists("styles/92-micropolis.css"), "the stylesheet is no longer a lazy desk style bundle: 92-micropolis.css is deleted");
test.assertNotIncludes(menus, "const micropolisMenus", "Micropolis menu declarations stay off the startup floppy");
test.assertNotIncludes(menus, "micropolis-", "no Micropolis command is declared in the desk's menu data: the manifest owns the menu set");
// Every command the game answers is declared by the manifest with its conditionId and the other way round.
const manifestCommands = manifestItems.filter((item) => item.action?.startsWith("micropolis-")).map((item) => item.action);
test.assert(
  game.menu.commands().slice().sort().join() === manifestCommands.slice().sort().join()
    && manifestItems.filter((item) => item.action?.startsWith("micropolis-")).every((item) => item.conditionId === item.action),
  "the manifest declares every command the game answers, each with a conditionId equal to its action",
);
test.assert(manifestItems.find((item) => item.action === "close-active-window")?.shortcutId === "close-window", "the File menu closes the window through the desk's own close command");
test.assert(game.menu.checked("micropolis-speed-med") === (game.currentSpeedName() === "med") && game.menu.checked("micropolis-pause") === false, "menu.state marks the current speed only");
test.assert(["slow", "med", "fast"].every((name) => menuItem("speed", `micropolis-speed-${name}`)?.checkable === true) && !menuItem("speed", "micropolis-pause").checkable, "the manifest marks the three speeds checkable, not Pause (replaces the desk's micropolisSpeed check code)");
test.assertNotIncludes(read("app/core/window-manager.js"), "micropolisSpeed", "the desk's window manager carries no Micropolis check-mark code");
test.assert(game.menu.availability("micropolis-new-city").available === true && game.menu.availability("micropolis-budget").available === false, "a command that needs a city is unavailable until one runs; New City is always available");
test.assertMatches(shellSource, /micropolisMenuChecked/, "check marks come from the game's menu.checked");
test.assert(micropolisWindow.menus.length <= 4 && micropolisWindow.menus.map((menu) => menu.id).join() === "file,city,view,speed", "the app keeps at most four top-level menus");
test.assert(
  menuItem("city", "micropolis-budget") && micropolisWindow.menus.find((menu) => menu.id === "city").items.some((item) => item.type === "submenu" && item.labelKey === "micropolis_menu_disasters"),
  "disasters live under City so the app keeps at most four top-level menus",
);
test.assertIncludes(pageMain, "window.MicropolisRuntime.menu(game.menu)", "the page hands its menu answers to the runtime");
test.assertIncludes(pageMain, "window.MicropolisRuntime.lifecycle(game.lifecycle())", "the page hands its suspend, resume and dispose to the runtime");

// --- touch behaviour ----------------------------------------------------------

test.assertIncludes(css, "touch-action: none;", "the map viewport owns its own gestures");
test.assertNotIncludes(shellSource, 'addEventListener("touchstart"', "input uses Pointer Events, not touch events");
test.assertIncludes(shellSource, "setPointerCapture", "the map captures its pointers");
test.assertIncludes(shellSource, "cancelAnimationFrame", "the game loop can be torn down");

// --- bilingual copy -----------------------------------------------------------

const messageKeys = Object.values(game.messageKeys);
test.assert(messageKeys.length >= 39, "every engine message subject has a translation key");
const staticKeys = [
  "micropolis_label", "micropolis_menu_speed", "micropolis_menu_city", "micropolis_menu_disasters",
  "micropolis_new_city", "micropolis_new_city_confirm", "micropolis_pause",
  "micropolis_speed_slow", "micropolis_speed_med", "micropolis_speed_fast",
  "micropolis_save_city", "micropolis_open_city", "micropolis_city_name_prompt",
  "micropolis_untitled_city", "micropolis_cities_title", "micropolis_cities_empty",
  "micropolis_budget_title", "micropolis_budget_mandatory", "micropolis_budget_approve",
  "micropolis_evaluation_title", "micropolis_eval_approval",
  "micropolis_status_generating", "micropolis_status_ready", "micropolis_status_paused",
  "micropolis_status_needs_bulldoze", "micropolis_status_no_money", "micropolis_status_assets_failed",
  "micropolis_status_saved", "micropolis_status_loaded", "micropolis_status_save_failed", "micropolis_status_leave_failed",
  "micropolis_status_load_failed", "micropolis_msg_budget_applied",
  "micropolis_disaster_fire", "micropolis_disaster_flood", "micropolis_disaster_tornado",
  "micropolis_disaster_earthquake", "micropolis_disaster_monster", "micropolis_disaster_crash",
  "micropolis_disaster_meltdown",
  "micropolis_menu_view", "micropolis_maps_title", "micropolis_maps_head", "micropolis_minimap_label", "micropolis_overlay_none",
  "micropolis_graphs_title", "micropolis_graphs_head", "micropolis_graph_range_10", "micropolis_graph_range_120", "micropolis_graph_empty",
  "micropolis_new_city_head", "micropolis_new_city_name", "micropolis_new_city_level", "micropolis_new_city_seed",
  "micropolis_new_city_regenerate", "micropolis_new_city_start", "micropolis_status_previewing",
  "micropolis_notices_title", "micropolis_notices_head", "micropolis_notices_empty", "micropolis_options_title",
  "micropolis_options_head", "micropolis_option_auto_bulldoze", "micropolis_option_auto_budget", "micropolis_option_sound",
  "micropolis_option_shortcuts_note", "micropolis_zoom_in", "micropolis_zoom_out", "micropolis_status_zoomed",
  ...Object.values(game.classKeys),
  ...game.problemKeys,
  ...game.toolIds.map((id) => `micropolis_tool_${id}`),
  ...messageKeys,
];
for (const key of staticKeys) {
  test.assertIncludes(en, `${key}:`, `English copy exists for ${key}`);
  test.assertIncludes(zh, `${key}:`, `Chinese copy exists for ${key}`);
}
test.assertMatches(en, /micropolis_label: "Micropolis"/, "the product name stays Micropolis in English");
test.assertMatches(zh, /micropolis_label: "Micropolis"/, "the product name stays untranslated in Chinese (brand rule)");
// The desk keeps only what it draws itself; the game's copy left with the tree.
const deskMicropolisKeys = [...new Set([...deskEn.matchAll(/\bmicropolis_[a-z0-9_]+(?=:)/g)].map((m) => m[0]))].sort();
test.assert(deskMicropolisKeys.join() === "micropolis_export_cty,micropolis_label,micropolis_msg_need_roads", "the desk's English table keeps only the three Micropolis keys the desk itself uses");
test.assert([...new Set([...deskZh.matchAll(/\bmicropolis_[a-z0-9_]+(?=:)/g)].map((m) => m[0]))].sort().join() === deskMicropolisKeys.join(), "and the Chinese table keeps the same three");
test.assert(Object.keys(shellContext.window.MicropolisStrings.en).filter((key) => key.startsWith("micropolis_")).sort().join() === Object.keys(shellContext.window.MicropolisStrings.zh).filter((key) => key.startsWith("micropolis_")).sort().join(), "the app's English and Chinese tables hold exactly the same micropolis keys");
test.assert(Object.keys(shellContext.window.MicropolisStrings.en).length > 250, "the app's tables carry the game's copy (hundreds of keys)");
const usedKeys = [...new Set([...shellSource.matchAll(/["`](micropolis_[a-z0-9_]+)["`]/g)].map((m) => m[1]))];
test.assert(usedKeys.length > 50 && usedKeys.every((key) => key in shellContext.window.MicropolisStrings.en && key in shellContext.window.MicropolisStrings.zh), "every literal micropolis_ key the game names exists in both of the app's tables");

// --- the keys reach the game ---
// The keydown listener lives on the window element, so a key only arrives while
// focus is inside it. Nothing ever took focus — the engine canvas is tabindex
// -1 and clicking the map left document.activeElement on <body> — so all
// sixteen tool keys, pause, the pan and zoom keys and Escape were unreachable
// in normal play, while the handler itself worked perfectly when a key was
// delivered by hand. The map is a real tab stop now, takes focus when a city
// becomes ready, and takes it again on touch. Verified with real key presses:
// "b" selects Bulldozer $1, "q" selects Query.
test.assertIncludes(shellSource, 'data-micropolis-viewport tabindex="0"', "the city map is a tab stop, so a keyboard-only player can reach it");
test.assertIncludes(shellSource, 'data-i18n-aria-label="micropolis_map_label"', "and says what it is");
test.assertIncludes(shellSource, "viewport.focus({ preventScroll: true });", "a city that is ready to play is ready to take a key");
test.assertIncludes(shellSource, "if (document.activeElement !== viewport) viewport.focus({ preventScroll: true });", "and touching the map gives the keys back");
for (const key of ["micropolis_map_label"]) {
  test.assertIncludes(en, `${key}:`, `English copy exists for ${key}`);
  test.assertIncludes(zh, `${key}:`, `Chinese copy exists for ${key}`);
}

// The separator belongs to the price: Query and the other free tools read
// "Query ·" with nothing after the dot.
test.assertIncludes(shellSource, 'armed.textContent = t(`micropolis_tool_${tool.id}`) + (tool.cost > 0 ? ` · $${tool.cost}` : "");', "a free tool's readout ends at its name");
test.assertIncludes(en, "micropolis_tool_picker:", "English copy names the tool select");
test.assertIncludes(zh, "micropolis_tool_picker:", "Chinese copy names the tool select");
test.assertIncludes(en, "micropolis_status_leave_failed:", "English copy covers leave/flush failure");
test.assertIncludes(zh, "micropolis_status_leave_failed:", "Chinese copy covers leave/flush failure");

// Host honesty + refused close: real runtime and page in a vm. The stuck
// loading cause was micropolisState.game (never set); the city lives on .sim.
{
  const hosts = [];
  const leaveBox = { console, TextEncoder, setTimeout, clearTimeout };
  leaveBox.window = leaveBox;
  vm.createContext(leaveBox)
installTrBridge(leaveBox);;
  for (const file of ["strings-en.js", "strings-zh.js", "shared/runtime.js"]) {
    vm.runInContext(read(`${TREE}/${file}`), leaveBox);
  }
  vm.runInContext(`${engineSource}\nwindow.MicropolisEngine = MicropolisEngine;`, leaveBox);
  vm.runInContext(gaugeSource, leaveBox);
  const handlers = {};
  const bridge = {
    standalone: false,
    welcome: { window: "micropolis", capabilities: ["state"], language: "en" },
    on() {}, handle(method, fn) { handlers[method] = fn; }, ready() {},
    status(params) { if (params?.host) hosts.push(params.host); },
    menuState() {}, setTitle() {},
    call: async (name) => {
      if (name === "state.keys") return { keys: [] };
      if (name === "state.get") return { value: null };
      if (name === "state.set") throw Object.assign(new Error("full"), { code: "unavailable" });
      return {};
    },
  };
  leaveBox.AIS6Bridge = { connect: async () => bridge };
  await leaveBox.MicropolisRuntime.start({ appId: "micropolis", window: "micropolis" });
  const shell = read(`${TREE}/micropolis.js`);
  const apiMarker = "  window.Micropolis = Object.freeze({";
  test.assert(shell.split(apiMarker).length === 2, "Micropolis leave-save fixture exposes state at the unique public API boundary");
  vm.runInContext(shell.replace(apiMarker, "  window.__micropolisLeaveState = micropolisState;\n  window.__setMicropolisStatus = setMicropolisStatus;\n" + apiMarker), leaveBox);
  leaveBox.MicropolisRuntime.lifecycle(leaveBox.Micropolis.lifecycle());
  const engine = leaveBox.MicropolisEngine;
  const simulation = new engine.Simulation(engine.MapGenerator(120, 100), engine.Simulation.LEVEL_EASY, engine.Simulation.SPEED_PAUSED);
  const state = leaveBox.__micropolisLeaveState;
  state.sim = simulation;
  hosts.length = 0;
  leaveBox.__setMicropolisStatus("micropolis_status_ready");
  test.assert(hosts.at(-1) === "ready", "once the city is on screen the page reports host ready");
  state.sim = null;
  leaveBox.__setMicropolisStatus("micropolis_status_ready");
  test.assert(hosts.at(-1) === "loading", "without a city the page still reports loading");
  state.sim = simulation;
  state.cityId = "city-leave";
  state.cityName = "Quietwater";
  state.dirty = true;
  test.assert(typeof handlers["lifecycle.suspend"] === "function", "the runtime registered lifecycle.suspend");
  const closeFailed = await handlers["lifecycle.suspend"]({ cause: "close" });
  test.assert(closeFailed?.keepOpen === true, "close + failed leave-save answers keepOpen");
  state.dirty = true;
  const awayFailed = await handlers["lifecycle.suspend"]({ cause: "away" });
  test.assert(!awayFailed?.keepOpen, "away + failed leave-save does not answer keepOpen");
  state.dirty = false;
  const closeClean = await handlers["lifecycle.suspend"]({ cause: "close" });
  test.assert(!closeClean?.keepOpen, "close with nothing to flush does not answer keepOpen");
}

test.finish();
