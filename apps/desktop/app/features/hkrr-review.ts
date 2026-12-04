// @ts-check
import { activeProjectId, activeTextFileId, chatFiles, claimResultsEl, cloudConfig, cloudCredentialReady, currentLanguage, getLocalModelRequestName, teachTextBodyInput, teachTextNameInput } from "../../app.ts";
import { fetchModelPayload } from "../core/chat-messages.ts";
import { attachImagesToModelMessages } from "../core/image-attachments.ts";
import { resolveWritingRoutePrompt } from "../core/question-sheet.ts";
import { stripRebuildMarkdownFence } from "../core/review-sections.ts";
import { html } from "../core/strings.ts";
import { paintDeskIsland, tr, withMarkdownModelMessages } from "../core/config.ts";
import { addProjectCdItem } from "./export-import.ts";
import { ensureTeachTextReviewState } from "./documents-chat.ts";
import { beginLongTask, endLongTask, friendlyErrorDetail, getLongTaskSignal, isAbortError, readChatJson, setStatus } from "../core/persistence-status.ts";
import { isInActiveProject } from "./project-disk.ts";
import { renderDocuments } from "../windows/windows/documents/window.ts";
import { renderProjectDisks } from "../windows/windows/project-disk/window.ts";
import { currentReviewDeskSectionBlock, openReviewDesk, renderClaimCheckDraft, setClaimCheckWaiting } from "../windows/windows/review-desk/window.ts";
import { teachTextFiguresReferencedIn } from "../windows/windows/teachtext/model.ts";

// Names other desk modules read through window (they publish here, and a
// reader that must not import this module reads them as window properties).
declare global {
  interface Window {
    runHkrrReview(options?: { sectionOnly?: boolean }): unknown;
  }
}

(() => {
  // Names other files still read as bare globals (see types/seam-exports.d.ts).
  (window as { runHkrrReview?: typeof runHkrrReview }).runHkrrReview = runHkrrReview;
let lastHkrrReviewReceiptId = "";

async function runHkrrReview(options = {}) {
  if (!ensureTeachTextReviewState({ promoteSavedFinal: true })) return;
  const fullBody = teachTextBodyInput.value.trim();
  const section = currentReviewDeskSectionBlock(fullBody);
  const body = section?.text?.trim() || "";
  if (!body) return setStatus(tr("teachtext_empty"));
  const taskKey = "hkrr-review-section";
  const runningLabel = currentLanguage === "zh" ? `正在用 HKRR 审视章节：${section!.title}...` : `Reviewing section with HKRR: ${section!.title}...`;
  if (!beginLongTask(taskKey, runningLabel)) return;
  openReviewDesk("hkrr");
  setClaimCheckWaiting(runningLabel);
  const prompt = `${resolveWritingRoutePrompt("writing-route.review-hkrr")}

当前章节：
${body}

全文语境：
${fullBody}`;
  try {
    const response = await fetchModelPayload({ model: getLocalModelRequestName(), messages: attachImagesToModelMessages(withMarkdownModelMessages([{ role: "user", content: prompt }]), teachTextFiguresReferencedIn(fullBody)), temperature: 0.2, max_tokens: 2600, ai_system6_task_kind: "hkrr" }, getLongTaskSignal());
    const data = await readChatJson(response);
    const reportText = stripRebuildMarkdownFence(data?.choices?.[0]?.message?.content || "").trim();
    if (!reportText) {
      if (typeof paintDeskIsland === "function") {
        paintDeskIsland("projectDiskEmpty", claimResultsEl, {
          message: String(tr("writing_review_empty")),
          className: "empty-folder-note",
        });
      } else {
        claimResultsEl.innerHTML = html`<div class="empty-folder-note">${html.raw(tr("writing_review_empty"))}</div>`;
      }
      setStatus(tr("writing_review_empty"));
      return;
    }
    renderClaimCheckDraft(reportText);
    setStatus(tr("hkrr_review_ready"));
    // The report is on screen the moment it renders, but nowhere durable
    // unless the writer separately clicks Save Review (saveHkrrReview); a
    // receipt makes it recoverable even if that click never happens.
    if (reportText) {
      const recorded = await window.AISystem6RunReceipts?.recordModelAnswer?.({
        projectId: activeProjectId,
        sourceAppId: "reviewDesk",
        intent: "hkrr-review",
        provider: (typeof cloudConfig !== "undefined" && cloudConfig?.active && cloudConfig.provider && typeof cloudCredentialReady === "function" && cloudCredentialReady()) ? "cloud" : "local",
        model: window.AISystem6RunReceipts?.servedModelFromResponse?.(data) || "",
        answerText: reportText,
      });
      if (recorded?.receiptId) {
        lastHkrrReviewReceiptId = recorded.receiptId;
        window.AISystem6RunReceipts?.recordUserAction?.(recorded.receiptId, { action: "accept" });
      }
    }
  } catch (error) {
    if (!isAbortError(error)) {
      console.error("HKRR review failed", error);
      const message = friendlyErrorDetail(error);
      if (typeof paintDeskIsland === "function") {
        paintDeskIsland("projectDiskEmpty", claimResultsEl, {
          message: String(message),
          className: "empty-folder-note",
        });
      } else {
        claimResultsEl.innerHTML = html`<div class="empty-folder-note">${message}</div>`;
      }
      setStatus(message);
    }
  } finally {
    endLongTask(taskKey);
  }
}

async function saveHkrrReview() {
  const markdown = claimResultsEl?.innerText.trim() || "";
  if (!markdown) return setStatus(tr("hkrr_review_none_to_save"));
  // The review on screen is what gets saved, and the Save command is the
  // writer's own. Asking them to confirm the text they are looking at only
  // interrupted the save.
  const item = await addProjectCdItem(markdown, `HKRR Review - ${teachTextNameInput.value || tr("review_desk")}`, {
    sourceDocumentId: activeTextFileId || "",
    sourceKind: "markdown",
  });
  if (item) {
    window.AISystem6WindowManager.openWindow("projectCd");
    setStatus(tr("hkrr_review_saved", item.title));
    if (lastHkrrReviewReceiptId) {
      window.AISystem6RunReceipts?.finishReceipt?.(lastHkrrReviewReceiptId, {
        status: "completed",
        outputObjectIds: [item.id],
        destination: "projectCd",
      });
    }
  }
}

// Finder Label suggestions: the Review Desk / Claim Check is the one producer
// that may suggest a user label (counter / verify) — it reads the whole
// manuscript and emits structured risk. It writes finderLabelSuggestion only;
// finderLabel itself is written solely by the user in Get Info, so a
// suggestion can never silently color a file. Suggestions are overwritten by
// the next Claim Check; ignoring one costs nothing.
function suggestFinderLabelForClaimCheck(results: { verdict?: string; }[] = [], reportText: string = "", fileId: string = "") {
  if (!fileId) return;
  const file = chatFiles.find((item) => item.id === fileId && isInActiveProject(item));
  if (!file) return;
  const verdicts = (Array.isArray(results) ? results : []).map((entry) => String(entry.verdict || "")).filter(Boolean);
  const text = String(reportText || "");
  const mentions = (markers: string[]) => markers.some((marker) => marker && text.includes(marker));
  const contradiction = verdicts.includes(tr("claim_verdict_contradiction"))
    || mentions([tr("claim_verdict_contradiction"), "Possible Contradiction", "可能矛盾"]);
  const insufficient = verdicts.includes(tr("claim_verdict_insufficient"))
    || mentions([tr("claim_verdict_insufficient"), "Evidence Insufficient", "证据不足"])
    || verdicts.includes(tr("claim_verdict_manual"))
    || mentions([tr("claim_verdict_manual"), "Needs Manual Review", "需人工核实"]);
  let suggestion: { id: string; reason: string; } | null = null;
  if (contradiction) {
    suggestion = { id: "counter", reason: tr("finder_label_suggestion_reason_contradiction") };
  } else if (insufficient) {
    suggestion = { id: "verify", reason: tr("finder_label_suggestion_reason_insufficient") };
  }
  if (!suggestion) return;
  file.finderLabelSuggestion = {
    id: suggestion.id,
    reason: suggestion.reason,
    by: "claim-check",
    at: new Date().toISOString(),
  };
  file.updatedAt = new Date().toISOString();
  window.AISystem6DeskState.saveDeskState();
  renderDocuments();
  renderProjectDisks();
}

// HKRR review's coordination surface (P4 pre-B/B6): the Finder Label
// suggestion the claim check hands to Get Info.
window.AISystem6HkrrReview = Object.freeze({
  suggestFinderLabelForClaimCheck,
});
})();
