// Desk utilities IME contract (stack plan P4 pre batch 11, ruling 2026-11-17 IME).
//
//   node tests/e2e/ime-desk-utilities.spec.mjs   (npm run test:ime runs it with the others)
//
// The smaller windows whose own render writes near (or into) a typing field:
//   - Key Caps' command sheet search (#command-sheet-search): renderCommandSheet
//     draws the title, the shortcut grid and the list, and sets the field's
//     value from the sheet's query;
//   - Dictionary's entry fields (#dictionary-entry-definition,
//     #dictionary-entry-avoid) and its query (#dictionary-query):
//     renderDictionaryResult (the empty shell, then the answer), the word list
//     and System Help;
//   - Dictation's raw and cleaned transcripts (#dictation-raw,
//     #dictation-cleaned): AISystem6DictationPad.render mirrors the session
//     into them;
//   - Quick Draft's title, well and sources fields (#quick-draft-title-input,
//     #quick-draft-say, #quick-draft-sources): renderQuickDraft draws the whole
//     form from the record. (The body, #quick-draft-draft, is ime-quick-draft.)
// In a real browser with a real input method, each window's repaints leave
// the field the same element, unwritten, focused, with text, caret and
// composition intact.

import { bootApp, createProject, dismissGuide, enableMultiFinder, enterWritingStudio, openWindow } from "./helpers.mjs";
import { composeThroughRepaint, runContract } from "./ime-contract.mjs";

const locateField = (selector) => ({ field: document.querySelector(selector), window: document.querySelector(selector)?.closest(".window") });

await runContract("ime-desk-utilities", async (harness) => {
  const { page, report } = harness;
  await bootApp(page);
  await dismissGuide(page);

  // --- Key Caps: the command sheet -------------------------------------------
  await openWindow(page, "keyCaps");
  await page.evaluate(async () => {
    await window.AISystem6LazyLoader.ensureCommandSheetModule();
    window.AISystem6CommandSheet.render();
  });
  report.check(await page.evaluate(() => !!document.querySelector("#command-sheet-search")), "Key Caps draws the command sheet's search field");
  await composeThroughRepaint(harness, {
    label: "command sheet search",
    locate: locateField,
    arg: "#command-sheet-search",
    repaint: () => {
      const sheet = window.AISystem6CommandSheet;
      sheet.render(); sheet.renderShortcutGrid(); sheet.render({ focus: false });
      return { sheet: document.querySelector('[data-window="keyCaps"]').innerHTML.length };
    },
  });

  // --- Dictionary -------------------------------------------------------------
  await openWindow(page, "dictionary");
  await page.waitForFunction(() => typeof renderDictionaryResult === "function", undefined, { timeout: 15_000 });
  const dictionaryRepaint = () => {
    const drawn = {};
    const win = document.querySelector('[data-window="dictionary"]');
    // The lookup renders twice: the empty shell while the model works, then the answer.
    renderDictionaryResult({ term: "语感" }); drawn.shell = win.innerHTML.length;
    renderDictionaryResult({ term: "语感", definition: "对语言的直觉。" }); drawn.answer = win.innerHTML.length;
    renderDictionaryWords(); drawn.words = win.innerHTML.length;
    renderSystemHelp(); drawn.help = document.body.innerHTML.length;
    return drawn;
  };
  await page.evaluate(() => renderDictionaryResult({ term: "语感", definition: "对语言的直觉。" }));
  for (const [label, selector] of [["dictionary query", "#dictionary-query"], ["dictionary how-I-use-it", "#dictionary-entry-definition"]]) {
    await composeThroughRepaint(harness, { label, locate: locateField, arg: selector, repaint: dictionaryRepaint });
  }
  await composeThroughRepaint(harness, {
    label: "dictionary never-say, the answer arrives",
    locate: locateField,
    arg: "#dictionary-entry-avoid",
    prepare: () => { document.querySelector("#dictionary-entry-definition").value = ""; },
    repaint: dictionaryRepaint,
  });

  // --- Dictation --------------------------------------------------------------
  await openWindow(page, "dictation");
  await page.evaluate(async () => { await window.AISystem6LazyLoader.ensureDictationPadModule(); });
  await page.waitForFunction(() => !!window.AISystem6DictationPad, undefined, { timeout: 15_000 });
  for (const [label, selector] of [["dictation raw transcript", "#dictation-raw"], ["dictation cleaned draft", "#dictation-cleaned"]]) {
    await composeThroughRepaint(harness, {
      label,
      locate: locateField,
      arg: selector,
      prepare: (sel) => {
        const field = document.querySelector(sel);
        field.readOnly = false;
        field.value = "我说过的话";
        field.dispatchEvent(new Event("input", { bubbles: true }));
      },
      repaint: () => {
        const pad = window.AISystem6DictationPad;
        pad.render(); pad.updateDictationTranscriptButtons(); pad.render();
        return { pad: document.querySelector('[data-window="dictation"]').innerHTML.length };
      },
    });
  }

  // --- Quick Draft's form fields -------------------------------------------
  await enterWritingStudio(page);
  await createProject(page, "IME Utilities");
  await enableMultiFinder(page);
  await openWindow(page, "quickDraft");
  await page.waitForFunction(() => !!window.AISystem6DraftDesk?.renderQuickDraft && !!document.querySelector("#quick-draft-title-input"), undefined, { timeout: 15_000 });
  for (const [label, selector] of [["Quick Draft title", "#quick-draft-title-input"], ["Quick Draft well", "#quick-draft-say"], ["Quick Draft sources", "#quick-draft-sources"]]) {
    const visible = await page.evaluate((s) => { const el = document.querySelector(s); return !!el && !el.closest("[hidden]") && el.getClientRects().length > 0; }, selector);
    report.check(visible, `${label}: the field is on screen`);
    if (!visible) continue;
    await composeThroughRepaint(harness, {
      label,
      locate: locateField,
      arg: selector,
      repaint: () => {
        const desk = window.AISystem6DraftDesk;
        desk.renderQuickDraft(desk.activeProjectQuickDraft()?.record);
        return { form: document.querySelector('[data-window="quickDraft"]').innerHTML.length };
      },
    });
  }
});
