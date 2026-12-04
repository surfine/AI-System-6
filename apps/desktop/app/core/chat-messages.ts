// @ts-check
// Core runtime module: chat-messages.

// Loaded before app.js as a classic script; shares the AI System 6 global scope.

// A local handle on the desk-state save (floppy budget); the namespace's
// arrow still resolves the live function on every call.
import { activeAbortController, activeChatFileId, activeProjectId, activeTextFileId, assignActiveAbortController, assignActiveChatFileId, assignCompressedConversationMemory, assignLastAssistantText, assignLastContextBudget, assignLastModelMetrics, assignLastRetrievedContextItems, assignLastUserText, assignSelectedChatFileId, assignSelectedScrapId, assignWaitTimer, assistantMeterButton, attachedClipIds, chatFiles, clioScrollLatestButton, cloudConfig, cloudCredentialMode, cloudCredentialReady, cloudCredentialTransportFields, cloudRuntimeApiKey, composeToolsToggleButton, composerKeyHintEl, compressedConversationMemory, contextCharsPerToken, contextLengthInput, conversation, currentDocMap, currentLanguage, currentReaderPage, draftBodyInput, endpointInput, ensureClioProviderResolver, ensureModelUserErrors, ensureProductHelpRuntime, ensureSystemDictionaryData, form, getLocalModelDisplayName, getLocalModelRequestName, isSubscriptionCloudProvider, lastAssistantText, lastContextBudget, lastModelMetrics, lastRetrievedContextItems, lastUserText, localLmStudioConnectionEnabled, localModelState, maxAttachedContextChars, maxContextItemChars, messagesEl, meterElapsedEl, meterSpeedEl, meterStopEl, meterTokensEl, modalScrim, mountedTextDisk, openTransientFilePicker, outlineContentEl, performanceMeterInput, promptInput, questionSheetBodyInput, ragChunks, readerUrlInput, rememberInput, reservedOutputTokens, reservedSafetyTokens, scraps, selectedChatFileId, selectedDraftIndex, selectedScrapId, sideAskAnchorAppId, sideAskEnabled, syncPromptPlaceholder, systemDictionaryEntries, teachTextBodyInput, teachTextNameInput, waitTimer } from "../../app.ts";
import type { ScrapRecord } from "../features/scrapbook.ts";
import type { CompressedMemory, DocumentFile, EnabledSkill } from "../features/documents-chat.ts";
import { CLOUD_MODEL_CONTEXT_LENGTHS, buildProjectSourceRegistry, clipContextContent, contextSourceLabel, getContextSourceKey, getEffectiveContextTokens, getRagContextBudget, ragRankCache, retrieveContext, sourceCitationForContextItem, takeWithinBudget } from "./context-retrieval.ts";
import { CLIO_IMAGE_ACCEPT, CLIO_IMAGE_CHAT_CHAR_BUDGET, CLIO_IMAGE_MAX_REQUEST_BYTES, CLIO_IMAGE_MAX_SOURCE_BYTES, CLIO_IMAGE_PROJECT_CHAR_BUDGET, IMAGE_ATTACHMENT_MODEL_LIMIT, attachImagesToModelMessages, clioVisionImageFilesFromList, currentModelSupportsImageInputs, imageDataUrlDecodedBytes, normalizeClioImageInput, normalizeClioImageInputs, prepareClioImageInline } from "./image-attachments.ts";
import { translateTextWithLocalModel, updateTeachTextTranslateButton } from "../features/translation.ts";
import type { ClioImageInput } from "./image-attachments.ts";
import { currentContextRouteConfig, updateLocalModelState } from "./local-model-connection.ts";
import { markdownToSystemHtml } from "./markdown.ts";
import { showInputDialog, wireDialogEnterDefault } from "./modal.ts";
import { readModelTextStream, readWebSearchStream } from "./model-stream.ts";
import type { AssembledToolCall, ModelStreamUsage } from "./model-stream.ts";
import { isMultiFinderMode } from "./multi-finder.ts";
import { openCitationContextItem } from "./review-sections.ts";
import { prepareStreamingMarkdownPreview, renderStreamingMarkdownHtml } from "./streaming-markdown.ts";
import { html, serviceErrorDetail } from "./strings.ts";
import { renderSystemIcon, systemIconSvg } from "./system-icons.ts";
import { sideAskSourceDisplayLabel, updateMenuState } from "./window-manager.ts";
import { workspaceProfile, workspaceProfileDesktop } from "./workspace-profile.ts";
import { exposeDeskGlobals } from "./desk-globals.ts";
import { closeMenus, getApplicationCommandRegistry } from "./actions.ts";
import { fetchReaderPage } from "../features/reader.ts";
import { createScrap, ensureFolder, getSelectedScraps, renderAttachedClips, scrapDocumentText } from "../features/scrapbook.ts";
import { formatChatFile, formatChatFileMarkdown } from "../features/export-import.ts";
import { clioTalkAgentModeActive, ensureAppHost, ensureChatCachePolicyModule, ensureChatCompactionModule, ensureChatContextCapabilitiesModule, ensureChatRunDetailsModule, ensureLazySystemModule, ensurePromptFilesData, ensureUnifiedSpecContractsModule, isSmallLocalContext, tr, withMarkdownModelMessages } from "./config.ts";
import { classifyLmStudioError, clearStatus, friendlyErrorDetail, renderAboutMacintosh, scheduleRenderTasks, scheduleSettingsSave, setStatus, updateMenuStatus } from "./persistence-status.ts";
import { getActiveProject, getFolderPath, getProjectCdItems, getProjectFiles, getProjectFolders, getProjectScraps, getSelectedFolder, hasMountedFileDiskContext, isInActiveProject } from "../features/project-disk.ts";
import { cloneClioRunManifest, contentHash, editAndResendConversationMessage, formatClioTalkRunRecordBody, getActiveConversationFile, getAutoCallableProjectSkills, getProjectMemoryFiles, parseProjectSkillFile, revealChatFileInFinder, saveClioTalkRunRecord, saveSkillAutoCallReceipt } from "../features/documents-chat.ts";
import { renderDocuments } from "../windows/windows/documents/window.ts";
import { renderProjectDisks } from "../windows/windows/project-disk/window.ts";
import { renderScraps } from "../windows/windows/scrapbook/window.ts";
import { renderCloudStatePanel } from "../windows/windows/system-status/window.ts";
import { getTeachTextDocumentName, isTeachTextManuscriptRole, markTeachTextModified, syncTeachTextPreview, updateTeachTextBilingualExportButton, updateTeachTextBoundaries } from "../windows/windows/teachtext/window.ts";

export const saveC = window.AISystem6DeskState.saveDeskState;

type ChatMessagesGlobal = typeof globalThis & {
  quickDraftContextSnapshot: (record?: unknown) => ClioTalkQuickDraftContext;
  currentTimeMachinePage?: (ClioTalkTimeMachinePage & { reader?: { text?: string; title?: string } }) | null;
  runWritingTask: (options?: SendLocalModelTaskOptions & { userInput?: string }) => Promise<string>;
};

// An image in the in-memory registry: normalizeClioImageInput with
// includeRuntime always sets these.
type ClioImageRuntime = ClioImageInput & {
  file: File | null;
  objectUrl: string;
  fileToken: string;
  fileExpiresAt: number;
  fileBytes: number;
  credentialScope: string;
  state: string;
  generation: number;
  animated: boolean;
  inlineBlob: Blob | null;
};

function toClioImageRuntime(normalized: ClioImageInput | null): ClioImageRuntime | null {
  if (!normalized) return null;
  return {
    ...normalized,
    file: normalized.file instanceof File ? normalized.file : null,
    objectUrl: String(normalized.objectUrl || ""),
    fileToken: String(normalized.fileToken || ""),
    fileExpiresAt: Number(normalized.fileExpiresAt || 0) || 0,
    fileBytes: Math.max(0, Number(normalized.fileBytes || 0) || 0),
    credentialScope: String(normalized.credentialScope || ""),
    state: String(normalized.state || "pending"),
    generation: Number(normalized.generation || 0) || 0,
    animated: normalized.animated === true,
    inlineBlob: normalized.inlineBlob instanceof Blob ? normalized.inlineBlob : null,
  };
}

// prepareClioImageInline's answer (core/image-attachments).

type ClioImagePrepared = {
  inlineDataUrl: string;
  inlineBlob: Blob | null;
  decodedBytes?: number;
  width: number;
  height: number;
  sourceWidth?: number;
  sourceHeight?: number;
  animated: boolean;
};

// An image the writer chose and that has not been sent yet.
type PendingClioImage = {
  clientId: string;
  file: File | null;
  objectUrl: string;
  name: string;
  type: string;
  size: number;
  state: string;
  generation: number;
  prepared: ClioImagePrepared | null;
  prepareError: unknown;
  preparePromise: Promise<ClioImagePrepared | null> | null;
  prepareController: AbortController | null;
};

// One content block of an OpenAI-style chat message.
type ModelContentBlock = {
  type?: string;
  text?: string;
  file_id?: string;
  image_url?: { url: string; detail?: string };
  [field: string]: unknown;
};

// One message of a model request payload.
type ModelMessage = {
  role?: string;
  content?: unknown;
  [field: string]: unknown;
};


// The context item / source shape the grounding helpers read.
type ClioTalkContextItem = {
  id?: string;
  kind?: string;
  type?: string;
  title?: string;
  source?: string;
  name?: string;
  citationId?: string;
  [field: string]: unknown;
};

type ClioTalkGroundingSource = { key: string; citation: string; label: string; kind: string };

// A ClioTalk message in `conversation` or a saved Chat: the persisted record
// plus the fields ClioTalk writes onto it.
type ClioTalkMessage = ChatMessageRecord & {
  id?: string;
  imageInputs?: ClioImageInput[];
  deliveryState?: string;
  taskKind?: string;
  grounding?: ClioTalkGrounding | null;
  replyReceipt?: ClioTalkReplyReceipt | null;
  requestMessageId?: string;
  requestOptions?: ClioTalkReplayOptions;
  stopped?: boolean;
  incomplete?: boolean;
  finishReason?: string;
  runManifest?: ClioRunManifest | null;
  runRecordId?: string;
  temporaryChat?: boolean;
  manuscriptPatch?: ClioTalkManuscriptPatch | null;
  displayContent?: string;
  helpActions?: Array<{ action?: string; label?: string } | null>;
  imageInputIds?: string[];
  reading?: Array<{ name?: string; round?: number; ok?: boolean } | null>;
  providerResponse?: { id?: string; api?: string; provider?: string; endpoint?: string; model?: string; [field: string]: unknown } | null;
  aiSystem6ReceiptId?: string;
  localCommitWarning?: string;
  usage?: Record<string, unknown> | null;
};

// addMessage's options.
type ClioTalkMessageOptions = {
  messageRecord?: ClioTalkMessage | null;
  messageIndex?: number;
  grounding?: ClioTalkGrounding | null;
};

// Where a reply went once the writer used it (finishClioTalkUseResult).
type ClioTalkReplyReceipt = {
  state?: string;
  destinationName?: string;
  [field: string]: unknown;
};

// One file listed in a run manifest (same shape as features/documents-chat.ts).
type RunManifestFile = {
  name?: string;
  id?: string;
  path?: string;
  source?: string;
  hash?: string;
  body?: string;
  version?: string;
  reason?: string;
  kind?: string;
};

// The run manifest a reply's receipt reads (recordContextLoadout's runManifest;
// same shape as features/documents-chat.ts, which stores it on the run record).
type ClioRunManifest = {
  scope?: string;
  model?: string;
  taskKind?: string;
  parameters?: { temperature?: number; maxTokens?: number; stream?: boolean; };
  promptFiles?: RunManifestFile[];
  messageStack?: { index?: number; role?: string; label?: string; hash?: string; body?: string; }[];
  skillFiles?: RunManifestFile[];
  harnessFile?: RunManifestFile | null;
  inputFiles?: RunManifestFile[];
  scopeNote?: string;
  promptStack?: unknown[];
  [field: string]: unknown;
};

// A model request payload (OpenAI chat-completions shape plus the desk's own
// ai_system6_* and transport fields).
export type ModelPayload = {
  model?: string;
  messages?: ModelMessage[];
  stream?: boolean;
  temperature?: number;
  max_tokens?: number;
  ai_system6_task_kind?: string;
  ai_system6_record_loadout?: boolean;
  ai_system6_model_role?: string;
  ai_system6_model_fallback_reason?: string;
  _cloud_model?: string;
  _cloud_base_url?: string;
  _lmstudio_previous_response_id?: string;
  _lmstudio_previous_response_api?: string;
  [field: string]: unknown;
};

// The context budget a task kept (context-retrieval / fitChatPayloadToContext).
type ClioContextBudget = { contextTokens?: number; usedChars?: number; [field: string]: unknown };

// The cloud route's settings as this module reads them (features/cloud-model).
type ClioCloudConfig = {
  provider?: string;
  model?: string;
  active?: boolean;
  baseUrl?: string;
  credentialId?: string;
  balance?: { currency?: string; total?: unknown } | null;
  [field: string]: unknown;
};

// One DeepSeek price row, CNY per million tokens.
type CloudPricingRate = { inputCacheHit: number; inputCacheMiss: number; output: number };

// The token counters kept for the cloud usage readout.
type CloudUsageCounters = { total_tokens?: number; cached_tokens?: number; reasoning_tokens?: number; cost_cny?: number; [field: string]: unknown };

// modelMetricsFromResponse's answer.
type ClioModelMetrics = ReturnType<typeof modelMetricsFromResponse>;

// A provider's usage block, with the cache and reasoning details some send.
type ClioCloudUsage = ModelStreamUsage & {
  prompt_cache_hit_tokens?: number;
  prompt_cache_miss_tokens?: number;
  input_tokens_details?: { cached_tokens?: number } | null;
  prompt_tokens_details?: { cached_tokens?: number } | null;
  output_tokens_details?: { reasoning_tokens?: number } | null;
  completion_tokens_details?: { reasoning_tokens?: number } | null;
  [field: string]: unknown;
};

// The desk server's own metrics on a model response.
type ModelServerMetrics = {
  usage?: ClioCloudUsage;
  model?: string;
  elapsed_ms?: number;
  finish_reason?: string;
  provider_calls?: unknown;
  repair_attempts?: unknown;
  thinking_fallback_attempts?: unknown;
  call_stop?: { message?: string; [field: string]: unknown } | null;
  [field: string]: unknown;
};

// A chat-completions JSON response as this module reads it.
type ModelResponseData = {
  model?: string;
  usage?: ClioCloudUsage;
  ai_system6_metrics?: ModelServerMetrics;
  ai_system6_humanizer?: { repair_attempts?: unknown } | null;
  ai_system6_thinking_fallback?: { retried_without_thinking?: boolean } | null;
  ai_system6_lmstudio_response_id?: string;
  ai_system6_lmstudio_api?: string;
  choices?: Array<{ finish_reason?: string; message?: ModelMessage & { tool_calls?: unknown[] } }>;
  [field: string]: unknown;
};

// readJsonModelResult's answer: one model turn's text, metrics and message.
type ClioModelResult = Awaited<ReturnType<typeof readJsonModelResult>>;

// readModelBudget's answer.
type ClioModelBudget = Awaited<ReturnType<typeof readModelBudget>>;


// What a model call left on its invocation.
type ClioModelResultSnapshot = {
  metrics?: { usageSummary?: Record<string, unknown> | null; stopReason?: string; [field: string]: unknown };
  responseId?: string;
  responseApi?: string;
  [field: string]: unknown;
};

// One ClioTalk / writing task from assembly to receipt (createClioTaskInvocation).
export type ClioTaskInvocation = {
  id: string;
  projectId: string;
  documentId: string;
  userText: string;
  contextManifest: Record<string, unknown> | null;
  contextBudget: ClioContextBudget | null;
  assembly: ClioTaskAssembly;
  runManifest: Record<string, unknown> | null;
  modelResult: ClioModelResultSnapshot | null;
  grounding: ClioTalkGrounding | null;
  callBudget: Record<string, unknown> | null;
  nativeResponseScope: { provider: string; endpoint: string; model: string };
  activeProvider?: string;
  generated?: { toolLoopTruncated?: boolean; [field: string]: unknown } | null;
};

// The options a ClioTalk / writing request travels with (submitUserText,
// buildPayload, sendLocalModelTask, fetchModelPayload).
export type ClioTalkRequestOptions = {
  taskKind?: string;
  skipContext?: boolean;
  temporaryChat?: boolean;
  fileNative?: boolean;
  skipQuickDraftVent?: boolean;
  temperature?: number;
  maxTokens?: number;
  displayText?: string;
  branchChatId?: string;
  continuationMessageId?: string;
  imageInputIds?: string[];
  invocation?: ClioTaskInvocation | null;
  signal?: AbortSignal | null;
  userText?: string;
  userInput?: string;
  projectId?: string | null;
  callBudget?: Record<string, unknown> | null;
  contextTokens?: number;
  model?: string;
  isSideAskChat?: boolean;
};

// The closer DeskPerf.start hands back.
type ClioPerfEnd = ReturnType<DeskPerf["start"]>;

type FetchModelPayloadOptions = {

  route?: string;
  invocation?: ClioTaskInvocation | null;
  callBudget?: Record<string, unknown> | null;
  callKind?: string;
};

type ClioTalkGroundingOptions = ClioTalkRequestOptions;

// sendLocalModelTask's options: a request plus its prebuilt payload and stream hooks.
// The Quick Draft calls ClioTalk makes (features/quick-draft-handoff).
type ClioTalkQuickDraftApi = {
  captureVentText: (text: string, options: { sourceKind: string }) => Promise<{ count?: number; strategyCaptured?: boolean; [field: string]: unknown } | null> | { count?: number; strategyCaptured?: boolean; [field: string]: unknown } | null;
  ventEntryCount?: () => number;
  getContextSnapshot?: () => ClioTalkQuickDraftContext;
  runClioTalkAction?: (action: string) => unknown;
};

// submitUserText's options: a request plus the composer's own routing.

type ClioTalkSubmitOptions = ClioTalkRequestOptions & { quickDraftAction?: string; retryOf?: string };

export type SendLocalModelTaskOptions = ClioTalkRequestOptions & {
  // Callers build their messages through runtimes whose declarations still
  // answer unknown[] (AISystem6ModelTaskRuntime.buildVisionMessages and kin).
  payload?: Omit<ModelPayload, "messages"> & { messages?: unknown[] };
  streamPreference?: string;
  onToken?: (content: string) => void;
  onAutoSkillCall?: (calls: Array<Record<string, unknown>>) => void;
  onToolActivity?: (calls: Array<{ name?: unknown }>) => void;
};

// The prompt file a runtime resolves (core/question-sheet ResolvedPromptFile).

type ResolvedPromptFile = { status?: string; body?: string; path?: string; source?: string; hash?: string };

// A saved Chat's messages, read as ClioTalk messages; anything that is not
// an array reads as no messages.
function asClioTalkMessages(messages: unknown): ClioTalkMessage[] {
  return Array.isArray(messages) ? messages : [];
}

// A System Dictionary entry as product help reads it.
type ClioProductHelpEntry = {
  id?: string;
  term?: string;
  termZh?: string;
  aliases?: string[];
  definition?: string;
  definitionZh?: string;
  definitionEn?: string;
  chineseExplanation?: string;
  action?: string;
  actionLabel?: string;
  actionLabelZh?: string;
  [field: string]: unknown;
};

type ClioProductHelpTopic = { id?: string; entry?: ClioProductHelpEntry | null; [field: string]: unknown };

// AISystem6ProductHelpRuntime.resolveProductHelpRoute's answer.
type ClioProductHelpRoute = { route: string; reason: string; topics: ClioProductHelpTopic[]; [field: string]: unknown };

// A Project Dictionary term (windows/dictionary).
type ClioProjectDictionaryTerm = { term?: string; definition?: string; chineseExplanation?: string; kind?: string; avoid?: string[]; [field: string]: unknown };

// A scrap as the context assembly reads it.
type ClioTalkScrap = DeskRecord & {
  projectId?: string | null;
  tags?: string[];
  body?: string;
  source?: { type?: string; url?: string; site?: string; [field: string]: unknown } | null;
};

// A Skill file whose parse came back valid: its manifest is present.
type ClioTalkSelectedSkill = {
  file: DocumentFile;
  parsed: ClioTalkParsedSkill & { manifest: { id?: string; name?: string; version?: string; [field: string]: unknown }; references?: string[] };
};

// A writing surface a reply can be written into.
type ClioTalkUseResultInput = HTMLTextAreaElement | HTMLInputElement;

type ClioTalkUseResultSelectionRange = { start: number; end: number; text: string };

// One destination in the Use Result dialog (getClioTalkUseResultTargets).
type ClioTalkUseResultTargetBase = {
  id: string;
  label: string;
  help: string;
  before: string;
  selection: ClioTalkUseResultSelectionRange;
  available: boolean;
  unavailableReason?: string;
};

// A writing surface the reply is written into (clioTalkUseResultTextTarget).
type ClioTalkUseResultTextTarget = ClioTalkUseResultTargetBase & {
  kind: "text";
  input?: ClioTalkUseResultInput | null;
  write: (value: string) => boolean;
};

// A new Scrapbook clipping or project document made from the reply.
type ClioTalkUseResultCreateTarget = ClioTalkUseResultTargetBase & { kind: "create" };

type ClioTalkUseResultTarget = ClioTalkUseResultTextTarget | ClioTalkUseResultCreateTarget;

// A reply's proposed manuscript edit (clioTalkProposedManuscriptPatch).
type ClioTalkManuscriptPatch = { target: string; replacement: string; reason?: string };

type ClioTalkUseResultChoice = { target: ClioTalkUseResultTarget; mode: string; patch: ClioTalkManuscriptPatch | null };

type ClioTalkUseResultDestination = { type?: string; id: string | undefined; name: string };


// What applyClioTalkUseResult remembers so Undo can take the write back.
type ClioTalkUseResultUndo = {
  kind: "text";
  targetId?: string;
  before: string;
  after: string;
  destination: ClioTalkUseResultDestination;
  delivery?: Record<string, unknown>;
} | {
  kind: "scrapbook" | "project-document";
  createdId: string;
  destination: ClioTalkUseResultDestination;
  delivery?: Record<string, unknown>;
};

// What a ClioTalk turn remembers of its request so it can be continued or retried.
type ClioTalkReplayOptions = {
  taskKind: string;
  skipContext?: boolean;
  temporaryChat?: boolean;
  fileNative?: boolean;
  skipQuickDraftVent?: boolean;
  temperature?: number;
  maxTokens?: number;
  displayText?: string;
  branchChatId?: string;
  continuationMessageId?: string;
  imageInputIds?: string[];
};

// A project file, scrap or chat as the run assembly reads it.
type ClioTalkProjectFile = DeskRecord & {
  path?: string;
  folderId?: string | null;
  artifactKind?: string;
  type?: string;
  body?: string;
  skillManifest?: { name?: string; version?: string; [field: string]: unknown } | null;
  messages?: ChatMessageRecord[];
};

// One file the run assembly names in its receipt (clioTalkFileDescriptor).
type ClioTalkFileDescriptor = {
  id: string;
  name: string;
  kind: string;
  path: string;
  source: string;
  version: string;
  reason: string;
  body: string;
  hash: string;
  label?: string;
};

type ClioTalkFileDescriptorOverrides = Partial<ClioTalkFileDescriptor>;

// parseProjectSkillFile's answer as the assembly reads it.
type ClioTalkParsedSkill = { valid?: boolean; manifest?: { name?: string; version?: string; [field: string]: unknown } | null; [field: string]: unknown };

type ClioTalkSkillEntry = { file: ClioTalkProjectFile; parsed: ClioTalkParsedSkill | null; reason?: string };

// What a task invocation assembled for its receipt.
// A basis entry before uniqueClioTalkGroundingSources keeps it: anchors,
// Endfield and the run receipt each contribute their own shape of these.
type ClioTalkGroundingSourceLike = {
  key?: string;
  label?: string;
  kind?: string;
  citation?: string;
  index?: number;
  [field: string]: unknown;
};

// captureClioTalkGroundingSnapshot's answer, kept on the reply.
type ClioTalkGrounding = {
  sources: ClioTalkGroundingSourceLike[];
  sourceCount: number;
  missing: string[];
  contextPanelAvailable: boolean;
  usedContext: boolean;
  projectMemoryIds: unknown[];
};

// A lazy app registered as a SideAsk retrieval anchor (app/core/aaron-blog-grounding.js).
type SideAskAnchorHook = {
  label: () => string;
  prepare: (userText: string, signal: AbortSignal) => Promise<unknown> | unknown;
  grounding: () => { sources?: ClioTalkGroundingSourceLike[] } | null | undefined;
  context: (language: string) => string;
  reveal: (source: ClioTalkGroundingSourceLike) => unknown;
};

// The Time Machine page the SideAsk anchor reads (features/time-machine).
type ClioTalkTimeMachinePage = { title?: string; reader?: { text?: string; title?: string } | null };

type ClioTaskAssembly = {
  promptFiles: ClioTalkFileDescriptor[];
  skillFiles: ClioTalkFileDescriptor[];
  harnessFile?: ClioTalkFileDescriptor | null;
  inputFiles: ClioTalkFileDescriptor[];
  imageInputs: Array<Record<string, unknown>>;
  contextItems: ClioTalkContextItem[];
  [field: string]: unknown;
};

// What a caught failure may carry: the stream, service and storage errors
// this module raises set these fields on an Error.
type ClioTaskError = Error & {
  code?: string;
  status?: number;
  warning?: string;
  partialContent?: string;
  detail?: string;
  finishReason?: string;
  userText?: string;
};



// One query for a message's content node; every reader of a bubble's body
// goes through here so the selector has a single spelling.
export function messageBody(item: ParentNode): HTMLElement | null {
  return item.querySelector<HTMLElement>(".message-content");
}

export function translationButtonLabel(targetLanguage: string): string {
  return targetLanguage === "zh" ? tr("translate_to_chinese") : tr("translate_to_english");
}

export function appendMessageTranslation(actions: HTMLElement, item: HTMLElement, role: string, content: string): void {
  const targetLanguage = window.AISystem6Translation.getTranslationTargetForUi(content);
  if (!targetLanguage) return;

  const translateBtn = document.createElement("button");
  translateBtn.className = "btn mini-btn";
  translateBtn.textContent = role === "user" ? tr("show_translation") : translationButtonLabel(targetLanguage);
  translateBtn.onclick = async () => {
    const existing = item.querySelector(".message-translation");
    if (existing) {
      existing.remove();
      return;
    }

    translateBtn.disabled = true;
    const originalLabel = translateBtn.textContent;
    translateBtn.textContent = tr("translating_selection");
    setStatus(tr("translating_selection"));

    try {
      const translated = await translateTextWithLocalModel(content, targetLanguage, { preserveMarkdown: true });
      const translation = document.createElement("div");
      translation.className = "message-translation";
      translation.innerHTML = html`<b>${window.AISystem6Translation.formatTranslationMeta(targetLanguage, new Date().toISOString(), role === "user" ? tr("you") : tr("assistant"), window.AISystem6Translation.currentTranslationModel())}</b><div>${html.raw(markdownToSystemHtml(translated))}</div>`;
      messageBody(item)?.append(translation);
      scrollMessagesToLatest();
      clearStatus();
    } catch (rawError) {
    const error = rawError;
      setStatus(tr("translation_failed", friendlyErrorDetail(error)));
    } finally {
      translateBtn.disabled = false;
      translateBtn.textContent = originalLabel;
    }
  };

  actions.append(translateBtn);
}

export function formatClioTalkGroundingSource(contextItem: ClioTalkContextItem | null | undefined): ClioTalkGroundingSource | null {
  if (!contextItem) return null;
  const rawLabel = typeof contextSourceLabel === "function"
    ? contextSourceLabel(contextItem)
    : (contextItem.title || contextItem.source || contextItem.name || "");
  const label = typeof rawLabel === "string" ? rawLabel : String(rawLabel || "");
  if (!label) return null;
  const citation = String(contextItem.citationId || (typeof sourceCitationForContextItem === "function" ? sourceCitationForContextItem(contextItem) : "") || "");
  return {
    key: typeof getContextSourceKey === "function" ? getContextSourceKey(contextItem) : `${contextItem.kind || "context"}:${contextItem.id || label}`,
    citation,
    label,
    kind: contextItem.kind || contextItem.type || "",
  };
}

export function clioTalkAttachedClipSources() {
  if (!attachedClipIds?.size) return [];
  return [...attachedClipIds].map((id) => {
    const scrap = scraps.find((item) => item.id === id && isInActiveProject(item));
    if (!scrap) return null;
    return formatClioTalkGroundingSource({
      id: scrap.id,
      title: scrap.title,
      source: scrap.source?.url || scrap.title,
      sourceType: scrap.source?.type || "",
      site: scrap.source?.site || "",
      url: scrap.source?.url || "",
      kind: "scrap",
      projectId: scrap.projectId,
      tags: scrap.tags || [],
    });
  }).filter(Boolean);
}

type ClioTalkSession = ReturnType<typeof snapshotClioTalkRuntimeState>;
export let sideAskClioTalkSession: ClioTalkSession | null = null;
export let sideAskClioTalkAnchor = "";
export let quickDraftClioTalkSession: ClioTalkSession | null = null;
export let clioTalkAutoFollow = true;
export let clioTalkTemporaryMode = false;
export let clioProductHelpRoute: ClioProductHelpRoute = { route: "chat", reason: "ordinary-chat", topics: [] };
export let clioTalkFindQuery = "";
export let clioTalkFindMatchIndex = -1;
export let pendingClioTalkFileName = "";
export const clioTalkUseResultUndoByMessageId = new Map<string, ClioTalkUseResultUndo>();

export function getPendingClioTalkFileName() {
  if (!pendingClioTalkFileName) pendingClioTalkFileName = window.AISystem6ExportImport.getChatFileTitle();
  return pendingClioTalkFileName;
}

export function getPendingClioTalkFolder() {
  if (typeof getSelectedFolder !== "function" || typeof getProjectFolders !== "function") return null;
  return getSelectedFolder() || getProjectFolders()[0] || null;
}

export function clioTalkPendingObjectPath() {
  const project = getActiveProject();
  if (!project) return "";
  const folder = getPendingClioTalkFolder();
  const folderPath = folder && typeof getFolderPath === "function"
    ? getFolderPath(folder.id).join(" / ")
    : (typeof window.AISystem6ProjectDisk.preferredFolderName === "function" ? window.AISystem6ProjectDisk.preferredFolderName() : "");
  return [project.name, folderPath, getPendingClioTalkFileName()].filter(Boolean).join(" / ");
}

export function clioTalkIsNearLatest() {
  if (!messagesEl) return true;
  return messagesEl.scrollHeight - messagesEl.scrollTop - messagesEl.clientHeight <= 56;
}

export function syncClioTalkScrollAffordance() {
  if (!clioScrollLatestButton) return;
  clioScrollLatestButton.classList.toggle("is-hidden", clioTalkAutoFollow || clioTalkIsNearLatest());
}

export function handleClioTalkMessagesScroll() {
  clioTalkAutoFollow = clioTalkIsNearLatest();
  syncClioTalkScrollAffordance();
}

export function scrollMessagesToLatest({ force = false } = {}) {
  if (!messagesEl) return;
  if (!force && !clioTalkAutoFollow) {
    syncClioTalkScrollAffordance();
    return;
  }
  clioTalkAutoFollow = true;
  const scroll = () => {
    if (!force && !clioTalkAutoFollow) {
      syncClioTalkScrollAffordance();
      return;
    }
    messagesEl.scrollTop = messagesEl.scrollHeight;
    syncClioTalkScrollAffordance();
  };
  scroll();
  requestAnimationFrame(scroll);
}

export async function findInClioTalkConversation(query: string = "", options: { prompt?: boolean; advance?: boolean } = {}) {
  let requested = String(query || "").trim();
  if (!requested && options.prompt !== false) {
    requested = String(await showInputDialog({
      message: tr("clio_find_prompt"),
      defaultValue: clioTalkFindQuery,
    }) || "").trim();
  }
  if (!requested) {
    setStatus(tr("clio_find_empty"));
    return null;
  }

  const normalized = requested.toLocaleLowerCase();
  const matches = conversation.filter((message) => (
    String(message?.content || "").toLocaleLowerCase().includes(normalized)
  ));
  if (!matches.length) {
    clioTalkFindQuery = requested;
    clioTalkFindMatchIndex = -1;
    setStatus(tr("clio_find_no_match", requested));
    return null;
  }

  if (clioTalkFindQuery.toLocaleLowerCase() !== normalized) {
    clioTalkFindQuery = requested;
    clioTalkFindMatchIndex = 0;
  } else {
    clioTalkFindMatchIndex = options.advance === false
      ? Math.max(0, clioTalkFindMatchIndex)
      : (clioTalkFindMatchIndex + 1) % matches.length;
  }

  const record = matches[clioTalkFindMatchIndex];
  const item = record?.id
    ? messagesEl?.querySelector(`[data-message-id="${record.id}"]`)
    : null;
  if (item) {
    (item as HTMLElement).tabIndex = -1;
    (item as HTMLElement).scrollIntoView({ behavior: "smooth", block: "center" });
    (item as HTMLElement).focus({ preventScroll: true });
  }
  setStatus(tr("clio_find_result", clioTalkFindMatchIndex + 1, matches.length));
  return record;
}

export async function findNextInClioTalkConversation() {
  return findInClioTalkConversation(clioTalkFindQuery, {
    prompt: !clioTalkFindQuery,
    advance: true,
  });
}

export function renderClioTalkWelcome() {
  if (!messagesEl) return;
  const existingWelcome = messagesEl.querySelector(":scope > .clio-welcome");
  if (messagesEl.children.length && !(messagesEl.children.length === 1 && existingWelcome)) return;
  if (existingWelcome) messagesEl.replaceChildren();
  const item = document.createElement("article");
  item.className = "message assistant clio-welcome";
  item.setAttribute("aria-label", clioTalkAssistantDisplayName());
  // Welcome must not steal keyboard focus from the writer's current surface.
  // Starters and Send focus the prompt only after an explicit click.

  item.insertAdjacentHTML("beforeend", renderSystemIcon("assistant", {
    size: "ordinary",
    className: "clio-welcome-icon",
  }));

  const speaker = document.createElement("div");
  speaker.className = "speaker";
  speaker.textContent = clioTalkAssistantDisplayName();

  const body = document.createElement("div");
  body.className = "message-content";
  const modelReady = clioTalkModelReady();
  const providerState = window.AISystem6ClioProvider?.snapshot?.() || { status: "idle" };
  const providerResolving = !modelReady && ["idle", "resolving"].includes(providerState.status);
  // The welcome copy promises an active check ("AI System 6 checks the model
  // routes already available on this device"). Nothing started that check on
  // its own — the resolver module only loaded on message submit — so a
  // writer with no model connected saw this text sit unchanged forever.
  // ensureClioProviderResolver() no-ops once loaded and resolve() returns
  // the same in-flight promise on a second call, so triggering both here
  // just makes the promised check actually happen.
  if (providerResolving && typeof ensureClioProviderResolver === "function") {
    ensureClioProviderResolver()
      .then(() => window.AISystem6ClioProvider?.resolve?.({ reason: "welcome" }))
      .catch(() => {});
  }
  // First use is About's "First time here"; ClioTalk always opens with its
  // ordinary welcome. No read-only branch: a window that does not hold the
  // write lease still talks, still saves, and must not be greeted by an
  // explanation of a lock that no longer stops it.
  const welcomeKey = providerResolving
    ? "clio_provider_resolving_message"
    : !modelReady
      ? "clio_model_required_message"
      : (sideAskEnabled && !isMultiFinderMode()
        ? "sideask_welcome_message"
        : (clioTalkTemporaryMode ? "temporary_welcome_message" : "welcome_message"));
  body.innerHTML = html`<p>${html.raw(tr(welcomeKey))}</p>`;
  // The website's own AI is what a visitor gets by default, so the honest
  // reason they cannot send is usually not "connect a model" -- it is that the
  // shared budget for today is spent. The resolver already knows which it is.
  if (!modelReady && !providerResolving && providerState.quota?.state === "exhausted") {
    body.insertAdjacentHTML("beforeend", `<p><span>${tr("clio_shared_quota_spent")}</span></p>`);
  }

  if (modelReady && !sideAskEnabled && !clioTalkTemporaryMode) {
    const actions = document.createElement("div");
    actions.className = "clio-welcome-actions";
    [
      ["open-clio-attachment-picker", "compose_attach_project_file"],
      ["open-writing-studio", "clio_welcome_writing_studio"],
      ["paste-clio-interview", "clio_welcome_paste_interview"],
    ].forEach(([action, labelKey]) => {
      const button = document.createElement("button");
      button.type = "button";
      button.className = "btn";
      button.dataset.action = action;
      button.textContent = tr(String(labelKey || ""));
      button.disabled = action === "open-clio-attachment-picker" && !getActiveProject();
      actions.append(button);
    });
    body.append(actions);
  }

  item.append(speaker, body);
  messagesEl.append(item);
  if (typeof syncClioTalkConnectTitlebar === "function") syncClioTalkConnectTitlebar();
}

export function clioTalkModelReady() {
  const cloudReady = !!(
    typeof cloudConfig !== "undefined"
    && cloudConfig?.active
    && cloudConfig?.provider
    && cloudCredentialReady()
    && cloudConfig?.model
  );
  return cloudReady || localModelConnectedForRequests() || window.AISystem6BuiltInLocal?.active === true;
}

// One readiness question for the whole product. ClioTalk owns the original
// answer - it has disabled Send and explained why since the beginning - and the
// writing route now asks the same question instead of inventing a second rule
// or, as before, asking nothing at all.
export function modelReadyForRequests() {
  return clioTalkModelReady() === true;
}

// Direct ClioTalk images have two lives. A pending entry owns the browser File
// the writer just chose. An active entry owns the bounded inline copy that may
// be saved with the Chat and, for an own-key cloud route, a signed one-hour
// token that exists only in this tab. No entry from either map is serialized.
export let pendingClioImageInputs = new Map<string, PendingClioImage>();
export let activeClioImageInputs = new Map<string, ClioImageRuntime>();
export let clioImageGeneration = 0;
export let clioImageCredentialGeneration = 0;
export let clioImageExpiryTimer: ReturnType<typeof setTimeout> | undefined = undefined;
export let clioImagePreparationTail: Promise<unknown> = Promise.resolve();
export let clioImageOriginRevision = 0;
export let clioImageOriginCache = { revision: -1, origins: new Map<string, ClioImageInput>() };

export function clioImageOwnKeyMode() {
  if (typeof cloudConfig === "undefined" || !cloudConfig?.active || cloudConfig.provider !== "deepseek") return false;
  const mode = typeof cloudCredentialMode === "function" ? cloudCredentialMode() : "none";
  return mode === "byok" || mode === "stored";
}

export function currentClioImageCredentialScope() {
  if (!clioImageOwnKeyMode()) return "inline";
  const mode = cloudCredentialMode();
  return `deepseek:${mode}:${String(cloudConfig?.credentialId || clioImageCredentialGeneration)}`;
}

export function clioImageSafeDescriptor(input: ClioImageInput | undefined): ClioImageInput | null {
  return normalizeClioImageInput(input) || null;
}

export function invalidateClioImageOriginCache() {
  clioImageOriginRevision += 1;
  clioImageOriginCache = { revision: -1, origins: new Map<string, ClioImageInput>() };
}

export function clioImageInputOrigins(messages: ReadonlyArray<ClioTalkMessage> = conversation): Map<string, ClioImageInput> {
  if (messages === conversation && clioImageOriginCache.revision === clioImageOriginRevision) {
    return clioImageOriginCache.origins;
  }
  const byId = new Map<string, ClioImageInput>();
  (Array.isArray(messages) ? messages : []).forEach((message: ClioTalkMessage) => {
    normalizeClioImageInputs(message?.imageInputs || []).forEach((input: ClioImageInput) => byId.set(input.clientId, input));
  });
  if (messages === conversation) {
    clioImageOriginCache = { revision: clioImageOriginRevision, origins: byId };
  }
  return byId;
}

export function clioImageInlineCharsForMessages(messages: ReadonlyArray<ClioTalkMessage> = []): number {
  return [...clioImageInputOrigins(messages).values()]
    .reduce((sum: number, input) => sum + String(input.inlineDataUrl || "").length, 0);
}

export function clioImageProjectInlineChars() {
  const files = typeof getProjectFiles === "function" ? getProjectFiles() : [];
  const stored = files
    .filter((file) => file?.type === "chat")
    .reduce((sum: number, file) => sum + clioImageInlineCharsForMessages(asClioTalkMessages(file.messages)), 0);
  const activeFile = typeof getActiveConversationFile === "function" ? getActiveConversationFile() : null;
  return activeFile ? stored - clioImageInlineCharsForMessages(asClioTalkMessages(activeFile.messages)) + clioImageInlineCharsForMessages(conversation) : stored;
}

export function clioImagePersistentDescriptors(ids: Iterable<unknown> = []): ClioImageInput[] {
  return Array.from(ids || [])
    .map((id) => activeClioImageInputs.get(String(id || "")))
    .map(clioImageSafeDescriptor)
    .filter((descriptor): descriptor is ClioImageInput => Boolean(descriptor));
}

export function clioImageReceiptDescriptors(ids: Iterable<unknown> = []) {
  return clioImagePersistentDescriptors(ids).map((descriptor) => {
    const { inlineDataUrl, ...input } = descriptor;
    return { ...input, inlineBytes: imageDataUrlDecodedBytes(inlineDataUrl) };
  });
}

export function clioImageActiveIds() {
  const now = Date.now();
  const scope = currentClioImageCredentialScope();
  activeClioImageInputs.forEach((input) => {
    if (input.fileToken && (input.fileExpiresAt <= now || input.credentialScope !== scope)) {
      input.fileToken = "";
      input.fileExpiresAt = 0;
      input.transport = "inline";
    }
  });
  return [...activeClioImageInputs.values()]
    .filter((input) => !input.removedAt && input.inlineDataUrl)
    .slice(0, IMAGE_ATTACHMENT_MODEL_LIMIT)
    .map((input) => input.clientId);
}

export function clioImageInputsForIds(ids: unknown[] = []): ClioImageRuntime[] {
  const requested = Array.isArray(ids) && ids.length ? ids : clioImageActiveIds();
  const scope = currentClioImageCredentialScope();
  const now = Date.now();
  return requested.map((id) => activeClioImageInputs.get(String(id || ""))).filter((input): input is ClioImageRuntime => Boolean(input)).map((input) => {
    if (input.fileToken && (input.fileExpiresAt <= now || input.credentialScope !== scope)) {
      input.fileToken = "";
      input.fileExpiresAt = 0;
      input.transport = "inline";
    }
    return input;
  }).filter((input) => input.inlineDataUrl && !input.removedAt).slice(0, IMAGE_ATTACHMENT_MODEL_LIMIT);
}

export function scheduleClioImageExpiry() {
  clearTimeout(clioImageExpiryTimer);
  const expiries = [...activeClioImageInputs.values()]
    .map((input) => Number(input.fileExpiresAt || 0))
    .filter((value) => value > Date.now());
  if (!expiries.length) return;
  const delay = Math.max(50, Math.min(...expiries) - Date.now() + 25);
  clioImageExpiryTimer = setTimeout(() => {
    clioImageActiveIds();
    renderAttachedClips();
    scheduleClioImageExpiry();
  }, Math.min(delay, 0x7fffffff));
}

export function clioImageCredentialHeaders() {
  const headers: Record<string, string> = {};
  if (typeof cloudRuntimeApiKey === "string" && cloudRuntimeApiKey) {
    headers["X-AI-System6-Cloud-API-Key"] = cloudRuntimeApiKey;
  } else if (cloudConfig?.credentialId) {
    headers["X-AI-System6-Cloud-Credential-ID"] = String(cloudConfig.credentialId);
  }
  return headers;
}

export async function deleteClioRemoteImage(input: ClioImageInput | undefined, signal: AbortSignal | null = null): Promise<boolean> {
  const token = String(input?.fileToken || "");
  if (!token) return false;
  try {
    const response = await window.AISystem6Capabilities.requestService("cloud.files.delete", {
      init: {
        method: "DELETE",
        signal,
        headers: { "Content-Type": "application/json", ...clioImageCredentialHeaders() },
        body: JSON.stringify({ file_token: token }),
      },
    });
    return response.ok;
  } catch {
    return false;
  }
}

export function markClioImageRemoved(clientId: string): void {
  const removedAt = new Date().toISOString();
  conversation.forEach((message: ClioTalkMessage) => {
    if (!Array.isArray(message?.imageInputs)) return;
    message.imageInputs = message.imageInputs.map((input: ClioImageInput) => input?.clientId === clientId ? { ...input, removedAt } : input);
  });
  invalidateClioImageOriginCache();
}

export function releasePendingClioImageSource(pending: PendingClioImage | undefined): void {
  pending?.prepareController?.abort?.();
  if (pending?.objectUrl) URL.revokeObjectURL(pending.objectUrl);
  if (pending?.prepared) pending.prepared.inlineBlob = null;
  if (pending) {
    pending.file = null;
    pending.objectUrl = "";
    pending.prepared = null;
  }
}

export function releaseActiveClioImageSource(input: ClioImageInput | undefined): void {
  if (!input) return;
  if (input.objectUrl) URL.revokeObjectURL(input.objectUrl);
  input.file = null;
  input.objectUrl = "";
  input.inlineBlob = null;
}

export function removeClioImageInput(clientId: unknown, options: { persist?: boolean } = {}): boolean {
  const id = String(clientId || "");
  const pending = pendingClioImageInputs.get(id);
  releasePendingClioImageSource(pending);
  pendingClioImageInputs.delete(id);
  const active = activeClioImageInputs.get(id);
  activeClioImageInputs.delete(id);
  releaseActiveClioImageSource(active);
  if (active?.fileToken) void deleteClioRemoteImage(active);
  if (options.persist !== false) {
    markClioImageRemoved(id);
    persistClioTalkConversationMutation();
  }
  renderAttachedClips();
  scheduleClioImageExpiry();
  return !!(pending || active);
}

export function clearClioImageInputs(options: { persist?: boolean } = {}): void {
  if ([...pendingClioImageInputs.values()].some((input) => input.state === "uploading")) {
    activeAbortController?.abort();
  }
  clioImageGeneration += 1;
  [...pendingClioImageInputs.keys()].forEach((id) => removeClioImageInput(id, { persist: options.persist }));
  [...activeClioImageInputs.keys()].forEach((id) => removeClioImageInput(id, { persist: options.persist }));
  pendingClioImageInputs = new Map();
  activeClioImageInputs = new Map();
  clearTimeout(clioImageExpiryTimer);
  renderAttachedClips();
}

export function invalidateClioImageFileTokens(reasonKey: string = "clio_image_credential_changed"): void {
  if ([...pendingClioImageInputs.values()].some((input) => input.state === "uploading")) {
    activeAbortController?.abort();
  }
  clioImageGeneration += 1;
  clioImageCredentialGeneration += 1;
  activeClioImageInputs.forEach((input) => {
    if (input.fileToken) void deleteClioRemoteImage(input);
    input.fileToken = "";
    input.fileExpiresAt = 0;
    input.transport = "inline";
    input.credentialScope = "";
  });
  if (activeClioImageInputs.size && typeof setStatus === "function") setStatus(tr(reasonKey));
  renderAttachedClips();
}

export function restoreClioImageInputsFromConversation() {
  clearClioImageInputs({ persist: false });
  invalidateClioImageOriginCache();
  const origins = clioImageInputOrigins(conversation);
  for (const input of origins.values()) {
    if (input.removedAt || !input.inlineDataUrl) continue;
    const runtime: ClioImageRuntime | null = toClioImageRuntime(normalizeClioImageInput({ ...input, state: "active", transport: "inline" }, { includeRuntime: true }));
    if (runtime) activeClioImageInputs.set(runtime.clientId, runtime);
    if (activeClioImageInputs.size >= IMAGE_ATTACHMENT_MODEL_LIMIT) break;
  }
  renderAttachedClips();
}

export function startPendingClioImagePreparation(pending: PendingClioImage): Promise<ClioImagePrepared | null> {
  if (pending?.prepared) return Promise.resolve(pending.prepared);
  if (pending?.preparePromise && !pending.prepareError && !pending.prepareController?.signal?.aborted) {
    return pending.preparePromise;
  }
  const controller = new AbortController();
  pending.prepareController = controller;
  pending.prepareError = null;
  const queued = clioImagePreparationTail.then(async () => {
    if (pendingClioImageInputs.get(pending.clientId) !== pending || controller.signal.aborted) {
      throw new DOMException("Aborted", "AbortError");
    }
    if (!pending.file) {
      throw new Error("clio_image_prepare_failed");
    }
    pending.state = "preparing";
    renderAttachedClips();
    return prepareClioImageInline(pending.file, { signal: controller.signal });
  });
  const preparePromise = queued.then((prepared: ClioImagePrepared) => {
    if (pendingClioImageInputs.get(pending.clientId) !== pending) return null;
    pending.prepared = prepared;
    pending.prepareError = null;
    pending.state = "pending";
    renderAttachedClips();
    return prepared;
  }, (error: unknown) => {
    pending.prepareError = error;
    if (pendingClioImageInputs.get(pending.clientId) === pending) {
      pending.state = typeof error === "object" && error !== null && "name" in error && error.name === "AbortError" ? "pending" : "failed";

      renderAttachedClips();
    }
    return null;
  });
  pending.preparePromise = preparePromise;
  clioImagePreparationTail = preparePromise.then(() => undefined);
  return preparePromise;
}

export function addPendingClioImageFiles(files: Iterable<File> & ArrayLike<File> | FileList | File[] = []): number {
  const available = Math.max(0, IMAGE_ATTACHMENT_MODEL_LIMIT - activeClioImageInputs.size - pendingClioImageInputs.size);
  const accepted = clioVisionImageFilesFromList(files);
  const incoming = accepted.slice(0, available);
  let added = 0;
  for (const entry of incoming) {
    const { file, type } = entry;
    if ((file.size || 0) > CLIO_IMAGE_MAX_SOURCE_BYTES) {
      setStatus(tr("clio_image_too_large", file.name || tr("image_attachment")));
      continue;
    }
    const clientId = crypto.randomUUID();
    const pending: PendingClioImage = {
      clientId,
      file,
      objectUrl: "",
      name: file.name || tr("image_attachment"),
      type,
      size: Number(file.size || 0),
      state: "pending",
      generation: clioImageGeneration,
      prepared: null,
      prepareError: null,
      preparePromise: null,
      prepareController: null,
    };
    // Selection performs only local work: build the bounded persistent copy
    // now, while the original File remains untouched for a later Files upload.
    // The first network request is still gated on Send.
    pendingClioImageInputs.set(clientId, pending);
    startPendingClioImagePreparation(pending);
    added += 1;
  }
  if ([...(files || [])].length > accepted.length) setStatus(tr("clio_image_unsupported"));
  else if (accepted.length > incoming.length) setStatus(tr("clio_image_limit", IMAGE_ATTACHMENT_MODEL_LIMIT));
  renderAttachedClips();
  window.AISystem6WorkingSession.scheduleWorkingSessionSave?.();
  return added;
}

export function openClioImagePicker() {
  openTransientFilePicker({
    accept: CLIO_IMAGE_ACCEPT,
    multiple: true,
    onSelect: addPendingClioImageFiles,
  });
}

export function clioTalkImageChipRecords() {
  const now = Date.now();
  return [
    ...[...pendingClioImageInputs.values()].map((input) => ({
      clientId: input.clientId,
      name: input.name,
      state: input.state || "pending",
      label: tr(input.state === "preparing"
        ? "clio_image_preparing"
        : input.state === "uploading"
          ? "clio_image_uploading"
          : input.state === "failed"
            ? "clio_image_upload_failed"
            : "clio_image_pending", input.name),
      remove: () => removeClioImageInput(input.clientId, { persist: false }),
    })),
    ...[...activeClioImageInputs.values()].map((input) => ({
      clientId: input.clientId,
      name: input.name,
      state: input.fileToken && input.fileExpiresAt > now ? "active" : "inline",
      label: input.fileToken && input.fileExpiresAt > now
        ? tr("clio_image_active", input.name, Math.max(1, Math.ceil((input.fileExpiresAt - now) / 60000)))
        : tr("clio_image_inline_active", input.name),
      remove: () => removeClioImageInput(input.clientId),
    })),
  ];
}

export async function uploadClioImageFile(input: ClioImageInput, body: Blob, signal: AbortSignal | null | undefined) {
  const response = await window.AISystem6Capabilities.requestService("cloud.files.upload", {
    init: {
      method: "POST",
      signal,
      headers: {
        "Content-Type": body.type || "application/octet-stream",
        "X-AI-System6-File-Name": encodeURIComponent(input.name || "image"),
        "X-AI-System6-File-Bytes": String(body.size || 0),
        ...clioImageCredentialHeaders(),
      },
      body,
    },
  });
  const data: { file_token?: string; expires_at?: number | string; bytes?: number; detail?: string; error?: string } = await response.json().catch(() => ({}));
  if (!response.ok || !data.file_token) throw new Error(data?.detail || data?.error || "clio_image_upload_failed");
  const providerExpiry = Number(data.expires_at || 0) > 1000000000000
    ? Number(data.expires_at)
    : Number(data.expires_at || 0) * 1000;
  return {
    fileToken: String(data.file_token),
    fileExpiresAt: Math.min(providerExpiry || Date.now() + 3600000, Date.now() + 3600000),
    fileBytes: Math.max(0, Number(data.bytes || body.size || 0) || 0),
  };
}

export async function preparePendingClioImages(signal: AbortSignal | null | undefined): Promise<{ ok: boolean; newIds: string[]; error?: unknown }> {
  if (!pendingClioImageInputs.size) return { ok: true, newIds: [] };
  const generation = ++clioImageGeneration;
  const staged: ClioImageRuntime[] = [];
  let addedChars = 0;
  const existingChatImageChars = clioImageInlineCharsForMessages(conversation);
  const existingProjectImageChars = clioImageProjectInlineChars();
  let requestFileBytes = [...activeClioImageInputs.values()]
    .filter((input) => input.fileToken && input.fileExpiresAt > Date.now())
    .reduce((sum: number, input) => sum + Math.max(0, Number(input.fileBytes || input.size || 0) || 0), 0);
  try {
    for (const pending of pendingClioImageInputs.values()) {
      signal?.throwIfAborted?.();
      pending.generation = generation;
      const abortPreparation = () => pending.prepareController?.abort();
      signal?.addEventListener?.("abort", abortPreparation, { once: true });
      const prepared = pending.prepared || await startPendingClioImagePreparation(pending);
      signal?.removeEventListener?.("abort", abortPreparation);
      signal?.throwIfAborted?.();
      if (!prepared) throw pending.prepareError || new Error("clio_image_prepare_failed");
      addedChars += prepared.inlineDataUrl.length;
      if (existingChatImageChars + addedChars > CLIO_IMAGE_CHAT_CHAR_BUDGET) {
        throw new Error("clio_image_chat_budget");
      }
      if (existingProjectImageChars + addedChars > CLIO_IMAGE_PROJECT_CHAR_BUDGET) {
        throw new Error("clio_image_project_budget");
      }
      const now = new Date().toISOString();
      const runtime: ClioImageRuntime | null = toClioImageRuntime(normalizeClioImageInput({
        ...pending,
        inlineDataUrl: prepared.inlineDataUrl,
        inlineBlob: prepared.inlineBlob,
        width: prepared.width,
        height: prepared.height,
        animated: prepared.animated,
        transport: clioImageOwnKeyMode() ? "file" : "inline",
        attachedAt: now,
        expiresAt: "",
        state: "active",
        generation,
      }, { includeRuntime: true }));
      if (!runtime) throw new Error("clio_image_prepare_failed");
      if (clioImageOwnKeyMode()) {
        pending.state = "uploading";
        renderAttachedClips();
        // The chosen File is still held here: only removal releases it, and a
        // removed image is no longer in this map.
        const sourceFile = pending.file as File;
        const uploadBody = prepared.animated && /image\/(?:gif|webp)/i.test(runtime.type || "")
          ? (sourceFile.type ? sourceFile : new Blob([sourceFile], { type: runtime.type }))
          : prepared.inlineBlob;
        if (!uploadBody) throw new Error("clio_image_prepare_failed");
        if (requestFileBytes + uploadBody.size > CLIO_IMAGE_MAX_REQUEST_BYTES) {
          throw new Error("clio_image_request_budget");
        }
        requestFileBytes += uploadBody.size;
        Object.assign(runtime, await uploadClioImageFile(runtime, uploadBody, signal));
        runtime.credentialScope = currentClioImageCredentialScope();
        runtime.expiresAt = new Date(runtime.fileExpiresAt || 0).toISOString();
      }
      releaseActiveClioImageSource(runtime);
      staged.push(runtime);
    }
    if (generation !== clioImageGeneration) throw new DOMException("Aborted", "AbortError");
    staged.forEach((input) => activeClioImageInputs.set(input.clientId, input));
    staged.forEach((input) => {
      const pending = pendingClioImageInputs.get(input.clientId);
      releasePendingClioImageSource(pending);
      pendingClioImageInputs.delete(input.clientId);
    });
    renderAttachedClips();
    scheduleClioImageExpiry();
    return { ok: true, newIds: staged.map((input) => input.clientId) };
  } catch (rawError) {
    const error = rawError as ClioTaskError | null;
    const cleanupSignal = typeof AbortSignal !== "undefined" && typeof AbortSignal.timeout === "function"
      ? AbortSignal.timeout(10000)
      : null;
    await Promise.all(staged
      .filter((input) => input.fileToken)
      .map((input) => deleteClioRemoteImage(input, cleanupSignal)));
    staged.forEach(releaseActiveClioImageSource);
    pendingClioImageInputs.forEach((input) => { input.state = signal?.aborted ? "pending" : "failed"; });
    renderAttachedClips();
    if (signal?.aborted) {
      // Abort must leave a visible status — silent cancel looked like a dual Send
      // (button idle, no receipt).
      setStatus(tr("stopped"));
    } else {
      const budgetError = (["clio_image_chat_budget", "clio_image_project_budget", "clio_image_request_budget"] as Array<string | undefined>)
        .includes(error?.message);
      setStatus(tr(budgetError ? error?.message : "clio_image_upload_failed", ""));
    }
    return { ok: false, newIds: [], error };

  }
}

export function attachClioImageInputsToMessages(messages: ModelMessage[], ids: unknown[] = []): ModelMessage[] {
  const inputs = clioImageInputsForIds(ids);
  if (!inputs.length) return messages;
  return attachImagesToModelMessages(messages, inputs, { limit: IMAGE_ATTACHMENT_MODEL_LIMIT });
}

export function clioPayloadCarriesFileToken(messages: ModelMessage[] | undefined = []): boolean {
  return Array.isArray(messages) && messages.some((message) => Array.isArray(message?.content)
    && message.content.some((block) => block?.type === "file" && !!block.file_id));
}

export function clioInlineFallbackPayload<P extends { messages?: ModelMessage[] }>(payload: P): P & { messages: ModelMessage[] } {
  const byToken = new Map(
    [...activeClioImageInputs.values()]
      .filter((input) => input.fileToken && input.inlineDataUrl)
      .map((input) => [input.fileToken, input.inlineDataUrl])
  );
  return {
    ...payload,
    messages: (payload.messages || []).map((message: ModelMessage) => !Array.isArray(message?.content) ? message : ({
      ...message,
      content: message.content.map((block: ModelContentBlock): ModelContentBlock => {
        if (block?.type !== "file") return block;
        const inlineDataUrl = byToken.get(String(block.file_id || ""));
        return inlineDataUrl
          ? { type: "image_url", image_url: { url: inlineDataUrl, detail: "original" } }
          : block;
      }),
    })),
  };
}

export async function retryCloudFilePayloadInline(response: Response, payload: ModelPayload, signal: AbortSignal | null | undefined, options: FetchModelPayloadOptions = {}): Promise<Response> {

  assertClioTaskInvocationActive(options.invocation, signal);
  if (response.ok || !clioPayloadCarriesFileToken(payload?.messages)) return response;
  let code = "";
  try {
    code = String((await response.clone().json())?.code || "");
  } catch {}
  if (!["invalid_cloud_file_token", "cloud_file_credential_scope_mismatch", "cloud_file_expired"].includes(code)) {
    return response;
  }
  const inlinePayload = clioInlineFallbackPayload(payload);
  if (clioPayloadCarriesFileToken(inlinePayload.messages)) return response;
  invalidateClioImageFileTokens("clio_image_reattach_required");
  return fetchModelPayload(inlinePayload, signal, { ...options, callKind: "retry" });
}

window.AISystem6ClioImages = Object.freeze({
  addFiles: addPendingClioImageFiles,
  openPicker: openClioImagePicker,
  remove: removeClioImageInput,
  clear: clearClioImageInputs,
  invalidateCredentials: invalidateClioImageFileTokens,
  restore: restoreClioImageInputsFromConversation,
  chips: clioTalkImageChipRecords,
  activeIds: clioImageActiveIds,
});

export function syncClioTalkModelAvailability() {
  if (!conversation.length && messagesEl?.querySelector(":scope > .clio-welcome")) {
    renderClioTalkWelcome();
  }
  syncClioTalkSendButton();
  if (typeof syncPromptPlaceholder === "function") syncPromptPlaceholder();
}

// The context-capacity estimate lives in the Context Panel
// (#context-panel-budget, built by renderContextPanel). The composer used to
// mirror it into a button that could never be shown; that button is gone and
// the estimate keeps its one home.
export function clioRunHash(body: unknown = ""): string {
  return window.AISystem6PromptFilesRuntime?.hashPromptBody(String(body || ""))
    || `length-${String(body || "").length}`;
}

export function clioTalkProjectObjectPath(file: ClioTalkProjectFile | null | undefined, fallback: string = ""): string | undefined {
  if (!file) return fallback;
  if (file.path) return String(file.path);
  const folderPath = file.folderId && typeof getFolderPath === "function"
    ? getFolderPath(file.folderId).join(" / ")
    : "";
  return [getActiveProject()?.name, folderPath, file.name].filter(Boolean).join(" / ") || fallback || file.name;
}

export function clioTalkFileDescriptor(file: ClioTalkProjectFile | null | undefined, overrides: ClioTalkFileDescriptorOverrides = {}): ClioTalkFileDescriptor {
  const body = String(overrides.body ?? file?.body ?? "");
  return {
    id: String(overrides.id || file?.id || ""),
    name: String(overrides.name || file?.name || overrides.id || ""),
    kind: String(overrides.kind || file?.artifactKind || file?.type || "file"),
    path: String(overrides.path || clioTalkProjectObjectPath(file, overrides.name || "")),
    source: String(overrides.source || ""),
    version: String(overrides.version || file?.skillManifest?.version || ""),
    reason: String(overrides.reason || ""),
    body,
    hash: String(overrides.hash || clioRunHash(body)),
  };
}

export function getClioTalkPromptFileDescriptors() {
  const runtime = window.AISystem6PromptFilesRuntime;
  if (!runtime) return [];
  return [
    ["cliotalk.main", "prompt"],
    ["system.model-boundaries", "policy"],
  ].map(([id, kind]) => {
    const resolved = runtime.resolvePromptFile(String(id || ""), kind === "prompt" ? activeProjectId : null, currentLanguage) as ResolvedPromptFile | null | undefined;
    const system = (window.AISystem6PromptFiles || []).find((item) => item.id === id);
    return resolved?.status === "ready"
      ? clioTalkFileDescriptor(null, {
          id,
          name: system?.name || id,
          kind,
          path: resolved.path,
          source: resolved.source,
          body: resolved.body,
          hash: resolved.hash,
        })
      : null;
  }).filter(Boolean);
}

export function getClioTalkPendingSkillDescriptors(userText: string = "", options: { temporaryChat?: boolean } = {}): ClioTalkFileDescriptor[] {
  const temporaryChat = options.temporaryChat === true || clioTalkTemporaryMode;
  const manual = [...(window.nextTaskSkillIds || [])]
    .map((id) => getProjectFiles().find((file) => file.id === id && file.artifactKind === "ai-skill"))
    .map((file): { file: ClioTalkProjectFile | undefined; parsed: ClioTalkParsedSkill | null; reason?: string } => ({ file, parsed: file && typeof parseProjectSkillFile === "function" ? parseProjectSkillFile(file) as ClioTalkParsedSkill | null : null, reason: "user order" }))
    .filter((entry): entry is ClioTalkSkillEntry => !!(entry.file && entry.parsed?.valid));
  const automatic: ClioTalkSkillEntry[] = !temporaryChat && typeof getAutoCallableProjectSkills === "function"
    ? (getAutoCallableProjectSkills(String(userText || "")) as ClioTalkSkillEntry[])
        .filter((entry) => !manual.some((selected) => selected.file.id === entry.file.id))
        .map((entry) => ({ ...entry, reason: "project opt-in auto call" }))
    : [];
  return [...manual, ...automatic].map(({ file, parsed, reason }) => clioTalkFileDescriptor(file, {
    kind: "skill",
    name: parsed?.manifest?.name || file.name,
    version: parsed?.manifest?.version || "",
    reason,
  }));
}

export function getClioTalkPendingHarnessDescriptor() {
  const id = String(window.nextTaskHarnessFileId || "");
  if (!id) return null;
  const file = getProjectFiles().find((item) => item.id === id && item.artifactKind === "task-config");
  return file ? clioTalkFileDescriptor(file, { kind: "harness" }) : null;
}

export function getClioTalkPendingInputDescriptors(options: { temporaryChat?: boolean } = {}): ClioTalkFileDescriptor[] {
  const temporaryChat = options.temporaryChat === true || clioTalkTemporaryMode;
  const inputs: ClioTalkFileDescriptor[] = [];
  const activeChat = typeof getActiveConversationFile === "function" ? getActiveConversationFile() : null;
  if (!temporaryChat && activeChat) inputs.push(clioTalkFileDescriptor(activeChat, {
    kind: "chat",
    body: typeof formatChatFileMarkdown === "function" ? formatChatFileMarkdown(activeChat) : formatChatFile(activeChat),
  }));
  [...(window.nextTaskInputFileIds || [])].forEach((id) => {
    const file = getProjectFiles().find((item) => item.id === id);
    if (file) inputs.push(clioTalkFileDescriptor(file, {
      kind: "input",
      body: file.type === "chat" && typeof formatChatFileMarkdown === "function"
        ? formatChatFileMarkdown(file)
        : String(file.body || ""),
    }));
  });
  [...(attachedClipIds || [])].forEach((id) => {
    const scrap = scraps.find((item) => item.id === id && isInActiveProject(item));
    if (scrap) inputs.push(clioTalkFileDescriptor(scrap, {
      kind: "scrap",
      name: scrap.title,
      path: `${getActiveProject()?.name || ""} / Scrapbook / ${scrap.title}`,
      body: (typeof scrapDocumentText === "function" ? scrapDocumentText(scrap) : scrap.body),
    }));
  });
  if (!temporaryChat && typeof hasMountedFileDiskContext === "function" && hasMountedFileDiskContext()) {
    mountedTextDisk.files.forEach((name) => inputs.push(clioTalkFileDescriptor(null, {
      id: `file-floppy:${name}`,
      kind: "file-floppy",
      name,
      path: `${tr("file_floppy")} / ${name}`,
      body: mountedTextDisk.fileBodies?.[name] || "",
    })));
  }
  if (!temporaryChat && typeof getProjectMemoryFiles === "function") {
    getProjectMemoryFiles({ activeOnly: true }).forEach((file) => inputs.push(clioTalkFileDescriptor(file, { kind: "project-memory" })));
  }
  [...(window.nextTaskRetrospectiveIds || [])].forEach((id) => {
    const file = getProjectFiles().find((item) => item.id === id && item.artifactKind === "retrospective");
    if (file) inputs.push(clioTalkFileDescriptor(file, { kind: "retrospective" }));
  });
  const seen = new Set();
  return inputs.filter((input) => {
    const key = input.id || `${input.kind}:${input.name}`;
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}

// The info bar is this window's Finder header: it counts what is in the
// conversation and names the file it lives in. "Unkept" is the number that
// matters — it is the only place the product's central rule appears as a
// running total rather than as a per-message state.
export function renderClioTalkTally() {
  const tally = (document.querySelector("#clio-tally") as HTMLElement | null);
  if (!tally) return;
  const turns = conversation.filter((message) => ["user", "assistant"].includes(message.role)).length;
  const replies = conversation.filter((message) => message.role === "assistant");
  const unkept = replies.filter((message) => (
    !["inserted", "clipped", "saved"].includes(String(message?.replyReceipt?.state || "temporary"))
  )).length;
  const basis = new Set();
  replies.forEach((message: ClioTalkMessage) => {
    (message.grounding?.sources || []).forEach((source) => basis.add(source.key || source.label || ""));
  });
  basis.delete("");

  tally.replaceChildren();
  if (!turns) {
    tally.hidden = true;
    return;
  }
  tally.hidden = false;
  const counts = document.createElement("span");
  counts.textContent = tr("clio_tally_counts", turns, basis.size);
  tally.append(counts);
  if (unkept > 0) {
    const unkeptButton = document.createElement("button");
    unkeptButton.type = "button";
    unkeptButton.className = "clio-tally-unkept";
    unkeptButton.textContent = tr("clio_tally_unkept", unkept);
    unkeptButton.onclick = () => {
      const first = messagesEl?.querySelector('.message.assistant[data-reply-state="temporary"]');
      first?.scrollIntoView({ block: "center", behavior: "smooth" });
    };
    tally.append(unkeptButton);
  }
}

export function renderClioTalkFileBar() {
  const button = (document.querySelector("#clio-chat-file-link") as HTMLButtonElement | null);
  const name = (document.querySelector("#clio-chat-file-name") as HTMLElement | null);
  const path = (document.querySelector("#clio-chat-file-path") as HTMLElement | null);
  if (!button || !name || !path) return;
  const file = typeof getActiveConversationFile === "function" ? getActiveConversationFile() : null;
  const project = getActiveProject();
  const keepButton = (document.querySelector("#clio-keep-temporary") as HTMLElement | null);
  // SideAsk and "temporary conversation" were two names for one state. The
  // info bar now carries the single fact that separates them — whether this
  // conversation is bound to a window — and both render the same way.
  keepButton?.classList.toggle("is-hidden", !(clioTalkTemporaryMode && !!project && conversation.length > 0));
  if (clioTalkTemporaryMode) {
    button.hidden = false;
    button.disabled = true;
    name.textContent = tr("clio_temporary_chat");
    path.textContent = sideAskEnabled && !isMultiFinderMode()
      ? tr("clio_temporary_chat_bound", sideAskSourceDisplayLabel())
      : tr("clio_temporary_chat_path");
    button.title = path.textContent;
    return;
  }
  button.hidden = false;
  button.disabled = !file;
  // Before the first message there is no file to name: the bar says what the
  // first message will do and carries no invented "Chat 08:10" path. The
  // pending name is minted when the conversation actually starts, so its time
  // is the time of the save rather than the time the window opened.
  const started = Array.isArray(conversation) && conversation.length > 0;
  name.textContent = file?.name
    || (project ? (started ? getPendingClioTalkFileName() : tr("clio_chat_file_waiting")) : tr("clio_chat_file_no_project"));
  path.textContent = (file
    ? clioTalkProjectObjectPath(file)
    : (project && started ? tr("clio_chat_file_path_pending", clioTalkPendingObjectPath()) : "")) ?? null;

  button.title = path.textContent || name.textContent;
}

export function syncClioTalkConnectTitlebar() {
  const button = (document.getElementById("clio-connect-ai") as HTMLElement | null);
  if (!button) return;
  const ready = clioTalkModelReady();
  const resolving = !ready && ["idle", "resolving"].includes(window.AISystem6ClioProvider?.snapshot?.()?.status || "idle");
  button.hidden = ready || resolving;
  button.textContent = tr("clio_connect_ai");
}

export function syncClioTalkSendButton() {
  syncClioTalkConnectTitlebar();
  const sendButton = form?.querySelector<HTMLButtonElement>("#send") || null;
  if (!sendButton) return;
  if (sendButton.dataset.mode === "stop") {
    sendButton.disabled = false;
    return;
  }
  const isBusy = !!activeAbortController || form.classList.contains("is-generating");
  const canResolve = window.AISystem6ClioProvider?.canAttempt?.() === true;
  // Agent mode (代理) runs on the engine host, not on ClioTalk's own model.
  // Also true while boot has restored 代理 and the lazy module is not loaded.
  const agent = clioTalkAgentModeActive();
  sendButton.disabled = (!clioTalkModelReady() && !canResolve && !agent) || isBusy || !String(promptInput?.value || "").trim();
}

export function setComposerSubmitMode(isBusy: boolean): void {
  const button = form?.querySelector<HTMLButtonElement>("#send") || null;
  if (!button) return;
  const mode = isBusy ? "stop" : "send";
  button.dataset.mode = mode;
  button.type = isBusy ? "button" : "submit";
  button.classList.toggle("is-stop", isBusy);
  button.dataset.i18nAriaLabel = mode;
  button.dataset.i18nTitle = mode;
  button.setAttribute("aria-label", tr(mode));
  button.title = tr(mode);
  // The balloon has to follow the button. Left on the Send text, it described
  // sending while the control did the opposite, and the stop balloon is also
  // where a writer learns that Esc and Command-period reach the same brake.
  button.dataset.balloonHelp = isBusy ? "balloon_clio_stop" : "balloon_clio_send";
  const label = (button.querySelector(".composer-submit-label") as HTMLElement | null);
  if (label) {
    label.dataset.i18n = mode;
    label.textContent = tr(mode);
  }
  if (isBusy) button.disabled = false;
  else syncClioTalkSendButton();
}

// What this send will carry that nothing else on screen already shows.
//
// This replaces the "Run details" disclosure that used to sit in the composer:
// four sections of prompt-file / Skill / harness / input assembly plus a memory
// inspector link. That panel answered a debugging question ("what did the app
// assemble?") and it answered it permanently, in the middle of the writing
// surface. The writer's question is narrower — "what goes with this message?"
// — and it is one line. The assembly detail still exists, in the Context Panel,
// reachable from the model readout in the info bar.
//
// Two kinds of thing are deliberately left out. Attached files and clips are
// already removable chips above the text area, so repeating them here as dead
// text listed the same attachment twice, once operable and once not. Standing
// context — the Chat file itself, project memory, a mounted File Floppy — is
// carried by every message in the conversation, so naming it per message turned
// a "what did I add?" line into permanent furniture that was never empty again.
// When there is nothing extra, this line says nothing.
export const CLIO_ENTRY_AMBIENT_INPUT_KINDS = new Set(["chat", "project-memory", "file-floppy"]);
export const CLIO_ENTRY_SHELF_INPUT_KINDS = new Set(["input", "scrap"]);

export function renderClioTalkRunAssembly() {
  syncClioTalkSendButton();
  const loadout = (document.querySelector("#clio-entry-loadout") as HTMLButtonElement | null);
  if (!loadout) return;
  const inputs = getClioTalkPendingInputDescriptors({ temporaryChat: clioTalkTemporaryMode })
    .filter((entry) => !CLIO_ENTRY_AMBIENT_INPUT_KINDS.has(entry.kind) && !CLIO_ENTRY_SHELF_INPUT_KINDS.has(entry.kind));
  const skills = getClioTalkPendingSkillDescriptors(promptInput?.value || "", { temporaryChat: clioTalkTemporaryMode });
  const webSearchEntry: Array<{ name: string; label?: string }> = clioWebSearchToggleActive() ? [{ name: tr("clio_entry_web_search") }] : [];
  const carried = [...webSearchEntry, ...inputs, ...skills].map((entry) => entry.label || entry.name).filter(Boolean);
  loadout.textContent = carried.length ? tr("clio_entry_carrying", carried.join(" · ")) : "";
  loadout.title = carried.length ? `${loadout.textContent}\n${tr("clio_entry_carrying_help")}` : "";
  loadout.setAttribute("aria-label", carried.length ? `${loadout.textContent} — ${tr("clio_entry_carrying_help")}` : "");
  loadout.disabled = !carried.length;
  renderClioTalkFileBar();
  renderClioTalkTally();
}

// Invocation receipts own snapshots. The window fields are only the latest
// Context Panel view; another task finishing cannot change an older receipt.
export function clioTaskSnapshot<T>(value: T): T {
  if (value == null) return value;
  const copy: T = JSON.parse(JSON.stringify(value));
  const freeze = <V,>(item: V): V => {
    if (item && typeof item === "object") {
      Object.values(item).forEach(freeze);
      Object.freeze(item);
    }
    return item;
  };
  return freeze(copy);
}

export function createClioTaskInvocation(options: { projectId?: string | null; userInput?: string; userText?: string; callBudget?: Record<string, unknown> | null; taskKind?: string } = {}): ClioTaskInvocation {

  const invocation: ClioTaskInvocation = {
    id: crypto.randomUUID(),
    projectId: String(options.projectId || activeProjectId || ""),
    documentId: typeof activeTextFileId !== "undefined" ? String(activeTextFileId || "") : "",
    userText: String(options.userInput || options.userText || ""),
    contextManifest: null,
    contextBudget: null,
    assembly: clioTaskSnapshot({ promptFiles: [], skillFiles: [], inputFiles: [], imageInputs: [], contextItems: [] }),
    runManifest: null,
    modelResult: null,
    grounding: null,
    callBudget: options.callBudget || window.AISystem6WritingAgentRuntime?.createWritingCallBudget?.() || null,
    nativeResponseScope: clioTaskSnapshot(currentClioTalkNativeResponseScope()),
  };
  window.lastTaskInvocationId = invocation.id;
  return invocation;
}

export function assertClioTaskInvocationActive(invocation: ClioTaskInvocation | null | undefined, signal: AbortSignal | null | undefined, requireProjectMatch: boolean = false): void {
  if (signal?.aborted || (requireProjectMatch && invocation
      && invocation.projectId !== String(activeProjectId || ""))) {
    const error = new Error("The writing task was stopped.");
    error.name = "AbortError";
    throw error;
  }
}

export function updateClioTaskInvocation(invocation: ClioTaskInvocation | null | undefined, patch: Record<string, unknown> = {}): Record<string, unknown> | null {
  if (!invocation) return null;
  if (Object.hasOwn(patch, "servedModel") && invocation.contextManifest) {
    invocation.contextManifest = clioTaskSnapshot({
      ...invocation.contextManifest, actualModel: String(patch.servedModel || ""),
    });
    patch = { ...patch, contextManifest: invocation.contextManifest };
  }
  invocation.runManifest = clioTaskSnapshot({ ...(invocation.runManifest || {}), ...patch });
  if (window.lastTaskInvocationId === invocation.id
      && invocation.projectId === String(activeProjectId || "")) {
    window.lastTaskRunManifest = invocation.runManifest;
    window.lastContextManifest = invocation.contextManifest;
  }
  return invocation.runManifest;
}

export function recordContextLoadout(payload: ModelPayload, invocation: ClioTaskInvocation | null | undefined): void {
  const messages: ModelMessage[] = Array.isArray(payload?.messages) ? payload.messages : [];
  const entries = messages.map((message, index) => {
    const rawContent = message?.content || "";
    const content = modelMessageContentReceipt(rawContent);
    const kind = /Project Memory|项目长期记忆/.test(content) ? "project-memory"
      : /retrospective files|复盘文件/.test(content) ? "retrospective"
      : /^# Conversation Memory/.test(content) ? "compressed-memory"
        : /small, curated local context|小而精选的本地上下文|主要依据/.test(content) ? "retrieved-context"
          : message?.role === "user" ? "current-conversation"
            : index < 2 ? "system" : "conversation";
    return { id: `${kind}:${index}`, kind, label: kind, estimatedTokens: estimateTokenCount(rawContent) + 6, content };
  });
  const skipped = (invocation?.assembly?.contextItems || [])
    .filter((item) => item.included === false || item.excluded)
    .map((item) => ({ id: item.id || getContextSourceKey(item), kind: "skipped", label: contextSourceLabel(item), estimatedTokens: 0, reason: item.excluded ? "disabled by user" : "budget or ranking" }));
  // C08: compaction coverage rides the loadout (built by the lazy module).
  const compaction = window.AISystem6ChatCompaction?.compactionCoverage(compressedConversationMemory) || null;
  const loadout = {
    capturedAt: new Date().toISOString(), entries, skipped, compaction,
    promptTokens: entries.reduce((sum: number, entry) => sum + entry.estimatedTokens, 0),
    contextTokens: Number(invocation?.contextBudget?.contextTokens || 0),
  };
  const promptFiles = (invocation?.assembly?.promptFiles || []).map((file) => ({ ...file }));
  const labelPromptMessage = (message: ModelMessage, index: number) => {
    const content = modelMessageContentReceipt(message?.content || "");
    const matchedFile = promptFiles.find((file) => file.hash === clioRunHash(content));
    if (matchedFile) return matchedFile.name;
    if (content.includes(window.AISystem6SystemIntegrity?.marker || "\u0000")) return "System Integrity · runtime";
    if (content.includes(String(window.AISystem6Humanizer?.marker || "\u0000"))) return "Humanizer · runtime";
    if (content === clioTalkLanguageInstruction()) return "Interface Language · runtime";
    if (/\[skill:[^\]]+\]/.test(content)) return "Skill Envelope · runtime";
    if (/Project Memory|项目长期记忆/.test(content)) return "Project Memory Envelope · runtime";
    if (/retrospective files|复盘文件/.test(content)) return "Retrospective Envelope · runtime";
    return `Application message ${index + 1}`;
  };
  const messageStack = messages.map((message, index) => ({
    index,
    role: String(message?.role || ""),
    label: labelPromptMessage(message, index),
    body: modelMessageContentReceipt(message?.content || ""),
    hash: clioRunHash(modelMessageContentIdentity(message?.content || "")),
  }));
  const contextManifest = invocation?.contextManifest ? clioTaskSnapshot({
    ...invocation.contextManifest,
    requestedRole: String(payload?.ai_system6_model_role || "default"),
    effectiveModel: String(payload?._cloud_model || payload?.model || ""),
    actualModel: null,
    fallbackReason: String(payload?.ai_system6_model_fallback_reason || ""),
  }) : null;
  const runManifest = {
    invocationId: invocation?.id || "",
    projectId: invocation?.projectId || "",
    documentId: invocation?.documentId || "",
    schemaVersion: 1,
    scope: "application-supplied",
    scopeNote: tr("clio_run_runtime_note"),
    capturedAt: new Date().toISOString(),
    taskKind: String(payload?.ai_system6_task_kind || "chat"),
    model: String(payload?._cloud_model || payload?.model || ""),
    requestedModel: String(payload?.model || ""),
    effectiveModel: String(payload?._cloud_model || payload?.model || ""),
    modelRole: String(payload?.ai_system6_model_role || "default"),
    modelFallbackReason: String(payload?.ai_system6_model_fallback_reason || ""),
    parameters: {
      temperature: Number(payload?.temperature),
      maxTokens: Number(payload?.max_tokens || 0),
      stream: !!payload?.stream,
    },
    promptFiles,
    policyFiles: promptFiles.filter((file) => file.kind === "policy"),
    promptStack: messageStack.filter((message) => message.role === "system"),
    messageStack,
    skillFiles: (invocation?.assembly?.skillFiles || []).map((file) => ({ ...file })),
    harnessFile: invocation?.assembly?.harnessFile || null,
    inputFiles: (invocation?.assembly?.inputFiles || []).map((file) => ({ ...file })),
    imageInputs: (invocation?.assembly?.imageInputs || []).map((input) => ({ ...input })),
    contextManifest,
    productHelpTopics: clioProductHelpReceipt(),
  };
  if (invocation) {
    invocation.contextManifest = contextManifest;
    updateClioTaskInvocation(invocation, runManifest);
    if (window.lastTaskInvocationId === invocation.id && invocation.projectId === String(activeProjectId || "")) {
      window.lastContextManifest = contextManifest;
      window.lastContextLoadout = clioTaskSnapshot(loadout);
    }
  }
  renderClioTalkRunAssembly();
  scheduleRenderTasks("contextPanel");
}

export function resetClioTalkRuntimeState(options: { clearPrompt?: boolean } = {}): void {
  clearClioImageInputs({ persist: false });
  conversation.length = 0;
  invalidateClioImageOriginCache();
  clioProductHelpRoute = { route: "chat", reason: "ordinary-chat", topics: [] };
  assignActiveChatFileId( null);
  lastClioWebSearchCall = null;
  assignCompressedConversationMemory( { text: "", sourceMessages: 0, updatedAt: "" });
  attachedClipIds.clear();
  assignLastAssistantText( "");
  assignLastUserText( "");
  clioTalkFindQuery = "";
  clioTalkFindMatchIndex = -1;
  pendingClioTalkFileName = "";
  clioTalkUseResultUndoByMessageId.clear();
  clioTalkAutoFollow = true;
  if (messagesEl) messagesEl.replaceChildren();
  renderClioTalkWelcome();
  if (options.clearPrompt !== false && promptInput) promptInput.value = "";
  assignLastContextBudget( null);
  window.lastContextLoadout = null;
  window.lastTaskRunManifest = null;
  window.lastTaskInvocationId = null;
  window.lastTaskPromptFiles = [];
  window.lastTaskSkillFiles = [];
  window.lastTaskHarnessFile = null;
  window.lastTaskInputFiles = [];
  window.lastTaskExplicitInputFiles = [];
  window.lastTaskImageInputs = [];
  window.nextTaskInputFileIds = new Set();
  renderClioTalkRunAssembly();
  assignLastRetrievedContextItems( []);
  if (typeof ragRankCache !== "undefined" && typeof ragRankCache.clear === "function") ragRankCache.clear();
  renderAttachedClips();
  syncClioTalkScrollAffordance();
  renderClioTalkFileBar();
  renderClioTalkRunAssembly();
  scheduleRenderTasks("contextPanel");
  updateMenuState();
}

export function snapshotClioTalkRuntimeState() {
  return {
    conversation: conversation.map((item) => ({ ...item })),
    activeChatFileId,
    compressedConversationMemory: { ...compressedConversationMemory },
    attachedClipIds: [...attachedClipIds],
    nextTaskInputFileIds: [...(window.nextTaskInputFileIds || [])],
    lastAssistantText,
    lastUserText,
    prompt: promptInput?.value || "",
    scrollTop: messagesEl?.scrollTop || 0,
  };
}

export function restoreClioTalkRuntimeState(state: ClioTalkSession | null = null): boolean {
  clioTalkTemporaryMode = false;
  resetClioTalkRuntimeState({ clearPrompt: true });
  if (!state) return false;
  conversation.push(...(Array.isArray(state.conversation) ? state.conversation : []).map((item: ClioTalkMessage) => ({
    ...item,
    id: String(item.id || crypto.randomUUID()),
    role: item.role === "assistant" ? "assistant" : "user",
    content: String(item.content || ""),
    deliveryState: item.deliveryState === "sending" ? "failed" : String(item.deliveryState || ""),
  })));
  restoreClioImageInputsFromConversation();
  assignActiveChatFileId( String(state.activeChatFileId || "") || null);
  const restored = state.compressedConversationMemory || {};
  if (restored.version === 1) {
    // The record builder lives in the lazy chat-compaction module; before it
    // has loaded, the saved version-1 record is kept as it was written.
    const buildRecord = window.AISystem6ChatCompaction?.compactionRecordVersion1;
    assignCompressedConversationMemory( {
      ...(buildRecord ? buildRecord({
        text: restored.text, throughMessageId: restored.throughMessageId,
        firstKeptMessageId: restored.firstKeptMessageId, coveredHash: restored.coveredHash,
        sourceMessages: restored.sourceMessages, model: restored.model,
        projectId: restored.projectId, chatId: restored.chatId,
      }) as object : { ...restored, version: 1 }),
      committed: restored.committed === true,
    });
  } else if (String(restored.text || "").trim()) {
    // legacy-unverified: keep the text readable; rebuild the identity only
    // when the covered message is still there to anchor it.
    const rebuildable = window.AISystem6ChatCompaction?.legacyCompactionIsRebuildable?.(restored, conversation) === true;
    assignCompressedConversationMemory( {
      version: 0,
      legacy: true,
      legacyRebuildable: rebuildable,
      text: String(restored.text || ""),
      sourceMessages: Number(restored.sourceMessages || 0),
      throughMessageId: rebuildable ? String(conversation[Number(restored.sourceMessages) - 1]!.id || "") : "",
      coveredHash: "",
      updatedAt: String(restored.updatedAt || ""),
      committed: false,
    });
  } else {
    assignCompressedConversationMemory( { text: "", sourceMessages: 0, updatedAt: "" });
  }
  (Array.isArray(state.attachedClipIds) ? state.attachedClipIds : []).forEach((id: unknown) => attachedClipIds.add(id));
  window.nextTaskInputFileIds = new Set(
    Array.isArray(state.nextTaskInputFileIds) ? state.nextTaskInputFileIds : []
  );
  assignLastAssistantText( String(state.lastAssistantText || ""));
  assignLastUserText( String(state.lastUserText || ""));
  if (promptInput) promptInput.value = String(state.prompt || "");
  messagesEl?.replaceChildren();
  conversation.forEach((item: ClioTalkMessage, index: number) => addMessage(item.role, item.content, {
    messageRecord: item,
    messageIndex: index,
    grounding: item.grounding || null,
  }));
  renderClioTalkWelcome();
  requestAnimationFrame(() => {
    if (messagesEl) {
      messagesEl.scrollTop = Number(state.scrollTop) || messagesEl.scrollHeight;
      handleClioTalkMessagesScroll();
    }
  });
  renderAttachedClips();
  updateMenuState();
  return true;
}

export function isQuickDraftClioTalkActive() {
  return !!sideAskClioTalkSession && sideAskClioTalkAnchor === "quickDraft";
}

export function isSideAskClioTalkActive() {
  return !!sideAskClioTalkSession;
}

export function clioTalkAssistantDisplayName() {
  return sideAskEnabled && !isMultiFinderMode()
    ? tr("sideask")
    : tr("assistant");
}

export function enterSideAskClioTalkSession(anchorAppId: string = sideAskAnchorAppId || "teachText"): boolean {
  const anchor = anchorAppId || "teachText";
  if (sideAskClioTalkSession) {
    if (sideAskClioTalkAnchor === anchor) return false;
    sideAskClioTalkAnchor = anchor;
    resetClioTalkRuntimeState({ clearPrompt: true });
    return true;
  }
  sideAskClioTalkSession = snapshotClioTalkRuntimeState();
  quickDraftClioTalkSession = sideAskClioTalkSession;
  sideAskClioTalkAnchor = anchor;
  resetClioTalkRuntimeState({ clearPrompt: true });
  return true;
}

export function exitSideAskClioTalkSession(options: { clear?: boolean; restore?: boolean } = {}): boolean {
  if (!sideAskClioTalkSession) {
    if (options.clear === true) resetClioTalkRuntimeState({ clearPrompt: true });
    return false;
  }
  const restore = options.restore !== false;
  const snapshot = sideAskClioTalkSession;
  sideAskClioTalkSession = null;
  quickDraftClioTalkSession = null;
  sideAskClioTalkAnchor = "";
  if (restore) restoreClioTalkRuntimeState(snapshot);
  else resetClioTalkRuntimeState({ clearPrompt: true });
  return true;
}

export function enterQuickDraftClioTalkSession() {
  return enterSideAskClioTalkSession("quickDraft");
}

export function exitQuickDraftClioTalkSession(options: { clear?: boolean; restore?: boolean } = {}): boolean {

  if (!isQuickDraftClioTalkActive()) {
    if (options.clear === true) resetClioTalkRuntimeState({ clearPrompt: true });
    return false;
  }
  return exitSideAskClioTalkSession(options);
}

/**
 * What ClioTalk reads from a Quick Draft snapshot: the module's own answer or
 * the locally normalized one, both already shaped the same way.
 */
export type ClioTalkQuickDraftContext={ setup: Record<string,unknown>; intake: Record<string,unknown>; annotations: Record<string,unknown>; materials: unknown[]; strategy: Record<string,unknown>; title?: string; body?: string; };
export function currentQuickDraftForClioTalk(): ClioTalkQuickDraftContext {
  const project = typeof getActiveProject === "function" ? getActiveProject() : null;
  return (window.AISystem6QuickDraft?.getContextSnapshot?.() as ClioTalkQuickDraftContext | undefined)
    || (globalThis as ChatMessagesGlobal).quickDraftContextSnapshot(project?.quickDraft || {});
}

export function formatQuickDraftForClioTalk() {
  const record = currentQuickDraftForClioTalk();
  const setupRecord = record.setup && typeof record.setup === "object" ? record.setup : {};
  const launchDayFormat = setupRecord.scenario === "first-day-hands-on" || setupRecord.scenario === "hands-on-review";
  const lines: string[] = [];
  const pushSection = (heading: string, body: unknown, limit: number = 10000) => {
    const text = String(body || "").trim();
    if (!text) return;
    lines.push(`## ${heading}`, clipContextContent(text, limit), "");
  };

  pushSection(tr(launchDayFormat ? "quick_draft_first_day_title" : "quick_draft_title"), record.title, 1200);
  pushSection(tr("quick_draft_draft_label"), record.body, 12000);
  pushSection(tr("quick_draft_thesis_label"), setupRecord.thesis, 2400);
  if (launchDayFormat) {
    pushSection(tr("quick_draft_first_day_subject"), setupRecord.firstDaySubject || record.title, 1200);
    pushSection(tr("quick_draft_hands_on"), setupRecord.handsOnNotes, 6000);
    pushSection(tr("quick_draft_official_materials"), setupRecord.officialMaterials, 9000);
    pushSection(tr("quick_draft_unavailable"), setupRecord.unavailableNotes, 4000);
    pushSection(tr("quick_draft_audience_concerns"), setupRecord.audienceConcerns, 3000);
    pushSection(tr("quick_draft_first_impression"), setupRecord.firstImpression, 2400);
  }
  const intake = record.intake && typeof record.intake === "object" ? record.intake : {};
  const ventLog = Array.isArray(intake.ventLog) ? intake.ventLog : [];
  const chatMaterials = Array.isArray(intake.chatMaterials) ? intake.chatMaterials : [];
  const stanceCandidates = Array.isArray(intake.stanceCandidates) ? intake.stanceCandidates : [];
  pushSection(
    tr("quick_draft_vent_log"),
    ventLog.map((entry: { text?: string } | string, index: number) => `${index + 1}. ${typeof entry === "object" ? entry?.text || entry : entry}`).join("\n"),
    6000
  );
  pushSection(
    tr("quick_draft_chat_materials"),
    chatMaterials.map((item: { name?: string; platform?: string; text?: string } | null, index: number) => [
      `### ${item?.name || `Chat ${index + 1}`}`,
      `Platform: ${item?.platform || "generic-chat"}`,
      item?.text || "",
    ].filter(Boolean).join("\n")).join("\n\n"),
    9000
  );
  pushSection(tr("quick_draft_stance_candidates"), stanceCandidates.join("\n"), 2400);
  pushSection(tr("quick_draft_outline_seed"), intake.outlineSeed || "", 6000);
  const strategyReport = record.strategy && typeof record.strategy === "object" ? record.strategy : {};
  pushSection(tr("quick_draft_editorial_strategy"), strategyReport.editorial, 4000);
  pushSection(tr("quick_draft_material_ledger"), strategyReport.materialLedger, 5000);
  pushSection(tr("quick_draft_adoption_table"), strategyReport.adoptionTable, 5000);
  const setup = [
    setupRecord.scenario ? `${tr("quick_draft_format")}: ${setupRecord.scenario}` : "",
    setupRecord.targetDuration ? `${tr(setupRecord.scenario === "bili-dynamic" ? "quick_draft_word_count" : "quick_draft_duration")}: ${setupRecord.targetDuration}` : "",
    setupRecord.tone ? `${tr("quick_draft_tone")}: ${setupRecord.tone}` : "",
    setupRecord.mustInclude ? `${tr("quick_draft_must_include")}: ${setupRecord.mustInclude}` : "",
    setupRecord.mustAvoid ? `${tr("quick_draft_must_avoid")}: ${setupRecord.mustAvoid}` : "",
  ].filter(Boolean).join("\n");
  pushSection(currentLanguage === "zh" ? "出稿设置" : "Draft Settings", setup, 2000);
  pushSection(tr("quick_draft_sources_label"), setupRecord.pastedSources, 9000);
  pushSection(tr("quick_draft_first_day_annotated_hands_on"), record.annotations.firsthand, 6000);
  pushSection(tr("quick_draft_first_day_annotated_official"), record.annotations.official, 4000);
  pushSection(tr("quick_draft_first_day_annotated_uncertain"), record.annotations.uncertainty, 4000);
  pushSection(tr("quick_draft_first_day_annotated_followup"), record.annotations.followup, 4000);

  if (record.materials.length) {
    const sourceMap = (record.materials as Array<{ label?: string; id?: string }>)
      .map((item) => `- ${item.label || item.id || ""}`.trim())
      .filter((item) => item !== "-")
      .join("\n");
    pushSection(tr("quick_draft_source_map"), sourceMap, 2000);
  }
  return lines.join("\n").trim()
    || (currentLanguage === "zh"
      ? "钟点稿还没有观点、资料或草稿。请先帮助用户写下自己的观点，不要替用户生成立场。"
      : "Quick Draft has no thesis, sources, or draft yet. Help the user state their own thesis first; do not generate the stance for them.");
}

// A lazy app can register itself as a retrieval anchor (prepare, grounding,
// context, label, reveal); 潮汐信笺 does (app/core/aaron-blog-grounding.js).
export function anchorHook(id: string = sideAskAnchorAppId): SideAskAnchorHook | null | undefined {
  return sideAskEnabled && !isMultiFinderMode() ? window.AISystem6SideAskAnchors?.[id] as SideAskAnchorHook | undefined : null;
}

export function clioTalkSideAskGroundingSource() {
  if (!sideAskEnabled || isMultiFinderMode()) return null;
  const anchor = sideAskAnchorAppId || "teachText";
  if (anchor === "quickDraft") {
    return { key: "sideask:quickDraft", citation: "", label: tr("quick_draft_label"), kind: "sideask" };
  }
  if (anchor === "teachText") {
    const title = typeof getTeachTextDocumentName === "function"
      ? getTeachTextDocumentName({ fallback: teachTextNameInput?.value?.trim() || tr("teachtext_label") })
      : tr("teachtext_label");
    return { key: "sideask:teachText", citation: "", label: `${tr("teachtext_label")} / ${title}`, kind: "sideask" };
  }
  if (anchor === "reader" && currentReaderPage) {
    return { key: "sideask:reader", citation: "", label: `${tr("reader")} / ${currentReaderPage.title || tr("reader")}`, kind: "sideask" };
  }
  if (anchor === "scrapbook") return { key: "sideask:scrapbook", citation: "", label: tr("scrapbook"), kind: "sideask" };
  if (anchor === "docMap" && currentDocMap) {
    return { key: "sideask:docMap", citation: "", label: `${tr("docmap")} / ${currentDocMap.sourceLabel || tr("docmap")}`, kind: "sideask" };
  }
  const stageDeck = anchor === "clioStage" ? window.AISystem6ClioStage?.auditContext?.().state : null;
  if (anchor === "clioStage" && stageDeck?.source?.markdown) {
    return { key: "sideask:clioStage", citation: "", label: `${tr("clio_stage_label")} / ${stageDeck.source.title || tr("clio_stage_label")}`, kind: "sideask" };
  }
  if (anchor === "clioChart" && window.AISystem6ClioChart?.sideAskContext?.()) {
    return { key: "sideask:clioChart", citation: "", label: tr("clio_chart_label"), kind: "sideask" };
  }
  const timeMachinePage = anchor === "timeMachine" && typeof (globalThis as ChatMessagesGlobal).currentTimeMachinePage !== "undefined" ? (globalThis as ChatMessagesGlobal).currentTimeMachinePage : null;
  if (anchor === "timeMachine" && timeMachinePage?.reader?.text) {
    return { key: "sideask:timeMachine", citation: "", label: `${tr("time_machine")} / ${timeMachinePage.reader.title || timeMachinePage.title || tr("time_machine")}`, kind: "sideask" };
  }
  return null;
}

export function uniqueClioTalkGroundingSources(sources: ReadonlyArray<ClioTalkGroundingSourceLike | null | undefined> = []): ClioTalkGroundingSourceLike[] {
  const seen = new Set();
  return sources.filter((source): source is ClioTalkGroundingSourceLike => {
    if (!source?.label) return false;
    const key = source.key || source.label;
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}

/** C01: the chat conversation paths that must keep the WHOLE history and
 * block on overflow instead of running the destructive fitting pipeline. */
export function isChatConversationTaskKind(taskKind = "chat") {
  const kind = String(taskKind || "").toLowerCase();
  return kind === "chat" || kind === "sideask" || kind === "side-ask" || kind === "";
}

export function isClioTalkAnswerContractTask(taskKind: string = "chat", options: { skipContext?: boolean } = {}): boolean {
  if (options.skipContext === true) return false;
  const kind = String(taskKind || "chat").toLowerCase();
  return !/writing-tool|translation|reader|scrapbook|docmap-question|clio-stage|slides|marp|dictation|speech|transcript/.test(kind);
}

export function captureClioTalkGroundingSnapshot(options: ClioTalkGroundingOptions = {}): ClioTalkGrounding | null {
  if (!isClioTalkAnswerContractTask(options.taskKind || "chat", options)) return null;
  const temporaryChat = options.temporaryChat === true || clioTalkTemporaryMode;
  const usedContextItems = Array.isArray(lastRetrievedContextItems)
    ? lastRetrievedContextItems.filter((contextItem) => contextItem.included !== false && !contextItem.excluded)
    : [];
  const sideAskSource = clioTalkSideAskGroundingSource();
  const endfieldSourceEnabled = window.AISystem6EndfieldSource?.enabled === true
    || window.AISystem6EndfieldGrounding?.isSourceEnabled?.() === true;
  // Endfield Terminal is a SideAsk anchor whose "material" is retrieval
  // evidence, not a pasted document. Merge the per-question grounding built
  // by the shared adapter so the same evidence that fed the prompt also
  // renders as clickable chips on the reply.
  const endfieldGrounding = (!isMultiFinderMode()
      && sideAskEnabled
      && sideAskAnchorAppId === "endfieldTerminal"
      && window.AISystem6EndfieldGrounding?.snapshot?.().grounding) || null;
  const endfieldSourceGrounding = (endfieldSourceEnabled
      && window.AISystem6EndfieldGrounding?.snapshot?.().grounding) || null;
  const anchorGrounding = anchorHook()?.grounding();
  const sources = uniqueClioTalkGroundingSources([
    sideAskSource,
    ...(anchorGrounding?.sources || []),
    ...((endfieldGrounding?.sources || []) as ClioTalkGroundingSourceLike[]),
    ...((endfieldSourceGrounding?.sources || []) as ClioTalkGroundingSourceLike[]),
    ...clioTalkAttachedClipSources(),
    ...usedContextItems.map(formatClioTalkGroundingSource),
    ...[...(window.lastTaskRetrospectiveIds || [])].map((id) => {
      const file = getProjectFiles().find((item) => item.id === id && item.artifactKind === "retrospective");
      return file ? { key: `retrospective:${file.id}`, label: file.name, kind: "retrospective" } : null;
    }).filter(Boolean),
    ...[...(window.lastTaskSkillIds || [])].map((id) => {
      const file = getProjectFiles().find((item) => item.id === id && item.artifactKind === "ai-skill");
      const manifest = (file as ClioTalkProjectFile | undefined)?.skillManifest;
      return file ? { key: `skill:${file.id}`, label: `${manifest?.name || file.name} v${manifest?.version || ""}`, kind: "skill" } : null;
    }).filter(Boolean),
    ...((window.lastTaskExplicitInputFiles || []) as ClioTalkFileDescriptor[]).map((file) => ({
      key: `input:${file.id || file.name}`,
      label: file.name,
      kind: file.kind || "input",
    })),
  ]);
  const contextWasRequested = !!(
    sideAskSource
    || ((endfieldGrounding?.sources?.length ?? 0) > 0)
    || ((endfieldSourceGrounding?.sources?.length ?? 0) > 0)
    || sources.length
    || lastContextBudget
    || rememberInput?.checked
    || attachedClipIds?.size
    || hasMountedFileDiskContext()
  );
  const missing = contextWasRequested && !sources.length
    ? [tr("clio_grounding_missing_no_relevant_sources")]
    : [];
  // A capped tool loop is a kind of missing, so it is stated in the slot that
  // already exists for missing things rather than in furniture of its own.
  // Silence here would be the System Integrity rule inverted: the answer is
  // shorter than the question deserved and nothing on screen says so.
  if (window.lastWritingAgentGenerated?.toolLoopTruncated === true) {
    missing.push(tr("clio_grounding_reading_capped"));
  }
  return {
    sources: sources.slice(0, anchorGrounding ? 24 : 4),
    sourceCount: sources.length,
    missing,
    contextPanelAvailable: !!(sources.length || lastRetrievedContextItems?.length || lastContextBudget),
    usedContext: !!sources.length,
    projectMemoryIds: !temporaryChat && typeof getProjectMemoryFiles === "function"
      ? getProjectMemoryFiles({ activeOnly: true }).map((file) => file.id)
      : [],
  };
}

// Sources are the spine of this product, so they render as objects — one chip
// per file, each openable — rather than as a run-on line of grey small print.
// When nothing was used, that is stated outright: silence would let the reader
// assume grounding that never happened.
export function appendMessageGrounding(item: HTMLElement, grounding: ClioTalkGrounding | null | undefined): void {
  item.querySelector(".message-grounding-strip")?.remove();
  if (!grounding) return;
  const body = messageBody(item);
  if (!body) return;

  const strip = document.createElement("div");
  strip.className = "message-grounding-strip";
  strip.dataset.clioGrounding = "true";

  const label = document.createElement("span");
  label.className = "message-grounding-label";
  label.textContent = tr("clio_grounding_label");
  strip.append(label);

  const sources = Array.isArray(grounding.sources) ? grounding.sources : [];
  if (sources.length) {
    sources.forEach((source, index) => {
      const chip = document.createElement("button");
      chip.type = "button";
      chip.className = "clio-basis-chip";
      chip.dataset.groundingKind = String(source.kind || "");
      const mark = document.createElement("span");
      mark.className = "clio-basis-chip-mark";
      mark.setAttribute("aria-hidden", "true");
      const text = document.createElement("span");
      text.textContent = `${index + 1} · ${source.label || ""}`;
      chip.append(mark, text);
      chip.onclick = () => revealClioTalkGroundingSource(source);
      strip.append(chip);
    });
    if (grounding.sourceCount > sources.length) {
      const more = document.createElement("span");
      more.className = "message-grounding-more";
      more.textContent = tr("clio_grounding_more_sources", grounding.sourceCount - sources.length);
      strip.append(more);
    }
  } else {
    const none = document.createElement("span");
    none.className = "message-grounding-none";
    none.textContent = tr("clio_grounding_none_stated");
    strip.append(none);
  }

  if (grounding.missing?.length) {
    const missing = document.createElement("span");
    missing.className = "message-grounding-more";
    missing.textContent = `${tr("clio_grounding_missing")}: ${grounding.missing.join(" · ")}`;
    strip.append(missing);
  }

  body.append(strip);
}

// A basis chip has to land on the thing it names. Project files reveal in the
// Finder; anything else falls back to the context panel, which is where the
// retrieval detail actually lives.
export function revealClioTalkGroundingSource(source: ClioTalkGroundingSourceLike): void {
  const anchor = window.AISystem6SideAskAnchors?.[String(source?.kind)] as SideAskAnchorHook | undefined;
  if (anchor) return void anchor.reveal(source);
  if (source?.kind === "endfield") {
    // Framed terminal: desk-made launch carries { evidence: n }; the app
    // scrolls to the row. Host may not be loaded yet.
    const index = Number(source.index) || 0;
    const launch = index ? { evidence: index } : null;
    const open = async () => {
      if (typeof ensureAppHost === "function") await ensureAppHost().catch(() => {});
      const frames = window.AISystem6AppFrames;
      if (typeof frames?.openWithLaunch === "function") {
        await frames.openWithLaunch("endfieldTerminal", launch);

        return;
      }
      if (typeof window.AISystem6WindowManager.openWindow === "function") window.AISystem6WindowManager.openWindow("endfieldTerminal");
    };
    void open();
    return;
  }
  const contextItem = lastRetrievedContextItems?.find((item) => (
    typeof getContextSourceKey === "function" && getContextSourceKey(item) === source?.key
  ));
  if (contextItem && typeof openCitationContextItem === "function") {
    openCitationContextItem(contextItem);
    return;
  }

  const registrySource = typeof buildProjectSourceRegistry === "function"
    ? buildProjectSourceRegistry().find((item) => item.key === source?.key)
    : null;
  if (registrySource && typeof openCitationContextItem === "function") {
    const projectId = activeProjectId;
    const registryContextItem = registrySource.kind === "file"
      ? { ...registrySource.item, kind: "file", projectId }
      : registrySource.key.startsWith("scrap:")
        ? { ...registrySource.item, kind: "scrap", projectId }
        : registrySource.key.startsWith("reference:")
          ? { ...registrySource.item, kind: "reference", fromProjectReference: true, referenceId: registrySource.item?.id, projectId }
          : { ...registrySource.item, kind: "chunk", projectId };
    openCitationContextItem(registryContextItem);
    return;
  }

  const key = String(source?.key || "");
  const id = key.includes(":") ? key.slice(key.indexOf(":") + 1) : "";
  const file = id && typeof getProjectFiles === "function"
    ? getProjectFiles().find((item) => item.id === id)
    : null;
  if (file && typeof revealChatFileInFinder === "function") {
    revealChatFileInFinder(file.id);
    return;
  }
  if (typeof window.AISystem6WindowManager.openWindow === "function") window.AISystem6WindowManager.openWindow("contextPanel");
}

export function decorateClioTalkInlineCitations(item: HTMLElement, grounding: ClioTalkGrounding | null | undefined): void {
  const body = messageBody(item);
  const sources = Array.isArray(grounding?.sources) ? grounding.sources : [];
  if (!body || !sources.length) return;

  const sourceById = new Map<string, { source: ClioTalkGroundingSourceLike; index: number }>();
  sources.forEach((source, index) => {
    const sourceId = String(source?.citation || "").match(/\[(S\d+)(?::\d+)?\]/)?.[1];
    if (sourceId && !sourceById.has(sourceId)) sourceById.set(sourceId, { source, index });
  });
  if (!sourceById.size) return;

  const walker = document.createTreeWalker(body, NodeFilter.SHOW_TEXT, {
    acceptNode(node) {
      return node.parentElement?.closest("code, pre, a, button, .message-grounding-strip")
        ? NodeFilter.FILTER_REJECT
        : NodeFilter.FILTER_ACCEPT;
    },
  });
  const textNodes: Node[] = [];

  while (walker.nextNode()) textNodes.push(walker.currentNode);

  textNodes.forEach((node) => {
    const text = node.nodeValue || "";
    const pattern = /\[(S\d+)(?::\d+)?\]/g;
    let match: RegExpExecArray | null;
    let cursor = 0;
    let changed = false;
    const fragment = document.createDocumentFragment();
    while ((match = pattern.exec(text))) {
      const mapped = sourceById.get(match[1] || "");
      if (!mapped) continue;
      changed = true;
      fragment.append(document.createTextNode(text.slice(cursor, match.index)));
      const button = document.createElement("button");
      button.type = "button";
      button.className = "clio-inline-citation";
      button.dataset.citation = match[0];
      button.textContent = String(mapped.index + 1);
      button.setAttribute("aria-label", tr("clio_inline_citation", mapped.index + 1, mapped.source.label || ""));
      button.onclick = () => revealClioTalkGroundingSource(mapped.source);
      fragment.append(button);
      cursor = match.index + match[0].length;
    }
    if (!changed) return;
    fragment.append(document.createTextNode(text.slice(cursor)));
    (node as ChildNode).replaceWith(fragment);
  });
}

export function clioTalkHasChartableTable(content: unknown = ""): boolean {
  const text = String(content || "");
  return /(?:^|\n)\s*\|?.+\|.+\r?\n\s*\|?\s*:?-{3,}.*\|.*\r?\n(?:\s*\|?.*\d.*\|.*(?:\n|$)){2,}/m.test(text);
}

export function clioTalkReplayOptions(options: ClioTalkRequestOptions = {}, taskKind: string = "chat"): ClioTalkReplayOptions {
  const replay: ClioTalkReplayOptions = {
    taskKind: String(options.taskKind || taskKind || "chat"),
  };
  if (options.skipContext === true) replay.skipContext = true;
  if (options.temporaryChat === true) replay.temporaryChat = true;
  if (options.fileNative === false) replay.fileNative = false;
  if (options.skipQuickDraftVent === true) replay.skipQuickDraftVent = true;
  if (Number.isFinite(options.temperature)) replay.temperature = Number(options.temperature);
  if (Number.isFinite(options.maxTokens)) replay.maxTokens = Number(options.maxTokens);
  if (String(options.displayText || "").trim()) replay.displayText = String(options.displayText);
  if (String(options.branchChatId || "").trim()) replay.branchChatId = String(options.branchChatId);
  if (String(options.continuationMessageId || "").trim()) {
    replay.continuationMessageId = String(options.continuationMessageId);
  }
  if (Array.isArray(options.imageInputIds) && options.imageInputIds.length) {
    replay.imageInputIds = options.imageInputIds.map((id: unknown) => String(id || "")).filter(Boolean).slice(0, IMAGE_ATTACHMENT_MODEL_LIMIT);
  }
  return replay;
}

export function clioTalkContinuationMessages(options: { continuationMessageId?: string } = {}): ModelMessage[] {
  const messageId = String(options.continuationMessageId || "");
  if (!messageId) return [];
  const assistantIndex = conversation.findIndex((message: ClioTalkMessage) => (
    message.id === messageId
    && message.role === "assistant"
    && String(message.content || "").trim()
  ));
  if (assistantIndex < 0) return [];
  const assistant: ClioTalkMessage = conversation[assistantIndex]!; // assistantIndex >= 0 is checked above
  const request: ClioTalkMessage | undefined = assistant.requestMessageId
    ? conversation.find((message: ClioTalkMessage) => message.id === assistant.requestMessageId && message.role === "user")
    : [...conversation.slice(0, assistantIndex)].reverse().find((message: ClioTalkMessage) => message.role === "user");
  if (!request?.content) return [];
  return [
    { role: "user", content: request.content },
    { role: "assistant", content: assistant.content },
  ];
}

export function persistClioTalkConversationMutation() {
  if (clioTalkTemporaryMode) return true;
  let persisted = true;
  try {
    if (typeof window.AISystem6DocumentsChat.persistActiveChatFile === "function") window.AISystem6DocumentsChat.persistActiveChatFile();
  } catch (rawError) {
    const error = rawError;
    persisted = false;
    console.warn("ClioTalk Chat file persistence failed.", error);
  }
  try {
    if (typeof window.AISystem6WorkingSession.scheduleWorkingSessionSave === "function") window.AISystem6WorkingSession.scheduleWorkingSessionSave();
  } catch (rawError) {
    const error = rawError;
    persisted = false;
    console.warn("ClioTalk Working Session persistence failed.", error);
  }
  return persisted;
}

export function updateClioTalkMessageRecord(messageId: string | null | undefined, updates: Partial<ClioTalkMessage> & Record<string, unknown> = {}): ClioTalkMessage | null {
  if (!messageId) return null;
  const record: ClioTalkMessage | undefined = conversation.find((candidate: ClioTalkMessage) => candidate.id === messageId);
  if (!record) return null;
  Object.assign(record, updates);
  if (Object.prototype.hasOwnProperty.call(updates, "imageInputs")
    || Object.prototype.hasOwnProperty.call(updates, "imageInputIds")) {
    invalidateClioImageOriginCache();
  }
  persistClioTalkConversationMutation();
  return record;
}

export function removeClioTalkMessageRecord(messageId: string | null | undefined): boolean {
  if (!messageId) return false;
  const index = conversation.findIndex((candidate: ClioTalkMessage) => candidate.id === messageId);
  if (index < 0) return false;
  conversation.splice(index, 1);
  invalidateClioImageOriginCache();
  assignLastAssistantText( [...conversation].reverse().find((candidate: ClioTalkMessage) => candidate.role === "assistant")?.content || "");
  assignLastUserText( [...conversation].reverse().find((candidate: ClioTalkMessage) => candidate.role === "user")?.content || "");
  persistClioTalkConversationMutation();
  return true;
}

// Discard a reply so that Edit > Undo can put the turn back where it stood.
export function discardClioTalkReply(messageId: string, item: HTMLElement | null | undefined): boolean {
  const index = conversation.findIndex((candidate: ClioTalkMessage) => candidate.id === messageId);
  const record: ClioTalkMessage = conversation[index]!; // removeClioTalkMessageRecord below confirms the message exists
  const parent = item?.parentNode;
  const after = item?.nextSibling;
  if (!removeClioTalkMessageRecord(messageId)) return false;
  item?.remove();
  renderClioTalkTally();
  window.AISystem6DeskUndo?.push?.({
    label: "undo_label_discard_reply",
    undo: () => {
      if (conversation.some((candidate: ClioTalkMessage) => candidate.id === messageId)) return false;
      conversation.splice(Math.min(index, conversation.length), 0, record);
      invalidateClioImageOriginCache();
      assignLastAssistantText( [...conversation].reverse().find((candidate: ClioTalkMessage) => candidate.role === "assistant")?.content || "");
      assignLastUserText( [...conversation].reverse().find((candidate: ClioTalkMessage) => candidate.role === "user")?.content || "");
      persistClioTalkConversationMutation();
      if (parent?.isConnected && item) parent.insertBefore(item, after?.parentNode === parent ? after : null);
      renderClioTalkTally();
      return true;
    },
  });
  updateMenuState();
  return true;
}

export function clioTalkReplyReceiptState(record: ClioTalkMessage | null | undefined): string {
  const state = String(record?.replyReceipt?.state || "temporary");
  return ["inserted", "clipped", "saved", "undone"].includes(state) ? state : "temporary";
}

export function clioTalkReplyReceiptKey(state: string): string {
  return ({
    inserted: "clio_reply_inserted",
    clipped: "clio_reply_clipped",
    saved: "clio_reply_saved_document",
    undone: "clio_reply_undone",
  } as Record<string, string>)[state] || "clio_reply_temporary";
}

export function clioTalkReplyReceiptLabel(record: ClioTalkMessage | null | undefined): string {
  const state = clioTalkReplyReceiptState(record);
  const targetName = String(record?.replyReceipt?.destinationName || "").trim();
  if (targetName && ["inserted", "clipped", "saved"].includes(state)) {
    return tr("clio_reply_written_to", targetName);
  }
  return tr(clioTalkReplyReceiptKey(state));
}

export function appendClioTalkRunState(item: HTMLElement, record: ClioTalkMessage | null | undefined): void {
  item.querySelector(".message-run-state")?.remove();
  const isPartialReply = record?.role === "assistant" && (record?.stopped || record?.incomplete);
  const isFailedMessage = record?.role === "user" && record?.deliveryState === "failed";
  if (!isPartialReply && !isFailedMessage) return;
  const body = messageBody(item);
  if (!body) return;
  const state = document.createElement("div");
  state.className = "message-run-state";
  const label = document.createElement("span");
  const partialStateKey = record?.finishReason === "length"
    ? "clio_reply_output_limit"
    : (["content_filter", "insufficient_system_resource"] as Array<string | undefined>).includes(record?.finishReason)
      ? "clio_reply_provider_stopped"
      : record?.finishReason === "interrupted"
        ? "clio_reply_interrupted"
        : "clio_reply_stopped";
  label.textContent = tr(isPartialReply ? partialStateKey : "clio_message_not_sent");
  if (!record) return;
  const actionButton = document.createElement("button");
  actionButton.type = "button";
  actionButton.className = "btn mini-btn";
  actionButton.textContent = tr(isPartialReply ? "clio_continue_reply" : "retry");
  actionButton.onclick = () => {
    if (isPartialReply) {
      const replayOptions = clioTalkReplayOptions(record.requestOptions || {}, record.taskKind || "chat");
      submitUserText(tr("clio_continue_message"), {
        ...replayOptions,
        displayText: tr("clio_continue_reply"),
        taskKind: record.taskKind || "chat",
        continuationMessageId: record.id,
      });
      return;
    }
    const retryText = String(record.content || "").trim();
    if (!retryText) return;
    const retryOptions = clioTalkReplayOptions(record.requestOptions || {}, record.taskKind || "chat");
    if (retryOptions.imageInputIds?.some((id: string) => !activeClioImageInputs.has(id))) {
      setStatus(tr("clio_image_reattach_required"));
      openClioImagePicker();
      return;
    }
    removeClioTalkMessageRecord(record.id);
    item.remove();
    submitUserText(retryText, {
      ...retryOptions,
      retryOf: record.id,
    });
  };
  state.append(label, actionButton);
  body.append(state);
}

export function appendClioTalkRunReceipt(item: HTMLElement, record: ClioTalkMessage | null | undefined): void {
  item.querySelector(".message-run-receipt")?.remove();
  if (!record?.runManifest || (!record.runRecordId && !record.temporaryChat)) return;
  const body = messageBody(item);
  if (!body) return;
  const receipt = document.createElement("div");
  receipt.className = "message-run-receipt";
  const manifest = record.runManifest;
  const summary = tr(
    record.temporaryChat ? "clio_temporary_run_summary" : "clio_run_record_summary",
    manifest.promptStack?.length || 0,
    manifest.skillFiles?.length || 0,
    manifest.harnessFile?.name || tr("clio_run_direct")
  );
  if (record.temporaryChat) {
    const label = document.createElement("span");
    label.textContent = summary;
    label.title = tr("clio_temporary_chat_path");
    receipt.append(label);
  } else {
    const link = document.createElement("button");
    link.type = "button";
    link.className = "clio-context-link";
    link.textContent = summary;
    link.title = tr("reveal_in_project_disk");
    link.addEventListener("click", () => revealChatFileInFinder(record.runRecordId || ""));
    receipt.append(link);
  }
  body.append(receipt);
}

// Before/After are a confirmation, not a reading surface: a short excerpt keeps
// the pinned outcome block a predictable height in both themes.
export function compactClioTalkUseResultPreview(value: unknown, { fromEnd = false, limit = 180 }: { fromEnd?: boolean; limit?: number; } = {}): string {
  const normalized = String(value || "").replace(/\r\n?/g, "\n").trim();
  if (!normalized) return tr("clio_preview_empty");
  if (normalized.length <= limit) return normalized;
  return fromEnd ? `…${normalized.slice(-limit)}` : `${normalized.slice(0, limit)}…`;
}

// The dialog subject is one ellipsized line, so the reply must collapse to a
// single run of text before the browser truncates it.
export function clioTalkUseResultSubjectLine(content: unknown): string {
  const normalized = String(content || "").replace(/\s+/g, " ").trim();
  if (!normalized) return tr("clio_preview_empty");
  return normalized.length <= 200 ? normalized : `${normalized.slice(0, 200)}…`;
}

export function clioTalkUseResultSelection(input: ClioTalkUseResultInput | null | undefined): { start: number; end: number; text: string } {
  if (!input || !("selectionStart" in input) || !("selectionEnd" in input)) {
    return { start: 0, end: 0, text: "" };
  }
  const start = Number(input.selectionStart || 0);
  const end = Number(input.selectionEnd || 0);
  return {
    start,
    end,
    text: start === end ? "" : String(input.value || "").slice(start, end),
  };
}

export function appendClioTalkUseResultText(current: unknown, addition: unknown): string {

  const before = String(current || "");
  const next = String(addition || "").trim();
  if (!before.trim()) return next;
  if (!next) return before;
  const separator = before.endsWith("\n\n") ? "" : before.endsWith("\n") ? "\n" : "\n\n";
  return `${before}${separator}${next}`;
}

export function replaceClioTalkUseResultSelection(current: unknown, addition: unknown, selection: Partial<ClioTalkUseResultSelectionRange> | null | undefined): string {
  const before = String(current || "");
  const start = Math.max(0, Math.min(before.length, Number(selection?.start || 0)));
  const end = Math.max(start, Math.min(before.length, Number(selection?.end || start)));
  return `${before.slice(0, start)}${String(addition || "").trim()}${before.slice(end)}`;
}

export function clioTalkUseResultNextText(target: ClioTalkUseResultTarget, content: string, mode: string, patch: ClioTalkManuscriptPatch | null = null): string {
  // A proposal writes the sentence it named, not the reply that explained it.
  // Everything downstream is unchanged: the caller still re-reads the target
  // and refuses on a hash mismatch, so a manuscript edited since the proposal
  // is never overwritten from a stale offer.
  if (mode === "replace-proposal" && patch) {
    return String(target.before || "").replace(patch.target, patch.replacement);
  }
  return mode === "replace-selection"
    ? replaceClioTalkUseResultSelection(target.before, content, target.selection)
    : appendClioTalkUseResultText(target.before, content);
}

export function clioTalkPatchFitsTarget(target: ClioTalkUseResultTarget | null | undefined, patch: ClioTalkManuscriptPatch | null): boolean {
  return !!patch && !!target && target.kind !== "create" && String(target.before || "").includes(patch.target);
}

export function clioTalkUseResultTextTarget({
  id,
  labelKey,
  helpKey,
  input,
  before,
  available = true,
  unavailableReason = "",
  write,
}: { id: string; labelKey?: string; helpKey?: string; input?: ClioTalkUseResultInput | null; before?: unknown; available?: boolean; unavailableReason?: string; write: (value: string) => boolean; }): ClioTalkUseResultTextTarget {
  return {
    id,
    kind: "text",
    label: tr(String(labelKey || "")),
    help: tr(String(helpKey || "")),
    input,
    before: String(before || ""),
    selection: clioTalkUseResultSelection(input),
    available,
    unavailableReason,
    write,
  };
}

export function getClioTalkUseResultTargets(): ClioTalkUseResultTarget[] {
  const project = getActiveProject();
  const block = typeof selectedOutlineDraftBlock === "function" ? selectedOutlineDraftBlock(project) : null;
  const selectedDraft = Number.isInteger(selectedDraftIndex) && selectedDraftIndex >= 0
    ? project?.drafts?.[selectedDraftIndex] || null
    : null;
  const draftBefore = selectedDraft?.body || block?.body || "";
  const teachTextIsRouteManuscript = typeof isTeachTextManuscriptRole === "function" && isTeachTextManuscriptRole();
  const teachTextLocked = teachTextIsRouteManuscript
    && typeof window.AISystem6WritingFlow?.manuscriptPhase === "function"
    && window.AISystem6WritingFlow?.manuscriptPhase?.() === "drafting";
  const hasTeachTextTarget = !!(activeTextFileId || teachTextIsRouteManuscript || String(teachTextBodyInput?.value || "").trim());

  return [
    clioTalkUseResultTextTarget({
      id: "question-sheet",
      labelKey: "clio_target_question_sheet",
      helpKey: "clio_target_question_sheet_help",
      input: questionSheetBodyInput,
      before: project?.questionSheet || questionSheetBodyInput?.value || "",
      write: (value) => {
        questionSheetBodyInput.value = value;
        if (typeof window.AISystem6WritingFlow?.noteWritingSurfaceEdit === "function") window.AISystem6WritingFlow?.noteWritingSurfaceEdit?.("questionSheet");
        window.AISystem6WritingFlow?.savePipelineData?.();
        window.AISystem6WritingFlow?.refreshTeachTextSurfacePreview?.("questionSheet");
        return true;
      },
    }),
    clioTalkUseResultTextTarget({
      id: "outline",
      labelKey: "clio_target_outline",
      helpKey: "clio_target_outline_help",
      input: outlineContentEl,
      before: project?.outline || outlineContentEl?.value || "",
      write: (value) => {
        outlineContentEl.value = value;
        if (typeof window.AISystem6WritingFlow?.noteWritingSurfaceEdit === "function") window.AISystem6WritingFlow?.noteWritingSurfaceEdit?.("outline");
        window.AISystem6WritingFlow?.savePipelineData?.();
        window.AISystem6WritingFlow?.refreshTeachTextSurfacePreview?.("outline");
        return true;
      },
    }),
    clioTalkUseResultTextTarget({
      id: "section-draft",
      labelKey: "clio_target_section_draft",
      helpKey: "clio_target_section_draft_help",
      input: draftBodyInput,
      before: draftBefore,
      available: !!block,
      unavailableReason: tr("clio_target_section_missing"),
      write: (value) => {
        const draft = ensureDraftForOutlineBlock(block, { seedBody: true });
        if (!draft) return false;
        draftBodyInput.value = value;
        if (typeof window.AISystem6WritingFlow?.noteWritingSurfaceEdit === "function") window.AISystem6WritingFlow?.noteWritingSurfaceEdit?.("draft");
        window.AISystem6WritingFlow?.savePipelineData?.();
        updateDraftVoiceStats(value);
        window.AISystem6WritingFlow?.refreshTeachTextSurfacePreview?.("sectionDrafts");
        return true;
      },
    }),
    clioTalkUseResultTextTarget({
      id: "teachtext",
      labelKey: "clio_target_teachtext",
      helpKey: "clio_target_teachtext_help",
      input: teachTextBodyInput,
      before: teachTextBodyInput?.value || "",
      available: hasTeachTextTarget && !teachTextLocked,
      unavailableReason: teachTextLocked ? tr("clio_target_teachtext_locked") : tr("clio_target_unavailable"),
      write: (value) => {
        teachTextBodyInput.value = value;
        const cursor = value.length;
        teachTextBodyInput.setSelectionRange(cursor, cursor);
        if (teachTextIsRouteManuscript && typeof window.AISystem6WritingFlow?.noteWritingSurfaceEdit === "function") {
          window.AISystem6WritingFlow?.noteWritingSurfaceEdit?.("manuscript");
          window.AISystem6WritingFlow?.savePipelineData?.();
        }
        markTeachTextModified();
        updateTeachTextBoundaries();
        updateTeachTextTranslateButton();
        updateTeachTextBilingualExportButton();
        syncTeachTextPreview({ force: true });
        return true;
      },
    }),
    {
      id: "scrapbook",
      kind: "create",
      label: tr("clio_target_scrapbook"),
      help: tr("clio_target_scrapbook_help"),
      before: "",
      selection: { start: 0, end: 0, text: "" },
      available: true,
    },
    {
      id: "project-document",
      kind: "create",
      label: tr("clio_target_project_document"),
      help: tr("clio_target_project_document_help"),
      before: "",
      selection: { start: 0, end: 0, text: "" },
      available: true,
    },
  ];
}

// A destination row says what it is; the detail pane beside it says what the
// write will do. Only a destination the user cannot pick has to carry a second
// line, because its reason is the difference between "broken" and "not yet".
export function createClioTalkUseResultChoice(name: string, value: string, label: string, help: string | undefined, { checked = false, disabled = false }: { checked?: boolean; disabled?: boolean; } = {}): { row: HTMLLabelElement; input: HTMLInputElement } {
  const row = document.createElement("label");
  row.className = "finder-operation-item";
  const input = document.createElement("input");
  input.type = "radio";
  input.name = name;
  input.value = value;
  input.checked = checked;
  input.disabled = disabled;
  const copy = document.createElement("span");
  copy.className = "finder-operation-item-copy";
  const title = document.createElement("b");
  title.textContent = label;
  copy.append(title);
  if (help) {
    const detail = document.createElement("small");
    detail.textContent = help;
    copy.append(detail);
  }
  row.append(input, copy);
  return { row, input };
}

export function clioTalkUseResultDefaultTarget(targets: ClioTalkUseResultTarget[]): ClioTalkUseResultTarget | undefined {
  const stageTarget = ({
    questionSheet: "question-sheet",
    outline: "outline",
    sectionDrafts: "section-draft",
    teachText: "teachtext",
    reviewDesk: "teachtext",
    scrapbook: "scrapbook",
  } as Record<string, string>)[String(inferClioTalkWritingStage())];
  return targets.find((target) => target.available && target.selection?.text)
    || targets.find((target) => target.available && target.id === stageTarget)
    || targets.find((target) => target.available);
}

export async function chooseClioTalkUseResult(content: string, messageRecord: ClioTalkMessage | null | undefined): Promise<ClioTalkUseResultChoice | null> {
  if (!getActiveProject()) {
    setStatus(tr("no_project_mounted"));
    window.AISystem6WindowManager.openWindow("projects");
    return null;
  }
  if (typeof window.AISystem6LazyLoader.ensureWritingFlowModule === "function") await window.AISystem6LazyLoader.ensureWritingFlowModule();

  const dialog = (document.querySelector("#clio-use-result-modal") as HTMLDialogElement | null);
  const targetsEl = document.querySelector("#clio-use-result-targets");
  const modesEl = document.querySelector("#clio-use-result-modes");
  const beforeEl = document.querySelector("#clio-use-result-before");
  const afterEl = document.querySelector("#clio-use-result-after");
  const recordEl = document.querySelector("#clio-use-result-record");
  const purposeEl = document.querySelector("#clio-use-result-purpose");
  const subjectEl = document.querySelector("#clio-use-result-subject");
  const confirmButton = (document.querySelector("#clio-use-result-confirm") as HTMLButtonElement | null);
  if (!dialog || !targetsEl || !modesEl || !beforeEl || !afterEl || !recordEl || !confirmButton) return null;

  const targets = getClioTalkUseResultTargets();
  const patch: ClioTalkManuscriptPatch | null = messageRecord?.manuscriptPatch || null;
  const modeForTarget = (target: ClioTalkUseResultTarget | undefined) => {
    if (target?.kind === "create") return "create";
    // A proposal is the most specific offer on the table, so it leads when the
    // sentence it named is still there to replace.
    if (clioTalkPatchFitsTarget(target, patch)) return "replace-proposal";
    return target?.selection?.text ? "replace-selection" : "append";
  };
  let selectedTarget = clioTalkUseResultDefaultTarget(targets);
  let selectedMode = modeForTarget(selectedTarget);

  if (subjectEl) subjectEl.textContent = clioTalkUseResultSubjectLine(content);

  const updatePreview = () => {
    if (purposeEl) purposeEl.textContent = selectedTarget?.help || "";
    if (!selectedTarget) {
      confirmButton.disabled = true;
      return;
    }
    const next = selectedTarget.kind === "create"
      ? String(content || "").trim()
      : clioTalkUseResultNextText(selectedTarget, content, selectedMode, patch);
    // A proposal previews the one sentence it swaps, not the whole document
    // around it: the writer is deciding on that sentence.
    beforeEl.textContent = selectedTarget.kind === "create"
      ? tr("clio_preview_created")
      : compactClioTalkUseResultPreview(
          selectedMode === "replace-proposal" ? patch?.target || "" :
          selectedMode === "replace-selection" ? selectedTarget.selection.text : selectedTarget.before,
          { fromEnd: selectedMode === "append" }
        );
    afterEl.textContent = compactClioTalkUseResultPreview(
      selectedMode === "replace-proposal" ? patch?.replacement || "" :
      selectedMode === "replace-selection" ? String(content || "").trim() : next,
      { fromEnd: selectedMode === "append" }
    );
    recordEl.textContent = messageRecord?.temporaryChat
      ? tr("clio_temporary_delivery_record")
      : tr("clio_run_record_delivery");
    confirmButton.disabled = !selectedTarget.available
      || (selectedMode === "replace-selection" && !selectedTarget.selection.text)
      || (selectedMode === "replace-proposal" && !clioTalkPatchFitsTarget(selectedTarget, patch));
  };

  const renderModes = () => {
    modesEl.replaceChildren();
    const modes = selectedTarget?.kind === "create"
      ? [{ id: "create", label: tr("clio_mode_create"), help: tr("clio_mode_create_help"), available: true }]
      : [
          ...(patch ? [{
            id: "replace-proposal",
            label: tr("clio_mode_replace_proposal"),
            help: clioTalkPatchFitsTarget(selectedTarget, patch)
              ? patch.reason || tr("clio_mode_replace_proposal_help")
              : tr("clio_mode_replace_proposal_stale"),
            available: clioTalkPatchFitsTarget(selectedTarget, patch),
          }] : []),
          { id: "append", label: tr("clio_mode_append"), help: tr("clio_mode_append_help"), available: true },
          {
            id: "replace-selection",
            label: tr("clio_mode_replace_selection"),
            help: selectedTarget?.selection?.text ? tr("clio_mode_replace_selection_help") : tr("clio_no_selection"),
            available: !!selectedTarget?.selection?.text,
          },
        ];
    if (!modes.some((mode) => mode.id === selectedMode && mode.available)) {
      selectedMode = modes.find((mode) => mode.available)?.id || "";
    }
    // Write method as one segmented row + a single contextual help line:
    // the previous per-mode radio rows with their own help text made the
    // dialog read as two stacked choice lists.
    const segmented = document.createElement("div");
    segmented.className = "finder-operation-modes";
    const activeMode = modes.find((mode) => mode.id === selectedMode);
    modes.forEach((mode) => {
      const button = document.createElement("button");
      button.type = "button";
      button.className = `btn${mode.id === selectedMode ? " default" : ""}`;
      button.disabled = !mode.available;
      button.setAttribute("aria-pressed", mode.id === selectedMode ? "true" : "false");
      button.textContent = mode.label;
      button.addEventListener("click", () => {
        if (button.disabled) return;
        selectedMode = mode.id;
        renderModes();
      });
      segmented.append(button);
    });
    const help = document.createElement("p");
    help.className = "finder-operation-mode-help";
    help.textContent = activeMode?.help || "";
    modesEl.append(segmented, help);
    updatePreview();
  };

  targetsEl.replaceChildren();
  targets.forEach((target) => {
    const choice = createClioTalkUseResultChoice(
      "clio-use-result-target",
      target.id,
      target.label,
      target.available ? "" : target.unavailableReason,
      { checked: target.id === selectedTarget?.id, disabled: !target.available }
    );
    choice.input.addEventListener("change", () => {
      selectedTarget = target;
      selectedMode = modeForTarget(target);
      renderModes();
    });
    targetsEl.append(choice.row);
  });
  renderModes();

  return new Promise<ClioTalkUseResultChoice | null>((resolve) => {
    if (typeof closeMenus === "function") closeMenus();
    document.body.classList.add("has-system-modal");
    modalScrim.classList.remove("is-hidden");
    dialog.onclose = () => {
      modalScrim.classList.add("is-hidden");
      document.body.classList.remove("has-system-modal");
      resolve(dialog.returnValue === "apply" && selectedTarget
        ? { target: selectedTarget, mode: selectedMode, patch }
        : null);
    };
    if (dialog.open) dialog.close("cancel");
    dialog.showModal();
    // The target/mode radios sit before the button row, so a bare Enter
    // while one holds focus hits the browser's own default-button algorithm
    // (first submit button in DOM order = Cancel), not the one marked
    // "default" in index.html (Write). See modal.js's wireDialogEnterDefault.
    wireDialogEnterDefault(dialog, () => confirmButton);
  });
}

export function persistClioTalkUseResultRunReceipt(messageRecord: ClioTalkMessage | null | undefined, delivery: Record<string, unknown>): boolean {
  const recordFile = messageRecord?.runRecordId
    ? chatFiles.find((file: ClioTalkProjectFile) => file.id === messageRecord.runRecordId && file.artifactKind === "clio-run-record")
    : null;
  if (!recordFile?.runRecord || typeof formatClioTalkRunRecordBody !== "function") return false;
  recordFile.runRecord.resultUse = structuredClone(delivery);
  recordFile.body = formatClioTalkRunRecordBody(recordFile.runRecord);
  recordFile.hash = contentHash(recordFile.body);
  recordFile.updatedAt = new Date().toISOString();
  saveC();
  renderDocuments();
  return true;
}

export function refreshClioTalkMessageActions(messageId: string | undefined): void {
  const item = messagesEl?.querySelector<HTMLElement>(`[data-message-id="${messageId}"]`);
  const record: ClioTalkMessage | undefined = conversation.find((candidate: ClioTalkMessage) => candidate.id === messageId);
  if (!item || !record) return;
  appendMessageActions(item, record.role, record.content, { messageRecord: record });
  renderClioTalkTally();
}

export function finishClioTalkUseResult(messageRecord: ClioTalkMessage, state: string, destination: ClioTalkUseResultDestination, delivery: Record<string, unknown>): void {
  const updated = updateClioTalkMessageRecord(messageRecord.id, {
    replyReceipt: {
      state,
      destinationType: String(destination.type || ""),
      destinationId: String(destination.id || ""),
      destinationName: String(destination.name || ""),
      updatedAt: new Date().toISOString(),
      delivery: structuredClone(delivery),
    },
  });
  if (updated) persistClioTalkUseResultRunReceipt(updated, delivery);
  // The independent receipt written when this reply arrived (see
  // createClioTalkAssistantRecord) is the one durable regardless of whether
  // the conversation itself was ever saved. Landing here (inserted/clipped/
  // saved) is exactly the adoption this rule tracks.
  const receiptId = updated?.aiSystem6ReceiptId || messageRecord?.aiSystem6ReceiptId;
  if (receiptId && ["inserted", "clipped", "saved"].includes(String(state))) {
    window.AISystem6RunReceipts?.recordUserAction?.(receiptId, {
      action: "accept",
      finalBodyHash: typeof contentHash === "function" ? contentHash(String(messageRecord?.content || "")) : "",
    });
  }
  refreshClioTalkMessageActions(messageRecord.id);
}

export function removeClioTalkCreatedResult(undo: ClioTalkUseResultUndo): boolean {
  if (undo.kind === "scrapbook") {
    const index = scraps.findIndex((scrap: DeskRecord) => scrap.id === undo.createdId && isInActiveProject(scrap));
    if (index < 0) return false;
    scraps.splice(index, 1);
    if (selectedScrapId === undo.createdId) assignSelectedScrapId( getProjectScraps()[0]?.id || null);
    renderScraps();
    return true;
  }
  if (undo.kind === "project-document") {
    const index = chatFiles.findIndex((file: DeskRecord) => file.id === undo.createdId && isInActiveProject(file));
    if (index < 0) return false;
    chatFiles.splice(index, 1);
    if (selectedChatFileId === undo.createdId) assignSelectedChatFileId( null);
    renderDocuments();
    renderProjectDisks();
    return true;
  }
  return false;
}

export async function applyClioTalkUseResult(content: string, messageRecord: ClioTalkMessage | null | undefined, choice: ClioTalkUseResultChoice | null | undefined): Promise<boolean> {
  const target = choice?.target;
  if (!target || !messageRecord) return false;
  const now = new Date().toISOString();
  let destination: ClioTalkUseResultDestination = { type: target.id, id: "", name: target.label };
  let state = "inserted";
  let undo: ClioTalkUseResultUndo | null = null;
  let beforeHash = contentHash(target.before || "");
  let afterHash = "";

  if (target.kind === "text") {
    const currentTargets = getClioTalkUseResultTargets();
    const currentTarget = currentTargets.find((candidate) => candidate.id === target.id);
    if (!currentTarget?.available || contentHash(currentTarget.before) !== beforeHash) {
      setStatus(tr("clio_result_write_failed"));
      return false;
    }
    const next = clioTalkUseResultNextText(target, content, choice.mode, choice.patch);
    if (!target.write(next)) return false;
    afterHash = contentHash(next);
    destination.id = target.id === "teachtext" ? String(activeTextFileId || "") : target.id;
    undo = {
      kind: "text",
      targetId: target.id,
      before: target.before,
      after: next,
      destination,
    };
  } else if (target.id === "scrapbook") {
    const scrap = createScrap(null, content, {
      reveal: false,
      source: {
        type: "clio-talk-reply",
        sourceId: messageRecord.id,
        sourceTitle: tr("assistant"),
      },
    });
    if (!scrap) return false;
    state = "clipped";
    destination = { type: "scrap", id: scrap.id, name: target.label };
    afterHash = contentHash(scrap.body);
    undo = { kind: "scrapbook", createdId: scrap.id, destination };
  } else {
    const file = saveMessageAsDocument(content);
    if (!file) return false;
    state = "saved";
    destination = { type: "project-document", id: file.id, name: target.label };

    afterHash = contentHash(file.body);
    undo = { kind: "project-document", createdId: file.id, destination };
  }

  const delivery = {
    schemaVersion: 1,
    status: "applied",
    targetType: destination.type,
    targetId: destination.id,
    targetName: destination.name,
    operation: choice.mode,
    appliedAt: now,
    beforeHash,
    afterHash,
  };
  clioTalkUseResultUndoByMessageId.set(messageRecord.id!, { ...undo, delivery }); // a conversation message carries the uuid it was created with
  finishClioTalkUseResult(messageRecord, state, destination, delivery);
  // Edit > Undo takes the same step as the reply's own Undo button.
  window.AISystem6DeskUndo?.push?.({ label: "undo_label_use_result", undo: () => undoClioTalkUseResult(messageRecord.id!) });
  // [lane-honesty] The apply above already landed in memory; don't claim the
  // desk record itself was written unless saveDeskState's own result says
  // so (it can be refused - write lease held elsewhere, desk not writable).
  const saved = await saveC();
  setStatus(saved ? tr("clio_result_written", destination.name) : tr("clio_result_written_unsaved", destination.name));
  return true;
}

export async function undoClioTalkUseResult(messageId: string): Promise<boolean> {
  const undo = clioTalkUseResultUndoByMessageId.get(messageId);
  const messageRecord: ClioTalkMessage | undefined = conversation.find((candidate: ClioTalkMessage) => candidate.id === messageId);
  if (!undo || !messageRecord) return false;
  let restored = false;

  if (undo.kind === "text") {
    if (typeof window.AISystem6LazyLoader.ensureWritingFlowModule === "function") await window.AISystem6LazyLoader.ensureWritingFlowModule();
    const target = getClioTalkUseResultTargets().find((candidate) => candidate.id === undo.targetId);
    if (target?.kind === "text" && target.available && contentHash(target.before) === contentHash(undo.after)) {
      restored = !! target.write(undo.before);

    }
  } else {
    restored = removeClioTalkCreatedResult(undo);
  }

  if (!restored) {
    setStatus(tr("clio_result_undo_unavailable"));
    return false;
  }
  const delivery = {
    ...undo.delivery,
    status: "undone",
    undoneAt: new Date().toISOString(),
  };
  clioTalkUseResultUndoByMessageId.delete(messageId);
  finishClioTalkUseResult(messageRecord, "undone", undo.destination, delivery);
  saveC();
  setStatus(tr("clio_result_undone"));
  return true;
}

// Whether a reply has been written anywhere yet is the product's central rule,
// so it is a state of the message element, not a line of small print inside it:
// `data-reply-state` drives the slip's border in both themes.
export function syncClioTalkReplyState(item: HTMLElement | null | undefined, messageRecord: ClioTalkMessage | null | undefined): string {

  if (!item?.classList.contains("assistant")) return "temporary";
  const state = clioTalkReplyReceiptState(messageRecord);
  const kept = ["inserted", "clipped", "saved"].includes(state);
  item.dataset.replyState = kept ? "kept" : "temporary";
  return state;
}

// Verbs belong to the turn being worked on, not to all of them. Twenty turns
// used to stack twenty identical rows of Use Result / Copy / Discard, and none
// of those verbs means anything on a reply from five turns ago.
//
// This is not the hover-reveal that was tried and rejected here: nothing
// depends on where the pointer is, the row is reachable by tap and by Tab, and
// the state line ("Not saved to project") stays on every reply because it is
// evidence, not a verb. It is the Finder's own grammar — an unselected object
// is just an object; select it and the verbs come back to it.
export function markClioTalkCurrentTurn(item: HTMLElement | null | undefined): void {
  if (!item || !messagesEl?.contains(item)) return;
  messagesEl.querySelector(".message.is-current-turn")?.classList.remove("is-current-turn");
  item.classList.add("is-current-turn");
  // Older turns stay in the tab order so their verbs can still be reached
  // without a pointer.
  item.tabIndex = 0;
}

export function appendMessageActions(item: HTMLElement, role: string, content: string, options: ClioTalkMessageOptions = {}): void {
  item.querySelector(".message-actions")?.remove();
  const actions = document.createElement("div");
  actions.className = "message-actions";
  const messageId = options.messageRecord?.id || item.dataset.messageId || "";

  if (role === "user") {
    // Visible, not hover-revealed: System 6 controls dim, they do not vanish,
    // and a hover-only row is unreachable by touch.
    if (!options.messageRecord?.temporaryChat) {
      const editBtn = document.createElement("button");
      editBtn.className = "btn mini-btn";
      editBtn.textContent = tr("clio_edit_and_branch");
      editBtn.onclick = () => editAndResendConversationMessage({
        messageId: options.messageRecord?.id || item.dataset.messageId || "",
        messageIndex: Number.isInteger(options.messageIndex) ? options.messageIndex : -1,
        content,
      });
      actions.append(editBtn);
    }
    appendMessageTranslation(actions, item, role, content);
  } else if (role === "assistant") {
    const disposition = document.createElement("strong");
    disposition.className = "message-disposition";
    syncClioTalkReplyState(item, options.messageRecord);
    const kept = item.dataset.replyState === "kept";
    disposition.dataset.replyState = item.dataset.replyState;
    disposition.textContent = clioTalkReplyReceiptLabel(options.messageRecord);
    disposition.hidden = false;

    const copyBtn = document.createElement("button");
    copyBtn.className = "btn mini-btn";
    copyBtn.textContent = tr("copy");
    copyBtn.onclick = async () => {
      try {
        if (navigator.clipboard?.writeText) {
          await navigator.clipboard.writeText(content);
        } else {
          const copyTarget = document.createElement("textarea");
          copyTarget.className = "visually-hidden";
          copyTarget.value = content;
          document.body.append(copyTarget);
          try {
            copyTarget.select();
            if (!document.execCommand("copy")) throw new Error("copy failed");
          } finally {
            copyTarget.remove();
          }
        }
        setStatus(tr("selection_copied"));
      } catch {
        setStatus(tr("copy_failed"));
      }
    };
    // One flat row of real buttons, always visible. The old shape was two
    // nested disclosure menus ("Use reply" and "•••") plus a hidden
    // disposition line — three ways to hide the same four verbs.
    const useResultBtn = document.createElement("button");
    useResultBtn.className = "btn mini-btn default";
    useResultBtn.textContent = tr("clio_use_reply");
    useResultBtn.disabled = !options.messageRecord;
    useResultBtn.hidden = kept;
    useResultBtn.onclick = async () => {
      const choice = await chooseClioTalkUseResult(content, options.messageRecord);
      if (choice) await applyClioTalkUseResult(content, options.messageRecord, choice);
    };

    const chartBtn = document.createElement("button");
    chartBtn.className = "btn mini-btn";
    chartBtn.textContent = tr("clio_chart_make_chart");
    chartBtn.hidden = kept || !clioTalkHasChartableTable(content);
    chartBtn.onclick = async () => {
      if (typeof window.AISystem6LazyLoader.ensureClioChartModule === "function") await window.AISystem6LazyLoader.ensureClioChartModule();
      window.AISystem6ClioChart?.open?.({ markdown: content, title: tr("clio_chart_label") });
    };

    const undoBtn = document.createElement("button");
    undoBtn.className = "btn mini-btn";
    undoBtn.textContent = tr("clio_result_undo");
    undoBtn.hidden = !kept;
    undoBtn.disabled = kept && !clioTalkUseResultUndoByMessageId.has(messageId);
    if (undoBtn.disabled) undoBtn.title = tr("clio_result_undo_unavailable");
    undoBtn.onclick = () => undoClioTalkUseResult(messageId);

    // Discarding drops the turn from the .talk file; Edit > Undo brings it back.
    const ignoreBtn = document.createElement("button");
    ignoreBtn.className = "btn mini-btn";
    ignoreBtn.textContent = tr("clio_discard_reply");
    ignoreBtn.hidden = kept;
    ignoreBtn.onclick = () => discardClioTalkReply(messageId, item);

    const runRecordBtn = document.createElement("button");
    runRecordBtn.className = "btn mini-btn";
    runRecordBtn.textContent = tr("clio_view_run_record");
    runRecordBtn.hidden = !options.messageRecord?.runRecordId;
    runRecordBtn.onclick = () => revealChatFileInFinder(options.messageRecord?.runRecordId);

    actions.append(disposition, useResultBtn, chartBtn, undoBtn, copyBtn, runRecordBtn, ignoreBtn);
    (Array.isArray(options.messageRecord?.helpActions) ? options.messageRecord.helpActions : [])
      .slice(0, 3)
      .forEach((helpAction) => {
        if (!helpAction?.action || !getApplicationCommandRegistry()?.has(helpAction.action)) return;
        const button = document.createElement("button");
        button.className = "btn mini-btn clio-help-action";
        button.type = "button";
        button.dataset.action = helpAction.action;
        button.textContent = String(helpAction.label || helpAction.action);
        actions.append(button);
      });
    appendMessageTranslation(actions, item, role, content);
  }

  // The action row belongs to the message, not to the reply text: it is a grid
  // child beside the speaker column, which is what `grid-column` and
  // `justify-self` on `.message-actions` have always described. Inside
  // `.message-content` those rules are inert, which is how the user's "•••"
  // ended up sitting inside the message bubble.
  if (actions.children.length) item.append(actions);
}

export function refreshMessageTranslationButtons() {
  messagesEl?.querySelectorAll<HTMLElement>(".message").forEach((item) => {
    const content = item.dataset.rawContent;
    if (!content) return;
    const role = item.classList.contains("user") ? "user" : "assistant";
    const messageRecord: ClioTalkMessage | null = conversation.find((candidate: ClioTalkMessage) => candidate.id === item.dataset.messageId) || null;
    appendMessageActions(item, role, content, { messageRecord });
  });
}

export function appendClioTalkImageHistory(item: HTMLElement, messageRecord: ClioTalkMessage | null | undefined): void {
  item?.querySelector?.("[data-clio-image-history]")?.remove();
  const ids = Array.isArray(messageRecord?.imageInputIds)
    ? [...new Set(messageRecord.imageInputIds.map((id: unknown) => String(id || "")).filter(Boolean))]
    : [];
  if (!ids.length) return;
  const origins = clioImageInputOrigins(conversation);
  const names = ids.map((id, index) => (
    origins.get(id)?.name || `${tr("image_attachment")} ${index + 1}`
  ));
  const marker = document.createElement("div");
  marker.className = "hint";
  marker.dataset.clioImageHistory = "true";
  marker.textContent = tr("clio_message_images", names.join(" · "));
  messageBody(item)?.append(marker);
}

export function addMessage(role: string, content: unknown, options: ClioTalkMessageOptions = {}): void {
  const rawContent = typeof content === "string" ? content : String(content ?? "");

  const item = document.createElement("article");
  item.className = `message ${role}`;
  item.setAttribute("aria-label", role === "user" ? tr("you") : clioTalkAssistantDisplayName());
  item.dataset.rawContent = rawContent;
  if (options.messageRecord?.id) item.dataset.messageId = options.messageRecord.id;

  const speaker = document.createElement("div");
  speaker.className = "speaker";
  speaker.textContent = role === "user" ? tr("you") : clioTalkAssistantDisplayName();

  const body = document.createElement("div");
  body.className = "message-content";
  body.innerHTML = markdownToSystemHtml(options.messageRecord?.displayContent || rawContent);

  item.append(speaker, body);
  messagesEl.append(item);

  if (role === "assistant") {
    assignLastAssistantText(rawContent);
    appendMessageGrounding(item, options.grounding || null);
    appendClioTalkReadingTrace(item, options.messageRecord);
    decorateClioTalkInlineCitations(item, options.grounding || null);
  }
  appendClioTalkRunState(item, options.messageRecord);
  appendClioTalkRunReceipt(item, options.messageRecord);
  appendClioTalkImageHistory(item, options.messageRecord);
  appendMessageActions(item, role, rawContent, options);
  markClioTalkCurrentTurn(item);
  renderClioTalkTally();
  updateMenuState();
  scrollMessagesToLatest();
}

export function saveMessageAsDocument(content: string) {
  if (!getActiveProject()) {
    setStatus(tr("no_project_mounted"));
    window.AISystem6WindowManager.openWindow("projects");
    return null;
  }
  const folder = ensureFolder(tr("default_folder"));
  const name = `Response ${new Date().toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })}`;
  const file = {
    id: crypto.randomUUID(),
    projectId: activeProjectId,
    type: "text",
    name,
    folderId: folder.id,
    body: content,
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString()
  };
  chatFiles.unshift(file);
  renderDocuments();
  saveC();
  setStatus(tr("saved"));
  return file;
}

export function isCloudModelActive() {
  return typeof cloudConfig !== "undefined" && cloudConfig && cloudConfig.active && cloudConfig.provider && cloudCredentialReady();
}

export function modelRouteText(localKey: string, cloudKey: string): string {

  return isCloudModelActive() ? tr(cloudKey) : tr(localKey);
}

export function createPendingMessage() {
  const item = document.createElement("article");
  item.className = "message assistant pending";
  item.setAttribute("aria-label", clioTalkAssistantDisplayName());
  item.setAttribute("aria-live", "polite");

  const speaker = document.createElement("div");
  speaker.className = "speaker";
  speaker.textContent = clioTalkAssistantDisplayName();

  const body = document.createElement("div");
  body.className = "message-content system-wait";
  body.innerHTML = html`
    <div class="wait-title">${modelRouteText("working_locally", "working_cloud")}</div>
    <div class="progress-track" role="progressbar" aria-label="${html.raw(tr("clio_progress"))}" aria-valuetext="${modelRouteText("wait_opening", "wait_opening_cloud")}"><div class="progress-bar"></div></div>
    <div class="wait-copy">${modelRouteText("wait_opening", "wait_opening_cloud")}</div>
    <div class="wait-steps" aria-label="${html.raw(tr("clio_working_steps"))}">
      <div class="wait-step is-active" data-step="0">${html.raw(tr("checking_context"))}</div>
      <div class="wait-step" data-step="1">${modelRouteText("consulting_model", "consulting_cloud_model")}</div>
      <div class="wait-step" data-step="2">${html.raw(tr("typesetting_reply"))}</div>
    </div>
  `;

  item.append(speaker, body);
  messagesEl.append(item);
  scrollMessagesToLatest();

  return item;
}

export function updatePendingMessage(item: HTMLElement | null | undefined, step: number, copy: string): void {
  if (!item) return;

  const copyEl = item.querySelector(".wait-copy");
  if (!copyEl) return;
  copyEl.textContent = copy;
  item.querySelector(".progress-track")?.setAttribute("aria-valuetext", copy);
  item.querySelectorAll(".wait-step").forEach((node, index) => {
    node.classList.toggle("is-active", index === step);
    if (index === step) node.setAttribute("aria-current", "step");
    else node.removeAttribute("aria-current");
  });
}

// The writing tools name themselves in API terms. The wait line is read by the
// writer, so it names the object instead: "Reading the project dictionary", not
// "readProjectTerms". A tool with no entry here says nothing rather than
// leaking its identifier onto the desk.
export const clioTalkToolActivityKeys: Record<string,string> = Object.freeze({
  searchProjectSources: "clio_tool_search_sources",
  readSourceDocMap: "clio_tool_read_docmap",
  readProjectScrap: "clio_tool_read_scrap",
  readDraftStructure: "clio_tool_read_draft",
  checkExistingCitation: "clio_tool_check_citation",
  readProjectTerms: "clio_tool_read_terms",
  readCitation: "clio_tool_read_citation",
  proposeManuscriptPatch: "clio_tool_propose_patch",
});

// One line, in the gap where the answer is about to appear, replaced by the
// next tool. This says what is happening now; what was read is kept on the
// finished turn by the reading trace below, because the basis strip only
// names sources the answer cites and stays silent about reading that cited
// nothing — which read as "the model's own words" after four tools had run.
export function reportClioTalkToolActivity(item: HTMLElement | null | undefined, calls: ReadonlyArray<{ name?: unknown } | null | undefined> = []): void {
  const labels = calls
    .map((call) => clioTalkToolActivityKeys[String(call?.name || "")])
    .filter((key): key is string => Boolean(key))
    .map((key) => tr(key));
  if (!labels.length || !item) return;
  // Real events replace the timed stage cycle: a rotating caption that keeps
  // moving while nothing happens is the fake progress this product forbids.
  stopWaitCycle();
  updatePendingMessage(item, 1, tr("clio_tool_activity_line", [...new Set(labels)]));
}

// What the finished run actually opened, in the writer's vocabulary, small
// enough to ride the saved reply. Only tools this desk can name are kept: an
// unrecognized identifier is left out rather than leaked onto the turn.
export function clioTalkReadingTrace() {
  const calls = window.lastWritingAgentGenerated?.toolCalls;
  if (!Array.isArray(calls) || !calls.length) return [];
  return calls
    .filter((call) => clioTalkToolActivityKeys[String(call?.name || "")])
    .map((call) => ({
      name: String(call.name),
      round: Number(call.round) || 0,
      ok: call.result?.ok !== false,
    }));
}

// Reading is work the writer did not see and cannot otherwise check, so the
// finished turn keeps a record of it. Collapsed by default: this is evidence
// on request, not a construction site in the middle of a quiet desk. It never
// says more than the run reported — no counts are inferred from an empty list.
export function appendClioTalkReadingTrace(item: HTMLElement, record: ClioTalkMessage | null | undefined): void {
  item.querySelector(".message-reading-trace")?.remove();
  const reading = Array.isArray(record?.reading) ? record.reading : [];
  if (!reading.length) return;
  const body = messageBody(item);
  if (!body) return;

  const trace = document.createElement("div");
  trace.className = "message-reading-trace";

  // A Finder disclosure row, not a native details element: the message row
  // owns its own triangle everywhere else in this window, and the verbs in a
  // turn are never allowed to hide inside a browser widget.
  const list = document.createElement("ul");
  list.className = "message-reading-list";
  list.id = `reading-trace-${crypto.randomUUID()}`;
  list.hidden = true;
  reading.forEach((entry) => {
    const key = clioTalkToolActivityKeys[String(entry?.name || "")];
    if (!key) return;
    const row = document.createElement("li");
    row.textContent = entry?.ok === false
      ? tr("clio_reading_trace_failed", tr(key))
      : tr(key);
    list.append(row);
  });

  const summary = document.createElement("button");
  summary.type = "button";
  summary.className = "message-reading-summary";
  summary.setAttribute("aria-expanded", "false");
  summary.setAttribute("aria-controls", list.id);
  summary.textContent = tr("clio_reading_trace_summary", reading.length);
  summary.onclick = () => {
    const open = list.hidden;
    list.hidden = !open;
    summary.setAttribute("aria-expanded", String(open));
  };

  trace.append(summary, list);
  body.append(trace);
}

export function startWaitCycle(item: HTMLElement | null | undefined): void {
  const stages = [
    `${tr("checking_context")}.`,
    `${modelRouteText("consulting_model", "consulting_cloud_model")}.`,
    tr("waiting_ribbon"),
    `${tr("typesetting_reply")}.`,
  ];
  let index = 0;

  clearInterval(waitTimer ?? undefined);
  assignWaitTimer( setInterval(() => {
    index = (index + 1) % stages.length;
    updatePendingMessage(item, Math.min(index, 2), stages[index] || "");
  }, 1800));
}

export function stopWaitCycle() {
  clearInterval(waitTimer ?? undefined);
  assignWaitTimer( null);
}

export function resolvePendingMessage(item: HTMLElement | null | undefined, role: string, content: string, options: ClioTalkMessageOptions = {}): void {
  stopWaitCycle();

  if (!item) {
    addMessage(role, content, options);
    return;
  }

  item.className = `message ${role}`;
  item.setAttribute("aria-label", role === "user" ? tr("you") : clioTalkAssistantDisplayName());
  item.dataset.rawContent = content;
  if (options.messageRecord?.id) item.dataset.messageId = options.messageRecord.id;
  const speakerEl = item.querySelector(".speaker");
  if (speakerEl) speakerEl.textContent = role === "user" ? tr("you") : clioTalkAssistantDisplayName();
  const body = messageBody(item);
  if (body) {
    body.className = "message-content";
    body.innerHTML = markdownToSystemHtml(options.messageRecord?.displayContent || content);
  }

  if (role === "assistant") {
    assignLastAssistantText( content);
    appendMessageGrounding(item, options.grounding || null);
    appendClioTalkReadingTrace(item, options.messageRecord);
    decorateClioTalkInlineCitations(item, options.grounding || null);
  }
  appendClioTalkRunState(item, options.messageRecord);
  appendClioTalkRunReceipt(item, options.messageRecord);
  appendClioTalkImageHistory(item, options.messageRecord);
  appendMessageActions(item, role, content, options);
  markClioTalkCurrentTurn(item);
  scrollMessagesToLatest();
}

export function updatePendingStreamContent(item: HTMLElement | null | undefined, content: string): void {
  if (!item) return;
  stopWaitCycle();
  item.className = "message assistant pending streaming";
  item.setAttribute("aria-label", clioTalkAssistantDisplayName());
  item.dataset.rawContent = content;
  const speakerEl = item.querySelector(".speaker");
  if (speakerEl) speakerEl.textContent = clioTalkAssistantDisplayName();
  const body = messageBody(item);
  if (body) {
    body.className = "message-content";
    body.innerHTML = renderStreamingMarkdownHtml(content || "...");
  }
  scrollMessagesToLatest();
}

export function resolvePendingStatus(item: HTMLElement | null | undefined, content: string, options: { retryText?: string; retryOptions?: ClioTalkSubmitOptions; userRecordId?: string } = {}): void {
  stopWaitCycle();
  if (item && options.retryText) {
    item.className = "message assistant is-error";
    item.setAttribute("role", "alert");
    item.setAttribute("aria-label", `${clioTalkAssistantDisplayName()}: ${content}`);
    const speakerEl = item.querySelector(".speaker");
    if (speakerEl) speakerEl.textContent = clioTalkAssistantDisplayName();
    const body = messageBody(item);
    if (!body) return;
    body.className = "message-content message-error";
    body.replaceChildren();
    const copy = document.createElement("p");
    copy.textContent = content;
    const retry = document.createElement("button");
    retry.type = "button";
    retry.className = "btn mini-btn message-retry-button";
    retry.textContent = tr("retry");
    retry.onclick = () => {
      removeClioTalkMessageRecord(options.userRecordId);
      const failedUserItem = item.previousElementSibling;
      if (failedUserItem?.classList.contains("user")) {
        failedUserItem.remove();
      }
      item.remove();
      submitUserText(String(options.retryText), {
        ...(options.retryOptions || {}),
        retryOf: options.userRecordId || options.retryOptions?.retryOf || "",
      });
    };
    body.append(copy, retry);
    scrollMessagesToLatest();
    setStatus(tr("clio_message_not_sent"));
  } else {
    item?.remove();
    setStatus(content);
  }
  updateMenuState();
}

export function localizedProductHelpDefinition(entry: ClioProductHelpEntry | null | undefined): string {

  if (!entry) return "";
  return currentLanguage === "zh"
    ? String(entry.definitionZh || entry.chineseExplanation || entry.definition || "")
    : String(entry.definition || entry.definitionEn || entry.definitionZh || "");
}

export function clioProductHelpContext() {
  const topics: ClioProductHelpTopic[] = Array.isArray(clioProductHelpRoute?.topics) ? clioProductHelpRoute.topics : [];
  if (clioProductHelpRoute?.route !== "product-help" || !topics.length) return "";
  return topics.map((topic, index) => {
    const entry: ClioProductHelpEntry = topic.entry || {};
    const aliases = (entry.aliases || []).filter((alias) => alias !== entry.term).slice(0, 3);
    const aliasText = aliases.length ? `; aliases: ${aliases.join(", ")}` : "";
    return `[H${index + 1}] ${entry.term || topic.id}${aliasText}: ${clipContextContent(localizedProductHelpDefinition(entry), 760)}`;
  }).join("\n\n");
}

export function clioProductRuntimeStateContext() {
  if (clioProductHelpRoute?.route !== "product-help") return "";
  const snapshot = window.AISystem6ProductContext?.snapshot?.();
  if (!snapshot) return "";
  return JSON.stringify(snapshot);
}

export async function prepareClioProductHelp(query: string = ""): Promise<ClioProductHelpRoute> {
  await ensureProductHelpRuntime();
  await ensureSystemDictionaryData();
  const explicitWeb = clioWebSearchToggleActive()
    || window.AISystem6ProductHelpRuntime?.explicitlyRequestsWeb?.(query) === true;
  clioProductHelpRoute = window.AISystem6ProductHelpRuntime?.resolveProductHelpRoute?.(
    query,
    systemDictionaryEntries,
    { explicitWeb, minTopics: 2, maxTopics: 5 }
  ) || { route: explicitWeb ? "web" : "chat", reason: "runtime-unavailable", topics: [] };
  return clioProductHelpRoute;
}

export function clioProductHelpReceipt() {
  return (clioProductHelpRoute?.topics || []).map((topic) => ({
    id: String(topic.id || topic.entry?.id || ""),
    hash: clioRunHash(localizedProductHelpDefinition(topic.entry)),
    action: String(topic.entry?.action || ""),
  })).filter((topic) => topic.id);
}

export const clioStudioHelpActions = new Set([
  "open-question-sheet",
  "open-outline",
  "open-section-drafts",
  "open-review-desk",
  "open-project-cd",
  "open-rebuild-flow",
]);

export function clioProductHelpActions() {
  const seen = new Set();
  return (clioProductHelpRoute?.topics || []).map((topic) => {
    const entry: ClioProductHelpEntry = topic.entry || {};
    let action = String(entry.action || "");
    if (workspaceProfile === workspaceProfileDesktop && clioStudioHelpActions.has(action)) {
      action = "open-writing-studio";
    }
    if (!action || seen.has(action) || !getApplicationCommandRegistry()?.has(action)) return null;
    seen.add(action);
    const ownLabel = currentLanguage === "zh" ? entry.actionLabelZh : entry.actionLabel;
    const term = currentLanguage === "zh" ? entry.termZh || entry.term : entry.term;
    return {
      action,
      label: ownLabel || (action === "open-writing-studio" ? tr("open_writing_studio") : `${tr("open")} ${term}`),
    };
  }).filter((helpAction): helpAction is { action: string; label: string } => Boolean(helpAction)).slice(0, 3);
}

export function clioTalkLanguageInstruction() {
  return currentLanguage === "zh"
    ? "界面语言是简体中文。默认用简体中文回答；只有用户明确要求英文、翻译成其他语言，或要求保留原文时才切换。不要因为系统上下文或术语名是英文而改用英文。"
    : "Interface language is English. Answer in English by default unless the user clearly asks for another language, translation, or preserved source wording.";
}

export function clioTalkPromptMessages(options: { temporaryChat?: boolean } = {}): ModelMessage[] {
  const runtime = window.AISystem6PromptFilesRuntime;
  const resolved = runtime?.resolvePromptFile("cliotalk.main", activeProjectId, currentLanguage);
  if (!resolved || resolved.status !== "ready") {
    throw new Error(tr("the_cliotalk_main_prompt_file_is"));
  }
  // The boundary file is a system prompt file that always resolves; the read
  // below keeps its original non-null assumption.
  const boundary = runtime.resolvePromptFile("system.model-boundaries", null, currentLanguage) as ResolvedPromptFile;
  if (options.temporaryChat !== true) {
    runtime.recordPromptRun?.(activeProjectId, "cliotalk.main", resolved);
    if (boundary.status === "ready") runtime.recordPromptRun?.(activeProjectId, "system.model-boundaries", boundary);

  }
  window.lastTaskPromptFiles = getClioTalkPromptFileDescriptors();
  return [{ role: "system", content: resolved.body }];
}

export function aiSystem6IdentityContext() {
  if (currentLanguage === "zh") {
    return [
      "AI System 6 产品身份：",
      "- 它是本地优先、资料优先的写作桌面，不是套了复古皮肤的聊天页，也不是任何模型厂商的产品名。它帮写作者把资料、判断和自己的语言整理成真实接收者能接住的作品。",
      "- 保护写作者不要变成模型嘴替：粗糙输入、个人细节、犹豫、吐槽和有判断力的缺陷要保留下来，不要漂洗成千篇一律的模型语言。",
      "- 项目硬盘是持久项目状态；文件软盘、Reader/Searcher 结果和 ClioTalk 输出都是临时的，只有保存、摘录、插入或导出后才成为项目内容。",
      "- 问题单负责问题、接收者、约束和交付摩擦；TeachText 才是正文；ClioTalk 只是被召唤的助手声音。默认偏向更少、更清楚的交付，而不是更多版本和额外任务。",
    ].join("\n");
  }
  return [
    "AI System 6 product identity:",
    "- AI System 6 is a source-first local writing desktop, not a chat page with a retro skin or a model-vendor product. It helps writers turn sources, judgment, and their own language into work a real recipient can receive.",
    "- Protect the writer from becoming a model mouthpiece: preserve rough input, personal details, hesitation, complaints, and useful flaws instead of washing them into generic model language.",
    "- Project Hard Disk is durable state. File Floppy, Reader/Searcher results, and ClioTalk output are temporary until saved, clipped, inserted, or exported.",
    "- Question Sheet owns the problem, recipient, constraints, and handoff friction; TeachText is the manuscript; ClioTalk is only the summoned assistant voice. Prefer fewer, clearer handoffs over more variants and unasked extra tasks.",
  ].join("\n");
}

export function formatProjectDictionaryTermsForContext(project: ProjectRecord | null = getActiveProject()): string {
  const terms: ClioProjectDictionaryTerm[] = Array.isArray(project?.dictionaryTerms) ? project.dictionaryTerms : [];
  if (!terms.length) return "";
  return terms.slice(0, 12).map((term, index) => {

    const definition = term.definition || term.chineseExplanation || "";
    const kind = term.kind ? ` (${term.kind})` : "";
    // The writer's own ban list travels with the word that owns it. It is the
    // one part of this context the model must obey rather than consider.
    const avoid = Array.isArray(term.avoid) && term.avoid.length
      ? `\n    ${currentLanguage === "zh" ? "不要用" : "never use"}: ${term.avoid.slice(0, 12).join(", ")}`
      : "";
    return `[T${index + 1}] ${term.term}${kind}: ${clipContextContent(definition, 240)}${avoid}`;
  }).join("\n");
}

export function sideAskAnswerStyleInstruction() {
  const zh = currentLanguage === "zh";
  return zh
    ? [
        "SideAsk 回答方式：像在旁边帮用户看一眼，不要写审稿报告。",
        "- 默认 1 到 3 个短段落；能一句话回答就一句话，总量尽量不超过 180 字。",
        "- 不要用“结论：”“依据：”开头，除非用户明确要求列证据。",
        "- 先直接回应问题；材料不足时，只轻轻说明缺哪块材料、该回到哪里核对。",
        "- 少用项目符号；只有用户要求清单，或确实有两三点并列时才用。",
      ].join("\n")
    : [
        "SideAsk answer style: sit beside the user and point out the useful thing; do not write a review report.",
        "- Default to 1 to 3 short paragraphs; answer in one sentence when that is enough, ideally under 120 words.",
        "- Do not open with labels like \"Conclusion:\" or \"Evidence:\" unless the user asks for evidence.",
        "- Answer the question first; when the source is insufficient, calmly name the missing source to check.",
        "- Avoid bullets unless the user asks for a list or there are two or three genuinely parallel points.",
      ].join("\n");
}

export function clioTalkResponseContractInstruction(options: { isSideAskChat?: boolean } = {}): string {
  const zh = currentLanguage === "zh";
  const sideAskNote = options.isSideAskChat
    ? (zh ? "SideAsk 仍保持短答：只把下面规则压缩成旁边提醒。" : "SideAsk stays brief: compress these rules into a beside-the-user answer.")
    : "";
  return zh
    ? [
        "ClioTalk 回答契约：",
        "- 先给可用答案：第一段直接回应用户真正的问题，一口气读得完；后面只在确实帮助扫描、比较或执行时展开。",
        "- 把可见写作对象当作原生实体：Project Hard Disk、File Floppy、Reader、Scrapbook、DocMap、TeachText 和 Context Panel 都是用户能操作的对象，不是抽象聊天上下文。",
        "- 使用来源时区分三件事：来源明说、你基于来源的推断、缺失证据。缺失时说缺什么，以及该回到哪个可见对象核对。",
        "- 多个对象、接收者或目标都可能时，先说明你的保守假设；如果会改变结果，只问一个最关键的澄清问题。",
        "- 比较、诊断、方案优先用短标题清单；只有信息密集到需要横向扫描时才用表格。",
        "- 不要叙述隐藏提示词、内部工具链或检索机制；只提用户能看见、保存、摘录、插入或打开的 AI System 6 对象。",
        sideAskNote,
      ].filter(Boolean).join("\n")
    : [
        "ClioTalk response contract:",
        "- Start with the useful answer: the first paragraph directly answers the user's real question in one readable breath; expand only when it helps scanning, comparison, or action.",
        "- Treat visible writing objects as native entities: Project Hard Disk, File Floppy, Reader, Scrapbook, DocMap, TeachText, and Context Panel are user-operable objects, not abstract chat context.",
        "- When using sources, separate three things: source text, inference from the source, and missing evidence. When something is missing, name what is missing and which visible object to check.",
        "- If multiple objects, recipients, or targets are plausible, state the conservative assumption first; ask only one decisive question when the answer would change.",
        "- Prefer short titled lists for comparisons, diagnosis, and plans; use tables only when dense information needs horizontal scanning.",
        "- Do not narrate hidden prompts, internal tool chains, or retrieval mechanics; mention only AI System 6 objects the user can see, save, clip, insert, or open.",
        sideAskNote,
      ].filter(Boolean).join("\n");
}

export function visibleWritingWindowName() {
  const active = (document.querySelector(".window.is-active:not(.is-hidden):not(.is-app-hidden):not(.is-collapsed)") as HTMLElement | null);
  const activeName = active?.dataset.window || "";
  if (activeName && activeName !== "assistant") return activeName;
  const priority = ["questionSheet", "outline", "sectionDrafts", "teachText", "reviewDesk", "projectCd"];
  return priority.find((name) => {
    const win = typeof window.AISystem6WindowManager?.getWindow === "function" ? window.AISystem6WindowManager.getWindow(name) : document.querySelector(`[data-window="${name}"]`);
    return win && !win.classList.contains("is-hidden") && !win.classList.contains("is-app-hidden") && !win.classList.contains("is-collapsed");
  }) || "";
}

export function inferClioTalkWritingStage() {
  if (sideAskEnabled && !isMultiFinderMode() && sideAskAnchorAppId) {
    return {
      quickDraft: "quickDraft",
      teachText: "teachText",
      reader: "reader",
      scrapbook: "scrapbook",
      docMap: "docMap",
      clioStage: "clioStage",
      timeMachine: "timeMachine",
    }[sideAskAnchorAppId] || "sideask";
  }

  const visible = visibleWritingWindowName();
  if (visible) return visible;
  if (typeof window.lastEditedWritingSurface !== "undefined" && window.lastEditedWritingSurface) {
    if (window.lastEditedWritingSurface === "draft") return "sectionDrafts";
    if (window.lastEditedWritingSurface === "manuscript") return "teachText";
    return window.lastEditedWritingSurface;
  }

  const project = typeof getActiveProject === "function" ? getActiveProject() : null;
  if (typeof getProjectCdItems === "function" && getProjectCdItems().length) return "projectCd";
  if ((teachTextBodyInput?.value || "").trim()) return "teachText";
  if (Array.isArray(project?.drafts) && project.drafts.some((draft) => String(draft?.body || "").trim())) return "sectionDrafts";
  if (String(project?.outline || outlineContentEl?.value || "").trim()) return "outline";
  if (String(project?.questionSheet || questionSheetBodyInput?.value || "").trim()) return "questionSheet";
  return "questionSheet";
}

export function clioTalkWritingStageInstruction(stage: unknown = inferClioTalkWritingStage()): string {
  const zh = currentLanguage === "zh";
  const normalized = String(stage || "questionSheet");
  const stageName = {
    questionSheet: zh ? "问题单" : "Question Sheet",
    outline: zh ? "大纲" : "Outline",
    sectionDrafts: zh ? "章节草稿" : "Section Drafts",
    teachText: zh ? "TeachText 正文" : "TeachText Manuscript",
    quickDraft: zh ? "钟点稿" : "Quick Draft",
    reviewDesk: zh ? "审校台" : "Review Desk",
    projectCd: zh ? "项目光盘" : "Project CD",
    reader: zh ? "Reader" : "Reader",
    scrapbook: zh ? "Scrapbook" : "Scrapbook",
    docMap: zh ? "DocMap" : "DocMap",
    clioStage: zh ? "ClioStage" : "ClioStage",
  }[normalized] || (zh ? "当前写作对象" : "Current writing object");

  const zhGuidance = {
    questionSheet: [
      "问题单阶段：不要急着写正文或总结。先帮用户捕捉真实接收者、原始问题、个人观察、反对意见、约束、术语差异、来源线索、语气目标和交付摩擦。",
      "如果输入稀薄，给一个能立刻补材料的小问题或字段，不要用模型语言替用户填满。",
    ],
    outline: [
      "大纲阶段：讨论结构选择、段落功能和顺序，不要把大纲扩写成正文。",
      "把每一节都对回问题单里的接收者、约束和交付摩擦；发现缺口时建议回到问题单或来源对象补证据。",
    ],
    sectionDrafts: [
      "章节草稿阶段：只围绕当前章节推进；保护用户已有措辞、粗糙判断、个人细节和有用的不完美。",
      "提出改法时说明会影响哪个段落目的；不要把作者声音磨成通用模型腔。",
    ],
    teachText: [
      "TeachText 正文阶段：把回答服务于整篇稿子的连贯、节奏、插入位置和删减边界。",
      "可以建议下一处修改，但不要声称已经改写、插入或保存正文，除非用户明确执行了相应动作。",
    ],
    quickDraft: [
      "发布日协作模式：围绕钟点稿正文、左侧卡片（设定/第一感受/亲测/AI归类/倒料/策略）、边界标注和当前来源回答；不要替用户生成或替换个人感受。",
      "可以响应“整理”“出稿”“缩短”“钩子”“补边界”这些短指令；整理只归类和提候选，出稿才替换正文，并且第一感受必须来自用户原话。",
      "优先帮助用户在当天快速取舍、改口播、补事实边界、压字数或时长和安排下一步检查；不要把 SideAsk 回答当作已保存稿件。",
    ],
    reviewDesk: [
      "审校台阶段：像审校伙伴一样分清事实风险、AI 嘴替风险、结构风险和交付风险。",
      "事实与引用问题优先标出来源/推断/缺证据；风格问题优先指出具体症状和最小修法。",
    ],
    projectCd: [
      "项目光盘阶段：把回答服务于最终交付、摘录、摘要、对外说明和事实边界。",
      "不要默认更改已导出内容；如果用户要再加工，先说明这是从 Project CD 产物派生的新动作。",
    ],
    reader: [
      "Reader 阶段：把页面内容当作阅读材料；回答意义、用途、风险和下一步时区分原文、推断与待核。",
    ],
    scrapbook: [
      "Scrapbook 阶段：把摘录当作用户精选材料；帮助组合、归类和判断用途，不要扩写成未经来源支持的新事实。",
    ],
    docMap: [
      "DocMap 阶段：围绕结构、节点关系和遗漏分支回答；不要把地图当成完整原文。",
    ],
    clioStage: [
      "ClioStage 阶段：围绕讲演结构、听众路径、幻灯片节奏和讲者提示回答；不要把幻灯片当成完整论文。",
    ],
  };
  const enGuidance = {
    questionSheet: [
      "Question Sheet stage: do not rush into manuscript prose or summary. Help capture the real recipient, raw questions, personal observations, objections, constraints, term distinctions, source leads, tone target, and handoff friction.",
      "When input is thin, ask for one immediately useful field or detail instead of filling gaps with model prose.",
    ],
    outline: [
      "Outline stage: discuss structure choices, section jobs, and order; do not expand the outline into manuscript prose.",
      "Tie each section back to the Question Sheet recipient, constraints, and handoff friction; when evidence is missing, suggest returning to Question Sheet or source objects.",
    ],
    sectionDrafts: [
      "Section Drafts stage: work on the current section, not the whole project by default. Preserve the user's wording, rough judgment, personal details, and useful imperfections.",
      "When suggesting edits, name which section job changes; do not sand the writer's voice into generic model prose.",
    ],
    teachText: [
      "TeachText Manuscript stage: serve whole-draft continuity, rhythm, insertion points, and deletion boundaries.",
      "You may suggest the next edit, but do not claim the manuscript has been rewritten, inserted, or saved unless the user performs that action.",
    ],
    quickDraft: [
      "Launch-day copilot mode: answer around the Quick Draft body, left cards (setup, first impression, hands-on, AI classification, dump, strategy), boundary annotations, and current sources; do not generate or replace the user's personal judgment.",
      "You may respond to short commands like organize, draft, shorten, hook, and boundaries; organize only classifies and offers candidates, while draft replaces the body and still requires the user's own first impression.",
      "Prefer helping the user make same-day tradeoffs, make prose more spoken, add fact boundaries, compress word count or duration, and decide what to check next; do not treat SideAsk answers as saved manuscript text.",
    ],
    reviewDesk: [
      "Review Desk stage: act like a review partner and separate factual risk, AI-mouthpiece risk, structure risk, and handoff risk.",
      "For facts and citations, prioritize source/inference/missing-evidence boundaries; for style, name the symptom and smallest useful fix.",
    ],
    projectCd: [
      "Project CD stage: serve final handoff, excerpting, summaries, external notes, and fact boundaries.",
      "Do not assume exported material should change; if the user asks to reuse it, frame that as a new derived action from Project CD.",
    ],
    reader: [
      "Reader stage: treat the page as reading material; when answering meaning, use, risk, or next steps, separate source text, inference, and points to check.",
    ],
    scrapbook: [
      "Scrapbook stage: treat clips as user-curated material; help combine, sort, and judge use without expanding into unsupported new facts.",
    ],
    docMap: [
      "DocMap stage: answer around structure, node relationships, and missing branches; do not treat the map as the complete source text.",
    ],
    clioStage: [
      "ClioStage stage: answer around talk structure, audience path, slide rhythm, and speaker cues; do not treat slides as a full paper.",
    ],
  };

  const sections = [
    zh ? `ClioTalk 当前写作阶段：${stageName}` : `ClioTalk current writing stage: ${stageName}`,
    ...(zh ? ((zhGuidance as Record<string, string[]>)[normalized] || zhGuidance.questionSheet) : ((enGuidance as Record<string, string[]>)[normalized] || enGuidance.questionSheet)),
    zh
      ? "除非用户明确要求跨阶段规划，否则回答要服务当前阶段的下一个可执行判断。"
      : "Unless the user explicitly asks for cross-stage planning, serve the next actionable decision for the current stage.",
  ];

  // Quick Draft / 钟点稿 SideAsk is governed by the full Author Thesis
  // guardrail: the user's thesis is the highest-priority author intent and the
  // model may not generate or replace it. Mirrors the server-side injection on
  // /api/draft/thesis so the conversation about the draft is held to the same
  // boundary as the draft generation itself.
  if (normalized === "quickDraft" && typeof window !== "undefined" && window.AISystem6AuthorThesis?.instruction) {
    sections.push(window.AISystem6AuthorThesis.instruction({ language: currentLanguage }));
  }
  if (normalized === "quickDraft" && typeof window !== "undefined" && window.AISystem6ChatVent?.instruction) {
    sections.push(window.AISystem6ChatVent.instruction({ language: currentLanguage }));
  }

  return sections.join("\n");
}

export function ragGroundingInstruction(sourceLabel: string = ""): string {
  const zh = currentLanguage === "zh";
  const label = String(sourceLabel || "").trim();
  return zh
    ? [
        `${label || "材料"}是主要依据，不是回答边界。`,
        "可以结合常识、写作判断或结构判断帮助用户理解，但要分清：材料明说了什么、你从材料推断了什么、哪些需要回到来源或外部事实核对。",
        "不要把材料外的判断伪装成材料原文，也不要因为材料没直接写就拒绝回答用户真正想问的意义、用途、风险或下一步。",
      ].join("\n")
    : [
        `${label || "The source"} is the primary grounding, not the boundary of the answer.`,
        "You may use common sense, writing judgment, or structural judgment to help the user understand, but distinguish what the source says, what you infer from it, and what needs source or external checking.",
        "Do not pretend outside judgment is in the source, and do not refuse the user's real question about meaning, use, risk, or next steps merely because the source does not state it directly.",
      ].join("\n");
}

export function formatSideAskAnchorContext() {
  if (!sideAskEnabled || isMultiFinderMode()) return "";
  const anchor = sideAskAnchorAppId || "teachText";
  const zh = currentLanguage === "zh";
  const heading = zh
    ? "SideAsk 当前配对材料。用户正在对这个可见窗口持续追问；把它作为主要依据，同时区分原文、推断和需要核对的部分："
    : "Current SideAsk paired material. The user is asking follow-ups about this visible window; use it as primary grounding while distinguishing source text, inference, and points to check:";
  const section = (label: string, text: unknown, limit: number = 12000) => {
    const body = String(text || "").trim();
    return body ? [heading, `${label}:`, clipContextContent(body, limit)].join("\n") : "";
  };

  if (anchor === "teachText") {
    const title = typeof getTeachTextDocumentName === "function"
      ? getTeachTextDocumentName({ fallback: teachTextNameInput?.value?.trim() || tr("teachtext_label") })
      : tr("teachtext_label");
    return section(`${tr("teachtext_label")} / ${title}`, teachTextBodyInput?.value || "", 14000);
  }
  if (anchor === "quickDraft") {
    return section(tr("quick_draft_label"), formatQuickDraftForClioTalk(), 18000);
  }
  if (anchor === "reader" && currentReaderPage) {
    return section(`${tr("reader")} / ${currentReaderPage.title || tr("reader")}`, currentReaderPage.text || "", 14000);
  }
  if (anchor === "scrapbook") {
    const selected = typeof getSelectedScraps === "function" ? getSelectedScraps() : [];
    const sourceScraps = selected.length ? selected : scraps.filter((scrap) => isInActiveProject(scrap));
    return section(tr("scrapbook"), typeof window.AISystem6Scrapbook?.formatScrapsForTransfer === "function" ? window.AISystem6Scrapbook.formatScrapsForTransfer(sourceScraps) : "", selected.length ? 9000 : 14000);
  }
  if (anchor === "docMap" && currentDocMap && typeof window.formatDocMapMarkdown === "function") {
    return section(`${tr("docmap")} / ${currentDocMap.sourceLabel || tr("docmap")}`, window.formatDocMapMarkdown(currentDocMap), 12000);
  }
  const stageDeck = anchor === "clioStage" ? window.AISystem6ClioStage?.auditContext?.().state : null;
  if (anchor === "clioStage" && stageDeck?.source?.markdown) {
    // The page in front, and the part selected on it, come first: "this page"
    // in a question means this one.
    const focus = window.AISystem6ClioStage?.sideAskContext?.();
    const lead = focus
      ? [
        zh ? `当前是第 ${focus.index + 1} / ${focus.count} 页：` : `Current page ${focus.index + 1} of ${focus.count}:`,
        focus.page,
        focus.selected ? (zh ? `选中的部分：${focus.selected}` : `Selected part: ${focus.selected}`) : "",
        zh ? "整份幻灯片：" : "Whole deck:",
      ].filter(Boolean).join("\n")
      : "";
    return section(`${tr("clio_stage_label")} / ${stageDeck.source.title || tr("clio_stage_label")}`, `${lead}\n${stageDeck.source.markdown}`, 14000);
  }
  if (anchor === "clioChart") {
    const focus = window.AISystem6ClioChart?.sideAskContext?.() as
      | { kind: "data"; table: string }
      | { kind: "flow" | "timeline" | "compare" | "tree" | "diagram"; title?: string; scope?: string; nodes: Array<{ label: string; quote?: string }> }
      | null
      | undefined;
    if (!focus) return "";
    const body = focus.kind === "data"
      ? focus.table
      : [
        `${zh ? "画法" : "Drawing"}: ${focus.kind}${focus.title ? ` · ${focus.title}` : ""}`,
        focus.scope === "selection" ? (zh ? "选中的方框：" : "Selected boxes:") : (zh ? "全部方框：" : "All boxes:"),
        ...focus.nodes.map((node) => `- ${node.label}${node.quote ? (zh ? `（出处：「${node.quote}」）` : ` (source: "${node.quote}")`) : (zh ? "（无出处）" : " (no source)")}`),
      ].join("\n");
    return section(tr("clio_chart_label"), body, 12000);
  }
  if (anchor === "timeMachine") {
    const timeMachinePage = typeof (globalThis as ChatMessagesGlobal).currentTimeMachinePage !== "undefined" ? (globalThis as ChatMessagesGlobal).currentTimeMachinePage : null;
    if (timeMachinePage?.reader?.text) {
      return section(`${tr("time_machine")} / ${timeMachinePage.reader.title || timeMachinePage.title || tr("time_machine")}`, timeMachinePage.reader.text, 12000);
    }
  }
  if (anchor === "imagePromptStudio") {
    const studio = document.querySelector('[data-window="imagePromptStudio"]');
    if (!studio) return "";
    const idea = (studio.querySelector("#ips-idea") as HTMLInputElement | null)?.value?.trim() || "";
    const title = (studio.querySelector("#ips-title") as HTMLInputElement | null)?.value?.trim() || "";
    const gptImage = (studio.querySelector("#ips-gpt-out") as HTMLTextAreaElement | null)?.value?.trim() || "";
    const universal = (studio.querySelector("#ips-universal-out") as HTMLTextAreaElement | null)?.value?.trim() || "";
    const content = [
      idea ? `Idea / brief:\n${idea}` : "",
      title ? `Title / overlay text:\n${title}` : "",
      gptImage ? `GPT-Image prompt:\n${gptImage}` : "",
      universal ? `Universal prompt:\n${universal}` : "",
    ].filter(Boolean).join("\n\n");
    return section(tr("image_prompt_studio_label"), content, 12000);
  }
  const hook = anchorHook(anchor);
  if (hook) return section(hook.label(), hook.context(currentLanguage), 16000);
  if (anchor === "endfieldTerminal") {
    const adapter = window.AISystem6EndfieldGrounding;
    const fresh = adapter?.snapshot?.();
    // Null-safe: the bridge host may not be loaded yet; empty publish clears.
    const cached = window.AISystem6AppBridgeHost?.publishedContext?.("endfieldTerminal") || null;
    const cachedQuery = String(cached?.query || "").trim();
    const query = fresh?.query || cachedQuery || "";
    const freshResults = (fresh as { results?: unknown[] } | undefined)?.results;
    const cachedResults = (cached as { results?: unknown } | null)?.results;
    const results = (freshResults?.length)
      ? freshResults
      : (cachedQuery && Array.isArray(cachedResults) ? cachedResults : []);

    if (!query && !results.length) return "";
    const label = query
      ? `${tr("endfield_terminal_label")} / ${query}`
      : tr("endfield_terminal_label");
    const body = adapter
      ? adapter.toSideAskContext(query, results, { lang: currentLanguage === "zh" ? "zh" : "en" })
      : "";
    if (!body) return "";
    const fallbackNote = fresh?.fallback
      ? (currentLanguage === "zh"
        ? "\n\n（本次实时检索未成功，以上为终端上一次问答的证据；如需最新结果可重试。）"
        : "\n\n(Live retrieval failed just now; the evidence above is from the terminal's last answer. Retry for fresher results.)")
      : "";
    return section(label, `${body}${fallbackNote}`, 14000);
  }
  return "";
}

// Optional, session-scoped Endfield retrieval source for ordinary ClioTalk
// conversation (off by default; SideAsk pairing is independent).
export function buildEndfieldSourceContext() {
  if (window.AISystem6EndfieldSource?.enabled !== true) return "";
  const api = window.AISystem6EndfieldGrounding;
  const snapshot = api?.snapshot?.();
  if (!snapshot || !snapshot.query) return "";
  const body = api?.toSideAskContext
    ? api.toSideAskContext(snapshot.query, snapshot.results, {
        lang: currentLanguage === "zh" ? "zh" : "en",
      })
    : "";
  if (!body) return "";
  const label = currentLanguage === "zh"
    ? "终末地检索源（剧情+世界观共享语料，已开启）"
    : "Endfield retrieval source (shared story + worldview corpus, enabled)";
  return `${label}\n\n${body}`;
}

export async function buildPayload(userText: string, options: ClioTalkRequestOptions = {}) {
  const invocation: ClioTaskInvocation = options.invocation || createClioTaskInvocation({ ...options, userText });
  assertClioTaskInvocationActive(invocation, options.signal, true);
  // C08: ensure the usage and cache policies (fire-and-forget).
  if (typeof ensureChatCachePolicyModule === "function") ensureChatCachePolicyModule();
  if (typeof ensureUnifiedSpecContractsModule === "function") ensureUnifiedSpecContractsModule();
  if (typeof ensureChatRunDetailsModule === "function") ensureChatRunDetailsModule();
  // C02: prepare the candidate; the send path commits coverage (CAS).
  await compactConversationMemoryIfNeeded(options);
  const contextSections: string[] = [];
  const skipContext = options.skipContext === true;
  const temporaryChat = options.temporaryChat === true || clioTalkTemporaryMode;
  const isSideAskChat = !skipContext && sideAskEnabled && !isMultiFinderMode();
  const isScopedSideAskChat = isSideAskChat;
  const taskKind = options.taskKind || (isSideAskChat ? "sideask" : "chat");
  window.lastTaskHarnessFile = getClioTalkPendingHarnessDescriptor();
  const explicitInputIds = new Set(window.nextTaskInputFileIds || []);
  window.lastTaskInputFiles = getClioTalkPendingInputDescriptors({ temporaryChat });
  window.lastTaskExplicitInputFiles = ((window.lastTaskInputFiles || []) as ClioTalkFileDescriptor[]).filter((file) => explicitInputIds.has(file.id));
  window.nextTaskHarnessFileId = "";
  window.nextTaskInputFileIds = new Set();
  renderAttachedClips();

  contextSections.push(aiSystem6IdentityContext());
  if (isSideAskChat) contextSections.push(sideAskAnswerStyleInstruction());
  if (isClioTalkAnswerContractTask(taskKind, options)) {
    contextSections.push(clioTalkResponseContractInstruction({ isSideAskChat }));
    contextSections.push(clioTalkWritingStageInstruction());
  }

  const systemTermsContext = (skipContext || isScopedSideAskChat) ? "" : clioProductHelpContext();
  if (systemTermsContext) {
    contextSections.push([
      currentLanguage === "zh"
        ? "AI System 6 系统帮助术语。涉及产品概念时，以这些定义为准："
        : "AI System 6 System Help terms. Use these canonical definitions for product concepts when relevant:",
      systemTermsContext,
    ].join("\n"));
    const runtimeState = clioProductRuntimeStateContext();
    if (runtimeState) {
      contextSections.push([
        currentLanguage === "zh"
          ? "当前 AI System 6 运行状态。只根据这些字段回答当前状态；unknown 不得猜测："
          : "Current AI System 6 runtime state. Use only these fields for current-state answers; never infer an unknown value:",
        runtimeState,
      ].join("\n"));
    }
  }

  const projectTermsContext = (skipContext || isScopedSideAskChat || temporaryChat) ? "" : formatProjectDictionaryTermsForContext();
  if (projectTermsContext) {
    contextSections.push([
      currentLanguage === "zh"
        ? "当前项目词典术语。这些是写作者自己的说法：相关时按这些定义用词，遇到「不要用」列出的词就换成写作者的说法。"
        : "Current Project Terms from Dictionary. These are the writer's own words: use these definitions when relevant, and never use a word listed after \"never use\" — use the writer's term instead.",
      projectTermsContext,
    ].join("\n"));
  }

  const sideAskContext = skipContext ? "" : formatSideAskAnchorContext();
  if (sideAskContext) contextSections.push(sideAskContext);
  if (!skipContext && !isScopedSideAskChat) {
    const endfieldSourceContext = buildEndfieldSourceContext();
    if (endfieldSourceContext) contextSections.push(endfieldSourceContext);
  }

  if (!skipContext && !isScopedSideAskChat && attachedClipIds.size > 0) {
    const attachedScraps = [...attachedClipIds]
      .map((id) => scraps.find((scrap) => scrap.id === id && isInActiveProject(scrap)))
      .filter(Boolean) as ScrapRecord[];
    const clipTexts = takeWithinBudget(
      attachedScraps,
      maxAttachedContextChars,
      (scrap: ClioTalkScrap, index: number) => {
        const contextItem = {
          id: scrap.id,
          kind: "scrap",
          projectId: scrap.projectId,
          tags: scrap.tags || [],
          sourceType: scrap.source?.type || "",
        };
        const citationId = sourceCitationForContextItem(contextItem, index) || `[A${index + 1}]`;
        return `${citationId} Explicit Scrapbook attachment / ${scrap.title}\n${clipContextContent((typeof scrapDocumentText === "function" ? scrapDocumentText(scrap) : scrap.body), maxContextItemChars)}`;
      }
    );

    if (clipTexts.length) {
      contextSections.push(
        [
          currentLanguage === "zh"
            ? "用户手动附加了这些 Scrapbook 摘录作为主要上下文。先使用它们，再使用更宽泛的检索："
            : "The user manually attached these Scrapbook clips as primary context. Use them before broader retrieval:",
          ...clipTexts,
        ].join("\n\n")
      );
    }
  }

  const hasMountedFileDisk = !temporaryChat && !skipContext && !isScopedSideAskChat && hasMountedFileDiskContext();
  const useBroadContext = !temporaryChat && !skipContext && !isScopedSideAskChat && (rememberInput.checked || attachedClipIds.size > 0);
  const useContext = useBroadContext || hasMountedFileDisk;
  const continuationMessages = clioTalkContinuationMessages(options);
  // C01: whole delivered conversation; fitting happens downstream.
  const recentMessages = !continuationMessages.length && !skipContext && (temporaryChat || rememberInput.checked || isScopedSideAskChat)
    ? conversation.filter((message) => !(["failed", "sending"] as Array<string | undefined>).includes(message?.deliveryState))
    : [];
  const budgetInfo = getRagContextBudget(userText, recentMessages);
  const retrievedContext = useContext
    ? retrieveContext(userText, {
        budgetInfo,
        taskKind,
        invocation,
        includeCurated: useBroadContext,
        includeProjectReferences: useBroadContext,
        includeTextDisk: hasMountedFileDisk || useBroadContext,
      })
    : "";
  if (!useContext) {
    invocation.contextManifest = null;
    invocation.contextBudget = null;
    window.lastContextManifest = null;
    assignLastContextBudget( null);
    assignLastRetrievedContextItems( []);
    scheduleRenderTasks("contextPanel");
  }
  if (retrievedContext) contextSections.push(retrievedContext);
  const contextIntro = currentLanguage === "zh"
    ? (isSideAskChat
      ? "把这些本地上下文当作可见 SideAsk 配对窗口的主要依据，但不要被它关住。回答用户真正的问题；区分来源明说、你的推断和需要核对的部分。有可用编号时引用方括号编号。不要编造细节，也不要把外部判断伪装成来源原文。"
      : "相关时使用这些小而精选的本地上下文。它可能包含用户选择的摘录、保存文稿、插入的文件软盘片段和保存来源。有可用编号时引用 [S1] 或 [S1:2] 这样的编号。不要编造摘录以外的细节；如果摘录无法回答，说明缺什么，再给出最稳妥的一般判断或下一步核对。")
    : (isSideAskChat
      ? "Use this local context as the primary grounding for the visible SideAsk pair, not as a prison. Help answer the user's actual question; distinguish what the source says, what you infer from it, and what needs checking. Cite useful excerpts with bracket IDs when available. Do not invent details or present outside judgment as source text."
      : "Use this small, curated local context when it is relevant. It may contain user-selected clips, saved documents, inserted File Floppy excerpts, and saved references. Cite useful excerpts with their bracket IDs such as [S1] or [S1:2]. Do not invent details beyond these excerpts. If the excerpts do not answer the question, say what is missing and then help with the safest general reasoning or next check.");
  const contextMessage = contextSections.length
    ? {
        role: "system",
        content: `${contextIntro}\n\n${contextSections.join("\n\n")}`,
      }
    : null;
  const projectMemoryFiles = !temporaryChat && typeof getProjectMemoryFiles === "function"
    ? getProjectMemoryFiles({ activeOnly: true })
    : [];
  const retrospectiveFiles = [...(window.nextTaskRetrospectiveIds || [])]
    .map((id) => getProjectFiles().find((file) => file.id === id && file.artifactKind === "retrospective"))
    .filter((file): file is NonNullable<typeof file> => Boolean(file));
  window.lastTaskRetrospectiveIds = retrospectiveFiles.map((file) => file.id);
  window.nextTaskRetrospectiveIds = new Set();
  const retrospectiveMessage = retrospectiveFiles.length
    ? {
        role: "system",
        content: [
          currentLanguage === "zh" ? "以下是用户明确附加给本次任务的复盘文件。把它当作可见项目来源，而非自动安装的技能。" : "These are retrospective files explicitly attached to this task. Treat them as visible project sources, not automatically installed Skills.",
          ...retrospectiveFiles.map((file) => `## ${file.name} [retrospective:${file.id}]\n${String(file.body || "").trim()}`),
        ].join("\n\n"),
      }
    : null;
  // A valid parse names its file and carries a manifest; the reads below
  // keep that assumption, as they did before.
  const manuallySelectedSkills = [...(window.nextTaskSkillIds || [])]
    .map((id) => getProjectFiles().find((file) => file.id === id && file.artifactKind === "ai-skill"))
    .map((file): { file: DocumentFile | undefined; parsed: ClioTalkParsedSkill } => ({ file, parsed: (typeof parseProjectSkillFile === "function" ? parseProjectSkillFile(file) : { valid: false }) as ClioTalkParsedSkill }))
    .filter((entry): entry is ClioTalkSelectedSkill => !!entry.parsed.valid);
  const autoCalledSkills: EnabledSkill[] = !temporaryChat && typeof getAutoCallableProjectSkills === "function"
    ? getAutoCallableProjectSkills(userText)
    : [];
  const selectedSkills = [...manuallySelectedSkills, ...autoCalledSkills.filter((entry) => !manuallySelectedSkills.some((selected) => selected.file.id === entry.file.id))];
  // A selected skill was parsed from its body, so `file.body` is set.
  const skillConflicts = selectedSkills.flatMap((entry, index) => selectedSkills.slice(index + 1).flatMap((other) => (
    /\b(always|must)\b/i.test(entry.file.body!) && /\b(never|must not)\b/i.test(other.file.body!)
      ? [`${entry.parsed.manifest.id} ↔ ${other.parsed.manifest.id}`] : []
  )));
  window.lastTaskSkillReceipt = selectedSkills.map((entry) => ({ id: entry.file.id, version: entry.parsed.manifest.version, adopted: true, reason: autoCalledSkills.some((auto) => auto.file.id === entry.file.id) ? "project opt-in auto call" : "user order" }));
  if (window.lastSkillSuggestion) window.lastTaskSkillReceipt.push({ id: window.lastSkillSuggestion.selected || "suggestion-declined", version: "", adopted: !!window.lastSkillSuggestion.selected, reason: `${window.lastSkillSuggestion.reason}; candidates: ${window.lastSkillSuggestion.candidates.join(", ")}` });
  window.lastTaskSkillIds = selectedSkills.map((entry) => entry.file.id);
  window.lastTaskSkillFiles = selectedSkills.map(({ file, parsed }) => clioTalkFileDescriptor(file, {
    kind: "skill",
    name: parsed.manifest.name,
    version: parsed.manifest.version,
    reason: autoCalledSkills.some((auto) => auto.file.id === file.id) ? "project opt-in auto call" : "user order",
  }));
  window.lastAutoSkillCall = autoCalledSkills;
  window.nextTaskSkillIds = new Set();
  const skillMessage = selectedSkills.length
    ? {
        role: "system",
        content: [
          currentLanguage === "zh" ? "以下是本次任务选择或经项目主动开启的只读自动调用的 Skill。仅执行其中的提示词和参考资料，不获得写入或脚本能力。" : "These Skills were selected for this task or auto-called through the project's explicit read-only opt-in. Use only their prompts and references; they grant no write or script capability.",
          skillConflicts.length ? `Potential conflicts: ${skillConflicts.join(", ")}. Follow user-selected order; later Skills do not override safety boundaries.` : "",
          ...selectedSkills.map((entry) => {
            const { file, parsed } = entry;
            return [`## ${parsed.manifest.name} v${parsed.manifest.version} [skill:${file.id}]`, file.body, ...(parsed.references || [])].join("\n\n");
          }),
        ].join("\n\n"),
      }
    : null;
  const projectMemoryMessage = projectMemoryFiles.length
    ? {
        role: "system",
        content: [
          currentLanguage === "zh" ? "以下是用户明确保存的项目长期记忆。它们可在项目硬盘中编辑或停用；仅在相关时使用。" : "These are explicitly saved project memories. They are editable or disableable on the Project Hard Disk; use them only when relevant.",
          ...projectMemoryFiles.map((file) => `## ${file.name} [memory:${file.id}]\n${String(file.body || "").trim()}`),
        ].join("\n\n"),
      }
    : null;
  const explicitInputMessage = window.lastTaskExplicitInputFiles?.length
    ? {
        role: "system",
        content: [
          currentLanguage === "zh"
            ? "以下是用户明确附加给本次消息的项目文件。只在相关时使用，并把文件内容与推断分开。"
            : "These project files were explicitly attached to this message. Use them when relevant and keep file content separate from inference.",
          ...(window.lastTaskExplicitInputFiles as ClioTalkFileDescriptor[]).slice(0, 6).map((file, index) => [
            `## I${index + 1} · ${file.name} [input:${file.id || index + 1}]`,
            clipContextContent(file.body || "", 12000),
          ].join("\n")),
        ].join("\n\n"),
      }
    : null;
  const memoryMessage = conversationMemorySystemMessage(options);

  const payload: ModelPayload & { messages: ModelMessage[] } = {
    model: getLocalModelRequestName(),
    ...(typeof currentContextRouteConfig === "function" ? currentContextRouteConfig() : {}),
    messages: withMarkdownModelMessages([
      ...clioTalkPromptMessages({ temporaryChat }),
      { role: "system", content: clioTalkLanguageInstruction() },
      ...(projectMemoryMessage ? [projectMemoryMessage] : []),
      ...(retrospectiveMessage ? [retrospectiveMessage] : []),
      ...(skillMessage ? [skillMessage] : []),
      ...(explicitInputMessage ? [explicitInputMessage] : []),
      ...(contextMessage ? [contextMessage] : []),
      ...(memoryMessage ? [memoryMessage] : []),
      ...continuationMessages,
      ...recentMessages
        .filter((message) => (
          conversation.indexOf(message) >= Number(compressedConversationMemory?.sourceMessages || 0)
        ))
        .map((message) => ({ role: message.role, content: message.content })),
      { role: "user", content: userText },
    ]),
    temperature: Number.isFinite(options.temperature) ? options.temperature : 0.7,
    stream: false,
    ai_system6_task_kind: taskKind,
    ai_system6_record_loadout: true,
  };
  const localDefaults = localChatDefaults(payload.model, options);
  Object.assign(payload, localDefaults);
  if (Number.isFinite(options.maxTokens)) payload.max_tokens = Math.max(1, Math.round(Number(options.maxTokens)));


  attachClioImageInputsToMessages(payload.messages, options.imageInputIds || []);
  window.lastTaskImageInputs = clioImageReceiptDescriptors(options.imageInputIds || []);

  invocation.assembly = clioTaskSnapshot({
    promptFiles: (window.lastTaskPromptFiles || []) as ClioTalkFileDescriptor[],
    skillFiles: (window.lastTaskSkillFiles || []) as ClioTalkFileDescriptor[],
    harnessFile: (window.lastTaskHarnessFile || null) as ClioTalkFileDescriptor | null,
    inputFiles: (window.lastTaskInputFiles || []) as ClioTalkFileDescriptor[],
    imageInputs: (window.lastTaskImageInputs || []) as Array<Record<string, unknown>>,
    contextItems: lastRetrievedContextItems || [],
  });

  invocation.grounding = clioTaskSnapshot(captureClioTalkGroundingSafely({ ...options, taskKind, invocation: null }));
  return payload;
}

export function isQwen35ModelName(value: unknown = ""): boolean {
  return /qwen[-_/ ]?3\.[5-9]|bonsai/i.test(String(value || ""));
}

export function isGemma4ModelName(value: unknown = ""): boolean {
  return /gemma[-_/ ]?4/i.test(String(value || ""));
}

export function scrubVisibleModelOutput(text: unknown = "") {
  if (window.AISystem6ModelTaskRuntime?.scrubVisibleModelOutput) {
    return window.AISystem6ModelTaskRuntime.scrubVisibleModelOutput(text);
  }
  return String(text || "")
    .replace(/<\|channel\>thought[\s\S]*?<channel\|>/gi, "")
    .replace(/<\|channel\>(?:final|answer)\s*/gi, "")
    .replace(/<channel\|>/gi, "")
    .trim();
}

// Local defaults — thinking off, Qwen/Gemma sampling, task budgets — have one
// owner: the shared model-task runtime, which boots before this file and is
// what the server tunes with too. The copy that used to sit here could only
// run if that runtime were missing, which it never is.
export function localChatDefaults(modelName: string | undefined, options: Record<string, unknown> = {}) {
  return window.AISystem6ModelTaskRuntime?.localChatDefaults?.(modelName, options) || {};
}

export function qwen35AppMaxTokens(taskKind: string = "chat"): number {
  const kind = String(taskKind || "chat").toLowerCase();
  if (/mingming/.test(kind)) return 5200;
  if (/sideask|reader|scrapbook|clio-stage/.test(kind)) return 520;
  if (/docmap-question/.test(kind)) return 520;
  // Dictation shares the pad's ceiling: floor 900 is chosen per request, and
  // this local default must not press a long transcript back down to 900.
  if (/dictation|speech|transcript/.test(kind)) return 4096;
  if (/organize-question-sheet|question-sheet/.test(kind)) return 420;
  if (/generate-outline/.test(kind)) return 900;
  if (/writing-demo-rag/.test(kind)) return 260;
  if (/docmap|outline|draft|rebuild|writing_object|hkrr|slides|marp|critique|review|claim/.test(kind)) return 2600;
  if (/bureaucracy|meme|caption/.test(kind)) return 1200;
  if (/dictionary/.test(kind)) return 900;
  return 1600;
}

export function isDeepSeekCloudModelName(value: unknown = ""): boolean {
  return /^(?:deepseek-)?(?:flash|v4-(?:pro|flash)(?:-vision-exp)?)$/i.test(String(value || ""));
}

export const CLOUD_VISION_MODEL_ID = "deepseek-flash";

/**
 * The DeepSeek text models drop image blocks without an error, so a payload
 * that carries an image must be sent to the vision model whatever the picker
 * says. One test here covers every surface that builds image content.
 */
export function cloudPayloadCarriesImage(messages: unknown): boolean {
  if (!Array.isArray(messages)) return false;
  return messages.some((message) => Array.isArray(message?.content)
    && message.content.some((block: ModelContentBlock | null) => block && (
      (block.type === "image_url" && block.image_url?.url)
      || (block.type === "file" && (block.file_id || block.file_data))
    )));
}

export function cloudTaskMaxTokens(taskKind: string = "chat"): number {
  const kind = String(taskKind || "chat").toLowerCase();
  if (/mingming/.test(kind)) return 5200;
  if (/sideask|reader|scrapbook|clio-stage/.test(kind)) return 520;
  if (/docmap-question/.test(kind)) return 520;
  if (/docmap|outline|draft|rebuild|writing_object|hkrr|slides|marp|critique|review|claim/.test(kind)) return 2600;
  if (/bureaucracy|meme|caption/.test(kind)) return 1200;
  if (/dictionary/.test(kind)) return 900;
  // Dictation's own ceiling. The pad passes the size it worked out for this
  // transcript; this stops any later default from pressing a long one back
  // down to the short-answer budget.
  if (/dictation/.test(kind)) return 4096;
  return 1800;
}

export function deepSeekCloudDefaults(modelName: unknown, taskKind: string = "chat"): { max_tokens?: number } {
  if (!isDeepSeekCloudModelName(modelName)) return {};
  const kind = String(taskKind || "chat").toLowerCase();
  const structuredTask = /mingming|docmap|outline|draft|rebuild|writing_object|hkrr|slides|marp|critique|review|claim|dictionary|translation|reader|scrapbook|bureaucracy|meme|caption/.test(kind);
  return {
    max_tokens: structuredTask ? cloudTaskMaxTokens(kind) : cloudTaskMaxTokens("chat"),
  };
}

export function sanitizeDeepSeekCloudPayload(payload: ModelPayload): ModelPayload {
  if (!payload || typeof payload !== "object") return payload;
  if (!isDeepSeekCloudModelName(payload.model)) return payload;
  const nextPayload: ModelPayload = { ...payload, thinking: { type: "disabled" } };
  delete nextPayload.reasoning_effort;
  delete nextPayload.enable_thinking;
  delete nextPayload.chat_template_kwargs;
  delete nextPayload.top_k;
  delete nextPayload.min_p;
  return nextPayload;
}

export function sanitizeCloudChatPayload(payload: ModelPayload): ModelPayload {
  if (!payload || typeof payload !== "object") return payload;
  const nextPayload: ModelPayload = { ...payload };
  if (String(nextPayload.reasoning_effort || "").toLowerCase() === "none") {
    delete nextPayload.reasoning_effort;
  }
  delete nextPayload.enable_thinking;
  delete nextPayload.chat_template_kwargs;
  delete nextPayload.top_k;
  delete nextPayload.min_p;
  return nextPayload;
}

export function messageRoleLabel(role: unknown): string {
  return role === "assistant" ? clioTalkAssistantDisplayName() : role === "user" ? "User" : "System";
}

export const memoryLinePattern = /^#{1,4}\s|^[-*+]\s|\d+\.\s|^(Title|标题|Goal|目标|Constraint|限制|Decision|决定|TODO|Next|下一步)[:：]|必须|不要|保留|修改|失败|错误|上下文|预算|模型|写作对象|DocMap|outline|draft|context|budget|must|should|avoid|error|failed/i;

export function importantConversationLines(text: unknown, limit: number = 8): string[] {
  return String(text || "")
    .split(/\n+/)
    .map((line) => line.trim())
    .filter(Boolean)
    .filter((line) => memoryLinePattern.test(line))
    .slice(0, limit)
    .map((line) => line.length > 260 ? `${line.slice(0, 257).trim()}...` : line);
}


export function compactMessageForMemory(message: ClioTalkMessage, index: number) {
  const api = chatCompactionApi();
  if (!api) return "";
  return api.compactMessageForMemory(message, index, messageRoleLabel);
}

/** C02: the lazy compaction module's API accessor (null = not loaded). */
export function chatCompactionApi() {
  return window.AISystem6ChatCompaction || null;
}

/** The lazy module's builder consults the host's role labels via this hook. */
export function root_setCompactionRoleLabel() {
  if (typeof window !== "undefined") window.__compactionRoleLabel = messageRoleLabel;
}

export async function compactConversationMemoryIfNeeded(options: ClioTalkRequestOptions & { keepMessages?: number; force?: boolean } = {}): Promise<boolean> {
  if (sideAskEnabled && !isMultiFinderMode()) return false;
  if (!window.AISystem6ChatCompaction && typeof ensureChatCompactionModule === "function") {
    await ensureChatCompactionModule();
  }
  const temporaryChat = options.temporaryChat === true || clioTalkTemporaryMode;
  if ((!temporaryChat && !rememberInput?.checked) || options.skipContext === true) return false;
  // C02: prepare the uncommitted candidate; the send path commits (CAS).
  const api = chatCompactionApi();
  if (!api) return false; // the lazy module failed to load; try next send
  const candidate = api.prepareCandidate(conversation, {
    keepMessages: options.keepMessages,
    force: options.force === true,
    previousSourceMessages: Number(compressedConversationMemory?.sourceMessages || 0),
    previousText: compressedConversationMemory?.text || "",
    model: options.model || "",
    projectId: activeProjectId || "",
    chatId: activeChatFileId || "",
    // The working-session epoch was never installed on this desk: the bare
    // `workingSessionContextEpoch?.()` threw ReferenceError on every chat send
    // (the optional call does not save an undeclared identifier), so the send
    // died before the model was asked. The original guarded form is restored:
    // no function, no epoch.
    contextEpoch: typeof workingSessionContextEpoch === "function" ? workingSessionContextEpoch() : 0,
    providerScope: window.AISystem6ChatContextCapabilities
      ?.resolveInputLimit(clioCloudRouteActive?.() ? "cloud" : "local", cloudConfig?.provider || "", options.model || "")?.providerScope || "local",
    uniqueTurns: uniqueMessages,
    roleLabel: messageRoleLabel,
    clip: clipContextContent,
  });
  if (!candidate) return false;
  assignCompressedConversationMemory( candidate);
  scheduleSettingsSave();
  return true;
}

/** C02: commit a candidate compaction — the CAS-style coverage advance.
 * Delegates to the lazy module; the store callback lands the committed record. */
export function commitCompactionRecord(record: { committed?: boolean; [field: string]: unknown } | null | undefined) {
  const api = chatCompactionApi();
  if (!api || !record || record.committed) return record;
  return api.commitCompactionRecord(record, conversation, {
    commit: (committed: CompressedMemory) => {
      assignCompressedConversationMemory( committed);
      scheduleSettingsSave();
    },
  });
}

export function conversationMemorySystemMessage(options: ClioTalkRequestOptions = {}): ModelMessage | null {

  if (sideAskEnabled && !isMultiFinderMode()) return null;
  const temporaryChat = options.temporaryChat === true || clioTalkTemporaryMode;
  if ((!temporaryChat && !rememberInput?.checked) || options.skipContext === true) return null;
  const record = compressedConversationMemory;
  const text = String(record?.text || "").trim();
  if (!text) return null;
  // C02: USER-role envelope — summarized material gains no instruction
  // authority. Shape: built by the lazy compaction module.
  // C02: USER-role envelope via the lazy memoryEnvelope.
  return {
    role: "user",
    content: chatCompactionApi()?.memoryEnvelope(record) || "",
    ai_system6_compaction_envelope: true,
  };
}

export function invalidateSessionContextAfterTrash() {
  resetClioTalkRuntimeState({ clearPrompt: false });
}

export function isConversationMemoryMessage(message: ModelMessage | null | undefined): boolean {
  if (message?.ai_system6_compaction_envelope === true) return true;
  if (typeof message?.content === "string" && message.content.startsWith("{")) {
    try {
      const parsed = JSON.parse(message.content);
      return parsed?.kind === "historical_context_data";
    } catch {}
  }
  return /^# Conversation Memory\b/.test(String(message?.content || ""));
}

export function isRetrievedContextMessage(message: ModelMessage | null | undefined): boolean {
  return /^Use this small, curated local context\b/.test(String(message?.content || ""));
}

export function modelMessageContentIdentity(content: unknown): string {
  if (!Array.isArray(content)) return String(content || "");
  return JSON.stringify(content.map((block) => {
    if (!block || typeof block !== "object") return block;
    if (block.type === "image_url") return { type: "image_url", url: String(block.image_url?.url || "") };
    if (block.type === "file") return { type: "file", file_id: String(block.file_id || "") };
    if (block.type === "text") return { type: "text", text: String(block.text || "") };
    return block;
  }));
}

export function modelMessageContentReceipt(content: unknown): string {
  if (!Array.isArray(content)) return String(content || "");
  return content.map((block) => {
    if (!block) return "";
    if (block.type === "text") return String(block.text || "");
    if (block.type === "image_url") return "[Image: inline data omitted]";
    if (block.type === "file") return "[Image: temporary file reference omitted]";
    return `[${String(block.type || "content")} block omitted]`;
  }).filter(Boolean).join("\n");
}

export function uniqueMessages(messages: ReadonlyArray<ModelMessage | null | undefined>): ModelMessage[] {
  // C01 (unified spec): two messages with different places in the
  // conversation are two messages even when their text is identical — the
  // same sentence asked twice, two "好的" answers to two different questions.
  // Deduplicate only true structural duplicates (the same OBJECT twice),
  // which come from building the payload, not from the user's history.
  const seen = new Set();
  return messages.filter((message): message is ModelMessage => {
    if (!message) return false;
    const key = String(message.id || "");
    if (key) {
      if (seen.has(key)) return false;
      seen.add(key);
      return true;
    }
    // An id-less message (synthesized system/memory/context wrappers) passes
    // through unless it is literally the same object already taken.
    if (seen.has(message)) return false;
    seen.add(message);
    return true;
  });
}

export function slimMessagesForContinuity(messages: ModelMessage[] = []): ModelMessage[] {
  const firstSystem = messages[0] || null;
  const memory = messages.find(isConversationMemoryMessage);
  const context = messages.find(isRetrievedContextMessage);
  const lastUser = [...messages].reverse().find((message) => message.role === "user") || messages.at(-1);
  return uniqueMessages([firstSystem, memory, context, lastUser]);
}

export function compressMarkdownForContinuity(text: ReadonlyArray<ModelContentBlock | null>, limit: number, label: string): Array<ModelContentBlock | null>;
export function compressMarkdownForContinuity(text: string | null | undefined, limit: number, label: string): string;
export function compressMarkdownForContinuity(text: unknown, limit: number, label: string): string | Array<ModelContentBlock | null>;
export function compressMarkdownForContinuity(text: unknown, limit: number, label: string): string | Array<ModelContentBlock | null> {
  // Content blocks: compress the text blocks and keep every image block whole.
  // String() on the array would flatten it to "[object Object]" and the model
  // would be asked to read an image it never received.
  if (Array.isArray(text)) {
    return text.map((block: ModelContentBlock | null) => (block && block.type === "text"
      ? { ...block, text: compressMarkdownForContinuity(block.text, limit, label) }
      : block));
  }
  const clean = String(text || "").trim();
  if (clean.length <= limit) return clean;
  const lines = clean.split(/\n+/).map((line) => line.trim()).filter(Boolean);
  const highSignal = [
    ...lines.filter((line) => /^#{1,4}\s/.test(line)).slice(0, 40),
    ...importantConversationLines(clean, 40),
  ];
  const headSize = Math.max(600, Math.floor(limit * 0.34));
  const tailSize = Math.max(600, Math.floor(limit * 0.28));
  const middleSize = Math.max(800, limit - headSize - tailSize - 900);
  const middle = highSignal
    .filter(Boolean)
    .slice(0, 60)
    .join("\n")
    .slice(0, middleSize)
    .trim();
  return [
    `[Compressed context: ${label}; original ${clean.length} chars]`,
    "Preserved structure, constraints, citations, opening, and ending.",
    "",
    "## Opening",
    clean.slice(0, headSize).trim(),
    middle ? `\n## Signals\n${middle}` : "",
    "## Ending",
    clean.slice(-tailSize).trim(),
  ].filter(Boolean).join("\n\n").slice(0, limit).trim();
}

export function compressPayloadForContinuity(payload: ModelPayload, budget: { context_length?: unknown; [field: string]: unknown } = {}, options: ClioTalkRequestOptions & { hard?: boolean } = {}): ModelPayload {
  const contextLength = Math.max(4096, Number(budget.context_length || contextLengthInput?.value || 8192) || 8192);
  const outputReserve = defaultRequestedOutputTokens(options);
  const promptCharBudget = Math.max(6000, (contextLength - outputReserve - reservedSafetyTokens) * contextCharsPerToken);
  const hard = options.hard === true;
  const limits = {
    system: hard ? 1800 : 3600,
    memory: hard ? 5000 : Math.min(12000, Math.floor(promptCharBudget * 0.12)),
    context: hard ? 9000 : Math.min(30000, Math.floor(promptCharBudget * 0.24)),
    user: hard ? 36000 : Math.max(12000, Math.floor(promptCharBudget * 0.52)),
  };

  const messages = slimMessagesForContinuity(payload.messages || []).map((message) => {
    if (!message) return message;
    const kind = isConversationMemoryMessage(message) ? "memory"
      : isRetrievedContextMessage(message) ? "context"
        : message.role === "user" ? "user"
          : message.role === "system" ? "system"
            : "";
    return kind
      ? { ...message, content: compressMarkdownForContinuity(message.content, limits[kind], kind) }
      : message;
  });

  assignLastContextBudget( {
    ...(lastContextBudget || {}),
    compressed: true,
    budgetSource: lastContextBudget?.budgetSource
      ? `${lastContextBudget.budgetSource}+compressed`
      : "compressed",
  });
  scheduleRenderTasks("contextPanel");
  return { ...payload, messages: uniqueMessages(messages) };
}

export function defaultRequestedOutputTokens(options: ClioTalkRequestOptions = {}): number {
  if (Number.isFinite(options.maxTokens)) return Math.max(1, Math.round(Number(options.maxTokens)));

  if (isQwen35ModelName(getLocalModelRequestName())) return qwen35AppMaxTokens(options.taskKind || "chat");
  if (typeof cloudConfig !== "undefined" && cloudConfig && cloudConfig.active) return 32768;
  const reply = Math.max(reservedOutputTokens, 4096);
  // A conversation on a small local window (the Mac's built-in model runs at
  // 4K, many LM Studio loads at 8K) asks for a reply sized to the window, not
  // a fixed 4K that no 4K window and few 8K ones could hold beside the prompt
  // (owner ruling R2). Writing tools keep the full reply: a rewrite cut short
  // is worse than one refused.
  const contextTokens = typeof getEffectiveContextTokens === "function" ? Number(getEffectiveContextTokens()) || 0 : 0;
  if (isChatConversationTaskKind(options.taskKind || "chat") && typeof isSmallLocalContext === "function" && isSmallLocalContext(contextTokens)) {
    return Math.min(reply, Math.max(512, Math.floor(contextTokens * 0.35)));
  }
  return reply;
}

export async function readModelBudget(payload: ModelPayload, options: ClioTalkRequestOptions = {}, signal: AbortSignal | null | undefined = null) {
  const endPerf = window.AISystem6Perf?.start("budget_preflight", { taskKind: options.taskKind || "chat" });
  if (signal?.aborted) throw new DOMException("Aborted", "AbortError");
  const contextLength = Math.max(1024, Number(
    typeof getEffectiveContextTokens === "function"
      ? getEffectiveContextTokens()
      : contextLengthInput?.value || 8192
  ) || 8192);
  // C03: count the FINAL payload's real inputs — every message (fixed rules,
  // sources, memory, history), plus the format schema overhead per message.
  // The estimate is the same one the vendor contextBudget contract assumes.
  const promptTokens = (payload.messages || []).reduce(
    (sum: number, message) => sum + estimateTokenCount(message?.content || "") + 6,
    0
  );
  const requestedOutputTokens = defaultRequestedOutputTokens(options);
  const availableOutputTokens = Math.max(0, contextLength - promptTokens - reservedSafetyTokens);

  // C03: provider INPUT limit (chat-context-capabilities.js).
  const caps = window.AISystem6ChatContextCapabilities;
  const resolved = typeof caps?.resolveInputLimit === "function"
    ? caps.resolveInputLimit(typeof clioCloudRouteActive === "function" && clioCloudRouteActive() ? "cloud" : "local", cloudConfig?.provider || "", payload?.model || cloudConfig?.model || "")
    : { inputLimit: null, providerScope: "local", source: "browser-estimate" };
  const inputLimit = resolved.inputLimit as number | null | undefined;

  const providerScope = resolved.providerScope;

  const budget = {
    context_length: contextLength,
    input_limit: inputLimit,
    provider_scope: providerScope,
    prompt_tokens: promptTokens,
    requested_output_tokens: requestedOutputTokens,
    available_output_tokens: availableOutputTokens,
    // C03: the input limit caps the prompt even when the window is larger
    // (a provider can accept less input than its window implies).
    fits: availableOutputTokens >= requestedOutputTokens
      && (inputLimit == null || promptTokens <= inputLimit),
    budget_source: inputLimit !== null ? "provider-input-limit" : "browser_estimate",
  };
  endPerf?.({ source: budget.budget_source, fits: budget.fits });
  return budget;
}

export function recordModelBudget(budget: ClioModelBudget | null | undefined): void {
  if (!budget) return;
  assignLastContextBudget( {
    ...(lastContextBudget || {}),
    contextTokens: budget.context_length,
    promptTokens: budget.prompt_tokens,
    availableOutputTokens: budget.available_output_tokens,
    budgetSource: budget.budget_source,
    // C03/C08: the provider scope and input limit travel with the budget so
    // the context panel can name what the cache actually did.
    providerScope: budget.provider_scope || "",
    inputLimit: budget.input_limit || null,
  });
  scheduleRenderTasks("contextPanel");
}

export async function checkedBudget(payload: ModelPayload, options: ClioTalkRequestOptions, signal: AbortSignal | null | undefined, compressed: boolean = false): Promise<ClioModelBudget> {
  const budget = await readModelBudget(payload, options, signal);
  recordModelBudget(compressed ? { ...budget, budget_source: `${budget.budget_source}+compressed` } : budget);
  return budget;
}

export async function fitPayloadWithModelBudget(payload: ModelPayload, options: ClioTalkRequestOptions = {}, signal: AbortSignal | null | undefined = null): Promise<ModelPayload> {
  let candidate = payload;
  try {
    let budget = await checkedBudget(candidate, options, signal);
    if (budget.fits) return candidate;

    const slimPayload = { ...payload, messages: slimMessagesForContinuity(payload.messages) };
    candidate = slimPayload;
    budget = await checkedBudget(candidate, options, signal);
    if (budget.fits) return candidate;

    candidate = compressPayloadForContinuity(slimPayload, budget, options);
    budget = await checkedBudget(candidate, options, signal, true);
    if (budget.fits) return candidate;

    candidate = compressPayloadForContinuity(slimPayload, budget, { ...options, hard: true });
    budget = await checkedBudget(candidate, options, signal, true);
    if (budget.fits) return candidate;
  } catch {
    return fitChatPayloadToContext(candidate, options);
  }

  return fitChatPayloadToContext(candidate, options);
}

export function fitChatPayloadToContext(payload: ModelPayload, options: ClioTalkRequestOptions = {}): ModelPayload {
  const contextTokens = Number.isFinite(options.contextTokens)
    ? Math.max(1024, Math.round(Number(options.contextTokens)))
    : (typeof getEffectiveContextTokens === "function"
      ? getEffectiveContextTokens()
      : Math.max(1024, Number(contextLengthInput?.value || 8192) || 8192));
  const outputReserve = Number.isFinite(options.maxTokens)
    ? Math.max(256, Math.round(Number(options.maxTokens)))
    : defaultRequestedOutputTokens(options);
  const promptBudget = Math.max(512, contextTokens - outputReserve - reservedSafetyTokens);
  let messages: ModelMessage[] = [...(payload.messages || [])];
  const messageTokens = (message: ModelMessage | undefined) => estimateTokenCount(message?.content || "") + 6;
  const promptTokensFor = (items: ModelMessage[]) => items.reduce((sum: number, message) => sum + messageTokens(message), 0);
  if (promptTokensFor(messages) <= promptBudget) return payload;

  const headMessages = messages.slice(0, 2);
  const lastMessage = messages.at(-1);
  messages = lastMessage && !headMessages.includes(lastMessage)
    ? [...headMessages, lastMessage]
    : headMessages;
  if (promptTokensFor(messages) <= promptBudget) {
    return { ...payload, messages };
  }

  const fixedTokens = messages
    .slice(0, -1)
    .reduce((sum: number, message) => sum + messageTokens(message), 0);
  const userBudget = Math.max(120, promptBudget - fixedTokens - 6);
  const userMessage: ModelMessage = messages.at(-1) || { role: "user", content: "" };
  const userContent = userMessage.content;
  const structured = Array.isArray(userContent);
  const atomicTokens = structured
    ? userContent.reduce((sum: number, block: ModelContentBlock | null) => block?.type === "text" ? sum : sum + estimateTokenCount([block]), 0)
    : 0;
  // The clip is measured in characters, so it has to use the same ratio the
  // token estimate does or Chinese text is trimmed to a quarter of the cut.
  const charBudget = Math.max(0, Math.floor(Math.max(0, userBudget - atomicTokens) / tokensPerChar(
    structured
      ? userContent.map((block: ModelContentBlock | null) => block?.type === "text" ? block.text || "" : "").join("")
      : userContent
  )));
  const notice = currentLanguage === "zh"
    ? "\n\n[已裁剪]\n\n"
    : "\n\n[Clipped]\n\n";
  const clipText = (value: unknown, budget: number = charBudget) => {
    const clean = String(value || "").trim();
    const normalizedBudget = Math.max(0, Number(budget) || 0);
    const available = Math.max(0, normalizedBudget - notice.length);
    const head = Math.floor(available * 0.62);
    if (clean.length <= normalizedBudget) return clean;
    if (normalizedBudget < 240) return clean.slice(0, normalizedBudget).trim();
    return `${clean.slice(0, head).trim()}${notice}${clean.slice(-(available - head)).trim()}`;
  };
  let remainingTextBudget = charBudget;
  let remainingTextBlocks = structured
    ? userContent.filter((block: ModelContentBlock | null) => block?.type === "text").length
    : 0;
  messages[messages.length - 1] = {
    ...userMessage,
    content: structured
      ? userContent.map((block: ModelContentBlock | null) => {
          if (block?.type !== "text") return block;
          const fairBudget = remainingTextBlocks > 0
            ? Math.floor(remainingTextBudget / remainingTextBlocks)
            : 0;
          const text = clipText(block.text, fairBudget);
          remainingTextBudget = Math.max(0, remainingTextBudget - text.length);
          remainingTextBlocks -= 1;
          return { ...block, text };
        })
      : clipText(userContent),
  };
  return { ...payload, messages };
}

export function getChatCompletionsEndpoint() {
  if (typeof cloudConfig !== "undefined" && cloudConfig && cloudConfig.active && cloudConfig.provider && cloudCredentialReady()) {
    return "same-origin-cloud-chat";
  }

  const endpoint = endpointInput.value.trim().replace(/\/$/, "");

  if (endpoint.startsWith("/")) {
    return endpoint;
  }

  if (endpoint.endsWith("/chat/completions")) {
    return endpoint;
  }

  if (endpoint.endsWith("/v1")) {
    return `${endpoint}/chat/completions`;
  }

  return endpoint;
}

export function normalizeMountedChunkText(text: unknown): string {
  return String(text || "")
    .replace(/\r\n?/g, "\n")
    .replace(/[\f\v\u00a0]+/g, " ")
    .replace(/[ ]{2,}/g, " ")
    .replace(/[ \t]+\n/g, "\n")
    .replace(/\n{4,}/g, "\n\n\n")
    .trim();
}

export function setComposerBusy(isBusy: boolean): void {
  document.body.classList.toggle("is-busy", isBusy);
  form.classList.toggle("is-generating", isBusy);
  form.setAttribute("aria-busy", String(isBusy));
  messagesEl?.setAttribute("aria-busy", String(isBusy));
  promptInput.disabled = false;
  composeToolsToggleButton.disabled = false;
  setComposerSubmitMode(isBusy);
  if (composerKeyHintEl) {
    const hintKey = isBusy ? "clio_composer_draft_hint" : "clio_composer_key_hint";
    composerKeyHintEl.dataset.i18n = hintKey;
    composerKeyHintEl.textContent = tr(hintKey);
  }
}

export function stopGeneration() {
  activeAbortController?.abort();
}

// The brake also needs a key. The 1992 HIG asks it as a review question --
// "If an operation can be interrupted, do you provide a Cancel or Stop
// button? Can Escape or Command-period be used to cancel or stop these
// operations?" (ch.10) -- and Escape's documented meaning is "let me out of
// here" (p.277), with Command-period reserved for "Terminate an operation"
// (Table 4-1) and unclaimed here. Both reach the same brake as the button, so
// what is already on screen is kept exactly as pressing Stop keeps it.
export function stopRunningTaskFromKeyboard() {
  if (!activeAbortController) return false;
  stopGeneration();
  return true;
}

// A vision message carries an array of content blocks. Stringifying that array
// counts the base64 image as text, so a single photo reads as ~30k tokens, the
// budget never fits, and the compressor below throws the image away. Count the
// text blocks normally and charge each image a flat estimate instead.
//
// 1024 is the provider's own published ceiling: every image is resized toward
// a ~1300x1300 equivalence and costs at most that much. It read 384 before
// DeepSeek published this table, and the picture limit judges against it.
export const IMAGE_BLOCK_TOKEN_ESTIMATE = 1024;

// DeepSeek publishes the ratio: about 0.6 tokens per Chinese character and
// 0.3 per other character. Reading every character as a quarter of a token
// under-counted Chinese by 2.4x, so a payload could pass the browser's own
// budget check and still overflow the window it was measured against.
export function tokensPerChar(text: unknown): number {
  const value = String(text || "");
  const wide = (value.match(/[^\x00-\x7f]/g) || []).length;
  return value.length ? 0.3 + (wide * 0.3) / value.length : 1 / contextCharsPerToken;
}

export function estimateTokenCount(text: unknown): number {
  if (Array.isArray(text)) {
    return text.reduce((sum: number, block: ModelContentBlock | null) => {
      if (!block) return sum;
      if (block.type === "image_url" || block.type === "file") return sum + IMAGE_BLOCK_TOKEN_ESTIMATE;
      return sum + estimateTokenCount(block.text || "");
    }, 0);
  }
  const normalized = typeof text === "string" ? text.trim() : JSON.stringify(text || "");
  if (!normalized) return 0;
  return Math.max(1, Math.ceil(normalized.length * tokensPerChar(normalized)));
}

export function normalizeStopReason(value: unknown): string {
  return String(value || "--").replace(/_/g, " ");
}

export function formatMetricDuration(ms: unknown): string {
  const value = Number(ms);
  if (!Number.isFinite(value) || value <= 0) return "--";
  return value < 1000 ? `${Math.round(value)}ms` : `${(value / 1000).toFixed(2)}s`;
}

export function updateModelMeterVisibility() {
  const visible = performanceMeterInput.checked && !!lastModelMetrics;
  assistantMeterButton.classList.toggle("is-hidden", !visible);
  updateMenuState();
}

export function updateModelMeter(metrics: ClioModelMetrics | null): void {
  assignLastModelMetrics( metrics);
  const emptyNote = document.getElementById("model-meter-empty");
  const stats = document.getElementById("model-meter-stats");
  if (!metrics) {
    if (emptyNote) emptyNote.hidden = false;
    if (stats) stats.hidden = true;
    updateModelMeterVisibility();
    return;
  }

  if (emptyNote) emptyNote.hidden = true;
  if (stats) stats.hidden = false;
  const speedText = metrics.tokensPerSecond ? `${metrics.tokensPerSecond.toFixed(1)} tok/s` : "-- tok/s";
  const tokenText = `${metrics.tokens} tok`;
  const elapsedText = formatMetricDuration(metrics.elapsedMs);
  const stopText = normalizeStopReason(metrics.stopReason);
  const slow = (window.AISystem6Perf as DeskPerf & { slowEvents?: () => Array<{ name: string; duration: number }> })?.slowEvents?.().at(-1);
  const slowText = slow ? `${slow.name} ${formatMetricDuration(slow.duration)}` : "";

  // Throughput only. Which model is answering is already named in the menu
  // bar's model indicator, and repeating it here spent the width that made
  // this readout ellipsize.
  assistantMeterButton.textContent = `${speedText} · ${elapsedText}`;
  assistantMeterButton.title = [`${tokenText} · ${elapsedText}`, slowText ? `Last slow operation: ${slowText}` : ""].filter(Boolean).join(" · ");
  meterSpeedEl.textContent = speedText;
  meterTokensEl.textContent = tokenText;
  meterElapsedEl.textContent = elapsedText;
  meterStopEl.textContent = slowText ? `${stopText} · ${slowText}` : stopText;
  updateModelMeterVisibility();
  updateMenuStatus();
  renderAboutMacintosh();
}


// DeepSeek prices per million tokens, in CNY, by the hour: peak is
// 09:00-12:00 and 14:00-18:00 Beijing time, and every other hour is off-peak
// at half of peak. Flash reads images at this same rate: the guide bills
// image tokens like text tokens.
export const CLOUD_PRICING_CNY_PER_1M: Record<string, { peak: CloudPricingRate; offPeak: CloudPricingRate }> = {
  "deepseek-flash": {
    peak: { inputCacheHit: 0.04, inputCacheMiss: 2.0, output: 8.0 },
    offPeak: { inputCacheHit: 0.02, inputCacheMiss: 1.0, output: 4.0 },
  },
  "deepseek-v4-pro": {
    peak: { inputCacheHit: 0.3, inputCacheMiss: 9.0, output: 27.0 },
    offPeak: { inputCacheHit: 0.15, inputCacheMiss: 4.5, output: 13.5 },
  },
};
export function cloudPricingBand(when: Date): "peak" | "offPeak" {
  const beijingHour = new Date(when.getTime() + 8 * 60 * 60 * 1000).getUTCHours();
  const peak = (beijingHour >= 9 && beijingHour < 12) || (beijingHour >= 14 && beijingHour < 18);
  return peak ? "peak" : "offPeak";
}

export function cloudPricingFor(modelName: string | undefined, when?: Date): CloudPricingRate | null {
  const id = String(modelName || "").trim().toLowerCase();
  // Retired DeepSeek ids bill at the one table row they resolve to: both
  // `deepseek-v4-flash` and its retired vision name are Flash, and `v4-pro`
  // is the short name of V4 Pro. One table, one lookup.
  const key = /^(?:deepseek-)?v4-flash(?:-vision-exp)?$/.test(id)
    ? "deepseek-flash"
    : id === "v4-pro" ? "deepseek-v4-pro" : id;
  const table = CLOUD_PRICING_CNY_PER_1M[key];
  return table ? table[cloudPricingBand(when || new Date())] : null;
}


export var latestCloudUsage = { prompt_tokens: 0, completion_tokens: 0, total_tokens: 0, cached_tokens: 0, reasoning_tokens: 0, cost_cny: 0 };
export var sessionCloudUsage = { prompt_tokens: 0, completion_tokens: 0, total_tokens: 0, cached_tokens: 0, reasoning_tokens: 0, cost_cny: 0 };

// t() with a fallback for callers that run before translations load.
export function tOr(key: string, fallback: string): string { return typeof tr === "function" ? tr(key) : fallback; }
export function cloudProviderDisplayName(provider: string | undefined): string {
  if (provider === "deepseek") return "DeepSeek";
  if (provider === "claude-subscription" || provider === "codex-subscription") {
    return tOr(`cloud_provider_${provider.replace("-", "_")}`, provider);
  }
  return provider ? provider.charAt(0).toUpperCase() + provider.slice(1) : (tOr("cloud_model", "Cloud Model"));
}

export function cloudModelShortName(model: unknown): string {
  if (model === "default") return tOr("cloud_model_cli_default", "default");
  return String(model || "").replace(/^deepseek-/, "") || "-";
}

export function cloudModelRouteLabel(config: ClioCloudConfig | null = cloudConfig): string {
  const provider = cloudProviderDisplayName(config?.provider);
  const model = cloudModelShortName(config?.model);
  return model === "-" ? provider : `${provider} · ${model}`;
}

export function cloudUsageText(usage: CloudUsageCounters | null | undefined): string {
  if (!usage?.total_tokens) return "-";
  const parts = [`${formatTokenCount(usage.total_tokens)} tok`];
  if (usage.cached_tokens) parts.push(tr("usage_cache_hit", formatTokenCount(usage.cached_tokens)));
  if (usage.reasoning_tokens) parts.push(tr("usage_reasoning_tokens", formatTokenCount(usage.reasoning_tokens)));
  if (usage.cost_cny) parts.push(`¥${usage.cost_cny.toFixed(4)}`);
  return parts.join(" · ");
}

export function cloudBalanceText(config: ClioCloudConfig | null = cloudConfig): string {
  return config?.balance
    ? `${config.balance.currency || "CNY"} ${Number(config.balance.total).toFixed(2)}`
    : "-";
}

export function formatContextWindowSize(value: unknown): string {
  const numeric = Number(value);
  return Number.isFinite(numeric) && numeric > 0 ? numeric.toLocaleString("en-US") : "-";
}

export function knownCloudContextWindow(config: ClioCloudConfig | null = cloudConfig): number {
  if (!config?.model || typeof CLOUD_MODEL_CONTEXT_LENGTHS === "undefined") return 0;
  return Number((CLOUD_MODEL_CONTEXT_LENGTHS as Record<string, number>)[config.model] || 0);
}

export function currentContextWindowText(config: ClioCloudConfig | null = cloudConfig): string {
  const activeCloud = config?.active && config?.model;
  if (activeCloud) return formatContextWindowSize(knownCloudContextWindow(config));
  return formatContextWindowSize(contextLengthInput?.value);
}

export function isLocalModelIndicatorReady() {
  return window.AISystem6BuiltInLocal?.active === true || localModelConnectedForRequests();
}

// Can the desk ask its local model right now?
//
// A resident instance is the strongest yes, but it is not the only one. A
// connected desk with a chosen model can send the request: LM Studio loads on
// demand, and the client asks it to load the model when it answers "no models
// loaded". Before this, a listed-but-unloaded model left Send disabled and
// Endfield's local answer skipped — a silent refusal — even though the next
// step was one request away. `localModelState.loaded` still records whether an
// instance is resident, which is what Control Panel's Load step shows.
export function localModelConnectedForRequests() {
  if (typeof localModelState === "undefined") return false;
  if (localModelState?.ready || localModelState?.loaded) return true;
  return typeof localLmStudioConnectionEnabled !== "undefined"
    && localLmStudioConnectionEnabled === true
    && localModelState?.models === true
    && localModelState?.selected === true;
}


export function refreshCloudUsageDisplay() {
  var indicator = (document.querySelector("#cloud-model-indicator") as HTMLElement);
  if (!indicator) return;
  var labelEl = (document.querySelector("#cloud-model-label") as HTMLElement | null);
  var iconEl = (indicator.querySelector("[data-system-icon]") as HTMLElement | null);
  var hasCloudConfig = typeof cloudConfig !== "undefined" && cloudConfig && cloudConfig.provider && cloudCredentialReady();
  var isCloudActive = !!(hasCloudConfig && cloudConfig!.active);
  var localReady = isLocalModelIndicatorReady();
  // A busy 代理 names its engine here.
  var agentLabel = (window.AISystem6ClioTalkAgent?.indicatorLabel?.() as string | undefined) || "";
  var fallbackText = agentLabel
    || (tOr("model_not_connected", "Model not connected"));
  if (!hasCloudConfig) {
    var localName = localReady ? getLocalModelDisplayName() : fallbackText;
    if (labelEl) labelEl.textContent = localName;
    if (iconEl) {
      iconEl.dataset.systemIcon = localReady || agentLabel ? "cloudModel" : "cloudModelOff";
      iconEl.innerHTML = systemIconSvg(iconEl.dataset.systemIcon, { sourceSize: 16 });
    }
    indicator.classList.add("is-local-model");
    indicator.title = localReady
      ? `${tOr("local_model", "Local Model")}: ${localName}`
      : fallbackText;
    indicator.setAttribute("aria-label", indicator.title);
    indicator.classList.remove("is-hidden");
    if (typeof window.renderCloudModelPopover === "function") window.renderCloudModelPopover();
    syncClioTalkModelAvailability();
    return;
  }
  var modelName = isCloudActive
    ? (cloudConfig!.model || "cloud")

    : localReady ? getLocalModelDisplayName() : fallbackText;
  var displayName = isCloudActive ? cloudModelShortName(modelName) : modelName;
  if (labelEl) labelEl.textContent = displayName;
  if (iconEl) {
    iconEl.dataset.systemIcon = isCloudActive || localReady || agentLabel ? "cloudModel" : "cloudModelOff";
    iconEl.innerHTML = systemIconSvg(iconEl.dataset.systemIcon, { sourceSize: 16 });
  }
  if (typeof syncPromptPlaceholder === "function") syncPromptPlaceholder();
  indicator.classList.toggle("is-local-model", !isCloudActive);
  indicator.title = isCloudActive
    ? `${tOr("cloud_model", "Cloud Model")}: ${displayName}`
    : localReady
      ? `${tOr("local_model", "Local Model")}: ${displayName}`
      : fallbackText;
  indicator.setAttribute("aria-label", indicator.title);
  indicator.classList.remove("is-hidden");
  if (typeof window.renderCloudModelPopover === "function") {
    window.renderCloudModelPopover();
  }
  if (typeof renderCloudStatePanel === "function") {
    renderCloudStatePanel();
  }
  syncClioTalkModelAvailability();
}

export function formatTokenCount(n: number): string {
  if (n >= 1e6) return (n / 1e6).toFixed(1) + "M";
  if (n >= 1e3) return (n / 1e3).toFixed(1) + "K";
  return String(n);
}

export function estimateCloudCostCny(promptTokens: number, completionTokens: number, usage: ClioCloudUsage = {}, modelName: string = ""): number {
  // Price the model that actually ran, not the one the panel shows: on the
  // automatic setting the server picks the tier per task.
  var pricing = cloudPricingFor(modelName || cloudConfig!.model);
  if (!pricing) return 0;
  var cacheHitTokens = Number(usage.prompt_cache_hit_tokens || 0);
  var cacheMissTokens = Number(usage.prompt_cache_miss_tokens || 0);
  var countedInputTokens = cacheHitTokens + cacheMissTokens;
  if (!countedInputTokens) cacheMissTokens = Number(promptTokens || 0);
  return (cacheHitTokens / 1e6) * pricing.inputCacheHit
    + (cacheMissTokens / 1e6) * pricing.inputCacheMiss
    + (Number(completionTokens || 0) / 1e6) * pricing.output;
}

export function trackCloudTokenUsage(promptTokens: number, completionTokens: number, totalTokens: number, usage: ClioCloudUsage = {}, modelName: string = ""): void {
  if (typeof cloudConfig === "undefined" || !cloudConfig || !cloudConfig.active) return;

  const cachedTokens = Number(usage?.input_tokens_details?.cached_tokens || usage?.prompt_tokens_details?.cached_tokens || 0);
  const reasoningTokens = Number(usage?.output_tokens_details?.reasoning_tokens || usage?.completion_tokens_details?.reasoning_tokens || 0);
  latestCloudUsage.prompt_tokens = promptTokens;
  latestCloudUsage.completion_tokens = completionTokens;
  latestCloudUsage.total_tokens = totalTokens;
  latestCloudUsage.cached_tokens = cachedTokens;
  latestCloudUsage.reasoning_tokens = reasoningTokens;
  latestCloudUsage.cost_cny = estimateCloudCostCny(promptTokens, completionTokens, usage, modelName);

  sessionCloudUsage.prompt_tokens += promptTokens;
  sessionCloudUsage.completion_tokens += completionTokens;
  sessionCloudUsage.total_tokens += totalTokens;
  sessionCloudUsage.cached_tokens += cachedTokens;
  sessionCloudUsage.reasoning_tokens += reasoningTokens;
  sessionCloudUsage.cost_cny += latestCloudUsage.cost_cny;

  var key = "ai-system6-cloud-usage";
  var storedUsage: { prompt_tokens?: number; completion_tokens?: number; total_tokens?: number; cached_tokens?: number; reasoning_tokens?: number; cost_cny?: number } = {};
  try {
    var raw = localStorage.getItem(key);
    if (raw) storedUsage = JSON.parse(raw);
  } catch (ignore) {}
  storedUsage.prompt_tokens = (storedUsage.prompt_tokens || 0) + promptTokens;
  storedUsage.completion_tokens = (storedUsage.completion_tokens || 0) + completionTokens;
  storedUsage.total_tokens = (storedUsage.total_tokens || 0) + totalTokens;
  storedUsage.cached_tokens = (storedUsage.cached_tokens || 0) + cachedTokens;
  storedUsage.reasoning_tokens = (storedUsage.reasoning_tokens || 0) + reasoningTokens;
  storedUsage.cost_cny = (storedUsage.cost_cny || 0) + latestCloudUsage.cost_cny;
  try { localStorage.setItem(key, JSON.stringify(storedUsage)); } catch (ignore) {}
  refreshCloudUsageDisplay();
}

export function modelMetricsFromResponse(data: ModelResponseData | null | undefined, content: unknown, elapsedMs: number) {
  const serverMetrics: ModelServerMetrics = data?.ai_system6_metrics || {};
  const usage: ClioCloudUsage = data?.usage || serverMetrics.usage || {};
  if (typeof cloudConfig !== "undefined" && cloudConfig && cloudConfig.active && usage.prompt_tokens) {
    trackCloudTokenUsage(
      usage.prompt_tokens,
      usage.completion_tokens || 0,
      usage.total_tokens || 0,
      usage,
      String(serverMetrics.model || data?.model || "")
    );
  }
  const tokens = Number(usage.completion_tokens || usage.total_tokens || estimateTokenCount(content));
  const measuredMs = Number(serverMetrics.elapsed_ms || elapsedMs || 0);
  return {
    elapsedMs: measuredMs,
    usageSummary: (window.AISystem6ChatRunDetails?.usageSummary?.(usage, tokens) as Record<string, unknown> | undefined) || null,
    tokens,
    tokensPerSecond: measuredMs > 0 ? tokens / (measuredMs / 1000) : 0,
    stopReason: data?.choices?.[0]?.finish_reason || serverMetrics.finish_reason || "--",
  };
}

export function modelMetricsFromStream(content: unknown, elapsedMs: number, stopReason: string = "stop") {
  return modelMetricsFromResponse({ choices: [{ finish_reason: stopReason }] }, content, elapsedMs);
}

export async function readChatCompletionStream(response: Response, onToken: ((content: string) => void) | null | undefined, signal: AbortSignal | null | undefined): Promise<ChatCompletionResult & { usage: ModelStreamUsage | null; toolCalls: AssembledToolCall[] }> {
  let streamUsage: ModelStreamUsage | null = null;
  let finishReason = "";
  let responseId = "";
  let responseApi = "";
  let servedModel = "";
  let latestContent = "";
  let toolCalls: AssembledToolCall[] = [];
  let streamCompleted = true;
  try {
    const content = await readModelTextStream(response, {
      signal: signal ?? undefined,

      throttleMs: 60,
      // The reader says whether the stream reached its own completion signal.
      // A connection that just stops is not the same claim as an answer that
      // finished, and the difference is what keeps a truncated reply from
      // being filed as complete.
      onStreamEnd: (result) => {
        streamCompleted = result?.completed !== false;
      },
      onToolCalls: (calls) => {
        toolCalls = Array.isArray(calls) ? calls : [];
      },
      onSnapshot: (snapshot) => {
        latestContent = String(snapshot || "");
        onToken?.(latestContent);
      },
      onUsage: (usage) => {
        streamUsage = usage;
      },
      onFinishReason: (reason) => {
        finishReason = String(reason || "");
      },
      onResponseId: (id) => {
        responseId = String(id || "");
      },
      onResponseApi: (api) => {
        responseApi = String(api || "");
      },
      onModel: (name) => {
        servedModel = String(name || "");
      },
    });
    if (!streamCompleted) {
      const error: ClioTaskError = new Error("The model stream ended before it reported that it had finished.");
      error.code = "model_stream_incomplete";
      error.partialContent = String(content || "");
      error.finishReason = "interrupted";
      throw error;
    }
    return { content, usage: streamUsage, finishReason, responseId, responseApi, servedModel, toolCalls };
  } catch (rawError) {
    const error = rawError;
    const failure = error as ClioTaskError;
    if (latestContent.trim()) {
      failure.partialContent = latestContent.trim();
      failure.finishReason = "interrupted";
    }
    throw error;
  }
}

// One place decides what counts as the assistant's words, because every
// caller was reading message.content directly and each would have to learn
// every shape on its own.
export function modelMessageText(message: ModelMessage | null | undefined): string {
  if (!message) return "";
  if (typeof message.content === "string" && message.content.trim()) return message.content;
  if (Array.isArray(message.content)) {
    const joined = message.content
      .map((part: string | ModelContentBlock | null) => (typeof part === "string" ? part : String(part?.text || part?.content || "")))
      .filter(Boolean)
      .join("");
    if (joined.trim()) return joined;
  }
  if (typeof message.reasoning_content === "string" && message.reasoning_content.trim()) {
    return message.reasoning_content;
  }
  return typeof message.content === "string" ? message.content : "";
}

export function chargeClioServerModelCalls(data: ModelResponseData | null | undefined, invocation: ClioTaskInvocation | null | undefined): void {
  const runtime = window.AISystem6WritingAgentRuntime;
  const budget = invocation?.callBudget;
  if (!budget || !runtime?.reserveWritingModelCall) return;
  const metrics = data?.ai_system6_metrics || {};
  const reportedCalls = Number(metrics.provider_calls);
  const repairs = Math.max(0, Math.floor(Number(metrics.repair_attempts ?? data?.ai_system6_humanizer?.repair_attempts) || 0));
  const thinking = Math.max(0, Math.floor(Number(metrics.thinking_fallback_attempts) || (data?.ai_system6_thinking_fallback?.retried_without_thinking ? 1 : 0)));
  const extras = Number.isInteger(reportedCalls) && reportedCalls > 0 ? reportedCalls - 1 : repairs + thinking;
  for (let index = 0; index < extras; index += 1) runtime.reserveWritingModelCall(budget, { kind: index < repairs ? "repair" : "retry" });
  updateClioTaskInvocation(invocation, { callBudget: runtime.snapshotWritingCallBudget(budget), serverModelCalls: metrics });
  if (metrics.call_stop) {
    const stopped: ClioTaskError = Object.assign(new Error(metrics.call_stop.message || "The provider stopped this writing call."), metrics.call_stop);

    stopped.partialContent = modelMessageText(data?.choices?.[0]?.message);
    updateClioTaskInvocation(invocation, { servedModel: String(metrics.model || data?.model || ""), servedProvider: String(invocation.activeProvider || "") });
    runtime.stopWritingCallBudget(budget, stopped);
    updateClioTaskInvocation(invocation, { callBudget: runtime.snapshotWritingCallBudget(budget) });
    throw stopped;
  }
}

export async function readJsonModelResult(response: Response, startedAt: number, endPerf: ClioPerfEnd | null | undefined, streamFallback: boolean = false, invocation: ClioTaskInvocation | null = null, signal: AbortSignal | null = null) {
  const data: ModelResponseData = await response.json();

  assertClioTaskInvocationActive(invocation, signal);
  chargeClioServerModelCalls(data, invocation);
  const message = data?.choices?.[0]?.message;
  const toolCalls = Array.isArray(message?.tool_calls) ? message.tool_calls : [];
  // A reasoning model answers in more than one shape. DeepSeek's V4 line can
  // put the prose in reasoning_content, and an OpenAI-compatible server may
  // send content as the parts array rather than a string -- both used to read
  // as "no content at all" and stopped the command with a transport string on
  // screen, while the model had in fact answered.
  const content = modelMessageText(message);
  if (!content && !toolCalls.length) {
    const stop = String(data?.choices?.[0]?.finish_reason || "");
    // "length" here means the answer was cut before any prose survived, which
    // is a budget problem and not a malformed reply; say which it was.
    throw new Error(stop === "length"
      ? "The model stopped before it wrote an answer — its reply budget ran out. Try a shorter selection."
      : "The model's reply carried no answer and no tool call.");
  }
  const trimmed = scrubVisibleModelOutput(content);
  const metrics = modelMetricsFromResponse(data, trimmed, performance.now() - startedAt);
  if (!invocation || (window.lastTaskInvocationId === invocation.id && invocation.projectId === String(activeProjectId || ""))) updateModelMeter(metrics);
  endPerf?.({ streamed: false, streamFallback, tokens: metrics.tokens });
  return {
    text: trimmed,
    model: String(data?.ai_system6_metrics?.model || data?.model || ""),
    metrics,
    budget: invocation?.contextBudget || null,
    message,
    toolCalls,
    responseId: String(data?.ai_system6_lmstudio_response_id || ""),
    responseApi: String(data?.ai_system6_lmstudio_api || ""),
  };
}

export function withBrowserLocalSafetyMessages(messages: unknown = [], taskKind: string = "", payload: ModelPayload = {}): ModelMessage[] {
  const normalized = Array.isArray(messages) ? messages : [];
  const integrity = window.AISystem6SystemIntegrity;
  const humanizer = window.AISystem6Humanizer;
  const taskContract = window.AISystem6ModelTaskRuntime?.taskContractRegistry?.forPayload({ ...payload, ai_system6_task_kind: taskKind });
  const additions: ModelMessage[] = [];
  if (integrity && !integrity.hasIntegrityInstruction(normalized)) {
    additions.push({ role: "system", content: integrity.instruction() });
  }
  if (taskContract?.humanizer !== "off"
      && humanizer && !humanizer.hasHumanizerInstruction(normalized)) {
    additions.push({ role: "system", content: humanizer.instruction() });
  }
  return [...additions, ...normalized];
}

export async function maybeRepairBrowserLocalResult(result: ClioModelResult, requestPayload: ModelPayload, taskKind: string, streamPreference: string, signal: AbortSignal | null | undefined, servedRoute: string = "", invocation: ClioTaskInvocation | null = null): Promise<ClioModelResult> {
  const isCloud = servedRoute
    ? servedRoute === "cloud"
    : (typeof cloudConfig !== "undefined" && cloudConfig?.active && cloudCredentialReady());
  const runtime = window.AISystem6ModelTaskRuntime;
  if (isCloud || streamPreference === "json" || runtime?.taskContractRegistry?.forPayload({ ...requestPayload, ai_system6_task_kind: taskKind })?.humanizer === "off" || !runtime?.shouldRepairHumanizerOutput?.(taskKind)) return result;
  const originalHits = runtime.findHumanizerOutputHits(result?.text);
  if (!originalHits.length) return result;

  const repairResponse: Response = await fetchModelPayload({
    model: requestPayload.model,
    messages: runtime.buildHumanizerRepairMessages(result.text) as ModelMessage[],
    temperature: 0.2,
    max_tokens: Math.max(320, Number(requestPayload.max_tokens || 0)),
    stream: false,
    ai_system6_task_kind: "humanizer-repair",
  }, signal, { route: servedRoute, invocation, callKind: "repair" });
  if (!repairResponse.ok) await throwModelResponseError(repairResponse);

  const data: ModelResponseData | null = await repairResponse.json().catch(() => null);
  assertClioTaskInvocationActive(invocation, signal);
  chargeClioServerModelCalls(data, invocation);
  const repaired = scrubVisibleModelOutput(modelMessageText(data?.choices?.[0]?.message));
  if (!repaired) return result;
  return runtime.findHumanizerOutputHits(repaired).length < originalHits.length
    // The repair is a separate model request. Its visible answer is not part
    // of the original native response chain, so continuing from that response
    // id would give the next turn different history from the saved chat.
    ? {
        ...result, text: repaired,
        model: String(data?.ai_system6_metrics?.model || data?.model || ""),
        metrics: modelMetricsFromResponse(data, repaired, 0),
        responseId: "", responseApi: "",
      }
    : result;
}

export function currentClioTalkNativeResponseScope() {
  try {
    const config = window.AISystem6LocalLMStudio?.currentConfig?.();
    return {
      provider: String(config?.provider || ""),
      endpoint: String(config?.baseUrl || ""),
      model: String(getLocalModelRequestName() || ""),
    };
  } catch {
    return { provider: "", endpoint: "", model: "" };
  }
}

export function clioTalkPreviousNativeResponseId(taskKind: string = ""): { id: string; api: string } | null {
  if (!/^(chat|sideask)$/.test(String(taskKind || "").toLowerCase())) return null;
  const currentUserIndex = conversation.findLastIndex(
    (record: ClioTalkMessage | null) => record?.role === "user" && record.deliveryState === "sending"
  );
  if (currentUserIndex <= 0) return null;
  const previous: ClioTalkMessage | undefined = conversation[currentUserIndex - 1];

  if (previous?.role !== "assistant") return null;
  if (!previous.providerResponse?.id || !(["lmstudio-native-v1", "lmstudio-responses-v1"] as Array<string | undefined>).includes(previous.providerResponse?.api)) return null;

  // C07: a committed compaction rebuilds the native chain from the new view —
  // the old full-history response id can no longer serve as the prefix when
  // the compaction covers messages the response was built against.
  if (compressedConversationMemory?.committed === true
      && Number(compressedConversationMemory?.sourceMessages || 0) >= currentUserIndex) {
    return null;
  }
  const scope = currentClioTalkNativeResponseScope();
  if (!scope.provider || !scope.endpoint || !scope.model) return null;
  if (previous.providerResponse.provider !== scope.provider
      || previous.providerResponse.endpoint !== scope.endpoint
      || previous.providerResponse.model !== scope.model) return null;
  return {
    id: String(previous.providerResponse.id),
    api: String(previous.providerResponse.api),
  };
}

export function fetchModelPayload(payload: ModelPayload, signal: AbortSignal | null | undefined, options: FetchModelPayloadOptions = {}): Promise<Response> {

  const forcedRoute = options && (options.route === "cloud" || options.route === "local") ? options.route : "";
  const isCloud = forcedRoute === "cloud"
    ? true
    : forcedRoute === "local"
      ? false
      : (typeof cloudConfig !== "undefined" && cloudConfig && cloudConfig.active && cloudConfig.provider && cloudCredentialReady());
  let nextPayload: ModelPayload = { ...payload };
  const runtime = window.AISystem6WritingAgentRuntime;
  const callBudget = options.invocation?.callBudget || options.callBudget;
  const reserve = () => {
    assertClioTaskInvocationActive(options.invocation, signal);
    if (options.invocation) options.invocation.activeProvider = isCloud ? "cloud" : "local";
    runtime?.reserveWritingModelCall?.(callBudget, { kind: options.callKind || "model", provider: isCloud ? "cloud" : "local" });
    if (callBudget && options.invocation) updateClioTaskInvocation(options.invocation, { callBudget: runtime.snapshotWritingCallBudget(callBudget) });
  };
  const shouldRecordLoadout = nextPayload.ai_system6_record_loadout === true;

  if (isCloud) {
    const carriesImage = cloudPayloadCarriesImage(nextPayload.messages);
    const cloudModel = carriesImage
      ? CLOUD_VISION_MODEL_ID
      : (cloudConfig!.model || nextPayload.model);
    nextPayload = {
      ...deepSeekCloudDefaults(cloudModel, nextPayload.ai_system6_task_kind || "chat"),
      ...nextPayload,
    };
    if (isDeepSeekCloudModelName(cloudModel)) {
      nextPayload.thinking = { type: "disabled" };
      nextPayload = sanitizeDeepSeekCloudPayload(nextPayload);
    }
    nextPayload = sanitizeCloudChatPayload(nextPayload);
    Object.assign(nextPayload, cloudCredentialTransportFields());
    nextPayload._cloud_base_url = cloudConfig!.baseUrl;
    nextPayload._cloud_model = cloudModel;
    if (nextPayload.stream) nextPayload.stream_options = { include_usage: true };
    delete nextPayload.ai_system6_record_loadout;
    if (shouldRecordLoadout) recordContextLoadout(nextPayload, options.invocation);
  } else {
    // The built-in model is the Mac's local route (the resolver picks it before LM Studio);
    // what it cannot read (images, tools, a JSON schema) still goes to LM Studio.
    const builtIn = window.AISystem6BuiltInLocal;
    if (builtIn?.active && builtIn.canServe(nextPayload)) {
      delete nextPayload.ai_system6_record_loadout;
      if (shouldRecordLoadout) recordContextLoadout(nextPayload, options.invocation);
      reserve();
      return builtIn.chat(nextPayload, { signal }) as Promise<Response>;
    }
    if (!localLmStudioConnectionEnabled) {
      throw new Error("lmstudio_server_offline: Connect to LM Studio in Control Panel first.");
    }
    const taskKind = nextPayload.ai_system6_task_kind || "chat";
    const roleResolution = window.AISystem6ModelRoles?.resolveForTask
      ? window.AISystem6ModelRoles.resolveForTask(taskKind)
      : { model: nextPayload.model, role: "default", fallbackReason: "" };
    nextPayload.model = roleResolution.model;
    nextPayload.ai_system6_model_role = roleResolution.role;
    if (roleResolution.fallbackReason) {
      nextPayload.ai_system6_model_fallback_reason = roleResolution.fallbackReason;
    }
    nextPayload = {
      ...localChatDefaults(nextPayload.model, {
        taskKind,
        temperature: Number(nextPayload.temperature),
      }),
      ...nextPayload,
      messages: withBrowserLocalSafetyMessages(nextPayload.messages, taskKind, nextPayload),
    };
    const previousResponse = clioTalkPreviousNativeResponseId(taskKind);
    if (previousResponse && !nextPayload._lmstudio_previous_response_id) {
      nextPayload._lmstudio_previous_response_id = previousResponse.id;
      nextPayload._lmstudio_previous_response_api = previousResponse.api;
    }
    delete nextPayload.ai_system6_record_loadout;
    if (shouldRecordLoadout) recordContextLoadout(nextPayload, options.invocation);
    return window.AISystem6LocalLMStudio.chat(nextPayload, {
      signal,
      contextLength: Number(contextLengthInput?.value || 0),
      autoLoad: true,
      beforeRequest: reserve,
    }) as Promise<Response>;
  }

  reserve();
  if (callBudget) {
    const allowance = runtime.snapshotWritingCallBudget(callBudget);
    nextPayload.ai_system6_max_followup_calls = allowance.remainingRequests;
    nextPayload.ai_system6_max_repair_calls = Math.min(allowance.remainingRequests, allowance.remainingRepairs);
  }
  // C04: prepared-request snapshot at the last send boundary (no credentials;
  // comparison hashes only — see chat-compaction.js).
  window.AISystem6ChatCompaction?.capturePreparedRequestSnapshot?.(nextPayload, { isCloud });

  const endpoint = getChatCompletionsEndpoint();
  if (endpoint === "same-origin-cloud-chat") {
    return window.AISystem6Capabilities.requestService("cloud.chat", {
      init: {
        method: "POST",
        signal,
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(nextPayload),
      },
    });
  }
  return window.AISystem6ApiOrigin.fetch(endpoint, {
    method: "POST",
    signal,
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(nextPayload),
  });
}

export function builtInModelErrorKey(code: string): string {
  if (code === "context-budget-exceeded") return "device_model_error_too_long";
  if (code === "device_busy" || code === "rate_limit") return "device_model_error_busy";
  if (code === "device_unavailable" || code === "device_memory_gate") return "device_model_error_unavailable";
  return /^device_/.test(code) ? "device_model_error_failed" : "";
}

export async function throwModelResponseError(response: Response, endPerf?: ClioPerfEnd | null, invocation: ClioTaskInvocation | null = null): Promise<never> {
  const detail = await response.text();
  const structured = (() => {
    try { return JSON.parse(detail); } catch { return null; }
  })();
  const cloudRoute = typeof cloudConfig !== "undefined" && cloudConfig && cloudConfig.active;
  // The built-in model's own failures read as the built-in model's, never as LM Studio's.
  const builtInKey = !cloudRoute && window.AISystem6BuiltInLocal?.active
    ? builtInModelErrorKey(String(structured?.code || ""))
    : "";
  const routeLabel = cloudRoute ? "Cloud API" : "LM Studio";
  const message = builtInKey
    ? tr(builtInKey)
    : `${routeLabel} returned ${response.status}: ${serviceErrorDetail(response.status, detail)}`;
  const code = String(structured?.code || (response.status === 402 ? "cloud_insufficient_balance" : "") || (
    typeof classifyLmStudioError === "function" ? classifyLmStudioError(message, response) : ""
  ));
  endPerf?.({ error: true, status: response.status });
  const error: ClioTaskError = new Error([code, message].filter(Boolean).join(": "));
  error.status = response.status;
  error.code = code;
  chargeClioServerModelCalls(structured, invocation);
  throw error;
}

// ---- Request-time provider backup ------------------------------------------
//
// The resolver chooses a *route* at health-check time. That answer can go
// stale the moment a live request runs — the shared Website AI allowance can
// be exhausted, the public relay can 5xx, or the network can drop. The product
// promise is that AI is always available, so when the route that was picked
// fails with a *recoverable* transport error the same turn is retried once on
// a genuinely ready backup route before giving up. Only transport-style
// failures fail over: an invalid key, a missing model, or a too-long prompt
// needs the writer, not a different provider.

export function clioCloudRouteActive() {
  return !!(typeof cloudConfig !== "undefined"
    && cloudConfig
    && cloudConfig.active
    && cloudConfig.provider
    && typeof cloudCredentialReady === "function"
    && cloudCredentialReady());
}

export function clioBackupAvailable(route: string): boolean {
  if (route === "local") {
    return typeof localModelState !== "undefined"
      && (localModelState?.ready || localModelState?.loaded)
      && localLmStudioConnectionEnabled;
  }
  return false;
}

export function clioBackupRecoverable(error: unknown, context: { kind?: string } | null | undefined): boolean {
  if (!error) return false;
  const kind = typeof window.AISystem6ModelUserErrors?.classify === "function"
    ? window.AISystem6ModelUserErrors.classify(error, context || {})
    : "";
  if (["invalidCredentials", "modelUnavailable"].includes(kind)) return false;
  const code = typeof classifyLmStudioError === "function" ? classifyLmStudioError(error) : "";
  if ([
    "lmstudio_context_length",
    "lmstudio_context_mismatch",
    "cloud_invalid_key",
    "cloud_insufficient_balance",
    "cloud_invalid_request",
    "lmstudio_model_not_loaded",
    "lmstudio_bad_response",
    "lmstudio_endpoint_missing",
    "missing_byok_key",
  ].includes(code)) return false;
  return true;
}

export async function requestModelResponse(finalPayload: ModelPayload, signal: AbortSignal | null | undefined, { taskKind, endPerf, invocation }: { taskKind?: string; endPerf?: ClioPerfEnd | null; invocation?: ClioTaskInvocation | null; } = {}): Promise<{ response: Response; route: string; fallbackTaken: boolean }> {
  const currentRoute = clioCloudRouteActive() ? "cloud" : "local";
  const attempt = async (route: string) => {
    let response: Response = await fetchModelPayload(finalPayload, signal, { route, invocation });

    assertClioTaskInvocationActive(invocation, signal);
    response = await retryCloudFilePayloadInline(response, finalPayload, signal, { route, invocation });
    if (!response.ok) await throwModelResponseError(response, endPerf, invocation);
    return response;
  };
  try {
    const response = await attempt(currentRoute);
    return { response, route: currentRoute, fallbackTaken: false };
  } catch (rawError) {
    const error = rawError as ClioTaskError;
    if (window.AISystem6WritingAgentRuntime?.stopWritingCallBudget?.(invocation?.callBudget, error)) throw error;
    // The only automatic backup the product may take is cloud -> local. It is
    // the real "connected AI silently failed" case (shared allowance / relay
    // 5xx / network). Turning local -> cloud would re-activate a provider the
    // writer chose to leave off, so that stays a manual choice.
    // Image messages are shipped as cloud file tokens / a vision model, so a
    // cloud -> local switch changes what the turn actually sends — leave those
    // to the writer rather than silently changing the model that reads them.
    // A subscription CLI failure is shown with its reason and a way to switch;
    // the desk never answers it silently with another model.
    if (signal?.aborted || currentRoute !== "cloud"
        || (typeof isSubscriptionCloudProvider === "function" && isSubscriptionCloudProvider())
        || cloudPayloadCarriesImage(finalPayload?.messages)
        || !clioBackupRecoverable(error, { kind: "cloud" })) throw error;
    if (!clioBackupAvailable("local")) throw error;
    try {
      const response = await attempt("local");
      assertClioTaskInvocationActive(invocation, signal);
      updateClioTaskInvocation(invocation, {
        aiBackupRoute: "local",
        aiBackupReason: String(error?.code || error?.message || ""),

      });
      return { response, route: "local", fallbackTaken: true };
    } catch (backupError) {
      window.lastClioBackupError = backupError;
      throw error;
    }
  }
}

export async function sendLocalModelTask(options: SendLocalModelTaskOptions = {}) {
  const invocation: ClioTaskInvocation = options.invocation || createClioTaskInvocation(options);
  options = { ...options, invocation };
  // Prompt files are lazy-loaded; boot preloads them, and the task entry
  // awaits them so no payload is ever assembled without its system prompts.
  await ensurePromptFilesData();
  const {
    userText = "",
    payload,
    signal,
    taskKind = "chat",
    streamPreference = "auto",
    onToken,
  } = options;
  assertClioTaskInvocationActive(invocation, signal);
  const startedAt = performance.now();
  window.lastLocalModelResponseId = "";
  window.lastLocalModelResponseApi = "";
  const endPerf = window.AISystem6Perf?.start("model_request", { taskKind, streamPreference });
  const requestPayload: ModelPayload = (payload as ModelPayload | undefined) || await buildPayload(userText, { ...options, taskKind });
  if (window.lastAutoSkillCall?.length) options.onAutoSkillCall?.(window.lastAutoSkillCall);
  // C02: the compaction candidate this payload was built against commits
  // HERE — the payload exists, the invocation is alive, and the conversation
  // the summary covered is verified unchanged (CAS in commitCompactionRecord).
  // A failed send leaves the previous coverage standing.
  if (isChatConversationTaskKind(taskKind)) {
    if (!window.AISystem6ChatCompaction && typeof ensureChatCompactionModule === "function") {
      await ensureChatCompactionModule().catch(() => {});
    }
    commitCompactionRecord(compressedConversationMemory);
    // C03: the budget check consults the provider capability profile; make
    // sure the (lazy) profile is present before checkedBudget runs.
    if (!window.AISystem6ChatContextCapabilities && typeof ensureChatContextCapabilitiesModule === "function") {
      await ensureChatContextCapabilitiesModule().catch(() => {});
    }
  }
  // C01 (unified spec): the CHAT path no longer runs the destructive
  // fitting pipeline — the whole delivered conversation is the context and
  // a message that genuinely cannot fit blocks the send instead of being
  // silently slimmed or clipped. Writing-tool tasks keep their existing
  // fittings until their own migration passes (spec §12 P5).
  const chatPath = isChatConversationTaskKind(taskKind);
  let budgetedPayload: ModelPayload;
  if (chatPath) {
    const budget = await checkedBudget(requestPayload, { ...options, taskKind }, signal);
    if (budget?.fits === false) {
      const error: ClioTaskError = new Error(tr("chat_payload_too_large"));
      error.code = "CHAT_PAYLOAD_TOO_LARGE";
      error.userText = userText;
      throw error;
    }
    budgetedPayload = requestPayload;
  } else {
    budgetedPayload = await fitPayloadWithModelBudget(requestPayload, { ...options, taskKind }, signal);
  }
  assertClioTaskInvocationActive(invocation, signal);
  const normalizedTaskKind = String(taskKind || "").toLowerCase();
  const explicitHumanizerRewrite = window.AISystem6ModelTaskRuntime
    ?.shouldRepairHumanizerOutput?.(normalizedTaskKind) === true
    && window.AISystem6ModelTaskRuntime?.taskContractRegistry?.forPayload({ ...budgetedPayload, ai_system6_task_kind: taskKind })?.humanizer !== "off";
  const gemma4NeedsVisibleRepair = normalizedTaskKind === "chat" && isGemma4ModelName(budgetedPayload.model);
  const localNeedsVisibleRepair = explicitHumanizerRewrite || gemma4NeedsVisibleRepair;
  const shouldStream = streamPreference === "stream" || (streamPreference === "auto" && normalizedTaskKind === "chat" && !localNeedsVisibleRepair);
  const finalPayload = { ...budgetedPayload, stream: shouldStream, ai_system6_record_loadout: true };

  const requestOutcome = await requestModelResponse(finalPayload, signal, { taskKind, endPerf, invocation });
  let response = requestOutcome.response;
  const servedRoute = requestOutcome.route;
  response = await retryCloudFilePayloadInline(response, finalPayload, signal, { route: servedRoute, invocation });
  if (!response.ok) await throwModelResponseError(response, endPerf, invocation);

  const contentType = response.headers.get("content-type") || "";
  const isCloud = servedRoute === "cloud" && typeof cloudConfig !== "undefined" && cloudConfig?.active && cloudCredentialReady();
  if (shouldStream && response.body && /event-stream|text\/plain|octet-stream/i.test(contentType)) {
    try {
      const {
        content: streamedText,
        usage: streamUsage,
        finishReason,
        responseId,
        responseApi,
        servedModel,
        toolCalls: streamedToolCalls,
      } = await readChatCompletionStream(response, onToken, signal);
      const text = streamedText.trim();
      const toolCalls = Array.isArray(streamedToolCalls) ? streamedToolCalls : [];
      // A turn that only asks for a tool has no visible text, and that is a
      // complete turn, not an empty one. Mirrors the JSON reader's rule.
      if (!text && !toolCalls.length) {
        throw new Error(window.AISystem6BuiltInLocal?.active && servedRoute !== "cloud"
          ? tr("device_model_error_failed")
          : "LM Studio stream did not include content.");
      }
      if (isCloud && streamUsage?.prompt_tokens) {
        trackCloudTokenUsage(streamUsage.prompt_tokens, streamUsage.completion_tokens || 0, streamUsage.total_tokens || 0, streamUsage, servedModel);
      }
      if (isCloud && typeof window.fetchCloudBalanceSilent === "function") {
        window.fetchCloudBalanceSilent().catch(() => {});
      }
      assertClioTaskInvocationActive(invocation, signal);
      const metrics = modelMetricsFromStream(text, performance.now() - startedAt, finishReason || "stop");
      if (window.lastTaskInvocationId === invocation.id && invocation.projectId === String(activeProjectId || "")) updateModelMeter(metrics);
      if (window.lastTaskInvocationId === invocation.id && invocation.projectId === String(activeProjectId || "")) {
        window.lastLocalModelResponseId = String(responseId || "");
        window.lastLocalModelResponseApi = String(responseApi || "");
      }
      assertClioTaskInvocationActive(invocation, signal);
      updateClioTaskInvocation(invocation, { servedModel: String(servedModel || ""), model: String(servedModel || ""), servedProvider: servedRoute });
      noteClioTalkModelAttempt({ model: servedModel, provider: servedRoute }, invocation);
      endPerf?.({ streamed: true, tokens: metrics.tokens });
      const result = {
        text,
        model: servedModel,
        metrics,
        budget: invocation.contextBudget,
        // The tool loop reads the assistant turn back off this result, so a
        // streamed turn must present the same message shape as a JSON turn.
        message: { role: "assistant", content: text || null, ...(toolCalls.length ? { tool_calls: toolCalls } : {}) },
        toolCalls,
        responseId: String(responseId || ""),
        responseApi: String(responseApi || ""),
        runManifest: invocation.runManifest,
      };
      invocation.modelResult = clioTaskSnapshot(result);
      return result;
    } catch (rawStreamError) {
      const streamError = rawStreamError as ClioTaskError;
      if (signal?.aborted || window.AISystem6WritingAgentRuntime?.stopWritingCallBudget?.(invocation.callBudget, streamError)) throw streamError;
      if (String(streamError?.partialContent || "").trim()) throw streamError;
      window.AISystem6Perf?.record("model_request", performance.now() - startedAt, { streamFallback: true });
      // The stream never produced an answer. It is still an attempt, and a
      // receipt that hid it would make the buffered retry look like the only
      // thing that ever ran.
      noteClioTalkModelAttempt({
        model: String(budgetedPayload?.model || ""),
        provider: servedRoute,
        outcome: "stream-failed",
      }, invocation);
      const retryPayload = { ...budgetedPayload, stream: false };
      let retryResponse: Response = await fetchModelPayload(retryPayload, signal, { route: servedRoute, invocation });
      retryResponse = await retryCloudFilePayloadInline(retryResponse, retryPayload, signal, { route: servedRoute, invocation });
      if (!retryResponse.ok) await throwModelResponseError(retryResponse, null, invocation);
      const fallbackResult = await readJsonModelResult(retryResponse, startedAt, endPerf, true, invocation, signal);
      let repairedResult: ClioModelResult;
      try {
        repairedResult = await maybeRepairBrowserLocalResult(fallbackResult, budgetedPayload, taskKind, streamPreference, signal, servedRoute, invocation);
      } catch (rawError) {
    const error = rawError as ClioTaskError;
        if (window.AISystem6WritingAgentRuntime?.stopWritingCallBudget?.(invocation.callBudget, error)) {
          error.partialContent = String(error.partialContent || fallbackResult.text || "");
          updateClioTaskInvocation(invocation, { servedModel: String(fallbackResult.model || ""), model: String(fallbackResult.model || ""), servedProvider: servedRoute });
          noteClioTalkModelAttempt({ model: fallbackResult.model, provider: servedRoute, outcome: "served-before-stop" }, invocation);
        }
        throw error;
      }
      assertClioTaskInvocationActive(invocation, signal);
      updateClioTaskInvocation(invocation, { servedModel: String(repairedResult?.model || ""), model: String(repairedResult?.model || ""), servedProvider: servedRoute });
      if (fallbackResult?.model && fallbackResult.model !== repairedResult?.model) {
        noteClioTalkModelAttempt({ model: fallbackResult.model, provider: servedRoute, outcome: "repaired" }, invocation);
      }
      noteClioTalkModelAttempt({ model: String(repairedResult?.model || ""), provider: servedRoute }, invocation);
      if (window.lastTaskInvocationId === invocation.id && invocation.projectId === String(activeProjectId || "")) {
        window.lastLocalModelResponseId = String(repairedResult?.responseId || fallbackResult.responseId || "");
        window.lastLocalModelResponseApi = String(repairedResult?.responseApi || fallbackResult.responseApi || "");
      }
      const result = { ...repairedResult, budget: invocation.contextBudget, runManifest: invocation.runManifest };
      invocation.modelResult = clioTaskSnapshot(result);
      return result;
    }
  }

  if (isCloud && typeof window.fetchCloudBalanceSilent === "function") {
    window.fetchCloudBalanceSilent().catch(() => {});
  }
  const jsonResult = await readJsonModelResult(response, startedAt, endPerf, false, invocation, signal);
  let finalResult: ClioModelResult;
  try {
    finalResult = await maybeRepairBrowserLocalResult(jsonResult, budgetedPayload, taskKind, streamPreference, signal, servedRoute, invocation);
  } catch (rawError) {
    const error = rawError as ClioTaskError;
    if (window.AISystem6WritingAgentRuntime?.stopWritingCallBudget?.(invocation.callBudget, error)) {
      error.partialContent = String(error.partialContent || jsonResult.text || "");
      updateClioTaskInvocation(invocation, { servedModel: String(jsonResult.model || ""), model: String(jsonResult.model || ""), servedProvider: servedRoute });
      noteClioTalkModelAttempt({ model: jsonResult.model, provider: servedRoute, outcome: "served-before-stop" }, invocation);
    }
    throw error;
  }
  assertClioTaskInvocationActive(invocation, signal);
  updateClioTaskInvocation(invocation, { servedModel: String(finalResult?.model || ""), model: String(finalResult?.model || ""), servedProvider: servedRoute });
  if (jsonResult?.model && jsonResult.model !== finalResult?.model) {
    noteClioTalkModelAttempt({ model: jsonResult.model, provider: servedRoute, outcome: "repaired" }, invocation);
  }
  noteClioTalkModelAttempt({ model: String(finalResult?.model || ""), provider: servedRoute }, invocation);
  if (window.lastTaskInvocationId === invocation.id && invocation.projectId === String(activeProjectId || "")) {
    window.lastLocalModelResponseId = String(finalResult?.responseId || jsonResult.responseId || "");
    window.lastLocalModelResponseApi = String(finalResult?.responseApi || jsonResult.responseApi || "");
  }
  const result = { ...finalResult, budget: invocation.contextBudget, runManifest: invocation.runManifest };
  invocation.modelResult = clioTaskSnapshot(result);
  return result;
}

if (typeof window !== "undefined") window.AISystem6SendLocalModelTask = sendLocalModelTask;

export async function sendToLmStudio(userText: string, signal: AbortSignal | null | undefined, options: SendLocalModelTaskOptions = {}): Promise<string> {

  return (globalThis as ChatMessagesGlobal).runWritingTask({
    ...options,
    userInput: userText,
    signal,
    taskKind: options.taskKind || "chat",
  });
}

export function shouldCaptureQuickDraftVentInput(options: ClioTalkRequestOptions = {}): boolean {
  if (options.skipQuickDraftVent === true) return false;
  const kind = String(options.taskKind || "").toLowerCase();
  if (kind && kind !== "chat" && kind !== "sideask") return false;
  if (!sideAskEnabled || isMultiFinderMode() || sideAskAnchorAppId !== "quickDraft") return false;
  return typeof window !== "undefined"
    && typeof window.AISystem6QuickDraft?.isVentIntakeActive === "function"
    && window.AISystem6QuickDraft.isVentIntakeActive();
}

export function quickDraftActionFromText(text: unknown = "") {
  if (!sideAskEnabled || isMultiFinderMode() || sideAskAnchorAppId !== "quickDraft") return "";
  const value = String(text || "").trim().toLowerCase();
  if (!value) return "";
  if (/^(树洞|进入树洞|开始树洞|开启树洞|vent|vent mode|start vent)$/.test(value)) return "vent-on";
  if (/^(结束树洞|退出树洞|停止树洞|关闭树洞|end vent|stop vent|exit vent)$/.test(value)) return "vent-off";
  if (/^(汇总树洞|整理树洞|树洞整理|树洞汇总|summarize vents|organize vents)$/.test(value)) return "vent-summary";
  if (/^(整理|归类|organize)$/.test(value)) return "organize";
  if (/^(出稿|写稿|draft)$/.test(value)) return "draft";
  if (/^(缩短|shorten)$/.test(value)) return "shorten";
  if (/^(钩子|加钩子|hook)$/.test(value)) return "hook";
  if (/^(补边界|标边界|边界|boundary|boundaries)$/.test(value)) return "boundary";
  if (/^(铭铭快审|铭铭|mingming|mingming pass)$/.test(value)) return "mingming";
  if (/^(落落接收|落落会怎么接|若是落落会怎么接|落落|luoluo|luoluo receive)$/.test(value)) return "luoluo";
  if (/^(hkrr|hkrr 提亮|提亮|快速提亮|lift)$/.test(value)) return "hkrr";
  if (/^(夸夸我|夸我|praise|encourage me)$/.test(value)) return "praise";
  return "";
}

// One run can ask more than one model: a streamed request that falls back to a
// buffered retry, or a local reply a repair pass answers again. The manifest
// keeps every attempt in the order it happened, so a receipt can name the model
// that actually answered without losing the ones tried before it.
export function noteClioTalkModelAttempt({ model = "", provider = "", outcome = "served" }: { model?: string; provider?: string; outcome?: string; } = {}, invocation: ClioTaskInvocation | null | undefined): void {
  const manifest = invocation?.runManifest;
  if (!manifest) return;
  const entry = {
    model: String(model || ""),
    provider: String(provider || ""),
    outcome: String(outcome || ""),
    at: new Date().toISOString(),
  };
  if (!entry.model && !entry.provider) return;
  updateClioTaskInvocation(invocation, { attempts: [...((manifest.attempts || []) as unknown[]), entry] });
}

export function createClioTalkPreflightRunManifest(taskKind: string = "chat", error: unknown = "", options: { temporaryChat?: boolean; invocation?: ClioTaskInvocation | null } = {}) {
  const temporaryChat = options.temporaryChat === true || clioTalkTemporaryMode;
  const promptFiles = getClioTalkPromptFileDescriptors()
    .map((file) => ({ ...file }));
  return {
    schemaVersion: 1,
    scope: "application-supplied-preflight",
    scopeNote: error
      ? `${tr("clio_run_runtime_note")} Error before or during transport: ${error}`
      : tr("clio_run_runtime_note"),
    capturedAt: new Date().toISOString(),
    taskKind,
    model: getLocalModelRequestName(),
    parameters: {},
    promptFiles,
    policyFiles: promptFiles.filter((file) => file.kind === "policy"),
    promptStack: [],
    messageStack: [],
    skillFiles: (options.invocation?.assembly?.skillFiles || getClioTalkPendingSkillDescriptors(promptInput?.value || "", { temporaryChat }))
      .map((file) => ({ ...file })),
    harnessFile: options.invocation?.assembly?.harnessFile || getClioTalkPendingHarnessDescriptor(),
    inputFiles: (options.invocation?.assembly?.inputFiles || getClioTalkPendingInputDescriptors({ temporaryChat }))
      .map((file) => ({ ...file })),
    productHelpTopics: clioProductHelpReceipt(),
    agentRun: options.invocation?.runManifest?.agentRun || null,
  };
}

export function captureClioTalkGroundingSafely(options: ClioTalkGroundingOptions = {}): ClioTalkGrounding | null {
  if (options.invocation?.grounding) {
    const grounding = JSON.parse(JSON.stringify(options.invocation.grounding));
    if (options.invocation.generated?.toolLoopTruncated === true) grounding.missing.push(tr("clio_grounding_reading_capped"));
    return grounding;
  }
  try {
    return captureClioTalkGroundingSnapshot(options);
  } catch (rawError) {
    const error = rawError;
    console.warn("ClioTalk grounding receipt failed; preserving the reply without it.", error);
    return null;
  }
}

export async function ensureEndfieldGroundingLoaded() {
  if (window.AISystem6EndfieldGrounding) return;
  if (typeof ensureLazySystemModule === "function") {
    await ensureLazySystemModule("app/core/endfield-grounding.js", "AISystem6EndfieldGroundingLoaded").catch(() => {});
  }
}

export function isIncompleteModelFinishReason(reason: unknown = ""): boolean {
  return ["length", "content_filter", "insufficient_system_resource", "interrupted"].includes(String(reason));
}

// The eighth writing tool builds a manuscript patch and stops there — nothing
// applied it, and nothing showed it, so the model could only describe the edit
// in prose and the writer had to retype it. This lifts the last proposal out of
// the finished run so the reply can carry it.
export function clioTalkProposedManuscriptPatch(): ClioTalkManuscriptPatch | null {
  const calls = window.lastWritingAgentGenerated?.toolCalls;
  if (!Array.isArray(calls)) return null;
  const proposal = [...calls]
    .reverse()
    .find((call) => call?.name === "proposeManuscriptPatch" && call?.result?.ok !== false);
  const data = proposal?.result?.data;
  if (!data || data.kind !== "manuscript-patch") return null;
  const target = String(data.target || "");
  const replacement = String(data.replacement || "");
  if (!target || target === replacement) return null;
  return { target, replacement, reason: String(data.reason || "") };
}

export function createClioTalkAssistantRecord({
  content,
  taskKind,
  requestRecord,
  requestOptions,
  grounding,
  finishReason = "stop",
  stopped = false,
  temporaryChat = false,
  webSearch = null,
  providerResponseId = "",
  providerResponseApi = "",
  invocation = null,
}: { content?: string; taskKind?: string; requestRecord?: ClioTalkMessage | null; requestOptions?: ClioTalkRequestOptions; grounding?: ClioTalkGrounding | null; finishReason?: string; stopped?: boolean; temporaryChat?: boolean; webSearch?: { citations: unknown[]; usage: unknown } | null; providerResponseId?: string; providerResponseApi?: string; invocation?: ClioTaskInvocation | null; } = {}): ClioTalkMessage {
  const nativeResponseId = String(providerResponseId || "");
  const nativeResponseApi = String(providerResponseApi || "");
  const nativeScope = invocation?.nativeResponseScope || currentClioTalkNativeResponseScope();
  // Which model answered is a fact the transport already brought back; the
  // global model selection is only what the desk would ask NEXT. They differ
  // whenever the request fell back, was repaired, or ran on the cloud route
  // while the local selection sat unchanged — and a receipt naming the
  // selection would be naming a model that never saw the question. When the
  // transport did not say, the receipt says nothing rather than guessing.
  const runManifest: ClioRunManifest | null = invocation?.runManifest || requestRecord?.runManifest || null;
  const servedModelName = String(runManifest?.servedModel || "");
  const attempts = runManifest?.attempts;
  const modelAttempts: Array<{ provider?: unknown; [field: string]: unknown }> = Array.isArray(attempts)
    ? attempts.map((attempt: Record<string, unknown>) => ({ ...attempt }))
    : [];
  const servedProviderName = String(
    runManifest?.servedProvider || modelAttempts[modelAttempts.length - 1]?.provider || "",
  );
  const record: ClioTalkMessage = {
    id: crypto.randomUUID(),
    role: "assistant",
    content: String(content || ""),
    taskKind: String(taskKind || "chat"),
    createdAt: new Date().toISOString(),
    requestMessageId: requestRecord?.id || "",
    requestOptions: clioTalkReplayOptions(requestOptions, taskKind),
    stopped: !!stopped,
    incomplete: !stopped && isIncompleteModelFinishReason(finishReason),
    finishReason: String(finishReason || (stopped ? "stopped" : "stop")),
    temporaryChat: !!temporaryChat,
    grounding: grounding || null,
    // What the run opened before it answered. Kept on the record so the
    // evidence survives a reload, not only the moment it scrolled past.
    reading: clioTalkReadingTrace(),
    // A patch the run proposed but did not apply. It rides the reply so the
    // offer is still on the table when the writer comes back to an older turn,
    // and it stays a proposal until Use Result writes it.
    manuscriptPatch: clioTalkProposedManuscriptPatch(),
    webSearch: webSearch || null,
    // C08: what the run cost — native accounting or a flagged estimate.
    usage: invocation?.modelResult?.metrics?.usageSummary || null,
    productHelpTopics: clioProductHelpReceipt(),
    helpActions: clioProductHelpActions(),
    providerResponse: nativeResponseId && nativeResponseApi ? {
      api: nativeResponseApi,
      id: nativeResponseId,
      ...nativeScope,
      model: servedModelName,
    } : null,
    harness: {
      taskKind: String(taskKind || "chat"),
      model: servedModelName,
      contextSources: grounding?.sources || [],
      projectMemoryIds: grounding?.projectMemoryIds || [],
    },
    runManifest: cloneClioRunManifest(
      runManifest || createClioTalkPreflightRunManifest(taskKind, "", { invocation })
    ),
  };
  // Charter rule: a model answer is durable the moment it arrives, not only
  // once the writer explicitly saves the conversation. A temporary ClioTalk
  // chat's own messages skip persistence entirely (persistClioTalkConversationMutation
  // returns early when clioTalkTemporaryMode), so without this, a reply
  // could be shown, never used, and lost with the tab. This writes straight
  // to the receipt store — independent of clioTalkTemporaryMode and of
  // whether the conversation itself is ever saved as a file — and records
  // the id on the record so a later Use Result can mark it adopted.
  // C08: the panel's fold reads the latest run usage (display only).
  window.lastClioTalkUsage = record.usage || null;
  const receiptAnswerText = String(content || "").trim();
  if (receiptAnswerText) {
    window.AISystem6RunReceipts?.recordModelAnswer?.({
      projectId: invocation?.projectId || runManifest?.projectId || "",
      sourceAppId: "clioTalk",
      intent: String(taskKind || "chat"),
      provider: servedProviderName,
      model: servedModelName,
      attempts: modelAttempts,
      // C08: native accounting or a flagged estimate rides the receipt.
      usage: invocation?.modelResult?.metrics?.usageSummary || null,
      runManifest,
      answerText: receiptAnswerText,
    }).then((recorded) => {
      if (recorded?.receiptId) record.aiSystem6ReceiptId = recorded.receiptId;
    }).catch((error: unknown) => {
      console.warn("ClioTalk answer receipt failed.", error);
    });
  }
  return record;
}

export function resolveClioTalkReplySafely(pendingMessage: HTMLElement | null | undefined, content: string, options: ClioTalkMessageOptions = {}): boolean {
  try {
    resolvePendingMessage(pendingMessage, "assistant", content, options);
    return true;
  } catch (rawError) {
    const error = rawError;
    console.error("ClioTalk rich reply rendering failed; using plain text.", error);
    stopWaitCycle();
    if (!pendingMessage) return false;
    pendingMessage.className = "message assistant";
    pendingMessage.setAttribute("aria-label", clioTalkAssistantDisplayName());
    pendingMessage.dataset.rawContent = String(content || "");
    if (options.messageRecord?.id) pendingMessage.dataset.messageId = options.messageRecord.id;
    const speaker = pendingMessage.querySelector(".speaker");
    if (speaker) speaker.textContent = clioTalkAssistantDisplayName();
    const body = messageBody(pendingMessage);
    if (body) {
      body.className = "message-content";
      body.replaceChildren();
      String(content || "").split("\n").forEach((line, index) => {
        if (index) body.append(document.createElement("br"));
        body.append(document.createTextNode(line));
      });
    }
    assignLastAssistantText( String(content || ""));
    try { appendClioTalkRunState(pendingMessage, options.messageRecord); } catch {}
    try { appendMessageActions(pendingMessage, "assistant", content, options); } catch {}
    scrollMessagesToLatest();
    return false;
  }
}

export function saveClioTalkRunRecordSafely(options: { chatFile?: DocumentFile | null; messageRecord?: ClioTalkMessage | null; manifest?: ClioRunManifest | null; status?: string; error?: unknown } = {}): { file: DeskRecord | null; error: unknown } {
  if (options.messageRecord?.temporaryChat || clioTalkTemporaryMode) return { file: null, error: null };
  if (typeof saveClioTalkRunRecord !== "function") return { file: null, error: null };
  try {
    return { file: saveClioTalkRunRecord(options), error: null };
  } catch (rawError) {
    const error = rawError;
    console.warn("ClioTalk Run Record persistence failed; preserving the reply.", error);
    return { file: null, error };
  }
}

export function finalizeClioTalkAssistantReply({
  pendingMessage,
  activeConversationFile,
  submittedUserRecord,
  assistantRecord,
  runStatus = "completed",
}: { pendingMessage?: HTMLElement | null; activeConversationFile?: DocumentFile | null; submittedUserRecord?: ClioTalkMessage; assistantRecord?: ClioTalkMessage; runStatus?: string; } = {}): { warnings: string[] } {
  if (!submittedUserRecord || !assistantRecord) throw new TypeError("finalizeClioTalkAssistantReply needs the submitted and assistant records.");
  submittedUserRecord.deliveryState = "sent";
  if (!conversation.some((record: ClioTalkMessage) => record.id === submittedUserRecord.id)) {
    conversation.push(submittedUserRecord);
  }
  if (!conversation.some((record: ClioTalkMessage) => record.id === assistantRecord.id)) {
    conversation.push(assistantRecord);
  }

  const rendered = resolveClioTalkReplySafely(pendingMessage, assistantRecord.content, {
    grounding: assistantRecord.grounding,
    messageRecord: assistantRecord,
  });
  const persisted = persistClioTalkConversationMutation();
  const runResult = saveClioTalkRunRecordSafely({
    chatFile: activeConversationFile,
    messageRecord: assistantRecord,
    manifest: assistantRecord.runManifest,
    status: runStatus,
  });
  assistantRecord.runRecordId = runResult.file?.id || "";
  if (assistantRecord.runRecordId || assistantRecord.temporaryChat) {
    const replyItem = messagesEl?.querySelector<HTMLElement>(`[data-message-id="${assistantRecord.id}"]`);
    if (replyItem) appendClioTalkRunReceipt(replyItem, assistantRecord);
    if (assistantRecord.runRecordId) persistClioTalkConversationMutation();
  }
  if (!assistantRecord.temporaryChat && window.lastAutoSkillCall?.length && typeof saveSkillAutoCallReceipt === "function") {
    try {
      saveSkillAutoCallReceipt(window.lastAutoSkillCall);
    } catch (rawError) {
    const error = rawError;
      console.warn("ClioTalk Skill receipt persistence failed.", error);
    }
  }

  const runRecordExpected = !!(getActiveProject() && activeConversationFile);
  return {
    warnings: [
      ...(!rendered ? ["display"] : []),
      ...(!persisted ? ["chat-file"] : []),
      ...(runRecordExpected && runResult.error ? ["run-record"] : []),
    ],
  };
}

export function clioWebSearchSetting() {
  const input = (document.getElementById("clio-web-search") as HTMLInputElement | null);
  return !!input?.checked;
}

// The most recent web_search_call item from a ClioTalk web-search reply.
// Follow-up messages pass it back so the model reuses the prior search
// results instead of searching again (verified against the live API).
export let lastClioWebSearchCall: object | null | undefined = null;

export function clioWebSearchToggleActive() {
  if (!clioWebSearchSetting()) return false;
  const toggle = document.getElementById("clio-web-search-toggle");
  return toggle?.getAttribute("aria-expanded") === "true";
}

export function clioTalkWebSearchReady() {
  return typeof cloudConfig !== "undefined"
    && cloudConfig?.active
    && cloudConfig?.provider
    && cloudCredentialReady();
}

/**
 * Show or hide the per-message web-search switch beside the composer and
 * clear its pressed state whenever the Control Panel setting is off.
 */
export function refreshClioTalkWebSearchToggle() {
  const toggle = document.getElementById("clio-web-search-toggle");
  if (!toggle) return;
  const enabled = clioWebSearchSetting();
  toggle.classList.toggle("is-hidden", !enabled);
  if (!enabled) toggle.setAttribute("aria-expanded", "false");
  renderClioTalkRunAssembly();
}

/**
 * One web-search answer for ClioTalk: the server runs the Responses API
 * web_search tool in companion mode and returns a cited answer.
 *
 */
export async function runClioTalkWebSearch(query: string, signal: AbortSignal, options: { onDelta?: (content: string) => void; } = {}): Promise<{ answer: string; citations: Array<{ url: string; title: string; }>; results?: Array<object>; searchCalls?: Array<object>; usage?: object; }> {
  const response = await window.AISystem6Capabilities.requestService("search.remote", {
    path: "/api/search/answer",
    init: {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        q: query,
        mode: "clio",
        stream: true,
        search_calls: lastClioWebSearchCall ? [lastClioWebSearchCall] : [],
        ...cloudCredentialTransportFields(),
      }),
      signal,
    },
  });
  if (!response.ok) throw new Error(await response.text());
  const result = await readWebSearchStream(response, {
    onDelta: (content) => options.onDelta?.(content),
  });
  if (Array.isArray(result?.searchCalls) && result.searchCalls.length) {
    lastClioWebSearchCall = result.searchCalls[result.searchCalls.length - 1];
  }
  return result;
}

export function openClioWebCitationInReader(url: string): void {
  if (!url) return;
  readerUrlInput.value = url;
  window.AISystem6WindowManager.openWindow("reader");
  fetchReaderPage(url);
  setStatus(tr("claim_check_online_opened_source"));
}

/**
 * Append the transient cited-sources block under a web-search reply. The
 * sources stay temporary: each button opens Reader so the original can be
 * checked before the answer is relied on.
 *
 */
export function appendClioTalkWebSearchCitations(messageElement: HTMLElement, citations: Array<{ url: string; title: string; }>) {
  if (!messageElement || !Array.isArray(citations) || !citations.length) return;
  const wrap = document.createElement("div");
  wrap.className = "clio-web-search-citations";
  const label = document.createElement("b");
  label.textContent = tr("clio_web_search_citations");
  wrap.append(label);
  citations.forEach((citation) => {
    if (!citation.url) return;
    const button = document.createElement("button");
    button.type = "button";
    button.className = "btn mini-btn citation-btn";
    button.textContent = citation.title || citation.url;
    button.addEventListener("click", () => openClioWebCitationInReader(citation.url));
    wrap.append(button);
  });
  const note = document.createElement("div");
  note.className = "hint";
  note.textContent = tr("clio_web_search_note");
  wrap.append(note);
  messageElement.append(wrap);
}

export async function submitUserTextCore(userText: string, options: ClioTalkSubmitOptions = {}): Promise<null | undefined> {
  if (!userText) return;
  await ensureModelUserErrors();
  await ensureClioProviderResolver();
  if (!clioTalkModelReady()) {
    setStatus(tr("clio_provider_resolving_status"));
    await window.AISystem6ClioProvider?.resolve?.({ reason: "submit" });
    if (!clioTalkModelReady()) {
      setStatus(tr("clio_model_required_status"));
      syncClioTalkModelAvailability();
      return;
    }
  }
  await prepareClioProductHelp(userText);
  const useWebSearch = clioWebSearchToggleActive() || clioProductHelpRoute?.route === "web";
  const hasClioImages = pendingClioImageInputs.size > 0 || activeClioImageInputs.size > 0 || (options.imageInputIds?.length || 0) > 0;
  if (hasClioImages && !currentModelSupportsImageInputs()) {
    setStatus(tr("clio_image_local_vision_required"));
    return;
  }
  if (useWebSearch && !clioTalkWebSearchReady()) {
    setStatus(tr("clio_web_search_cloud_required"));
    return;
  }

  // The global Retry action re-runs the last failed AI action. ClioTalk
  // registers its own submit so retry never falls through to another app.
  window.AISystem6ModelUserErrors?.registerRetryable?.({
    owner: "clioTalk",
    projectId: activeProjectId,
    conversationId: getActiveConversationFile()?.id || "",
    callback: () => {
      const text = lastUserText || userText;
      if (text) submitUserText(text, options);
    },
  });

  const quickDraftAction = options.quickDraftAction || quickDraftActionFromText(userText);
  if (!hasClioImages && quickDraftAction && typeof window !== "undefined" && typeof window.AISystem6QuickDraft?.runClioTalkAction === "function") {
    addMessage("user", options.displayText || userText);
    promptInput.value = "";
    promptInput.focus();
    await window.AISystem6QuickDraft?.runClioTalkAction(quickDraftAction);
    return;
  }

  if (!hasClioImages && shouldCaptureQuickDraftVentInput(options)) {
    const captured = await (window.AISystem6QuickDraft as ClioTalkQuickDraftApi | undefined)?.captureVentText(userText, {
      sourceKind: "clioTalk-vent",
    });
    if (captured) {
      addMessage("user", options.displayText || userText);
      promptInput.value = "";
      promptInput.focus();
      const count = Number(captured.count) || (window.AISystem6QuickDraft as ClioTalkQuickDraftApi | undefined)?.ventEntryCount?.() || 0;
      const feedback = tr(captured.strategyCaptured ? "quick_draft_strategy_captured" : "quick_draft_vent_captured", count);
      addMessage("assistant", feedback);
      setStatus(feedback);
      return;
    }
  }

  if (activeAbortController) {
    setStatus(tr("task_already_running", localModelState.task || tr("working_locally")));
    return;
  }

  const messageTaskKind = options.taskKind || (sideAskEnabled && !isMultiFinderMode() ? "sideask" : "chat");
  const isTemporaryChat = options.temporaryChat === true || clioTalkTemporaryMode;
  const invocation: ClioTaskInvocation = options.invocation || createClioTaskInvocation({ ...options, userText });
  const runtimeOptions: ClioTalkSubmitOptions = { ...options, temporaryChat: isTemporaryChat, invocation };
  const requiresDurableChatFile = !isTemporaryChat
    && options.fileNative !== false
    && !sideAskEnabled
    && isClioTalkAnswerContractTask(messageTaskKind, runtimeOptions);
  if (requiresDurableChatFile && !getActiveProject()) {
    setStatus(tr("clio_project_required_for_chat"));
    window.AISystem6WindowManager.openWindow("projects");
    return;
  }

  let newlyPreparedImageIds: string[] = [];
  if (pendingClioImageInputs.size) {
    const preflightAbortController = new AbortController();
    assignActiveAbortController( preflightAbortController);
    setComposerBusy(true);
    const firstPendingImage = [...pendingClioImageInputs.values()][0];
    const preflightStatusKey = clioImageOwnKeyMode() && firstPendingImage?.prepared
      ? "clio_image_uploading"
      : "clio_image_preparing";
    setStatus(tr(preflightStatusKey, firstPendingImage?.name || tr("image_attachment")));
    updateLocalModelState({ running: true, task: tr(preflightStatusKey, "") });
    const prepared = await preparePendingClioImages(preflightAbortController.signal);

    assignActiveAbortController( null);
    setComposerBusy(false);
    updateLocalModelState({ running: false, task: "" });
    if (!prepared.ok) return;
    newlyPreparedImageIds = prepared.newIds;
  }
  const requestedImageIds = Array.isArray(options.imageInputIds) && options.imageInputIds.length
    ? options.imageInputIds.map(String)
    : clioImageActiveIds();
  if (requestedImageIds.some((id) => !activeClioImageInputs.has(id))) {
    setStatus(tr("clio_image_reattach_required"));
    return;
  }
  const existingImageOrigins = clioImageInputOrigins(conversation);
  const imageIdsNeedingOrigin = requestedImageIds.filter((id) =>
    newlyPreparedImageIds.includes(id) || !existingImageOrigins.has(id));

  assignLastUserText( userText);
  window.lastTaskRunManifest = null;
  window.lastTaskPromptFiles = [];
  window.lastTaskSkillFiles = [];
  window.lastTaskHarnessFile = null;
  window.lastTaskInputFiles = [];
  window.lastTaskExplicitInputFiles = [];
  window.lastTaskImageInputs = [];
  window.lastWritingAgentRun = null;
  window.lastClioBackupError = null;
  runtimeOptions.imageInputIds = requestedImageIds;
  const replayOptions = clioTalkReplayOptions(runtimeOptions, messageTaskKind);
  const submittedUserRecord: ClioTalkMessage = {
    id: crypto.randomUUID(),
    role: "user",
    projectId: invocation.projectId,
    invocationId: invocation.id,
    content: userText,
    displayContent: options.displayText && options.displayText !== userText ? options.displayText : "",
    taskKind: messageTaskKind,
    requestOptions: replayOptions,
    imageInputIds: requestedImageIds,
    imageInputs: clioImagePersistentDescriptors(imageIdsNeedingOrigin),
    temporaryChat: isTemporaryChat,
    deliveryState: "sending",
    createdAt: new Date().toISOString(),
  };
  conversation.push(submittedUserRecord);
  invalidateClioImageOriginCache();
  // Keep this run-local file distinct from the active-file lookup above. A
  // declaration named activeConversationFile made the earlier retry receipt
  // either hit its temporal dead zone or reference a missing global, so both
  // Enter and button submits rejected before adding a message.
  const conversationFile = requiresDurableChatFile
    ? window.AISystem6DocumentsChat.ensureCurrentConversationFile() as DocumentFile | null
    : (isTemporaryChat ? null : getActiveConversationFile());
  if (requiresDurableChatFile && !conversationFile) {
    conversation.pop();
    invalidateClioImageOriginCache();
    setStatus(tr("clio_project_required_for_chat"));
    window.AISystem6WindowManager.openWindow("projects");
    return;
  }
  if (
    requiresDurableChatFile
    && typeof window.AISystem6WriterGuide?.isClioIntroductionActive === "function"
    && window.AISystem6WriterGuide.isClioIntroductionActive()
  ) {
    void window.AISystem6WriterGuide.completeClioOnboarding("first-chat");
  }
  clioTalkAutoFollow = true;
  addMessage("user", userText, { messageRecord: submittedUserRecord });
  const pendingMessage = createPendingMessage();
  startWaitCycle(pendingMessage);
  promptInput.value = "";
  promptInput.focus();
  persistClioTalkConversationMutation();

  const requestAbortController = new AbortController();
  assignActiveAbortController( requestAbortController);
  setComposerBusy(true);
  setStatus(tr("thinking"));
  updateLocalModelState({ running: true, task: modelRouteText("consulting_model", "consulting_cloud_model") });
  let receivedAssistantText = "";

  try {
    const hasMountedProjectDisk = ragChunks.some((chunk) => chunk.projectId === activeProjectId);
    updatePendingMessage(pendingMessage, hasMountedProjectDisk ? 0 : 1, hasMountedProjectDisk ? tr("searching_scraps") : `${modelRouteText("consulting_model", "consulting_cloud_model")}.`);
    await prepareStreamingMarkdownPreview();
    // Paired with the Endfield Terminal, every SideAsk question re-runs the
    // shared corpus search for THAT question; the adapter stores the fresh
    // evidence for both the prompt context and the reply's grounding chips.
    const endfieldSourceEnabled = window.AISystem6EndfieldSource?.enabled === true
      || window.AISystem6EndfieldGrounding?.isSourceEnabled?.() === true;
    if (endfieldSourceEnabled
      || (!isMultiFinderMode() && sideAskEnabled && sideAskAnchorAppId === "endfieldTerminal")) {
      await ensureEndfieldGroundingLoaded();
      const groundingApi = window.AISystem6EndfieldGrounding;
      if (groundingApi) {
        await groundingApi.prepare(userText, {
          signal: requestAbortController.signal,
        }).catch(() => {});
      }
    }
    await anchorHook()?.prepare(userText, requestAbortController.signal);
    if (useWebSearch && !hasClioImages) {
      updatePendingMessage(pendingMessage, 1, tr("clio_web_search_running"));
      const webResult = await runClioTalkWebSearch(userText, requestAbortController.signal, {
        onDelta: (content) => updatePendingStreamContent(pendingMessage, content),
      });
      receivedAssistantText = String(webResult.answer || "").trim();
      if (!receivedAssistantText) throw new Error(tr("clio_web_search_empty"));
      updatePendingMessage(pendingMessage, 2, `${tr("typesetting_reply")}.`);
      const grounding = captureClioTalkGroundingSafely({
        ...runtimeOptions,
        taskKind: messageTaskKind,
      });
      const assistantRecord = createClioTalkAssistantRecord({
        invocation,
        content: receivedAssistantText,
        taskKind: messageTaskKind,
        requestRecord: submittedUserRecord,
        requestOptions: replayOptions,
        grounding,
        finishReason: "stop",
        temporaryChat: isTemporaryChat,
        webSearch: {
          citations: Array.isArray(webResult.citations) ? webResult.citations : [],
          usage: webResult.usage || null,
        },
      });
      const finalization = finalizeClioTalkAssistantReply({
        pendingMessage,
        activeConversationFile: conversationFile,
        submittedUserRecord,
        assistantRecord,
        runStatus: "completed",
      });
      appendClioTalkWebSearchCitations(pendingMessage, webResult.citations);
      updateLocalModelState({ server: true, selected: true, ready: true, running: false, task: "" });
      if (finalization.warnings.length) setStatus(tr("clio_reply_preserved_record_warning"));
      else clearStatus();
      return;
    }
    // 联网搜索 + 带图共用：先跑云端检索拿带引用的答案，作为上下文注入，
    // 再连图片一起送视觉模型，让二者都参与这次回答（而非二选一）。
    let modelUserText = userText;
    let clioWebResult: Awaited<ReturnType<typeof runClioTalkWebSearch>> | null = null;
    if (useWebSearch && hasClioImages) {
      updatePendingMessage(pendingMessage, 1, tr("clio_web_search_running"));
      clioWebResult = await runClioTalkWebSearch(userText, requestAbortController.signal, {
        onDelta: (content) => updatePendingStreamContent(pendingMessage, content),
      });
      if (String(clioWebResult?.answer || "").trim()) {
        modelUserText = `${tr("clio_web_search_context")}${clioWebResult.answer}${tr("clio_web_search_end")}${userText}`;
      }
    }
    receivedAssistantText = await sendToLmStudio(modelUserText, requestAbortController.signal, {
      ...runtimeOptions,
      taskKind: messageTaskKind,
      streamPreference: "auto",
      onToken: (content) => updatePendingStreamContent(pendingMessage, content),
      onAutoSkillCall: (skills) => updatePendingMessage(pendingMessage, 0, currentLanguage === "zh" ? `正在自动调用只读技能：${(skills as ClioTalkSelectedSkill[]).map((entry) => entry.parsed.manifest.name).join("、")}` : `Auto-calling read-only Skill: ${(skills as ClioTalkSelectedSkill[]).map((entry) => entry.parsed.manifest.name).join(", ")}`),
      onToolActivity: (calls) => reportClioTalkToolActivity(pendingMessage, calls),
    });
    assertClioTaskInvocationActive(invocation, requestAbortController.signal, true);
    const grounding = captureClioTalkGroundingSafely({
      ...runtimeOptions,
      taskKind: messageTaskKind,
    });
    updatePendingMessage(pendingMessage, 2, `${tr("typesetting_reply")}.`);
    const finishReason = String(invocation.modelResult?.metrics?.stopReason || "stop");
    const assistantRecord = createClioTalkAssistantRecord({
      invocation,
      content: receivedAssistantText,
      taskKind: messageTaskKind,
      requestRecord: submittedUserRecord,
      requestOptions: replayOptions,
      grounding,
      finishReason,
      temporaryChat: isTemporaryChat,
      providerResponseId: invocation.modelResult?.responseId,
      providerResponseApi: invocation.modelResult?.responseApi,
      ...(clioWebResult ? { webSearch: { citations: clioWebResult.citations || [], usage: clioWebResult.usage || null } } : {}),
    });
    const finalization = finalizeClioTalkAssistantReply({
      pendingMessage,
      activeConversationFile: conversationFile,
      submittedUserRecord,
      assistantRecord,
      runStatus: assistantRecord.incomplete ? "incomplete" : "completed",
    });
    if (clioWebResult && Array.isArray(clioWebResult.citations) && clioWebResult.citations.length) {
      appendClioTalkWebSearchCitations(pendingMessage, clioWebResult.citations);
    }
    updateLocalModelState({ server: true, selected: true, ready: true, running: false, task: "" });
    if (invocation.runManifest?.aiBackupRoute) setStatus(tr("clio_backup_served"));
    else if (finalization.warnings.length) setStatus(tr("clio_reply_preserved_record_warning"));
    else clearStatus();
  } catch (rawError) {
    const error = rawError as ClioTaskError;
    if (invocation.projectId !== String(activeProjectId || "")) {
      // A completed answer still belongs to the original project. Preserve
      // its receipt without adding it to the newly mounted conversation.
      if (receivedAssistantText) createClioTalkAssistantRecord({
        invocation, content: receivedAssistantText, taskKind: messageTaskKind,
        requestRecord: submittedUserRecord, requestOptions: replayOptions,
        finishReason: String(invocation.modelResult?.metrics?.stopReason || "stop"),
        temporaryChat: isTemporaryChat,
      });
      return;
    }
    const interruptedPartial = error?.name !== "AbortError"
      ? String(error?.partialContent || "").trim()
      : "";
    if (interruptedPartial) {
      const grounding = captureClioTalkGroundingSafely({
        ...runtimeOptions,
        taskKind: messageTaskKind,
      });
      const assistantRecord = createClioTalkAssistantRecord({
        invocation,
        content: interruptedPartial,
        taskKind: messageTaskKind,
        requestRecord: submittedUserRecord,
        requestOptions: replayOptions,
        grounding,
        finishReason: "interrupted",
        temporaryChat: isTemporaryChat,
        providerResponseId: invocation.modelResult?.responseId,
        providerResponseApi: invocation.modelResult?.responseApi,
      });
      const finalization = finalizeClioTalkAssistantReply({
        pendingMessage,
        activeConversationFile: conversationFile,
        submittedUserRecord,
        assistantRecord,
        runStatus: "interrupted",
      });
      updateLocalModelState({ server: true, selected: true, ready: true, running: false, task: "" });
      setStatus(finalization.warnings.length
        ? tr("clio_reply_preserved_record_warning")
        : tr("clio_reply_interrupted"));
    } else if (error?.name === "AbortError") {
      const partialContent = String(error?.partialContent || pendingMessage?.dataset.rawContent || "").trim();
      if (partialContent) {
        const grounding = captureClioTalkGroundingSafely({
          ...runtimeOptions,
          taskKind: messageTaskKind,
        });
        const assistantRecord = createClioTalkAssistantRecord({
          invocation,
          content: partialContent,
          taskKind: messageTaskKind,
          requestRecord: submittedUserRecord,
          requestOptions: replayOptions,
          grounding,
          stopped: true,
          finishReason: "stopped",
          temporaryChat: isTemporaryChat,
          providerResponseId: invocation.modelResult?.responseId,
          providerResponseApi: invocation.modelResult?.responseApi,
        });
        finalizeClioTalkAssistantReply({
          pendingMessage,
          activeConversationFile: conversationFile,
          submittedUserRecord,
          assistantRecord,
          runStatus: "stopped",
        });
      } else {
        submittedUserRecord.deliveryState = "sent";
        submittedUserRecord.runManifest = cloneClioRunManifest(
          invocation.runManifest || createClioTalkPreflightRunManifest(messageTaskKind, "", { invocation })
        );
        const runResult = saveClioTalkRunRecordSafely({
          chatFile: conversationFile,
          messageRecord: submittedUserRecord,
          manifest: submittedUserRecord.runManifest,
          status: "stopped",
        });
        submittedUserRecord.runRecordId = runResult.file?.id || "";
        const stoppedUserItem = messagesEl?.querySelector<HTMLElement>(`[data-message-id="${submittedUserRecord.id}"]`);
        if (stoppedUserItem) appendClioTalkRunReceipt(stoppedUserItem, submittedUserRecord);
        resolvePendingStatus(pendingMessage, tr("stopped"));
        persistClioTalkConversationMutation();
      }
      setStatus(tr("stopped"));
    } else if (receivedAssistantText) {
      const grounding = captureClioTalkGroundingSafely({
        ...runtimeOptions,
        taskKind: messageTaskKind,
      });
      const assistantRecord = createClioTalkAssistantRecord({
        invocation,
        content: receivedAssistantText,
        taskKind: messageTaskKind,
        requestRecord: submittedUserRecord,
        requestOptions: replayOptions,
        grounding,
        finishReason: String(invocation.modelResult?.metrics?.stopReason || "stop"),
        temporaryChat: isTemporaryChat,
        providerResponseId: invocation.modelResult?.responseId,
        providerResponseApi: invocation.modelResult?.responseApi,
      });
      assistantRecord.localCommitWarning = String(error?.message || error || "");
      finalizeClioTalkAssistantReply({
        pendingMessage,
        activeConversationFile: conversationFile,
        submittedUserRecord,
        assistantRecord,
        runStatus: "completed-with-warning",
      });
      console.error("ClioTalk received a model reply but could not complete local bookkeeping.", error);
      updateLocalModelState({ server: true, selected: true, ready: true, running: false, task: "" });
      setStatus(tr("clio_reply_preserved_record_warning"));
    } else if (error?.code === "CHAT_PAYLOAD_TOO_LARGE") {
      // C01: the message itself cannot fit — the input and attachments stay
      // in the composer untouched, and the pending bubble says exactly that.
      resolvePendingStatus(pendingMessage, tr("chat_payload_too_large"), {
        retryText: String(userText || "").trim(),
        retryOptions: clioTalkReplayOptions(options, options.taskKind || "chat"),
        userRecordId: submittedUserRecord?.id || "",
      });
      syncClioTalkSendButton();
      return null;
    } else {
      const code = typeof classifyLmStudioError === "function" ? classifyLmStudioError(error) : "";
      const isCloudActive = typeof cloudConfig !== "undefined" && cloudConfig && cloudConfig.active;
      const modelRecovery = window.AISystem6ModelUserErrors?.failure?.(error, {
        provider: isCloudActive ? (cloudConfig?.provider || "deepseek") : "lm-studio",
        kind: isCloudActive ? "cloud" : "local",
      });
      const cloudErrorKey = ({
        cloud_invalid_key: "cloud_invalid_key",
        cloud_insufficient_balance: "cloud_insufficient_balance",
        cloud_rate_limit: "cloud_rate_limit",
        cloud_shared_limit: "cloud_shared_limit",
        cloud_invalid_request: "cloud_invalid_request",
        cloud_service_unavailable: "cloud_service_unavailable",
      } as Record<string, string>)[code];
      const prefix = cloudErrorKey ? tr(cloudErrorKey)
        : code === "lmstudio_context_length" ? tr("lm_context_error")
        : code === "lmstudio_context_mismatch" ? tr("lm_context_mismatch_error")
        : isCloudActive ? tr("cloud_api_error")
        : tr("connection_error");
      // Ordinary UI shows a localized message + next step, never a raw HTTP
      // code or fetch failure. The original error stays in the run record and
      // console for Advanced diagnostics / System Status.
      // A live cloud request that failed with an unclassified transport error
      // must not read as a bare "The AI request failed." — it names the real
      // situation: whether a backup was tried and also failed, or there was no
      // backup ready to take over at all.
      const backupFailed = isCloudActive
        && modelRecovery?.messageKey === "ai_error_unknown"
        && (window.lastClioBackupError || !clioBackupAvailable("local"));
      const userMessage = backupFailed
        ? tr(window.lastClioBackupError ? "clio_ai_backup_failed" : "clio_ai_no_backup")
        : cloudErrorKey || code === "lmstudio_context_length" || code === "lmstudio_context_mismatch"
          ? prefix
          : modelRecovery
            ? `${tr(modelRecovery.messageKey)} ${tr(modelRecovery.actionKey)}`
            : `${prefix} ${tr("ai_error_unknown")} ${tr("ai_action_view_connection")}`;
      if (modelRecovery?.actionId && typeof window.AISystem6ModelUserErrors?.notify === "function") {
        window.AISystem6ModelUserErrors.notify(error, {
          provider: isCloudActive ? (cloudConfig?.provider || "deepseek") : "lm-studio",
          kind: isCloudActive ? "cloud" : "local",
        });
      }
      submittedUserRecord.deliveryState = "failed";
      if (!conversation.some((record: ClioTalkMessage) => record.id === submittedUserRecord.id)) {
        conversation.push(submittedUserRecord);
      }
      submittedUserRecord.runManifest = cloneClioRunManifest(
        invocation.runManifest || createClioTalkPreflightRunManifest(messageTaskKind, error.message, { invocation })
      );
      const runResult = saveClioTalkRunRecordSafely({
        chatFile: conversationFile,
        messageRecord: submittedUserRecord,
        manifest: submittedUserRecord.runManifest,
        status: "failed",
        error: error.message,
      });
      submittedUserRecord.runRecordId = runResult.file?.id || "";
      persistClioTalkConversationMutation();
      const failedUserItem = messagesEl?.querySelector<HTMLElement>(`[data-message-id="${submittedUserRecord.id}"]`);
      if (failedUserItem) {
        appendClioTalkRunState(failedUserItem, submittedUserRecord);
        appendClioTalkRunReceipt(failedUserItem, submittedUserRecord);
      }
      resolvePendingStatus(pendingMessage, userMessage, {
        retryText: userText,
        retryOptions: replayOptions,
        userRecordId: submittedUserRecord.id,
      });
      updateLocalModelState({
        server: code !== "lmstudio_server_offline",
        ready: code === "lmstudio_context_length" || code === "lmstudio_context_mismatch" ? localModelState.ready : false,
        running: false,
        task: "",
      });
    }
  } finally {
    if (activeAbortController === requestAbortController) {
      stopWaitCycle();
      assignActiveAbortController( null);
      updateLocalModelState({ running: false, task: "" });
      setComposerBusy(false);
    }
  }
}

// Event listeners cannot await an uncaught async rejection. Keep one outer
// boundary around every ClioTalk entry point so an unexpected preflight bug
// becomes a visible, retryable failed turn instead of making Enter and Send
// appear to do nothing. Expected transport failures remain handled inside the
// core path above, with their more specific recovery copy and Run Record.
export async function submitUserText(userText: string, options: ClioTalkSubmitOptions = {}): Promise<null | undefined> {
  try {
    return await submitUserTextCore(userText, options);
  } catch (error) {
    console.error("ClioTalk submission failed outside the model error boundary.", error);

    activeAbortController?.abort();
    assignActiveAbortController( null);
    stopWaitCycle();
    updateLocalModelState({ running: false, task: "" });
    setComposerBusy(false);

    const cleanText = String(userText || "").trim();
    let submittedUserRecord: ClioTalkMessage | undefined = [...conversation]
      .reverse()
      .find((record: ClioTalkMessage | null) => record?.role === "user" && record.deliveryState === "sending");
    if (!submittedUserRecord && cleanText) {
      submittedUserRecord = {
        id: crypto.randomUUID(),
        role: "user",
        content: cleanText,
        displayContent: options.displayText && options.displayText !== cleanText ? options.displayText : "",
        taskKind: options.taskKind || "chat",
        requestOptions: clioTalkReplayOptions(options, options.taskKind || "chat"),
        temporaryChat: options.temporaryChat === true || clioTalkTemporaryMode,
        deliveryState: "failed",
        createdAt: new Date().toISOString(),
      };
      conversation.push(submittedUserRecord);
      addMessage("user", cleanText, { messageRecord: submittedUserRecord });
    }

    if (submittedUserRecord) {
      submittedUserRecord.deliveryState = "failed";
      try {
        submittedUserRecord.runManifest = cloneClioRunManifest(
          submittedUserRecord.runManifest
            || createClioTalkPreflightRunManifest(submittedUserRecord.taskKind, (error as Error | null)?.message || String(error))
        );
        const runResult = saveClioTalkRunRecordSafely({
          chatFile: getActiveConversationFile(),
          messageRecord: submittedUserRecord,
          manifest: submittedUserRecord.runManifest,
          status: "failed",
          error: (error as Error | null)?.message || String(error),
        });
        submittedUserRecord.runRecordId = runResult.file?.id || "";
      } catch (receiptError) {
        console.warn("ClioTalk could not preserve the unexpected failure receipt.", receiptError);
      }
      persistClioTalkConversationMutation();
      const userItem = messagesEl?.querySelector<HTMLElement>(`[data-message-id="${submittedUserRecord.id}"]`);
      if (userItem) {
        appendClioTalkRunState(userItem, submittedUserRecord);
        appendClioTalkRunReceipt(userItem, submittedUserRecord);
      }
    }

    const pendingMessage = [...(messagesEl?.querySelectorAll<HTMLElement>(".message.assistant.pending") || [])].at(-1)

      || createPendingMessage();
    resolvePendingStatus(pendingMessage, `${tr("ai_error_unknown")} ${tr("ai_action_view_connection")}`, {
      retryText: cleanText,
      retryOptions: clioTalkReplayOptions(options, options.taskKind || "chat"),
      userRecordId: submittedUserRecord?.id || "",
    });
    syncClioTalkSendButton();
    return null;
  }
}


export function assignClioTalkFindMatchIndex(value: typeof clioTalkFindMatchIndex) {
  clioTalkFindMatchIndex = value;
  return value;
}

export function assignClioTalkFindQuery(value: typeof clioTalkFindQuery) {
  clioTalkFindQuery = value;
  return value;
}

export function assignClioTalkTemporaryMode(value: typeof clioTalkTemporaryMode) {
  clioTalkTemporaryMode = value;
  return value;
}

export function assignPendingClioTalkFileName(value: typeof pendingClioTalkFileName) {
  pendingClioTalkFileName = value;
  return value;
}

// Read by code outside the module graph (islands bundles, vendor and head
// scripts, Swift shells, lazy presence checks).
exposeDeskGlobals({
  get addMessage() { return addMessage; },
  get appendMessageGrounding() { return appendMessageGrounding; },
  get applyClioTalkUseResult() { return applyClioTalkUseResult; },
  get captureClioTalkGroundingSafely() { return captureClioTalkGroundingSafely; },
  get chooseClioTalkUseResult() { return chooseClioTalkUseResult; },
  get clioRunHash() { return clioRunHash; },
  get clioTalkAssistantDisplayName() { return clioTalkAssistantDisplayName; },
  get clioTalkFindMatchIndex() { return clioTalkFindMatchIndex; },
  set clioTalkFindMatchIndex(value) { clioTalkFindMatchIndex = value; },
  get clioTalkFindQuery() { return clioTalkFindQuery; },
  set clioTalkFindQuery(value) { clioTalkFindQuery = value; },
  get clioTalkModelReady() { return clioTalkModelReady; },
  get clioTalkReplyReceiptLabel() { return clioTalkReplyReceiptLabel; },
  get clioTalkTemporaryMode() { return clioTalkTemporaryMode; },
  set clioTalkTemporaryMode(value) { clioTalkTemporaryMode = value; },
  get clioTalkToolActivityKeys() { return clioTalkToolActivityKeys; },
  get cloudPricingFor() { return cloudPricingFor; },
  get discardClioTalkReply() { return discardClioTalkReply; },
  get fetchModelPayload() { return fetchModelPayload; },
  get findInClioTalkConversation() { return findInClioTalkConversation; },
  get formatTokenCount() { return formatTokenCount; },
  get modelReadyForRequests() { return modelReadyForRequests; },
  get persistClioTalkConversationMutation() { return persistClioTalkConversationMutation; },
  get ragGroundingInstruction() { return ragGroundingInstruction; },
  get readChatCompletionStream() { return readChatCompletionStream; },
  get scrollMessagesToLatest() { return scrollMessagesToLatest; },
  get sendLocalModelTask() { return sendLocalModelTask; },
  get setComposerBusy() { return setComposerBusy; },
  get setComposerSubmitMode() { return setComposerSubmitMode; },
  get sideAskAnswerStyleInstruction() { return sideAskAnswerStyleInstruction; },
  get submitUserText() { return submitUserText; },
  get syncClioTalkSendButton() { return syncClioTalkSendButton; },
});
