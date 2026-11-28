// Question Sheet IME contract (stack plan P3, ruling 2026-11-17 IME).
//
//   node tests/e2e/ime-question-sheet.spec.mjs   (npm run test:ime runs it with the others)
//
// The Question Sheet's status cells (the first gap, the linked manuscript's
// title) are drawn by the statusCell Preact island; Writing Flow decides their
// words on every keystroke (savePipelineData). The sheet itself stays the one
// editable owner, the writing editor over #question-sheet-body. In a real
// browser with a real input method:
//
//   1. A status repaint while a composition is in flight -- the save the
//      sheet's own input handler runs, and a renamed manuscript -- leaves the
//      sheet's surface the same element, unwritten by the island, focused,
//      with its in-flight text and caret intact and the composition open.
//   2. After the commit, the committed text is the sheet and the project's
//      question sheet, and the cells describe it.
//
// The input method is Chromium's own (CDP Input.imeSetComposition /
// Input.insertText); the composition targets the editor's .cm-content.

import { chromium } from "@playwright/test";
import { repositoryRoot } from "../../tooling/lib/paths.mjs";
import { startAppServer, stopProcess } from "../../tooling/lib/app-preview-server.mjs";
import { bootApp, createProject, dismissGuide, enterWritingStudio, openWindow } from "./helpers.mjs";

const failures = [];
let checks = 0;
const check = (ok, message, detail = "") => {
  checks += 1;
  if (ok) console.log(`OK  ime-question-sheet: ${message}`);
  else {
    failures.push(message);
    console.error(`NO  ime-question-sheet: ${message}${detail ? ` -- ${detail}` : ""}`);
  }
};

const { child: server, url: baseURL } = await startAppServer(repositoryRoot, { marker: "ime-question-sheet" });
const browser = await chromium.launch();
try {
  const context = await browser.newContext({ baseURL, viewport: { width: 1280, height: 900 } });
  const page = await context.newPage();
  const errors = [];
  page.on("pageerror", (error) => errors.push(String(error?.message || error)));

  await bootApp(page);
  await dismissGuide(page);
  await createProject(page, "IME Question Sheet");
  await enterWritingStudio(page);
  await openWindow(page, "questionSheet");
  await page.evaluate(() => {
    const field = document.querySelector("#question-sheet-body");
    field.value = "写给谁：";
    field.dispatchEvent(new Event("input", { bubbles: true }));
  });
  check(await page.evaluate(() => window.AISystem6DeskIslandsLoaded === true), "the Question Sheet's cells are drawn by the island bundle");
  const cells = await page.evaluate(() => ({
    count: document.querySelector("#question-count").textContent,
    expected: questionSheetCellText(getActiveProject().questionSheet || ""),
  }));
  check(cells.count === cells.expected, "the gap cell says what Writing Flow decided", JSON.stringify(cells));

  // Two photographed notes, through the sheet's own Add Photo path, so the
  // photo strip (the questionSheetPhotos island) is showing.
  await page.evaluate(async () => {
    const make = (color, name) => new Promise((resolve) => {
      const canvas = document.createElement("canvas");
      canvas.width = 64;
      canvas.height = 48;
      const context2d = canvas.getContext("2d");
      context2d.fillStyle = color;
      context2d.fillRect(0, 0, 64, 48);
      canvas.toBlob((blob) => resolve(new File([blob], name, { type: "image/png" })), "image/png");
    });
    await addQuestionSheetPhotoFiles([await make("#c33", "笔记.png"), await make("#36c", "board.png")]);
  });
  await page.waitForFunction(() => document.querySelectorAll("#question-sheet-photos .question-sheet-photo").length === 2, undefined, { timeout: 20_000 });
  check(true, "the photo strip shows the two photographed notes");

  await page.evaluate(() => {
    const field = document.querySelector("#question-sheet-body");
    const shell = field.closest(".mde-surface") || field;
    window.__imeProbe = { field, shell, surface: null, compositionEvents: [], fieldMutations: 0, stripMutations: 0 };
    ["compositionstart", "compositionupdate", "compositionend"].forEach((type) => {
      document.addEventListener(type, (event) => {
        if (type === "compositionstart") window.__imeProbe.surface = event.target;
        window.__imeProbe.compositionEvents.push(`${type}:${event.data}`);
      }, true);
    });
    // Kept so the repaint can take its own records synchronously: the
    // editor's own asynchronous redraws cannot land inside one synchronous
    // block, so what is taken there is what the repaint itself wrote.
    window.__imeProbe.fieldObserver = new MutationObserver((records) => { window.__imeProbe.fieldMutations += records.length; });
    window.__imeProbe.fieldObserver.observe(shell, { attributes: true, childList: true, characterData: true, subtree: true });
    new MutationObserver((records) => { window.__imeProbe.stripMutations += records.length; })
      .observe(document.querySelector('[data-window="questionSheet"] .details-bar'), { childList: true, subtree: true, characterData: true });
    field.focus();
    field.setSelectionRange(field.value.length, field.value.length);
  });
  const cdp = await context.newCDPSession(page);
  await cdp.send("Input.imeSetComposition", { text: "ㄓ", selectionStart: 1, selectionEnd: 1 });
  await cdp.send("Input.imeSetComposition", { text: "中", selectionStart: 1, selectionEnd: 1 });
  const mid = await page.evaluate(() => {
    const field = document.querySelector("#question-sheet-body");
    const surface = window.__imeProbe.surface;
    window.__imeProbe.activeBeforeRepaint = document.activeElement;
    return {
      value: field.value,
      start: field.selectionStart,
      focused: !!surface && window.__imeProbe.shell.contains(surface) && surface.contains(document.getSelection().focusNode),
    };
  });
  check(mid.value.includes("写给谁：中") && mid.focused, "the composing text is on the focused sheet", JSON.stringify(mid));

  // Repaint the cells mid-composition: the save the sheet's input handler
  // runs on every keystroke, then a manuscript renamed meanwhile.
  await page.evaluate(() => {
    const probe = window.__imeProbe;
    // Land the route's own pending 900 ms commit first. It is not this
    // contract's subject, and if it fired between this block and the read it
    // would repaint the title cell from the record after the simulated rename
    // below (the same timing dependence ime-docmap had; the product side is
    // guarded by writing-save-window-safety).
    if (typeof flushWorkingProgress === "function") flushWorkingProgress();
    probe.fieldObserver.takeRecords();
    probe.fieldMutationsBeforeRepaint = probe.fieldMutations;
    probe.stripMutationsBeforeRepaint = probe.stripMutations;
    probe.titleBefore = document.querySelector("#question-manuscript-title").textContent;
    window.AISystem6WritingFlow.savePipelineData();
    updateQuestionSheetManuscriptTitle();
    // A photo removed meanwhile, through the sheet's own removal path: the
    // strip repaints with one thumbnail fewer.
    probe.photosBefore = document.querySelectorAll("#question-sheet-photos .question-sheet-photo").length;
    removeQuestionSheetPhoto(getQuestionSheetPhotos()[0].id);
    probe.photosAfter = document.querySelectorAll("#question-sheet-photos .question-sheet-photo").length;
    // A rename landing from elsewhere, drawn through the same seam.
    paintDeskIsland("statusCell", document.querySelector("#question-manuscript-title"), { text: "改过的题目" });
    window.__imeProbe.syncFieldMutations = window.__imeProbe.fieldObserver.takeRecords().length;
  });
  const afterRepaint = await page.evaluate(() => {
    const field = document.querySelector("#question-sheet-body");
    const probe = window.__imeProbe;
    return {
      sameElement: field === probe.field && probe.surface?.isConnected === true && probe.shell.contains(probe.surface),
      focused: document.activeElement === probe.activeBeforeRepaint && probe.surface.contains(document.getSelection().focusNode),
      value: field.value,
      start: field.selectionStart,
      end: field.selectionEnd,
      fieldMutations: probe.syncFieldMutations,
      stripMutations: probe.stripMutations - probe.stripMutationsBeforeRepaint,
      title: document.querySelector("#question-manuscript-title").textContent,
      titleBefore: probe.titleBefore,
      photos: [probe.photosBefore, probe.photosAfter],
      events: probe.compositionEvents.slice(),
    };
  });
  check(afterRepaint.stripMutations > 0 && afterRepaint.title !== afterRepaint.titleBefore, "the cells did repaint mid-composition (the checks below are not vacuous)", JSON.stringify([afterRepaint.titleBefore, afterRepaint.title]));
  check(afterRepaint.photos[0] === 2 && afterRepaint.photos[1] === 1, "the photo strip repainted mid-composition with one photo removed", JSON.stringify(afterRepaint.photos));
  check(afterRepaint.events[0]?.startsWith("compositionstart"), "a real composition was open when the cells repainted", afterRepaint.events.join(" "));
  check(afterRepaint.sameElement, "the sheet is the same element after the repaint");
  check(afterRepaint.fieldMutations === 0, "the island wrote nothing into the editable surface", String(afterRepaint.fieldMutations));
  check(afterRepaint.focused, "the sheet keeps focus through the repaint");
  check(afterRepaint.value === mid.value && afterRepaint.start === mid.start && afterRepaint.end === mid.start,
    "the in-flight text and the caret are untouched", JSON.stringify(afterRepaint));
  check(!afterRepaint.events.some((event) => event.startsWith("compositionend")), "the repaint did not end the composition", afterRepaint.events.join(" "));

  await cdp.send("Input.imeSetComposition", { text: "中文", selectionStart: 2, selectionEnd: 2 });
  await cdp.send("Input.insertText", { text: "中文" });
  const committed = await page.evaluate(async () => {
    await new Promise((resolve) => setTimeout(resolve, 400));
    const field = document.querySelector("#question-sheet-body");
    return {
      value: field.value,
      events: window.__imeProbe.compositionEvents.slice(),
      count: document.querySelector("#question-count").textContent,
      expectedCount: questionSheetCellText(field.value),
      sheet: getActiveProject()?.questionSheet || "",
      focused: window.__imeProbe.surface.contains(document.getSelection().focusNode),
    };
  });
  check(committed.events.at(-1) === "compositionend:中文" && committed.events.filter((event) => event.startsWith("compositionstart")).length === 1,
    "the input method's commit ended the one composition", committed.events.join(" "));
  check(committed.value === "写给谁：中文", "the committed text, not the reading, is the sheet", JSON.stringify(committed.value));
  check(committed.sheet === "写给谁：中文", "the committed text reached the project's question sheet", JSON.stringify(committed.sheet));
  check(committed.count === committed.expectedCount, "the gap cell describes the committed sheet", JSON.stringify(committed));
  check(committed.focused, "focus is still on the sheet after the commit");
  // The strip's own button, clicked in a real browser, removes the last photo.
  const strip = await page.evaluate(async () => {
    document.querySelector("#question-sheet-photos .question-sheet-photo-remove").click();
    await new Promise((resolve) => setTimeout(resolve, 400));
    const host = document.querySelector("#question-sheet-photos");
    return { left: host.querySelectorAll(".question-sheet-photo").length, hidden: host.classList.contains("is-hidden"), stored: getQuestionSheetPhotos().length };
  });
  check(strip.left === 0 && strip.hidden && strip.stored === 0, "the Remove button on the strip removes the photo and the empty strip hides", JSON.stringify(strip));
  check(errors.length === 0, "no page error during the composition", errors.join(" | "));
  await context.close();
} catch (error) {
  failures.push(String(error?.stack || error));
  console.error(error);
} finally {
  await browser.close();
  await stopProcess(server);
}

if (!checks) failures.push("ran zero checks");
if (failures.length) {
  console.error(`\nime-question-sheet failed: ${failures.length} issue(s).`);
  process.exit(1);
}
console.log(`\nime-question-sheet passed: ${checks} checks.`);
