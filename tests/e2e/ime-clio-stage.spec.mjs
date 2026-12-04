// ClioStage IME contract (stack plan P4 pre batch 11, ruling 2026-11-17 IME).
//
//   node tests/e2e/ime-clio-stage.spec.mjs   (npm run test:ime runs it with the others)
//
// Two typing surfaces:
//   - a page block edited in place: the [data-clio-block] element (contenteditable
//     plaintext-only during the edit session) inside the printed page's open
//     shadow root;
//   - the ask bar's field, #clio-stage-question.
// The window draws the page (renderClioStage and its modes), the fit, the
// selection handles and guides, the controls (status, page, meta cells), the
// deck health, the rail of thumbnails, the edit controls, the ask bar and the
// menus. In a real browser with a real input method:
//   1. the light repaints around an edited block (fit, selection, controls,
//      health, rail, edit controls, ask bar, menus; and the session's own
//      typing-pause commit) leave the block the same element, unwritten,
//      focused, with text, caret and composition intact;
//   2. the page repaint itself (renderClioStage, the window re-attached) does
//      the same: renderClioStage holds while the edited block is composing and
//      runs after compositionend (RED until P4 pre batch 11's fix);
//   3. every repaint, page included, leaves the ask field alone.

import { bootApp, dismissGuide, openWindow } from "./helpers.mjs";
import { composeThroughRepaint, runContract } from "./ime-contract.mjs";

const DECK = ["---", "marp: true", "size: 16:9", "---", "", "# 第一页", "", "他说过这句话。", "", "---", "", "## 第二页", "", "- 一条", ""].join("\n");

const locateBlock = () => {
  const host = document.querySelector("#clio-stage-viewport .clio-stage-page-host");
  const root = host?.shadowRoot;
  const field = root?.querySelector("[data-clio-block].is-editing") || root?.querySelector("[data-clio-block] .is-editing");
  return field ? { field, root, window: document.querySelector('[data-window="clioStage"]') } : null;
};

const lightRepaint = () => {
  const drawn = {};
  const win = document.querySelector('[data-window="clioStage"]');
  const size = () => win.innerHTML.length;
  refitClioStage(); drawn.fit = size();
  clioStageRedrawSelection(); drawn.selection = size();
  syncClioStageControls(); drawn.controls = size();
  clioStageSyncDeckHealth(); drawn.health = size();
  clioStageRefreshRail(); drawn.rail = document.querySelectorAll('[data-window="clioStage"] .clio-stage-rail *').length || size();
  clioStageSyncEditControls(); drawn.editControls = size();
  // The menu-state pass ends in refreshAskBars (module code since stack plan M1).
  updateMenuState(); drawn.askBar = size();
  // The session's typing-pause commit (600 ms after an input event) lands
  // while the composition is still open: let it run.
  return new Promise((resolve) => setTimeout(() => resolve(drawn), 900));
};

const pageRepaint = async () => {
  const drawn = {};
  const win = document.querySelector('[data-window="clioStage"]');
  const size = () => win.innerHTML.length;
  renderClioStage(); drawn.page = size();
  await window.AISystem6WindowManager.openWindow("clioStage"); drawn.reattached = size();
  return drawn;
};

await runContract("ime-clio-stage", async (harness) => {
  const { page, report } = harness;
  await bootApp(page);
  await dismissGuide(page);
  await page.evaluate(() => window.AISystem6LazyLoader.ensureClioStageModule());
  await openWindow(page, "clioStage");
  await page.evaluate((markdown) => window.AISystem6ClioStage.open({ markdown, title: "ime.md", temporary: true }), DECK);
  await page.waitForFunction(() => !!document.querySelector("#clio-stage-viewport .clio-stage-page-host")?.shadowRoot?.querySelector('[data-clio-block]'), undefined, { timeout: 15_000 });
  const startEdit = async () => {
    // A click on the paragraph block, as the writer does (the locator pierces the open shadow root).
    const block = page.locator('#clio-stage-viewport .clio-stage-page-host [data-clio-block]').filter({ hasText: "他说过" }).first();
    await block.click();
    await page.waitForTimeout(200);
  };
  await startEdit();
  report.check(await page.evaluate(() => {
    const field = document.querySelector("#clio-stage-viewport .clio-stage-page-host").shadowRoot.querySelector(".is-editing");
    return !!field && field.isContentEditable;
  }), "a click on a page block opens the in-place edit session");

  await composeThroughRepaint(harness, {
    label: "page block, light repaints",
    locate: locateBlock,
    repaint: lightRepaint,
    committed: ({ typed }) => {
      const field = document.querySelector("#clio-stage-viewport .clio-stage-page-host").shadowRoot.querySelector(".is-editing");
      return { ok: !!field && field.textContent.includes(typed), message: "the committed text stays in the edited block", detail: field?.textContent };
    },
  });

  await startEdit();
  await composeThroughRepaint(harness, {
    label: "page block, page repaint",
    locate: locateBlock,
    repaint: pageRepaint,
    // The held page repaint runs once the composition has ended.
    committed: ({ typed }) => {
      const host = document.querySelector("#clio-stage-viewport .clio-stage-page-host");
      const block = [...(host?.shadowRoot?.querySelectorAll("[data-clio-block]") || [])].find((node) => node.textContent.includes("他说过"));
      return { ok: !window.__ime.field.isConnected && !!block && block.textContent.includes(typed), message: "the held page repaint ran after the composition and drew the committed text", detail: block?.textContent };
    },
  });

  await page.evaluate(() => { clioStageEndSession(); updateMenuState(); });
  report.check(await page.evaluate(() => !document.querySelector("#clio-stage-question").disabled), "an open deck enables the ask field");
  await composeThroughRepaint(harness, {
    label: "ask field",
    locate: () => ({ field: document.querySelector("#clio-stage-question"), window: document.querySelector('[data-window="clioStage"]') }),
    repaint: async () => {
      const drawn = {};
      const win = document.querySelector('[data-window="clioStage"]');
      const size = () => win.innerHTML.length;
      for (const mode of ["source", "document", "cue", "slide"]) { setClioStageMode(mode); drawn[mode] = size(); }
      showClioStageSlide(1); showClioStageSlide(0); drawn.slides = size();
      refitClioStage(); syncClioStageControls(); clioStageSyncDeckHealth(); clioStageRefreshRail(); clioStageSyncEditControls(); drawn.chrome = size();
      updateMenuState(); drawn.askBar = size();
      await window.AISystem6WindowManager.openWindow("clioStage"); drawn.reattached = size();
      return drawn;
    },
    committed: ({ typed }) => {
      const field = document.querySelector("#clio-stage-question");
      return { ok: field.value.endsWith(typed) && !field.disabled, message: "the committed question stays in the enabled ask field", detail: field.value };
    },
  });
});
