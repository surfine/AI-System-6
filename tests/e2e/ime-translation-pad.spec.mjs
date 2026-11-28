// Translation Pad IME contract (stack plan P3, ruling 2026-11-17 IME).
//
//   node tests/e2e/ime-translation-pad.spec.mjs   (npm run test:ime runs it with the others)
//
// The Translation Pad's window is TypeScript now, in the lazy islands bundle
// (app/islands/desk-islands.js); features/translation-pad.js installs it and
// registers the application. The pad draws a status line, a target label and
// three buttons, and its two textareas are static index.html markup it may
// read and write but never renders, re-keys or replaces. In a real browser
// with a real input method:
//
//   1. A repaint of every view the window draws -- the status line, the target
//      label and the buttons -- while a composition is in flight leaves the
//      source textarea the same element, unwritten by the repaint, focused,
//      with its in-flight text and caret intact and the composition open.
//   2. After the commit, the committed text is the pad's source and the
//      Translate button is enabled.
//
// The input method is Chromium's own (CDP Input.imeSetComposition /
// Input.insertText). The composition targets #translation-pad-source.

import { chromium } from "@playwright/test";
import { repositoryRoot } from "../../tooling/lib/paths.mjs";
import { startAppServer, stopProcess } from "../../tooling/lib/app-preview-server.mjs";
import { bootApp, dismissGuide } from "./helpers.mjs";

const failures = [];
let checks = 0;
const check = (ok, message, detail = "") => {
  checks += 1;
  if (ok) console.log(`OK  ime-translation-pad: ${message}`);
  else {
    failures.push(message);
    console.error(`NO  ime-translation-pad: ${message}${detail ? ` -- ${detail}` : ""}`);
  }
};

const { child: server, url: baseURL } = await startAppServer(repositoryRoot, { marker: "ime-translation-pad" });
const browser = await chromium.launch();
try {
  const context = await browser.newContext({ baseURL, viewport: { width: 1280, height: 900 } });
  const page = await context.newPage();
  const errors = [];
  page.on("pageerror", (error) => errors.push(String(error?.message || error)));

  await bootApp(page);
  await dismissGuide(page);
  // Open the pad the way the desk does: the boot stub loads the islands
  // bundle and the installer, then the installed open focuses the source.
  await page.evaluate(async () => {
    await openTranslationPad();
  });
  await page.waitForFunction(() => !!window.AISystem6TranslationPad, undefined, { timeout: 20_000 });
  await page.waitForFunction(
    () => !document.querySelector('[data-window="translationPad"]').classList.contains("is-hidden"),
    undefined,
    { timeout: 10_000 },
  );
  check(
    await page.evaluate(() => {
      const source = document.querySelector("#translation-pad-source");
      return !!window.AISystem6TranslationPad
        && source?.tagName === "TEXTAREA"
        && document.querySelector("#translation-pad-result")?.tagName === "TEXTAREA"
        && window.AISystem6TranslationPad.host().element("source") === source;
    }),
    "the installed pad binds the shipped static source and result textareas",
  );

  await page.evaluate(() => {
    const field = document.querySelector("#translation-pad-source");
    field.value = "这是一段需要翻译的文字。";
    field.dispatchEvent(new Event("input", { bubbles: true }));
  });
  const before = await page.evaluate(() => {
    const field = document.querySelector("#translation-pad-source");
    const translate = document.querySelector("#translation-pad-translate");
    return {
      value: field.value,
      translateBlocked: translate.getAttribute("aria-disabled") === "true",
      status: document.querySelector("#translation-pad-status").textContent,
      target: document.querySelector("#translation-pad-target").textContent,
    };
  });
  check(before.translateBlocked === false, "the Translate button is enabled for text that needs translating", JSON.stringify(before));

  await page.evaluate(() => {
    const field = document.querySelector("#translation-pad-source");
    const windowEl = document.querySelector('[data-window="translationPad"]');
    window.__imeProbe = {
      field,
      windowEl,
      surface: null,
      compositionEvents: [],
      fieldMutations: 0,
      chromeMutations: 0,
    };
    ["compositionstart", "compositionupdate", "compositionend"].forEach((type) => {
      document.addEventListener(type, (event) => {
        if (type === "compositionstart") window.__imeProbe.surface = event.target;
        window.__imeProbe.compositionEvents.push(`${type}:${event.data}`);
      }, true);
    });
    // Kept so the repaint can take its own records synchronously: the pad's
    // own input handler cannot land inside one synchronous block, so what is
    // taken there is what the repaint itself wrote.
    window.__imeProbe.fieldObserver = new MutationObserver((records) => {
      window.__imeProbe.fieldMutations += records.length;
    });
    window.__imeProbe.fieldObserver.observe(field, { attributes: true, childList: true, characterData: true, subtree: true });
    window.__imeProbe.chromeObserver = new MutationObserver((records) => {
      window.__imeProbe.chromeMutations += records.length;
    });
    window.__imeProbe.chromeObserver.observe(windowEl.querySelector(".details-bar"), {
      attributes: true,
      childList: true,
      characterData: true,
      subtree: true,
    });
    window.__imeProbe.chromeObserver.observe(windowEl.querySelector(".translation-pad-actions"), {
      attributes: true,
      childList: true,
      characterData: true,
      subtree: true,
    });
    field.focus();
    field.setSelectionRange(field.value.length, field.value.length);
  });
  const cdp = await context.newCDPSession(page);
  await cdp.send("Input.imeSetComposition", { text: "ㄓ", selectionStart: 1, selectionEnd: 1 });
  await cdp.send("Input.imeSetComposition", { text: "中", selectionStart: 1, selectionEnd: 1 });
  const mid = await page.evaluate(() => {
    const field = document.querySelector("#translation-pad-source");
    const probe = window.__imeProbe;
    probe.activeBeforeRepaint = document.activeElement;
    return {
      value: field.value,
      start: field.selectionStart,
      end: field.selectionEnd,
      focused: document.activeElement === field && probe.surface === field,
    };
  });
  check(mid.value.includes("这是一段需要翻译的文字。中") && mid.focused, "the composing text is on the focused source textarea", JSON.stringify(mid));

  // Repaint every view the window draws, mid-composition, through the names
  // the installer put on window: the status line, the target label and the
  // three buttons. The target label changes with the UI language, so this
  // exercises a real repaint rather than a same-value write.
  await page.evaluate(() => {
    const probe = window.__imeProbe;
    probe.fieldObserver.takeRecords();
    probe.chromeObserver.takeRecords();
    probe.fieldMutationsBeforeRepaint = probe.fieldMutations;
    probe.chromeMutationsBeforeRepaint = probe.chromeMutations;
    probe.statusBefore = document.querySelector("#translation-pad-status").textContent;
    probe.targetBefore = document.querySelector("#translation-pad-target").textContent;
    updateTranslationPadButtons();
    translationPadSetStatus("ready");
    const languageBefore = currentLanguage;
    currentLanguage = languageBefore === "zh" ? "en" : "zh";
    syncTranslationPadStateFromInputs();
    probe.targetDuringRepaint = document.querySelector("#translation-pad-target").textContent;
    currentLanguage = languageBefore;
    syncTranslationPadStateFromInputs();
    probe.statusAfter = document.querySelector("#translation-pad-status").textContent;
    probe.targetAfter = document.querySelector("#translation-pad-target").textContent;
    probe.syncFieldMutations = probe.fieldObserver.takeRecords().length;
    probe.syncChromeMutations = probe.chromeObserver.takeRecords().length;
  });
  const afterRepaint = await page.evaluate(() => {
    const field = document.querySelector("#translation-pad-source");
    const probe = window.__imeProbe;
    return {
      sameElement: document.querySelector("#translation-pad-source") === probe.field
        && probe.field.isConnected
        && probe.surface === probe.field,
      focused: document.activeElement === probe.activeBeforeRepaint && document.activeElement === probe.field,
      value: field.value,
      start: field.selectionStart,
      end: field.selectionEnd,
      fieldMutations: probe.syncFieldMutations,
      chromeMutations: probe.syncChromeMutations - probe.chromeMutationsBeforeRepaint,
      statusBefore: probe.statusBefore,
      statusAfter: probe.statusAfter,
      targetBefore: probe.targetBefore,
      targetDuringRepaint: probe.targetDuringRepaint,
      targetAfter: probe.targetAfter,
      events: probe.compositionEvents.slice(),
    };
  });
  check(
    afterRepaint.chromeMutations > 0 && afterRepaint.statusAfter !== afterRepaint.statusBefore,
    "the status line and buttons did repaint mid-composition (the checks below are not vacuous)",
    JSON.stringify([afterRepaint.statusBefore, afterRepaint.statusAfter, afterRepaint.chromeMutations]),
  );
  check(afterRepaint.targetDuringRepaint !== afterRepaint.targetBefore, "the target label repainted mid-composition", JSON.stringify([afterRepaint.targetBefore, afterRepaint.targetDuringRepaint]));
  check(afterRepaint.events[0]?.startsWith("compositionstart"), "a real composition was open when the pad repainted", afterRepaint.events.join(" "));
  check(afterRepaint.sameElement, "the source textarea is the same element after the repaint");
  check(afterRepaint.fieldMutations === 0, "the repaint wrote nothing into the source textarea", String(afterRepaint.fieldMutations));
  check(afterRepaint.focused, "the source textarea keeps focus through the repaint");
  check(afterRepaint.value === mid.value && afterRepaint.start === mid.start && afterRepaint.end === mid.end,
    "the in-flight text and the caret are untouched", JSON.stringify(afterRepaint));
  check(!afterRepaint.events.some((event) => event.startsWith("compositionend")), "the repaint did not end the composition", afterRepaint.events.join(" "));

  await cdp.send("Input.imeSetComposition", { text: "中文", selectionStart: 2, selectionEnd: 2 });
  await cdp.send("Input.insertText", { text: "中文" });
  const committed = await page.evaluate(async () => {
    await new Promise((resolve) => setTimeout(resolve, 400));
    const field = document.querySelector("#translation-pad-source");
    const translate = document.querySelector("#translation-pad-translate");
    return {
      value: field.value,
      hostValue: window.AISystem6TranslationPad.host().element("source").value,
      events: window.__imeProbe.compositionEvents.slice(),
      focused: document.activeElement === field,
      translateBlocked: translate.getAttribute("aria-disabled") === "true"
        || translate.classList.contains("is-disabled")
        || translate.dataset.grayAffordance === "1",
      translateDefault: translate.classList.contains("default"),
    };
  });
  check(committed.events.at(-1) === "compositionend:中文" && committed.events.filter((event) => event.startsWith("compositionstart")).length === 1,
    "the input method's commit ended the one composition", committed.events.join(" "));
  check(committed.value === "这是一段需要翻译的文字。中文", "the committed text, not the reading, is the pad's source", JSON.stringify(committed.value));
  check(committed.hostValue === committed.value, "the pad's own source element holds the committed text", JSON.stringify(committed));
  check(committed.translateBlocked === false, "the Translate button is enabled after the commit", JSON.stringify(committed));
  check(committed.translateDefault === true, "Translate is the default action once there is source and no result");
  check(committed.focused, "focus is still on the source textarea after the commit");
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
  console.error(`\nime-translation-pad failed: ${failures.length} issue(s).`);
  process.exit(1);
}
console.log(`\nime-translation-pad passed: ${checks} checks.`);
