import { h } from "preact";
import { cloudConfig, cloudCredentialReady, currentLanguage, getLocalModelRequestName, modelInput } from "../../../../app.ts";
import { markGrayAffordance } from "../../../core/balloon-help.ts";
import { fetchModelPayload, readChatCompletionStream } from "../../../core/chat-messages.ts";
import { tr, withMarkdownModelMessages } from "../../../core/config.ts";
import { createDocumentRevision } from "../../../core/document-revisions.ts";
import { showSystemModal } from "../../../core/modal.ts";
import { resolveWritingRoutePrompt } from "../../../core/question-sheet.ts";
import { serviceErrorDetail } from "../../../core/strings.ts";
import { updateMenuState } from "../../../core/window-manager.ts";
import { contentHash } from "../../../features/documents-chat.ts";
import { getProjectFiles } from "../../../features/project-disk.ts";
import { countTextWords } from "../../../features/teachtext-accessories.ts";
import { holdForComposition } from "../../composition.ts";
import { drawAfresh } from "../quick-draft-editor/paper.ts";
import { EmptyFolderNote, ReadingView } from "../quick-draft-editor/view.tsx";
import { adjustmentLayerLabelKey, type FatBitsCellRow, fatBitsCellsMarkup } from "./model.ts";
import {
  type BrushPicker,
  type GrainCanvas,
  type GrainLegendItem,
  type GrainLine,
  type GrainPiece,
  type GrainReadoutItem,
  GrainView,
  type GrainZoomButton,
  type HistogramChart,
} from "./view.tsx";
import { estimateBilibiliVoiceoverSeconds } from "../review-desk/model.ts";
import { quickDraftPreviewIsOpen } from "../quick-draft-editor/window.ts";
import { textExcerpt } from "../quick-draft-intake/model.ts";

let quickDraftGrainZoom = "grain";
let quickDraftFatBitsCells: QuickDraftGrainCell[] = [];

// @ts-check
// 钟点稿 / Quick Draft — composition (文字亮室).
//
// Adjustment layers, protected ranges, compression grain, composite preview,
// and Develop. The writer's own text is the negative and is never rewritten;
// the first layer reads the negative, every later layer reads the output of the
// one before it (one model call each, each output cached), and only Develop
// promotes the composite to the new working body — after a revision is saved
// and the writer confirms. Protection is immutable-sentinel based: a layer
// that breaks a sentinel fails the whole composition.

// The working copy of the stack: the settings' layers (kind, on, step, scope)
// read as the { kind, enabled, strength, mask } the desk's normalizer owns.
// The settings stay the only stored truth; nothing here writes back.

function adjustmentLayersSnapshot(
  record: QuickDraftRecord | null | undefined = window.AISystem6DraftDesk.activeProjectQuickDraft({
    create: false,
  })?.record,
) {
  return window.normalizeAdjustmentLayers(window.darkroomLayersOf(record));
}

function adjustmentLayerState(
  kind = "",
  record: QuickDraftRecord | null | undefined = window.AISystem6DraftDesk.activeProjectQuickDraft({
    create: false,
  })?.record,
) {
  return window.adjustmentLayer(kind, adjustmentLayersSnapshot(record));
}

// The history brush's source state. Photoshop picks one and then paints from
// it; so does this. Empty means the brush is put down.
let quickDraftBrushSource = "";

// One previous text per edited sentence, keyed by what it reads now. It lives
// only as long as the zoom session: FatBits is a magnifier, not a second
// version store.
const quickDraftFatBitsUndo = new Map();

let quickDraftFatBitsBound = false;

// One write at a time: the re-render a write causes must not start another.
let quickDraftFatBitsWriting = false;

let quickDraftFatBitsRuleRegistered = false;

let quickDraftActiveLayerKind = "mingming";

let quickDraftExpandedLayerKind = "";

let quickDraftLayerLayoutObserver: ResizeObserver | null = null;

function layerDescriptionKey(kind = "") {
  const descriptions: Record<string, string> = {
    clean: "quick_draft_layer_clean_desc",
    mingming: "quick_draft_layer_mingming_desc",
    luoluo: "quick_draft_layer_luoluo_desc",
    hkrr: "quick_draft_layer_hkrr_desc",
    density: "quick_draft_layer_density_desc",
  };
  return descriptions[kind] || "";
}

function selectQuickDraftAdjustmentLayer(kind = "") {
  const layers = adjustmentLayersSnapshot();
  if (layers.some((layer) => layer.kind === kind)) quickDraftActiveLayerKind = kind;
  renderAdjustmentLayers(window.AISystem6DraftDesk.activeProjectQuickDraft({ create: false })?.record);
  return quickDraftActiveLayerKind;
}

function quickDraftUsesLayerAccordion() {
  return typeof window.quickDraftUsesDrawerLayout === "function" && window.quickDraftUsesDrawerLayout();
}

// Figure 03 and Figure 07 share one Range/detail object. On a wide desk it
// sits below the stack; in the narrow inspector it moves under the one open
// layer so the rows behave like a Finder disclosure list without duplicating
// controls or state.
function syncQuickDraftLayerDetailPlacement() {
  const stack = window.quickDraftQuery(".draft-desk-layer-stack");
  const section = stack?.closest(".draft-desk-inspector-section");
  const scope = window.quickDraftQuery(".draft-desk-layer-scope-row");
  const detail = document.getElementById("quick-draft-layer-detail");
  const protect = section?.querySelector(".draft-desk-protect");
  if (!stack || !section || !scope || !detail || !protect) return;
  const active = stack.querySelector(`[data-quick-draft-adjustment-layer="${quickDraftExpandedLayerKind}"]`);
  if (quickDraftUsesLayerAccordion() && active && !detail.hidden) {
    active.append(detail, scope);
    return;
  }
  section.insertBefore(scope, protect);
  section.insertBefore(detail, protect);
}

function observeQuickDraftLayerLayout() {
  if (quickDraftLayerLayoutObserver || !window.refs.form || typeof ResizeObserver !== "function") return;
  quickDraftLayerLayoutObserver = new ResizeObserver(() => syncQuickDraftLayerDetailPlacement());
  quickDraftLayerLayoutObserver.observe(window.refs.form);
}

function toggleQuickDraftLayerDisclosure(kind = "") {
  const target = document.getElementById("quick-draft-layer-detail");
  const layers = adjustmentLayersSnapshot();
  if (!target || !layers.some((layer) => layer.kind === kind)) return false;
  const open = quickDraftExpandedLayerKind !== kind || target.hidden;
  quickDraftActiveLayerKind = kind;
  quickDraftExpandedLayerKind = open ? kind : "";
  target.hidden = !open;
  target.classList.remove("is-editing");
  renderAdjustmentLayers(window.AISystem6DraftDesk.activeProjectQuickDraft({ create: false })?.record);
  return open;
}

function toggleQuickDraftLayerDetail() {
  const target = document.getElementById("quick-draft-layer-detail");
  if (!target) return false;
  if (quickDraftUsesLayerAccordion()) {
    if (target.hidden || quickDraftExpandedLayerKind !== quickDraftActiveLayerKind) {
      quickDraftExpandedLayerKind = quickDraftActiveLayerKind;
      target.hidden = false;
      target.classList.remove("is-editing");
    } else {
      target.classList.toggle("is-editing");
    }
    renderAdjustmentLayers(window.AISystem6DraftDesk.activeProjectQuickDraft({ create: false })?.record);
    return !target.hidden;
  }
  const open = Boolean(target.hidden);
  target.hidden = !open;
  target.classList.toggle("is-editing", open);
  window.quickDraftQuery("[data-quick-draft-layer-toggle]")?.setAttribute("aria-expanded", open ? "true" : "false");
  return open;
}

// Three stops instead of a pop-up: one click, and the choice is visible
// without opening anything. The <select> stays as the model -- the change
// handler, the menu rows and the read-only sweep all keep using it -- and the
// segment carries data-requires-write so the write lease locks it too.

function syncLightroomStrengthSegments(select: HTMLSelectElement, layer: QuickDraftAdjustmentLayer) {
  const wrap = select.closest(".select-wrap-inline");
  if (!wrap) return;
  let group = wrap.parentElement?.querySelector<HTMLElement>(`[data-lightroom-strength="${layer.kind}"]`);
  if (!group) {
    const createdGroup = document.createElement("span");
    createdGroup.className = "view-switch draft-desk-strength";
    createdGroup.dataset.lightroomStrength = layer.kind;
    createdGroup.setAttribute("role", "group");
    createdGroup.setAttribute("aria-label", select.getAttribute("aria-label") || tr("quick_draft_adjustment_strength"));
    Array.from(select.options).forEach((option) => {
      const button = document.createElement("button");
      button.type = "button";
      button.className = "view-switch-option";
      button.dataset.requiresWrite = "";
      button.dataset.value = option.value;
      if (option.dataset.i18n) button.dataset.i18n = option.dataset.i18n;
      button.textContent = option.textContent;
      button.addEventListener("click", () => {
        if (select.value === option.value || button.disabled) return;
        select.value = option.value;
        select.dispatchEvent(new Event("change", { bubbles: true }));
      });
      createdGroup.append(button);
    });
    wrap.classList.add("draft-desk-strength-model");
    wrap.after(createdGroup);
    group = createdGroup;
  }
  group.querySelectorAll("button").forEach((button) => {
    const on = button.dataset.value === String(layer.strength);
    button.classList.toggle("is-active", on);
    button.setAttribute("aria-pressed", on ? "true" : "false");
  });
}

function renderAdjustmentLayers(
  record: QuickDraftRecord | null | undefined = window.AISystem6DraftDesk.activeProjectQuickDraft({
    create: false,
  })?.record,
) {
  if (!window.refs.form) return;
  const layers = adjustmentLayersSnapshot(record);
  if (!layers.some((layer) => layer.kind === quickDraftActiveLayerKind)) {
    quickDraftActiveLayerKind = layers.find((layer) => layer.enabled)?.kind || layers[0]?.kind || "mingming";
  }
  const stack = window.quickDraftQuery(".draft-desk-layer-stack");
  if (stack) {
    layers.forEach((layer) => {
      const wrapper = stack.querySelector(`[data-quick-draft-adjustment-layer="${layer.kind}"]`);
      if (wrapper) stack.append(wrapper);
    });
  }
  layers.forEach((layer, index) => {
    const layerLabel = tr(adjustmentLayerLabelKey(layer.kind));
    const checkbox = window.quickDraftQuery<HTMLInputElement>(`[data-quick-draft-adjustment-enabled="${layer.kind}"]`);
    const select = window.quickDraftQuery<HTMLSelectElement>(`[data-quick-draft-adjustment-strength="${layer.kind}"]`);
    if (checkbox) checkbox.checked = layer.enabled;
    if (select) {
      select.value = String(layer.strength);
      syncLightroomStrengthSegments(select, layer);
    }
    const order = window.quickDraftQuery(`[data-quick-draft-layer-order="${layer.kind}"]`);
    if (order) order.textContent = String(index + 1);
    const wrapper = window.quickDraftQuery(`[data-quick-draft-adjustment-layer="${layer.kind}"]`);
    if (wrapper) {
      wrapper.classList.toggle("is-off", !layer.enabled);
      wrapper.classList.toggle("is-active-layer", layer.kind === quickDraftActiveLayerKind);
      wrapper.classList.toggle("is-expanded-layer", layer.kind === quickDraftExpandedLayerKind);
    }
    const disclosure = window.quickDraftQuery(`[data-quick-draft-layer-disclosure="${layer.kind}"]`);
    if (disclosure) {
      const expanded = layer.kind === quickDraftExpandedLayerKind;
      disclosure.setAttribute("aria-expanded", expanded ? "true" : "false");
      disclosure.setAttribute("aria-label", tr("quick_draft_layer_disclosure_aria", layerLabel, expanded));
      disclosure.textContent = expanded ? "▼" : "▶";
    }
  });
  const active = layers.find((layer) => layer.kind === quickDraftActiveLayerKind) || layers[0];
  const summary = window.adjustmentMaskSummary(active?.mask);
  const scope = window.quickDraftQuery("[data-quick-draft-active-layer-scope]");
  if (scope) scope.textContent = tr("quick_draft_layer_scope", summary || tr("quick_draft_layer_scope_all"));
  const mask = window.quickDraftQuery<HTMLInputElement>("[data-quick-draft-active-layer-mask]");
  const activeLabel = tr(adjustmentLayerLabelKey(active?.kind));
  if (mask) {
    mask.value = summary;
    mask.setAttribute("aria-label", tr("quick_draft_layer_mask_aria", activeLabel));
  }
  const description = window.quickDraftQuery("[data-quick-draft-active-layer-description]");
  if (description) description.textContent = tr(layerDescriptionKey(active?.kind));
  window.quickDraftQueryAll<HTMLButtonElement>("[data-quick-draft-active-layer-move]").forEach((button) => {
    button.dataset.quickDraftActiveLayerMove = active?.kind || "";
    const index = layers.findIndex((layer) => layer.kind === active?.kind);
    button.disabled = Number(button.dataset.direction) < 0 ? index <= 0 : index >= layers.length - 1;
    button.setAttribute(
      "aria-label",
      tr(
        Number(button.dataset.direction) < 0 ? "quick_draft_layer_move_up_aria" : "quick_draft_layer_move_down_aria",
        activeLabel,
      ),
    );
  });
  const scopeToggle = window.quickDraftQuery("[data-quick-draft-layer-toggle]");
  const detail = document.getElementById("quick-draft-layer-detail");
  if (scopeToggle && detail) {
    scopeToggle.setAttribute("aria-expanded", detail.classList.contains("is-editing") ? "true" : "false");
  }
  syncQuickDraftLayerDetailPlacement();
  syncQuickDraftMobileAdjustmentActions(record);
  if (typeof updateMenuState === "function") updateMenuState();
}

// The darkroom footer keys are greyed here and nowhere else. Give the grey one
// reason the shared shell can read on tap (and clear it when the key returns);
// a transient model run is left to its loading label, not a second reason.

function markDarkroomAction(
  control: (HTMLElement & { disabled?: boolean }) | null | undefined,
  unavailable: unknown,
  reasonKey = "",
) {
  if (!control) return;
  if (typeof markGrayAffordance === "function") {
    markGrayAffordance(control, Boolean(unavailable), reasonKey);
    return;
  }
  control.disabled = Boolean(unavailable);
  if (unavailable && reasonKey) control.dataset.balloonHelpDisabled = reasonKey;
  else delete control.dataset.balloonHelpDisabled;
}

function syncQuickDraftMobileAdjustmentActions(
  record: QuickDraftRecord | null | undefined = window.AISystem6DraftDesk.activeProjectQuickDraft({
    create: false,
  })?.record,
) {
  // The buttons follow the darkroom's subject, like the menu rows they
  // shortcut, and they ask the same question the rows do (lightroomActionState)
  // so the two can never answer differently. 试看 needs no write access -- it
  // writes only the darkroom record -- but Develop writes the document, and
  // whether it may is the write decision's, not a guess from the window.
  const state = window.lightroomActionState(record);
  const previewButton = window.quickDraftQuery<HTMLButtonElement>("[data-quick-draft-adjustment-apply]");
  const developButton = window.quickDraftQuery<HTMLButtonElement>("[data-quick-draft-adjustment-develop]");
  if (previewButton) markDarkroomAction(previewButton, !state.preview.available, state.preview.reason);
  if (developButton) markDarkroomAction(developButton, !state.develop.available, state.develop.reason);
  // One default key in the footer. Listen owns its own Play default inside the
  // paper, so the footer must not compete with it. Empty paper: the door back
  // is the only live next step. A waiting proof: 冲洗. Otherwise 试看.
  const listenMode = document.querySelector('[data-quick-draft-display="listen"]')?.classList.contains("is-active");
  const backButton = document.getElementById("quick-draft-display-body");
  previewButton?.classList.toggle("default", Boolean(state.hasBody && !state.proof && !listenMode));
  developButton?.classList.toggle("default", Boolean(state.hasBody && state.proof && !listenMode));
  backButton?.classList.toggle("default", !state.hasBody);
}

// A change to the stack is a step in the darkroom's history (⌘Z takes it back).
// The snapshot is taken before the change and recorded after it landed, so a
// write that failed leaves no step behind.
function lightroomStepBefore() {
  return typeof window.lightroomHistoryRead === "function" ? window.lightroomHistoryRead() : null;
}

function lightroomNoteStep(label: string, before: Record<string, unknown> | null) {
  if (typeof window.lightroomRecordStep === "function") window.lightroomRecordStep(label, before);
}

export async function updateAdjustmentLayer(
  kind = "",
  patch: {
    enabled?: boolean;
    strength?: number;
    mask?: QuickDraftLineRange[] | string;
    bypassed?: boolean;
  } = {},
) {
  const previousRecord = window.AISystem6DraftDesk.activeProjectQuickDraft({ create: false })?.record;
  const stepBefore = lightroomStepBefore();
  const next = window.normalizeAdjustmentLayers(
    adjustmentLayersSnapshot().map((layer) => (layer.kind === kind ? { ...layer, ...patch } : layer)),
  );
  const committed = await window.AISystem6DraftDesk.commitQuickDraft({ workspace: { adjustmentLayers: next } });
  if (!committed.ok) {
    window.AISystem6DraftDesk.renderQuickDraft(previousRecord);
    window.setQuickDraftStatus(tr("quick_draft_save_failed"));
    return false;
  }
  lightroomNoteStep(
    "enabled" in patch
      ? "edit_step_layer_switch"
      : "strength" in patch
        ? "edit_step_layer_step"
        : "edit_step_layer_scope",
    stepBefore,
  );
  const record = committed.record;
  renderAdjustmentLayers(record);
  window.updateQuickDraftShellState(record);
  window.syncQuickDraftPrimaryAction(record, Boolean(String(window.refs.draft?.value || "").trim()));
  refreshQuickDraftPreviewIfOpen();
  window.setQuickDraftStatus(tr("quick_draft_adjustment_saved"));
  return next;
}

async function moveAdjustmentLayer(kind = "", direction = -1) {
  const layers = adjustmentLayersSnapshot();
  const index = layers.findIndex((layer) => layer.kind === kind);
  const target = index + (Number(direction) || -1);
  if (index < 0 || target < 0 || target >= layers.length) return layers;
  const next = [...layers];
  const [layer] = next.splice(index, 1);
  if (!layer) return layers;
  next.splice(target, 0, layer);
  const previousRecord = window.AISystem6DraftDesk.activeProjectQuickDraft({ create: false })?.record;
  const stepBefore = lightroomStepBefore();
  const committed = await window.AISystem6DraftDesk.commitQuickDraft({ workspace: { adjustmentLayers: next } });
  if (!committed.ok) {
    window.AISystem6DraftDesk.renderQuickDraft(previousRecord);
    window.setQuickDraftStatus(tr("quick_draft_save_failed"));
    return false;
  }
  lightroomNoteStep("edit_step_layer_move", stepBefore);
  const record = committed.record;
  renderAdjustmentLayers(record);
  window.updateQuickDraftShellState(record);
  window.syncQuickDraftPrimaryAction(record, Boolean(String(window.refs.draft?.value || "").trim()));
  refreshQuickDraftPreviewIfOpen();
  window.setQuickDraftStatus(tr("quick_draft_adjustment_saved"));
  return next;
}

// Every darkroom verb ends here: a layer toggled or moved, a scope set, a
// selection protected, an adjustment run. All six asked the draft's container
// whether the paper was showing, and it stopped carrying that class when the
// views moved windows -- so turning on Reader's Eye changed the stack and left
// the page in front of the writer exactly as it was.
function refreshQuickDraftPreviewIfOpen() {
  if (quickDraftPreviewIsOpen()) {
    renderQuickDraftPreviewPane();
  }
}

// ---- Protected ranges ----------------------------------------------------
// Protection is a property of the text. The UI keeps the writer's mask as
// readable line ranges (a textarea cannot paint spans), but enforcement is
// immutable-sentinel based in app/core/protected-ranges.js: the model never
// sees the protected bytes, and any violation fails the composition.

function protectedRangesSnapshot(
  record: QuickDraftRecord | null | undefined = window.AISystem6DraftDesk.activeProjectQuickDraft({
    create: false,
  })?.record,
) {
  return window.normalizeAdjustmentLayerMask(window.AISystem6DraftDesk.darkroomOf(record).settings?.protected);
}

function renderProtectedRangeControls(
  record: QuickDraftRecord | null | undefined = window.AISystem6DraftDesk.activeProjectQuickDraft({
    create: false,
  })?.record,
) {
  const input = window.quickDraftQuery<HTMLInputElement>("[data-quick-draft-protected-ranges]");
  const ranges = protectedRangesSnapshot(record);
  if (input) input.value = window.adjustmentMaskSummary(ranges);
  const lines = ranges.reduce((total, range) => total + Math.max(0, range.end - range.start + 1), 0);
  const summary = window.quickDraftQuery("[data-quick-draft-protected-summary]");
  if (summary)
    summary.textContent = lines ? tr("quick_draft_protected_summary", lines) : tr("quick_draft_protected_empty");
}

// The lasso, not the marquee: the range shrink-wraps to the lines the drag
// actually caught text on. The rule itself is pure and lives with the rest of
// the protection data in app/core/protected-ranges.js, so a test can execute
// it without a textarea.
// Two named reasons a line may not be reworded, never merged into one number:
// the writer locked it, or it is quoted from a source. The writer's count keeps
// meaning what the writer locked; the citation count says the rest out loud.

function citationRangesSnapshot(
  record: QuickDraftRecord | null | undefined = window.AISystem6DraftDesk.activeProjectQuickDraft({
    create: false,
  })?.record,
) {
  const workspace = normalizeQuickDraftWorkspace(record?.workspace, record);
  const ids = (workspace.materials || []).map((material) => String(material?.id || "")).filter(Boolean);
  if (!ids.length) return [];
  const body = String(window.refs.draft?.value || workspace.body || "");
  return window.AISystem6ProtectedRanges?.citationLineRanges(body, ids) || [];
}

// What a model pass may not touch: the writer's locks plus every citation.
// Every AI write path asks this one function, so a quotation cannot be quietly
// reworded by whichever path forgot to add it.

function modelProtectedRanges(
  record: QuickDraftRecord | null | undefined = window.AISystem6DraftDesk.activeProjectQuickDraft({
    create: false,
  })?.record,
) {
  return window.normalizeAdjustmentLayerMask([
    ...protectedRangesSnapshot(record),
    ...citationRangesSnapshot(record).map((range) => ({ start: range.start, end: range.end })),
  ]);
}

// Where the selection is read from is where the writer is. In the darkroom the
// paper is a rendered pane, not Quick Draft's textarea, so the selection in
// front of the writer is the pane's; the textarea is only asked while Quick
// Draft itself is the window in use. The pane's selection is turned into the
// lines of the darkroom's own subject -- which may be another document.
function lightroomSelectionReport() {
  if (
    typeof window.lightroomPaneSelection === "function" &&
    typeof window.AISystem6LightroomDevelop?.isMenuContext === "function" &&
    window.AISystem6LightroomDevelop.isMenuContext()
  ) {
    return window.lightroomPaneSelection();
  }
  const el = window.refs.draft;
  const ranges = el
    ? window.AISystem6ProtectedRanges?.lassoLineRanges(
        String(el.value || ""),
        Number(el.selectionStart) || 0,
        Number(el.selectionEnd) || 0,
      ) || []
    : [];
  return { ranges, reason: ranges.length ? "" : "empty" };
}

function selectionLineRanges() {
  return lightroomSelectionReport().ranges;
}

function selectionMissingMessage(report: { ranges?: QuickDraftLineRange[]; reason?: string }, fallbackKey: string) {
  if (report.reason === "ambiguous") return tr("lightroom_selection_ambiguous");
  if (report.reason === "not-found") return tr("lightroom_selection_not_found");
  return tr(fallbackKey);
}

async function protectSelectionFromTextarea() {
  const report = lightroomSelectionReport();
  const ranges = report.ranges;
  if (!ranges.length) {
    const message = selectionMissingMessage(report, "quick_draft_protect_no_selection");
    window.setQuickDraftStatus(message);
    setLightroomStatus(message);
    if (
      !(
        typeof window.AISystem6LightroomDevelop?.isMenuContext === "function" &&
        window.AISystem6LightroomDevelop.isMenuContext()
      )
    )
      window.refs.draft?.focus();
    return false;
  }
  const next = window.normalizeAdjustmentLayerMask([...protectedRangesSnapshot(), ...ranges]);
  const previousRecord = window.AISystem6DraftDesk.activeProjectQuickDraft({ create: false })?.record;
  const stepBefore = lightroomStepBefore();
  const committed = await window.AISystem6DraftDesk.commitQuickDraft({ workspace: { protectedRanges: next } });
  if (!committed.ok) {
    window.AISystem6DraftDesk.renderQuickDraft(previousRecord);
    window.setQuickDraftStatus(tr("quick_draft_save_failed"));
    return false;
  }
  lightroomNoteStep("edit_step_protect", stepBefore);
  const record = committed.record;
  renderProtectedRangeControls(record);
  window.updateQuickDraftShellState(record);
  refreshQuickDraftPreviewIfOpen();
  window.setQuickDraftStatus(tr("quick_draft_protect_saved"));
  return true;
}

// A protected range and a layer mask are line numbers, so any edit that adds
// or removes lines above them has to carry them along. The paste takeover
// (app/core/markdown-editor.js) reports its splice here; without this a
// multi-line paste would leave the writer's protection pointing at whatever
// text slid into those line numbers, which reads as protected and is not.

async function notePasteLineShift(
  textarea: HTMLTextAreaElement | null | undefined,
  shift: { delta?: number; [key: string]: unknown } = {},
) {
  if (!window.refs.draft || textarea !== window.refs.draft) return false;
  const runtime = window.AISystem6PasteMarkdown;
  if (!runtime || !Number(shift.delta)) return false;

  const record = window.AISystem6DraftDesk.activeProjectQuickDraft({ create: false })?.record;
  if (!record) return false;
  const ranges = protectedRangesSnapshot(record);
  const layers = adjustmentLayersSnapshot();
  const masked = layers.filter((layer) => (layer.mask || []).length);
  if (!ranges.length && !masked.length) return false;

  const patch: Partial<QuickDraftWorkspace> = {};
  if (ranges.length) {
    patch.protectedRanges = window.normalizeAdjustmentLayerMask(runtime.pasteShiftLineRanges(ranges, shift));
  }
  if (masked.length) {
    patch.adjustmentLayers = layers.map((layer) =>
      (layer.mask || []).length
        ? { ...layer, mask: window.normalizeAdjustmentLayerMask(runtime.pasteShiftLineRanges(layer.mask, shift)) }
        : layer,
    );
  }
  const committed = await window.AISystem6DraftDesk.commitQuickDraft({ workspace: patch });
  if (!committed.ok) return false;
  renderProtectedRangeControls(committed.record);
  renderAdjustmentLayers(committed.record);
  window.updateQuickDraftShellState(committed.record);
  return true;
}

export async function scopeSelectionToLayer(kind = "") {
  const report = lightroomSelectionReport();
  const ranges = report.ranges;
  if (!ranges.length) {
    const message = selectionMissingMessage(report, "quick_draft_scope_no_selection");
    window.setQuickDraftStatus(message);
    setLightroomStatus(message);
    if (
      !(
        typeof window.AISystem6LightroomDevelop?.isMenuContext === "function" &&
        window.AISystem6LightroomDevelop.isMenuContext()
      )
    )
      window.refs.draft?.focus();
    return false;
  }
  const layers = adjustmentLayersSnapshot();
  const layer = layers.find((item) => item.kind === kind);
  if (!layer) return false;
  const merged = window.normalizeAdjustmentLayerMask([...(layer.mask || []), ...ranges]);
  const next = layers.map((item) => (item.kind === kind ? { ...item, mask: merged } : item));
  const previousRecord = window.AISystem6DraftDesk.activeProjectQuickDraft({ create: false })?.record;
  const stepBefore = lightroomStepBefore();
  const committed = await window.AISystem6DraftDesk.commitQuickDraft({ workspace: { adjustmentLayers: next } });
  if (!committed.ok) {
    window.AISystem6DraftDesk.renderQuickDraft(previousRecord);
    window.setQuickDraftStatus(tr("quick_draft_save_failed"));
    return false;
  }
  lightroomNoteStep("edit_step_layer_scope", stepBefore);
  renderAdjustmentLayers(committed.record);
  refreshQuickDraftPreviewIfOpen();
  window.setQuickDraftStatus(tr("quick_draft_scope_saved"));
  return true;
}

function adjustmentStrengthPromptLine(strength = window.ADJUSTMENT_DEFAULT_STRENGTH, zh = true) {
  if (strength === 25) {
    return zh
      ? "- 调整层强度：轻触。只修最影响“当天能录”的问题；当前正文的原句、顺序和口气尽量保留。"
      : "- Adjustment strength: light touch. Fix only what most blocks same-day recording; keep the current body's sentences, order, and voice.";
  }
  if (strength === 75) {
    return zh
      ? "- 调整层强度：重写。可以合并、换序、换词来达到目标，但不新增事实、不丢未测边界、不用风格覆盖事实。"
      : "- Adjustment strength: heavy. You may merge, reorder, and reword to hit the target; never add facts, drop untested boundaries, or let style override facts.";
  }
  return zh
    ? "- 调整层强度：标准。可以合并或微调，但保留作者判断、犹豫和已写出的口气。"
    : "- Adjustment strength: standard. You may merge or tune, but keep the author's judgment, hesitation, and written voice.";
}

// The layer mask is stored against the original body's line numbers; the
// prompt receives the sentinel-protected text, so the mask is remapped onto
// that layout for honest line numbers.
// The personal dictionary is read, never stored. Three sources, all the
// writer's own: a title they typed (a derived title is the body's first
// sentence and says nothing about spelling), Latin names and acronyms the
// draft and its materials repeat (HKRR, iPhone), and -- when the writer keeps
// one -- a project document called 词典 / Dictionary, one term per line.
// Anything with sentence punctuation is a sentence, not a term.
function quickDraftDictionaryTerms() {
  const terms = new Set<string>();
  const add = (value: unknown) => {
    const term = String(value || "")
      .replace(/^[-*•\s]+/, "")
      .trim();
    if (term && term.length <= 16 && !/[。！？!?]/.test(term)) terms.add(term);
  };
  const record = window.AISystem6DraftDesk.activeProjectQuickDraft({ create: false })?.record;
  const workspace = normalizeQuickDraftRecord(record).workspace;
  if (workspace.titleMode === "manual") {
    String(workspace.title || "")
      .split(/[\s,，、:：;；/|]+/)
      .filter((part) => part.length >= 2)
      .forEach(add);
  }
  let materialText = "";
  try {
    materialText = (typeof window.sourceRecordsFromForm === "function" ? window.sourceRecordsFromForm() : [])
      .map((source) => source.text)
      .join("\n");
  } catch {}
  const counts = new Map<string, number>();
  `${workspace.body || ""}\n${materialText}`
    .match(/\b(?:[A-Z][A-Za-z0-9+]{1,15}|[a-z][A-Z][A-Za-z0-9+]{0,14})\b/g)
    ?.forEach((word) => {
      counts.set(word, (counts.get(word) || 0) + 1);
    });
  counts.forEach((count, word) => {
    if (count >= 2 || /^[A-Z0-9+]{2,}$/.test(word)) add(word);
  });
  const files = typeof getProjectFiles === "function" ? getProjectFiles() : [];
  files.forEach((file) => {
    const name = String(file?.name || "").trim();
    if (/^(词典|詞典|dictionary)(\.\w+)?$/i.test(name))
      String(file.body || "")
        .split(/\n+/)
        .forEach(add);
  });
  return [...terms].slice(0, 120);
}

// The project dictionary a clean-up pass corrects misheard words against. It is
// the one dynamic line a layer's prompt file cannot hold, so it is appended to
// the file's own instructions.

function quickDraftDictionaryLine(zh = true) {
  const terms = quickDraftDictionaryTerms();
  if (!terms.length) return "";
  return zh
    ? `项目词典（听错时按这里改正写法）：${terms.join("、")}`
    : `Project dictionary (use these spellings when a word was misheard): ${terms.join(", ")}`;
}

// Each layer's instructions live in a prompt file (content/ai-prompts/other-apps),
// so the writer can read them in the Finder and rewrite them for the project.
// The layer's kind names the file; its stop picks the wording inside it.
const LIGHTROOM_LAYER_PROMPT_IDS = Object.freeze({
  clean: "other-apps.darkroom-clean",
  mingming: "other-apps.darkroom-reader-eye",
  luoluo: "other-apps.darkroom-listener-ear",
  hkrr: "other-apps.darkroom-hkrr-lift",
  density: "other-apps.darkroom-density",
});

const LIGHTROOM_LAYER_RULES_ID = "other-apps.darkroom-layer-rules";

// Resolving a prompt file also files a run record, so a run resolves each one
// once and reuses it for every layer: the shared rules are one record, not one
// per layer.

let lightroomPromptMemo: Map<string, string> | null = null;

function lightroomPromptFile(id: string, zh = true) {
  const key = `${id}:${zh ? "zh" : "en"}`;
  if (lightroomPromptMemo?.has(key)) return lightroomPromptMemo.get(key) || "";
  const text = resolveWritingRoutePrompt(id, zh ? "zh" : "en");
  lightroomPromptMemo?.set(key, text);
  return text;
}

// One layer's instructions as the model reads them: its prompt file at its own
// stop, plus the project dictionary for a clean-up. No names, no strength
// sentence written in code.

function lightroomLayerInstruction(layer: Partial<QuickDraftAdjustmentLayer> = {}, zh = true) {
  const kind = String(layer?.kind || "");
  const id = LIGHTROOM_LAYER_PROMPT_IDS[kind as keyof typeof LIGHTROOM_LAYER_PROMPT_IDS];
  if (!id) return "";
  const develop = window.AISystem6DarkroomDevelop;
  if (!develop) return "";
  const parsed = develop.parseLayerPrompt(lightroomPromptFile(id, zh));
  const step = window.AISystem6DarkroomRecord?.darkroomStepFromStrength(layer?.strength) ?? 2;
  const text = develop.layerPromptText(parsed, step);
  return [text, kind === "clean" ? quickDraftDictionaryLine(zh) : ""].filter(Boolean).join("\n");
}

// Where in its input a layer works. `scopeLines` is already in the input's own
// line numbers (the composition rule remaps the first layer's scope onto the
// sentinel layout and clamps a later layer's to the text it reads).

function lightroomScopeLine(scoped: boolean, scopeLines: QuickDraftLineRange[] = [], zh = true) {
  if (!scoped) return zh ? "本层作用于全文。" : "This layer applies to the whole text.";
  if (!scopeLines.length) {
    return zh
      ? "本层蒙版所在的行全部受保护，这一层不改任何内容。"
      : "Every line this layer masks is protected; this layer changes nothing.";
  }
  const summary = window.adjustmentMaskSummary(scopeLines);
  return zh
    ? `本层只作用于下面正文的第 ${summary} 行；其余行保持原样，不要给建议。`
    : `This layer applies only to lines ${summary} of the text below; leave every other line alone.`;
}

// Kept for the guest bridge, which asks for one layer's instruction beside a
// protected body: the same file text and the same scope sentence the develop
// pipeline sends, composed for a single layer.

function adjustmentLayerCompositionInstruction(
  layer: Partial<QuickDraftAdjustmentLayer> = {},
  zh = true,
  protectedRanges: QuickDraftLineRange[] = protectedRangesSnapshot(),
) {
  const originalMask = window.normalizeAdjustmentLayerMask(layer?.mask);
  const maskRanges =
    window.AISystem6ProtectedRanges?.remapLineRangesAfterSentinels(originalMask, protectedRanges) || [];
  return [lightroomLayerInstruction(layer, zh), lightroomScopeLine(originalMask.length > 0, maskRanges, zh)]
    .filter(Boolean)
    .map((line) => `- ${line}`)
    .join("\n");
}

// The prompt lists the sentinel tokens and demands they survive verbatim.
// Enforcement is strict verification in text-compose after the pass.

export function protectedSentinelBlock(sentinels: QuickDraftProtectedSentinel[] = [], zh = true) {
  if (!sentinels.length) return "";
  const tokens = sentinels.map((entry) => entry.token).join(" ");
  return zh
    ? [
        "- 以下是正文里的受保护占位符（每个占位符代表一段你不许改动的原文）：",
        tokens,
        "- 输出中必须原样保留每一个占位符，且每个只出现一次：不能改字、不能换大小写、不能删、不能重复，也不能新增任何类似的占位符。",
      ].join("\n")
    : [
        "- The protected placeholders below mark text you must never change:",
        tokens,
        "- Reproduce every placeholder verbatim in the output, exactly once each: no rewording, no case changes, no deletions, no duplicates, and no new look-alike placeholders.",
      ].join("\n");
}

function grainMaskEntries(bodyText = "") {
  const lineCount = String(bodyText || "").split("\n").length;
  return adjustmentLayersSnapshot()
    .filter((layer) => layer.enabled)
    .map((layer) => ({
      kind: layer.kind,
      label: tr(adjustmentLayerLabelKey(layer.kind)),
      ranges: window.adjustmentLayerMaskRanges(layer, lineCount),
    }))
    .filter((entry) => entry.ranges.length);
}

// ---- Non-destructive composition and develop ----------------------------
// Body = negative + enabled adjustments applied in stored order. The first
// layer reads the negative and every later layer reads the output of the one
// before it: one model call per layer, each output cached in the darkroom
// record under the hash of what the layer read and how it was set, so a change
// to layer 3 re-runs layer 3 and nothing before it. The pure rule lives in
// app/core/text-compose.js; this module keeps the prompt, the model call, and
// the record writes.

const QUICK_DRAFT_COMPOSITION_PROMPT_VERSION = 3;

let quickDraftLastComposite = "";

let quickDraftLastCompositeKey = "";

// The composite text is already durable in the darkroom record the moment a
// preview commits below; this id only carries the receipt across to whichever
// explicit action the writer takes next — Develop (adopted) or Discard
// (rejected) — so that decision is on the honest record too.
let quickDraftLastCompositeReceiptId = "";

function quickDraftCompositeSource(
  record: QuickDraftRecord | null | undefined = window.AISystem6DraftDesk.activeProjectQuickDraft({
    create: false,
  })?.record,
) {
  const workspace = normalizeQuickDraftWorkspace(record?.workspace, record);
  // The composite reads the darkroom's subject: usually the draft in front of
  // the writer, but a developed document composes from its own text — the
  // instruments must never read one text and report on another.
  const base = window.lightroomSubject
    ? window.AISystem6DraftDesk.lightroomBodyText()
    : String(window.refs.draft?.value || workspace.body || "");
  const negative = String(window.AISystem6DraftDesk.darkroomOf(record).negative || "");
  return hasRecordedNegative(record) && negative.trim() ? negative : base;
}

// The stack, as far as a run is concerned. Adjustments off is the bypass: the
// layers stay as they are, and nothing is asked of the model.

function enabledAdjustmentLayers(
  record: QuickDraftRecord | null | undefined = window.AISystem6DraftDesk.activeProjectQuickDraft({
    create: false,
  })?.record,
) {
  if (window.AISystem6DraftDesk.darkroomOf(record).settings?.disabled === true) return [];
  return adjustmentLayersSnapshot(record).filter((layer) => layer.enabled);
}

function compositionCacheContext(
  record: QuickDraftRecord | null | undefined = window.AISystem6DraftDesk.activeProjectQuickDraft({
    create: false,
  })?.record,
) {
  const workspace = normalizeQuickDraftWorkspace(record?.workspace, record);
  // A format and a length belong to the draft the desk is writing. Another
  // document has neither, and borrowing the draft's would split its cache by a
  // setting that never reached it.
  const own = typeof window.lightroomSubjectIsOwnDraft !== "function" || window.lightroomSubjectIsOwnDraft();
  const targetFormat = own ? normalizeScenario(window.refs.format?.value || workspace.intake.setup.scenario) : "";
  return {
    language: currentLanguage,
    targetFormat,
    targetDuration: own
      ? normalizeDuration(window.refs.duration?.value || workspace.intake.setup.targetDuration, targetFormat)
      : "",
    modelId:
      typeof getLocalModelRequestName === "function" ? getLocalModelRequestName() : modelInput?.value?.trim() || "",
    promptVersion: QUICK_DRAFT_COMPOSITION_PROMPT_VERSION,
  };
}

// The layer outputs this document already has, as a Map-shaped cache. The
// entries live in the darkroom record; a run writes them back at its end.

function lightroomLayerCache(
  record: QuickDraftRecord | null | undefined = window.AISystem6DraftDesk.activeProjectQuickDraft({
    create: false,
  })?.record,
  onChange?: () => void,
) {
  return (
    window.AISystem6DarkroomRecord?.createDarkroomLayerCache(
      window.AISystem6DraftDesk.darkroomOf(record).layerCache || [],
      {
        onChange,
      },
    ) || { entries: () => [] }
  );
}

// A clean-up's output depends on the project dictionary, which is not part of
// its input, so the dictionary is part of its key.

function lightroomLayerExtra(layer: Partial<QuickDraftAdjustmentLayer> | null | undefined) {
  return layer?.kind === "clean" ? quickDraftDictionaryTerms().join("|") : "";
}

// Layers a run would actually call, with the sentinel/scope rules applied once
// so the preview, the plan and the status line agree on the number.

function lightroomRunPlan(
  record: QuickDraftRecord | null | undefined = window.AISystem6DraftDesk.activeProjectQuickDraft({
    create: false,
  })?.record,
) {
  const layers = enabledAdjustmentLayers(record);
  const source = quickDraftCompositeSource(record);
  return {
    layers,
    source,
    ...window.planLayerRun({
      source,
      layers,
      protectedRanges: protectedRangesSnapshot(record),
      cache: lightroomLayerCache(record),
      cacheContext: compositionCacheContext(record),
      layerExtra: lightroomLayerExtra,
    }),
  };
}

// What the paper can show for the current stack. `proof` says the text is a
// real composite of the stack as it now stands (a stored one, or one rebuilt
// entirely from cached layers); without it the text is just the body and
// there is nothing to develop.

function currentCompositeState(
  record: QuickDraftRecord | null | undefined = window.AISystem6DraftDesk.activeProjectQuickDraft({
    create: false,
  })?.record,
) {
  const workspace = normalizeQuickDraftWorkspace(record?.workspace, record);
  const body = window.lightroomSubject
    ? window.AISystem6DraftDesk.lightroomBodyText()
    : String(window.refs.draft?.value || workspace.body || "");
  const layers = enabledAdjustmentLayers(record);
  if (!layers.length) return { text: body, ready: true, stale: false, proof: false };
  const source = quickDraftCompositeSource(record);
  const key = window.composeCacheKey({
    source,
    layers,
    protectedRanges: protectedRangesSnapshot(record),
    ...compositionCacheContext(record),
  });
  const darkroom = window.AISystem6DraftDesk.darkroomOf(record);
  if (darkroom.currentKey === key && darkroom.composite) {
    return { text: darkroom.composite, ready: true, stale: false, proof: true };
  }
  const plan = lightroomRunPlan(record);
  // A stack whose every layer is already cached is a proof without a call --
  // unless the writer threw that proof away, which stays thrown away until the
  // next preview of the same stack.
  if (plan.total > 0 && plan.calls === 0 && plan.text && darkroom.discardedKey !== key) {
    return { text: plan.text, ready: true, stale: false, proof: true };
  }
  if (quickDraftLastCompositeKey === key && quickDraftLastComposite) {
    return { text: quickDraftLastComposite, ready: true, stale: false, proof: true };
  }
  if (!quickDraftLastCompositeKey) {
    return { text: body, ready: true, stale: false, proof: false };
  }
  return { text: quickDraftLastComposite || body, ready: false, stale: true, proof: false };
}

function renderQuickDraftReadingView() {
  if (!window.refs.preview) return;
  const state = currentCompositeState();
  if (!state.ready) {
    drawAfresh(
      window.refs.preview,
      "quickDraft:reading",
      h(EmptyFolderNote, { message: tr("quick_draft_composite_pending") }),
    );
    return;
  }
  // The renderer's Markdown stays a string, inside the reading wrapper.
  drawAfresh(window.refs.preview, "quickDraft:reading", h(ReadingView, { markdownHtml: quickDraftMarkdownHtml(state.text) }));
}

// The model sees one layer at a time. The frame is structure only -- which
// layer this is, where it works, and the source -- and every instruction in it
// comes from a prompt file.

interface LightroomLayerPromptArgs {
  input?: string;
  sentinels?: QuickDraftProtectedSentinel[];
  layer?: Partial<QuickDraftAdjustmentLayer>;
  index?: number;
  count?: number;
  scopeLines?: QuickDraftLineRange[];
}

interface LightroomLayerModelCallArgs extends LightroomLayerPromptArgs {
  signal?: AbortSignal | null | undefined;
  onProgress?: ((chars: number) => void) | undefined;
}

function buildLayerPrompt({
  input = "",
  sentinels = [],
  layer = {},
  index = 0,
  count = 1,
  scopeLines = [],
}: LightroomLayerPromptArgs) {
  const zh = currentLanguage === "zh";
  const own = typeof window.lightroomSubjectIsOwnDraft !== "function" || window.lightroomSubjectIsOwnDraft();
  let context = "";
  if (own) {
    const firstDay = firstDaySnapshot();
    const targetFormat = normalizeScenario(window.refs.format?.value || FIRST_DAY_FORMAT);
    const targetDuration = normalizeDuration(window.refs.duration?.value, targetFormat);
    context = [
      `${zh ? "对象/标题" : "Subject/title"}: ${meaningfulFirstDayTitle(firstDay.title) || firstDay.subject || window.titleFromBody(input)}`,
      `${zh ? "稿件类型" : "Format"}: ${formatLabel(targetFormat)}`,
      `${zh ? "目标长度" : "Target length"}: ${durationLabel(targetDuration, targetFormat)}`,
    ].join("\n");
  } else {
    context = `${zh ? "文档" : "Document"}: ${String(window.lightroomSubject?.name || window.titleFromBody(input) || "")}`;
  }
  const scoped = window.normalizeAdjustmentLayerMask(layer?.mask).length > 0;
  const label = tr(adjustmentLayerLabelKey(layer?.kind));
  return [
    zh
      ? `文字亮室逐层调整，第 ${index + 1}/${count} 层「${label}」：只做这一层，返回整篇正文。`
      : `Text Lightroom, adjustment layer ${index + 1} of ${count}, ${label}: do this layer only and return the whole text.`,
    context,
    lightroomLayerInstruction(layer, zh),
    lightroomScopeLine(scoped, scopeLines, zh),
    lightroomPromptFile(LIGHTROOM_LAYER_RULES_ID, zh),
    zh
      ? "输入正文（受保护内容已被占位符替换，保持原样）："
      : "Input text (protected content is already replaced by placeholders):",
    input || (zh ? "（输入为空）" : "(empty input)"),
    protectedSentinelBlock(sentinels, zh),
  ]
    .filter(Boolean)
    .join("\n\n");
}

// A layer returns about as much text as it was given. The old flat 5200 was
// sized for a spoken draft; a longer document needs its own room, bounded so a
// runaway reply still ends.

function lightroomLayerTokenBudget(input = "") {
  return Math.min(8000, Math.max(1600, Math.ceil(String(input).length * 1.1) + 400));
}

function cleanLayerOutput(markdown = "") {
  return stripQuickDraftModelFence(markdown)
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

// One layer, one call, streamed. A stream is what keeps a local model honest
// about being alive: the local client abandons a call that does not begin
// answering within 45 seconds and one that goes quiet mid-answer, instead of
// leaving the desk marked busy for the whole of a long document.

async function lightroomLayerModelCall({
  layer,
  index,
  count,
  input,
  sentinels,
  scopeLines,
  signal,
  onProgress,
}: LightroomLayerModelCallArgs) {
  const prompt = buildLayerPrompt({
    ...(input !== undefined ? { input } : {}),
    ...(sentinels !== undefined ? { sentinels } : {}),
    ...(layer !== undefined ? { layer } : {}),
    ...(index !== undefined ? { index } : {}),
    ...(count !== undefined ? { count } : {}),
    ...(scopeLines !== undefined ? { scopeLines } : {}),
  });
  const response = await fetchModelPayload(
    {
      model:
        typeof getLocalModelRequestName === "function" ? getLocalModelRequestName() : modelInput?.value?.trim() || "",
      messages: withMarkdownModelMessages([{ role: "user", content: prompt }]),
      temperature: 0.4,
      max_tokens: lightroomLayerTokenBudget(input),
      ai_system6_task_kind: "mingming_rewrite",
      stream: true,
    },
    signal ?? null,
  );
  if (!response.ok) {
    throw new Error(serviceErrorDetail(response.status, await response.text()));
  }
  const contentType = response.headers?.get?.("content-type") || "";
  let raw = "";
  if (response.body && /event-stream|text\/plain|octet-stream/i.test(contentType)) {
    const final = await readChatCompletionStream(
      response,
      (snapshot: unknown) => onProgress?.(String(snapshot || "").length),
      signal,
    );
    raw = String(final?.content || "").trim();
  } else {
    const result = (await response.json().catch(() => ({}))) as {
      choices?: Array<{ message?: { content?: string } }>;
    };
    raw = String(result?.choices?.[0]?.message?.content || "").trim();
  }
  return cleanLayerOutput(raw);
}

// The darkroom's own status line. The Quick Draft status bar is not on screen
// while the darkroom is the front window, so a run that reported only there
// ran in silence.

export function setLightroomStatus(message = "") {
  const status = document.getElementById("lightroom-status");
  if (status) status.textContent = String(message || "");
}

async function applyAdjustmentLayers() {
  const slot = window.AISystem6DraftDesk.activeProjectQuickDraft();
  if (!slot) {
    window.setQuickDraftStatus(tr("quick_draft_no_project"));
    return false;
  }
  // The line above has already created the record, so the task needs no create flag.
  const task = window.AISystem6DraftDesk.createQuickDraftAsyncTask();
  if (!task) {
    window.setQuickDraftStatus(tr("quick_draft_no_project"));
    return false;
  }
  window.AISystem6ModelUserErrors?.registerRetryable?.({
    owner: "quickDraft-adjustment",
    projectId: task.projectId,
    callback: () => applyAdjustmentLayers(),
  });
  const layers = enabledAdjustmentLayers(slot.record);
  if (!layers.length) {
    window.setQuickDraftStatus(tr("quick_draft_apply_none"));
    setLightroomStatus(tr("quick_draft_apply_none"));
    return false;
  }
  if (!window.quickDraftModelAvailable()) {
    window.setQuickDraftStatus(tr("quick_draft_connect_ai"));
    setLightroomStatus(tr("quick_draft_connect_ai"));
    return false;
  }
  const source = quickDraftCompositeSource(slot.record);
  if (!String(source || "").trim()) {
    window.setQuickDraftStatus(tr("quick_draft_empty_body"));
    setLightroomStatus(tr("quick_draft_empty_body"));
    window.refs.draft?.focus();
    return false;
  }
  const requestGuard = window.beginQuickDraftRequest();
  window.setBusy(true);
  let cacheDirty = false;
  lightroomPromptMemo = new Map();
  const cache = lightroomLayerCache(slot.record, () => {
    cacheDirty = true;
  });
  try {
    const protectedRanges = protectedRangesSnapshot(slot.record);
    const cacheContext = compositionCacheContext(slot.record);
    const plan = window.planLayerRun({
      source,
      layers,
      protectedRanges,
      cache,
      cacheContext,
      layerExtra: lightroomLayerExtra,
    });
    if (!plan.total) {
      window.setQuickDraftStatus(tr("quick_draft_apply_none"));
      setLightroomStatus(tr("quick_draft_apply_none"));
      return false;
    }
    // Say how many layers will be called before calling any of them.
    const announced = tr("lightroom_run_plan", plan.calls, plan.total, plan.cached);
    window.setQuickDraftStatus(announced);
    setLightroomStatus(announced);
    const labelOf = (kind: string) => tr(adjustmentLayerLabelKey(kind));
    const composed = await window.composeDocument({
      source,
      layers,
      protectedRanges,
      cache,
      cacheContext,
      layerExtra: lightroomLayerExtra,
      runModel: (args: LightroomLayerModelCallArgs) =>
        lightroomLayerModelCall({
          ...args,
          signal: requestGuard.signal,
          onProgress: (chars: number) =>
            setLightroomStatus(
              tr(
                "lightroom_run_layer_streaming",
                (args.index ?? 0) + 1,
                args.count ?? 1,
                labelOf(args.layer?.kind || ""),
                chars,
              ),
            ),
        }),
      onLayer: (step: { cached?: boolean; kind?: string }, meta: { index?: number; count?: number }) =>
        setLightroomStatus(
          tr(
            step.cached ? "lightroom_run_layer_cached" : "lightroom_run_layer_done",
            Number(meta.index || 0) + 1,
            Number(meta.count || 0),
            labelOf(step.kind || ""),
          ),
        ),
    });
    const composedText = composed.text || "";
    quickDraftLastComposite = composedText;
    quickDraftLastCompositeKey = window.composeCacheKey({
      source,
      layers,
      protectedRanges: composed.ranges,
      ...cacheContext,
    });
    if (typeof window.noteLightroomRun === "function") window.noteLightroomRun();
    if (!task.stillOwnsActiveProject()) {
      // The writer switched projects while the model composed. Discard the
      // composite: it belongs to the old project and must not touch Project B.
      return false;
    }
    const currentRecord = task.currentRecord();
    const committed = await task.commit(
      {
        workspace: {
          composition: {
            ...window.AISystem6DraftDesk.darkroomOf(currentRecord),
            layerCache: cache.entries(),
            currentKey: quickDraftLastCompositeKey,
            composite: composedText,
            generatedAt: new Date().toISOString(),
            discardedKey: "",
            sourceHash: window.textComposeHash(source),
          },
        },
      },
      { captureForm: false },
    );
    if (!committed.ok) throw new Error(String(committed.error || committed.reason || tr("quick_draft_save_failed")));
    window.AISystem6DraftDesk.renderQuickDraft(committed.record);
    // Apply means look: the composite opens in the reading view, because the
    // body itself stays untouched until develop.
    if (!(quickDraftPreviewIsOpen() && window.quickDraftDisplayMode === "read")) window.setQuickDraftDisplayMode("read");
    window.setQuickDraftStatus(tr("quick_draft_apply_done"));
    window.noteLightroomReceipt("quick_draft_preview_adjustments", { model: window.quickDraftConnectedModelName() });
    if (typeof window.AISystem6LightroomDevelop?.refreshChrome === "function")
      window.AISystem6LightroomDevelop.refreshChrome();
    const composedRecorded = await window.AISystem6RunReceipts?.recordModelAnswer?.({
      projectId: task.projectId,
      sourceAppId: "quickDraft",
      intent: "apply-adjustment-layers",
      provider: typeof cloudConfig !== "undefined" && cloudConfig?.active && cloudCredentialReady() ? "cloud" : "local",
      model: window.quickDraftConnectedModelName(),
      answerText: composedText,
    });
    quickDraftLastCompositeReceiptId = String(composedRecorded?.receiptId || "");
    window.AISystem6ModelUserErrors?.clearRetryable?.("quickDraft-adjustment");
    return true;
  } catch (error) {
    const timedOut = window.quickDraftRequestTimedOut(error, requestGuard);
    const err =
      error && typeof error === "object" ? (error as { name?: unknown; code?: unknown; kind?: unknown }) : null;
    if (err?.name !== "AbortError" || timedOut) {
      if (err?.code === "PROTECTED_RANGE_VIOLATION") {
        const message = tr("quick_draft_protect_failed", quickDraftFailureMessage(error));
        window.setQuickDraftStatus(message);
        setLightroomStatus(message);
      } else if (err?.code === "EMPTY_LAYER_OUTPUT") {
        const message = tr(
          "lightroom_layer_empty",
          tr(adjustmentLayerLabelKey(typeof err.kind === "string" ? err.kind : "")),
        );
        window.setQuickDraftStatus(message);
        setLightroomStatus(message);
      } else {
        presentQuickDraftModelFailure(error, timedOut ? { timeout: true } : {});
        setLightroomStatus(quickDraftFailureMessage(error));
      }
    }
    // The layers that finished are real work: keep them, so the retry (or the
    // next preview) picks up where this one stopped instead of paying again.
    if (cacheDirty && task.stillOwnsActiveProject()) {
      task
        .commit({ workspace: { layerCache: cache.entries() as QuickDraftLayerCacheEntry[] } }, { captureForm: false })
        .catch(() => {});
    }
    return false;
  } finally {
    lightroomPromptMemo = null;
    window.settleQuickDraftRequest(requestGuard);
    window.setBusy(false);
  }
}

// Develop is an explicit action, never a side effect of export: the current
// composite is written into the document only after (1) a revision of the
// current text is saved and (2) the writer confirms this becomes the new
// working body. It writes through whoever owns the document -- Quick Draft for
// its own draft, TeachText for a document it holds, the record for one nobody
// is editing -- and never through a window that does not hold the pen. Any
// failure leaves the original text untouched.
async function developAdjustmentLayers() {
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
  // The line above has already created the record, so the task needs no create flag.
  const task = window.AISystem6DraftDesk.createQuickDraftAsyncTask();
  if (!task) {
    window.setQuickDraftStatus(tr("quick_draft_no_project"));
    return false;
  }
  if (window.lightroomNegativeReport(slot.record)?.state === "stale") {
    // The proof is built from the negative, and the writer has kept writing past
    // it: developing now would replace their newer words with a rewrite of older
    // ones. Re-shooting first makes the proof start from what they wrote last.
    window.setQuickDraftStatus(tr("lightroom_develop_stale"));
    setLightroomStatus(tr("lightroom_develop_stale"));
    return false;
  }
  const state = currentCompositeState(slot.record);
  if (!state.ready || !state.proof || !String(state.text || "").trim()) {
    window.setQuickDraftStatus(tr("quick_draft_develop_none"));
    setLightroomStatus(tr("quick_draft_develop_none"));
    return false;
  }
  const composite = state.text;
  const previousBody = window.AISystem6DraftDesk.lightroomBodyText();
  const confirmed = await showSystemModal(tr("quick_draft_develop_confirm"), "confirm");
  if (confirmed !== "yes") {
    window.setQuickDraftStatus(tr("quick_draft_develop_cancelled"));
    return false;
  }
  if (!task.stillOwnsActiveProject()) return false;
  const historyBefore = typeof window.lightroomHistoryRead === "function" ? window.lightroomHistoryRead() : null;
  const documentId = window.AISystem6DraftDesk.lightroomSubjectDocumentId();
  if (documentId && typeof createDocumentRevision === "function") {
    try {
      await createDocumentRevision({
        projectId: task.projectId,
        documentId,
        body: previousBody,
        origin: "system",
        operation: "quick-draft-develop",
      });
    } catch (_error) {
      window.setQuickDraftStatus(tr("quick_draft_develop_revision_failed"));
      setLightroomStatus(tr("quick_draft_develop_revision_failed"));
      return false;
    }
  }
  if (!task.stillOwnsActiveProject()) return false;
  const darkroom = window.AISystem6DraftDesk.darkroomOf(slot.record);
  const now = new Date().toISOString();

  const workspacePatch: Partial<QuickDraftWorkspace> = {};
  const patch: QuickDraftWorkspacePatch = { workspace: workspacePatch };
  if (previousBody.trim()) {
    const version = normalizeQuickDraftVersion({
      id: stableId("version"),
      body: previousBody,
      title: window.lightroomSubject ? String(window.lightroomSubject.name || "") : slot.record.workspace.title,
      createdAt: now,
      reason: "before-develop",
      source: "quick-draft",
    });
    workspacePatch.versions = (window.AISystem6DarkroomRecord?.pruneDarkroomVersions([
      ...darkroom.versions,
      version,
    ]) || [...darkroom.versions, version]) as QuickDraftVersion[];
  }
  workspacePatch.adjustmentLayers = window.normalizeAdjustmentLayers(
    adjustmentLayersSnapshot(slot.record).map((layer) => ({ ...layer, enabled: false })),
  );
  const nextComposition: QuickDraftDarkroomRecord = {
    ...darkroom,
    currentKey: window.composeCacheKey({
      source: quickDraftCompositeSource(slot.record),
      layers: enabledAdjustmentLayers(slot.record),
      protectedRanges: protectedRangesSnapshot(slot.record),
      ...compositionCacheContext(slot.record),
    }),
    composite,
    generatedAt: now,
    modelDelivered: composite,
    modelDeliveredAt: now,
  };
  if (!hasRecordedNegative(slot.record)) {
    nextComposition.negative = previousBody;
    nextComposition.negativeUpdatedAt = now;
  }
  workspacePatch.composition = nextComposition;
  quickDraftLastComposite = "";
  quickDraftLastCompositeKey = "";
  if (decision.path === "draft") {
    // Quick Draft's own draft is written in the same commit as the record.
    patch.stage = "draft";
    workspacePatch.body = composite;
    workspacePatch.title = window.titleFromBody(composite);
    if (window.refs.draft) window.refs.draft.value = composite;
    const committed = await task.commit(patch, { captureForm: false });
    if (!committed.ok) {
      // The composite must not masquerade as the working body when the write
      // failed; restore the original text and leave the record modified.
      if (window.refs.draft) window.refs.draft.value = previousBody;
      window.AISystem6DraftDesk.renderQuickDraft(
        window.AISystem6DraftDesk.activeProjectQuickDraft({ create: false })?.record,
      );
      window.setQuickDraftStatus(tr("quick_draft_save_failed"));
      return false;
    }
    window.AISystem6DraftDesk.renderQuickDraft(committed.record);
  } else {
    // Another owner holds the pen: the text goes through it first, and the
    // darkroom's record only follows a write that landed.
    const written = await window.lightroomApplyBody(composite, {
      operation: "darkroom-develop",
      previousBody,
      decision,
    });
    if (!written.ok) {
      const message = tr("lightroom_write_failed");
      window.setQuickDraftStatus(message);
      setLightroomStatus(message);
      return false;
    }
    const committed = await task.commit(patch, { captureForm: false });
    if (!committed.ok) {
      await window.lightroomApplyBody(previousBody, {
        operation: "darkroom-develop-rollback",
        previousBody: composite,
        decision,
      });
      window.setQuickDraftStatus(tr("quick_draft_save_failed"));
      setLightroomStatus(tr("quick_draft_save_failed"));
      return false;
    }
    window.AISystem6DraftDesk.renderQuickDraft(committed.record);
  }
  window.setQuickDraftStatus(tr("quick_draft_develop_done"));
  window.noteLightroomReceipt("quick_draft_develop", { model: window.quickDraftConnectedModelName() });
  if (typeof window.lightroomRecordStep === "function") window.lightroomRecordStep("edit_step_develop", historyBefore);
  if (quickDraftLastCompositeReceiptId) {
    window.AISystem6RunReceipts?.recordUserAction?.(quickDraftLastCompositeReceiptId, {
      action: "accept",
      finalBodyHash: typeof contentHash === "function" ? contentHash(composite) : "",
    });
    quickDraftLastCompositeReceiptId = "";
  }
  return true;
}

// Throwing away a proof. Until now the only way out of a composite you did not
// want was to toggle layers until the cache key changed, which is not a way
// out, it is a coincidence. This clears the darkroom's composite fields and
// the in-memory cache of the last one; the body was never touched, so there is
// nothing to restore.
async function discardLightroomComposite() {
  const slot = window.AISystem6DraftDesk.activeProjectQuickDraft();
  if (!slot) {
    window.setQuickDraftStatus(tr("quick_draft_no_project"));
    return false;
  }
  // The line above has already created the record, so the task needs no create flag.
  const task = window.AISystem6DraftDesk.createQuickDraftAsyncTask();
  if (!task) {
    window.setQuickDraftStatus(tr("quick_draft_no_project"));
    return false;
  }
  // The layers' outputs stay cached (that is work already paid for), so the
  // proof has to be marked thrown away or it would rebuild itself from them.
  const discardedKey = window.composeCacheKey({
    source: quickDraftCompositeSource(slot.record),
    layers: enabledAdjustmentLayers(slot.record),
    protectedRanges: protectedRangesSnapshot(slot.record),
    ...compositionCacheContext(slot.record),
  });
  quickDraftLastComposite = "";
  quickDraftLastCompositeKey = "";
  const committed = await task.commit(
    {
      workspace: {
        composition: {
          ...window.AISystem6DraftDesk.darkroomOf(task.currentRecord()),
          currentKey: "",
          composite: "",
          generatedAt: "",
          discardedKey,
        },
      },
    },
    { captureForm: false },
  );
  if (!committed.ok) {
    window.setQuickDraftStatus(tr("quick_draft_save_failed"));
    return false;
  }
  window.AISystem6DraftDesk.renderQuickDraft(committed.record);
  window.setQuickDraftStatus(tr("lightroom_composite_discarded"));
  if (quickDraftLastCompositeReceiptId) {
    window.AISystem6RunReceipts?.recordUserAction?.(quickDraftLastCompositeReceiptId, { action: "reject" });
    quickDraftLastCompositeReceiptId = "";
  }
  return true;
}

function looksLikePlaceholderDraft(text = "") {
  const value = String(text || "");
  return /(?:请(?:您|你)?提供|此处需要|待填写|需要(?:您|你)?提供|placeholder)/i.test(value);
}

function comparableDraftText(text = "") {
  return String(text || "")
    .replace(/[\s　]+/g, "")
    .replace(/[，。！？、；：,.!?;:()[\]（）【】《》"'“”‘’`*_#>-]/g, "")
    .toLowerCase();
}

function hasMeaningfulDraftChange(previous = "", next = "") {
  const before = comparableDraftText(previous);
  const after = comparableDraftText(next);
  if (!before) return Boolean(after);
  if (!after || before === after) return false;
  const shorter = Math.min(before.length, after.length);
  const longer = Math.max(before.length, after.length);
  if (!longer) return false;
  const lengthDelta = Math.abs(after.length - before.length) / longer;
  if (lengthDelta >= 0.08) return true;
  let samePrefix = 0;
  while (samePrefix < shorter && before[samePrefix] === after[samePrefix]) samePrefix += 1;
  return samePrefix / shorter < 0.92;
}

function stripQuickDraftModelFence(markdown = "") {
  return String(markdown || "")
    .replace(/^```(?:markdown|md)?\s*/i, "")
    .replace(/```\s*$/i, "")
    .trim();
}

function cleanMingmingQuickDraftBody(markdown = "") {
  const source = stripQuickDraftModelFence(markdown);

  const lines: string[] = [];
  for (const rawLine of source.split(/\r?\n/)) {
    const line = rawLine.trimEnd();
    const compact = line.trim();
    if (/^#{2,6}\s+/.test(compact)) continue;
    if (/^(?:修改说明|分析|交接清单|大纲表|审校报告|版本\s*\d+)\s*[:：]?$/.test(compact)) continue;
    lines.push(line);
  }
  return lines
    .join("\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

// ---- Compression grain ---------------------------------------------------
// A lossy rewrite leaves no visible seam. The grain view compares the body
// against the negative (the writer's own text) and marks the model's share
// differently. It is read-only; the pure diff lives in app/core/grain-diff.js.

function hasRecordedNegative(
  record: QuickDraftRecord | null | undefined = window.AISystem6DraftDesk.activeProjectQuickDraft({
    create: false,
  })?.record,
) {
  // A version is not a negative. A copy kept on leaving, or one the writer kept
  // by hand, used to make this answer yes through the first version's body, and
  // the preview then composed from the empty negative beside it.
  const darkroom = window.AISystem6DraftDesk.darkroomOf(record);
  return Boolean(darkroom.negativeUpdatedAt) || Boolean(String(darkroom.negative || "").trim());
}

function grainVersionChain(record: QuickDraftRecord | null | undefined) {
  normalizeQuickDraftWorkspace(record?.workspace, record);
  return window.grainChainFromRecordParts({
    humanAnchor: window.AISystem6DraftDesk.darkroomOf(record).negative,
    humanAnchorUpdatedAt: window.AISystem6DraftDesk.darkroomOf(record).negativeUpdatedAt,
    // Only the bodies a model pass replaced are passes. A copy kept on leaving,
    // the negative a re-shoot set aside, and anything from before a re-shoot are
    // history of another baseline, and counting them would age the grain.
    dumps: (
      window.AISystem6DarkroomRecord?.darkroomChainVersions(window.AISystem6DraftDesk.darkroomOf(record)) || []
    ).map((entry) => entry.body as string),
  });
}

function quickDraftGrainRuns(anchorText = "", bodyText = ""): QuickDraftGrainRun[] {
  const body = String(bodyText || "");
  if (!body) return [];
  const model = window.grainBodyModel(body);
  if (!String(anchorText || "").trim()) {
    return [{ text: body, generation: 0, source: "author" }];
  }
  const mask = window.grainPresenceMask(anchorText, model);
  return window.grainRunsFromGenerations(
    model,
    mask.map((present) => (present ? 0 : 1)),
  );
}

interface QuickDraftGrainReport {
  runs: QuickDraftGrainRun[];
  body: string;
  hasAnchor: boolean;
  authorRatio: number;
  modelChars: number;
  totalChars: number;
  passes: number;
  deepest: number;
}

function quickDraftGrainReport(
  record: QuickDraftRecord | null | undefined = window.AISystem6DraftDesk.activeProjectQuickDraft({
    create: false,
  })?.record,
): QuickDraftGrainReport {
  // The views read whatever the darkroom has as its subject. Usually that is
  // the draft in front of the writer; when it is another document, the same
  // instruments read that one instead.
  const body = window.lightroomSubject
    ? window.AISystem6DraftDesk.lightroomBodyText()
    : String(record ? normalizeQuickDraftWorkspace(record.workspace, record).body : window.refs.draft?.value || "");
  const chain = grainVersionChain(record);
  const model = window.grainBodyModel(body);
  const empty: QuickDraftGrainReport = {
    runs: [],
    body,
    hasAnchor: chain.passes > 0,
    authorRatio: 1,
    modelChars: 0,
    totalChars: 0,
    passes: chain.passes,
    deepest: 0,
  };
  if (!model.tokens.length) return empty;
  if (!chain.versions.length) {
    return { ...empty, runs: [{ text: body, generation: 0, source: "author" }], totalChars: window.grainVisibleLength(body) };
  }
  const delivered = window.AISystem6DraftDesk.darkroomOf(record).modelDelivered || "";
  const runs = window.grainRunsFromGenerations(model, window.grainGenerations(model, chain, { modelDelivered: delivered }));
  let author = 0;
  let rewritten = 0;
  let deepest = 0;
  for (const run of runs) {
    const length = window.grainVisibleLength(run.text);
    if (run.generation) {
      rewritten += length;
      if (length) deepest = Math.max(deepest, run.generation);
    } else {
      author += length;
    }
  }
  const total = author + rewritten;
  return {
    runs,
    body,
    hasAnchor: true,
    authorRatio: total ? author / total : 1,
    modelChars: rewritten,
    totalChars: total,
    passes: chain.passes,
    deepest,
  };
}

function renderQuickDraftGrain() {
  if (!window.refs.preview) return;
  // A FatBits sentence cell being composed into by an input method is a
  // typing surface (template §4): the grain is not drawn again under it; the
  // repaint runs once the cell loses focus (O71).
  if (holdForComposition(window.refs.preview, renderQuickDraftGrain)) return;
  const report = quickDraftGrainReport();
  if (!report.totalChars) {
    drawAfresh(window.refs.preview, "quickDraft:grain", h(EmptyFolderNote, { message: tr("quick_draft_grain_empty") }));
    return;
  }
  const maskEntries = grainMaskEntries(report.body);
  const maskedLines = new Set<number>();
  maskEntries.forEach((entry) => {
    entry.ranges.forEach((range) => {
      for (let line = range.start; line <= range.end; line += 1) maskedLines.add(line);
    });
  });
  const protectedLines = new Set<number>();
  protectedRangesSnapshot().forEach((range) => {
    for (let line = range.start; line <= Math.min(range.end, report.body.split(/\n/).length); line += 1)
      protectedLines.add(line);
  });

  let currentLine: GrainPiece[] = [];
  const bodyLines: GrainPiece[][] = [currentLine];
  report.runs.forEach((run) => {
    const className = run.generation ? "quick-draft-grain-model" : "quick-draft-grain-author";
    const chip = run.generation > 1 ? run.generation : 0;
    const pieces = String(run.text || "").split("\n");
    pieces.forEach((piece, index) => {
      const isLast = index === pieces.length - 1;
      if (piece) {
        currentLine.push({ className, text: piece, chip: isLast ? chip : 0 });
      } else if (isLast && chip) {
        currentLine.push({ chip });
      }
      if (!isLast) {
        currentLine = [];
        bodyLines.push(currentLine);
      }
    });
  });
  const lines: GrainLine[] = bodyLines.map((pieces, lineIndex) => ({
    className: `quick-draft-grain-line${maskedLines.has(lineIndex + 1) ? " is-masked" : ""}${protectedLines.has(lineIndex + 1) ? " is-protected" : ""}`,
    pieces,
  }));
  const maskSummary = maskEntries
    .map((entry) => `${String(entry.label || "")} ${String(window.adjustmentMaskSummary(entry.ranges) || "")}`)
    .join(" · ");
  const protectedSummary = window.adjustmentMaskSummary(protectedRangesSnapshot());
  const citationRanges = citationRangesSnapshot();
  const citationSummary = citationRanges.length
    ? `${window.adjustmentMaskSummary(citationRanges)} · ${[...new Set(citationRanges.map((range) => range.sourceId))].join(" ")}`
    : "";
  // Original / Current / Difference: the grain readout states how compressed
  // the current text is (author ratio + model characters), what may have been
  // squeezed out (the difference between the negative and the body), and how
  // to get it back (versions / restore).
  const readout: GrainReadoutItem[] = [
    { bold: `${Math.round(report.authorRatio * 100)}%`, rest: tr("quick_draft_grain_negative") },
    { bold: String(report.modelChars), rest: tr("quick_draft_grain_interpolated") },
    { bold: String(report.passes), rest: tr("quick_draft_grain_passes") },
  ];
  if (report.deepest > 1) readout.push({ bold: `×${report.deepest}`, rest: tr("quick_draft_grain_deepest") });
  if (maskSummary) readout.push({ bold: tr("quick_draft_grain_mask"), rest: maskSummary });
  if (protectedSummary) readout.push({ bold: tr("quick_draft_grain_protected"), rest: String(protectedSummary) });
  if (citationSummary) readout.push({ bold: tr("quick_draft_grain_cited"), rest: citationSummary });
  const legend: GrainLegendItem[] = [
    { swatch: "is-author", label: tr("quick_draft_grain_legend_author") },
    { swatch: "is-model", label: tr("quick_draft_grain_legend_model") },
  ];
  if (report.deepest > 1) legend.push({ generation: true, label: tr("quick_draft_grain_legend_generation") });
  if (protectedSummary) legend.push({ swatch: "is-protected", label: tr("quick_draft_grain_legend_protected") });
  const zoom: GrainZoomButton[] = [
    { zoom: "histogram", label: tr("quick_draft_histogram"), balloon: "balloon_qd_histogram" },
    { zoom: "fatbits", label: "FatBits", balloon: "balloon_qd_fatbits" },
  ].map((button) => ({ ...button, active: quickDraftGrainZoom === button.zoom }));
  const fatBits = quickDraftGrainZoom === "fatbits" ? renderFatBitsCells(report, protectedLines) : null;
  const canvas: GrainCanvas = fatBits
    ? fatBits.canvas
    : quickDraftGrainZoom === "histogram"
      ? renderGrainHistogram(report)
      : { kind: "grain", lines };
  drawAfresh(
    window.refs.preview,
    "quickDraft:grain",
    h(GrainView, {
      readout,
      zoom,
      note: report.hasAnchor ? "" : tr("quick_draft_grain_untouched"),
      canvas,
      legend: quickDraftGrainZoom === "histogram" ? null : legend,
    }),
  );
  // FatBits' sentence cells are typing surfaces (template §4): their list is
  // string markup, put where the classic template had it, before the legend.
  if (fatBits?.cellsMarkup) {
    window.refs.preview
      .querySelector(":scope > .quick-draft-grain-legend")
      ?.insertAdjacentHTML("beforebegin", fatBits.cellsMarkup);
  }
}

// Zoomed out until the whole draft is one picture. Two charts on one axis: the
// writer's own negative, and the body now. No threshold and no warning — the
// comparison is the evidence, and the writer is the one who reads it.

// The chart as GrainView draws it (the window name stays the classic one).
function grainHistogramChart(histogram: QuickDraftGrainHistogram, label: string, peak: number): HistogramChart {
  const bars = histogram.buckets.map((bucket) => {
    const height = peak ? Math.round((bucket.total / peak) * 100) : 0;
    const model = bucket.total ? Math.round((bucket.model / bucket.total) * 100) : 0;
    const range = bucket.to ? `${bucket.from}\u2013${bucket.to}` : `${bucket.from}+`;
    return { height, model, range };
  });
  const summary = histogram.count
    ? tr("quick_draft_histogram_summary", histogram.count, histogram.median, histogram.spread ?? 0)
    : tr("quick_draft_histogram_none");
  return { label: String(label || ""), bars, summary: String(summary || "") };
}

function renderGrainHistogram(report: QuickDraftGrainReport): GrainCanvas {
  const negativeText = window.AISystem6DraftDesk.darkroomOf().negative || "";
  const now = window.grainHistogram(window.grainSentenceCells(report.runs));
  const negative = negativeText.trim() ? window.grainHistogramForText(negativeText) : null;
  const peak = Math.max(now.peak, negative?.peak || 0);
  const charts = [
    ...(negative ? [grainHistogramChart(negative, tr("quick_draft_histogram_negative"), peak)] : []),
    grainHistogramChart(now, tr("quick_draft_histogram_now"), peak),
  ];
  return { kind: "histogram", charts, axis: tr("quick_draft_histogram_axis") };
}

// The target the writer already chose, read in the unit it was chosen in.
// A words target counts words; a duration target counts seconds — the frame
// never converts one into the other behind the writer's back.
function quickDraftCanvasTarget() {
  const raw = String(window.refs.duration?.value || "").trim();
  const words = /^([0-9]+)w$/.exec(raw);
  if (words) {
    return {
      kind: "words",
      target: Number(words[1]) || 0,
      measure: (text = "") => (typeof countTextWords === "function" ? countTextWords(text) : window.grainVisibleLength(text)),
    };
  }
  const minutes = /^([0-9]+)m$/.exec(raw);
  if (minutes) {
    return {
      kind: "duration",
      target: (Number(minutes[1]) || 0) * 60,
      measure: (text = "") =>
        typeof estimateVoiceoverSeconds === "function"
          ? estimateVoiceoverSeconds(text)
          : estimateBilibiliVoiceoverSeconds(text),
    };
  }
  return { kind: "", target: 0, measure: window.grainVisibleLength };
}

function canvasFrameSummary(frame: QuickDraftGrainFrame, kind: string) {
  if (!frame.target) return "";
  const unit = kind === "duration" ? tr("quick_draft_canvas_seconds") : tr("quick_draft_canvas_words");
  return frame.over
    ? tr("quick_draft_canvas_over", frame.total, frame.target, unit, frame.over)
    : tr("quick_draft_canvas_fits", frame.total, frame.target, unit);
}

// The brush sources are the version chain the Versions list already shows, by
// the same ids, so "restore this sentence" and "restore the draft" never mean
// two different histories.

interface BrushSourceOption {
  id: string;
  label: string;
  body: string;
}

function brushSourceOptions(
  record: QuickDraftRecord | null | undefined = window.AISystem6DraftDesk.activeProjectQuickDraft({
    create: false,
  })?.record,
) {
  normalizeQuickDraftWorkspace(record?.workspace, record);

  const options: BrushSourceOption[] = [];
  const darkroom = window.AISystem6DraftDesk.darkroomOf(record);
  if (String(darkroom.negativeUpdatedAt || "")) {
    options.push({ id: "negative", label: tr("quick_draft_negative"), body: darkroom.negative || "" });
  }
  [...(darkroom.versions || [])]
    .reverse()
    .slice(0, 12)
    .forEach((entry) => {
      options.push({
        id: entry.id,
        label: textExcerpt(entry.body, 18) || tr("quick_draft_versions"),
        body: entry.body,
      });
    });
  return options;
}

function brushSourceText(
  record: QuickDraftRecord | null | undefined = window.AISystem6DraftDesk.activeProjectQuickDraft({
    create: false,
  })?.record,
) {
  if (!quickDraftBrushSource) return "";
  return brushSourceOptions(record).find((option) => option.id === quickDraftBrushSource)?.body || "";
}

function renderBrushPicker(
  record: QuickDraftRecord | null | undefined = window.AISystem6DraftDesk.activeProjectQuickDraft({
    create: false,
  })?.record,
): BrushPicker | null {
  const options = brushSourceOptions(record);
  if (!options.length) return null;
  return {
    label: tr("quick_draft_brush_source"),
    offLabel: tr("quick_draft_brush_off"),
    options: options.map((option) => ({
      id: String(option.id || ""),
      label: String(option.label || ""),
      selected: option.id === quickDraftBrushSource,
    })),
  };
}

// One sentence, one cell. The badge is the deepest generation in the cell; the
// parts inside keep their own colour so a sentence whose second clause alone
// was rewritten does not read as wholly the model's.
//
// The canvas as GrainView draws it, plus the cells' own string markup (they
// are typing surfaces, template §4); the window name stays the classic one.

function renderFatBitsCells(
  report: QuickDraftGrainReport,
  protectedLines: Set<number> = new Set(),
): { canvas: GrainCanvas; cellsMarkup: string } {
  const cells = window.grainSentenceCells(report.runs);
  quickDraftFatBitsCells = cells;
  if (!cells.length) {
    return {
      canvas: { kind: "fatbits", empty: tr("quick_draft_grain_empty"), picker: null, canvasNote: "" },
      cellsMarkup: "",
    };
  }
  const source = brushSourceText();
  const { kind: canvasKind, target: canvasTarget, measure: canvasMeasure } = quickDraftCanvasTarget();
  const frame = window.grainCanvasFrame(cells, canvasTarget, canvasMeasure);
  const citations = citationRangesSnapshot();
  const citedLines = new Map<number, string>();
  citations.forEach((range) => {
    for (let line = range.start; line <= range.end; line += 1) citedLines.set(line, range.sourceId);
  });
  const editable = window.AISystem6DraftDesk.lightroomWriteDecision().path === "draft";
  const rows: FatBitsCellRow[] = cells.map((cell, index) => {
    const citedBy = citedLines.get(cell.line) || "";
    const ancestor = source && !citedBy ? window.grainAncestorSentence(cell.text, source) : null;
    return {
      line: cell.line,
      index,
      parts: (cell.parts || []).map((part) => ({ model: Boolean(part.generation), text: part.text })),
      generation: cell.generation,
      locked: protectedLines.has(cell.line),
      outside: Boolean(frame.target && !frame.marks[index]?.fits),
      edge: frame.edge === index,
      editable,
      citedBy,
      brush: ancestor && !ancestor.unchanged ? { title: ancestor.text, label: tr("quick_draft_brush_cell") } : null,
      undo: quickDraftFatBitsUndo.has(cell.text) ? { label: tr("quick_draft_fatbits_revert") } : null,
    };
  });
  return {
    canvas: {
      kind: "fatbits",
      empty: "",
      picker: renderBrushPicker(),
      canvasNote: frame.target ? canvasFrameSummary(frame, canvasKind) : "",
    },
    cellsMarkup: fatBitsCellsMarkup(rows),
  };
}

// While the zoom is open the cells are the one editable owner of the body. The
// lock is registered as a reason rather than written onto the textarea: the
// write lease owns that property, and two owners means the last one to run
// wins — the trap the writing route already paid for once.

function fatBitsReadOnlyRule(element: Element | null | undefined) {
  return quickDraftGrainZoom === "fatbits" && element === window.refs.draft;
}

function bindFatBitsHandlers() {
  if (quickDraftFatBitsBound || !window.refs.preview) return;
  quickDraftFatBitsBound = true;
  window.refs.preview.addEventListener("keydown", (event) => {
    const cell = event.target instanceof Element ? event.target.closest<HTMLElement>("[data-fatbit-cell]") : null;
    if (!cell) return;
    if (event.key === "Escape") {
      cell.textContent = quickDraftFatBitsCells[Number(cell.dataset.fatbitCell)]?.text || cell.textContent;
      cell.blur();
      return;
    }
    if (event.key !== "Enter" || event.shiftKey || event.isComposing) return;
    // A sentence cell holds one sentence. Splitting the draft is the body
    // view's job, so Enter commits and moves on rather than making a line.
    event.preventDefault();
    const next = cell.closest("li")?.nextElementSibling?.querySelector<HTMLElement>("[data-fatbit-cell]");
    commitFatBitsCell(cell).then(() => {
      const moved = next?.isConnected
        ? next
        : window.refs.preview?.querySelectorAll<HTMLElement>("[data-fatbit-cell]")[Number(cell.dataset.fatbitCell) + 1];
      moved?.focus?.();
    });
  });
  window.refs.preview.addEventListener("focusout", (event) => {
    const cell = event.target instanceof Element ? event.target.closest<HTMLElement>("[data-fatbit-cell]") : null;
    if (cell) commitFatBitsCell(cell);
  });
  window.refs.preview.addEventListener("change", (event) => {
    const picker =
      event.target instanceof Element
        ? event.target.closest<HTMLSelectElement | HTMLInputElement>("[data-quick-draft-brush-source]")
        : null;
    if (!picker) return;
    quickDraftBrushSource = String(picker.value || "");
    renderQuickDraftGrain();
  });
  window.refs.preview.addEventListener("click", (event) => {
    const brush = event.target instanceof Element ? event.target.closest<HTMLElement>("[data-fatbit-brush]") : null;
    if (brush) {
      const cell = quickDraftFatBitsCells[Number(brush.dataset.fatbitBrush)];
      const ancestor = cell ? window.grainAncestorSentence(cell.text, brushSourceText()) : null;
      if (cell && ancestor && !ancestor.unchanged) {
        quickDraftFatBitsUndo.set(ancestor.text, cell.text);
        writeFatBitsCell(cell, ancestor.text);
      }
      return;
    }
    const revert = event.target instanceof Element ? event.target.closest<HTMLElement>("[data-fatbit-revert]") : null;
    if (!revert) return;
    const cell = quickDraftFatBitsCells[Number(revert.dataset.fatbitRevert)];
    const previous = cell ? quickDraftFatBitsUndo.get(cell.text) : "";
    if (!cell || typeof previous !== "string") return;
    quickDraftFatBitsUndo.delete(cell.text);
    writeFatBitsCell(cell, previous);
  });
}

function fatBitsCellText(element: Element | null | undefined) {
  return String(element?.textContent || "")
    .replace(/\s+/g, " ")
    .trim();
}

// Splice by offset, never by search: a draft that repeats a sentence would
// otherwise have the wrong one rewritten.

async function writeFatBitsCell(cell: QuickDraftGrainCell | null | undefined, nextText: string) {
  if (quickDraftFatBitsWriting) return false;
  const body = String(window.refs.draft?.value || "");
  if (!cell || body.slice(cell.start, cell.end) !== cell.text) {
    renderQuickDraftGrain();
    return false;
  }
  let head = body.slice(0, cell.start);
  let tail = body.slice(cell.end);

  let shift: { atLine: number; delta: number } | null = null;
  if (!nextText) {
    // An emptied cell removes its sentence. If that leaves the line blank the
    // line goes too, and every protected range and layer mask below it moves up
    // with it — the same splice report the paste takeover files.
    const lineStart = head.lastIndexOf("\n") + 1;
    const lineEndOffset = tail.indexOf("\n");
    const restOfLine = lineEndOffset < 0 ? tail : tail.slice(0, lineEndOffset);
    if (!head.slice(lineStart).trim() && !restOfLine.trim() && lineEndOffset >= 0) {
      if (lineStart === 0) {
        // The first line has no separator in front of it: the blank line that
        // goes with it is the one after, so the line's own newlines leave the
        // tail, or the body would open with them.
        let strip = lineEndOffset;
        while (tail[strip] === "\n") strip += 1;
        tail = tail.slice(strip);
      } else {
        head = head.slice(0, Math.max(0, lineStart - 1));
        tail = tail.slice(lineEndOffset);
      }
      shift = { atLine: cell.line, delta: -1 };
    }
  }
  const nextBody = `${head}${nextText}${tail}`;
  if (nextBody === body) return false;
  if (window.refs.draft) window.refs.draft.value = nextBody;

  const patch: Partial<QuickDraftWorkspace> = { body: nextBody };
  if (shift) {
    const runtime = window.AISystem6PasteMarkdown;
    const ranges = protectedRangesSnapshot();
    const layers = adjustmentLayersSnapshot();
    if (runtime && ranges.length)
      patch.protectedRanges = window.normalizeAdjustmentLayerMask(runtime.pasteShiftLineRanges(ranges, shift));
    if (runtime && layers.some((layer) => (layer.mask || []).length)) {
      patch.adjustmentLayers = layers.map((layer) =>
        (layer.mask || []).length
          ? { ...layer, mask: window.normalizeAdjustmentLayerMask(runtime.pasteShiftLineRanges(layer.mask, shift)) }
          : layer,
      );
    }
  }
  quickDraftFatBitsWriting = true;
  try {
    const committed = await window.AISystem6DraftDesk.commitQuickDraft({ workspace: patch }, { captureForm: false });
    if (!committed.ok) {
      if (window.refs.draft) window.refs.draft.value = body;
      window.setQuickDraftStatus(tr("quick_draft_save_failed"));
      renderQuickDraftGrain();
      return false;
    }
    window.AISystem6DraftDesk.renderQuickDraft(committed.record);
    return true;
  } finally {
    quickDraftFatBitsWriting = false;
  }
}

async function commitFatBitsCell(element: HTMLElement | null | undefined) {
  // A commit re-renders, and replacing the list removes whatever cell had
  // focus. Chromium fires that cell's focusout while it is still connected
  // (drawAfresh empties the paper before it draws), WebKit and Firefox fire
  // none, so the only re-entry is the nested one during our own write.
  if (!element || quickDraftFatBitsWriting) return false;
  const index = Number(element?.dataset?.fatbitCell);
  const cell = quickDraftFatBitsCells[index];
  if (!cell) return false;
  const nextText = fatBitsCellText(element);
  if (nextText === cell.text) return false;
  if (nextText) quickDraftFatBitsUndo.set(nextText, cell.text);
  return writeFatBitsCell(cell, nextText);
}

// The zoom buttons toggle: pressing the lit one returns to plain grain. A menu
// row is a radio, not a button -- choosing the row you are already on must not
// take you somewhere else -- so the menu asks for the exact value.
function currentQuickDraftGrainZoom() {
  return quickDraftGrainZoom;
}

export function setQuickDraftGrainZoom(zoom = "grain", { toggle = true }: { toggle?: boolean } = {}) {
  const next = zoom === "fatbits" || zoom === "histogram" ? zoom : "grain";
  quickDraftGrainZoom = toggle && quickDraftGrainZoom === next ? "grain" : next;
  if (!quickDraftFatBitsRuleRegistered && window.AISystem6WriteLease?.registerReadOnlyRule) {
    window.AISystem6WriteLease.registerReadOnlyRule(fatBitsReadOnlyRule);
    quickDraftFatBitsRuleRegistered = true;
  }
  if (quickDraftGrainZoom !== "fatbits") quickDraftFatBitsUndo.clear();
  bindFatBitsHandlers();
  renderQuickDraftGrain();
  window.AISystem6WriteLease?.syncReadOnlySurface?.();
  return quickDraftGrainZoom;
}

async function runAdjustmentCommand(kind = "") {
  const slot = window.AISystem6DraftDesk.activeProjectQuickDraft();
  if (!slot) {
    window.setQuickDraftStatus(tr("quick_draft_no_project"));
    return false;
  }
  const layers = adjustmentLayersSnapshot(slot.record);
  const layer = layers.find((item) => item.kind === kind);
  if (!layer) return false;
  const selection = selectionLineRanges();
  const nextLayers = layers.map((item) => {
    if (item.kind !== kind) return item;
    const mask = selection.length ? window.normalizeAdjustmentLayerMask([...(item.mask || []), ...selection]) : item.mask;
    return { ...item, enabled: true, mask };
  });
  const committed = await window.AISystem6DraftDesk.commitQuickDraft({ workspace: { adjustmentLayers: nextLayers } });
  if (!committed.ok) {
    window.AISystem6DraftDesk.renderQuickDraft(slot.record);
    window.setQuickDraftStatus(tr("quick_draft_save_failed"));
    return false;
  }
  renderAdjustmentLayers(committed.record);
  refreshQuickDraftPreviewIfOpen();
  if (String(quickDraftCompositeSource(slot.record) || "").trim()) {
    return applyAdjustmentLayers();
  }
  window.setQuickDraftStatus(tr("quick_draft_adjustment_added"));
  return true;
}
export function installQuickDraftCompositionModule(): void {
  // Every name the classic file put on window goes back on window (P3 step 10):
  // other desk scripts, adapters and the shell call them by name.
  Object.assign(window, {
    applyAdjustmentLayers,
    commitFatBitsCell,
    developAdjustmentLayers,
    discardLightroomComposite,
    lightroomLayerModelCall,
    moveAdjustmentLayer,
    protectSelectionFromTextarea,
    runAdjustmentCommand,
    scopeSelectionToLayer,
    updateAdjustmentLayer,
    writeFatBitsCell,
  });
  Object.defineProperty(window, "quickDraftActiveLayerKind", {
    configurable: true,
    get: () => quickDraftActiveLayerKind,
    set: (value) => {
      quickDraftActiveLayerKind = value;
    },
  });
  Object.defineProperty(window, "quickDraftExpandedLayerKind", {
    configurable: true,
    get: () => quickDraftExpandedLayerKind,
    set: (value) => {
      quickDraftExpandedLayerKind = value;
    },
  });
  Object.defineProperty(window, "quickDraftLastComposite", {
    configurable: true,
    get: () => quickDraftLastComposite,
    set: (value) => {
      quickDraftLastComposite = value;
    },
  });
  Object.defineProperty(window, "quickDraftLastCompositeKey", {
    configurable: true,
    get: () => quickDraftLastCompositeKey,
    set: (value) => {
      quickDraftLastCompositeKey = value;
    },
  });
  // Restore the classic globals: every top-level function in the old file was
  // a window property, and the still-classic siblings call some of them by name.
  Object.assign(window, {
    adjustmentLayerCompositionInstruction,
    adjustmentLayerLabelKey,
    adjustmentLayerState,
    adjustmentLayersSnapshot,
    adjustmentStrengthPromptLine,
    bindFatBitsHandlers,
    brushSourceOptions,
    brushSourceText,
    buildLayerPrompt,
    canvasFrameSummary,
    citationRangesSnapshot,
    cleanLayerOutput,
    cleanMingmingQuickDraftBody,
    comparableDraftText,
    compositionCacheContext,
    currentCompositeState,
    currentQuickDraftGrainZoom,
    enabledAdjustmentLayers,
    fatBitsCellText,
    fatBitsReadOnlyRule,
    grainHistogramChart,
    grainMaskEntries,
    grainVersionChain,
    hasMeaningfulDraftChange,
    hasRecordedNegative,
    layerDescriptionKey,
    lightroomLayerCache,
    lightroomLayerExtra,
    lightroomLayerInstruction,
    lightroomLayerTokenBudget,
    lightroomNoteStep,
    lightroomPromptFile,
    lightroomRunPlan,
    lightroomScopeLine,
    lightroomSelectionReport,
    lightroomStepBefore,
    looksLikePlaceholderDraft,
    markDarkroomAction,
    modelProtectedRanges,
    observeQuickDraftLayerLayout,
    protectedRangesSnapshot,
    protectedSentinelBlock,
    quickDraftCanvasTarget,
    quickDraftCompositeSource,
    quickDraftDictionaryLine,
    quickDraftDictionaryTerms,
    quickDraftGrainReport,
    quickDraftGrainRuns,
    quickDraftUsesLayerAccordion,
    refreshQuickDraftPreviewIfOpen,
    renderAdjustmentLayers,
    renderBrushPicker,
    renderFatBitsCells,
    renderGrainHistogram,
    renderProtectedRangeControls,
    renderQuickDraftGrain,
    renderQuickDraftReadingView,
    selectQuickDraftAdjustmentLayer,
    selectionLineRanges,
    selectionMissingMessage,
    setLightroomStatus,
    setQuickDraftGrainZoom,
    stripQuickDraftModelFence,
    syncLightroomStrengthSegments,
    syncQuickDraftLayerDetailPlacement,
    syncQuickDraftMobileAdjustmentActions,
    toggleQuickDraftLayerDetail,
    toggleQuickDraftLayerDisclosure,
  });
  // core/markdown-editor.js calls this classic global by name (typecheck:desk + checkjs).
  Object.assign(window, { notePasteLineShift });
  window.AISystem6QuickDraftComposition = Object.freeze({
    adjustmentLayersSnapshot,
    applyAdjustmentLayers,
    currentCompositeState,
    developAdjustmentLayers,
    grainVersionChain,
    hasRecordedNegative,
    modelProtectedRanges,
    notePasteLineShift,
    protectSelectionFromTextarea,
    protectedRangesSnapshot,
    quickDraftCompositeSource,
    renderAdjustmentLayers,
    renderQuickDraftGrain,
    setQuickDraftGrainZoom,
    renderQuickDraftReadingView,
    renderProtectedRangeControls,
    runAdjustmentCommand,
    scopeSelectionToLayer,
  });
}

// Names other desk modules read through window (they publish here, and a
// reader that must not import this module reads them as window properties).
declare global {
  interface Window {
    protectedSentinelBlock: typeof protectedSentinelBlock;
  }
}
