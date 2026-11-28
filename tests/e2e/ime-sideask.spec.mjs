// SideAsk pad IME contract (stack plan P3, ruling 2026-11-17 IME).
//
//   node tests/e2e/ime-sideask.spec.mjs   (npm run test:ime runs it with the others)
//
// The pad's window is TypeScript now, in the lazy islands bundle
// (app/islands/desk-islands.js); features/sideask-pad.js installs it and
// registers the application. The pad builds its own window and draws an origin
// row, a status line and four buttons; its question is an ordinary <textarea>
// it may read and write but never renders, re-keys or replaces. In a real
// browser with a real input method:
//
//   1. A repaint of every view the window draws -- the origin/subject row, the
//      status line and the button labels -- while a composition is in flight
//      leaves the question textarea the same element, unwritten by the repaint,
//      focused, with its in-flight text and caret intact and the composition
//      open.
//   2. After the commit, the committed text is the pad's question and Ask is
//      no longer blocked.
//
// The input method is Chromium's own (CDP Input.imeSetComposition /
// Input.insertText). The composition targets #sideask-pad-question.

import { chromium } from "@playwright/test";
import { repositoryRoot } from "../../tooling/lib/paths.mjs";
import { startAppServer, stopProcess } from "../../tooling/lib/app-preview-server.mjs";
import { bootApp, dismissGuide } from "./helpers.mjs";

const failures = [];
let checks = 0;
const check = (ok, message, detail = "") => {
  checks += 1;
  if (ok) console.log(`OK  ime-sideask: ${message}`);
  else {
    failures.push(message);
    console.error(`NO  ime-sideask: ${message}${detail ? ` -- ${detail}` : ""}`);
  }
};

const { child: server, url: baseURL } = await startAppServer(repositoryRoot, { marker: "ime-sideask" });
const browser = await chromium.launch();
try {
  const context = await browser.newContext({ baseURL, viewport: { width: 1280, height: 900 } });
  const page = await context.newPage();
  const errors = [];
  page.on("pageerror", (error) => errors.push(String(error?.message || error)));

  await bootApp(page);
  await dismissGuide(page);
  // Open the pad the way the desk does: its lazy module brings the islands
  // bundle and the application shell in, then the installed open focuses it.
  await page.evaluate(async () => {
    await window.AISystem6LazyLoader.ensureSideAskPadModule();
    await openSideAskPad();
  });
  await page.waitForFunction(
    () => {
      const win = document.querySelector('[data-window="sideAskPad"]');
      return !!win && !win.classList.contains("is-hidden");
    },
    undefined,
    { timeout: 20_000 },
  );
  check(
    await page.evaluate(() => {
      const field = document.querySelector("#sideask-pad-question");
      return (
        field?.tagName === "TEXTAREA" &&
        typeof sideAskPad === "function" &&
        sideAskPad()?.question === field
      );
    }),
    "the installed pad binds the question textarea it built",
  );

  await page.evaluate(() => {
    const field = document.querySelector("#sideask-pad-question");
    const windowEl = document.querySelector('[data-window="sideAskPad"]');
    window.__imeProbe = {
      field,
      windowEl,
      surface: null,
      compositionEvents: [],
      fieldMutations: 0,
      chromeMutations: 0,
    };
    ["compositionstart", "compositionupdate", "compositionend"].forEach((type) => {
      document.addEventListener(
        type,
        (event) => {
          if (type === "compositionstart") window.__imeProbe.surface = event.target;
          window.__imeProbe.compositionEvents.push(`${type}:${event.data}`);
        },
        true,
      );
    });
    // The repaint's own records are taken synchronously: the pad's input
    // handler cannot land inside one synchronous block, so what is taken there
    // is what the repaint itself wrote.
    window.__imeProbe.fieldObserver = new MutationObserver((records) => {
      window.__imeProbe.fieldMutations += records.length;
    });
    window.__imeProbe.fieldObserver.observe(field, {
      attributes: true,
      childList: true,
      characterData: true,
      subtree: true,
    });
    window.__imeProbe.chromeObserver = new MutationObserver((records) => {
      window.__imeProbe.chromeMutations += records.length;
    });
    for (const selector of [".details-bar", ".sideask-pad-pane"]) {
      const chrome = windowEl.querySelector(selector);
      if (!chrome) continue;
      window.__imeProbe.chromeObserver.observe(chrome, {
        attributes: true,
        childList: true,
        characterData: true,
        subtree: true,
      });
    }
    field.focus();
    field.setSelectionRange(field.value.length, field.value.length);
  });
  const cdp = await context.newCDPSession(page);
  await cdp.send("Input.imeSetComposition", { text: "ㄓ", selectionStart: 1, selectionEnd: 1 });
  await cdp.send("Input.imeSetComposition", { text: "中", selectionStart: 1, selectionEnd: 1 });
  const mid = await page.evaluate(() => {
    const field = document.querySelector("#sideask-pad-question");
    const probe = window.__imeProbe;
    probe.activeBeforeRepaint = document.activeElement;
    return {
      value: field.value,
      start: field.selectionStart,
      end: field.selectionEnd,
      focused: document.activeElement === field && probe.surface === field,
    };
  });
  check(mid.value.includes("中") && mid.focused, "the composing text is on the focused question textarea", JSON.stringify(mid));

  // Repaint every view the window draws, mid-composition, through the installed
  // names: the status line, the origin/subject row and the button labels. A
  // pairable window is put in front so the origin row and the subject really
  // change; the status line changes too, so the checks below are not vacuous.
  await page.evaluate(() => {
    const probe = window.__imeProbe;
    probe.fieldObserver.takeRecords();
    probe.chromeObserver.takeRecords();
    probe.fieldMutationsBeforeRepaint = probe.fieldMutations;
    probe.statusBefore = document.querySelector("#sideask-pad-status").textContent;
    probe.originHiddenBefore = document.querySelector("#sideask-pad-origin").hidden;
    const source = document.createElement("textarea");
    source.value = "a source the question is about";
    const fakeFront = document.createElement("section");
    fakeFront.className = "window is-active";
    fakeFront.dataset.window = "reader";
    const title = document.createElement("div");
    title.className = "title-bar";
    title.innerHTML = "<h2>Reader Title</h2>";
    const pane = document.createElement("div");
    pane.className = "window-pane";
    pane.append(source);
    fakeFront.append(title, pane);
    document.body.append(fakeFront);
    probe.fakeFront = fakeFront;
    sideAskPadStatus("sideask_pad_asking");
    syncSideAskPad();
    probe.subjectDuringRepaint = document.querySelector("#sideask-pad-subject").textContent;
    probe.originHiddenDuringRepaint = document.querySelector("#sideask-pad-origin").hidden;
    probe.statusDuringRepaint = document.querySelector("#sideask-pad-status").textContent;
    probe.askLabelDuringRepaint = document.querySelector("#sideask-pad-ask").textContent;
    fakeFront.remove();
    syncSideAskPad();
    probe.syncFieldMutations = probe.fieldObserver.takeRecords().length;
    probe.syncChromeMutations = probe.chromeObserver.takeRecords().length;
  });
  const afterRepaint = await page.evaluate(() => {
    const field = document.querySelector("#sideask-pad-question");
    const probe = window.__imeProbe;
    return {
      sameElement:
        document.querySelector("#sideask-pad-question") === probe.field &&
        probe.field.isConnected &&
        probe.surface === probe.field,
      focused: document.activeElement === probe.activeBeforeRepaint && document.activeElement === probe.field,
      value: field.value,
      start: field.selectionStart,
      end: field.selectionEnd,
      fieldMutations: probe.syncFieldMutations,
      chromeMutations: probe.syncChromeMutations,
      statusBefore: probe.statusBefore,
      statusDuringRepaint: probe.statusDuringRepaint,
      subjectDuringRepaint: probe.subjectDuringRepaint,
      originHiddenBefore: probe.originHiddenBefore,
      originHiddenDuringRepaint: probe.originHiddenDuringRepaint,
      askLabelDuringRepaint: probe.askLabelDuringRepaint,
      events: probe.compositionEvents.slice(),
    };
  });
  check(
    afterRepaint.chromeMutations > 0 &&
      afterRepaint.statusDuringRepaint !== afterRepaint.statusBefore &&
      afterRepaint.originHiddenDuringRepaint !== afterRepaint.originHiddenBefore &&
      afterRepaint.subjectDuringRepaint.length > 0,
    "the origin row, status line and buttons did repaint mid-composition (the checks below are not vacuous)",
    JSON.stringify(afterRepaint),
  );
  check(
    afterRepaint.events[0]?.startsWith("compositionstart"),
    "a real composition was open when the pad repainted",
    afterRepaint.events.join(" "),
  );
  check(afterRepaint.sameElement, "the question textarea is the same element after the repaint");
  check(afterRepaint.fieldMutations === 0, "the repaint wrote nothing into the question textarea", String(afterRepaint.fieldMutations));
  check(afterRepaint.focused, "the question textarea keeps focus through the repaint");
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
    const field = document.querySelector("#sideask-pad-question");
    const ask = document.querySelector("#sideask-pad-ask");
    return {
      value: field.value,
      events: window.__imeProbe.compositionEvents.slice(),
      focused: document.activeElement === field,
      askBlocked:
        ask.getAttribute("aria-disabled") === "true" ||
        ask.classList.contains("is-disabled") ||
        ask.dataset.grayAffordance === "1" ||
        ask.disabled,
      askLabel: ask.textContent,
    };
  });
  check(
    committed.events.at(-1) === "compositionend:中文" &&
      committed.events.filter((event) => event.startsWith("compositionstart")).length === 1,
    "the input method's commit ended the one composition",
    committed.events.join(" "),
  );
  check(committed.value.endsWith("中文"), "the committed text, not the reading, is the pad's question", JSON.stringify(committed.value));
  check(committed.askBlocked === false, "Ask is enabled after the commit", JSON.stringify(committed));
  check(committed.focused, "focus is still on the question textarea after the commit");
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
  console.error(`\nime-sideask failed: ${failures.length} issue(s).`);
  process.exit(1);
}
console.log(`\nime-sideask passed: ${checks} checks.`);
