// @ts-check
import type { ScrapRecord } from "./scrapbook.ts";
import { assignIsProjectMounted, assignSelectedDraftIndex, assignTeachTextDocumentRole, assignTeachTextFileLabel, claimResultsEl, currentLanguage, defaultOutlineSection, draftBodyInput, draftPreviewEl, draftSectionSelectEl, draftTitleInput, flowStepOrder, getLocalModelRequestName, outlineContentEl, outlineNotesEl, outlinePreviewEl, outlineStatusEl, questionSheetBodyInput, questionSheetPreviewEl, readerTabsEl, selectedDraftIndex, teachTextBodyInput, teachTextFileLabel, teachTextNameInput, teachTextPreviewEl } from "../../app.ts";
import { addMessage, createClioTaskInvocation, fetchModelPayload } from "../core/chat-messages.ts";
import { buildBudgetedProjectContext, clipContextContent, finderLabelContextPolicy, takeWithinBudget } from "../core/context-retrieval.ts";
import { switchProject } from "../core/desktop-runtime.ts";
import { createDocumentRevision } from "../core/document-revisions.ts";
import { mdeRepaintHighlight, mdeSyncModeToggle } from "../core/markdown-editor.ts";
import { markdownOutlineTree, outlineTreeInsert, serializeMarkdownOutlineTree } from "../core/markdown-outline.ts";
import { ensureMarkdownSectionIds, enterPreviewAtCaret, leavePreviewToCaret, markdownDocumentTitle, markdownToSystemHtml } from "../core/markdown.ts";
import { showSystemModal } from "../core/modal.ts";
import { updateTeachTextTranslateButton } from "./translation.ts";
import { readModelTextStream } from "../core/model-stream.ts";
import { getWindowAppId } from "../core/multi-finder.ts";
import { buildQuestionSheetTemplate, questionSheetFirstGap, resolveWritingRoutePrompt } from "../core/question-sheet.ts";
import { stripRebuildMarkdownFence } from "../core/review-sections.ts";
import { prepareStreamingMarkdownPreview, showStreamingSurfacePreview } from "../core/streaming-markdown.ts";
import { escapeHtml, serviceErrorDetail } from "../core/strings.ts";
import { arrangeWindowAssistantSplit, assignMobileManuscriptForegroundRequested, isPortraitDocumentFlow, prepareFinderModeForApp, syncMobileAppForeground, tileWindows, updateMenuState } from "../core/window-manager.ts";
import { paintDeskIsland, tr, withMarkdownModelMessages } from "../core/config.ts";
import { ensureActiveProject, extractOutlineDraftBlocks, extractOutlineSections, getActiveDocumentTab, getActiveProject, getProjectOutlineDraftBlocks, getProjectOutlineSections, getProjectScraps, getSelectedProject, normalizeOutlineDraftBlocks, outlineHkrrMetadataMarkdown, replaceOutlineDraftBlockBody, serializeOutlineSections } from "./project-disk.ts";
import { setTeachTextFileLabel, setTeachTextWorkflowState, syncPipelineLabelControls, syncTeachTextLabelControl, teachTextPipelineLabel, teachTextReviewLabel } from "./documents-chat.ts";
import { beginLongTask, clearStatus, endLongTask, getLongTaskSignal, isAbortError, reportWritingRouteModelFailure, setStatus } from "../core/persistence-status.ts";
import { renderReaderTabs } from "../windows/windows/reader/window.ts";
import { openReviewDesk, renderClaimCheckSections, updateReviewDeskStatusTitle } from "../windows/windows/review-desk/window.ts";
import { activateTeachTextManuscriptTab, getTeachTextDocumentName, isTeachTextManuscriptRole, scheduleTeachTextTabSave, setTeachTextStatus, showTeachTextEditor, showTeachTextPreview, syncTeachTextPreview, syncTeachTextWindowTitle, updateTeachTextBilingualExportButton, updateTeachTextBoundaries, updateTeachTextDeskState } from "../windows/windows/teachtext/window.ts";
import { updateQuestionSheetManuscriptTitle } from "../windows/windows/question-sheet/window.ts";

// Names other desk modules read through window (they publish here, and a
// reader that must not import this module reads them as window properties).
declare global {
  interface Window {
    /**
     * The one road for structural edits (writing-flow.js; writing-route-internals.md).
     * Falsy when the mutation refused; otherwise what it returned and the new sections.
     */
    applyOutlineTreeEdit<Result>(
      project: ProjectRecord,
      mutate: (tree: OutlineTree) => Result,
    ): { result: Result; sections: string[] } | Result | null;
    draftMatchesSection(
      draft: DraftRecord | null | undefined,
      sectionTitle: string,
      sectionIndex?: number | null,
    ): boolean;
    ensureTeachTextSurfaceProject(): ProjectRecord | null;
    inferRebuildTitle(text: unknown): string;
    linkedManuscriptTitle(project?: ProjectRecord | null): string;
    manuscriptOwnsDocument(): boolean;
    previewLinkedTeachTextManuscript(options?: { focus?: boolean }): void;
    resolveWritingTaskGenre(project: ProjectRecord | null, options?: { questions?: string }): string;
    scrollRatioForElement(element: Element | null | undefined): number;
    sectionDraftsAreLockedProjection(): boolean;
    selectEnsuredDraftRef(refs: Array<{ draft?: DraftRecord | null }>, index: number): void;
    setElementScrollRatio(element: Element | null | undefined, ratio?: number): void;
    syncDraftsFromProjectOutline(project: ProjectRecord): Array<{ draft?: DraftRecord | null }>;
    syncLinkedTeachTextFromProject(project: ProjectRecord | null): void;
    syncTeachTextToLinkedProjectMarkdown(): void;
    toggleTeachTextSurfacePreview(surface: string): void;
  }
}

(() => {
  // Names other files still read as bare globals (see types/seam-exports.d.ts).
  window.writingStudioExplanationLens = writingStudioExplanationLens;
  window.writingStudioEli5Block = writingStudioEli5Block;
  window.resolveWritingTaskGenre = resolveWritingTaskGenre;
  window.captureWritingRouteTarget = captureWritingRouteTarget;
  window.manuscriptOwnsDocument = manuscriptOwnsDocument;
  window.sectionDraftsAreLockedProjection = sectionDraftsAreLockedProjection;
  window.applyManuscriptEditability = applyManuscriptEditability;
  window.linkedManuscriptTitle = linkedManuscriptTitle;
  window.getOutlineSelectionText = getOutlineSelectionText;
  window.selectedOutlineDraftBlock = selectedOutlineDraftBlock;
  window.draftMatchesSection = draftMatchesSection;
  window.stampOutlineSectionIds = stampOutlineSectionIds;
  window.shouldSyncProjectOutlineAsManuscript = shouldSyncProjectOutlineAsManuscript;
  window.syncLinkedTeachTextFromProject = syncLinkedTeachTextFromProject;
  window.previewLinkedTeachTextManuscript = previewLinkedTeachTextManuscript;
  window.scrollRatioForElement = scrollRatioForElement;
  window.setElementScrollRatio = setElementScrollRatio;
  window.syncDraftDomFromProject = syncDraftDomFromProject;
  window.syncTeachTextToLinkedProjectMarkdown = syncTeachTextToLinkedProjectMarkdown;
  window.markTeachTextAiAssisted = markTeachTextAiAssisted;
  window.ensureTeachTextSurfaceProject = ensureTeachTextSurfaceProject;
  window.openOutlineSurface = openOutlineSurface;
  window.advanceQuestionSheetToOutline = advanceQuestionSheetToOutline;
  window.advanceOutlineToSectionDrafts = advanceOutlineToSectionDrafts;
  window.advanceDraftsToManuscript = advanceDraftsToManuscript;
  window.advanceManuscriptToReview = advanceManuscriptToReview;
  window.returnDocumentToSectionDrafts = returnDocumentToSectionDrafts;
  window.openWritingFlowWindows = openWritingFlowWindows;
  window.updateOutlineSectionStatus = updateOutlineSectionStatus;
  window.estimateVoiceoverSeconds = estimateVoiceoverSeconds;
  window.shortRebuildText = shortRebuildText;
  window.inferRebuildTitle = inferRebuildTitle;
  window.getReaderClipOutlineContext = getReaderClipOutlineContext;
  window.eli5RewriteSection = eli5RewriteSection;
  window.eli5ReviewSection = eli5ReviewSection;
  window.oneSentenceRewriteSection = oneSentenceRewriteSection;
  window.oneSentenceCheckSection = oneSentenceCheckSection;
  window.addOutlineSection = addOutlineSection;
  window.draftSelectedOutlineSection = draftSelectedOutlineSection;
  window.createManualSectionDraft = createManualSectionDraft;
  window.toggleWritingExplanationLens = toggleWritingExplanationLens;
  window.insertQuestionTemplate = insertQuestionTemplate;
  // These 17 implementations have narrower/updated TS types than the legacy JSDoc signatures in seam-exports.d.ts.
  Object.assign(window, {
    resolveWritingEditorialContract,
    writingEditorialContractBlock,
    validateWritingEditorialLocks,
    captureSectionDraftTarget,
    getTeachTextSurface,
    syncTeachTextSurfacePreviewToggle,
    toggleTeachTextSurfacePreview,
    getMeaningfulOutlineSections,
    ensureDraftForOutlineBlock,
    syncDraftsFromProjectOutline,
    syncLinkedManuscriptScrollFrom,
    currentSectionDraftContext,
    applySectionDraftMarkdown,
    confirmAndApplySectionDraft,
    selectEnsuredDraftRef,
    draftOutlineSection,
    applyOutlineTreeEdit,
  });
// Feature module: writing-flow.

// Loaded before app.js as a classic script; shares the AI System 6 global scope.

// One module-level binding of the desk-state save keeps the many calls from
// spelling out the full namespace in the boot bundle (floppy budget); the
// namespace's arrow still resolves the live function on every call.
const saveF = window.AISystem6DeskState.saveDeskState;

window.AISystem6WritingFlowLoaded = true;
// The writing-route windows that are TypeScript (Outline, Section Drafts,
// Question Sheet; packages/desk-islands) appear with the route, not with their
// bundle: the loader brings app/windows/index.js in first, and this puts
// their names on window before anything below calls them. Absent only where a
// contract loads this file alone.
window.AISystem6DeskIslands?.installWritingRouteWindows();

/** One author lock: the exact text, or a target with its locked value. */
type AuthorLock = string | { target?: string; value?: unknown; exactText?: unknown; valueHash?: unknown };
/** Author locks as a project or a request carries them: a list, or target -> value. */
type AuthorLocks = AuthorLock[] | Record<string, unknown>;
/** Who speaks, to whom, in which voice, and how the collaboration treats the source. */
type VoiceIntentInput = { author?: string; recipient?: string; style?: string; operation?: string };
/** The editorial choices a request, a task or a plan can name. */
type EditorialChoices = { genre?: string; language?: string; locks?: AuthorLocks; voiceIntent?: VoiceIntentInput };
/** A project as the editorial contract reads it. */
type EditorialProject = ProjectRecord & {
  genre?: string;
  authorLocks?: AuthorLocks;
  editorialTask?: EditorialChoices;
  editorialPlan?: EditorialChoices;
  authorConstraints?: unknown;
  explanationLens?: { medium?: string };
};
/** What a writing request can name on top of the project's own choices. */
type EditorialOptions = EditorialChoices & {
  editorialContract?: EditorialChoices;
  contract?: EditorialChoices;
  questions?: string;
  author?: string;
  recipient?: string;
  style?: string;
  operation?: string;
};
/** The editorial contract one request freezes (resolveWritingEditorialContract). */
type EditorialContract = Readonly<{
  genre: string;
  language: string;
  locks: AuthorLocks;
  voiceIntent: Readonly<Required<VoiceIntentInput>>;
}>;
/** The explanation lens as the route reads it (core/explanation-lens.js). */
type WritingExplanationLens = { enabled?: boolean; baselineKnowledge?: string; mustKeepTerms?: string[]; medium?: string; [field: string]: unknown };
/** What a route command captured before it started, to tell whether its target moved. */
type WritingRouteTarget = Readonly<{ projectId: string; outline: string; authorConstraints: string; questionSheet: string }>;
/** A route target narrowed to one Section Draft. */
type SectionDraftTarget = WritingRouteTarget & Readonly<{ recordId: string; draftId: string; outlineIndex: number; body: string }>;
/** One outline section as a Section Draft source (project-disk.js normalizeOutlineDraftBlocks). */
type OutlineDraftBlock = {
  title: string;
  id?: string;
  body: string;
  hkrrIntent?: string;
  hkrrNote?: string;
  sourceMarkdown: string;
  sourceOutlineIndex: number;
};
/** A section draft with the outline link and HKRR fields the route writes (ensureDraftForSection, syncDraftsFromProjectOutline). */
type WritingDraft = DraftRecord & {
  sourceOutlineIndex?: number | null;
  sourceMarkdown?: string;
  hkrrIntent?: string;
  hkrrNote?: string;
};
/** A Scrapbook clip as the route cites it (Reader clips, document clips, search results). */
/** A project scrap as the route reads it (features/scrapbook.ts). */
type ProjectScrap = ScrapRecord;
/** One of the three TeachText-style route surfaces and its preview (getTeachTextSurface). */
type TeachTextSurfaceConfig = { input: HTMLTextAreaElement; preview: HTMLElement; statusKey: string; toggleAction: string };
/** What ensureDraftForSection may be told about the section a draft comes from. */
type SectionDraftSeed = { sourceOutlineIndex?: number; sourceMarkdown?: string; body?: string; seedBody?: boolean };
/** The selected section, its record and the text the Section Drafts field holds (currentSectionDraftContext). */
type SectionDraftContext = NonNullable<ReturnType<typeof currentSectionDraftContext>>;

function writingStudioExplanationLens(): WritingExplanationLens {
  const project = getActiveProject();
  const lens = project?.explanationLens;
  return window.AISystem6ExplanationLens?.normalizeExplanationLens?.(lens)
    || window.AISystem6ExplanationLens?.blankExplanationLens?.()
    || {
      id: "eli5",
      enabled: true,
      audience: "general-public",
      baselineKnowledge: "secondary-school",
      medium: "written-article",
      question: "",
      stuckPointHint: "",
      mustKeepTerms: [],
    };
}

function writingStudioEli5Block(language: string = currentLanguage): string {
  const lens = writingStudioExplanationLens();
  if (lens.enabled !== true) return "";
  const body = window.AISystem6PromptFilesRuntime?.resolvePromptFile?.("lenses.eli5-explainer", null, language)?.body;
  if (!body) return "";
  const zh = String(language || "").toLowerCase().startsWith("zh");
  const baseline = `${zh ? "观众基础" : "Audience baseline"}：${lens.baselineKnowledge || "secondary-school"}`;
  const terms = lens.mustKeepTerms?.length
    ? `${zh ? "必须保留的术语" : "Terms to keep"}：${lens.mustKeepTerms.join(zh ? "、" : ", ")}`
    : "";
  return [
    "ELI5 解释规则（仅帮助理解，不决定交付媒介，不覆盖作者口吻）：",
    body,
    baseline,
    terms,
  ].filter(Boolean).join("\n\n");
}

// A request freezes the editorial choice once. Author identity and the ELI5
// lens do not turn an article into a video; an explicit task/medium does.
function resolveWritingTaskGenre(project: EditorialProject | null | undefined, options: EditorialOptions = {}): string {
  const supplied: EditorialChoices = options.editorialContract || options.contract || {};
  const taskMedium = String(options.genre || supplied.genre || "").trim();
  const questions = String(options.questions || "");
  const labelledMedium = questions.match(/^(?:#{1,6}\s*)?(?:体裁|媒介|交付形式|用途|genre|medium|format)\s*[:：]\s*(.+)$/mi)?.[1]?.trim() || "";
  const explicitSpokenTask = /(?:请|我(?:要|想)|(?:这次|本次)|任务)[^\n。！？]{0,24}(?:写|做|制作|生成|输出|改成|转为|转换)[^\n。！？]{0,18}(?:口播(?:稿|脚本)?|视频(?:稿|脚本|创作)|(?:一期|一支|一条)视频|旁白)/.test(questions);
  const questionMedium = labelledMedium || (explicitSpokenTask ? "spoken-script" : "");
  const requested = taskMedium || questionMedium || project?.editorialTask?.genre || project?.genre || project?.editorialPlan?.genre || project?.explanationLens?.medium || "article";
  const genres = {
    article: "article", column: "article", "written-article": "article", 专栏: "article", 专栏文章: "article", 文章: "article", 书面文章: "article",
    "spoken-script": "spoken-script", "spoken-video": "spoken-script", video: "spoken-script", 口播: "spoken-script", 口播稿: "spoken-script", 视频: "spoken-script", 视频稿: "spoken-script",
    "technical-document": "technical-document", technical: "technical-document", 技术规范: "technical-document", 技术长文: "technical-document",
    "ui-copy": "ui-copy", other: "other",
  };
  return (genres as Record<string, string>)[String(requested).toLowerCase()] || "";
}

function resolveWritingEditorialContract(project: EditorialProject | null | undefined, options: EditorialOptions = {}): EditorialContract {
  const supplied: EditorialChoices = options.editorialContract || options.contract || {};
  const questions = String(options.questions || "");
  const genre = resolveWritingTaskGenre(project, options);
  if (!genre) throw new Error("editorial-genre-invalid: choose an explicit supported medium.");
  const locks: AuthorLocks = JSON.parse(JSON.stringify(options.locks || supplied.locks || project?.authorLocks || project?.editorialTask?.locks || project?.editorialPlan?.locks || []));
  const lockEntries: AuthorLock[] = Array.isArray(locks) ? locks : Object.entries(locks).map(([target, value]) => ({ target, value }));
  for (const lock of lockEntries) {
    const value = typeof lock === "string" ? lock : lock?.exactText ?? lock?.value;
    const titleList = typeof lock !== "string" && (["sections", "sectionTitles"] as readonly (string | undefined)[]).includes(lock?.target) && Array.isArray(value) && value.every((title: unknown) => typeof title === "string");
    if (typeof value !== "string" && !titleList) throw new Error("author-lock-unbound: resolve the locked target's exact text or section titles before generating.");
  }
  const labelled = (names: string) => questions.match(new RegExp(`^(?:#{1,6}\\s*)?(?:${names})\\s*[:：]\\s*(.+)$`, "mi"))?.[1]?.trim() || "";
  const voice: VoiceIntentInput = options.voiceIntent || supplied.voiceIntent || project?.editorialTask?.voiceIntent || project?.editorialPlan?.voiceIntent || {};
  // These are independent task choices. A named recipient never changes the
  // speaker, style or medium, and a style label never invents firsthand history.
  const voiceIntent = Object.freeze({
    author: String(options.author || labelled("作者|说话者|author|speaker") || voice.author || ""),
    recipient: String(options.recipient || labelled("接收者|交给|recipient") || voice.recipient || ""),
    style: String(options.style || labelled("文体|声音|voice|style") || voice.style || "preserve-source"),
    operation: String(options.operation || labelled("协作方式|collaboration") || voice.operation || "preserve"),
  });
  return Object.freeze({
    genre,
    language: String(options.language || supplied.language || currentLanguage || "en"),
    locks,
    voiceIntent,
  });
}

function writingEditorialContractBlock(contract: EditorialContract): string {
  return `EDITORIAL CONTRACT (same for generation and repair):\n${JSON.stringify(contract)}\nAuthor, recipient, voice and medium are independent. A recipient is not the narrator. Preserve the source voice unless a voice change is explicitly requested. Aaron's voice can retain historical depth, technical precision, personal observation and restrained literary expression; Luoluo's voice leads an equal exploration with the audience, using discovery and complementary visuals/narration rather than catchphrase mimicry. Either voice can serve either medium. For handoff or adaptation, retain original attribution, evidence limits and firsthand ownership; prepare only the requested candidate, never silently replace or merge both authors' originals, and leave creative choices to its author. Do not fabricate either person's experiences. Use this task's medium and output language. Preserve explicit author locks; facts contradicted by sources require a separate correction proposal, never an invisible rewrite of a lock. ## headings are draftable sections; ### headings are legal subsections. Choose the number of sections the material needs. Output only the requested candidate; workflow explanations and research diagnostics belong outside its body.`;
}

function validateWritingEditorialLocks(markdown: string, contract: { locks?: AuthorLocks } = {}): string {
  const text = String(markdown || "");
  const headings = [...text.matchAll(/^##\s+(.+)$/gm)].map((match) => (match[1] ?? "").replace(/\s*\{#[0-9a-f]{6}\}\s*$/i, "").trim());
  const locks = Array.isArray(contract.locks) ? contract.locks : Object.entries(contract.locks || {}).map(([target, value]) => ({ target, value }));
  for (const entry of locks) {
    const lock: Exclude<AuthorLock, string> = typeof entry === "string" ? { target: "text", value: entry } : entry;
    const value = lock?.exactText ?? lock?.value;
    if (lock?.valueHash && value === undefined) throw new Error("author-lock-unbound: resolve the locked original text before generating a candidate.");
    if (lock?.target === "sections" || lock?.target === "sectionTitles") {
      if (Array.isArray(value) && JSON.stringify(headings) !== JSON.stringify(value)) throw new Error("author-lock-mismatch: locked section titles or order changed.");
    } else if (typeof value === "string" && value) {
      const kept = lock.target === "title"
        ? text.match(/^#\s+(.+)$/m)?.[1]?.trim() === value
        : lock.target === "opening"
          ? text.replace(/^#\s+[^\n]*\n+/, "").trimStart().startsWith(value)
          : text.includes(value);
      if (!kept) throw new Error(`author-lock-mismatch: ${String(lock.target || "text")} was changed.`);
    }
  }
  return text;
}

function captureWritingRouteTarget(project: EditorialProject | null = getActiveProject()): WritingRouteTarget {
  return Object.freeze({
    projectId: String(project?.id || ""),
    outline: String(currentOutlineMarkdown(project) || ""),
    authorConstraints: JSON.stringify({ genre: project?.genre, locks: project?.authorLocks, plan: project?.editorialPlan, task: project?.editorialTask, constraints: project?.authorConstraints, medium: project?.explanationLens?.medium }),
    questionSheet: String(typeof questionSheetBodyInput !== "undefined" ? questionSheetBodyInput?.value ?? project?.questionSheet ?? "" : project?.questionSheet || ""),
  });
}

function writingRouteTargetMatches(target: WritingRouteTarget | null | undefined): boolean {
  const project = getActiveProject();
  return Boolean(project && target && String(project.id) === target.projectId
    && JSON.stringify({ genre: project.genre, locks: project.authorLocks, plan: project.editorialPlan, task: project.editorialTask, constraints: project.authorConstraints, medium: project.explanationLens?.medium }) === target.authorConstraints
    && String(currentOutlineMarkdown(project) || "") === target.outline
    && String(typeof questionSheetBodyInput !== "undefined" ? questionSheetBodyInput?.value ?? project.questionSheet ?? "" : project.questionSheet || "") === target.questionSheet);
}

function captureSectionDraftTarget(context: SectionDraftContext): SectionDraftTarget {
  return Object.freeze({ ...captureWritingRouteTarget(context.project),
    recordId: String(context.block.id || context.draft.sectionId || ""),
    draftId: String(context.draft.id || ""),
    outlineIndex: context.block.sourceOutlineIndex,
    body: String(context.body || ""),
  });
}

function sectionDraftTargetMatches(target: SectionDraftTarget): boolean {
  if (!writingRouteTargetMatches(target)) return false;
  const current = currentSectionDraftContext();
  if (!current) return false;
  const recordId = String(current.block.id || current.draft.sectionId || "");
  return recordId === target.recordId && String(current.draft.id || "") === target.draftId
    && current.block.sourceOutlineIndex === target.outlineIndex && String(current.body || "") === target.body
    && (typeof manuscriptPhase !== "function" || manuscriptPhase() === "drafting");
}

function sectionDraftContinuityContext(context: SectionDraftContext): string {
  const blocks = getProjectOutlineDraftBlocks(context.project);
  const index = blocks.findIndex((block) => context.block.id ? block.id === context.block.id : block.sourceOutlineIndex === context.block.sourceOutlineIndex);
  const compact = (value: unknown, limit: number): string => clipContextContent(String(value || ""), limit);
  const neighbour = (offset: number) => {
    const block = blocks[index + offset];
    if (!block) return "None: this is the document boundary.";
    return `${block.title}\n${compact(block.sourceMarkdown || block.body, 1000)}`;
  };
  return [
    "DOCUMENT STRUCTURE (orientation, not another introduction):",
    compact(blocks.map((block) => `${block.id === context.block.id ? "[CURRENT] " : ""}${compact(block.title, 160)}`).join("\n"), 3000),
    "PREVIOUS SECTION — responsibility and existing text:", neighbour(-1),
    "NEXT SECTION — responsibility; do not pre-empt its explanation:", neighbour(1),
    "CURRENT EXISTING TEXT — retain useful author wording and avoid restating it:", compact(context.body, 1400),
    "Add only this section's contribution. Do not repeat the document opening, established mechanisms or the conclusion to make this section self-contained. Internal planning notes do not belong in the candidate body.",
  ].join("\n\n");
}

function getProjectEvidenceClips() {
  return getProjectScraps().filter((scrap: ProjectScrap) =>
    scrap.tags?.includes("reader-clip")
    || scrap.tags?.includes("document-clip")
    || (["reader-clip", "document-clip", "search-result"] as readonly (string | undefined)[]).includes(scrap.source?.type)
  );
}

function getFlowProgress(project: ProjectRecord | null | undefined) {
  const states = {
    topic: false,
    research: false,
    outline: false,
    drafting: false,
    check: false,
  };

  if (project) {
    states.topic = (project.questionSheet || "").trim().length > 20 || project.flowState?.topic === true;
    states.research = getProjectEvidenceClips().length > 0 || project.flowState?.research === true;
    const outlineSections = getProjectOutlineSections(project);
    states.outline = getMeaningfulOutlineSections(outlineSections).length > 0 || project.flowState?.outline === true;
    states.drafting = (project.drafts || []).length > 0 || project.flowState?.drafting === true;
    // A raw markup-length threshold treated the empty state's own placeholder
    // (`.empty-folder-note`, "Run Fact Check…") as "has results" the moment its
    // localized copy grew past 100 characters — true from the very first
    // render of a brand-new project, before any check ever ran. Read whether
    // the panel actually holds a non-placeholder child instead: that survives
    // a copy edit and does not fire on a project nobody has reviewed yet.
    const claimResultsHaveContent = !!claimResultsEl
      && [...claimResultsEl.children].some((child) => !child.classList?.contains("empty-folder-note"));
    states.check = claimResultsHaveContent || project.flowState?.check === true;
  }

  const complete = flowStepOrder.every((step) => (states as Record<string, boolean>)[step]);
  const currentKey = flowStepOrder.find((step) => !(states as Record<string, boolean>)[step]) || "check";
  const currentIndex = flowStepOrder.indexOf(currentKey);
  return { states, complete, currentKey, currentIndex };
}

function renderFlowProgress(project: ProjectRecord | null, progress: ReturnType<typeof getFlowProgress> = getFlowProgress(project)): void {
  syncTeachTextLabelControl();
}

function getTeachTextSurface(surface: string): TeachTextSurfaceConfig | null {
  const surfaces = {
    questionSheet: {
      input: questionSheetBodyInput,
      preview: questionSheetPreviewEl,
      statusKey: "question_sheet",
      toggleAction: "toggle-question-preview",
    },
    outline: {
      input: outlineContentEl,
      preview: outlinePreviewEl,
      statusKey: "outline",
      toggleAction: "toggle-outline-preview",
    },
    sectionDrafts: {
      input: draftBodyInput,
      preview: draftPreviewEl,
      statusKey: "section_drafts",
      toggleAction: "toggle-draft-preview",
    },
  };
  return (surfaces as Record<string, TeachTextSurfaceConfig | undefined>)[surface] || null;
}

function syncTeachTextSurfacePreviewToggle(surface: string): void {
  const config = getTeachTextSurface(surface);
  if (!config?.preview || !config.toggleAction) return;

  const button = document.querySelector(`[data-action="${config.toggleAction}"]`);
  if (!button) return;
  mdeSyncModeToggle(button, !config.preview.classList.contains("is-hidden"));
}

function refreshTeachTextSurfacePreview(surface: string): void {
  const config = getTeachTextSurface(surface);
  if (!config?.input || !config.preview) return;

  const value = config.input.value || "";
  config.preview.innerHTML = value.trim()
    ? markdownToSystemHtml(value)
    : `<p class="empty-folder-note">${escapeHtml(tr("teachtext_preview_empty"))}</p>`;
  syncTeachTextSurfacePreviewToggle(surface);
}

function refreshAllTeachTextSurfacePreviews() {
  ["questionSheet", "outline", "sectionDrafts"].forEach(refreshTeachTextSurfacePreview);
}

function toggleTeachTextSurfacePreview(surface: string): void {
  const config = getTeachTextSurface(surface);
  if (!config?.input || !config.preview) return;
  const container = config.preview.closest(".teachtext-editor-container");

  const showPreview = config.preview.classList.contains("is-hidden");
  if (showPreview) {
    refreshTeachTextSurfacePreview(surface);
    // The preview is shown before the editor is hidden: the anchor measures
    // boxes, and a hidden element has none.
    config.preview.classList.remove("is-hidden");
    container?.classList.add("is-previewing");
    enterPreviewAtCaret(config.input, config.preview);
    config.input.classList.add("is-hidden");
    config.preview.focus?.();
    syncTeachTextSurfacePreviewToggle(surface);
  } else {
    leavePreviewToCaret(config.input, config.preview);
    config.preview.classList.add("is-hidden");
    container?.classList.remove("is-previewing");
    config.input.classList.remove("is-hidden");
    config.input.focus();
    syncTeachTextSurfacePreviewToggle(surface);
  }
}

function isPlaceholderOutlineSection(section: string): boolean {
  const text = String(section || "").replace(/\s+/g, " ").trim();
  if (!text) return true;

  const localizedDefault = tr("new_outline_section");
  return text === defaultOutlineSection
    || text === localizedDefault
    || /^New Section(?: \d+)?$/.test(text)
    || /^新章节(?: \d+)?$/.test(text);
}

function getMeaningfulOutlineSections(sections: readonly string[] | null | undefined): string[] {
  return (sections || []).filter((section) => !isPlaceholderOutlineSection(section));
}

function outlineSectionsFromDom() {
  if (!outlineContentEl) return [];

  return extractOutlineSections(outlineContentEl.value || "");
}

function currentOutlineMarkdown(project: ProjectRecord | null | undefined = getActiveProject()): string {
  if (outlineContentEl && "value" in outlineContentEl) return outlineContentEl.value;
  return project?.outline || serializeOutlineSections(getProjectOutlineSections(project));
}

// Which writing surface the user most recently typed into. Route commands fire
// from menus/buttons, which blur the editor first, so `document.activeElement`
// is no longer a writing surface at command time. Without this marker
// `savePipelineData` always falls back to the Outline DOM and silently ignores
// fresh Manuscript/Section-Draft edits, making commands operate on the previous
// article. Reset on project switch (see renderPipeline).
let lastEditedWritingSurface: string | null = null;

function noteWritingSurfaceEdit(surface: string | null | undefined): void {
  lastEditedWritingSurface = surface || null;
}

// The route manuscript (TeachText) is the same document as the Outline seen as
// prose. Its workflow state decides its phase, and the phase decides who owns the
// text: while drafting it is a read-only preview of the Section Drafts; once it is
// finalized it becomes the editable text under review at the Review Desk. Phase is
// derived live from the manuscript state (the persisted source of truth) rather
// than stored separately, so the two can never drift apart.
// Three route phases, one editable owner each:
//   drafting   - Section Drafts own project.outline; the manuscript previews it.
//   manuscript - the manuscript owns it; Section Drafts turn read-only.
//   review     - the finalized manuscript owns it, paired with the Review Desk.
// The manuscript phase is the route stop between them, so "To Manuscript" hands
// over the pen instead of jumping the writer straight into review.
function manuscriptPhase() {
  if (typeof teachTextReviewLabel === "function" && teachTextReviewLabel()) return "review";
  if (manuscriptOwnsProjectDraft()) return "manuscript";
  return "drafting";
}

// The manuscript phase is a property of the project, not of the file label: the
// label still reads draft/AI Assisted here, because nothing has been finalized.
function manuscriptOwnsProjectDraft(project: ProjectRecord | null = getActiveProject()): boolean {
  if (typeof teachTextPipelineLabel === "function" && !teachTextPipelineLabel()) return false;
  return project?.manuscriptOwnsDraft === true;
}

// Whether the manuscript is currently an editable owner of project.outline.
function manuscriptOwnsDocument() {
  return manuscriptPhase() !== "drafting";
}

// Enforce the single-editable-owner rule on the manuscript surface. During the
// drafting phase the Section Drafts are the sole editable owner and the manuscript
// is a read-only preview of project.outline; the manuscript becomes editable only
// once it is finalized for review. readOnly blocks user typing (the source of the
// divergent second copy) while still allowing programmatic project→manuscript
// writes, so a read-only drafting manuscript also emits no input events and never
// writes back. Non-manuscript TeachText documents keep their normal editability.
// Whether the manuscript is currently a second editable view of project.outline.
// The lock exists to stop a divergent copy, so it applies only while the
// manuscript actually projects the route document: a scratch file or a
// brand-new TeachText document is nobody's projection and must stay writable.
function manuscriptIsLockedProjection() {
  const isManuscript = typeof isTeachTextManuscriptRole === "function"
    ? isTeachTextManuscriptRole()
    : false;
  if (!isManuscript) return false;
  if (typeof shouldSyncProjectOutlineAsManuscript === "function"
    && !shouldSyncProjectOutlineAsManuscript()) return false;
  return manuscriptPhase() === "drafting";
}

// The mirror image: once the manuscript owns project.outline, the Section
// Drafts become the read-only projection - otherwise the route has two editable
// views of one document again, and the last save silently wins.
function sectionDraftsAreLockedProjection() {
  return manuscriptOwnsDocument();
}

// Both locks are reasons, not writes. The write lease owns the property and
// combines every reason, so a lease refresh can no longer unlock the drafting
// manuscript behind the route's back.
function writingRouteReadOnlyRule(element: Element): boolean {
  if (element === teachTextBodyInput) return manuscriptIsLockedProjection();
  if (element === draftBodyInput) return sectionDraftsAreLockedProjection();
  return false;
}

let writingRouteReadOnlyRuleRegistered = false;

function applyManuscriptEditability() {
  if (!writingRouteReadOnlyRuleRegistered && window.AISystem6WriteLease?.registerReadOnlyRule) {
    window.AISystem6WriteLease.registerReadOnlyRule(writingRouteReadOnlyRule);
    writingRouteReadOnlyRuleRegistered = true;
  }
  applySectionDraftEditability();
  if (!teachTextBodyInput) return;
  const lockDrafting = manuscriptIsLockedProjection();
  teachTextBodyInput.classList.toggle("manuscript-readonly", lockDrafting);
  window.AISystem6WriteLease?.syncReadOnlySurface?.();
  // Surface who owns the text so the read-only manuscript never looks "broken".
  if (typeof updateTeachTextDeskState === "function") updateTeachTextDeskState();
}

// Resolve the source-of-truth surface for a pipeline save. Ownership follows the
// route phase, not raw focus: a live focus on an editable writing surface wins,
// and when focus has left the editors — i.e. a command was invoked — we fall back
// to the last edited surface. The manuscript is only a candidate owner when its
// phase actually owns the document. Default to the Outline.
function resolvePipelineSourceSurface(project: ProjectRecord | null = getActiveProject()): "draft" | "manuscript" | "outline" {
  // A read-only Section Draft can still hold focus, so the phase decides first.
  const draftsOwnDocument = manuscriptPhase() === "drafting";
  if (draftsOwnDocument && document.activeElement === draftBodyInput) return "draft";
  if (document.activeElement === teachTextBodyInput) {
    return manuscriptOwnsDocument() ? "manuscript" : "outline";
  }
  if (document.activeElement === outlineContentEl) return "outline";
  if (draftsOwnDocument
    && lastEditedWritingSurface === "draft"
    && selectedDraftIndex >= 0
    && project?.drafts?.[selectedDraftIndex]) {
    return "draft";
  }
  if (lastEditedWritingSurface === "manuscript" && manuscriptOwnsDocument()) return "manuscript";
  // With no marker left, fall back to the PHASE's own owner, never to the
  // Outline. renderPipeline clears the marker (project switch, and every
  // command that repaints the surfaces), so "no marker" is an ordinary state,
  // not a rare one -- and defaulting to the Outline there told savePipelineData
  // to rebuild the record from the Outline field while the manuscript held the
  // text. That is the same mistake in a different place: ownership follows the
  // phase, and in the manuscript and review phases the Outline field is the
  // read-only projection.
  if (manuscriptOwnsDocument()) return "manuscript";
  return "outline";
}

function linkedManuscriptTitle(project: ProjectRecord | null = getActiveProject()): string {
  const projectMarkdown = project?.outline || "";
  const bodyMarkdown = teachTextBodyInput?.value || "";
  const fallback = markdownDocumentTitle(projectMarkdown)
    || markdownDocumentTitle(bodyMarkdown)
    || teachTextNameInput?.value?.trim()
    || tr("untitled");
  return typeof getTeachTextDocumentName === "function"
    ? getTeachTextDocumentName({ fallback })
    : fallback;
}

function getOutlineSelectionText() {
  if (!outlineContentEl || !("selectionStart" in outlineContentEl)) return (window.getSelection()?.toString() || "").trim();
  const { selectionStart, selectionEnd, value } = outlineContentEl;
  if (selectionStart === selectionEnd) return "";
  return value.slice(selectionStart, selectionEnd).trim();
}

function replaceOutlineSelection(nextMarkdown: string): string {
  const project = getActiveProject();
  if (!project) return "";

  const nextText = String(nextMarkdown || "").trim();
  if (!outlineContentEl || !("selectionStart" in outlineContentEl)) {
    window.AISystem6ProjectDisk.setProjectOutlineMarkdown(project, nextText);
    return project.outline!; // setProjectOutlineMarkdown just wrote it
  }

  const { selectionStart, selectionEnd, value } = outlineContentEl;
  const hasSelection = selectionStart !== selectionEnd;
  const updated = hasSelection
    ? `${value.slice(0, selectionStart)}${nextText}${value.slice(selectionEnd)}`
    : nextText;
  window.AISystem6ProjectDisk.setProjectOutlineMarkdown(project, updated);
  outlineContentEl.value = project.outline!; // setProjectOutlineMarkdown just wrote it
  return project.outline!;
}

function nextOutlineSectionName(project: ProjectRecord): string {
  const base = tr("new_outline_section");
  const existing = new Set(getProjectOutlineSections(project).map((section) => section.toLowerCase()));
  if (!existing.has(base.toLowerCase())) return base;

  let index = 2;
  while (existing.has(`${base} ${index}`.toLowerCase())) index += 1;
  return `${base} ${index}`;
}

function outlineDraftBlocksFromDom(project: ProjectRecord | null = getActiveProject()): OutlineDraftBlock[] {
  const markdown = outlineContentEl && "value" in outlineContentEl
    ? outlineContentEl.value
    : project?.outline || "";
  return extractOutlineDraftBlocks(markdown) as OutlineDraftBlock[];
}

function selectedOutlineDraftBlock(project: ProjectRecord | null = getActiveProject()): OutlineDraftBlock | null {
  const blocks = outlineDraftBlocksFromDom(project);
  const rawIndex = Number(draftSectionSelectEl?.value || 0);
  const index = Math.max(0, Math.min(blocks.length - 1, Number.isFinite(rawIndex) ? rawIndex : 0));
  return blocks[index] || blocks[0] || null;
}

// Section Drafts' picker, label and size cell, its navigation and its
// read-only rule are the Section Drafts window, TypeScript since stack plan P3:
// apps/desktop/app/windows/windows/section-drafts/. The record layer
// (syncDraftsFromProjectOutline, selectEnsuredDraftRef, draftMatchesSection)
// and the commands that write a section stay here.

function draftMatchesSection(draft?: DraftRecord | null, sectionTitle?: string, sectionIndex: number | null = null): boolean {
  const normalized = String(sectionTitle || "").trim();
  if (!normalized || !draft) return false;

  const draftSourceTitle = String(draft.sourceOutlineSection || draft.sectionTitle || draft.title || "").trim();
  const hasMatchingIndex = Number.isFinite(Number(sectionIndex))
    && Number.isFinite(Number(draft.sourceOutlineIndex))
    && Number(draft.sourceOutlineIndex) === Number(sectionIndex);
  if (hasMatchingIndex && draftSourceTitle === normalized) return true;
  if (Number.isFinite(Number(sectionIndex)) && Number.isFinite(Number(draft.sourceOutlineIndex))) return false;

  return [draft.sourceOutlineSection, draft.sectionTitle, draft.title]
    .some((value) => String(value || "").trim() === normalized);
}

function ensureDraftForSection(sectionTitle: string = selectedOutlineSectionTitle(), options: SectionDraftSeed = {}): WritingDraft | null {
  const project = getActiveProject();
  if (!project) return null;

  const title = String(sectionTitle || "").trim() || tr("manual_draft_title");
  if (!project.drafts) project.drafts = [];
  const sourceOutlineIndex = Number.isFinite(Number(options.sourceOutlineIndex))
    ? Number(options.sourceOutlineIndex)
    : null;
  const sourceMarkdown = String(options.sourceMarkdown || "").trim();
  const sourceBody = String(options.body || "").trim();

  const existingIndex = project.drafts.findIndex((draft) => draftMatchesSection(draft, title, sourceOutlineIndex));
  const existingDraft: WritingDraft | null | undefined = existingIndex >= 0 ? project.drafts[existingIndex] : null;
  if (existingDraft) {
    assignSelectedDraftIndex( existingIndex);
    if (sourceOutlineIndex !== null) existingDraft.sourceOutlineIndex = sourceOutlineIndex;
    if (sourceMarkdown) existingDraft.sourceMarkdown = sourceMarkdown;
    if (options.seedBody && sourceBody && !String(existingDraft.body || "").trim()) {
      existingDraft.body = sourceBody;
      existingDraft.updatedAt = new Date().toISOString();
    }
    return existingDraft;
  }

  const now = new Date().toISOString();
  const draft: WritingDraft = {
    id: crypto.randomUUID(),
    title,
    sectionTitle: title,
    sourceType: "outline-section",
    sourceOutlineSection: title,
    sourceOutlineIndex,
    sourceMarkdown,
    usedClips: [],
    body: options.seedBody ? sourceBody : "",
    createdAt: now,
    updatedAt: now,
    insertedAt: null,
    insertedFileId: null,
    insertedFileName: "",
  };
  project.drafts.push(draft);
  assignSelectedDraftIndex( project.drafts.length - 1);
  project.flowState = { ...(project.flowState || {}), drafting: true };
  project.updatedAt = now;
  saveF();
  return draft;
}

function ensureDraftForOutlineBlock(block: OutlineDraftBlock | null | undefined, options: { seedBody?: boolean } = {}): WritingDraft | null {
  if (!block) return null;
  const draft = ensureDraftForSection(block.title, {
    body: block.body,
    sourceMarkdown: block.sourceMarkdown,
    sourceOutlineIndex: block.sourceOutlineIndex,
    seedBody: options.seedBody === true,
  });
  if (draft) {
    draft.hkrrIntent = block.hkrrIntent || "";
    draft.hkrrNote = block.hkrrNote || "";
  }
  return draft;
}

function ensureDraftsForOutlineBlocks(blocks: OutlineDraftBlock[], options: { seedBody?: boolean } = {}) {
  const project = getActiveProject();
  if (!project) return [];

  return (normalizeOutlineDraftBlocks(blocks) as OutlineDraftBlock[]).map((block, index) => {
    const draft = ensureDraftForOutlineBlock({
      ...block,
      sourceOutlineIndex: Number.isFinite(Number(block.sourceOutlineIndex)) ? Number(block.sourceOutlineIndex) : index,
    }, options);
    return draft ? { block, draft, index: project.drafts!.indexOf(draft) } : null;
  }).filter(Boolean);
}

function isOutlineLinkedDraft(draft: DraftRecord | null | undefined): boolean {
  if (!draft) return false;
  return draft.sourceType === "outline-section"
    || Number.isFinite(Number(draft.sourceOutlineIndex))
    || Boolean(draft.sourceOutlineSection)
    || Boolean(draft.sourceMarkdown);
}

// Ids arrive when the text becomes sections. Not on every keystroke, which
// would fight the caret; not never, which was the bug. A focused Outline is
// left alone entirely -- stamping `{#a7f3c1}` into a heading the writer is
// still typing puts characters under their cursor.
//
// This focus test asks WHEN to stamp, not WHO owns the text: it only ever
// declines to add ids, and it never lets one surface's copy over-write
// another's. Ownership is decided by the phase and by
// outlineFieldIsRecordSource / selectedDraftFieldIsRecordSource below.
function stampOutlineSectionIds(project: ProjectRecord | null | undefined): boolean {
  if (!project) return false;
  if (outlineContentEl && "value" in outlineContentEl && document.activeElement === outlineContentEl) return false;

  const source = currentOutlineMarkdown(project);
  if (typeof source !== "string" || !source.trim()) return false;

  const stamped = ensureMarkdownSectionIds(source);
  if (!stamped.changed) return false;

  project.outline = stamped.markdown;
  if (outlineContentEl && "value" in outlineContentEl) {
    outlineContentEl.value = stamped.markdown;
    outlineContentEl.dispatchEvent(new Event("input", { bubbles: true }));
  }
  return true;
}

function syncDraftsFromProjectOutline(project: ProjectRecord | null = getActiveProject(), { preserveCurrentDraft = false } = {}) {
  if (!project) return [];

  const previousDrafts = Array.isArray(project.drafts) ? project.drafts : [];
  const currentDraft = preserveCurrentDraft && selectedDraftIndex >= 0 ? previousDrafts[selectedDraftIndex] : null;
  const reusableDrafts: WritingDraft[] = previousDrafts.filter(isOutlineLinkedDraft);
  const manualDrafts = previousDrafts.filter((draft) => !isOutlineLinkedDraft(draft));
  const now = new Date().toISOString();
  stampOutlineSectionIds(project);
  const blocks = normalizeOutlineDraftBlocks(getProjectOutlineDraftBlocks(project)) as OutlineDraftBlock[];
  // One section, one record. Without this a draft already claimed by id could
  // be claimed again by a later block's title, and two sections would share it.
  const claimed = new Set<WritingDraft>();

  const linkedDrafts = blocks.map((block, blockIndex) => {
    const sourceIndex = Number.isFinite(Number(block.sourceOutlineIndex)) ? Number(block.sourceOutlineIndex) : blockIndex;
    // The id first, because it is the only one of these that is an answer
    // rather than a guess. Title and position stay as the fallback for
    // sections written before ids existed.
    const blockId = String(block.id || "");
    const free = (draft: WritingDraft) => !claimed.has(draft);
    const reusable = (blockId && reusableDrafts.find((draft) => free(draft) && String(draft.sectionId || "") === blockId))
      || reusableDrafts.find((draft) => free(draft)
        && Number(draft.sourceOutlineIndex) === sourceIndex
        && String(draft.sourceOutlineSection || draft.sectionTitle || draft.title || "").trim() === block.title)
      || reusableDrafts.find((draft) => free(draft) && Number(draft.sourceOutlineIndex) === sourceIndex)
      || reusableDrafts.find((draft) => free(draft)
        && String(draft.sourceOutlineSection || draft.sectionTitle || draft.title || "").trim() === block.title);
    if (reusable) claimed.add(reusable);

    const draft: WritingDraft = reusable || {
      id: crypto.randomUUID(),
      usedClips: [],
      createdAt: now,
      insertedAt: null,
      insertedFileId: null,
      insertedFileName: "",
    };

    draft.title = block.title;
    draft.sectionTitle = block.title;
    draft.sectionId = blockId || draft.sectionId || "";
    draft.sourceType = "outline-section";
    draft.sourceOutlineSection = block.title;
    draft.sourceOutlineIndex = sourceIndex;
    draft.sourceMarkdown = block.sourceMarkdown;
    draft.hkrrIntent = block.hkrrIntent || "";
    draft.hkrrNote = block.hkrrNote || "";
    if (!(preserveCurrentDraft && draft === currentDraft)) draft.body = block.body;
    draft.updatedAt = draft.updatedAt || now;
    return draft;
  });

  const drafts = [...linkedDrafts, ...manualDrafts];
  project.drafts = drafts;

  const currentIndex = currentDraft ? drafts.indexOf(currentDraft) : -1;
  if (currentIndex >= 0) {
    assignSelectedDraftIndex( currentIndex);
  } else if (linkedDrafts.length) {
    const preferredIndex = Number(draftSectionSelectEl?.value || 0);
    assignSelectedDraftIndex( Math.max(0, Math.min(linkedDrafts.length - 1, Number.isFinite(preferredIndex) ? preferredIndex : 0)));
  } else {
    assignSelectedDraftIndex( drafts.length ? 0 : -1);
  }

  const refs = linkedDrafts.map((draft, index) => ({
    block: blocks[index],
    draft,
    index: drafts.indexOf(draft),
  }));
  return refs;
}

// One record, two projections, and no focus test between them.
//
// In the drafting phase `project.outline` is the record. The Outline field and
// the Section Draft field are both views of it, and both write into it on
// every keystroke (see wireup.js: each input handler calls savePipelineData).
// A projection must therefore answer "has the record moved away from what THIS
// surface put into it", and `document.activeElement` answers a different
// question. It answered it wrongly in both directions, and both were recorded
// in the running app:
//
//   - The caret sits in the Outline while an AI command rewrites a section.
//     The Outline was refused its refresh for holding focus, so its field kept
//     the previous revision; the writer's next keystroke there wrote that
//     revision back and the rewritten section was gone.
//   - The caret sits in a Section Draft while the record moves (an Outline
//     edit, an AI rewrite, the manuscript handing the pen back). Same refusal,
//     same loss in the other direction.
//
// So: a projection follows the record wherever the caret is, and it keeps the
// caret where the writer left it.
function projectRecordIntoWritingSurface(element: HTMLTextAreaElement | null | undefined, text: string): boolean {
  if (!element || !("value" in element) || element.value === text) return false;
  const focused = document.activeElement === element;
  const start = focused ? Number(element.selectionStart) : NaN;
  const end = focused ? Number(element.selectionEnd) : NaN;
  element.value = text;
  if (focused && Number.isFinite(start) && typeof element.setSelectionRange === "function") {
    const limit = String(text || "").length;
    element.setSelectionRange(Math.min(start, limit), Math.min(Number.isFinite(end) ? end : start, limit));
  }
  // The glyphs a writer reads are painted by the markdown highlight overlay,
  // not by the textarea -- the textarea's own text is transparent (50-apps.css
  // ".mde-surface > .mde-input"). That overlay repaints on input events, and a
  // programmatic value write fires none, so without this the record lands in
  // the field while the page keeps showing the text it replaced. A projection
  // nobody can see is a projection that did not happen.
  if (typeof mdeRepaintHighlight === "function") mdeRepaintHighlight(element);
  return true;
}

// The Outline field is the ORIGIN of the record whenever its own text, trimmed,
// is the record: window.AISystem6ProjectDisk.setProjectOutlineMarkdown stores `String(markdown).trim()`, so
// a field the writer is typing into legitimately differs from the record by the
// whitespace around it. Refreshing on that difference would delete the newline
// the writer just pressed at the end of the document, and would refill an
// outline they just emptied with a placeholder section -- the "## New Section"
// failure this route already met once. Any OTHER difference means the record
// moved somewhere else, and the field must follow it.
function outlineFieldIsRecordSource(project: ProjectRecord | null = getActiveProject()): boolean {
  if (!outlineContentEl || !("value" in outlineContentEl)) return false;
  return String(outlineContentEl.value || "").trim() === String(project?.outline || "").trim();
}

function syncOutlineDomFromProject(project: ProjectRecord | null = getActiveProject()): void {
  if (!project || !outlineContentEl) return;
  const nextOutline = project.outline || serializeOutlineSections(getProjectOutlineSections(project));
  if (!outlineFieldIsRecordSource(project)) projectRecordIntoWritingSurface(outlineContentEl, nextOutline);
  refreshTeachTextSurfacePreview("outline");
  // The list is a view of the same string, so it follows it. Without this the
  // tree keeps showing the sections of whichever project was open before.
  if (typeof outlineTreeIsOpen === "function" && outlineTreeIsOpen()) renderOutlineTree(project);
  if (typeof outlineCardsIsOpen === "function" && outlineCardsIsOpen()) renderOutlineCards(project);
  restoreLinkedManuscriptScroll();
}

// What syncProjectOutlineToTeachText last wrote into the manuscript field, and
// for which project. This is the only reliable answer to "are these characters
// mine or the writer's": the document status is a display value that says
// "modified" for a manuscript nobody has typed in yet.
let lastProjectedManuscript: { projectId: string | null; text: string | null } = { projectId: null, text: null };

function syncProjectOutlineToTeachText(project: ProjectRecord | null = getActiveProject(), options: { ai?: boolean; markModified?: boolean; open?: boolean; focusPreview?: boolean } = {}): boolean {
  if (!project || !teachTextBodyInput) return false;
  if (typeof activateTeachTextManuscriptTab === "function") {
    // Background sync only prepares the manuscript (tab and content). It must
    // not open, raise or hide a window: revealing a hidden TeachText here ran
    // through window.AISystem6WindowManager.openWindow's summoned-window pass, which hid the DocMap the
    // writer had just summoned and dropped focus to <body>.
    activateTeachTextManuscriptTab({ focus: false, revealWindow: false });
  } else {
    assignTeachTextDocumentRole( "manuscript");
  }

  const markdown = project.outline || serializeOutlineSections(getProjectOutlineSections(project));
  const title = markdownDocumentTitle(markdown) || tr("untitled");
  project.manuscriptLinkedToOutline = true;
  setTeachTextWorkflowState(options.ai === true ? "ai" : "draft");
  if (teachTextFileLabel !== "ai") assignTeachTextFileLabel( "draft");
  if (options.ai === true) assignTeachTextFileLabel( "ai");
  // This line overwrites what the writer can see, so it must never discard
  // work. A person wrote 98 words, pressed To Review, and watched them become
  // "## New Section" before the command's own dialog appeared. The guard on
  // the caller reads document.activeElement — and a route command BLURS the
  // editor before it runs, which .claude/rules/writing-route-internals.md
  // already names as the way a focus-based selector silently rewrites the
  // previous article. The guard belongs here, at the write, where the bytes
  // about to be lost can be seen.
  //
  // The question is whether these characters are this function's own
  // projection or somebody's writing, and the document status cannot answer
  // it. `dataset.statusKey` is a DISPLAY value: setTeachTextStatus shows an
  // intended "saved" as "unsaved" while a desk-record conflict stands
  // (the TeachText window), a manuscript tab with no file on disk starts
  // at "modified" while it holds nothing of the writer's
  // (the TeachText window's loadTeachTextTabState), and this function sets
  // "modified" itself on its way out. Reading it made the drafting phase
  // refuse its own refresh: the manuscript is the read-only projection there,
  // so the writer typed in Section Drafts and the manuscript silently froze
  // on stale text -- which "To Manuscript" then writes back over the newer
  // sections, turning the guard into the next data loss.
  //
  // So remember what was last projected and compare. A body that still equals
  // it is a clean projection and may be refreshed; a body that has moved away
  // from it holds work no sync may discard; an empty paper is always filled.
  // The record is keyed by project, so another project's text can never be
  // mistaken for this one's projection.
  if (teachTextBodyInput.value !== markdown) {
    const projected = lastProjectedManuscript.projectId === project.id
      ? lastProjectedManuscript.text
      : null;
    const holdsUnsavedWriting = teachTextBodyInput.value.trim()
      && teachTextBodyInput.value !== projected;
    if (holdsUnsavedWriting) {
      if (typeof setStatus === "function") setStatus(tr("manuscript_sync_kept_your_text"));
      return false;
    }
    teachTextBodyInput.value = markdown;
  }
  lastProjectedManuscript = { projectId: project.id, text: markdown };
  applyManuscriptEditability();
  if (teachTextPreviewEl && !teachTextPreviewEl.classList.contains("is-hidden")) {
    syncTeachTextPreview({ force: true });
  }
  restoreLinkedManuscriptScroll();
  if (teachTextNameInput) teachTextNameInput.value = title;
  if (typeof syncTeachTextWindowTitle === "function") syncTeachTextWindowTitle();
  updateQuestionSheetManuscriptTitle(project);
  if (typeof updateReviewDeskStatusTitle === "function") updateReviewDeskStatusTitle();
  if (options.markModified !== false) setTeachTextStatus("modified");
  updateTeachTextBoundaries();
  updateTeachTextTranslateButton();
  updateTeachTextBilingualExportButton();
  updateTeachTextDeskState();
  scheduleTeachTextTabSave();
  if (options.open) {
    window.AISystem6WindowManager.openWindow("teachText");
    requestAnimationFrame(() => {
      if (teachTextPipelineLabel()) {
        showTeachTextPreview({ focus: options.focusPreview === true, preserveScroll: false });
        restoreLinkedManuscriptScroll();
      } else {
        teachTextBodyInput.focus();
      }
    });
  }
  return true;
}

function shouldSyncProjectOutlineAsManuscript(project: ProjectRecord | null = getActiveProject()): boolean {
  if (!project) return false;
  if (typeof isTeachTextManuscriptRole === "function" && !isTeachTextManuscriptRole()) return false;
  if (!teachTextPipelineLabel()) return false;
  if (project.manuscriptLinkedToOutline) return true;
  const sections = getMeaningfulOutlineSections(getProjectOutlineSections(project));
  if (sections.length > 0) return true;
  const markdown = String(project.outline || "").trim();
  return Boolean(markdown && !isPlaceholderOutlineSection(markdown.replace(/^#{1,6}\s+/, "")));
}

function syncLinkedTeachTextFromProject(project: ProjectRecord | null = getActiveProject()): boolean {
  if (!shouldSyncProjectOutlineAsManuscript(project)) return false;
  if (document.activeElement === teachTextBodyInput) return false;
  return syncProjectOutlineToTeachText(project, { markModified: false });
}

function previewLinkedTeachTextManuscript({ focus = false } = {}) {
  if (!teachTextPipelineLabel()) return false;
  if (!shouldSyncProjectOutlineAsManuscript()) return false;
  showTeachTextPreview({ focus, preserveScroll: false });
  restoreLinkedManuscriptScroll();
  return true;
}

let linkedManuscriptScrollSyncing = false;

function clampScrollRatio(value: unknown): number {
  const number = Number(value);
  if (!Number.isFinite(number)) return 0;
  return Math.max(0, Math.min(1, number));
}

function scrollRatioForElement(element: Element | null | undefined): number {
  if (!element) return 0;
  const maxScroll = Math.max(0, element.scrollHeight - element.clientHeight);
  if (!maxScroll) return 0;
  return clampScrollRatio(element.scrollTop / maxScroll);
}

function setElementScrollRatio(element: Element | null | undefined, ratio: number | undefined): void {
  if (!element) return;
  const maxScroll = Math.max(0, element.scrollHeight - element.clientHeight);
  element.scrollTop = Math.round(maxScroll * clampScrollRatio(ratio));
}

function linkedManuscriptScrollElements() {
  return [
    outlineContentEl,
    outlinePreviewEl,
    teachTextBodyInput,
    teachTextPreviewEl,
  ].filter(Boolean);
}

function linkedManuscriptScrollEnabled(project: ProjectRecord | null = getActiveProject()): boolean {
  return Boolean(project && teachTextPipelineLabel() && shouldSyncProjectOutlineAsManuscript(project));
}

function saveLinkedManuscriptScrollRatio(ratio: number, source: string): boolean {
  const project = getActiveProject();
  if (!project || !linkedManuscriptScrollEnabled(project)) return false;
  project.manuscriptViewState = {
    ...(project.manuscriptViewState || {}),
    scrollRatio: clampScrollRatio(ratio),
    scrollSource: source,
    updatedAt: new Date().toISOString(),
  };
  project.updatedAt = new Date().toISOString();
  saveF();
  return true;
}

function applyLinkedManuscriptScrollRatio(ratio: number | undefined, { except = null }: { except?: Element | null; } = {}) {
  linkedManuscriptScrollSyncing = true;
  linkedManuscriptScrollElements().forEach((element) => {
    if (element !== except) setElementScrollRatio(element, ratio);
  });
  requestAnimationFrame(() => {
    linkedManuscriptScrollSyncing = false;
  });
}

function syncLinkedManuscriptScrollFrom(element: HTMLElement | null | undefined, source: string = "manuscript"): void {
  if (linkedManuscriptScrollSyncing || !element) return;
  const ratio = scrollRatioForElement(element);
  if (!saveLinkedManuscriptScrollRatio(ratio, source)) return;
  applyLinkedManuscriptScrollRatio(ratio, { except: element });
}

function restoreLinkedManuscriptScroll() {
  const project = getActiveProject();
  if (!project || !linkedManuscriptScrollEnabled(project)) return;
  const ratio = (project.manuscriptViewState as { scrollRatio?: number; } | undefined)?.scrollRatio; // stored view state
  if (!Number.isFinite(Number(ratio))) return;
  requestAnimationFrame(() => applyLinkedManuscriptScrollRatio(ratio));
}

// Whether the selected Section Draft's field is the ORIGIN of the record's
// copy of that section. updateProjectOutlineFromSelectedDraft assigns
// `draft.body` straight from this field, so the two agree exactly while this
// surface is the one writing -- there is no trim gap here, unlike the Outline.
// A difference can therefore only mean the record moved somewhere else.
function selectedDraftFieldIsRecordSource(project: ProjectRecord | null = getActiveProject()): boolean {
  const draft = selectedDraftIndex >= 0 ? project?.drafts?.[selectedDraftIndex] : null;
  if (!draft || !draftBodyInput || !("value" in draftBodyInput)) return false;
  return String(draftBodyInput.value || "") === String(draft.body || "");
}

function syncDraftDomFromProject(project: ProjectRecord | null = getActiveProject()): void {
  const draft = selectedDraftIndex >= 0 ? project?.drafts?.[selectedDraftIndex] : null;
  if (!draft || !draftBodyInput) return;
  // No focus test -- see projectRecordIntoWritingSurface. A caret parked here
  // used to hold this field one revision behind the record, and its next
  // keystroke wrote the stale copy back over the record.
  projectRecordIntoWritingSurface(draftBodyInput, draft.body || "");
  refreshTeachTextSurfacePreview("sectionDrafts");
}

function updateProjectOutlineFromSelectedDraft(project: ProjectRecord | null = getActiveProject()): string[] {
  const draft: WritingDraft | null | undefined = selectedDraftIndex >= 0 ? project?.drafts?.[selectedDraftIndex] : null;
  if (!project || !draft) return getProjectOutlineSections(project);

  const sourceOutlineIndex = Number.isFinite(Number(draft.sourceOutlineIndex))
    ? Number(draft.sourceOutlineIndex)
    : Number(draftSectionSelectEl?.value || 0);
  const nextBody = draftBodyInput?.value || "";
  const metadata = outlineHkrrMetadataMarkdown(draft.hkrrIntent || "", draft.hkrrNote || "");
  const nextOutline = replaceOutlineDraftBlockBody(project.outline || "", sourceOutlineIndex, [metadata, nextBody].filter(Boolean).join("\n"));
  const sections = window.AISystem6ProjectDisk.setProjectOutlineMarkdown(project, nextOutline) as string[];
  const blocks = getProjectOutlineDraftBlocks(project) as OutlineDraftBlock[];
  const block = blocks[sourceOutlineIndex];
  const now = new Date().toISOString();
  draft.body = nextBody;
  draft.updatedAt = now;
  if (block) {
    draft.title = block.title;
    draft.sectionTitle = block.title;
    draft.sectionId = block.id || draft.sectionId || "";
    draft.sourceOutlineSection = block.title;
    draft.sourceOutlineIndex = block.sourceOutlineIndex;
    draft.sourceMarkdown = block.sourceMarkdown;
    draft.hkrrIntent = block.hkrrIntent || draft.hkrrIntent || "";
    draft.hkrrNote = block.hkrrNote || draft.hkrrNote || "";
  }
  syncDraftsFromProjectOutline(project, { preserveCurrentDraft: true });
  syncOutlineDomFromProject(project);
  syncLinkedTeachTextFromProject(project);
  return sections;
}

function currentSectionDraftContext({ ensureDraft = false, seedBody = false } = {}) {
  const project = getActiveProject();
  if (!project) return null;

  const block = selectedOutlineDraftBlock(project);
  if (!block) return null;

  const draft: WritingDraft | null | undefined = ensureDraft
    ? ensureDraftForOutlineBlock(block, { seedBody })
    : (selectedDraftIndex >= 0 ? project.drafts?.[selectedDraftIndex] : null) || ensureDraftForOutlineBlock(block, { seedBody });
  if (!draft) return null;

  return {
    project,
    block,
    draft,
    title: block.title || draft.title || draft.sectionTitle || tr("manual_draft_title"),
    outlineMarkdown: block.sourceMarkdown || "",
    outlineBody: block.body || "",
    body: draftBodyInput?.value ?? draft.body ?? "",
  };
}

async function applySectionDraftMarkdown(markdown: string, { append = false, ai = false, statusKey = "saved", targetSnapshot = null }: { append?: boolean; ai?: boolean; statusKey?: string; targetSnapshot?: SectionDraftTarget | null; } = {}): Promise<boolean> {
  if (targetSnapshot && !sectionDraftTargetMatches(targetSnapshot)) return false;
  const context = currentSectionDraftContext({ ensureDraft: true });
  if (!context || !draftBodyInput) {
    setStatus(tr("section_draft_needs_section"));
    window.AISystem6WindowManager.openWindow("outline");
    return false;
  }

  const clean = stripRebuildMarkdownFence(String(markdown || "")).trim();
  if (!clean) return false;

  const current = String(draftBodyInput.value || context.draft.body || "").trimEnd();
  const nextBody = append
    ? [current, clean].filter(Boolean).join("\n\n---\n\n")
    : clean;

  // The section's editor has to be on screen for its own Undo to take the
  // acceptance back as one step.
  if (ai) window.AISystem6WindowManager.openWindow("sectionDrafts");
  AISystem6DeskUndo.replaceText(draftBodyInput, nextBody);
  context.draft.body = nextBody;
  context.draft.updatedAt = new Date().toISOString();
  if (ai) markTeachTextAiAssisted();
  updateProjectOutlineFromSelectedDraft(context.project);
  syncLinkedTeachTextFromProject(context.project);
  updateDraftVoiceStats(nextBody);
  refreshTeachTextSurfacePreview("sectionDrafts");

  // A model answer that lands here but never reaches the disk is a paid
  // answer lost, so it is captured as a recoverable revision before the
  // desk-record save is even attempted. createDocumentRevision writes
  // through its own keyval key, independent of the desk-record fence below,
  // so the answer survives whatever that fence decides.
  if (ai && typeof createDocumentRevision === "function") {
    await Promise.resolve(createDocumentRevision({
      documentId: context.draft.id,
      body: nextBody,
      origin: "model",
      operation: "section-draft",
    })).catch((error: unknown) => {
      console.warn("Could not record a recovery version of this AI section draft.", error);
    });
  }

  const saved = await saveF();
  updateFlowGuideChecklist({ render: false });
  renderPipeline();
  window.AISystem6WindowManager.openWindow("sectionDrafts");
  // Never claim the record was written unless the durable save actually
  // landed - a status that says "drafted"/"saved" over a refused write is
  // exactly the lie System Integrity exists to stop telling.
  setStatus(saved ? tr(statusKey) : tr("section_draft_ai_unsaved_recovered"));
  requestAnimationFrame(() => draftBodyInput?.focus());
  return saved;
}

async function confirmAndApplySectionDraft(markdown: string, confirmKey: string, statusKey: string, targetSnapshot: SectionDraftTarget | null = null): Promise<boolean> {
  const context = currentSectionDraftContext();
  const target = targetSnapshot || (context ? captureSectionDraftTarget(context) : null);
  if (!target || !sectionDraftTargetMatches(target)) return false;
  const clean = stripRebuildMarkdownFence(String(markdown || "")).trim();
  if (!clean) return false;
  const result = await showSystemModal(tr(confirmKey, clean), "confirm", { confirmKey: "writing_apply_candidate", defaultAction: "cancel", reading: true });
  if (result !== "yes") {
    clearStatus();
    return false;
  }
  if (!sectionDraftTargetMatches(target)) return false;
  return applySectionDraftMarkdown(clean, { ai: true, statusKey, targetSnapshot: target });
}

function syncTeachTextToLinkedProjectMarkdown() {
  const project = getActiveProject();
  if (typeof isTeachTextManuscriptRole === "function" && !isTeachTextManuscriptRole()) return;
  if (!shouldSyncProjectOutlineAsManuscript(project) || !teachTextBodyInput) return;

  const sections = window.AISystem6ProjectDisk.setProjectOutlineMarkdown(project, teachTextBodyInput.value) as string[];
  const title = linkedManuscriptTitle(project);
  if (teachTextNameInput) teachTextNameInput.value = title;
  if (typeof syncTeachTextWindowTitle === "function") syncTeachTextWindowTitle();
  updateQuestionSheetManuscriptTitle(project);
  if (typeof updateReviewDeskStatusTitle === "function") updateReviewDeskStatusTitle();
  syncDraftsFromProjectOutline(project);
  syncOutlineDomFromProject(project);
  syncDraftDomFromProject(project);
  if (project) {
    project.flowState = {
      ...(project.flowState || {}),
      outline: getMeaningfulOutlineSections(sections).length > 0,
      drafting: (project.drafts || []).some((draft) => (draft.body || draft.title || "").trim()),
    };
    project.updatedAt = new Date().toISOString();
  }
  saveF();
  updateFlowGuideChecklist({ render: false });
}

function markTeachTextAiAssisted() {
  const project = getActiveProject();
  setTeachTextWorkflowState("ai");
  assignTeachTextFileLabel( "ai");
  if (project) project.manuscriptLinkedToOutline = true;
  syncTeachTextLabelControl();
  syncPipelineLabelControls();
  updateTeachTextDeskState();
}

function selectEnsuredDraftRef<T extends { index: number }>(draftRefs: readonly T[], preferredIndex: number = 0): T | null | undefined {
  if (!draftRefs.length) return null;

  const index = Math.max(0, Math.min(draftRefs.length - 1, Number(preferredIndex) || 0));
  const ref = draftRefs[index] || draftRefs[0];
  if (ref && ref.index >= 0) assignSelectedDraftIndex( ref.index);
  return ref;
}

function ensureTeachTextSurfaceProject() {
  const activeProject = getActiveProject();
  if (activeProject) return activeProject;

  const selectedProject = getSelectedProject();
  if (selectedProject) {
    // The caller opens its own writing window next; resuming that disk's saved
    // scene here would close it again a tick later.
    switchProject(selectedProject.id, { resumeScene: false });
    return getActiveProject();
  }

  ensureActiveProject();
  assignIsProjectMounted( true);
  return getActiveProject();
}

// The Question Sheet window (its page and card deck, status cell, photo strip,
// card commit and opening) is TypeScript since stack plan P3:
// apps/desktop/app/windows/windows/question-sheet/. The sheet's grammar stays
// in core/question-sheet.js; the route commands stay here.

function openOutlineSurface() {
  const project = ensureTeachTextSurfaceProject();
  if (!project) {
    setStatus(tr("no_project_mounted"));
    window.AISystem6WindowManager.openWindow("projects");
    return;
  }

  renderPipeline();
  window.AISystem6WindowManager.openWindow("outline");
  requestAnimationFrame(() => outlineContentEl?.focus());
}

async function advanceQuestionSheetToOutline() {
  const project = ensureTeachTextSurfaceProject();
  if (!project) {
    setStatus(tr("no_project_mounted"));
    window.AISystem6WindowManager.openWindow("projects");
    return;
  }

  // Show progress before revision/save work so a slow advance is never silent.
  setStatus(tr("writing_phase_advancing"));
  if (typeof createDocumentRevision === "function") {
    try {
      await createDocumentRevision({ origin: "system", operation: "phase-advance" });
    } catch (error) {
      // The phase transition overwrites the Question Sheet's meaning as the
      // editable owner; without the revision it must not move forward.
      setStatus(currentLanguage === "zh"
        ? "无法保存阶段推进前的版本历史，未推进到大纲。"
        : "Could not save the pre-advance version history; the outline was not opened.");
      return;
    }
  }
  savePipelineData();
  await window.AISystem6StateStores?.writing.commit((draft) => {
    const activeId = getActiveProject()?.id;
    const project = draft.projects.find((item) => item.id === activeId);
    if (project) project.questionSheet = questionSheetBodyInput?.value || project.questionSheet || "";
  });
  renderPipeline();
  window.AISystem6WindowManager.openWindow("outline");
  const gap = typeof questionSheetFirstGap === "function"
    ? questionSheetFirstGap(project.questionSheet || "")
    : "";
  setStatus(gap
    ? `${tr("question_sheet_autosaved_to_outline")} ${tr(`question_sheet_gap_${gap}`)}`
    : tr("question_sheet_autosaved_to_outline"));
  requestAnimationFrame(() => outlineContentEl?.focus());
}

async function advanceOutlineToSectionDrafts() {
  const project = ensureTeachTextSurfaceProject();
  if (!project) {
    setStatus(tr("no_project_mounted"));
    window.AISystem6WindowManager.openWindow("projects");
    return;
  }

  setStatus(tr("writing_phase_advancing"));
  savePipelineData();
  const outlineSections = getMeaningfulOutlineSections(getProjectOutlineSections(project));
  if (!outlineSections.length) {
    setStatus(tr("outline_needs_content"));
    window.AISystem6WindowManager.openWindow("outline");
    requestAnimationFrame(() => outlineContentEl?.focus());
    return;
  }
  const preferredIndex = Number(draftSectionSelectEl?.value || 0);
  const draftRefs = syncDraftsFromProjectOutline(project);
  selectEnsuredDraftRef(draftRefs, Number.isFinite(preferredIndex) ? preferredIndex : 0);
  // Stepping forward into the drafting phase hands the pen back to the sections.
  project.manuscriptOwnsDraft = false;
  applyManuscriptEditability();
  renderPipeline();
  await window.AISystem6WindowManager.openWindow("sectionDrafts");
  // 起草台 = Section Drafts (editable owner) beside the read-only draft manuscript.
  // window.AISystem6WindowManager.openWindow's placement tail arranges the pair once the manuscript window opens.
  syncLinkedTeachTextFromProject(project);
  if (teachTextPipelineLabel()) {
    await window.AISystem6WindowManager.openWindow("teachText");
  }
  setStatus(tr("outline_autosaved_to_drafts"));
  if (typeof createDocumentRevision === "function") {
    // Awaited so a refused write is reported rather than left as an unhandled
    // promise. The step itself has already happened here, so it is not undone;
    // the writer is told the way back is missing.
    try {
      await createDocumentRevision({ origin: "system", operation: "phase-advance" });
    } catch (error) {
      setStatus(tr("phase_advance_version_history_failed"));
    }
  }
  requestAnimationFrame(() => draftBodyInput?.focus());
}

// 起草台 -> 正文: the drafted sections become one manuscript, and the pen moves
// with them. This is a route stop, not a shortcut into review: nothing is
// finalized, the file label still reads draft/AI Assisted, and the Review Desk
// stays shut until the writer asks for it from the manuscript.
async function advanceDraftsToManuscript() {
  const project = ensureTeachTextSurfaceProject();
  if (!project) {
    setStatus(tr("no_project_mounted"));
    window.AISystem6WindowManager.openWindow("projects");
    return;
  }

  savePipelineData();
  const outlineSections = getMeaningfulOutlineSections(getProjectOutlineSections(project));
  if (!outlineSections.length) {
    setStatus(tr("outline_needs_content"));
    window.AISystem6WindowManager.openWindow("sectionDrafts");
    requestAnimationFrame(() => draftBodyInput?.focus());
    return;
  }
  const draftBody = String(draftBodyInput?.value || "").trim();
  if (!draftBody) {
    setStatus(tr("draft_needs_content"));
    window.AISystem6WindowManager.openWindow("sectionDrafts");
    requestAnimationFrame(() => draftBodyInput?.focus());
    return;
  }

  // The writer may arrive here while a scratch tab is still the active
  // TeachText tab. Activate the manuscript and fill its projection explicitly
  // before handing over ownership; a role-based background sync can skip it.
  if (!syncProjectOutlineToTeachText(project)) return;
  const outlineAtAdvance = project.outline;
  const bodyAtAdvance = teachTextBodyInput.value;
  const tabId = typeof getActiveDocumentTab === "function" ? getActiveDocumentTab("teachText")?.id : null;
  if (typeof createDocumentRevision === "function") {
    // Awaited, and it can refuse. This is the writer's way back from a phase
    // that hands the pen to another surface; taking the step without it is the
    // same silence advanceQuestionSheetToOutline already refuses. Unawaited,
    // its rejection was an unhandled promise nobody ever saw.
    try {
      await createDocumentRevision({ origin: "system", operation: "phase-advance" });
    } catch (error) {
      setStatus(tr("phase_advance_needs_version_history"));
      return;
    }
  }
  if (getActiveProject()?.id !== project.id || project.outline !== outlineAtAdvance
    || teachTextBodyInput.value !== bodyAtAdvance
    || (tabId && getActiveDocumentTab("teachText")?.id !== tabId)) {
    setStatus(tr("writing_step_changed"));
    return;
  }
  project.manuscriptOwnsDraft = true;
  project.updatedAt = new Date().toISOString();
  applyManuscriptEditability();
  saveF();
  renderPipeline();
  if (typeof activateTeachTextManuscriptTab === "function") {
    activateTeachTextManuscriptTab({ focus: false });
  }
  // The manuscript is the destination, so on a phone it owns the screen instead
  // of staying a hidden preview behind Section Drafts.
  assignMobileManuscriptForegroundRequested( true);
  await window.AISystem6WindowManager.openWindow("teachText");
  hideTeachTextPreviewForManuscriptEditing();
  setStatus(tr("drafts_autosaved_to_manuscript"));
  requestAnimationFrame(() => teachTextBodyInput?.focus());
}

// 正文 -> 审校台: hand the finished manuscript into the review phase. Reuses the
// existing finalize flow (confirm + save + relink) via setTeachTextFileLabel,
// which pairs the Review Desk beside the finalized manuscript.
async function advanceManuscriptToReview() {
  const project = ensureTeachTextSurfaceProject();
  if (!project) {
    setStatus(tr("no_project_mounted"));
    window.AISystem6WindowManager.openWindow("projects");
    return;
  }

  if (typeof teachTextReviewLabel === "function" && teachTextReviewLabel()) {
    // Already finalized: this is a way back to the desk, not a second finalize.
    if (typeof openReviewDesk === "function") openReviewDesk("style");
    setStatus(tr("review_desk_reopened"));
    return;
  }
  if (!teachTextBodyInput?.value.trim()) {
    setStatus(tr("review_desk_requires_final"));
    await window.AISystem6WindowManager.openWindow("teachText");
    requestAnimationFrame(() => teachTextBodyInput?.focus());
    return;
  }

  // ASK FIRST. savePipelineData() used to run at the top of this command, four
  // record writes deep, and the dialog that finalizes the document appeared
  // afterwards -- so a writer who pressed Cancel had already had their Outline
  // rebuilt and stamped ("## New Section {#75c36d}") by a command they refused.
  // A refused command writes NOTHING AT ALL
  // (.claude/rules/writing-route-internals.md); a confirmation the writer has
  // not answered yet is a refusal.
  //
  // The question belongs to setTeachTextFileLabel's finalize, so it is asked
  // with that same words and handed forward as already answered rather than
  // asked twice.
  setStatus(tr("writing_phase_advancing"));
  const confirmed = await showSystemModal(tr("final_label_confirm"), "confirm");
  if (confirmed !== "yes") {
    setStatus(tr("review_desk_requires_final"));
    return;
  }

  savePipelineData();
  if (typeof createDocumentRevision === "function") {
    // Awaited: setTeachTextFileLabel below writes its own "save" revision to
    // the same document moments later (saveTextDocument's own
    // createDocumentRevision call). Firing this one and moving on let the two
    // writes to one keyval record race each other -- the route command
    // racing its own save -- instead of landing in the order the history
    // means to record: phase-advance, then the label's save.
    try {
      await createDocumentRevision({ origin: "system", operation: "phase-advance" });
    } catch (error) {
      console.warn("Could not record the phase-advance revision.", error);
    }
  }
  await window.AISystem6WindowManager.openWindow("teachText");
  if (typeof setTeachTextFileLabel === "function") {
    await setTeachTextFileLabel("final", { persist: true, confirmed: true });
  }
}

// The way back out of the manuscript phase. Ownership returns to the sections,
// so the writer is never stuck looking at a read-only Section Drafts window with
// no command that explains how to type in it again.
async function returnDocumentToSectionDrafts() {
  const project = ensureTeachTextSurfaceProject();
  if (!project) {
    setStatus(tr("no_project_mounted"));
    window.AISystem6WindowManager.openWindow("projects");
    return;
  }

  if (manuscriptPhase() !== "manuscript") {
    // A finalized manuscript is owned by the review phase; the way back out of
    // review is the document status control, not this command.
    setStatus(tr("manuscript_final_owns_document"));
    return;
  }

  savePipelineData();
  project.manuscriptOwnsDraft = false;
  project.updatedAt = new Date().toISOString();
  syncDraftsFromProjectOutline(project);
  syncDraftDomFromProject(project);
  applyManuscriptEditability();
  saveF();
  renderPipeline();
  await window.AISystem6WindowManager.openWindow("sectionDrafts");
  setStatus(tr("manuscript_returned_to_drafts"));
  requestAnimationFrame(() => draftBodyInput?.focus());
}

// Opening the manuscript to write in it must not leave the drafting preview on
// screen: the preview is the read-only projection this phase just replaced.
function hideTeachTextPreviewForManuscriptEditing() {
  if (!teachTextPreviewEl || teachTextPreviewEl.classList.contains("is-hidden")) return;
  if (typeof showTeachTextEditor === "function") showTeachTextEditor({ focus: false });
  else teachTextPreviewEl.classList.add("is-hidden");
}

async function openWritingFlowWindows() {
  const project = ensureTeachTextSurfaceProject();
  if (!project) {
    setStatus(tr("no_project_mounted"));
    window.AISystem6WindowManager.openWindow("projects");
    return;
  }

  savePipelineData();
  if (teachTextPipelineLabel()) {
    syncLinkedTeachTextFromProject(project);
  }
  const canOpen = await prepareFinderModeForApp(getWindowAppId("teachText"));
  if (!canOpen) return;
  const flowWindowNames = writingFlowWindowNames();
  for (const windowName of flowWindowNames) {
    await window.AISystem6WindowManager.openWindow(windowName, {
      skipFinderMode: true,
      skipPlacement: true,
      skipFocus: true,
    });
  }
  const writingFlowWindows = flowWindowNames
    .map((windowName) => AISystem6WindowManager.getWindow(windowName))
    .filter((win): win is HTMLElement => Boolean(win));
  // A phone presents one writing surface at a time through the mobile
  // full-screen shell. Desktop tiling writes inline left/top/width/height
  // frames that would override that shell (and leave a shaded window as an
  // off-screen bar), so the route skips tiling in portrait and lets the
  // focused surface own the screen.
  if (typeof isPortraitDocumentFlow === "function" && !isPortraitDocumentFlow()) {
    tileWindows(writingFlowWindows);
    requestAnimationFrame(() => tileWindows(writingFlowWindows));
  }
  window.AISystem6WindowManager.focusWindow(AISystem6WindowManager.getWindow("questionSheet"));
  // window.AISystem6WindowManager.focusWindow does not re-run the mobile foreground pass; without this the
  // last window opened by the loop above keeps the phone screen and the
  // focused Question Sheet stays hidden behind it.
  if (typeof syncMobileAppForeground === "function") {
    syncMobileAppForeground();
  }
  previewLinkedTeachTextManuscript();
  setStatus(tr("linked_writing_flow_opened"));
}

function writingFlowWindowNames() {
  return ["teachText", "questionSheet", "outline", "sectionDrafts"];
}

function updateOutlineSectionStatus(outlineSections?: readonly unknown[]): void {
  const sectionCount = Array.isArray(outlineSections) ? outlineSections.length : 0;
  const label = tr("outline_sections_count", sectionCount);
  const sheet = getActiveProject()?.questionSheet || "";
  const gap = typeof questionSheetFirstGap === "function" ? questionSheetFirstGap(sheet) : "";
  if (outlineStatusEl) paintDeskIsland("statusCell", outlineStatusEl, { text: String(gap ? `${label} · ${tr(`question_sheet_gap_${gap}`)}` : label) });
}

function estimateVoiceoverSeconds(text?: string): number {
  const body = String(text || "");
  // Bilibili narration is faster than classroom reading, but still leaves room for visual beats.
  const cjkCharsPerMinute = 240;
  const latinWordsPerMinute = 150;
  const cjk = body.match(/[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}\p{Script=Hangul}]/gu)?.length || 0;
  const latin = body
    .replace(/[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}\p{Script=Hangul}]/gu, " ")
    .match(/[\p{L}\p{N}]+/gu)?.length || 0;
  return Math.ceil((cjk / cjkCharsPerMinute + latin / latinWordsPerMinute) * 60);
}

function renderPipeline() {
  const project = getActiveProject();
  // Surfaces are about to be repopulated from project state; any stale
  // last-edited marker from a previous project no longer applies.
  lastEditedWritingSurface = null;
  if (!project) {
    questionSheetBodyInput.value = "";
    updateQuestionSheetCount(null);
    updateQuestionSheetManuscriptTitle(null);
    renderQuestionSheetPhotos();
    applyQuestionSheetView(null);
    if (outlineNotesEl) {
      outlineNotesEl.classList.add("is-hidden");
      outlineNotesEl.replaceChildren();
    }
    outlineContentEl.value = "";
    if (typeof outlineCardsIsOpen === "function" && outlineCardsIsOpen()) renderOutlineCards(null);
    updateOutlineSectionStatus([]);
    updateDraftVoiceStats("");
    renderDraftSectionSource([]);
    if (draftTitleInput) draftTitleInput.value = "";
    draftBodyInput.value = "";
    refreshAllTeachTextSurfacePreviews();
    readerTabsEl.classList.add("is-hidden");
    renderFlowProgress(null);
    renderClaimCheckSections();
    syncWritingRouteEmptyMarkers(null);
    return;
  }

  questionSheetBodyInput.value = project.questionSheet || "";
  updateQuestionSheetCount(project);
  updateQuestionSheetManuscriptTitle(project);
  renderQuestionSheetPhotos();
  applyQuestionSheetView(project);

  // currentOutlineMarkdown() (used inside syncDraftsFromProjectOutline via
  // stampOutlineSectionIds) trusts outlineContentEl.value as the live-editing
  // surface, which is correct while the writer is actually typing in THIS
  // project's outline. It has no way to tell "unsaved keystrokes" apart from
  // "whatever the previous project left behind": the first time renderPipeline
  // runs after a project switch (New Project, Restore from Backup, opening a
  // second project), the textarea still holds the OLD project's last-rendered
  // markdown, and stampOutlineSectionIds writes that stale text back into the
  // NEW project's own outline field, discarding its real content. Resyncing
  // the textarea from the project record here, before anything reads it back
  // out, closes the gap. The test is "is this field the record's own source"
  // (outlineFieldIsRecordSource), not "is the caret here": a caret parked in
  // the Outline used to make this resync skip, which is the very case the
  // paragraph above describes -- the previous project's markdown then reached
  // the new project's record.
  if (!outlineFieldIsRecordSource(project)) {
    projectRecordIntoWritingSurface(outlineContentEl, project.outline || "");
  }
  // Keep the selected draft's body only when this field is what produced it.
  // Asking whether the caret is here answers "keep the stale copy" for a caret
  // parked in a field the record has already moved past.
  syncDraftsFromProjectOutline(project, { preserveCurrentDraft: selectedDraftFieldIsRecordSource(project) });
  syncLinkedTeachTextFromProject(project);
  applyManuscriptEditability();
  const outlineSections = getProjectOutlineSections(project);
  updateOutlineSectionStatus(outlineSections);
  syncPipelineLabelControls();
  renderDraftSectionSource(outlineSections);
  if (outlineNotesEl) {
    outlineNotesEl.classList.toggle("is-hidden", !project.outlineCritique);
    outlineNotesEl.innerHTML = project.outlineCritique
      ? `<b>${escapeHtml(tr("outline_critique_note"))}</b><div>${markdownToSystemHtml(project.outlineCritique)}</div>`
      : "";
  }
  // Same rule again after the sections were re-derived. Unconditional here used
  // to swallow the newline the writer had just typed at the end of the
  // document, because the record is stored trimmed and this compared raw.
  if (!outlineFieldIsRecordSource(project)) {
    projectRecordIntoWritingSurface(outlineContentEl, project.outline || serializeOutlineSections(outlineSections));
  }
  // The tree is a view of outlineContentEl's string, same as the cards below -
  // without this an AI write that lands through renderPipeline (generate-
  // outline, rewrite, restructure) updates the raw Markdown but leaves the
  // tree/list view (the DEFAULT view - see storedOutlineView) showing
  // whatever it last rendered, sometimes the fresh project's own "New
  // Section" placeholder.
  if (typeof outlineTreeIsOpen === "function" && outlineTreeIsOpen()) renderOutlineTree(project);
  if (typeof outlineCardsIsOpen === "function" && outlineCardsIsOpen()) renderOutlineCards(project);
  restoreLinkedManuscriptScroll();

  // Ensure selectedDraftIndex is in bounds
  if (!project.drafts) project.drafts = [];
  if (selectedDraftIndex >= project.drafts.length) {
    assignSelectedDraftIndex( project.drafts.length > 0 ? 0 : -1);
  }
  syncDraftSectionSelection(project, outlineSections);

  if (project.drafts.length) {
    const selectedDraft = selectedDraftIndex >= 0 ? project.drafts[selectedDraftIndex] : null;
    if (selectedDraft) {
      if (draftTitleInput) draftTitleInput.value = selectedDraft.title || selectedDraft.sectionTitle || "";
      draftBodyInput.value = selectedDraft.body!; // a saved draft always carries its body
    }
  } else {
    if (draftTitleInput) draftTitleInput.value = "";
    draftBodyInput.value = "";
  }
  updateDraftVoiceStats(draftBodyInput.value);
  updateDraftSectionLabel(project);
  refreshAllTeachTextSurfacePreviews();

  // Reader Queue
  renderReaderTabs(project);

  const progress = getFlowProgress(project);
  project.flowState = { ...progress.states };
  renderFlowProgress(project, progress);
  renderClaimCheckSections();
  syncWritingRouteEmptyMarkers(project);
}

// Goal #2 batch A: surface data-empty the way DocMap/Searcher mark idle —
// empty is legal; chrome and balloons speak the reason.
function syncWritingRouteEmptyMarkers(project: ProjectRecord | null = getActiveProject()): void {
  const questionWin = typeof window.AISystem6WindowManager?.getWindow === "function" ? AISystem6WindowManager.getWindow("questionSheet") : document.querySelector('[data-window="questionSheet"]');
  const outlineWin = typeof window.AISystem6WindowManager?.getWindow === "function" ? AISystem6WindowManager.getWindow("outline") : document.querySelector('[data-window="outline"]');
  const draftsWin = typeof window.AISystem6WindowManager?.getWindow === "function" ? AISystem6WindowManager.getWindow("sectionDrafts") : document.querySelector('[data-window="sectionDrafts"]');
  const questionEmpty = !String(project?.questionSheet || questionSheetBodyInput?.value || "").trim();
  const outlineEmpty = getMeaningfulOutlineSections(getProjectOutlineSections(project || {})).length === 0;
  const draftEmpty = !String(draftBodyInput?.value || "").trim()
    && !(project?.drafts || []).some((draft) => String(draft?.body || "").trim());
  // Prefer set/removeAttribute: boot-VM / linkedom may lack toggleAttribute(force).
  const markEmpty = (win: Element | null, empty: boolean) => {
    if (!win) return;
    if (empty) win.setAttribute("data-empty", "");
    else win.removeAttribute("data-empty");
  };
  markEmpty(questionWin, questionEmpty);
  markEmpty(outlineWin, outlineEmpty);
  markEmpty(draftsWin, draftEmpty);
}

function cleanRebuildLine(line: string): string {
  return (line || "")
    .replace(/^\s{0,3}#{1,6}\s+/, "")
    .replace(/^\s*(?:[-*]|\d+[.)]|[一二三四五六七八九十]+[、.])\s*/, "")
    .replace(/\s+/g, " ")
    .trim();
}

function shortRebuildText(text?: string, max: number = 80): string {
  const clean = (text || "").replace(/\s+/g, " ").trim();
  if (clean.length <= max) return clean;
  return `${clean.slice(0, Math.max(0, max - 1)).trim()}...`;
}

function inferRebuildTitle(text?: unknown): string {
  const lines = ((text as string | undefined) || "").split(/\n+/).map(cleanRebuildLine).filter(Boolean);
  const title = lines.find((line) => line.length >= 4 && line.length <= 90) || lines[0] || tr("untitled_project");
  return shortRebuildText(title, 72);
}

function getReaderClipSummaries(limit: number = 6) {
  return getProjectScraps()
    .filter((scrap) => typeof finderLabelContextPolicy !== "function" || finderLabelContextPolicy(scrap).include)
    .filter((scrap: ProjectScrap) => scrap.source?.type === "reader-clip" || scrap.tags?.includes("reader-clip"))
    .slice(0, limit)
    .map((scrap: ProjectScrap, index) => ({
      id: scrap.id,
      ref: `C${index + 1}`,
      title: scrap.title || `${tr("reader")} ${index + 1}`,
      url: scrap.source?.url || "",
      site: scrap.source?.site || "",
    }));
}

function getReaderClipOutlineContext(limit: number = 6000): string {
  const clips = getProjectScraps()
    .filter((scrap) => typeof finderLabelContextPolicy !== "function" || finderLabelContextPolicy(scrap).include)
    .filter((scrap: ProjectScrap) => scrap.source?.type === "reader-clip" || scrap.tags?.includes("reader-clip"))
    .slice(0, 12);
  if (!clips.length) return "";

  return takeWithinBudget(
    clips,
    limit,
    (scrap: ProjectScrap, index: number) => [
      `[C${index + 1}] ${scrap.title}`,
      scrap.source?.site ? `Site: ${scrap.source.site}` : "",
      scrap.source?.url ? `URL: ${scrap.source.url}` : "",
      scrap.selectedText || scrap.body,
      scrap.context?.before || scrap.context?.after
        ? `Context: ${[scrap.context.before, scrap.context.after].filter(Boolean).join(" ... ")}`
        : "",
    ].filter(Boolean).join("\n")
  ).join("\n\n");
}

function validateSectionDraftContent(markdown: string): string {
  const content = stripRebuildMarkdownFence(markdown).trim();
  if (!content) return "";
  // A short paragraph, ordinary word or parallel list can be valid prose.
  // Reject leaked contract headings rather than declaring its quality/medium.
  if (/^#{1,6}\s*(?:输出规则|提示词说明|Output Rules|Prompt Instructions)\s*$/im.test(content)) {
    throw new Error(currentLanguage === "zh"
      ? "章节草稿混入了提示词说明。"
      : "Section draft contains prompt instructions.");
  }
  return content;
}

function validateSectionDraftAuthorLocks(markdown: string, contract: EditorialContract | null | undefined, existingBody: string): string {
  const locks = Array.isArray(contract?.locks) ? contract.locks : Object.entries(contract?.locks || {}).map(([target, value]) => ({ target, value }));
  for (const entry of locks) {
    const lock: Exclude<AuthorLock, string> = typeof entry === "string" ? { target: "text", value: entry } : entry;
    if ((["title", "sections", "sectionTitles"] as readonly (string | undefined)[]).includes(lock?.target)) continue;
    const value = lock?.exactText ?? lock?.value;
    // Locks in other sections do not need to be repeated in this section.
    if (typeof value === "string" && value && String(existingBody).includes(value) && !String(markdown).includes(value)) {
      throw new Error("author-lock-mismatch: a locked expression in this section changed.");
    }
  }
  return markdown;
}

async function draftOutlineSection(sectionTitle?: string): Promise<void> {
  const project = getActiveProject();
  if (!project) return;
  const context = currentSectionDraftContext({ ensureDraft: true, seedBody: true });
  if (!context) {
    setStatus(tr("section_draft_needs_section"));
    window.AISystem6WindowManager.openWindow("outline");
    return;
  }
  const targetSnapshot = captureSectionDraftTarget(context);
  const editorialContract = resolveWritingEditorialContract(project, { questions: project.questionSheet });
  const invocation = typeof createClioTaskInvocation === "function" ? createClioTaskInvocation({ userText: context.body, taskKind: "draft-section", projectId: project.id }) : null;
  let servedModel = "";
  const cleanSectionTitle = String(sectionTitle || context.title || "").trim() || tr("manual_draft_title");
  if (!beginLongTask("draft-section", tr("drafting_section", cleanSectionTitle))) return;

  window.AISystem6WindowManager.openWindow("sectionDrafts");

  let content = "";
  // Honest failure receipts must survive the empty-content exit below.
  // Clearing the status after reportWritingRouteModelFailure made census see
  // silence + console.error → handler-logs-error for offline / budget refusals.
  let reportedFailure = false;
  try {
    await prepareStreamingMarkdownPreview();
    const questionSheet = (project.questionSheet || "").trim();
    const query = [questionSheet, context.outlineMarkdown || context.outlineBody || cleanSectionTitle].filter(Boolean).join("\n\n");
    const projectContext = await buildBudgetedProjectContext(query, { taskKind: "draft-section", signal: getLongTaskSignal(), invocation });
    if (!sectionDraftTargetMatches(targetSnapshot)) throw new Error("target-stale: the selected section changed before generation.");
    const eli5Block = writingStudioEli5Block();
    const prompt = `${resolveWritingRoutePrompt("writing-route.section-draft", editorialContract.language, { invocation })}

${writingEditorialContractBlock(editorialContract)}

${sectionDraftContinuityContext(context)}

QUESTION SHEET:
${questionSheet || "No Question Sheet provided."}

PROJECT CONTEXT:
${projectContext || "No relevant project context selected yet."}

CURRENT SECTION:
${cleanSectionTitle}

SECTION OUTLINE:
${context.outlineMarkdown || context.outlineBody || cleanSectionTitle}${eli5Block ? `\n\n${eli5Block}` : ""}`;
    const response = await fetchModelPayload({
      model: getLocalModelRequestName(),
      messages: withMarkdownModelMessages([{ role: "user", content: prompt }]),
      temperature: 0.55,
      ai_system6_task_kind: "draft-section",
      stream: true,
    }, getLongTaskSignal(), { invocation });

    const streamedContent = await readModelTextStream(response, {
      signal: getLongTaskSignal(),
      throttleMs: 120,
      onModel: (model: unknown) => { servedModel = String(model || ""); },
      onSnapshot: (markdown: string) => { if (sectionDraftTargetMatches(targetSnapshot)) showStreamingSurfacePreview("sectionDrafts", stripRebuildMarkdownFence(markdown)); },
    });
    content = stripRebuildMarkdownFence(streamedContent || "").trim();
    content = validateSectionDraftContent(content);
    if (content && sectionDraftTargetMatches(targetSnapshot)) showStreamingSurfacePreview("sectionDrafts", content, { final: true });
  } catch (error) {
    if (!isAbortError(error)) {
      // Expected model/transport refusals are product receipts (status +
      // notification). Keep diagnostics off console.error so a leftover empty
      // status cannot be reclassified as handler-logs-error.
      content = "";
      reportedFailure = true;
      await reportWritingRouteModelFailure(error, tr("section_drafts"));
    }
  } finally {
    endLongTask("draft-section");
  }

  if (!content) {
    if (!reportedFailure) clearStatus();
    return;
  }

  const receipt = await window.AISystem6RunReceipts?.recordModelAnswer?.({ projectId: project.id, sourceAppId: "sectionDrafts", intent: "draft-section", model: servedModel, answerText: content, runManifest: invocation?.runManifest || null });
  try { validateSectionDraftAuthorLocks(content, editorialContract, context.body); }
  catch (error) {
    if (receipt?.receiptId) await window.AISystem6RunReceipts?.recordUserAction?.(receipt.receiptId, { action: "reject" });
    await reportWritingRouteModelFailure(error, tr("section_drafts"));
    return;
  }
  const applied = await confirmAndApplySectionDraft(content, "draft_replace_confirm", "section_draft_ai_drafted", targetSnapshot);
  if (receipt?.receiptId) await window.AISystem6RunReceipts?.recordUserAction?.(receipt.receiptId, { action: applied ? "accept" : "reject" });
  if (applied) {
    const contextAfterDraft = currentSectionDraftContext({ ensureDraft: true });
    if (contextAfterDraft?.draft) {
      contextAfterDraft.draft.usedClips = getReaderClipSummaries();
      saveF();
      renderPipeline();
    }
  }
}

async function eli5RewriteSection() {
  const context = currentSectionDraftContext({ ensureDraft: true });
  if (!context) {
    setStatus(tr("section_draft_needs_section"));
    window.AISystem6WindowManager.openWindow("outline");
    return false;
  }
  const targetSnapshot = captureSectionDraftTarget(context);
  const body = String(draftBodyInput?.value || context.body || "").trim();
  if (!body) {
    setStatus(tr("draft_needs_content"));
    window.AISystem6WindowManager.openWindow("sectionDrafts");
    requestAnimationFrame(() => draftBodyInput?.focus());
    return false;
  }
  const eli5Body = window.AISystem6PromptFilesRuntime?.resolvePromptFile?.("lenses.eli5-explainer", null, currentLanguage)?.body;
  if (!eli5Body) {
    setStatus(tr("quick_draft_eli5_unavailable"));
    return false;
  }
  if (!beginLongTask("eli5-rewrite-section", tr("section_draft_eli5_rewriting"))) return false;
  let content = "";
  let servedModel = "";
  try {
    const lens = writingStudioExplanationLens();
    const baseline = `${currentLanguage === "zh" ? "观众基础" : "Audience baseline"}：${lens.baselineKnowledge || "secondary-school"}`;
    const terms = lens.mustKeepTerms?.length
      ? `${currentLanguage === "zh" ? "必须保留的术语" : "Terms to keep"}：${lens.mustKeepTerms.join(currentLanguage === "zh" ? "、" : ", ")}`
      : "";
    const userContent = [
      currentLanguage === "zh" ? "当前章节草稿：" : "Current section draft:",
      body,
      baseline,
      terms,
    ].filter(Boolean).join("\n\n");
    const response = await fetchModelPayload({
      model: getLocalModelRequestName(),
      messages: withMarkdownModelMessages([
        { role: "system", content: eli5Body },
        { role: "user", content: userContent },
      ]),
      temperature: 0.35,
      max_tokens: 2600,
      ai_system6_task_kind: "writing.eli5-rewrite",
      stream: false,
    }, getLongTaskSignal());
    if (!response.ok) throw new Error(serviceErrorDetail(response.status, await response.text()));
    const result = await response.json().catch(() => ({}));
    servedModel = String(result?.ai_system6_metrics?.model || result?.model || "");
    content = stripRebuildMarkdownFence(String(result?.choices?.[0]?.message?.content || "").trim());
  } catch (error) {
    if (!isAbortError(error)) {
      console.error("ELI5 rewrite failed", error);
      await reportWritingRouteModelFailure(error, tr("section_drafts"));
    }
  } finally {
    endLongTask("eli5-rewrite-section");
  }
  if (!content) {
    clearStatus();
    return false;
  }
  const receipt = await window.AISystem6RunReceipts?.recordModelAnswer?.({ projectId: context.project.id, sourceAppId: "sectionDrafts", intent: "writing.eli5-rewrite", model: servedModel, answerText: content });
  const applied = await confirmAndApplySectionDraft(content, "section_draft_eli5_replace_confirm", "section_draft_eli5_applied", targetSnapshot);
  if (receipt?.receiptId) await window.AISystem6RunReceipts?.recordUserAction?.(receipt.receiptId, { action: applied ? "accept" : "reject" });
  return applied;
}

async function eli5ReviewSection() {
  const context = currentSectionDraftContext({ ensureDraft: true });
  if (!context) {
    setStatus(tr("section_draft_needs_section"));
    window.AISystem6WindowManager.openWindow("outline");
    return false;
  }
  const body = String(draftBodyInput?.value || context.body || "").trim();
  if (!body) {
    setStatus(tr("draft_needs_content"));
    window.AISystem6WindowManager.openWindow("sectionDrafts");
    requestAnimationFrame(() => draftBodyInput?.focus());
    return false;
  }
  const reviewBody = window.AISystem6PromptFilesRuntime?.resolvePromptFile?.("lenses.eli5-review", null, currentLanguage)?.body;
  if (!reviewBody) {
    setStatus(tr("quick_draft_eli5_unavailable"));
    return false;
  }
  if (!beginLongTask("eli5-review-section", tr("section_draft_eli5_reviewing"))) return false;
  try {
    const response = await fetchModelPayload({
      model: getLocalModelRequestName(),
      messages: [
        { role: "system", content: reviewBody },
        { role: "user", content: body },
      ],
      temperature: 0.2,
      max_tokens: 2600,
      ai_system6_task_kind: "writing.eli5-review",
      stream: false,
    }, getLongTaskSignal());
    if (!response.ok) throw new Error(serviceErrorDetail(response.status, await response.text()));
    const result = await response.json().catch(() => ({}));
    const raw = String(result?.choices?.[0]?.message?.content || "").trim();
    const data = window.AISystem6ModelTaskRuntime.parseJsonText(raw);
    if (!data || typeof data !== "object") {
      throw new Error(tr("eli5_review_did_not_return_parseable"));
    }
    const markdown = window.AISystem6ModelTaskRuntime.eli5ReviewMarkdown(data, currentLanguage);
    if (typeof arrangeWindowAssistantSplit === "function") {
      await arrangeWindowAssistantSplit("sectionDrafts");
    } else if (typeof window.AISystem6WindowManager?.openWindow === "function") {
      await window.AISystem6WindowManager.openWindow("assistant");
    }
    if (typeof addMessage === "function") {
      addMessage("assistant", markdown);
    }
    clearStatus();
    return true;
  } catch (error) {
    if (!isAbortError(error)) {
      console.error("ELI5 review failed", error);
      await reportWritingRouteModelFailure(error, tr("section_drafts"));
    }
    return false;
  } finally {
    endLongTask("eli5-review-section");
  }
}

function oneSentenceSystemInstruction(kind: string = "rewrite"): string {
  const zh = currentLanguage === "zh";
  if (kind === "check") {
    return zh
      ? "你是 AI System 6 的「一句一件事」检查器。只指出当前章节草稿里哪一句同时做了两件事、指代不清，或让读者跟丢。逐条引用原句，说明读者会在哪里卡住，以及最小改法。不要整段重写，不要打分，不要加新事实。用简洁中文回复。"
      : "You are AI System 6's one-thing-per-sentence checker. Name only the sentences in this section draft that do two jobs at once, leave a reference unclear, or make a reader lose the thread. Quote each sentence, say where the reader gets stuck, and the smallest fix. Do not rewrite the whole draft, score it, or add facts.";
  }
  return zh
    ? "你是 AI System 6 的「一句一件事」改写器。把当前章节草稿改成一句只做一件事：必要时拆句，理清指代，但不改事实、数字、人名、引文、不确定表述，也不抹平作者自己的语气与判断。只返回改写后的 Markdown 正文，不要说明、不要选项、不要代码围栏。"
    : "You are AI System 6's one-thing-per-sentence rewriter. Rewrite this section draft so each sentence does one job: split overloaded sentences and clarify references, without changing facts, numbers, names, quotes, or stated uncertainty, and without smoothing away the writer's voice or judgment. Return only the rewritten Markdown body — no commentary, options, or code fences.";
}

async function oneSentenceRewriteSection() {
  const context = currentSectionDraftContext({ ensureDraft: true });
  if (!context) {
    setStatus(tr("section_draft_needs_section"));
    window.AISystem6WindowManager.openWindow("outline");
    return false;
  }
  const targetSnapshot = captureSectionDraftTarget(context);
  const body = String(draftBodyInput?.value || context.body || "").trim();
  if (!body) {
    setStatus(tr("draft_needs_content"));
    window.AISystem6WindowManager.openWindow("sectionDrafts");
    requestAnimationFrame(() => draftBodyInput?.focus());
    return false;
  }
  const promptBody = window.AISystem6PromptFilesRuntime?.resolvePromptFile?.("lenses.one-sentence-rewrite", null, currentLanguage)?.body
    || oneSentenceSystemInstruction("rewrite");
  if (!promptBody) {
    setStatus(tr("section_draft_one_sentence_unavailable"));
    return false;
  }
  if (!beginLongTask("one-sentence-rewrite-section", tr("section_draft_one_sentence_rewriting"))) return false;
  let content = "";
  let servedModel = "";
  try {
    const response = await fetchModelPayload({
      model: getLocalModelRequestName(),
      messages: withMarkdownModelMessages([
        { role: "system", content: promptBody },
        { role: "user", content: `${currentLanguage === "zh" ? "当前章节草稿：" : "Current section draft:"}\n\n${body}` },
      ]),
      temperature: 0.3,
      max_tokens: 2600,
      ai_system6_task_kind: "writing.one-sentence-rewrite",
      stream: false,
    }, getLongTaskSignal());
    if (!response.ok) throw new Error(serviceErrorDetail(response.status, await response.text()));
    const result = await response.json().catch(() => ({}));
    servedModel = String(result?.ai_system6_metrics?.model || result?.model || "");
    content = stripRebuildMarkdownFence(String(result?.choices?.[0]?.message?.content || "").trim());
  } catch (error) {
    if (!isAbortError(error)) {
      console.error("One-sentence rewrite failed", error);
      await reportWritingRouteModelFailure(error, tr("section_drafts"));
    }
  } finally {
    endLongTask("one-sentence-rewrite-section");
  }
  if (!content) {
    clearStatus();
    return false;
  }
  const receipt = await window.AISystem6RunReceipts?.recordModelAnswer?.({
    projectId: context.project.id,
    sourceAppId: "sectionDrafts",
    intent: "writing.one-sentence-rewrite",
    model: servedModel,
    answerText: content,
  });
  const applied = await confirmAndApplySectionDraft(
    content,
    "section_draft_one_sentence_replace_confirm",
    "section_draft_one_sentence_applied",
    targetSnapshot,
  );
  if (receipt?.receiptId) await window.AISystem6RunReceipts?.recordUserAction?.(receipt.receiptId, { action: applied ? "accept" : "reject" });
  return applied;
}

async function oneSentenceCheckSection() {
  const context = currentSectionDraftContext({ ensureDraft: true });
  if (!context) {
    setStatus(tr("section_draft_needs_section"));
    window.AISystem6WindowManager.openWindow("outline");
    return false;
  }
  const body = String(draftBodyInput?.value || context.body || "").trim();
  if (!body) {
    setStatus(tr("draft_needs_content"));
    window.AISystem6WindowManager.openWindow("sectionDrafts");
    requestAnimationFrame(() => draftBodyInput?.focus());
    return false;
  }
  const promptBody = window.AISystem6PromptFilesRuntime?.resolvePromptFile?.("lenses.one-sentence-check", null, currentLanguage)?.body
    || oneSentenceSystemInstruction("check");
  if (!promptBody) {
    setStatus(tr("section_draft_one_sentence_unavailable"));
    return false;
  }
  if (!beginLongTask("one-sentence-check-section", tr("section_draft_one_sentence_checking"))) return false;
  try {
    const response = await fetchModelPayload({
      model: getLocalModelRequestName(),
      messages: [
        { role: "system", content: promptBody },
        { role: "user", content: body },
      ],
      temperature: 0.2,
      max_tokens: 2200,
      ai_system6_task_kind: "writing.one-sentence-check",
      stream: false,
    }, getLongTaskSignal());
    if (!response.ok) throw new Error(serviceErrorDetail(response.status, await response.text()));
    const result = await response.json().catch(() => ({}));
    const content = String(result?.choices?.[0]?.message?.content || "").trim();
    if (!content) throw new Error(tr("section_draft_one_sentence_unavailable"));
    if (typeof arrangeWindowAssistantSplit === "function") {
      await arrangeWindowAssistantSplit("sectionDrafts");
    } else if (typeof window.AISystem6WindowManager?.openWindow === "function") {
      await window.AISystem6WindowManager.openWindow("assistant");
    }
    if (typeof addMessage === "function") addMessage("assistant", content);
    clearStatus();
    return true;
  } catch (error) {
    if (!isAbortError(error)) {
      console.error("One-sentence check failed", error);
      await reportWritingRouteModelFailure(error, tr("section_drafts"));
    }
    return false;
  } finally {
    endLongTask("one-sentence-check-section");
  }
}

// Every structural edit takes the same road: stamp ids so each node is
// addressable, parse to a tree, mutate the tree, serialise, and write through
// the one funnel the outline string already had. The string is an output now,
// not a thing to perform surgery on.
//
// The tree is derived rather than stored. Markdown round-trips losslessly
// (tests/features/outline-tree.test.mjs proves it on eleven documents), so
// there is no second copy to migrate, to go stale, or to disagree with what
// every other part of the route reads.
// The Outline window itself (its list and card board, their selection,
// dragging, paste and the structural commands) is TypeScript now:
// apps/desktop/app/windows/windows/outline, in the desk-islands bundle the
// Writing Flow loader brings in first. It calls applyOutlineTreeEdit below for
// every structural edit; the desk calls it by the names it installs
// (renderOutlineTree, setOutlineTreeOpen, ...), typed in desk-globals.d.ts.

function applyOutlineTreeEdit(project: ProjectRecord | null | undefined, mutate: (tree: OutlineTree) => unknown) {
  if (!project || typeof mutate !== "function") return null;

  const stamped = ensureMarkdownSectionIds(currentOutlineMarkdown(project) || "");
  const tree: OutlineTree = markdownOutlineTree(stamped.markdown);
  const result = mutate(tree);
  if (result === false || result === null || result === undefined) return result;

  // Stamped on the way out as well as in. Pasted sections can arrive carrying
  // an id from wherever they were copied from, and two sections answering to
  // one id is the exact failure ids were added to end. Re-stamping is
  // idempotent, so every other edit pays nothing for it.
  const written = ensureMarkdownSectionIds(serializeMarkdownOutlineTree(tree)).markdown;
  const sections = window.AISystem6ProjectDisk.setProjectOutlineMarkdown(project, written) as string[];
  project.updatedAt = new Date().toISOString();
  syncOutlineDomFromProject(project);
  return { result, sections };
}

async function addOutlineSection() {
  const project = getActiveProject();
  if (!project) {
    setStatus(tr("no_project_mounted"));
    window.AISystem6WindowManager.openWindow("projects");
    return;
  }

  const nextSection = nextOutlineSectionName(project);
  const edit = applyOutlineTreeEdit(project, (tree) => outlineTreeInsert(tree, { heading: nextSection }));
  if (!edit) return;
  const outlineSections = edit.sections;
  project.flowState = { ...(project.flowState || {}), outline: getMeaningfulOutlineSections(outlineSections).length > 0 };
  // The new section is already in the outline tree in memory; only claim it
  // landed once the desk save actually confirms it, matching
  // window.AISystem6DocMap?.insertDocMapNodeAsOutline.
  const saved = await saveF();
  renderPipeline();
  window.AISystem6WindowManager.openWindow("outline");
  setStatus(saved ? tr("outline_section_added") : tr("outline_section_added_unsaved"));

  requestAnimationFrame(() => {
    if (!outlineContentEl) return;
    outlineContentEl.focus();
    const start = outlineContentEl.value.lastIndexOf(nextSection);
    if (start >= 0) outlineContentEl.setSelectionRange(start, start + nextSection.length);
  });
}

function selectedOutlineSectionTitle() {
  const project = getActiveProject();
  if (!project) return "";

  return selectedOutlineDraftBlock(project)?.title || "";
}

function draftSelectedOutlineSection() {
  const sectionBlock = selectedOutlineDraftBlock();
  const sectionTitle = sectionBlock?.title || "";
  if (!sectionTitle) {
    setStatus(tr("no_project_mounted"));
    window.AISystem6WindowManager.openWindow("projects");
    return;
  }
  ensureDraftForOutlineBlock(sectionBlock, { seedBody: true });
  renderPipeline();
  draftOutlineSection(sectionTitle);
}

function createManualSectionDraft() {
  const project = getActiveProject();
  if (!project) {
    setStatus(tr("no_project_mounted"));
    window.AISystem6WindowManager.openWindow("projects");
    return;
  }

  if (!project.drafts) project.drafts = [];
  const now = new Date().toISOString();
  const sectionTitle = selectedOutlineSectionTitle();
  const title = isPlaceholderOutlineSection(sectionTitle) ? tr("manual_draft_title") : sectionTitle;
  project.drafts.push({
    id: crypto.randomUUID(),
    title,
    sectionTitle: title,
    sourceType: "manual",
    sourceOutlineSection: sectionTitle || "",
    usedClips: [],
    body: "",
    createdAt: now,
    updatedAt: now,
    insertedAt: null,
    insertedFileId: null,
    insertedFileName: "",
  });
  assignSelectedDraftIndex( project.drafts.length - 1);
  project.flowState = { ...(project.flowState || {}), drafting: true };
  project.updatedAt = now;
  saveF();
  updateFlowGuideChecklist({ render: false });
  renderPipeline();
  window.AISystem6WindowManager.openWindow("sectionDrafts");
  setStatus(tr("section_draft_created"));
  requestAnimationFrame(() => draftTitleInput?.focus());
}

function savePipelineData() {
  const project = getActiveProject();
  if (!project) return;
  // This save runs on every launch: the working session's writing-flow restore
  // ends in it. So it has to answer the question the writer's own work asks -
  // did anything change? A stamp written regardless rewrote the project record
  // on an idle boot, and the updater's health gate compares whole stores, so
  // that lone timestamp was enough to roll a healthy update back.
  const before = JSON.stringify(project);

  project.questionSheet = questionSheetBodyInput.value;
  updateQuestionSheetCount(project);
  updateQuestionSheetManuscriptTitle(project);
  let outlineSections: string[];
  const sourceSurface = resolvePipelineSourceSurface(project);
  if (sourceSurface === "draft" && selectedDraftIndex >= 0 && project.drafts?.[selectedDraftIndex]) {
    outlineSections = updateProjectOutlineFromSelectedDraft(project);
  } else if (sourceSurface === "manuscript" && manuscriptOwnsDocument()) {
    // A route manuscript is just the Outline document seen as prose. If its link
    // flag drifted (tab switch, saved copy, AI-assist state) the live sync was
    // gated off and the Outline froze on the previous article; re-link so the
    // edits the user actually made reach project.outline at command time. This
    // covers both the drafting and the finalized (review) manuscript.
    project.manuscriptLinkedToOutline = true;
    outlineSections = window.AISystem6ProjectDisk.setProjectOutlineMarkdown(project, teachTextBodyInput.value) as string[];
    syncDraftsFromProjectOutline(project);
    syncOutlineDomFromProject(project);
  } else {
    outlineSections = window.AISystem6ProjectDisk.setProjectOutlineMarkdown(project, currentOutlineMarkdown(project)) as string[];
    syncDraftsFromProjectOutline(project);
    syncLinkedTeachTextFromProject(project);
    syncDraftDomFromProject(project);
  }

  // Save current draft if editing
  const draft = selectedDraftIndex >= 0 ? project.drafts?.[selectedDraftIndex] : null;
  if (draft) {
    const title = draftTitleInput?.value.trim() || draft.title || draft.sectionTitle || tr("manual_draft_title");
    draft.title = title;
    if (!draft.sectionTitle || draft.sourceType === "manual") draft.sectionTitle = title;
    // Ownership follows the PHASE. The Section Drafts hold the writer's own
    // characters only while the drafting phase owns the document; in the
    // manuscript and review phases this field is the read-only projection, and
    // capturing it back pushes the projection over the record it came from.
    // The old test asked document.activeElement, which says yes for a caret
    // parked in exactly that read-only field, and says no for every route
    // command -- they blur the editor before they run.
    if (manuscriptPhase() === "drafting" && draftBodyInput) draft.body = draftBodyInput.value;
  }

  project.flowState = {
    ...(project.flowState || {}),
    topic: !!project.questionSheet.trim(),
    outline: getMeaningfulOutlineSections(outlineSections).length > 0,
    drafting: (project.drafts || []).some((draft) => (draft.body || draft.title || "").trim()),
  };
  // One comparison, and both stamps inside it: the project's own, and the
  // selected draft's, which is a field of the same record.
  if (JSON.stringify(project) !== before) {
    project.updatedAt = new Date().toISOString();
    const changedDraft = selectedDraftIndex >= 0 ? project.drafts?.[selectedDraftIndex] : null;
    if (changedDraft) changedDraft.updatedAt = project.updatedAt;
  }
  saveF();
  updateFlowGuideChecklist({ render: false });
}

function getQuestionSheetTemplate() {
  return buildQuestionSheetTemplate();
}

// The explanation lens shapes what the model is told to produce, so the route
// exposes it the way the route exposes its other switches: one toggle in the
// Commands menu, beside SideAsk, showing its state through aria-pressed rather
// than by rewriting its own label. The three canned audience levels do not
// come with it -- "接收者 / 受众" is already one of the Question Sheet's own
// sections, and the writer's own sentence about who this is for beats a
// dropdown of three.
async function toggleWritingExplanationLens() {
  const project = getActiveProject();
  if (!project) {
    setStatus(tr("no_project_mounted"));
    window.AISystem6WindowManager.openWindow("projects");
    return;
  }

  const current = project.explanationLens || {};
  const next = current.enabled === false;
  project.explanationLens = window.AISystem6ExplanationLens?.normalizeExplanationLens?.({ ...current, enabled: next })
    || { ...current, enabled: next };
  project.updatedAt = new Date().toISOString();
  saveF();
  if (typeof updateMenuState === "function") updateMenuState();
  setStatus(tr(next ? "quick_draft_eli5_enabled" : "quick_draft_eli5_title"));
}

function insertQuestionTemplate() {
  const project = getActiveProject();
  if (!project) {
    setStatus(tr("no_project_mounted"));
    window.AISystem6WindowManager.openWindow("projects");
    return;
  }

  const template = getQuestionSheetTemplate();
  const existing = questionSheetBodyInput.value.trim();
  questionSheetBodyInput.value = existing ? `${existing}\n\n---\n\n${template}` : template;
  project.questionSheet = questionSheetBodyInput.value;
  project.flowState = { ...(project.flowState || {}), topic: true };
  project.updatedAt = new Date().toISOString();
  saveF();
  renderPipeline();
  window.AISystem6WindowManager.openWindow("questionSheet");
  questionSheetBodyInput.focus();
  setStatus(tr("question_template_inserted"));
}

function updateFlowGuideChecklist({ render = true } = {}) {
  const project = getActiveProject();
  if (!project) {
    renderFlowProgress(null);
    return;
  }

  const progress = getFlowProgress(project);
  project.flowState = { ...progress.states };
  renderFlowProgress(project, progress);

  if (render) renderPipeline();
}


// The writing route's coordination surface (P4 pre-B/B6). The module is lazy,
// so callers reach it through the optional namespace; config.js keeps a proxy
// here before load so the first call still opens the module.
window.AISystem6WritingFlow = Object.freeze({
  writingRouteTargetMatches,
  sectionDraftTargetMatches,
  renderPipeline,
  savePipelineData,
  noteWritingSurfaceEdit,
  refreshTeachTextSurfacePreview,
  updateFlowGuideChecklist,
  syncOutlineDomFromProject,
  currentOutlineMarkdown,
  manuscriptPhase,
});

// Wiring runs once the namespace exists: the Outline window it installs reads
// the coordination surface (currentOutlineMarkdown) while it mounts.
wireOutlineTree();
wireQuestionSheetCards();
})();
