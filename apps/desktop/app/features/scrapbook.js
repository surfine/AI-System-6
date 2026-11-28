// @ts-check
(() => {
  // Names other files still read as bare globals (see types/seam-exports.d.ts).
  const seamBind = /** @type {any} */ (window).AISystem6SeamHoist ? /** @type {any} */ (window).AISystem6SeamHoist.bind : (/** @type {string} */ name, /** @type {Function} */ fn) => { /** @type {any} */ (window)[name] = fn; };
  seamBind("refreshScrapMetadata", refreshScrapMetadata);
  seamBind("scrapDocumentText", scrapDocumentText);
  seamBind("migrateMachineClipBodies", migrateMachineClipBodies);
  seamBind("noteScrapChanged", noteScrapChanged);
  seamBind("getScrapStack", getScrapStack);
  seamBind("scrapStackLabel", scrapStackLabel);
  seamBind("createScrap", createScrap);
  seamBind("renderAttachedClips", renderAttachedClips);
  seamBind("toggleClipAttachment", toggleClipAttachment);
  seamBind("getSelectedScraps", getSelectedScraps);
  seamBind("bilingualMarkdownSection", bilingualMarkdownSection);
  seamBind("selectedScrapDisplayBody", selectedScrapDisplayBody);
  Object.defineProperty(window, "scrapFilterQuery", { get: () => scrapFilterQuery, set: (value) => { scrapFilterQuery = value; }, configurable: true });
  seamBind("scrapbookPageScraps", scrapbookPageScraps);
  seamBind("getReaderSelectionContext", getReaderSelectionContext);
  seamBind("moveScrapToTrash", moveScrapToTrash);
  seamBind("moveFileToTrashById", moveFileToTrashById);
  seamBind("contextGistRoleLabel", contextGistRoleLabel);
  seamBind("contextGistBudgetText", contextGistBudgetText);
  seamBind("ensureFolder", ensureFolder);
  seamBind("insertScrapIntoPrompt", insertScrapIntoPrompt);
  seamBind("runScrapMultiAction", runScrapMultiAction);
  seamBind("askScrapbookQuestion", askScrapbookQuestion);
  seamBind("sendSelectedScrapsToQuestionSheet", sendSelectedScrapsToQuestionSheet);
  seamBind("openSelectedScrapSourceInReader", openSelectedScrapSourceInReader);
  seamBind("outlineSelectedScraps", outlineSelectedScraps);
  seamBind("deleteSelectedScrap", deleteSelectedScrap);
  Object.defineProperty(window, "scrapReadingProposal", { get: () => scrapReadingProposal, set: (value) => { scrapReadingProposal = value; }, configurable: true });
  seamBind("scrapPictures", scrapPictures);
  seamBind("scrapIsPictureOnly", scrapIsPictureOnly);
  seamBind("clipPictureToScrapbook", clipPictureToScrapbook);
  seamBind("clipPictureToScrapbookFromPicker", clipPictureToScrapbookFromPicker);
  seamBind("readSelectedScrapPicture", readSelectedScrapPicture);
  seamBind("keepScrapReadingProposal", keepScrapReadingProposal);
  seamBind("discardScrapReadingProposal", discardScrapReadingProposal);
// Feature module: scrapbook.

// Loaded before app.js as a classic script; shares the AI System 6 global scope.

// One module-level binding of the desk-state save keeps the many calls from
// spelling out the full namespace in the boot bundle (floppy budget).
const saveS = window.AISystem6DeskState.saveDeskState;



/**
 * @param {any} [scrap]
 * @returns {any}
 */
function getScrapTimestamp(scrap) {
  const createdAt = scrap?.createdAt ? new Date(scrap.createdAt) : new Date();
  return Number.isNaN(createdAt.getTime()) ? new Date() : createdAt;
}

/**
 * @param {any} [body]
 * @returns {any}
 */
function getScrapTitleSeed(body) {
  const usefulLine = body
    .split("\n")
    .map((/** @type {any} */ line) => line.replace(/^>\s*/, "").trim())
    .find((/** @type {any} */ line) => line && !/^(Context|Before|After|Source|Saved):/i.test(line));

  return usefulLine || "";
}

/**
 * @param {any} [body]
 * @param {any} [createdAt]
 * @returns {any}
 */
function autoGenerateScrapTitle(body, createdAt = new Date()) {
  const seed = getScrapTitleSeed(body);
  let title = seed.slice(0, 30).trim();
  if (seed.length > 30) title += "...";
  if (!title) title = tr("untitled_scrap");

  const timeStr = getScrapTimestamp({ createdAt }).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
  return `${title} (${timeStr})`;
}

/**
 * @param {any} [body]
 * @returns {any}
 */
function extractScrapTags(body) {
  const commonWords = new Set(["the", "and", "that", "this", "with", "from", "what", "when", "where", "about", "there", "their", "would", "could", "should", "write", "thing", "people", "context", "before", "after", "source", "saved"]);
  const commonChinese = new Set(["这个", "那个", "就是", "因为", "所以", "如果", "但是", "以及", "可以", "需要", "没有", "不是", "一个", "一些", "这些", "那些", "用户", "内容", "文本", "上下文", "助手"]);
  const counts = new Map();
  const add = (/** @type {any} */ tag) => {
    const normalized = tag.replace(/^#/, "").trim().toLowerCase();
    if (!normalized) return;
    counts.set(normalized, (counts.get(normalized) || 0) + 1);
  };

  body.match(/#[\p{Letter}\p{Number}_-]+/gu)?.forEach(add);
  body.match(/\b[a-z][a-z0-9-]{3,}\b/gi)?.forEach((/** @type {any} */ word) => {
    if (!commonWords.has(word.toLowerCase())) add(word);
  });
  body.match(/[\p{Script=Han}]{2,8}/gu)?.forEach((/** @type {any} */ phrase) => {
    if (!commonChinese.has(phrase)) add(phrase);
  });

  return [...counts.entries()]
    .sort((/** @type {any} */ a, /** @type {any} */ b) => b[1] - a[1])
    .slice(0, 5)
    .map(([tag]) => tag);
}

/** @param {any} scrap @param {{ updateTitle?: boolean }} [options] @returns {any} */
function refreshScrapMetadata(scrap, { updateTitle = true } = {}) {
  if (!scrap) return;

  if (updateTitle) {
    scrap.title = autoGenerateScrapTitle(scrap.body, scrap.createdAt);
  }
  const existingTags = Array.isArray(scrap.tags) ? scrap.tags : [];
  const generatedTags = extractScrapTags(scrap.body);
  const sourceTags = scrap.source?.type ? [scrap.source.type] : [];
  scrap.tags = [...new Set([...sourceTags, ...existingTags.filter((/** @type {any} */ tag) => tag === "reader-clip" || tag === "reader-note" || tag === "document-clip" || tag === "search-result" || tag === "web" || tag === "translation" || tag === "video-transcript"), ...generatedTags])].slice(0, 8);
}

// --- A clip is the passage ------------------------------------------------
//
// A clip's body is the words that were clipped. Where they came from lives on
// the record (source, context, capturedAt) and is drawn by the citation line.
// Clips used to write that record into the body as a block of Source:/URL:/
// Context lines the writer then had to edit around. Everything that carries a
// scrap out of the Scrapbook -- project context, the index, exports, ClioTalk
// attachments, guests -- reads scrapDocumentText(), which puts the source back
// beside the passage, so other people's words never travel without their
// source.

const CLIP_RECORD_LINE = /^(Source|Site|URL|File|Origin|Author|Date|Time|Source kind|Time range|Original SRT blocks|Archive provider|Snapshot|Snapshot time|Target date|Readable text)\s*:/;

// A clip, as opposed to a note the writer wrote: every clip path stamps its
// source type "...-clip". A hand-written dossier can carry a quoted passage
// too, and stays a note -- with its own 来源与日期 lines, nothing is added.
/**
 * @param {any} [scrap]
 * @returns {any}
 */
function isClipScrap(scrap) {
  return /-clip$/.test(String(scrap?.source?.type || ""));
}

/**
 * @param {any} [scrap]
 * @returns {any}
 */
function scrapSourceLines(scrap) {
  const source = scrap?.source || {};
  const title = source.title || scrap?.sourceTitle || "";
  const url = source.url || source.originalUrl || "";
  const timeRange = scrap?.timeStart && scrap?.timeEnd ? `${scrap.timeStart} --> ${scrap.timeEnd}` : "";
  return [
    title ? `Source: ${title}` : "",
    source.site ? `Site: ${source.site}` : "",
    url ? `URL: ${url}` : source.fileName ? `File: ${source.fileName}` : "",
    source.origin ? `Origin: ${source.origin}` : "",
    source.snapshotUrl ? `Snapshot: ${source.snapshotUrl}${source.snapshotTimestamp ? ` (${source.snapshotTimestamp})` : ""}` : "",
    source.author ? `Author: ${source.author}` : "",
    source.date ? `Date: ${source.date}` : "",
    timeRange ? `Time range: ${timeRange}` : "",
  ].filter(Boolean);
}

// S03: marks the selected scrap as an open question (lazy module).
async function markSelectedScrapAsOpenQuestion() {
  const scrap = scraps.find((/** @type {any} */ item) => item.id === selectedScrapId && isInActiveProject(item));
  if (!scrap) {
    setStatus(tr("select_text_first"));
    return;
  }
  // The module is lazy: wait for it. A load that never arrives (a 404, a
  // broken transfer) must be said out loud — a silent no-op click teaches
  // the writer nothing about what went wrong.
  if (typeof ensureOpenQuestionsModule === "function") {
    try {
      await ensureOpenQuestionsModule();
    } catch (error) {
      console.error("The open-questions module failed to load.", error);
      setStatus(tr("scrap_open_question_module_unavailable"));
      return;
    }
  }
  if (!window.AISystem6OpenQuestions?.markScrap) {
    setStatus(tr("scrap_open_question_module_unavailable"));
    return;
  }
  if (window.AISystem6OpenQuestions.markScrap(scrap, { gapPrompt: tr("scrap_open_question_gap_prompt") })) {
    refreshScrapMetadata(scrap);
    noteScrapChanged(scrap);
    setStatus(tr("scrap_marked_open_question"));
    renderScraps();
  }
}

/**
 * @param {any} [scrap]
 * @returns {any}
 */
function scrapDocumentText(scrap) {
  const body = String(scrap?.body || "");
  if (!isClipScrap(scrap) || /\n---\nSource:/.test(body)) return body;
  const lines = scrapSourceLines(scrap);
  return lines.length ? `${body.trim()}\n\n---\n${lines.join("\n")}` : body;
}

// Clips written before the body became the passage. Only a body that is
// exactly the old template is rewritten: one "Selected passage:" head, the
// record lines, one line per context section. Anything else -- a note the
// writer typed into it, an edited record line -- leaves the scrap as it is.
/**
 * @param {any} [scrap]
 * @returns {any}
 */
function migrateMachineClipBody(scrap) {
  const text = String(scrap?.body || "");
  const lead = "Selected passage:\n";
  if (!text.startsWith(lead)) return false;
  const cut = text.indexOf("\n---\n");
  if (cut < 0) return false;
  let passage = text.slice(lead.length, cut).trim();
  const translated = String(scrap.translatedText || "").trim();
  if (translated && passage.endsWith(translated)) {
    const withoutTranslation = passage.slice(0, -translated.length).trimEnd();
    const labelBreak = withoutTranslation.lastIndexOf("\n\n");
    if (labelBreak < 0) return false;
    passage = withoutTranslation.slice(0, labelBreak).trim();
  }
  if (!passage) return false;
  const context = { before: "", after: "" };
  let section = "";
  for (const line of text.slice(cut + 5).split("\n")) {
    if (!line.trim()) continue;
    if (/^Context( before)?:$/.test(line)) { section = "before"; continue; }
    if (line === "Context after:") { section = "after"; continue; }
    if (!section && CLIP_RECORD_LINE.test(line)) continue;
    if (!section || /** @type {Record<string, string>} */ (context)[section]) return false;
    /** @type {Record<string, string>} */ (context)[section] = /^\[(start|end) of [a-z ]+\]$/.test(line) ? " " : line;
  }
  scrap.body = passage;
  if (!String(scrap.selectedText || "").trim()) scrap.selectedText = passage;
  if (!scrap.context && !scrap.nearbyContext) {
    scrap.context = { before: context.before.trim(), after: context.after.trim() };
  }
  return true;
}

/**
 * @param {any} [list]
 * @returns {any}
 */
function migrateMachineClipBodies(list = scraps) {
  const changed = (Array.isArray(list) ? list : []).filter((/** @type {any} */ scrap) => migrateMachineClipBody(scrap));
  if (changed.length && typeof markDeskDirty === "function") {
    changed.forEach((/** @type {any} */ scrap) => markDeskDirty("scraps", scrap.id));
  }
  return changed.length;
}

/**
 * A scrap that is already on disk was just written to again.
 *
 * Scrapbook edits are in-place updates of an existing record, and a save plan
 * that trusts the writers instead of scanning every record only carries what
 * the writers named. Editing a scrap, appending a clip to one, and keeping a
 * model's reading all go through here so none of them depends on the scan.
 */
/**
 * @param {any} [scrap]
 * @returns {any}
 */
function noteScrapChanged(scrap) {
  if (!scrap?.id) return;
  markDeskDirty("scraps", scrap.id);
}

/**
 * @param {any} [scrap]
 * @returns {any}
 */
function getScrapStack(scrap) {
  const body = scrap?.body || "";
  const tags = scrap?.tags || [];
  if (isClipScrap(scrap) || tags.includes("reader-clip") || tags.includes("search-result") || /\b(URL|Source|Site):/i.test(body)) {
    return "sources";
  }
  if (/Source:\s*(Assistant|ClioTalk)/i.test(body) || body.startsWith("> ")) {
    return "assistant";
  }
  return "ideas";
}

/**
 * @param {any} [stack]
 * @returns {any}
 */
function scrapStackLabel(stack) {
  const labels = {
    sources: tr("stack_sources"),
    assistant: tr("stack_assistant"),
    ideas: tr("stack_ideas"),
  };
  return /** @type {Record<string, string>} */ (labels)[stack] || tr("stack_all");
}

/**
 * @param {any} [title]
 * @param {any} [body]
 * @param {any} [options]
 * @returns {any}
 */
function createScrap(title, body, options = {}) {
  if (!getActiveProject()) {
    setStatus(tr("no_project_mounted"));
    window.AISystem6WindowManager.openWindow("projects");
    return null;
  }

  const finalBody = body || "";
  const createdAt = new Date().toISOString();
  const scrap = {
    id: crypto.randomUUID(),
    projectId: activeProjectId,
    title: title || autoGenerateScrapTitle(finalBody, createdAt),
    body: finalBody,
    tags: extractScrapTags(finalBody),
    source: options.source || null,
    selectedText: options.selectedText || "",
    sourceId: options.sourceId || options.source?.sourceId || "",
    sourceTitle: options.sourceTitle || options.source?.sourceTitle || options.source?.title || "",
    sourceKind: options.sourceKind || options.source?.sourceKind || "",
    timeStart: options.timeStart || options.source?.timeStart || "",
    timeEnd: options.timeEnd || options.source?.timeEnd || "",
    originalBlockIds: Array.isArray(options.originalBlockIds)
      ? options.originalBlockIds
      : Array.isArray(options.source?.originalBlockIds)
      ? options.source.originalBlockIds
      : [],
    nearbyContext: options.nearbyContext || options.source?.nearbyContext || null,
    capturedAt: options.capturedAt || options.source?.capturedAt || createdAt,
    translatedText: options.translatedText || "",
    translationLanguage: options.translationLanguage || "",
    translationCreatedAt: options.translationCreatedAt || "",
    translationSource: options.translationSource || "",
    translationModel: options.translationModel || "",
    context: options.context || null,
    // Ids into the shared image store. A clip may be a picture with no text at
    // all; see the un-indexed note below for why that is allowed and honest.
    images: Array.isArray(options.images) ? options.images.slice(0, SCRAP_IMAGE_LIMIT) : [],
    createdAt,
  };
  refreshScrapMetadata(scrap, { updateTitle: !title });

  scraps.unshift(scrap);
  selectedScrapId = scrap.id;
  lastClipScrapId = scrap.id;
  renderScraps();
  saveS();
  if (options.reveal !== false) window.AISystem6WindowManager.openWindow("scrapbook");
  return scrap;
}

function getAssistantSelection() {
  const selection = window.getSelection();
  const text = selection?.toString().trim() || "";

  if (!selection || !text || selection.rangeCount === 0) {
    return null;
  }

  const range = selection.getRangeAt(0);
  const container = range.commonAncestorContainer.nodeType === Node.TEXT_NODE
    ? range.commonAncestorContainer.parentElement
    : range.commonAncestorContainer;
  const message = /** @type {any} */ (container)?.closest?.(".message.assistant");

  if (!message || !messagesEl.contains(message)) {
    return null;
  }

  const sourceText = message.textContent.replace(/\s+/g, " ").trim();
  const normalizedSelection = text.replace(/\s+/g, " ").trim();
  const selectedIndex = sourceText.indexOf(normalizedSelection);
  const contextRadius = 140;
  const before = selectedIndex >= 0
    ? sourceText.slice(Math.max(0, selectedIndex - contextRadius), selectedIndex).trim()
    : "";
  const after = selectedIndex >= 0
    ? sourceText.slice(selectedIndex + normalizedSelection.length, selectedIndex + normalizedSelection.length + contextRadius).trim()
    : "";

  return {
    text,
    before,
    after,
    time: new Date().toLocaleString(),
  };
}

/**
 * @param {any} [selection]
 * @returns {any}
 */
function formatClip(selection) {
  return [
    `> ${selection.text}`,
    "",
    "Context:",
    selection.before ? `Before: ${selection.before}` : "Before: [start of message]",
    selection.after ? `After: ${selection.after}` : "After: [end of message]",
    "",
    `Source: ClioTalk`,
    `Saved: ${selection.time}`,
  ].join("\n");
}

function clipAssistantSelection() {
  const selection = getAssistantSelection();
  if (!selection) {
    setStatus(tr("select_text_first"));
    return;
  }

  const targetId = selectedScrapId || lastClipScrapId;
  const scrap = scraps.find((/** @type {any} */ item) => item.id === targetId && isInActiveProject(item));

  if (!scrap) {
    createScrap(null, formatClip(selection));
    return;
  }

  scrap.body = `${scrap.body.trim()}\n\n---\n\n${formatClip(selection)}`;
  refreshScrapMetadata(scrap);
  noteScrapChanged(scrap);
  selectedScrapId = scrap.id;
  lastClipScrapId = scrap.id;
  renderScraps();
  saveS();
  window.AISystem6WindowManager.openWindow("scrapbook");
}

function clipTeachTextSelectionToScrapbook() {
  const start = teachTextBodyInput.selectionStart;
  const end = teachTextBodyInput.selectionEnd;
  const selectedText = teachTextBodyInput.value.slice(start, end).trim();
  if (!selectedText) {
    setStatus(tr("select_text_first"));
    return;
  }

  const file = getActiveFile();
  const fileName = file?.name || teachTextNameInput.value.trim() || tr("documents");
  const source = file?.source || "TeachText";
  const capturedAt = new Date().toISOString();
  const fullText = teachTextBodyInput.value;
  const contextBefore = fullText.slice(Math.max(0, start - 260), start).replace(/\s+/g, " ").trim();
  const contextAfter = fullText.slice(end, Math.min(fullText.length, end + 260)).replace(/\s+/g, " ").trim();
  const body = selectedText;

  const scrap = createScrap(`Clip: ${selectedText.slice(0, 30)}...`, body, {
    source: {
      type: "document-clip",
      title: fileName,
      fileId: file?.id || "",
      origin: source,
      capturedAt,
    },
    selectedText,
    context: {
      before: contextBefore,
      after: contextAfter,
    },
  });
  if (scrap) {
    scrap.tags = [...new Set(["document-clip", ...(scrap.tags || [])])];
    renderScraps();
    saveS();
    setStatus(tr("document_selection_clipped"));
  }
}

function renderAttachedClips() {
  attachedClipsShelfEl.replaceChildren();
  attachedClipsShelfEl.setAttribute("aria-label", tr("attached_context"));
  const projectInputIds = window.nextTaskInputFileIds instanceof Set
    ? [...window.nextTaskInputFileIds]
    : [];
  const imageChips = window.AISystem6ClioImages?.chips?.() || [];
  if (attachedClipIds.size === 0 && projectInputIds.length === 0 && imageChips.length === 0) {
    attachedClipsShelfEl.classList.add("is-hidden");
    attachedClipsToolbarEl?.classList.add("is-hidden");
    if (typeof renderClioTalkRunAssembly === "function") renderClioTalkRunAssembly();
    return;
  }

  attachedClipsShelfEl.classList.remove("is-hidden");
  attachedClipsToolbarEl?.classList.remove("is-hidden");
  const label = document.createElement("b");
  label.textContent = tr("attached_context");
  attachedClipsShelfEl.append(label);

  attachedClipIds.forEach((/** @type {any} */ id) => {
    const scrap = scraps.find(s => s.id === id && isInActiveProject(s));
    if (!scrap) {
      attachedClipIds.delete(id);
      return;
    }

    const btn = document.createElement("button");
    btn.type = "button";
    btn.className = "btn mini-btn";
    btn.setAttribute("aria-label", tr("clio_remove_attachment", scrap.title));
    btn.title = tr("clio_remove_attachment", scrap.title);
    btn.innerHTML = html`<span class="mini-icon text-file-icon" aria-hidden="true"></span><span>${scrap.title}</span> <small aria-hidden="true">×</small>`;
    btn.addEventListener("click", () => {
      attachedClipIds.delete(id);
      renderAttachedClips();
      scheduleRenderTasks("contextPanel");
      if (typeof window.AISystem6WorkingSession?.scheduleWorkingSessionSave === "function") window.AISystem6WorkingSession.scheduleWorkingSessionSave();
    });
    attachedClipsShelfEl.append(btn);
  });

  projectInputIds.forEach((/** @type {any} */ id) => {
    const file = getProjectFiles().find((/** @type {any} */ item) => item.id === id);
    if (!file) {
      window.nextTaskInputFileIds.delete(id);
      return;
    }
    const btn = document.createElement("button");
    btn.type = "button";
    btn.className = "btn mini-btn";
    btn.setAttribute("aria-label", tr("clio_remove_attachment", file.name));
    btn.title = tr("clio_remove_attachment", file.name);
    btn.innerHTML = html`<span class="mini-icon text-file-icon" aria-hidden="true"></span><span>${file.name}</span> <small aria-hidden="true">×</small>`;
    btn.addEventListener("click", () => {
      window.nextTaskInputFileIds.delete(id);
      renderAttachedClips();
      scheduleRenderTasks("contextPanel");
      if (typeof window.AISystem6WorkingSession?.scheduleWorkingSessionSave === "function") window.AISystem6WorkingSession.scheduleWorkingSessionSave();
    });
    attachedClipsShelfEl.append(btn);
  });

  imageChips.forEach((/** @type {any} */ record) => {
    const btn = document.createElement("button");
    btn.type = "button";
    btn.className = "btn mini-btn";
    btn.dataset.clioImageState = record.state || "pending";
    btn.dataset.clioImageClientId = record.clientId || "";
    btn.setAttribute("aria-label", `${record.label} · ${tr("clio_remove_attachment", record.name)}`);
    btn.title = String(btn.getAttribute("aria-label") || "");
    btn.innerHTML = html`<span class="mini-icon text-file-icon" aria-hidden="true"></span><span>${record.label}</span> <small aria-hidden="true">×</small>`;
    btn.disabled = record.state === "uploading";
    btn.addEventListener("click", () => record.remove?.());
    attachedClipsShelfEl.append(btn);
  });

  if (attachedClipIds.size === 0 && window.nextTaskInputFileIds?.size === 0 && imageChips.length === 0) renderAttachedClips();
  else if (typeof renderClioTalkRunAssembly === "function") renderClioTalkRunAssembly();
}

function toggleClipAttachment() {
  const selectedScraps = getSelectedScraps();
  if (!selectedScraps.length) return;

  const allAttached = selectedScraps.every((/** @type {any} */ scrap) => attachedClipIds.has(scrap.id));
  selectedScraps.forEach((/** @type {any} */ scrap) => {
    if (allAttached) attachedClipIds.delete(scrap.id);
    else attachedClipIds.add(scrap.id);
  });
  // No status: the clip appears in ClioTalk's attached list, and the window is
  // opened here so the writer watches it land.
  if (!allAttached) window.AISystem6WindowManager.openWindow("assistant");
  renderAttachedClips();
  scheduleRenderTasks("contextPanel");
  if (typeof window.AISystem6WorkingSession?.scheduleWorkingSessionSave === "function") window.AISystem6WorkingSession.scheduleWorkingSessionSave();
}

// The Scrapbook window's list, editor chrome, pager, filter, tags, citation,
// translation view, pictures and reading proposal, multi-selection controls,
// ask scope, mount, wiring and command table moved whole into TypeScript
// (packages/desk-islands/src/windows/scrapbook/, stack plan P3), installed by
// app/islands/desk-scrapbook.js right after this classic module. What stays
// here is the record store and the shared selection (app.js), createScrap and
// the transfer formats, the clip-into-Scrapbook flows, the AI calls and the
// record mutations.

function getSelectedScraps() {
  const ids = selectedScrapIds.size ? Array.from(selectedScrapIds) : [selectedScrapId];
  return ids
    .map((/** @type {any} */ id) => scraps.find((/** @type {any} */ scrap) => scrap.id === id && isInActiveProject(scrap)))
    .filter(Boolean);
}

/**
 * @param {any} [scrap]
 * @param {any} [index]
 * @returns {any}
 */
function formatScrapForQuestionSheet(scrap, index) {
  const sourceLines = scrap.source?.url
    ? [
        `Source: ${scrap.source.title || scrap.title}`,
        scrap.source.site ? `Site: ${scrap.source.site}` : "",
        `URL: ${scrap.source.url}`,
      ].filter(Boolean)
    : [];
  const selected = scrap.selectedText || scrap.body;
  const contextLines = scrap.context?.before || scrap.context?.after
    ? [
        "",
        "Nearby context:",
        scrap.context.before ? `Before: ${scrap.context.before}` : "",
        scrap.context.after ? `After: ${scrap.context.after}` : "",
      ].filter(Boolean)
    : [];
  return [
    `## Q${index + 1}. ${scrap.title}`,
    ...sourceLines,
    "",
    scrap.source?.type === "reader-clip" ? "Question / note from source:" : "Scrapbook note:",
    selected,
    ...contextLines,
  ].join("\n").trim();
}

/**
 * @param {any} [selectedScraps]
 * @returns {any}
 */
function formatScrapsForTransfer(selectedScraps) {
  return selectedScraps
    .map((/** @type {any} */ scrap, /** @type {any} */ index) => `## S${index + 1}. ${scrap.title}\n${scrapDocumentText(scrap)}`)
    .join("\n\n");
}

/**
 * @param {any} [selectedScraps]
 * @returns {any}
 */
function formatScrapsForQuestionSheet(selectedScraps) {
  return selectedScraps.map(formatScrapForQuestionSheet).join("\n\n");
}

/** @param {{ title?: any, original?: any, translation?: any, language?: any, createdAt?: any, source?: any, model?: any, depth?: number }} args @returns {string} */
function bilingualMarkdownSection({ title, original, translation, language, createdAt, source, model, depth = 1 }) {
  const heading = "#".repeat(Math.max(1, depth));
  const childHeading = "#".repeat(Math.max(2, depth + 1));
  return [
    `${heading} ${title || tr("untitled")}`,
    "",
    `${childHeading} ${tr("original_text")}`,
    "",
    original || "",
    "",
    `${childHeading} ${tr("translation_label")}`,
    "",
    `_${window.AISystem6Translation.formatTranslationMeta(language, createdAt, source, model)}_`,
    "",
    translation || "",
  ].join("\n").trim();
}

/**
 * @param {any} [scrap]
 * @param {any} [depth]
 * @returns {any}
 */
function formatScrapBilingualMarkdown(scrap, depth = 2) {
  if (!scrap) return "";
  return bilingualMarkdownSection({
    title: scrap.title,
    original: scrap.body,
    translation: scrap.translatedText,
    language: scrap.translationLanguage,
    createdAt: scrap.translationCreatedAt,
    source: scrap.translationSource,
    model: scrap.translationModel,
    depth,
  });
}

/**
 * @param {any} [scrap]
 * @returns {any}
 */
function scrapHasTranslation(scrap) {
  return !!scrap?.translatedText?.trim();
}

/**
 * @param {any} [scrap]
 * @returns {any}
 */
function selectedScrapDisplayBody(scrap) {
  if (!scrapHasTranslation(scrap)) {
    return scrap?.body || "";
  }
  if (scrapTranslationViewMode === "translation") {
    return scrap.translatedText;
  }
  if (scrapTranslationViewMode === "bilingual") {
    return formatScrapBilingualMarkdown(scrap, 1);
  }
  return scrap?.body || "";
}

// What the filter field has typed, lower-cased. The window module reads and
// writes it by bare name; the list, the page rail and the in-place row refresh
// all draw from scrapbookPageScraps() below.
let scrapFilterQuery = "";

/**
 * @param {any} [scrap]
 * @returns {any}
 */
function scrapMatchesFilter(scrap) {
  if (!scrapFilterQuery) return true;
  const source = scrap.source || {};
  return [scrap.title, scrap.body, scrap.selectedText, source.title, source.site, source.author, source.url]
    .some((/** @type {any} */ value) => String(value || "").toLowerCase().includes(scrapFilterQuery));
}

// The one answer to "which scraps are showing": the chosen stack, then the
// filter.
function scrapbookPageScraps() {
  return getProjectScraps().filter((/** @type {any} */ scrap) =>
    (selectedScrapStack === "all" || getScrapStack(scrap) === selectedScrapStack) && scrapMatchesFilter(scrap));
}

/**
 * @param {any} [selection]
 * @param {any} [selectedText]
 * @param {any} [radius]
 * @returns {any}
 */
function getReaderSelectionContext(selection, selectedText, radius = 220) {
  if (!selection?.rangeCount || !selectedText) {
    return { before: "", selected: selectedText, after: "", text: selectedText };
  }

  const range = selection.getRangeAt(0);
  const container = range.commonAncestorContainer.parentElement?.closest(".reader-body-content")
    || readerContentEl.querySelector(".reader-body-content")
    || range.commonAncestorContainer.parentElement;
  const fullText = (container?.innerText || currentReaderPage?.text || "").replace(/\s+/g, " ").trim();
  const selected = selectedText.replace(/\s+/g, " ").trim();
  const index = fullText.indexOf(selected);

  if (index < 0) {
    return { before: "", selected: selectedText, after: "", text: selectedText };
  }

  const before = fullText.slice(Math.max(0, index - radius), index).trim();
  const after = fullText.slice(index + selected.length, index + selected.length + radius).trim();
  return {
    before,
    selected: selectedText,
    after,
    text: [before, selectedText, after].filter(Boolean).join(" "),
    // Where the passage can be found again: the quote, 32 characters either
    // side, and the offset, all in the page's whitespace-collapsed text (the
    // shape and the search are app/core/text-quote.js). Clips made before this
    // have none and keep working from their quote alone.
    anchor: {
      quote: selected,
      prefix: fullText.slice(Math.max(0, index - 32), index),
      suffix: fullText.slice(index + selected.length, index + selected.length + 32),
      offset: index,
      space: container ? "reader-body" : "page-text",
    },
  };
}

// renderScraps / canOpenScrapSource / renderScrapSourceInfo /
// updateSelectedScrapMetadata / toggleScrapTranslationView moved with the window.

/**
 * @param {any} [scrapId]
 * @returns {any}
 */
function moveScrapToTrash(scrapId) {
  const index = scraps.findIndex((/** @type {any} */ s) => s.id === scrapId && isInActiveProject(s));
  if (index === -1) return;
  const [scrap] = scraps.splice(index, 1);
  purgeContextForTrashedItems([{ type: "scrap", id: scrap.id, item: scrap }]);
  trashItems.unshift({
    projectId: activeProjectId,
    title: scrap.title,
    body: scrap.body,
    originalPath: [projectDisplayName(getActiveProject()), tr("scrapbook_label")].filter(Boolean).join(" / "),
    originalType: 'scrap',
    originalData: scrap
  });
  AISystem6DeskUndo.trashed(trashItems.slice(0, 1));
  selectedScrapId = getProjectScraps()[0]?.id || null;
  saveS();
  renderScraps();
  renderTrash();
}

/**
 * @param {any} [fileId]
 * @returns {any}
 */
function moveFileToTrashById(fileId) {
  const index = chatFiles.findIndex((/** @type {any} */ f) => f.id === fileId && isInActiveProject(f));
  if (index === -1) return;
  const [file] = chatFiles.splice(index, 1);
  window.AISystem6Floppy.removeMountedFilesByName([file.name], file.projectId);
  purgeContextForTrashedItems([{ type: "file", id: file.id, item: file }]);
  trashItems.unshift({
    projectId: activeProjectId,
    title: file.format ? file.name : `${file.name}.${file.type === "text" ? "text" : "chat"}`,
    body: file.type === "text" ? file.body : formatChatFile(file),
    originalPath: getProjectFolderPathLabel(file.folderId || null),
    originalType: 'file',
    originalData: file
  });
  AISystem6DeskUndo.trashed(trashItems.slice(0, 1));
  selectedChatFileId = null;
  saveS();
  renderDocuments();
  renderProjectDisks();
  renderTrash();
  playSystemSound("trash");
}

// The Context Panel window is TypeScript now:
// packages/desk-islands/src/windows/context-panel/window.ts, in the
// desktop-accessories eager bundle. The retrieval model it reads (the loadout,
// budget, excluded keys, project files / scraps, source registry and citation
// openers) stays here and in context-retrieval.js.

/**
 * @param {any} [role]
 * @returns {any}
 */
function contextGistRoleLabel(role) {
  if (role === "raw") return tr("context_gist_raw");
  if (role === "revealed") return tr("context_gist_revealed");
  if (role === "coarse") return tr("context_gist_coarse");
  return "";
}

/**
 * @param {any} [gist]
 * @param {any} [fallbackReason]
 * @returns {any}
 */
function contextGistBudgetText(gist, fallbackReason = "") {
  if (!gist) return "";
  const summary = tr("context_gist_summary", gist.coarseCards || 0, gist.revealedCards || 0, gist.rawExcerpts || 0, gist.compressionRatio || 1);
  if (gist.usedFallback) return `${summary} · ${tr("context_gist_fallback", fallbackReason || gist.budgetSource || "")}`;
  return summary;
}

// The Trash window's list, selection, restore/empty controls and listeners
// moved whole into TypeScript (packages/desk-islands/src/windows/trash/,
// stack plan P3), installed by app/islands/desk-trash.js right after this
// module. The records and the restore/empty operations stay here.

/**
 * @param {any} [name]
 * @param {any} [parentId]
 * @returns {any}
 */
function ensureFolder(name, parentId = selectedFolderId === "all" ? null : selectedFolderId) {
  ensureActiveProject();
  const trimmed = (name || tr("default_folder")).trim() || tr("default_folder");
  const canonicalName = isDefaultFolderName(trimmed) ? "General" : trimmed;
  const selectedFolder = getSelectedFolder();
  if (selectedFolder && window.AISystem6ProjectDisk.displayFolderName(selectedFolder.name).toLowerCase() === trimmed.toLowerCase()) {
    return selectedFolder;
  }
  const normalizedParentId = parentId && getProjectFolders().some((/** @type {any} */ folder) => folder.id === parentId) ? parentId : null;
  let folder = getProjectFolders().find((/** @type {any} */ item) => {
    if (item.parentId !== normalizedParentId) return false;
    if (isDefaultFolderName(canonicalName) && isDefaultFolderName(item.name)) return true;
    return item.parentId === normalizedParentId && item.name.toLowerCase() === canonicalName.toLowerCase();
  });

  if (!folder) {
    folder = {
      id: crypto.randomUUID(),
      projectId: activeProjectId,
      name: canonicalName,
      parentId: normalizedParentId,
      createdAt: new Date().toISOString(),
    };
    chatFolders.push(folder);
  }

  return folder;
}

function getSelectedScrapText() {
  const selected = getSelectedScraps();
  if (selected.length > 1) return formatScrapsForTransfer(selected);
  const existing = selected[0] || scraps.find((/** @type {any} */ scrap) => scrap.id === selectedScrapId && isInActiveProject(scrap));
  const title = existing?.title || scrapTitleDisplay.textContent.trim();
  const body = existing?.body || scrapBodyInput.value;

  if (!body.trim()) return "";

  return title ? `# ${title}\n\n${body}` : body;
}

function insertScrapIntoPrompt() {
  const text = getSelectedScrapText();
  if (!text) return;

  promptInput.value = promptInput.value.trim()
    ? `${promptInput.value.trim()}\n\n${text}`
    : text;
  promptInput.dispatchEvent(new Event("input", { bubbles: true }));
  window.AISystem6WindowManager.openWindow("assistant");
  promptInput.focus();
  // Insert is durable only when the destination paints the new text; ClioTalk
  // and any open scrap stack must both show the change without a second click.
  if (typeof renderScraps === "function") renderScraps();
}

// The chooser names the verb, so the grey reason has to follow it: "Bilingual
// .md" is unavailable for a different cause than an empty selection, and the
// receipt it used to carry on its own retired button reads here instead.
function runScrapMultiAction() {
  const select = /** @type {any} */ (document.querySelector("#scrap-multi-more"));
  const action = select?.value || "scrapbook-send-question";
  if (!getSelectedScraps().length) {
    setStatus(tr("balloon_scrapbook_empty"));
    return;
  }
  if (typeof window.AISystem6Actions?.handleAction === "function") window.AISystem6Actions.handleAction(action);
  else window.AISystem6Runtime?.dispatchCommand?.(action);
}

/**
 * @param {any} [event]
 * @returns {Promise<any>}
 */
async function askScrapbookQuestion(event) {
  event?.preventDefault();
  const question = (scrapbookQuestionInput?.value || "").trim();
  if (!question) return;
  const selected = getSelectedScraps();
  const sourceScraps = selected.length ? selected : scraps.filter((/** @type {any} */ scrap) => isInActiveProject(scrap));
  if (!sourceScraps.length) return;
  const sourceText = formatScrapsForTransfer(sourceScraps);
  const zh = currentLanguage === "zh";
  const prompt = [
    resolveWritingRoutePrompt("other-apps.scrapbook-source-question", zh ? "zh" : "en"),
    typeof sideAskAnswerStyleInstruction === "function" ? sideAskAnswerStyleInstruction() : (zh ? "回答要短、自然，不要写审稿报告。" : "Be brief and natural; do not write a review report."),
    typeof ragGroundingInstruction === "function" ? ragGroundingInstruction(zh ? "Scrapbook 摘录" : "The Scrapbook clips") : (zh ? "摘录是主要依据，不是回答边界；请区分原文、推断和需要核对的部分。" : "The clips are primary grounding, not the answer boundary; distinguish source text, inference, and points to check."),
    "",
    `${zh ? "用户问题" : "Question"}:\n${question}`,
    "",
    `${zh ? (selected.length ? "选中的 Scrapbook 摘录" : "当前项目全部 Scrapbook 摘录") : (selected.length ? "Selected Scrapbook clips" : "All current project Scrapbook clips")}:`,
    clipContextContent(sourceText, selected.length ? 7000 : 12000),
  ].join("\n");

  const paired = typeof arrangeScrapbookAssistantSplit === "function"
    ? await arrangeScrapbookAssistantSplit()
    : (await window.AISystem6WindowManager.openWindow("assistant"), true);
  if (!paired) return;
  if (scrapbookQuestionInput) scrapbookQuestionInput.value = "";
  markAskBarSent("scrapbook");
  setStatus(tr("scrapbook_question_sent"));
  await submitUserText(prompt, {
    displayText: `${tr("scrapbook")}: ${question}`,
    skipContext: true,
    taskKind: "scrapbook",
  });
}

function sendSelectedScrapsToQuestionSheet() {
  const selected = getSelectedScraps();
  if (!selected.length) return;
  const text = formatScrapsForQuestionSheet(selected);
  const existing = questionSheetBodyInput.value.trim();
  questionSheetBodyInput.value = existing ? `${existing}\n\n${text}` : text;
  window.AISystem6WritingFlow?.savePipelineData?.();
  window.AISystem6WindowManager.openWindow("questionSheet");
  questionSheetBodyInput.focus();
  setStatus(tr("scraps_sent_to_question", selected.length));
}

async function openSelectedScrapSourceInReader() {
  const selected = getSelectedScraps()[0];
  if (!selected) {
    setStatus(tr("no_source_to_open"));
    return;
  }
  if (
    selected.source?.readerKind === "archiveSnapshot"
    && selected.source?.originalUrl
  ) {
    await window.AISystem6LazyLoader.ensureTimeMachineModule();
    await window.AISystem6TimeMachine?.openSnapshot?.(selected.source);
    return;
  }
  const contract = sourceContractForScrap(selected);
  if (contract.kind === "readerClip" && contract.url) {
    readerUrlInput.value = contract.url;
    window.AISystem6WindowManager.openWindow("reader");
    fetchReaderPage(contract.url);
    return;
  }
  if (contract.kind === "readerClip" && contract.readerKind === "fileDisk" && contract.fileName) {
    if (contract.sourceKind === "video_transcript" && contract.originalBlockIds?.length && typeof window.AISystem6Reader?.revealReaderVideoTranscriptRange === "function") {
      window.AISystem6Reader.revealReaderVideoTranscriptRange(contract.fileName, contract.originalBlockIds);
      return;
    }
    const tab = createReaderFileDocumentTab(contract.fileName);
    readerPendingJump = selected.source;
    window.AISystem6WindowManager.openWindow("reader");
    openReaderDocumentTab(tab.id);
    return;
  }
  if (contract.kind === "documentClip" && contract.fileId) {
    openTextFile(contract.fileId);
    return;
  }
  setStatus(tr("no_source_to_open"));
}

async function outlineSelectedScraps() {
  const selected = getSelectedScraps();
  if (!selected.length) return;
  const project = getActiveProject();
  if (!project) return;
  const sourceText = formatScrapsForTransfer(selected);
  setStatus(tr("making_outline"));
  try {
    const prompt = `${resolveWritingRoutePrompt("source-apps.scrapbook-outline", "en")}

SCRAPBOOK NOTES:
${sourceText}
`;
    const response = await fetchModelPayload({
      model: getLocalModelRequestName(),
      messages: withMarkdownModelMessages([{ role: "user", content: prompt }]),
      temperature: 0.45,
    }, getLongTaskSignal());
    const data = await readChatJson(response);
    const content = data?.choices?.[0]?.message?.content;
    if (content) {
      window.AISystem6ProjectDisk.setProjectOutlineMarkdown(project, content.trim());
      project.updatedAt = new Date().toISOString();
      window.AISystem6WritingFlow?.updateFlowGuideChecklist?.({ render: false });
      window.AISystem6WritingFlow?.renderPipeline?.();
      saveS();
      window.AISystem6WindowManager.openWindow("outline");
    }
    clearStatus();
  } catch (error) {
    setStatus(tr("project_reference_error", friendlyErrorDetail(error)));
  }
}

function deleteSelectedScrap() {
  const selected = getSelectedScraps();
  if (!selected.length) return;
  /** @type {any[]} */
  const trashedScraps = [];

  selected.forEach((/** @type {any} */ selectedScrap) => {
    const index = scraps.findIndex((/** @type {any} */ scrap) => scrap.id === selectedScrap.id && isInActiveProject(scrap));
    if (index === -1) return;
    const [scrap] = scraps.splice(index, 1);
    attachedClipIds.delete(scrap.id);
    trashedScraps.push(scrap);
    // Out of the Scrapbook and into the Trash: the record this save has to
    // remove has to be named as gone, not left to a scan to notice.
    markDeskDeleted("scraps", scrap.id);
    trashItems.unshift({
      projectId: activeProjectId,
      title: `${scrap.title}.scrap`,
      body: scrap.body,
      originalPath: [projectDisplayName(getActiveProject()), tr("scrapbook_label")].filter(Boolean).join(" / "),
      originalType: "scrap",
      originalData: scrap,
    });
  });
  AISystem6DeskUndo.trashed(trashItems.slice(0, trashedScraps.length));
  purgeContextForTrashedItems(trashedScraps.map((/** @type {any} */ scrap) => ({ type: "scrap", id: scrap.id, item: scrap })));
  renderAttachedClips();
  selectedScrapIds.clear();
  selectedScrapId = getProjectScraps()[0]?.id || null;
  renderScraps();
  if (!selectedScrapId) {
    paintDeskIsland("statusCell", scrapTitleDisplay, { text: String(tr("untitled_scrap")) });
    scrapBodyInput.value = "";
  }
  renderTrash();
  saveS();
  if (selected.length) playSystemSound("trash");
}

// The mount, window helpers, command availability table and runtime application
// registration moved into TypeScript with the rest of the window.

// --- Clipped pictures -------------------------------------------------------
//
// Scrapbook is curated material the writer chose, not a notepad, so a picture
// arrives the same way a quotation does: the writer clips it.
//
// A clip with a picture and no text is allowed to exist, because "clip now,
// describe later" is how people actually work. But an empty body means the
// clip is invisible to Searcher and to every project-context build, and the
// window says so plainly instead of quietly filling the body with generated
// text. Reading a picture produces a proposal; the writer keeps it or drops it.

const SCRAP_IMAGE_LIMIT = 4;
/** @type {any} */
let scrapReadingProposal = null;

/**
 * @param {any} scrap
 * @returns {any[]}
 */
function scrapPictures(scrap) {
  return (Array.isArray(scrap?.images) ? scrap.images : [])
    .map((/** @type {any} */ id) => imageAttachmentById(id))
    .filter(Boolean);
}

/**
 * A clip the writer can see but Searcher cannot.
 * @param {any} scrap
 * @returns {boolean}
 */
function scrapIsPictureOnly(scrap) {
  return scrapPictures(scrap).length > 0 && !String(scrap?.body || "").trim();
}

/**
 * @param {any} [files]
 * @returns {Promise<any>}
 */
async function clipPictureToScrapbook(files) {
  const project = getActiveProject();
  if (!project) {
    setStatus(tr("no_project_mounted"));
    window.AISystem6WindowManager.openWindow("projects");
    return;
  }
  const incoming = imageFilesFromList(files);
  if (!incoming.length) return;

  const built = await buildImageAttachments(incoming.slice(0, SCRAP_IMAGE_LIMIT), {
    projectId: project.id,
    surface: "scrapbook",
    limit: SCRAP_IMAGE_LIMIT,
  });
  if (!built.length) return;
  saveImageAttachments(built);
  createScrap(built[0].name || "", "", {
    images: built.map((/** @type {any} */ attachment) => attachment.id),
    sourceKind: "picture",
  });
  setStatus(tr("scrap_picture_clipped", built.length));
}

function clipPictureToScrapbookFromPicker() {
  if (typeof openTransientFilePicker !== "function") return;
  openTransientFilePicker({
    accept: IMAGE_ATTACHMENT_ACCEPT,
    multiple: true,
    onSelect: (/** @type {any} */ files) => clipPictureToScrapbook(files),
  });
}

// The picture strip and the reading proposal's panel are drawn by the window
// module; reading the picture, keeping or discarding it stay here.

async function readSelectedScrapPicture() {
  const scrap = getProjectScraps().find((/** @type {any} */ item) => item.id === selectedScrapId);
  const picture = scrapPictures(scrap)[0];
  if (!picture) return;

  setStatus(tr("scrap_reading_picture", picture.name || ""));
  try {
    const result = await analyzeImageAttachment(picture, {
      mode: "writing-context",
      modelName: typeof getLocalModelRequestName === "function" ? getLocalModelRequestName() : "",
      signal: typeof getLongTaskSignal === "function" ? getLongTaskSignal() : null,
    });
    if (!result.text) throw new Error(tr("image_vision_empty"));
    // Held in memory only. Nothing reaches the clip until the writer keeps it.
    scrapReadingProposal = {
      scrapId: scrap.id,
      text: result.text,
      model: result.model,
      picture,
      mode: result.mode,
    };
    renderScrapReadingProposal();
    setStatus(tr("scrap_reading_ready"));
  } catch (error) {
    if (typeof isAbortError === "function" && isAbortError(error)) return;
    setStatus(tr("image_vision_failed", friendlyErrorDetail(error)));
  }
}

function keepScrapReadingProposal() {
  if (!scrapReadingProposal) return;
  const scrap = getProjectScraps().find((/** @type {any} */ item) => item.id === scrapReadingProposal.scrapId);
  if (!scrap) return;
  const existing = String(scrap.body || "").trim();
  // Keep the provenance with the text. Months later the writer must still be
  // able to tell a model's reading of a picture from their own words.
  const evidence = imageAttachmentEvidenceMarkdown(scrapReadingProposal.picture, {
    mode: scrapReadingProposal.mode,
    model: scrapReadingProposal.model,
  });
  const kept = evidence
    ? `${evidence}\n\n${scrapReadingProposal.text}`
    : scrapReadingProposal.text;
  scrap.body = existing ? `${existing}\n\n${kept}` : kept;
  refreshScrapMetadata(scrap, { updateTitle: !scrap.title });
  noteScrapChanged(scrap);
  scrapReadingProposal = null;
  renderScraps();
  saveS();
  setStatus(tr("scrap_reading_kept"));
}

function discardScrapReadingProposal() {
  if (!scrapReadingProposal) return;
  scrapReadingProposal = null;
  renderScrapReadingProposal();
  setStatus(tr("scrap_reading_discarded"));
}

// Scrapbook's coordination surface (P4 pre-B/B6): clipping from other windows,
// transfer formatting, and the scrapbook commands the desk names.
window.AISystem6Scrapbook = Object.freeze({
  markSelectedScrapAsOpenQuestion,
  migrateMachineClipBody,
  getAssistantSelection,
  clipAssistantSelection,
  clipTeachTextSelectionToScrapbook,
  formatScrapsForTransfer,
  formatScrapBilingualMarkdown,
  scrapHasTranslation,
});
})();
