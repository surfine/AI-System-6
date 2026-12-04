// Document applications share a three-slot status bar: leading state, centered
// object context, and trailing low-frequency commands. Browser-like surfaces
// may project the same roles into their navigation chrome.

import "../helpers/desk-source.mjs"; // first: it and the harness import each other
import { createFeatureTest, read } from "../helpers/feature-test-harness.mjs";
import { appModulePaths, lazyRuntimePaths } from "../../tooling/runtime-manifest.mjs";

const test = createFeatureTest("status-bar-pattern");
const index = read("index.html");
const windows = read("styles/10-windows.css");
const readerStyles = read("styles/20-reader-docmap.css");
const appStyles = read("styles/50-apps.css");
const draftDeskStyles = read("styles/91-draft-desk.css");
const responsive = read("styles/60-responsive.css");

test.assertIncludes(windows, ".app-status-bar {", "document apps share one status-bar grid");
test.assertIncludes(windows, "grid-template-columns: minmax(0, 1fr) auto minmax(0, 1fr)", "the status bar reserves leading, centered, and trailing slots");
test.assertIncludes(windows, ".status-bar-leading {", "leading status has a shared semantic slot");
test.assertIncludes(windows, ".status-bar-context {", "current-object context has a shared semantic slot");
test.assertIncludes(windows, ".status-bar-trailing {", "commands and trailing state have a shared semantic slot");
test.assertIncludes(windows, "grid-template-columns: minmax(0, auto) minmax(0, 1fr) auto", "phone-width document bars preserve live receipt, document context, and primary command");
test.assertNotIncludes(windows, ".details-bar.app-status-bar > .status-bar-leading {\n    display: none;", "responsive status bars never hide a live leading receipt by default");
test.assertIncludes(windows, ".details-bar.app-status-bar > .status-bar-context {\n    grid-column: 2;", "phone-width document context keeps the flexible middle slot");
test.assertNotIncludes(windows, ".teachtext-details-bar {\n  display: grid;", "obsolete TeachText-only columns cannot override the shared status grammar");
test.assertNotIncludes(appStyles, ".teachtext-surface-window .details-bar {\n    grid-template-columns:", "surface-specific phone columns cannot override the shared two-slot fallback");
test.assertMatches(index, /data-window="findPath"[\s\S]*?class="details-bar app-status-bar"[\s\S]*?class="status-bar-leading"[\s\S]*?class="status-bar-context"[\s\S]*?class="status-bar-trailing"/, "Searcher adopts the same semantic three-slot status grammar");
test.assertNotIncludes(windows, ".find-path-details {", "Searcher does not maintain a private copy of the shared grid");

test.assertIncludes(index, 'class="details-bar app-status-bar reader-details-bar"', "Reader uses the shared status-bar grammar");
test.assertIncludes(index, 'class="status-bar-context reader-status-context"', "Reader places source or compact document stack in the center");
test.assertIncludes(index, 'class="status-bar-trailing reader-status-actions"', "Reader reserves the trailing slot for document commands");
test.assertIncludes(index, 'id="reader-docmap-selection-command" data-action="reader-docmap-selection"', "Reader exposes selection mapping as an explicitly gated command");
test.assertIncludes(index, 'id="reader-docmap-source-command" data-action="reader-docmap-source"', "Reader exposes whole-source mapping as an explicitly gated command");
test.assertMatches(index, /reader-status-actions[\s\S]*id="reader-command-menu"[\s\S]*<\/div>\s*<\/div>\s*<div class="window-pane reader-pane"[^>]*>/, "Reader's Commands menu lives in the status bar rather than the content toolbar");
test.assertIncludes(readerStyles, '.reader-pane[data-reader-state="loaded"]:not([data-reader-entry="open"]) > .reader-toolbar {', "a loaded Reader document removes the source-entry row");
test.assertIncludes(readerStyles, ".reader-status-context:has(.tdi-stack-host:not(.is-hidden)) > #reader-url-display", "the compact document stack replaces duplicate source text under pressure");
test.assertNotIncludes(responsive, ".reader-actions", "phone rules have no Reader action row to resurrect");

test.assertIncludes(index, 'class="details-bar app-status-bar teachtext-details-bar"', "TeachText maps its existing state, context, and save state onto the shared slots");
test.assertIncludes(index, 'class="details-bar app-status-bar docmap-details-bar"', "DocMap maps count, document stack, and Commands onto the shared slots");
test.assertIncludes(index, 'class="status-bar-leading" id="docmap-count"', "DocMap keeps node count in the leading status slot");
test.assertIncludes(index, 'class="status-bar-context tdi-stack-host" data-tdi-stack-for="docmap-tabs"', "DocMap centers the active document independently of trailing commands");
test.assertIncludes(index, 'class="status-bar-trailing docmap-status-actions"', "DocMap keeps Commands in the trailing slot");

for (const [id, role] of [
  ["question-count", "Question Sheet"],
  ["outline-status", "Outline"],
  ["draft-count", "Section Drafts"],
  ["style-sheet-count", "Review Desk"],
]) {
  test.assertIncludes(index, `class="status-bar-leading" id="${id}"`, `${role} maps its receipt to the shared leading slot`);
}
test.assertIncludes(index, 'class="status-bar-context linked-manuscript-title" id="question-manuscript-title"', "Question Sheet centers its current manuscript semantically rather than absolutely");
test.assertIncludes(index, 'class="status-bar-context select-wrap select-wrap-inline"><select id="outline-pipeline-label"', "Outline centers its document status through the shared context slot");
test.assertIncludes(index, 'class="status-bar-context select-wrap select-wrap-inline"><select id="draft-pipeline-label"', "Section Drafts centers its document status through the shared context slot");
test.assertIncludes(index, 'class="status-bar-context linked-manuscript-title" id="review-status-title"', "Review Desk centers its current manuscript through the shared context slot");
test.assertNotIncludes(windows, "#question-manuscript-title {\n  position: absolute", "Question Sheet no longer overlays status-bar tracks with absolute positioning");
test.assertNotIncludes(windows, ".outline-window .select-wrap-inline {\n  position: absolute", "writing status selectors no longer overlay status-bar tracks with absolute positioning");

test.assertIncludes(windows, ".details-bar:has(.view-controls) {\n  position: relative;\n  display: grid;", "Finder-family status bars reserve a real center track for view controls");
test.assertIncludes(windows, ".details-bar:has(.view-controls) > span:last-child {", "Finder-family trailing location text owns the trailing grid slot");
test.assertIncludes(windows, ".view-controls {\n  display: flex;\n  align-items: center;\n  position: static;", "Finder view controls participate in layout instead of overlaying labels");

test.assertIncludes(draftDeskStyles, "grid-template-columns: auto auto minmax(0, 1fr) auto auto;", "Quick Draft assigns all five receipts explicit tracks at useful widths");
test.assertIncludes(draftDeskStyles, ".draft-desk-details > #quick-draft-protect-state,\n  .draft-desk-details > #quick-draft-stack-state {", "phone-width Quick Draft yields low-frequency guardrail receipts before live status");
test.assertIncludes(index, 'class="time-machine-navigation"', "Time Machine retains browser navigation as the intentional status-bar analogue");

// --- Saying less -------------------------------------------------------------
//
// Clearing the line is an intention, not a message. It used to be spelled
// `setStatus(t("ready"))`, and the element decided to hide itself by comparing
// its own text against the **translated** word for "Ready" — so rewording that
// one string in either language would have quietly stopped every clear in the
// product from working, with nothing to fail.
const statusSource = read("app/core/persistence-status.js");
test.assertIncludes(statusSource, "function clearStatus()", "clearing the status line has a name");
test.assertIncludes(statusSource, 'statusEl.hidden = !String(message).trim();', "the line hides on an empty message, not on a translated word");
test.assertNotMatches(statusSource, /statusEl\.hidden = [^\n]*t\("ready"\)/, "visibility never depends on translation content");

// The sentinel hid inside ternaries and `||` chains, not just in the literal
// call, which is why a grep for `setStatus(t("ready"))` found only some of it.
// Nothing may hand the desk the translated word for "Ready" and hope it is
// understood as silence — Time Machine's own comment used to say it relied on
// exactly that.
const shippedSources = [...appModulePaths, ...lazyRuntimePaths];
shippedSources.forEach((path) => {
  const source = read(path);
  const statusCalls = source.match(/setStatus\([\s\S]{0,160}?\);/g) || [];
  const sentinel = statusCalls.find((call) => call.includes('t("ready")'));
  test.assert(!sentinel, `${path} clears the status line by name, not by handing it the word "Ready"`);
});

// The ruler: report what the writer cannot see. A message that repeats an act
// they just watched happen is noise, and these four were the ones that did.
["previewing_markdown", "editing_markdown", "dictionary_ready"].forEach((key) => {
  test.assertNotIncludes(read("app/data/translations-en.js"), `${key}:`, `${key} is retired: the surface already shows it`);
});

// A window is mute if it sends receipts down the shared channel and has no
// `[data-status-host]` of its own: with ClioTalk closed the single #status
// element falls back to a zero-sized box there. Reader, DocMap and Scrapbook
// were the three heaviest such windows, so each one now hosts the line. The
// count is the evidence: a window that shadows setStatus (Soundscape writes
// into #soundscape-status) never touched the shared channel and needs nothing.
[
  ["reader-status-actions", "Reader"],
  ["docmap-status-actions", "DocMap"],
].forEach(([cell, role]) => {
  test.assertMatches(
    index,
    new RegExp(`class="status-bar-trailing ${cell}">\\s*<div class="window-status-strip" aria-live="polite"><span class="window-status-slot" data-status-host>`),
    `${role} hosts the shared status line in its own bar`,
  );
});
test.assertMatches(
  index,
  /scrapbook-details-bar[\s\S]*?<div class="window-status-strip" aria-live="polite"><span class="window-status-slot" data-status-host><\/span><\/div>\s*<div class="select-wrap select-wrap-inline scrap-stack-wrap">[\s\S]*?<\/select><\/div>\s*<input id="scrap-filter"[^>]*>\s*<\/div>/,
  "Scrapbook hosts the shared status line in the stretching cell of its bar, with only the stack chooser and filter after it",
);
test.assertIncludes(readerStyles, ".reader-status-actions,\n.docmap-status-actions {\n  justify-self: stretch;", "the trailing cell stretches so a long receipt ellipsizes instead of displacing Commands");
const surfaceStyles = read("styles/30-surfaces.css");
test.assert(surfaceStyles.indexOf("\n.window-status-strip {") >= 0 && surfaceStyles.indexOf("\n.window-status-strip {") < surfaceStyles.indexOf(".scrapbook-details-bar > .window-status-strip {"),
  "a strip hosted in a bar refines the strip rule, after it in the same sheet");
test.assertIncludes(surfaceStyles, ".scrapbook-details-bar > .window-status-strip {\n  box-sizing: border-box;\n  flex: 1 1 auto;\n  padding-block: 1px;", "a strip inside an existing bar measures its frame, so a receipt never shoves the row");

{
  // Soundscape writes its receipts into a bar of its own, so it hosts no shared status line: an action's
  // receipt travels to the app's status line in the media snapshot and never goes through the shared channel.
  const { audioFile, bootSoundscapeDesk } = await import("../helpers/soundscape-desk.mjs");
  const desk = await bootSoundscapeDesk();
  const win = desk.doc.querySelector('[data-window="soundscape"]');
  test.assert(win.querySelectorAll("[data-status-host]").length === 0, "Soundscape hosts no shared status line");
  desk.vm.run("window.__shared = []; var __realSetStatus = setStatus; setStatus = (...args) => { window.__shared.push(String(args[0])); return __realSetStatus(...args); };");
  await desk.chooseLocal([audioFile("a.mp3")]);
  await desk.cmd("clear-queue");
  test.assert(/Queue cleared/.test(desk.status()), `Soundscape prints into its own bar, the app's status line (${desk.status()})`);
  test.assert(desk.vm.run("window.__shared").every((line) => !/Queue cleared/.test(line)), "which is why it needs no host: the shared channel never carried the receipt");
}

// A receipt in a window's strip steps back after a few seconds (owner decision
// D2, 2026-09-25); ClioTalk's home line and running long tasks keep theirs.
// Driven on the booted desk with a manual clock for the long timers, so what is
// asserted is what stays on the strip, not how the timer is written.
{
  const { createAppBoot } = await import("../helpers/app-boot.mjs");
  const timers = [];
  let now = 0;
  const realSetTimeout = globalThis.setTimeout;
  const realClearTimeout = globalThis.clearTimeout;
  const desk = await createAppBoot({
    setTimeout: (fn, ms, ...args) => {
      if ((Number(ms) || 0) < 1000) return realSetTimeout(fn, ms, ...args);
      const timer = { fn, at: now + Number(ms), args, live: true };
      timers.push(timer);
      return timer;
    },
    clearTimeout: (handle) => {
      if (handle && typeof handle === "object" && "live" in handle) handle.live = false;
      else realClearTimeout(handle);
    },
  });
  await desk.settleBoot();
  const advance = (ms) => {
    now += ms;
    for (const timer of timers.filter((item) => item.live && item.at <= now)) { timer.live = false; timer.fn(...timer.args); }
  };
  const shown = () => desk.run("statusEl.textContent");
  const front = async (name) => {
    await desk.run(`(async () => { await AISystem6WindowManager.openWindow(${JSON.stringify(name)}); AISystem6WindowManager.focusWindow(AISystem6WindowManager.getWindow(${JSON.stringify(name)})); })()`);
    await desk.settleBoot();
  };
  await front("reader");
  test.assert(desk.run('!statusEl.closest("[data-status-home]")'), "(setup) the Reader's strip hosts the status line");
  desk.run('setStatus("Saved the page.")');
  test.assert(shown() === "Saved the page.", "(setup) a receipt shows on the strip");
  advance(5900);
  test.assert(shown() === "Saved the page.", "a receipt is still there just before six seconds");
  advance(200);
  test.assert(shown() === "", "window receipts are scheduled to step back");

  desk.run('setStatus("Could not save the page.")');
  advance(6500);
  test.assert(shown() === "Could not save the page.", "a failure stays longer than a receipt");
  advance(6000);
  test.assert(shown() === "", "and then steps back too");

  desk.run('activeLongTasks.add("probe"); setStatus("Working on it.")');
  advance(6500);
  test.assert(shown() === "Working on it.", "a message stays while a long task is still running");
  desk.run('activeLongTasks.clear()');
  advance(2500);
  test.assert(shown() === "", "and steps back once the long task is over");

  await front("assistant");
  test.assert(desk.run('!!statusEl.closest("[data-status-home]")'), "(setup) ClioTalk's home line hosts the status line");
  desk.run('setStatus("Home line.")');
  advance(20000);
  test.assert(shown() === "Home line.", "ClioTalk's home status line is never cleared by the timer");
}

test.finish();
