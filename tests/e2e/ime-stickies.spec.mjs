// Stickies IME contract (stack plan P3, ruling 2026-11-17 IME).
//
//   node tests/e2e/ime-stickies.spec.mjs   (npm run test:ime runs it with the others)
//
// The Stickies window is TypeScript now, in the lazy islands bundle
// (app/islands/desk-islands.js); features/stickies.js installs it when the lazy
// module loads. #stickies-text and the pinned desk sticky's .desk-sticky-text
// are typing surfaces the window may read and write but never renders, re-keys
// or replaces. In a real browser with a real input method:
//
//   1. A repaint of every view the window draws -- switching Inbox/Review and
//      back, which rebuilds the tabs, the list and the status cells -- while a
//      composition is in flight leaves the textarea the same element, unwritten
//      by the repaint, focused, with its in-flight text and caret intact and the
//      composition open.
//   2. After the commit, the committed text is the sticky's text.
//   3. The same holds for a sticky pinned to the desk, where a colour change
//      repaints the pinned chrome mid-composition.
//
// The input method is Chromium's own (CDP Input.imeSetComposition /
// Input.insertText). The composition targets #stickies-text, then the pinned
// sticky's textarea.

import { chromium } from "@playwright/test";
import { repositoryRoot } from "../../tooling/lib/paths.mjs";
import { startAppServer, stopProcess } from "../../tooling/lib/app-preview-server.mjs";
import { bootApp, dismissGuide } from "./helpers.mjs";

const failures = [];
let checks = 0;
const check = (ok, message, detail = "") => {
  checks += 1;
  if (ok) console.log(`OK  ime-stickies: ${message}`);
  else {
    failures.push(message);
    console.error(`NO  ime-stickies: ${message}${detail ? ` -- ${detail}` : ""}`);
  }
};

const { child: server, url: baseURL } = await startAppServer(repositoryRoot, { marker: "ime-stickies" });
const browser = await chromium.launch();
try {
  const context = await browser.newContext({ baseURL, viewport: { width: 1280, height: 900 } });
  const page = await context.newPage();
  const errors = [];
  page.on("pageerror", (error) => errors.push(String(error?.message || error)));

  await bootApp(page);
  await dismissGuide(page);
  // The real way in: the command loads the lazy module (its loader brings the
  // islands bundle first) and opens the window at Next.
  await page.evaluate(async () => {
    await window.AISystem6Actions.handleAction("open-todo-da");
  });
  await page.waitForFunction(
    () => {
      const win = document.querySelector('[data-window="todo"]');
      return !!win && !win.classList.contains("is-hidden");
    },
    undefined,
    { timeout: 10_000 },
  );
  // One open capture: it is listed in both the Inbox and Review, so a real
  // view switch repaints the chrome without ever hiding the detail field.
  await page.evaluate(() => {
    deskPersistenceWritable = true;
    stickiesMigrated = true;
    deskStickies = [
      normalizeSticky({
        id: "ime-1",
        kind: "action",
        inbox: true,
        text: "captured line",
        createdAt: "2026-11-22T00:00:00.000Z",
        updatedAt: "2026-11-22T00:00:00.000Z",
      }),
    ];
    setStickiesView("inbox");
  });
  check(
    await page.evaluate(() => {
      const field = document.querySelector("#stickies-text");
      window.__imeProbe = { field };
      field.focus();
      field.setSelectionRange(field.value.length, field.value.length);
      return field.tagName === "TEXTAREA"
        && field.value === "captured line"
        && !document.querySelector("#stickies-detail").hidden;
    }),
    "the installed window binds the shipped sticky textarea to the selected sticky",
  );

  await page.evaluate(() => {
    const field = document.querySelector("#stickies-text");
    const windowEl = document.querySelector('[data-window="todo"]');
    const probe = window.__imeProbe;
    probe.surface = null;
    probe.compositionEvents = [];
    probe.fieldMutations = 0;
    probe.chromeMutations = 0;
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
    // A value write is not a DOM mutation, so the field's own setter is watched
    // too: a repaint writing the same text back (which resets the caret) would
    // otherwise leave no trace at all.
    const descriptor = Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, "value");
    probe.writes = 0;
    Object.defineProperty(field, "value", {
      configurable: true,
      get() {
        return descriptor.get.call(this);
      },
      set(value) {
        probe.writes += 1;
        descriptor.set.call(this, value);
      },
    });
    // The repaint's own records are taken synchronously, as the other IME
    // contracts do: the window's input handler cannot land inside one block.
    probe.fieldObserver = new MutationObserver((records) => {
      probe.fieldMutations += records.length;
    });
    probe.fieldObserver.observe(field, { attributes: true, childList: true, characterData: true, subtree: true });
    probe.chromeObserver = new MutationObserver((records) => {
      probe.chromeMutations += records.length;
    });
    for (const chrome of [windowEl.querySelector(".stickies-views"), windowEl.querySelector("#stickies-count")]) {
      if (!chrome) continue;
      probe.chromeObserver.observe(chrome, { attributes: true, childList: true, characterData: true, subtree: true });
    }
  });
  const cdp = await context.newCDPSession(page);
  await cdp.send("Input.imeSetComposition", { text: "ㄓ", selectionStart: 1, selectionEnd: 1 });
  await cdp.send("Input.imeSetComposition", { text: "中", selectionStart: 1, selectionEnd: 1 });
  const mid = await page.evaluate(() => {
    const field = document.querySelector("#stickies-text");
    const probe = window.__imeProbe;
    probe.activeBeforeRepaint = document.activeElement;
    return {
      value: field.value,
      start: field.selectionStart,
      end: field.selectionEnd,
      focused: document.activeElement === field && probe.surface === field,
    };
  });
  check(mid.value.includes("中") && mid.focused, "the composing text is on the focused sticky textarea", JSON.stringify(mid));

  // Repaint every view the window draws, mid-composition, through the window's
  // own names: Inbox -> Review -> Inbox rebuilds the tabs' labels and state, the
  // list and both status cells. Both views show this capture, so the detail
  // (and the focused field) never leaves the page; the field's own value is
  // unchanged, so nothing should be written into it.
  await page.evaluate(() => {
    const probe = window.__imeProbe;
    probe.fieldObserver.takeRecords();
    probe.chromeObserver.takeRecords();
    probe.fieldMutations = 0;
    probe.chromeMutations = 0;
    probe.writes = 0;
    const activeView = () => document.querySelector(".stickies-view.is-active")?.dataset.stickiesView;
    probe.viewBefore = activeView();
    setStickiesView("review");
    probe.viewDuringRepaint = activeView();
    setStickiesView("inbox");
    renderStickies();
    probe.syncFieldMutations = probe.fieldObserver.takeRecords().length;
    probe.syncChromeMutations = probe.chromeObserver.takeRecords().length;
    probe.syncWrites = probe.writes;
  });
  const afterRepaint = await page.evaluate(() => {
    const field = document.querySelector("#stickies-text");
    const probe = window.__imeProbe;
    return {
      sameElement: field === probe.field && probe.field.isConnected && probe.surface === probe.field,
      focused: document.activeElement === probe.activeBeforeRepaint && document.activeElement === probe.field,
      value: field.value,
      start: field.selectionStart,
      end: field.selectionEnd,
      fieldMutations: probe.syncFieldMutations,
      chromeMutations: probe.syncChromeMutations,
      writes: probe.syncWrites,
      viewBefore: probe.viewBefore,
      viewDuringRepaint: probe.viewDuringRepaint,
      events: probe.compositionEvents.slice(),
    };
  });
  check(
    afterRepaint.chromeMutations > 0 && afterRepaint.viewDuringRepaint !== afterRepaint.viewBefore,
    "the tabs and the list did repaint mid-composition (the checks below are not vacuous)",
    JSON.stringify(afterRepaint),
  );
  check(afterRepaint.events[0]?.startsWith("compositionstart"), "a real composition was open when the window repainted", afterRepaint.events.join(" "));
  check(afterRepaint.sameElement, "the sticky textarea is the same element after the repaint");
  check(afterRepaint.fieldMutations === 0, "the repaint wrote nothing into the sticky textarea", String(afterRepaint.fieldMutations));
  check(afterRepaint.writes === 0, "the repaint never wrote the sticky textarea's value", String(afterRepaint.writes));
  check(afterRepaint.focused, "the sticky textarea keeps focus through the repaint");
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
    const field = document.querySelector("#stickies-text");
    return {
      value: field.value,
      sticky: findSticky("ime-1")?.text,
      events: window.__imeProbe.compositionEvents.slice(),
      focused: document.activeElement === field,
      writes: window.__imeProbe.writes,
    };
  });
  check(
    committed.events.at(-1) === "compositionend:中文" &&
      committed.events.filter((event) => event.startsWith("compositionstart")).length === 1,
    "the input method's commit ended the one composition",
    committed.events.join(" "),
  );
  check(committed.value.endsWith("中文"), "the committed text, not the reading, is what the sticky says", JSON.stringify(committed.value));
  check(committed.sticky === committed.value, "the sticky in the desk's own state holds the committed text", JSON.stringify(committed));
  check(committed.focused, "focus is still on the sticky textarea after the commit");
  check(committed.writes === 0, "nothing in the app wrote the sticky textarea's value during the composition", String(committed.writes));

  // ---- The pinned desk sticky is a typing surface too ---------------------
  await page.evaluate(() => {
    pinSticky(findSticky("ime-1"));
  });
  const pinned = await page.evaluate(() => {
    const field = document.querySelector(".desk-sticky-text");
    return {
      exists: !!field,
      value: field?.value,
      sticky: findSticky("ime-1")?.text,
      pinned: !!findSticky("ime-1")?.pin,
    };
  });
  check(pinned.exists && pinned.pinned && pinned.value === pinned.sticky, "pinning draws the same sticky's text in a desk textarea", JSON.stringify(pinned));

  await page.evaluate(() => {
    const field = document.querySelector(".desk-sticky-text");
    const probe = window.__pinProbe = { field, surface: null, mutations: 0, writes: 0, events: [] };
    field.focus();
    field.setSelectionRange(field.value.length, field.value.length);
    const descriptor = Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, "value");
    Object.defineProperty(field, "value", {
      configurable: true,
      get() {
        return descriptor.get.call(this);
      },
      set(value) {
        probe.writes += 1;
        descriptor.set.call(this, value);
      },
    });
    ["compositionstart", "compositionupdate", "compositionend"].forEach((type) => {
      document.addEventListener(
        type,
        (event) => {
          if (type === "compositionstart") probe.surface = event.target;
          probe.events.push(`${type}:${event.data}`);
        },
        true,
      );
    });
    probe.fieldObserver = new MutationObserver((records) => {
      probe.mutations += records.length;
    });
    probe.fieldObserver.observe(field, { attributes: true, childList: true, characterData: true, subtree: true });
    probe.chromeObserver = new MutationObserver(() => {
      probe.chromeMutations = (probe.chromeMutations || 0) + 1;
    });
    probe.chromeObserver.observe(document.querySelector(".desk-sticky"), {
      attributes: true,
      childList: true,
      characterData: true,
      subtree: true,
    });
  });
  await cdp.send("Input.imeSetComposition", { text: "ㄉ", selectionStart: 1, selectionEnd: 1 });
  await cdp.send("Input.imeSetComposition", { text: "點", selectionStart: 1, selectionEnd: 1 });
  const pinnedAfter = await page.evaluate(() => {
    const field = document.querySelector(".desk-sticky-text");
    const probe = window.__pinProbe;
    probe.fieldObserver.takeRecords();
    probe.chromeObserver.takeRecords();
    probe.mutations = 0;
    probe.writes = 0;
    probe.chromeMutations = 0;
    // A colour change repaints the pinned sticky's chrome (its data-colour and
    // its swatches) while the textarea keeps the composition.
    setStickyColour(findSticky("ime-1"), "blue");
    renderDeskStickies();
    probe.syncMutations = probe.fieldObserver.takeRecords().length;
    probe.syncWrites = probe.writes;
    probe.syncChromeMutations = probe.chromeObserver.takeRecords().length;
    return {
      sameElement: field === probe.field && field.isConnected,
      focused: document.activeElement === field && probe.surface === field,
      value: field.value,
      start: field.selectionStart,
      end: field.selectionEnd,
      mutations: probe.syncMutations,
      writes: probe.syncWrites,
      chromeMutations: probe.syncChromeMutations,
      colour: document.querySelector(".desk-sticky")?.dataset.colour,
      events: probe.events.slice(),
    };
  });
  check(
    pinnedAfter.chromeMutations > 0 && pinnedAfter.colour === "blue",
    "the pinned sticky's chrome repainted mid-composition (the checks below are not vacuous)",
    JSON.stringify(pinnedAfter),
  );
  check(pinnedAfter.events[0]?.startsWith("compositionstart"), "a real composition was open in the pinned textarea", pinnedAfter.events.join(" "));
  check(pinnedAfter.sameElement, "the pinned textarea is the same element after the repaint");
  check(pinnedAfter.mutations === 0, "the repaint wrote nothing into the pinned textarea", String(pinnedAfter.mutations));
  check(pinnedAfter.writes === 0, "the repaint never wrote the pinned textarea's value", String(pinnedAfter.writes));
  check(pinnedAfter.focused, "the pinned textarea keeps focus through the repaint");

  await cdp.send("Input.insertText", { text: "點" });
  const pinnedCommitted = await page.evaluate(async () => {
    await new Promise((resolve) => setTimeout(resolve, 200));
    return {
      value: document.querySelector(".desk-sticky-text").value,
      sticky: findSticky("ime-1")?.text,
      events: window.__pinProbe.events.slice(),
      focused: document.activeElement === document.querySelector(".desk-sticky-text"),
    };
  });
  check(pinnedCommitted.events.at(-1) === "compositionend:點", "the pinned composition committed once", pinnedCommitted.events.join(" "));
  check(
    pinnedCommitted.value.endsWith("點") && pinnedCommitted.sticky === pinnedCommitted.value,
    "the pinned sticky holds the committed text, in the desk state too",
    JSON.stringify(pinnedCommitted),
  );
  check(pinnedCommitted.focused, "focus is still on the pinned textarea after the commit");
  check(errors.length === 0, "no page error during the compositions", errors.join(" | "));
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
  console.error(`\nime-stickies failed: ${failures.length} issue(s).`);
  process.exit(1);
}
console.log(`\nime-stickies passed: ${checks} checks.`);
