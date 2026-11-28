// Quick Draft partner-note IME contract (stack plan P4 pre, ruling 2026-11-17 IME).
//
//   node tests/e2e/ime-quick-draft-partner-note.spec.mjs   (npm run test:ime runs it with the others)
//
// While a partner listens (伙伴听稿), their one note is typed into
// input[data-quick-draft-partner-note], a row at the end of the listen
// findings list in 文字亮室 (quick-draft-listen/window.ts, renderQuickDraftFindings). The
// findings are redrawn when the partner marks a beat, when a review's
// findings arrive and on any findings repaint. In a real browser with a real
// input method, those repaints leave the note field the same element,
// unwritten, focused, with text, caret and composition intact: the findings
// redraw is held while the note composes and runs when it loses focus
// (holdForComposition, packages/desk-islands/src/composition.ts).

import { bootApp, createProject, dismissGuide, enableMultiFinder, enterWritingStudio, openWindow } from "./helpers.mjs";
import { composeThroughRepaint, runContract } from "./ime-contract.mjs";

const BODY = "开头第一句话。\n\n第二段说了另一件事。\n\n最后一句。";

await runContract("ime-quick-draft-partner-note", async (harness) => {
  const { page, report } = harness;
  await bootApp(page);
  await dismissGuide(page);
  await enterWritingStudio(page);
  await createProject(page, "IME Partner Note");
  await enableMultiFinder(page);
  await openWindow(page, "quickDraft");
  await page.waitForFunction(() => typeof togglePartnerListen === "function" && !!window.AISystem6DraftDesk?.renderQuickDraft, undefined, { timeout: 15_000 });
  // The findings are drawn in 文字亮室, beside the paper.
  await page.evaluate(() => window.AISystem6WindowManager.openWindow("lightroom"));
  await page.waitForTimeout(400);
  const started = await page.evaluate((body) => {
    const record = normalizeQuickDraftRecord({ stage: "draft", workspace: { ...blankQuickDraftWorkspace(), title: "IME Partner Note", body } });
    getActiveProject().quickDraft = record;
    window.AISystem6DraftDesk.renderQuickDraft(record);
    ensureQuickDraftListenState();
    return togglePartnerListen();
  }, BODY);
  await page.waitForTimeout(300);
  report.check(started === true && await page.evaluate(() => !!document.querySelector("[data-quick-draft-partner-note]")), "a partner listen shows the note field in the findings");

  await composeThroughRepaint(harness, {
    label: "partner note",
    locate: () => {
      const field = document.querySelector("[data-quick-draft-partner-note]");
      return field ? { field, window: field.closest(".window") } : null;
    },
    prepare: () => { document.querySelector("[data-quick-draft-partner-note]").value = "这里"; },
    repaint: () => {
      const drawn = {};
      const host = document.querySelector("[data-quick-draft-findings]");
      renderQuickDraftFindings(); drawn.findings = host.innerHTML.length;
      // The partner marks a beat: the mark becomes a row.
      const state = ensureQuickDraftListenState();
      state.currentBeat = 1;
      markQuickDraftListenLost(); drawn.mark = state.findings.length;
      // A review's findings arrive while they listen.
      setQuickDraftFindings([{ type: "jargon", quote: "最后一句。", whyViewerGetsLost: "w", minimumChange: "c" }], ["keep"]);
      drawn.review = ensureQuickDraftListenState().findings.length;
      renderQuickDraftListenView(); drawn.listen = 1;
      return drawn;
    },
  });

  // Focus left the note: the held redraw ran, and the note is kept for the
  // session (the change before the blur), the marks and review rows drawn.
  await page.waitForTimeout(200);
  const after = await page.evaluate(() => ({
    rows: document.querySelectorAll("[data-quick-draft-findings] .draft-desk-finding-row").length,
    note: document.querySelector("[data-quick-draft-partner-note]")?.value || "",
  }));
  report.check(after.rows >= 3 && after.note === "这里中", "after the note loses focus the findings are redrawn with the mark, the review and the typed note", JSON.stringify(after));
});
