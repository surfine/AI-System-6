// ClioPaint — the first Claris piece, a 1-bit painting surface in the
// MacPaint lineage, plus 草图变大纲 (sketch to outline).
//
// This contract holds four things: the module is lazy and actually
// reachable (not just listed), the window is declared through the registry
// rather than improvised, drawing state round-trips through the EXISTING
// imageAttachments store (no new persistence boundary), and sketch-to-outline
// routes its answer through the Outline's own guardrail and validated funnel
// rather than inventing a second one, with an AI run receipt recorded either
// way. See internal/evidence/drafts/sketch-to-outline/index.html for the
// prior design draft whose reading-mechanics evidence this reuses.

import { installTrBridge } from "../helpers/i18n-bridge.mjs";
import { bootClioPaintDesk } from "../helpers/clio-paint-desk.mjs";
import vm from "node:vm";

import { admissionRows, createFeatureTest, read, windowRegistryRecords } from "../helpers/feature-test-harness.mjs";
import { lazyRuntimePaths } from "../../tooling/runtime-manifest.mjs";
import { lazyStyleBundles } from "../../tooling/style-manifest.mjs";
import { windowInterfaceRegistry } from "../../tooling/interface-guidelines-contract.mjs";
import { windowEntryScript } from "../helpers/desk-source.mjs";

const test = createFeatureTest("clio-paint");

// The window and its document model are TypeScript now; the lazy module installs
// it. The pure model runs below in a headless world, and the window runs on the
// booted desk at the end of this file.

// The pure model, executed: the shipped loader line in a headless world with no
// window shell (the install's shell step stands down and the render loop is
// never scheduled). This is the same module the page runs, not a re-typed copy.
const moduleContext = vm.createContext({
  console,
  setTimeout,
  clearTimeout,
  setInterval,
  clearInterval,
  queueMicrotask,
  TextDecoder,
  AbortController,
  requestAnimationFrame: () => 1,
  location: { hash: "", pathname: "/", search: "" },
  AISystem6InstanceResources: { create: () => ({ disposed: false }) },
  AISystem6ApplicationShell: { createWindow: () => ({}) },
  document: {
    querySelector: () => null,
    createElement: () => ({ style: { setProperty() {} }, getContext: () => null, append() {}, addEventListener() {}, setAttribute() {} }),
    addEventListener() {},
    body: { classList: { contains: () => false } },
  },
  t: (key) => key,
  currentLanguage: "en",
  setStatus: () => {},
  registerEditHistory: () => {},
})
installTrBridge(moduleContext);;
moduleContext.window = moduleContext;
for (const file of ["app/windows/apps/clio-paint.js", "app/core/edit-history.js", "app/features/clio-paint.js"]) {
  vm.runInContext(file.startsWith("app/windows/") ? await windowEntryScript(file) : read(file), moduleContext, { filename: file });
}
const config = read("app/core/config.js");
const html = read("index.html");
const windowManager = read("app/core/window-manager.js");
const icons = read("app/core/system-icons.js");
const en = read("app/data/translations-en.js");
const zh = read("app/data/translations-zh.js");

// ---- Lazy, and actually reachable -------------------------------------------
test.assert(lazyRuntimePaths.includes("app/features/clio-paint.js"), "the module is a lazy runtime file, not a boot cost");
test.assertIncludes(
  config,
  'createLazyModuleLoader("AISystem6ClioPaintLoaded", ["app/windows/apps/clio-paint.js", "app/core/application-shell.js", "app/core/edit-history.js", "app/core/edit-snap.js", "app/core/edit-layers.js", "app/core/edit-assets.js", "app/core/edit-embeds.js", "app/features/clio-paint.js"], false, ["styles.clio-paint.css", "styles.edit-kernel.css"])',
  "one loader names the shell, the module, and its stylesheet together"
);
test.assertIncludes(read("app/core/app-admissions.js"), '"open-clio-paint"', "the opener is admitted with its loader, so the first click loads the module");

const clioPaintStyleBundle = lazyStyleBundles.find((bundle) => bundle.id === "clio-paint");
test.assert(!!clioPaintStyleBundle, "a lazy style bundle is declared for ClioPaint");
test.assert(clioPaintStyleBundle?.output === "styles.clio-paint.css", "its output name matches what the loader requests");

// ---- The window is declared, not improvised ---------------------------------
const record = windowRegistryRecords().clioPaint;
test.assert(!!record, "clioPaint has a window-registry record");
test.assert(record.app === "clioPaint", "and it declares its own application id");
test.assert(record.builtByModule === true, "the markup is built by the module, not shipped in index.html on every boot");
test.assert(!!record.lazy, "the registry knows the window arrives lazily");
test.assertNotIncludes(html, 'data-window="clioPaint"', "the window is not duplicated as static markup in index.html");

test.assertIncludes(read("app/core/app-admissions.js"), 'multiFinder: "ClioPaint"', "MultiFinder can name the running application from the admission table");
test.assert(
  admissionRows().clioPaint?.phone === 1,
  "the phone shell covers ClioPaint like its sibling creative labs (its admission row)"
);
test.assertIncludes(html, 'data-action="open-clio-paint"', "Applications lists the opener beside the other Clio- applications");
test.assertIncludes(icons, "clioPaint: `", "a system icon is registered for ClioPaint");
test.assert(windowInterfaceRegistry.clioPaint?.role === "creative-lab", "the interface guidelines register ClioPaint as a creative lab");

// ---- The naming law: ClioPaint is untranslated in both languages -----------
test.assertMatches(en, /clio_paint_label: "ClioPaint"/, "the English label is exactly ClioPaint");
test.assertMatches(zh, /clio_paint_label: "ClioPaint/, "the Chinese label keeps ClioPaint untranslated, like its Clio- siblings");

// ---- Storage: the EXISTING imageAttachments store, no new boundary ---------

// ---- Sketch to Outline: the SAME funnel, the SAME guardrail, a receipt -----

// ---- The four loss-stop rules from the evidence draft ----------------------
// (1) the sketch never writes back to itself -- the result panel is a
// one-shot read, dismissible, never bound back to the canvas.
// (2) an always-visible "could not read" acknowledgment, never silently
// dropped -- rendered every time, even when nothing was unreadable.
// (3) the model is told not to invent more chapters than it can see boxes for.
// (4) nothing here reaches into the writing route on its own -- applying is
// one explicit writer click (clio-paint-result-apply), never automatic. The
// apply funnel is called from exactly one place: the dedicated apply command,
// not from the read itself.
// ---- Pure logic, executed: the unread-note split and its empty check -------
const splitClioPaintUnreadNote = moduleContext.splitClioPaintUnreadNote;
const clioPaintUnreadIsEmpty = moduleContext.clioPaintUnreadIsEmpty;

const withUnread = splitClioPaintUnreadNote("## Setup\n## Payoff\nCould not read: the bottom-left corner");
test.assert(withUnread.markdown === "## Setup\n## Payoff", "the unread line is stripped from the outline markdown");
test.assert(withUnread.unread === "the bottom-left corner", "and captured on its own");
test.assert(!clioPaintUnreadIsEmpty(withUnread.unread), "a real note is not treated as empty");

const withoutUnread = splitClioPaintUnreadNote("## Setup\n## Payoff\nCould not read: none");
test.assert(withoutUnread.markdown === "## Setup\n## Payoff", "a 'none' unread line still comes off the outline");
test.assert(clioPaintUnreadIsEmpty(withoutUnread.unread), "'none' reads as nothing unreadable");
test.assert(clioPaintUnreadIsEmpty(""), "a missing note also reads as nothing unreadable");

const zhUnread = splitClioPaintUnreadNote("## 开场\n## 收尾\n读不出：涂改的那一块");
test.assert(zhUnread.markdown === "## 开场\n## 收尾", "the Chinese unread line is stripped the same way");
test.assert(zhUnread.unread === "涂改的那一块", "and captured the same way");
test.assert(clioPaintUnreadIsEmpty(splitClioPaintUnreadNote("## 开场\n读不出：无").unread), "'无' reads as nothing unreadable");

// ---- New, asked of a picture that is already new ---------------------------
// The window says "New picture." from the moment it opens, so New on an
// untouched canvas repainted nothing and repeated a sentence already on
// screen: to a person that is the same event as a command that is broken.
test.assert(
  en.includes("clio_paint_status_already_new:") && zh.includes("clio_paint_status_already_new:"),
  "clio_paint_status_already_new exists in both languages"
);

// ---- Bits, tiles, layers and masks, executed -------------------------------
//
// The picture is a stack of 1-bit layers, and history keeps 64x64 tiles
// instead of whole pictures. All of that arithmetic is pure, so it runs here
// against real buffers: everything between the "Pure" and "end of pure"
// markers needs no canvas, no window and no state.
const pureContext = moduleContext;
const pure = (name) => moduleContext[name];
const packImageData = pure("clioPaintPackImageData");
const applyPackedBits = pure("clioPaintApplyPackedBits");
const bitsEqual = pure("clioPaintBitsEqual");

function fakeImageData(width, height) {
  const image = { width, height, data: new Uint8ClampedArray(width * height * 4).fill(255) };
  return image;
}
function setPixel(image, x, y, channels) {
  const [r, g, b, a = 255] = channels;
  const i = (y * image.width + x) * 4;
  image.data[i] = r;
  image.data[i + 1] = g;
  image.data[i + 2] = b;
  image.data[i + 3] = a;
}

// The number the module's own rationale is built on: 480x300 is eight pixels
// to the byte, so a layer is 18 KB and not 576 KB.
test.assert(
  packImageData(fakeImageData(480, 300)).length === 18_000,
  "a layer of the real 480x300 document packs to 18 KB"
);

// A round trip has to make the same decisions packing made: black stays
// black, white stays white, and an antialiased or transparent pixel — which a
// 1-bit picture cannot hold — comes back white rather than becoming an edge.
const pictured = fakeImageData(5, 3);
setPixel(pictured, 0, 0, [0, 0, 0]);
setPixel(pictured, 4, 2, [40, 40, 40]);
setPixel(pictured, 1, 1, [200, 200, 200]);
setPixel(pictured, 2, 1, [0, 0, 0, 0]);
const pictureBits = packImageData(pictured);
const restored = applyPackedBits(fakeImageData(5, 3), pictureBits);
const pixel = (image, x, y) => [...image.data.slice((y * image.width + x) * 4, (y * image.width + x) * 4 + 4)];
test.assert(pictureBits.length === 2, "a 5x3 picture packs into two bytes, not fifteen pixels");
test.assert(pixel(restored, 0, 0).join() === "0,0,0,255", "a black pixel comes back black and opaque");
test.assert(pixel(restored, 4, 2).join() === "0,0,0,255", "a dark pixel comes back black");
test.assert(pixel(restored, 1, 1).join() === "255,255,255,255", "an antialiased edge comes back white, not gray");
test.assert(pixel(restored, 2, 1).join() === "255,255,255,255", "a transparent pixel comes back white, not black");
test.assert(pixel(restored, 3, 0).join() === "255,255,255,255", "everything untouched stays white");
test.assert(
  packImageData(restored).join() === pictureBits.join(),
  "packing a restored layer gives the same layer back, so undo cannot drift"
);
test.assert(bitsEqual(pictureBits, pictureBits.slice()) && !bitsEqual(pictureBits, new Uint8Array(pictureBits.length)), "layer comparison answers both ways");

// Tiles. A page 200x130 is a 4x3 grid of 64-pixel tiles with ragged edges.
vm.runInContext(`
  var W = 200, H = 130;
  var blank = () => ({ width: W, height: H, bits: new Uint8Array(Math.ceil(W * H / 8)) });
  var put = (doc, x, y, v = 1) => { const p = y * W + x; if (v) doc.bits[p >> 3] |= 128 >> (p & 7); else doc.bits[p >> 3] &= ~(128 >> (p & 7)); };
  var get = (doc, x, y) => { const p = y * W + x; return (doc.bits[p >> 3] >> (7 - (p & 7))) & 1; };
`, pureContext);
const run = (code) => vm.runInContext(code, pureContext);

test.assert(
  run(`(() => { const d = blank(); return clioPaintExtractTile(d, 1, 1) === null && clioPaintTilesOfDoc(d).size === 0; })()`),
  "an empty page has no tiles at all, so a blank layer costs nothing to keep"
);
test.assert(
  run(`(() => {
    const d = blank(); put(d, 70, 66); put(d, 199, 129); put(d, 0, 0);
    const keys = [...clioPaintTilesOfDoc(d).keys()].sort().join("|");
    return keys === "0,0|1,1|3,2";
  })()`),
  "ink lands in the tile that holds it, including the ragged last column and row"
);
test.assert(
  run(`(() => {
    const d = blank();
    for (let i = 0; i < 300; i += 1) put(d, (i * 37) % W, (i * 53) % H);
    const copy = blank();
    clioPaintTilesOfDoc(d).forEach((tile, key) => { const { tx, ty } = clioPaintTileCoords(key); clioPaintWriteTile(copy, tx, ty, tile); });
    return clioPaintBitsEqual(d.bits, copy.bits);
  })()`),
  "writing every tile back reproduces the bitmap bit for bit"
);
test.assert(
  run(`(() => {
    const d = blank(); put(d, 10, 10); put(d, 150, 100);
    const tile = clioPaintExtractTile(d, 0, 0);
    clioPaintWriteTile(d, 0, 0, null);
    return get(d, 10, 10) === 0 && get(d, 150, 100) === 1 && tile.length === 512;
  })()`),
  "writing an empty tile clears only that tile, and a tile is 512 bytes (64 rows of 8)"
);

// Changed-tile detection.
const changed = run(`(() => {
  const before = blank();
  const after = blank(); after.bits.set(before.bits); put(after, 130, 2);
  const one = [...clioPaintChangedTileKeys(before.bits, after.bits, W, H)];
  const two = blank(); put(two, 5, 5); put(two, 190, 125);
  const many = [...clioPaintChangedTileKeys(before.bits, two.bits, W, H)].sort();
  return { one, many, none: clioPaintChangedTileKeys(before.bits, before.bits, W, H).size };
})()`);
test.assert(changed.one.length === 1 && changed.one[0] === "2,0", "a one-pixel change names exactly one tile");
test.assert(changed.many.join("|") === "0,0|2,1", "two distant changes name their two tiles, and only those");
test.assert(changed.none === 0, "identical bitmaps differ in no tile");

// Snapshots share what they did not change, and cost what they did.
const costs = run(`(() => {
  const d = blank();
  for (let y = 0; y < 128; y += 7) for (let x = 0; x < 128; x += 5) put(d, x, y);
  const layer = { id: "a", name: "A", kind: "ink", visible: true, locked: false, doc: d };
  const s0 = clioPaintSnapshotOfLayers([layer], W, H);
  // a one-pixel stroke inside a tile that already has ink
  const pending = d.bits.slice();
  put(d, 3, 3);
  const keys = clioPaintChangedTileKeys(pending, d.bits, W, H);
  const s1 = clioPaintSnapshotReplaceLayer(s0, "a", { tiles: clioPaintDeriveTiles(s0.layers[0].tiles, d, keys) });
  clioPaintLinkSnapshots(s0, s1);
  const untouched = [...s0.layers[0].tiles.keys()].filter((key) => s0.layers[0].tiles.get(key) === s1.layers[0].tiles.get(key)).length;
  return {
    tilesBefore: s0.layers[0].tiles.size,
    keys: keys.size,
    shared: untouched,
    older: clioPaintSnapshotWeight(s0, "older"),
    newer: clioPaintSnapshotWeight(s1, "newer"),
    whole: clioPaintSnapshotCost(s0, null),
    equal: clioPaintSnapshotsEqual(s0, s1),
    self: clioPaintSnapshotsEqual(s1, s1),
  };
})()`);
test.assert(costs.keys === 1 && costs.tilesBefore === 4, "the stroke touches one tile of the four that hold ink");
test.assert(costs.shared === costs.tilesBefore - 1, "the next snapshot shares the other tiles by identity instead of copying them");
test.assert(
  costs.older === 96 + (512 + 32) + 32 && costs.newer === costs.older,
  "a one-pixel stroke on a large page costs one tile (plus the note of its replacement), either way you look at it"
);
test.assert(costs.whole > costs.older * 3, "against a full-picture copy, which costs every tile");
test.assert(!costs.equal && costs.self, "snapshots compare by their tiles");

// The history around it: restoring exact bits, and eviction by bytes.
const historyRun = run(`(() => {
  const d = blank();
  const layer = { id: "a", name: "A", kind: "ink", visible: true, locked: false, doc: d };
  let state = { snapshot: clioPaintSnapshotOfLayers([layer], W, H), layers: [layer] };
  let mode = "older";
  const history = AISystem6EditHistory.createEditHistory({
    read: () => state.snapshot,
    write: (snapshot) => { state.layers = clioPaintLayersFromSnapshot(state.layers, state.snapshot, snapshot); state.snapshot = snapshot; },
    equals: (a, b) => a === b,
    limit: 100,
    weigh: (snapshot) => clioPaintSnapshotWeight(snapshot, mode),
    budget: 3000,
  });
  const stroke = (x, y) => {
    const live = state.layers[0].doc;
    const pending = live.bits.slice();
    put(live, x, y);
    const keys = clioPaintChangedTileKeys(pending, live.bits, W, H);
    history.change("stroke", () => {
      const prev = state.snapshot;
      const next = clioPaintSnapshotReplaceLayer(prev, "a", { tiles: clioPaintDeriveTiles(prev.layers[0].tiles, live, keys) });
      clioPaintLinkSnapshots(prev, next);
      state.snapshot = next;
    });
  };
  const travel = (dir) => { mode = dir === "undo" ? "newer" : "older"; try { return history[dir](); } finally { mode = "older"; } };
  const bitsNow = () => [...state.layers[0].doc.bits].join();
  const out = {};
  const empty = bitsNow();
  stroke(3, 3); const one = bitsNow();
  stroke(70, 3); stroke(3, 70); const three = bitsNow();
  out.depth = history.size().undo;
  travel("undo"); travel("undo"); travel("undo");
  out.backToEmpty = bitsNow() === empty && !history.canUndo();
  travel("redo"); out.afterRedo = bitsNow() === one;
  travel("redo"); travel("redo"); out.redoneAll = bitsNow() === three;
  // keep going until the budget bites
  for (let i = 0; i < 40; i += 1) stroke((i * 11) % 190, (i * 17) % 125);
  const size = history.size();
  out.bytes = size.weight;
  out.steps = size.undo;
  out.canUndoAfterEviction = history.canUndo();
  let undone = 0;
  while (history.canUndo()) { travel("undo"); undone += 1; }
  out.undone = undone;
  out.sameDoc = state.layers[0].doc === d;
  return out;
})()`);
test.assert(historyRun.depth === 3, "three strokes are three steps");
test.assert(historyRun.backToEmpty, "undoing every stroke restores the exact empty bitmap");
test.assert(historyRun.afterRedo && historyRun.redoneAll, "redo restores the exact bits again");
test.assert(historyRun.bytes <= 3000 + 700, "past the budget the history holds about a budget of tiles, not forty-three steps' worth");
test.assert(historyRun.steps < 43 && historyRun.steps >= 1, "so the oldest steps were dropped to stay in it");
test.assert(historyRun.undone === historyRun.steps && historyRun.canUndoAfterEviction, "and every step that is left can still be undone");
test.assert(historyRun.sameDoc, "undo rewrites tiles in the layer's own bitmap rather than swapping it out");

// Layer operations are pure functions of a snapshot.
const layerOps = run(`(() => {
  const mk = (id, x, y) => { const d = blank(); put(d, x, y); return { id, name: id, kind: "ink", visible: true, locked: false, doc: d }; };
  const a = mk("a", 3, 3), b = mk("b", 70, 70), c = mk("c", 4, 3);
  const s = clioPaintSnapshotOfLayers([a, b, c], W, H);
  const dup = clioPaintSnapshotDuplicateLayer(s, "b", "b2", "b copy");
  const merged = clioPaintSnapshotMergeDown(s, "c");
  const moved = clioPaintSnapshotMoveLayer(s, "a", 2);
  const removed = clioPaintSnapshotRemoveLayer(s, "b");
  const lastOnly = clioPaintSnapshotRemoveLayer(clioPaintSnapshotOfLayers([a], W, H), "a");
  const tracing = clioPaintSnapshotReplaceLayer(s, "b", { kind: "tracing" });
  const mergeIntoTracing = clioPaintSnapshotMergeDown(tracing, "c");
  const mergeBottom = clioPaintSnapshotMergeDown(s, "a");
  const composite = clioPaintComposite([
    { kind: "ink", visible: true, bits: a.doc.bits },
    { kind: "tracing", visible: true, bits: b.doc.bits },
    { kind: "ink", visible: false, bits: c.doc.bits },
  ]);
  const bitAt = (bits, x, y) => (bits[(y * W + x) >> 3] >> (7 - ((y * W + x) & 7))) & 1;
  const mergedDoc = clioPaintLayersFromSnapshot([a, b, c], s, merged)[1].doc;
  return {
    dupOrder: dup.layers.map((l) => l.id).join(),
    dupShares: dup.layers[2].tiles === dup.layers[1].tiles,
    mergedOrder: merged.layers.map((l) => l.id).join(),
    mergedBoth: bitAt(mergedDoc.bits, 70, 70) === 1 && bitAt(mergedDoc.bits, 4, 3) === 1,
    movedOrder: moved.layers.map((l) => l.id).join(),
    removedOrder: removed.layers.map((l) => l.id).join(),
    lastOnly, mergeIntoTracing, mergeBottom,
    inkHasA: bitAt(composite.ink, 3, 3), inkHasHidden: bitAt(composite.ink, 4, 3), inkHasTracing: bitAt(composite.ink, 70, 70),
    traceHas: bitAt(composite.trace, 70, 70),
    boundsA: JSON.stringify(clioPaintInkBounds(a.doc)),
    boundsEmpty: clioPaintInkBounds(blank()),
    tracingKind: tracing.layers[1].kind,
  };
})()`);
test.assert(layerOps.dupOrder === "a,b,b2,c" && layerOps.dupShares, "a duplicate lands one above its original and shares the original's tiles");
test.assert(layerOps.mergedOrder === "a,b" && layerOps.mergedBoth, "merge down folds the upper layer's ink into the one below");
test.assert(layerOps.movedOrder === "b,c,a" && layerOps.removedOrder === "a,c", "layers restack and delete by id");
test.assert(layerOps.lastOnly === null, "the last layer cannot be deleted");
test.assert(layerOps.mergeIntoTracing === null && layerOps.mergeBottom === null, "nothing merges into a tracing layer or below the bottom");
test.assert(layerOps.inkHasA === 1 && layerOps.inkHasHidden === 0, "the picture is the shown ink layers: a hidden layer is not in it");
test.assert(layerOps.inkHasTracing === 0 && layerOps.traceHas === 1, "a tracing layer is never part of the picture, only of the guides");
test.assert(layerOps.boundsA === '{"x":3,"y":3,"w":1,"h":1}' && layerOps.boundsEmpty === null, "a layer's content box is the box around its ink, null when empty");
test.assert(layerOps.tracingKind === "tracing", "a layer can be turned into a tracing guide");

// Selection masks combine.
const masks = run(`(() => {
  const rect = clioPaintRectSelection;
  const count = (s) => (s ? s.cover.reduce((a, b) => a + b, 0) : 0);
  const a = rect(0, 0, 10, 10), b = rect(5, 5, 10, 10);
  const add = clioPaintCombineSelection(a, b, "add");
  const sub = clioPaintCombineSelection(a, b, "subtract");
  const both = clioPaintCombineSelection(a, b, "intersect");
  const none = clioPaintCombineSelection(rect(0, 0, 3, 3), rect(10, 10, 3, 3), "intersect");
  const swallowed = clioPaintCombineSelection(rect(2, 2, 3, 3), rect(0, 0, 10, 10), "subtract");
  const lasso = clioPaintLassoSelection([{ x: 0, y: 0 }, { x: 20, y: 0 }, { x: 20, y: 20 }, { x: 0, y: 20 }], 100, 100);
  const lassoOnRect = clioPaintCombineSelection(rect(0, 0, 40, 40), lasso, "subtract");
  const corner = (s, x, y) => s.cover[(y - s.y) * s.w + (x - s.x)];
  return {
    add: [count(add), add.x, add.y, add.w, add.h],
    sub: [count(sub), sub.x, sub.y, sub.w, sub.h, corner(sub, 7, 7), corner(sub, 2, 2)],
    both: [count(both), both.x, both.y, both.w, both.h],
    none, swallowed,
    mode: [clioPaintSelectionMode(false, false), clioPaintSelectionMode(true, false), clioPaintSelectionMode(false, true), clioPaintSelectionMode(true, true)],
    lasso: [count(lasso), lasso.opaque.every((v) => v === 0)],
    lassoHole: count(lassoOnRect),
    replace: clioPaintCombineSelection(a, b, "replace") === b,
    values: add.cover.every((v) => v === 0 || v === 1),
  };
})()`);
test.assert(masks.add.join() === [175, 0, 0, 15, 15].join(), "add is the union of two rectangles, cropped to what is covered");
test.assert(masks.sub.join() === [75, 0, 0, 10, 10, 0, 1].join(), "subtract takes the new region out of the old (the overlap is gone, the rest stays)");
test.assert(masks.both.join() === [25, 5, 5, 5, 5].join(), "intersect keeps only where both cover");
test.assert(masks.none === null && masks.swallowed === null, "a combination that leaves nothing leaves no selection");
test.assert(masks.mode.join() === "replace,add,subtract,intersect", "Shift adds, Option subtracts, both intersect");
test.assert(masks.lasso[0] > 300 && masks.lasso[1], "a lasso covers its polygon and carries only ink (no opaque white)");
test.assert(masks.lassoHole === 1600 - masks.lasso[0], "a lasso subtracted from a rectangle leaves the rectangle minus the polygon");
test.assert(masks.replace && masks.values, "replace swaps the region, and the mask holds only 0 and 1");

// ---- Shift: constrain proportions, executed --------------------------------
//
// What Shift means while a shape is drawn is a rule, not a rendering choice,
// so it is checked as a rule.
const constrainPoint = moduleContext.clioPaintConstrainPoint;

const horizontalish = constrainPoint({ x: 10, y: 10 }, { x: 60, y: 14 }, "line", true);
test.assert(horizontalish.y === 10, "a nearly horizontal line snaps flat");
test.assert(horizontalish.x === 60, "and keeps its length");
const diagonal = constrainPoint({ x: 0, y: 0 }, { x: 30, y: 32 }, "line", true);
test.assert(diagonal.x === diagonal.y, "a nearly diagonal line snaps to 45 degrees");
const square = constrainPoint({ x: 10, y: 10 }, { x: 50, y: -5 }, "rect", true);
test.assert(square.x === 50 && square.y === -30, "a rectangle becomes a square, on the side it was dragged to");
const circle = constrainPoint({ x: 20, y: 20 }, { x: 30, y: 45 }, "oval", true);
test.assert(circle.x - 20 === 25 && circle.y - 20 === 25, "an oval becomes a circle");
const freehand = constrainPoint({ x: 10, y: 10 }, { x: 50, y: -5 }, "rect", false);
test.assert(freehand.x === 50 && freehand.y === -5, "with Shift up the shape goes exactly where the pointer is");

// ---- The wiring: what the window claims, and what it leaves alone ----------
test.assert(
  en.includes("clio_paint_nothing_to_redo:") && zh.includes("clio_paint_nothing_to_redo:"),
  "a Redo with an empty stack has an answer in both languages"
);
// Undo and Redo arrive through the desk's Edit menu route, not through a key
// the window claims for itself: the capture-phase handler is gone, and the
// window's history is registered where runEditCommand looks for it.
test.assertIncludes(read("app/features/documents-chat.js"), "editHistoryFor()", "and runEditCommand asks that registry when no text field has the focus");
// A selection that can be moved, not only cleared.

// ---- The redesign's structure, executed ------------------------------------
//
// The 2026-09-24 redesign rests on claims about the palette that are rules, not
// rendering choices: thirty-eight patterns led by white and black here; twenty
// tools (the last ten hollow/filled pairs) and five line widths on the desk below.
const patterns = moduleContext.clioPaintPatternRows();
test.assert(patterns.length === 38, "the pattern palette has MacPaint's thirty-eight cells");
test.assert(patterns.every((rows) => rows.length === 8 && rows.every((byte) => Number.isInteger(byte) && byte >= 0 && byte <= 255)), "each pattern is eight rows of one byte");
test.assert(patterns[0].every((byte) => byte === 0) && patterns[1].every((byte) => byte === 255), "white and black lead the palette");
test.assert(new Set(patterns.map((rows) => rows.join())).size === 38, "no two cells hold the same pattern");

// ---- A saved picture opens at its own size ----------------------------------
//
// Found while designing the three papers: the loader drew every saved PNG into
// whatever size the canvas already had, so a 576x720 page would have come back
// squeezed into a 480x300 strip. The canvas takes the picture's size.
for (const paper of ["clio_paint_paper_banner", "clio_paint_paper_screen", "clio_paint_paper_page"]) {
  test.assert(en.includes(`${paper}:`) && zh.includes(`${paper}:`), `${paper} is named in both languages`);
}

// ---- The menu's check marks come from the module ----------------------------
test.assertIncludes(windowManager, "btn.dataset.clioPaintCheck", "updateMenuState asks one question for every ClioPaint check mark");
test.assertIncludes(windowManager, "window.AISystem6ClioPaint?.menuChecked?.(btn.dataset.clioPaintCheck)", "and the module answers it, so an unloaded module marks nothing");

// The JS Paint borrowings are recorded where the mechanism is, so the next
// reader knows why the shape is what it is.

// ---- The window, run on the booted desk -------------------------------------
// Everything below opens the shipped window on the real desk, draws with
// pointer events, presses keys, runs the window's commands and reads what the
// writer would see. No line reads the window's source.
const answerOutline = (text) => async () => ({ text });

{
  const bare = await bootClioPaintDesk({ open: false });
  test.assert(!bare.doc.querySelector('[data-window="clioPaint"]') && !bare.w.AISystem6ClioPaintLoaded, "the module is not in the boot desk: no window and no loaded flag until it is asked for");
  bare.vm.run('window.AISystem6WindowManager.openWindow("clioPaint")');
  await bare.vm.waitFor(() => bare.w.AISystem6ClioPaint);
  test.assert(bare.w.AISystem6ClioPaintLoaded === true, "the module installs its loaded flag");
  test.assert(!!bare.doc.querySelector('[data-window="clioPaint"]'), "the module builds its own window, following ClioProject's pattern");
}

// Storage: the existing imageAttachments store, no new boundary.
{
  const opened = [];
  const d = await bootClioPaintDesk({ indexedDB: { open(name) { opened.push(name); throw new Error("no idb in this world"); } } });
  const api = d.api();
  await d.drag([10, 10], [30, 10]);
  test.assert(d.attachments().length === 0, "nothing is stored before the writer saves");
  test.assert(await api.save() === true, "Save succeeds on the mounted project");
  const stored = d.attachments();
  test.assert(stored.length === 1 && stored[0].surface === "clioPaint", "pictures are tagged with their own surface on the shared store, and saving reuses the existing attachment builder");
  const group = d.w.AISystem6EditAssets.groupOf(stored[0].id);
  test.assert(group.some((part) => part.role === "sketch-layer") || d.w.AISystem6EditAssets.groupOf(stored[0].id).length >= 1, "the layers are kept with the composite through the edit kernel's staged-picture helper");
  const staged = d.vm.run(`imageAttachmentsForProject(getActiveProject().id, { surface: "clioPaint", includeParts: true, includeStaged: true, limit: 50 })`);
  test.assert(staged.length === 2 && staged.filter((a) => a.id === stored[0].id).length === 1, "the layers are kept only once the composite is in: one composite plus its one layer");
  const firstId = stored[0].id;
  await d.drag([40, 40], [60, 40]);
  await api.save();
  test.assert(d.attachments().length === 1 && d.attachments()[0].id === firstId && api.state().attachmentId === firstId, "re-saving updates the same attachment record instead of piling up copies");
  test.assert(opened.every((name) => name === "ai-system-6-store"), `no new IndexedDB store is introduced (opened: ${opened.join(",") || "none"})`);
}
{
  // Loading goes through the existing per-project reader: the project's newest ClioPaint picture comes back.
  const d = await bootClioPaintDesk();
  await d.drag([10, 10], [30, 10]);
  await d.api().save();
  const first = d.api().state().attachmentId;
  await d.api().newPicture({ skipConfirm: true });
  await d.drag([40, 40], [60, 40]);
  await d.api().save();
  const second = d.api().state().attachmentId;
  test.assert(!!first && !!second && first !== second && d.attachments().length === 2, "two pictures are saved on the project's own attachment store");
  d.api().dispose();
  d.w.AISystem6WindowManager.openWindow("clioPaint");
  await d.settle(300);
  test.assert(d.w.AISystem6ClioPaint.state().attachmentId === second, "loading reuses the existing per-project reader, asking for this project's newest ClioPaint picture");
}
{
  // A saved picture opens at its own size, not the canvas it found.
  const d = await bootClioPaintDesk({ imageSize: { width: 576, height: 720 } });
  const api = d.api();
  await d.drag([10, 10], [30, 10]);
  await api.save();
  const record = d.attachments()[0];
  const ok = await d.w.loadClioPaintRecord(record);
  const state = api.state();
  test.assert(ok === true && state.width === 576 && state.height === 720, "a saved picture opens at its own size: a 576x720 page is not squeezed into the 480x300 strip");
  test.assert(d.doc.querySelector("#clio-paint-canvas").width === 576 && d.doc.querySelector("#clio-paint-canvas").height === 720, "and the canvas takes the picture's size, not the other way round");
  test.assert(state.attachmentId === record.id && state.dirty === false, "and it opens clean, as the picture on disk");
}

// New, asked of a picture that is already new.
{
  const d = await bootClioPaintDesk();
  const label = () => d.doc.querySelector("#clio-paint-status-label").textContent;
  await d.api().newPicture();
  test.assert(label() === d.tr("clio_paint_status_already_new"), "New asks whether there is anything to clear before it clears it, and answers in the window's own status line when there was not");
  await d.drag([10, 10], [30, 10]);
  const pending = d.api().newPicture();
  await d.settle(20);
  test.assert(d.question().open, "with unsaved work New asks first");
  await d.question().answer("yes");
  await pending;
  test.assert(d.api().pixel(20, 10) === 0 && d.api().state().dirty === false, "and then really clears the picture");
  test.assert(d.api().state().undoDepth === 0 && d.api().state().redoDepth === 0, "a new picture starts with an empty history");
}

// Sketch to Outline: the same funnel, the same guardrail, a receipt.
{
  const d = await bootClioPaintDesk();
  const api = d.api();
  const w = d.w;
  const receipts = [];
  w.AISystem6RunReceipts = {
    createReceipt: async (input) => { receipts.push({ created: input }); return { ok: true, receiptId: `r${receipts.length}` }; },
    finishReceipt: async (id, outcome) => { receipts.push({ finished: id, outcome }); return { ok: true }; },
  };
  // The model answers through the desk's own built-in local route; the request path above it runs for real.
  const calls = d.model.calls;
  d.model.answer("## Setup\n## Payoff\nCould not read: the bottom-left corner");
  test.assert(!w.AISystem6OutlineClaimLoaded, "the Outline's module is not loaded before a read needs it");
  await d.drag([10, 10], [30, 10]);
  await api.sketchToOutline();
  await d.settle(300);
  test.assert(w.AISystem6OutlineClaimLoaded === true, "the Outline's own lazy module is ensured before its entry points are called");
  const result = d.doc.querySelector("#clio-paint-result");
  const record = d.attachments()[0];
  test.assert(calls.length === 1 && JSON.stringify(calls[0].payload.messages).includes(record.originalDataUrl), "a sketch read uses the lossless original of the saved picture, not the compressed preview or a fresh canvas export");
  test.assert(result.hidden === false && d.doc.querySelector("#clio-paint-result-markdown").textContent === "## Setup\n## Payoff", "the model's answer is checked by the Outline's own guardrail, not a new one, and shown without the unread line");
  test.assert(d.doc.querySelector("#clio-paint-result-unread").textContent === `${d.tr("clio_paint_unread_label")}: the bottom-left corner`, "the unreadable part is acknowledged on its own line");
  test.assert(receipts[0]?.created?.sourceAppId === "clioPaint" && receipts[1]?.outcome?.status === "completed" && receipts[1].finished === "r1" && receipts.length === 2, "a sketch read opens a run receipt and a successful read closes it as completed");
  const outlineBefore = d.vm.run("getActiveProject().outline || ''");
  test.assert(!outlineBefore.includes("Payoff") && result.hidden === false, "nothing reaches into the writing route on its own: the read shows the outline and applies nothing");
  // The Outline's apply reads the writing route's target, which the writing-flow module provides; the route has loaded it by the time anyone applies.
  await d.w.AISystem6LazyLoader.ensureWritingFlowModule();
  const declined = d.w.AISystem6Actions.handleAction("clio-paint-result-apply");
  await d.settle(50);
  test.assert(d.question().open && d.question().message.includes("## Setup") && d.question().message.includes("## Payoff"), "applying asks first, through the Outline's own confirm-and-apply entry point, showing the validated outline");
  await d.question().answer("no");
  await declined;
  await d.settle(50);
  test.assert(result.hidden === false && !String(d.vm.run("getActiveProject().outline || ''")).includes("Payoff"), "declining applies nothing and leaves the panel for another look");
  const applying = d.w.AISystem6Actions.handleAction("clio-paint-result-apply");
  await d.settle(50);
  await d.question().answer("yes");
  await applying;
  await d.settle(50);
  test.assert(result.hidden === true, "applying is one explicit command, and an applied result closes its panel");

  // The sketch is never written back; the panel is dismissible.
  const before = [api.pixel(10, 10), api.pixel(20, 10), api.state().undoDepth].join();
  await api.sketchToOutline();
  await d.settle(300);
  test.assert(result.hidden === false, "a second read shows the panel again");
  await d.w.AISystem6Actions.handleAction("clio-paint-result-dismiss");
  test.assert(result.hidden === true && [api.pixel(10, 10), api.pixel(20, 10), api.state().undoDepth].join() === before, "the result panel is dismissible, and a read never writes back to the sketch");

  // The Outline's guardrail refuses an answer that is a work list, not a writable outline.
  d.model.answer("## Output Rules\n- keep it short");
  await api.sketchToOutline();
  await d.settle(300);
  test.assert(result.hidden === true, "an answer the Outline's guardrail refuses is never shown as an outline");

  // "Nothing unreadable" is still said out loud.
  d.model.answer("## Setup\n## Payoff\nCould not read: none");
  await api.sketchToOutline();
  await d.settle(300);
  test.assert(d.doc.querySelector("#clio-paint-result-unread").textContent === d.tr("clio_paint_unread_empty"), "the unreadable-parts note renders even when nothing was flagged");

  // A failed read closes its receipt honestly instead of leaving it running.
  const before2 = receipts.length;
  d.model.fail("model unreachable");
  await api.sketchToOutline();
  await d.settle(300);
  const finished = receipts.slice(before2).find((entry) => entry.finished);
  test.assert(finished?.outcome?.status === "failed" && /model unreachable/.test(finished.outcome.publicErrorReason), "a failed read closes its receipt as failed, with the reason, instead of leaving it running");
}
{
  // The prompt tells the model to under-produce rather than invent, in both languages.
  for (const [language, needle] of [["en", /Do not output more sections than you can clearly make out/], ["zh", /章节数不要超过图里能看清的方框数/]]) {
    const d = await bootClioPaintDesk({ language });
    await d.vm.run("ensureOutlineClaimModule()");
    d.model.answer("## A");
    await d.drag([10, 10], [30, 10]);
    await d.api().sketchToOutline();
    await d.settle(300);
    test.assert(d.model.calls.length === 1 && needle.test(JSON.stringify(d.model.calls[0].payload.messages)), `the ${language} prompt carries the instruction to under-produce rather than invent`);
  }
}

// History, keys and the Edit menu route.
{
  const d = await bootClioPaintDesk();
  const api = d.api();
  const created = [];
  const kernel = d.w.AISystem6EditHistory;
  const realCreate = kernel.createEditHistory;
  d.w.AISystem6EditHistory = { ...kernel, createEditHistory: (options) => { created.push(options); return realCreate(options); } };
  const redoButton = d.doc.querySelector('.clio-paint-touchbar [data-action="clio-paint-redo"]');
  test.assert(!!redoButton && redoButton.dataset.clioPaintUnavailable === "clio_paint_nothing_to_redo" && redoButton.title === d.tr("clio_paint_nothing_to_redo"), "the touch bar carries the other half of undo, and while there is nothing to redo it records which emptiness turned it off");
  await api.newPicture({ skipConfirm: true });
  await d.drag([10, 10], [30, 10]);
  test.assert(created.length === 1 && created[0].budget === 4 * 1024 * 1024 && typeof created[0].weigh === "function", "history is the kernel's, capped by bytes (4 MiB), not a stack of its own");
  const undoButton = d.doc.querySelector('.clio-paint-touchbar [data-action="clio-paint-undo"]');
  test.assert(api.state().undoDepth === 1 && undoButton.dataset.clioPaintUnavailable === "" && redoButton.dataset.clioPaintUnavailable === "clio_paint_nothing_to_redo", "a stroke is one step, and the touch bar's undo/redo state follows");
  // Edit > Undo reaches the picture through its registered history.
  await d.w.runEditCommand("undo");
  test.assert(api.pixel(20, 10) === 0 && api.state().undoDepth === 0 && api.state().redoDepth === 1, "Edit > Undo reaches the picture through its registered history");
  test.assert(redoButton.dataset.clioPaintUnavailable === "" && redoButton.title === "", "after an undo the touch bar's Redo is available");
  await d.w.AISystem6Actions.handleAction("clio-paint-redo");
  test.assert(api.pixel(20, 10) === 1 && api.state().redoDepth === 0, "Redo is a command like every other Paint command: it brings the stroke back");
  await d.w.runEditCommand("undo");
  await d.w.runEditCommand("redo");
  test.assert(api.pixel(20, 10) === 1, "and Edit > Redo reaches the same history");
  // A new picture starts with an empty history.
  await api.newPicture({ skipConfirm: true });
  test.assert(api.state().undoDepth === 0 && api.state().redoDepth === 0, "a new picture starts with an empty history");
  await d.w.runEditCommand("undo");
  test.assert(api.state().undoDepth === 0 && api.pixel(20, 10) === 0, "and Undo has nothing to take back");
}
{
  // Saving records the picture undo is allowed to call saved.
  const d = await bootClioPaintDesk();
  const api = d.api();
  await d.drag([10, 10], [30, 10]);
  await api.save();
  test.assert(api.state().dirty === false, "a saved picture is clean");
  await d.w.runEditCommand("undo");
  test.assert(api.state().dirty === true, "undoing past the saved picture makes it unsaved again");
  await d.w.runEditCommand("redo");
  test.assert(api.state().dirty === false, "saving records the picture undo is allowed to call saved: redo lands back on it and it is clean again");
  await d.drag([40, 40], [60, 40]);
  await api.save();
  await d.w.runEditCommand("undo");
  test.assert(api.state().dirty === true, "the picture on disk stays the reference for 'unsaved'");
}

// Save and Select All belong to the window while it is in front; nothing else does.
{
  const d = await bootClioPaintDesk();
  const api = d.api();
  await d.drag([10, 10], [30, 10]);
  const s = d.key("s", { metaKey: true });
  await d.settle(200);
  test.assert(s.defaultPrevented === true && api.state().attachmentId !== "" && d.attachments().length === 1, "Save is claimed by the window: the picture is saved once");
  const a = d.key("a", { metaKey: true });
  test.assert(a.defaultPrevented === true && api.state().hasSelection === true, "Select All is claimed by the window: the whole picture is selected");
  const probes = ["z", "y", "b", "c", "v", "x", "n", "o", "w", "p", "ArrowLeft", "Delete"].map((key) => {
    const event = { key, metaKey: true, ctrlKey: false, altKey: false, shiftKey: false, defaultPrevented: false, preventDefault() { this.defaultPrevented = true; } };
    d.w.handleClioPaintCommandKeydown(event);
    return event.defaultPrevented ? key : "";
  }).filter(Boolean);
  test.assert(probes.length === 0, `Command-Z and every other key stay with the desk: the window claims only Save and Select All (claimed: ${probes.join(",") || "none"})`);
  const withShift = { key: "s", metaKey: true, shiftKey: true, altKey: false, defaultPrevented: false, preventDefault() { this.defaultPrevented = true; } };
  d.w.handleClioPaintCommandKeydown(withShift);
  test.assert(withShift.defaultPrevented === false, "Shift-Command-S is not the window's");
}
{
  // The Paint menu prints the key its Redo row answers to, and Redo is the only row that prints it.
  const d = await bootClioPaintDesk();
  const menu = d.w.AISystem6MenuInternals.menuSetForApp("clioPaint");
  const rows = [];
  (function walk(node) {
    if (Array.isArray(node)) node.forEach(walk);
    else if (node && typeof node === "object") {
      if (node.shortcutId) rows.push(node);
      Object.values(node).forEach((value) => typeof value === "object" && walk(value));
    }
  })(menu);
  const redoRows = rows.filter((row) => row.shortcutId === "redo");
  test.assert(redoRows.length === 1 && redoRows[0].action === "clio-paint-redo", "the Paint menu prints the key it actually answers to on its Redo row, and on no other row");
}

// Escape puts it back; the arrows and Delete stand back from a key somebody answered.
{
  const d = await bootClioPaintDesk();
  const api = d.api();
  api.setTool("rect");
  d.down(10, 10);
  d.move(60, 40);
  test.assert(api.pixel(35, 10) === 1, "a rectangle being dragged is previewed on the picture");
  const escape = d.key("Escape");
  test.assert(api.pixel(35, 10) === 0 && api.pixel(10, 10) === 0 && escape.defaultPrevented === true, "Escape puts the picture back the way it was");
  d.up(60, 40);
  test.assert(api.state().undoDepth === 0 && api.pixel(35, 10) === 0, "a cancelled operation leaves no step behind, so Undo never has to undo it");
  await d.w.runEditCommand("undo");
  test.assert(api.pixel(35, 10) === 0 && api.state().redoDepth === 0, "and Undo after it takes nothing from the picture");
}

// A selection that can be moved, nudged and snapped.
{
  const d = await bootClioPaintDesk();
  const api = d.api();
  const sel = () => api.auditState().selection;
  await d.drag([10, 10], [10, 10]);
  api.setTool("marquee");
  await d.drag([5, 5], [20, 20]);
  test.assert(api.state().hasSelection && sel().x === 5 && sel().y === 5, "a marquee selects the region");
  // Press inside: the region is lifted and follows the pointer.
  d.down(10, 10);
  d.move(40, 30);
  d.up(40, 30);
  test.assert(api.state().hasFloat && sel().x === 35 && sel().y === 25, "a press inside the marquee starts a move: the region follows the pointer and stays floating");
  d.key("Enter");
  test.assert(api.pixel(10, 10) === 0 && api.pixel(40, 30) === 1, "putting it down moves the ink: the place it came from is cut");
  // Press elsewhere: a new marquee, combining by the modifier held.
  await d.drag([100, 100], [130, 130]);
  const first = sel();
  test.assert(first.x === 100 && first.y === 100, "a press anywhere else starts a new marquee instead");
  await d.drag([120, 120], [150, 150], { shiftKey: true });
  test.assert(sel().x === 100 && sel().w >= 50, "and Shift combines the new region with the one before it");
  d.key("Escape");
  // Snapping: a float dragged near the page edge snaps to it; Option during the drag turns that off.
  api.setTool("pencil");
  await d.drag([60, 60], [60, 60]);
  api.setTool("marquee");
  await d.drag([55, 55], [65, 65]);
  d.down(60, 60);
  d.move(8, 60);
  d.up(8, 60);
  const snapped = sel().x;
  test.assert(snapped === 0, `a dragged float snaps to the page edge (x = ${snapped})`);
  d.key("Escape");
  api.undo();
  api.setTool("marquee");
  await d.drag([55, 55], [65, 65]);
  d.down(60, 60);
  d.move(8, 60, { altKey: true });
  d.up(8, 60);
  test.assert(sel().x === 3, `and Option during the drag turns the snapping off (x = ${sel().x})`);
  // Arrow keys nudge a pixel at a time, Shift eight, never with Command.
  const x0 = sel().x;
  d.key("ArrowRight");
  test.assert(sel().x === x0 + 1, "the arrow keys move the selection a pixel at a time");
  d.key("ArrowRight", { shiftKey: true });
  test.assert(sel().x === x0 + 9, "and Shift moves it eight");
  d.key("ArrowRight", { metaKey: true });
  test.assert(sel().x === x0 + 9, "Command-arrow is not a nudge");
  // Keys somebody nearer the writer has answered are not the window's to act on.
  d.key("ArrowRight", { defaultPrevented: true });
  test.assert(sel().x === x0 + 9, "an arrow already answered by an open menu is left alone");
  d.key("Delete", { defaultPrevented: true });
  test.assert(api.state().hasSelection, "so is Delete");
  d.key("Escape", { defaultPrevented: true });
  test.assert(api.state().hasSelection, "and Escape");
  d.key("Delete");
  test.assert(!api.state().hasSelection, "while unanswered, Delete clears the selection");
}
{
  // Escape asks the operation under the pointer first: a move in progress goes back to where it started.
  const d = await bootClioPaintDesk();
  const api = d.api();
  await d.drag([10, 10], [10, 10]);
  api.setTool("marquee");
  await d.drag([5, 5], [20, 20]);
  d.down(10, 10);
  d.move(70, 40);
  const escape = d.key("Escape");
  d.up(70, 40);
  test.assert(escape.defaultPrevented && api.pixel(10, 10) === 1 && !api.state().hasFloat && !api.state().hasSelection, "Escape during a move puts the ink back where it was and drops the marquee that no longer describes anything");
  test.assert(api.state().undoDepth === 1, "and writes no step (the one step is the first dot)");
}

// The palette.
{
  const d = await bootClioPaintDesk();
  const toolbar = d.doc.querySelector("#clio-paint-toolbar");
  const tools = toolbar.querySelectorAll("[data-clio-paint-tool]").map((b) => b.dataset.clioPaintTool);
  test.assert(tools.length === 20 && new Set(tools).size === 20, "the palette holds twenty tools, and no tool appears twice");
  const pairs = tools.slice(10);
  test.assert(pairs.every((tool, index) => (index % 2 === 0 ? !tool.endsWith("-filled") && pairs[index + 1] === `${tool}-filled` : true)), "every row of the lower half is one shape, hollow beside filled");
  test.assert(d.doc.querySelectorAll('[data-window="clioPaint"] [data-action*="filled"], [data-window="clioPaint"] #clio-paint-filled').length === 0, "no global Filled switch survives beside the filled tools");
  const widths = d.doc.querySelectorAll("#clio-paint-widths [data-clio-paint-width]").map((b) => Number(b.dataset.clioPaintWidth));
  test.assert(widths.join() === "0,1,2,3,5", "the width box offers no border and four widths");
  // The palette's opening state as the window draws it (view.tsx): pencil the
  // one pressed tool, the 1-pixel line the one checked width, the no-border
  // radio named in the desk's language (the numbered ones by their number),
  // and the magnification select at 1:1 with that option the default.
  const pressed = toolbar.querySelectorAll('[data-clio-paint-tool][aria-pressed="true"]').map((b) => b.dataset.clioPaintTool);
  test.assert(pressed.join() === "pencil", `pencil is the one pressed tool when the window opens (${pressed.join()})`);
  const checked = d.doc.querySelectorAll('#clio-paint-widths [aria-checked="true"]').map((b) => b.dataset.clioPaintWidth);
  test.assert(checked.join() === "1", `the 1-pixel line is the one checked width when the window opens (${checked.join()})`);
  const none = d.doc.querySelector('#clio-paint-widths [data-clio-paint-width="0"]');
  const noneLabel = d.w.tr("clio_paint_width_none_label");
  test.assert(
    none?.getAttribute("data-i18n-aria-label") === "clio_paint_width_none_label" &&
      none.getAttribute("aria-label") === noneLabel &&
      d.doc.querySelector('#clio-paint-widths [data-clio-paint-width="2"]')?.getAttribute("aria-label") === "2",
    `the no-border width is named in the desk's language, the numbered widths by their number (${none?.getAttribute("aria-label")} / ${noneLabel})`,
  );
  const zoomOptions = d.doc.querySelectorAll("#clio-paint-zoom option").map((o) => `${o.value}:${o.textContent}${o.hasAttribute("selected") || o.selected === true ? "*" : ""}`);
  test.assert(zoomOptions.join() === "0.25:1:4,0.5:1:2,1:1:1*,2:2:1,4:4:1,8:8:1", `the magnification select lists six steps with 1:1 the default (${zoomOptions.join()})`);
  test.assert(d.api().menuChecked("actual-size") === true && d.api().menuChecked("grid") === false && d.api().menuChecked("fatbits") === false && d.api().menuChecked("nonsense") === false, "the module answers the menu's check marks: only actual size is checked at first, and an unknown row marks nothing");
  d.api().setZoom(4);
  test.assert(d.api().menuChecked("fatbits") === true && d.api().menuChecked("actual-size") === false, "and the answer follows the picture's zoom");
}

test.finish();
