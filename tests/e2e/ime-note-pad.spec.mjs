// Note Pad IME contract (stack plan P3, ruling 2026-11-17 IME).
//
//   node tests/e2e/ime-note-pad.spec.mjs   (npm run test:ime runs it with the others)
//
// The Note Pad window is TypeScript now, in the lazy small-windows bundle
// (app/islands/desk-small-windows.js); features/teachtext-accessories.js keeps the
// shared helpers and the application registration. The pad's slip textarea is
// a typing surface the window may read and write but never renders, re-keys or
// replaces. In a real browser with a real input method:
//
//   1. A repaint of every view the window draws -- the slip label, the
//      destination label and the Send state -- while a composition is in
//      flight leaves the slip the same element, unwritten by the repaint,
//      focused, with its in-flight text and caret intact and the composition
//      open.
//   2. After the commit, the committed text is the slip's text in the desk
//      settings and the Send button is usable.
//
// The input method is Chromium's own (CDP Input.imeSetComposition /
// Input.insertText). The composition targets #note-pad-text.

import { chromium } from "@playwright/test";
import { repositoryRoot } from "../../tooling/lib/paths.mjs";
import { startAppServer, stopProcess } from "../../tooling/lib/app-preview-server.mjs";
import { bootApp, dismissGuide } from "./helpers.mjs";

const failures = [];
let checks = 0;
const check = (ok, message, detail = "") => {
  checks += 1;
  if (ok) console.log(`OK  ime-note-pad: ${message}`);
  else {
    failures.push(message);
    console.error(`NO  ime-note-pad: ${message}${detail ? ` -- ${detail}` : ""}`);
  }
};

const { child: server, url: baseURL } = await startAppServer(repositoryRoot, { marker: "ime-note-pad" });
const browser = await chromium.launch();
try {
  const context = await browser.newContext({ baseURL, viewport: { width: 1280, height: 900 } });
  const page = await context.newPage();
  const errors = [];
  page.on("pageerror", (error) => errors.push(String(error?.message || error)));

  await bootApp(page);
  await dismissGuide(page);
  await page.evaluate(async () => {
    // Note Pad is lazy: the open loads its bundle before the names below exist.
    await window.AISystem6WindowManager.openWindow("notePad");
    mountNotePadRuntime();
    renderNotePadPage();
  });
  await page.waitForFunction(
    () => {
      const win = document.querySelector('[data-window="notePad"]');
      return !!win && !win.classList.contains("is-hidden");
    },
    undefined,
    { timeout: 10_000 },
  );
  check(
    await page.evaluate(() => {
      const field = document.querySelector("#note-pad-text");
      window.__imeProbe = { field };
      field.focus();
      field.setSelectionRange(field.value.length, field.value.length);
      return field.tagName === "TEXTAREA" && field === notePadTextInput;
    }),
    "the installed pad binds the shipped slip textarea",
  );

  await page.evaluate(() => {
    const field = document.querySelector("#note-pad-text");
    const windowEl = document.querySelector('[data-window="notePad"]');
    const probe = window.__imeProbe;
    probe.surface = null;
    probe.compositionEvents = [];
    probe.fieldMutations = 0;
    ["compositionstart", "compositionupdate", "compositionend"].forEach((type) => {
      document.addEventListener(
        type,
        (event) => {
          if (type === "compositionstart") probe.surface = event.target;
          probe.compositionEvents.push(`${type}:${event.data}`);
        },
        true,
      );
    });
    // The repaint's own records are taken synchronously, as the other IME
    // contracts do: the pad's input handler cannot land inside one block.
    probe.fieldObserver = new MutationObserver((records) => {
      probe.fieldMutations += records.length;
    });
    probe.fieldObserver.observe(field, { attributes: true, childList: true, characterData: true, subtree: true });
    probe.chromeObserver = new MutationObserver((records) => {
      probe.chromeMutations += records.length;
    });
    probe.chromeMutations = 0;
    for (const selector of [".note-pad-details-bar", ".details-bar", ".note-pad-actions"]) {
      const chrome = windowEl.querySelector(selector);
      if (!chrome) continue;
      probe.chromeObserver.observe(chrome, { attributes: true, childList: true, characterData: true, subtree: true });
    }
  });
  const cdp = await context.newCDPSession(page);
  await cdp.send("Input.imeSetComposition", { text: "ㄓ", selectionStart: 1, selectionEnd: 1 });
  await cdp.send("Input.imeSetComposition", { text: "中", selectionStart: 1, selectionEnd: 1 });
  const mid = await page.evaluate(() => {
    const field = document.querySelector("#note-pad-text");
    const probe = window.__imeProbe;
    probe.activeBeforeRepaint = document.activeElement;
    return {
      value: field.value,
      start: field.selectionStart,
      end: field.selectionEnd,
      focused: document.activeElement === field && probe.surface === field,
    };
  });
  check(mid.value.includes("中") && mid.focused, "the composing text is on the focused slip textarea", JSON.stringify(mid));

  // Repaint every view the window draws, mid-composition, through the window's
  // own names: the destination cycle repaints the slip label, the destination
  // label and Send. The destination really changes, so the checks are not
  // vacuous; the field's own value is unchanged, so nothing should be written
  // into it.
  await page.evaluate(() => {
    const probe = window.__imeProbe;
    probe.fieldObserver.takeRecords();
    probe.chromeObserver.takeRecords();
    probe.chromeMutations = 0;
    probe.destinationBefore = document.querySelector("#note-pad-destination").textContent;
    probe.slipBefore = document.querySelector("#note-pad-page-label").textContent;
    cycleNotePadDestination();
    renderNotePadPage();
    probe.destinationDuringRepaint = document.querySelector("#note-pad-destination").textContent;
    probe.slipDuringRepaint = document.querySelector("#note-pad-page-label").textContent;
    probe.syncFieldMutations = probe.fieldObserver.takeRecords().length;
    probe.syncChromeMutations = probe.chromeObserver.takeRecords().length;
  });
  const afterRepaint = await page.evaluate(() => {
    const field = document.querySelector("#note-pad-text");
    const probe = window.__imeProbe;
    return {
      sameElement: field === probe.field && probe.field.isConnected && probe.surface === probe.field,
      focused: document.activeElement === probe.activeBeforeRepaint && document.activeElement === probe.field,
      value: field.value,
      start: field.selectionStart,
      end: field.selectionEnd,
      fieldMutations: probe.syncFieldMutations,
      chromeMutations: probe.syncChromeMutations,
      destinationBefore: probe.destinationBefore,
      destinationDuringRepaint: probe.destinationDuringRepaint,
      slipBefore: probe.slipBefore,
      slipDuringRepaint: probe.slipDuringRepaint,
      events: probe.compositionEvents.slice(),
    };
  });
  check(
    afterRepaint.chromeMutations > 0 && afterRepaint.destinationDuringRepaint !== afterRepaint.destinationBefore,
    "the destination and slip labels did repaint mid-composition (the checks below are not vacuous)",
    JSON.stringify(afterRepaint),
  );
  check(afterRepaint.events[0]?.startsWith("compositionstart"), "a real composition was open when the pad repainted", afterRepaint.events.join(" "));
  check(afterRepaint.sameElement, "the slip textarea is the same element after the repaint");
  check(afterRepaint.fieldMutations === 0, "the repaint wrote nothing into the slip textarea", String(afterRepaint.fieldMutations));
  check(afterRepaint.focused, "the slip textarea keeps focus through the repaint");
  check(
    afterRepaint.value === mid.value && afterRepaint.start === mid.start && afterRepaint.end === mid.end,
    "the in-flight text and the caret are untouched",
    JSON.stringify(afterRepaint),
  );
  check(!afterRepaint.events.some((event) => event.startsWith("compositionend")), "the repaint did not end the composition", afterRepaint.events.join(" "));

  await cdp.send("Input.imeSetComposition", { text: "中文", selectionStart: 2, selectionEnd: 2 });
  await cdp.send("Input.insertText", { text: "中文" });
  const committed = await page.evaluate(async () => {
    await new Promise((resolve) => setTimeout(resolve, 200));
    const field = document.querySelector("#note-pad-text");
    return {
      value: field.value,
      slip: notePadPages[notePadPageIndex]?.text,
      events: window.__imeProbe.compositionEvents.slice(),
      focused: document.activeElement === field,
      sendDisabled: document.querySelector("#note-pad-send").disabled,
    };
  });
  check(
    committed.events.at(-1) === "compositionend:中文" &&
      committed.events.filter((event) => event.startsWith("compositionstart")).length === 1,
    "the input method's commit ended the one composition",
    committed.events.join(" "),
  );
  check(committed.value.endsWith("中文"), "the committed text, not the reading, is the slip", JSON.stringify(committed.value));
  check(committed.slip === committed.value, "the slip in the desk's own state holds the committed text", JSON.stringify(committed));
  check(committed.sendDisabled === false, "Send is usable after the commit", JSON.stringify(committed));
  check(committed.focused, "focus is still on the slip textarea after the commit");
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
  console.error(`\nime-note-pad failed: ${failures.length} issue(s).`);
  process.exit(1);
}
console.log(`\nime-note-pad passed: ${checks} checks.`);
