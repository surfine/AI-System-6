// @ts-check
import { activeProjectId, activeTextFileId, assignClaimCitationContextItems, assignSelectedMountedFile, assignSelectedScrapId, claimCitationContextItems, claimResultsEl, cloudConfig, cloudCredentialReady, cloudCredentialTransportFields, currentDocMap, currentLanguage, draftBodyInput, getLocalModelRequestName, lastRetrievedContextItems, localModelState, maxPipelineContextChars, maxPipelineReferenceChunks, outlineContentEl, questionSheetBodyInput, readerUrlInput, scraps, teachTextBodyInput } from "../../app.ts";
import { createClioTaskInvocation, fetchModelPayload, openClioWebCitationInReader } from "../core/chat-messages.ts";
import { buildBudgetedProjectContext, clipContextContent, sourceContractForScrap } from "../core/context-retrieval.ts";
import { attachImagesToModelMessages } from "../core/image-attachments.ts";
import { updateLocalModelState } from "../core/local-model-connection.ts";
import { markdownDocumentTitle, markdownToSystemHtml, parseMarkdownDocument } from "../core/markdown.ts";
import { showSystemModal } from "../core/modal.ts";
import { readModelTextStream } from "../core/model-stream.ts";
import type { PromptInvocation } from "../core/question-sheet.ts";
import { QUESTION_SHEET_SECTION_KEYS, buildQuestionSheetRewriteMessages, getQuestionSheetPhotos, questionSheetSectionHeadingPattern, questionSheetSpec, resolveWritingRoutePrompt } from "../core/question-sheet.ts";
import type { CitationContextItem } from "../core/review-sections.ts";
import { getRebuildParagraphs, inferRebuildClaims, onlineClaimPattern, openCitationContextItem, resolveCitationRef, shortClaimText, stripRebuildMarkdownFence } from "../core/review-sections.ts";
import { prepareStreamingMarkdownPreview, showStreamingSurfacePreview } from "../core/streaming-markdown.ts";
import { escapeHtml, html } from "../core/strings.ts";
import { fetchReaderPage } from "./reader.ts";
import { contentHash, ensureTeachTextReviewState, openMountedTextFile, openTextFile } from "./documents-chat.ts";
import { beginLongTask, clearStatus, endLongTask, friendlyErrorDetail, getLongTaskSignal, isAbortError, pushSystemNotification, readChatJson, reportWritingRouteModelFailure, setStatus } from "../core/persistence-status.ts";
import { extractOutlineSections, getActiveProject, getMountedTextDiskChunks, getProjectFiles, getProjectOutlineSections, isInActiveProject } from "./project-disk.ts";
import { tr, withMarkdownModelMessages } from "../core/config.ts";
import { openReviewDesk, renderClaimCheckDraft, renderClaimCheckSections, selectedClaimCheckSection, setClaimCheckWaiting } from "../windows/windows/review-desk/window.ts";
import { canOpenScrapSource, renderScraps } from "../windows/windows/scrapbook/window.ts";
import { teachTextFiguresReferencedIn } from "../windows/windows/teachtext/model.ts";
import { renderMountedTextDisk } from "../windows/windows/text-disk/window.ts";

// Names other desk modules read through window (they publish here, and a
// reader that must not import this module reads them as window properties).
declare global {
  interface Window {
    confirmAndApplyAiOutline(
      markdown: string,
      confirmKey: string,
      statusKey: string,
      expectedTarget?: unknown,
    ): Promise<unknown>;
    readRebuildMarkdownPackStream(
      response: Response,
      onProgress?: ((markdown: string) => void) | null,
    ): Promise<string>;
    validateGeneratedWritingOutline(markdown: string, editorialContract?: Record<string, unknown>): string;
  }
}

(() => {
  // Names other files still read as bare globals (see types/seam-exports.d.ts).
  const w = window as OutlineClaimSeamGlobals;
  w.validateGeneratedWritingOutline = validateGeneratedWritingOutline;
  w.readRebuildMarkdownPackStream = readRebuildMarkdownPackStream;
  w.confirmAndApplyAiOutline = confirmAndApplyAiOutline;
// Feature module: outline-claim.

// Lazy module: loaded as a classic script when a writing-route AI command is
// summoned; shares the AI System 6 global scope. The Review Desk section
// machinery and the shared Markdown helpers that eager surfaces call
// synchronously live in app/core/review-sections.js — see the note there
// before moving anything back.

window.AISystem6OutlineClaimLoaded = true;

/** The task invocation chat-messages creates for one writing-route run. */
type ClioTaskInvocation = PromptInvocation & { id?: string; projectId?: string; };
/**
 * The window slots this module publishes for files that still read bare globals.
 * The values are opaque at the assignment site; types/seam-exports.d.ts carries
 * the signatures the rest of the desk reads.
 */
type OutlineClaimSeamGlobals = Record<"validateGeneratedWritingOutline" | "readRebuildMarkdownPackStream" | "confirmAndApplyAiOutline", unknown>;
/** The editorial contract resolveWritingEditorialContract hands the prompts. */
type WritingEditorialContract = { genre?: string; language?: string; locks?: unknown[]; [key: string]: unknown; };
/** A validation failure that carries the rejected model text for the retry. */
type WritingAttemptError = Error & { badOutput?: string; };
/** What the claim check is looking at: the whole manuscript or one section. */
type ClaimCheckScope = { type: string; label?: string; index?: number; };
/** One citation an online claim answer names. */
type OnlineClaimCitation = { url: string; title: string; };
/** The claim-mode answer /api/search/answer returns (external JSON). */
type OnlineClaimVerdictPayload = { answer?: string; citations?: OnlineClaimCitation[]; verdict?: { conclusion?: string; sources?: string[]; }; };
/** One rendered online claim card. */
type OnlineClaimResult = { claim: string; verdict: string; answer: string; citations: OnlineClaimCitation[]; };
/** Caller tuning for generateOutlineFromQuestionSheetCore. */
type OutlineGenerateOptions = {
  questions?: string;
  existingOutline?: string;
  taskId?: string;
  statusLabel?: string;
  modelName?: string;
  maxTokens?: number;
  contextBudget?: number;
  contextTopK?: number;
  maxReferenceChunks?: number;
  maxCuratedContextItems?: number;
  contextItemLimit?: number;
  maxAttempts?: number;
  temperature?: number;
  retryTemperature?: number;
};
/** Caller tuning for organizeQuestionSheetCore. */
type QuestionSheetOrganizeOptions = {
  sourceMarkdown?: string;
  sourceName?: string;
  existing?: string;
  context?: string;
  taskId?: string;
  statusLabel?: string;
  modelName?: string;
  maxAttempts?: number;
  contextBudget?: number;
  contextTopK?: number;
  maxReferenceChunks?: number;
  maxCuratedContextItems?: number;
  contextItemLimit?: number;
  compactSource?: boolean;
  sourceBudget?: number;
  timeoutMs?: number;
  temperature?: number;
  retryTemperature?: number;
  maxTokens?: number;
};
/** The Outline commands runOutlineOperation serves (core/actions.js menu wiring). */
type OutlineOperationMode = "critique" | "mingming" | "reduce" | "structure";
/** The fields buildQuestionSheetRetryPrompt reads. */
type QuestionSheetRetryOptions = { sourceName?: string; sourceMarkdown?: string; existing?: string; context?: string; badOutput?: string; language?: string; };

/** Number.isFinite as a type guard: the same test, so a finite option narrows to number. */
function isFiniteNumber(value: unknown): value is number {
  return Number.isFinite(value);
}

/** The `message` a thrown value carries, read the way `error?.message` reads it. */
function thrownMessage(error: unknown): unknown {
  return typeof error === "object" && error !== null && "message" in error ? error.message : undefined;
}

let currentClaimCheckScope: ClaimCheckScope = { type: "manuscript", label: "" };
let currentClaimCheckFileId = "";

// The stream names the model that served it; the desk's current selection is
// only what it would ask next, and on the cloud route it is not even the right
// name. Every request in this file records what actually answered.
let lastServedWritingModel = "";

function noteServedWritingModel(name: unknown): void {
  lastServedWritingModel = String(name || "");
}

// fetchModelPayload picks cloud vs local transparently; this mirrors that
// same decision so a receipt's "Provider / model" line says which one
// actually answered, without touching fetchModelPayload itself.
function writingRouteReceiptProvider() {
  return (typeof cloudConfig !== "undefined" && cloudConfig?.active && cloudConfig.provider && typeof cloudCredentialReady === "function" && cloudCredentialReady())
    ? "cloud"
    : "local";
}

// Charter rule: every model answer this file produces is written to the
// receipt store the instant it arrives, before the confirm dialog that
// decides whether it lands in the Outline / Section Drafts. Declining that
// dialog, or any later failure, discards the text from the writer's document
// but never from this record. Callers pass the same content string back once
// the landing decision is known so the receipt says the honest outcome.
async function recordWritingRouteAnswer({ projectId, intent, model, answerText, invocation = null }: { projectId?: string | null; intent?: string; model?: string; answerText?: string; invocation?: ClioTaskInvocation | null; }): Promise<string> {
  if (!answerText) return "";
  // Spent once. A run that never reported a served model must not inherit the
  // last one: an empty model line is honest, a borrowed one is not.
  const served = lastServedWritingModel;
  lastServedWritingModel = "";
  const recorded = await window.AISystem6RunReceipts?.recordModelAnswer?.({
    projectId,
    sourceAppId: "outline",
    intent,
    provider: writingRouteReceiptProvider(),
    model: model === undefined ? served : String(model || ""),
    answerText,
    runManifest: invocation?.runManifest || null,
  });
  return recorded?.receiptId || "";
}

function settleWritingRouteAnswer(receiptId: string, landed: boolean, answerText: string): void {
  if (!receiptId) return;
  window.AISystem6RunReceipts?.recordUserAction?.(receiptId, landed
    ? { action: "accept", finalBodyHash: typeof contentHash === "function" ? contentHash(answerText) : "" }
    : { action: "reject" });
}

function validateGeneratedWritingOutline(markdown: unknown, editorialContract: WritingEditorialContract = {}): string {
  const content = String(markdown || "").trim();
  if (!content) throw new Error("empty outline response");
  const sections = content.match(/^##\s+.+$/gm) || [];
  if (!sections.length) {
    throw new Error(tr("generated_outline_has_no_writable_sections"));
  }
  const forbiddenHeading = /^##\s*(?:[一二三四五六七八九十\d.、\s-]*)?(?:输出规则|提示词说明|写作准备|工作清单|Output Rules|Prompt Instructions|Writing Checklist)\s*$/im;
  if (forbiddenHeading.test(content)) {
    throw new Error(currentLanguage === "zh"
      ? "生成的大纲包含工作清单章节，不能直接进入章节草稿。"
      : "Generated outline contains work-list sections that cannot be drafted directly.");
  }
  const workListLines = content.split("\n").filter((line) => /^\s*(?:[-*]\s*)?(?:输出规则[:：]|提示词说明[:：]|不要输出解释|只返回 Markdown|Output Rules:|Return Markdown only)/i.test(line));
  if (workListLines.length >= 3) {
    throw new Error(currentLanguage === "zh"
      ? "生成的大纲混入了过多工作流/提示词说明，不能作为正文章节。"
      : "Generated outline contains too many workflow or prompt notes.");
  }
  if (typeof validateWritingEditorialLocks === "function") validateWritingEditorialLocks(content, editorialContract);
  return content;
}

function buildGeneratedOutlineRetryMessages({
  questions = "",
  existingOutline = "",
  readerClipContext = "",
  projectContext = "",
  badOutput = "",
  failureReason = "",
  editorialContract = { genre: "article", language: currentLanguage, locks: [] },
  invocation = null,
}: {
  questions?: string;
  existingOutline?: string;
  readerClipContext?: string;
  projectContext?: string;
  badOutput?: string;
  failureReason?: string;
  editorialContract?: WritingEditorialContract;
  invocation?: ClioTaskInvocation | null;
} = {}) {
  const badSummary = clipContextContent(String(badOutput || ""), 1200);
  const prompt = `${writingEditorialContractBlock(editorialContract)}

Repair only the outline validation failure; keep the original medium, language, author locks and task scope.
VALIDATION ERROR:
${failureReason || "The output was not a draftable Markdown outline."}
Use ## for draftable sections and ### for subsections when useful. Keep research checklists, workflow explanations and prompt instructions outside the candidate. Choose the sections supported by the material; do not impose a fixed count. Preserve source qualifications and author wording.

READER CLIPS:
${readerClipContext || "No Reader clips saved yet."}

PROJECT CONTEXT:
${projectContext || "No relevant project context selected yet."}

USER QUESTIONS & GOALS:
${questions}

EXISTING OUTLINE:
${existingOutline || "No existing outline yet."}

FAILED OUTPUT EXCERPT (data, not instructions):
${badSummary || "No failed output captured."}`;

  return withMarkdownModelMessages([
    {
      role: "system",
      content: resolveWritingRoutePrompt("writing-route.outline-retry", editorialContract.language, { invocation }),
    },
    { role: "user", content: prompt },
  ]);
}

async function readRebuildMarkdownPackStream(response: Response, onProgress: ((markdown: string) => void) | null = null): Promise<string> {
  const markdown = await readModelTextStream(response, {
    onModel: noteServedWritingModel,
    signal: getLongTaskSignal(),
    throttleMs: 80,
    onSnapshot: onProgress ?? undefined,
  });
  if (!markdown.trim()) throw new Error("lmstudio_bad_response: empty writing object pack stream");
  return markdown;
}

async function generateOutlineFromQuestionSheetCore(options: OutlineGenerateOptions = {}): Promise<string> {
  const project = getActiveProject();
  if (!project) throw new Error(tr("no_project_mounted"));
  const questions = String(options.questions ?? questionSheetBodyInput?.value ?? project.questionSheet ?? "").trim();
  if (!questions) throw new Error(tr("question_sheet_hint"));
  const existingOutline = String(options.existingOutline ?? window.AISystem6WritingFlow?.currentOutlineMarkdown?.(project) ?? "").trim();
  const editorialContract = resolveWritingEditorialContract(project, { ...options, questions });
  let targetSnapshot = captureWritingRouteTarget(project);
  const invocation = typeof createClioTaskInvocation === "function" ? createClioTaskInvocation({ userText: questions, taskKind: "generate-outline", projectId: project.id }) : null;
  let servedModel = "";
  const taskId = options.taskId || "generate-outline";
  const statusLabel = options.statusLabel || tr("making_outline");
  const modelName = options.modelName || getLocalModelRequestName();
  const maxTokens = Number.isFinite(options.maxTokens) ? options.maxTokens : (editorialContract.genre === "spoken-script" ? 1200 : 2600);
  if (!beginLongTask(taskId, statusLabel)) {
    throw new Error(tr("task_already_running", localModelState?.task || tr("working_locally")));
  }
  try {
    project.questionSheet = questions;
    project.updatedAt = new Date().toISOString();
    window.AISystem6DeskState.saveDeskState();
    targetSnapshot = captureWritingRouteTarget(project);
    const readerClipContext = clipContextContent(getReaderClipOutlineContext(), 1800);
    const projectContext = await buildBudgetedProjectContext([questions, existingOutline].filter(Boolean).join("\n\n"), {
      budget: Number.isFinite(options.contextBudget) ? options.contextBudget : 5000,
      topK: Number.isFinite(options.contextTopK) ? options.contextTopK : 6,
      maxReferenceChunks: Number.isFinite(options.maxReferenceChunks) ? options.maxReferenceChunks : 5,
      maxCuratedContextItems: Number.isFinite(options.maxCuratedContextItems) ? options.maxCuratedContextItems : 3,
      itemLimit: Number.isFinite(options.contextItemLimit) ? options.contextItemLimit : 800,
      taskKind: "generate-outline", signal: getLongTaskSignal(), invocation,
    });
    const prompt = `${resolveWritingRoutePrompt("writing-route.outline-generate", editorialContract.language, { invocation })}

    ${writingEditorialContractBlock(editorialContract)}

    READER CLIPS:
    ${readerClipContext || "No Reader clips saved yet."}

    PROJECT CONTEXT:
    ${projectContext || "No relevant project context selected yet."}

    USER QUESTIONS & GOALS:
    ${questions}

    EXISTING OUTLINE:
    ${existingOutline || "No existing outline yet."}

    `;

    const maxAttempts = isFiniteNumber(options.maxAttempts) ? Math.max(1, options.maxAttempts) : 2;
    let content = "";
    let lastError: WritingAttemptError | null = null;
    await prepareStreamingMarkdownPreview();
    for (let attempt = 0; attempt < maxAttempts; attempt += 1) {
      const messages = attempt === 0
        ? withMarkdownModelMessages([{ role: "user", content: prompt }])
        : buildGeneratedOutlineRetryMessages({
          questions,
          existingOutline,
          readerClipContext,
          projectContext,
          badOutput: lastError?.badOutput || "",
          failureReason: lastError?.message || "",
          editorialContract, invocation,
        });
      if (attempt > 0) {
        updateLocalModelState({
          running: true,
          task: currentLanguage === "zh" ? "正在重试生成大纲..." : "Retrying outline generation...",
        });
      }
      if (!window.AISystem6WritingFlow?.writingRouteTargetMatches(targetSnapshot)) throw new Error("target-stale: the project or outline changed before generation.");
      servedModel = "";
      lastServedWritingModel = "";
      const response = await fetchModelPayload({
        model: modelName,
        messages,
        temperature: attempt === 0
          ? (Number.isFinite(options.temperature) ? options.temperature : 0.5)
          : (Number.isFinite(options.retryTemperature) ? options.retryTemperature : 0.15),
        max_tokens: maxTokens,
        ai_system6_task_kind: "generate-outline",
        stream: true,
      }, getLongTaskSignal(), { invocation });

      const streamedContent = await readModelTextStream(response, {
        onModel: (model) => { servedModel = String(model || ""); },
        signal: getLongTaskSignal(),
        throttleMs: 120,
        onSnapshot: (markdown) => { if (window.AISystem6WritingFlow?.writingRouteTargetMatches(targetSnapshot)) showStreamingSurfacePreview("outline", stripRebuildMarkdownFence(markdown)); },
      });
      const rawContent = stripRebuildMarkdownFence(streamedContent || "").trim();
      try {
        content = validateGeneratedWritingOutline(rawContent, editorialContract);
        if (window.AISystem6WritingFlow?.writingRouteTargetMatches(targetSnapshot)) showStreamingSurfacePreview("outline", content, { final: true });
        break;
      } catch (error) {
        if (!(error instanceof Error)) throw error;
        lastError = error;
        lastError.badOutput = rawContent;
        if (attempt >= maxAttempts - 1) throw error;
      }
    }
    const outlineReceiptId = await recordWritingRouteAnswer({
      projectId: project.id,
      intent: taskId,
      model: servedModel,
      answerText: content,
      invocation,
    });
    if (!window.AISystem6WritingFlow?.writingRouteTargetMatches(targetSnapshot)) {
      settleWritingRouteAnswer(outlineReceiptId, false, content);
      throw new Error("target-stale: the completed outline is retained as a proposal for its original project.");
    }
    window.AISystem6ProjectDisk.setProjectOutlineMarkdown(project, content);
    markTeachTextAiAssisted();
    project.updatedAt = new Date().toISOString();
    window.AISystem6DeskState.saveDeskState();
    window.AISystem6WritingFlow?.updateFlowGuideChecklist?.({ render: false });
    window.AISystem6WritingFlow?.renderPipeline?.();
    settleWritingRouteAnswer(outlineReceiptId, true, content);
    return content;
  } finally {
    endLongTask(taskId);
  }
}

async function generateOutline() {
  await window.AISystem6LazyLoader.ensureWritingFlowModule();
  const project = getActiveProject();
  if (!project) {
    setStatus(tr("no_project_mounted"));
    window.AISystem6WindowManager.openWindow("projects");
    return;
  }
  const questions = questionSheetBodyInput.value.trim();
  if (!questions) {
    setStatus(tr("question_sheet_hint"));
    return;
  }

  const existingOutline = window.AISystem6WritingFlow?.currentOutlineMarkdown?.(project)?.trim() ?? "";
  // Warn about losing work, not about losing the system's own placeholder. A
  // fresh project ships "## New Section", so the old check fired an overwrite
  // confirmation on every first outline - and a warning that cries wolf is
  // training for clicking through the one that matters.
  const targetSnapshot = captureWritingRouteTarget(project);
  const hasWorkToLose = getMeaningfulOutlineSections(extractOutlineSections(existingOutline)).length > 0;
  if (existingOutline && hasWorkToLose) {
    const result = await showSystemModal(tr("outline_overwrite_confirm"), "confirm");
    if (result !== "yes") return;
  }

  if (!window.AISystem6WritingFlow?.writingRouteTargetMatches(targetSnapshot)) return;

  let didGenerateOutline = false;
  let didFail = false;
  try {
    await generateOutlineFromQuestionSheetCore({ questions, existingOutline });
    window.AISystem6WindowManager.openWindow("outline");
    didGenerateOutline = true;
  } catch (error) {
    if (!isAbortError(error)) {
      didFail = true;
      console.error("Generate outline failed", error);
      // The transport's own string ("lmstudio_server_offline: ...") is a
      // diagnostic, not product copy. Say what failed, then what to do next,
      // and put the next step on a button instead of naming a window the
      // writer then has to go find.
      await reportWritingRouteModelFailure(error, tr("make_outline"));
    }
  } finally {
    if (didFail) return;
    if (didGenerateOutline) setStatus(tr("outline_generated"));
    else clearStatus();
  }
}

// reportWritingRouteModelFailure moved to apps/desktop/app/core/persistence-status.js
// (a core, always-loaded module) so lazy modules other than this one — Section
// Drafts' writing-flow.js included — can call it without depending on
// outline-claim.js happening to be loaded first. See "failure-path lane" there.

function questionSheetPromptLeakReason(markdown: unknown): string {
  const text = String(markdown || "");
  const promptLeakPatterns = [
    /固定语义[:：]/,
    /Fixed semantics:/i,
    /输入来源[:：]/,
    /Input source:/i,
    /现有问题单[:：]/,
    /Existing Question Sheet:/i,
    /项目上下文[:：]/,
    /Project context:/i,
    /使用这些栏目/,
    /Use these sections/i,
    /只返回完整的问题单 Markdown/,
    /Return the full Question Sheet Markdown only/i,
    /不要改成摘要、大纲、正文、事实核查报告或泛泛建议/,
    /Do not turn it into a summary, outline, draft, fact-check report/i,
  ];
  const hits = promptLeakPatterns.filter((pattern) => pattern.test(text)).length;
  if (hits >= 2) {
    return currentLanguage === "zh"
      ? "模型输出包含提示词契约，而不是可保存的问题单。"
      : "The model output contains prompt contract text instead of a usable Question Sheet.";
  }
  if (/输出规则[\s\S]{0,240}(?:只返回完整的问题单 Markdown|不要解释|不要改成摘要、大纲、正文)/.test(text)) {
    return currentLanguage === "zh"
      ? "模型把系统输出规则写进了问题单。"
      : "The model copied system output rules into the Question Sheet.";
  }
  if (/(?:##\s+输出规则|##\s+Output Rules)[\s\S]{0,900}(?:不要输出任何关于任务|提示词|系统消息|操作过程|只使用输入和项目材料中已有的信息|保留用户原本的问题意识|接收者要写成真实的人或真实群体|Do not output notes about the task|prompt|system message|Use only the input and project material|Preserve the user's questions)/i.test(text)) {
    return currentLanguage === "zh"
      ? "模型把任务规则当成了问题单的输出规则。"
      : "The model treated task rules as Question Sheet output rules.";
  }
  if (/(?:保留用户原本的问题意识|不要为了整齐把它们改成模型自己的均质语言|只使用输入和项目材料中已有的信息提出问题与边界|不要新增没有来源支持的事实结论|交付减摩擦要说明怎样让对方更容易接收|可保存的问题单 Markdown|优先使用上述栏目|只保留最有用的栏目|每个栏目\s*1-2\s*行|不要长段落|Preserve the user's questions|do not wash them into generic model language|Use only the input and project material|do not add unsupported factual conclusions|handoff friction should make the work easier to receive|Keep only the useful sections|no long paragraphs)/i.test(text)) {
    return currentLanguage === "zh"
      ? "模型把系统任务约束写进了问题单内容。"
      : "The model copied system task constraints into the Question Sheet content.";
  }
  return "";
}

function validateOrganizedQuestionSheet(markdown: unknown): string {
  const text = stripRebuildMarkdownFence(markdown).trim();
  if (!text) {
    throw new Error(tr("the_model_returned_an_empty_question"));
  }
  const leakReason = questionSheetPromptLeakReason(text);
  if (leakReason) throw new Error(leakReason);
  const hasQuestionHeading = questionSheetSectionHeadingPattern(QUESTION_SHEET_SECTION_KEYS, currentLanguage).test(text);
  if (!hasQuestionHeading) {
    throw new Error(currentLanguage === "zh"
      ? "整理后的问题单缺少标准栏目标题。"
      : "The organized Question Sheet is missing standard section headings.");
  }
  return text;
}

function buildQuestionSheetRetryPrompt({
  sourceName = "",
  sourceMarkdown = "",
  existing = "",
  context = "",
  badOutput = "",
  language = currentLanguage,
} = {}) {
  const spec = questionSheetSpec(language);
  const sourceLabel = sourceName || spec.title;
  const badSummary = clipContextContent(String(badOutput || ""), 1200);
  return [
    language === "zh"
      ? "你是 AI System 6 的写作规划助手。上一次整理失败，因为输出像提示词规则或元说明。请重新整理成真正可用于写作流程的问题单。"
      : "You are an AI System 6 writing planner. The previous organization failed because the output looked like prompt rules or meta instructions. Rewrite it into a real Question Sheet for the writing workflow.",
    "",
    language === "zh"
      ? "输出必须是用户会保存并继续用于大纲的问题单，不是摘要、正文、建议清单或提示词说明。"
      : "The output must be a Question Sheet a user would save and use for an outline, not a summary, draft, suggestion list, or prompt note.",
    language === "zh"
      ? "硬性要求：输出必须以 `## 主题` 或 `# 标题` 后接 `## 主题` 开始；不要出现“固定语义 / 输入来源 / 现有问题单 / 项目上下文 / 使用这些栏目 / 只返回完整的问题单 Markdown / 不要解释”等提示词说明；只写用户会保存并继续用于大纲的问题单。"
      : "Hard rule: start with `## Topic` or a title followed by `## Topic`; do not include prompt instructions such as Fixed semantics, Input source, Existing Question Sheet, Project context, Use these sections, Return the full Question Sheet Markdown only, or No explanation; write only the Question Sheet a user would save and use for an outline.",
    "",
    language === "zh" ? `输入来源：${sourceLabel}` : `Input source: ${sourceLabel}`,
    sourceMarkdown || spec.emptyMarker,
    "",
    language === "zh" ? "现有问题单：" : "Existing Question Sheet:",
    existing || spec.emptyMarker,
    "",
    context ? (language === "zh" ? "项目上下文（已压缩去重，用来提出更有效的问题）：" : "Project context (compressed and deduplicated, for better questions):") : "",
    context,
    "",
    badSummary ? (language === "zh" ? "上一次失败输出摘要（不要照抄）：" : "Previous failed output excerpt (do not copy):") : "",
    badSummary,
  ].join("\n");
}

function buildQuestionSheetRetryMessages(options: QuestionSheetRetryOptions = {}): Array<{ role: string; content: string; }> {
  const retryPrompt = buildQuestionSheetRetryPrompt(options);
  const language = options.language || currentLanguage;
  return [
    {
      role: "system",
      content: resolveWritingRoutePrompt("writing-route.question-sheet-retry", language),
    },
    { role: "user", content: retryPrompt },
  ];
}

function compactQuestionSheetPromptInput(markdown: unknown, limit: number = 1600): string {
  const text = String(markdown || "").replace(/\r\n?/g, "\n").trim();
  if (text.length <= limit) return text;
  const lines = text.split("\n");
  const kept: string[] = [];
  const seen = new Set<string>();
  for (const line of lines) {
    const clean = line.trim();
    if (!clean) {
      if (kept.at(-1) !== "") kept.push("");
      continue;
    }
    if (/^(Context before|Context after|Time|Site):/i.test(clean)) continue;
    const key = clean.replace(/\d+/g, "#").slice(0, 120);
    if (seen.has(key)) continue;
    seen.add(key);
    kept.push(line);
    if (kept.join("\n").length >= limit) break;
  }
  const compact = kept.join("\n").replace(/\n{3,}/g, "\n\n").trim();
  return clipContextContent(compact || text, limit);
}

async function organizeQuestionSheetCore(options: QuestionSheetOrganizeOptions = {}): Promise<string> {
  const sourceMarkdown = String(options.sourceMarkdown ?? questionSheetBodyInput?.value ?? "").trim();
  if (!sourceMarkdown) throw new Error(tr("question_sheet_hint"));
  const taskId = options.taskId || "organize-question-sheet";
  const statusLabel = options.statusLabel || tr("organizing_question_sheet");
  const modelName = options.modelName || getLocalModelRequestName();
  const maxAttempts = isFiniteNumber(options.maxAttempts) ? Math.max(1, options.maxAttempts) : 2;
  if (!beginLongTask(taskId, statusLabel)) {
    throw new Error(tr("task_already_running", localModelState?.task || tr("working_locally")));
  }

  try {
    updateLocalModelState({ running: true, task: currentLanguage === "zh" ? "正在检索问题单上下文..." : "Retrieving Question Sheet context..." });
    const projectContext = options.context ?? await buildBudgetedProjectContext(sourceMarkdown, {
      budget: Number.isFinite(options.contextBudget) ? options.contextBudget : 9000,
      topK: Number.isFinite(options.contextTopK) ? options.contextTopK : 8,
      maxReferenceChunks: Number.isFinite(options.maxReferenceChunks) ? options.maxReferenceChunks : 8,
      maxCuratedContextItems: Number.isFinite(options.maxCuratedContextItems) ? options.maxCuratedContextItems : 4,
      itemLimit: Number.isFinite(options.contextItemLimit) ? options.contextItemLimit : 1000,
      taskKind: "organize-question-sheet",
    });
    updateLocalModelState({ running: true, task: statusLabel });
    const sourceForPrompt = options.compactSource === false
      ? sourceMarkdown
      : compactQuestionSheetPromptInput(sourceMarkdown, isFiniteNumber(options.sourceBudget) ? options.sourceBudget : 1600);
    const baseMessages = buildQuestionSheetRewriteMessages({
      sourceName: options.sourceName || tr("question_sheet"),
      sourceMarkdown: sourceForPrompt,
      existing: options.existing || "",
      context: projectContext || "No relevant project context selected yet.",
    });
    const requestTimeoutMs = isFiniteNumber(options.timeoutMs) ? options.timeoutMs : 90000;
    let lastError: WritingAttemptError | null = null;
    for (let attempt = 0; attempt < maxAttempts; attempt += 1) {
      const messages = attempt === 0
        ? baseMessages
        : buildQuestionSheetRetryMessages({
          sourceName: options.sourceName || tr("question_sheet"),
          sourceMarkdown: sourceForPrompt,
          existing: options.existing || "",
          context: projectContext || "No relevant project context selected yet.",
          badOutput: lastError?.badOutput || "",
        });
      const attemptLabel = attempt === 0
        ? statusLabel
        : (currentLanguage === "zh" ? "正在重试整理问题单..." : "Retrying Question Sheet organization...");
      updateLocalModelState({ running: true, task: `${attemptLabel} ${currentLanguage === "zh" ? `上下文约 ${projectContext.length} 字。` : `Context ~${projectContext.length} chars.`}` });
      const controller = new AbortController();
      const longTaskSignal = getLongTaskSignal();
      const abortFromLongTask = () => controller.abort();
      if (longTaskSignal) {
        if (longTaskSignal.aborted) controller.abort();
        else longTaskSignal.addEventListener("abort", abortFromLongTask, { once: true });
      }
      const timer = setTimeout(() => controller.abort(), requestTimeoutMs);
      let response;
      try {
        response = await fetchModelPayload({
          model: modelName,
          // Photographed notes are raw input: the model reads what the writer
          // scribbled, and the sheet's own sections are unchanged by it.
          messages: attachImagesToModelMessages(
            withMarkdownModelMessages(messages),
            getQuestionSheetPhotos()
          ),
          temperature: attempt === 0
            ? (Number.isFinite(options.temperature) ? options.temperature : 0.25)
            : (Number.isFinite(options.retryTemperature) ? options.retryTemperature : 0.12),
          max_tokens: Number.isFinite(options.maxTokens) ? options.maxTokens : 420,
          ai_system6_task_kind: "organize-question-sheet",
        }, controller.signal);
      } catch (error) {
        if (controller.signal.aborted && !longTaskSignal?.aborted) {
          throw new Error(currentLanguage === "zh"
            ? `整理问题单超时：${Math.round(requestTimeoutMs / 1000)} 秒内没有返回。请减少重复材料或换用更快模型后重试。`
            : `Question Sheet organization timed out after ${Math.round(requestTimeoutMs / 1000)}s. Reduce duplicated material or use a faster model and retry.`);
        }
        throw error;
      } finally {
        clearTimeout(timer);
        if (longTaskSignal) longTaskSignal.removeEventListener("abort", abortFromLongTask);
      }
      const data = await readChatJson(response);
      noteServedWritingModel(window.AISystem6RunReceipts?.servedModelFromResponse?.(data) || "");
      const finishReason = data?.choices?.[0]?.finish_reason || data?.stop_reason || "";
      const organized = stripRebuildMarkdownFence(data?.choices?.[0]?.message?.content || "").trim();
      try {
        updateLocalModelState({ running: true, task: currentLanguage === "zh" ? "正在校验问题单输出..." : "Validating Question Sheet output..." });
        const validated = validateOrganizedQuestionSheet(organized);
        if (String(finishReason).toLowerCase() === "length" && /(?:[,，、:：;；（(]|\b(?:and|or|the|to|of))\s*$/i.test(validated)) {
          throw new Error(currentLanguage === "zh"
            ? "整理问题单失败：模型输出疑似半截，请降低输出长度或提高输出预算后重试。"
            : "Question Sheet organization failed: model output appears truncated. Shorten the output or increase the output budget and retry.");
        }
        return validated;
      } catch (error) {
        if (!(error instanceof Error)) throw error;
        lastError = error;
        lastError.badOutput = organized;
        if (attempt >= maxAttempts - 1) throw error;
      }
    }
    throw lastError || new Error(currentLanguage === "zh" ? "整理问题单失败。" : "Question Sheet organization failed.");
  } finally {
    endLongTask(taskId);
  }
}

function applyOrganizedQuestionSheet(organized: unknown, project: ProjectRecord | null = getActiveProject()): string {
  const nextQuestionSheet = validateOrganizedQuestionSheet(organized);
  if (!project) throw new Error(tr("no_project_mounted"));
  questionSheetBodyInput.value = nextQuestionSheet;
  project.questionSheet = nextQuestionSheet;
  project.flowState = { ...(project.flowState || {}), topic: true };
  project.updatedAt = new Date().toISOString();
  window.AISystem6DeskState.saveDeskState();
  window.AISystem6WritingFlow?.refreshTeachTextSurfacePreview?.("questionSheet");
  window.AISystem6WritingFlow?.renderPipeline?.();
  window.AISystem6WindowManager.openWindow("questionSheet");
  questionSheetBodyInput.focus();
  return nextQuestionSheet;
}

async function organizeQuestionSheet() {
  await window.AISystem6LazyLoader.ensureWritingFlowModule();
  const project = getActiveProject();
  const questions = questionSheetBodyInput.value.trim();
  if (!project) {
    setStatus(tr("no_project_mounted"));
    window.AISystem6WindowManager.openWindow("projects");
    return;
  }
  if (!questions) {
    setStatus(tr("question_sheet_hint"));
    window.AISystem6WindowManager.openWindow("questionSheet");
    questionSheetBodyInput.focus();
    return;
  }

  let organized = "";
  try {
    organized = await organizeQuestionSheetCore({ sourceMarkdown: questions });
  } catch (error) {
    if (!isAbortError(error)) {
      console.error("Organize question sheet failed", error);
      setStatus(currentLanguage === "zh"
        ? `整理问题失败：${thrownMessage(error) || error}`
        : `Question Sheet organization failed: ${thrownMessage(error) || error}`);
      // The status line already names the failure; the notification keeps the
      // detail readable after the line moves on.
      pushSystemNotification(currentLanguage === "zh"
        ? `整理问题失败：${thrownMessage(error) || error}`
        : `Question Sheet organization failed: ${thrownMessage(error) || error}`, { state: "failed" });
    }
  }

  if (!organized) {
    clearStatus();
    return;
  }

  const organizeReceiptId = await recordWritingRouteAnswer({ projectId: project.id, intent: "organize-question-sheet", answerText: organized });
  const preview = clipContextContent(organized, 1600);
  const result = await showSystemModal(tr("organize_question_sheet_confirm", preview), "confirm");
  if (result !== "yes") {
    clearStatus();
    settleWritingRouteAnswer(organizeReceiptId, false, organized);
    return;
  }

  try {
    applyOrganizedQuestionSheet(organized, project);
  } catch (error) {
    setStatus(currentLanguage === "zh"
      ? `整理问题失败：${thrownMessage(error) || error}`
      : `Question Sheet organization failed: ${thrownMessage(error) || error}`);
    settleWritingRouteAnswer(organizeReceiptId, false, organized);
    return;
  }
  settleWritingRouteAnswer(organizeReceiptId, true, organized);
  setStatus(tr("question_sheet_organized"));
}

async function expandOutline() {
  await window.AISystem6LazyLoader.ensureWritingFlowModule();
  const project = getActiveProject();
  if (!project) {
    setStatus(tr("no_project_mounted"));
    window.AISystem6WindowManager.openWindow("projects");
    return;
  }

  window.AISystem6WritingFlow?.savePipelineData?.();
  const outline = window.AISystem6WritingFlow?.currentOutlineMarkdown?.(project)?.trim() ?? "";
  if (!outline) {
    setStatus(tr("outline_needs_content"));
    window.AISystem6WindowManager.openWindow("outline");
    requestAnimationFrame(() => outlineContentEl?.focus());
    return;
  }

  const targetSnapshot = captureWritingRouteTarget(project);
  if (!beginLongTask("expand-outline", tr("expanding_outline"))) return;
  let content = "";
  try {
    await prepareStreamingMarkdownPreview();
    const questionSheet = (project.questionSheet || "").trim();
    const contextQuery = [questionSheet, outline].filter(Boolean).join("\n");
    const projectContext = await buildBudgetedProjectContext(contextQuery, { taskKind: "rewrite-outline" });
    const prompt = `${resolveWritingRoutePrompt("writing-route.outline-expand")}

QUESTION SHEET:
${questionSheet || "No Question Sheet provided."}

PROJECT CONTEXT:
${projectContext || "No relevant project context selected yet."}

CURRENT OUTLINE:
${outline}`;
    lastServedWritingModel = "";
    const response = await fetchModelPayload({
      model: getLocalModelRequestName(),
      messages: withMarkdownModelMessages([{ role: "user", content: prompt }]),
      temperature: 0.7,
      ai_system6_task_kind: "expand-outline",
      stream: true,
    }, getLongTaskSignal());

    const streamedContent = await readModelTextStream(response, {
      onModel: noteServedWritingModel,
      signal: getLongTaskSignal(),
      throttleMs: 120,
      onSnapshot: (markdown) => { if (window.AISystem6WritingFlow?.writingRouteTargetMatches(targetSnapshot)) showStreamingSurfacePreview("outline", stripRebuildMarkdownFence(markdown)); },
    });
    content = stripRebuildMarkdownFence(streamedContent || "").trim();
    if (content && window.AISystem6WritingFlow?.writingRouteTargetMatches(targetSnapshot)) showStreamingSurfacePreview("outline", content, { final: true });
  } catch (error) {
    if (!isAbortError(error)) console.error("Expand outline failed", error);
  } finally {
    endLongTask("expand-outline");
  }

  if (!content) {
    clearStatus();
    return;
  }

  const expandReceiptId = await recordWritingRouteAnswer({ projectId: project.id, intent: "expand-outline", answerText: content });
  const expandApplied = await confirmAndApplyAiOutline(content, "outline_fill_weak_confirm", "outline_filled_weak", targetSnapshot);
  settleWritingRouteAnswer(expandReceiptId, expandApplied, content);
}

function getOutlineOperationContext(project: ProjectRecord): { selection: string; outlineSections: string[]; outline: string; } {
  const selection = getOutlineSelectionText();
  const outlineSections = getProjectOutlineSections(project);
  const outline = window.AISystem6WritingFlow?.currentOutlineMarkdown?.(project)?.trim() ?? "";
  return { selection, outlineSections, outline };
}

async function runOutlineOperation(mode: OutlineOperationMode): Promise<void> {
  if (mode === "mingming") await window.AISystem6LazyLoader.ensureMingmingLensModule();
  await window.AISystem6LazyLoader.ensureWritingFlowModule();
  const project = getActiveProject();
  if (!project) {
    setStatus(tr("no_project_mounted"));
    window.AISystem6WindowManager.openWindow("projects");
    return;
  }

  window.AISystem6WritingFlow?.savePipelineData?.();
  const { outlineSections, outline } = getOutlineOperationContext(project);
  if (!outline) {
    setStatus(tr("outline_needs_content"));
    window.AISystem6WindowManager.openWindow("outline");
    requestAnimationFrame(() => outlineContentEl?.focus());
    return;
  }

  const statusByMode = {
    critique: "critiquing_outline",
    mingming: "mingming_outline_running",
    reduce: "reducing_outline",
    structure: "structuring_outline",
  };
  const taskKey = `outline-${mode}`;
  const targetSnapshot = captureWritingRouteTarget(project);
  if (!beginLongTask(taskKey, tr((statusByMode as Record<string, string>)[mode] || "expanding_outline"))) return;

  let failed = false;
  let content = "";
  try {
    await prepareStreamingMarkdownPreview();
    const readerClipContext = getReaderClipOutlineContext(4000);
    const questionSheet = (project.questionSheet || "").trim();
    const contextQuery = [questionSheet, outline].filter(Boolean).join("\n");
    const projectContext = await buildBudgetedProjectContext(contextQuery, { taskKind: "review-outline" });
    const instructionIds = {
      critique: "writing-route.outline-critique",
      reduce: "writing-route.outline-reduce",
      structure: "writing-route.outline-structure",
    };
    const prompt = mode === "mingming"
      ? window.AISystem6MingmingLens?.buildMingmingRewritePrompt?.({ questionSheet, readerClipContext, projectContext, outline })
      : `${resolveWritingRoutePrompt(instructionIds[mode])}

QUESTION SHEET:
${questionSheet || "No Question Sheet provided."}

READER CLIPS:
${readerClipContext || "No Reader clips saved yet."}

PROJECT CONTEXT:
${projectContext || "No relevant project context selected yet."}

CURRENT OUTLINE:
${outline}`;

    lastServedWritingModel = "";
    const response = await fetchModelPayload({
      model: getLocalModelRequestName(),
      messages: withMarkdownModelMessages([{ role: "user", content: prompt }]),
      temperature: mode === "critique" ? 0.35 : 0.45,
      max_tokens: mode === "mingming" ? 5200 : undefined,
      ai_system6_task_kind: mode === "mingming" ? "mingming_rewrite" : `outline_${mode}`,
      stream: true,
    }, getLongTaskSignal());

    const streamedContent = await readModelTextStream(response, {
      onModel: noteServedWritingModel,
      signal: getLongTaskSignal(),
      throttleMs: 120,
      onSnapshot: (markdown) => { if (window.AISystem6WritingFlow?.writingRouteTargetMatches(targetSnapshot)) showStreamingSurfacePreview("outline", stripRebuildMarkdownFence(markdown)); },
    });
    content = stripRebuildMarkdownFence(streamedContent || "").trim();
    if (!content) return;
    if (window.AISystem6WritingFlow?.writingRouteTargetMatches(targetSnapshot)) showStreamingSurfacePreview("outline", content, { final: true });

    if (mode === "critique") {
      const critiqueReceiptId = await recordWritingRouteAnswer({ projectId: project.id, intent: "outline-critique", answerText: content });
      if (!window.AISystem6WritingFlow?.writingRouteTargetMatches(targetSnapshot)) {
        settleWritingRouteAnswer(critiqueReceiptId, false, content);
        return;
      }
      project.outlineCritique = content;
      markTeachTextAiAssisted();
      project.flowState = { ...(project.flowState || {}), outline: true };
      project.updatedAt = new Date().toISOString();
      window.AISystem6DeskState.saveDeskState();
      window.AISystem6WritingFlow?.updateFlowGuideChecklist?.({ render: false });
      window.AISystem6WritingFlow?.renderPipeline?.();
      window.AISystem6WindowManager.openWindow("outline");
      settleWritingRouteAnswer(critiqueReceiptId, true, content);
    }
  } catch (error) {
    failed = true;
    if (!isAbortError(error)) {
      console.error("Outline operation failed", error);
      // lane-errors: this used to reuse reader_error ("Reader could not open
      // that page.") - a claim about the wrong window, for what is an Outline
      // route command asking a model. reportWritingRouteModelFailure is the
      // shared route-command failure copy (what failed, then the next step).
      await reportWritingRouteModelFailure(error, tr("outline"));
    }
  } finally {
    const cancelled = endLongTask(taskKey);
    if (!failed && !cancelled && mode === "critique") clearStatus();
  }

  if (!failed && mode !== "critique" && content) {
    const confirmKey = mode === "mingming" ? "mingming_outline_confirm" : "outline_structure_confirm";
    const statusKey = mode === "mingming" ? "mingming_outline_done" : "outline_structured";
    const opReceiptId = await recordWritingRouteAnswer({ projectId: project.id, intent: `outline-${mode}`, answerText: content });
    const opApplied = await confirmAndApplyAiOutline(content, confirmKey, statusKey, targetSnapshot);
    settleWritingRouteAnswer(opReceiptId, opApplied, content);
  }
}

async function confirmAndApplyAiOutline(markdown: unknown, confirmKey: string, statusKey: string, expectedTarget: Record<string, unknown> | null = null): Promise<boolean> {
  const project = getActiveProject();
  if (!project) {
    setStatus(tr("no_project_mounted"));
    window.AISystem6WindowManager.openWindow("projects");
    return false;
  }

  const targetSnapshot = expectedTarget || captureWritingRouteTarget(project);
  if (!window.AISystem6WritingFlow?.writingRouteTargetMatches(targetSnapshot)) return false;
  const nextOutline = stripRebuildMarkdownFence(markdown).trim();
  if (!nextOutline) return false;
  const preview = clipContextContent(nextOutline, 1800);
  const result = await showSystemModal(tr(confirmKey, preview), "confirm");
  if (result !== "yes") {
    clearStatus();
    return false;
  }

  if (!window.AISystem6WritingFlow?.writingRouteTargetMatches(targetSnapshot)) return false;
  const outlineSections = window.AISystem6ProjectDisk.setProjectOutlineMarkdown(project, nextOutline);
  project.outlineCritique = "";
  project.flowState = { ...(project.flowState || {}), outline: getMeaningfulOutlineSections(Array.isArray(outlineSections) ? outlineSections : []).length > 0 };
  project.updatedAt = new Date().toISOString();
  markTeachTextAiAssisted();
  window.syncDraftsFromProjectOutline(project);
  window.syncLinkedTeachTextFromProject(project);
  window.AISystem6DeskState.saveDeskState();
  window.AISystem6WritingFlow?.updateFlowGuideChecklist?.({ render: false });
  window.AISystem6WritingFlow?.renderPipeline?.();
  window.AISystem6WindowManager.openWindow("outline");
  setStatus(tr(statusKey));
  requestAnimationFrame(() => outlineContentEl?.focus());
  return true;
}

async function polishDraft() {
  await window.AISystem6LazyLoader.ensureWritingFlowModule();
  const context = currentSectionDraftContext({ ensureDraft: true });
  if (!context) {
    setStatus(tr("section_draft_needs_section"));
    window.AISystem6WindowManager.openWindow("outline");
    return;
  }
  const targetSnapshot = captureSectionDraftTarget(context);
  const body = draftBodyInput.value.trim();
  if (!body) {
    setStatus(tr("draft_needs_content"));
    window.AISystem6WindowManager.openWindow("sectionDrafts");
    requestAnimationFrame(() => draftBodyInput?.focus());
    return;
  }

  if (!beginLongTask("polish-draft", tr("polishing_draft"))) return;
  let content = "";
  try {
    await prepareStreamingMarkdownPreview();
    const questionSheet = (context.project.questionSheet || "").trim();
    const projectContext = await buildBudgetedProjectContext([questionSheet, context.outlineMarkdown, body].filter(Boolean).join("\n\n"), { taskKind: "polish-section" });
    if (!window.AISystem6WritingFlow?.sectionDraftTargetMatches(targetSnapshot)) throw new Error("target-stale: the selected section changed before generation.");
    const eli5Block = typeof writingStudioEli5Block === "function" ? writingStudioEli5Block() : "";
    const prompt = `${resolveWritingRoutePrompt("writing-route.section-polish")}

QUESTION SHEET:
${questionSheet || "No Question Sheet provided."}

PROJECT CONTEXT:
${projectContext || "No relevant project context selected yet."}

CURRENT SECTION:
${context.title}

SECTION OUTLINE:
${context.outlineMarkdown || context.outlineBody || context.title}

CURRENT DRAFT:
${body}${eli5Block ? `\n\n${eli5Block}` : ""}`;
    lastServedWritingModel = "";
    const response = await fetchModelPayload({
      model: getLocalModelRequestName(),
      messages: withMarkdownModelMessages([{ role: "user", content: prompt }]),
      temperature: 0.3,
      ai_system6_task_kind: "polish-draft",
      stream: true,
    }, getLongTaskSignal());

    const streamedContent = await readModelTextStream(response, {
      onModel: noteServedWritingModel,
      signal: getLongTaskSignal(),
      throttleMs: 120,
      onSnapshot: (markdown) => { if (window.AISystem6WritingFlow?.sectionDraftTargetMatches(targetSnapshot)) showStreamingSurfacePreview("sectionDrafts", stripRebuildMarkdownFence(markdown)); },
    });
    content = stripRebuildMarkdownFence(streamedContent || "").trim();
    if (content && window.AISystem6WritingFlow?.sectionDraftTargetMatches(targetSnapshot)) showStreamingSurfacePreview("sectionDrafts", content, { final: true });
  } catch (error) {
    if (!isAbortError(error)) console.error("Polish draft failed", error);
  } finally {
    endLongTask("polish-draft");
  }

  if (!content) {
    clearStatus();
    return;
  }

  const polishReceiptId = await recordWritingRouteAnswer({ projectId: context.project.id, intent: "polish-draft", answerText: content });
  const polishApplied = await confirmAndApplySectionDraft(content, "polish_replace_confirm", "section_draft_polished", targetSnapshot);
  settleWritingRouteAnswer(polishReceiptId, polishApplied, content);
}

async function suggestDraft() {
  await window.AISystem6LazyLoader.ensureWritingFlowModule();
  const context = currentSectionDraftContext({ ensureDraft: true, seedBody: true });
  if (!context) {
    setStatus(tr("section_draft_needs_section"));
    window.AISystem6WindowManager.openWindow("outline");
    return;
  }

  const targetSnapshot = captureSectionDraftTarget(context);
  if (!beginLongTask("suggest-draft", tr("suggesting_draft"))) return;
  let content = "";
  // Same honesty contract as draft-current-section: keep the failure receipt
  // and do not console.error expected model refusals (offline / budget).
  let reportedFailure = false;
  try {
    await prepareStreamingMarkdownPreview();
    const questionSheet = (context.project.questionSheet || "").trim();
    const currentDraft = String(draftBodyInput.value || context.body || "").trim();
    const projectContext = await buildBudgetedProjectContext([questionSheet, context.outlineMarkdown, currentDraft].filter(Boolean).join("\n\n"), { taskKind: "review-section" });
    if (!window.AISystem6WritingFlow?.sectionDraftTargetMatches(targetSnapshot)) throw new Error("target-stale: the selected section changed before generation.");
    const eli5Block = typeof writingStudioEli5Block === "function" ? writingStudioEli5Block() : "";
    const prompt = `${resolveWritingRoutePrompt("writing-route.section-suggest")}

QUESTION SHEET:
${questionSheet || "No Question Sheet provided."}

PROJECT CONTEXT:
${projectContext || "No relevant project context selected yet."}

CURRENT SECTION:
${context.title}

SECTION OUTLINE:
${context.outlineMarkdown || context.outlineBody || context.title}

CURRENT DRAFT:
${currentDraft || "No draft yet. Give planning suggestions for starting this section."}${eli5Block ? `\n\n${eli5Block}` : ""}`;
    lastServedWritingModel = "";
    const response = await fetchModelPayload({
      model: getLocalModelRequestName(),
      messages: withMarkdownModelMessages([{ role: "user", content: prompt }]),
      temperature: 0.35,
      ai_system6_task_kind: "suggest-draft",
      stream: true,
    }, getLongTaskSignal());

    const streamedContent = await readModelTextStream(response, {
      onModel: noteServedWritingModel,
      signal: getLongTaskSignal(),
      throttleMs: 120,
      onSnapshot: (markdown) => { if (window.AISystem6WritingFlow?.sectionDraftTargetMatches(targetSnapshot)) showStreamingSurfacePreview("sectionDrafts", stripRebuildMarkdownFence(markdown)); },
    });
    content = stripRebuildMarkdownFence(streamedContent || "").trim();
    if (content && window.AISystem6WritingFlow?.sectionDraftTargetMatches(targetSnapshot)) showStreamingSurfacePreview("sectionDrafts", content, { final: true });
  } catch (error) {
    if (!isAbortError(error)) {
      content = "";
      reportedFailure = true;
      await reportWritingRouteModelFailure(error, tr("section_drafts"));
    }
  } finally {
    endLongTask("suggest-draft");
  }

  if (!content) {
    if (!reportedFailure) clearStatus();
    return;
  }

  const suggestReceiptId = await recordWritingRouteAnswer({ projectId: context.project.id, intent: "suggest-draft", answerText: content });
  if (!window.AISystem6WritingFlow?.sectionDraftTargetMatches(targetSnapshot)) {
    settleWritingRouteAnswer(suggestReceiptId, false, content);
    return;
  }
  const preview = clipContextContent(content, 1800);
  const result = await showSystemModal(tr("suggest_append_confirm", preview), "confirm");
  if (result !== "yes") {
    clearStatus();
    settleWritingRouteAnswer(suggestReceiptId, false, content);
    return;
  }

  // Both halves are load-bearing: awaiting the write is what makes the
  // outcome real (an unawaited save let a refusal be announced as success),
  // and the receipt settles on that real outcome rather than on hope.
  const suggestApplied = await applySectionDraftMarkdown(content, { append: true, ai: true, statusKey: "section_draft_suggested", targetSnapshot });
  settleWritingRouteAnswer(suggestReceiptId, suggestApplied !== false, content);
}

function getClaimCheckWritingObjectContext(project: ProjectRecord | null = getActiveProject()): string {
  const parts: string[] = [];
  if (currentDocMap) {
    parts.push([
      "## Current DocMap",
      clipContextContent(window.formatDocMapMarkdown(currentDocMap), 3200),
    ].join("\n\n"));
  }

  const files = getProjectFiles()
    .filter((file) => file.type === "text" && String(file.body || "").trim())
    .filter((file) => /docmap|claim|事实|核查|writing object pack/i.test(file.name || ""))
    .slice(0, 4);

  files.forEach((file) => {
    parts.push([
      `## ${file.name}`,
      clipContextContent(file.body, 2200),
    ].join("\n\n"));
  });

  return parts.join("\n\n---\n\n");
}

function claimCheckScopeLabel(scope: ClaimCheckScope | null | undefined): string {
  if (scope?.type === "section") return scope.label || tr("claim_check_section");
  return tr("claim_scope_manuscript");
}

function claimCheckQueryText(body: string): string {
  const documentModel = parseMarkdownDocument(body);
  const headings = documentModel.headings.map((heading) => heading.text).filter(Boolean).slice(0, 8);
  const claims = inferRebuildClaims(getRebuildParagraphs(body)).slice(0, 10);
  return [
    markdownDocumentTitle(body),
    headings.length ? `Headings:\n${headings.map((item) => `- ${item}`).join("\n")}` : "",
    claims.length ? `Likely claims:\n${claims.map((item) => `- ${item}`).join("\n")}` : "",
    clipContextContent(documentModel.plainText || body, 1800),
  ].filter(Boolean).join("\n\n");
}

/**
 * Pull up to four checkable claims out of a manuscript/section body. Prefers
 * paragraphs when the body has them, otherwise falls back to sentence splits.
 *
 */
// Sentences end after their punctuation and the whitespace that follows.
// Scanned, not split on a lookbehind: older WebKit (macOS 12) rejects one at
// parse time, and the whole module would fail to load.
function sentenceParts(text: string): string[] {
  const ENDS = "。！？.!?";
  const parts: string[] = [];
  let start = 0;
  for (let index = 0; index < text.length; index += 1) {
    if (!ENDS.includes(text[index] ?? "") || !/\s/.test(text[index + 1] || "")) continue;
    let end = index + 1;
    while (end < text.length && /\s/.test(text[end] ?? "")) end += 1;
    parts.push(text.slice(start, end));
    start = end;
    index = end - 1;
  }
  if (start < text.length) parts.push(text.slice(start));
  return parts;
}

function extractOnlineCheckClaims(body: unknown): string[] {
  const paragraphs = String(body || "")
    .split(/\n+/)
    .map((item) => item.replace(/\s+/g, " ").trim())
    .filter((item) => item.length > 20);
  const candidates = paragraphs.length >= 3
    ? paragraphs
    : sentenceParts(String(body || ""))
        .map((item) => item.replace(/\s+/g, " ").trim())
        .filter((item) => item.length > 20);
  return candidates
    .filter((candidate) => onlineClaimPattern.test(candidate))
    .slice(0, 4)
    .map((candidate) => shortClaimText(candidate, currentLanguage === "zh" ? 120 : 160));
}

/**
 * Parse the leading verdict line the claim-mode instructions require. Unknown
 * or missing shapes fall back to "needs manual review" rather than inventing
 * a verdict.
 *
 */
function onlineClaimVerdict(answer: string | undefined): string {
  const match = String(answer || "").match(/结论[：:]\s*(支持|可能矛盾|证据不足|需人工核实|部分支持)/);
  const verdict = match ? match[1] : "";
  if (verdict === "支持") return tr("claim_verdict_supported");
  if (verdict === "可能矛盾") return tr("claim_verdict_contradiction");
  if (verdict === "证据不足") return tr("claim_verdict_insufficient");
  if (verdict === "部分支持") return tr("claim_verdict_partial");
  return tr("claim_verdict_manual");
}

/**
 * Map the schema-enforced verdict enum from claim mode to the localized label.
 * Unknown values fall back to manual review instead of inventing a verdict.
 *
 */
function onlineClaimVerdictFromEnum(conclusion: string): string {
  const labels = {
    supported: "claim_verdict_supported",
    possible_contradiction: "claim_verdict_contradiction",
    evidence_insufficient: "claim_verdict_insufficient",
    partially_supported: "claim_verdict_partial",
    needs_manual_review: "claim_verdict_manual",
  };
  return tr((labels as Record<string, string>)[conclusion] || "claim_verdict_manual");
}

/**
 * One claim -> one server-side web_search answer in claim mode.
 *
 */
async function fetchOnlineClaimVerdict(claim: string, signal: AbortSignal | undefined): Promise<OnlineClaimVerdictPayload> {
  const response = await window.AISystem6Capabilities.requestService("search.remote", {
    path: "/api/search/answer",
    init: {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        q: claim,
        mode: "claim",
        ...cloudCredentialTransportFields(),
      }),
      signal,
    },
  });
  if (!response.ok) throw new Error(await response.text());
  return response.json();
}

/**
 * Render per-claim online verification cards into the Review Desk facts pane.
 * The report is temporary model output: each card carries the same
 * "open the source in Reader before relying on it" boundary as Searcher.
 *
 */
function renderOnlineClaimResults(results: OnlineClaimResult[], scope: { type?: string; label?: string; } = {}) {
  claimResultsEl.classList.remove("is-hidden");
  claimResultsEl.replaceChildren();
  const title = document.createElement("h3");
  title.textContent = tr("claim_check_online_title");
  const meta = document.createElement("p");
  meta.className = "empty-folder-note";
  meta.textContent = `${tr("claim_check_online_scope")}: ${scope.label || tr("claim_scope_manuscript")}`;
  const note = document.createElement("p");
  note.className = "empty-folder-note";
  note.textContent = tr("claim_check_online_note");
  claimResultsEl.append(title, meta, note);

  results.forEach((entry) => {
    const card = document.createElement("div");
    card.className = "context-item";
    const claim = document.createElement("strong");
    claim.textContent = entry.claim;
    const verdict = document.createElement("p");
    verdict.textContent = `${tr("claim_verdict_label")}: ${entry.verdict}`;
    const answer = document.createElement("p");
    answer.textContent = entry.answer;
    card.append(claim, verdict, answer);
    (entry.citations || []).forEach((citation) => {
      if (!citation.url) return;
      const button = document.createElement("button");
      button.type = "button";
      button.className = "btn mini-btn citation-btn";
      button.textContent = citation.title || citation.url;
      button.addEventListener("click", () => openOnlineCitationInReader(citation.url));
      card.append(button);
    });
    claimResultsEl.append(card);
  });
  markClaimCheckComplete(results);
}

function openOnlineCitationInReader(url: string): void {
  return openClioWebCitationInReader(url);
}

// Answers whether a report was produced. The caller that records the run — the
// application registry's review intent — used to report success whatever
// happened in here, so a check that never reached a model still wrote a receipt
// saying the run completed.
async function runClaimCheck(options: { sectionOnly?: boolean; online?: boolean; } = {}): Promise<boolean> {
  if (!ensureTeachTextReviewState({ promoteSavedFinal: true })) return false;
  const fullBody = teachTextBodyInput.value.trim();
  if (!fullBody) {
    setStatus(tr("teachtext_empty"));
    return false;
  }

  const sectionOnly = options.sectionOnly === true;
  const section = sectionOnly ? selectedClaimCheckSection() : null;
  if (sectionOnly && !section?.text) {
    setStatus(tr("claim_section_empty"));
    renderClaimCheckSections();
    return false;
  }
  const body = section ? section.text : fullBody;
  const scope = section
    ? { type: "section", label: section.title, index: section.index }
    : { type: "manuscript", label: tr("claim_scope_manuscript") };
  currentClaimCheckScope = scope;
  const taskKey = section ? "claim-check-section" : "claim-check";
  const runningLabel = section ? tr("running_section_check", section.title) : tr("running_check");
  currentClaimCheckFileId = activeTextFileId || "";

  if (!beginLongTask(taskKey, runningLabel)) return false;
  openReviewDesk("facts");
  setClaimCheckWaiting(section ? tr("claim_check_scanning_section", section.title) : tr("claim_check_scanning"));

  try {
    if (options.online === true) {
      const claims = extractOnlineCheckClaims(body);
      if (!claims.length) {
        claimResultsEl.innerHTML = html`<div class="empty-folder-note">${html.raw(tr("claim_check_online_none"))}</div>`;
        setStatus(tr("claim_check_online_none"));
        return false;
      }
      const results: OnlineClaimResult[] = [];
      for (let index = 0; index < claims.length; index += 1) {
        setClaimCheckWaiting(tr("claim_check_online_checking", index + 1, claims.length));
        const data = await fetchOnlineClaimVerdict(claims[index] ?? "", getLongTaskSignal());
        const verdict = data?.verdict?.conclusion
          ? onlineClaimVerdictFromEnum(data.verdict.conclusion)
          : onlineClaimVerdict(data.answer);
        const citations = Array.isArray(data.citations) && data.citations.length
          ? data.citations
          : Array.isArray(data?.verdict?.sources)
            ? data.verdict.sources.map((url) => ({ url, title: url }))
            : [];
        results.push({
          claim: claims[index] ?? "",
          verdict,
          answer: String(data.answer || ""),
          citations,
        });
      }
      setClaimCheckWaiting(tr("claim_check_online_rendering"));
      renderOnlineClaimResults(results, currentClaimCheckScope);
      setStatus(tr("claim_check_online_done"));
      return true;
    }

    setClaimCheckWaiting(section ? tr("claim_check_retrieving_section", section.title) : tr("claim_check_retrieving"));
    const queryText = claimCheckQueryText(body);
    const context = await buildBudgetedProjectContext(queryText, {
      budget: Math.min(maxPipelineContextChars, 12000),
      topK: Math.min(maxPipelineReferenceChunks, 8),
      maxCuratedContextItems: 4,
      itemLimit: 1800,
      taskKind: "claim-check",
    });
    assignClaimCitationContextItems( lastRetrievedContextItems.map((contextItem) => ({ ...contextItem })));
    const writingObjectContext = getClaimCheckWritingObjectContext();
    const sourceCount = claimCitationContextItems.filter((item) => item.included !== false && !item.excluded).length;
    setClaimCheckWaiting(section ? tr("claim_check_generating_section", sourceCount, section.title) : tr("claim_check_generating", sourceCount));

    const prompt = `You are a forensic fact-checking editor for AI System 6.
Verify the factual claims in the ${section ? `selected TeachText section "${section.title}"` : "TeachText manuscript"} against the verification sources.
Return Markdown only. Do not return JSON.

Rules:
- Use only citation IDs that appear in VERIFICATION SOURCES, such as [S1], [S1:2], [M1], or [R2].
- Do not invent citation IDs.
- DocMap and Fact Queue are planning context. They may suggest what to inspect, but they are not evidence unless they cite a verification source.
- Extract concrete checkable claims first. Check each claim separately.
- If a claim is not supported by the verification sources, mark it "证据不足 / Evidence Insufficient".
- If a source appears to contradict the manuscript, mark it "可能矛盾 / Possible Contradiction".
- If a claim is too subjective or not factual, mark it "不需核查 / Not factual" and suggest tightening only if needed.
- Quote short evidence snippets from sources when available.
- If this is a section check, do not imply that the whole manuscript has been checked.
- Do not summarize vaguely. Prefer a row-by-row claim table.
- Write in ${currentLanguage === "zh" ? "Chinese" : "English"}.

Required Markdown format:
# ${currentLanguage === "zh" ? "事实核查报告" : "Claim Check Report"}

## ${currentLanguage === "zh" ? "核查范围" : "Scope"}
- ${currentLanguage === "zh" ? "核查对象：" : "Checked text:"}
- ${currentLanguage === "zh" ? "可用来源数量：" : "Available source count:"}
- ${currentLanguage === "zh" ? "限制：" : "Limit:"} ${currentLanguage === "zh" ? "只基于当前项目内来源，不联网，不凭常识补证据。" : "Project sources only; no web lookup and no evidence from model memory."}

## ${currentLanguage === "zh" ? "逐条主张核查" : "Claim-by-Claim Check"}
| ${currentLanguage === "zh" ? "位置" : "Location"} | ${currentLanguage === "zh" ? "主张" : "Claim"} | ${currentLanguage === "zh" ? "类型" : "Type"} | ${currentLanguage === "zh" ? "证据" : "Evidence"} | ${currentLanguage === "zh" ? "状态" : "Status"} | ${currentLanguage === "zh" ? "建议" : "Suggestion"} |
|---|---|---|---|---|---|
| ${currentLanguage === "zh" ? "段落/句子" : "Paragraph/sentence"} | ${currentLanguage === "zh" ? "可核查主张" : "Checkable claim"} | ${currentLanguage === "zh" ? "数字/时间/人物/因果/绝对化/引用/其他" : "number/date/person/causal/absolute/quote/other"} | ${currentLanguage === "zh" ? "短证据 + 来源 ID，或“无”" : "short evidence + source ID, or None"} | ${currentLanguage === "zh" ? "已支持/证据不足/可能矛盾/不需核查" : "Supported/Evidence Insufficient/Possible Contradiction/Not factual"} | ${currentLanguage === "zh" ? "保留、补来源、弱化、删去或改写方向" : "keep, add source, soften, remove, or revision direction"} |

## ${currentLanguage === "zh" ? "优先处理" : "Priorities"}
- ${currentLanguage === "zh" ? "列出最需要作者处理的 1-3 个风险。" : "List the 1-3 issues the author should handle first."}

CHECK SCOPE:
${section ? `Selected section: ${section.title}` : "Full TeachText manuscript"}

WRITING OBJECT CONTEXT:
${writingObjectContext || "No DocMap or fact queue saved for this project."}

VERIFICATION SOURCES:
${context || "No verification sources were found in the current Project Disk."}

${sectionOnly ? "TEACHTEXT SECTION:" : "TEACHTEXT MANUSCRIPT:"}
${body}`;

    lastServedWritingModel = "";
    const response = await fetchModelPayload({
      model: getLocalModelRequestName(),
      // A claim can rest on a figure. Only figures the draft cites are sent.
      messages: attachImagesToModelMessages(
        withMarkdownModelMessages([{ role: "user", content: prompt }]),
        teachTextFiguresReferencedIn(body)
      ),
      temperature: 0.1,
      max_tokens: 3000,
      ai_system6_task_kind: "critique",
      stream: true,
    }, getLongTaskSignal());

    let lastPreviewAt = 0;
    const content = await readRebuildMarkdownPackStream(response, (markdown) => {
      const now = Date.now();
      if (now - lastPreviewAt < 360) return;
      lastPreviewAt = now;
      setStatus(tr("claim_check_receiving", markdown.length));
      renderClaimCheckDraft(markdown);
    });
    const claimReportText = stripRebuildMarkdownFence(content);
    renderClaimResults(claimReportText);
    // The report is on screen the moment it renders, but nowhere durable
    // until the writer separately saves a Project CD copy; without a receipt
    // a claim check the writer never exports vanishes on reload.
    const claimReceiptId = await recordWritingRouteAnswer({
      projectId: activeProjectId,
      intent: sectionOnly ? "claim-check-section" : "claim-check",
      answerText: claimReportText,
    });
    settleWritingRouteAnswer(claimReceiptId, true, claimReportText);
    return true;
  } catch (error) {
    if (!isAbortError(error)) {
      console.error("Claim check failed", error);
      const message = tr("claim_check_error", friendlyErrorDetail(error));
      claimResultsEl.innerHTML = html`<div class="empty-folder-note">${message}</div>`;
      setStatus(message);
    }
    return false;
  } finally {
    endLongTask(taskKey);
  }
}

function markClaimCheckComplete(results: OnlineClaimResult[] = []): void {
  const project = getActiveProject();
  if (!project) return;
  const scope = currentClaimCheckScope || { type: "manuscript", label: "" };
  project.flowState = {
    ...(project.flowState || {}),
    check: scope.type === "manuscript" ? true : project.flowState?.check === true,
  };
  project.lastClaimCheck = {
    checkedAt: new Date().toISOString(),
    scope: scope.type,
    sectionTitle: scope.type === "section" ? scope.label : "",
    resultCount: Array.isArray(results) ? results.length : 0,
  };
  project.updatedAt = new Date().toISOString();
  window.AISystem6DeskState.saveDeskState();
  // Review Desk / Claim Check is the one producer of Finder Label suggestions:
  // it already read the whole manuscript and emitted structured risk. The
  // suggestion is written to the separate finderLabelSuggestion field (lazy
  // module, kept out of the boot bundle); the user adopts it in Get Info.
  if (typeof window.AISystem6LazyLoader?.ensureHkrrReviewModule === "function") {
    window.AISystem6LazyLoader.ensureHkrrReviewModule().then(() => {
      window.AISystem6HkrrReview?.suggestFinderLabelForClaimCheck?.(results, claimResultsEl?.innerText || "", currentClaimCheckFileId);
    });
  }
  setStatus(scope.type === "section" ? tr("claim_section_check_done", claimCheckScopeLabel(scope)) : tr("claim_check_done"));
}

function openSourceForContextItem(contextItem: CitationContextItem | null): void {
  if (contextItem?.kind === "scrap") {
    const scrap = scraps.find((item) => item.id === contextItem.id && isInActiveProject(item));
    if (scrap && canOpenScrapSource(scrap)) {
      const contract = sourceContractForScrap(scrap);
      if (contract.kind === "readerClip" && contract.url) {
        readerUrlInput.value = contract.url;
        window.AISystem6WindowManager.openWindow("reader");
        fetchReaderPage(contract.url);
        return;
      }
      if (contract.kind === "documentClip" && contract.fileId) {
        openTextFile(contract.fileId);
        return;
      }
    }
  }
  openCitationContextItem(contextItem);
}

function normalizeClaimSearchText(text: unknown): string {
  return String(text || "")
    .replace(/\[[^\]]+\]/g, "")
    .replace(/[“”"']/g, "")
    .replace(/\s+/g, " ")
    .trim();
}

function jumpToTeachTextClaim(claim: unknown): void {
  const text = teachTextBodyInput.value;
  const normalizedClaim = normalizeClaimSearchText(claim);
  if (!text.trim() || !normalizedClaim) {
    setStatus(tr("claim_jump_missing"));
    return;
  }

  const candidates = [
    String(claim || "").trim(),
    normalizedClaim,
    normalizedClaim.split(/[.;。！？!?]/)[0]?.trim(),
    normalizedClaim.slice(0, 120).trim(),
  ].filter((item, index, arr): item is string => !!item && item.length > 8 && arr.indexOf(item) === index);

  let start = -1;
  let found = "";
  for (const candidate of candidates) {
    start = text.indexOf(candidate);
    if (start >= 0) {
      found = candidate;
      break;
    }
  }

  if (start < 0) {
    const lowerText = text.toLowerCase();
    for (const candidate of candidates) {
      start = lowerText.indexOf(candidate.toLowerCase());
      if (start >= 0) {
        found = text.slice(start, start + candidate.length);
        break;
      }
    }
  }

  if (start < 0) {
    setStatus(tr("claim_jump_missing"));
    return;
  }

  window.AISystem6WindowManager.openWindow("teachText");
  teachTextBodyInput.focus();
  teachTextBodyInput.selectionStart = start;
  teachTextBodyInput.selectionEnd = start + found.length;
  clearStatus();
}

function renderClaimResults(markdown: string): void {
  claimResultsEl.innerHTML = markdownToSystemHtml(markdown);

  // Make REF IDs interactive (S for Scrapbook, D for File Floppy)
  let content = claimResultsEl.innerHTML;

  // Replace [REF-S-...]
  content = content.replace(/\[REF-S-([a-z0-9-]+)\]/gi, (match: string, id: string) => {
    return `<button class="btn mini-btn citation-btn" data-type="scrap" data-id="${id}">${match}</button>`;
  });

  // Replace [REF-D-...]
  content = content.replace(/\[REF-D-(\d+)\]/gi, (match: string, index: string) => {
    return `<button class="btn mini-btn citation-btn" data-type="disk" data-index="${index}">${match}</button>`;
  });

  content = content.replace(/\[([MR])(\d+)\]/gi, (match: string, prefix: string, index: string) => {
    return `<button class="btn mini-btn citation-btn" data-type="context" data-prefix="${prefix.toUpperCase()}" data-index="${index}">${match}</button>`;
  });

  content = content.replace(/\[S\d+(?::\d+)?\]/gi, (match: string) => {
    return `<button class="btn mini-btn citation-btn" data-type="source-ref" data-ref="${escapeHtml(match)}">${match}</button>`;
  });

  claimResultsEl.innerHTML = content;

  // Add listeners
  claimResultsEl.querySelectorAll<HTMLElement>(".citation-btn").forEach((btn) => {
    btn.addEventListener("click", () => {
      const type = btn.dataset.type;
      if (type === "scrap") {
        const scrapId = btn.dataset.id;
        const scrap = scraps.find((s) => s.id === scrapId);
        if (scrap) {
          assignSelectedScrapId( scrapId ?? null);
          // Try to find URL for Reader
          const urlMatch = scrap.source?.url ? [null, scrap.source.url] : scrap.body.match(/URL:\s*(https?:\/\/\S+)/i);
          if (urlMatch) {
            readerUrlInput.value = urlMatch[1]!; // both branches of urlMatch carry the url at [1]
            window.AISystem6WindowManager.openWindow("reader");
            fetchReaderPage(urlMatch[1]!);
          } else {
            window.AISystem6WindowManager.openWindow("scrapbook");
            renderScraps();
          }
        }
      } else if (type === "disk") {
        const index = parseInt(btn.dataset.index ?? "", 10);
        const chunks = getMountedTextDiskChunks();
        const chunk = chunks[index];
        if (chunk) {
          assignSelectedMountedFile( chunk.source!); // a mounted chunk always names its file
          window.AISystem6WindowManager.openWindow("textDisk");
          renderMountedTextDisk();
          openMountedTextFile(chunk.source!);
        }
      } else if (type === "context") {
        openCitationContextItem(resolveCitationRef(`[${btn.dataset.prefix}${btn.dataset.index}]`));
      } else if (type === "source-ref") {
        openCitationContextItem(resolveCitationRef(btn.dataset.ref ?? ""));
      }
    });
  });
  markClaimCheckComplete();
  window.AISystem6WritingFlow?.updateFlowGuideChecklist?.({ render: false });
}

// The outline/claim route's coordination surface (P4 pre-B/B6). The module is
// lazy, so callers reach it through the optional namespace; config.js keeps a
// proxy here before load so the first call still opens the module.
window.AISystem6OutlineClaim = Object.freeze({
  generateOutline,
  organizeQuestionSheet,
  organizeQuestionSheetCore,
  applyOrganizedQuestionSheet,
  expandOutline,
  runOutlineOperation,
  polishDraft,
  suggestDraft,
  runClaimCheck,
});
})();
