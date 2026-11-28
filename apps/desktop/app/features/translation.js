// @ts-check
(() => {
  // Names other files still read as bare globals (see types/seam-exports.d.ts).
  const seamBind = /** @type {any} */ (window).AISystem6SeamHoist ? /** @type {any} */ (window).AISystem6SeamHoist.bind : (/** @type {string} */ name, /** @type {Function} */ fn) => { /** @type {any} */ (window)[name] = fn; };
  Object.defineProperty(window, "selectedStyleSectionIndex", { get: () => selectedStyleSectionIndex, set: (value) => { selectedStyleSectionIndex = value; }, configurable: true });
  seamBind("languageDisplayName", languageDisplayName);
  seamBind("updateTeachTextTranslateButton", updateTeachTextTranslateButton);
  seamBind("translateTextWithLocalModel", translateTextWithLocalModel);
  seamBind("jumpToStyleFinding", jumpToStyleFinding);
  seamBind("copyStyleFinding", copyStyleFinding);
  seamBind("clampPrintToAiText", clampPrintToAiText);
  seamBind("printTeachTextToAi", printTeachTextToAi);
  seamBind("praiseReviewDeskText", praiseReviewDeskText);
  seamBind("reviewSectionAsMingming", reviewSectionAsMingming);
  seamBind("openSystemFolderDocument", openSystemFolderDocument);
// Feature module: translation.

// Loaded before app.js as a classic script; shares the AI System 6 global scope.


let selectedStyleSectionIndex = 0;


/**
 * @param {any} [text]
 * @returns {any}
 */
function detectTextLanguage(text) {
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

/**
 * @param {any} [text]
 * @returns {any}
 */
function looksTranslationHostile(text) {
  const lines = text.split(/\n+/).map((/** @type {any} */ line) => line.trim()).filter(Boolean);
  const sample = text.slice(0, 2000);
  const urlOrPathMatches = sample.match(/(https?:\/\/|\/[\w.-]+\/|[A-Za-z]:\\|\.\/|\.\.\/|[\w.-]+\.(js|ts|tsx|jsx|json|md|css|html|py|rb|go|rs|sh|zsh)\b)/g) || [];
  const codeMarks = sample.match(/(```|=>|::|{|}|\bconst\b|\blet\b|\bfunction\b|\bclass\b|\bimport\b|\bexport\b|npm\s+|git\s+|curl\s+)/g) || [];
  const symbolCount = (sample.match(/[{}[\]<>:=|\\/_$#@]/g) || []).length;
  const letterCount = (sample.match(/[\u3400-\u9fffA-Za-z]/g) || []).length || 1;
  const mostlyCommands = lines.length > 0 && lines.length <= 4 && lines.every((/** @type {any} */ line) => /^(npm|pnpm|yarn|git|curl|node|python|python3|cd|mkdir|rm|cp|mv|ls|cat|rg)\b/.test(line));

  return mostlyCommands
    || urlOrPathMatches.length >= 2
    || codeMarks.length >= 3
    || symbolCount / letterCount > 0.65;
}

/**
 * @param {any} [language]
 * @returns {any}
 */
function languageDisplayName(language) {
  if (language === "zh") return currentLanguage === "zh" ? "中文" : "Chinese";
  if (language === "en") return currentLanguage === "zh" ? "英文" : "English";
  return language || "";
}

function currentTranslationModel() {
  return getLocalModelDisplayName();
}

/**
 * @param {any} [targetLanguage]
 * @param {any} [createdAt]
 * @param {any} [source]
 * @param {any} [model]
 * @returns {any}
 */
function formatTranslationMeta(targetLanguage, createdAt = new Date().toISOString(), source = "", model = "") {
  const timestamp = createdAt ? new Date(createdAt).toLocaleString() : new Date().toLocaleString();
  return [tr("translation_label"), languageDisplayName(targetLanguage), timestamp, source, model || currentTranslationModel()].filter(Boolean).join(" · ");
}

/**
 * @param {any} [text]
 * @returns {any}
 */
function getTeachTextTranslationTarget(text) {
  return getTranslationTargetForUi(text);
}

/**
 * @param {any} [text]
 * @returns {any}
 */
function getTranslationTargetForUi(text) {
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

function updateTeachTextTranslateButton() {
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

/**
 * @param {any} [name]
 * @param {any} [targetLanguage]
 * @returns {any}
 */
function translatedDocumentName(name, targetLanguage) {
  const baseName = (name || tr("untitled")).trim() || tr("untitled");
  const suffix = targetLanguage === "zh" ? "中文译本" : "English Translation";
  return `${baseName} ${suffix}`;
}

/**
 * @param {any} [text]
 * @param {any} [maxLength]
 * @returns {any}
 */
function splitTranslationChunks(text, maxLength = TRANSLATION_CHUNK_MAX_LENGTH) {
  const source = String(text || "");
  if (source.length <= maxLength) return [source];

  const blocks = source.split(/(\n{2,})/);
  /** @type {any[]} */
  const chunks = [];
  let current = "";

  blocks.forEach((/** @type {any} */ block) => {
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

/**
 * @param {any} [text]
 * @param {any} [targetLanguage]
 * @param {any} [options]
 * @param {any} [chunkIndex]
 * @param {any} [totalChunks]
 * @returns {Promise<any>}
 */
async function translateTextChunkWithRetry(text, targetLanguage, options, chunkIndex, totalChunks) {
  const attempts = 2;
  /** @type {any} */
  let lastError = null;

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

  throw new Error(tr("translation_chunk_failed", chunkIndex + 1, totalChunks, lastError?.message || "Unknown error"));
}

/** @param {any} text @param {any} targetLanguage @param {{ preserveMarkdown?: boolean, title?: string, chunk?: boolean, onProgress?: ((text: any) => void) | null }} [options] @returns {Promise<any>} */
async function translateTextWithLocalModel(text, targetLanguage, { preserveMarkdown = true, title = "", chunk = true, onProgress = null } = {}) {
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
    /** @type {any[]} */
    const translatedChunks = [];
    for (let index = 0; index < chunks.length; index += 1) {
      const translatedChunk = await translateTextChunkWithRetry(chunks[index], targetLanguage, {
        preserveMarkdown,
        title,
        onProgress: (/** @type {any} */ partial) => {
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

/** @param {any} text @param {any} targetLanguage @param {{ preserveMarkdown?: boolean, title?: string, onProgress?: ((text: any) => void) | null }} [options] @returns {Promise<any>} */
async function translateTextDirectWithLocalModel(text, targetLanguage, { preserveMarkdown = true, title = "", onProgress = null } = {}) {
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
    selectedChatFileId = file.id;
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

/**
 * @param {any} [selection]
 * @param {any} [targetLanguage]
 * @returns {Promise<any>}
 */
async function translateTeachTextSelection(selection, targetLanguage) {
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
// (packages/desk-islands/src/windows/review-desk/). selectedStyleSectionIndex
// stays here: this file's checks and the working session read and set it.

/**
 * @param {{ sectionOnly?: boolean, fullDocument?: boolean }} [options]
 * @returns {Promise<any>}
 */
async function runTeachTextStyleCheck(options = {}) {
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
  const body = (sectionOnly ? section.text : hasSelection ? fullText.slice(selectionStart, selectionEnd) : fullText).trim();
  if (!body) {
    setStatus(tr("teachtext_empty"));
    return;
  }

  const taskKey = sectionOnly ? "style-check-section" : "style-check";
  const checkingMessage = sectionOnly ? tr("checking_style_section", section.title) : tr("checking_style");
  if (!beginLongTask(taskKey, checkingMessage)) return;
  openReviewDesk("style");

  // The writer's own hard rules, checked exactly. These are rendered before
  // the model is asked anything and they survive its failure: a word the
  // writer said not to use either appears in the text or it does not, and
  // that answer should not depend on a round trip.
  const sheetMarkdown = getActiveProject()?.questionSheet || "";
  const exactFindings = outputRuleBreaches(questionSheetQuotedRules(sheetMarkdown), body)
    .map((/** @type {any} */ breach) => ({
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
    const scope = sectionOnly ? `selected TeachText section "${section.title}"` : "text";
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
      styleSheetSourceOffset = sectionOnly ? section.offset : hasSelection ? selectionStart : 0;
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

/**
 * @param {any} [raw]
 * @returns {any}
 */
function parseStyleFindings(raw) {
  const text = String(raw || "").trim();
  if (!text || /^(no style issues found|没有明显风格问题)/i.test(text)) return [];
  /** @param {any} value @param {number} [limit] */
  const cleanCell = (value, limit = 500) => String(value || "")
    .replace(/<br\s*\/?>/gi, "\n")
    .replace(/^["“”]+|["“”]+$/g, "")
    .trim()
    .slice(0, limit);
  /** @param {any} [item] @returns {any} */
  const makeStyleFinding = (item = {}) => ({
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
    .map((/** @type {any} */ line) => line.trim())
    .filter((/** @type {any} */ line) => /^\|.+\|$/.test(line))
    .filter((/** @type {any} */ line) => !/^\|\s*:?-{3,}:?\s*\|/.test(line))
    .filter((/** @type {any} */ line) => !/\|\s*(location|位置)\s*\|\s*(type|类型)\s*\|/i.test(line));
  if (tableRows.length) {
    const cellsForRow = (/** @type {any} */ row) => row
      .replace(/^\|/, "")
      .replace(/\|$/, "")
      .split("|")
      .map((/** @type {any} */ cell) => cell.trim());
    return tableRows
      .map((/** @type {any} */ row) => {
        const cells = cellsForRow(row);
        const [location, type, quote, problem, impact, suggestion, priority] = cells;
        return makeStyleFinding({ location, type, quote, problem, impact, suggestion, priority });
      })
      .filter((/** @type {any} */ item) => item.quote && (item.problem || item.suggestion || item.impact))
      .slice(0, 8);
  }
  const sections = text
    .split(/\n(?=(?:#{2,3}\s+|(?:[-*]\s*)?(?:Type|类型|问题类型)\s*[:：]))/)
    .map((/** @type {any} */ section) => section.trim())
    .filter(Boolean);
  const labelValue = (/** @type {any} */ section, /** @type {any} */ labels) => {
    const names = labels.map((/** @type {any} */ label) => label.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")).join("|");
    const nextLabels = [
      "Location", "位置", "Type", "类型", "问题类型", "Quote", "原文", "引文",
      "Problem", "问题", "Impact", "影响", "Suggestion", "建议", "Priority", "优先级",
    ].map((/** @type {any} */ label) => label.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")).join("|");
    const match = section.match(new RegExp(`(?:^|\\n)\\s*(?:[-*]\\s*)?(?:${names})\\s*[:：]\\s*([\\s\\S]*?)(?=\\n\\s*(?:[-*]\\s*)?(?:${nextLabels})\\s*[:：]|\\n#{2,3}\\s+|$)`, "i"));
    if (match?.[1]?.trim()) return match[1].trim();
    const lineMatch = section.match(new RegExp(`(?:^|\\n)\\s*(?:[-*]\\s*)?(?:${names})\\s*$\\n([\\s\\S]*?)(?=\\n\\s*(?:[-*]\\s*)?(?:${nextLabels})\\s*(?::|：)?\\s*$|\\n#{2,3}\\s+|$)`, "im"));
    return lineMatch?.[1]?.trim() || "";
  };
  const fallbackFindings = sections
    .map((/** @type {any} */ section) => {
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
    .filter((/** @type {any} */ item) => item.quote && (item.problem || item.suggestion || item.impact))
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

/**
 * @param {any} [findings]
 * @param {any} [message]
 * @returns {any}
 */
function renderStyleSheet(findings, message = "") {
  styleSheetFindings = findings;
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

  styleSheetResultsEl.innerHTML = findings.map((/** @type {any} */ finding, /** @type {any} */ index) => `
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

/**
 * @param {any} [index]
 * @returns {any}
 */
function jumpToStyleFinding(index) {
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

/**
 * @param {any} [index]
 * @returns {any}
 */
function copyStyleFinding(index) {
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

/**
 * @param {any} [text]
 * @param {any} [limit]
 * @returns {any}
 */
function clampPrintToAiText(text, limit = 28000) {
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

/**
 * @param {any} [mode]
 * @param {any} [hasSelection]
 * @returns {any}
 */
function printToAiTargetLimit(mode, hasSelection) {
  if (hasSelection) return 8000;
  if (["summary", "keyPoints", "list", "table"].includes(mode)) return 12000;
  return 8000;
}

/**
 * @param {any} [mode]
 * @returns {any}
 */
function printToAiRequestOptions(mode) {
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
    maxTokens: /** @type {Record<string, number>} */ (maxTokensByMode)[mode] || 900,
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

/**
 * @param {any} [mode]
 * @param {any} [instruction]
 * @returns {any}
 */
function writingToolAnnotationOnly(mode, instruction) {
  return ["describeChange", "transform"].includes(mode)
    && writingToolsPromptRegistry()?.annotationOnly?.(instruction) === true;
}

/**
 * @param {any} [instruction]
 * @returns {any}
 */
function writingToolChangeRoutingNote(instruction = "") {
  const registry = writingToolsPromptRegistry();
  if (registry?.changeRoutingNote) {
    return registry.changeRoutingNote(instruction, { language: currentLanguage });
  }
  return "";
}

/**
 * @param {any} [mode]
 * @returns {any}
 */
function writingToolPromptId(mode) {
  const ids = { describeChange: "describe-change", keyPoints: "key-points", reviewPraise: "review-praise" };
  return `writing-tools.${/** @type {Record<string, string>} */ (ids)[mode] || mode}`;
}

/**
 * @param {any} [mode]
 * @returns {any}
 */
function resolveWritingToolPrompt(mode) {
  return window.AISystem6PromptFilesRuntime?.resolvePromptFile(writingToolPromptId(mode), activeProjectId, currentLanguage)
    || { status: "missing", source: null, path: "", body: "", hash: "" };
}

/**
 * @param {any} [mode]
 * @param {any} [instruction]
 * @param {any} [resolvedPrompt]
 * @returns {any}
 */
function writingToolTaskBody(mode, instruction = "", resolvedPrompt = null) {
  const prompt = resolvedPrompt || resolveWritingToolPrompt(mode);
  const replacement = instruction || tr("describe_change_default");
  return String(prompt.body || "").replace("{{instruction}}", replacement);
}

/**
 * @param {any} [resolvedPrompt]
 * @returns {any}
 */
function writingToolPromptUnavailable(resolvedPrompt) {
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

/**
 * @param {any} [mode]
 * @param {any} [instruction]
 * @param {any} [resolvedPrompt]
 * @returns {any}
 */
function buildPrintToAiPrompt(mode, instruction = "", resolvedPrompt = null) {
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

function writingToolActiveTextControl() {
  const active = getActiveEditableElement?.();
  if (active && (active.tagName?.toLowerCase() === "textarea" || active.tagName?.toLowerCase() === "input")) return active;

  const activeWin = /** @type {any} */ (document.querySelector(".window.is-active:not(.is-hidden)"))?.dataset.window || "";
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
  if (/** @type {Record<string, any>} */ (controlsByWindow)[activeWin]) return /** @type {Record<string, any>} */ (controlsByWindow)[activeWin];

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

/**
 * @param {any} [control]
 * @param {any} [mode]
 * @returns {any}
 */
function writingToolTarget(control, mode) {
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

/**
 * @param {any} [control]
 * @returns {any}
 */
function dispatchWritingToolInput(control) {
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

/**
 * @param {any} [control]
 * @param {any} [target]
 * @param {any} [result]
 * @returns {any}
 */
function applyWritingToolResult(control, target, result) {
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

/**
 * @param {any} [mode]
 * @param {any} [sourceText]
 * @param {any} [instruction]
 * @param {any} [resolvedPrompt]
 * @returns {any}
 */
function buildDirectWritingToolPrompt(mode, sourceText, instruction = "", resolvedPrompt = null) {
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

/**
 * @param {any} [mode]
 * @returns {Promise<any>}
 */
async function runDirectWritingTool(mode) {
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
    instruction = await showInputDialog({
      message: tr("describe_change_prompt"),
      defaultValue: tr("describe_change_default"),
    }) || "";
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

/**
 * @param {any} [mode]
 * @param {any} [context]
 * @param {any} [instruction]
 * @param {any} [resolvedPrompt]
 * @returns {any}
 */
function buildSelectionToAiPrompt(mode, context, instruction = "", resolvedPrompt = null) {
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

/**
 * @param {any} [mode]
 * @param {any} [publicRequest]
 * @param {any} [hiddenPrompt]
 * @param {any} [sourceWindowName]
 * @param {any} [resolvedPrompt]
 * @returns {Promise<any>}
 */
async function sendPrintToAiRequest(mode, publicRequest, hiddenPrompt, sourceWindowName, resolvedPrompt = null) {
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

  activeAbortController = new AbortController();
  const invocationController = activeAbortController;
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
    if (/** @type {any} */ (error).name === "AbortError") {
      resolvePendingStatus(pendingMessage, tr("stopped"));
    } else {
      resolvePendingStatus(pendingMessage, friendlyErrorDetail(error));
    }
  } finally {
    if (activeAbortController === invocationController) {
      stopWaitCycle();
      activeAbortController = null;
      setComposerBusy(false);
    }
  }
}

/**
 * @param {any} [mode]
 * @param {any} [context]
 * @param {any} [resolvedPrompt]
 * @returns {Promise<any>}
 */
async function printSelectionToAi(mode, context, resolvedPrompt = null) {
  if (!context?.text) return false;
  let instruction = "";
  if (mode === "describeChange" || mode === "transform") {
    instruction = await showInputDialog({
      message: tr("describe_change_prompt"),
      defaultValue: tr("describe_change_default"),
    }) || "";
    if (!instruction.trim()) return true;
  }

  const taskLabel = tr(mode === "keyPoints" ? "key_points" : mode);
  const sourceLabel = window.AISystem6SelectionServices.selectionLabelForContext(context) || tr("selection_services");
  const publicRequest = tr("print_selection_to_ai_request", taskLabel, sourceLabel);
  const hiddenPrompt = buildSelectionToAiPrompt(mode, context, instruction.trim(), resolvedPrompt);
  await sendPrintToAiRequest(mode, publicRequest, hiddenPrompt, sourceWindowForAssistantContext(context), resolvedPrompt);
  return true;
}

/**
 * @param {any} [mode]
 * @returns {Promise<any>}
 */
async function printTeachTextToAi(mode) {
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

  let instruction = "";
  if (mode === "describeChange" || mode === "transform") {
    instruction = await showInputDialog({
      message: tr("describe_change_prompt"),
      defaultValue: tr("describe_change_default"),
    }) || "";
    if (!instruction.trim()) return;
  }

  const title = getTeachTextDocumentName();
  const taskLabel = tr(mode === "keyPoints" ? "key_points" : mode);
  const publicRequest = tr("print_to_ai_request", taskLabel, title);
  const hiddenPrompt = buildPrintToAiPrompt(mode, instruction.trim(), resolvedPrompt);
  await sendPrintToAiRequest(mode, publicRequest, hiddenPrompt, "teachText", resolvedPrompt);
}

async function praiseReviewDeskText() {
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
  activeAbortController = new AbortController();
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
    const praise = await sendToLmStudio(prompt, activeAbortController.signal, printToAiRequestOptions("praise"));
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
    if (/** @type {any} */ (error).name !== "AbortError") setStatus(friendlyErrorDetail(error));
  } finally {
    activeAbortController = null;
  }
}

async function reviewSectionAsMingming() {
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

/**
 * @param {any} [documentKey]
 * @returns {any}
 */
function systemFolderDocumentTitleKey(documentKey) {
  return /** @type {Record<string, string>} */ ({
    readMe: "read_me",
    flow: "flow_readme",
    memory: "memory_readme",
    shared: "shared_readme",
  })[documentKey] || "read_me";
}

/**
 * @param {any} [documentKey]
 * @returns {Promise<any>}
 */
async function openSystemFolderDocument(documentKey = "readMe") {
  const documents = await ensureWritingFlowHelpData();
  const document = documents[documentKey] || documents.readMe || {};
  const title = tr(systemFolderDocumentTitleKey(documentKey));
  const body = typeof documents.render === "function"
    ? documents.render(documentKey, currentLanguage)
    : document[currentLanguage] || document.en || "";
  selectedChatFileId = null;
  openTeachTextStateInTab({
    title,
    backing: /** @type {any} */ ({ type: "systemHelp", id: documentKey, locale: currentLanguage }),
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
})();
