// Cover Glass IME contract (stack plan P4 pre, ruling 2026-11-17 IME).
//
//   node tests/e2e/ime-liquid-cover.spec.mjs   (npm run test:ime runs it with the others)
//
// Cover Glass has three typing surfaces, all in the static markup the window
// builds once (installLiquidCoverWindow): the selected layer's text
// (#lc-text), the cover's name (#lc-cover-title) and the art director's prompt
// (#lc-ask-input). The window repaints its layer list, the preset thumbnails,
// the background row, the slider readouts and the glass itself while the
// writer works, and it writes the selected layer back into the panel
// (loadLayerIntoPanel) whenever a preset or a look is applied. In a real
// browser with a real input method, repainting those mid-composition --
// through the window's own controls, without moving focus -- leaves each field
// the same element, unwritten, focused, with text, caret and composition
// intact, and the layer text that reaches the glass is the committed text.

import { bootApp, dismissGuide } from "./helpers.mjs";
import { composeThroughRepaint, runContract } from "./ime-contract.mjs";

const repaint = () => {
  const root = document.querySelector('[data-window="liquidCover"]');
  const drawn = {};
  // A layer-text input event: what every keystroke in #lc-text already does
  // (L.text, the readouts, the layer's SDF, the layer list, a render).
  document.getElementById("lc-text").dispatchEvent(new Event("input", { bubbles: true }));
  drawn.layers = root.querySelector("#lc-layer-list").childElementCount;
  // Two presets: applyPreset writes the selected layer back into the panel,
  // re-reads every slider and repaints the glass.
  const preset = (key) => root.querySelector(`#lc-preset-row [data-preset-key="${key}"]`)?.click();
  preset("frosted");
  preset("thinfrost");
  drawn.presets = root.querySelectorAll("#lc-preset-row [data-preset-key]").length;
  // Glass Mix, dragged: the material sliders and their readouts.
  const mix = root.querySelector("#lc-material-mix");
  mix.value = "45";
  mix.dispatchEvent(new Event("input", { bubbles: true }));
  drawn.mix = root.querySelector("#lc-material-mix-v").textContent.length;
  drawn.backgrounds = root.querySelectorAll("#lc-bg-row .lc-bg-item").length;
  return drawn;
};

await runContract("ime-liquid-cover", async (harness) => {
  const { page } = harness;
  await bootApp(page);
  await dismissGuide(page);
  await page.evaluate(async () => { await window.AISystem6WindowManager.openWindow("liquidCover"); });
  await page.waitForFunction(() => document.querySelectorAll("#lc-preset-row [data-preset-key]").length > 0, undefined, { timeout: 20_000 });

  for (const [label, id, tab] of [
    ["layer text", "lc-text", "layers"],
    ["cover name", "lc-cover-title", "layers"],
    ["art director prompt", "lc-ask-input", "glass"],
  ]) {
    await composeThroughRepaint(harness, {
      label,
      arg: { id, tab },
      prepare: ({ id, tab }) => {
        document.querySelector(`[data-lc-inspector-tab="${tab}"]`)?.click();
        // One line of layer text, so the layer list's name (its first line)
        // shows where the commit landed.
        if (id === "lc-text") {
          const text = document.getElementById("lc-text");
          text.value = "Liquid";
          text.dispatchEvent(new Event("input", { bubbles: true }));
        }
        const details = document.querySelector(".lc-look-assistant");
        if (details) details.open = true;
      },
      locate: ({ id }) => {
        const field = document.getElementById(id);
        return field ? { field, window: field.closest(".window") } : null;
      },
      repaint,
      committed: ({ arg: { id }, typed }) => {
        const value = document.getElementById(id).value;
        const layerName = document.querySelector("#lc-layer-list .is-selected, #lc-layer-list [aria-selected='true']")?.textContent || "";
        const ok = value.endsWith(typed) && (id !== "lc-text" || layerName.includes(typed));
        return {
          ok,
          message: id === "lc-text" ? "the committed text is the layer's text, as the layer list shows it" : "the field holds the committed text",
          detail: JSON.stringify({ value, layerName }),
        };
      },
    });
  }
});
