// Rebuild Flow IME contract (stack plan P3, ruling 2026-11-17 IME).
//
//   node tests/e2e/ime-rebuild-flow.spec.mjs   (npm run test:ime runs it with the others)
//
// The Rebuild Flow window is TypeScript now, in the lazy islands bundle
// (app/islands/desk-islands.js), installed when Writing Flow loads. Its
// #rebuild-flow-paste is a typing surface: it is built once as part of the
// window's string markup, and the window only reads it and moves focus. In a
// real browser with a real input method:
//
//   1. A repaint of every view the window draws -- the form and source select,
//      the sections list, the checks panel, the status cells and the buttons --
//      while a composition is in flight leaves the paste textarea the same
//      element, unwritten by the repaint, focused, with its in-flight text and
//      caret intact and the composition open.
//   2. After the commit, the committed text is the paste field's value and the
//      window's own state, and the character count is the committed length.
//
// The input method is Chromium's own (CDP Input.imeSetComposition /
// Input.insertText). The composition targets #rebuild-flow-paste.

import { chromium } from "@playwright/test";
import { repositoryRoot } from "../../tooling/lib/paths.mjs";
import { startAppServer, stopProcess } from "../../tooling/lib/app-preview-server.mjs";
import { bootApp, dismissGuide, enterWritingStudio } from "./helpers.mjs";

const failures = [];
let checks = 0;
const check = (ok, message, detail = "") => {
  checks += 1;
  if (ok) console.log(`OK  ime-rebuild-flow: ${message}`);
  else {
    failures.push(message);
    console.error(`NO  ime-rebuild-flow: ${message}${detail ? ` -- ${detail}` : ""}`);
  }
};

const { child: server, url: baseURL } = await startAppServer(repositoryRoot, { marker: "ime-rebuild-flow" });
const browser = await chromium.launch();
try {
  const context = await browser.newContext({ baseURL, viewport: { width: 1280, height: 900 } });
  const page = await context.newPage();
  const errors = [];
  page.on("pageerror", (error) => errors.push(String(error?.message || error)));

  await bootApp(page);
  await dismissGuide(page);
  // Entering Writing Studio loads the writing route, which installs and builds
  // the Rebuild Flow window.
  await enterWritingStudio(page);
  await page.evaluate(() => openRebuildFlow());
  await page.waitForFunction(
    () => {
      const win = document.querySelector('[data-window="rebuildFlow"]');
      return !!win && !win.classList.contains("is-hidden") && typeof renderRebuildFlow === "function";
    },
    undefined,
    { timeout: 20_000 },
  );
  check(
    await page.evaluate(() => {
      const win = document.querySelector('[data-window="rebuildFlow"]');
      const paste = document.querySelector("#rebuild-flow-paste");
      return !!win
        && typeof rebuildFlowState === "function"
        && window.AISystem6RebuildFlowLoaded === true
        && paste?.tagName === "TEXTAREA"
        && win.contains(paste);
    }),
    "the installed window owns the paste textarea it built",
  );

  // The paste source makes the field the one in use.
  await page.evaluate(() => {
    const select = document.querySelector("#rebuild-flow-source-kind");
    select.value = "paste";
    select.dispatchEvent(new Event("change", { bubbles: true }));
  });
  await page.waitForFunction(() => !document.querySelector("#rebuild-flow-paste").hidden, undefined, {
    timeout: 10_000,
  });
  check(await page.evaluate(() => !document.querySelector("#rebuild-flow-paste").hidden), "the paste field is the source");

  await page.evaluate(() => {
    const field = document.querySelector("#rebuild-flow-paste");
    const win = document.querySelector('[data-window="rebuildFlow"]');
    window.__imeProbe = {
      field,
      win,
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
    // Kept so the repaint can take its own records synchronously: the window's
    // own input handler cannot land inside one synchronous block, so what is
    // taken there is what the repaint itself wrote.
    window.__imeProbe.fieldObserver = new MutationObserver((records) => {
      window.__imeProbe.fieldMutations += records.length;
    });
    window.__imeProbe.fieldObserver.observe(field, { attributes: true, childList: true, characterData: true, subtree: true });
    window.__imeProbe.chromeObserver = new MutationObserver((records) => {
      window.__imeProbe.chromeMutations += records.length;
    });
    for (const selector of [
      ".rebuild-form",
      "#rebuild-flow-sections",
      "#rebuild-flow-checks",
      ".rebuild-actions",
      ".details-bar",
    ]) {
      const target = win.querySelector(selector);
      if (target) {
        window.__imeProbe.chromeObserver.observe(target, {
          attributes: true,
          childList: true,
          characterData: true,
          subtree: true,
        });
      }
    }
    field.focus();
    field.setSelectionRange(field.value.length, field.value.length);
  });
  const cdp = await context.newCDPSession(page);
  await cdp.send("Input.imeSetComposition", { text: "ㄉ", selectionStart: 1, selectionEnd: 1 });
  await cdp.send("Input.imeSetComposition", { text: "燈", selectionStart: 1, selectionEnd: 1 });
  const mid = await page.evaluate(() => {
    const field = document.querySelector("#rebuild-flow-paste");
    const probe = window.__imeProbe;
    probe.activeBeforeRepaint = document.activeElement;
    return {
      value: field.value,
      start: field.selectionStart,
      end: field.selectionEnd,
      focused: document.activeElement === field && probe.surface === field,
    };
  });
  check(mid.value.includes("燈") && mid.focused, "the composing text is on the focused paste textarea", JSON.stringify(mid));

  // Repaint every view the window draws, mid-composition, through the name
  // Writing Flow installed: a failure line is a real content change, so the
  // checks panel repaints rather than rewriting the same words.
  await page.evaluate(() => {
    const probe = window.__imeProbe;
    probe.fieldObserver.takeRecords();
    probe.chromeObserver.takeRecords();
    probe.fieldMutationsBeforeRepaint = probe.fieldMutations;
    probe.chromeMutationsBeforeRepaint = probe.chromeMutations;
    probe.checksBefore = document.querySelector("#rebuild-flow-checks").textContent;
    rebuildFlowState().failure = "IME probe repaint";
    renderRebuildFlow();
    probe.checksDuringRepaint = document.querySelector("#rebuild-flow-checks").textContent;
    rebuildFlowState().failure = "";
    renderRebuildFlow();
    probe.syncFieldMutations = probe.fieldObserver.takeRecords().length;
    probe.syncChromeMutations = probe.chromeObserver.takeRecords().length;
  });
  const afterRepaint = await page.evaluate(() => {
    const field = document.querySelector("#rebuild-flow-paste");
    const probe = window.__imeProbe;
    return {
      sameElement:
        document.querySelector("#rebuild-flow-paste") === probe.field
        && probe.field.isConnected
        && probe.surface === probe.field,
      focused: document.activeElement === probe.activeBeforeRepaint && document.activeElement === probe.field,
      value: field.value,
      start: field.selectionStart,
      end: field.selectionEnd,
      fieldMutations: probe.syncFieldMutations,
      chromeMutations: probe.syncChromeMutations - probe.chromeMutationsBeforeRepaint,
      checksBefore: probe.checksBefore,
      checksDuringRepaint: probe.checksDuringRepaint,
      events: probe.compositionEvents.slice(),
    };
  });
  check(
    afterRepaint.chromeMutations > 0 && afterRepaint.checksDuringRepaint !== afterRepaint.checksBefore,
    "the window's views did repaint mid-composition (the checks below are not vacuous)",
    JSON.stringify([afterRepaint.checksBefore, afterRepaint.checksDuringRepaint, afterRepaint.chromeMutations]),
  );
  check(afterRepaint.events[0]?.startsWith("compositionstart"), "a real composition was open when the window repainted", afterRepaint.events.join(" "));
  check(afterRepaint.sameElement, "the paste textarea is the same element after the repaint");
  check(afterRepaint.fieldMutations === 0, "the repaint wrote nothing into the paste textarea", String(afterRepaint.fieldMutations));
  check(afterRepaint.focused, "the paste textarea keeps focus through the repaint");
  check(
    afterRepaint.value === mid.value && afterRepaint.start === mid.start && afterRepaint.end === mid.end,
    "the in-flight text and the caret are untouched",
    JSON.stringify(afterRepaint),
  );
  check(
    !afterRepaint.events.some((event) => event.startsWith("compositionend")),
    "the repaint did not end the composition",
    afterRepaint.events.join(" "),
  );

  await cdp.send("Input.imeSetComposition", { text: "燈塔", selectionStart: 2, selectionEnd: 2 });
  await cdp.send("Input.insertText", { text: "燈塔" });
  const committed = await page.evaluate(async () => {
    await new Promise((resolve) => setTimeout(resolve, 400));
    const field = document.querySelector("#rebuild-flow-paste");
    const state = rebuildFlowState();
    return {
      value: field.value,
      stateText: state.text,
      count: document.querySelector("#rebuild-flow-count").textContent,
      events: window.__imeProbe.compositionEvents.slice(),
      focused: document.activeElement === field,
    };
  });
  check(
    committed.events.at(-1) === "compositionend:燈塔" &&
      committed.events.filter((event) => event.startsWith("compositionstart")).length === 1,
    "the input method's commit ended the one composition",
    committed.events.join(" "),
  );
  check(committed.value === "燈塔", "the committed text, not the reading, is the paste field's value", JSON.stringify(committed.value));
  check(committed.stateText === "燈塔", "the window's own state holds the committed text", JSON.stringify(committed));
  check(
    committed.count === (await page.evaluate(() => tr("rebuild_count_chars", 2))),
    "the status line counts the committed text",
    JSON.stringify(committed.count),
  );
  check(committed.focused, "focus is still on the paste textarea after the commit");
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
  console.error(`\nime-rebuild-flow failed: ${failures.length} issue(s).`);
  process.exit(1);
}
console.log(`\nime-rebuild-flow passed: ${checks} checks.`);
