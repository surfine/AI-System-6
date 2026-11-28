// TeachText IME contract (stack plan P3, ruling 2026-11-17 IME).
//
//   node tests/e2e/ime-teachtext.spec.mjs   (npm run test:ime runs it with the others)
//
// TeachText's desk-strip cells (mode, source, selection, export) are drawn with
// Preact by the TeachText window itself (TypeScript since stack plan P3), from
// its own eager bundle (app/islands/desk-teachtext.js, inside the boot bundle);
// the island bundle stays lazy. Those cells change while the writer types, so
// they are the chrome an input method has to survive. The page itself stays the one
// editable owner, the writing editor over #teachtext-body. In a real browser
// with a real input method:
//
//   1. A desk-strip repaint while a composition is in flight leaves the page's
//      surface the same element, unwritten by Preact, focused, with its
//      in-flight text and caret intact and the composition still open.
//   2. After the commit, the committed text is the page, and the strip
//      describes it.
//
// The input method is Chromium's own (CDP Input.imeSetComposition /
// Input.insertText). The page is a CodeMirror view: composition targets its
// .cm-content, so that is the surface watched, not the textarea it mirrors.

import { chromium } from "@playwright/test";
import { repositoryRoot } from "../../tooling/lib/paths.mjs";
import { startAppServer, stopProcess } from "../../tooling/lib/app-preview-server.mjs";
import { bootApp, dismissGuide, openWindow } from "./helpers.mjs";

const failures = [];
let checks = 0;
const check = (ok, message, detail = "") => {
  checks += 1;
  if (ok) console.log(`OK  ime-teachtext: ${message}`);
  else {
    failures.push(message);
    console.error(`NO  ime-teachtext: ${message}${detail ? ` -- ${detail}` : ""}`);
  }
};

const { child: server, url: baseURL } = await startAppServer(repositoryRoot, { marker: "ime-teachtext" });
const browser = await chromium.launch();
try {
  const context = await browser.newContext({ baseURL, viewport: { width: 1280, height: 900 } });
  const page = await context.newPage();
  const errors = [];
  page.on("pageerror", (error) => errors.push(String(error?.message || error)));

  await bootApp(page);
  await dismissGuide(page);
  await openWindow(page, "teachText");
  // Two documents at least, so the shared tab rail (the tdiTabs island) shows.
  await page.evaluate(async () => {
    newTextDocument();
    await new Promise((resolve) => setTimeout(resolve, 300));
    newTextDocument();
    await new Promise((resolve) => setTimeout(resolve, 300));
  });
  await page.waitForFunction(() => document.querySelectorAll("#teachtext-tabs .tdi-tab").length >= 2);
  check(await page.evaluate(() => !document.querySelector("#teachtext-tabs").classList.contains("is-hidden")), "the tab rail shows the open documents");
  // The strip is drawn in the task that decided it: no lazy bundle to wait for.
  const strip = await page.evaluate(() => {
    const field = document.querySelector("#teachtext-body");
    field.value = "第一句。";
    field.dispatchEvent(new Event("input", { bubbles: true }));
    const cell = document.querySelector("#teachtext-source-count");
    return { text: cell.textContent, expected: teachTextSourceStateLabel(teachTextBodyInput.value) };
  });
  check(
    await page.evaluate(() => typeof setTeachTextStatus === "function" && !document.querySelector('script[src*="desk-teachtext"]')),
    "TeachText's desk strip is drawn by its window, from the boot bundle",
  );
  check(strip.text === strip.expected, "the source cell says what TeachText decided", JSON.stringify(strip));

  await page.evaluate(() => {
    const field = document.querySelector("#teachtext-body");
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
      .observe(document.querySelector(".teachtext-desk-strip"), { childList: true, subtree: true, characterData: true });
    field.focus();
    field.setSelectionRange(field.value.length, field.value.length);
  });
  const cdp = await context.newCDPSession(page);
  await cdp.send("Input.imeSetComposition", { text: "ㄓ", selectionStart: 1, selectionEnd: 1 });
  await cdp.send("Input.imeSetComposition", { text: "中", selectionStart: 1, selectionEnd: 1 });
  const mid = await page.evaluate(() => {
    const field = document.querySelector("#teachtext-body");
    const surface = window.__imeProbe.surface;
    window.__imeProbe.activeBeforeRepaint = document.activeElement;
    return {
      value: field.value,
      start: field.selectionStart,
      focused: !!surface && window.__imeProbe.shell.contains(surface) && surface.contains(document.getSelection().focusNode),
    };
  });
  check(mid.value.includes("第一句。中") && mid.focused, "the composing text is on the focused page", JSON.stringify(mid));

  // Repaint the strip mid-composition with a state that changes its words:
  // an export just happened.
  await page.evaluate(() => {
    const probe = window.__imeProbe;
    probe.fieldObserver.takeRecords();
    probe.fieldMutationsBeforeRepaint = probe.fieldMutations;
    probe.stripMutationsBeforeRepaint = probe.stripMutations;
    teachTextLastExportKind = "markdown";
    teachTextLastExportAt = new Date().toISOString();
    teachTextLastExportSnapshot = "";
    updateTeachTextDeskState();
    updateTeachTextBoundaries();
    // Every other view the window draws with Preact: the title cell and the
    // Picture Album's rows (template section 4).
    syncTeachTextWindowTitle();
    renderTeachTextImageAttachments();
    // And the tab rail, rows and all.
    probe.railRowsBefore = [...document.querySelectorAll("#teachtext-tabs .tdi-tab")];
    renderTeachTextTabs();
    window.__imeProbe.syncFieldMutations = window.__imeProbe.fieldObserver.takeRecords().length;
  });
  const afterRepaint = await page.evaluate(() => {
    const field = document.querySelector("#teachtext-body");
    const probe = window.__imeProbe;
    return {
      sameElement: field === probe.field && probe.surface?.isConnected === true && probe.shell.contains(probe.surface),
      focused: document.activeElement === probe.activeBeforeRepaint && probe.surface.contains(document.getSelection().focusNode),
      value: field.value,
      start: field.selectionStart,
      end: field.selectionEnd,
      fieldMutations: probe.syncFieldMutations,
      stripMutations: probe.stripMutations - probe.stripMutationsBeforeRepaint,
      exportCell: document.querySelector("#teachtext-export-state").textContent,
      events: probe.compositionEvents.slice(),
    };
  });
  check(afterRepaint.stripMutations > 0 && afterRepaint.exportCell !== "", "the strip did repaint mid-composition (the checks below are not vacuous)", afterRepaint.exportCell);
  check(afterRepaint.events[0]?.startsWith("compositionstart"), "a real composition was open when the strip repainted", afterRepaint.events.join(" "));
  check(afterRepaint.sameElement, "the page is the same element after the repaint");
  check(afterRepaint.fieldMutations === 0, "the strip repaint (Preact) wrote nothing into the editable surface", String(afterRepaint.fieldMutations));
  check(afterRepaint.focused, "the page keeps focus through the repaint");
  check(afterRepaint.value === mid.value && afterRepaint.start === mid.start && afterRepaint.end === mid.start,
    "the in-flight text and the caret are untouched", JSON.stringify(afterRepaint));
  check(!afterRepaint.events.some((event) => event.startsWith("compositionend")), "the repaint did not end the composition", afterRepaint.events.join(" "));

  await cdp.send("Input.imeSetComposition", { text: "中文", selectionStart: 2, selectionEnd: 2 });
  await cdp.send("Input.insertText", { text: "中文" });
  const committed = await page.evaluate(async () => {
    await new Promise((resolve) => setTimeout(resolve, 400));
    const field = document.querySelector("#teachtext-body");
    return {
      value: field.value,
      events: window.__imeProbe.compositionEvents.slice(),
      source: document.querySelector("#teachtext-source-count").textContent,
      expectedSource: teachTextSourceStateLabel(field.value),
      exportCell: document.querySelector("#teachtext-export-state").textContent,
      expectedExport: tr("teachtext_export_stale", tr("teachtext_export_markdown"), formatTeachTextExportTime(teachTextLastExportAt)),
      focused: window.__imeProbe.surface.contains(document.getSelection().focusNode),
    };
  });
  check(committed.events.at(-1) === "compositionend:中文" && committed.events.filter((event) => event.startsWith("compositionstart")).length === 1,
    "the input method's commit ended the one composition", committed.events.join(" "));
  check(committed.value === "第一句。中文", "the committed text, not the reading, is the page", JSON.stringify(committed.value));
  check(committed.source === committed.expectedSource, "the source cell describes the committed page", JSON.stringify(committed));
  check(committed.exportCell === committed.expectedExport, "and the export cell says the export is now behind the page", JSON.stringify(committed));
  check(committed.focused, "focus is still on the page after the commit");

  // The rail's own gestures, through the island, in a real browser.
  const rail = await page.evaluate(async () => {
    const tabs = () => [...document.querySelectorAll("#teachtext-tabs .tdi-tab")];
    const ids = () => tabs().map((tab) => tab.dataset.documentTabId);
    const sameRows = tabs().every((tab, index) => tab === window.__imeProbe.railRowsBefore[index]);
    const before = ids();
    const active = document.querySelector("#teachtext-tabs .tdi-tab.is-active");
    const activeIndex = before.indexOf(active.dataset.documentTabId);
    active.dispatchEvent(new KeyboardEvent("keydown", { key: activeIndex > 0 ? "ArrowLeft" : "ArrowRight", altKey: true, bubbles: true }));
    await new Promise((resolve) => setTimeout(resolve, 300));
    const afterMove = ids();
    const other = tabs().find((tab) => !tab.classList.contains("is-active"));
    const otherId = other.dataset.documentTabId;
    other.click();
    await new Promise((resolve) => setTimeout(resolve, 400));
    const nowActive = document.querySelector("#teachtext-tabs .tdi-tab.is-active")?.dataset.documentTabId;
    return { sameRows, before, afterMove, moved: active.dataset.documentTabId, otherId, nowActive };
  });
  check(rail.sameRows, "the rail repaint mid-composition kept the same tab rows (keyed, in place)");
  check(JSON.stringify(rail.afterMove) !== JSON.stringify(rail.before) && rail.afterMove.length === rail.before.length,
    "Alt+arrow on the rail moves the tab one place", JSON.stringify(rail));
  check(rail.nowActive === rail.otherId, "clicking another tab opens that document", JSON.stringify(rail));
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
  console.error(`\nime-teachtext failed: ${failures.length} issue(s).`);
  process.exit(1);
}
console.log(`\nime-teachtext passed: ${checks} checks.`);
