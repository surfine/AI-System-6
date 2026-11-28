// Shared harness for the IME contracts written in P4 pre batch 11
// (template §4, internal/plans/P3-TS-WINDOW-TEMPLATE.md; ruling 2026-11-17 IME).
//
// One contract = one window: boot the desk, bring the window to a state where
// every view it draws has something to draw, then for each typing surface:
//
//   1. focus the surface and open a real composition (Chromium's own input
//      method, CDP Input.imeSetComposition);
//   2. repaint every view of the window in one task, through the window's own
//      render functions and commands (the `repaint` function runs in the page);
//   3. take the surface's mutation records inside that same task (the
//      editor's own asynchronous work cannot land inside one synchronous
//      block, so what is taken there is what the repaints wrote), then check
//      the surface is the same connected element, still focused, with the
//      same text and caret, and that no compositionend fired;
//   4. commit (Input.insertText) and check the committed text landed where
//      the caret was, ending exactly one composition.
//
// A repaint that returns a promise is awaited after the synchronous records
// are taken; for a plain field (no editor shell) the records written while it
// settles must be zero too.
//
// `known` marks a surface whose repaint is a reported product bug (RED): its
// checks still run and print, but a failure is listed as a known failure that
// names the bug instead of failing the run. The lead decides.

import { chromium } from "@playwright/test";
import { repositoryRoot } from "../../tooling/lib/paths.mjs";
import { startAppServer, stopProcess } from "../../tooling/lib/app-preview-server.mjs";

export function createReport(name) {
  const failures = [];
  const knownFailures = [];
  let checks = 0;
  let knownBug = "";
  const check = (ok, message, detail = "") => {
    checks += 1;
    if (ok) console.log(`OK  ${name}: ${message}`);
    else if (knownBug) {
      knownFailures.push(`${message} [known: ${knownBug}]`);
      console.error(`RED ${name}: ${message} [known bug: ${knownBug}]${detail ? ` -- ${detail}` : ""}`);
    } else {
      failures.push(message);
      console.error(`NO  ${name}: ${message}${detail ? ` -- ${detail}` : ""}`);
    }
  };
  const withKnownBug = async (bug, run) => {
    const previous = knownBug;
    knownBug = bug || "";
    try { await run(); } finally { knownBug = previous; }
  };
  const finish = () => {
    if (!checks) failures.push("ran zero checks");
    if (knownFailures.length) console.error(`\n${name}: ${knownFailures.length} known failure(s), skipped by name:\n  ${knownFailures.join("\n  ")}`);
    if (failures.length) {
      console.error(`\n${name} failed: ${failures.length} issue(s).`);
      process.exitCode = 1;
    } else console.log(`\n${name} passed: ${checks} checks${knownFailures.length ? ` (${knownFailures.length} known failures)` : ""}.`);
  };
  return { check, withKnownBug, finish, failures, get checks() { return checks; } };
}

/** Starts the app server and a browser, runs `body`, always cleans up. */
export async function runContract(name, body, { viewport = { width: 1400, height: 950 } } = {}) {
  const report = createReport(name);
  const { child: server, url: baseURL } = await startAppServer(repositoryRoot, { marker: name });
  const browser = await chromium.launch();
  try {
    const context = await browser.newContext({ baseURL, viewport });
    const page = await context.newPage();
    const errors = [];
    page.on("pageerror", (error) => errors.push(String(error?.message || error)));
    const cdp = await context.newCDPSession(page);
    await body({ page, context, cdp, report, errors });
    report.check(errors.length === 0, "no page error during the compositions", errors.join(" | "));
    await context.close();
  } catch (error) {
    report.failures.push(String(error?.stack || error));
    console.error(error);
  } finally {
    await browser.close();
    await stopProcess(server);
  }
  report.finish();
}

// Runs in the page: installs the probe on the surface `locate()` returns.
function installProbe(locate, arg) {
  const found = locate(arg);
  if (!found?.field) throw new Error("the surface was not found");
  const { field, shell = found.field, root = document } = found;
  // focus: null leaves focus and caret where the window put them.
  const focus = found.focus === null ? null : found.focus || found.field;
  const deepActive = () => {
    let active = document.activeElement;
    while (active?.shadowRoot?.activeElement) active = active.shadowRoot.activeElement;
    return active;
  };
  const selectionOf = () => {
    if ("selectionStart" in field && typeof field.selectionStart === "number") {
      return { start: field.selectionStart, end: field.selectionEnd };
    }
    const selection = root.getSelection ? root.getSelection() : document.getSelection();
    if (!selection || !selection.focusNode) return { start: -1, end: -1 };
    // Character offset of the caret inside the editable element.
    const range = document.createRange();
    range.selectNodeContents(field);
    try { range.setEnd(selection.focusNode, selection.focusOffset); } catch { return { start: -2, end: -2 }; }
    const offset = range.toString().length;
    return { start: offset, end: offset, inside: field.contains(selection.focusNode) };
  };
  const valueOf = () => ("value" in field && typeof field.value === "string" && field.tagName !== "BUTTON" ? field.value : field.textContent);
  const probe = {
    locate, arg, field, shell, focusTarget: focus, root, surface: null, events: [],
    deepActive, selectionOf, valueOf,
    observer: new MutationObserver(() => {}),
    window: found.window || field.closest?.(".window") || null,
  };
  probe.observer.observe(shell, { attributes: true, childList: true, characterData: true, subtree: true });
  probe.chrome = new MutationObserver(() => {});
  if (probe.window) probe.chrome.observe(probe.window, { attributes: true, childList: true, characterData: true, subtree: true });
  // Composition events are composed: a listener on document sees the ones
  // from inside a shadow root too; composedPath()[0] is the real target.
  probe.listener = (event) => {
    const target = event.composedPath()[0];
    if (event.type === "compositionstart") probe.surface = target;
    probe.events.push(`${event.type}:${event.data}`);
  };
  for (const type of ["compositionstart", "compositionupdate", "compositionend"]) document.addEventListener(type, probe.listener, true);
  window.__ime = probe;
  if (focus) focus.focus();
  if (!focus || found.caret === "keep") {
    // the caret stays where it is
  } else if (typeof field.setSelectionRange === "function") {
    try { field.setSelectionRange(field.value.length, field.value.length); } catch {}
  } else if (field.isContentEditable) {
    const selection = root.getSelection ? root.getSelection() : document.getSelection();
    const range = document.createRange();
    range.selectNodeContents(field);
    range.collapse(false);
    selection.removeAllRanges();
    selection.addRange(range);
  }
  probe.before = { value: valueOf(), ...selectionOf() };
  return probe.before;
}

function snapshot() {
  const probe = window.__ime;
  const located = probe.locate(probe.arg);
  const active = probe.deepActive();
  const surface = probe.surface;
  return {
    sameElement: located?.field === probe.field && probe.field.isConnected && (!surface || surface.isConnected),
    focused: Boolean(active) && ((probe.focusTarget && active === probe.focusTarget) || active === probe.field || (surface && (active === surface || surface.contains(active) || probe.shell.contains(active)))),
    value: probe.valueOf(),
    ...probe.selectionOf(),
    started: probe.events[0]?.startsWith("compositionstart") === true,
    starts: probe.events.filter((event) => event.startsWith("compositionstart")).length,
    trail: probe.events.slice(-4).join(" "),
    ended: probe.events.filter((event) => event.startsWith("compositionend")).length,
    onSurface: Boolean(surface) && (surface === probe.field || probe.shell.contains(surface) || surface.contains(probe.field)),
  };
}

function describeRecords(records, probe) {
  return records.map((record) => {
    const target = record.target.nodeType === 1 ? record.target : record.target.parentElement;
    const name = target ? `${target.tagName.toLowerCase()}${target.id ? `#${target.id}` : ""}${target.className && typeof target.className === "string" ? `.${target.className.split(" ")[0]}` : ""}` : "?";
    return `${record.type}${record.attributeName ? `(${record.attributeName})` : ""}@${name}${record.removedNodes?.length ? ` -${record.removedNodes.length}` : ""}${record.addedNodes?.length ? ` +${record.addedNodes.length}` : ""}`;
  });
}

/**
 * The contract for one typing surface.
 *   locate(arg):  page function returning { field, shell?, focus?, root?, window?, caret? }
 *              (focus: null / caret: "keep" leave focus and caret where the window put them)
 *   (locate, repaint and prepare are serialised into the page: no closures; pass data as `arg`)
 *   repaint(arg): page function that repaints every view, returns { view: drawnSize, ... }
 *   prepare(arg): optional page function run before the probe (opens an edit session, ...)
 *   heldEnd: the editor re-dispatches the one compositionend (counted once)
 *   committed(arg, typed): optional page function, returns { ok, detail } about where the commit landed
 */
export async function composeThroughRepaint({ page, cdp, report }, { label, locate, repaint, prepare, committed, arg = null, text = "中", knownBug = "", plainField, heldEnd = false }) {
  await report.withKnownBug(knownBug, async () => {
    if (prepare) await page.evaluate(prepare, arg);
    const before = await page.evaluate(`(${installProbe.toString()})(${locate.toString()}, ${JSON.stringify(arg)})`);
    await cdp.send("Input.imeSetComposition", { text: "ㄓ", selectionStart: 1, selectionEnd: 1 });
    await cdp.send("Input.imeSetComposition", { text, selectionStart: text.length, selectionEnd: text.length });
    const mid = await page.evaluate(`(${snapshot.toString()})()`);
    const expectedMid = before.value.slice(0, before.start) + text + before.value.slice(before.end);
    report.check(mid.started && mid.onSurface && mid.focused && mid.value === expectedMid, `${label}: the composing text is on the focused surface`, JSON.stringify({ before, mid }));

    // The repaint, in one task, with the surface's records taken inside it.
    const result = await page.evaluate(
      `(async () => {
        const probe = window.__ime;
        const describe = ${describeRecords.toString()};
        probe.observer.takeRecords();
        probe.chrome.takeRecords();
        const repaint = (${repaint.toString()});
        let drawn;
        let thrown = "";
        try { drawn = repaint(${JSON.stringify(arg)}); } catch (error) { thrown = String(error && error.stack || error); }
        const sync = describe(probe.observer.takeRecords(), probe);
        let late = [];
        if (drawn && typeof drawn.then === "function") {
          try { drawn = await drawn; } catch (error) { thrown = String(error && error.stack || error); }
          late = describe(probe.observer.takeRecords(), probe);
        }
        const chrome = probe.chrome.takeRecords().filter((record) => !probe.shell.contains(record.target) && record.target !== probe.shell).length;
        return { drawn: drawn || {}, thrown, sync, late, chrome };
      })()`,
    );
    const after = await page.evaluate(`(${snapshot.toString()})()`);
    const drawnOk = Object.keys(result.drawn).length > 0 && Object.values(result.drawn).every(Boolean);
    report.check(!result.thrown, `${label}: every repaint ran`, result.thrown);
    report.check(drawnOk, `${label}: every view drew something (the checks below are not vacuous)`, JSON.stringify(result.drawn));
    report.check(after.started, `${label}: a real composition was open when the views repainted`);
    report.check(after.sameElement, `${label}: the surface is the same connected element after every repaint`);
    report.check(result.sync.length === 0, `${label}: the repaints wrote nothing into the surface (synchronous records)`, result.sync.slice(0, 12).join(", "));
    const plain = plainField ?? true;
    if (plain) report.check(result.late.length === 0, `${label}: nothing was written into the surface while the repaints settled`, result.late.slice(0, 12).join(", "));
    report.check(after.focused, `${label}: the surface keeps focus through the repaints`);
    report.check(after.value === mid.value && after.start === mid.start && after.end === mid.end, `${label}: text and caret are intact`, JSON.stringify({ mid, after }));
    report.check(after.ended === 0, `${label}: the repaints did not end the composition`);

    await cdp.send("Input.insertText", { text });
    const done = await page.evaluate(`(() => {
      const probe = window.__ime;
      const state = (${snapshot.toString()})();
      probe.observer.disconnect();
      probe.chrome.disconnect();
      for (const type of ["compositionstart", "compositionupdate", "compositionend"]) document.removeEventListener(type, probe.listener, true);
      return state;
    })()`);
    // heldEnd: an editor that holds the end until its task is over and then
    // dispatches it again (ClioWrite's settleEnd) shows the one end twice.
    const endsOk = done.starts === 1 && (heldEnd ? done.ended >= 1 && done.ended <= 2 : done.ended === 1);
    report.check(endsOk && done.value === expectedMid, `${label}: the input method's commit ended the one composition and the text landed at the caret`, JSON.stringify({ expectedMid, done }));
    if (committed) {
      await page.waitForTimeout(250);
      const outcome = await page.evaluate(committed, { arg, typed: text });
      report.check(outcome?.ok === true, `${label}: ${outcome?.message || "the committed text reached the window's state"}`, outcome?.detail || "");
    }
    // Leave the surface for the next one: a blur ends any edit session.
    await page.evaluate(() => { try { document.activeElement?.blur?.(); } catch {} });
  });
}
