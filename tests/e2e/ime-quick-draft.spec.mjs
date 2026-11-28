// Quick Draft IME contract (stack plan P4 pre, ruling 2026-11-17 IME).
//
//   node tests/e2e/ime-quick-draft.spec.mjs   (npm run test:ime runs it with the others)
//
// Quick Draft's body (#quick-draft-draft, a Markdown editor: the textarea holds
// the value, CodeMirror's .cm-content in .mde-surface takes the keystrokes, so
// the whole shell is the surface watched) is the typing surface; every view of
// the paper in 文字亮室 (#quick-draft-preview: grain, histogram, reading,
// listen, the content tracks, the document preview) and the listen findings
// section are drawn by the window, most of them by Preact since P4 pre ticket
// 8. None of that may touch the body. In a real browser with a real input
// method:
//
//   1. Repainting every view while a composition is in flight leaves the body
//      the same element, unwritten (zero mutation records), focused, with its
//      text and caret intact and the composition open; once per grain zoom
//      the body can be typed in (grain, histogram).
//   2. After the commit, the committed text is the body and reaches the record.
//
// Not repainted mid-composition, on purpose: the ELI5 candidate
// (showQuickDraftEli5Candidate hides the body by design, a class write the
// classic code makes) and FatBits (its zoom makes the sentence cells the
// editable owner and the body read-only, so the body cannot be composing).
//
// The input method is Chromium's own (CDP Input.imeSetComposition /
// Input.insertText), as in the other IME contracts.

import { chromium } from "@playwright/test";
import { repositoryRoot } from "../../tooling/lib/paths.mjs";
import { startAppServer, stopProcess } from "../../tooling/lib/app-preview-server.mjs";
import { bootApp, createProject, dismissGuide, enableMultiFinder, enterWritingStudio, openWindow } from "./helpers.mjs";

const failures = [];
let checks = 0;
const check = (ok, message, detail = "") => {
  checks += 1;
  if (ok) console.log(`OK  ime-quick-draft: ${message}`);
  else {
    failures.push(message);
    console.error(`NO  ime-quick-draft: ${message}${detail ? ` -- ${detail}` : ""}`);
  }
};

const NEGATIVE = "开头第一句。\n\n他说过 [S1] 这句话。\n\n最后一句。";
const BODY = "开头第一句话，改过。\n\n他说过 [S1] 这句话。\n\n模型补的一段。\n\n最后一句。";

const { child: server, url: baseURL } = await startAppServer(repositoryRoot, { marker: "ime-quick-draft" });
const browser = await chromium.launch();
try {
  const context = await browser.newContext({ baseURL, viewport: { width: 1400, height: 950 } });
  const page = await context.newPage();
  const errors = [];
  page.on("pageerror", (error) => errors.push(String(error?.message || error)));
  await bootApp(page);
  await dismissGuide(page);
  await enterWritingStudio(page);
  await createProject(page, "IME Quick Draft");
  // The body and the paper side by side: single-task Finder mode would hide
  // Quick Draft behind 文字亮室.
  await enableMultiFinder(page);
  await openWindow(page, "quickDraft");
  await page.waitForFunction(() => typeof setQuickDraftGrainZoom === "function", undefined, { timeout: 15_000 });
  await page.evaluate(() => window.AISystem6WindowManager.openWindow("lightroom"));
  await page.waitForTimeout(400);
  await page.evaluate(({ body, negative }) => {
    const record = normalizeQuickDraftRecord({
      stage: "draft",
      workspace: {
        ...blankQuickDraftWorkspace(),
        title: "IME Quick Draft",
        body,
        materials: [{ id: "S1", title: "来源" }],
        pendingDarkroom: {
          negative,
          negativeUpdatedAt: "2026-11-20T00:00:00.000Z",
          settings: { protected: [{ start: 3, end: 3 }], layers: [{ kind: "clean", on: true, step: 1, scope: [{ start: 1, end: 3 }] }] },
          versions: [{ id: "v1", body: negative, reason: "before-ai", createdAt: "2026-11-20T00:00:00.000Z" }],
        },
      },
    });
    getActiveProject().quickDraft = record;
    window.AISystem6DraftDesk.renderQuickDraft(record);
    setQuickDraftDisplayMode("grain");
    // The listen state, its findings (every row kind) and a pending fix, so
    // the findings and fix-diff repaints draw something.
    setQuickDraftFindings([{ type: "visual-dependence", quote: "最后一句。", whyViewerGetsLost: "w", minimumChange: "c" }], ["keep"]);
    const state = ensureQuickDraftListenState();
    state.findings.push({ kind: "spoken", quote: "最后一句。", spoken: "说出来" });
    state.pendingFix = { findingIndex: 0, projectId: activeProjectId, start: 0, end: 5, original: "最后一句。", candidate: "最后这句。", reason: "before-eli5-fix", receiptId: "" };
    writeQuickDraftTraffic({ title: "T", cover: "C", body: "内容。", ledger: [{ standard: "播放", before: "a", after: "b" }], sourceKey: trafficSourceKey(trafficInterestBody().trim()) });
    return true;
  }, { body: BODY, negative: NEGATIVE });
  await page.waitForTimeout(900);

  // Every view the window draws, repainted in one task.
  // The body's mutation records are taken inside the same task: the editor's
  // own asynchronous redraws cannot land inside one synchronous block, so what
  // is taken here is what the repaints themselves wrote.
  const repaintEveryView = () => page.evaluate(() => {
    const probe = window.__imeProbe;
    probe.fieldObserver.takeRecords();
    const drawn = {};
    const paper = document.getElementById("quick-draft-preview");
    const note = (name) => { drawn[name] = paper.innerHTML.length; };
    renderQuickDraftGrain(); note("grain");
    renderQuickDraftReadingView(); note("reading");
    window.quickDraftLastCompositeKey = "ime-stale"; renderQuickDraftReadingView(); note("readingPending"); window.quickDraftLastCompositeKey = "";
    renderQuickDraftListenView(); note("listen");
    renderQuickDraftFindings(); drawn.findings = document.querySelectorAll("[data-quick-draft-finding]").length;
    // The body changed with each commit, so the listen state is a new one:
    // give it the pending fix again before its repaint.
    const listen = ensureQuickDraftListenState();
    if (!listen.findings.length) setQuickDraftFindings([{ type: "jargon", quote: "最后一句。", whyViewerGetsLost: "w", minimumChange: "c" }], []);
    listen.pendingFix = { findingIndex: 0, projectId: activeProjectId, start: 0, end: 5, original: "最后一句。", candidate: "最后这句。", reason: "before-eli5-fix", receiptId: "" };
    renderQuickDraftFindings();
    renderQuickDraftFixDiff(0); drawn.fixDiff = document.querySelectorAll("[data-quick-draft-fix-adopt]").length;
    renderQuickDraftTrackPaper(); note("tracks");
    renderQuickDraftPreview(); note("preview");
    quickDraftMarkdownPreview("A *preview*."); note("markdownPreview");
    renderQuickDraftGrain(); note("grainAgain");
    return { drawn, syncMutations: probe.fieldObserver.takeRecords().length };
  });

  const cdp = await context.newCDPSession(page);
  let typed = "";
  for (const zoom of ["grain", "histogram"]) {
    await page.evaluate((zoom) => {
      setQuickDraftGrainZoom(zoom, { toggle: false });
      // 内容 + 兴趣 side by side: the tracks repaint draws both columns.
      return setQuickDraftTrack("split");
    }, zoom);
    await page.waitForTimeout(300);
    await page.evaluate(() => {
      const field = document.getElementById("quick-draft-draft");
      // The body is a Markdown editor: the textarea holds the value and the
      // editor's surface (CodeMirror's .cm-content inside .mde-surface) takes
      // the keystrokes, so the whole shell is watched.
      const shell = field.closest(".mde-surface") || field;
      window.__imeProbe = { field, shell, surface: null, compositionEvents: [] };
      if (!window.__imeListening) {
        window.__imeListening = true;
        ["compositionstart", "compositionupdate", "compositionend"].forEach((type) => {
          document.addEventListener(type, (event) => {
            if (type === "compositionstart") window.__imeProbe.surface = event.target;
            window.__imeProbe.compositionEvents.push(`${type}:${event.data}`);
          }, true);
        });
      }
      window.__imeProbe.fieldObserver = new MutationObserver(() => {});
      window.__imeProbe.fieldObserver.observe(shell, { attributes: true, childList: true, characterData: true, subtree: true });
      window.AISystem6WindowManager.focusWindow(window.AISystem6WindowManager.getWindow("quickDraft"));
      field.focus();
      field.setSelectionRange(field.value.length, field.value.length);
    });
    check(await page.evaluate(() => !document.getElementById("quick-draft-draft").readOnly), `${zoom}: the body can be typed in`);
    await cdp.send("Input.imeSetComposition", { text: "ㄓ", selectionStart: 1, selectionEnd: 1 });
    await cdp.send("Input.imeSetComposition", { text: "中", selectionStart: 1, selectionEnd: 1 });
    const mid = await page.evaluate(() => {
      const field = document.getElementById("quick-draft-draft");
      const probe = window.__imeProbe;
      const surface = probe.surface;
      probe.activeBefore = document.activeElement;
      return {
        value: field.value,
        start: field.selectionStart,
        focused: Boolean(surface) && probe.shell.contains(surface) && surface.contains(document.getSelection().focusNode),
      };
    });
    check(mid.value.endsWith(`${typed}中`) && mid.focused, `${zoom}: the composing text is on the focused body`, JSON.stringify(mid));

    const { drawn, syncMutations } = await repaintEveryView();
    const after = await page.evaluate(() => {
      const probe = window.__imeProbe;
      const field = document.getElementById("quick-draft-draft");
      return {
        sameElement: field === probe.field && probe.surface?.isConnected === true && probe.shell.contains(probe.surface),
        value: field.value,
        start: field.selectionStart,
        end: field.selectionEnd,
        focused: document.activeElement === probe.activeBefore && probe.surface.contains(document.getSelection().focusNode),
        mutations: 0,
        ended: probe.compositionEvents.filter((event) => event.startsWith("compositionend")).length,
        started: probe.compositionEvents[0]?.startsWith("compositionstart") === true,
      };
    });
    after.mutations = syncMutations;
    check(after.started, `${zoom}: a real composition was open when the views repainted`);
    check(Object.values(drawn).every((size) => size > 0), `${zoom}: every view drew something`, JSON.stringify(drawn));
    check(after.sameElement, `${zoom}: the body is the same element after every repaint`);
    check(after.mutations === 0, `${zoom}: the repaints wrote nothing into the body`, String(after.mutations));
    check(after.focused, `${zoom}: the body keeps focus through the repaints`);
    check(after.value === mid.value && after.start === mid.start && after.end === mid.start, `${zoom}: text and caret are intact`, JSON.stringify({ mid, after }));
    check(after.ended === 0, `${zoom}: the repaints did not end the composition`);
    await cdp.send("Input.insertText", { text: "中" });
    typed += "中";
    const committed = await page.evaluate(() => {
      const field = document.getElementById("quick-draft-draft");
      window.__imeProbe.fieldObserver.disconnect();
      return {
        value: field.value,
        ended: window.__imeProbe.compositionEvents.filter((event) => event.startsWith("compositionend")).length,
      };
    });
    check(committed.ended === 1 && committed.value.endsWith(typed), `${zoom}: the input method's commit ended the one composition`, JSON.stringify(committed));
  }
  // The body's input path saves on its own schedule; wait for the record.
  await page.waitForFunction((typed) => String(window.AISystem6DraftDesk.activeProjectQuickDraft()?.record?.workspace?.body || "").endsWith(typed), typed, { timeout: 10_000 }).catch(() => {});
  const recorded = await page.evaluate(() => String(window.AISystem6DraftDesk.activeProjectQuickDraft()?.record?.workspace?.body || ""));
  check(recorded.endsWith(typed), "the committed text reached the Quick Draft record", recorded.slice(-20));
  check(errors.length === 0, "no page error during the compositions", errors.join("; "));
  await context.close();
} finally {
  await browser.close();
  await stopProcess(server);
}
if (failures.length) {
  console.error(`ime-quick-draft failed: ${failures.length} issue(s).`);
  process.exitCode = 1;
} else {
  console.log(`ime-quick-draft passed: ${checks} checks.`);
}
