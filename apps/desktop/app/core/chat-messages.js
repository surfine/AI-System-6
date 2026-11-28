// @ts-check
// Core runtime module: chat-messages.

// Loaded before app.js as a classic script; shares the AI System 6 global scope.

// A local handle on the desk-state save (floppy budget); the namespace's
// arrow still resolves the live function on every call.
const saveC = window.AISystem6DeskState.saveDeskState;



// One query for a message's content node; every reader of a bubble's body
// goes through here so the selector has a single spelling.
/**
 * @param {any} item
 * @returns {any}
 */
function messageBody(item) {
  return item.querySelector(".message-content");
}

/**
 * @param {any} targetLanguage
 * @returns {any}
 */
function translationButtonLabel(targetLanguage) {
  return targetLanguage === "zh" ? tr("translate_to_chinese") : tr("translate_to_english");
}

/**
 * @param {any} actions
 * @param {any} item
 * @param {any} role
 * @param {any} content
 * @returns {any}
 */
function appendMessageTranslation(actions, item, role, content) {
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
    const error = /** @type {any} */ (rawError);
      setStatus(tr("translation_failed", friendlyErrorDetail(error)));
    } finally {
      translateBtn.disabled = false;
      translateBtn.textContent = originalLabel;
    }
  };

  actions.append(translateBtn);
}

/**
 * @param {any} contextItem
 * @returns {any}
 */
function formatClioTalkGroundingSource(contextItem) {
  if (!contextItem) return null;
  const label = typeof contextSourceLabel === "function"
    ? contextSourceLabel(contextItem)
    : (contextItem.title || contextItem.source || contextItem.name || "");
  if (!label) return null;
  const citation = contextItem.citationId || (typeof sourceCitationForContextItem === "function" ? sourceCitationForContextItem(contextItem) : "");
  return {
    key: typeof getContextSourceKey === "function" ? getContextSourceKey(contextItem) : `${contextItem.kind || "context"}:${contextItem.id || label}`,
    citation,
    label,
    kind: contextItem.kind || contextItem.type || "",
  };
}

function clioTalkAttachedClipSources() {
  if (!attachedClipIds?.size) return [];
  return [...attachedClipIds].map((/** @type {any} */ id) => {
    const scrap = scraps.find((/** @type {any} */ item) => item.id === id && isInActiveProject(item));
    if (!scrap) return null;
    return formatClioTalkGroundingSource({
      id: scrap.id,
      title: scrap.title,
      source: /** @type {any} */ (scrap.source)?.url || scrap.title,
      sourceType: /** @type {any} */ (scrap.source)?.type || "",
      site: /** @type {any} */ (scrap.source)?.site || "",
      url: /** @type {any} */ (scrap.source)?.url || "",
      kind: "scrap",
      projectId: scrap.projectId,
      tags: scrap.tags || [],
    });
  }).filter(Boolean);
}

/** @type {any} */
let sideAskClioTalkSession = null;
let sideAskClioTalkAnchor = "";
/** @type {any} */
let quickDraftClioTalkSession = null;
let clioTalkAutoFollow = true;
let clioTalkTemporaryMode = false;
let clioProductHelpRoute = { route: "chat", reason: "ordinary-chat", topics: [] };
let clioTalkFindQuery = "";
let clioTalkFindMatchIndex = -1;
let pendingClioTalkFileName = "";
const clioTalkUseResultUndoByMessageId = new Map();

function getPendingClioTalkFileName() {
  if (!pendingClioTalkFileName) pendingClioTalkFileName = window.AISystem6ExportImport.getChatFileTitle();
  return pendingClioTalkFileName;
}

function getPendingClioTalkFolder() {
  if (typeof getSelectedFolder !== "function" || typeof getProjectFolders !== "function") return null;
  return getSelectedFolder() || getProjectFolders()[0] || null;
}

function clioTalkPendingObjectPath() {
  const project = getActiveProject();
  if (!project) return "";
  const folder = getPendingClioTalkFolder();
  const folderPath = folder && typeof getFolderPath === "function"
    ? getFolderPath(folder.id).join(" / ")
    : (typeof window.AISystem6ProjectDisk.preferredFolderName === "function" ? window.AISystem6ProjectDisk.preferredFolderName() : "");
  return [project.name, folderPath, getPendingClioTalkFileName()].filter(Boolean).join(" / ");
}

function clioTalkIsNearLatest() {
  if (!messagesEl) return true;
  return messagesEl.scrollHeight - messagesEl.scrollTop - messagesEl.clientHeight <= 56;
}

function syncClioTalkScrollAffordance() {
  if (!clioScrollLatestButton) return;
  clioScrollLatestButton.classList.toggle("is-hidden", clioTalkAutoFollow || clioTalkIsNearLatest());
}

function handleClioTalkMessagesScroll() {
  clioTalkAutoFollow = clioTalkIsNearLatest();
  syncClioTalkScrollAffordance();
}

function scrollMessagesToLatest({ force = false } = {}) {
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

/**
 * @param {any} [query]
 * @param {any} [options]
 * @returns {Promise<any>}
 */
async function findInClioTalkConversation(query = "", options = {}) {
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
  const matches = conversation.filter((/** @type {any} */ message) => (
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
    /** @type {HTMLElement} */ (item).tabIndex = -1;
    /** @type {HTMLElement} */ (item).scrollIntoView({ behavior: "smooth", block: "center" });
    /** @type {HTMLElement} */ (item).focus({ preventScroll: true });
  }
  setStatus(tr("clio_find_result", clioTalkFindMatchIndex + 1, matches.length));
  return record;
}

async function findNextInClioTalkConversation() {
  return findInClioTalkConversation(clioTalkFindQuery, {
    prompt: !clioTalkFindQuery,
    advance: true,
  });
}

function renderClioTalkWelcome() {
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

function clioTalkModelReady() {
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
function modelReadyForRequests() {
  return clioTalkModelReady() === true;
}

// Direct ClioTalk images have two lives. A pending entry owns the browser File
// the writer just chose. An active entry owns the bounded inline copy that may
// be saved with the Chat and, for an own-key cloud route, a signed one-hour
// token that exists only in this tab. No entry from either map is serialized.
let pendingClioImageInputs = new Map();
let activeClioImageInputs = new Map();
let clioImageGeneration = 0;
let clioImageCredentialGeneration = 0;
/** @type {any} */
let clioImageExpiryTimer = null;
let clioImagePreparationTail = Promise.resolve();
let clioImageOriginRevision = 0;
let clioImageOriginCache = { revision: -1, origins: new Map() };

function clioImageOwnKeyMode() {
  if (typeof cloudConfig === "undefined" || !cloudConfig?.active || cloudConfig.provider !== "deepseek") return false;
  const mode = typeof cloudCredentialMode === "function" ? cloudCredentialMode() : "none";
  return mode === "byok" || mode === "stored";
}

function currentClioImageCredentialScope() {
  if (!clioImageOwnKeyMode()) return "inline";
  const mode = cloudCredentialMode();
  return `deepseek:${mode}:${String(cloudConfig?.credentialId || clioImageCredentialGeneration)}`;
}

/**
 * @param {any} input
 * @returns {any}
 */
function clioImageSafeDescriptor(input) {
  return normalizeClioImageInput(input) || null;
}

function invalidateClioImageOriginCache() {
  clioImageOriginRevision += 1;
  clioImageOriginCache = { revision: -1, origins: new Map() };
}

/**
 * @param {any} [messages]
 * @returns {any}
 */
function clioImageInputOrigins(messages = conversation) {
  if (messages === conversation && clioImageOriginCache.revision === clioImageOriginRevision) {
    return clioImageOriginCache.origins;
  }
  const byId = new Map();
  (Array.isArray(messages) ? messages : []).forEach((/** @type {any} */ message) => {
    normalizeClioImageInputs(message?.imageInputs || []).forEach((/** @type {any} */ input) => byId.set(input.clientId, input));
  });
  if (messages === conversation) {
    clioImageOriginCache = { revision: clioImageOriginRevision, origins: byId };
  }
  return byId;
}

/**
 * @param {any} [messages]
 * @returns {any}
 */
function clioImageInlineCharsForMessages(messages = []) {
  return [...clioImageInputOrigins(messages).values()]
    .reduce((/** @type {any} */ sum, /** @type {any} */ input) => sum + String(input.inlineDataUrl || "").length, 0);
}

function clioImageProjectInlineChars() {
  const files = typeof getProjectFiles === "function" ? getProjectFiles() : [];
  const stored = files
    .filter((/** @type {any} */ file) => file?.type === "chat")
    .reduce((/** @type {any} */ sum, /** @type {any} */ file) => sum + clioImageInlineCharsForMessages(file.messages || []), 0);
  const activeFile = typeof getActiveConversationFile === "function" ? getActiveConversationFile() : null;
  return activeFile ? stored - clioImageInlineCharsForMessages(activeFile.messages || []) + clioImageInlineCharsForMessages(conversation) : stored;
}

/**
 * @param {any} [ids]
 * @returns {any}
 */
function clioImagePersistentDescriptors(ids = []) {
  return Array.from(ids || [])
    .map((/** @type {any} */ id) => activeClioImageInputs.get(String(id || "")))
    .map(clioImageSafeDescriptor)
    .filter(Boolean);
}

/**
 * @param {any} [ids]
 * @returns {any}
 */
function clioImageReceiptDescriptors(ids = []) {
  return clioImagePersistentDescriptors(ids).map((/** @type {any} */ descriptor) => {
    const { inlineDataUrl, ...input } = /** @type {any} */ (descriptor);
    return { ...input, inlineBytes: imageDataUrlDecodedBytes(inlineDataUrl) };
  });
}

function clioImageActiveIds() {
  const now = Date.now();
  const scope = currentClioImageCredentialScope();
  activeClioImageInputs.forEach((/** @type {any} */ input) => {
    if (input.fileToken && (input.fileExpiresAt <= now || input.credentialScope !== scope)) {
      input.fileToken = "";
      input.fileExpiresAt = 0;
      input.transport = "inline";
    }
  });
  return [...activeClioImageInputs.values()]
    .filter((/** @type {any} */ input) => !input.removedAt && input.inlineDataUrl)
    .slice(0, IMAGE_ATTACHMENT_MODEL_LIMIT)
    .map((/** @type {any} */ input) => input.clientId);
}

/**
 * @param {any} [ids]
 * @returns {any}
 */
function clioImageInputsForIds(ids = []) {
  const requested = Array.isArray(ids) && ids.length ? ids : clioImageActiveIds();
  const scope = currentClioImageCredentialScope();
  const now = Date.now();
  return requested.map((/** @type {any} */ id) => activeClioImageInputs.get(String(id || ""))).filter(Boolean).map((/** @type {any} */ input) => {
    if (input.fileToken && (input.fileExpiresAt <= now || input.credentialScope !== scope)) {
      input.fileToken = "";
      input.fileExpiresAt = 0;
      input.transport = "inline";
    }
    return input;
  }).filter((/** @type {any} */ input) => input.inlineDataUrl && !input.removedAt).slice(0, IMAGE_ATTACHMENT_MODEL_LIMIT);
}

function scheduleClioImageExpiry() {
  clearTimeout(clioImageExpiryTimer);
  const expiries = [...activeClioImageInputs.values()]
    .map((/** @type {any} */ input) => Number(input.fileExpiresAt || 0))
    .filter((/** @type {any} */ value) => value > Date.now());
  if (!expiries.length) return;
  const delay = Math.max(50, Math.min(...expiries) - Date.now() + 25);
  clioImageExpiryTimer = setTimeout(() => {
    clioImageActiveIds();
    renderAttachedClips();
    scheduleClioImageExpiry();
  }, Math.min(delay, 0x7fffffff));
}

function clioImageCredentialHeaders() {
  /** @type {any} */
  const headers = {};
  if (typeof cloudRuntimeApiKey === "string" && cloudRuntimeApiKey) {
    headers["X-AI-System6-Cloud-API-Key"] = cloudRuntimeApiKey;
  } else if (cloudConfig?.credentialId) {
    headers["X-AI-System6-Cloud-Credential-ID"] = String(cloudConfig.credentialId);
  }
  return headers;
}

/**
 * @param {any} input
 * @param {any} [signal]
 * @returns {Promise<any>}
 */
async function deleteClioRemoteImage(input, signal = null) {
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

/**
 * @param {any} clientId
 * @returns {any}
 */
function markClioImageRemoved(clientId) {
  const removedAt = new Date().toISOString();
  conversation.forEach((/** @type {any} */ message) => {
    if (!Array.isArray(message?.imageInputs)) return;
    message.imageInputs = message.imageInputs.map((/** @type {any} */ input) => input?.clientId === clientId ? { ...input, removedAt } : input);
  });
  invalidateClioImageOriginCache();
}

/**
 * @param {any} pending
 * @returns {any}
 */
function releasePendingClioImageSource(pending) {
  pending?.prepareController?.abort?.();
  if (pending?.objectUrl) URL.revokeObjectURL(pending.objectUrl);
  if (pending?.prepared) pending.prepared.inlineBlob = null;
  if (pending) {
    pending.file = null;
    pending.objectUrl = "";
    pending.prepared = null;
  }
}

/**
 * @param {any} input
 * @returns {any}
 */
function releaseActiveClioImageSource(input) {
  if (!input) return;
  if (input.objectUrl) URL.revokeObjectURL(input.objectUrl);
  input.file = null;
  input.objectUrl = "";
  input.inlineBlob = null;
}

/**
 * @param {any} clientId
 * @param {any} [options]
 * @returns {any}
 */
function removeClioImageInput(clientId, options = {}) {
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

/**
 * @param {any} [options]
 * @returns {any}
 */
function clearClioImageInputs(options = {}) {
  if ([...pendingClioImageInputs.values()].some((/** @type {any} */ input) => input.state === "uploading")) {
    activeAbortController?.abort();
  }
  clioImageGeneration += 1;
  [...pendingClioImageInputs.keys()].forEach((/** @type {any} */ id) => removeClioImageInput(id, { persist: options.persist }));
  [...activeClioImageInputs.keys()].forEach((/** @type {any} */ id) => removeClioImageInput(id, { persist: options.persist }));
  pendingClioImageInputs = new Map();
  activeClioImageInputs = new Map();
  clearTimeout(clioImageExpiryTimer);
  renderAttachedClips();
}

/**
 * @param {any} [reasonKey]
 * @returns {any}
 */
function invalidateClioImageFileTokens(reasonKey = "clio_image_credential_changed") {
  if ([...pendingClioImageInputs.values()].some((/** @type {any} */ input) => input.state === "uploading")) {
    activeAbortController?.abort();
  }
  clioImageGeneration += 1;
  clioImageCredentialGeneration += 1;
  activeClioImageInputs.forEach((/** @type {any} */ input) => {
    if (input.fileToken) void deleteClioRemoteImage(input);
    input.fileToken = "";
    input.fileExpiresAt = 0;
    input.transport = "inline";
    input.credentialScope = "";
  });
  if (activeClioImageInputs.size && typeof setStatus === "function") setStatus(tr(reasonKey));
  renderAttachedClips();
}

function restoreClioImageInputsFromConversation() {
  clearClioImageInputs({ persist: false });
  invalidateClioImageOriginCache();
  const origins = clioImageInputOrigins(conversation);
  for (const input of origins.values()) {
    if (input.removedAt || !input.inlineDataUrl) continue;
    const runtime = /** @type {any} */ (normalizeClioImageInput({ ...input, state: "active", transport: "inline" }, { includeRuntime: true }));
    if (runtime) activeClioImageInputs.set(runtime.clientId, runtime);
    if (activeClioImageInputs.size >= IMAGE_ATTACHMENT_MODEL_LIMIT) break;
  }
  renderAttachedClips();
}

/**
 * @param {any} pending
 * @returns {any}
 */
function startPendingClioImagePreparation(pending) {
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
    pending.state = "preparing";
    renderAttachedClips();
    return prepareClioImageInline(pending.file, { signal: controller.signal });
  });
  pending.preparePromise = queued.then((/** @type {any} */ prepared) => {
    if (pendingClioImageInputs.get(pending.clientId) !== pending) return null;
    pending.prepared = prepared;
    pending.prepareError = null;
    pending.state = "pending";
    renderAttachedClips();
    return prepared;
  }, (/** @type {any} */ error) => {
    pending.prepareError = error;
    if (pendingClioImageInputs.get(pending.clientId) === pending) {
      pending.state = error?.name === "AbortError" ? "pending" : "failed";
      renderAttachedClips();
    }
    return null;
  });
  clioImagePreparationTail = pending.preparePromise.then(() => undefined);
  return pending.preparePromise;
}

/**
 * @param {any} [files]
 * @returns {any}
 */
function addPendingClioImageFiles(files = []) {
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
    const pending = {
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

function openClioImagePicker() {
  openTransientFilePicker({
    accept: CLIO_IMAGE_ACCEPT,
    multiple: true,
    onSelect: addPendingClioImageFiles,
  });
}

function clioTalkImageChipRecords() {
  const now = Date.now();
  return [
    ...[...pendingClioImageInputs.values()].map((/** @type {any} */ input) => ({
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
    ...[...activeClioImageInputs.values()].map((/** @type {any} */ input) => ({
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

/**
 * @param {any} input
 * @param {any} body
 * @param {any} signal
 * @returns {Promise<any>}
 */
async function uploadClioImageFile(input, body, signal) {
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
  const data = await response.json().catch(() => ({}));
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

/**
 * @param {any} signal
 * @returns {Promise<any>}
 */
async function preparePendingClioImages(signal) {
  if (!pendingClioImageInputs.size) return { ok: true, newIds: [] };
  const generation = ++clioImageGeneration;
  /** @type {any} */
  const staged = [];
  let addedChars = 0;
  const existingChatImageChars = clioImageInlineCharsForMessages(conversation);
  const existingProjectImageChars = clioImageProjectInlineChars();
  let requestFileBytes = [...activeClioImageInputs.values()]
    .filter((/** @type {any} */ input) => input.fileToken && input.fileExpiresAt > Date.now())
    .reduce((/** @type {any} */ sum, /** @type {any} */ input) => sum + Math.max(0, Number(input.fileBytes || input.size || 0) || 0), 0);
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
      const runtime = normalizeClioImageInput({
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
      }, { includeRuntime: true });
      if (!runtime) throw new Error("clio_image_prepare_failed");
      if (clioImageOwnKeyMode()) {
        pending.state = "uploading";
        renderAttachedClips();
        const uploadBody = prepared.animated && /image\/(?:gif|webp)/i.test(runtime.type)
          ? (pending.file.type ? pending.file : new Blob([pending.file], { type: runtime.type }))
          : prepared.inlineBlob;
        if (!uploadBody) throw new Error("clio_image_prepare_failed");
        if (requestFileBytes + uploadBody.size > CLIO_IMAGE_MAX_REQUEST_BYTES) {
          throw new Error("clio_image_request_budget");
        }
        requestFileBytes += uploadBody.size;
        Object.assign(runtime, await uploadClioImageFile(runtime, uploadBody, signal));
        /** @type {any} */ (runtime).credentialScope = currentClioImageCredentialScope();
        /** @type {any} */ (runtime).expiresAt = new Date(/** @type {any} */ (runtime).fileExpiresAt).toISOString();
      }
      releaseActiveClioImageSource(runtime);
      staged.push(runtime);
    }
    if (generation !== clioImageGeneration) throw new DOMException("Aborted", "AbortError");
    staged.forEach((/** @type {any} */ input) => activeClioImageInputs.set(input.clientId, input));
    staged.forEach((/** @type {any} */ input) => {
      const pending = pendingClioImageInputs.get(input.clientId);
      releasePendingClioImageSource(pending);
      pendingClioImageInputs.delete(input.clientId);
    });
    renderAttachedClips();
    scheduleClioImageExpiry();
    return { ok: true, newIds: staged.map((/** @type {any} */ input) => input.clientId) };
  } catch (rawError) {
    const error = /** @type {any} */ (rawError);
    const cleanupSignal = typeof AbortSignal !== "undefined" && typeof AbortSignal.timeout === "function"
      ? AbortSignal.timeout(10000)
      : null;
    await Promise.all(staged
      .filter((/** @type {any} */ input) => input.fileToken)
      .map((/** @type {any} */ input) => deleteClioRemoteImage(input, cleanupSignal)));
    staged.forEach(releaseActiveClioImageSource);
    pendingClioImageInputs.forEach((/** @type {any} */ input) => { input.state = signal?.aborted ? "pending" : "failed"; });
    renderAttachedClips();
    if (signal?.aborted) {
      // Abort must leave a visible status — silent cancel looked like a dual Send
      // (button idle, no receipt).
      setStatus(tr("stopped"));
    } else {
      const budgetError = ["clio_image_chat_budget", "clio_image_project_budget", "clio_image_request_budget"]
        .includes(/** @type {any} */ (error)?.message);
      setStatus(tr(budgetError ? /** @type {any} */ (error).message : "clio_image_upload_failed", ""));
    }
    return { ok: false, newIds: [], error };
  }
}

/**
 * @param {any} messages
 * @param {any} [ids]
 * @returns {any}
 */
function attachClioImageInputsToMessages(messages, ids = []) {
  const inputs = clioImageInputsForIds(ids);
  if (!inputs.length) return messages;
  return attachImagesToModelMessages(messages, inputs, { limit: IMAGE_ATTACHMENT_MODEL_LIMIT });
}

/**
 * @param {any} [messages]
 * @returns {any}
 */
function clioPayloadCarriesFileToken(messages = []) {
  return Array.isArray(messages) && messages.some((/** @type {any} */ message) => Array.isArray(message?.content)
    && message.content.some((/** @type {any} */ block) => block?.type === "file" && block.file_id));
}

/**
 * @param {any} payload
 * @returns {any}
 */
function clioInlineFallbackPayload(payload) {
  const byToken = new Map(
    [...activeClioImageInputs.values()]
      .filter((/** @type {any} */ input) => input.fileToken && input.inlineDataUrl)
      .map((/** @type {any} */ input) => [input.fileToken, input.inlineDataUrl])
  );
  return {
    ...payload,
    messages: (payload.messages || []).map((/** @type {any} */ message) => !Array.isArray(message?.content) ? message : ({
      ...message,
      content: message.content.map((/** @type {any} */ block) => {
        if (block?.type !== "file") return block;
        const inlineDataUrl = byToken.get(String(block.file_id || ""));
        return inlineDataUrl
          ? { type: "image_url", image_url: { url: inlineDataUrl, detail: "original" } }
          : block;
      }),
    })),
  };
}

/**
 * @param {any} response
 * @param {any} payload
 * @param {any} signal
 * @param {any} [options]
 * @returns {Promise<any>}
 */
async function retryCloudFilePayloadInline(response, payload, signal, options = {}) {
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

function syncClioTalkModelAvailability() {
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
/**
 * @param {any} [body]
 * @returns {any}
 */
function clioRunHash(body = "") {
  return window.AISystem6PromptFilesRuntime?.hashPromptBody(String(body || ""))
    || `length-${String(body || "").length}`;
}

/**
 * @param {any} file
 * @param {any} [fallback]
 * @returns {any}
 */
function clioTalkProjectObjectPath(file, fallback = "") {
  if (!file) return fallback;
  if (file.path) return String(file.path);
  const folderPath = file.folderId && typeof getFolderPath === "function"
    ? getFolderPath(file.folderId).join(" / ")
    : "";
  return [getActiveProject()?.name, folderPath, file.name].filter(Boolean).join(" / ") || fallback || file.name;
}

/**
 * @param {any} file
 * @param {any} [overrides]
 * @returns {any}
 */
function clioTalkFileDescriptor(file, overrides = {}) {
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

function getClioTalkPromptFileDescriptors() {
  const runtime = window.AISystem6PromptFilesRuntime;
  if (!runtime) return [];
  return [
    ["cliotalk.main", "prompt"],
    ["system.model-boundaries", "policy"],
  ].map(([id, kind]) => {
    const resolved = /** @type {any} */ (runtime.resolvePromptFile(String(id || ""), kind === "prompt" ? activeProjectId : null, currentLanguage));
    const system = (window.AISystem6PromptFiles || []).find((/** @type {any} */ item) => item.id === id);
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

/**
 * @param {any} [userText]
 * @param {any} [options]
 * @returns {any}
 */
function getClioTalkPendingSkillDescriptors(userText = "", options = {}) {
  const temporaryChat = options.temporaryChat === true || clioTalkTemporaryMode;
  const manual = [...(window.nextTaskSkillIds || [])]
    .map((/** @type {any} */ id) => getProjectFiles().find((/** @type {any} */ file) => file.id === id && file.artifactKind === "ai-skill"))
    .map((/** @type {any} */ file) => ({ file, parsed: file && typeof parseProjectSkillFile === "function" ? parseProjectSkillFile(file) : null, reason: "user order" }))
    .filter((/** @type {any} */ entry) => entry.file && entry.parsed?.valid);
  const automatic = !temporaryChat && typeof getAutoCallableProjectSkills === "function"
    ? getAutoCallableProjectSkills(String(userText || ""))
        .filter((/** @type {any} */ entry) => !manual.some((/** @type {any} */ selected) => selected.file.id === entry.file.id))
        .map((/** @type {any} */ entry) => ({ ...entry, reason: "project opt-in auto call" }))
    : [];
  return [...manual, ...automatic].map(({ file, parsed, reason }) => clioTalkFileDescriptor(file, {
    kind: "skill",
    name: parsed?.manifest?.name || file.name,
    version: parsed?.manifest?.version || "",
    reason,
  }));
}

function getClioTalkPendingHarnessDescriptor() {
  const id = String(window.nextTaskHarnessFileId || "");
  if (!id) return null;
  const file = getProjectFiles().find((/** @type {any} */ item) => item.id === id && item.artifactKind === "task-config");
  return file ? clioTalkFileDescriptor(file, { kind: "harness" }) : null;
}

/**
 * @param {any} [options]
 * @returns {any}
 */
function getClioTalkPendingInputDescriptors(options = {}) {
  const temporaryChat = options.temporaryChat === true || clioTalkTemporaryMode;
  /** @type {any} */
  const inputs = [];
  const activeChat = typeof getActiveConversationFile === "function" ? getActiveConversationFile() : null;
  if (!temporaryChat && activeChat) inputs.push(clioTalkFileDescriptor(activeChat, {
    kind: "chat",
    body: typeof formatChatFileMarkdown === "function" ? formatChatFileMarkdown(activeChat) : formatChatFile(activeChat),
  }));
  [...(window.nextTaskInputFileIds || [])].forEach((/** @type {any} */ id) => {
    const file = getProjectFiles().find((/** @type {any} */ item) => item.id === id);
    if (file) inputs.push(clioTalkFileDescriptor(file, {
      kind: "input",
      body: file.type === "chat" && typeof formatChatFileMarkdown === "function"
        ? formatChatFileMarkdown(file)
        : String(file.body || ""),
    }));
  });
  [...(attachedClipIds || [])].forEach((/** @type {any} */ id) => {
    const scrap = scraps.find((/** @type {any} */ item) => item.id === id && isInActiveProject(item));
    if (scrap) inputs.push(clioTalkFileDescriptor(scrap, {
      kind: "scrap",
      name: scrap.title,
      path: `${getActiveProject()?.name || ""} / Scrapbook / ${scrap.title}`,
      body: (typeof scrapDocumentText === "function" ? scrapDocumentText(scrap) : scrap.body),
    }));
  });
  if (!temporaryChat && typeof hasMountedFileDiskContext === "function" && hasMountedFileDiskContext()) {
    mountedTextDisk.files.forEach((/** @type {any} */ name) => inputs.push(clioTalkFileDescriptor(null, {
      id: `file-floppy:${name}`,
      kind: "file-floppy",
      name,
      path: `${tr("file_floppy")} / ${name}`,
      body: mountedTextDisk.fileBodies?.[name] || "",
    })));
  }
  if (!temporaryChat && typeof getProjectMemoryFiles === "function") {
    getProjectMemoryFiles({ activeOnly: true }).forEach((/** @type {any} */ file) => inputs.push(clioTalkFileDescriptor(file, { kind: "project-memory" })));
  }
  [...(window.nextTaskRetrospectiveIds || [])].forEach((/** @type {any} */ id) => {
    const file = getProjectFiles().find((/** @type {any} */ item) => item.id === id && item.artifactKind === "retrospective");
    if (file) inputs.push(clioTalkFileDescriptor(file, { kind: "retrospective" }));
  });
  const seen = new Set();
  return inputs.filter((/** @type {any} */ input) => {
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
function renderClioTalkTally() {
  const tally = /** @type {HTMLElement | null} */ (document.querySelector("#clio-tally"));
  if (!tally) return;
  const turns = conversation.filter((/** @type {any} */ message) => ["user", "assistant"].includes(message.role)).length;
  const replies = conversation.filter((/** @type {any} */ message) => message.role === "assistant");
  const unkept = replies.filter((/** @type {any} */ message) => (
    !["inserted", "clipped", "saved"].includes(String(message?.replyReceipt?.state || "temporary"))
  )).length;
  const basis = new Set();
  replies.forEach((/** @type {any} */ message) => {
    (message.grounding?.sources || []).forEach((/** @type {any} */ source) => basis.add(source.key || source.label || ""));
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

function renderClioTalkFileBar() {
  const button = /** @type {HTMLButtonElement | null} */ (document.querySelector("#clio-chat-file-link"));
  const name = /** @type {HTMLElement | null} */ (document.querySelector("#clio-chat-file-name"));
  const path = /** @type {HTMLElement | null} */ (document.querySelector("#clio-chat-file-path"));
  if (!button || !name || !path) return;
  const file = typeof getActiveConversationFile === "function" ? getActiveConversationFile() : null;
  const project = getActiveProject();
  const keepButton = /** @type {HTMLElement | null} */ (document.querySelector("#clio-keep-temporary"));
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
  path.textContent = file
    ? clioTalkProjectObjectPath(file)
    : (project && started ? tr("clio_chat_file_path_pending", clioTalkPendingObjectPath()) : "");
  button.title = path.textContent || name.textContent;
}

function syncClioTalkConnectTitlebar() {
  const button = /** @type {HTMLElement | null} */ (document.getElementById("clio-connect-ai"));
  if (!button) return;
  const ready = clioTalkModelReady();
  const resolving = !ready && ["idle", "resolving"].includes(window.AISystem6ClioProvider?.snapshot?.()?.status || "idle");
  button.hidden = ready || resolving;
  button.textContent = tr("clio_connect_ai");
}

function syncClioTalkSendButton() {
  syncClioTalkConnectTitlebar();
  const sendButton = /** @type {HTMLButtonElement | null} */ (form?.querySelector("#send") || null);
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

/**
 * @param {any} isBusy
 * @returns {any}
 */
function setComposerSubmitMode(isBusy) {
  const button = /** @type {HTMLButtonElement | null} */ (form?.querySelector("#send") || null);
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
  const label = /** @type {HTMLElement | null} */ (button.querySelector(".composer-submit-label"));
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
const CLIO_ENTRY_AMBIENT_INPUT_KINDS = new Set(["chat", "project-memory", "file-floppy"]);
const CLIO_ENTRY_SHELF_INPUT_KINDS = new Set(["input", "scrap"]);

function renderClioTalkRunAssembly() {
  syncClioTalkSendButton();
  const loadout = /** @type {HTMLButtonElement | null} */ (document.querySelector("#clio-entry-loadout"));
  if (!loadout) return;
  const inputs = getClioTalkPendingInputDescriptors({ temporaryChat: clioTalkTemporaryMode })
    .filter((/** @type {any} */ entry) => !CLIO_ENTRY_AMBIENT_INPUT_KINDS.has(entry.kind) && !CLIO_ENTRY_SHELF_INPUT_KINDS.has(entry.kind));
  const skills = getClioTalkPendingSkillDescriptors(promptInput?.value || "", { temporaryChat: clioTalkTemporaryMode });
  const webSearchEntry = clioWebSearchToggleActive() ? [{ name: tr("clio_entry_web_search") }] : [];
  const carried = [...webSearchEntry, ...inputs, ...skills].map((/** @type {any} */ entry) => entry.label || entry.name).filter(Boolean);
  loadout.textContent = carried.length ? tr("clio_entry_carrying", carried.join(" · ")) : "";
  loadout.title = carried.length ? `${loadout.textContent}\n${tr("clio_entry_carrying_help")}` : "";
  loadout.setAttribute("aria-label", carried.length ? `${loadout.textContent} — ${tr("clio_entry_carrying_help")}` : "");
  loadout.disabled = !carried.length;
  renderClioTalkFileBar();
  renderClioTalkTally();
}

// Invocation receipts own snapshots. The window fields are only the latest
// Context Panel view; another task finishing cannot change an older receipt.
/**
 * @param {any} value
 * @returns {any}
 */
function clioTaskSnapshot(value) {
  if (value == null) return value;
  const copy = JSON.parse(JSON.stringify(value));
  const freeze = (/** @type {any} */ item) => {
    if (item && typeof item === "object") {
      Object.values(item).forEach(freeze);
      Object.freeze(item);
    }
    return item;
  };
  return freeze(copy);
}

/**
 * @param {any} [options]
 * @returns {any}
 */
function createClioTaskInvocation(options = {}) {
  const invocation = {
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

/**
 * @param {any} invocation
 * @param {any} signal
 * @param {any} [requireProjectMatch]
 * @returns {any}
 */
function assertClioTaskInvocationActive(invocation, signal, requireProjectMatch = false) {
  if (signal?.aborted || (requireProjectMatch && invocation
      && invocation.projectId !== String(activeProjectId || ""))) {
    const error = new Error("The writing task was stopped.");
    error.name = "AbortError";
    throw error;
  }
}

/**
 * @param {any} invocation
 * @param {any} [patch]
 * @returns {any}
 */
function updateClioTaskInvocation(invocation, patch = {}) {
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

/**
 * @param {any} payload
 * @param {any} invocation
 * @returns {any}
 */
function recordContextLoadout(payload, invocation) {
  const messages = Array.isArray(payload?.messages) ? payload.messages : [];
  const entries = messages.map((/** @type {any} */ message, /** @type {any} */ index) => {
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
    .filter((/** @type {any} */ item) => item.included === false || item.excluded)
    .map((/** @type {any} */ item) => ({ id: item.id || getContextSourceKey(item), kind: "skipped", label: contextSourceLabel(item), estimatedTokens: 0, reason: item.excluded ? "disabled by user" : "budget or ranking" }));
  // C08: compaction coverage rides the loadout (built by the lazy module).
  const compaction = window.AISystem6ChatCompaction?.compactionCoverage(compressedConversationMemory) || null;
  const loadout = {
    capturedAt: new Date().toISOString(), entries, skipped, compaction,
    promptTokens: entries.reduce((/** @type {any} */ sum, /** @type {any} */ entry) => sum + entry.estimatedTokens, 0),
    contextTokens: Number(invocation?.contextBudget?.contextTokens || 0),
  };
  const promptFiles = (invocation?.assembly?.promptFiles || []).map((/** @type {any} */ file) => ({ ...file }));
  const labelPromptMessage = (/** @type {any} */ message, /** @type {any} */ index) => {
    const content = modelMessageContentReceipt(message?.content || "");
    const matchedFile = promptFiles.find((/** @type {any} */ file) => file.hash === clioRunHash(content));
    if (matchedFile) return matchedFile.name;
    if (content.includes(window.AISystem6SystemIntegrity?.marker || "\u0000")) return "System Integrity · runtime";
    if (content.includes(window.AISystem6Humanizer?.marker || "\u0000")) return "Humanizer · runtime";
    if (content === clioTalkLanguageInstruction()) return "Interface Language · runtime";
    if (/\[skill:[^\]]+\]/.test(content)) return "Skill Envelope · runtime";
    if (/Project Memory|项目长期记忆/.test(content)) return "Project Memory Envelope · runtime";
    if (/retrospective files|复盘文件/.test(content)) return "Retrospective Envelope · runtime";
    return `Application message ${index + 1}`;
  };
  const messageStack = messages.map((/** @type {any} */ message, /** @type {any} */ index) => ({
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
    policyFiles: promptFiles.filter((/** @type {any} */ file) => file.kind === "policy"),
    promptStack: messageStack.filter((/** @type {any} */ message) => message.role === "system"),
    messageStack,
    skillFiles: (invocation?.assembly?.skillFiles || []).map((/** @type {any} */ file) => ({ ...file })),
    harnessFile: invocation?.assembly?.harnessFile || null,
    inputFiles: (invocation?.assembly?.inputFiles || []).map((/** @type {any} */ file) => ({ ...file })),
    imageInputs: (invocation?.assembly?.imageInputs || []).map((/** @type {any} */ input) => ({ ...input })),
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

/**
 * @param {any} [options]
 * @returns {any}
 */
function resetClioTalkRuntimeState(options = {}) {
  clearClioImageInputs({ persist: false });
  conversation.length = 0;
  invalidateClioImageOriginCache();
  clioProductHelpRoute = { route: "chat", reason: "ordinary-chat", topics: [] };
  activeChatFileId = null;
  lastClioWebSearchCall = null;
  compressedConversationMemory = { text: "", sourceMessages: 0, updatedAt: "" };
  attachedClipIds.clear();
  lastAssistantText = "";
  lastUserText = "";
  clioTalkFindQuery = "";
  clioTalkFindMatchIndex = -1;
  pendingClioTalkFileName = "";
  clioTalkUseResultUndoByMessageId.clear();
  clioTalkAutoFollow = true;
  if (messagesEl) messagesEl.replaceChildren();
  renderClioTalkWelcome();
  if (options.clearPrompt !== false && promptInput) promptInput.value = "";
  lastContextBudget = null;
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
  lastRetrievedContextItems = [];
  if (typeof ragRankCache !== "undefined" && typeof ragRankCache.clear === "function") ragRankCache.clear();
  renderAttachedClips();
  syncClioTalkScrollAffordance();
  renderClioTalkFileBar();
  renderClioTalkRunAssembly();
  scheduleRenderTasks("contextPanel");
  updateMenuState();
}

function snapshotClioTalkRuntimeState() {
  return {
    conversation: conversation.map((/** @type {any} */ item) => ({ ...item })),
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

/**
 * @param {any} [state]
 * @returns {any}
 */
function restoreClioTalkRuntimeState(state = null) {
  clioTalkTemporaryMode = false;
  resetClioTalkRuntimeState({ clearPrompt: true });
  if (!state) return false;
  conversation.push(...(Array.isArray(state.conversation) ? state.conversation : []).map((/** @type {any} */ item) => ({
    ...item,
    id: String(item.id || crypto.randomUUID()),
    role: item.role === "assistant" ? "assistant" : "user",
    content: String(item.content || ""),
    deliveryState: item.deliveryState === "sending" ? "failed" : String(item.deliveryState || ""),
  })));
  restoreClioImageInputsFromConversation();
  activeChatFileId = String(state.activeChatFileId || "") || null;
  const restored = state.compressedConversationMemory || {};
  if (restored.version === 1) {
    compressedConversationMemory = {
      ...compactionRecordVersion1({
        text: restored.text, throughMessageId: restored.throughMessageId,
        firstKeptMessageId: restored.firstKeptMessageId, coveredHash: restored.coveredHash,
        sourceMessages: restored.sourceMessages, model: restored.model,
        projectId: restored.projectId, chatId: restored.chatId,
      }),
      committed: restored.committed === true,
    };
  } else if (String(restored.text || "").trim()) {
    // legacy-unverified: keep the text readable; rebuild the identity only
    // when the covered message is still there to anchor it.
    const rebuildable = legacyCompactionIsRebuildable(restored);
    compressedConversationMemory = {
      version: 0,
      legacy: true,
      legacyRebuildable: rebuildable,
      text: String(restored.text || ""),
      sourceMessages: Number(restored.sourceMessages || 0),
      throughMessageId: rebuildable ? String(conversation[Number(restored.sourceMessages) - 1].id || "") : "",
      coveredHash: "",
      updatedAt: String(restored.updatedAt || ""),
      committed: false,
    };
  } else {
    compressedConversationMemory = { text: "", sourceMessages: 0, updatedAt: "" };
  }
  (Array.isArray(state.attachedClipIds) ? state.attachedClipIds : []).forEach((/** @type {any} */ id) => attachedClipIds.add(id));
  window.nextTaskInputFileIds = new Set(
    Array.isArray(state.nextTaskInputFileIds) ? state.nextTaskInputFileIds : []
  );
  lastAssistantText = String(state.lastAssistantText || "");
  lastUserText = String(state.lastUserText || "");
  if (promptInput) promptInput.value = String(state.prompt || "");
  messagesEl?.replaceChildren();
  conversation.forEach((item, index) => addMessage(item.role, item.content, {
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

function isQuickDraftClioTalkActive() {
  return !!sideAskClioTalkSession && sideAskClioTalkAnchor === "quickDraft";
}

function isSideAskClioTalkActive() {
  return !!sideAskClioTalkSession;
}

function clioTalkAssistantDisplayName() {
  return sideAskEnabled && !isMultiFinderMode()
    ? tr("sideask")
    : tr("assistant");
}

/**
 * @param {any} [anchorAppId]
 * @returns {any}
 */
function enterSideAskClioTalkSession(anchorAppId = sideAskAnchorAppId || "teachText") {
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

/**
 * @param {any} [options]
 * @returns {any}
 */
function exitSideAskClioTalkSession(options = {}) {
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

function enterQuickDraftClioTalkSession() {
  return enterSideAskClioTalkSession("quickDraft");
}

/**
 * @param {any} [options]
 * @returns {any}
 */
function exitQuickDraftClioTalkSession(options = {}) {
  if (!isQuickDraftClioTalkActive()) {
    if (options.clear === true) resetClioTalkRuntimeState({ clearPrompt: true });
    return false;
  }
  return exitSideAskClioTalkSession(options);
}

function currentQuickDraftForClioTalk() {
  const project = typeof getActiveProject === "function" ? getActiveProject() : null;
  return window.AISystem6QuickDraft?.getContextSnapshot?.()
    || quickDraftContextSnapshot(project?.quickDraft || {});
}

function formatQuickDraftForClioTalk() {
  const record = currentQuickDraftForClioTalk();
  const setupRecord = record.setup && typeof record.setup === "object" ? record.setup : {};
  const launchDayFormat = setupRecord.scenario === "first-day-hands-on" || setupRecord.scenario === "hands-on-review";
  /** @type {any} */
  const lines = [];
  /** @param {any} heading @param {any} body @param {number} [limit] */
  const pushSection = (heading, body, limit = 10000) => {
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
    ventLog.map((/** @type {any} */ entry, /** @type {any} */ index) => `${index + 1}. ${entry?.text || entry}`).join("\n"),
    6000
  );
  pushSection(
    tr("quick_draft_chat_materials"),
    chatMaterials.map((/** @type {any} */ item, /** @type {any} */ index) => [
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
    const sourceMap = record.materials
      .map((/** @type {any} */ item) => `- ${item.label || item.id || ""}`.trim())
      .filter((/** @type {any} */ item) => item !== "-")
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
/**
 * @param {any} [id]
 * @returns {any}
 */
function anchorHook(id = sideAskAnchorAppId) {
  return sideAskEnabled && !isMultiFinderMode() ? window.AISystem6SideAskAnchors?.[id] : null;
}

function clioTalkSideAskGroundingSource() {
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
  if (anchor === "timeMachine" && typeof currentTimeMachinePage !== "undefined" && /** @type {any} */ (currentTimeMachinePage)?.reader?.text) {
    const page = /** @type {any} */ (currentTimeMachinePage);
    return { key: "sideask:timeMachine", citation: "", label: `${tr("time_machine")} / ${page.reader.title || page.title || tr("time_machine")}`, kind: "sideask" };
  }
  return null;
}

/**
 * @param {any} [sources]
 * @returns {any}
 */
function uniqueClioTalkGroundingSources(sources = []) {
  const seen = new Set();
  return sources.filter((/** @type {any} */ source) => {
    if (!source?.label) return false;
    const key = source.key || source.label;
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}

/** C01: the chat conversation paths that must keep the WHOLE history and
 * block on overflow instead of running the destructive fitting pipeline. */
function isChatConversationTaskKind(taskKind = "chat") {
  const kind = String(taskKind || "").toLowerCase();
  return kind === "chat" || kind === "sideask" || kind === "side-ask" || kind === "";
}

/**
 * @param {any} [taskKind]
 * @param {any} [options]
 * @returns {any}
 */
function isClioTalkAnswerContractTask(taskKind = "chat", options = {}) {
  if (options.skipContext === true) return false;
  const kind = String(taskKind || "chat").toLowerCase();
  return !/writing-tool|translation|reader|scrapbook|docmap-question|clio-stage|slides|marp|dictation|speech|transcript/.test(kind);
}

/**
 * @param {any} [options]
 * @returns {any}
 */
function captureClioTalkGroundingSnapshot(options = {}) {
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
    ...(endfieldGrounding?.sources || []),
    ...(endfieldSourceGrounding?.sources || []),
    ...clioTalkAttachedClipSources(),
    ...usedContextItems.map(formatClioTalkGroundingSource),
    ...[...(window.lastTaskRetrospectiveIds || [])].map((/** @type {any} */ id) => {
      const file = getProjectFiles().find((/** @type {any} */ item) => item.id === id && item.artifactKind === "retrospective");
      return file ? { key: `retrospective:${file.id}`, label: file.name, kind: "retrospective" } : null;
    }).filter(Boolean),
    ...[...(window.lastTaskSkillIds || [])].map((/** @type {any} */ id) => {
      const file = getProjectFiles().find((/** @type {any} */ item) => item.id === id && item.artifactKind === "ai-skill");
      const manifest = /** @type {any} */ (file)?.skillManifest;
      return file ? { key: `skill:${file.id}`, label: `${manifest?.name || file.name} v${manifest?.version || ""}`, kind: "skill" } : null;
    }).filter(Boolean),
    ...(window.lastTaskExplicitInputFiles || []).map((/** @type {any} */ file) => ({
      key: `input:${file.id || file.name}`,
      label: file.name,
      kind: file.kind || "input",
    })),
  ]);
  const contextWasRequested = !!(
    sideAskSource
    || (endfieldGrounding?.sources?.length > 0)
    || (endfieldSourceGrounding?.sources?.length > 0)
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
      ? getProjectMemoryFiles({ activeOnly: true }).map((/** @type {any} */ file) => file.id)
      : [],
  };
}

// Sources are the spine of this product, so they render as objects — one chip
// per file, each openable — rather than as a run-on line of grey small print.
// When nothing was used, that is stated outright: silence would let the reader
// assume grounding that never happened.
/**
 * @param {any} item
 * @param {any} grounding
 * @returns {any}
 */
function appendMessageGrounding(item, grounding) {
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
    sources.forEach((/** @type {any} */ source, /** @type {any} */ index) => {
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
/**
 * @param {any} source
 * @returns {any}
 */
function revealClioTalkGroundingSource(source) {
  const anchor = /** @type {any} */ (window.AISystem6SideAskAnchors?.[source?.kind]);
  if (anchor) return void anchor.reveal(source);
  if (source?.kind === "endfield") {
    // Framed terminal: desk-made launch carries { evidence: n }; the app
    // scrolls to the row. Host may not be loaded yet.
    const index = Number(source.index) || 0;
    const launch = index ? { evidence: index } : null;
    const open = async () => {
      if (typeof ensureAppHost === "function") await ensureAppHost().catch(() => {});
      const frames = window.AISystem6AppFrames;
      if (typeof /** @type {any} */ (frames)?.openWithLaunch === "function") {
        await /** @type {any} */ (frames).openWithLaunch("endfieldTerminal", launch);
        return;
      }
      if (typeof window.AISystem6WindowManager.openWindow === "function") window.AISystem6WindowManager.openWindow("endfieldTerminal");
    };
    void open();
    return;
  }
  const contextItem = lastRetrievedContextItems?.find((/** @type {any} */ item) => (
    typeof getContextSourceKey === "function" && getContextSourceKey(item) === source?.key
  ));
  if (contextItem && typeof openCitationContextItem === "function") {
    openCitationContextItem(contextItem);
    return;
  }

  const registrySource = typeof buildProjectSourceRegistry === "function"
    ? buildProjectSourceRegistry().find((/** @type {any} */ item) => item.key === source?.key)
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
    ? getProjectFiles().find((/** @type {any} */ item) => item.id === id)
    : null;
  if (file && typeof revealChatFileInFinder === "function") {
    revealChatFileInFinder(file.id);
    return;
  }
  if (typeof window.AISystem6WindowManager.openWindow === "function") window.AISystem6WindowManager.openWindow("contextPanel");
}

/**
 * @param {any} item
 * @param {any} grounding
 * @returns {any}
 */
function decorateClioTalkInlineCitations(item, grounding) {
  const body = messageBody(item);
  const sources = Array.isArray(grounding?.sources) ? grounding.sources : [];
  if (!body || !sources.length) return;

  const sourceById = new Map();
  sources.forEach((/** @type {any} */ source, /** @type {any} */ index) => {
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
  /** @type {any} */
  const textNodes = [];
  while (walker.nextNode()) textNodes.push(walker.currentNode);

  textNodes.forEach((/** @type {any} */ node) => {
    const text = node.nodeValue || "";
    const pattern = /\[(S\d+)(?::\d+)?\]/g;
    let match;
    let cursor = 0;
    let changed = false;
    const fragment = document.createDocumentFragment();
    while ((match = pattern.exec(text))) {
      const mapped = sourceById.get(match[1]);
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
    node.replaceWith(fragment);
  });
}

/**
 * @param {any} [content]
 * @returns {any}
 */
function clioTalkHasChartableTable(content = "") {
  const text = String(content || "");
  return /(?:^|\n)\s*\|?.+\|.+\r?\n\s*\|?\s*:?-{3,}.*\|.*\r?\n(?:\s*\|?.*\d.*\|.*(?:\n|$)){2,}/m.test(text);
}

/**
 * @param {any} [options]
 * @param {any} [taskKind]
 * @returns {any}
 */
function clioTalkReplayOptions(options = {}, taskKind = "chat") {
  /** @type {Record<string, any>} */
  const replay = {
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
    replay.imageInputIds = options.imageInputIds.map((/** @type {any} */ id) => String(id || "")).filter(Boolean).slice(0, IMAGE_ATTACHMENT_MODEL_LIMIT);
  }
  return replay;
}

/**
 * @param {any} [options]
 * @returns {any}
 */
function clioTalkContinuationMessages(options = {}) {
  const messageId = String(options.continuationMessageId || "");
  if (!messageId) return [];
  const assistantIndex = conversation.findIndex((/** @type {any} */ message) => (
    message.id === messageId
    && message.role === "assistant"
    && String(message.content || "").trim()
  ));
  if (assistantIndex < 0) return [];
  const assistant = conversation[assistantIndex];
  const request = assistant.requestMessageId
    ? conversation.find((/** @type {any} */ message) => message.id === assistant.requestMessageId && message.role === "user")
    : [...conversation.slice(0, assistantIndex)].reverse().find((/** @type {any} */ message) => message.role === "user");
  if (!request?.content) return [];
  return [
    { role: "user", content: request.content },
    { role: "assistant", content: assistant.content },
  ];
}

function persistClioTalkConversationMutation() {
  if (clioTalkTemporaryMode) return true;
  let persisted = true;
  try {
    if (typeof window.AISystem6DocumentsChat.persistActiveChatFile === "function") window.AISystem6DocumentsChat.persistActiveChatFile();
  } catch (rawError) {
    const error = /** @type {any} */ (rawError);
    persisted = false;
    console.warn("ClioTalk Chat file persistence failed.", error);
  }
  try {
    if (typeof window.AISystem6WorkingSession.scheduleWorkingSessionSave === "function") window.AISystem6WorkingSession.scheduleWorkingSessionSave();
  } catch (rawError) {
    const error = /** @type {any} */ (rawError);
    persisted = false;
    console.warn("ClioTalk Working Session persistence failed.", error);
  }
  return persisted;
}

/**
 * @param {any} messageId
 * @param {any} [updates]
 * @returns {any}
 */
function updateClioTalkMessageRecord(messageId, updates = {}) {
  if (!messageId) return null;
  const record = conversation.find((/** @type {any} */ candidate) => candidate.id === messageId);
  if (!record) return null;
  Object.assign(record, updates);
  if (Object.prototype.hasOwnProperty.call(updates, "imageInputs")
    || Object.prototype.hasOwnProperty.call(updates, "imageInputIds")) {
    invalidateClioImageOriginCache();
  }
  persistClioTalkConversationMutation();
  return record;
}

/**
 * @param {any} messageId
 * @returns {any}
 */
function removeClioTalkMessageRecord(messageId) {
  if (!messageId) return false;
  const index = conversation.findIndex((/** @type {any} */ candidate) => candidate.id === messageId);
  if (index < 0) return false;
  conversation.splice(index, 1);
  invalidateClioImageOriginCache();
  lastAssistantText = [...conversation].reverse().find((/** @type {any} */ candidate) => candidate.role === "assistant")?.content || "";
  lastUserText = [...conversation].reverse().find((/** @type {any} */ candidate) => candidate.role === "user")?.content || "";
  persistClioTalkConversationMutation();
  return true;
}

// Discard a reply so that Edit > Undo can put the turn back where it stood.
/**
 * @param {any} messageId
 * @param {any} item
 * @returns {any}
 */
function discardClioTalkReply(messageId, item) {
  const index = conversation.findIndex((/** @type {any} */ candidate) => candidate.id === messageId);
  const record = conversation[index];
  const parent = item?.parentNode;
  const after = item?.nextSibling;
  if (!removeClioTalkMessageRecord(messageId)) return false;
  item?.remove();
  renderClioTalkTally();
  /** @type {any} */ (window.AISystem6DeskUndo)?.push?.({
    label: "undo_label_discard_reply",
    undo: () => {
      if (conversation.some((/** @type {any} */ candidate) => candidate.id === messageId)) return false;
      conversation.splice(Math.min(index, conversation.length), 0, record);
      invalidateClioImageOriginCache();
      lastAssistantText = [...conversation].reverse().find((/** @type {any} */ candidate) => candidate.role === "assistant")?.content || "";
      lastUserText = [...conversation].reverse().find((/** @type {any} */ candidate) => candidate.role === "user")?.content || "";
      persistClioTalkConversationMutation();
      if (parent?.isConnected) parent.insertBefore(item, after?.parentNode === parent ? after : null);
      renderClioTalkTally();
      return true;
    },
  });
  updateMenuState();
  return true;
}

/**
 * @param {any} record
 * @returns {any}
 */
function clioTalkReplyReceiptState(record) {
  const state = String(record?.replyReceipt?.state || "temporary");
  return ["inserted", "clipped", "saved", "undone"].includes(state) ? state : "temporary";
}

/**
 * @param {any} state
 * @returns {any}
 */
/** @param {any} state @returns {string} */
function clioTalkReplyReceiptKey(state) {
  return /** @type {Record<string, string>} */ ({
    inserted: "clio_reply_inserted",
    clipped: "clio_reply_clipped",
    saved: "clio_reply_saved_document",
    undone: "clio_reply_undone",
  })[state] || "clio_reply_temporary";
}

/**
 * @param {any} record
 * @returns {any}
 */
function clioTalkReplyReceiptLabel(record) {
  const state = clioTalkReplyReceiptState(record);
  const targetName = String(record?.replyReceipt?.destinationName || "").trim();
  if (targetName && ["inserted", "clipped", "saved"].includes(state)) {
    return tr("clio_reply_written_to", targetName);
  }
  return tr(clioTalkReplyReceiptKey(state));
}

/**
 * @param {any} item
 * @param {any} record
 * @returns {any}
 */
function appendClioTalkRunState(item, record) {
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
    : ["content_filter", "insufficient_system_resource"].includes(record?.finishReason)
      ? "clio_reply_provider_stopped"
      : record?.finishReason === "interrupted"
        ? "clio_reply_interrupted"
        : "clio_reply_stopped";
  label.textContent = tr(isPartialReply ? partialStateKey : "clio_message_not_sent");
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
    if (retryOptions.imageInputIds?.some((/** @type {any} */ id) => !activeClioImageInputs.has(id))) {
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

/**
 * @param {any} item
 * @param {any} record
 * @returns {any}
 */
function appendClioTalkRunReceipt(item, record) {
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
    link.addEventListener("click", () => revealChatFileInFinder(record.runRecordId));
    receipt.append(link);
  }
  body.append(receipt);
}

// Before/After are a confirmation, not a reading surface: a short excerpt keeps
// the pinned outcome block a predictable height in both themes.
/** @param {any} value @param {{ fromEnd?: boolean, limit?: number }} [options] */
function compactClioTalkUseResultPreview(value, { fromEnd = false, limit = 180 } = {}) {
  const normalized = String(value || "").replace(/\r\n?/g, "\n").trim();
  if (!normalized) return tr("clio_preview_empty");
  if (normalized.length <= limit) return normalized;
  return fromEnd ? `…${normalized.slice(-limit)}` : `${normalized.slice(0, limit)}…`;
}

// The dialog subject is one ellipsized line, so the reply must collapse to a
// single run of text before the browser truncates it.
/**
 * @param {any} content
 * @returns {any}
 */
function clioTalkUseResultSubjectLine(content) {
  const normalized = String(content || "").replace(/\s+/g, " ").trim();
  if (!normalized) return tr("clio_preview_empty");
  return normalized.length <= 200 ? normalized : `${normalized.slice(0, 200)}…`;
}

/**
 * @param {any} input
 * @returns {any}
 */
function clioTalkUseResultSelection(input) {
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

/**
 * @param {any} current
 * @param {any} addition
 * @returns {any}
 */
function appendClioTalkUseResultText(current, addition) {
  const before = String(current || "");
  const next = String(addition || "").trim();
  if (!before.trim()) return next;
  if (!next) return before;
  const separator = before.endsWith("\n\n") ? "" : before.endsWith("\n") ? "\n" : "\n\n";
  return `${before}${separator}${next}`;
}

/**
 * @param {any} current
 * @param {any} addition
 * @param {any} selection
 * @returns {any}
 */
function replaceClioTalkUseResultSelection(current, addition, selection) {
  const before = String(current || "");
  const start = Math.max(0, Math.min(before.length, Number(selection?.start || 0)));
  const end = Math.max(start, Math.min(before.length, Number(selection?.end || start)));
  return `${before.slice(0, start)}${String(addition || "").trim()}${before.slice(end)}`;
}

/**
 * @param {any} target
 * @param {any} content
 * @param {any} mode
 * @param {any} [patch]
 * @returns {any}
 */
function clioTalkUseResultNextText(target, content, mode, patch = null) {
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

/**
 * @param {any} target
 * @param {any} patch
 * @returns {any}
 */
function clioTalkPatchFitsTarget(target, patch) {
  return !!patch && !!target && target.kind !== "create" && String(target.before || "").includes(patch.target);
}

/** @param {{ id?: string, labelKey?: string, helpKey?: string, input?: any, before?: any, available?: boolean, unavailableReason?: string, write?: any }} [options] */
function clioTalkUseResultTextTarget({
  id,
  labelKey,
  helpKey,
  input,
  before,
  available = true,
  unavailableReason = "",
  write,
} = {}) {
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

function getClioTalkUseResultTargets() {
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
      write: (/** @type {any} */ value) => {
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
      write: (/** @type {any} */ value) => {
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
      write: (/** @type {any} */ value) => {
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
      write: (/** @type {any} */ value) => {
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
/** @param {any} name @param {any} value @param {any} label @param {any} help @param {{ checked?: boolean, disabled?: boolean }} [options] */
function createClioTalkUseResultChoice(name, value, label, help, { checked = false, disabled = false } = {}) {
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

/**
 * @param {any} targets
 * @returns {any}
 */
function clioTalkUseResultDefaultTarget(targets) {
  const stageTarget = /** @type {Record<string, string>} */ ({
    questionSheet: "question-sheet",
    outline: "outline",
    sectionDrafts: "section-draft",
    teachText: "teachtext",
    reviewDesk: "teachtext",
    scrapbook: "scrapbook",
  })[inferClioTalkWritingStage()];
  return targets.find((/** @type {any} */ target) => target.available && target.selection?.text)
    || targets.find((/** @type {any} */ target) => target.available && target.id === stageTarget)
    || targets.find((/** @type {any} */ target) => target.available);
}

/**
 * @param {any} content
 * @param {any} messageRecord
 * @returns {Promise<any>}
 */
async function chooseClioTalkUseResult(content, messageRecord) {
  if (!getActiveProject()) {
    setStatus(tr("no_project_mounted"));
    window.AISystem6WindowManager.openWindow("projects");
    return null;
  }
  if (typeof window.AISystem6LazyLoader.ensureWritingFlowModule === "function") await window.AISystem6LazyLoader.ensureWritingFlowModule();

  const dialog = /** @type {HTMLDialogElement | null} */ (document.querySelector("#clio-use-result-modal"));
  const targetsEl = document.querySelector("#clio-use-result-targets");
  const modesEl = document.querySelector("#clio-use-result-modes");
  const beforeEl = document.querySelector("#clio-use-result-before");
  const afterEl = document.querySelector("#clio-use-result-after");
  const recordEl = document.querySelector("#clio-use-result-record");
  const purposeEl = document.querySelector("#clio-use-result-purpose");
  const subjectEl = document.querySelector("#clio-use-result-subject");
  const confirmButton = /** @type {HTMLButtonElement | null} */ (document.querySelector("#clio-use-result-confirm"));
  if (!dialog || !targetsEl || !modesEl || !beforeEl || !afterEl || !recordEl || !confirmButton) return null;

  const targets = getClioTalkUseResultTargets();
  const patch = messageRecord?.manuscriptPatch || null;
  const modeForTarget = (/** @type {any} */ target) => {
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
    if (!modes.some((/** @type {any} */ mode) => mode.id === selectedMode && mode.available)) {
      selectedMode = modes.find((/** @type {any} */ mode) => mode.available)?.id || "";
    }
    // Write method as one segmented row + a single contextual help line:
    // the previous per-mode radio rows with their own help text made the
    // dialog read as two stacked choice lists.
    const segmented = document.createElement("div");
    segmented.className = "finder-operation-modes";
    const activeMode = modes.find((/** @type {any} */ mode) => mode.id === selectedMode);
    modes.forEach((/** @type {any} */ mode) => {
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
  targets.forEach((/** @type {any} */ target) => {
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

  return new Promise((/** @type {any} */ resolve) => {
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

/**
 * @param {any} messageRecord
 * @param {any} delivery
 * @returns {any}
 */
function persistClioTalkUseResultRunReceipt(messageRecord, delivery) {
  const recordFile = messageRecord?.runRecordId
    ? chatFiles.find((/** @type {any} */ file) => file.id === messageRecord.runRecordId && file.artifactKind === "clio-run-record")
    : null;
  if (!recordFile?.runRecord || typeof formatClioTalkRunRecordBody !== "function") return false;
  /** @type {any} */ (recordFile.runRecord).resultUse = structuredClone(delivery);
  recordFile.body = formatClioTalkRunRecordBody(recordFile.runRecord);
  recordFile.hash = contentHash(recordFile.body);
  recordFile.updatedAt = new Date().toISOString();
  saveC();
  renderDocuments();
  return true;
}

/**
 * @param {any} messageId
 * @returns {any}
 */
function refreshClioTalkMessageActions(messageId) {
  const item = messagesEl?.querySelector(`[data-message-id="${messageId}"]`);
  const record = conversation.find((/** @type {any} */ candidate) => candidate.id === messageId);
  if (!item || !record) return;
  appendMessageActions(item, record.role, record.content, { messageRecord: record });
  renderClioTalkTally();
}

/**
 * @param {any} messageRecord
 * @param {any} state
 * @param {any} destination
 * @param {any} delivery
 * @returns {any}
 */
function finishClioTalkUseResult(messageRecord, state, destination, delivery) {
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

/**
 * @param {any} undo
 * @returns {any}
 */
function removeClioTalkCreatedResult(undo) {
  if (undo.kind === "scrapbook") {
    const index = scraps.findIndex((/** @type {any} */ scrap) => scrap.id === undo.createdId && isInActiveProject(scrap));
    if (index < 0) return false;
    scraps.splice(index, 1);
    if (selectedScrapId === undo.createdId) selectedScrapId = getProjectScraps()[0]?.id || null;
    renderScraps();
    return true;
  }
  if (undo.kind === "project-document") {
    const index = chatFiles.findIndex((/** @type {any} */ file) => file.id === undo.createdId && isInActiveProject(file));
    if (index < 0) return false;
    chatFiles.splice(index, 1);
    if (selectedChatFileId === undo.createdId) selectedChatFileId = null;
    renderDocuments();
    renderProjectDisks();
    return true;
  }
  return false;
}

/**
 * @param {any} content
 * @param {any} messageRecord
 * @param {any} choice
 * @returns {Promise<any>}
 */
async function applyClioTalkUseResult(content, messageRecord, choice) {
  const target = choice?.target;
  if (!target || !messageRecord) return false;
  const now = new Date().toISOString();
  let destination = { type: target.id, id: "", name: target.label };
  let state = "inserted";
  /** @type {any} */
  let undo = null;
  let beforeHash = contentHash(target.before || "");
  let afterHash = "";

  if (target.kind === "text") {
    const currentTargets = getClioTalkUseResultTargets();
    const currentTarget = currentTargets.find((/** @type {any} */ candidate) => candidate.id === target.id);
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
  clioTalkUseResultUndoByMessageId.set(messageRecord.id, { ...undo, delivery });
  finishClioTalkUseResult(messageRecord, state, destination, delivery);
  // Edit > Undo takes the same step as the reply's own Undo button.
  /** @type {any} */ (window.AISystem6DeskUndo)?.push?.({ label: "undo_label_use_result", undo: () => undoClioTalkUseResult(messageRecord.id) });
  // [lane-honesty] The apply above already landed in memory; don't claim the
  // desk record itself was written unless saveDeskState's own result says
  // so (it can be refused - write lease held elsewhere, desk not writable).
  const saved = await saveC();
  setStatus(saved ? tr("clio_result_written", destination.name) : tr("clio_result_written_unsaved", destination.name));
  return true;
}

/**
 * @param {any} messageId
 * @returns {Promise<any>}
 */
async function undoClioTalkUseResult(messageId) {
  const undo = clioTalkUseResultUndoByMessageId.get(messageId);
  const messageRecord = conversation.find((/** @type {any} */ candidate) => candidate.id === messageId);
  if (!undo || !messageRecord) return false;
  let restored = false;

  if (undo.kind === "text") {
    if (typeof window.AISystem6LazyLoader.ensureWritingFlowModule === "function") await window.AISystem6LazyLoader.ensureWritingFlowModule();
    const target = getClioTalkUseResultTargets().find((/** @type {any} */ candidate) => candidate.id === undo.targetId);
    if (target?.available && contentHash(target.before) === contentHash(undo.after)) {
      restored = !! /** @type {any} */ (target).write(undo.before);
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
/**
 * @param {any} item
 * @param {any} messageRecord
 * @returns {any}
 */
function syncClioTalkReplyState(item, messageRecord) {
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
/**
 * @param {any} item
 * @returns {any}
 */
function markClioTalkCurrentTurn(item) {
  if (!item || !messagesEl?.contains(item)) return;
  messagesEl.querySelector(".message.is-current-turn")?.classList.remove("is-current-turn");
  item.classList.add("is-current-turn");
  // Older turns stay in the tab order so their verbs can still be reached
  // without a pointer.
  item.tabIndex = 0;
}

/**
 * @param {any} item
 * @param {any} role
 * @param {any} content
 * @param {any} [options]
 * @returns {any}
 */
function appendMessageActions(item, role, content, options = {}) {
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
    runRecordBtn.onclick = () => revealChatFileInFinder(options.messageRecord.runRecordId);

    actions.append(disposition, useResultBtn, chartBtn, undoBtn, copyBtn, runRecordBtn, ignoreBtn);
    (Array.isArray(options.messageRecord?.helpActions) ? options.messageRecord.helpActions : [])
      .slice(0, 3)
      .forEach((/** @type {any} */ helpAction) => {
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

function refreshMessageTranslationButtons() {
  messagesEl?.querySelectorAll(".message").forEach((/** @type {any} */ item) => {
    const content = item.dataset.rawContent;
    if (!content) return;
    const role = item.classList.contains("user") ? "user" : "assistant";
    const messageRecord = conversation.find((/** @type {any} */ candidate) => candidate.id === item.dataset.messageId) || null;
    appendMessageActions(item, role, content, { messageRecord });
  });
}

/**
 * @param {any} item
 * @param {any} messageRecord
 * @returns {any}
 */
function appendClioTalkImageHistory(item, messageRecord) {
  item?.querySelector?.("[data-clio-image-history]")?.remove();
  const ids = Array.isArray(messageRecord?.imageInputIds)
    ? [...new Set(messageRecord.imageInputIds.map((/** @type {any} */ id) => String(id || "")).filter(Boolean))]
    : [];
  if (!ids.length) return;
  const origins = clioImageInputOrigins(conversation);
  const names = ids.map((/** @type {any} */ id, /** @type {any} */ index) => (
    origins.get(id)?.name || `${tr("image_attachment")} ${index + 1}`
  ));
  const marker = document.createElement("div");
  marker.className = "hint";
  marker.dataset.clioImageHistory = "true";
  marker.textContent = tr("clio_message_images", names.join(" · "));
  messageBody(item)?.append(marker);
}

/**
 * @param {any} role
 * @param {any} content
 * @param {any} [options]
 * @returns {any}
 */
function addMessage(role, content, options = {}) {
  const item = document.createElement("article");
  item.className = `message ${role}`;
  item.setAttribute("aria-label", role === "user" ? tr("you") : clioTalkAssistantDisplayName());
  item.dataset.rawContent = content;
  if (options.messageRecord?.id) item.dataset.messageId = options.messageRecord.id;

  const speaker = document.createElement("div");
  speaker.className = "speaker";
  speaker.textContent = role === "user" ? tr("you") : clioTalkAssistantDisplayName();

  const body = document.createElement("div");
  body.className = "message-content";
  body.innerHTML = markdownToSystemHtml(options.messageRecord?.displayContent || content);

  item.append(speaker, body);
  messagesEl.append(item);

  if (role === "assistant") {
    lastAssistantText = content;
    appendMessageGrounding(item, options.grounding || null);
    appendClioTalkReadingTrace(item, options.messageRecord);
    decorateClioTalkInlineCitations(item, options.grounding || null);
  }
  appendClioTalkRunState(item, options.messageRecord);
  appendClioTalkRunReceipt(item, options.messageRecord);
  appendClioTalkImageHistory(item, options.messageRecord);
  appendMessageActions(item, role, content, options);
  markClioTalkCurrentTurn(item);
  renderClioTalkTally();
  updateMenuState();
  scrollMessagesToLatest();
}

/**
 * @param {any} content
 * @returns {any}
 */
function saveMessageAsDocument(content) {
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

function isCloudModelActive() {
  return typeof cloudConfig !== "undefined" && cloudConfig && cloudConfig.active && cloudConfig.provider && cloudCredentialReady();
}

/**
 * @param {any} localKey
 * @param {any} cloudKey
 * @returns {any}
 */
function modelRouteText(localKey, cloudKey) {
  return isCloudModelActive() ? tr(cloudKey) : tr(localKey);
}

function createPendingMessage() {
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

/**
 * @param {any} item
 * @param {any} step
 * @param {any} copy
 * @returns {any}
 */
function updatePendingMessage(item, step, copy) {
  if (!item) return;

  const copyEl = item.querySelector(".wait-copy");
  if (!copyEl) return;
  copyEl.textContent = copy;
  item.querySelector(".progress-track")?.setAttribute("aria-valuetext", copy);
  item.querySelectorAll(".wait-step").forEach((/** @type {any} */ node, /** @type {any} */ index) => {
    node.classList.toggle("is-active", index === step);
    if (index === step) node.setAttribute("aria-current", "step");
    else node.removeAttribute("aria-current");
  });
}

// The writing tools name themselves in API terms. The wait line is read by the
// writer, so it names the object instead: "Reading the project dictionary", not
// "readProjectTerms". A tool with no entry here says nothing rather than
// leaking its identifier onto the desk.
/** @type {Record<string, string>} */
const clioTalkToolActivityKeys = Object.freeze({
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
/**
 * @param {any} item
 * @param {any} [calls]
 * @returns {any}
 */
function reportClioTalkToolActivity(item, calls = []) {
  const labels = calls
    .map((/** @type {any} */ call) => clioTalkToolActivityKeys[String(call?.name || "")])
    .filter(Boolean)
    .map((/** @type {any} */ key) => tr(key));
  if (!labels.length || !item) return;
  // Real events replace the timed stage cycle: a rotating caption that keeps
  // moving while nothing happens is the fake progress this product forbids.
  stopWaitCycle();
  updatePendingMessage(item, 1, tr("clio_tool_activity_line", [...new Set(labels)]));
}

// What the finished run actually opened, in the writer's vocabulary, small
// enough to ride the saved reply. Only tools this desk can name are kept: an
// unrecognized identifier is left out rather than leaked onto the turn.
function clioTalkReadingTrace() {
  const calls = window.lastWritingAgentGenerated?.toolCalls;
  if (!Array.isArray(calls) || !calls.length) return [];
  return calls
    .filter((call) => clioTalkToolActivityKeys[String(call?.name || "")])
    .map((/** @type {any} */ call) => ({
      name: String(call.name),
      round: Number(call.round) || 0,
      ok: call.result?.ok !== false,
    }));
}

// Reading is work the writer did not see and cannot otherwise check, so the
// finished turn keeps a record of it. Collapsed by default: this is evidence
// on request, not a construction site in the middle of a quiet desk. It never
// says more than the run reported — no counts are inferred from an empty list.
/**
 * @param {any} item
 * @param {any} record
 * @returns {any}
 */
function appendClioTalkReadingTrace(item, record) {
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
  reading.forEach((/** @type {any} */ entry) => {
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

/**
 * @param {any} item
 * @returns {any}
 */
function startWaitCycle(item) {
  const stages = [
    `${tr("checking_context")}.`,
    `${modelRouteText("consulting_model", "consulting_cloud_model")}.`,
    tr("waiting_ribbon"),
    `${tr("typesetting_reply")}.`,
  ];
  let index = 0;

  clearInterval(waitTimer);
  waitTimer = setInterval(() => {
    index = (index + 1) % stages.length;
    updatePendingMessage(item, Math.min(index, 2), stages[index]);
  }, 1800);
}

function stopWaitCycle() {
  clearInterval(waitTimer);
  waitTimer = null;
}

/**
 * @param {any} item
 * @param {any} role
 * @param {any} content
 * @param {any} [options]
 * @returns {any}
 */
function resolvePendingMessage(item, role, content, options = {}) {
  stopWaitCycle();

  if (!item) {
    addMessage(role, content, options);
    return;
  }

  item.className = `message ${role}`;
  item.setAttribute("aria-label", role === "user" ? tr("you") : clioTalkAssistantDisplayName());
  item.dataset.rawContent = content;
  if (options.messageRecord?.id) item.dataset.messageId = options.messageRecord.id;
  item.querySelector(".speaker").textContent = role === "user" ? tr("you") : clioTalkAssistantDisplayName();
  const body = messageBody(item);
  body.className = "message-content";
  body.innerHTML = markdownToSystemHtml(options.messageRecord?.displayContent || content);

  if (role === "assistant") {
    lastAssistantText = content;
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

/**
 * @param {any} item
 * @param {any} content
 * @returns {any}
 */
function updatePendingStreamContent(item, content) {
  if (!item) return;
  stopWaitCycle();
  item.className = "message assistant pending streaming";
  item.setAttribute("aria-label", clioTalkAssistantDisplayName());
  item.dataset.rawContent = content;
  item.querySelector(".speaker").textContent = clioTalkAssistantDisplayName();
  const body = messageBody(item);
  body.className = "message-content";
  body.innerHTML = renderStreamingMarkdownHtml(content || "...");
  scrollMessagesToLatest();
}

/**
 * @param {any} item
 * @param {any} content
 * @param {any} [options]
 * @returns {any}
 */
function resolvePendingStatus(item, content, options = {}) {
  stopWaitCycle();
  if (item && options.retryText) {
    item.className = "message assistant is-error";
    item.setAttribute("role", "alert");
    item.setAttribute("aria-label", `${clioTalkAssistantDisplayName()}: ${content}`);
    item.querySelector(".speaker").textContent = clioTalkAssistantDisplayName();
    const body = messageBody(item);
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
      submitUserText(options.retryText, {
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

/**
 * @param {any} entry
 * @returns {any}
 */
function localizedProductHelpDefinition(entry) {
  if (!entry) return "";
  return currentLanguage === "zh"
    ? String(entry.definitionZh || entry.chineseExplanation || entry.definition || "")
    : String(entry.definition || entry.definitionEn || entry.definitionZh || "");
}

function clioProductHelpContext() {
  const topics = Array.isArray(/** @type {any} */ (clioProductHelpRoute)?.topics) ? /** @type {any} */ (clioProductHelpRoute).topics : [];
  if (clioProductHelpRoute?.route !== "product-help" || !topics.length) return "";
  return topics.map((/** @type {any} */ topic, /** @type {any} */ index) => {
    const entry = topic.entry || {};
    const aliases = (entry.aliases || []).filter((/** @type {any} */ alias) => alias !== entry.term).slice(0, 3);
    const aliasText = aliases.length ? `; aliases: ${aliases.join(", ")}` : "";
    return `[H${index + 1}] ${entry.term || topic.id}${aliasText}: ${clipContextContent(localizedProductHelpDefinition(entry), 760)}`;
  }).join("\n\n");
}

function clioProductRuntimeStateContext() {
  if (clioProductHelpRoute?.route !== "product-help") return "";
  const snapshot = window.AISystem6ProductContext?.snapshot?.();
  if (!snapshot) return "";
  return JSON.stringify(snapshot);
}

/**
 * @param {any} [query]
 * @returns {Promise<any>}
 */
async function prepareClioProductHelp(query = "") {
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

function clioProductHelpReceipt() {
  return (clioProductHelpRoute?.topics || []).map((/** @type {any} */ topic) => ({
    id: String(topic.id || topic.entry?.id || ""),
    hash: clioRunHash(localizedProductHelpDefinition(topic.entry)),
    action: String(topic.entry?.action || ""),
  })).filter((/** @type {any} */ topic) => topic.id);
}

const clioStudioHelpActions = new Set([
  "open-question-sheet",
  "open-outline",
  "open-section-drafts",
  "open-review-desk",
  "open-project-cd",
  "open-rebuild-flow",
]);

function clioProductHelpActions() {
  const seen = new Set();
  return (clioProductHelpRoute?.topics || []).map((/** @type {any} */ topic) => {
    const entry = topic.entry || {};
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
  }).filter(Boolean).slice(0, 3);
}

function clioTalkLanguageInstruction() {
  return currentLanguage === "zh"
    ? "界面语言是简体中文。默认用简体中文回答；只有用户明确要求英文、翻译成其他语言，或要求保留原文时才切换。不要因为系统上下文或术语名是英文而改用英文。"
    : "Interface language is English. Answer in English by default unless the user clearly asks for another language, translation, or preserved source wording.";
}

/**
 * @param {any} [options]
 * @returns {any}
 */
function clioTalkPromptMessages(options = {}) {
  const runtime = window.AISystem6PromptFilesRuntime;
  const resolved = runtime?.resolvePromptFile("cliotalk.main", activeProjectId, currentLanguage);
  if (!resolved || resolved.status !== "ready") {
    throw new Error(tr("the_cliotalk_main_prompt_file_is"));
  }
  const boundary = /** @type {any} */ (runtime.resolvePromptFile("system.model-boundaries", null, currentLanguage));
  if (options.temporaryChat !== true) {
    runtime.recordPromptRun?.(activeProjectId, "cliotalk.main", resolved);
    if (boundary.status === "ready") runtime.recordPromptRun?.(activeProjectId, "system.model-boundaries", boundary);
  }
  window.lastTaskPromptFiles = getClioTalkPromptFileDescriptors();
  return [{ role: "system", content: resolved.body }];
}

function aiSystem6IdentityContext() {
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

/**
 * @param {any} [project]
 * @returns {any}
 */
function formatProjectDictionaryTermsForContext(project = getActiveProject()) {
  const terms = Array.isArray(project?.dictionaryTerms) ? project.dictionaryTerms : [];
  if (!terms.length) return "";
  return terms.slice(0, 12).map((/** @type {any} */ term, /** @type {any} */ index) => {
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

function sideAskAnswerStyleInstruction() {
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

/**
 * @param {any} [options]
 * @returns {any}
 */
function clioTalkResponseContractInstruction(options = {}) {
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

function visibleWritingWindowName() {
  const active = /** @type {HTMLElement | null} */ (document.querySelector(".window.is-active:not(.is-hidden):not(.is-app-hidden):not(.is-collapsed)"));
  const activeName = active?.dataset.window || "";
  if (activeName && activeName !== "assistant") return activeName;
  const priority = ["questionSheet", "outline", "sectionDrafts", "teachText", "reviewDesk", "projectCd"];
  return priority.find((/** @type {any} */ name) => {
    const win = typeof window.AISystem6WindowManager?.getWindow === "function" ? window.AISystem6WindowManager.getWindow(name) : document.querySelector(`[data-window="${name}"]`);
    return win && !win.classList.contains("is-hidden") && !win.classList.contains("is-app-hidden") && !win.classList.contains("is-collapsed");
  }) || "";
}

function inferClioTalkWritingStage() {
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
  if (Array.isArray(project?.drafts) && project.drafts.some((/** @type {any} */ draft) => String(draft?.body || "").trim())) return "sectionDrafts";
  if (String(project?.outline || outlineContentEl?.value || "").trim()) return "outline";
  if (String(project?.questionSheet || questionSheetBodyInput?.value || "").trim()) return "questionSheet";
  return "questionSheet";
}

/**
 * @param {any} [stage]
 * @returns {any}
 */
function clioTalkWritingStageInstruction(stage = inferClioTalkWritingStage()) {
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
    ...(zh ? (/** @type {Record<string, string[]>} */ (zhGuidance)[normalized] || zhGuidance.questionSheet) : (/** @type {Record<string, string[]>} */ (enGuidance)[normalized] || enGuidance.questionSheet)),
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

/**
 * @param {any} [sourceLabel]
 * @returns {any}
 */
function ragGroundingInstruction(sourceLabel = "") {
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

function formatSideAskAnchorContext() {
  if (!sideAskEnabled || isMultiFinderMode()) return "";
  const anchor = sideAskAnchorAppId || "teachText";
  const zh = currentLanguage === "zh";
  const heading = zh
    ? "SideAsk 当前配对材料。用户正在对这个可见窗口持续追问；把它作为主要依据，同时区分原文、推断和需要核对的部分："
    : "Current SideAsk paired material. The user is asking follow-ups about this visible window; use it as primary grounding while distinguishing source text, inference, and points to check:";
  /** @param {any} label @param {any} text @param {number} [limit] */
  const section = (label, text, limit = 12000) => {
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
    const sourceScraps = selected.length ? selected : scraps.filter((/** @type {any} */ scrap) => isInActiveProject(scrap));
    return section(tr("scrapbook"), typeof window.AISystem6Scrapbook?.formatScrapsForTransfer === "function" ? window.AISystem6Scrapbook.formatScrapsForTransfer(sourceScraps) : "", selected.length ? 9000 : 14000);
  }
  if (anchor === "docMap" && currentDocMap && typeof formatDocMapMarkdown === "function") {
    return section(`${tr("docmap")} / ${currentDocMap.sourceLabel || tr("docmap")}`, formatDocMapMarkdown(currentDocMap), 12000);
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
    const focus = window.AISystem6ClioChart?.sideAskContext?.();
    if (!focus) return "";
    const body = focus.kind === "data"
      ? focus.table
      : [
        `${zh ? "画法" : "Drawing"}: ${focus.kind}${focus.title ? ` · ${focus.title}` : ""}`,
        focus.scope === "selection" ? (zh ? "选中的方框：" : "Selected boxes:") : (zh ? "全部方框：" : "All boxes:"),
        ...focus.nodes.map((/** @type {any} */ node) => `- ${node.label}${node.quote ? (zh ? `（出处：「${node.quote}」）` : ` (source: "${node.quote}")`) : (zh ? "（无出处）" : " (no source)")}`),
      ].join("\n");
    return section(tr("clio_chart_label"), body, 12000);
  }
  if (anchor === "timeMachine" && typeof currentTimeMachinePage !== "undefined" && /** @type {any} */ (currentTimeMachinePage)?.reader?.text) {
    const page = /** @type {any} */ (currentTimeMachinePage);
    return section(`${tr("time_machine")} / ${page.reader.title || page.title || tr("time_machine")}`, page.reader.text, 12000);
  }
  if (anchor === "imagePromptStudio") {
    const studio = document.querySelector('[data-window="imagePromptStudio"]');
    if (!studio) return "";
    const idea = /** @type {HTMLInputElement | null} */ (studio.querySelector("#ips-idea"))?.value?.trim() || "";
    const title = /** @type {HTMLInputElement | null} */ (studio.querySelector("#ips-title"))?.value?.trim() || "";
    const gptImage = /** @type {HTMLTextAreaElement | null} */ (studio.querySelector("#ips-gpt-out"))?.value?.trim() || "";
    const universal = /** @type {HTMLTextAreaElement | null} */ (studio.querySelector("#ips-universal-out"))?.value?.trim() || "";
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
    const results = (/** @type {any} */ (fresh)?.results?.length)
      ? /** @type {any} */ (fresh).results
      : (cachedQuery && Array.isArray(/** @type {any} */ (cached)?.results) ? /** @type {any} */ (cached).results : []);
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
function buildEndfieldSourceContext() {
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

/**
 * @param {any} userText
 * @param {any} [options]
 * @returns {Promise<any>}
 */
async function buildPayload(userText, options = {}) {
  const invocation = options.invocation || createClioTaskInvocation({ ...options, userText });
  assertClioTaskInvocationActive(invocation, options.signal, true);
  // C08: ensure the usage and cache policies (fire-and-forget).
  if (typeof ensureChatCachePolicyModule === "function") ensureChatCachePolicyModule();
  if (typeof ensureUnifiedSpecContractsModule === "function") ensureUnifiedSpecContractsModule();
  if (typeof ensureChatRunDetailsModule === "function") ensureChatRunDetailsModule();
  // C02: prepare the candidate; the send path commits coverage (CAS).
  await compactConversationMemoryIfNeeded(options);
  /** @type {any} */
  const contextSections = [];
  const skipContext = options.skipContext === true;
  const temporaryChat = options.temporaryChat === true || clioTalkTemporaryMode;
  const isSideAskChat = !skipContext && sideAskEnabled && !isMultiFinderMode();
  const isScopedSideAskChat = isSideAskChat;
  const taskKind = options.taskKind || (isSideAskChat ? "sideask" : "chat");
  window.lastTaskHarnessFile = getClioTalkPendingHarnessDescriptor();
  const explicitInputIds = new Set(window.nextTaskInputFileIds || []);
  window.lastTaskInputFiles = getClioTalkPendingInputDescriptors({ temporaryChat });
  window.lastTaskExplicitInputFiles = window.lastTaskInputFiles.filter((/** @type {any} */ file) => explicitInputIds.has(file.id));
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
      .map((/** @type {any} */ id) => scraps.find((/** @type {any} */ scrap) => scrap.id === id && isInActiveProject(scrap)))
      .filter(Boolean);
    const clipTexts = takeWithinBudget(
      attachedScraps,
      maxAttachedContextChars,
      (/** @type {any} */ scrap, /** @type {any} */ index) => {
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
    ? conversation.filter((message) => !["failed", "sending"].includes(message?.deliveryState))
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
    lastContextBudget = null;
    lastRetrievedContextItems = [];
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
    .map((/** @type {any} */ id) => getProjectFiles().find((/** @type {any} */ file) => file.id === id && file.artifactKind === "retrospective"))
    .filter(Boolean);
  window.lastTaskRetrospectiveIds = retrospectiveFiles.map((/** @type {any} */ file) => file.id);
  window.nextTaskRetrospectiveIds = new Set();
  const retrospectiveMessage = retrospectiveFiles.length
    ? {
        role: "system",
        content: [
          currentLanguage === "zh" ? "以下是用户明确附加给本次任务的复盘文件。把它当作可见项目来源，而非自动安装的技能。" : "These are retrospective files explicitly attached to this task. Treat them as visible project sources, not automatically installed Skills.",
          ...retrospectiveFiles.map((/** @type {any} */ file) => `## ${file.name} [retrospective:${file.id}]\n${String(file.body || "").trim()}`),
        ].join("\n\n"),
      }
    : null;
  const manuallySelectedSkills = [...(window.nextTaskSkillIds || [])]
    .map((/** @type {any} */ id) => getProjectFiles().find((/** @type {any} */ file) => file.id === id && file.artifactKind === "ai-skill"))
    .map((/** @type {any} */ file) => ({ file, parsed: typeof parseProjectSkillFile === "function" ? parseProjectSkillFile(file) : { valid: false } }))
    .filter((/** @type {any} */ entry) => entry.parsed.valid);
  const autoCalledSkills = !temporaryChat && typeof getAutoCallableProjectSkills === "function"
    ? getAutoCallableProjectSkills(userText)
    : [];
  const selectedSkills = [...manuallySelectedSkills, ...autoCalledSkills.filter((/** @type {any} */ entry) => !manuallySelectedSkills.some((/** @type {any} */ selected) => selected.file.id === entry.file.id))];
  const skillConflicts = selectedSkills.flatMap((/** @type {any} */ entry, /** @type {any} */ index) => selectedSkills.slice(index + 1).flatMap((/** @type {any} */ other) => (
    /\b(always|must)\b/i.test(entry.file.body) && /\b(never|must not)\b/i.test(other.file.body)
      ? [`${entry.parsed.manifest.id} ↔ ${other.parsed.manifest.id}`] : []
  )));
  window.lastTaskSkillReceipt = selectedSkills.map((/** @type {any} */ entry) => ({ id: entry.file.id, version: entry.parsed.manifest.version, adopted: true, reason: autoCalledSkills.some((/** @type {any} */ auto) => auto.file.id === entry.file.id) ? "project opt-in auto call" : "user order" }));
  if (window.lastSkillSuggestion) window.lastTaskSkillReceipt.push({ id: window.lastSkillSuggestion.selected || "suggestion-declined", version: "", adopted: !!window.lastSkillSuggestion.selected, reason: `${window.lastSkillSuggestion.reason}; candidates: ${window.lastSkillSuggestion.candidates.join(", ")}` });
  window.lastTaskSkillIds = selectedSkills.map((/** @type {any} */ entry) => entry.file.id);
  window.lastTaskSkillFiles = selectedSkills.map(({ file, parsed }) => clioTalkFileDescriptor(file, {
    kind: "skill",
    name: /** @type {any} */ (parsed).manifest.name,
    version: /** @type {any} */ (parsed).manifest.version,
    reason: autoCalledSkills.some((/** @type {any} */ auto) => auto.file.id === file.id) ? "project opt-in auto call" : "user order",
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
            const { file, parsed } = /** @type {any} */ (entry);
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
          ...projectMemoryFiles.map((/** @type {any} */ file) => `## ${file.name} [memory:${file.id}]\n${String(file.body || "").trim()}`),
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
          ...window.lastTaskExplicitInputFiles.slice(0, 6).map((/** @type {any} */ file, /** @type {any} */ index) => [
            `## I${index + 1} · ${file.name} [input:${file.id || index + 1}]`,
            clipContextContent(file.body || "", 12000),
          ].join("\n")),
        ].join("\n\n"),
      }
    : null;
  const memoryMessage = conversationMemorySystemMessage(options);

  const payload = {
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
        .filter((/** @type {any} */ message) => (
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
  if (Number.isFinite(options.maxTokens)) /** @type {any} */ (payload).max_tokens = Math.max(1, Math.round(options.maxTokens));

  attachClioImageInputsToMessages(payload.messages, options.imageInputIds || []);
  window.lastTaskImageInputs = clioImageReceiptDescriptors(options.imageInputIds || []);

  invocation.assembly = clioTaskSnapshot({
    promptFiles: window.lastTaskPromptFiles || [],
    skillFiles: window.lastTaskSkillFiles || [],
    harnessFile: window.lastTaskHarnessFile || null,
    inputFiles: window.lastTaskInputFiles || [],
    imageInputs: window.lastTaskImageInputs || [],
    contextItems: lastRetrievedContextItems || [],
  });
  invocation.grounding = clioTaskSnapshot(captureClioTalkGroundingSafely({ ...options, taskKind, invocation: null }));
  return payload;
}

/**
 * @param {any} [value]
 * @returns {any}
 */
function isQwen35ModelName(value = "") {
  return /qwen[-_/ ]?3\.[5-9]|bonsai/i.test(String(value || ""));
}

/**
 * @param {any} [value]
 * @returns {any}
 */
function isGemma4ModelName(value = "") {
  return /gemma[-_/ ]?4/i.test(String(value || ""));
}

/**
 * @param {any} [text]
 * @returns {any}
 */
function scrubVisibleModelOutput(text = "") {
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
/**
 * @param {any} modelName
 * @param {any} [options]
 * @returns {any}
 */
function localChatDefaults(modelName, options = {}) {
  return window.AISystem6ModelTaskRuntime?.localChatDefaults?.(modelName, options) || {};
}

/**
 * @param {any} [taskKind]
 * @returns {any}
 */
function qwen35AppMaxTokens(taskKind = "chat") {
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

/**
 * @param {any} [value]
 * @returns {any}
 */
function isDeepSeekCloudModelName(value = "") {
  return /^(?:deepseek-)?(?:flash|v4-(?:pro|flash)(?:-vision-exp)?)$/i.test(String(value || ""));
}

const CLOUD_VISION_MODEL_ID = "deepseek-flash";

/**
 * The DeepSeek text models drop image blocks without an error, so a payload
 * that carries an image must be sent to the vision model whatever the picker
 * says. One test here covers every surface that builds image content.
 */
/** @param {any} messages @returns {boolean} */
function cloudPayloadCarriesImage(messages) {
  if (!Array.isArray(messages)) return false;
  return messages.some((/** @type {any} */ message) => Array.isArray(message?.content)
    && message.content.some((/** @type {any} */ block) => block && (
      (block.type === "image_url" && block.image_url?.url)
      || (block.type === "file" && (block.file_id || block.file_data))
    )));
}

/**
 * @param {any} [taskKind]
 * @returns {any}
 */
function cloudTaskMaxTokens(taskKind = "chat") {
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

/**
 * @param {any} modelName
 * @param {any} [taskKind]
 * @returns {any}
 */
function deepSeekCloudDefaults(modelName, taskKind = "chat") {
  if (!isDeepSeekCloudModelName(modelName)) return {};
  const kind = String(taskKind || "chat").toLowerCase();
  const structuredTask = /mingming|docmap|outline|draft|rebuild|writing_object|hkrr|slides|marp|critique|review|claim|dictionary|translation|reader|scrapbook|bureaucracy|meme|caption/.test(kind);
  return {
    max_tokens: structuredTask ? cloudTaskMaxTokens(kind) : cloudTaskMaxTokens("chat"),
  };
}

/**
 * @param {any} payload
 * @returns {any}
 */
function sanitizeDeepSeekCloudPayload(payload) {
  if (!payload || typeof payload !== "object") return payload;
  if (!isDeepSeekCloudModelName(payload.model)) return payload;
  const nextPayload = { ...payload, thinking: { type: "disabled" } };
  delete nextPayload.reasoning_effort;
  delete nextPayload.enable_thinking;
  delete nextPayload.chat_template_kwargs;
  delete nextPayload.top_k;
  delete nextPayload.min_p;
  return nextPayload;
}

/**
 * @param {any} payload
 * @returns {any}
 */
function sanitizeCloudChatPayload(payload) {
  if (!payload || typeof payload !== "object") return payload;
  const nextPayload = { ...payload };
  if (String(nextPayload.reasoning_effort || "").toLowerCase() === "none") {
    delete nextPayload.reasoning_effort;
  }
  delete nextPayload.enable_thinking;
  delete nextPayload.chat_template_kwargs;
  delete nextPayload.top_k;
  delete nextPayload.min_p;
  return nextPayload;
}

/**
 * @param {any} role
 * @returns {any}
 */
function messageRoleLabel(role) {
  return role === "assistant" ? clioTalkAssistantDisplayName() : role === "user" ? "User" : "System";
}

const memoryLinePattern = /^#{1,4}\s|^[-*+]\s|\d+\.\s|^(Title|标题|Goal|目标|Constraint|限制|Decision|决定|TODO|Next|下一步)[:：]|必须|不要|保留|修改|失败|错误|上下文|预算|模型|写作对象|DocMap|outline|draft|context|budget|must|should|avoid|error|failed/i;

/**
 * @param {any} text
 * @param {any} [limit]
 * @returns {any}
 */
function importantConversationLines(text, limit = 8) {
  return String(text || "")
    .split(/\n+/)
    .map((/** @type {any} */ line) => line.trim())
    .filter(Boolean)
    .filter((/** @type {any} */ line) => memoryLinePattern.test(line))
    .slice(0, limit)
    .map((/** @type {any} */ line) => line.length > 260 ? `${line.slice(0, 257).trim()}...` : line);
}


/**
 * @param {any} message
 * @param {any} index
 * @returns {any}
 */
function compactMessageForMemory(message, index) {
  const api = chatCompactionApi();
  if (!api) return "";
  return api.compactMessageForMemory(message, index, messageRoleLabel);
}

/** C02: the lazy compaction module's API accessor (null = not loaded). */
function chatCompactionApi() {
  return window.AISystem6ChatCompaction || null;
}

/** The lazy module's builder consults the host's role labels via this hook. */
function root_setCompactionRoleLabel() {
  if (typeof window !== "undefined") window.__compactionRoleLabel = messageRoleLabel;
}

/**
 * @param {any} [options]
 * @returns {Promise<any>}
 */
async function compactConversationMemoryIfNeeded(options = {}) {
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
  compressedConversationMemory = candidate;
  scheduleSettingsSave();
  return true;
}

/** C02: commit a candidate compaction — the CAS-style coverage advance.
 * Delegates to the lazy module; the store callback lands the committed record. */
/** @param {any} record @returns {any} */
function commitCompactionRecord(record) {
  const api = chatCompactionApi();
  if (!api || !record || record.committed) return record;
  return api.commitCompactionRecord(record, conversation, {
    commit: (/** @type {any} */ committed) => {
      compressedConversationMemory = committed;
      scheduleSettingsSave();
    },
  });
}

/**
 * @param {any} [options]
 * @returns {any}
 */
function conversationMemorySystemMessage(options = {}) {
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

function invalidateSessionContextAfterTrash() {
  resetClioTalkRuntimeState({ clearPrompt: false });
}

/**
 * @param {any} message
 * @returns {any}
 */
function isConversationMemoryMessage(message) {
  if (message?.ai_system6_compaction_envelope === true) return true;
  if (typeof message?.content === "string" && message.content.startsWith("{")) {
    try {
      const parsed = JSON.parse(message.content);
      return parsed?.kind === "historical_context_data";
    } catch {}
  }
  return /^# Conversation Memory\b/.test(String(message?.content || ""));
}

/**
 * @param {any} message
 * @returns {any}
 */
function isRetrievedContextMessage(message) {
  return /^Use this small, curated local context\b/.test(String(message?.content || ""));
}

/**
 * @param {any} content
 * @returns {any}
 */
function modelMessageContentIdentity(content) {
  if (!Array.isArray(content)) return String(content || "");
  return JSON.stringify(content.map((/** @type {any} */ block) => {
    if (!block || typeof block !== "object") return block;
    if (block.type === "image_url") return { type: "image_url", url: String(block.image_url?.url || "") };
    if (block.type === "file") return { type: "file", file_id: String(block.file_id || "") };
    if (block.type === "text") return { type: "text", text: String(block.text || "") };
    return block;
  }));
}

/**
 * @param {any} content
 * @returns {any}
 */
function modelMessageContentReceipt(content) {
  if (!Array.isArray(content)) return String(content || "");
  return content.map((/** @type {any} */ block) => {
    if (!block) return "";
    if (block.type === "text") return String(block.text || "");
    if (block.type === "image_url") return "[Image: inline data omitted]";
    if (block.type === "file") return "[Image: temporary file reference omitted]";
    return `[${String(block.type || "content")} block omitted]`;
  }).filter(Boolean).join("\n");
}

/**
 * @param {any} messages
 * @returns {any}
 */
function uniqueMessages(messages) {
  // C01 (unified spec): two messages with different places in the
  // conversation are two messages even when their text is identical — the
  // same sentence asked twice, two "好的" answers to two different questions.
  // Deduplicate only true structural duplicates (the same OBJECT twice),
  // which come from building the payload, not from the user's history.
  const seen = new Set();
  return messages.filter((/** @type {any} */ message) => {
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

/**
 * @param {any} [messages]
 * @returns {any}
 */
function slimMessagesForContinuity(messages = []) {
  const firstSystem = messages[0] || null;
  const memory = messages.find(isConversationMemoryMessage);
  const context = messages.find(isRetrievedContextMessage);
  const lastUser = [...messages].reverse().find((/** @type {any} */ message) => message.role === "user") || messages.at(-1);
  return uniqueMessages([firstSystem, memory, context, lastUser]);
}

/**
 * @param {any} text
 * @param {any} limit
 * @param {any} label
 * @returns {any}
 */
function compressMarkdownForContinuity(text, limit, label) {
  // Content blocks: compress the text blocks and keep every image block whole.
  // String() on the array would flatten it to "[object Object]" and the model
  // would be asked to read an image it never received.
  if (Array.isArray(text)) {
    return text.map((block) => (block && block.type === "text"
      ? { ...block, text: compressMarkdownForContinuity(block.text, limit, label) }
      : block));
  }
  const clean = String(text || "").trim();
  if (clean.length <= limit) return clean;
  const lines = clean.split(/\n+/).map((/** @type {any} */ line) => line.trim()).filter(Boolean);
  const highSignal = [
    ...lines.filter((/** @type {any} */ line) => /^#{1,4}\s/.test(line)).slice(0, 40),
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

/**
 * @param {any} payload
 * @param {any} [budget]
 * @param {any} [options]
 * @returns {any}
 */
function compressPayloadForContinuity(payload, budget = {}, options = {}) {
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

  const messages = slimMessagesForContinuity(payload.messages || []).map((/** @type {any} */ message) => {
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

  lastContextBudget = {
    ...(lastContextBudget || {}),
    compressed: true,
    budgetSource: lastContextBudget?.budgetSource
      ? `${lastContextBudget.budgetSource}+compressed`
      : "compressed",
  };
  scheduleRenderTasks("contextPanel");
  return { ...payload, messages: uniqueMessages(messages) };
}

/**
 * @param {any} [options]
 * @returns {any}
 */
function defaultRequestedOutputTokens(options = {}) {
  if (Number.isFinite(options.maxTokens)) return Math.max(1, Math.round(options.maxTokens));
  if (isQwen35ModelName(getLocalModelRequestName())) return qwen35AppMaxTokens(options.taskKind || "chat");
  if (typeof cloudConfig !== "undefined" && cloudConfig && cloudConfig.active) return 32768;
  return Math.max(reservedOutputTokens, 4096);
}

/**
 * @param {any} payload
 * @param {any} [options]
 * @param {any} [signal]
 * @returns {Promise<any>}
 */
async function readModelBudget(payload, options = {}, signal = null) {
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
    (/** @type {any} */ sum, /** @type {any} */ message) => sum + estimateTokenCount(message?.content || "") + 6,
    0
  );
  const requestedOutputTokens = defaultRequestedOutputTokens(options);
  const availableOutputTokens = Math.max(0, contextLength - promptTokens - reservedSafetyTokens);

  // C03: provider INPUT limit (chat-context-capabilities.js).
  const caps = window.AISystem6ChatContextCapabilities;
  const resolved = typeof caps?.resolveInputLimit === "function"
    ? caps.resolveInputLimit(typeof clioCloudRouteActive === "function" && clioCloudRouteActive() ? "cloud" : "local", cloudConfig?.provider || "", payload?.model || cloudConfig?.model || "")
    : { inputLimit: null, providerScope: "local", source: "browser-estimate" };
  const inputLimit = resolved.inputLimit;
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
      && (inputLimit === null || promptTokens <= inputLimit),
    budget_source: inputLimit !== null ? "provider-input-limit" : "browser_estimate",
  };
  endPerf?.({ source: budget.budget_source, fits: budget.fits });
  return budget;
}

/**
 * @param {any} budget
 * @returns {any}
 */
function recordModelBudget(budget) {
  if (!budget) return;
  lastContextBudget = {
    ...(lastContextBudget || {}),
    contextTokens: budget.context_length,
    promptTokens: budget.prompt_tokens,
    availableOutputTokens: budget.available_output_tokens,
    budgetSource: budget.budget_source,
    // C03/C08: the provider scope and input limit travel with the budget so
    // the context panel can name what the cache actually did.
    providerScope: budget.provider_scope || "",
    inputLimit: budget.input_limit || null,
  };
  scheduleRenderTasks("contextPanel");
}

/**
 * @param {any} payload
 * @param {any} options
 * @param {any} signal
 * @param {any} [compressed]
 * @returns {Promise<any>}
 */
async function checkedBudget(payload, options, signal, compressed = false) {
  const budget = await readModelBudget(payload, options, signal);
  recordModelBudget(compressed ? { ...budget, budget_source: `${budget.budget_source}+compressed` } : budget);
  return budget;
}

/**
 * @param {any} payload
 * @param {any} [options]
 * @param {any} [signal]
 * @returns {Promise<any>}
 */
async function fitPayloadWithModelBudget(payload, options = {}, signal = null) {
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

/**
 * @param {any} payload
 * @param {any} [options]
 * @returns {any}
 */
function fitChatPayloadToContext(payload, options = {}) {
  const contextTokens = Number.isFinite(options.contextTokens)
    ? Math.max(1024, Math.round(options.contextTokens))
    : (typeof getEffectiveContextTokens === "function"
      ? getEffectiveContextTokens()
      : Math.max(1024, Number(contextLengthInput?.value || 8192) || 8192));
  const outputReserve = Number.isFinite(options.maxTokens)
    ? Math.max(256, Math.round(options.maxTokens))
    : defaultRequestedOutputTokens(options);
  const promptBudget = Math.max(512, contextTokens - outputReserve - reservedSafetyTokens);
  let messages = [...(payload.messages || [])];
  const messageTokens = (/** @type {any} */ message) => estimateTokenCount(message?.content || "") + 6;
  const promptTokensFor = (/** @type {any} */ items) => items.reduce((/** @type {any} */ sum, /** @type {any} */ message) => sum + messageTokens(message), 0);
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
    .reduce((/** @type {any} */ sum, /** @type {any} */ message) => sum + messageTokens(message), 0);
  const userBudget = Math.max(120, promptBudget - fixedTokens - 6);
  const userMessage = messages.at(-1) || { role: "user", content: "" };
  const structured = Array.isArray(userMessage.content);
  const atomicTokens = structured
    ? userMessage.content.reduce((/** @type {any} */ sum, /** @type {any} */ block) => block?.type === "text" ? sum : sum + estimateTokenCount([block]), 0)
    : 0;
  // The clip is measured in characters, so it has to use the same ratio the
  // token estimate does or Chinese text is trimmed to a quarter of the cut.
  const charBudget = Math.max(0, Math.floor(Math.max(0, userBudget - atomicTokens) / tokensPerChar(
    structured
      ? userMessage.content.map((/** @type {any} */ block) => block?.type === "text" ? block.text || "" : "").join("")
      : userMessage.content
  )));
  const notice = currentLanguage === "zh"
    ? "\n\n[已裁剪]\n\n"
    : "\n\n[Clipped]\n\n";
  /** @param {any} value @param {number} [budget] */
  const clipText = (value, budget = charBudget) => {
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
    ? userMessage.content.filter((/** @type {any} */ block) => block?.type === "text").length
    : 0;
  messages[messages.length - 1] = {
    ...userMessage,
    content: structured
      ? userMessage.content.map((/** @type {any} */ block) => {
          if (block?.type !== "text") return block;
          const fairBudget = remainingTextBlocks > 0
            ? Math.floor(remainingTextBudget / remainingTextBlocks)
            : 0;
          const text = clipText(block.text, fairBudget);
          remainingTextBudget = Math.max(0, remainingTextBudget - text.length);
          remainingTextBlocks -= 1;
          return { ...block, text };
        })
      : clipText(userMessage.content),
  };
  return { ...payload, messages };
}

function getChatCompletionsEndpoint() {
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

/**
 * @param {any} text
 * @returns {any}
 */
function normalizeMountedChunkText(text) {
  return String(text || "")
    .replace(/\r\n?/g, "\n")
    .replace(/[\f\v\u00a0]+/g, " ")
    .replace(/[ ]{2,}/g, " ")
    .replace(/[ \t]+\n/g, "\n")
    .replace(/\n{4,}/g, "\n\n\n")
    .trim();
}

/**
 * @param {any} isBusy
 * @returns {any}
 */
function setComposerBusy(isBusy) {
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

function stopGeneration() {
  activeAbortController?.abort();
}

// The brake also needs a key. The 1992 HIG asks it as a review question --
// "If an operation can be interrupted, do you provide a Cancel or Stop
// button? Can Escape or Command-period be used to cancel or stop these
// operations?" (ch.10) -- and Escape's documented meaning is "let me out of
// here" (p.277), with Command-period reserved for "Terminate an operation"
// (Table 4-1) and unclaimed here. Both reach the same brake as the button, so
// what is already on screen is kept exactly as pressing Stop keeps it.
function stopRunningTaskFromKeyboard() {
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
const IMAGE_BLOCK_TOKEN_ESTIMATE = 1024;

// DeepSeek publishes the ratio: about 0.6 tokens per Chinese character and
// 0.3 per other character. Reading every character as a quarter of a token
// under-counted Chinese by 2.4x, so a payload could pass the browser's own
// budget check and still overflow the window it was measured against.
/**
 * @param {any} text
 * @returns {any}
 */
function tokensPerChar(text) {
  const value = String(text || "");
  const wide = (value.match(/[^\x00-\x7f]/g) || []).length;
  return value.length ? 0.3 + (wide * 0.3) / value.length : 1 / contextCharsPerToken;
}

/**
 * @param {any} text
 * @returns {any}
 */
function estimateTokenCount(text) {
  if (Array.isArray(text)) {
    return text.reduce((/** @type {any} */ sum, /** @type {any} */ block) => {
      if (!block) return sum;
      if (block.type === "image_url" || block.type === "file") return sum + IMAGE_BLOCK_TOKEN_ESTIMATE;
      return sum + estimateTokenCount(block.text || "");
    }, 0);
  }
  const normalized = typeof text === "string" ? text.trim() : JSON.stringify(text || "");
  if (!normalized) return 0;
  return Math.max(1, Math.ceil(normalized.length * tokensPerChar(normalized)));
}

/**
 * @param {any} value
 * @returns {any}
 */
function normalizeStopReason(value) {
  return String(value || "--").replace(/_/g, " ");
}

/**
 * @param {any} ms
 * @returns {any}
 */
function formatMetricDuration(ms) {
  const value = Number(ms);
  if (!Number.isFinite(value) || value <= 0) return "--";
  return value < 1000 ? `${Math.round(value)}ms` : `${(value / 1000).toFixed(2)}s`;
}

function updateModelMeterVisibility() {
  const visible = performanceMeterInput.checked && !!lastModelMetrics;
  assistantMeterButton.classList.toggle("is-hidden", !visible);
  updateMenuState();
}

/**
 * @param {any} metrics
 * @returns {any}
 */
function updateModelMeter(metrics) {
  lastModelMetrics = metrics;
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
  const slow = /** @type {any} */ (window.AISystem6Perf)?.slowEvents?.().at(-1);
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
/** @type {Record<string, any>} */
const CLOUD_PRICING_CNY_PER_1M = {
  "deepseek-flash": {
    peak: { inputCacheHit: 0.04, inputCacheMiss: 2.0, output: 8.0 },
    offPeak: { inputCacheHit: 0.02, inputCacheMiss: 1.0, output: 4.0 },
  },
  "deepseek-v4-pro": {
    peak: { inputCacheHit: 0.3, inputCacheMiss: 9.0, output: 27.0 },
    offPeak: { inputCacheHit: 0.15, inputCacheMiss: 4.5, output: 13.5 },
  },
};
/**
 * @param {any} when
 * @returns {any}
 */
function cloudPricingBand(when) {
  const beijingHour = new Date(when.getTime() + 8 * 60 * 60 * 1000).getUTCHours();
  const peak = (beijingHour >= 9 && beijingHour < 12) || (beijingHour >= 14 && beijingHour < 18);
  return peak ? "peak" : "offPeak";
}

/**
 * @param {any} modelName
 * @param {any} when
 * @returns {any}
 */
/** @param {string} modelName @param {Date} [when] @returns {any} */
function cloudPricingFor(modelName, when) {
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


var latestCloudUsage = { prompt_tokens: 0, completion_tokens: 0, total_tokens: 0, cached_tokens: 0, reasoning_tokens: 0, cost_cny: 0 };
var sessionCloudUsage = { prompt_tokens: 0, completion_tokens: 0, total_tokens: 0, cached_tokens: 0, reasoning_tokens: 0, cost_cny: 0 };

// t() with a fallback for callers that run before translations load.
/**
 * @param {any} key
 * @param {any} fallback
 * @returns {any}
 */
function tOr(key, fallback) { return typeof tr === "function" ? tr(key) : fallback; }
/**
 * @param {any} provider
 * @returns {any}
 */
function cloudProviderDisplayName(provider) {
  if (provider === "deepseek") return "DeepSeek";
  if (provider === "claude-subscription" || provider === "codex-subscription") {
    return tOr(`cloud_provider_${provider.replace("-", "_")}`, provider);
  }
  return provider ? provider.charAt(0).toUpperCase() + provider.slice(1) : (tOr("cloud_model", "Cloud Model"));
}

/**
 * @param {any} model
 * @returns {any}
 */
function cloudModelShortName(model) {
  if (model === "default") return tOr("cloud_model_cli_default", "default");
  return String(model || "").replace(/^deepseek-/, "") || "-";
}

/**
 * @param {any} [config]
 * @returns {any}
 */
function cloudModelRouteLabel(config = cloudConfig) {
  const provider = cloudProviderDisplayName(config?.provider);
  const model = cloudModelShortName(config?.model);
  return model === "-" ? provider : `${provider} · ${model}`;
}

/**
 * @param {any} usage
 * @returns {any}
 */
function cloudUsageText(usage) {
  if (!usage?.total_tokens) return "-";
  const parts = [`${formatTokenCount(usage.total_tokens)} tok`];
  if (usage.cached_tokens) parts.push(tr("usage_cache_hit", formatTokenCount(usage.cached_tokens)));
  if (usage.reasoning_tokens) parts.push(tr("usage_reasoning_tokens", formatTokenCount(usage.reasoning_tokens)));
  if (usage.cost_cny) parts.push(`¥${usage.cost_cny.toFixed(4)}`);
  return parts.join(" · ");
}

/**
 * @param {any} [config]
 * @returns {any}
 */
function cloudBalanceText(config = cloudConfig) {
  return config?.balance
    ? `${config.balance.currency || "CNY"} ${Number(config.balance.total).toFixed(2)}`
    : "-";
}

/**
 * @param {any} value
 * @returns {any}
 */
function formatContextWindowSize(value) {
  const numeric = Number(value);
  return Number.isFinite(numeric) && numeric > 0 ? numeric.toLocaleString("en-US") : "-";
}

/**
 * @param {any} [config]
 * @returns {any}
 */
function knownCloudContextWindow(config = cloudConfig) {
  if (!config?.model || typeof CLOUD_MODEL_CONTEXT_LENGTHS === "undefined") return 0;
  return Number(/** @type {Record<string, number>} */ (CLOUD_MODEL_CONTEXT_LENGTHS)[config.model] || 0);
}

/**
 * @param {any} [config]
 * @returns {any}
 */
function currentContextWindowText(config = cloudConfig) {
  const activeCloud = config?.active && config?.model;
  if (activeCloud) return formatContextWindowSize(knownCloudContextWindow(config));
  return formatContextWindowSize(contextLengthInput?.value);
}

function isLocalModelIndicatorReady() {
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
function localModelConnectedForRequests() {
  if (typeof localModelState === "undefined") return false;
  if (localModelState?.ready || localModelState?.loaded) return true;
  return typeof localLmStudioConnectionEnabled !== "undefined"
    && localLmStudioConnectionEnabled === true
    && localModelState?.models === true
    && localModelState?.selected === true;
}


function refreshCloudUsageDisplay() {
  var indicator = /** @type {HTMLElement} */ (document.querySelector("#cloud-model-indicator"));
  if (!indicator) return;
  var labelEl = /** @type {HTMLElement | null} */ (document.querySelector("#cloud-model-label"));
  var iconEl = /** @type {HTMLElement | null} */ (indicator.querySelector("[data-system-icon]"));
  var hasCloudConfig = typeof cloudConfig !== "undefined" && cloudConfig && cloudConfig.provider && cloudCredentialReady();
  var isCloudActive = !!(hasCloudConfig && /** @type {any} */ (cloudConfig).active);
  var localReady = isLocalModelIndicatorReady();
  // A busy 代理 names its engine here.
  var agentLabel = window.AISystem6ClioTalkAgent?.indicatorLabel?.() || "";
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
    if (typeof renderCloudModelPopover === "function") renderCloudModelPopover();
    syncClioTalkModelAvailability();
    return;
  }
  var modelName = isCloudActive
    ? (/** @type {any} */ (cloudConfig).model || "cloud")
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
  if (typeof renderCloudModelPopover === "function") {
    renderCloudModelPopover();
  }
  if (typeof renderCloudStatePanel === "function") {
    renderCloudStatePanel();
  }
  syncClioTalkModelAvailability();
}

/**
 * @param {any} n
 * @returns {any}
 */
function formatTokenCount(n) {
  if (n >= 1e6) return (n / 1e6).toFixed(1) + "M";
  if (n >= 1e3) return (n / 1e3).toFixed(1) + "K";
  return String(n);
}

/**
 * @param {any} promptTokens
 * @param {any} completionTokens
 * @param {any} [usage]
 * @param {any} [modelName]
 * @returns {any}
 */
function estimateCloudCostCny(promptTokens, completionTokens, usage = {}, modelName = "") {
  // Price the model that actually ran, not the one the panel shows: on the
  // automatic setting the server picks the tier per task.
  var pricing = cloudPricingFor(modelName || cloudConfig.model);
  if (!pricing) return 0;
  var cacheHitTokens = Number(usage.prompt_cache_hit_tokens || 0);
  var cacheMissTokens = Number(usage.prompt_cache_miss_tokens || 0);
  var countedInputTokens = cacheHitTokens + cacheMissTokens;
  if (!countedInputTokens) cacheMissTokens = Number(promptTokens || 0);
  return (cacheHitTokens / 1e6) * pricing.inputCacheHit
    + (cacheMissTokens / 1e6) * pricing.inputCacheMiss
    + (Number(completionTokens || 0) / 1e6) * pricing.output;
}

/**
 * @param {any} promptTokens
 * @param {any} completionTokens
 * @param {any} totalTokens
 * @param {any} [usage]
 * @param {any} [modelName]
 * @returns {any}
 */
function trackCloudTokenUsage(promptTokens, completionTokens, totalTokens, usage = {}, modelName = "") {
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
  /** @type {Record<string, any>} */
  var storedUsage = {};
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

/**
 * @param {any} data
 * @param {any} content
 * @param {any} elapsedMs
 * @returns {any}
 */
function modelMetricsFromResponse(data, content, elapsedMs) {
  const serverMetrics = data?.ai_system6_metrics || {};
  const usage = data?.usage || serverMetrics.usage || {};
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
    usageSummary: window.AISystem6ChatRunDetails?.usageSummary?.(usage, tokens) || null,
    tokens,
    tokensPerSecond: measuredMs > 0 ? tokens / (measuredMs / 1000) : 0,
    stopReason: data?.choices?.[0]?.finish_reason || serverMetrics.finish_reason || "--",
  };
}

/**
 * @param {any} content
 * @param {any} elapsedMs
 * @param {any} [stopReason]
 * @returns {any}
 */
function modelMetricsFromStream(content, elapsedMs, stopReason = "stop") {
  return modelMetricsFromResponse({ choices: [{ finish_reason: stopReason }] }, content, elapsedMs);
}

/**
 * @param {any} response
 * @param {any} onToken
 * @param {any} signal
 * @returns {Promise<any>}
 */
async function readChatCompletionStream(response, onToken, signal) {
  /** @type {any} */
  let streamUsage = null;
  let finishReason = "";
  let responseId = "";
  let responseApi = "";
  let servedModel = "";
  let latestContent = "";
  /** @type {any} */
  let toolCalls = [];
  let streamCompleted = true;
  try {
    const content = await readModelTextStream(response, {
      signal,
      throttleMs: 60,
      // The reader says whether the stream reached its own completion signal.
      // A connection that just stops is not the same claim as an answer that
      // finished, and the difference is what keeps a truncated reply from
      // being filed as complete.
      onStreamEnd: (/** @type {any} */ result) => {
        streamCompleted = result?.completed !== false;
      },
      onToolCalls: (/** @type {any} */ calls) => {
        toolCalls = Array.isArray(calls) ? calls : [];
      },
      onSnapshot: (/** @type {any} */ snapshot) => {
        latestContent = String(snapshot || "");
        onToken?.(latestContent);
      },
      onUsage: (/** @type {any} */ usage) => {
        streamUsage = usage;
      },
      onFinishReason: (/** @type {any} */ reason) => {
        finishReason = String(reason || "");
      },
      onResponseId: (/** @type {any} */ id) => {
        responseId = String(id || "");
      },
      onResponseApi: (/** @type {any} */ api) => {
        responseApi = String(api || "");
      },
      onModel: (/** @type {any} */ name) => {
        servedModel = String(name || "");
      },
    });
    if (!streamCompleted) {
      const error = /** @type {any} */ (new Error("The model stream ended before it reported that it had finished."));
      error.code = "model_stream_incomplete";
      error.partialContent = String(content || "");
      error.finishReason = "interrupted";
      throw error;
    }
    return { content, usage: streamUsage, finishReason, responseId, responseApi, servedModel, toolCalls };
  } catch (rawError) {
    const error = /** @type {any} */ (rawError);
    const failure = /** @type {any} */ (error);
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
/**
 * @param {any} message
 * @returns {any}
 */
function modelMessageText(message) {
  if (!message) return "";
  if (typeof message.content === "string" && message.content.trim()) return message.content;
  if (Array.isArray(message.content)) {
    const joined = message.content
      .map((/** @type {any} */ part) => (typeof part === "string" ? part : String(part?.text || part?.content || "")))
      .filter(Boolean)
      .join("");
    if (joined.trim()) return joined;
  }
  if (typeof message.reasoning_content === "string" && message.reasoning_content.trim()) {
    return message.reasoning_content;
  }
  return typeof message.content === "string" ? message.content : "";
}

/**
 * @param {any} data
 * @param {any} invocation
 * @returns {any}
 */
function chargeClioServerModelCalls(data, invocation) {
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
    const stopped = Object.assign(new Error(metrics.call_stop.message || "The provider stopped this writing call."), metrics.call_stop);
    stopped.partialContent = modelMessageText(data?.choices?.[0]?.message);
    updateClioTaskInvocation(invocation, { servedModel: String(metrics.model || data?.model || ""), servedProvider: String(invocation.activeProvider || "") });
    runtime.stopWritingCallBudget(budget, stopped);
    updateClioTaskInvocation(invocation, { callBudget: runtime.snapshotWritingCallBudget(budget) });
    throw stopped;
  }
}

/**
 * @param {any} response
 * @param {any} startedAt
 * @param {any} endPerf
 * @param {any} [streamFallback]
 * @param {any} [invocation]
 * @param {any} [signal]
 * @returns {Promise<any>}
 */
async function readJsonModelResult(response, startedAt, endPerf, streamFallback = false, invocation = null, signal = null) {
  const data = await response.json();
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

/**
 * @param {any} [messages]
 * @param {any} [taskKind]
 * @param {any} [payload]
 * @returns {any}
 */
function withBrowserLocalSafetyMessages(messages = [], taskKind = "", payload = {}) {
  const normalized = Array.isArray(messages) ? messages : [];
  const integrity = window.AISystem6SystemIntegrity;
  const humanizer = window.AISystem6Humanizer;
  const taskContract = window.AISystem6ModelTaskRuntime?.taskContractRegistry?.forPayload({ ...payload, ai_system6_task_kind: taskKind });
  /** @type {any} */
  const additions = [];
  if (integrity && !integrity.hasIntegrityInstruction(normalized)) {
    additions.push({ role: "system", content: integrity.instruction() });
  }
  if (taskContract?.humanizer !== "off"
      && humanizer && !humanizer.hasHumanizerInstruction(normalized)) {
    additions.push({ role: "system", content: humanizer.instruction() });
  }
  return [...additions, ...normalized];
}

/**
 * @param {any} result
 * @param {any} requestPayload
 * @param {any} taskKind
 * @param {any} streamPreference
 * @param {any} signal
 * @param {any} [servedRoute]
 * @param {any} [invocation]
 * @returns {Promise<any>}
 */
async function maybeRepairBrowserLocalResult(result, requestPayload, taskKind, streamPreference, signal, servedRoute = "", invocation = null) {
  const isCloud = servedRoute
    ? servedRoute === "cloud"
    : (typeof cloudConfig !== "undefined" && cloudConfig?.active && cloudCredentialReady());
  const runtime = window.AISystem6ModelTaskRuntime;
  if (isCloud || streamPreference === "json" || runtime?.taskContractRegistry?.forPayload({ ...requestPayload, ai_system6_task_kind: taskKind })?.humanizer === "off" || !runtime?.shouldRepairHumanizerOutput?.(taskKind)) return result;
  const originalHits = runtime.findHumanizerOutputHits(result?.text);
  if (!originalHits.length) return result;

  const repairResponse = await fetchModelPayload({
    model: requestPayload.model,
    messages: runtime.buildHumanizerRepairMessages(result.text),
    temperature: 0.2,
    max_tokens: Math.max(320, Number(requestPayload.max_tokens || 0)),
    stream: false,
    ai_system6_task_kind: "humanizer-repair",
  }, signal, { route: servedRoute, invocation, callKind: "repair" });
  if (!repairResponse.ok) await /** @type {any} */ (throwModelResponseError)(repairResponse);

  const data = await repairResponse.json().catch(() => null);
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

function currentClioTalkNativeResponseScope() {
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

/**
 * @param {any} [taskKind]
 * @returns {any}
 */
function clioTalkPreviousNativeResponseId(taskKind = "") {
  if (!/^(chat|sideask)$/.test(String(taskKind || "").toLowerCase())) return null;
  const currentUserIndex = conversation.findLastIndex(
    (/** @type {any} */ record) => record?.role === "user" && record.deliveryState === "sending"
  );
  if (currentUserIndex <= 0) return null;
  const previous = conversation[currentUserIndex - 1];
  if (previous?.role !== "assistant") return null;
  if (!previous.providerResponse?.id || !["lmstudio-native-v1", "lmstudio-responses-v1"].includes(previous.providerResponse?.api)) return null;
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

/**
 * @param {any} payload
 * @param {any} signal
 * @param {any} [options]
 * @returns {any}
 */
function fetchModelPayload(payload, signal, options = {}) {
  const forcedRoute = options && (options.route === "cloud" || options.route === "local") ? options.route : "";
  const isCloud = forcedRoute === "cloud"
    ? true
    : forcedRoute === "local"
      ? false
      : (typeof cloudConfig !== "undefined" && cloudConfig && cloudConfig.active && cloudConfig.provider && cloudCredentialReady());
  let nextPayload = { ...payload };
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
      : (/** @type {any} */ (cloudConfig).model || nextPayload.model);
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
    nextPayload._cloud_base_url = /** @type {any} */ (cloudConfig).baseUrl;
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
      return builtIn.chat(nextPayload, { signal });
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
    });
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

/**
 * @param {any} code
 * @returns {any}
 */
function builtInModelErrorKey(code) {
  if (code === "context-budget-exceeded") return "device_model_error_too_long";
  if (code === "device_busy" || code === "rate_limit") return "device_model_error_busy";
  if (code === "device_unavailable" || code === "device_memory_gate") return "device_model_error_unavailable";
  return /^device_/.test(code) ? "device_model_error_failed" : "";
}

/**
 * @param {any} response
 * @param {any} endPerf
 * @param {any} [invocation]
 * @returns {Promise<any>}
 */
async function throwModelResponseError(response, endPerf, invocation = null) {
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
  const error = new Error([code, message].filter(Boolean).join(": "));
  /** @type {any} */ (error).status = response.status;
  /** @type {any} */ (error).code = code;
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

function clioCloudRouteActive() {
  return !!(typeof cloudConfig !== "undefined"
    && cloudConfig
    && cloudConfig.active
    && cloudConfig.provider
    && typeof cloudCredentialReady === "function"
    && cloudCredentialReady());
}

/**
 * @param {any} route
 * @returns {any}
 */
function clioBackupAvailable(route) {
  if (route === "local") {
    return typeof localModelState !== "undefined"
      && (localModelState?.ready || localModelState?.loaded)
      && localLmStudioConnectionEnabled;
  }
  return false;
}

/**
 * @param {any} error
 * @param {any} context
 * @returns {any}
 */
function clioBackupRecoverable(error, context) {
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

/** @param {any} finalPayload @param {any} signal @param {{ taskKind?: string, endPerf?: any, invocation?: any }} [options] @returns {Promise<any>} */
async function requestModelResponse(finalPayload, signal, { taskKind, endPerf, invocation } = {}) {
  const currentRoute = clioCloudRouteActive() ? "cloud" : "local";
  const attempt = async (/** @type {any} */ route) => {
    let response = await fetchModelPayload(finalPayload, signal, { route, invocation });
    assertClioTaskInvocationActive(invocation, signal);
    response = await retryCloudFilePayloadInline(response, finalPayload, signal, { route, invocation });
    if (!response.ok) await throwModelResponseError(response, endPerf, invocation);
    return response;
  };
  try {
    const response = await attempt(currentRoute);
    return { response, route: currentRoute, fallbackTaken: false };
  } catch (rawError) {
    const error = /** @type {any} */ (rawError);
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
        aiBackupReason: String(/** @type {any} */ (error)?.code || /** @type {any} */ (error)?.message || ""),
      });
      return { response, route: "local", fallbackTaken: true };
    } catch (backupError) {
      window.lastClioBackupError = backupError;
      throw error;
    }
  }
}

/**
 * @param {any} [options]
 * @returns {Promise<any>}
 */
async function sendLocalModelTask(options = {}) {
  const invocation = options.invocation || createClioTaskInvocation(options);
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
  const requestPayload = payload || await buildPayload(userText, { ...options, taskKind });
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
  let budgetedPayload;
  if (chatPath) {
    const budget = await checkedBudget(requestPayload, { ...options, taskKind }, signal);
    if (budget?.fits === false) {
      const error = /** @type {any} */ (new Error(tr("chat_payload_too_large")));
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
    } catch (/** @type {any} */ streamError) {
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
      let retryResponse = await fetchModelPayload(retryPayload, signal, { route: servedRoute, invocation });
      retryResponse = await retryCloudFilePayloadInline(retryResponse, retryPayload, signal, { route: servedRoute, invocation });
      if (!retryResponse.ok) await throwModelResponseError(retryResponse, null, invocation);
      const fallbackResult = await readJsonModelResult(retryResponse, startedAt, endPerf, true, invocation, signal);
      let repairedResult;
      try {
        repairedResult = await maybeRepairBrowserLocalResult(fallbackResult, budgetedPayload, taskKind, streamPreference, signal, servedRoute, invocation);
      } catch (rawError) {
    const error = /** @type {any} */ (rawError);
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
  let finalResult;
  try {
    finalResult = await maybeRepairBrowserLocalResult(jsonResult, budgetedPayload, taskKind, streamPreference, signal, servedRoute, invocation);
  } catch (rawError) {
    const error = /** @type {any} */ (rawError);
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

/**
 * @param {any} userText
 * @param {any} signal
 * @param {any} [options]
 * @returns {Promise<any>}
 */
async function sendToLmStudio(userText, signal, options = {}) {
  return runWritingTask({
    ...options,
    userInput: userText,
    signal,
    taskKind: options.taskKind || "chat",
  });
}

/**
 * @param {any} [options]
 * @returns {any}
 */
function shouldCaptureQuickDraftVentInput(options = {}) {
  if (options.skipQuickDraftVent === true) return false;
  const kind = String(options.taskKind || "").toLowerCase();
  if (kind && kind !== "chat" && kind !== "sideask") return false;
  if (!sideAskEnabled || isMultiFinderMode() || sideAskAnchorAppId !== "quickDraft") return false;
  return typeof window !== "undefined"
    && typeof window.AISystem6QuickDraft?.isVentIntakeActive === "function"
    && window.AISystem6QuickDraft.isVentIntakeActive();
}

/**
 * @param {any} [text]
 * @returns {any}
 */
function quickDraftActionFromText(text = "") {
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
/** @param {{ model?: string, provider?: string, outcome?: string }} [options] @param {any} [invocation] */
function noteClioTalkModelAttempt({ model = "", provider = "", outcome = "served" } = {}, invocation) {
  const manifest = invocation?.runManifest;
  if (!manifest) return;
  const entry = {
    model: String(model || ""),
    provider: String(provider || ""),
    outcome: String(outcome || ""),
    at: new Date().toISOString(),
  };
  if (!entry.model && !entry.provider) return;
  updateClioTaskInvocation(invocation, { attempts: [...(manifest.attempts || []), entry] });
}

/**
 * @param {any} [taskKind]
 * @param {any} [error]
 * @param {any} [options]
 * @returns {any}
 */
function createClioTalkPreflightRunManifest(taskKind = "chat", error = "", options = {}) {
  const temporaryChat = options.temporaryChat === true || clioTalkTemporaryMode;
  const promptFiles = getClioTalkPromptFileDescriptors()
    .map((/** @type {any} */ file) => ({ ...file }));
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
    policyFiles: promptFiles.filter((/** @type {any} */ file) => file.kind === "policy"),
    promptStack: [],
    messageStack: [],
    skillFiles: (options.invocation?.assembly?.skillFiles || getClioTalkPendingSkillDescriptors(promptInput?.value || "", { temporaryChat }))
      .map((/** @type {any} */ file) => ({ ...file })),
    harnessFile: options.invocation?.assembly?.harnessFile || getClioTalkPendingHarnessDescriptor(),
    inputFiles: (options.invocation?.assembly?.inputFiles || getClioTalkPendingInputDescriptors({ temporaryChat }))
      .map((/** @type {any} */ file) => ({ ...file })),
    productHelpTopics: clioProductHelpReceipt(),
    agentRun: options.invocation?.runManifest?.agentRun || null,
  };
}

/**
 * @param {any} [options]
 * @returns {any}
 */
function captureClioTalkGroundingSafely(options = {}) {
  if (options.invocation?.grounding) {
    const grounding = JSON.parse(JSON.stringify(options.invocation.grounding));
    if (options.invocation.generated?.toolLoopTruncated === true) grounding.missing.push(tr("clio_grounding_reading_capped"));
    return grounding;
  }
  try {
    return captureClioTalkGroundingSnapshot(options);
  } catch (rawError) {
    const error = /** @type {any} */ (rawError);
    console.warn("ClioTalk grounding receipt failed; preserving the reply without it.", error);
    return null;
  }
}

async function ensureEndfieldGroundingLoaded() {
  if (window.AISystem6EndfieldGrounding) return;
  if (typeof ensureLazySystemModule === "function") {
    await ensureLazySystemModule("app/core/endfield-grounding.js", "AISystem6EndfieldGroundingLoaded").catch(() => {});
  }
}

/**
 * @param {any} [reason]
 * @returns {any}
 */
function isIncompleteModelFinishReason(reason = "") {
  return ["length", "content_filter", "insufficient_system_resource", "interrupted"].includes(String(reason));
}

// The eighth writing tool builds a manuscript patch and stops there — nothing
// applied it, and nothing showed it, so the model could only describe the edit
// in prose and the writer had to retype it. This lifts the last proposal out of
// the finished run so the reply can carry it.
function clioTalkProposedManuscriptPatch() {
  const calls = window.lastWritingAgentGenerated?.toolCalls;
  if (!Array.isArray(calls)) return null;
  const proposal = [...calls]
    .reverse()
    .find((/** @type {any} */ call) => call?.name === "proposeManuscriptPatch" && call?.result?.ok !== false);
  const data = proposal?.result?.data;
  if (!data || data.kind !== "manuscript-patch") return null;
  const target = String(data.target || "");
  const replacement = String(data.replacement || "");
  if (!target || target === replacement) return null;
  return { target, replacement, reason: String(data.reason || "") };
}

/** @param {{ content?: any, taskKind?: any, requestRecord?: any, requestOptions?: any, grounding?: any, finishReason?: string, stopped?: boolean, temporaryChat?: boolean, webSearch?: any, providerResponseId?: string, providerResponseApi?: string, invocation?: any }} [options] @returns {any} */
function createClioTalkAssistantRecord({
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
} = {}) {
  const nativeResponseId = String(providerResponseId || "");
  const nativeResponseApi = String(providerResponseApi || "");
  const nativeScope = invocation?.nativeResponseScope || currentClioTalkNativeResponseScope();
  // Which model answered is a fact the transport already brought back; the
  // global model selection is only what the desk would ask NEXT. They differ
  // whenever the request fell back, was repaired, or ran on the cloud route
  // while the local selection sat unchanged — and a receipt naming the
  // selection would be naming a model that never saw the question. When the
  // transport did not say, the receipt says nothing rather than guessing.
  const runManifest = invocation?.runManifest || requestRecord?.runManifest || null;
  const servedModelName = String(runManifest?.servedModel || "");
  const modelAttempts = Array.isArray(runManifest?.attempts)
    ? runManifest.attempts.map((/** @type {any} */ attempt) => ({ ...attempt }))
    : [];
  const servedProviderName = String(
    runManifest?.servedProvider || modelAttempts[modelAttempts.length - 1]?.provider || "",
  );
  const record = {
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
    }).then((/** @type {any} */ recorded) => {
      if (recorded?.receiptId) /** @type {any} */ (record).aiSystem6ReceiptId = recorded.receiptId;
    }).catch((/** @type {any} */ error) => {
      console.warn("ClioTalk answer receipt failed.", error);
    });
  }
  return record;
}

/**
 * @param {any} pendingMessage
 * @param {any} content
 * @param {any} [options]
 * @returns {any}
 */
function resolveClioTalkReplySafely(pendingMessage, content, options = {}) {
  try {
    resolvePendingMessage(pendingMessage, "assistant", content, options);
    return true;
  } catch (rawError) {
    const error = /** @type {any} */ (rawError);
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
      String(content || "").split("\n").forEach((/** @type {any} */ line, /** @type {any} */ index) => {
        if (index) body.append(document.createElement("br"));
        body.append(document.createTextNode(line));
      });
    }
    lastAssistantText = String(content || "");
    try { appendClioTalkRunState(pendingMessage, options.messageRecord); } catch {}
    try { appendMessageActions(pendingMessage, "assistant", content, options); } catch {}
    scrollMessagesToLatest();
    return false;
  }
}

/**
 * @param {any} [options]
 * @returns {any}
 */
function saveClioTalkRunRecordSafely(options = {}) {
  if (options.messageRecord?.temporaryChat || clioTalkTemporaryMode) return { file: null, error: null };
  if (typeof saveClioTalkRunRecord !== "function") return { file: null, error: null };
  try {
    return { file: saveClioTalkRunRecord(options), error: null };
  } catch (rawError) {
    const error = /** @type {any} */ (rawError);
    console.warn("ClioTalk Run Record persistence failed; preserving the reply.", error);
    return { file: null, error };
  }
}

/** @param {{ pendingMessage?: any, activeConversationFile?: any, submittedUserRecord?: any, assistantRecord?: any, runStatus?: string }} [options] @returns {any} */
function finalizeClioTalkAssistantReply({
  pendingMessage,
  activeConversationFile,
  submittedUserRecord,
  assistantRecord,
  runStatus = "completed",
} = {}) {
  submittedUserRecord.deliveryState = "sent";
  if (!conversation.some((/** @type {any} */ record) => record.id === submittedUserRecord.id)) {
    conversation.push(submittedUserRecord);
  }
  if (!conversation.some((/** @type {any} */ record) => record.id === assistantRecord.id)) {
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
    const replyItem = messagesEl?.querySelector(`[data-message-id="${assistantRecord.id}"]`);
    if (replyItem) appendClioTalkRunReceipt(replyItem, assistantRecord);
    if (assistantRecord.runRecordId) persistClioTalkConversationMutation();
  }
  if (!assistantRecord.temporaryChat && window.lastAutoSkillCall?.length && typeof saveSkillAutoCallReceipt === "function") {
    try {
      saveSkillAutoCallReceipt(window.lastAutoSkillCall);
    } catch (rawError) {
    const error = /** @type {any} */ (rawError);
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

function clioWebSearchSetting() {
  const input = /** @type {HTMLInputElement | null} */ (document.getElementById("clio-web-search"));
  return !!input?.checked;
}

// The most recent web_search_call item from a ClioTalk web-search reply.
// Follow-up messages pass it back so the model reuses the prior search
// results instead of searching again (verified against the live API).
/** @type {any} */
let lastClioWebSearchCall = null;

function clioWebSearchToggleActive() {
  if (!clioWebSearchSetting()) return false;
  const toggle = document.getElementById("clio-web-search-toggle");
  return toggle?.getAttribute("aria-expanded") === "true";
}

function clioTalkWebSearchReady() {
  return typeof cloudConfig !== "undefined"
    && cloudConfig?.active
    && cloudConfig?.provider
    && cloudCredentialReady();
}

/**
 * Show or hide the per-message web-search switch beside the composer and
 * clear its pressed state whenever the Control Panel setting is off.
 */
function refreshClioTalkWebSearchToggle() {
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
 * @param {string} query
 * @param {AbortSignal} [signal]
 * @param {{ onDelta?: (content: string) => void }} [options]
 * @returns {Promise<{ answer: string, citations: Array<{ url: string, title: string }>, results?: Array<object>, searchCalls?: Array<object>, usage?: object }>}
 */
async function runClioTalkWebSearch(query, signal, options = {}) {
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
    onDelta: (/** @type {any} */ content) => options.onDelta?.(content),
  });
  if (Array.isArray(result?.searchCalls) && result.searchCalls.length) {
    lastClioWebSearchCall = result.searchCalls[result.searchCalls.length - 1];
  }
  return result;
}

/**
 * @param {any} url
 * @returns {any}
 */
function openClioWebCitationInReader(url) {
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
 * @param {HTMLElement} messageElement
 * @param {Array<{ url: string, title: string }>} [citations]
 */
function appendClioTalkWebSearchCitations(messageElement, citations) {
  if (!messageElement || !Array.isArray(citations) || !citations.length) return;
  const wrap = document.createElement("div");
  wrap.className = "clio-web-search-citations";
  const label = document.createElement("b");
  label.textContent = tr("clio_web_search_citations");
  wrap.append(label);
  citations.forEach((/** @type {any} */ citation) => {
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

/** @param {any} userText @param {any} [options] @returns {Promise<any>} */
async function submitUserTextCore(userText, options = {}) {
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
    const captured = await window.AISystem6QuickDraft?.captureVentText(userText, {
      sourceKind: "clioTalk-vent",
    });
    if (captured) {
      addMessage("user", options.displayText || userText);
      promptInput.value = "";
      promptInput.focus();
      const count = Number(captured.count) || window.AISystem6QuickDraft?.ventEntryCount?.() || 0;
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
  const invocation = options.invocation || createClioTaskInvocation({ ...options, userText });
  const runtimeOptions = { ...options, temporaryChat: isTemporaryChat, invocation };
  const requiresDurableChatFile = !isTemporaryChat
    && options.fileNative !== false
    && !sideAskEnabled
    && isClioTalkAnswerContractTask(messageTaskKind, runtimeOptions);
  if (requiresDurableChatFile && !getActiveProject()) {
    setStatus(tr("clio_project_required_for_chat"));
    window.AISystem6WindowManager.openWindow("projects");
    return;
  }

  /** @type {any} */
  let newlyPreparedImageIds = [];
  if (pendingClioImageInputs.size) {
    activeAbortController = new AbortController();
    setComposerBusy(true);
    const firstPendingImage = [...pendingClioImageInputs.values()][0];
    const preflightStatusKey = clioImageOwnKeyMode() && firstPendingImage?.prepared
      ? "clio_image_uploading"
      : "clio_image_preparing";
    setStatus(tr(preflightStatusKey, firstPendingImage?.name || tr("image_attachment")));
    updateLocalModelState({ running: true, task: tr(preflightStatusKey, "") });
    const prepared = await preparePendingClioImages(activeAbortController.signal);
    activeAbortController = null;
    setComposerBusy(false);
    updateLocalModelState({ running: false, task: "" });
    if (!prepared.ok) return;
    newlyPreparedImageIds = prepared.newIds;
  }
  const requestedImageIds = Array.isArray(options.imageInputIds) && options.imageInputIds.length
    ? options.imageInputIds.map(String)
    : clioImageActiveIds();
  if (requestedImageIds.some((/** @type {any} */ id) => !activeClioImageInputs.has(id))) {
    setStatus(tr("clio_image_reattach_required"));
    return;
  }
  const existingImageOrigins = clioImageInputOrigins(conversation);
  const imageIdsNeedingOrigin = requestedImageIds.filter((/** @type {any} */ id) =>
    newlyPreparedImageIds.includes(id) || !existingImageOrigins.has(id));

  lastUserText = userText;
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
  /** @type {any} */
  const submittedUserRecord = {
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
    ? window.AISystem6DocumentsChat.ensureCurrentConversationFile()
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
  activeAbortController = requestAbortController;
  setComposerBusy(true);
  setStatus(tr("thinking"));
  updateLocalModelState({ running: true, task: modelRouteText("consulting_model", "consulting_cloud_model") });
  let receivedAssistantText = "";

  try {
    const hasMountedProjectDisk = ragChunks.some((/** @type {any} */ chunk) => chunk.projectId === activeProjectId);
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
        onDelta: (/** @type {any} */ content) => updatePendingStreamContent(pendingMessage, content),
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
    /** @type {any} */
    let clioWebResult = null;
    if (useWebSearch && hasClioImages) {
      updatePendingMessage(pendingMessage, 1, tr("clio_web_search_running"));
      clioWebResult = await runClioTalkWebSearch(userText, requestAbortController.signal, {
        onDelta: (/** @type {any} */ content) => updatePendingStreamContent(pendingMessage, content),
      });
      if (String(clioWebResult?.answer || "").trim()) {
        modelUserText = `${tr("clio_web_search_context")}${clioWebResult.answer}${tr("clio_web_search_end")}${userText}`;
      }
    }
    receivedAssistantText = await sendToLmStudio(modelUserText, requestAbortController.signal, {
      ...runtimeOptions,
      taskKind: messageTaskKind,
      streamPreference: "auto",
      onToken: (/** @type {any} */ content) => updatePendingStreamContent(pendingMessage, content),
      onAutoSkillCall: (/** @type {any} */ skills) => updatePendingMessage(pendingMessage, 0, currentLanguage === "zh" ? `正在自动调用只读技能：${skills.map((/** @type {any} */ entry) => entry.parsed.manifest.name).join("、")}` : `Auto-calling read-only Skill: ${skills.map((/** @type {any} */ entry) => entry.parsed.manifest.name).join(", ")}`),
      onToolActivity: (/** @type {any} */ calls) => reportClioTalkToolActivity(pendingMessage, calls),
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
    const error = /** @type {any} */ (rawError);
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
        const stoppedUserItem = messagesEl?.querySelector(`[data-message-id="${submittedUserRecord.id}"]`);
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
      assistantRecord.localCommitWarning = String(/** @type {any} */ (error)?.message || error || "");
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
      const cloudErrorKey = {
        cloud_invalid_key: "cloud_invalid_key",
        cloud_insufficient_balance: "cloud_insufficient_balance",
        cloud_rate_limit: "cloud_rate_limit",
        cloud_shared_limit: "cloud_shared_limit",
        cloud_invalid_request: "cloud_invalid_request",
        cloud_service_unavailable: "cloud_service_unavailable",
      }[code];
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
      if (!conversation.some((/** @type {any} */ record) => record.id === submittedUserRecord.id)) {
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
      const failedUserItem = messagesEl?.querySelector(`[data-message-id="${submittedUserRecord.id}"]`);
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
      activeAbortController = null;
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
/**
 * @param {any} userText
 * @param {any} [options]
 * @returns {Promise<any>}
 */
async function submitUserText(userText, options = {}) {
  try {
    return await submitUserTextCore(userText, options);
  } catch (error) {
    console.error("ClioTalk submission failed outside the model error boundary.", error);

    activeAbortController?.abort();
    activeAbortController = null;
    stopWaitCycle();
    updateLocalModelState({ running: false, task: "" });
    setComposerBusy(false);

    const cleanText = String(userText || "").trim();
    let submittedUserRecord = [...conversation]
      .reverse()
      .find((/** @type {any} */ record) => record?.role === "user" && record.deliveryState === "sending");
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
            || createClioTalkPreflightRunManifest(submittedUserRecord.taskKind, /** @type {any} */ (error)?.message || String(error))
        );
        const runResult = saveClioTalkRunRecordSafely({
          chatFile: getActiveConversationFile(),
          messageRecord: submittedUserRecord,
          manifest: submittedUserRecord.runManifest,
          status: "failed",
          error: /** @type {any} */ (error)?.message || String(error),
        });
        submittedUserRecord.runRecordId = runResult.file?.id || "";
      } catch (receiptError) {
        console.warn("ClioTalk could not preserve the unexpected failure receipt.", receiptError);
      }
      persistClioTalkConversationMutation();
      const userItem = messagesEl?.querySelector(`[data-message-id="${submittedUserRecord.id}"]`);
      if (userItem) {
        appendClioTalkRunState(userItem, submittedUserRecord);
        appendClioTalkRunReceipt(userItem, submittedUserRecord);
      }
    }

    const pendingMessage = [...(messagesEl?.querySelectorAll(".message.assistant.pending") || [])].at(-1)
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
