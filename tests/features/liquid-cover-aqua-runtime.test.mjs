// Cover Glass's Aqua recipe on the booted desk: the shipped window, driven
// through its own controls, read back from what the inspector shows. The saved
// document (every layer's position and colours, the sibling layer, the glass
// body, one undo step, shapes, the thumbnails) needs a renderer, and the lock
// toggle and the uninstalled-font guard need event bubbling and a select's
// options, which the page world does not have; that half runs in a real
// Chromium: tests/e2e/liquid-cover.spec.mjs, runAquaSuite.
import { createFeatureTest } from "../helpers/feature-test-harness.mjs";
import { bootLiquidCoverDesk } from "../helpers/liquid-cover-desk.mjs";

const test = createFeatureTest("liquid-cover-aqua-runtime");
const AQUA_FONT = 'Georgia, "Songti SC", "Songti TC", STSong, "Times New Roman", serif';

const { w, doc, $ } = await bootLiquidCoverDesk();
const win = doc.querySelector('[data-window="liquidCover"]');
const ev = (el, type) => el.dispatchEvent(new w.Event(type, { bubbles: true, cancelable: true }));
const click = (el) => ev(el, "click");
const setValue = (id, value) => { $(id).value = String(value); ev($(id), "input"); ev($(id), "change"); };
const presetButton = (key) => win.querySelector(`#lc-preset-row [data-preset-key="${key}"]`);
const activePresets = () => [...win.querySelectorAll("#lc-preset-row [data-preset-key]")].filter((b) => b.getAttribute("aria-pressed") === "true").map((b) => b.dataset.presetKey);
const setSolid = (on) => { $("lc-layer-solid").checked = on; ev($("lc-layer-solid"), "change"); };
const panel = () => ({
  solid: $("lc-layer-solid").checked,
  font: $("lc-font").value,
  weight: +$("lc-font-weight").value,
  text: $("lc-text").value,
  size: +$("lc-font-size").value,
  rotation: +$("lc-rotation").value,
  spacing: +$("lc-letter-spacing").value,
  tint: $("lc-tint-color").value,
  tintAlpha: +$("lc-tint-alpha").value,
  thickness: +$("lc-thickness").value,
  refraction: +$("lc-refraction").value,
  splay: +$("lc-splay").value,
  presets: activePresets().join(),
});
const option = (predicate) => [...$("lc-font").querySelectorAll("option")].find(predicate);
const available = (o) => o.getAttribute("data-font-available") !== "false";

test.assert(!!option((o) => o.value === AQUA_FONT), "(setup) the font picker offers Aqua's serif stack");

// --- Aqua on the active text layer, glass or solid --------------------------
for (const mode of ["glass", "solid"]) {
  click(presetButton("clear"));
  setValue("lc-rotation", 12);
  setValue("lc-letter-spacing", 3);
  setSolid(mode === "solid");
  const before = panel();
  click(presetButton("aqua"));
  const after = panel();
  test.assert(after.solid === false && after.font === AQUA_FONT && after.weight === 600,
    `${mode}: Aqua makes the active text glass, in its serif at weight 600 (${JSON.stringify(after)})`);
  test.assert(["text", "size", "rotation", "spacing"].every((key) => after[key] === before[key]),
    `${mode}: the layer's words, size, rotation and spacing are kept`);
  test.assert(after.tint === "#369dd1" && after.tintAlpha === 18 && after.thickness === 85,
    `${mode}: the layer takes Aqua's pale-blue tint and full body (${after.tint} ${after.tintAlpha} ${after.thickness})`);
  test.assert(after.refraction === 37.5 && after.splay === 80 && after.presets === "aqua",
    `${mode}: the optics are Aqua's and Aqua is the selected look (${after.refraction} ${after.splay} ${after.presets})`);
  click($("lc-undo"));
  const undone = panel();
  test.assert(JSON.stringify(undone) === JSON.stringify(before), `${mode}: one undo puts the layer and the optics back (${JSON.stringify(undone)})`);
}
setSolid(false);

// --- the font picker after Aqua ---------------------------------------------
{
  click(presetButton("aqua"));
  const before = panel();
  const other = option((o) => o.value && o.value !== AQUA_FONT && available(o));
  test.assert(!!other, "(setup) another installed font is offered");
  setValue("lc-font", other.value);
  const switched = panel();
  test.assert(switched.font === other.value && JSON.stringify({ ...switched, font: before.font }) === JSON.stringify(before),
    "switching the font changes only the font: Aqua's material and selection stay");
  click($("lc-undo"));
  test.assert(JSON.stringify(panel()) === JSON.stringify(before), "undo returns the Aqua font");
}

// --- the other recipes never force the serif or convert a solid title --------
for (const key of ["cover", "clear", "ios27", "ninefive", "aaron"]) {
  click(presetButton("clear"));
  setValue("lc-font-weight", 800);
  setSolid(true);
  const before = panel();
  click(presetButton(key));
  const after = panel();
  test.assert(after.solid === true && after.font === before.font,
    `${key}: a solid title stays solid in its own font`);
  test.assert(after.weight === (key === "aaron" ? 500 : 800), `${key}: the title weight is the recipe's own intent (${after.weight})`);
}
setSolid(false);

test.finish();
