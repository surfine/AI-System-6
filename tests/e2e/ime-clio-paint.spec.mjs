// ClioPaint IME contract (stack plan P4 pre, ruling 2026-11-17 IME).
//
//   node tests/e2e/ime-clio-paint.spec.mjs   (npm run test:ime runs it with the others)
//
// ClioPaint has one typing surface: the text tool's input
// (.clio-paint-text-input), which the window creates where the writer clicks,
// stamps into the picture on Enter or blur, and removes. It is never drawn by a
// component: the palette lists (view.tsx), the pattern strip, the layer rows,
// the status cells and the picture canvas are. In a real browser with a real
// input method, repainting every one of those mid-composition leaves the input
// the same element, unwritten, focused, with text, caret and composition
// intact, and the committed text (not the reading) is what Enter stamps.
//
// A second surface check covers the Enter that confirms a candidate: Chromium
// sends it as keydown key=Enter with isComposing=true. The text tool's keydown
// handler does not look at isComposing, so that Enter stamps the reading and
// removes the input mid-composition. That is a reported product bug, run here
// as a known failure (RED) so the lead decides; it is not this lane's change.

import { bootApp, createProject, dismissGuide, openWindow } from "./helpers.mjs";
import { composeThroughRepaint, runContract } from "./ime-contract.mjs";

async function openTextInput(page) {
  await page.evaluate(() => window.AISystem6ClioPaint.setTool("text"));
  const viewport = page.locator("#clio-paint-viewport");
  const box = await viewport.boundingBox();
  const origin = await page.evaluate(() => clioPaintPageOrigin());
  await page.mouse.click(box.x + origin.x + 30, box.y + origin.y + 40);
  await page.waitForFunction(() => document.activeElement?.classList.contains("clio-paint-text-input"), undefined, { timeout: 5_000 });
}

await runContract("ime-clio-paint", async (harness) => {
  const { page, cdp, report } = harness;
  await bootApp(page);
  await dismissGuide(page);
  await createProject(page, "IME ClioPaint");
  await openWindow(page, "clioPaint");
  await page.waitForFunction(() => window.AISystem6ClioPaint?.state?.().width > 0, undefined, { timeout: 15_000 });
  await openTextInput(page);

  await composeThroughRepaint(harness, {
    label: "text tool",
    locate: () => {
      const root = document.querySelector('[data-window="clioPaint"]');
      const field = root?.querySelector(".clio-paint-text-input");
      return field ? { field, window: root } : null;
    },
    repaint: () => {
      const root = document.querySelector('[data-window="clioPaint"]');
      const api = window.AISystem6ClioPaint;
      const drawn = {};
      // The palette (view.tsx's lists and the touch twins) and the pattern strip.
      api.setPattern(api.state().pattern === 1 ? 2 : 1);
      renderClioPaintPatterns();
      syncClioPaintPatterns();
      renderClioPaintGlyphs();
      drawn.patterns = root.querySelectorAll("[data-clio-paint-pattern]").length;
      api.setLineWidth(api.state().lineWidth === 1 ? 2 : 1);
      drawn.widths = root.querySelectorAll('#clio-paint-widths [aria-checked="true"]').length;
      drawn.tools = root.querySelectorAll("#clio-paint-toolbar [data-clio-paint-tool]").length;
      // The layer rows and their buttons, the history buttons, the status bar.
      renderClioPaintLayers();
      syncClioPaintLayerButtons();
      syncClioPaintHistoryButtons();
      drawn.layers = root.querySelector("#clio-paint-layers-list").childElementCount;
      syncClioPaintStatus();
      drawn.status = root.querySelector("#clio-paint-status-label").textContent.length + root.querySelector("#clio-paint-saved-label").textContent.length;
      // The picture: a zoom step and back, then a full view render.
      api.setZoom(2);
      api.setZoom(1);
      renderClioPaintView();
      syncClioPaintCursor();
      drawn.zoom = root.querySelector("#clio-paint-zoom").value === "1";
      // The desk's translation pass over the window's labels.
      if (typeof applyLanguage === "function") applyLanguage();
      drawn.language = root.querySelector('[data-clio-paint-tool="pencil"]').getAttribute("aria-label").length;
      return drawn;
    },
    committed: () => {
      const root = document.querySelector('[data-window="clioPaint"]');
      const field = root.querySelector(".clio-paint-text-input");
      const before = window.AISystem6ClioPaint.state().undoDepth;
      const typed = field?.value || "";
      field?.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", bubbles: true, cancelable: true }));
      const after = window.AISystem6ClioPaint.state().undoDepth;
      const gone = !root.querySelector(".clio-paint-text-input");
      return {
        ok: gone && after === before + 1 && typed === "中",
        message: "Enter after the commit stamps the committed text into the picture as one step and removes the input",
        detail: JSON.stringify({ typed, before, after, gone }),
      };
    },
  });

  // The Enter that confirms a candidate (keydown Enter, isComposing=true).
  await openTextInput(page);
  await cdp.send("Input.imeSetComposition", { text: "ㄓ", selectionStart: 1, selectionEnd: 1 });
  const mid = await page.evaluate(() => {
    const root = document.querySelector('[data-window="clioPaint"]');
    const field = root.querySelector(".clio-paint-text-input");
    const before = window.AISystem6ClioPaint.state().undoDepth;
    field.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", isComposing: true, keyCode: 229, bubbles: true, cancelable: true }));
    return {
      stillThere: !!root.querySelector(".clio-paint-text-input") && field.isConnected,
      stamped: window.AISystem6ClioPaint.state().undoDepth - before,
    };
  });
  await report.withKnownBug("clio-paint text tool commits on the IME's confirming Enter (keydown ignores isComposing)", async () => {
    report.check(mid.stillThere && mid.stamped === 0, "text tool: the Enter that confirms a candidate leaves the input composing and stamps nothing", JSON.stringify(mid));
  });
  await cdp.send("Input.insertText", { text: "中" });
  await page.evaluate(() => { try { document.activeElement?.blur?.(); } catch {} });
});
