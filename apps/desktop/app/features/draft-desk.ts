// @ts-check
import { activeProjectId, activeTextFileId, chatFiles, cloudConfig, cloudCredentialReady, currentLanguage, getLocalModelRequestName, initSystemSelectControls, modelInput, projects, refreshSystemSelectControls, setControlIdleDisabled, setControlIdleLabel, setControlLoading, syncRovingTabStops } from "../../app.ts";
import { ADJUSTMENT_DEFAULT_STRENGTH, normalizeAdjustmentLayerMask } from "../core/adjustment-layers.ts";
import type { AdjustmentMaskRange } from "../core/adjustment-layers.ts";
import { isLocalModelIndicatorReady, modelReadyForRequests } from "../core/chat-messages.ts";
import { createDefaultProjectForDraftDesk } from "../core/desktop-runtime.ts";
import { BILI_DYNAMIC_FORMAT, FIRST_DAY_FORMAT, HANDS_ON_REVIEW_FORMAT, blankQuickDraft, blankQuickDraftWorkspace, emptyAnnotations, normalizeDuration, normalizeQuickDraftRecord, normalizeQuickDraftWorkspace, normalizeScenario, quickDraftAliases, titleFromBody } from "../core/quick-draft-workspace.ts";
import { currentWritingRouteStop, invalidateMenuActionCache, updateMenuState, updateQuickDraftFocusChrome } from "../core/window-manager.ts";
import { captureTextControlWorkingSession, restoreTextControlWorkingSession, type TextControlWorkingSessionState } from "../core/working-session.ts";
import type { QuickDraftRawRecord, QuickDraftRecord, QuickDraftToolInputs, ExplanationLens } from "../core/quick-draft-workspace.ts";
import type { DarkroomRecord, DarkroomSettingsValue, DarkroomStoredLayer, DarkroomVersionEntry } from "../core/darkroom-record.ts";
import type { DarkroomCompareSource, DarkroomPreset } from "../core/darkroom-develop.ts";
import { getActiveProject, getProjectFiles } from "./project-disk.ts";
import { runEditCommand } from "./documents-chat.ts";
import { tr } from "../core/config.ts";
import { estimateBilibiliVoiceoverSeconds } from "../windows/windows/review-desk/model.ts";
import { isTeachTextManuscriptRole } from "../windows/windows/teachtext/window.ts";
import { countTextWords } from "./teachtext-accessories.ts";
import { askClioTalk, collectVentOutline, runClioTalkAction, startWritingNow } from "../windows/windows/quick-draft-ai/window.ts";
import { scopeSelectionToLayer, setQuickDraftGrainZoom, updateAdjustmentLayer } from "../windows/windows/quick-draft-composition/window.ts";
import { quickDraftPreviewIsOpen, restoreQuickDraftVersion, setQuickDraftDisplayMode, shareQuickDraftMarkdown, syncQuickDraftTemplateUi, toggleQuickDraftComposite } from "../windows/windows/quick-draft-editor/window.ts";
import { textExcerpt } from "../windows/windows/quick-draft-intake/model.ts";
import { adoptFirstImpression, importChatScreenshots, returnFromWalk, sourceRecordsFromForm } from "../windows/windows/quick-draft-intake/window.ts";

(() => {
  // Names other files still read as bare globals (see types/seam-exports.d.ts).
  Object.defineProperty(window, "refs", { get: () => refs, configurable: true });
  Object.defineProperty(window, "bound", { get: () => bound, set: (value) => { bound = value; }, configurable: true });
  Object.defineProperty(window, "saveTimer", { get: () => saveTimer, set: (value) => { saveTimer = value; }, configurable: true });
  Object.defineProperty(window, "pendingQuickDraftCommit", { get: () => pendingQuickDraftCommit, set: (value) => { pendingQuickDraftCommit = value; }, configurable: true });
  window.beginQuickDraftRequest = beginQuickDraftRequest;
  window.settleQuickDraftRequest = settleQuickDraftRequest;
  window.quickDraftRequestTimedOut = quickDraftRequestTimedOut;
  Object.defineProperty(window, "quickDraftDisplayMode", { get: () => quickDraftDisplayMode, set: (value) => { quickDraftDisplayMode = value; }, configurable: true });
  window.$ = $;
  window.collectRefs = collectRefs;
  window.projectQuickDraft = projectQuickDraft;
  window.activeDraftDeskPreset = activeDraftDeskPreset;
  window.currentAnnotations = currentAnnotations;
  window.quickDraftSetupSnapshot = quickDraftSetupSnapshot;
  window.refreshQuickDraftSelectControls = refreshQuickDraftSelectControls;
  window.darkroomTargetDocumentId = darkroomTargetDocumentId;
  window.darkroomLayersOf = darkroomLayersOf;
  window.commitQuickDraftForProject = commitQuickDraftForProject;
  window.saveQuickDraft = saveQuickDraft;
  window.setQuickDraftStatus = setQuickDraftStatus;
  window.quickDraftModelAvailable = quickDraftModelAvailable;
  window.quickDraftConnectedModelName = quickDraftConnectedModelName;
  window.quickDraftInteractionState = quickDraftInteractionState;
  window.syncQuickDraftAiAvailability = syncQuickDraftAiAvailability;
  Object.defineProperty(window, "lightroomSubject", { get: () => lightroomSubject, set: (value) => { lightroomSubject = value; }, configurable: true });
  window.lightroomSubjectFile = lightroomSubjectFile;
  window.lightroomSubjectIsOwnDraft = lightroomSubjectIsOwnDraft;
  window.lightroomIsReadOnly = lightroomIsReadOnly;
  window.lightroomForeignSubject = lightroomForeignSubject;
  window.lightroomWriteNotice = lightroomWriteNotice;
  window.developDocument = developDocument;
  window.hasQuickDraftSelection = hasQuickDraftSelection;
  window.lightroomMenuRows = lightroomMenuRows;
  window.syncLightroomMenuState = syncLightroomMenuState;
  window.clearLightroomSubject = clearLightroomSubject;
  window.noteLightroomReceipt = noteLightroomReceipt;
  window.openLightroomWindow = openLightroomWindow;
  window.closeLightroomWindow = closeLightroomWindow;
  window.quickDraftQuery = quickDraftQuery;
  window.quickDraftQueryAll = quickDraftQueryAll;
  window.quickDraftPhase = quickDraftPhase;
  window.applyQuickDraftPaperSurface = applyQuickDraftPaperSurface;
  window.syncQuickDraftPrimaryAction = syncQuickDraftPrimaryAction;
  window.updateQuickDraftShellState = updateQuickDraftShellState;
  window.syncQuickDraftEli5Ui = syncQuickDraftEli5Ui;
  window.updateQuickDraftEli5Lens = updateQuickDraftEli5Lens;
  window.setBusy = setBusy;
  window.closeQuickDraftDrawer = closeQuickDraftDrawer;
  window.quickDraftUsesDrawerLayout = quickDraftUsesDrawerLayout;
  window.quickDraftPanelActionable = quickDraftPanelActionable;
  window.quickDraftPanelVisible = quickDraftPanelVisible;
  window.toggleQuickDraftPanel = toggleQuickDraftPanel;
  window.focusQuickDraftPaper = focusQuickDraftPaper;
  Object.defineProperty(window, "lightroomPeekFrame", { get: () => lightroomPeekFrame, set: (value) => { lightroomPeekFrame = value; }, configurable: true });
  window.bind = bind;
  window.ensureDarkroomReady = ensureDarkroomReady;
// Feature module: 钟点稿 / Draft Desk — clean-shell coordinator.
//
// This file owns only the new shell lifecycle: save-state semantics, paper
// switching, module coordination, window open/close/restore, and the public
// API surface. Workspace schema and migration live in
// app/core/quick-draft-workspace.js so this UI can be replaced without ever
// forking a project's durable record. The feature logic is split across
// sibling modules (loaded in the same lazy chain, sharing this bundle's
// top-level scope):
//   quick-draft-intake.js       materials, vent, chat import, source map
//   quick-draft-editor.js       editor chrome, preview modes, versions
//   quick-draft-composition.js  adjustment layers, protect, grain, develop
//   quick-draft-ai.js           model requests and command dispatch
//   quick-draft-handoff.js      delivery actions
//
// Durable data lives on getActiveProject().quickDraft.workspace with a single
// canonical schema (schemaVersion 3); the main writing route is only touched
// by explicit handoff actions.

/** A text field the paper may carry; the retired setup fields are absent from the markup and stay null. */
type QuickDraftTextField = HTMLInputElement | HTMLTextAreaElement;
/** The Quick Draft window's controls, looked up once by collectRefs. */
interface QuickDraftRefs {
  form?: HTMLFormElement | null;
  noProject?: HTMLElement | null;
  workspace?: HTMLElement | null;
  footer?: HTMLElement | null;
  status?: HTMLElement | null;
  windowTitle?: HTMLElement | null;
  titleInput?: HTMLInputElement | null;
  titleDisplay?: HTMLElement | null;
  settingsSummary?: HTMLElement | null;
  stats?: HTMLElement | null;
  saveState?: HTMLElement | null;
  sourceCount?: HTMLElement | null;
  sourceSummary?: HTMLElement | null;
  addMaterialMenu?: HTMLDetailsElement | null;
  tools?: HTMLDetailsElement | null;
  deliverMenu?: HTMLDetailsElement | null;
  shareButton?: HTMLElement | null;
  aiCards?: HTMLDetailsElement | null;
  lengthLabel?: HTMLElement | null;
  ventLog?: HTMLElement | null;
  chatMaterials?: HTMLElement | null;
  stanceCandidates?: HTMLElement | null;
  outlineSeed?: QuickDraftTextField | null;
  dump?: QuickDraftTextField | null;
  restoreDumpButton?: HTMLButtonElement | null;
  editorialStrategy?: HTMLElement | null;
  materialLedger?: HTMLElement | null;
  adoptionTable?: HTMLElement | null;
  collectVentButton?: HTMLButtonElement | null;
  importChatButton?: HTMLButtonElement | null;
  adoptImpressionButton?: HTMLButtonElement | null;
  confirmHandsOnButton?: HTMLButtonElement | null;
  startWritingButton?: HTMLButtonElement | null;
  startState?: HTMLElement | null;
  thesis?: QuickDraftTextField | null;
  sources?: HTMLTextAreaElement | null;
  say?: HTMLTextAreaElement | null;
  format?: HTMLSelectElement | null;
  duration?: HTMLSelectElement | null;
  firstDaySubject?: QuickDraftTextField | null;
  handsOn?: QuickDraftTextField | null;
  officialMaterials?: QuickDraftTextField | null;
  officialSummary?: HTMLElement | null;
  unavailableSummary?: HTMLElement | null;
  audienceSummary?: HTMLElement | null;
  firstImpressionStatus?: HTMLElement | null;
  draft?: HTMLTextAreaElement | null;
  preview?: HTMLElement | null;
  lightroom?: HTMLElement | null;
  toggleGrainButton?: HTMLButtonElement | null;
  toggleCompositeButton?: HTMLButtonElement | null;
  saveButton?: HTMLButtonElement | null;
  saveProjectDocButton?: HTMLButtonElement | null;
  sendTeachTextButton?: HTMLButtonElement | null;
  sendReviewButton?: HTMLButtonElement | null;
  switchMultiFinderButton?: HTMLButtonElement | null;
  useMountedButton?: HTMLButtonElement | null;
  support?: HTMLElement | null;
  handsOnStatus?: HTMLElement | null;
  counter?: HTMLElement | null;
  uncertainty?: HTMLElement | null;
  risks?: HTMLElement | null;
  eli5Bar?: HTMLElement | null;
  eli5Enabled?: HTMLInputElement | null;
  eli5Baseline?: HTMLSelectElement | null;
  eli5BaselineWrap?: HTMLElement | null;
  eli5Actions?: HTMLElement | null;
  eli5Candidate?: HTMLElement | null;
  sourceMap?: HTMLElement | null;
  shelfTitle?: HTMLElement | null;
  versionsList?: HTMLElement | null;
  protectState?: HTMLElement | null;
  stackState?: HTMLElement | null;
  intakeWell?: HTMLElement | null;
  bodySurface?: HTMLElement | null;
  displayButtons?: NodeListOf<HTMLElement>;
}
/** A project whose quickDraft, once projectQuickDraft has run, is the normalized record or absent. */
type QuickDraftProject = ProjectRecord & { quickDraft?: QuickDraftRecord };
/** projectQuickDraft's answer: the project and its normalized Quick Draft record. */
type QuickDraftSlot = { project: QuickDraftProject; record: QuickDraftRecord };
/** With create (the default) the project always carries the normalized record. */
type CreatedQuickDraftSlot = { project: ProjectRecord & { quickDraft: QuickDraftRecord }; record: QuickDraftRecord };
/** A controller whose watchdog timer rides on it (beginQuickDraftRequest). */
type QuickDraftRequestController = AbortController & { quickDraftTimer?: ReturnType<typeof setTimeout> | null };
/** The outcome every Quick Draft commit reports. */
type QuickDraftCommitResult = { ok: true; record: QuickDraftRecord } | { ok: false; error: Error };
/** Workspace fields a patch may carry; the darkroom's fields are split out by splitDarkroomPatch. */
type QuickDraftWorkspacePatch = {
  composition?: Record<string, unknown>;
  adjustmentLayers?: DarkroomStoredLayer[];
  protectedRanges?: unknown[];
  settings?: DarkroomSettingsValue;
  intake?: { setup?: Partial<QuickDraftToolInputs>; [field: string]: unknown };
  pendingDarkroom?: QuickDraftRawRecord | null;
  [field: string]: unknown;
};
/** A patch to the Quick Draft record: workspace fields (and darkroom fields split out of them) plus record fields. */
type QuickDraftPatch = { workspace?: QuickDraftWorkspacePatch; [field: string]: unknown };
type QuickDraftUpdateOptions = { announce?: boolean; captureForm?: boolean };
/** A menu row 文字亮室's menus are filled from. */
type LightroomMenuRow = { label: string; action: string; checked?: boolean };

const refs: QuickDraftRefs = {};
let bound = false;
// True while an input method composes in the form (template §4).
let quickDraftComposing = false;
let saveTimer: ReturnType<typeof setTimeout> | null = null;
let pendingQuickDraftCommit: { projectId: string | null; }|null = null;
let requestController: QuickDraftRequestController | null = null;
/** What a drawer hands focus back to: its own button, or whatever held focus when it opened. */
type QuickDraftDrawerTrigger = (HTMLElement | SVGElement) & { disabled?: boolean };
let quickDraftDrawerTrigger: QuickDraftDrawerTrigger | null = null;

// A cloud request rides only requestController.signal, with no deadline of
// its own (unlike the local path, which carries REQUEST_TIMEOUT_MS /
// INFERENCE_TIMEOUT_MS in local-lmstudio-client.js). Without a watchdog here,
// an unsettled await never reaches the `finally` that calls setBusy(false),
// and every Draft Desk control setBusy disables stays wedged forever. Four
// minutes covers a slow cloud completion; a hang past that is worth
// surfacing, not waiting out.
const QUICK_DRAFT_REQUEST_TIMEOUT_MS = 4 * 60 * 1000;

function quickDraftTimeoutError(message: string): Error {
  // The VM feature test constructs this file's scope without DOMException on
  // it (only the globals the harness lists survive vm.createContext), so a
  // bare `new DOMException(...)` would throw ReferenceError there.
  if (typeof DOMException === "function") return new DOMException(message, "TimeoutError");
  const error = new Error(message);
  error.name = "TimeoutError";
  return error;
}

// The watchdog timer lives ON the controller it guards, not in one shared
// module variable. A single shared timer id was tried first and had a real
// bug: request A's `finally` clears "the" timer on its way out, but by then
// request B (started while A was still in flight) has already replaced it
// with its own — so A's settle silently defused B's watchdog too, and B hung
// forever the moment its own request stalled.
function beginQuickDraftRequest() {
  if (requestController) {
    requestController.abort();
    settleQuickDraftRequest(requestController);
  }
  // The watchdog lives on its own controller so a stale settle can never
  // defuse a newer request's timer. checkJs needs the widened shape named.
  const controller: QuickDraftRequestController = new AbortController();
  requestController = controller;
  controller.quickDraftTimer = setTimeout(() => {
    controller.quickDraftTimer = null;
    if (requestController === controller) {
      controller.abort(quickDraftTimeoutError("Quick Draft model did not respond in time."));
    }
  }, QUICK_DRAFT_REQUEST_TIMEOUT_MS);
  return controller;
}

// Clear this controller's own watchdog and release the shared controller slot
// — but only if it still belongs to this request. A stale settle (e.g. an
// early-return commit failure racing a newer request the user already
// started) must not null out the controller a later call is using, and must
// never touch a later controller's own timer.
function settleQuickDraftRequest(controller?: QuickDraftRequestController | null): void {
  if (controller?.quickDraftTimer) {
    clearTimeout(controller.quickDraftTimer);
    controller.quickDraftTimer = null;
  }
  if (!controller || requestController === controller) {
    requestController = null;
  }
}

// An AbortError's .name survives cross-browser, but the *reason* on the
// signal does not: WebKit reports every aborted fetch as a plain AbortError
// regardless of the reason passed to abort(), so the timeout must be told
// apart by inspecting the controller's signal.reason, not just error.name.
function quickDraftRequestTimedOut(error: unknown, controller?: AbortController | null): boolean {
  if ((error as { name?: unknown } | null | undefined)?.name === "TimeoutError") return true;
  const reason: unknown = controller?.signal?.reason;
  return (reason as { name?: unknown } | null | undefined)?.name === "TimeoutError";
}

// One window, three regions: the material shelf, the paper, the inspector.
// The paper never leaves the screen, so there is no phase to switch — only
// which surface the paper carries. With no draft it carries the intake well;
// once a draft exists it carries the body. That is an empty state, and a
// manual choice is never yanked back.
let quickDraftDisplayMode = "body";

function $(id: unknown): HTMLElement | null {
  return document.getElementById(String(id));
}

function el<T extends HTMLElement = HTMLElement>(id: string): T | null {
  return document.getElementById(id) as T | null;
}

function collectRefs() {
  refs.form = el("quick-draft-form");
  refs.noProject = el("quick-draft-no-project");
  refs.workspace = quickDraftQuery(".draft-desk-workspace");
  refs.footer = quickDraftQuery(".draft-desk-actions");
  refs.status = el("quick-draft-status");
  refs.windowTitle = el("quick-draft-title");
  refs.titleInput = el("quick-draft-title-input");
  refs.titleDisplay = el("quick-draft-title-display");
  refs.settingsSummary = el("quick-draft-settings-summary");
  refs.stats = el("quick-draft-stats");
  refs.saveState = el("quick-draft-save-state");
  refs.sourceCount = el("quick-draft-source-count");
  refs.sourceSummary = el("quick-draft-source-summary");
  refs.addMaterialMenu = el("quick-draft-add-material");
  refs.tools = el("quick-draft-tools");
  refs.deliverMenu = el("quick-draft-deliver");
  refs.shareButton = quickDraftQuery('[data-quick-draft-delivery="share-markdown"]');
  refs.aiCards = el("quick-draft-ai-cards");
  refs.lengthLabel = el("quick-draft-length-label");
  refs.ventLog = el("quick-draft-vent-log");
  refs.chatMaterials = el("quick-draft-chat-materials");
  refs.stanceCandidates = el("quick-draft-stance-candidates");
  refs.outlineSeed = el("quick-draft-outline-seed");
  refs.dump = el("quick-draft-dump");
  refs.restoreDumpButton = el("quick-draft-restore-dump");
  refs.editorialStrategy = el("quick-draft-editorial-strategy");
  refs.materialLedger = el("quick-draft-material-ledger");
  refs.adoptionTable = el("quick-draft-adoption-table");
  refs.collectVentButton = el("quick-draft-collect-vent");
  refs.importChatButton = el("quick-draft-import-chat");
  refs.adoptImpressionButton = el("quick-draft-adopt-impression");
  refs.confirmHandsOnButton = el("quick-draft-confirm-hands-on");
  refs.startWritingButton = el("quick-draft-start-writing");
  refs.startState = el("quick-draft-start-state");
  refs.thesis = el("quick-draft-thesis");
  refs.sources = el("quick-draft-sources");
  refs.say = el("quick-draft-say");
  refs.format = el("quick-draft-format");
  refs.duration = el("quick-draft-duration");
  refs.firstDaySubject = el("quick-draft-first-day-subject");
  refs.handsOn = el("quick-draft-hands-on");
  refs.officialMaterials = el("quick-draft-official-materials");
  refs.officialSummary = el("quick-draft-official-summary");
  refs.unavailableSummary = el("quick-draft-unavailable-summary");
  refs.audienceSummary = el("quick-draft-audience-summary");
  refs.firstImpressionStatus = el("quick-draft-first-impression-status");
  refs.draft = el("quick-draft-draft");
  refs.preview = el("quick-draft-preview");
  refs.lightroom = AISystem6WindowManager.getWindow("lightroom");
  refs.toggleGrainButton = el("quick-draft-toggle-grain");
  refs.toggleCompositeButton = el("quick-draft-toggle-composite");
  refs.saveButton = el("quick-draft-save");
  refs.saveProjectDocButton = el("quick-draft-save-project-doc");
  refs.sendTeachTextButton = el("quick-draft-send-teachtext");
  refs.sendReviewButton = el("quick-draft-send-review");
  refs.switchMultiFinderButton = el("quick-draft-switch-multifinder");
  refs.useMountedButton = el("quick-draft-use-mounted");
  refs.support = el("quick-draft-support");
  refs.handsOnStatus = el("quick-draft-hands-on-status");
  refs.counter = el("quick-draft-counter");
  refs.uncertainty = el("quick-draft-uncertainty");
  refs.risks = el("quick-draft-risks");
  refs.eli5Bar = quickDraftQuery("[data-quick-draft-eli5-bar]");
  refs.eli5Enabled = quickDraftQuery("[data-quick-draft-eli5-enabled]");
  refs.eli5Baseline = quickDraftQuery("[data-quick-draft-eli5-baseline-select]");
  refs.eli5BaselineWrap = quickDraftQuery("[data-quick-draft-eli5-baseline-wrap]");
  refs.eli5Actions = quickDraftQuery("[data-quick-draft-eli5-actions]");
  refs.eli5Candidate = quickDraftQuery("[data-quick-draft-eli5-candidate]");
  refs.sourceMap = el("quick-draft-source-map");
  refs.shelfTitle = el("quick-draft-shelf-title");
  refs.versionsList = el("quick-draft-versions-list");
  refs.protectState = el("quick-draft-protect-state");
  refs.stackState = el("quick-draft-stack-state");
  refs.intakeWell = document.querySelector<HTMLElement>("[data-quick-draft-intake-well]");
  refs.bodySurface = document.querySelector<HTMLElement>("[data-quick-draft-body-surface]");
  refs.displayButtons = document.querySelectorAll<HTMLElement>("[data-quick-draft-display]");
}

function projectQuickDraft(projectId?: string | null, options?: { create?: true }): CreatedQuickDraftSlot | null;
function projectQuickDraft(projectId?: string | null, options?: { create?: boolean }): QuickDraftSlot | null;
function projectQuickDraft(projectId: string | null = activeProjectId, { create = true }: { create?: boolean } = {}): QuickDraftSlot | null {
  const active = typeof getActiveProject === "function" ? getActiveProject() : null;
  const project = !projectId || active?.id === projectId
    ? active
    : (typeof projects !== "undefined" ? projects.find((item: ProjectRecord) => item.id === projectId) : null);
  if (!project) return null;
  const normalized = normalizeQuickDraftRecord(project.quickDraft);
  if (create || project.quickDraft) project.quickDraft = normalized;
  // quickDraft is now the normalized record, or absent when create is off.
  return { project: project as QuickDraftProject, record: normalized };
}

function activeProjectQuickDraft(options: { create?: boolean } = {}): QuickDraftSlot | null {
  return projectQuickDraft(activeProjectId, options);
}

function activeDraftDeskPreset(scenario: string = ""): Record<string, unknown> | null {
  const format = scenario || quickDraftSetupSnapshot().scenario;
  return window.AISystem6DraftDeskPresets?.forScenario?.(normalizeScenario(format)) || null;
}

function currentAnnotations() {
  return activeProjectQuickDraft({ create: false })?.record.workspace.intake.annotations || { ...emptyAnnotations };
}

// The new paper exposes only the fields shown in the design: title, format,
// length, the writer's words, and material. Older records can still carry the
// retired setup fields, so keep them in the durable record and model payload
// without recreating hidden compatibility inputs in the UI.
function quickDraftSetupSnapshot(record: QuickDraftRawRecord | null | undefined = activeProjectQuickDraft({ create: false })?.record): QuickDraftToolInputs {
  const previous = normalizeQuickDraftRecord(record ?? undefined).workspace.intake.setup;
  const fieldValue = (field: { value?: unknown } | null | undefined, fallback: string = ""): string => typeof field?.value === "string" ? field.value : fallback;
  return {
    ...previous,
    thesis: fieldValue(refs.thesis, fieldValue(refs.say, previous.thesis)),
    pastedSources: fieldValue(refs.sources, previous.pastedSources),
    targetDuration: fieldValue(refs.duration, previous.targetDuration),
    scenario: fieldValue(refs.format, previous.scenario),
    firstDaySubject: fieldValue(refs.firstDaySubject, previous.firstDaySubject),
    handsOnNotes: fieldValue(refs.handsOn, previous.handsOnNotes),
    officialMaterials: fieldValue(refs.officialMaterials, previous.officialMaterials),
  };
}

function workspaceSnapshot(record: QuickDraftRawRecord | undefined = activeProjectQuickDraft({ create: false })?.record) {
  const previous = normalizeQuickDraftRecord(record);
  const body = refs.draft?.value || "";
  const manualTitle = String(refs.titleInput?.value || "").trim();
  const titleMode = previous.workspace.titleMode === "manual" && manualTitle ? "manual" : "auto";
  const bodyTitle = titleFromBody(body);
  const titleValue = titleMode === "manual" ? manualTitle : (bodyTitle || previous.workspace.title);
  const subjectValue = titleValue && titleValue !== tr("quick_draft_title")
    ? titleValue
    : (refs.firstDaySubject?.value || previous.workspace.intake.setup.firstDaySubject || "");
  const previousSetup = quickDraftSetupSnapshot(previous);
  const scenario = normalizeScenario(previousSetup.scenario);
  const setup = {
    ...previousSetup,
    targetDuration: normalizeDuration(previousSetup.targetDuration, scenario),
    scenario,
    firstDaySubject: subjectValue,
  };
  return {
    title: titleValue,
    titleMode,
    body,
    intake: {
      ...previous.workspace.intake,
      setup,
      annotations: previous.workspace.intake.annotations,
    },
    materials: previous.workspace.materials,
    strategy: previous.workspace.strategy,
    projectDocId: previous.workspace.projectDocId,
  };
}

function formSnapshot() {
  return workspaceSnapshot();
}

function setSaveState(state: string = "saved"): void {
  if (!refs.saveState) return;
  refs.saveState.textContent = tr(
    state === "new" ? "quick_draft_new_state"
      : state === "modified" ? "quick_draft_modified_state"
      : state === "saving" ? "quick_draft_saving_state"
        : "quick_draft_saved_state"
  );
}

function draftUnitCount(text: unknown = ""): number {
  const cjk = String(text).match(/[\u3400-\u9fff]/g)?.length || 0;
  const latin = String(text).replace(/[\u3400-\u9fff]/g, " ").match(/[A-Za-z0-9]+(?:[-'][A-Za-z0-9]+)*/g)?.length || 0;
  return cjk + latin;
}

function updateDraftStats() {
  renderQuickDraftDial();
  if (!refs.stats) return;
  const body = refs.draft?.value || "";
  if (!String(body).trim()) {
    refs.stats.textContent = tr("quick_draft_stats_empty");
    return;
  }
  // The length now lives on the dial in the sheet head, so the details bar
  // reports words only; saying the seconds twice made two answers to one
  // question.
  const units = typeof countTextWords === "function" ? countTextWords(String(body).trim()) : draftUnitCount(body);
  refs.stats.textContent = units ? tr("quick_draft_stats_units", units) : tr("quick_draft_stats_empty");
}

function refreshQuickDraftSelectControls() {
  if (typeof initSystemSelectControls === "function") initSystemSelectControls();
  if (typeof refreshSystemSelectControls === "function") refreshSystemSelectControls();
}

// Persistence has explicit completion semantics. The record is prepared as
// Saved before saveDeskState snapshots it; a failed write rolls the in-memory
// receipt back to Modified and never claims that the write landed.
async function persistQuickDraftWorkspace(projectId: string | null = activeProjectId): Promise<boolean> {
  const project = projectQuickDraft(projectId, { create: false })?.project;
  if (!project?.quickDraft?.workspace) return true;
  (project.quickDraft.workspace as { savedStatus?: string }).savedStatus = "saved";
  project.quickDraft.savedStatus = "saved";
  let saved = true;
  try {
    saved = typeof window.AISystem6DeskState?.saveDeskState === "function" ? await window.AISystem6DeskState.saveDeskState() : true;
  } catch {
    saved = false;
  }
  if (!saved) {
    if (project.quickDraft.workspace) {
      (project.quickDraft.workspace as { savedStatus?: string }).savedStatus = "modified";
      project.quickDraft.savedStatus = "modified";
    }
    if (project.id === activeProjectId) {
      setSaveState("modified");
      setQuickDraftStatus(tr("quick_draft_save_failed"));
    }
    return false;
  }
  if (project.id === activeProjectId) setSaveState("saved");
  return true;
}

// ---- 文字亮室 ----------------------------------------------------------
// The negative, the adjustment stack, the locks and the version chain belong to
// the document, not to Quick Draft, so they live in the darkroom record keyed
// by (project, document). These accessors are the only way in from here.
//
// Reads are synchronous because every render asks several times; the record is
// loaded into the store's cache when the draft is opened. A draft with no
// document yet answers with a blank record rather than null, so no caller has
// to ask whether this draft has ever been developed.

// `adjustmentLayers` and `protectedRanges` stay accepted as patch fields: the
// working shape the layer code speaks. splitDarkroomPatch files them under the
// record's `settings`, which is the only place they are stored.
const DARKROOM_FIELDS = Object.freeze(["composition", "adjustmentLayers", "protectedRanges", "versions", "settings", "layerCache"]);

function darkroomDocumentId(record: QuickDraftRawRecord | null | undefined): string {
  // The normalizer reads null and undefined alike (both as an empty record).
  return String(normalizeQuickDraftRecord(record ?? undefined).workspace.projectDocId || "");
}

// Which document the darkroom's reads and writes belong to. Usually the draft
// the desk is writing — but while 文字亮室 holds another application's
// document, every darkroom read and write is that document's, not the
// draft's. Without this split a developed subject showed the draft's stack
// and chain, and 试看 filed its composite under the draft's record: the
// instruments read one text and reported on another. A cross-project commit
// keeps the plain answer — a subject belongs to the active project only.
function darkroomTargetDocumentId(record: QuickDraftRawRecord | null | undefined, projectId: string | null = activeProjectId): string {
  if (projectId === activeProjectId && lightroomSubject) return lightroomSubject.documentId;
  return darkroomDocumentId(record);
}

function darkroomOf(record: QuickDraftRawRecord | null | undefined = activeProjectQuickDraft({ create: false })?.record, projectId: string | null = activeProjectId): DarkroomRecord {
  const blank = window.AISystem6DarkroomRecord?.blankDarkroomRecord?.()
    || { negative: "", negativeUpdatedAt: "", modelDelivered: "", modelDeliveredAt: "", composite: "", currentKey: "", generatedAt: "", settings: { layers: [], protected: [], disabled: false }, layerCache: [], versions: [] };
  const documentId = darkroomTargetDocumentId(record, projectId);
  if (documentId) return window.AISystem6DarkroomStore?.darkroomRecord?.(projectId, documentId) || blank;
  // No document yet, so the state is waiting in the pending bucket. Reading it
  // here is not a convenience: without it a draft that has never been saved as
  // a project document would report no layers, no locks and no negative — and
  // that is the state every draft is in before it is first handed on.
  const pending = normalizeQuickDraftRecord(record ?? undefined).workspace.pendingDarkroom;
  return pending
    ? (window.AISystem6DarkroomRecord?.darkroomRecordFromWorkspace?.(pending) || blank)
    : blank;
}

// The stack as the layer code works on it ({ kind, enabled, strength, mask }),
// derived from the record's settings. Reading goes through here so the stored
// shape and the working shape never need to agree about a field name.
function darkroomLayersOf(record: QuickDraftRawRecord | null | undefined = activeProjectQuickDraft({ create: false })?.record, projectId: string | null = activeProjectId) {
  return window.AISystem6DarkroomRecord?.darkroomLayersFromSettings?.(darkroomOf(record, projectId).settings ?? {}) || [];
}

// A patch aimed at the darkroom is split out of the workspace patch here, so a
// write can never land on the workspace and become a second truth. It returns
// the fields that are still the workspace's.
function splitDarkroomPatch(projectId: string | null, record: QuickDraftRecord, patchWorkspace: QuickDraftWorkspacePatch = {}) {
  const workspacePatch: QuickDraftWorkspacePatch = { ...patchWorkspace };
  const darkroomPatch: DarkroomRecord = {};
  let touched = false;
  const recordTools = window.AISystem6DarkroomRecord;
  // The two working-shape fields land in the settings; a patch may also carry
  // whole settings, which they then refine. Whatever the settings hold that the
  // patch does not mention (the bypass switch, a layer's other fields) stays.
  let settings: DarkroomSettingsValue | null = null;
  const settingsNow = (): DarkroomSettingsValue => settings || (settings = { ...(darkroomOf(record, projectId).settings || recordTools?.blankDarkroomSettings?.() || {}) });
  for (const field of DARKROOM_FIELDS) {
    if (!(field in workspacePatch)) continue;
    touched = true;
    if (field === "composition") Object.assign(darkroomPatch, workspacePatch.composition || {});
    else if (field === "adjustmentLayers") settings = recordTools.darkroomSettingsFromLayers(workspacePatch.adjustmentLayers ?? [], settingsNow());
    else if (field === "protectedRanges") settings = { ...settingsNow(), protected: workspacePatch.protectedRanges };
    else if (field === "settings") settings = { ...settingsNow(), ...workspacePatch.settings };
    else darkroomPatch[field] = workspacePatch[field];
    delete workspacePatch[field];
  }
  if (settings) darkroomPatch.settings = settings;
  if (touched) {
    const documentId = darkroomTargetDocumentId(record, projectId);
    if (documentId) {
      window.AISystem6DarkroomStore?.setDarkroomRecord?.(projectId, documentId, {
        ...darkroomOf(record, projectId),
        ...darkroomPatch,
      });
    } else {
      // No document to file it under yet. Dropping it here is how a negative or
      // a version disappears without a trace, so it waits in the same bucket a
      // pre-schema-4 record uses and is drained by ensureDarkroomReady once the
      // draft has a document.
      const pending: QuickDraftRawRecord = record?.workspace?.pendingDarkroom || {};
      workspacePatch.pendingDarkroom = {
        ...pending,
        ...darkroomPatch,
        composition: { ...(pending.composition || {}), ...darkroomPatch },
      };
    }
  }
  return { workspacePatch, touchedDarkroom: touched };
}

function updateQuickDraftForProject(projectId: string | null, patch: QuickDraftPatch = {}, { announce = false, captureForm = projectId === activeProjectId }: QuickDraftUpdateOptions = {}): QuickDraftRecord | null {
  const slot = projectQuickDraft(projectId);
  if (!slot) {
    if (projectId === activeProjectId) setQuickDraftStatus(tr("quick_draft_no_project"));
    return null;
  }
  const now = new Date().toISOString();
  const incoming = patch.workspace && typeof patch.workspace === "object" ? patch.workspace : {};
  const { workspacePatch: splitWorkspace } = splitDarkroomPatch(projectId, slot.record, incoming);
  const formWorkspace: Partial<ReturnType<typeof workspaceSnapshot>> = captureForm ? workspaceSnapshot(slot.record) : {};
  // An intake patch owns the intake's lists, not its setup: a patch that names
  // no setup keeps the sheet's (the form's when it is captured, else the
  // record's), so no commit puts back the setup from before the writer's edit.
  const patchWorkspace = splitWorkspace.intake && typeof splitWorkspace.intake === "object" && !splitWorkspace.intake.setup
    ? { ...splitWorkspace, intake: { ...splitWorkspace.intake, setup: formWorkspace.intake?.setup || slot.record.workspace?.intake?.setup } }
    : splitWorkspace;
  const workspace = normalizeQuickDraftWorkspace({
    ...slot.record.workspace,
    ...formWorkspace,
    ...patchWorkspace,
    updatedAt: now,
    savedStatus: "modified",
  }, slot.record);
  const nextRecord = normalizeQuickDraftRecord({
    ...slot.record,
    ...patch,
    workspace,
    updatedAt: now,
  });
  slot.project.quickDraft = nextRecord;
  slot.project.updatedAt = now;
  if (slot.project.id === activeProjectId) {
    updateDraftStats();
    updateSourceCount();
    setSaveState(workspace.savedStatus);
    if (announce) setQuickDraftStatus(tr("quick_draft_saving"));
  }
  return nextRecord;
}

function updateQuickDraft(patch: QuickDraftPatch = {}, options: QuickDraftUpdateOptions = {}): QuickDraftRecord | null {
  return updateQuickDraftForProject(activeProjectId, patch, options);
}

async function commitQuickDraftForProject(projectId: string | null, patch: QuickDraftPatch = {}, options: QuickDraftUpdateOptions = {}): Promise<QuickDraftCommitResult> {
  const slot = projectQuickDraft(projectId);
  if (!slot) return { ok: false, error: new Error("NO_ACTIVE_PROJECT") };
  const previous = slot.project.quickDraft;
  const record = updateQuickDraftForProject(projectId, patch, options);
  if (slot.project.id === activeProjectId) setSaveState("saving");
  const documentId = darkroomTargetDocumentId(slot.project.quickDraft, projectId);
  if (documentId && window.AISystem6DarkroomStore) {
    try {
      await window.AISystem6DarkroomStore.persistDarkroomRecord(projectId, documentId);
    } catch {
      // The darkroom holds the writer's own words. A failed write must not be
      // followed by a Saved receipt for the draft.
      slot.project.quickDraft = previous;
      if (slot.project.id === activeProjectId) setSaveState("modified");
      return { ok: false, error: new Error("DARKROOM_COMMIT_FAILED") };
    }
  }
  const ok = await persistQuickDraftWorkspace(projectId);
  if (!ok) {
    slot.project.quickDraft = previous;
    (slot.project.quickDraft.workspace as { savedStatus?: string }).savedStatus = "modified";
    slot.project.quickDraft.savedStatus = "modified";
    if (slot.project.id === activeProjectId) setSaveState("modified");
    return { ok: false, error: new Error("QUICK_DRAFT_COMMIT_FAILED") };
  }
  return { ok: true, record: slot.project.quickDraft || record };
}

async function commitQuickDraft(patch: QuickDraftPatch = {}, options: QuickDraftUpdateOptions = {}): Promise<QuickDraftCommitResult> {
  return commitQuickDraftForProject(activeProjectId, patch, options);
}

// Every async Quick Draft task (AI rewrite, Mingming, adjustment compose)
// captures its owning project up front and commits back to that project only.
// The shared textarea may move to another project while the model runs; a
// response is discarded once the active project changes.
function createQuickDraftAsyncTask({ create = true } = {}) {
  const slot = activeProjectQuickDraft({ create });
  if (!slot) return null;
  const projectId = slot.project.id;
  return {
    projectId,
    record: normalizeQuickDraftRecord(slot.record),
    stillOwnsActiveProject() {
      return activeProjectId === projectId;
    },
    currentRecord() {
      return projectQuickDraft(projectId, { create: false })?.record || null;
    },
    async commit(patch: unknown = {}, options: unknown = {}): Promise<QuickDraftCommitResult> {
      const safePatch: QuickDraftPatch = patch && typeof patch === "object" && !Array.isArray(patch) ? (patch as QuickDraftPatch) : {};
      const safeOptions: QuickDraftUpdateOptions = options && typeof options === "object" && !Array.isArray(options) ? (options as QuickDraftUpdateOptions) : {};
      return commitQuickDraftForProject(projectId, safePatch, safeOptions);
    },
  };
}

function scheduleQuickDraftCommit(projectId: string | null): void {
  clearTimeout(saveTimer ?? undefined);
  pendingQuickDraftCommit = { projectId };
  saveTimer = setTimeout(async () => {
    const pending = pendingQuickDraftCommit;
    pendingQuickDraftCommit = null;
    if (pending) await persistQuickDraftWorkspace(pending.projectId);
  }, 550);
}

async function flushPendingQuickDraftCommit() {
  if (!pendingQuickDraftCommit) return true;
  clearTimeout(saveTimer ?? undefined);
  const pending = pendingQuickDraftCommit;
  pendingQuickDraftCommit = null;
  return persistQuickDraftWorkspace(pending.projectId);
}

// Input-like edits are the only callers of this lightweight API. Explicit
// commands use commitQuickDraft() so no durable operation is fire-and-forget.
function saveQuickDraft(patch: QuickDraftPatch = {}, { announce = false }: { announce?: boolean } = {}) {
  const projectId = activeProjectId;
  const record = updateQuickDraft(patch, { announce });
  if (!record) return null;
  scheduleQuickDraftCommit(projectId);
  return record;
}

function setQuickDraftStatus(message?: string, { live = true }: { live?: boolean; } = {}) {
  if (refs.status) refs.status.textContent = message || tr("quick_draft_ready");
  // The Quick Draft status bar is not on screen while the darkroom is the window
  // in use, so what its verbs say (a layer saved, a lock kept, a model not
  // connected) is also put on the darkroom's own line.
  if (live && message && typeof window.AISystem6LightroomDevelop?.isMenuContext === "function" && window.AISystem6LightroomDevelop?.isMenuContext?.()) {
    const own = document.getElementById("lightroom-status");
    if (own) own.textContent = message;
  }
  AISystem6WindowManager.getWindow("quickDraft")?.classList.toggle("has-live-quick-draft-status", !!live);
}

// ---- Model availability --------------------------------------------------
// Without a model the window still works as a writing application: handwrite,
// save, organize material, and restore versions. AI actions are disabled with a
// clear Connect AI… affordance instead of a dead button.
function quickDraftModelAvailable() {
  const cloudReady = typeof cloudConfig !== "undefined"
    && cloudConfig?.active
    && typeof cloudCredentialReady === "function"
    && cloudCredentialReady();
  const localModel = typeof getLocalModelRequestName === "function"
    ? Boolean(String(getLocalModelRequestName() || "").trim())
    : Boolean(String(modelInput?.value || "").trim());
  return Boolean(cloudReady || localModel);
}

function quickDraftConnectedModelName() {
  if (typeof cloudConfig !== "undefined"
    && cloudConfig?.active
    && typeof cloudCredentialReady === "function"
    && cloudCredentialReady()) {
    return String(cloudConfig.model || cloudConfig.provider || "").trim();
  }
  // A configured name is not a connection. The cloud branch above already
  // asks whether the credential is ready; the local branch returned whatever
  // was typed into Control Panel, so Quick Draft announced "Model: local-model"
  // while the menu bar said "Model not connected" — the desk contradicting
  // itself, with the false half in the writing window.
  if (typeof isLocalModelIndicatorReady === "function" && !isLocalModelIndicatorReady()) return "";
  return typeof getLocalModelRequestName === "function"
    ? String(getLocalModelRequestName() || "").trim()
    : String(modelInput?.value || "").trim();
}

// One readiness snapshot feeds both the in-window controls and the menu bar.
// Commands are unavailable before their real inputs exist, matching DocMap's
// empty-state contract instead of allowing a click only to reject it later.
function quickDraftInteractionState(record: QuickDraftRawRecord | null | undefined = activeProjectQuickDraft({ create: false })?.record) {
  // The normalized workspace always carries intake and its setup.
  const workspace = normalizeQuickDraftRecord(record ?? undefined).workspace;
  const intake = workspace.intake;
  const setup = intake.setup;
  const body = String(refs.draft?.value || workspace.body || "").trim();
  const say = String(refs.say?.value || setup.thesis || "").trim();
  const sources = String(refs.sources?.value || setup.pastedSources || "").trim();
  const capturedMaterial = Boolean(
    (Array.isArray(intake.ventLog) && intake.ventLog.length)
    || (Array.isArray(intake.chatMaterials) && intake.chatMaterials.length)
    || String(intake.outlineSeed || "").trim()
  );
  return {
    hasBody: Boolean(body),
    hasInput: Boolean(body || say || sources || capturedMaterial),
    hasOrganizableMaterial: Boolean(sources || capturedMaterial),
    ventActive: typeof window.isVentIntakeActive === "function" && (window.isVentIntakeActive() as boolean),
    ventCount: typeof window.ventEntryCount === "function" ? (window.ventEntryCount() as number) : 0,
  };
}

function setQuickDraftCommandAvailability(button: (HTMLElement & { disabled?: boolean }) | null | undefined, enabled: boolean, reasonKey: string = ""): void {
  if (!button) return;
  // A busy control stays disabled; the availability parks in wasDisabled so
  // setControlLoading() restores the right state when the run ends.
  if (typeof setControlIdleDisabled === "function") setControlIdleDisabled(button, !enabled);
  else button.disabled = !enabled;
  if (!enabled && reasonKey) {
    button.dataset.quickDraftDisabledReason = reasonKey;
    button.dataset.balloonHelpDisabled = reasonKey;
    button.title = tr(reasonKey);
    return;
  }
  if (!button.dataset.quickDraftDisabledReason) return;
  delete button.dataset.quickDraftDisabledReason;
  delete button.dataset.balloonHelpDisabled;
  button.removeAttribute("title");
}

function syncQuickDraftAiAvailability() {
  const modelAvailable = quickDraftModelAvailable();
  const state = quickDraftInteractionState();
  const message = modelAvailable ? "" : tr("quick_draft_connect_ai");
  document.querySelectorAll<HTMLElement>("[data-quick-draft-ai-action]").forEach((button: HTMLElement) => {
    setQuickDraftCommandAvailability(button, modelAvailable, "quick_draft_connect_ai");
  });
  const actionButton = (action: string) => quickDraftQuery(`[data-quick-draft-chat-action="${action}"]`);
  setQuickDraftCommandAvailability(actionButton("vent-on"), !state.ventActive, "quick_draft_vent_mode_on");
  setQuickDraftCommandAvailability(actionButton("vent-off"), state.ventActive, "quick_draft_vent_mode_off");
  ["vent-summary", "organize"].forEach((action: string) => {
    const reason = !modelAvailable ? "quick_draft_connect_ai" : "quick_draft_vent_missing";
    setQuickDraftCommandAvailability(actionButton(action), modelAvailable && state.hasOrganizableMaterial, reason);
  });
  setQuickDraftCommandAvailability(
    actionButton("draft"),
    modelAvailable && state.hasInput,
    modelAvailable ? "quick_draft_missing_first_day" : "quick_draft_connect_ai"
  );
  ["mingming", "luoluo", "hkrr", "praise"].forEach((action: string) => {
    const reason = !modelAvailable ? "quick_draft_connect_ai" : "quick_draft_needs_body";
    setQuickDraftCommandAvailability(actionButton(action), modelAvailable && state.hasBody, reason);
  });
  // 「分镜图」 is split by a model (STORYBOARD-SPEC H4): greyed, with the
  // reason, until one is connected.
  const storyboardReady = typeof modelReadyForRequests === "function" ? modelReadyForRequests() : modelAvailable;
  setQuickDraftCommandAvailability(
    quickDraftQuery('[data-quick-draft-delivery="export-shot-list"]'),
    storyboardReady && state.hasBody,
    storyboardReady ? "quick_draft_needs_body" : "storyboard_needs_model"
  );
  if (refs.saveButton) {
    const action = refs.saveButton.dataset.quickDraftPrimaryAction || "draft";
    const enabled = action === "deliver" || action === "continue"
      ? state.hasBody
      : modelAvailable && (action === "draft" ? state.hasInput : state.hasBody);
    const reason = !modelAvailable && action !== "deliver" && action !== "continue"
      ? "quick_draft_connect_ai"
      : action === "draft"
        ? "quick_draft_missing_first_day"
        : "quick_draft_needs_body";
    setQuickDraftCommandAvailability(refs.saveButton, enabled, reason);
  }
  if (refs.status && !String(refs.status.textContent || "").trim()) {
    setQuickDraftStatus(message || tr("quick_draft_ready"), { live: false });
  }
  if (typeof syncQuickDraftMobileAdjustmentActions === "function") {
    syncQuickDraftMobileAdjustmentActions(activeProjectQuickDraft({ create: false })?.record);
  }
}

// ---- Which surface the paper carries -------------------------------------
// The intake well (`quick-draft-say`) is the writer's own statement and is
// stored as setup.thesis (owner ruling 2026-11-27); the body is its own field.
// Leaving the well with an empty body seeds the editor with that text once, in
// one place, and the well keeps it: it is still what the writer said.
function promoteWellTextToBody() {
  const body = String(refs.draft?.value || activeProjectQuickDraft({ create: false })?.record.workspace.body || "").trim();
  const say = String(refs.say?.value || "").trim();
  if (body || !say || !refs.draft) return false;
  refs.draft.value = say;
  saveQuickDraft({ workspace: { body: say } });
  return true;
}

// Which paper is on screen is derived from the work, never stored. Quick Draft
// used to keep the surface in a variable with a manual override beside it, and
// the two drifted apart: a draft whose body was already written could still be
// showing the intake well, asking the writer what they wanted to say. The
// writing route settled this years ago — its phase is computed live from the
// persisted truth "so the two can never drift apart" — and this follows it.
//
// There is nothing to switch, so there is no switch. Continue Writing promotes
// what is in the well into the body; the paper follows because a body now
// exists.
// Controls used to live in one form, so everything found them with
// refs.form.querySelector. The darkroom's controls move to their own window in
// 文字亮室, and a lookup that only knows the form would stop finding them the
// moment they moved. One scoped query answers for both, so where a control
// lives becomes a layout decision rather than a rename of forty call sites.
// ---- 文字亮室 subject ---------------------------------------------------
// The darkroom develops a document. Usually that document is the draft Quick
// Draft is writing, but it does not have to be: a manuscript from Writing
// Studio or an older draft off the Project Hard Disk has a negative and a
// chain of its own, and the same instruments read them.
//
// Whether the darkroom may also WRITE a subject is not a property of the
// subject but of who holds the pen on it right now, and that is the writing
// route's question: one editable owner per document, never two. The decision
// table is pure (app/core/darkroom-develop.js, darkroomWriteDecision); this
// section only gathers what it asks about. A subject nobody else is editing
// can be developed; one another window holds is previewed, and the darkroom
// says which window that is. Claiming an edit landed when it did not is the
// one thing this surface must never do.
/** The document 文字亮室 develops when it is not the draft's own. */
type LightroomSubject = { documentId: string; name: string };
let lightroomSubject: LightroomSubject | null = null;

function lightroomSubjectDocumentId() {
  if (lightroomSubject) return lightroomSubject.documentId;
  return darkroomDocumentId(activeProjectQuickDraft({ create: false })?.record);
}

function lightroomSubjectFile() {
  const id = lightroomSubject?.documentId;
  if (!id || typeof chatFiles === "undefined") return null;
  return chatFiles.find((file: DeskRecord) => file.id === id && file.type === "text") || null;
}

function lightroomBodyText() {
  if (!lightroomSubject) return String(refs.draft?.value || "");
  return String(lightroomSubjectFile()?.body || "");
}

// The darkroom is reading the draft Quick Draft is writing -- either because no
// other subject was chosen, or because the subject chosen is that draft's own
// document.
function lightroomSubjectIsOwnDraft() {
  if (!lightroomSubject) return true;
  const draftDocument = darkroomDocumentId(activeProjectQuickDraft({ create: false })?.record);
  return Boolean(draftDocument) && draftDocument === lightroomSubject.documentId;
}

// What the route says about a document that might be its manuscript. The
// manuscript is the one document with a phase: Section Drafts hold the pen
// while drafting, the manuscript once it owns the text.
function lightroomRouteFacts(file: DeskRecord | null, heldByTeachText: boolean): { isManuscript: boolean; phase: string } {
  if (!file) return { isManuscript: false, phase: "" };
  const project = typeof getActiveProject === "function" ? getActiveProject() : null;
  if (heldByTeachText) {
    // The editor holding it answers by the route's own rule: a manuscript is
    // locked to its phase only while it is the live projection of the outline.
    // (A scratch file, or a manuscript nobody has outlined yet, is nobody's
    // projection and is free.)
    const projection = typeof isTeachTextManuscriptRole === "function" && isTeachTextManuscriptRole()
      && typeof shouldSyncProjectOutlineAsManuscript === "function" && shouldSyncProjectOutlineAsManuscript();
    return projection && typeof window.AISystem6WritingFlow?.manuscriptPhase === "function"
      ? { isManuscript: true, phase: window.AISystem6WritingFlow?.manuscriptPhase?.() }
      : { isManuscript: false, phase: "" };
  }
  // Not on screen in TeachText, so the editor's own state cannot answer: a
  // manuscript tab that points at the file marks it as the route document, and
  // its phase is read from the project and the file's label.
  const isManuscript = (project?.documentTabs || []).some((tab: ProjectDocumentTab) => (
    tab?.app === "teachText"
    && tab.role === "manuscript"
    && (tab.state?.activeTextFileId === file.id || tab.backing?.id === file.id)
  ));
  if (!isManuscript) return { isManuscript: false, phase: "" };
  const phase = String(file.label || "") === "final" ? "review" : project?.manuscriptOwnsDraft === true ? "manuscript" : "drafting";
  return { isManuscript, phase };
}

function lightroomWriteInputs() {
  const lease = window.AISystem6WriteLease;
  const leaseMode = !lease ? "writer" : lease.isReadOnly?.() ? "readonly" : lease.canMutate?.() === false ? "handoff" : "writer";
  const isDraft = lightroomSubjectIsOwnDraft();
  const file = isDraft ? null : lightroomSubjectFile();
  const documentId = lightroomSubjectDocumentId();
  const heldByTeachText = Boolean(documentId && typeof activeTextFileId === "string" && activeTextFileId === documentId);
  const route = lightroomRouteFacts(file, heldByTeachText);
  return {
    leaseMode,
    found: isDraft || Boolean(file),
    isDraft,
    isRouteManuscript: route.isManuscript,
    phase: route.phase,
    openIn: heldByTeachText ? "teachText" : "",
    routeStop: typeof currentWritingRouteStop === "function" ? currentWritingRouteStop() : "",
  };
}

function lightroomWriteDecision(): { canWrite: boolean; owner: string; path: string; reason: string; } {
  const develop = window.AISystem6DarkroomDevelop;
  // Without the table loaded, fall back to the old, safe answer: the writer's
  // own draft is writable and nothing else is.
  if (!develop?.darkroomWriteDecision) {
    return lightroomSubject
      ? { canWrite: false, owner: "none", path: "", reason: "missing" }
      : { canWrite: true, owner: "quickDraft", path: "draft", reason: "" };
  }
  return (develop.darkroomWriteDecision(lightroomWriteInputs()) as { canWrite: boolean; owner: string; path: string; reason: string });
}

function lightroomIsReadOnly() {
  return !lightroomWriteDecision().canWrite;
}

// A subject that is another document altogether. The content track, the listen
// view and the sentence-level rewrites all write the Quick Draft's own draft,
// so they stay off for such a subject however writable it is.
function lightroomForeignSubject() {
  return Boolean(lightroomSubject) && !lightroomSubjectIsOwnDraft();
}

// Why the darkroom cannot write, in the words of the window that can.
function lightroomWriteNotice(decision: unknown = lightroomWriteDecision()): string {
  const keys = {
    handoff: "lightroom_write_handoff",
    missing: "lightroom_write_missing",
    "route-owned": "lightroom_write_route_owned",
    "open-in-owner": "lightroom_write_open_in_owner",
    "route-unknown": "lightroom_write_route_unknown",
  };
  const reason = decision && typeof decision === "object" && "reason" in decision && typeof decision.reason === "string"
    ? decision.reason
    : "";
  return tr((keys as Record<string, string>)[reason] || "lightroom_read_only");
}

// The read-only subject greys the window's own write controls through the one
// owner of that property (write-lease's [data-requires-write] sweep), so the
// menu rows and the buttons they shortcut can never give two answers again.
// 试看 deliberately carries no data-requires-write: it writes only the
// darkroom record, which is this application's own state.
window.AISystem6WriteLease?.registerReadOnlyRule?.((element) => (
  // Only a control that writes the DOCUMENT follows the document's owner. The
  // stack, the locks and the presets are the darkroom's own record, and a
  // darkroom that could not set a layer could not preview what it may not write.
  Boolean(element?.hasAttribute?.("data-writes-document"))
  && Boolean(element?.closest?.('[data-window="lightroom"]'))
  && lightroomIsReadOnly()
));

// The decision depends on things that change without the darkroom being told --
// the route moving a phase, a document being opened in TeachText, the lease
// changing hands -- so it is re-read whenever the darkroom comes into view and
// the grey follows it.
function lightroomRefreshWrite() {
  window.AISystem6WriteLease?.syncReadOnlySurface?.();
  const status = document.getElementById("lightroom-status");
  const decision = lightroomWriteDecision();
  if (status && lightroomSubject) {
    const notice = lightroomWriteNotice(decision);
    if (!decision.canWrite) status.textContent = notice;
    else if (status.textContent === tr("lightroom_read_only") || status.dataset.writeNotice === "true") status.textContent = "";
    status.dataset.writeNotice = decision.canWrite ? "" : "true";
  }
  renderLightroomSubject({ force: false });
  if (typeof updateMenuState === "function") updateMenuState();
  return decision;
}

// Open the darkroom on a document that Quick Draft is not writing.
async function developDocument(documentId: string = ""): Promise<boolean> {
  const id = String(documentId || "");
  if (!id || typeof chatFiles === "undefined") return false;
  const file = chatFiles.find((item: DeskRecord) => item.id === id && item.type === "text");
  if (!file) return false;
  // Leaving the document that was on the bench keeps one automatic version of it.
  if (typeof window.AISystem6LightroomDevelop?.leaveDocument === "function") window.AISystem6LightroomDevelop?.leaveDocument?.();
  const draftDocument = darkroomDocumentId(activeProjectQuickDraft({ create: false })?.record);
  // Whether the route holds this text, and in which phase, is the writing flow's
  // to say; it loads on demand, and the decision needs it only for a document an
  // editor is holding.
  if (id === (typeof activeTextFileId === "string" ? activeTextFileId : "") && typeof window.AISystem6LazyLoader?.ensureWritingFlowModule === "function") {
    try {
      await window.AISystem6LazyLoader.ensureWritingFlowModule();
    } catch {
      // An editor that cannot say is treated as not holding the route's text,
      // which the write decision then answers conservatively.
    }
  }
  lightroomSubject = id === draftDocument ? null : { documentId: id, name: String(file.name || "") };
  const store = window.AISystem6DarkroomStore;
  if (store) {
    try {
      await store.loadDarkroomRecord(activeProjectId, id);
    } catch {
      lightroomSubject = null;
      return false;
    }
  }
  if (typeof window.AISystem6LightroomDevelop?.subjectChanged === "function") window.AISystem6LightroomDevelop?.subjectChanged?.();
  await window.AISystem6WindowManager.openWindow("lightroom", { skipQuickDraftEntrypoint: true });
  renderLightroomSubject({ force: true });
  lightroomRefreshWrite();
  setQuickDraftDisplayMode(lightroomSubject ? "grain" : "read");
  renderQuickDraft(activeProjectQuickDraft({ create: false })?.record);
  if (typeof updateMenuState === "function") updateMenuState();
  return true;
}

// ---- 文字亮室 menu state -------------------------------------------------
// A menu bar is the complete list of what this application can do, so the rows
// that name an object -- a document, a version, a voice -- are filled from the
// state that owns those objects, and the checkmarks are painted here rather
// than in window-manager.js, which has no business knowing what a layer is.

function hasQuickDraftSelection() {
  // In the darkroom the selection is the pane's; Quick Draft's textarea is only
  // asked while Quick Draft is the window in use.
  if (typeof window.AISystem6LightroomDevelop?.hasPaneSelection === "function" && typeof window.AISystem6LightroomDevelop?.isMenuContext === "function" && window.AISystem6LightroomDevelop?.isMenuContext?.()) {
    return window.AISystem6LightroomDevelop?.hasPaneSelection?.();
  }
  const el = refs.draft;
  return Boolean(
    el
    && el.selectionStart !== null
    && el.selectionEnd !== null
    && el.selectionStart !== el.selectionEnd
  );
}

function lightroomVersionRows() {
  const record = activeProjectQuickDraft({ create: false })?.record;
  const darkroom = darkroomOf(record);
  const stampOf = (value: string | undefined) => (value
    ? new Date(value).toLocaleTimeString(currentLanguage === "zh" ? "zh-CN" : "en-US", { hour: "2-digit", minute: "2-digit" })
    : "");
  const rows: LightroomMenuRow[] = [...(darkroom.versions || [])].reverse().slice(0, 12).map((entry: DarkroomVersionEntry) => ({
    label: [stampOf(entry.createdAt), textExcerpt(entry.body, 18) || tr("quick_draft_versions")].filter(Boolean).join(" · "),
    action: `lightroom-restore-version:version:${entry.id}`,
  }));
  if (darkroom.negativeUpdatedAt) {
    rows.push({
      label: [stampOf(darkroom.negativeUpdatedAt), tr("quick_draft_negative")].filter(Boolean).join(" · "),
      action: "lightroom-restore-version:negative:negative",
    });
  }
  return rows;
}

function lightroomDocumentRows() {
  if (typeof getProjectFiles !== "function") return [];
  const current = lightroomSubjectDocumentId();
  // Receipts and prompt run records are files too, but they are the desk's own
  // paperwork, not something the writer develops.
  return getProjectFiles()
    .filter((file: DeskRecord) => file.type === "text" && !file.artifactKind && String(file.body || "").trim())
    .slice(0, 20)
    .map((file: DeskRecord): LightroomMenuRow => ({
      label: String(file.name || tr("quick_draft_versions")),
      action: `lightroom-develop-document:${file.id}`,
      checked: file.id === current,
    }));
}

// Rows that act on a version by name, a stored preset, a document to copy the
// stack to, or a thing to compare against. Each is built from the state that
// owns the object, and each action carries the object's id.
function lightroomNameVersionRows() {
  const record = activeProjectQuickDraft({ create: false })?.record;
  const stampOf = (value: string | undefined) => (value
    ? new Date(value).toLocaleTimeString(currentLanguage === "zh" ? "zh-CN" : "en-US", { hour: "2-digit", minute: "2-digit" })
    : "");
  return [...(darkroomOf(record).versions || [])].reverse().slice(0, 12).map((entry: DarkroomVersionEntry): LightroomMenuRow => ({
    label: [stampOf(entry.createdAt), String(entry.name || "") || textExcerpt(entry.body, 18) || tr("quick_draft_versions")].filter(Boolean).join(" · "),
    action: `lightroom-name-version:${entry.id}`,
  }));
}

function lightroomPresetRows() {
  return ((window.AISystem6LightroomDevelop?.presets?.() as DarkroomPreset[] | undefined) || []).map((preset: DarkroomPreset): LightroomMenuRow => ({
    label: preset.name,
    action: `lightroom-preset-apply:${preset.id}`,
  }));
}

function lightroomCopyRows() {
  if (typeof getProjectFiles !== "function") return [];
  const current = lightroomSubjectDocumentId();
  return getProjectFiles()
    .filter((file: DeskRecord) => file.type === "text" && !file.artifactKind && file.id !== current)
    .slice(0, 20)
    .map((file: DeskRecord): LightroomMenuRow => ({ label: String(file.name || tr("quick_draft_versions")), action: `lightroom-copy-settings:${file.id}` }));
}

function lightroomCompareRows() {
  const api = window.AISystem6LightroomDevelop;
  const current = (api?.compareSources?.() as DarkroomCompareSource[] | undefined) || [];
  const chosen = typeof window.lightroomCompare !== "undefined" && window.lightroomCompare.on ? window.lightroomCompare.sourceId : "";
  return current.slice(0, 16).map((source: DarkroomCompareSource): LightroomMenuRow => ({
    label: source.label,
    action: `lightroom-compare-source:${source.id}`,
    checked: source.id === chosen,
  }));
}

function lightroomMenuRows(kind: string = ""): LightroomMenuRow[] {
  if (kind === "versions") return lightroomVersionRows();
  if (kind === "documents") return lightroomDocumentRows();
  if (kind === "nameVersions") return lightroomNameVersionRows();
  if (kind === "presets") return lightroomPresetRows();
  if (kind === "copyTo") return lightroomCopyRows();
  if (kind === "compareSources") return lightroomCompareRows();
  if (kind === "voices") return (window.AISystem6QuickDraftListen?.voiceRows?.() as LightroomMenuRow[] | undefined) || [];
  return [];
}

function paintLightroomMenuRow(button: HTMLElement, { checked = false, disabled = false }: { checked?: boolean; disabled?: boolean; } = {}) {
  button.classList.toggle("is-checked", checked === true);
  button.classList.toggle("is-disabled", disabled === true);
  // Only a real button carries `disabled`, and only a row inside a popover is
  // a menu row: the same painter is safe to point at anything the bar holds.
  if (button instanceof HTMLButtonElement && button.closest(".menu-popover, .menu-submenu-popover, .menu-sub-popover")) {
    button.disabled = disabled === true;
  }
}

function syncLightroomMenuState() {
  const bar = document.querySelector(".menu-bar");
  if (!bar || !bar.querySelector('[data-menu-id="adjust"], [data-menu-id="listen"], [data-lightroom-rows]')) return;
  const record = activeProjectQuickDraft({ create: false })?.record;
  // Two different greys. The stack, the locks and the presets are the darkroom's
  // own record and need only a text to read; the rows that write the Quick
  // Draft's draft (the listening rewrites, the explanation lens) are off for any
  // subject that is another document.
  const idle = !String(lightroomBodyText() || "").trim();
  const readOnly = lightroomForeignSubject();
  const zoom = typeof currentQuickDraftGrainZoom === "function" ? currentQuickDraftGrainZoom() : "grain";
  const lens = (typeof getActiveProject === "function" && getActiveProject()?.explanationLens) || {};
  const inspectorOpen = quickDraftPanelVisible("inspector");

  (bar.querySelectorAll("[data-lightroom-zoom]") as NodeListOf<HTMLElement>).forEach((button: HTMLElement) => {
    button.classList.toggle("is-checked", button.dataset.lightroomZoom === zoom);
  });
  const inspectorRow = (bar.querySelector('[data-action="lightroom-toggle-inspector"]') as HTMLElement | null);
  if (inspectorRow) {
    const labelKey = inspectorOpen ? "quick_draft_hide_adjustments" : "quick_draft_show_adjustments";
    inspectorRow.dataset.i18n = labelKey;
    inspectorRow.textContent = tr(labelKey);
    inspectorRow.classList.toggle("is-checked", inspectorOpen);
  }
  (bar.querySelectorAll("[data-lightroom-layer]") as NodeListOf<HTMLElement>).forEach((button: HTMLElement) => {
    const layer = adjustmentLayerState(button.dataset.lightroomLayer || "", record);
    const enabled = layer?.enabled === true;
    if (button.dataset.lightroomLayerStrength) {
      paintLightroomMenuRow(button, {
        checked: Number(button.dataset.lightroomLayerStrength) === Number(layer?.strength ?? ADJUSTMENT_DEFAULT_STRENGTH),
        disabled: idle || !enabled,
      });
      return;
    }
    if (button.dataset.lightroomLayerRow === "enabled") {
      paintLightroomMenuRow(button, { checked: enabled, disabled: idle });
      return;
    }
    if (button.dataset.lightroomLayerRow === "scope-selection") {
      paintLightroomMenuRow(button, { disabled: idle || !hasQuickDraftSelection() });
      return;
    }
    if (button.dataset.lightroomLayerRow === "scope-all") {
      const scoped = Boolean((layer?.mask || []).length);
      paintLightroomMenuRow(button, { checked: !scoped, disabled: idle || !scoped });
      return;
    }
    if (button.dataset.lightroomLayerRow === "solo") {
      paintLightroomMenuRow(button, {
        checked: typeof lightroomSoloKind !== "undefined" && lightroomSoloKind === button.dataset.lightroomLayer,
        disabled: idle || !enabled,
      });
      return;
    }
    paintLightroomMenuRow(button, { disabled: idle });
  });
  // The bypass, the compare switch and the compare modes: checkmarks that follow
  // state the develop model keeps.
  const bypassRow = (bar.querySelector('[data-lightroom-bypass-row]') as HTMLElement | null);
  if (bypassRow) paintLightroomMenuRow(bypassRow, { checked: darkroomOf(record).settings?.disabled !== true, disabled: idle });
  const compareOn = typeof window.lightroomCompare !== "undefined" && window.lightroomCompare.on;
  const compareRow = (bar.querySelector('[data-lightroom-compare-row="toggle"]') as HTMLElement | null);
  if (compareRow) paintLightroomMenuRow(compareRow, { checked: compareOn, disabled: idle });
  (bar.querySelectorAll("[data-lightroom-compare-mode-row]") as NodeListOf<HTMLElement>).forEach((button: HTMLElement) => {
    paintLightroomMenuRow(button, {
      checked: typeof window.lightroomCompare !== "undefined" && window.lightroomCompare.mode === button.dataset.lightroomCompareModeRow,
      disabled: idle,
    });
  });
  const reshootRow = (bar.querySelector('[data-action="lightroom-reshoot"]') as HTMLElement | null);
  if (reshootRow) paintLightroomMenuRow(reshootRow, { disabled: idle || !darkroomOf(record).negativeUpdatedAt });
  const eli5Row = (bar.querySelector('[data-lightroom-eli5="enabled"]') as HTMLElement | null);
  if (eli5Row) paintLightroomMenuRow(eli5Row, { checked: lens.enabled === true, disabled: readOnly });
  (bar.querySelectorAll("[data-lightroom-eli5-baseline]") as NodeListOf<HTMLElement>).forEach((button: HTMLElement) => {
    paintLightroomMenuRow(button, {
      checked: (lens.baselineKnowledge || "secondary-school") === button.dataset.lightroomEli5Baseline,
      disabled: readOnly || lens.enabled !== true,
    });
  });
  const listen = window.AISystem6QuickDraftListen;
  const playRow = (bar.querySelector('[data-action="lightroom-listen-toggle"]') as HTMLElement | null);
  if (playRow) {
    const labelKey = listen?.isPlaying?.() ? "quick_draft_listen_pause" : "quick_draft_listen_play";
    playRow.dataset.i18n = labelKey;
    playRow.textContent = tr(labelKey);
  }
  const rehearseRow = (bar.querySelector('[data-action="lightroom-listen-rehearse"]') as HTMLElement | null);
  if (rehearseRow) {
    const labelKey = listen?.isRehearsing?.() ? "quick_draft_listen_rehearse_stop" : "quick_draft_listen_rehearse";
    rehearseRow.dataset.i18n = labelKey;
    rehearseRow.textContent = tr(labelKey);
  }
  const partnerRow = (bar.querySelector('[data-action="lightroom-listen-partner"]') as HTMLElement | null);
  if (partnerRow) {
    const labelKey = listen?.isPartnerListening?.() ? "quick_draft_listen_partner_stop" : "quick_draft_listen_partner";
    partnerRow.dataset.i18n = labelKey;
    partnerRow.textContent = tr(labelKey);
  }
  // Rows that name an object are rebuilt, not restyled: the version chain, the
  // project's documents and this browser's voices all change while the window
  // is open, and a menu drawn once at boot would name yesterday's list.
  (bar.querySelectorAll("[data-lightroom-rows]") as NodeListOf<HTMLElement>).forEach((wrapper: HTMLElement) => {
    const popover = (wrapper.querySelector(".menu-submenu-popover") as HTMLElement | null);
    if (!popover) return;
    const rows = lightroomMenuRows(wrapper.dataset.lightroomRows || "");
    const signature = rows.map((row: LightroomMenuRow) => `${row.action}|${row.label}|${row.checked ? 1 : 0}`).join("\n");
    if (popover.dataset.lightroomRowsSignature === signature) return;
    popover.dataset.lightroomRowsSignature = signature;
    window.AISystem6LightroomWindow.drawMenuRows(popover, rows);
    if (!rows.length) return;
    if (typeof invalidateMenuActionCache === "function") invalidateMenuActionCache();
  });
}

// Closing the darkroom hands the desk back to the writer's own draft. The
// subject, its read-only badge and its receipt all expire together — leaving
// any of them standing would describe a state the screen no longer shows.
function clearLightroomSubject() {
  if (!lightroomSubject) return;
  lightroomSubject = null;
  const status = document.getElementById("lightroom-status");
  if (status) status.textContent = "";
  if (typeof window.AISystem6LightroomDevelop?.subjectChanged === "function") window.AISystem6LightroomDevelop?.subjectChanged?.();
  renderLightroomSubject({ force: true });
  window.AISystem6WriteLease?.syncReadOnlySurface?.();
  if (typeof updateMenuState === "function") updateMenuState();
}

// The status line's right half is a receipt: it names only an operation that
// actually completed, with the clock time and, when a model was involved, its
// name — a checkable fact, never a promise. (不写没有发生的事。)
function noteLightroomReceipt(labelKey: string, { model = "" }: { model?: string; } = {}) {
  const status = document.getElementById("lightroom-status");
  if (!status) return;
  const stamp = new Date().toLocaleTimeString(currentLanguage === "zh" ? "zh-CN" : "en-US", {
    hour: "2-digit",
    minute: "2-digit",
  });
  status.textContent = [tr(labelKey), stamp, String(model || "").trim()].filter(Boolean).join(" · ");
}

// 文字亮室 opens beside the draft it develops, never instead of it, and it opens
// only once the darkroom record for that document is in hand — a window that
// showed an empty stack while its record was still loading would be lying.
// 文字亮室's frame, its subject line and its draw functions live in windows/lightroom/ (its
// markup still travels with the module that renders it, never in index.html);
// the Quick Draft bundle is loaded ahead of this file, so it is installed here.
window.AISystem6DeskApps?.installLightroomWindow?.();

async function openLightroomWindow() {
  await ensureDarkroomReady();
  refs.lightroom = AISystem6WindowManager.getWindow("lightroom") || refs.lightroom;
  await window.AISystem6WindowManager.openWindow("lightroom", { skipQuickDraftEntrypoint: true });
  renderLightroomSubject({ force: true });
  renderQuickDraft(activeProjectQuickDraft({ create: false })?.record);
  if (typeof syncQuickDraftTrackToggle === "function") syncQuickDraftTrackToggle();
  // The pen can have moved while the darkroom was away.
  if (typeof lightroomRefreshWrite === "function") lightroomRefreshWrite();
  if (typeof window.AISystem6LightroomDevelop?.refreshChrome === "function") window.AISystem6LightroomDevelop?.refreshChrome?.();
}

// renderLightroomSubject and isDerivedQuickDraftTitle: windows/lightroom/window.ts.

function closeLightroomWindow() {
  if (typeof window.AISystem6WindowManager?.closeWindow === "function") window.AISystem6WindowManager.closeWindow("lightroom");
  else AISystem6WindowManager.getWindow("lightroom")?.classList.add("is-hidden");
}

function quickDraftScope() {
  return [refs.form, refs.lightroom].filter((root): root is HTMLElement => Boolean(root));
}

function quickDraftQuery<T extends Element = HTMLElement>(selector: string = ""): T | null {
  for (const root of quickDraftScope()) {
    const found = root.querySelector<T>(selector);
    if (found) return found;
  }
  return null;
}

function quickDraftQueryAll<T extends Element = HTMLElement>(selector: string = ""): T[] {
  const out: T[] = [];
  for (const root of quickDraftScope()) out.push(...root.querySelectorAll<T>(selector));
  return out;
}

function quickDraftPhase(record: QuickDraftRawRecord | null | undefined = activeProjectQuickDraft({ create: false })?.record): "editor" | "intake" {
  const workspace = normalizeQuickDraftRecord(record ?? undefined).workspace;
  const darkroom = darkroomOf(record);
  const drafted = Boolean(
    String(refs.draft?.value || workspace.body || "").trim()
    || darkroom.negativeUpdatedAt
    || darkroom.composite
    || quickDraftLastComposite
    || darkroom.versions?.length
  );
  return drafted ? "editor" : "intake";
}

function applyQuickDraftPaperSurface() {
  const next = quickDraftPhase();
  refs.form?.classList.toggle("is-empty-draft", next === "intake");
  AISystem6WindowManager.getWindow("quickDraft")?.classList.toggle("is-quick-draft-empty", next === "intake");
  if (refs.intakeWell) refs.intakeWell.hidden = next !== "intake";
  if (refs.bodySurface) refs.bodySurface.hidden = next !== "editor";
  // The darkroom's adjustments are shown even when there is nothing to adjust.
  // They used to vanish with an empty body, which made the panel a thing that
  // appears and disappears under the writer; now it stays where it is, greyed
  // and inert, until there is text to develop. (The writer's first screen in
  // Quick Draft is unaffected: the panel lives in the darkroom's own window.)
  const inspector = document.getElementById("quick-draft-adjustments-drawer");
  if (inspector) {
    const idle = !String(lightroomBodyText() || "").trim();
    inspector.hidden = false;
    inspector.classList.toggle("is-idle", idle);
    inspector.inert = idle;
    if (idle) inspector.setAttribute("aria-disabled", "true");
    else inspector.removeAttribute("aria-disabled");
  }
  const drawerSwitch = quickDraftQuery(".draft-desk-drawer-switch");
  if (drawerSwitch) drawerSwitch.hidden = next !== "editor";
  if (next === "intake") closeQuickDraftDrawer({ restoreFocus: false });
  const record = activeProjectQuickDraft({ create: false })?.record;
  const hasBody = Boolean(String(refs.draft?.value || record?.workspace?.body || "").trim());
  syncQuickDraftControlAvailability(hasBody);
  syncQuickDraftPrimaryAction(record, hasBody);
  return next;
}

function syncQuickDraftPaperFromState() {
  applyQuickDraftPaperSurface();
}

// Secondary controls are disabled, never removed: the position of a key is
// part of the layout, and a disabled key can say why it is off in Balloon Help.
function syncQuickDraftControlAvailability(hasBody: boolean): void {
  // 文字亮室 reads an existing draft, so the route into it is off until there
  // is one — disabled, never removed, so its place in the row stays put.
  document.querySelectorAll('.draft-desk-actions [data-action="open-lightroom"]').forEach((element) => {
    const button = (element as HTMLButtonElement);
    button.disabled = !hasBody;
    if (!button.dataset.balloonHelpDisabled) button.dataset.balloonHelpDisabled = "quick_draft_needs_body";
  });
  // All three views are first-class in 文字亮室, never an advanced reveal:
  // always on the tab strip, disabled until there is a body to read.
  document.querySelectorAll('[data-quick-draft-display="grain"], [data-quick-draft-display="read"], [data-quick-draft-display="listen"]').forEach((element) => {
    const button = (element as HTMLButtonElement);
    button.disabled = !hasBody;
    if (!button.dataset.balloonHelpDisabled) button.dataset.balloonHelpDisabled = "quick_draft_needs_body";
  });
  document.querySelectorAll('[data-quick-draft-drawer="inspector"]').forEach((element) => {
    const button = (element as HTMLButtonElement);
    button.hidden = !hasBody;
    button.disabled = !hasBody;
    if (!button.dataset.balloonHelpDisabled) button.dataset.balloonHelpDisabled = "quick_draft_needs_body";
  });
  if (refs.tools) {
    refs.tools.classList.remove("is-disabled");
    refs.tools.querySelector("summary")?.setAttribute("aria-disabled", "false");
  }
  [refs.deliverMenu].forEach((menu) => {
    if (!menu) return;
    menu.classList.toggle("is-disabled", !hasBody);
    const summary = menu.querySelector("summary");
    if (summary) {
      summary.setAttribute("aria-disabled", hasBody ? "false" : "true");
      summary.dataset.balloonHelpDisabled = "quick_draft_needs_body";
    }
    if (!hasBody) menu.open = false;
  });
  if (!hasBody && refs.form?.classList.contains("is-inspector-open")) {
    closeQuickDraftDrawer({ restoreFocus: false });
  }
  const displayGroup = quickDraftQuery('.draft-desk-display-switch[role="tablist"]');
  if (displayGroup && typeof syncRovingTabStops === "function") syncRovingTabStops(displayGroup);
}

function syncQuickDraftPrimaryAction(record: QuickDraftRawRecord | null | undefined = activeProjectQuickDraft({ create: false })?.record, hasBody: boolean = false): string {
  if (!refs.saveButton) return "draft";
  const action = hasBody ? "continue" : "draft";
  const key = hasBody ? "quick_draft_continue_writing" : "quick_draft_start_writing";
  refs.saveButton.dataset.quickDraftPrimaryAction = action;
  refs.saveButton.dataset.i18n = key;
  // Through the idle-label helper: a render can land while the button is
  // busy, and a bare textContent write prints under the busy overlay.
  if (typeof setControlIdleLabel === "function") setControlIdleLabel(refs.saveButton, tr(key));
  else refs.saveButton.textContent = tr(key);
  return action;
}

// The details bar reports and never sets: what is protected, and what the
// adjustment stack still owes the body.
function updateQuickDraftShellState(record: QuickDraftRawRecord | null | undefined = activeProjectQuickDraft({ create: false })?.record): void {
  const normalized = normalizeQuickDraftRecord(record ?? undefined);
  if (refs.protectState) {
    // The stored ranges are what normalizeAdjustmentLayerMask wrote.
    const lines = ((darkroomOf(record).settings?.protected as AdjustmentMaskRange[] | undefined) || [])
      .reduce((total: number, range) => total + Math.max(0, (range.end - range.start) + 1), 0);
    refs.protectState.textContent = lines ? tr("quick_draft_protect_state", lines) : "";
  }
  if (refs.stackState) {
    const enabled = typeof enabledAdjustmentLayers === "function"
      ? enabledAdjustmentLayers(normalized).length
      : darkroomLayersOf(record).filter((layer) => layer.enabled).length;
    refs.stackState.textContent = enabled ? tr("quick_draft_stack_state", enabled) : "";
  }
}

function syncQuickDraftEli5Ui(source: unknown = null): void {
  const rawSource = source && typeof source === "object" && !Array.isArray(source) ? (source as QuickDraftRawRecord) : null;
  const record = rawSource || normalizeQuickDraftRecord(activeProjectQuickDraft({ create: false })?.record);
  const hasBody = Boolean(String(record.workspace?.body || "").trim());
  const lens = window.AISystem6ExplanationLens?.normalizeExplanationLens?.(
    record.workspace?.intake?.setup?.explanationLens
  ) || window.AISystem6ExplanationLens?.blankExplanationLens?.() || {
    enabled: false,
    baselineKnowledge: "secondary-school",
  };
  const listening = typeof currentQuickDraftDisplayMode === "function" && currentQuickDraftDisplayMode() === "listen";
  if (refs.eli5Bar) refs.eli5Bar.hidden = !hasBody || !listening;
  if (refs.eli5Enabled) refs.eli5Enabled.checked = lens.enabled === true;
  if (refs.eli5Baseline) refs.eli5Baseline.value = String(lens.baselineKnowledge || "secondary-school");
  if (refs.eli5BaselineWrap) refs.eli5BaselineWrap.hidden = lens.enabled !== true;
  if (refs.eli5Actions) refs.eli5Actions.hidden = lens.enabled !== true;
  if (refs.eli5Candidate) refs.eli5Candidate.hidden = true;
}

async function updateQuickDraftEli5Lens(nextLens: Partial<ExplanationLens> = {}): Promise<boolean> {
  const slot = activeProjectQuickDraft({ create: false });
  if (!slot) return false;
  const previous = normalizeQuickDraftRecord(slot.record);
  const current = previous.workspace.intake.setup.explanationLens || {};
  const lens = window.AISystem6ExplanationLens?.normalizeExplanationLens?.({
    ...current,
    ...nextLens,
  }) || { ...current, ...nextLens };
  const committed = await commitQuickDraft({
    workspace: { intake: { setup: { explanationLens: lens } } },
  }, { captureForm: false });
  if (!committed.ok) {
    renderQuickDraft(previous);
    setQuickDraftStatus(tr("quick_draft_save_failed"));
    return false;
  }
  syncQuickDraftEli5Ui(committed.record);
  return true;
}

function setBusy(isBusy: unknown): void {
  refs.form?.classList.toggle("is-busy", !!isBusy);
  refs.form?.setAttribute("aria-busy", String(!!isBusy));
  refs.intakeWell?.classList.toggle("is-working", !!isBusy);
  refs.bodySurface?.classList.toggle("is-working", !!isBusy);
  const controls = new Set([
    refs.saveProjectDocButton,
    refs.sendTeachTextButton,
    refs.sendReviewButton,
    refs.switchMultiFinderButton,
    refs.useMountedButton,
    refs.collectVentButton,
    refs.importChatButton,
    refs.adoptImpressionButton,
    refs.confirmHandsOnButton,
    refs.startWritingButton,
    refs.restoreDumpButton,
    refs.saveButton,
    ...(quickDraftQueryAll<HTMLButtonElement>([
      "[data-quick-draft-adjustment-apply]",
      "[data-quick-draft-adjustment-develop]",
      "[data-quick-draft-chat-action]",
      "[data-quick-draft-eli5-rewrite]",
      "[data-quick-draft-eli5-review]",
      "[data-quick-draft-eli5-apply]",
      "[data-quick-draft-eli5-cancel]",
      // The listen transport is deliberately absent: pausing the audio must
      // stay available while a model call runs.
      "[data-quick-draft-finding-jump]",
      "[data-quick-draft-finding-fix]",
      "[data-quick-draft-finding-keep]",
      "[data-quick-draft-finding-praise]",
      "[data-quick-draft-spoken-adopt]",
      "[data-quick-draft-fix-adopt]",
      "[data-quick-draft-fix-edit]",
      "[data-quick-draft-fix-keep]",
      '[data-action="quick-draft-import-chat"]',
      '[data-action="quick-draft-walk-return"]',
      "[data-quick-draft-delivery]",
    ].join(", ")) || []),
  ]);
  controls.forEach((button) => {
    if (!button) return;
    if (typeof setControlLoading === "function") {
      setControlLoading(button, !!isBusy, tr("quick_draft_working"));
      return;
    }
    if (isBusy) {
      button.dataset.quickDraftWasDisabled = String(button.disabled);
      button.disabled = true;
    } else {
      button.disabled = button.dataset.quickDraftWasDisabled === "true";
      delete button.dataset.quickDraftWasDisabled;
    }
  });
  if (!isBusy) {
    const bodyReady = Boolean(String(refs.draft?.value || "").trim());
    syncQuickDraftControlAvailability(bodyReady);
    syncQuickDraftAiAvailability();
  }
}

function setQuickDraftDrawer(drawer: string = "", { restoreFocus = false }: { restoreFocus?: boolean } = {}): string {
  if (!refs.form) return "";
  const next = drawer === "inspector" || drawer === "shelf" ? drawer : "";
  const trigger: QuickDraftDrawerTrigger | null = next
    ? quickDraftQuery<HTMLButtonElement>(`[data-quick-draft-drawer="${next}"]`)
    : quickDraftDrawerTrigger;
  const focused = document.activeElement;
  if (next) quickDraftDrawerTrigger = trigger || (focused && typeof focused === "object" && "focus" in focused ? focused as HTMLElement : null);
  refs.form.classList.toggle("is-shelf-open", next === "shelf");
  refs.form.classList.toggle("is-inspector-open", next === "inspector");
  syncQuickDraftDrawerButtons();
  syncQuickDraftLayerDetailPlacement();
  if (next) {
    const panel = document.getElementById(
      next === "shelf" ? "quick-draft-materials-drawer" : "quick-draft-adjustments-drawer"
    );
    const closeButton = panel?.querySelector<HTMLElement>("[data-quick-draft-drawer-close]") || null;
    if (closeButton?.offsetParent) {
      requestAnimationFrame(() => closeButton.focus({ preventScroll: true }));
    }
  }
  if (!next) {
    quickDraftDrawerTrigger = null;
    if (restoreFocus && trigger?.isConnected && !trigger.disabled) {
      requestAnimationFrame(() => trigger.focus({ preventScroll: true }));
    }
  }
  return next;
}

function closeQuickDraftDrawer(options: { restoreFocus?: boolean } = {}): string {
  document.querySelector(".lightroom-layout")?.classList.remove("is-stack-open");
  return setQuickDraftDrawer("", options);
}

// On a phone 文字亮室's stack is a drawer of its own. The drawer state used to
// be a class on Quick Draft's form, which is not an ancestor of the darkroom's
// inspector since the split -- so on a phone the stack could never be shown,
// from the footer or from the View menu.
function lightroomUsesStackDrawer() {
  const close = document.querySelector('.lightroom-layout [data-quick-draft-drawer-close="inspector"]');
  // The close key sits inside the closed drawer, so ask for its own display
  // (the narrow layout shows it), never whether it is visible right now.
  return Boolean(close
    && getComputedStyle(close).display !== "none"
    && document.querySelector('[data-window="lightroom"]:not(.is-hidden)'));
}

function toggleLightroomStack(force?: boolean): boolean {
  const layout = document.querySelector(".lightroom-layout");
  if (!layout) return false;
  const open = layout.classList.toggle("is-stack-open", typeof force === "boolean" ? force : undefined);
  if (typeof updateMenuState === "function") updateMenuState();
  return open;
}

function quickDraftUsesDrawerLayout() {
  const compactOnlyControl = quickDraftQuery(".draft-desk-drawer-close");
  return Boolean(compactOnlyControl && getComputedStyle(compactOnlyControl).display !== "none");
}

// Whether "panel" has anything to show. The materials shelf answers about
// the live draft alone — there is nothing to shelve before a draft exists.
// The inspector also answers for a document 文字亮室 is developing that is
// not the live draft: that subject's own text decides, not the live paper's
// empty state (is-empty-draft tracks the live form only, and never learns
// about a subject). lightroomCommandAvailable's isAvailable check and the
// toggle below both read this SAME function, so "Show Adjustments" cannot
// light up on one condition and refuse on another again.
function quickDraftPanelActionable(panel: string = "shelf"): boolean {
  // The darkroom's stack can always be shown or hidden: an empty darkroom shows
  // it greyed, so there is nothing to wait for.
  if (panel === "inspector") return Boolean(document.querySelector(".lightroom-layout"));
  if (!refs.form) return false;
  return !refs.form.classList.contains("is-empty-draft");
}

function quickDraftPanelVisible(panel: string = "shelf"): boolean {
  const target = panel === "inspector" ? "inspector" : "shelf";
  if (!quickDraftPanelActionable(target)) return false;
  if (target === "inspector") {
    // The stack lives in the darkroom's window, so its state is the darkroom's
    // layout class -- never Quick Draft's form, which the stack is not inside.
    const layout = document.querySelector(".lightroom-layout");
    if (!layout) return false;
    return lightroomUsesStackDrawer()
      ? layout.classList.contains("is-stack-open")
      : !layout.classList.contains("is-inspector-hidden");
  }
  // The shelf is actionable only with a form, so this never returns here.
  if (!refs.form) return false;
  if (quickDraftUsesDrawerLayout()) {
    return refs.form.classList.contains("is-shelf-open");
  }
  return !refs.form.classList.contains("is-shelf-hidden");
}

function toggleQuickDraftPanel(panel: string = "shelf"): boolean {
  const target = panel === "inspector" ? "inspector" : "shelf";
  if (!quickDraftPanelActionable(target)) return false;
  if (target === "inspector") {
    // Hide Adjustments used to flip a class on Quick Draft's form and leave the
    // stack standing in the other window: a menu row that did nothing. On a
    // phone the stack is a drawer; on a desk it is a column that folds away.
    if (lightroomUsesStackDrawer()) return toggleLightroomStack();
    const layout = document.querySelector(".lightroom-layout");
    const hidden = layout?.classList.toggle("is-inspector-hidden");
    if (typeof updateMenuState === "function") updateMenuState();
    return hidden === false;
  }
  const hiddenClass = "is-shelf-hidden";
  // The shelf is actionable only with a form, so this never returns here.
  if (!refs.form) return false;
  if (quickDraftUsesDrawerLayout()) {
    refs.form.classList.remove(hiddenClass);
    const open = quickDraftPanelVisible(target);
    setQuickDraftDrawer(open ? "" : target, { restoreFocus: open });
  } else {
    closeQuickDraftDrawer({ restoreFocus: false });
    refs.form.classList.toggle(hiddenClass);
  }
  if (typeof updateMenuState === "function") updateMenuState();
  return quickDraftPanelVisible(target);
}

function focusQuickDraftPaper() {
  const target = quickDraftPhase() === "intake"
    ? refs.say
    : !refs.draft?.classList.contains("is-hidden")
      ? refs.draft
      : quickDraftQuery('[data-quick-draft-display][aria-selected="true"]');
  target?.focus({ preventScroll: true });
}

// ---- Render orchestration -------------------------------------------------
function renderQuickDraft(record: QuickDraftRawRecord | undefined = activeProjectQuickDraft({ create: false })?.record || blankQuickDraft()): void {
  collectRefs();
  if (!refs.form) return;
  const hasProject = Boolean(activeProjectQuickDraft({ create: false }));
  if (refs.noProject) refs.noProject.hidden = hasProject;
  if (refs.workspace) refs.workspace.hidden = !hasProject;
  if (refs.footer) refs.footer.hidden = !hasProject;
  if (!hasProject) {
    setSaveState("new");
    setQuickDraftStatus(tr("quick_draft_project_required"), { live: false });
    return;
  }
  const source = normalizeQuickDraftRecord(record);
  if (refs.shareButton) refs.shareButton.hidden = typeof navigator.share !== "function";
  if (refs.titleInput) refs.titleInput.value = source.workspace.title || titleFromBody(source.workspace.body);
  // The alias fields (thesis, pastedSources, ...) ride the record's index
  // signature; String() is the coercion the value setter applies anyway.
  if (refs.thesis) refs.thesis.value = String(source.thesis);
  // The well is setup.thesis (never the body); the well being composed in
  // keeps its text (template §4).
  if (refs.say && !(quickDraftComposing && document.activeElement === refs.say)) refs.say.value = String(source.thesis || "");
  if (refs.sources) refs.sources.value = String(source.pastedSources);
  if (refs.format) refs.format.value = String(source.workspace.body || "").trim()
    ? String(source.targetFormat)
    : BILI_DYNAMIC_FORMAT;
  if (refs.duration) refs.duration.value = String(source.targetDuration);
  if (refs.firstDaySubject) refs.firstDaySubject.value = String(source.firstDaySubject || source.workspace.title || "");
  if (refs.handsOn) refs.handsOn.value = String(source.handsOnNotes);
  if (refs.officialMaterials) refs.officialMaterials.value = String(source.officialMaterials);
  if (refs.draft) refs.draft.value = source.workspace.body;
  syncQuickDraftTemplateUi();
  syncQuickDraftEli5Ui(source);
  renderIntake(source);
  renderStrategyReport(source);
  renderClassifySummaries(source);
  renderDecisionStatuses(source);
  markdownSlot(refs.support, source.brief.support);
  if (refs.support) refs.support.hidden = !String(source.brief.support || "").trim();
  markdownSlot(refs.counter, source.brief.counter);
  markdownSlot(refs.uncertainty, source.brief.uncertainty);
  markdownSlot(refs.risks, source.risks);
  renderSourceMap(source, sourceRecordsFromForm());
  closeQuickDraftMenus();
  if (refs.aiCards) {
    refs.aiCards.open = false;
    refs.aiCards.hidden = !hasOrganizedCards(source);
  }
  setPostDraftChipsVisible(source.stage === "draft");
  updateSourceCount();
  updateDraftStats();
  const hasBody = Boolean(String(refs.draft?.value || source.workspace.body || "").trim());
  setSaveState(hasBody ? source.workspace.savedStatus : "new");
  // The save state has its own field in the details bar, so the status line
  // reports the last command instead of repeating it.
  const modelName = quickDraftConnectedModelName();
  setQuickDraftStatus(!hasBody && modelName
    ? tr("quick_draft_model_status", modelName)
    : tr("quick_draft_ready"), { live: false });
  refreshQuickDraftSelectControls();
  renderAdjustmentLayers(source);
  renderProtectedRangeControls(source);
  renderQuickDraftVersions(source);
  if (typeof window.AISystem6LightroomDevelop?.refreshChrome === "function") window.AISystem6LightroomDevelop?.refreshChrome?.();
  syncQuickDraftPaperFromState();
  updateQuickDraftShellState(source);
  syncQuickDraftControlAvailability(hasBody);
  syncQuickDraftPrimaryAction(source, hasBody);
  syncQuickDraftAiAvailability();
  // A model pass rewrites the body under an open preview; the grain view is
  // the one that must not go stale, since it reports on that very rewrite.
  //
  // Ask the PAPER whether it is showing, not the editor. The two used to share
  // a window, so reading the draft's own container answered for both; once the
  // views moved into 文字亮室 that container never carried the class again and
  // this repaint stopped happening. What it cost: coming back to the darkroom
  // with a view already chosen showed the sentences from the previous visit --
  // the writer edited a line, went to look at it, and looked at the line before
  // it.
  if (quickDraftPreviewIsOpen()) {
    renderQuickDraftPreviewPane();
  }
}

// A command runs from one of the two popovers; both close once it starts, so
// the writer sees the result and not the menu.
function closeQuickDraftMenus() {
  if (refs.addMaterialMenu) refs.addMaterialMenu.open = false;
  if (refs.tools) refs.tools.open = false;
  if (refs.deliverMenu) refs.deliverMenu.open = false;
}

function isAdjustmentLayerControl(target: EventTarget | null): boolean {
  const node = target && typeof target === "object" && "closest" in target ? target as Element : null;
  return Boolean(
    node?.closest?.("[data-quick-draft-adjustment-enabled]")
    || node?.closest?.("[data-quick-draft-adjustment-strength]")
    || node?.closest?.("[data-quick-draft-active-layer-mask]")
    || node?.closest?.("[data-quick-draft-protected-ranges]")
  );
}

// ---------------------------------------------------------------------------
// 一个钟点: the dial and the hold-to-say key.
//
// The dial replaces the length menu and the details bar's "~36 sec" with one
// object: the ring is the target length, the fill is how long this draft takes
// to say aloud, and anything past the target is drawn outside the ring. The
// <select> stays in the DOM as the model -- every existing reader and the
// record keep using it -- and a click on the dial steps it to the next length.
//
// 按住说 is dictation without a detour through the Dictation Pad: hold the key,
// speak, let go, and the words land where the writer is -- the say field on an
// empty sheet, the caret in the body once there is one. What was said is the
// writer's own language, so it is inserted exactly as recognised.
// ---------------------------------------------------------------------------
const QUICK_DRAFT_DIAL_SVG_NS = "http://www.w3.org/2000/svg";

function quickDraftDialSpokenSeconds(text: unknown = ""): number {
  const body = String(text || "");
  if (!body.trim()) return 0;
  if (typeof estimateVoiceoverSeconds === "function") return estimateVoiceoverSeconds(body);
  if (typeof estimateBilibiliVoiceoverSeconds === "function") return estimateBilibiliVoiceoverSeconds(body);
  return Math.ceil(draftUnitCount(body) / (currentLanguage === "zh" ? 4 : 2.5));
}

// "7m" is minutes of speech; "280w" is words, said at the same pace the
// seconds above assume (240 CJK characters or 150 Latin words a minute).
function quickDraftDialTargetSeconds(value: unknown = ""): number {
  const match = String(value || "").match(/^(\d+)([mw])$/);
  if (!match) return 0;
  const amount = Number(match[1]) || 0;
  if (match[2] === "m") return amount * 60;
  return Math.ceil((amount / (currentLanguage === "zh" ? 240 : 150)) * 60);
}

function quickDraftDialClock(seconds: unknown = 0): string {
  const whole = Math.max(0, Math.round(Number(seconds) || 0));
  return `${Math.floor(whole / 60)}:${String(whole % 60).padStart(2, "0")}`;
}

function installQuickDraftDial() {
  const select = refs.duration || ($("quick-draft-duration") as HTMLSelectElement | null);
  const wrap = select?.closest(".select-wrap");
  if (!select || !wrap || wrap.parentElement?.querySelector("[data-quick-draft-dial]")) return;
  const button = document.createElement("button");
  button.type = "button";
  button.className = "draft-desk-dial";
  button.dataset.quickDraftDial = "";
  button.dataset.i18nAriaLabel = "quick_draft_dial_label";
  button.setAttribute("aria-label", tr("quick_draft_dial_label"));
  const svg = document.createElementNS(QUICK_DRAFT_DIAL_SVG_NS, "svg");
  svg.setAttribute("viewBox", "0 0 36 36");
  svg.setAttribute("aria-hidden", "true");
  svg.classList.add("draft-desk-dial-face");
  const ring = (className: string, r: number) => {
    const circle = document.createElementNS(QUICK_DRAFT_DIAL_SVG_NS, "circle");
    circle.setAttribute("cx", "18");
    circle.setAttribute("cy", "18");
    circle.setAttribute("r", String(r));
    circle.setAttribute("class", className);
    circle.setAttribute("pathLength", "100");
    svg.append(circle);
    return circle;
  };
  ring("draft-desk-dial-track", 14);
  ring("draft-desk-dial-fill", 14);
  ring("draft-desk-dial-over", 17);
  for (let index = 0; index < 12; index += 1) {
    const angle = (index / 12) * Math.PI * 2 - Math.PI / 2;
    const tick = document.createElementNS(QUICK_DRAFT_DIAL_SVG_NS, "line");
    const inner = index % 3 === 0 ? 7.5 : 9;
    tick.setAttribute("x1", String(18 + inner * Math.cos(angle)));
    tick.setAttribute("y1", String(18 + inner * Math.sin(angle)));
    tick.setAttribute("x2", String(18 + 10.5 * Math.cos(angle)));
    tick.setAttribute("y2", String(18 + 10.5 * Math.sin(angle)));
    tick.setAttribute("class", "draft-desk-dial-tick");
    svg.append(tick);
  }
  const readout = document.createElement("span");
  readout.className = "draft-desk-dial-readout";
  readout.innerHTML = '<b data-quick-draft-dial-now>0:00</b><small data-quick-draft-dial-target></small>';
  button.append(svg, readout);
  button.addEventListener("click", () => {
    const options = Array.from(select.options).filter((option) => !option.disabled && !option.hidden);
    if (options.length < 2) return;
    const index = options.findIndex((option) => option.value === select.value);
    select.value = String(options[(index + 1) % options.length]?.value);
    select.dispatchEvent(new Event("change", { bubbles: true }));
    renderQuickDraftDial();
  });
  wrap.classList.add("draft-desk-dial-model");
  wrap.before(button);
}

function renderQuickDraftDial() {
  const dial = (document.querySelector("[data-quick-draft-dial]") as HTMLElement | null);
  const select = refs.duration || ($("quick-draft-duration") as HTMLSelectElement | null);
  if (!dial || !select) return;
  const hasBody = Boolean(String(refs.draft?.value || "").trim());
  const sayField = (document.getElementById("quick-draft-say") as HTMLTextAreaElement | null);
  // hasBody already says the draft field is there.
  const text = hasBody && refs.draft ? refs.draft.value : (refs.say?.value || sayField?.value || "");
  const seconds = quickDraftDialSpokenSeconds(text);
  const target = quickDraftDialTargetSeconds(select.value);
  const ratio = target ? seconds / target : 0;
  dial.style.setProperty("--dial-fill", String(Math.min(ratio, 1) * 100));
  dial.style.setProperty("--dial-over", String(Math.min(Math.max(ratio - 1, 0), 1) * 100));
  dial.classList.toggle("is-over", ratio > 1);
  const now = dial.querySelector("[data-quick-draft-dial-now]");
  const goal = dial.querySelector("[data-quick-draft-dial-target]");
  if (now) now.textContent = quickDraftDialClock(seconds);
  const optionLabel = select.selectedOptions?.[0]?.textContent?.trim() || "";
  if (goal) goal.textContent = target ? `/ ${quickDraftDialClock(target)}` : optionLabel;
  dial.title = optionLabel;
}

let quickDraftSayRecognition: DraftDeskSpeechRecognition | null = null;
let quickDraftSayHeard = "";

function quickDraftSayTarget() {
  const draft = refs.draft || ($("quick-draft-draft") as HTMLTextAreaElement | null);
  const say = ($("quick-draft-say") as HTMLTextAreaElement | null);
  const bodySurface = draft?.closest("[data-quick-draft-body-surface]");
  return draft && bodySurface && !bodySurface.hidden ? draft : say;
}

function insertQuickDraftSpokenText(target: HTMLTextAreaElement | null, text: string = ""): boolean {
  const words = String(text || "").trim();
  if (!target || !words || target.readOnly || target.disabled) return false;
  const value = String(target.value || "");
  const start = target.selectionStart ?? value.length;
  const end = target.selectionEnd ?? start;
  const before = value.slice(0, start);
  const joiner = before && !/\s$/.test(before) && !/[㐀-鿿。，！？；：]$/.test(before) ? " " : "";
  target.value = `${before}${joiner}${words}${value.slice(end)}`;
  const caret = before.length + joiner.length + words.length;
  target.setSelectionRange?.(caret, caret);
  target.dispatchEvent(new Event("input", { bubbles: true }));
  return true;
}

function setQuickDraftSayLive(live: boolean = false): void {
  (document.querySelectorAll("[data-quick-draft-say]") as NodeListOf<HTMLElement>).forEach((button) => {
    button.dataset.live = live ? "true" : "";
    button.setAttribute("aria-pressed", live ? "true" : "false");
  });
}

function startQuickDraftSay() {
  const Recognition = window.SpeechRecognition || window.webkitSpeechRecognition;
  if (!Recognition || quickDraftSayRecognition) return;
  const recognition = new Recognition();
  recognition.lang = currentLanguage === "zh" ? "zh-CN" : "en-US";
  recognition.continuous = true;
  recognition.interimResults = true;
  quickDraftSayHeard = "";
  recognition.onresult = (event: DeskSpeechRecognitionResultEvent) => {
    let heard = "";
    let interim = "";
    // The Web Speech API's own result list (the DOM lib has the shape, not the constructor).
    const results = event.results as SpeechRecognitionResultList;
    for (let index = 0; index < results.length; index += 1) {
      const result = results.item(index);
      if (result.isFinal) heard += result.item(0).transcript;
      else interim += result.item(0).transcript;
    }
    quickDraftSayHeard = heard;
    setQuickDraftStatus(tr("quick_draft_say_listening", `${heard}${interim}`.slice(-40)));
  };
  recognition.onerror = (event: DeskSpeechRecognitionErrorEvent) => {
    if (event?.error && event.error !== "aborted" && event.error !== "no-speech") {
      setQuickDraftStatus(tr("quick_draft_say_failed"));
    }
  };
  recognition.onend = () => {
    quickDraftSayRecognition = null;
    setQuickDraftSayLive(false);
    const landed = insertQuickDraftSpokenText(quickDraftSayTarget(), quickDraftSayHeard);
    setQuickDraftStatus(landed ? tr("quick_draft_say_landed") : "");
    quickDraftSayHeard = "";
  };
  quickDraftSayRecognition = recognition;
  setQuickDraftSayLive(true);
  setQuickDraftStatus(tr("quick_draft_say_listening", ""));
  try {
    recognition.start();
  } catch {
    quickDraftSayRecognition = null;
    setQuickDraftSayLive(false);
  }
}

function stopQuickDraftSay() {
  try {
    quickDraftSayRecognition?.stop();
  } catch {}
}

function makeQuickDraftSayButton(className: string): HTMLButtonElement {
  const button = document.createElement("button");
  button.type = "button";
  button.className = className;
  button.dataset.quickDraftSay = "";
  button.dataset.dictation = "off";
  button.setAttribute("aria-pressed", "false");
  const supported = Boolean(window.SpeechRecognition || window.webkitSpeechRecognition);
  const label = document.createElement("span");
  label.dataset.i18n = "quick_draft_say_hold";
  label.textContent = tr("quick_draft_say_hold");
  button.append(label);
  if (!supported) {
    button.disabled = true;
    button.dataset.balloonHelpDisabled = "quick_draft_say_unsupported";
    button.title = tr("quick_draft_say_unsupported");
  }
  button.addEventListener("pointerdown", (event: PointerEvent) => {
    if (button.disabled || event.button > 0) return;
    event.preventDefault();
    button.setPointerCapture?.(event.pointerId);
    startQuickDraftSay();
  });
  ["pointerup", "pointercancel", "lostpointercapture"].forEach((name) => {
    button.addEventListener(name, stopQuickDraftSay);
  });
  button.addEventListener("keydown", (event: KeyboardEvent) => {
    if ((event.key === " " || event.key === "Enter") && !event.repeat) {
      event.preventDefault();
      startQuickDraftSay();
    }
  });
  button.addEventListener("keyup", (event: KeyboardEvent) => {
    if (event.key === " " || event.key === "Enter") stopQuickDraftSay();
  });
  button.addEventListener("contextmenu", (event: MouseEvent) => event.preventDefault());
  return button;
}

function installQuickDraftSayKeys() {
  // Without the form neither key has a place to go.
  const form = refs.form;
  if (!form) return;
  const entrances = form.querySelector(".draft-desk-intake-actions");
  if (entrances && !entrances.querySelector("[data-quick-draft-say]")) {
    entrances.prepend(makeQuickDraftSayButton("btn mini-btn draft-desk-say"));
  }
  const drawerSwitch = form.querySelector(".draft-desk-actions > .draft-desk-drawer-switch");
  if (drawerSwitch && !form.querySelector(".draft-desk-actions > [data-quick-draft-say]")) {
    drawerSwitch.after(makeQuickDraftSayButton("draft-desk-mic"));
  }
}

// ---------------------------------------------------------------------------
// 文字亮室 as a light table: hold a frame to see that version.
// ---------------------------------------------------------------------------
let lightroomPeekFrame: HTMLElement | null = null;

function lightroomPeekText(frame: HTMLElement | null): string {
  const record = activeProjectQuickDraft({ create: false })?.record;
  const darkroom = darkroomOf(record);
  if (frame?.dataset.quickDraftVersionPeekKind === "negative") return String(darkroom.negative || "");
  const version = (darkroom.versions || []).find((entry) => entry.id === frame?.dataset.quickDraftVersionPeek);
  return String(version?.body || "");
}

function startLightroomPeek(frame: HTMLElement | null): void {
  if (!frame || !refs.preview) return;
  const text = lightroomPeekText(frame);
  if (!text.trim()) return;
  lightroomPeekFrame = frame;
  frame.classList.add("is-peeking");
  quickDraftPreviewHost()?.classList.add("is-peeking");
  quickDraftMarkdownPreview(text);
}

function endLightroomPeek() {
  if (!lightroomPeekFrame) return;
  lightroomPeekFrame.classList.remove("is-peeking");
  lightroomPeekFrame = null;
  quickDraftPreviewHost()?.classList.remove("is-peeking");
  if (typeof renderQuickDraftPreviewPane === "function") renderQuickDraftPreviewPane();
}

function bindLightroomPeek() {
  const list = refs.versionsList;
  if (!list || list.dataset.peekBound) return;
  list.dataset.peekBound = "true";
  list.addEventListener("pointerdown", (event: PointerEvent) => {
    const frame = event.target instanceof Element ? event.target.closest<HTMLElement>("[data-quick-draft-version-peek]") : null;
    if (!frame || event.button > 0) return;
    event.preventDefault();
    frame.setPointerCapture?.(event.pointerId);
    startLightroomPeek(frame);
  });
  ["pointerup", "pointercancel", "lostpointercapture"].forEach((name) => {
    list.addEventListener(name, endLightroomPeek);
  });
  list.addEventListener("keydown", (event: KeyboardEvent) => {
    const frame = event.target instanceof Element ? event.target.closest<HTMLElement>("[data-quick-draft-version-peek]") : null;
    if (frame && (event.key === " " || event.key === "Enter") && !event.repeat) {
      event.preventDefault();
      startLightroomPeek(frame);
    }
  });
  list.addEventListener("keyup", (event: KeyboardEvent) => {
    if (event.key === " " || event.key === "Enter") endLightroomPeek();
  });
  list.addEventListener("focusout", endLightroomPeek);
  list.addEventListener("contextmenu", (event: MouseEvent) => {
    if (event.target instanceof Element && event.target.closest("[data-quick-draft-version-peek]")) event.preventDefault();
  });
}

function bind() {
  if (bound) return;
  collectRefs();
  if (!refs.form) return;
  bound = true;
  installQuickDraftDial();
  installQuickDraftSayKeys();
  bindLightroomPeek();
  attachQuickDraftMarkdownEditor();
  observeQuickDraftLayerLayout();
  refs.form.addEventListener("compositionstart", () => { quickDraftComposing = true; });
  refs.form.addEventListener("compositionend", () => { quickDraftComposing = false; });

  const form = refs.form;
  ["input", "change"].forEach((eventName) => {
    form.addEventListener(eventName, (event: Event) => {
      if (eventName === "change" && isAdjustmentLayerControl(event.target)) return;
      syncQuickDraftTemplateUi();
      updateDraftStats();
      updateSourceCount();
      const titleInput = refs.titleInput;
      const titlePatch = titleInput && event.target === titleInput
        ? { workspace: { title: String(titleInput.value || "").trim(), titleMode: titleInput.value.trim() ? "manual" : "auto" } }
        : {};
      const record = saveQuickDraft(titlePatch);
      renderDecisionStatuses(record);
      if (event.target === refs.sources) renderSourceMap(record, sourceRecordsFromForm());
      const bodyReady = Boolean(String(refs.draft?.value || "").trim());
      syncQuickDraftPrimaryAction(record, bodyReady);
      syncQuickDraftAiAvailability();
      if (typeof updateMenuState === "function") updateMenuState();
    });
  });
  // The stack, the strength stops, the scope and the locks are controls of the
  // darkroom's own window, which is not inside this form. They were bound to the
  // form alone, so a layer switched in the darkroom changed a checkbox and
  // nothing else; both roots take the one handler now.
  const onQuickDraftChange = async (event: Event) => {
    const target = event.target && typeof event.target === "object" && "closest" in event.target ? event.target as Element : null;
    const enabledToggle = target?.closest<HTMLInputElement>("[data-quick-draft-adjustment-enabled]");
    if (enabledToggle) {
      // The selector guarantees the attribute, so String() is its value.
      const kind = String(enabledToggle.dataset.quickDraftAdjustmentEnabled);
      const enabled = enabledToggle.checked;
      quickDraftActiveLayerKind = kind;
      await updateAdjustmentLayer(kind, { enabled });
      const bodyReady = Boolean(String(refs.draft?.value || "").trim());
      syncQuickDraftPrimaryAction(activeProjectQuickDraft({ create: false })?.record, bodyReady);
      return;
    }
    const strengthSelect = target?.closest<HTMLSelectElement>("[data-quick-draft-adjustment-strength]");
    if (strengthSelect) {
      const kind = String(strengthSelect.dataset.quickDraftAdjustmentStrength);
      const strength = Number(strengthSelect.value) || ADJUSTMENT_DEFAULT_STRENGTH;
      quickDraftActiveLayerKind = kind;
      await updateAdjustmentLayer(kind, { strength });
      return;
    }
    const maskInput = target?.closest<HTMLInputElement | HTMLTextAreaElement>("[data-quick-draft-active-layer-mask]");
    if (maskInput) {
      await updateAdjustmentLayer(quickDraftActiveLayerKind, { mask: maskInput.value });
      return;
    }
    const protectedInput = target?.closest<HTMLInputElement | HTMLTextAreaElement>("[data-quick-draft-protected-ranges]");
    if (protectedInput) {
      const next = normalizeAdjustmentLayerMask(protectedInput.value);
      const previousRecord = activeProjectQuickDraft({ create: false })?.record;
      const stepBefore = lightroomStepBefore();
      const committed = await commitQuickDraft({ workspace: { protectedRanges: next } });
      if (!committed.ok) {
        renderQuickDraft(previousRecord);
        setQuickDraftStatus(tr("quick_draft_save_failed"));
        return;
      }
      lightroomNoteStep("edit_step_protect", stepBefore);
      const record = committed.record;
      renderProtectedRangeControls(record);
      updateQuickDraftShellState(record);
      refreshQuickDraftPreviewIfOpen();
      setQuickDraftStatus(tr("quick_draft_protect_saved"));
    }
  };
  [refs.form, AISystem6WindowManager.getWindow("lightroom")].forEach((root) => root?.addEventListener("change", onQuickDraftChange));
  refs.format?.addEventListener("change", () => {
    syncQuickDraftTemplateUi();
    refreshQuickDraftSelectControls();
  });
  refs.duration?.closest(".select-wrap")?.addEventListener("pointerdown", () => {
    syncQuickDraftTemplateUi();
    refreshQuickDraftSelectControls();
  }, true);
  refs.eli5Enabled?.addEventListener("change", () => {
    void updateQuickDraftEli5Lens({ enabled: refs.eli5Enabled?.checked === true });
  });
  refs.eli5Baseline?.addEventListener("change", () => {
    void updateQuickDraftEli5Lens({ baselineKnowledge: refs.eli5Baseline?.value });
  });
  quickDraftQuery("[data-quick-draft-eli5-rewrite]")?.addEventListener("click", async () => {
    closeQuickDraftMenus();
    await window.AISystem6QuickDraftAI?.requestEli5Rewrite?.();
  });
  quickDraftQuery("[data-quick-draft-eli5-review]")?.addEventListener("click", async () => {
    closeQuickDraftMenus();
    await window.AISystem6QuickDraftAI?.requestEli5Review?.();
  });
  quickDraftQuery("[data-quick-draft-eli5-apply]")?.addEventListener("click", async () => {
    await window.AISystem6QuickDraftAI?.applyQuickDraftEli5Rewrite?.();
  });
  quickDraftQuery("[data-quick-draft-eli5-cancel]")?.addEventListener("click", async () => {
    await window.AISystem6QuickDraftAI?.cancelQuickDraftEli5Rewrite?.();
  });
  const syncQuickDraftSelectionState = () => {
    const el = refs.draft;
    const selected = Boolean(
      el
      && !el.classList.contains("is-hidden")
      && el.selectionStart !== null
      && el.selectionEnd !== null
      && el.selectionStart !== el.selectionEnd
    );
    el?.closest(".teachtext-editor-container")?.classList.toggle("is-selected", selected);
  };
  ["select", "mouseup", "keyup"].forEach((eventName) => {
    refs.draft?.addEventListener(eventName, syncQuickDraftSelectionState);
  });
  refs.draft?.addEventListener("blur", () => {
    refs.draft?.closest(".teachtext-editor-container")?.classList.remove("is-selected");
  });
  document.getElementById("quick-draft-return-sideask")?.addEventListener("click", askClioTalk);
  document.querySelector("[data-quick-draft-create-project]")?.addEventListener("click", async () => {
    await createDefaultProjectForDraftDesk();
    renderQuickDraft();
    requestAnimationFrame(focusQuickDraftPaper);
  });
  document.querySelector("[data-quick-draft-open-projects]")?.addEventListener("click", async () => {
    await window.AISystem6WindowManager.openWindow("projects");
  });
  refs.saveButton?.addEventListener("click", () => {
    const action = refs.saveButton?.dataset.quickDraftPrimaryAction || "draft";
    if (action === "develop") {
      const proof = currentCompositeState(activeProjectQuickDraft({ create: false })?.record);
      if (proof.ready && proof.proof) developAdjustmentLayers();
      else void applyAdjustmentLayers().then((applied) => applied && developAdjustmentLayers());
      return;
    }
    if (action === "deliver") {
      if (refs.deliverMenu) refs.deliverMenu.open = true;
      refs.deliverMenu?.querySelector("summary")?.focus();
      return;
    }
    if (action === "continue") {
      promoteWellTextToBody();
      applyQuickDraftPaperSurface();
      requestAnimationFrame(focusQuickDraftPaper);
      return;
    }
    promoteWellTextToBody();
    applyQuickDraftPaperSurface();
    startWritingNow();
  });
  refs.saveProjectDocButton?.addEventListener("click", async () => { await saveQuickDraftAsProjectDocument(); });
  refs.sendTeachTextButton?.addEventListener("click", async () => { await transferQuickDraftToTeachText(); });
  refs.sendReviewButton?.addEventListener("click", async () => { await sendQuickDraftToReviewDesk(); });
  refs.switchMultiFinderButton?.addEventListener("click", async () => { await switchToMultiFinder(); });
  refs.useMountedButton?.addEventListener("click", async () => {
    closeQuickDraftMenus();
    await useMountedSources();
  });
  refs.collectVentButton?.addEventListener("click", async () => { await collectVentOutline(); });
  refs.importChatButton?.addEventListener("click", async () => { await importChatScreenshots(); });
  refs.adoptImpressionButton?.addEventListener("click", async () => { await adoptFirstImpression(); });
  refs.confirmHandsOnButton?.addEventListener("click", async () => { await confirmHandsOnFromAnnotations(); });
  refs.startWritingButton?.addEventListener("click", async () => { await startWritingNow(); });
  refs.restoreDumpButton?.addEventListener("click", restoreDumpToBody);
  // Body / Grain / Read are three exclusive tabs over one paper region, and
  // the article view is simply "no preview open".
  refs.displayButtons?.forEach((button) => {
    button.addEventListener("click", () => {
      const mode = button.dataset.quickDraftDisplay || "body";
      setQuickDraftDisplayMode(mode);
    });
  });
  document.querySelectorAll("[data-quick-draft-drawer]").forEach((element) => {
    const button = (element as HTMLElement);
    button.addEventListener("click", () => {
      const drawer = button.dataset.quickDraftDrawer === "inspector" ? "inspector" : "shelf";
      const className = drawer === "inspector" ? "is-inspector-open" : "is-shelf-open";
      const open = !refs.form?.classList.contains(className);
      setQuickDraftDrawer(open ? drawer : "", { restoreFocus: !open });
    });
  });
  document.querySelectorAll("[data-quick-draft-drawer-close]").forEach((button) => {
    button.addEventListener("click", () => {
      closeQuickDraftDrawer({ restoreFocus: true });
    });
  });
  // The strip of paper a drawer never covers is the easiest way back.
  document.querySelector(".draft-desk-paper")?.addEventListener("click", (event: Event) => {
    const open = refs.form?.classList.contains("is-shelf-open") || refs.form?.classList.contains("is-inspector-open");
    if (!open) return;
    event.preventDefault();
    closeQuickDraftDrawer({ restoreFocus: false });
    requestAnimationFrame(focusQuickDraftPaper);
  });
  document.querySelector("[data-quick-draft-paste]")?.addEventListener("click", async () => {
    closeQuickDraftMenus();
    refs.sources?.focus();
    if (typeof runEditCommand === "function") await runEditCommand("paste");
  });
  document.querySelector("[data-quick-draft-to-start]")?.addEventListener("click", () => {
    closeQuickDraftDrawer({ restoreFocus: false });
    // No forcing the paper back: which paper is on screen follows the work now,
    // and a draft with a body is past the intake well. This takes the writer to
    // the material, which is where they were going.
    requestAnimationFrame(() => refs.sources?.focus({ preventScroll: true }));
  });
  const commandMenus = [refs.addMaterialMenu, refs.tools, refs.deliverMenu].filter((menu): menu is HTMLDetailsElement => Boolean(menu));
  commandMenus.forEach((menu) => {
    const summary = menu?.querySelector("summary");
    if (!menu || !summary) return;
    menu.querySelectorAll(".draft-desk-command-popover button").forEach((button) => {
      button.setAttribute("role", "menuitem");
    });
    const blockDisabledMenu = (event: Event) => {
      if (summary.getAttribute("aria-disabled") !== "true") return;
      event.preventDefault();
      menu.open = false;
      setQuickDraftStatus(tr("quick_draft_needs_body"));
    };
    summary.addEventListener("click", blockDisabledMenu);
    summary.addEventListener("keydown", (event: KeyboardEvent) => {
      if (event.key === "Enter" || event.key === " ") blockDisabledMenu(event);
    });
    menu.addEventListener("toggle", () => {
      if (summary.getAttribute("aria-disabled") === "true") {
        menu.open = false;
      } else if (menu.open) {
        commandMenus.forEach((other) => {
          if (other !== menu) other.open = false;
        });
        const popover = menu.querySelector(".draft-desk-command-popover");
        if (popover) popover.scrollTop = 0;
      }
      summary.setAttribute("aria-expanded", String(menu.open));
    });
  });
  document.addEventListener("pointerdown", (event: PointerEvent) => {
    const target = (event.target as Element | null);
    if (!target?.closest(".draft-desk-command-menu")) closeQuickDraftMenus();
  });
  // One click handler for both windows: 兴趣｜内容｜并排, 试看 and 冲洗, the
  // layer rows, the grain zoom and the version frames all sit in 文字亮室,
  // outside the form, and a listener on the form alone never saw them.
  const onQuickDraftClick = async (event: Event) => {
    // A click always lands on an element; anything else has nothing to find.
    const target = event.target as Element | null;
    if (!target || typeof target.closest !== "function") return;
    const layerDisclosure = target.closest<HTMLElement>("[data-quick-draft-layer-disclosure]");
    if (layerDisclosure) {
      toggleQuickDraftLayerDisclosure(layerDisclosure.dataset.quickDraftLayerDisclosure || "");
      return;
    }
    const materialRow = target.closest<HTMLElement>("[data-quick-draft-source-id]");
    if (materialRow) {
      selectQuickDraftMaterial(materialRow.dataset.quickDraftSourceId || "");
      return;
    }
    const layerRow = target.closest<HTMLElement>("[data-quick-draft-adjustment-layer]");
    if (layerRow && !target.closest<HTMLElement>("input, select, button")) {
      selectQuickDraftAdjustmentLayer(layerRow.dataset.quickDraftAdjustmentLayer || "");
      return;
    }
    const stanceChip = target.closest<HTMLElement>("[data-quick-draft-stance-index]");
    if (stanceChip) {
      await adoptFirstImpression(Number(stanceChip.dataset.quickDraftStanceIndex));
      return;
    }
    const next = target.closest<HTMLElement>("[data-quick-draft-next]");
    if (next) {
      runNextAction(next.dataset.quickDraftNext);
      return;
    }
    const importChat = target.closest<HTMLElement>('[data-action="quick-draft-import-chat"]');
    if (importChat) {
      closeQuickDraftMenus();
      importChatScreenshots();
      return;
    }
    if (target.closest<HTMLElement>('[data-action="quick-draft-walk-return"]')) {
      // This window handles the click; document-level command dispatch must
      // not open a second input dialog and cancel the first one's promise.
      event.stopPropagation();
      closeQuickDraftMenus();
      returnFromWalk();
      return;
    }
    const delivery = target.closest<HTMLElement>("[data-quick-draft-delivery]");
    if (delivery) {
      closeQuickDraftMenus();
      const action = delivery.dataset.quickDraftDelivery || "";
      if (action === "teachtext") await transferQuickDraftToTeachText();
      if (action === "copy-markdown") await copyQuickDraftMarkdown();
      if (action === "export-markdown") await exportQuickDraftMarkdown();
      if (action === "share-markdown") await shareQuickDraftMarkdown();
      if (action === "export-srt") await window.AISystem6QuickDraftListen?.exportSrt?.();
      if (action === "export-shot-list") await window.AISystem6QuickDraftListen?.exportShotList?.();
      return;
    }
    const grainZoom = target.closest<HTMLElement>("[data-quick-draft-grain-zoom]");
    if (grainZoom) {
      setQuickDraftGrainZoom(grainZoom.dataset.quickDraftGrainZoom || "grain");
      return;
    }
    const layerToggle = target.closest<HTMLElement>("[data-quick-draft-layer-toggle]");
    if (layerToggle) {
      toggleQuickDraftLayerDetail();
      return;
    }
    const protectToggle = target.closest<HTMLElement>("[data-quick-draft-protect-toggle]");
    if (protectToggle) {
      const detail = document.getElementById("quick-draft-protect-detail");
      if (detail) {
        const open = detail.hidden;
        detail.hidden = !open;
        protectToggle.setAttribute("aria-expanded", open ? "true" : "false");
      }
      return;
    }
    const versionButton = target.closest<HTMLElement>("[data-quick-draft-version]");
    if (versionButton) {
      await restoreQuickDraftVersion(
        versionButton.dataset.quickDraftVersion || "",
        versionButton.dataset.quickDraftVersionKind || "version"
      );
      return;
    }
    const move = target.closest<HTMLElement>("[data-quick-draft-active-layer-move]");
    if (move) {
      await moveAdjustmentLayer(quickDraftActiveLayerKind, Number(move.dataset.direction) || -1);
      return;
    }
    const protectSelection = target.closest<HTMLElement>("[data-quick-draft-protect-selection]");
    if (protectSelection) {
      closeQuickDraftMenus();
      await protectSelectionFromTextarea();
      return;
    }
    const scopeButton = target.closest<HTMLElement>("[data-quick-draft-active-layer-scope-selection]");
    if (scopeButton) {
      await scopeSelectionToLayer(quickDraftActiveLayerKind);
      return;
    }
    const trackButton = target.closest<HTMLElement>("[data-quick-draft-track]");
    if (trackButton) {
      closeQuickDraftMenus();
      if (typeof setQuickDraftTrack === "function") {
        await setQuickDraftTrack(trackButton.dataset.quickDraftTrack || "interest");
      }
      return;
    }
    const applyButton = target.closest<HTMLElement>("[data-quick-draft-adjustment-apply]");
    if (applyButton) {
      closeQuickDraftMenus();
      await window.AISystem6LightroomDevelop?.preview?.();
      return;
    }
    const developButton = target.closest<HTMLElement>("[data-quick-draft-adjustment-develop]");
    if (developButton) {
      closeQuickDraftMenus();
      await window.AISystem6LightroomDevelop?.develop?.();
      return;
    }
    const quickDraftAction = target.closest<HTMLElement>("[data-quick-draft-chat-action]");
    if (quickDraftAction) {
      closeQuickDraftMenus();
      await runClioTalkAction(quickDraftAction.dataset.quickDraftChatAction || "", { announceUser: true });
    }
  };
  [refs.form, AISystem6WindowManager.getWindow("lightroom")].forEach((root) => root?.addEventListener("click", onQuickDraftClick));
  document.addEventListener("keydown", (event: KeyboardEvent) => {
    const quickDraftWindow = AISystem6WindowManager.getWindow("quickDraft");
    const quickDraftActive = Boolean(
      quickDraftWindow
      && quickDraftWindow.classList.contains("is-active")
      && !quickDraftWindow.classList.contains("is-hidden")
      && !quickDraftWindow.classList.contains("is-app-hidden")
    );
    if (!quickDraftActive) return;
    const target = (event.target as HTMLElement | null);
    const typing = Boolean(target && (target.tagName === "INPUT" || target.tagName === "TEXTAREA" || target.isContentEditable));
    const drawerOpen = refs.form?.classList.contains("is-shelf-open") || refs.form?.classList.contains("is-inspector-open");
    if (event.key === "Escape" && drawerOpen) {
      event.preventDefault();
      closeQuickDraftDrawer({ restoreFocus: true });
      return;
    }
    if (event.key === "Escape" && quickDraftDisplayMode !== "body") {
      event.preventDefault();
      leaveQuickDraftPreview();
      return;
    }
    if ((event.key === "v" || event.key === "V") && !typing && !event.metaKey && !event.ctrlKey && !event.altKey) {
      event.preventDefault();
      toggleQuickDraftComposite();
    }
  });
}

function captureWorkingSession() {
  const drawer = refs.form?.classList.contains("is-shelf-open")
    ? "shelf"
    : refs.form?.classList.contains("is-inspector-open") ? "inspector" : "";
  return {
    projectId: activeProjectId,
    paperSurface: quickDraftPhase(),
    displayMode: typeof currentQuickDraftDisplayMode === "function" ? currentQuickDraftDisplayMode() : "body",
    toolsOpen: !!refs.tools?.open,
    drawer,
    activeLayerKind: quickDraftActiveLayerKind,
    expandedLayerKind: quickDraftExpandedLayerKind,
    editor: typeof captureTextControlWorkingSession === "function"
      ? captureTextControlWorkingSession(refs.draft)
      : {
        selectionStart: refs.draft?.selectionStart || 0,
        selectionEnd: refs.draft?.selectionEnd || 0,
        selectionDirection: refs.draft?.selectionDirection || "none",
        scrollTop: refs.draft?.scrollTop || 0,
        focused: document.activeElement === refs.draft,
      },
  };
}

/** The text control's view inside a saved Working Session (or the legacy flat fields). */
type QuickDraftEditorSessionState = { scrollTop?: unknown; selectionStart?: unknown; selectionEnd?: unknown; selectionDirection?: unknown; focused?: unknown };
/** A Working Session entry as stored: read back from storage, so every field is narrowed where it is used. */
type QuickDraftWorkingSessionState = QuickDraftEditorSessionState & {
  projectId?: unknown;
  displayMode?: unknown;
  toolsOpen?: unknown;
  drawer?: unknown;
  activeLayerKind?: unknown;
  expandedLayerKind?: unknown;
  editor?: unknown;
};

function restoreWorkingSession(state: QuickDraftWorkingSessionState = {}): boolean {
  if (state.projectId && state.projectId !== activeProjectId) return false;
  const slot = activeProjectQuickDraft();
  if (!slot) return false;
  // Legacy state.workspace is deliberately ignored: Project Hard Disk owns
  // the latest durable draft, while Working Session restores only its view.
  renderQuickDraft(slot.record);
  // state.paperSurface is deliberately ignored: the paper is derived from the
  // work, and restoring a remembered one is exactly how the two used to drift.
  if (typeof state.displayMode === "string" && ["body", "grain", "read"].includes(state.displayMode) && typeof setQuickDraftDisplayMode === "function") {
    setQuickDraftDisplayMode(state.displayMode);
  }
  if (refs.tools) refs.tools.open = !!state.toolsOpen;
  quickDraftActiveLayerKind = String(state.activeLayerKind || quickDraftActiveLayerKind);
  quickDraftExpandedLayerKind = String(state.expandedLayerKind || "");
  renderAdjustmentLayers(slot.record);
  closeQuickDraftDrawer({ restoreFocus: false });
  if (state.drawer === "shelf" || state.drawer === "inspector") {
    setQuickDraftDrawer(state.drawer, { restoreFocus: false });
  }
  requestAnimationFrame(() => {
    if (!refs.draft) return;
    const rawEditor: QuickDraftEditorSessionState = state.editor && typeof state.editor === "object"
      ? state.editor
      : {
        scrollTop: state.scrollTop,
        selectionStart: state.selectionStart,
        selectionEnd: state.selectionEnd,
      };
    const editor: TextControlWorkingSessionState = {
      scrollTop: rawEditor.scrollTop !== undefined ? Number(rawEditor.scrollTop) : undefined,
      selectionStart: rawEditor.selectionStart !== undefined ? Number(rawEditor.selectionStart) : undefined,
      selectionEnd: rawEditor.selectionEnd !== undefined ? Number(rawEditor.selectionEnd) : undefined,
      selectionDirection: typeof rawEditor.selectionDirection === "string" ? rawEditor.selectionDirection : undefined,
      focused: Boolean(rawEditor.focused),
    };
    if (typeof restoreTextControlWorkingSession === "function") {
      restoreTextControlWorkingSession(refs.draft, editor, { windowName: "quickDraft" });
      return;
    }
    refs.draft.scrollTop = Number(editor.scrollTop) || 0;
    const start = Math.min(Number(editor.selectionStart) || 0, refs.draft.value.length);
    const end = Math.min(Number(editor.selectionEnd) || start, refs.draft.value.length);
    // Any direction but these two is "none" to setSelectionRange itself.
    const direction = editor.selectionDirection === "forward" || editor.selectionDirection === "backward" ? editor.selectionDirection : "none";
    refs.draft.setSelectionRange(start, end, direction);
    if (editor.focused) refs.draft.focus({ preventScroll: true });
  });
  return true;
}

// Load the document's darkroom record, and drain anything a pre-schema-4 record
// is still carrying. The normalizer hands the old fields forward in
// `pendingDarkroom` rather than dropping them, because it runs on every load
// and long before this can; this is the only place that empties that bucket.
//
// State with no document to hang it on gets one. A draft that was never saved
// as a project document still has a negative, a stack and a chain, and they
// have to live somewhere addressable — so the migration creates the document
// it should have had, and the document appears in the project like any other.
async function ensureDarkroomReady(projectId: string | null = activeProjectId): Promise<boolean> {
  // Load the durable half before reading for it. Without this the two handles
  // are simply absent, the guard below returns false in silence, and the
  // darkroom answers every read from a blank in-memory record that is never
  // written anywhere — which is what shipped in 1.0.50 before this line.
  if (typeof window.AISystem6LazyLoader?.ensureDarkroomModule === "function") await window.AISystem6LazyLoader.ensureDarkroomModule();
  const store = window.AISystem6DarkroomStore;
  const plan = window.AISystem6DarkroomRecord;
  if (!store || !plan) return false;
  let slot = projectQuickDraft(projectId, { create: false });
  if (!slot) return false;
  const pending = slot.record.workspace.pendingDarkroom;
  if (pending) {
    let documentId = String(slot.record.workspace.projectDocId || "");
    if (!documentId && typeof saveQuickDraftAsProjectDocumentFor === "function") {
      await saveQuickDraftAsProjectDocumentFor(projectId);
      slot = projectQuickDraft(projectId, { create: false }) || slot;
      documentId = String(slot.record.workspace.projectDocId || "");
    }
    if (!documentId) {
      // Nowhere to put it and no document could be made: leave the bucket
      // exactly where it is rather than dropping it on the floor.
      console.warn("Darkroom state could not be migrated: the draft has no document.");
      return false;
    }
    await store.loadDarkroomRecord(projectId, documentId);
    // The bucket fills a record that has nothing yet; it never replaces one that
    // does. A saved Quick Draft record keeps two aliases of the darkroom (the
    // negative and its stamp), and every load rebuilds a bucket from them: the
    // old drain took that bucket for a record from before the move and wrote it
    // over the document's real record, so the stack, the locks and the versions
    // went with every reload and only the negative came back.
    if (!plan.darkroomRecordHasState(store.darkroomRecord(projectId, documentId))) {
      store.setDarkroomRecord(projectId, documentId, plan.darkroomRecordFromWorkspace(pending));
      await store.persistDarkroomRecord(projectId, documentId);
    }
    const next = { ...slot.record.workspace };
    delete next.pendingDarkroom;
    slot.project.quickDraft = { ...slot.record, workspace: next };
    await persistQuickDraftWorkspace(projectId);
    return true;
  }
  const documentId = String(slot.record.workspace.projectDocId || "");
  if (documentId && !store.darkroomIsLoaded(projectId, documentId)) {
    await store.loadDarkroomRecord(projectId, documentId);
  }
  return true;
}

async function open(options: Record<string, unknown> = {}): Promise<void> {
  bind();
  await ensureDarkroomReady();
  renderQuickDraft();
  await window.AISystem6WindowManager.openWindow("quickDraft", { ...options, skipQuickDraftEntrypoint: true });
  const win = AISystem6WindowManager.getWindow("quickDraft");
  const rect = win?.getBoundingClientRect();
  if (win && rect && (rect.width < 360 || rect.height < 260) && typeof window.AISystem6WindowManager?.maximizeWindow === "function") {
    window.AISystem6WindowManager.maximizeWindow(win);
  }
  if (typeof updateQuickDraftFocusChrome === "function") updateQuickDraftFocusChrome();
  focusQuickDraftPaper();
}

window.AISystem6QuickDraftRuntime = Object.freeze({
  activeProjectQuickDraft,
  blankQuickDraft,
  blankQuickDraftWorkspace,
  collectRefs,
  currentAnnotations,
  FIRST_DAY_FORMAT,
  HANDS_ON_REVIEW_FORMAT,
  BILI_DYNAMIC_FORMAT,
  formSnapshot,
  normalizeDuration,
  normalizeQuickDraftRecord,
  normalizeQuickDraftWorkspace,
  normalizeScenario,
  commitQuickDraft,
  commitQuickDraftForProject,
  createQuickDraftAsyncTask,
  flushPendingQuickDraftCommit,
  persistQuickDraftWorkspace,
  paperSurface: () => quickDraftPhase(),
  quickDraftAliases,
  quickDraftModelAvailable,
  refs,
  saveQuickDraft,
  updateQuickDraft,
  updateQuickDraftForProject,
  setBusy,
  quickDraftPanelVisible,
  applyQuickDraftPaperSurface,
  developDocument,
  lightroomBodyText,
  lightroomIsReadOnly,
  quickDraftPhase,
  setQuickDraftStatus,
  setSaveState,
  titleFromBody,
  toggleQuickDraftPanel,
  workspaceSnapshot,
});

// The Quick Draft feature's coordination surface (P4 pre-B/B6). The module is
// lazy, so eager callers reach it through the optional namespace (see the
// design doc §6): window.AISystem6DraftDesk?.name?.(...).
window.AISystem6DraftDesk = Object.freeze({
  open,
  activeProjectQuickDraft,
  lightroomBodyText,
  // The record the store hands back is blank-filled (blankDarkroomRecord),
  // the shape the windows read; DarkroomRecord types the stored form.
  darkroomOf: darkroomOf as NonNullable<Window["AISystem6DraftDesk"]>["darkroomOf"],
  renderQuickDraft,
  flushPendingQuickDraftCommit,
  commitQuickDraft,
  createQuickDraftAsyncTask,
  lightroomSubjectDocumentId,
  lightroomWriteDecision,
  workspaceSnapshot,
  // Quick Draft's Working Session adapter. Namespaced: the bare
  // restoreWorkingSession is the desk's own (core/working-session.js).
  captureWorkingSession,
  restoreWorkingSession,
});
})();
