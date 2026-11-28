// DocMap IME contract (stack plan P3, ruling 2026-11-17 IME).
//
//   node tests/e2e/ime-docmap.spec.mjs   (npm run test:ime runs it with the others)
//
// DocMap's picture-reading proposal is a typing surface the window owns
// (TypeScript since stack plan P3): the window shows the reading in
// #docmap-picture-reading-text and the writer corrects it before anything is
// mapped. It is never drawn, replaced or written by Preact, and a repaint of
// every view the window draws must leave it alone. In a real browser with a
// real input method:
//
//   1. A window repaint while a composition is in flight leaves the field the
//      same element, unwritten, focused, with its in-flight text and caret
//      intact and the composition still open.
//   2. After the commit, the committed text is the field, and it is what
//      "Map This" would read.
//
// The input method is Chromium's own (CDP Input.imeSetComposition /
// Input.insertText), as in the other IME contracts.

import { chromium } from "@playwright/test";
import { repositoryRoot } from "../../tooling/lib/paths.mjs";
import { startAppServer, stopProcess } from "../../tooling/lib/app-preview-server.mjs";
import { bootApp, createProject, dismissGuide, enterWritingStudio } from "./helpers.mjs";

const failures = [];
let checks = 0;
const check = (ok, message, detail = "") => {
  checks += 1;
  if (ok) console.log(`OK  ime-docmap: ${message}`);
  else {
    failures.push(message);
    console.error(`NO  ime-docmap: ${message}${detail ? ` -- ${detail}` : ""}`);
  }
};

const { child: server, url: baseURL } = await startAppServer(repositoryRoot, { marker: "ime-docmap" });
const browser = await chromium.launch();
try {
  const context = await browser.newContext({ baseURL, viewport: { width: 1280, height: 900 } });
  const page = await context.newPage();
  const errors = [];
  page.on("pageerror", (error) => errors.push(String(error?.message || error)));
  await bootApp(page);
  await dismissGuide(page);
  await createProject(page, "IME DocMap");
  await enterWritingStudio(page);
  // The route's own delayed save is not this contract's subject: the 900 ms
  // commit used to land between the focus steps below and made the result
  // depend on timing. Land any pending commit now; a background save must not
  // touch windows at all, and that promise has its own contract
  // (tests/features/writing-save-window-safety.test.mjs).
  await page.evaluate(() => {
    if (typeof flushWorkingProgress === "function") flushWorkingProgress();
  });
  await page.waitForTimeout(200);
  await page.evaluate(() => window.AISystem6WindowManager.openWindow("docMap"));
  await page.waitForFunction(() => window.AISystem6DocMapLoaded === true && typeof showDocMapPictureReading === "function", undefined, { timeout: 20_000 });
  // The proposal a picture's reading leaves on screen; the field is the
  // writer's to correct before Map This.
  // A map first: the window must be the active one for its field to take
  // focus, and the repaint below then changes the canvas it draws.
  await page.evaluate(() => {
    showDocMap({
      kind: "docMap",
      title: "IME Map",
      sourceLabel: "IME Source",
      sourceScope: "reader",
      sourceMeta: { rangeMode: "source", fileName: "ime.md" },
      central: { id: "central", title: "IME Map", summary: "Root", kind: "central" },
      nodes: [
        { id: "central", title: "IME Map", summary: "Root", kind: "central", level: 0 },
        { id: "n1", title: "Alpha", summary: "Alpha summary", kind: "branch", level: 1 },
      ],
      edges: [{ from: "central", to: "n1" }],
      layout: "right",
    }, { focus: true });
  });
  await page.waitForTimeout(600);
  await page.evaluate(() => {
    showDocMapPictureReading({ name: "whiteboard.png" }, "白板上的第一句。");
    const field = document.querySelector("#docmap-picture-reading-text");
    field.focus();
    field.setSelectionRange(field.value.length, field.value.length);
  });
  check(await page.evaluate(() => !document.querySelector("#docmap-picture-reading").classList.contains("is-hidden")), "the picture reading shows as a proposal");
  check(await page.evaluate(() => document.activeElement?.id === "docmap-picture-reading-text"), "the proposal field is focused");

  await page.evaluate(() => {
    const field = document.querySelector("#docmap-picture-reading-text");
    window.__imeProbe = { field, surface: null, compositionEvents: [], fieldMutations: 0, viewMutations: 0 };
    ["compositionstart", "compositionupdate", "compositionend"].forEach((type) => {
      document.addEventListener(type, (event) => {
        if (type === "compositionstart") window.__imeProbe.surface = event.target;
        window.__imeProbe.compositionEvents.push(`${type}:${event.data}`);
      }, true);
    });
    window.__imeProbe.fieldObserver = new MutationObserver((records) => { window.__imeProbe.fieldMutations += records.length; });
    window.__imeProbe.fieldObserver.observe(field, { attributes: true, childList: true, characterData: true, subtree: true });
    window.__imeProbe.viewObserver = new MutationObserver((records) => { window.__imeProbe.viewMutations += records.length; });
    window.__imeProbe.viewObserver.observe(document.querySelector("#docmap-tree"), { childList: true, subtree: true, characterData: true });
    field.focus();
    field.setSelectionRange(field.value.length, field.value.length);
  });
  const cdp = await context.newCDPSession(page);
  await cdp.send("Input.imeSetComposition", { text: "ㄓ", selectionStart: 1, selectionEnd: 1 });
  await cdp.send("Input.imeSetComposition", { text: "中", selectionStart: 1, selectionEnd: 1 });
  const mid = await page.evaluate(() => {
    const field = document.querySelector("#docmap-picture-reading-text");
    const surface = window.__imeProbe.surface;
    return {
      value: field.value,
      start: field.selectionStart,
      focused: (surface === field || field.contains(surface)) && document.activeElement === field,
    };
  });
  check(mid.value.includes("白板上的第一句。中") && mid.focused, "the composing text is on the focused proposal field", JSON.stringify(mid));

  // Repaint every view the window draws with Preact/its own renderers: the map
  // chrome, the tabs, the layout buttons, the node strip and the tree.
  const repaint = await page.evaluate(() => {
    const probe = window.__imeProbe;
    probe.fieldObserver.takeRecords();
    probe.viewObserver.takeRecords();
    probe.fieldMutationsBeforeRepaint = probe.fieldMutations;
    const field = document.querySelector("#docmap-picture-reading-text");
    const before = field;
    renderDocMapTabs();
    syncDocMapLayoutControls();
    syncDocMapHandoffActions({ hasMap: false });
    syncDocMapEmptyMarker(false);
    renderDocMapNodeStrip();
    renderDocMap();
    const viewRecords = probe.viewObserver.takeRecords();
    probe.fieldObserver.takeRecords();
    return {
      sameElement: document.querySelector("#docmap-picture-reading-text") === before,
      focused: document.activeElement === field,
      value: field.value,
      start: field.selectionStart,
      mutations: probe.fieldMutations - probe.fieldMutationsBeforeRepaint,
      viewMutations: viewRecords.length,
    };
  });
  check(repaint.sameElement, "the field is the same element after the window repaints");
  check(repaint.mutations === 0, "the repaint wrote nothing into the field", String(repaint.mutations));
  check(repaint.viewMutations > 0, "the repaint did write the window's own views (the check is not vacuous)", String(repaint.viewMutations));
  check(repaint.focused, "the field keeps focus through the repaint");
  check(repaint.value === mid.value && repaint.start === mid.start, "the in-flight text and caret are untouched", JSON.stringify(repaint));
  check(await page.evaluate(() => window.__imeProbe.compositionEvents.filter((e) => e.startsWith("compositionend")).length === 0), "the repaint did not end the composition");
  await cdp.send("Input.insertText", { text: "中" });
  const committed = await page.evaluate(() => {
    const field = document.querySelector("#docmap-picture-reading-text");
    return {
      value: field.value,
      focused: document.activeElement === field,
      ended: window.__imeProbe.compositionEvents.filter((e) => e.startsWith("compositionend")).length,
      composed: window.__imeProbe.surface === field,
    };
  });
  check(committed.ended === 1 && committed.composed, "the input method's commit ended the one composition");
  check(committed.value.includes("白板上的第一句。中"), "the committed text is the proposal field", JSON.stringify(committed));
  // What Map This would read is the corrected field, not the model's original.
  const corrected = await page.evaluate(() => {
    const field = document.querySelector("#docmap-picture-reading-text");
    return String(field?.value ?? "").trim();
  });
  check(corrected.endsWith("白板上的第一句。中"), "Map This would read the writer's corrected text", corrected);
  check(errors.length === 0, "no page error during the composition", errors.join("; "));
  await context.close();
} finally {
  await browser.close();
  await stopProcess(server);
}
if (failures.length) {
  console.error(`ime-docmap failed: ${failures.length} issue(s).`);
  process.exitCode = 1;
} else {
  console.log(`ime-docmap passed: ${checks} checks.`);
}
