// Review Desk IME contract (stack plan P4 pre batch 11, ruling 2026-11-17 IME).
//
//   node tests/e2e/ime-review-desk.spec.mjs   (npm run test:ime runs it with the others)
//
// The review body (#review-desk-body; a Markdown editor: the textarea holds
// the value and CodeMirror's .cm-content in .mde-surface takes the
// keystrokes, so the whole shell is watched) is the typing surface. Around it
// the window draws the lens copy (title, hint, empty follow), the four lens
// result panels, the status title and voice-stats cells, the section pickers
// of the style and claim checks, the preview, the availability lock and the
// feedback/claim drafts. Repainting all of them mid-composition, and moving
// between the four lenses, leaves the body the same element, unwritten,
// focused, with its text, caret and composition intact; the commit lands in
// the body.
//
// Not repainted mid-composition, on purpose: choosing another section
// (selectStyleCheckSection / selectClaimCheckSection) puts that section's
// text into the body by design (revealReviewDeskSection ->
// syncReviewDeskFromTeachText({ force: true })); it is navigation, reached
// from a picker that takes focus from the body first.

import { bootApp, createProject, dismissGuide, enterWritingStudio } from "./helpers.mjs";
import { composeThroughRepaint, runContract } from "./ime-contract.mjs";

const MANUSCRIPT = "# 第一节\n\n他说过这句话。\n\n# 第二节\n\n最后一句。";

await runContract("ime-review-desk", async (harness) => {
  const { page, report } = harness;
  await bootApp(page);
  await dismissGuide(page);
  await enterWritingStudio(page);
  await createProject(page, "IME Review Desk");
  await page.evaluate(async (text) => {
    await window.AISystem6WindowManager.openWindow("teachText");
    teachTextBodyInput.value = text;
    teachTextBodyInput.dispatchEvent(new Event("input", { bubbles: true }));
    // 正文 -> 审校台 asks first (the finalize confirmation): answered below.
    advanceManuscriptToReview();
  }, MANUSCRIPT);
  await page.waitForSelector("#system-modal[open]", { timeout: 15_000 });
  await page.click("#system-modal-yes");
  await page.waitForFunction(() => {
    const win = document.querySelector('[data-window="reviewDesk"]');
    return win && !win.classList.contains("is-hidden") && isReviewDeskLinkedToFinal() && document.querySelector("#review-desk-body").value.length > 0;
  }, undefined, { timeout: 20_000 });
  report.check(await page.evaluate(() => !document.querySelector("#review-desk-body").readOnly), "the review body is linked to the final manuscript and can be typed in");

  await composeThroughRepaint(harness, {
    label: "review body",
    plainField: false,
    locate: () => {
      const field = document.querySelector("#review-desk-body");
      return { field, shell: field.closest(".mde-surface") || field, window: document.querySelector('[data-window="reviewDesk"]') };
    },
    repaint: () => {
      const drawn = {};
      const win = document.querySelector('[data-window="reviewDesk"]');
      const size = () => win.innerHTML.length;
      for (const lens of ["hkrr", "guests", "facts", "style"]) {
        setReviewDeskMode(lens);
        clearReviewFeedbackSlot(lens, `lens ${lens}`);
        drawn[`lens:${lens}`] = size();
      }
      syncReviewDeskLensCopy(getReviewDeskLens()); drawn.lensCopy = size();
      updateReviewDeskStatusTitle(); drawn.statusTitle = document.querySelector("#review-status-title, .review-status-title")?.textContent.length ?? size();
      updateReviewDeskStats(); drawn.stats = size();
      renderStyleCheckSections(); drawn.styleSections = size();
      renderClaimCheckSections(); drawn.claimSections = size();
      syncReviewDeskPreview({ force: true }); drawn.preview = size();
      syncReviewDeskAvailability(); drawn.availability = size();
      setClaimCheckWaiting("checking"); drawn.claimWaiting = size();
      renderClaimCheckDraft("- a claim *checked*"); drawn.claimDraft = size();
      appendReviewFeedbackToBody("- a reading *note*"); drawn.feedback = size();
      updateMenuState(); drawn.menus = size();
      return drawn;
    },
    committed: ({ typed }) => {
      const value = document.querySelector("#review-desk-body").value;
      return { ok: value.includes(typed) && !document.querySelector("#review-desk-body").classList.contains("is-hidden"), message: "the committed text is the review body", detail: value.slice(-30) };
    },
  });
});
