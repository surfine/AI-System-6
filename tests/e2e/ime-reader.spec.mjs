// Reader IME contract (stack plan P4 pre batch 11, ruling 2026-11-17 IME).
//
//   node tests/e2e/ime-reader.spec.mjs   (npm run test:ime runs it with the others)
//
// Reader's typing surface is the ask field (#reader-question, enabled while
// a page is open). The address field (#reader-url-input) is type="url": the
// browser opens no input method there, so it has no composition to keep. The window draws
// its title, the status and URL cells, the pane state, the source rail (TDI
// tabs), the selection/translation clip button, the primary-surface switch,
// the ClioStage and DocMap entry buttons, the ask bar and the article view.
// Repainting all of them mid-composition leaves the field the same element,
// unwritten, enabled, focused, with its text, caret and composition intact.

import { bootApp, dismissGuide, openWindow } from "./helpers.mjs";
import { composeThroughRepaint, runContract } from "./ime-contract.mjs";

const repaint = () => {
  const drawn = {};
  const win = document.querySelector('[data-window="reader"]');
  const size = () => win.innerHTML.length;
  setReaderStatusText("一页读完"); drawn.status = size();
  setReaderUrlDisplayText("https://example.com/b"); drawn.url = size();
  setReaderWindowTitle(currentReaderPage); drawn.title = size();
  setReaderPaneState("loaded"); drawn.pane = size();
  renderReaderTabs(); drawn.tabs = size();
  updateReaderTranslationClipButton(); drawn.clip = size();
  syncReaderSurfacePrimary(); drawn.primary = size();
  updateReaderClioStageButton(); drawn.clioStage = size();
  updateDocMapEntryButtons(); drawn.docMap = size();
  window.AISystem6Reader.renderReaderDocumentView(); drawn.article = document.querySelector("#reader-content").innerHTML.length;
  // Every ask bar redraws on the menu-state pass (updateMenuState ends in
  // refreshAskBars, which is module code since stack plan M1).
  refreshAskBar("reader"); updateMenuState(); drawn.askBar = size();
  drawn.menus = size();
  return drawn;
};

await runContract("ime-reader", async (harness) => {
  const { page, report } = harness;
  await bootApp(page);
  await dismissGuide(page);
  await openWindow(page, "reader");
  await page.evaluate(async () => {
    await openReaderDocument({ text: "# 一页\n\n他说过这句话。\n\n最后一句。", title: "一页", kind: "web", url: "https://example.com/a" });
  });
  await page.waitForFunction(() => !document.querySelector("#reader-question").disabled, undefined, { timeout: 15_000 });
  report.check(true, "an open page enables the ask field");

  await composeThroughRepaint(harness, {
    label: "ask field",
    locate: () => ({ field: document.querySelector("#reader-question"), window: document.querySelector('[data-window="reader"]') }),
    repaint,
    committed: ({ typed }) => {
      const field = document.querySelector("#reader-question");
      return { ok: field.value.endsWith(typed) && !field.disabled, message: "the committed question stays in the enabled ask field", detail: field.value };
    },
  });
});
