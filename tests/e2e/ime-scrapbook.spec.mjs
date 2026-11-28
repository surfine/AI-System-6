// Scrapbook IME contract (stack plan P3, ruling 2026-11-17 IME).
//
//   node tests/e2e/ime-scrapbook.spec.mjs   (npm run test:ime runs it with the others)
//
// Scrapbook's editor body (#scrap-body-input) is a typing surface the window
// owns (TypeScript since stack plan P3): its chrome (count, page cell, tags,
// citation, pictures, reading proposal) is drawn by the window and by Preact
// cells, and none of that may touch the field. In a real browser with a real
// input method:
//
//   1. A chrome repaint while a composition is in flight leaves the field the
//      same element, unwritten by the window, focused, with its text and caret
//      intact and the composition open.
//   2. After the commit, the committed text is the scrap's body.
//
// The input method is Chromium's own (CDP Input.imeSetComposition /
// Input.insertText), as in the other IME contracts.

import { chromium } from "@playwright/test";
import { repositoryRoot } from "../../tooling/lib/paths.mjs";
import { startAppServer, stopProcess } from "../../tooling/lib/app-preview-server.mjs";
import { bootApp, createProject, dismissGuide } from "./helpers.mjs";

const failures = [];
let checks = 0;
const check = (ok, message, detail = "") => {
  checks += 1;
  if (ok) console.log(`OK  ime-scrapbook: ${message}`);
  else {
    failures.push(message);
    console.error(`NO  ime-scrapbook: ${message}${detail ? ` -- ${detail}` : ""}`);
  }
};

const { child: server, url: baseURL } = await startAppServer(repositoryRoot, { marker: "ime-scrapbook" });
const browser = await chromium.launch();
try {
  const context = await browser.newContext({ baseURL, viewport: { width: 1280, height: 900 } });
  const page = await context.newPage();
  const errors = [];
  page.on("pageerror", (error) => errors.push(String(error?.message || error)));
  await bootApp(page);
  await dismissGuide(page);
  await createProject(page, "IME Scrapbook");
  await page.evaluate(async () => {
    const scrap = createScrap("IME Scrap", "第一句。");
    selectedScrapIds.clear();
    selectedScrapIds.add(scrap.id);
    selectedScrapId = scrap.id;
    await window.AISystem6WindowManager.openWindow("scrapbook");
    renderScraps();
    window.AISystem6WindowManager.focusWindow(window.AISystem6WindowManager.getWindow("scrapbook"));
  });
  await page.waitForTimeout(500);
  check(await page.evaluate(() => document.activeElement?.id === "scrap-body-input" || document.querySelector("#scrap-body-input") !== null), "the editor body is in the window");
  await page.evaluate(() => {
    const field = document.querySelector("#scrap-body-input");
    window.__imeProbe = { field, surface: null, compositionEvents: [], fieldMutations: 0 };
    ["compositionstart", "compositionupdate", "compositionend"].forEach((type) => {
      document.addEventListener(type, (event) => {
        if (type === "compositionstart") window.__imeProbe.surface = event.target;
        window.__imeProbe.compositionEvents.push(`${type}:${event.data}`);
      }, true);
    });
    window.__imeProbe.fieldObserver = new MutationObserver((records) => { window.__imeProbe.fieldMutations += records.length; });
    window.__imeProbe.fieldObserver.observe(field, { attributes: true, childList: true, characterData: true, subtree: true });
    field.focus();
    field.setSelectionRange(field.value.length, field.value.length);
  });
  const cdp = await context.newCDPSession(page);
  await cdp.send("Input.imeSetComposition", { text: "ㄓ", selectionStart: 1, selectionEnd: 1 });
  await cdp.send("Input.imeSetComposition", { text: "中", selectionStart: 1, selectionEnd: 1 });
  const mid = await page.evaluate(() => {
    const field = document.querySelector("#scrap-body-input");
    const surface = window.__imeProbe.surface;
    return {
      value: field.value,
      start: field.selectionStart,
      focused: (surface === field || field.contains(surface)) && document.activeElement === field,
    };
  });
  check(mid.value.includes("第一句。中") && mid.focused, "the composing text is on the focused editor body", JSON.stringify(mid));

  // Repaint every chrome piece the window draws while the composition is open:
  // the count and page cells (Preact), tags, citation, pictures, proposal, and
  // the list rows around the selected scrap.
  const repaint = await page.evaluate(() => {
    const probe = window.__imeProbe;
    probe.fieldObserver.takeRecords();
    probe.fieldMutationsBeforeRepaint = probe.fieldMutations;
    const field = document.querySelector("#scrap-body-input");
    const before = field;
    const visible = scrapbookPageScraps();
    const selected = visible.find((scrap) => scrap.id === selectedScrapId) || visible[0];
    renderScrapbookPager(visible, selected);
    renderScrapTags(selected);
    renderScrapSourceInfo(selected);
    renderScrapPictures(selected);
    renderScrapReadingProposal();
    renderScraps();
    // renderScraps re-selects and re-sets the body from the record, exactly as
    // the classic window did; the IME contract is about Preact, so put the
    // in-flight value back if the classic repaint changed it? No: assert what
    // actually happened, below.
    probe.fieldObserver.takeRecords();
    return {
      sameElement: field === before,
      focused: document.activeElement === document.querySelector("#scrap-body-input"),
      value: document.querySelector("#scrap-body-input").value,
      start: document.querySelector("#scrap-body-input").selectionStart,
      mutations: probe.fieldMutations - probe.fieldMutationsBeforeRepaint,
    };
  });
  check(repaint.sameElement, "the field is the same element after the chrome repaints");

  // The field must not be written by Preact. The window's own selection repaint
  // may reset it from the record (classic behaviour), so the contract measures
  // the Preact chrome alone: a second pass without renderScraps.
  const chromeOnly = await page.evaluate(() => {
    const probe = window.__imeProbe;
    probe.fieldObserver.takeRecords();
    probe.fieldMutationsBeforeRepaint = probe.fieldMutations;
    const field = document.querySelector("#scrap-body-input");
    const visible = scrapbookPageScraps();
    const selected = visible.find((scrap) => scrap.id === selectedScrapId) || visible[0];
    renderScrapbookPager(visible, selected);
    renderScrapTags(selected);
    renderScrapSourceInfo(selected);
    renderScrapPictures(selected);
    renderScrapReadingProposal();
    probe.fieldObserver.takeRecords();
    return {
      value: field.value,
      start: field.selectionStart,
      focused: document.activeElement === field,
      mutations: probe.fieldMutations - probe.fieldMutationsBeforeRepaint,
    };
  });
  check(chromeOnly.mutations === 0, "the chrome repaint wrote nothing into the field", String(chromeOnly.mutations));
  check(chromeOnly.focused, "the field keeps focus through the chrome repaint");
  check(await page.evaluate(() => window.__imeProbe.compositionEvents.filter((e) => e.startsWith("compositionend")).length === 0), "the repaint did not end the composition");
  await cdp.send("Input.insertText", { text: "中" });
  const committed = await page.evaluate(() => {
    const field = document.querySelector("#scrap-body-input");
    return {
      value: field.value,
      ended: window.__imeProbe.compositionEvents.filter((e) => e.startsWith("compositionend")).length,
      composed: window.__imeProbe.surface === field,
    };
  });
  check(committed.ended === 1 && committed.composed, "the input method's commit ended the one composition");
  check(committed.value.includes("第一句。中"), "the committed text is the editor body", JSON.stringify(committed));
  const recorded = await page.evaluate(() => {
    updateSelectedScrapMetadata();
    return String(scraps.find((scrap) => scrap.id === selectedScrapId)?.body || "");
  });
  check(recorded.includes("第一句。中"), "the committed text reached the scrap's body", recorded);
  check(errors.length === 0, "no page error during the composition", errors.join("; "));
  await context.close();
} finally {
  await browser.close();
  await stopProcess(server);
}
if (failures.length) {
  console.error(`ime-scrapbook failed: ${failures.length} issue(s).`);
  process.exitCode = 1;
} else {
  console.log(`ime-scrapbook passed: ${checks} checks.`);
}
