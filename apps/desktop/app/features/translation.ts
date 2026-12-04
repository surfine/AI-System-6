// @ts-check
import { TRANSLATION_CHUNK_MAX_LENGTH, TRANSLATION_CHUNK_THRESHOLD, activeAbortController, activeProjectId, assignActiveAbortController, assignSelectedChatFileId, assignStyleSheetFindings, assignStyleSheetSourceOffset, chatFiles, claimResultsEl, clipboardTextInput, cloudConfig, cloudCredentialReady, conversation, currentLanguage, dictationCleanedInput, dictationRawInput, draftBodyInput, getLocalModelDisplayName, getLocalModelRequestName, localModelState, notePadTextInput, outlineContentEl, promptInput, questionSheetBodyInput, reviewDeskBodyInput, styleSheetFindings, styleSheetResultsEl, styleSheetSourceOffset, teachTextBodyInput, teachTextFolderInput, teachTextPreviewEl, teachTextStatusEl, teachTextTogglePreviewButton, teachTextTranslateButton, translationCache } from "../../app.ts";
import { addMessage, createPendingMessage, fetchModelPayload, resolvePendingMessage, resolvePendingStatus, sendToLmStudio, setComposerBusy, startWaitCycle, stopWaitCycle, updatePendingMessage } from "../core/chat-messages.ts";
import { clipContextContent } from "../core/context-retrieval.ts";
import { exposeDeskGlobals } from "../core/desk-globals.ts";
import { attachImagesToModelMessages } from "../core/image-attachments.ts";
import { mdeSyncModeToggle } from "../core/markdown-editor.ts";
import { showInputDialog, showSystemModal } from "../core/modal.ts";
import { readModelTextStream } from "../core/model-stream.ts";
import { outputRuleBreaches, questionSheetQuotedRules, questionSheetReviewContext, resolveWritingRoutePrompt } from "../core/question-sheet.ts";
import { stripRebuildMarkdownFence } from "../core/review-sections.ts";
import { lastSelectionServiceContext, sourceContextText } from "./selection-services.ts";
import { prepareStreamingMarkdownPreview, showStreamingTeachTextPreview } from "../core/streaming-markdown.ts";
import { escapeHtml, html } from "../core/strings.ts";
import { openAssistantAvoidingWindow, sourceWindowForAssistantContext } from "../core/window-manager.ts";
import { ensureWritingFlowHelpData, paintDeskIsland, tr, withMarkdownModelMessages } from "../core/config.ts";
import { ensureFolder } from "./scrapbook.ts";
import { beginLongTask, clearStatus, endLongTask, friendlyErrorDetail, getLongTaskSignal, isAbortError, readChatJson, setStatus } from "../core/persistence-status.ts";
import { getActiveProject, nextAvailableProjectFileName } from "./project-disk.ts";
import { ensureTeachTextReviewState, getActiveEditableElement, openTextFile, saveTextDocument } from "./documents-chat.ts";
import { renderDocuments } from "../windows/windows/documents/window.ts";
import { appendReviewFeedbackToBody, clearReviewFeedbackSlot, currentReviewDeskSectionBlock, openReviewDesk, renderStyleCheckSections, selectedStyleCheckSection, setReviewDeskMode, updateReviewDeskStats } from "../windows/windows/review-desk/window.ts";
import { teachTextFiguresReferencedIn } from "../windows/windows/teachtext/model.ts";
import { getTeachTextDocumentName, isTeachTextManuscriptRole, loadedTeachTextTabId, markTeachTextModified, openTeachTextStateInTab, updateTeachTextBilingualExportButton, updateTeachTextBoundaries } from "../windows/windows/teachtext/window.ts";

// Feature module: translation.

// Loaded before app.js as a classic script; shares the AI System 6 global scope.


export let selectedStyleSectionIndex = 0;

/** One style-check finding, as the Review Desk lists it. */
type StyleFinding = { location: string; type: string; quote: string; problem: string; impact: string; suggestion: string; priority: string; };
/** A finding's cells before cleaning: a table row, a labelled section or an exact rule breach. */
type StyleFindingInput = Partial<Record<keyof StyleFinding, string>>;
/** How a translation call is asked to run. */
type TranslationOptions = { preserveMarkdown?: boolean; title?: string; chunk?: boolean; onProgress?: ((text: string) => void)|null; };
/** The editable text control a writing tool reads and writes back into. */
type WritingToolControl = HTMLTextAreaElement | HTMLInputElement;
/**
 * A selection-service context that carries selected text (selection-services.js
 * sets text and surface as strings).
 */
type SelectionTextContext = Record<string, unknown> & { text: string; surface?: string; };


function detectTextLanguage(text: string): "zh" | "en" | "unknown" {
  const value = String(text || "").trim();
  if (value.length < 12 || looksTranslationHostile(value)) return "unknown";

  const sample = value.slice(0, 12000);
  const chinese = (sample.match(/[\u3400-\u9fff]/g) || []).length;
  const latin = (sample.match(/[A-Za-z]/g) || []).length;
  const letters = chinese + latin;
  if (letters < 8) return "unknown";

  if (chinese >= 4 && chinese >= latin * 0.12) return "zh";
  if (latin >= 24 && latin > chinese * 2) return "en";
  if (chinese >= 20 && chinese >= latin * 0.18) return "zh";
  if (latin >= 48 && latin > chinese * 2) return "en";
  return "unknown";
}

function looksTranslationHostile(text: string): boolean {
  const lines = text.split(/\n+/).map((line) => line.trim()).filter(Boolean);
  const sample = text.slice(0, 2000);
  const urlOrPathMatches = sample.match(/(https?:\/\/|\/[\w.-]+\/|[A-Za-z]:\\|\.\/|\.\.\/|[\w.-]+\.(js|ts|tsx|jsx|json|md|css|html|py|rb|go|rs|sh|zsh)\b)/g) || [];
  const codeMarks = sample.match(/(```|=>|::|{|}|\bconst\b|\blet\b|\bfunction\b|\bclass\b|\bimport\b|\bexport\b|npm\s+|git\s+|curl\s+)/g) || [];
  const symbolCount = (sample.match(/[{}[\]<>:=|\\/_$#@]/g) || []).length;
  const letterCount = (sample.match(/[\u3400-\u9fffA-Za-z]/g) || []).length || 1;
  const mostlyCommands = lines.length > 0 && lines.length <= 4 && lines.every((line) => /^(npm|pnpm|yarn|git|curl|node|python|python3|cd|mkdir|rm|cp|mv|ls|cat|rg)\b/.test(line));

  return mostlyCommands
    || urlOrPathMatches.length >= 2
    || codeMarks.length >= 3
    || symbolCount / letterCount > 0.65;
}

export function languageDisplayName(language?: string): string {
  if (language === "zh") return currentLanguage === "zh" ? "中文" : "Chinese";
  if (language === "en") return currentLanguage === "zh" ? "英文" : "English";
  return language || "";
}

function currentTranslationModel() {
  return getLocalModelDisplayName();
}

function formatTranslationMeta(targetLanguage: string, createdAt: string = new Date().toISOString(), source: string = "", model: string = ""): string {
  const timestamp = createdAt ? new Date(createdAt).toLocaleString() : new Date().toLocaleString();
  return [tr("translation_label"), languageDisplayName(targetLanguage), timestamp, source, model || currentTranslationModel()].filter(Boolean).join(" · ");
}

function getTeachTextTranslationTarget(text: string): string | null {
  return getTranslationTargetForUi(text);
}

function getTranslationTargetForUi(text: string): string | null {
  const sourceLanguage = detectTextLanguage(text);
  if (sourceLanguage === "unknown" || sourceLanguage === currentLanguage) return null;
  return currentLanguage;
}

function getTeachTextSelectionInfo() {
  const start = teachTextBodyInput.selectionStart ?? 0;
  const end = teachTextBodyInput.selectionEnd ?? 0;
  const text = end > start ? teachTextBodyInput.value.slice(start, end).trim() : "";
  return { start, end, text };
}

export function updateTeachTextTranslateButton() {
  if (!teachTextTranslateButton) return;
  const selection = getTeachTextSelectionInfo();
  const selectionTargetLanguage = selection.text ? getTranslationTargetForUi(selection.text) : null;
  if (selection.text) {
    if (!selectionTargetLanguage) {
      teachTextTranslateButton.textContent = tr("translate");
      teachTextTranslateButton.hidden = true;
      return;
    }

    teachTextTranslateButton.hidden = false;
    teachTextTranslateButton.textContent = selectionTargetLanguage === "zh"
      ? tr("translate_selection_to_chinese")
      : tr("translate_selection_to_english");
    return;
  }

  const body = teachTextBodyInput.value.trim();
  const targetLanguage = body ? getTeachTextTranslationTarget(body) : null;

  if (!targetLanguage) {
    teachTextTranslateButton.textContent = tr("translate");
    teachTextTranslateButton.hidden = true;
    return;
  }

  teachTextTranslateButton.hidden = false;
  teachTextTranslateButton.textContent = targetLanguage === "zh"
    ? tr("translate_to_chinese")
    : tr("translate_to_english");
}

function translatedDocumentName(name: string, targetLanguage: string): string {
  const baseName = (name || tr("untitled")).trim() || tr("untitled");
  const suffix = targetLanguage === "zh" ? "中文译本" : "English Translation";
  return `${baseName} ${suffix}`;
}

function splitTranslationChunks(text: string, maxLength: number = TRANSLATION_CHUNK_MAX_LENGTH): string[] {
  const source = String(text || "");
  if (source.length <= maxLength) return [source];

  const blocks = source.split(/(\n{2,})/);
  const chunks: string[] = [];
  let current = "";

  blocks.forEach((block) => {
    if (!block) return;
    if ((current + block).length <= maxLength) {
      current += block;
      return;
    }

    if (current.trim()) {
      chunks.push(current.trimEnd());
      current = "";
    }

    if (block.length <= maxLength) {
      current = block.trimStart();
      return;
    }

    for (let index = 0; index < block.length; index += maxLength) {
      chunks.push(block.slice(index, index + maxLength).trim());
    }
  });

  if (current.trim()) chunks.push(current.trimEnd());
  return chunks.filter(Boolean);
}

async function translateTextChunkWithRetry(text: string, targetLanguage: string, options: TranslationOptions, chunkIndex: number, totalChunks: number): Promise<string> {
  const attempts = 2;
  let lastError: unknown = null;

  for (let attempt = 1; attempt <= attempts; attempt += 1) {
    setStatus(attempt === 1
      ? tr("translating_chunk", chunkIndex + 1, totalChunks)
      : tr("translation_chunk_retry", chunkIndex + 1, totalChunks));
    try {
      return await translateTextDirectWithLocalModel(text, targetLanguage, {
        ...options,
        title: totalChunks > 1 ? `${options.title || tr("untitled")} (${chunkIndex + 1}/${totalChunks})` : options.title,
      });
    } catch (error) {
      if (isAbortError(error)) throw error;
      lastError = error;
    }
  }

  throw new Error(tr("translation_chunk_failed", chunkIndex + 1, totalChunks, (lastError as { message?: string } | null)?.message || "Unknown error"));
}

export async function translateTextWithLocalModel(text: string, targetLanguage: string, { preserveMarkdown = true, title = "", chunk = true, onProgress = null }: TranslationOptions = {}): Promise<string> {
  const cacheKey = JSON.stringify({
    text,
    targetLanguage,
    preserveMarkdown,
    model: getLocalModelRequestName(),
    chunk,
  });
  if (translationCache.has(cacheKey)) {
    const cached = translationCache.get(cacheKey);
    onProgress?.(cached);
    return cached;
  }

  const shouldChunk = chunk && String(text || "").length > TRANSLATION_CHUNK_THRESHOLD;
  const chunks = shouldChunk ? splitTranslationChunks(text) : [text];
  let translated = "";
  if (chunks.length > 1) {
    const translatedChunks: string[] = [];
    for (let index = 0; index < chunks.length; index += 1) {
      const translatedChunk = await translateTextChunkWithRetry(chunks[index] as string, targetLanguage, {
        preserveMarkdown,
        title,
        onProgress: (partial) => {
          onProgress?.([...translatedChunks, partial].filter(Boolean).join("\n\n"));
        },
      }, index, chunks.length);
      translatedChunks.push(translatedChunk);
      onProgress?.(translatedChunks.join("\n\n"));
    }
    translated = translatedChunks.join("\n\n");
  } else {
    translated = await translateTextDirectWithLocalModel(text, targetLanguage, { preserveMarkdown, title, onProgress });
  }

  if (translationCache.size > 80) {
    translationCache.delete(translationCache.keys().next().value);
  }
  translationCache.set(cacheKey, translated);
  return translated;
}

async function translateTextDirectWithLocalModel(text: string, targetLanguage: string, { preserveMarkdown = true, title = "", onProgress = null }: Omit<TranslationOptions, "chunk"> = {}): Promise<string> {
  const cacheKey = JSON.stringify({
    text,
    targetLanguage,
    preserveMarkdown,
    model: getLocalModelRequestName(),
    chunk: false,
  });
  if (translationCache.has(cacheKey)) {
    const cached = translationCache.get(cacheKey);
    onProgress?.(cached);
    return cached;
  }

  const targetName = targetLanguage === "zh" ? "Simplified Chinese" : "English";
  const formatInstruction = preserveMarkdown
    ? "Preserve Markdown structure, headings, lists, citations, code blocks, and filenames."
    : "Preserve paragraph breaks and meaning.";
  const prompt = `Translate this content into ${targetName}.

${formatInstruction}
Do not summarize. Do not add commentary. Return only the translated content.
${title ? `\nTitle: ${title}\n` : ""}
Content:
${text}`;

  const response = await fetchModelPayload({
    model: getLocalModelRequestName(),
    messages: withMarkdownModelMessages([
      { role: "system", content: resolveWritingRoutePrompt("other-apps.translation", "en") },
      { role: "user", content: prompt },
    ]),
    temperature: 0.2,
    ai_system6_task_kind: "translation",
    stream: true,
  }, getLongTaskSignal());

  const translated = (await readModelTextStream(response, {
    signal: getLongTaskSignal(),
    throttleMs: 120,
    onSnapshot: onProgress || undefined,
  })).trim();
  if (!translated) throw new Error("lmstudio_bad_response: Empty translation.");
  if (translationCache.size > 80) {
    translationCache.delete(translationCache.keys().next().value);
  }
  translationCache.set(cacheKey, translated);
  return translated;
}

async function translateTeachTextDocument() {
  const selection = getTeachTextSelectionInfo();
  const selectionTargetLanguage = selection.text ? getTranslationTargetForUi(selection.text) : null;
  if (selection.text && selectionTargetLanguage) {
    await translateTeachTextSelection(selection, selectionTargetLanguage);
    return;
  }

  const body = teachTextBodyInput.value.trim();
  if (!body) {
    setStatus(tr("teachtext_empty"));
    window.AISystem6WindowManager.openWindow("teachText");
    return;
  }
  if (!getActiveProject()) {
    setStatus(tr("no_project_mounted"));
    window.AISystem6WindowManager.openWindow("projects");
    return;
  }
  if (teachTextStatusEl.dataset.statusKey === "modified" || teachTextStatusEl.dataset.statusKey === "unsaved") {
    const saved = await saveTextDocument();
    if (!saved) return;
  }

  const targetLanguage = getTeachTextTranslationTarget(body);
  if (!targetLanguage) {
    updateTeachTextTranslateButton();
    updateTeachTextBilingualExportButton();
    return;
  }
  const title = getTeachTextDocumentName();

  if (!beginLongTask("translate-document", tr("translating_document"))) return;

  try {
    await prepareStreamingMarkdownPreview();
    const translated = await translateTextWithLocalModel(body, targetLanguage, {
      preserveMarkdown: true,
      title,
      onProgress: (partial) => showStreamingTeachTextPreview(partial),
    });
    showStreamingTeachTextPreview(translated, { final: true });

    const folder = ensureFolder(teachTextFolderInput.value);
    const now = new Date().toISOString();
    const name = nextAvailableProjectFileName(translatedDocumentName(title, targetLanguage), activeProjectId);
    const file = {
      id: crypto.randomUUID(),
      projectId: activeProjectId,
      type: "text",
      name,
      folderId: folder.id,
      body: translated,
      source: "Translation",
      durable: true,
      label: "ai",
      createdAt: now,
      updatedAt: now,
    };

    chatFiles.unshift(file);
    assignSelectedChatFileId( file.id);
    teachTextPreviewEl.classList.add("is-hidden");
    teachTextBodyInput.classList.remove("is-hidden");
    mdeSyncModeToggle(teachTextTogglePreviewButton, false);
    renderDocuments();
    // The translated file above is only in memory until the desk save
    // actually lands - don't claim "saved" over a refused write.
    const saved = await window.AISystem6DeskState.saveDeskState();
    openTextFile(file.id);
    setStatus(saved ? tr("translated_document_saved", name) : tr("translated_document_saved_unsaved", name));
  } catch (error) {
    if (!isAbortError(error)) setStatus(tr("translation_failed", friendlyErrorDetail(error)));
  } finally {
    endLongTask("translate-document");
    updateTeachTextTranslateButton();
  }
}

async function translateTeachTextSelection(selection: ReturnType<typeof getTeachTextSelectionInfo>, targetLanguage: string): Promise<void> {
  const title = getTeachTextDocumentName();

  if (!beginLongTask("translate-selection", tr("translating_selection"))) return;

  try {
    const translationCreatedAt = new Date().toISOString();
    const translationModel = currentTranslationModel();
    const translated = await translateTextWithLocalModel(selection.text, targetLanguage, {
      preserveMarkdown: true,
      title,
    });
    const insertion = `\n\n[${formatTranslationMeta(targetLanguage, translationCreatedAt, "TeachText selection", translationModel)}]\n${translated.trim()}`;
    const fullText = teachTextBodyInput.value;
    const before = fullText.slice(0, selection.end);
    const after = fullText.slice(selection.end);
    const nextValue = `${before}${insertion}${after}`;

    teachTextBodyInput.value = nextValue;
    const cursor = before.length + insertion.length;
    teachTextBodyInput.selectionStart = cursor;
    teachTextBodyInput.selectionEnd = cursor;
    markTeachTextModified();
    updateTeachTextBoundaries();
    updateTeachTextTranslateButton();
    updateTeachTextBilingualExportButton();
    window.AISystem6DeskState.saveDeskState();
    window.AISystem6WindowManager.openWindow("teachText");
    teachTextBodyInput.focus();
    clearStatus();
  } catch (error) {
    if (!isAbortError(error)) setStatus(tr("translation_failed", friendlyErrorDetail(error)));
  } finally {
    endLongTask("translate-selection");
    updateTeachTextTranslateButton();
  }
}

// The section picker beside the Review Desk body -- its options, its labels,
// and what selecting one does -- moved whole into the Review Desk window
// (apps/desktop/app/windows/windows/review-desk/). selectedStyleSectionIndex
// stays here: this file's checks and the working session read and set it.

async function runTeachTextStyleCheck(options: { sectionOnly?: boolean; fullDocument?: boolean; } = {}): Promise<void> {
  if (!ensureTeachTextReviewState({ promoteSavedFinal: true })) return;
  const fullText = teachTextBodyInput.value;
  const selectionStart = teachTextBodyInput.selectionStart || 0;
  const selectionEnd = teachTextBodyInput.selectionEnd || 0;
  const sectionOnly = options.sectionOnly === true;
  const forceFull = options.fullDocument === true;
  const section = sectionOnly ? selectedStyleCheckSection() : null;
  const hasSelection = !sectionOnly && !forceFull && selectionEnd > selectionStart;
  if (sectionOnly && !section?.text) {
    setStatus(tr("style_section_empty"));
    renderStyleCheckSections();
    return;
  }
  const body = (section ? section.text : hasSelection ? fullText.slice(selectionStart, selectionEnd) : fullText).trim();
  if (!body) {
    setStatus(tr("teachtext_empty"));
    return;
  }

  const taskKey = section ? "style-check-section" : "style-check";
  const checkingMessage = section ? tr("checking_style_section", section.title) : tr("checking_style");
  if (!beginLongTask(taskKey, checkingMessage)) return;
  openReviewDesk("style");

  // The writer's own hard rules, checked exactly. These are rendered before
  // the model is asked anything and they survive its failure: a word the
  // writer said not to use either appears in the text or it does not, and
  // that answer should not depend on a round trip.
  const sheetMarkdown = getActiveProject()?.questionSheet || "";
  const exactFindings = outputRuleBreaches(questionSheetQuotedRules(sheetMarkdown), body)
    .map((breach): StyleFinding => ({
      location: tr("style_finding_line", breach.line),
      type: tr("style_finding_output_rule"),
      quote: breach.text,
      problem: tr("output_rule_breached", breach.term),
      impact: "",
      suggestion: "",
      priority: "",
    }));
  renderStyleSheet(exactFindings, exactFindings.length ? "" : checkingMessage);

  try {
    const outputLanguage = currentLanguage === "zh" ? "Chinese" : "English";
    const scope = section ? `selected TeachText section "${section.title}"` : "text";
    // The sheet states what this piece is for and what it must keep. Without
    // it the reviewer is asked to notice "missing personal detail" while
    // holding no record of which details were personal.
    const constraints = questionSheetReviewContext(sheetMarkdown);
    const prompt = `${resolveWritingRoutePrompt("other-apps.style-proofread", "en")
      .replace("{{scope}}", scope)
      .replace("{{language}}", outputLanguage)}
${constraints ? `\nTHE WRITER'S OWN CONSTRAINTS, from their Question Sheet:\n${constraints}\n` : ""}
TEXT:
${body}`;

    const response = await fetchModelPayload({
      model: getLocalModelRequestName(),
      // Figures the draft cites, so the reviewer can see what the reader sees.
      // Prose is still what is under review.
      messages: attachImagesToModelMessages(
        withMarkdownModelMessages([{ role: "user", content: prompt }]),
        teachTextFiguresReferencedIn(body)
      ),
      temperature: 0.3,
      max_tokens: 1600,
      stream: false,
    }, getLongTaskSignal());

    const data = await readChatJson(response);
    const content = data?.choices?.[0]?.message?.content;
    if (content) {
      const findings = [...exactFindings, ...parseStyleFindings(content)];
      assignStyleSheetSourceOffset( section ? (Number(section.offset) || 0) : hasSelection ? selectionStart : 0);
      renderStyleSheet(findings);
      // Findings are on screen; only their absence needs saying.
      if (findings.length) clearStatus();
      else setStatus(tr("no_style_results"));
      // The findings list is only visible while this session's memory holds
      // it. A receipt makes the model's report recoverable even though style
      // findings have no "insert into prose" landing of their own.
      const recorded = await window.AISystem6RunReceipts?.recordModelAnswer?.({
        projectId: activeProjectId,
        sourceAppId: "reviewDesk",
        intent: sectionOnly ? "style-check-section" : "style-check",
        provider: (typeof cloudConfig !== "undefined" && cloudConfig?.active && cloudConfig.provider && typeof cloudCredentialReady === "function" && cloudCredentialReady()) ? "cloud" : "local",
        model: window.AISystem6RunReceipts?.servedModelFromResponse?.(data) || "",
        answerText: content,
      });
      if (recorded?.receiptId) window.AISystem6RunReceipts?.recordUserAction?.(recorded.receiptId, { action: "accept" });
    }
  } catch (error) {
    if (!isAbortError(error)) {
      console.error("Style check failed", error);
      // The exact findings needed no model, so they do not fall with it.
      renderStyleSheet(exactFindings, exactFindings.length ? "" : tr("style_check_failed"));
      setStatus(tr("style_check_failed"));
    }
  } finally {
    endLongTask(taskKey);
  }
}

function parseStyleFindings(raw: string): StyleFinding[] {
  const text = String(raw || "").trim();
  if (!text || /^(no style issues found|没有明显风格问题)/i.test(text)) return [];
  const cleanCell = (value: string | undefined, limit: number = 500) => String(value || "")
    .replace(/<br\s*\/?>/gi, "\n")
    .replace(/^["“”]+|["“”]+$/g, "")
    .trim()
    .slice(0, limit);
  const makeStyleFinding = (item: StyleFindingInput = {}): StyleFinding => ({
    location: cleanCell(item.location, 160),
    type: cleanCell(item.type || "style", 40),
    quote: cleanCell(item.quote, 500),
    problem: cleanCell(item.problem, 500),
    impact: cleanCell(item.impact, 500),
    suggestion: cleanCell(item.suggestion, 700),
    priority: cleanCell(item.priority, 40),
  });
  const tableRows = text
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter((line) => /^\|.+\|$/.test(line))
    .filter((line) => !/^\|\s*:?-{3,}:?\s*\|/.test(line))
    .filter((line) => !/\|\s*(location|位置)\s*\|\s*(type|类型)\s*\|/i.test(line));
  if (tableRows.length) {
    const cellsForRow = (row: string) => row
      .replace(/^\|/, "")
      .replace(/\|$/, "")
      .split("|")
      .map((cell) => cell.trim());
    return tableRows
      .map((row) => {
        const cells = cellsForRow(row);
        const [location, type, quote, problem, impact, suggestion, priority] = cells;
        return makeStyleFinding({ location, type, quote, problem, impact, suggestion, priority });
      })
      .filter((item) => item.quote && (item.problem || item.suggestion || item.impact))
      .slice(0, 8);
  }
  const sections = text
    .split(/\n(?=(?:#{2,3}\s+|(?:[-*]\s*)?(?:Type|类型|问题类型)\s*[:：]))/)
    .map((section) => section.trim())
    .filter(Boolean);
  const labelValue = (section: string, labels: string[]) => {
    const names = labels.map((label) => label.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")).join("|");
    const nextLabels = [
      "Location", "位置", "Type", "类型", "问题类型", "Quote", "原文", "引文",
      "Problem", "问题", "Impact", "影响", "Suggestion", "建议", "Priority", "优先级",
    ].map((label) => label.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")).join("|");
    const match = section.match(new RegExp(`(?:^|\\n)\\s*(?:[-*]\\s*)?(?:${names})\\s*[:：]\\s*([\\s\\S]*?)(?=\\n\\s*(?:[-*]\\s*)?(?:${nextLabels})\\s*[:：]|\\n#{2,3}\\s+|$)`, "i"));
    if (match?.[1]?.trim()) return match[1].trim();
    const lineMatch = section.match(new RegExp(`(?:^|\\n)\\s*(?:[-*]\\s*)?(?:${names})\\s*$\\n([\\s\\S]*?)(?=\\n\\s*(?:[-*]\\s*)?(?:${nextLabels})\\s*(?::|：)?\\s*$|\\n#{2,3}\\s+|$)`, "im"));
    return lineMatch?.[1]?.trim() || "";
  };
  const fallbackFindings = sections
    .map((section) => {
      const heading = section.match(/^#{2,3}\s+(.+)$/m)?.[1]?.trim()
        || (/原文|Quote|Problem|问题/.test(section) ? section.split(/\r?\n/)[0]?.trim() : "")
        || "";
      return makeStyleFinding({
        location: labelValue(section, ["Location", "位置"]),
        type: labelValue(section, ["Type", "类型", "问题类型"]) || heading || "style",
        quote: labelValue(section, ["Quote", "原文", "引文"]),
        problem: labelValue(section, ["Problem", "问题"]),
        impact: labelValue(section, ["Impact", "影响"]),
        suggestion: labelValue(section, ["Suggestion", "建议"]),
        priority: labelValue(section, ["Priority", "优先级"]),
      });
    })
    .filter((item) => item.quote && (item.problem || item.suggestion || item.impact))
    .slice(0, 8);
  if (fallbackFindings.length) return fallbackFindings;

  return [{
    location: "",
    type: currentLanguage === "zh" ? "未能结构化解析" : "Unstructured response",
    quote: text.slice(0, 500),
    problem: currentLanguage === "zh" ? "模型回复没有完全按表格或标签格式返回。" : "The model response did not follow the requested table or labeled format.",
    impact: "",
    suggestion: currentLanguage === "zh" ? "请参考下方原始回复，或重新运行风格检查。" : "Use the raw response below as guidance, or rerun the style check.",
    priority: currentLanguage === "zh" ? "可参考" : "can keep",
  }];
}

function renderStyleSheet(findings: StyleFinding[], message: string = ""): void {
  assignStyleSheetFindings( findings);
  updateReviewDeskStats?.();
  if (!styleSheetResultsEl) return;

  if (message) {
    paintDeskIsland("projectDiskEmpty", styleSheetResultsEl, {
      message: String(message),
      className: "empty-folder-note",
    });
    return;
  }
  if (!findings.length) {
    paintDeskIsland("projectDiskEmpty", styleSheetResultsEl, {
      message: String(tr("no_style_results")),
      className: "empty-folder-note",
    });
    return;
  }

  styleSheetResultsEl.innerHTML = findings.map((finding, index) => `
    <article class="style-note" data-style-index="${index}">
      <div class="style-note-type">${escapeHtml(finding.type)}</div>
      ${finding.location ? `<p><b>${escapeHtml(currentLanguage === "zh" ? "位置" : "Location")}</b><br>${escapeHtml(finding.location)}</p>` : ""}
      <p><b>${escapeHtml(tr("style_quote"))}</b><br>${escapeHtml(finding.quote)}</p>
      <p><b>${escapeHtml(tr("style_problem"))}</b><br>${escapeHtml(finding.problem)}</p>
      ${finding.impact ? `<p><b>${escapeHtml(currentLanguage === "zh" ? "影响" : "Impact")}</b><br>${escapeHtml(finding.impact)}</p>` : ""}
      <p><b>${escapeHtml(tr("style_suggestion"))}</b><br>${escapeHtml(finding.suggestion)}</p>
      ${finding.priority ? `<p><b>${escapeHtml(currentLanguage === "zh" ? "优先级" : "Priority")}</b><br>${escapeHtml(finding.priority)}</p>` : ""}
      <div class="button-row">
        <button class="btn mini-btn" type="button" data-style-jump="${index}">${escapeHtml(tr("style_jump"))}</button>
        <button class="btn mini-btn" type="button" data-style-copy="${index}">${escapeHtml(tr("style_copy"))}</button>
      </div>
    </article>
  `).join("");
}

export function jumpToStyleFinding(index: number): void {
  const finding = styleSheetFindings[index];
  if (!finding?.quote) return;
  const text = teachTextBodyInput.value;
  const startAt = Math.max(0, styleSheetSourceOffset);
  let start = text.indexOf(finding.quote, startAt);
  if (start < 0) start = text.indexOf(finding.quote);
  if (start < 0) {
    setStatus(tr("style_jump_missing"));
    return;
  }
  window.AISystem6WindowManager.openWindow("teachText");
  teachTextBodyInput.focus();
  teachTextBodyInput.selectionStart = start;
  teachTextBodyInput.selectionEnd = start + finding.quote.length;
  clearStatus();
}

export function copyStyleFinding(index: number): void {
  const finding = styleSheetFindings[index];
  if (!finding) return;
  const note = [
    finding.location ? `${currentLanguage === "zh" ? "位置" : "Location"}: ${finding.location}` : "",
    `${currentLanguage === "zh" ? "类型" : "Type"}: ${finding.type}`,
    `${tr("style_quote")}: ${finding.quote}`,
    `${tr("style_problem")}: ${finding.problem}`,
    finding.impact ? `${currentLanguage === "zh" ? "影响" : "Impact"}: ${finding.impact}` : "",
    `${tr("style_suggestion")}: ${finding.suggestion}`,
    finding.priority ? `${currentLanguage === "zh" ? "优先级" : "Priority"}: ${finding.priority}` : "",
  ].filter(Boolean).join("\n");
  setClipboard(note, tr("style_sheet"));
  navigator.clipboard?.writeText(note).catch(() => {});
  setStatus(tr("style_copied"));
}

export function clampPrintToAiText(text: string, limit: number = 28000): string {
  if (text.length <= limit) return text;
  const headLength = Math.floor(limit * 0.65);
  const tailLength = limit - headLength;
  return [
    text.slice(0, headLength),
    "",
    "[Middle of document omitted to fit the local model budget.]",
    "",
    text.slice(-tailLength),
  ].join("\n");
}

function printToAiTargetLimit(mode: string, hasSelection: boolean): number {
  if (hasSelection) return 8000;
  if (["summary", "keyPoints", "list", "table"].includes(mode)) return 12000;
  return 8000;
}

function printToAiRequestOptions(mode: string): { maxTokens: number; temperature: number; skipContext: boolean; taskKind: string; } {
  const maxTokensByMode = {
    describeChange: 650,
    proofread: 700,
    rewrite: 750,
    friendly: 650,
    professional: 650,
    concise: 450,
    summary: 260,
    keyPoints: 360,
    list: 420,
    table: 520,
  };
  return {
    maxTokens: (maxTokensByMode as Record<string, number>)[mode] || 900,
    temperature: mode === "praise" ? 0.75 : (["summary", "keyPoints", "list", "table", "proofread"].includes(mode) ? 0.2 : 0.35),
    skipContext: true,
    taskKind: `writing-tool-${mode}`,
  };
}

function writingToolsPromptRegistry() {
  return window.AISystem6WritingToolsPrompts || null;
}

function writingToolTextServiceContract({ directWrite = false } = {}) {
  const registry = writingToolsPromptRegistry();
  if (registry?.textServiceContract) {
    return registry.textServiceContract({ directWrite, language: currentLanguage });
  }
  return directWrite
    ? "Direct write-back mode: return only text that can be written into the document; do not add explanations."
    : "ClioTalk mode: do not claim the source text has already been edited.";
}

function writingToolLanguageRule() {
  return writingToolsPromptRegistry()?.languageRule?.({ language: currentLanguage })
    || `Language priority: explicit task requirements, source language, current default (${currentLanguage}).`;
}

function writingToolAnnotationOnly(mode: string, instruction: string): boolean {
  return ["describeChange", "transform"].includes(mode)
    && writingToolsPromptRegistry()?.annotationOnly?.(instruction) === true;
}

function writingToolChangeRoutingNote(instruction: string = ""): string {
  const registry = writingToolsPromptRegistry();
  if (registry?.changeRoutingNote) {
    return registry.changeRoutingNote(instruction, { language: currentLanguage });
  }
  return "";
}

function writingToolPromptId(mode: string): string {
  const ids = { describeChange: "describe-change", keyPoints: "key-points", reviewPraise: "review-praise" };
  return `writing-tools.${(ids as Record<string, string>)[mode] || mode}`;
}

/** The prompt file a writing tool runs, or the missing placeholder. */
type WritingToolPrompt = ReturnType<typeof resolveWritingToolPrompt>;

function resolveWritingToolPrompt(mode: string) {
  return window.AISystem6PromptFilesRuntime?.resolvePromptFile(writingToolPromptId(mode), activeProjectId, currentLanguage)
    || { status: "missing", source: null, path: "", body: "", hash: "" };
}

function writingToolTaskBody(mode: string, instruction: string = "", resolvedPrompt: WritingToolPrompt | null = null): string {
  const prompt = resolvedPrompt || resolveWritingToolPrompt(mode);
  const replacement = instruction || tr("describe_change_default");
  return String(prompt.body || "").replace("{{instruction}}", replacement);
}

function writingToolPromptUnavailable(resolvedPrompt: WritingToolPrompt | null): boolean {
  if (resolvedPrompt?.status === "disabled") {
    setStatus(tr("this_writing_tools_prompt_is_disabled"));
    return true;
  }
  if (resolvedPrompt?.status === "missing") {
    setStatus(tr("this_writing_tools_prompt_file_is"));
    return true;
  }
  return false;
}

function buildPrintToAiPrompt(mode: string, instruction: string = "", resolvedPrompt: WritingToolPrompt | null = null): string {
  const title = getTeachTextDocumentName();
  const rawBody = teachTextBodyInput.value.trim();
  const selection = teachTextBodyInput.value
    .slice(teachTextBodyInput.selectionStart || 0, teachTextBodyInput.selectionEnd || 0)
    .trim();
  const hasSelection = !!selection;
  const body = clampPrintToAiText(rawBody, hasSelection ? 2400 : printToAiTargetLimit(mode, false));
  const selectedText = selection ? `\n\nSELECTED PASSAGE:\n${clampPrintToAiText(selection, printToAiTargetLimit(mode, true))}` : "";
  const sourceText = `DOCUMENT TITLE:\n${title}\n\nDOCUMENT:\n${body}${selectedText}`;
  const targetRule = selection
    ? "Use SELECTED PASSAGE as the target text. Use DOCUMENT only for context."
    : "Use DOCUMENT as the target text.";

  const changeRouting = mode === "describeChange" ? writingToolChangeRoutingNote(instruction) : "";

  const systemIntro = mode === "praise"
    ? "你是一个温暖、具体、懂创作者心理的读者。"
    : "你是 AI System 6，通过 Ask ClioTalk 接收 TeachText 文档并给出写作帮助。";
  const systemGuard = mode === "praise"
    ? "结果留在 ClioTalk。只给真诚具体的欣赏，不批评，不重写，不泛泛而谈。"
    : "结果留在 ClioTalk。不要声称你已经直接修改了文档。";

  return [
    systemIntro,
    systemGuard,
    writingToolLanguageRule(),
    writingToolTextServiceContract({ directWrite: false }),
    targetRule,
    changeRouting,
    writingToolAnnotationOnly(mode, instruction) ? "只标问题：返回原文位置、问题和建议；不要替换全文或声称已修改原稿。" : "",
    "",
    `TASK:\n${writingToolTaskBody(mode, instruction, resolvedPrompt)}`,
    "",
    sourceText,
  ].join("\n");
}

function isWritingToolControl(element: HTMLElement): element is WritingToolControl {
  return element.tagName?.toLowerCase() === "textarea" || element.tagName?.toLowerCase() === "input";
}

function writingToolActiveTextControl(): WritingToolControl | null {
  const active = getActiveEditableElement?.();
  if (active && isWritingToolControl(active)) return active;

  const activeWin = document.querySelector<HTMLElement>(".window.is-active:not(.is-hidden)")?.dataset.window || "";
  const controlsByWindow = {
    teachText: teachTextBodyInput,
    questionSheet: questionSheetBodyInput,
    outline: outlineContentEl,
    sectionDrafts: draftBodyInput,
    assistant: promptInput,
    notePad: notePadTextInput,
    clipboard: clipboardTextInput,
    dictation: dictationCleanedInput || dictationRawInput,
  };
  const windowControl = (controlsByWindow as Record<string, WritingToolControl | undefined>)[activeWin];
  if (windowControl) return windowControl;

  // The menu's own isAvailable() (window-manager.js canUseWritingTools)
  // enables this whole family whenever TeachText holds a visible manuscript
  // body, regardless of which window last became .is-active — a menu click
  // can reach here without TeachText ever winning that race. A control the
  // menu already promised is usable must not come back empty-handed here;
  // fall back to the same document the availability check already found.
  const teachTextWin = document.querySelector('[data-window="teachText"]');
  const teachTextVisible = !!teachTextWin && !teachTextWin.classList.contains("is-hidden");
  if (teachTextVisible && teachTextBodyInput?.value?.trim() && isTeachTextManuscriptRole()) {
    return teachTextBodyInput;
  }
  return null;
}

function writingToolTarget(control: WritingToolControl, mode: string) {
  const value = String(control?.value || "");
  const start = Number(control?.selectionStart || 0);
  const end = Number(control?.selectionEnd || 0);
  const selection = start !== end ? value.slice(start, end) : "";
  const target = selection || value;
  return {
    append: ["summary", "keyPoints"].includes(mode),
    end,
    selection,
    start,
    target,
    value,
  };
}

function dispatchWritingToolInput(control: WritingToolControl): void {
  control.dispatchEvent(new Event("input", { bubbles: true }));
  if (control === teachTextBodyInput) {
    markTeachTextAiAssisted?.();
  } else if (control === outlineContentEl || control === draftBodyInput) {
    markTeachTextAiAssisted?.();
    window.AISystem6WritingFlow?.savePipelineData?.();
    if (control === draftBodyInput) updateDraftVoiceStats?.();
  } else if (control === questionSheetBodyInput) {
    window.AISystem6WritingFlow?.savePipelineData?.();
    window.AISystem6WritingFlow?.refreshTeachTextSurfacePreview?.("questionSheet");
  }
}

function applyWritingToolResult(control: WritingToolControl, target: ReturnType<typeof writingToolTarget>, result: string): boolean {
  const clean = stripRebuildMarkdownFence(String(result || "")).trim();
  if (!clean || control.value !== target.value || control.isConnected === false
    || control.readOnly === true || control.disabled === true) return false;

  if (target.append) {
    const insertionPoint = target.selection ? target.end : control.selectionEnd ?? control.value.length;
    const before = target.value.slice(0, insertionPoint).trimEnd();
    const after = target.value.slice(insertionPoint).trimStart();
    const separator = before ? "\n\n---\n\n" : "";
    AISystem6DeskUndo.replaceText(control, `${before}${separator}${clean}${after ? `\n\n${after}` : ""}`);
    const cursor = `${before}${separator}${clean}`.length;
    control.setSelectionRange?.(cursor, cursor);
  } else if (target.selection) {
    AISystem6DeskUndo.replaceText(control, `${target.value.slice(0, target.start)}${clean}${target.value.slice(target.end)}`);
    control.setSelectionRange?.(target.start, target.start + clean.length);
  } else {
    AISystem6DeskUndo.replaceText(control, clean);
    control.setSelectionRange?.(0, clean.length);
  }

  control.focus();
  dispatchWritingToolInput(control);
  return true;
}

function buildDirectWritingToolPrompt(mode: string, sourceText: string, instruction: string = "", resolvedPrompt: WritingToolPrompt | null = null): string {
  const changeRouting = mode === "describeChange" ? writingToolChangeRoutingNote(instruction) : "";
  const writeBackRule = ["summary", "keyPoints"].includes(mode)
    ? "只返回要插入的文本，不要解释。"
    : "只返回可替换原文的文本，不要解释。";
  return [
    "你是 AI System 6 的写作工具，正在直接处理用户当前输入框里的文本。",
    writingToolLanguageRule(),
    writingToolTextServiceContract({ directWrite: true }),
    "如果是改写、润色或续写，源文里的 AI 腔套话不要照搬；要换成具体平实的说法，不要编造事实。",
    changeRouting,
    writeBackRule,
    "",
    `TASK:\n${writingToolTaskBody(mode, instruction, resolvedPrompt)}`,
    "",
    `TARGET TEXT:\n${clampPrintToAiText(sourceText, printToAiTargetLimit(mode, false))}`,
  ].join("\n");
}

async function runDirectWritingTool(mode: string): Promise<void> {
  const control = writingToolActiveTextControl();
  if (!control) {
    setStatus(tr("writing_tool_no_input"));
    return;
  }

  const target = writingToolTarget(control, mode);
  if (!target.target.trim()) {
    setStatus(tr("writing_tool_no_input"));
    control.focus();
    return;
  }

  const invocationProjectId = activeProjectId;
  const invocationTabId = control === teachTextBodyInput && typeof loadedTeachTextTabId === "function" ? loadedTeachTextTabId() : null;
  const resolvedPrompt = resolveWritingToolPrompt(mode);
  if (writingToolPromptUnavailable(resolvedPrompt)) return;

  let instruction = "";
  if (mode === "describeChange" || mode === "transform") {
    const rawInstruction = await showInputDialog({
      message: tr("describe_change_prompt"),
      defaultValue: tr("describe_change_default"),
    });
    instruction = typeof rawInstruction === "string" ? rawInstruction : "";
    if (!instruction.trim()) return;
  }

  if (activeProjectId !== invocationProjectId || control.value !== target.value || control.isConnected === false
    || control.readOnly === true || control.disabled === true
    || (invocationTabId !== null && loadedTeachTextTabId() !== invocationTabId)) return;
  if (writingToolAnnotationOnly(mode, instruction)) {
    const context = { text: target.target };
    const hiddenPrompt = buildSelectionToAiPrompt(mode, context, instruction.trim(), resolvedPrompt);
    await sendPrintToAiRequest(mode, instruction.trim(), hiddenPrompt, "", resolvedPrompt);
    return;
  }
  if (!beginLongTask("writing-tool", tr("writing_tool_running"))) return;
  const invocationSignal = getLongTaskSignal();
  const canAdopt = () => !invocationSignal?.aborted && activeProjectId === invocationProjectId
    && control.isConnected !== false && control.readOnly !== true && control.disabled !== true
    && control.value === target.value
    && (invocationTabId === null || loadedTeachTextTabId() === invocationTabId);
  let result = "";
  let failure = "";
  try {
    const prompt = buildDirectWritingToolPrompt(mode, target.target, instruction.trim(), resolvedPrompt);
    window.AISystem6PromptFilesRuntime?.recordPromptRun(activeProjectId, writingToolPromptId(mode), resolvedPrompt);
    window.AISystem6DeskState?.saveDeskState?.();
    const response = await fetchModelPayload({
      model: getLocalModelRequestName(),
      messages: withMarkdownModelMessages([{ role: "user", content: prompt }]),
      temperature: printToAiRequestOptions(mode).temperature,
      max_tokens: printToAiRequestOptions(mode).maxTokens,
      ai_system6_task_kind: printToAiRequestOptions(mode).taskKind,
    }, invocationSignal);
    const data = await readChatJson(response);
    result = stripRebuildMarkdownFence(data?.choices?.[0]?.message?.content || "").trim();
  } catch (error) {
    // A model failure used to reach the console and nowhere else, and the
    // line below then wiped the "Working..." receipt: the tool that failed
    // and the tool that is broken looked the same. praiseReviewDeskText()
    // in this same file already answers a failure this way.
    if (!isAbortError(error)) {
      console.error("Writing tool failed", error);
      failure = friendlyErrorDetail(error);
    }
  } finally {
    if (getLongTaskSignal() === invocationSignal) endLongTask("writing-tool");
  }

  if (!canAdopt()) return;
  if (!result) {
    if (failure) setStatus(failure);
    else clearStatus();
    return;
  }

  const preview = clipContextContent(result, 1600);
  const confirmKey = target.append ? "writing_tool_insert_confirm" : "writing_tool_replace_confirm";
  const confirm = await showSystemModal(tr(confirmKey, preview), "confirm");
  if (confirm !== "yes") {
    clearStatus();
    return;
  }

  if (canAdopt() && applyWritingToolResult(control, target, result)) {
    setStatus(tr("writing_tool_applied"));
  }
}

function buildSelectionToAiPrompt(mode: string, context: SelectionTextContext, instruction: string = "", resolvedPrompt: WritingToolPrompt | null = null): string {
  const label = window.AISystem6SelectionServices.selectionLabelForContext(context) || tr("selection_services");
  const selectedText = clampPrintToAiText(context.text, printToAiTargetLimit(mode, true));
  const contextText = sourceContextText(context);
  const changeRouting = mode === "describeChange" ? writingToolChangeRoutingNote(instruction) : "";
  return [
    "你是 AI System 6 的 Ask ClioTalk 选区服务。",
    "只在 ClioTalk 中回答，不要声称已经编辑来源文本；修改结果要方便直接粘贴。",
    writingToolLanguageRule(),
    writingToolTextServiceContract({ directWrite: false }),
    "把 SELECTED PASSAGE 作为目标文本，CONTEXT 只作背景参考。",
    changeRouting,
    writingToolAnnotationOnly(mode, instruction) ? "只标问题：返回原文位置、问题和建议；不要替换全文或声称已修改原稿。" : "",
    "",
    `TASK:\n${writingToolTaskBody(mode, instruction, resolvedPrompt)}`,
    "",
    `SOURCE:\n${label}`,
    "",
    `SELECTED PASSAGE:\n${selectedText}`,
    contextText ? `\nCONTEXT:\n${clampPrintToAiText(contextText, 2200)}` : "",
  ].filter(Boolean).join("\n");
}

async function sendPrintToAiRequest(mode: string, publicRequest: string, hiddenPrompt: string, sourceWindowName: string | null, resolvedPrompt: WritingToolPrompt | null = null): Promise<void> {
  if (activeAbortController) {
    // One model task at a time is the rule; being ignored is not how to say
    // so. beginLongTask() already answers this exact question in words, and
    // this path returned in silence, which reads as a broken command.
    setStatus(tr("task_already_running", localModelState.task || tr("working_locally")));
    return;
  }
  const invocationProjectId = activeProjectId;
  await openAssistantAvoidingWindow(sourceWindowName);
  if (activeProjectId !== invocationProjectId || activeAbortController) return;
  addMessage("user", publicRequest);
  const pendingMessage = createPendingMessage();
  startWaitCycle(pendingMessage);

  const invocationController = new AbortController();
  assignActiveAbortController( invocationController);
  setComposerBusy(true);
  setStatus(tr("thinking"));

  try {
    window.AISystem6PromptFilesRuntime?.recordPromptRun(activeProjectId, writingToolPromptId(mode), resolvedPrompt);
    window.AISystem6DeskState?.saveDeskState?.();
    updatePendingMessage(pendingMessage, 1, `${tr("consulting_model")}.`);
    const assistantText = await sendToLmStudio(hiddenPrompt, invocationController.signal, printToAiRequestOptions(mode));
    if (invocationController.signal.aborted || activeProjectId !== invocationProjectId) {
      resolvePendingStatus(pendingMessage, tr("stopped"));
      return;
    }
    updatePendingMessage(pendingMessage, 2, `${tr("typesetting_reply")}.`);
    conversation.push({ role: "user", content: publicRequest });
    conversation.push({ role: "assistant", content: assistantText });
    resolvePendingMessage(pendingMessage, "assistant", assistantText);
    clearStatus();
  } catch (error) {
    if ((error as { name?: string }).name === "AbortError") {
      resolvePendingStatus(pendingMessage, tr("stopped"));
    } else {
      resolvePendingStatus(pendingMessage, friendlyErrorDetail(error));
    }
  } finally {
    if (activeAbortController === invocationController) {
      stopWaitCycle();
      assignActiveAbortController( null);
      setComposerBusy(false);
    }
  }
}

function isSelectionTextContext(context: Record<string, unknown> | null | undefined): context is SelectionTextContext {
  return typeof context?.text === "string" && context.text !== "";
}

async function printSelectionToAi(mode: string, context: Record<string, unknown> | null, resolvedPrompt: WritingToolPrompt | null = null): Promise<boolean> {
  if (!isSelectionTextContext(context)) return false;
  let instruction = "";
  if (mode === "describeChange" || mode === "transform") {
    const rawInstruction = await showInputDialog({
      message: tr("describe_change_prompt"),
      defaultValue: tr("describe_change_default"),
    });
    instruction = typeof rawInstruction === "string" ? rawInstruction : "";
    if (!instruction.trim()) return true;
  }

  const taskLabel = tr(mode === "keyPoints" ? "key_points" : mode);
  const sourceLabel = window.AISystem6SelectionServices.selectionLabelForContext(context) || tr("selection_services");
  const publicRequest = tr("print_selection_to_ai_request", taskLabel, sourceLabel);
  const hiddenPrompt = buildSelectionToAiPrompt(mode, context, instruction.trim(), resolvedPrompt);
  await sendPrintToAiRequest(mode, publicRequest, hiddenPrompt, sourceWindowForAssistantContext(context), resolvedPrompt);
  return true;
}

export async function printTeachTextToAi(mode: string): Promise<void> {
  if (mode !== "praise" && mode !== "critique" && mode !== "digest" && mode !== "continue") {
    await runDirectWritingTool(mode);
    return;
  }

  const resolvedPrompt = resolveWritingToolPrompt(mode);
  if (writingToolPromptUnavailable(resolvedPrompt)) return;

  const selectionContext = window.AISystem6SelectionServices.getSelectionServiceContext() || lastSelectionServiceContext;
  if (selectionContext?.text && await printSelectionToAi(mode, selectionContext, resolvedPrompt)) return;

  const body = teachTextBodyInput.value.trim();
  if (!body) {
    setStatus(tr("print_to_ai_empty"));
    window.AISystem6WindowManager.openWindow("teachText");
    return;
  }

  // Only praise/critique/digest/continue reach here (the rest went to
  // runDirectWritingTool above), so the two mode checks below never match;
  // they are kept as written and compared as plain strings.
  let instruction = "";
  if ((mode as string) === "describeChange" || (mode as string) === "transform") {
    const rawInstruction = await showInputDialog({
      message: tr("describe_change_prompt"),
      defaultValue: tr("describe_change_default"),
    });
    instruction = typeof rawInstruction === "string" ? rawInstruction : "";
    if (!instruction.trim()) return;
  }

  const title = getTeachTextDocumentName();
  const taskLabel = tr((mode as string) === "keyPoints" ? "key_points" : mode);
  const publicRequest = tr("print_to_ai_request", taskLabel, title);
  const hiddenPrompt = buildPrintToAiPrompt(mode, instruction.trim(), resolvedPrompt);
  await sendPrintToAiRequest(mode, publicRequest, hiddenPrompt, "teachText", resolvedPrompt);
}

export async function praiseReviewDeskText() {
  const currentSection = currentReviewDeskSectionBlock() || null;
  const sectionText = (currentSection?.text || reviewDeskBodyInput?.value || "").trim();
  const fullContext = (teachTextBodyInput?.value || reviewDeskBodyInput?.value || "").trim();
  if (!sectionText) {
    setStatus(tr("print_to_ai_empty"));
    window.AISystem6WindowManager.openWindow("reviewDesk");
    return;
  }
  if (activeAbortController) {
    // Same silence as sendPrintToAiRequest above, same answer.
    setStatus(tr("task_already_running", localModelState.task || tr("working_locally")));
    return;
  }
  const resolvedPrompt = resolveWritingToolPrompt("reviewPraise");
  if (writingToolPromptUnavailable(resolvedPrompt)) return;
  setReviewDeskMode("facts");
  clearReviewFeedbackSlot("facts", currentLanguage === "zh" ? "正在写夸夸我..." : "Writing encouragement...");
  const praiseController = new AbortController();
  assignActiveAbortController( praiseController);
  setStatus(tr("writing_encouragement"));
  try {
    const prompt = [
      writingToolTaskBody("reviewPraise", "", resolvedPrompt),
      "",
      `CURRENT SECTION${currentSection?.title ? `: ${currentSection.title}` : ""}:`,
      clampPrintToAiText(sectionText, 4200),
      "",
      "WHOLE MANUSCRIPT CONTEXT:",
      clampPrintToAiText(fullContext, 9000),
    ].join("\n");
    window.AISystem6PromptFilesRuntime?.recordPromptRun(activeProjectId, writingToolPromptId("reviewPraise"), resolvedPrompt);
    window.AISystem6DeskState?.saveDeskState?.();
    const praise = await sendToLmStudio(prompt, praiseController.signal, printToAiRequestOptions("praise"));
    appendReviewFeedbackToBody([
      currentLanguage === "zh" ? "## 夸夸我" : "## Encouragement",
      "",
      praise.trim(),
    ].join("\n"));
    // A persistent receipt, not a self-erasing one: the praise lives in the
    // Review Desk body, and the status line says where it went (the same
    // grammar as copied_selection/cut_selection).
    setStatus(tr("praise_appended"));
  } catch (error) {
    if ((error as { name?: string }).name !== "AbortError") setStatus(friendlyErrorDetail(error));
  } finally {
    assignActiveAbortController( null);
  }
}

export async function reviewSectionAsMingming() {
  await window.AISystem6LazyLoader.ensureMingmingLensModule();
  const currentSection = currentReviewDeskSectionBlock() || null;
  const sectionText = (currentSection?.text || reviewDeskBodyInput?.value || "").trim();
  const fullContext = (teachTextBodyInput?.value || reviewDeskBodyInput?.value || "").trim();
  if (!sectionText) {
    setStatus(tr("print_to_ai_empty"));
    window.AISystem6WindowManager.openWindow("reviewDesk");
    return;
  }
  const runningLabel = currentLanguage === "zh" ? "正在代入读者视角..." : "Reviewing as the Reader...";
  if (!beginLongTask("mingming-review-section", runningLabel)) return;
  setReviewDeskMode("mingming");
  clearReviewFeedbackSlot("mingming", runningLabel);
  openReviewDesk("mingming");
  try {
    // The style contract is a lazy module: load it before the prompt is built.
    if (typeof window.AISystem6LazyLoader?.ensureMingmingLensModule === "function") await window.AISystem6LazyLoader.ensureMingmingLensModule();
    const prompt = buildMingmingReviewPrompt({
      language: currentLanguage,
      sectionText: clampPrintToAiText(sectionText, 5200),
      fullContext: clampPrintToAiText(fullContext, 9000),
    });

    const response = await fetchModelPayload({
      model: getLocalModelRequestName(),
      messages: withMarkdownModelMessages([{ role: "user", content: prompt }]),
      temperature: 0.3,
      max_tokens: 2200,
      ai_system6_task_kind: "critique",
      stream: false,
    }, getLongTaskSignal());
    const data = await readChatJson(response);
    const content = stripRebuildMarkdownFence(data?.choices?.[0]?.message?.content || "").trim();
    appendReviewFeedbackToBody(content || (currentLanguage === "zh" ? "没有明显的铭铭视角问题。" : "No obvious Mingming-perspective issues found."));
    clearStatus();
  } catch (error) {
    if (!isAbortError(error)) {
      const message = friendlyErrorDetail(error);
      if (claimResultsEl) claimResultsEl.innerHTML = html`<div class="empty-folder-note">${message}</div>`;
      setStatus(message);
    }
  } finally {
    endLongTask("mingming-review-section");
  }
}

function systemFolderDocumentTitleKey(documentKey: string): string {
  return ({
    readMe: "read_me",
    flow: "flow_readme",
    memory: "memory_readme",
    shared: "shared_readme",
  } as Record<string, string>)[documentKey] || "read_me";
}

export async function openSystemFolderDocument(documentKey: string = "readMe"): Promise<void> {
  const documents = await ensureWritingFlowHelpData();
  // The help data's index signature also covers its render() function; read
  // as a document it has no language entries, exactly like the {} fallback.
  const helpEntry = documents[documentKey] || documents.readMe || {};
  const document: Record<string, string> = typeof helpEntry === "function" ? {} : helpEntry;
  const title = tr(systemFolderDocumentTitleKey(documentKey));
  const body = typeof documents.render === "function"
    ? documents.render(documentKey, currentLanguage)
    : document[currentLanguage] || document.en || "";
  assignSelectedChatFileId( null);
  openTeachTextStateInTab({
    title,
    backing: { type: "systemHelp", id: documentKey, locale: currentLanguage },
    state: {
      name: title,
      folder: tr("system_folder"),
      body,
      statusKey: "viewing_help",
    },
    helpDocument: true,
    preview: true,
  });
}

async function openWritingFlowHelp() {
  return openSystemFolderDocument("flow");
}

// Translation's coordination surface (P4 pre-B/B6): language detection, the
// target/model the TeachText controls read, and the two long-running commands.
window.AISystem6Translation = Object.freeze({
  detectTextLanguage,
  currentTranslationModel,
  formatTranslationMeta,
  getTeachTextTranslationTarget,
  getTranslationTargetForUi,
  getTeachTextSelectionInfo,
  translateTeachTextDocument,
  runTeachTextStyleCheck,
});
export function assignSelectedStyleSectionIndex(value: typeof selectedStyleSectionIndex) {
  selectedStyleSectionIndex = value;
  return value;
}

exposeDeskGlobals({
  get selectedStyleSectionIndex() { return selectedStyleSectionIndex; },
  set selectedStyleSectionIndex(value: number) { selectedStyleSectionIndex = value; },
  languageDisplayName,
  updateTeachTextTranslateButton,
  translateTextWithLocalModel,
});
