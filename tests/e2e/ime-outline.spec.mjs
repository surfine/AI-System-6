// Outline IME contract (stack plan P3, ruling 2026-11-17 IME).
//
//   node tests/e2e/ime-outline.spec.mjs        (npm run test:ime)
//
// The Outline's list view is a Preact island (apps/desktop/app/windows); the
// outline text beside it stays the phase's one editable owner, an uncontrolled
// <textarea> the classic module keeps. The plan calls a window "migrated" only
// when this holds in a real browser with a real input method:
//
//   1. Composition in the outline text is never disturbed by the island:
//      a tree repaint while a composition is in flight leaves the textarea
//      the same element, focused, with its in-flight text and caret intact,
//      and the composition still open.
//   2. Preact never writes the editable surface: the island only ever touches
//      #outline-tree.
//   3. After the composition commits, the committed text is the document:
//      the textarea, project.outline and the tree all carry it.
//
// The input method is Chromium's own (CDP Input.imeSetComposition /
// Input.insertText), which raises the real compositionstart/update/end and
// beforeinput/input events with isComposing set, not synthetic DOM events.

import { chromium } from "@playwright/test";
import { repositoryRoot } from "../../tooling/lib/paths.mjs";
import { startAppServer, stopProcess } from "../../tooling/lib/app-preview-server.mjs";
import { bootApp, createProject, dismissGuide, enterWritingStudio, openWindow } from "./helpers.mjs";

const failures = [];
let checks = 0;
const check = (ok, message, detail = "") => {
  checks += 1;
  if (ok) console.log(`OK  ime-outline: ${message}`);
  else {
    failures.push(message);
    console.error(`NO  ime-outline: ${message}${detail ? ` -- ${detail}` : ""}`);
  }
};

const { child: server, url: baseURL } = await startAppServer(repositoryRoot, { marker: "ime-outline" });
const browser = await chromium.launch();
try {
  const context = await browser.newContext({ baseURL, viewport: { width: 1280, height: 900 } });
  const page = await context.newPage();
  const errors = [];
  page.on("pageerror", (error) => errors.push(String(error?.message || error)));

  await bootApp(page);
  await dismissGuide(page);
  await createProject(page, "IME Outline");
  await enterWritingStudio(page);
  await openWindow(page, "outline");

  // A known outline. The list view and the text are two views of one
  // document, one shown at a time: open the list once so the island mounts,
  // then go back to the text, which is where a writer types.
  await page.evaluate(() => {
    const field = document.querySelector("#outline-content");
    field.value = "## 第一节\n\n## 第二节\n";
    field.dispatchEvent(new Event("input", { bubbles: true }));
    setOutlineTreeOpen(true, { remember: false, focus: false });
  });
  await page.waitForFunction(() => document.querySelectorAll("#outline-tree [data-outline-id]").length === 2);
  // Draw the board once too (two cards), then go back to the text.
  await page.evaluate(() => { setOutlineCardsOpen(true, { remember: false, focus: false }); setOutlineCardsOpen(false, { remember: false, focus: false }); });
  await page.evaluate(() => setOutlineTreeOpen(false, { remember: false, focus: true }));
  check(await page.evaluate(() => window.AISystem6DeskIslandsLoaded === true), "the Outline's list view is drawn by the island bundle");

  // Watch every DOM write: the island must never touch the editable surface.
  // The outline text is the #outline-content document seen through the
  // writing editor (a CodeMirror view whose .cm-content takes the keystrokes
  // and the composition; the textarea carries the value). The whole editor
  // shell is watched, so a write to either counts.
  await page.evaluate(() => {
    const field = document.querySelector("#outline-content");
    const shell = outlineEditorShell();
    window.__imeProbe = { field, shell, surface: null, compositionEvents: [], fieldMutations: 0, treeMutations: 0 };
    // Recorded at the document in the capture phase: before any listener the
    // editor itself installs on its surface can stop it.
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
    window.__imeProbe.boardMutations = 0;
    new MutationObserver((records) => { window.__imeProbe.boardMutations += records.length; })
      .observe(document.querySelector("#outline-cards"), { childList: true, subtree: true, characterData: true, attributes: true });
    new MutationObserver((records) => { window.__imeProbe.treeMutations += records.length; })
      .observe(document.querySelector("#outline-tree"), { childList: true, subtree: true, characterData: true, attributes: true });
  });

  // Put the caret at the end of the first heading and start composing there.
  await page.evaluate(() => {
    const field = document.querySelector("#outline-content");
    field.focus();
    // The end of the first heading's title, before its stable id ({#…}).
    const line = field.value.split("\n")[0];
    const at = line.includes(" {#") ? line.indexOf(" {#") : line.length;
    field.setSelectionRange(at, at);
  });
  const cdp = await context.newCDPSession(page);
  await cdp.send("Input.imeSetComposition", { text: "ㄓ", selectionStart: 1, selectionEnd: 1 });
  await cdp.send("Input.imeSetComposition", { text: "中", selectionStart: 1, selectionEnd: 1 });

  const mid = await page.evaluate(() => {
    const field = document.querySelector("#outline-content");
    const surface = window.__imeProbe.surface;
    window.__imeProbe.activeBeforeRepaint = document.activeElement;
    return {
      value: field.value,
      start: field.selectionStart,
      focused: !!surface && window.__imeProbe.shell.contains(surface) && surface.contains(document.getSelection().focusNode),
    };
  });
  const firstLine = (value) => value.split("\n")[0].replace(/\s*\{#[0-9a-f]+\}$/, "");
  check(firstLine(mid.value) === "## 第一节中" && mid.focused, "the composing text is in the focused outline text", JSON.stringify(mid));

  // Repaint the tree in the middle of the composition, the way any route
  // command or Working Session restore would.
  await page.evaluate(() => {
    window.__imeProbe.fieldObserver.takeRecords();
    window.__imeProbe.fieldMutationsBeforeRepaint = window.__imeProbe.fieldMutations;
    window.__imeProbe.treeMutationsBeforeRepaint = window.__imeProbe.treeMutations;
    selectOutlineTreeRow(document.querySelectorAll("#outline-tree [data-outline-id]")[1].dataset.outlineId);
    renderOutlineTree();
    updateOutlineSectionStatus(getProjectOutlineSections(getActiveProject()));
    // The card board (the outlineCards island), hidden behind the text but
    // painted all the same.
    window.__imeProbe.boardMutationsBefore = window.__imeProbe.boardMutations;
    selectOutlineCard(document.querySelectorAll("#outline-cards [data-outline-card-id]")[1]?.dataset.outlineCardId || "");
    window.__imeProbe.syncFieldMutations = window.__imeProbe.fieldObserver.takeRecords().length;
  });
  const afterRepaint = await page.evaluate(() => {
    const field = document.querySelector("#outline-content");
    const probe = window.__imeProbe;
    return {
      sameElement: field === probe.field && probe.surface?.isConnected === true && probe.shell.contains(probe.surface),
      focused: document.activeElement === probe.activeBeforeRepaint && probe.surface.contains(document.getSelection().focusNode),
      value: field.value,
      start: field.selectionStart,
      end: field.selectionEnd,
      fieldMutations: probe.syncFieldMutations,
      boardMutations: probe.boardMutations - probe.boardMutationsBefore,
      treeMutations: probe.treeMutations - probe.treeMutationsBeforeRepaint,
      events: probe.compositionEvents.slice(),
    };
  });
  check(afterRepaint.treeMutations > 0 && afterRepaint.boardMutations > 0, "the tree and the card board did repaint mid-composition (the checks below are not vacuous)", JSON.stringify(afterRepaint));
  check(afterRepaint.sameElement, "the outline text is the same element after the repaint");
  check(afterRepaint.fieldMutations === 0, "the island wrote nothing into the editable surface", String(afterRepaint.fieldMutations));
  check(afterRepaint.focused, "the outline text keeps focus through the repaint");
  check(afterRepaint.value === mid.value && afterRepaint.start === mid.start && afterRepaint.end === mid.start,
    "the in-flight text and the caret are untouched", JSON.stringify(afterRepaint));
  check(afterRepaint.events[0]?.startsWith("compositionstart"), "a real composition was open when the tree repainted", afterRepaint.events.join(" "));
  check(!afterRepaint.events.some((event) => event.startsWith("compositionend")),
    "the repaint did not end the composition", afterRepaint.events.join(" "));

  // Keep composing after the repaint, then commit.
  await cdp.send("Input.imeSetComposition", { text: "中文", selectionStart: 2, selectionEnd: 2 });
  await cdp.send("Input.insertText", { text: "中文" });
  const committed = await page.evaluate(async () => {
    const field = document.querySelector("#outline-content");
    await new Promise((resolve) => setTimeout(resolve, 400));
    const focusedAfterCommit = window.__imeProbe.surface.contains(document.getSelection().focusNode);
    const value = field.value;
    setOutlineTreeOpen(true, { remember: false, focus: false });
    return {
      value,
      events: window.__imeProbe.compositionEvents.slice(),
      outline: getActiveProject()?.outline || "",
      titles: [...document.querySelectorAll("#outline-tree .outline-tree-title")].map((node) => node.textContent),
      focused: focusedAfterCommit,
    };
  });
  check(committed.events.at(-1) === "compositionend:中文" && committed.events.filter((event) => event.startsWith("compositionstart")).length === 1, "the input method's commit ended the composition", committed.events.join(" "));
  check(firstLine(committed.value) === "## 第一节中文" && !committed.value.includes("ㄓ"),
    "the committed text, not the reading, is in the outline text", JSON.stringify(committed.value));
  check(committed.outline.includes("## 第一节中文"), "the committed text reached the project's outline", JSON.stringify(committed.outline));
  check(committed.titles[0] === "第一节中文", "and the list view shows it", committed.titles.join(" | "));
  check(committed.focused, "focus is still in the outline text after the commit");
  // The board's own gesture, through the island, in a real browser: a click
  // on a card selects it.
  const board = await page.evaluate(async () => {
    setOutlineCardsOpen(true, { remember: false, focus: false });
    await new Promise((resolve) => setTimeout(resolve, 200));
    const cards = [...document.querySelectorAll("#outline-cards [data-outline-card-id]")];
    const target = cards.find((card) => card.getAttribute("aria-selected") !== "true");
    target.dispatchEvent(new PointerEvent("pointerdown", { bubbles: true, button: 0, pointerId: 1, isPrimary: true }));
    target.dispatchEvent(new PointerEvent("pointerup", { bubbles: true, button: 0, pointerId: 1, isPrimary: true }));
    target.click();
    await new Promise((resolve) => setTimeout(resolve, 200));
    return { id: target.dataset.outlineCardId, pressed: document.querySelector(`#outline-cards [data-outline-card-id="${CSS.escape(target.dataset.outlineCardId)}"]`)?.getAttribute("aria-selected"), titles: cards.map((card) => card.querySelector(".outline-card-title")?.textContent) };
  });
  check(board.pressed === "true", "clicking a card on the board selects it", JSON.stringify(board));
  // The board is a listbox: one tab stop, and the arrow keys move the
  // selection and the focus through the cards in record order.
  const listbox = await page.evaluate(() => {
    const host = document.querySelector("#outline-cards");
    const cards = [...host.querySelectorAll("[data-outline-card-id]")];
    return { role: host.getAttribute("role"), roles: cards.map((card) => card.getAttribute("role")), stops: cards.filter((card) => card.tabIndex === 0).length };
  });
  check(listbox.role === "listbox" && listbox.roles.every((role) => role === "option") && listbox.stops === 1,
    "the board is a listbox of option cards with one tab stop", JSON.stringify(listbox));
  await page.focus("#outline-cards [data-outline-card-id][tabindex='0']");
  await page.keyboard.press("Home");
  await page.keyboard.press("ArrowRight");
  const keyed = await page.evaluate(() => {
    const cards = [...document.querySelectorAll("#outline-cards [data-outline-card-id]")];
    const focused = document.activeElement?.closest?.("[data-outline-card-id]");
    return { index: cards.indexOf(focused), selected: focused?.getAttribute("aria-selected"), stop: focused?.tabIndex, others: cards.filter((card) => card !== focused).every((card) => card.getAttribute("aria-selected") === "false" && card.tabIndex === -1) };
  });
  check(keyed.index === 1 && keyed.selected === "true" && keyed.stop === 0 && keyed.others,
    "Home then ArrowRight selects and focuses the second card", JSON.stringify(keyed));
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
  console.error(`\nime-outline failed: ${failures.length} issue(s).`);
  process.exit(1);
}
console.log(`\nime-outline passed: ${checks} checks.`);
