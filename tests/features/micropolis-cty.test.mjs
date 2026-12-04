// The classic city file (.cty) codec — one clean-room implementation shared
// by both desk toys. A synthetic city must survive a round trip byte for
// byte, the decoded file must load in the real engine and run, the loss
// codes must be honest and bilingual, and both games must carry the same
// codec: the Micropolis tree has its own copy (ruling G3) and the desk keeps
// one for Bonsai City. No city file of any origin is committed; every fixture
// is built here at run time. Bonsai City's copy is read from its pinned build
// (a Vite bundle since 1.1.0): the codec is loaded from the chunk the city
// page preloads and run beside this tree's.
import vm from "node:vm";
import { installTrBridge } from "../helpers/i18n-bridge.mjs";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import { createFeatureTest, desktopRoot, read } from "../helpers/feature-test-harness.mjs";

const test = createFeatureTest("micropolis-cty");

const TREE = "apps/desktop/apps/micropolis";
const source = read(`${TREE}/micropolis-cty-codec.js`);
const deskSource = read("app/features/micropolis-cty-codec.js");
const shellSource = read(`${TREE}/micropolis.js`);
const runtimeSource = read(`${TREE}/shared/runtime.js`);
const pageHtml = read(`${TREE}/index.html`);
const appManifest = JSON.parse(read(`${TREE}/app.manifest.json`));
const config = read("app/core/config.js");
const manifest = read("tooling/runtime-manifest.mjs");
const en = read(`${TREE}/strings-en.js`);
const zh = read(`${TREE}/strings-zh.js`);

test.assertIncludes(source, "window.MicropolisCtyCodec", "the codec installs its global (the tree's page global; the desk copy keeps the desk name)");
test.assertIncludes(deskSource, "window.AISystem6MicropolisCtyCodec", "the desk copy Bonsai City loads installs the desk-named global");
test.assertIncludes(source, "clean-room", "the codec states its provenance boundary");
test.assertNotMatches(source, /Math\.random|Date\.now|performance\.now|fetch\(|https?:\/\//, "the codec is headless, deterministic and offline");
test.assertNotMatches(source, /MicropolisEngine|micropolis-engine/, "the codec never reaches into the GPL engine");
test.assertNotMatches(deskSource, /Math\.random|Date\.now|performance\.now|fetch\(|https?:\/\/|MicropolisEngine|micropolis-engine/, "the desk copy is just as headless, offline and engine-free");
// Ruling G3: each game carries its own copy under its own licence; the tree's
// has the GPL line, and otherwise the two differ only by the global's name.
test.assertIncludes(source, "// SPDX-License-Identifier: GPL-3.0-or-later", "the tree's copy is marked with the repository's licence");
const normalizeCodecSource = (text) => text
  .replace(/[^\S\n]+/g, " ")
  .replace(/ ([),:;])/g, "$1")
  .replace(/ ?\n/g, "\n")
  .replace(/\n+/g, "\n")
  .trim();
test.assert(
  normalizeCodecSource(
    source.replace(/^\/\/ SPDX-License-Identifier: GPL-3\.0-or-later\n/, "").replace(/window\.MicropolisCtyCodec/g, "window.AISystem6MicropolisCtyCodec"),
  ) === normalizeCodecSource(deskSource),
  "the tree's codec and the desk's codec are the same source apart from the licence line, TypeScript annotations, and the global's and flag's names",
);

const context = vm.createContext({ window: {}, TextEncoder })
installTrBridge(context);;
vm.runInContext(source, context);
const cty = context.window.MicropolisCtyCodec;
const deskContext = vm.createContext({ window: {}, TextEncoder })
installTrBridge(deskContext);;
vm.runInContext(deskSource, deskContext);
const deskCty = deskContext.window.AISystem6MicropolisCtyCodec;
test.assert(
  deskCty.FILE_SIZE === cty.FILE_SIZE && deskCty.MAP_OFFSET === cty.MAP_OFFSET
    && deskCty.DECODE_LOSSES.join() === cty.DECODE_LOSSES.join() && deskCty.ENCODE_LOSSES.length === cty.ENCODE_LOSSES.length,
  "both copies describe the same layout and the same loss codes",
);
test.assert(cty.FILE_SIZE === 27120, "a classic city file is 27,120 bytes");
test.assert(cty.MAP_OFFSET === 3120, "the tile map starts after six history tables and the misc table");
test.assert(cty.ENCODE_LOSSES.length === 0 && cty.DECODE_LOSSES.length === 2, "encoding keeps every engine key the layout carries; decoding names the two recomputes");

// --- a real engine save, encoded and decoded ---------------------------------
const engineContext = { window: {}, console: { ...console, warn() {} } };
engineContext.window.window = engineContext.window;
vm.createContext(engineContext)
installTrBridge(engineContext);;
vm.runInContext("let seed = 7 >>> 0; Math.random = function () { seed = (seed + 0x6d2b79f5) >>> 0; let t = seed; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };", engineContext);
vm.runInContext(`${read(`${TREE}/engine/micropolis-engine.js`)}\nwindow.MicropolisEngine = MicropolisEngine;`, engineContext);
const engine = engineContext.window.MicropolisEngine;
const map = engine.MapGenerator(120, 100);
const sim = new engine.Simulation(map, engine.Simulation.LEVEL_MED, engine.Simulation.SPEED_PAUSED);
const tools = engine.createTools(map);
sim.budget.totalFunds = 123456;
sim.budget.cityTax = 11;
sim.budget.roadPercent = 0.75;
for (let x = 10; x < 30; x += 1) { const tool = tools.road; tool.doTool(x, 50, sim.blockMaps); tool.modifyIfEnoughFunding(sim.budget); }
sim.setSpeed(engine.Simulation.SPEED_FAST);
for (let i = 0; i < 400; i += 1) { sim._lastTickTime = new Date(0); sim.simTick(); }
const save = {};
sim.save(save);
save.map = save.map.map((tile) => tile.value);

const bytes = cty.encodeCty(save);
test.assert(ArrayBuffer.isView(bytes) && bytes.length === cty.FILE_SIZE, "encoding a 120x100 save gives a file of the classic size");
test.assert(cty.looksLikeCty(bytes), "the file is recognised by size");
// Big-endian, column by column: tile (x, y) sits at MAP_OFFSET + (x*100 + y)*2.
const at = (x, y) => (bytes[cty.MAP_OFFSET + (x * 100 + y) * 2] << 8) | bytes[cty.MAP_OFFSET + (x * 100 + y) * 2 + 1];
test.assert(at(15, 50) === (save.map[50 * 120 + 15] & 0xffff), "a tile is stored big-endian in column order");
const misc = 6 * 240;
const readLong = (index) => ((bytes[(misc + index) * 2] << 24) | (bytes[(misc + index) * 2 + 1] << 16) | (bytes[(misc + index) * 2 + 2] << 8) | bytes[(misc + index) * 2 + 3]) | 0;
test.assert(readLong(cty.MISC_INDEX.totalFunds) === save.totalFunds, "funds are stored as a long in the misc table");
test.assert(readLong(cty.MISC_INDEX.cityTime) === save._cityTime, "the clock is stored as a long in the misc table");
test.assert(cty.MISC_INDEX.gameLevel === 15 && ((bytes[(misc + 15) * 2] << 8) | bytes[(misc + 15) * 2 + 1]) === save._gameLevel, "the difficulty survives at its misc slot");

const decoded = cty.decodeCty(bytes);
const round = decoded.saveData;
test.assert(round.map.length === 12000 && round.map.every((value, i) => value === (save.map[i] & 0xffff)), "every tile survives the round trip with its flag bits");
test.assert(round.totalFunds === save.totalFunds && round.cityTax === save.cityTax && round._cityTime === save._cityTime, "funds, tax and clock survive");
test.assert(round._gameLevel === save._gameLevel && round._speed === save._speed, "level and speed survive");
test.assert(Math.abs(round.roadPercent - save.roadPercent) < 1 / 65536, "a funding dial survives as 16.16 fixed point");
test.assert(round.cityClass === save.cityClass && round.cityScore === save.cityScore, "class and score survive");
test.assert(round.resHist10.length === 120 && round.resHist120.length === 120 && round.resHist10.every((v, i) => v === (save.resHist10[i] | 0)), "the ten-year history survives");
test.assert(round.moneyHist120.every((v, i) => v === Math.max(-32768, Math.min(32767, Math.round(save.moneyHist120[i])))), "the long history survives, clamped to sixteen bits");
test.assert(decoded.warnings.join() === cty.DECODE_LOSSES.join(), "decoding names exactly the two recomputed facts");
test.assert(Buffer.compare(Buffer.from(cty.encodeCty(round)), Buffer.from(bytes)) === 0, "encode(decode(bytes)) is byte-identical");
test.assert(Buffer.compare(Buffer.from(deskCty.encodeCty(save)), Buffer.from(bytes)) === 0, "the desk copy encodes the same save to the same bytes");
test.assert(JSON.stringify(deskCty.decodeCty(bytes).saveData) === JSON.stringify(round), "the desk copy decodes the same file to the same save");

// The decoded save loads in the real engine and runs.
{
  const loaded = { ...round, map: round.map.map((value) => ({ value })) };
  const map2 = new engine.GameMap(loaded.width, loaded.height);
  let threw = null; let sim2 = null;
  try { sim2 = new engine.Simulation(map2, loaded._gameLevel, engine.Simulation.SPEED_FAST, loaded); } catch (error) { threw = error; }
  test.assert(!threw, `a decoded file loads in the real engine${threw ? ` (${threw.message})` : ""}`);
  if (sim2) {
    for (let i = 0; i < 60; i += 1) { sim2._lastTickTime = new Date(0); sim2.simTick(); }
    const after = {}; sim2.save(after);
    test.assert(after._cityTime > round._cityTime, "the engine runs on the decoded city");
  }
}

// --- rejection --------------------------------------------------------------
{
  let rejected = false;
  try { cty.decodeCty(new Uint8Array(100)); } catch (error) { rejected = String(error.message).includes("file-size"); }
  test.assert(rejected, "a file of the wrong size is rejected with a structured error");
  let rejectedMap = false;
  try { cty.encodeCty({ width: 64, height: 64, map: new Array(4096).fill(0) }); } catch (error) { rejectedMap = String(error.message).includes("map-size"); }
  test.assert(rejectedMap, "only the classic 120x100 map encodes");
}

// --- wiring: the tree's page loads the codec; the desk keeps one for Bonsai City ----
const menuActions = [];
(function collect(items) { for (const item of items) { if (item.action) menuActions.push(item); if (item.items) collect(item.items); } })(appManifest.windows[0].menus.flatMap((menu) => menu.items));
test.assertIncludes(pageHtml, '<script src="micropolis-cty-codec.js"></script>', "the page loads the codec its own tree carries");
test.assertMatches(pageHtml, /micropolis-cty-codec\.js[\s\S]*micropolis\.js/, "the codec loads before the game that calls it");
test.assertIncludes(manifest, '"app/features/micropolis-cty-codec.js"', "the desk copy is still a lazy runtime file (Bonsai City loads it)");
test.assertNotMatches(config, /ensureMicropolisModule|AISystem6MicropolisLoaded/, "the desk has no Micropolis loader any more: the extracted-app host opens the frame");
// Bonsai City runs in its own frame now and carries its own copy of the codec,
// bundled into one of the chunks its city page preloads. Loaded from there, it
// must be this tree's codec: the same layout and loss codes, the same bytes
// for the engine's save, the same city back from those bytes.
const bonsaiCityPage = read("apps/desktop/apps/bonsai-city/city/index.html");
const preloaded = [...bonsaiCityPage.matchAll(/<link rel="modulepreload"[^>]*href="\.\.\/(assets\/[^"]+\.js)"/g)].map((match) => match[1]);
// A chunk's top level touches the page (modulepreload polyfill, the runtime's
// globals); an inert document lets it load headless.
const inert = new Proxy(function inertPage() {}, {
  get: (target, property) => (property === Symbol.iterator ? function* none() {} : property === "then" || property === Symbol.toPrimitive ? undefined : inert),
  apply: () => inert,
  construct: () => inert,
});
const pageGlobals = { document: globalThis.document, window: globalThis.window, MutationObserver: globalThis.MutationObserver };
Object.assign(globalThis, { document: inert, window: globalThis, MutationObserver: class { observe() {} } });
let bonsaiCodec = null;
for (const chunk of preloaded) {
  const exports = await import(pathToFileURL(join(desktopRoot, "apps/bonsai-city", chunk)).href);
  bonsaiCodec ||= Object.values(exports).find((value) => value && typeof value.decodeCty === "function" && typeof value.encodeCty === "function") || null;
}
Object.assign(globalThis, pageGlobals);
test.assert(Boolean(bonsaiCodec), `Bonsai City's city page preloads a chunk that carries the codec (${preloaded.length} chunks)`);
test.assert(
  bonsaiCodec?.FILE_SIZE === cty.FILE_SIZE && bonsaiCodec?.MAP_OFFSET === cty.MAP_OFFSET
    && bonsaiCodec?.DECODE_LOSSES.join() === cty.DECODE_LOSSES.join() && bonsaiCodec?.ENCODE_LOSSES.length === cty.ENCODE_LOSSES.length,
  "Bonsai City's codec describes this tree's layout and loss codes",
);
{
  const bonsaiBytes = bonsaiCodec ? bonsaiCodec.encodeCty(save) : new Uint8Array(0);
  test.assert(bonsaiBytes.length === bytes.length && bonsaiBytes.every((value, index) => value === bytes[index]), "Bonsai City's codec writes the engine's save to the same bytes as this tree's");
  let bonsaiRead = null;
  try { bonsaiRead = JSON.stringify(bonsaiCodec?.decodeCty(bytes)); } catch (error) { bonsaiRead = `threw ${error.message}`; }
  test.assert(bonsaiRead === JSON.stringify(cty.decodeCty(bytes)), "Bonsai City's codec reads those bytes back to the same city");
}
test.assertIncludes(runtimeSource, 'input.accept = ".cty"', "import uses one file input (the runtime's picker) behind the menu command");
test.assertIncludes(shellSource, "pickCityFile", "the import command asks the runtime for the file");
test.assertIncludes(shellSource, 'accept=".cty"', "the page keeps its own .cty file input for the standalone page");
test.assert(menuActions.some((item) => item.action === "micropolis-import-cty" && item.conditionId === "micropolis-import-cty" && item.labelKey === "micropolis_import_cty"), "Import .cty lives in the File menu (the manifest declares it with its conditionId)");
test.assert(menuActions.some((item) => item.action === "micropolis-export-cty" && item.conditionId === "micropolis-export-cty" && item.labelKey === "micropolis_export_cty"), "Export .cty lives in the File menu (the manifest declares it with its conditionId)");
test.assert(appManifest.windows[0].menus.find((menu) => menu.id === "file").items.some((item) => item.action === "micropolis-import-cty") && appManifest.windows[0].menus.find((menu) => menu.id === "file").items.some((item) => item.action === "micropolis-export-cty"), "both .cty commands are items of the File menu");
test.assertIncludes(shellSource, "openRecordInBonsai", "the Bonsai hand-off hook exists");
test.assertIncludes(shellSource, "MicropolisRuntime.openInBonsai", "Open in Bonsai City asks the runtime to hand the city to the desk");
test.assertIncludes(runtimeSource, 'intent: "open"', "the runtime dispatches intent.open for the Bonsai hand-off");
test.assertIncludes(runtimeSource, 'appId: "bonsaiCity"', "the hand-off names bonsaiCity");
test.assertIncludes(runtimeSource, 'kind: "micropolis-city"', "the hand-off item is a micropolis-city");
test.assertIncludes(appManifest.windows[0].capabilities, "intents", "Micropolis declares the intents capability for the hand-off");
test.assertIncludes(en, "micropolis_status_opened_in_bonsai:", "English copy exists for a successful Open in Bonsai City");
test.assertIncludes(zh, "micropolis_status_opened_in_bonsai:", "Chinese copy exists for a successful Open in Bonsai City");
test.assertIncludes(en, "micropolis_status_bonsai_failed:", "English copy exists when Open in Bonsai City fails");
test.assertIncludes(zh, "micropolis_status_bonsai_failed:", "Chinese copy exists when Open in Bonsai City fails");
test.assertIncludes(shellSource, "decodeCty(bytes)", "the Micropolis import calls the shared codec");
// Bonsai City's city-save-import contract mirrors this shell's save shape in its
// fixture and reaches the saves only through the host's city exchange.
test.assertIncludes(shellSource, "function serializeMicropolisCity()", "the extracted Micropolis shell still owns the save serialization Bonsai's fixture mirrors");
test.assertIncludes(shellSource, '"cities:index"', "Micropolis keeps its saved cities as group state, a list under cities:index");
test.assertIncludes(shellSource, "encodeCty(saveData)", "the Micropolis export calls the shared codec");

// --- copy: every loss code and every shell key exists in both languages ------
for (const code of cty.DECODE_LOSSES) {
  test.assertIncludes(en, `micropolis_cty_loss_${code.replace(/-/g, "_")}:`, `English loss copy for ${code}`);
  test.assertIncludes(zh, `micropolis_cty_loss_${code.replace(/-/g, "_")}:`, `Chinese loss copy for ${code}`);
}
for (const key of ["micropolis_import_cty", "micropolis_export_cty", "micropolis_cty_report_head", "micropolis_cty_imported", "micropolis_cty_exported", "micropolis_status_cty_failed"]) {
  test.assertIncludes(en, `${key}:`, `English copy exists for ${key}`);
  test.assertIncludes(zh, `${key}:`, `Chinese copy exists for ${key}`);
}
test.assertNotMatches(source, /fileio|external\/micropolisjs|\.cpp|\.c\b/i, "the codec reads no upstream source file");

test.finish();
