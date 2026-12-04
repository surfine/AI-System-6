import { h } from "preact";
import { activeProjectId, cloudConfig, currentLanguage, syncRovingTabStops } from "../../../../app.ts";
import { tr } from "../../../core/config.ts";
import { createDocumentRevision } from "../../../core/document-revisions.ts";
import { enterPreviewAtCaret, leavePreviewToCaret, markdownToSystemHtml } from "../../../core/markdown.ts";
import { attachMarkdownEditor, attachMarkdownHighlight } from "../../../core/markdown-editor.ts";
import { updateMenuState } from "../../../core/window-manager.ts";
import { markupOf } from "../../markup.ts";
import { setLightroomStatus } from "../quick-draft-composition/window.ts";
import { textExcerpt } from "../quick-draft-intake/model.ts";
import { effectiveRouteFormat, isHandsOnReviewFormat, isLaunchDayFormat, launchDaySubtype } from "./model.ts";
import { drawAfresh } from "./paper.ts";
import { EmptyFolderNote } from "./view.tsx";

function firstDaySnapshot() {
  const setup = window.quickDraftSetupSnapshot();
  const visibleSources = String(window.refs.sources?.value || "").trim();
  const title = String(
    window.refs.titleInput?.value || window.titleFromBody(window.refs.draft?.value || "") || "",
  ).trim();
  const subject =
    title && title !== tr("quick_draft_title") ? title : String(window.refs.firstDaySubject?.value || "").trim();
  const officialMaterials = [String(window.refs.officialMaterials?.value || "").trim(), visibleSources]
    .filter(Boolean)
    .join("\n\n");
  return {
    title,
    subject,
    handsOnNotes: String(setup.handsOnNotes || "").trim(),
    officialMaterials,
    unavailableNotes: String(setup.unavailableNotes || "").trim(),
    audienceConcerns: String(setup.audienceConcerns || "").trim(),
    firstImpression: String(setup.firstImpression || "").trim(),
  };
}

function meaningfulFirstDayTitle(title = "") {
  const value = String(title || "").trim();
  return value && value !== tr("quick_draft_title") ? value : "";
}

function firstDaySeedValues(data: Record<string, string> = firstDaySnapshot()) {
  return [
    meaningfulFirstDayTitle(data.title),
    data.subject,
    data.handsOnNotes,
    data.officialMaterials,
    data.unavailableNotes,
    data.audienceConcerns,
    data.firstImpression,
  ];
}

function firstDayThesisText(data: Record<string, string> = firstDaySnapshot()) {
  return [
    meaningfulFirstDayTitle(data.title)
      ? `${tr("quick_draft_first_day_title")}: ${meaningfulFirstDayTitle(data.title)}`
      : "",
    data.subject ? `${tr("quick_draft_first_day_subject")}: ${data.subject}` : "",
    data.firstImpression ? `${tr("quick_draft_first_impression")}: ${data.firstImpression}` : "",
  ]
    .filter(Boolean)
    .join("\n");
}

function setQuickDraftLabel(el: HTMLElement | null, key: string) {
  if (el) el.textContent = tr(key);
}

function durationLabel(value = "", format = window.refs.format?.value || "") {
  const normalized = normalizeDuration(value, format);
  if (normalized === "12m") return tr("quick_draft_duration_12m");
  if (normalized === "140w") return tr("quick_draft_words_140");
  if (normalized === "280w") return tr("quick_draft_words_280");
  if (normalized === "500w") return tr("quick_draft_words_500");
  return tr("quick_draft_duration_7m");
}

function formatLabel(value = window.refs.format?.value || "") {
  const normalized = normalizeScenario(value);
  if (normalized === HANDS_ON_REVIEW_FORMAT) return tr("quick_draft_format_hands_on_review");
  if (normalized === BILI_DYNAMIC_FORMAT) return tr("quick_draft_format_bili_dynamic");
  return tr("quick_draft_format_first_day");
}

function updateQuickDraftChromeSummary() {
  const body = String(window.refs.draft?.value || "");
  const workspace = normalizeQuickDraftRecord(
    window.AISystem6DraftDesk.activeProjectQuickDraft({ create: false })?.record,
  ).workspace;
  const editingManualTitle =
    document.activeElement === window.refs.titleInput && String(window.refs.titleInput?.value || "").trim();
  const title = String(
    editingManualTitle ||
      (workspace.titleMode === "manual" ? workspace.title : window.titleFromBody(body)) ||
      window.refs.titleInput?.value ||
      "",
  ).trim();
  const format = normalizeScenario(window.refs.format?.value || FIRST_DAY_FORMAT);
  const subject = title && title !== tr("quick_draft_title") ? title : "";
  const topline = [formatLabel(format), durationLabel(window.refs.duration?.value, format), subject]
    .filter(Boolean)
    .join(" · ");
  if (window.refs.windowTitle) {
    window.refs.windowTitle.textContent = tr("quick_draft_title");
  }
  if (window.refs.titleDisplay) window.refs.titleDisplay.textContent = subject || tr("quick_draft_untitled");
  if (window.refs.titleInput && document.activeElement !== window.refs.titleInput)
    window.refs.titleInput.value = subject || "";
  if (window.refs.firstDaySubject) window.refs.firstDaySubject.value = subject || "";
  if (window.refs.settingsSummary) {
    window.refs.settingsSummary.textContent = `${tr("quick_draft_settings_card")}: ${topline || tr("quick_draft_untitled")}`;
  }
}

export function syncQuickDraftTemplateUi() {
  const format = normalizeScenario(window.refs.format?.value || FIRST_DAY_FORMAT);
  const launchDay = isLaunchDayFormat(format);
  const dynamic = format === BILI_DYNAMIC_FORMAT;
  const normalizedDuration = normalizeDuration(window.refs.duration?.value, format);
  window.refs.form?.classList.toggle("is-format-first-day", format === FIRST_DAY_FORMAT);
  window.refs.form?.classList.toggle("is-format-hands-on-review", format === HANDS_ON_REVIEW_FORMAT);
  window.refs.form?.classList.toggle("is-format-bili-dynamic", dynamic);
  setQuickDraftLabel(window.refs.lengthLabel, dynamic ? "quick_draft_word_count" : "quick_draft_duration");
  if (window.refs.duration && window.refs.duration.value !== normalizedDuration) {
    window.refs.duration.value = normalizedDuration;
  }
  window.refs.duration?.querySelectorAll("option").forEach((option) => {
    const kind = option.dataset.lengthKind || "duration";
    const visible = dynamic ? kind === "words" : kind === "duration";
    option.hidden = !visible;
    option.disabled = !visible;
  });
  if (window.refs.duration && window.refs.duration.value !== normalizedDuration)
    window.refs.duration.value = normalizedDuration;
  updateQuickDraftChromeSummary();
  if (window.refs.startState) {
    const data = firstDaySnapshot();
    const hasBody = Boolean(String(window.refs.draft?.value || "").trim());
    const hasSetupSeed = firstDaySeedValues(data).some((value) => String(value || "").trim());
    window.refs.startState.textContent = launchDay
      ? hasBody
        ? tr("quick_draft_start_body_ready")
        : hasSetupSeed
          ? tr("quick_draft_start_support_ready")
          : tr("quick_draft_start_empty")
      : hasBody
        ? tr("quick_draft_start_body_ready")
        : tr("quick_draft_start_empty");
  }
  window.refreshQuickDraftSelectControls();
}

function markdownSlot(el: HTMLElement | null, text: unknown) {
  if (!el) return;
  const value = String(text || "").trim();
  if (!value) {
    el.textContent = tr("quick_draft_empty_slot");
    el.classList.add("is-empty");
    return;
  }
  el.classList.remove("is-empty");
  if (typeof markdownToSystemHtml === "function") {
    el.innerHTML = markdownToSystemHtml(value);
  } else {
    el.textContent = value;
  }
}

function attachQuickDraftMarkdownEditor() {
  if (typeof attachMarkdownEditor === "function") attachMarkdownEditor(window.refs.draft);
  if (typeof attachMarkdownHighlight === "function") attachMarkdownHighlight(window.refs.draft);
}

function quickDraftDocumentMarkdown(
  record: QuickDraftRecord | null | undefined = window.AISystem6DraftDesk.activeProjectQuickDraft({
    create: false,
  })?.record,
) {
  const source = normalizeQuickDraftRecord(record);
  const body = String(window.refs.draft?.value || source.workspace.body || "").trim();
  if (!body) return "";
  if (/^#\s+/m.test(body)) return body;
  const title =
    String(window.refs.titleInput?.value || source.workspace.title || window.titleFromBody(body))
      .trim()
      .replace(/\s+/g, " ")
      .slice(0, 64) || tr("quick_draft_title");
  return [`# ${title}`, "", body].join("\n");
}

function quickDraftQuestionSheetText(
  record: QuickDraftRecord | null | undefined = window.AISystem6DraftDesk.activeProjectQuickDraft({
    create: false,
  })?.record,
) {
  const source = normalizeQuickDraftRecord(record);
  if (isLaunchDayFormat(source.workspace.intake.setup.scenario)) {
    return firstDayThesisText({
      title: source.workspace.title,
      subject: source.workspace.intake.setup.firstDaySubject,
      firstImpression: source.workspace.intake.setup.firstImpression,
    });
  }
  return source.workspace.intake.setup.thesis;
}

function renderQuickDraftPreview() {
  if (!window.refs.preview) return;
  const markdown = quickDraftDocumentMarkdown();
  if (!markdown) {
    drawAfresh(
      window.refs.preview,
      "quickDraft:previewEmpty",
      h(EmptyFolderNote, { message: tr("teachtext_preview_empty") }),
    );
    return;
  }
  // The renderer's Markdown is a string and stays one.
  window.refs.preview.innerHTML = markdownToSystemHtml(markdown);
}

function quickDraftMarkdownHtml(
  text = "",
  record: QuickDraftRecord | null | undefined = window.AISystem6DraftDesk.activeProjectQuickDraft({
    create: false,
  })?.record,
) {
  if (!window.refs.preview) return "";
  const value = String(text || "").trim();
  // A string API (the tracks, the reading view and the ELI5 candidate put it
  // inside their own drawings): the empty note is the component's markup.
  if (!value) return markupOf(h(EmptyFolderNote, { message: tr("teachtext_preview_empty") }));
  const source = normalizeQuickDraftRecord(record);
  let markdown = value;
  if (!/^#\s+/m.test(value)) {
    // A developed subject reads under its own name, never the draft's title.
    const title =
      String(window.lightroomSubject?.name || source.workspace.title || window.titleFromBody(value))
        .trim()
        .replace(/\s+/g, " ")
        .slice(0, 64) || tr("quick_draft_title");
    markdown = [`# ${title}`, "", value].join("\n");
  }
  return markdownToSystemHtml(markdown);
}

function quickDraftMarkdownPreview(text = "") {
  if (!window.refs.preview) return;
  // The renderer's Markdown (or the empty note inside the string API) stays a string.
  const html = quickDraftMarkdownHtml(text);
  window.refs.preview.innerHTML = html;
}

function renderQuickDraftPreviewPane() {
  // While a film frame is held the paper shows that version; a save landing
  // mid-hold must not paint the current proof over it. Letting go repaints.
  if (typeof window.lightroomPeekFrame !== "undefined" && window.lightroomPeekFrame) return;
  // A held \ is the same promise: the paper shows the other side until it lets go.
  if (typeof window.lightroomPeeking !== "undefined" && window.lightroomPeeking) return;
  // One layer's changes, or a comparison, take the paper while they are on.
  if (typeof window.renderLightroomOverlayPane === "function" && window.renderLightroomOverlayPane()) return;
  if (window.quickDraftDisplayMode === "grain") renderQuickDraftGrain();
  else if (window.quickDraftDisplayMode === "listen") window.AISystem6QuickDraftListen?.renderQuickDraftListenView?.();
  else if (typeof window.quickDraftTrackOwnsPaper === "function" && window.quickDraftTrackOwnsPaper())
    renderQuickDraftTrackPaper();
  else renderQuickDraftReadingView();
}

// Body / Grain / Read are one tab group over the same paper region. The body
// view is simply "no preview open", so exactly one tab is selected at a time.

function syncQuickDraftPreviewButtons(active = false) {
  const reading = active && window.quickDraftDisplayMode === "read";
  const current = active ? window.quickDraftDisplayMode : "body";
  document.querySelectorAll<HTMLElement>("[data-quick-draft-display]").forEach((control) => {
    const on = (control.dataset.quickDraftDisplay || "body") === current;
    control.classList.toggle("is-active", on);
    control.setAttribute("aria-selected", on ? "true" : "false");
  });
  // The tablist and its panel are both in the lightroom window. They were not:
  // the tabs moved there with the split and kept naming the paper body left
  // behind in Quick Draft, so the tablist advertised a relationship across two
  // windows — and the panel was labelled by "Back to the Draft", which is a
  // door, not a tab.
  const panel = document.getElementById("lightroom-paper-view");
  const selected = window.quickDraftQuery('[data-quick-draft-display][aria-selected="true"][role="tab"]');
  if (panel && selected?.id) panel.setAttribute("aria-labelledby", selected.id);
  const group = window.quickDraftQuery('.draft-desk-display-switch[role="tablist"]');
  if (group && typeof syncRovingTabStops === "function") syncRovingTabStops(group);
  window.AISystem6WindowManager.getWindow("quickDraft")?.classList.toggle("is-reading", reading);
}

// The two side regions are drawers on a phone; the switch reports which one
// is open so the state is never implied by the layout alone.
function syncQuickDraftDrawerButtons() {
  document.querySelectorAll<HTMLElement>("[data-quick-draft-drawer]").forEach((control) => {
    const drawer = control.dataset.quickDraftDrawer === "inspector" ? "inspector" : "shelf";
    const open = Boolean(
      window.refs.form?.classList.contains(drawer === "inspector" ? "is-inspector-open" : "is-shelf-open"),
    );
    control.classList.toggle("is-active", open);
    control.setAttribute("aria-expanded", open ? "true" : "false");
  });
}

// The views of a draft live in 文字亮室 now, so opening one no longer turns the
// paper over. The writer keeps the body in front of them and the darkroom sits
// beside it, which is the whole reason the two are separate windows: looking at
// what a pass did to a sentence while the sentence is still in reach.
// One owner for "is the paper showing?".
//
// The class is written onto the preview's own host. Every guard that used to
// ask the DRAFT's container instead answered no forever once the views moved
// into their own window, and the code behind it stopped running with no error
// and no failing test. Both the setter and every reader go through these two,
// so the question has exactly one answer.
function quickDraftPreviewHost() {
  return window.refs.preview?.closest(".lightroom-view") || window.refs.preview?.parentElement || null;
}

export function quickDraftPreviewIsOpen() {
  return Boolean(quickDraftPreviewHost()?.classList.contains("is-previewing"));
}

function showQuickDraftDisplayMode(mode: string) {
  if (!window.refs.preview || !window.refs.draft) return;
  const container = quickDraftPreviewHost();
  if (window.quickDraftDisplayMode === "listen" && mode !== "listen") window.AISystem6QuickDraftListen?.stop?.();
  window.quickDraftDisplayMode = mode === "grain" ? "grain" : mode === "listen" ? "listen" : "read";
  // 听众 belongs to the listen view only; above 痕迹 and 阅读 it was a strip
  // of controls that had nothing to act on.
  if (typeof window.syncQuickDraftEli5Ui === "function") window.syncQuickDraftEli5Ui();
  container?.classList.add("is-previewing");
  container?.classList.toggle("is-graining", window.quickDraftDisplayMode === "grain");
  container?.classList.toggle("is-listening", window.quickDraftDisplayMode === "listen");
  window.refs.preview.classList.remove("is-hidden");
  window.refs.preview.classList.toggle("quick-draft-grain-pane", window.quickDraftDisplayMode === "grain");
  window.refs.preview.classList.toggle("draft-desk-listen-pane", window.quickDraftDisplayMode === "listen");
  // Not awaited (the views paint now), so its failure is caught here: a
  // darkroom record that cannot be read refuses to open the window, and that
  // refusal must not escape as an unhandled rejection.
  Promise.resolve(window.openLightroomWindow()).catch((error: unknown) =>
    console.warn("文字亮室 could not open.", error),
  );
  syncQuickDraftPreviewButtons(true);
  // The reading view still follows the caret. It is in another window now, but
  // "show me where I am" did not stop being true when it moved.
  if (window.quickDraftDisplayMode === "read") enterPreviewAtCaret(window.refs.draft, window.refs.preview);
  renderQuickDraftPreviewPane();
  // Grain and Listen are their own views of the paper, not the paper turned
  // over, so only the reading view follows the caret.
  if (typeof updateMenuState === "function") updateMenuState();
}

function currentQuickDraftDisplayMode() {
  return window.quickDraftDisplayMode;
}

export function setQuickDraftDisplayMode(display = "body") {
  if (display === "grain") showQuickDraftDisplayMode("grain");
  else if (display === "read") showQuickDraftDisplayMode("read");
  else if (display === "listen") showQuickDraftDisplayMode("listen");
  else leaveQuickDraftPreview();
  return currentQuickDraftDisplayMode();
}

function toggleQuickDraftPreview() {
  if (currentQuickDraftDisplayMode() === "read") leaveQuickDraftPreview();
  else showQuickDraftDisplayMode("read");
}

function toggleQuickDraftGrain() {
  if (currentQuickDraftDisplayMode() === "grain") leaveQuickDraftPreview();
  else showQuickDraftDisplayMode("grain");
}

export function toggleQuickDraftComposite() {
  if (currentQuickDraftDisplayMode() === "read") leaveQuickDraftPreview();
  else showQuickDraftDisplayMode("read");
}

// The window can go away by three doors: the footer button, ⌘W, and the close
// box. Only the first one used to put the display mode back, so closing the
// darkroom from the menu left the product believing it was still showing the
// grain -- with nothing on screen showing it. Every door reports here.
function noteLightroomClosed() {
  // Leaving a document keeps one automatic version of it -- before the subject
  // is cleared, because the version is the subject's text.
  if (typeof window.AISystem6LightroomDevelop?.leaveDocument === "function")
    window.AISystem6LightroomDevelop.leaveDocument();
  if (typeof window.lightroomPeekEnd === "function") window.lightroomPeekEnd();
  // Closing the darkroom by any door hands back the writer's own draft: the
  // read-only subject must not survive the window it was opened in, or the
  // next open shows a foreign document nothing on screen accounts for.
  if (typeof resetQuickDraftTrack === "function") resetQuickDraftTrack();
  if (typeof window.clearLightroomSubject === "function") window.clearLightroomSubject();
  if (window.quickDraftDisplayMode === "body") return;
  if (window.quickDraftDisplayMode === "listen") window.AISystem6QuickDraftListen?.stop?.();
  const container = quickDraftPreviewHost();
  window.quickDraftDisplayMode = "body";
  container?.classList.remove("is-previewing", "is-graining", "is-listening");
  window.refs.preview?.classList.add("is-hidden");
  window.refs.preview?.classList.remove("quick-draft-grain-pane", "draft-desk-listen-pane");
  syncQuickDraftPreviewButtons(false);
  if (typeof updateMenuState === "function") updateMenuState();
}

function leaveQuickDraftPreview() {
  if (!window.refs.preview || !window.refs.draft) return;
  const container = quickDraftPreviewHost();
  if (window.quickDraftDisplayMode === "listen") window.AISystem6QuickDraftListen?.stop?.();
  if (typeof resetQuickDraftTrack === "function") resetQuickDraftTrack();
  const wasReading = window.quickDraftDisplayMode === "read";
  window.quickDraftDisplayMode = "body";
  container?.classList.remove("is-previewing", "is-graining", "is-listening");
  if (wasReading) leavePreviewToCaret(window.refs.draft, window.refs.preview);
  window.closeLightroomWindow();
  window.refs.preview.classList.add("is-hidden");
  window.refs.preview.classList.remove("quick-draft-grain-pane", "draft-desk-listen-pane");
  syncQuickDraftPreviewButtons(false);
  window.refs.draft.focus();
  if (typeof updateMenuState === "function") updateMenuState();
}

function quickDraftFailureMessage(error: unknown) {
  const message = error instanceof Error ? error.message : String(error || "");
  console.warn("Quick Draft operation failed.", error);
  if (/not handled by src\/|Use the root server/i.test(message)) {
    return tr("quick_draft_server_stale");
  }
  if (/fetch|network|offline|model|provider|endpoint|api key|401|403|404|429|5\d\d/i.test(message)) {
    return tr("quick_draft_ai_unavailable_recovery");
  }
  return tr("quick_draft_operation_failed_recovery");
}

// Draft Desk model failures go through the shared ModelUserErrors mapper:
// ordinary UI shows a localized message + next step, and the recovery
// notification appears only when it carries an executable action. Raw HTTP
// codes and fetch internals stay in the console.

function presentQuickDraftModelFailure(error: unknown, context: Record<string, unknown> = {}) {
  const recovery = window.AISystem6ModelUserErrors?.failure?.(error, {
    provider:
      typeof cloudConfig !== "undefined" && cloudConfig?.active ? cloudConfig.provider || "deepseek" : "lm-studio",
    kind: typeof cloudConfig !== "undefined" && cloudConfig?.active ? "cloud" : "local",
    ...context,
  });
  if (!recovery) {
    window.setQuickDraftStatus(tr("quick_draft_failed", quickDraftFailureMessage(error)));
    return;
  }
  window.setQuickDraftStatus(`${tr(recovery.messageKey)} ${tr(recovery.actionKey)}`);
  if (recovery.actionId) {
    window.AISystem6ModelUserErrors?.notify?.(error, {
      provider:
        typeof cloudConfig !== "undefined" && cloudConfig?.active ? cloudConfig.provider || "deepseek" : "lm-studio",
      kind: typeof cloudConfig !== "undefined" && cloudConfig?.active ? "cloud" : "local",
      ...context,
    });
  }
}

function restoreDumpToBody() {
  const slot = window.AISystem6DraftDesk.activeProjectQuickDraft();
  const latest = window.AISystem6DraftDesk.darkroomOf(slot?.record).versions?.at(-1);
  if (!slot || !latest?.body) {
    window.setQuickDraftStatus(tr("quick_draft_dump_empty"));
    return false;
  }
  const previousBody = String(window.refs.draft?.value || "");
  if (window.refs.draft) window.refs.draft.value = latest.body;
  renderQuickDraftPreview();
  const version = normalizeQuickDraftVersion({
    id: stableId("version"),
    body: previousBody,
    title: slot.record.workspace.title,
    createdAt: new Date().toISOString(),
    reason: "restore",
    source: "quick-draft",
  });
  return window.AISystem6DraftDesk.commitQuickDraft({
    workspace: {
      body: latest.body,
      versions: [...window.AISystem6DraftDesk.darkroomOf(slot.record).versions, version].slice(-100),
    },
  }).then((result) => {
    if (!result.ok) {
      if (window.refs.draft) window.refs.draft.value = previousBody;
      window.setQuickDraftStatus(tr("quick_draft_save_failed"));
      return false;
    }
    window.setQuickDraftStatus(tr("quick_draft_dump_restored"));
    window.refs.draft?.focus();
    return true;
  });
}

// Versions are a list of objects, newest first, with the negative pinned at the
// bottom: it is the one version the writer never wrote over. Every row says
// when it was kept and why, and every row can be gone back to.

function quickDraftVersionRow({
  label,
  meta,
  id,
  kind,
  named = false,
}: {
  label: string;
  meta: string;
  id: string;
  kind: string;
  named?: boolean;
}) {
  const row = document.createElement("div");
  row.className = `draft-desk-version-row${named ? " is-named" : ""}`;
  // The frame itself is the peek target: hold it and the paper shows that
  // version; let go and the paper comes back. Restore stays a separate button,
  // because looking and going back are two different acts.
  const text = document.createElement("span");
  text.className = "draft-desk-version-frame";
  text.dataset.quickDraftVersionPeek = String(id || "");
  if (kind) text.dataset.quickDraftVersionPeekKind = kind;
  text.tabIndex = 0;
  text.setAttribute("role", "button");
  text.setAttribute("aria-label", tr("lightroom_version_peek", label));
  const name = document.createElement("b");
  name.textContent = label;
  text.append(name);
  if (meta) {
    const small = document.createElement("small");
    small.textContent = meta;
    text.append(small);
  }
  row.append(text);
  const actions = document.createElement("span");
  actions.className = "draft-desk-version-actions";
  const button = document.createElement("button");
  button.type = "button";
  button.className = "btn mini-btn";
  // Going back writes the document, so it follows the darkroom's write rule.
  button.dataset.requiresWrite = "";
  button.dataset.writesDocument = "";
  button.dataset.quickDraftVersion = String(id || "");
  if (kind) button.dataset.quickDraftVersionKind = kind;
  button.textContent = tr("quick_draft_version_restore");
  actions.append(button);
  const compare = document.createElement("button");
  compare.type = "button";
  compare.className = "btn mini-btn";
  compare.dataset.lightroomVersionCompare = String(id || "");
  compare.dataset.lightroomVersionKind = kind || "version";
  compare.textContent = tr("lightroom_version_compare");
  compare.title = tr("lightroom_version_compare_aria", label);
  actions.append(compare);
  if (kind !== "negative") {
    // Naming is the writer's own label on a frame; an unnamed frame can take one.
    const rename = document.createElement("button");
    rename.type = "button";
    rename.className = "btn mini-btn";
    rename.dataset.lightroomVersionName = String(id || "");
    rename.textContent = tr(named ? "lightroom_version_rename" : "lightroom_version_name");
    actions.append(rename);
  }
  row.append(actions);
  return row;
}

function renderQuickDraftVersions(
  record: QuickDraftRecord | null | undefined = window.AISystem6DraftDesk.activeProjectQuickDraft({
    create: false,
  })?.record,
) {
  const versionsList = window.refs.versionsList;
  if (!versionsList) return;
  const darkroom = window.AISystem6DraftDesk.darkroomOf(record);
  const versions = darkroom.versions || [];
  const negativeAt = String(darkroom.negativeUpdatedAt || "");
  versionsList.replaceChildren();
  if (!versions.length && !negativeAt) {
    versionsList.textContent = tr("quick_draft_versions_empty");
    versionsList.classList.add("is-empty");
    if (window.refs.restoreDumpButton) window.refs.restoreDumpButton.disabled = true;
    return;
  }
  versionsList.classList.remove("is-empty");
  versionsList.classList.add("is-film");
  const stampOf = (value: string) =>
    value
      ? new Date(value).toLocaleTimeString(currentLanguage === "zh" ? "zh-CN" : "en-US", {
          hour: "2-digit",
          minute: "2-digit",
        })
      : "";
  // The film strip: newest frame first, then the negative. The strip shows the
  // version list and nothing else -- the history behind Undo is a different
  // thing, and is not in it.
  [...versions]
    .reverse()
    .slice(0, 40)
    .forEach((entry) => {
      const named = String(entry.name || "").trim();
      versionsList.append(
        quickDraftVersionRow({
          label: named || textExcerpt(entry.body, 24) || tr("quick_draft_versions"),
          meta: [stampOf(entry.createdAt), entry.reason].filter(Boolean).join(" · "),
          id: entry.id,
          kind: "version",
          named: Boolean(named),
        }),
      );
    });
  if (negativeAt) {
    versionsList.append(
      quickDraftVersionRow({
        label: tr("quick_draft_negative"),
        meta: stampOf(negativeAt),
        id: "negative",
        kind: "negative",
      }),
    );
  }
  if (window.refs.restoreDumpButton) window.refs.restoreDumpButton.disabled = !versions.length;
}

// Keeping a proof you liked. Develop leaves a version behind it, which meant
// the only way to keep a state was to commit it to the body -- so the Versions
// list could only ever hold states the writer had already accepted. This keeps
// the body as it stands right now, under the writer's own reason.
async function saveLightroomVersion() {
  // A version is a copy the darkroom keeps in its own record, so it needs no pen
  // on the document: a document held by another window can still be kept.
  const slot = window.AISystem6DraftDesk.activeProjectQuickDraft();
  if (!slot) {
    window.setQuickDraftStatus(tr("quick_draft_no_project"));
    return false;
  }
  const task = window.AISystem6DraftDesk.createQuickDraftAsyncTask({ create: false });
  if (!task) {
    window.setQuickDraftStatus(tr("quick_draft_no_project"));
    return false;
  }
  const body = window.lightroomSubject
    ? window.AISystem6DraftDesk.lightroomBodyText()
    : String(window.refs.draft?.value || slot.record.workspace.body || "");
  if (!body.trim()) {
    window.setQuickDraftStatus(tr("quick_draft_empty_body"));
    return false;
  }
  const version = normalizeQuickDraftVersion({
    id: stableId("version"),
    body,
    title: window.lightroomSubject ? String(window.lightroomSubject.name || "") : slot.record.workspace.title,
    createdAt: new Date().toISOString(),
    reason: "kept",
    source: "lightroom",
  });
  const currentVersions = window.AISystem6DraftDesk.darkroomOf(task.currentRecord()).versions;
  const versions = (
    window.AISystem6DarkroomRecord?.pruneDarkroomVersions
      ? window.AISystem6DarkroomRecord.pruneDarkroomVersions([...currentVersions, version])
      : [...currentVersions, version]
  ) as QuickDraftVersion[];
  const committed = await task.commit(
    {
      workspace: {
        versions,
      },
    },
    { captureForm: false },
  );
  if (!committed.ok) {
    window.setQuickDraftStatus(tr("quick_draft_save_failed"));
    return false;
  }
  window.AISystem6DraftDesk.renderQuickDraft(committed.record);
  window.setQuickDraftStatus(tr("lightroom_version_saved"));
  setLightroomStatus(tr("lightroom_version_saved"));
  window.noteLightroomReceipt("lightroom_save_version");
  if (typeof window.lightroomTouch === "function") window.lightroomTouch();
  return true;
}

// ---- 撤销冲洗 -------------------------------------------------------------
// Undo answers for exactly one thing here: the last develop. Develop keeps the
// body it replaced as a version tagged "before-develop"; undo is available
// only while that version is still the newest link — one step back, through
// the same restore path every version row uses, so the undone body is itself
// kept and the move stays reversible.
function lastLightroomDevelopVersion(
  record: QuickDraftRecord | null | undefined = window.AISystem6DraftDesk.activeProjectQuickDraft({
    create: false,
  })?.record,
) {
  const versions = window.AISystem6DraftDesk.darkroomOf(record).versions || [];
  const latest = versions[versions.length - 1];
  return latest && latest.reason === "before-develop" ? latest : null;
}

async function undoLightroomDevelop() {
  if (window.lightroomIsReadOnly()) {
    const message = window.lightroomWriteNotice();
    window.setQuickDraftStatus(message);
    setLightroomStatus(message);
    return false;
  }
  const version = lastLightroomDevelopVersion();
  if (!version) {
    window.setQuickDraftStatus(tr("lightroom_undo_develop_none"));
    return false;
  }
  const restored = await restoreQuickDraftVersion(version.id, "version");
  if (restored) window.noteLightroomReceipt("lightroom_undo_develop");
  return restored;
}

// ---- 页面设置 / 打印 -------------------------------------------------------
// The reading view is the composite on paper, so printing belongs to it and
// prints exactly what it shows. The print machinery lives in the lazy
// project-cd-print module; it is summoned here the way its own stubs summon
// it, and a page that cannot be built refuses instead of opening a blank
// window.
async function printLightroomComposite() {
  const state = currentCompositeState();
  const text = String(state.text || "");
  if (!state.ready || !text.trim()) {
    window.setQuickDraftStatus(tr("lightroom_print_none"));
    return false;
  }
  if (typeof window.AISystem6LazyLoader?.ensureProjectCdPrintModule === "function")
    await window.AISystem6LazyLoader.ensureProjectCdPrintModule();
  const build = window.buildProjectCdPrintHtml;
  if (typeof build !== "function") {
    window.setQuickDraftStatus(tr("lightroom_print_none"));
    return false;
  }
  const slot = window.AISystem6DraftDesk.activeProjectQuickDraft({ create: false });
  const title = window.lightroomSubject
    ? String(window.lightroomSubject.name || window.titleFromBody(text) || "").trim()
    : String(window.refs.titleInput?.value || slot?.record.workspace.title || window.titleFromBody(text) || "").trim();
  const printWindow = window.open("", "_blank", "width=960,height=720");
  if (!printWindow) {
    window.setQuickDraftStatus(tr("project_cd_pdf_blocked"));
    return false;
  }
  printWindow.document.open();
  printWindow.document.write(build({ title: title || tr("lightroom_title"), body: text }));
  printWindow.document.close();
  window.setQuickDraftStatus(tr("project_cd_pdf_printing", title || tr("lightroom_title")));
  setTimeout(() => {
    try {
      printWindow.focus();
      printWindow.print();
    } catch {
      window.setQuickDraftStatus(tr("project_cd_pdf_blocked"));
    }
  }, 120);
  return true;
}

// Going back to a version is not a delete: the body being replaced is kept as
// a version first, so the move is reversible in the same list.
export async function restoreQuickDraftVersion(id = "", kind = "version") {
  // Going back writes the document, so it goes through whoever holds the pen on
  // it -- and is refused, with that window named, when the darkroom does not.
  const decision = window.AISystem6DraftDesk.lightroomWriteDecision();
  if (!decision.canWrite) {
    const message = window.lightroomWriteNotice(decision);
    window.setQuickDraftStatus(message);
    setLightroomStatus(message);
    return false;
  }
  const slot = window.AISystem6DraftDesk.activeProjectQuickDraft();
  if (!slot) {
    window.setQuickDraftStatus(tr("quick_draft_no_project"));
    return false;
  }
  const workspace = normalizeQuickDraftRecord(slot.record).workspace;
  const darkroom = window.AISystem6DraftDesk.darkroomOf(slot.record);
  const target =
    kind === "negative"
      ? { body: String(darkroom.negative || ""), id: "negative" }
      : (darkroom.versions || []).find((entry) => entry.id === id);
  if (!target || !String(target.body || "").trim()) {
    window.setQuickDraftStatus(tr("quick_draft_version_empty"));
    return false;
  }
  const current = window.lightroomSubject
    ? window.AISystem6DraftDesk.lightroomBodyText()
    : String(window.refs.draft?.value || workspace.body || "");
  const stepBefore = lightroomStepBefore();
  const nextSnapshot = normalizeQuickDraftVersion({
    id: `version-${Date.now()}`,
    body: current,
    title: window.lightroomSubject ? String(window.lightroomSubject.name || "") : String(workspace.title || ""),
    createdAt: new Date().toISOString(),
    reason: "before-restore",
    source: "quick-draft",
  });
  const candidateVersions = [...(darkroom.versions || []), nextSnapshot];
  const kept = (
    current.trim()
      ? window.AISystem6DarkroomRecord?.pruneDarkroomVersions
        ? window.AISystem6DarkroomRecord.pruneDarkroomVersions(candidateVersions)
        : candidateVersions
      : darkroom.versions
  ) as QuickDraftVersion[];
  const documentId = window.AISystem6DraftDesk.lightroomSubjectDocumentId();
  if (documentId && current.trim() && typeof createDocumentRevision === "function") {
    try {
      await createDocumentRevision({
        projectId: activeProjectId,
        documentId,
        body: current,
        origin: "system",
        operation: "darkroom-restore-version",
      });
    } catch {
      window.setQuickDraftStatus(tr("quick_draft_develop_revision_failed"));
      return false;
    }
  }
  if (decision.path === "draft") {
    if (window.refs.draft) window.refs.draft.value = target.body;
    const committed = await window.AISystem6DraftDesk.commitQuickDraft({
      workspace: { body: target.body, versions: kept },
    });
    if (!committed.ok) {
      if (window.refs.draft) window.refs.draft.value = current;
      window.AISystem6DraftDesk.renderQuickDraft(slot.record);
      window.setQuickDraftStatus(tr("quick_draft_save_failed"));
      return false;
    }
    window.AISystem6DraftDesk.renderQuickDraft(committed.record);
  } else {
    const written = await window.lightroomApplyBody(target.body, {
      operation: "darkroom-restore-version",
      previousBody: current,
      decision,
    });
    if (!written.ok) {
      window.setQuickDraftStatus(tr("lightroom_write_failed"));
      setLightroomStatus(tr("lightroom_write_failed"));
      return false;
    }
    const committed = await window.AISystem6DraftDesk.commitQuickDraft(
      { workspace: { versions: kept } },
      { captureForm: false },
    );
    if (!committed.ok) {
      await window.lightroomApplyBody(current, {
        operation: "darkroom-restore-rollback",
        previousBody: target.body,
        decision,
      });
      window.setQuickDraftStatus(tr("quick_draft_save_failed"));
      return false;
    }
    window.AISystem6DraftDesk.renderQuickDraft(committed.record);
  }
  lightroomNoteStep("edit_step_restore_version", stepBefore);
  window.setQuickDraftStatus(tr("quick_draft_version_restored"));
  setLightroomStatus(tr("quick_draft_version_restored"));
  return true;
}

async function copyQuickDraftMarkdown() {
  const slot = window.AISystem6DraftDesk.activeProjectQuickDraft();
  if (!slot) {
    window.setQuickDraftStatus(tr("quick_draft_no_project"));
    return false;
  }
  const markdown = quickDraftDocumentMarkdown(slot.record);
  if (!markdown) {
    window.setQuickDraftStatus(tr("quick_draft_empty_body"));
    window.refs.draft?.focus();
    return false;
  }
  try {
    await navigator.clipboard?.writeText(markdown);
    window.setQuickDraftStatus(tr("copied_markdown"));
    return true;
  } catch {
    window.setQuickDraftStatus(tr("copy_failed"));
    return false;
  }
}

async function exportQuickDraftMarkdown() {
  const slot = window.AISystem6DraftDesk.activeProjectQuickDraft();
  if (!slot) {
    window.setQuickDraftStatus(tr("quick_draft_no_project"));
    return false;
  }
  const markdown = quickDraftDocumentMarkdown(slot.record);
  if (!markdown) {
    window.setQuickDraftStatus(tr("quick_draft_empty_body"));
    window.refs.draft?.focus();
    return false;
  }
  const title = String(
    window.refs.titleInput?.value || slot.record.workspace.title || window.titleFromBody(markdown) || "quick-draft",
  ).trim();
  const safeName = title.replace(/[\\/:*?"<>|]/g, "-").slice(0, 80) || "quick-draft";
  const saved = window.AISystem6WebPlatform?.saveArtifact?.({
    text: markdown,
    fileName: `${safeName}.md`,
    mimeType: "text/markdown;charset=utf-8",
  });
  window.setQuickDraftStatus(saved ? tr("quick_draft_export_done") : tr("markdown_download_failed"));
  return saved;
}

export async function shareQuickDraftMarkdown() {
  const slot = window.AISystem6DraftDesk.activeProjectQuickDraft();
  if (!slot) {
    window.setQuickDraftStatus(tr("quick_draft_no_project"));
    return false;
  }
  const markdown = quickDraftDocumentMarkdown(slot.record);
  if (!markdown) {
    window.setQuickDraftStatus(tr("quick_draft_empty_body"));
    window.refs.draft?.focus();
    return false;
  }
  const title = String(
    window.refs.titleInput?.value || slot.record.workspace.title || window.titleFromBody(markdown) || "quick-draft",
  ).trim();
  const safeName = title.replace(/[\\/:*?"<>|]/g, "-").slice(0, 80) || "quick-draft";
  try {
    const shared = await window.AISystem6WebPlatform?.shareMarkdown?.({
      title,
      markdown,
      fileName: `${safeName}.md`,
    });
    window.setQuickDraftStatus(tr(shared ? "quick_draft_share_done" : "quick_draft_share_cancelled"));
    return !!shared;
  } catch {
    window.setQuickDraftStatus(tr("quick_draft_share_failed"));
    return false;
  }
}
export function installQuickDraftEditorModule(): void {
  // Every name the classic file put on window goes back on window (P3 step 10):
  // other desk scripts, adapters and the shell call them by name.
  Object.assign(window, {
    copyQuickDraftMarkdown,
    exportQuickDraftMarkdown,
    printLightroomComposite,
    restoreQuickDraftVersion,
    saveLightroomVersion,
    shareQuickDraftMarkdown,
    undoLightroomDevelop,
  });
  // Restore the classic globals: every top-level function in the old file was
  // a window property, and the still-classic siblings call some of them by name.
  Object.assign(window, {
    attachQuickDraftMarkdownEditor,
    currentQuickDraftDisplayMode,
    durationLabel,
    effectiveRouteFormat,
    firstDaySeedValues,
    firstDaySnapshot,
    firstDayThesisText,
    formatLabel,
    isHandsOnReviewFormat,
    isLaunchDayFormat,
    lastLightroomDevelopVersion,
    launchDaySubtype,
    leaveQuickDraftPreview,
    markdownSlot,
    meaningfulFirstDayTitle,
    noteLightroomClosed,
    presentQuickDraftModelFailure,
    quickDraftDocumentMarkdown,
    quickDraftFailureMessage,
    quickDraftMarkdownHtml,
    quickDraftMarkdownPreview,
    quickDraftPreviewHost,
    quickDraftPreviewIsOpen,
    quickDraftQuestionSheetText,
    quickDraftVersionRow,
    renderQuickDraftPreview,
    renderQuickDraftPreviewPane,
    renderQuickDraftVersions,
    restoreDumpToBody,
    setQuickDraftDisplayMode,
    setQuickDraftLabel,
    showQuickDraftDisplayMode,
    syncQuickDraftDrawerButtons,
    syncQuickDraftPreviewButtons,
    syncQuickDraftTemplateUi,
    toggleQuickDraftComposite,
    toggleQuickDraftGrain,
    toggleQuickDraftPreview,
    updateQuickDraftChromeSummary,
  });
  window.AISystem6QuickDraftEditor = Object.freeze({
    copyQuickDraftMarkdown,
    exportQuickDraftMarkdown,
    shareQuickDraftMarkdown,
    firstDaySnapshot,
    firstDaySeedValues,
    firstDayThesisText,
    formatLabel,
    isLaunchDayFormat,
    leaveQuickDraftPreview,
    meaningfulFirstDayTitle,
    quickDraftDocumentMarkdown,
    quickDraftFailureMessage,
    quickDraftMarkdownPreview,
    quickDraftQuestionSheetText,
    renderQuickDraftPreview,
    renderQuickDraftVersions,
    restoreDumpToBody,
    currentQuickDraftDisplayMode,
    setQuickDraftDisplayMode,
    syncQuickDraftTemplateUi,
    toggleQuickDraftComposite,
    toggleQuickDraftGrain,
    toggleQuickDraftPreview,
  });
}

// Names other desk modules read through window (they publish here, and a
// reader that must not import this module reads them as window properties).
declare global {
  interface Window {
    setQuickDraftDisplayMode: typeof setQuickDraftDisplayMode;
  }
}
