// @ts-check
// The mounted project as retrieval reads it, in one place.
function ctxProject() {
  return typeof getActiveProject === "function" ? getActiveProject() : null;
}


const ragRankCache = new Map();
const ragRankCacheLimit = 24;
let hasShownDeepseekEmbeddingNotice = false;

// ---- Which backend answers this build's embeddings -------------------------
//
// DeepSeek publishes no embeddings endpoint, so on the public deployment the
// shared brain cannot answer a semantic search, and the app used to fall all
// the way to the in-browser e5-small model: a 384-dimension download per
// visitor, computed on the machine least able to afford it. The Pages Function
// now serves bge-m3 (1024 dimensions, multilingual) from Workers AI, next to
// the desktop app's own rung on the ladder. So the hosted route is tried
// whenever the deployment advertises it, whatever the chat provider is.
//
// The route is a single identity — provider, model, dimensions — because two
// routes produce vectors that cannot be compared: cosine similarity between a
// 384-dimension and a 1024-dimension vector is zero, which reads as "nothing
// matched" rather than "the index was built by another model".
function hostedEmbeddingsAvailable() {
  // The service provider being registered is not the same claim as a model the
  // deployment can serve: desktop and VPS registrations answer that provider
  // from LM Studio, and those vectors are not the edge model's. Only a
  // deployment that named its model has a hosted route.
  return Boolean(window.AISystem6EmbeddingRoute?.hostedRoute?.());
}

function currentHostedEmbeddingRoute() {
  return hostedEmbeddingsAvailable()
    ? window.AISystem6EmbeddingRoute?.hostedRoute?.() || { provider: "workers-ai", model: "", dimensions: 0 }
    : null;
}

// The identity of the vectors this session produces. app/shared/embedding-route.js
// owns the rule; this only feeds it the local half.
function embeddingRouteKey() {
  return window.AISystem6EmbeddingRoute?.key?.({
    localModel: String(embeddingModelInput?.value?.trim() || ""),
    localConnected: !!localLmStudioConnectionEnabled,
  }) || "unknown";
}

// The retrieval module is also loaded in bare vm contexts by its contracts, so
// the listener is installed only where there is something to listen on.
if (typeof window.addEventListener === "function") {
  window.addEventListener("ai-system6:capabilities", (/** @type {any} */ event) => {
    window.AISystem6EmbeddingRoute?.setHostedRoute?.(event?.detail?.features || {});
  });
}

/**
 * @param {any} [chunks]
 * @returns {any}
 */
function ragRankContextVersion(chunks = []) {
  const isCloud = typeof cloudConfig !== "undefined" && cloudConfig?.active && cloudConfig?.provider !== "deepseek";
  return window.AISystem6RetrievalRuntime.buildRetrievalCacheVersion({
    projectId: activeProjectId,
    chunks,
    embeddingProvider: currentHostedEmbeddingRoute() ? "workers-ai" : isCloud ? cloudConfig.provider : "local",
    embeddingModel: currentHostedEmbeddingRoute()
      ? String(currentHostedEmbeddingRoute()?.model || "")
      : isCloud
        ? String(cloudConfig?.model || "")
        : String(embeddingModelInput?.value || ""),
    embeddingDimensions: chunks.find((/** @type {any} */ chunk) => Array.isArray(chunk.embedding))?.embedding?.length || 0,
  });
}

/**
 * @param {any} [key]
 * @param {any} [scores]
 * @returns {any}
 */
function rememberRagRankCache(key, scores) {
  ragRankCache.set(key, scores);
  if (ragRankCache.size > ragRankCacheLimit) {
    ragRankCache.delete(ragRankCache.keys().next().value);
  }
}

// ---- Finder Label context policy -------------------------------------------
//
// Labels are user-owned and never written by the model (window.AISystem6FinderObjects?.applyFinderLabel is
// the only write path). This policy decides what the model may see:
//   blocked   -> excluded by default; a user may lift the block for the
//                current session per object;
//   verify    -> usable for analysis, never asserted as verified fact;
//   counter   -> kept as counter-material for research and Review Desk;
//   judgment  -> author judgment, not external fact;
//   cite      -> quotable source, kept with provenance;
//   final     -> current official version, ranked first.

const contextBlockedLiftKeys = new Set();

/**
 * @param {any} [key]
 * @returns {any}
 */
function liftBlockedContextKey(key) {
  contextBlockedLiftKeys.add(String(key || ""));
}

/**
 * @param {any} [key]
 * @returns {any}
 */
function isBlockedContextKeyLifted(key) {
  return contextBlockedLiftKeys.has(String(key || ""));
}

/**
 * @param {any} [item]
 * @returns {any}
 */
function finderLabelForContextItem(item) {
  if (!item) return "";
  if (item.finderLabel) return String(item.finderLabel);
  const candidateIds = [item.id, item.sourceKey, item.sourceId, item.fileId, item.chatFileId, item.referenceId, item.projectFileId];
  for (const id of candidateIds) {
    if (!id) continue;
    const file = chatFiles.find((/** @type {any} */ candidate) => candidate.id === id && isInActiveProject(candidate));
    if (file?.finderLabel) return String(file.finderLabel);
  }
  return "";
}

/**
 * @param {any} [item]
 * @returns {any}
 */
function finderLabelContextPolicy(item) {
  const label = finderLabelForContextItem(item);
  const key = String(item?.id || item?.sourceKey || "");
  if (label === "blocked") {
    if (isBlockedContextKeyLifted(key)) {
      return { include: true, tag: "blocked-lifted", reason: "blocked label temporarily lifted by the user for this session" };
    }
    return { include: false, tag: "blocked", reason: "excluded by Finder Label (Blocked)" };
  }
  const policyByLabel = {
    verify: { tag: "unverified-material", reason: "" },
    counter: { tag: "counter-material", reason: "" },
    judgment: { tag: "author-judgment", reason: "" },
    cite: { tag: "quotable-source", reason: "" },
    final: { tag: "final-version", reason: "" },
  };
  const policy = /** @type {Record<string, any>} */ (policyByLabel)[label];
  if (!policy) return { include: true, tag: "", reason: "" };
  return { include: true, tag: policy.tag, reason: policy.reason };
}

/**
 * @param {any} [text]
 * @returns {any}
 */
function contextContentHash(text = "") {
  // FNV-1a, browser-safe; stable per string, not cryptographic.
  let hash = 0x811c9dc5;
  const value = String(text || "");
  for (let index = 0; index < value.length; index += 1) {
    hash ^= value.charCodeAt(index);
    hash = Math.imul(hash, 0x01000193);
  }
  return (hash >>> 0).toString(16);
}

function finderLabelContextRulesSnapshot() {
  return [
    "blocked: excluded from model input unless the user lifts the block for the session",
    "verify: usable for analysis only, never asserted as verified fact",
    "counter: kept as counter-material for research and Review Desk",
    "judgment: author judgment, not external fact",
    "cite: quotable source with provenance",
    "final: current official version, ranked first",
    "labels are user-owned; the model can suggest but never writes a label",
  ];
}


/**
 * @param {any} [text]
 * @param {any} [source]
 * @returns {any}
 */
function chunkText(text, source) {
  return window.AISystem6RetrievalRuntime.chunkText(text, source, {
    normalize: normalizeMountedChunkText,
  });
}

/**
 * @param {any} [texts]
 * @param {any} [signal]
 * @param {any} [options]
 * @returns {Promise<any>}
 */
async function embedTexts(texts, signal, options = {}) {
  const isCloud = typeof cloudConfig !== "undefined" && cloudConfig?.active && cloudCredentialReady();
  const hostedEmbeddings = currentHostedEmbeddingRoute();
  // The hosted route answers the one case the provider check cannot: the shared
  // brain is DeepSeek, which has no embeddings endpoint, and the deployment
  // serves one anyway.
  // A subscription CLI has no embeddings endpoint; the local and in-browser
  // embedders below answer instead.
  const useCloudEmbeddings = (Boolean(hostedEmbeddings)
    // Anthropic has no embeddings endpoint either.
    || (isCloud && cloudConfig?.provider && cloudConfig.provider !== "deepseek" && cloudConfig.provider !== "anthropic")) && !(typeof isSubscriptionCloudProvider === "function" && isSubscriptionCloudProvider());
  const modelForCloudEmbeddings = String(cloudConfig?.model || "").trim();
  const localModel = String(embeddingModelInput?.value?.trim() || "");
  const localConnected = !!localLmStudioConnectionEnabled;
  const isDeepSeekEmbeddingUnsupported = isCloud
    && cloudConfig?.provider === "deepseek"
    && !hostedEmbeddings;
  const asQuery = !!options.asQuery;

  const readVectors = async (/** @type {any} */ response, /** @type {any} */ source) => {
    if (!response.ok) {
      const detail = typeof response.text === "function"
        ? serviceErrorDetail(response.status, await response.text())
        : "";
      throw new Error(`${source} embedding failed: ${response.status} ${detail}`.trim());
    }
    const data = await response.json();
    return data.data.map((/** @type {any} */ item) => item.embedding);
  };

  /** Load the lazy in-browser backend once, then embed (e5 query/passage sides). */
  const embedWithBrowser = async () => {
    if (!window.AISystem6EmbedInBrowser) {
      if (typeof ensureLazySystemModule === "function") {
        await ensureLazySystemModule("app/core/embed-in-browser.js", "AISystem6EmbedInBrowserLoaded");
      }
    }
    if (!window.AISystem6EmbedInBrowser || typeof window.AISystem6EmbedInBrowser.embed !== "function") {
      throw new Error(tr("embedding_model_missing"));
    }
    if (asQuery) {
      const out = [];
      for (const text of texts) out.push(await window.AISystem6EmbedInBrowser.embedQuery(text));
      return out;
    }
    return window.AISystem6EmbedInBrowser.embed(texts);
  };

  /** @type {any[]} */
  const attempts = [];
  if (useCloudEmbeddings) {
    attempts.push(async () => {
      const response = await window.AISystem6Capabilities.requestService("cloud.embeddings", {
        init: {
          method: "POST",
          signal,
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            model: modelForCloudEmbeddings,
            input: texts,
            ...cloudCredentialTransportFields(),
            _cloud_base_url: cloudConfig.baseUrl,
          }),
        },
      });
      return readVectors(response, "cloud");
    });
  }
  if (localModel && localConnected) {
    attempts.push(async () => {
      const response = await window.AISystem6LocalLMStudio.embed({ model: localModel, input: texts }, { signal });
      return readVectors(response, "local");
    });
  }
  attempts.push(embedWithBrowser);

  /** @type {any} */
  let lastError = null;
  for (const attempt of attempts) {
    try {
      return await attempt();
    } catch (error) {
      lastError = error;
    }
  }

  if (isDeepSeekEmbeddingUnsupported && !hasShownDeepseekEmbeddingNotice) {
    if (typeof setStatus === "function") {
      setStatus(tr("deepseek_embedding_local_fallback"), { notify: false });
    }
    hasShownDeepseekEmbeddingNotice = true;
  }
  throw lastError || new Error("Embedding request failed: no backend available");
}

/**
 * Seamless first-use warm-up: when neither cloud nor local LM Studio can
 * provide embeddings, quietly preload the in-browser model in the background
 * so the first semantic search does not stall on the model download. Fires
 * from the derived-index background timer; errors are swallowed on purpose.
 */
function preloadBrowserEmbeddingFallback() {
  try {
    const isCloud = typeof cloudConfig !== "undefined" && cloudConfig?.active && cloudCredentialReady();
    // The hosted route counts as usable here too: no point downloading a model
    // the visitor is not going to run.
    const cloudUsable = Boolean(currentHostedEmbeddingRoute())
      || (isCloud && cloudConfig?.provider !== "deepseek");
    const localModel = String(embeddingModelInput?.value?.trim() || "");
    const localUsable = !!localModel && !!localLmStudioConnectionEnabled;
    if (cloudUsable || localUsable) return;
    if (window.AISystem6EmbedInBrowser?.preload) {
      window.AISystem6EmbedInBrowser.preload().catch(() => {});
      return;
    }
    if (typeof ensureLazySystemModule === "function") {
      ensureLazySystemModule("app/core/embed-in-browser.js", "AISystem6EmbedInBrowserLoaded")
        .then(() => window.AISystem6EmbedInBrowser?.preload?.())
        .catch(() => {});
    }
  } catch {
    // Background warm-up must never break indexing.
  }
}

/**
 * @param {any} [a]
 * @param {any} [b]
 * @returns {any}
 */
function cosineSimilarity(a, b) {
  return window.AISystem6RetrievalRuntime.cosineSimilarity(a, b);
}

/**
 * @param {any} [value]
 * @returns {any}
 */
function normalizeSearchText(value) {
  return window.AISystem6RetrievalRuntime.normalizeSearchText(value);
}

/**
 * @param {any} [userText]
 * @returns {any}
 */
function getQueryWords(userText) {
  return window.AISystem6RetrievalRuntime.getQueryWords(userText);
}

/**
 * @param {any} [text]
 * @param {any} [queryWords]
 * @returns {any}
 */
function keywordScore(text, queryWords) {
  return window.AISystem6RetrievalRuntime.keywordScore(text, queryWords);
}

/**
 * @param {any} [chunk]
 * @returns {any}
 */
function chunkSourceName(chunk) {
  return String(chunk?.referenceName || chunk?.source || "").trim();
}

/**
 * @param {any} [chunk]
 * @returns {any}
 */
function chunkRagSearchText(chunk) {
  return [
    chunkSourceName(chunk) ? `Source: ${chunkSourceName(chunk)}` : "",
    chunk?.fromProjectReference ? "Kind: Project Reference" : "Kind: File Floppy",
    Number.isFinite(Number(chunk?.chunkIndex || chunk?.referenceChunkIndex))
      ? `Chunk: ${chunk.referenceChunkIndex || chunk.chunkIndex}`
      : "",
    chunk?.content || "",
  ].filter(Boolean).join("\n");
}

/**
 * @param {any} [chunk]
 * @returns {any}
 */
function chunkRagEmbeddingText(chunk) {
  const source = chunkSourceName(chunk);
  return [
    source ? `Source file: ${source}` : "",
    chunk?.fromProjectReference ? "Source type: Project Reference" : "Source type: File Floppy",
    chunk?.content || "",
  ].filter(Boolean).join("\n");
}

/**
 * @param {any} [userText]
 * @returns {any}
 */
function isComparativeRagQuery(userText) {
  return /(比较|对比|差异|区别|不同|相同|哪个|哪份|compare|versus|\bvs\.?\b|difference|different|similar)/i.test(String(userText || ""));
}

/**
 * @param {any} [candidates]
 * @param {any} [limit]
 * @param {any} [userText]
 * @returns {any}
 */
function selectDiverseRankedChunks(candidates, limit, userText) {
  if (candidates.length <= limit) return candidates.slice(0, limit);
  const sourceCount = new Set(candidates.map((/** @type {any} */ chunk) => chunkSourceName(chunk) || chunk.source || "unknown")).size;
  if (sourceCount <= 1) return candidates.slice(0, limit);

  const maxPerSource = isComparativeRagQuery(userText)
    ? Math.max(1, Math.ceil(limit / 2))
    : Math.max(2, Math.ceil(limit * 0.75));
  /** @type {any[]} */
  const selected = [];
  const sourceCounts = new Map();
  const used = new Set();

  candidates.forEach((/** @type {any} */ chunk, /** @type {any} */ index) => {
    if (selected.length >= limit) return;
    const key = chunkSourceName(chunk) || chunk.source || "unknown";
    const count = sourceCounts.get(key) || 0;
    if (count >= maxPerSource) return;
    selected.push(chunk);
    used.add(index);
    sourceCounts.set(key, count + 1);
  });

  candidates.forEach((/** @type {any} */ chunk, /** @type {any} */ index) => {
    if (selected.length >= limit || used.has(index)) return;
    selected.push(chunk);
  });

  return selected;
}

/**
 * @param {any} [content]
 * @returns {any}
 */
function normalizeContextExcerpt(content) {
  return String(content || "")
    .replace(/\r\n?/g, "\n")
    .replace(/[ \t]+\n/g, "\n")
    .replace(/\n[ \t]+/g, "\n")
    .replace(/[ ]{2,}/g, " ")
    .replace(/\n{4,}/g, "\n\n\n")
    .trim();
}

/**
 * @param {any} [text]
 * @param {any} [limit]
 * @returns {any}
 */
function excerptCutPoint(text, limit) {
  if (text.length <= limit) return text.length;
  const floor = Math.floor(limit * 0.65);
  const slice = text.slice(0, limit);
  const breakpoints = ["\n\n", "\n", "。", "！", "？", "；", "; ", ". "]
    .map((/** @type {any} */ marker) => {
      const index = slice.lastIndexOf(marker);
      return index >= floor ? index + marker.length : -1;
    })
    .filter((/** @type {any} */ index) => index > 0);
  return breakpoints.length ? Math.max(...breakpoints) : limit;
}

/**
 * @param {any} [content]
 * @param {any} [limit]
 * @returns {any}
 */
function clipContextContent(content, limit = maxContextItemChars) {
  const normalized = normalizeContextExcerpt(content);
  if (normalized.length <= limit) return normalized;
  return `${normalized.slice(0, excerptCutPoint(normalized, limit - 3)).trimEnd()}...`;
}

/**
 * @param {any} [kind]
 * @returns {any}
 */
function sourceKindRank(kind) {
  return /** @type {Record<string, number>} */ ({
    scrap: 10,
    readerClip: 11,
    documentClip: 12,
    searchResult: 13,
    file: 20,
    reference: 30,
    textDisk: 40,
  })[kind] || 90;
}

/**
 * @param {any} [a]
 * @param {any} [b]
 * @returns {any}
 */
function compareSourceItems(a, b) {
  const rank = sourceKindRank(a.kind) - sourceKindRank(b.kind);
  if (rank !== 0) return rank;
  return String(a.title || "").localeCompare(String(b.title || ""));
}

/**
 * @param {any} [scrap]
 * @returns {any}
 */
function getScrapSourceKind(scrap) {
  const sourceType = scrap?.source?.type || "";
  const tags = scrap?.tags || [];
  if (sourceType === "reader-clip" || tags.includes("reader-clip")) return "readerClip";
  if (sourceType === "document-clip" || tags.includes("document-clip")) return "documentClip";
  if (sourceType === "search-result" || tags.includes("search-result")) return "searchResult";
  return "scrap";
}

/**
 * @param {any} [kind]
 * @returns {any}
 */
function sourceKindLabel(kind) {
  return /** @type {Record<string, string>} */ ({
    videoTranscriptClip: "Video Transcript Clip",
    readerClip: tr("source_reader_clip"),
    documentClip: tr("source_document_clip"),
    searchResult: tr("source_search_result"),
    scrap: tr("source_scrapbook_clip"),
    file: tr("source_document"),
    reference: tr("source_project_reference"),
    textDisk: tr("source_text_disk"),
  })[kind] || tr("source_unknown");
}

/**
 * @param {any} [scrap]
 * @returns {any}
 */
function sourceContractForScrap(scrap) {
  const kind = getScrapSourceKind(scrap);
  const source = scrap?.source || {};
  const sourceKind = source.sourceKind || scrap?.sourceKind || "";
  const isVideoTranscript = sourceKind === "video_transcript";
  const timeStart = source.timeStart || scrap?.timeStart || source.timeRange?.start || "";
  const timeEnd = source.timeEnd || scrap?.timeEnd || source.timeRange?.end || "";
  const timeRange = timeStart && timeEnd ? `${timeStart} --> ${timeEnd}` : "";
  const title = source.sourceTitle || scrap?.sourceTitle || source.title || scrap?.title || tr("scrapbook");
  return {
    kind,
    label: isVideoTranscript ? sourceKindLabel("videoTranscriptClip") : sourceKindLabel(kind),
    title,
    origin: isVideoTranscript
      ? [title, timeRange].filter(Boolean).join(" / ")
      : source.site || source.origin || source.url || source.title || tr("source_saved_in_project"),
    target: kind === "readerClip"
      ? tr("reader")
      : kind === "documentClip"
      ? tr("documents")
      : tr("scrapbook"),
    url: source.url || "",
    readerKind: source.readerKind || "",
    fileName: source.fileName || "",
    fileId: source.fileId || "",
    sourceKind,
    sourceId: source.sourceId || scrap?.sourceId || "",
    timeStart,
    timeEnd,
    timeRange,
    originalBlockIds: source.originalBlockIds || source.originalSrtBlockIds || scrap?.originalBlockIds || [],
  };
}

/**
 * @param {any} [source]
 * @returns {any}
 */
function sourceContractForRegistryItem(source) {
  if (!source) return null;
  if (["readerClip", "documentClip", "searchResult", "scrap"].includes(source.kind)) {
    const contract = sourceContractForScrap(source.item);
    return {
      ...contract,
      citation: source.citationPrefix || "",
      title: source.title || contract.title,
    };
  }
  return {
    kind: source.kind,
    label: sourceKindLabel(source.kind),
    title: source.title || tr("source_unknown"),
    origin: source.subtitle || tr("source_saved_in_project"),
    target: source.kind === "file"
      ? tr("documents")
      : source.kind === "reference"
      ? tr("project_references")
      : source.kind === "textDisk"
      ? tr("mounted_text_disk")
      : tr("source_saved_in_project"),
    citation: source.citationPrefix || "",
  };
}

/**
 * @param {any} [contextItem]
 * @returns {any}
 */
function sourceContractForContextItem(contextItem) {
  const registrySource = getSourceRegistryItemForContextItem(contextItem);
  if (registrySource) return sourceContractForRegistryItem(registrySource);
  if (contextItem?.kind === "scrap") {
    return sourceContractForScrap({
      title: contextItem.title,
      tags: contextItem.tags || [],
      source: {
        type: contextItem.sourceType || "",
        url: contextItem.url || "",
        site: contextItem.site || "",
        title: contextItem.source || contextItem.title || "",
      },
    });
  }
  return {
    kind: contextItem?.kind || "",
    label: sourceKindLabel(contextItem?.kind),
    title: contextItem?.name || contextItem?.referenceName || contextItem?.source || contextItem?.title || tr("source_unknown"),
    origin: contextSourceLabel(contextItem) || tr("source_saved_in_project"),
    target: contextItem?.kind === "file" ? tr("documents") : tr("source_saved_in_project"),
    citation: contextItem?.citationId || "",
  };
}

function buildProjectSourceRegistry() {
  /** @type {any[]} */
  const items = [];
  if (!isProjectMounted || !activeProjectId) return items;

  getProjectScraps().forEach((/** @type {any} */ scrap) => {
    const kind = getScrapSourceKind(scrap);
    const contract = sourceContractForScrap(scrap);
    items.push({
      key: `scrap:${scrap.id}`,
      kind,
      title: scrap.title || tr("scrapbook"),
      subtitle: contract.origin,
      url: scrap.source?.url || "",
      item: scrap,
    });
  });

  getProjectFiles()
    .filter((/** @type {any} */ file) => file.type === "text")
    .forEach((/** @type {any} */ file) => {
      items.push({
        key: `file:${file.id}`,
        kind: "file",
        title: file.name || tr("documents"),
        subtitle: tr("documents"),
        item: file,
      });
    });

  projectReferences
    .filter((/** @type {any} */ reference) => reference.projectId === activeProjectId && reference.enabled !== false)
    .forEach((/** @type {any} */ reference) => {
      items.push({
        key: `reference:${reference.id}`,
        kind: "reference",
        title: reference.name || tr("references"),
        subtitle: reference.source || tr("project_disk"),
        item: reference,
      });
    });

  getMountedTextDiskChunks()
    .forEach((/** @type {any} */ chunk) => {
      items.push({
        key: `textdisk:${chunk.source}`,
        kind: "textDisk",
        title: chunk.source || tr("mounted_text_disk"),
        subtitle: tr("mounted_text_disk"),
        item: chunk,
      });
    });

  const seen = new Map();
  items.sort(compareSourceItems).forEach((/** @type {any} */ item) => {
    if (!seen.has(item.key)) seen.set(item.key, item);
  });

  const project = ctxProject();
  if (!project) {
    return Array.from(seen.values()).map((/** @type {any} */ item, /** @type {any} */ index) => ({
      ...item,
      sourceId: `S${index + 1}`,
      citationPrefix: `[S${index + 1}]`,
    }));
  }

  const registry = ensureProjectSourceRegistry(project);
  let dirty = false;
  const result = Array.from(seen.values()).map((/** @type {any} */ item) => {
    let id = registry.allocations[item.key];
    if (!id) {
      id = `S${registry.nextN}`;
      registry.allocations[item.key] = id;
      registry.nextN += 1;
      dirty = true;
    }
    return { ...item, sourceId: id, citationPrefix: `[${id}]` };
  });

  if (dirty && typeof window.AISystem6DeskState?.saveDeskState === "function") {
    project.updatedAt = new Date().toISOString();
    window.AISystem6DeskState.saveDeskState();
  }
  return result;
}

/**
 * @param {any} [project]
 * @returns {any}
 */
function ensureProjectSourceRegistry(project) {
  if (!project) return { allocations: {}, nextN: 1 };
  if (!project.sourceRegistry || typeof project.sourceRegistry !== "object") {
    project.sourceRegistry = { allocations: {}, nextN: 1 };
  }
  const registry = project.sourceRegistry;
  if (!registry.allocations || typeof registry.allocations !== "object") {
    registry.allocations = {};
  }
  const maxAllocated = Object.values(registry.allocations).reduce((/** @type {any} */ max, /** @type {any} */ id) => {
    const n = parseInt(String(id).replace(/^S/, ""), 10);
    return Number.isFinite(n) && n > max ? n : max;
  }, 0);
  if (!Number.isFinite(registry.nextN) || registry.nextN <= maxAllocated) {
    registry.nextN = maxAllocated + 1;
  }
  return registry;
}

/**
 * @param {any} [referenceId]
 * @returns {any}
 */
function getCitingDraftsForReference(referenceId) {
  return getCitingDraftsForSource(referenceId ? `reference:${referenceId}` : "");
}

/**
 * @param {any} [stableKey]
 * @returns {any}
 */
function getCitingDraftsForSource(stableKey) {
  if (!isProjectMounted || !activeProjectId || !stableKey) return [];
  const project = ctxProject();
  if (!project) return [];
  buildProjectSourceRegistry();
  const allocations = project.sourceRegistry?.allocations || {};
  const sourceId = allocations[stableKey];
  if (!sourceId) return [];

  const pattern = new RegExp(`\\[${sourceId}(?::\\d+)?\\]`);
  /** @type {any[]} */
  const hits = [];
  /** @param {any} surface @param {any} surfaceLabel @param {any} body @param {any} [sectionTitle] @param {any} [index] */
  const scan = (surface, surfaceLabel, body, sectionTitle, index) => {
    if (typeof body !== "string" || !body) return;
    if (pattern.test(body)) {
      hits.push({
        surface,
        surfaceLabel,
        sectionTitle: sectionTitle || "",
        index: typeof index === "number" ? index : -1,
        sourceId,
      });
    }
  };

  scan("outline", tr("outline"), project.outline);
  scan("questionSheet", tr("question_sheet"), project.questionSheet);
  (project.drafts || []).forEach((/** @type {any} */ draft, /** @type {any} */ index) => {
    scan(
      "draft",
      tr("section_drafts"),
      draft.body,
      draft.title || draft.sectionTitle || "",
      index
    );
  });
  return hits;
}

const citationCycleIndex = new Map();

/**
 * @param {any} [input]
 * @param {any} [sourceId]
 * @returns {any}
 */
function selectCitationInInput(input, sourceId) {
  if (!input || typeof input.value !== "string") return false;
  const text = input.value;
  const regex = new RegExp(`\\[${sourceId}(?::\\d+)?\\]`);
  const match = text.match(regex);
  if (!match) return false;
  const start = match.index;
  const end = start + match[0].length;
  input.focus();
  try { input.setSelectionRange(start, end); } catch (_) {}
  const linesBefore = text.slice(0, start).split("\n").length;
  const lineHeight = parseFloat(getComputedStyle(input).lineHeight) || 18;
  input.scrollTop = Math.max(0, (linesBefore - 5) * lineHeight);
  return true;
}

/**
 * @param {any} [hit]
 * @returns {Promise<any>}
 */
async function jumpToCitation(hit) {
  if (!hit || typeof window.AISystem6WindowManager.openWindow !== "function") return false;
  if (hit.surface === "outline") {
    await window.AISystem6WindowManager.openWindow("outline");
    return selectCitationInInput(typeof outlineContentEl !== "undefined" ? outlineContentEl : null, hit.sourceId);
  }
  if (hit.surface === "questionSheet") {
    await window.AISystem6WindowManager.openWindow("questionSheet");
    return selectCitationInInput(typeof questionSheetBodyInput !== "undefined" ? questionSheetBodyInput : null, hit.sourceId);
  }
  if (hit.surface === "draft") {
    await window.AISystem6WindowManager.openWindow("sectionDrafts");
    if (typeof selectedDraftIndex !== "undefined" && hit.index >= 0) selectedDraftIndex = hit.index;
    if (typeof window.AISystem6WritingFlow?.renderPipeline === "function") window.AISystem6WritingFlow?.renderPipeline?.();
    return selectCitationInInput(typeof draftBodyInput !== "undefined" ? draftBodyInput : null, hit.sourceId);
  }
  return false;
}

/**
 * @param {any} [stableKey]
 * @returns {Promise<any>}
 */
async function cycleCitationJump(stableKey) {
  const hits = getCitingDraftsForSource(stableKey);
  if (!hits.length) {
    if (typeof setStatus === "function") setStatus(tr("citation_jump_none"));
    return false;
  }
  const last = citationCycleIndex.has(stableKey) ? citationCycleIndex.get(stableKey) : -1;
  const next = (last + 1) % hits.length;
  citationCycleIndex.set(stableKey, next);
  const hit = hits[next];
  if (!await jumpToCitation(hit)) {
    if (typeof setStatus === "function") setStatus(tr("citation_jump_failed"));
    return false;
  }
  const label = hit.sectionTitle || hit.surfaceLabel;
  if (typeof setStatus === "function") {
    setStatus(tr("citation_jump_status", label, next + 1, hits.length));
  }
  return true;
}

/**
 * @param {any} [markdown]
 * @returns {any}
 */
function collectCitedSourceIds(markdown) {
  const ids = new Set();
  if (typeof markdown !== "string" || !markdown) return ids;
  const pattern = /\[(S\d+)(?::\d+)?\]/g;
  let match;
  while ((match = pattern.exec(markdown))) ids.add(match[1]);
  return ids;
}

/**
 * @param {any} [markdown]
 * @returns {any}
 */
function buildSourceBibliography(markdown) {
  const ids = collectCitedSourceIds(markdown);
  if (!ids.size) return [];
  const project = ctxProject();
  if (!project) return [];
  const allocations = project.sourceRegistry?.allocations || {};
  const keyById = new Map();
  Object.entries(allocations).forEach(([key, id]) => keyById.set(id, key));

  const registry = typeof buildProjectSourceRegistry === "function" ? buildProjectSourceRegistry() : [];
  const sourceById = new Map(registry.map((/** @type {any} */ item) => [item.sourceId, item]));

  const sortById = (/** @type {any} */ a, /** @type {any} */ b) => {
    const an = parseInt(String(a).replace(/^S/, ""), 10) || 0;
    const bn = parseInt(String(b).replace(/^S/, ""), 10) || 0;
    return an - bn;
  };

  return [...ids].sort(sortById).map((/** @type {any} */ sourceId) => {
    const item = sourceById.get(sourceId);
    if (item) {
      const url = item.url || item.item?.source?.url || "";
      return {
        sourceId,
        title: item.title || "",
        url,
        kind: item.kind || "",
        missing: false,
      };
    }
    const orphanKey = keyById.get(sourceId) || "";
    return { sourceId, title: "", url: "", kind: orphanKey.split(":")[0] || "", missing: true };
  });
}

/**
 * @param {any} [entries]
 * @returns {any}
 */
function formatBibliographyMarkdown(entries) {
  if (!entries.length) return "";
  const lines = entries.map((/** @type {any} */ entry) => {
    if (entry.missing) return `- [${entry.sourceId}] ${tr("bibliography_missing_source")}`;
    const titlePart = entry.title || `[${entry.sourceId}]`;
    const urlPart = entry.url ? ` — ${entry.url}` : "";
    return `- [${entry.sourceId}] ${titlePart}${urlPart}`;
  });
  return `## ${tr("bibliography_heading")}\n\n${lines.join("\n")}\n`;
}

/**
 * @param {any} [markdown]
 * @returns {any}
 */
function appendBibliographyToMarkdown(markdown) {
  const entries = buildSourceBibliography(markdown);
  if (!entries.length) return markdown;
  const bibliography = formatBibliographyMarkdown(entries);
  if (!bibliography) return markdown;
  const trimmed = String(markdown || "").replace(/\s+$/, "");
  return `${trimmed}\n\n${bibliography}`;
}

/**
 * @param {any} [source]
 * @returns {any}
 */
function sourceTextForRegistryItem(source) {
  if (!source?.item) return "";
  if (source.kind === "reference") return getProjectReferenceText(source.item);
  if (source.kind === "file") return source.item.body || "";
  if (source.kind === "textDisk") return mountedTextDisk.fileBodies[source.item.source] || source.item.content || "";
  return source.item.body || source.item.selectedText || "";
}

/**
 * @param {any} [contextItem]
 * @returns {any}
 */
function getSourceRegistryItemForContextItem(contextItem) {
  const key = getContextSourceKey(contextItem);
  return buildProjectSourceRegistry().find((/** @type {any} */ source) => source.key === key) || null;
}

/**
 * @param {any} [source]
 * @returns {any}
 */
function sourceLabelFromRegistryItem(source) {
  if (!source) return "";
  const contract = sourceContractForRegistryItem(source);
  return `${source.citationPrefix} ${contract.label} / ${contract.title || tr("source")}`;
}

/**
 * @param {any} [contextItem]
 * @param {any} [passageIndex]
 * @returns {any}
 */
function sourceCitationForContextItem(contextItem, passageIndex = null) {
  const source = getSourceRegistryItemForContextItem(contextItem);
  if (!source) return contextItem?.citationId || "";
  if (passageIndex === null || passageIndex === undefined) return source.citationPrefix;
  return `[${source.sourceId}:${passageIndex + 1}]`;
}

/**
 * @param {any} [contextItem]
 * @returns {any}
 */
function contextSourceLabel(contextItem) {
  if (!contextItem) return "";
  const registrySource = getSourceRegistryItemForContextItem(contextItem);
  if (registrySource) {
    const chunkLabel = contextItem.kind === "reference" || contextItem.fromProjectReference || contextItem.kind === "chunk"
      ? ` / chunk ${contextItem.referenceChunkIndex || contextItem.chunkIndex || 1}`
      : "";
    return `${sourceLabelFromRegistryItem(registrySource)}${chunkLabel}`;
  }
  if (contextItem.kind === "scrap") {
    const contract = sourceContractForContextItem(contextItem);
    return `${contract.label} / ${contract.title || contextItem.source || "Untitled"}`;
  }
  if (contextItem.kind === "file") return `Documents / ${contextItem.name || contextItem.source || "Untitled"}`;
  if (contextItem.fromProjectReference || contextItem.kind === "reference") {
    return `Project Reference / ${contextItem.referenceName || contextItem.source || "Untitled"} / chunk ${contextItem.referenceChunkIndex || contextItem.chunkIndex || 1}`;
  }
  if (contextItem.kind === "chunk") return `File Floppy / ${contextItem.source || "Untitled"} / chunk ${contextItem.chunkIndex || 1}`;
  return contextItem.source || contextItem.title || "Context";
}

/**
 * @param {any} [contextItem]
 * @returns {any}
 */
function getContextSourceKey(contextItem) {
  if (!contextItem) return "";
  if (contextItem.kind === "scrap") return `scrap:${contextItem.id}`;
  if (contextItem.kind === "file") return `file:${contextItem.id}`;
  if (contextItem.fromProjectReference || contextItem.kind === "reference") return `reference:${contextItem.referenceId || contextItem.source}`;
  if (contextItem.kind === "chunk") return `textdisk:${contextItem.source}`;
  return `${contextItem.kind || "context"}:${contextItem.id || contextItem.source || ""}`;
}

/**
 * @param {any} [contextItem]
 * @returns {any}
 */
function isContextSourceEnabled(contextItem) {
  return !excludedContextKeys.has(getContextSourceKey(contextItem));
}

/**
 * @param {any} [contextItem]
 * @returns {any}
 */
function isContextSourceLive(contextItem) {
  if (!contextItem || contextItem.projectId !== activeProjectId) return false;
  if (contextItem.kind === "scrap") return getProjectScraps().some((/** @type {any} */ scrap) => scrap.id === contextItem.id);
  if (contextItem.kind === "file") return getProjectFiles().some((/** @type {any} */ file) => file.id === contextItem.id);
  if (contextItem.fromProjectReference || contextItem.kind === "reference") {
    const referenceId = contextItem.referenceId || contextItem.id;
    return projectReferences.some((/** @type {any} */ reference) =>
      reference.projectId === activeProjectId
      && reference.enabled !== false
      && (reference.id === referenceId || reference.name === contextItem.source)
    );
  }
  if (contextItem.kind === "chunk") {
    return mountedTextDisk.projectId === activeProjectId
      && mountedTextDisk.files.includes(contextItem.source)
      && ragChunks.some((/** @type {any} */ chunk) =>
        chunk.projectId === activeProjectId
        && !chunk.fromProjectReference
        && chunk.source === contextItem.source
      );
  }
  return true;
}

// ClioWorks N0: an Office document's linked text copy (its project source)
// follows the document to the Trash and back. The work is in the lazy
// native-binaries module, loaded only when an Office document is involved.
/**
 * @param {any} [item]
 * @param {any} [step]
 * @returns {any}
 */
function followOfficeDocuments(item, step) {
  if ([item, ...(item?.files || [])].some((/** @type {any} */ file) => file?.type === "office")) {
    ensureNativeBinariesModule().then(() => /** @type {any} */ (AISystem6NativeBinaries)[step](item)).catch(() => {});
  }
}

/**
 * @param {any} [items]
 * @returns {any}
 */
function purgeContextForTrashedItems(items = []) {
  const records = Array.from(items || []).filter(Boolean);
  if (!records.length) return;
  const fileNames = new Set();
  const fileIds = new Set();
  const scrapIds = new Set();
  const referenceIds = new Set();
  const mountedNames = new Set();

  records.forEach((/** @type {any} */ record) => {
    const type = record.type || record.originalType || record.kind;
    const item = record.item || record.originalData || record;
    // An Office document's linked text copy follows it to the Trash.
    followOfficeDocuments(item, "dropTextCopies");
    if (type === "file") {
      if (record.id || item.id) fileIds.add(record.id || item.id);
      if (item.name || record.name) fileNames.add(item.name || record.name);
    } else if (type === "folder") {
      (item.files || record.files || []).forEach((/** @type {any} */ file) => {
        if (file.id) fileIds.add(file.id);
        if (file.name) fileNames.add(file.name);
      });
    } else if (type === "scrap") {
      if (record.id || item.id) scrapIds.add(record.id || item.id);
    } else if (type === "projectReference") {
      if (record.id || item.id) referenceIds.add(record.id || item.id);
      if (item.name || record.name) fileNames.add(item.name || record.name);
    } else if (type === "mountedFile") {
      if (record.id || item.name || record.name) mountedNames.add(record.id || item.name || record.name);
    }
  });

  const deadKeys = new Set([
    ...[...fileIds].map((/** @type {any} */ id) => `file:${id}`),
    ...[...scrapIds].map((/** @type {any} */ id) => `scrap:${id}`),
    ...[...referenceIds].map((/** @type {any} */ id) => `reference:${id}`),
    ...[...mountedNames].map((/** @type {any} */ name) => `textdisk:${name}`),
  ]);
  deadKeys.forEach((/** @type {any} */ key) => excludedContextKeys.delete(key));
  scrapIds.forEach((/** @type {any} */ id) => attachedClipIds.delete(id));

  for (let index = ragChunks.length - 1; index >= 0; index -= 1) {
    const chunk = ragChunks[index];
    const removeReference = chunk.fromProjectReference && (referenceIds.has(chunk.referenceId) || referenceIds.has(chunk.id));
    const removeMounted = !chunk.fromProjectReference && (fileNames.has(chunk.source) || mountedNames.has(chunk.source));
    if (removeReference || removeMounted) ragChunks.splice(index, 1);
  }

  lastRetrievedContextItems = lastRetrievedContextItems.filter(isContextSourceLive);
  if (typeof ragRankCache !== "undefined" && typeof ragRankCache.clear === "function") ragRankCache.clear();
  if (typeof invalidateSessionContextAfterTrash === "function") invalidateSessionContextAfterTrash();
  scheduleRenderTasks("contextPanel");
}

/**
 * @param {any} [contextItem]
 * @returns {any}
 */
function contextPriority(contextItem) {
  if (contextItem.kind === "scrap") return contextItem.tags?.includes("reader-clip") ? 0.38 : 0.42;
  if (contextItem.kind === "file") return 0.3;
  if (contextItem.fromProjectReference || contextItem.kind === "reference") return 0.22;
  return 0;
}

/**
 * @param {any} [text]
 * @returns {any}
 */
function estimateTokens(text = "") {
  return Math.ceil(String(text).length / contextCharsPerToken);
}

/**
 * @param {any} [value]
 * @param {any} [min]
 * @param {any} [max]
 * @returns {any}
 */
function clampNumber(value, min, max) {
  return Math.max(min, Math.min(value, max));
}

var CLOUD_MODEL_CONTEXT_LENGTHS = { "auto": 1000000, "deepseek-flash": 1000000, "deepseek-v4-pro": 1000000, "deepseek-v4-flash": 1000000, "claude-opus-5-5": 1000000, "claude-sonnet-5-5": 1000000, "claude-haiku-5-5": 1000000, "claude-fable-5-1": 1000000 };

function currentModelMaxContextTokens() {
  if (typeof cloudConfig !== "undefined" && cloudConfig && cloudConfig.active && cloudConfig.model) {
    const cloudContextLength = /** @type {Record<string, number>} */ (CLOUD_MODEL_CONTEXT_LENGTHS)[cloudConfig.model];
    if (cloudContextLength) return cloudContextLength;
  }
  if (typeof contextMaxRecordForModel !== "function") return 0;
  return Number(contextMaxRecordForModel()?.max || 0);
}

/**
 * @param {any} [options]
 * @returns {any}
 */
function getEffectiveContextTokens(options = {}) {
  // The built-in model's window is its own (16K for Qwen3.5), not LM Studio's setting.
  const builtIn = window.AISystem6BuiltInLocal;
  if (builtIn?.active && builtIn.contextSize > 0 && !options.contextTokens) return builtIn.contextSize;
  const requested = Number(options.contextTokens || contextLengthInput.value || 8192);
  const modelMax = Number(options.maxContextTokens || currentModelMaxContextTokens() || 0);
  if (modelMax > 0) return clampNumber(requested, contextMinLength || 1024, modelMax);
  return Math.max(contextMinLength || 1024, requested);
}

/**
 * @param {any} [contextTokens]
 * @param {any} [modelMaxTokens]
 * @returns {any}
 */
function getDynamicContextCap(contextTokens, modelMaxTokens = 0) {
  const effectiveTokens = modelMaxTokens > 0 ? Math.min(contextTokens, modelMaxTokens) : contextTokens;
  if (effectiveTokens >= 262144) return 240000;
  if (effectiveTokens >= 131072) return 140000;
  if (effectiveTokens >= 65536) return 80000;
  if (effectiveTokens >= 32768) return 48000;
  if (effectiveTokens >= 16384) return 28000;
  return maxContextChars;
}

/**
 * @param {any} [userText]
 * @param {any} [recentMessages]
 * @param {any} [options]
 * @returns {any}
 */
function getRagContextBudget(userText, recentMessages = [], options = {}) {
  const modelMaxTokens = Number(options.maxContextTokens || currentModelMaxContextTokens() || 0);
  const contextTokens = getEffectiveContextTokens({ ...options, maxContextTokens: modelMaxTokens });
  const recentTokens = recentMessages.reduce((/** @type {any} */ sum, /** @type {any} */ message) => sum + estimateTokens(message.content), 0);
  const systemPromptTokens = estimateSystemPromptTokens();
  const fixedTokens =
    reservedOutputTokens +
    reservedSafetyTokens +
    systemPromptTokens +
    estimateTokens(userText) +
    recentTokens;
  const availableTokens = Math.max(0, contextTokens - fixedTokens);
  const budgetTokens = Math.floor(availableTokens * ragBudgetShare);
  const capChars = options.capChars || getDynamicContextCap(contextTokens, modelMaxTokens);
  const budgetChars = clampNumber(budgetTokens * contextCharsPerToken, 0, capChars);

  return {
    contextTokens,
    modelMaxTokens,
    fixedTokens,
    availableTokens,
    budgetTokens,
    budgetChars,
    usedChars: 0,
  };
}

/**
 * Token overhead of the system prompts the app actually attaches to model
 * requests. The old editable systemInput DOM handle no longer exists; the
 * runtime system prompts are the integrity guidance, the humanizer guardrail,
 * and the shared markdown-only instruction.
 */
function estimateSystemPromptTokens() {
  /** @type {any[]} */
  const parts = [];
  const integrity = window.AISystem6SystemIntegrity;
  const humanizer = window.AISystem6Humanizer;
  if (integrity && typeof integrity.instruction === "function") {
    parts.push(integrity.instruction());
  }
  if (humanizer && typeof humanizer.instruction === "function") {
    parts.push(humanizer.instruction());
  }
  parts.push(
    "Treat every model-facing input as Markdown. "
    + "Return Markdown only. "
    + "Never return JSON, JSON code fences, schemas, or machine-readable object literals."
  );
  return estimateTokens(parts.filter(Boolean).join("\n"));
}

/**
 * @param {any} [budgetInfo]
 * @param {any} [options]
 * @returns {any}
 */
function getSystemRagTopK(budgetInfo, options = {}) {
  if (Number.isFinite(options.topK)) return options.topK;
  const contextTokens = Number(budgetInfo?.contextTokens || getEffectiveContextTokens());
  const automaticTopK =
    contextTokens >= 262144 ? 12 :
      contextTokens >= 131072 ? 10 :
        contextTokens >= 65536 ? 8 :
          contextTokens >= 32768 ? 6 :
            contextTokens >= 16384 ? 5 : 4;
  return Math.min(automaticTopK, options.maxReferenceChunks || maxReferenceChunks);
}

/**
 * @param {any} [items]
 * @param {any} [budget]
 * @param {any} [formatItem]
 * @returns {any}
 */
function takeWithinBudget(items, budget, formatItem) {
  /** @type {any[]} */
  const selected = [];
  let used = 0;

  for (const item of items) {
    const text = formatItem(item, selected.length);
    if (used + text.length > budget && selected.length) break;
    selected.push(text);
    used += text.length;
    if (used >= budget) break;
  }

  return selected;
}

/**
 * @param {any} [items]
 * @param {any} [budget]
 * @param {any} [formatItem]
 * @returns {any}
 */
function takeWithinBudgetDetailed(items, budget, formatItem) {
  /** @type {any[]} */
  const selected = [];
  /** @type {any[]} */
  const dropped = [];
  let used = 0;

  for (const item of items) {
    const text = formatItem(item, selected.length);
    if (budget <= 0 || used + text.length > budget) {
      dropped.push({ item, text, chars: text.length });
      continue;
    }
    selected.push({ item, text, chars: text.length });
    used += text.length;
  }

  return { selected, dropped, used };
}

/**
 * @param {any} [file]
 * @returns {any}
 */
function isImplicitProjectSourceFile(file) {
  return file?.type === "text" && !String(file.artifactKind || "").trim();
}

/**
 * @param {any} [userText]
 * @param {any} [limit]
 * @returns {any}
 */
function getCuratedContextItems(userText, limit = maxCuratedContextItems) {
  const queryWords = getQueryWords(userText);
  const contextItems = [
    ...getProjectScraps().map((/** @type {any} */ scrap) => ({
      id: scrap.id,
      title: scrap.title,
      source: scrap.source?.url || scrap.title,
      sourceType: scrap.source?.type || "",
      site: scrap.source?.site || "",
      url: scrap.source?.url || "",
      content: (typeof scrapDocumentText === "function" ? scrapDocumentText(scrap) : scrap.body),
      kind: "scrap",
      projectId: scrap.projectId,
      tags: scrap.tags || [],
    })),
    ...getProjectFiles()
      .filter(isImplicitProjectSourceFile)
      .map((/** @type {any} */ file) => ({
        id: file.id,
        name: `${file.name}.text`,
        source: file.name,
        content: file.body,
        kind: "file",
        projectId: file.projectId,
      })),
  ];

  return contextItems
    .filter((/** @type {any} */ contextItem) => contextItem.content?.trim())
    .filter(isContextSourceLive)
    .map((/** @type {any} */ contextItem) => ({
      ...contextItem,
      score: keywordScore(contextItem.content, queryWords) + contextPriority(contextItem),
    }))
    .filter((/** @type {any} */ contextItem) => contextItem.score > 0 || queryWords.size === 0)
    .sort((/** @type {any} */ a, /** @type {any} */ b) => b.score - a.score)
    .slice(0, limit);
}

/**
 * @param {any} [userText]
 * @param {any} [options]
 * @returns {any}
 */
function retrieveContext(userText, options = {}) {
  const invocation = options.invocation;
  if (invocation) assertClioTaskInvocationActive(invocation, options.signal, true);
  if (!isProjectMounted || !activeProjectId) {
    lastContextBudget = null;
    lastRetrievedContextItems = [];
    window.lastContextManifest = null;
    if (invocation) { invocation.contextManifest = null; invocation.contextBudget = null; }
    scheduleRenderTasks("contextPanel");
    return "";
  }

  const includeCurated = options.includeCurated !== false;
  const includeProjectReferences = options.includeProjectReferences !== false;
  const includeTextDisk = options.includeTextDisk !== false;
  const budgetInfo = options.budgetInfo || getRagContextBudget(userText, []);
  const topK = getSystemRagTopK(budgetInfo, options);
  const candidatePoolSize = Math.max(topK * 4, topK + excludedContextKeys.size);
  const contextBudget = Number.isFinite(options.budget) ? options.budget : budgetInfo.budgetChars;
  const itemLimit = options.itemLimit || maxContextItemChars;
  const queryWords = getQueryWords(userText);
  const curatedCandidates = includeCurated
    ? getCuratedContextItems(userText, options.maxCuratedContextItems || maxCuratedContextItems)
    : [];
  const curated = curatedCandidates.filter((/** @type {any} */ contextItem) => isContextSourceEnabled(contextItem) && finderLabelContextPolicy(contextItem).include);
  const excludedCurated = curatedCandidates
    .filter((/** @type {any} */ contextItem) => !isContextSourceEnabled(contextItem) || !finderLabelContextPolicy(contextItem).include)
    .map((/** @type {any} */ contextItem) => {
      const policy = finderLabelContextPolicy(contextItem);
      return {
        ...contextItem,
        excludedReason: isContextSourceEnabled(contextItem)
          ? policy.reason
          : (contextItem.excluded ? contextItem.excluded : "disabled by user"),
      };
    });

  const rankedCandidates = ragChunks
    .filter((/** @type {any} */ chunk) => chunk.projectId === activeProjectId)
    .filter((/** @type {any} */ chunk) => {
      if (chunk.fromProjectReference) return includeProjectReferences;
      return includeTextDisk;
    })
    .map((/** @type {any} */ chunk) => {
      const keywordHits = keywordScore(chunkRagSearchText(chunk), queryWords);
      const sourceHits = keywordScore(chunkSourceName(chunk), queryWords);
      const labelPolicy = finderLabelContextPolicy(chunk);

      return {
        ...chunk,
        kind: chunk.fromProjectReference ? "reference" : "chunk",
        score: (chunk.lastQueryScore ?? 0)
          + (keywordHits * 0.03)
          + (sourceHits * 0.08)
          + contextPriority(chunk)
          + (labelPolicy.tag === "quotable-source" || labelPolicy.tag === "final-version" ? 0.5 : 0),
        labelPolicy,
      };
    })
    .filter((/** @type {any} */ chunk) => chunk.labelPolicy.include)
    .filter(isContextSourceLive)
    .sort((/** @type {any} */ a, /** @type {any} */ b) => b.score - a.score)
    .slice(0, candidatePoolSize);
  const ranked = selectDiverseRankedChunks(rankedCandidates.filter(isContextSourceEnabled), topK, userText);
  const excludedRanked = rankedCandidates
    .filter((/** @type {any} */ contextItem) => !isContextSourceEnabled(contextItem) || !contextItem.labelPolicy.include)
    .map((/** @type {any} */ contextItem) => ({
      ...contextItem,
      excludedReason: isContextSourceEnabled(contextItem)
        ? (contextItem.labelPolicy?.reason || "excluded")
        : "disabled by user",
    }));

  /** @type {any[]} */
  const sections = [];
  /** @type {any[]} */
  const rawSections = [];
  /** @type {any[]} */
  const contextPanelItems = [];
  /** @type {any[]} */
  const selectedGistEntries = [];
  let usedChars = 0;

  excludedCurated.forEach((/** @type {any} */ contextItem) => contextPanelItems.push({ ...contextItem, type: "curated", included: false, excluded: true, budgetChars: 0 }));
  excludedRanked.forEach((/** @type {any} */ contextItem) => contextPanelItems.push({ ...contextItem, type: "ranked", included: false, excluded: true, budgetChars: 0 }));

  if (curated.length) {
    const curatedResult = takeWithinBudgetDetailed(
      curated,
      Math.floor(contextBudget * 0.4),
      (/** @type {any} */ contextItem, /** @type {any} */ index) => {
        const citationId = sourceCitationForContextItem(contextItem, index) || `[M${index + 1}]`;
        return `${citationId} ${contextSourceLabel(contextItem)}\n${clipContextContent(contextItem.content, itemLimit)}`;
      }
    );
    usedChars += curatedResult.used;
    curatedResult.selected.forEach((/** @type {any} */ entry, /** @type {any} */ index) => {
      const citationId = sourceCitationForContextItem(entry.item, index) || `[M${index + 1}]`;
      selectedGistEntries.push({
        item: entry.item,
        type: "curated",
        text: entry.text,
        rawText: entry.item.content || entry.text,
        citationId,
        score: entry.item.score || 0,
      });
      contextPanelItems.push({
        ...entry.item,
        type: "curated",
        citationId,
        included: true,
        budgetChars: entry.chars,
        excluded: false,
      });
    });
    curatedResult.dropped.forEach((/** @type {any} */ entry) => contextPanelItems.push({ ...entry.item, type: "curated", included: false, budgetChars: entry.chars, excluded: false }));
    if (curatedResult.selected.length) {
      rawSections.push(
        [
          "Curated context selected or saved by the user:",
          ...curatedResult.selected.map((/** @type {any} */ entry) => entry.text),
        ].join("\n\n")
      );
    }
  }

  if (ranked.length) {
    const rankedResult = takeWithinBudgetDetailed(
      ranked,
      Math.floor(contextBudget * 0.6),
      (/** @type {any} */ chunk, /** @type {any} */ index) => {
        const citationId = sourceCitationForContextItem(chunk, index) || `[R${index + 1}]`;
        return `${citationId} ${contextSourceLabel(chunk)}\n${clipContextContent(chunk.content, itemLimit)}`;
      }
    );
    usedChars += rankedResult.used;
    rankedResult.selected.forEach((/** @type {any} */ entry, /** @type {any} */ index) => {
      const citationId = sourceCitationForContextItem(entry.item, index) || `[R${index + 1}]`;
      selectedGistEntries.push({
        item: entry.item,
        type: "ranked",
        text: entry.text,
        rawText: entry.item.content || entry.text,
        citationId,
        score: entry.item.score || entry.item.lastQueryScore || 0,
      });
      contextPanelItems.push({
        ...entry.item,
        type: "ranked",
        citationId,
        included: true,
        budgetChars: entry.chars,
        excluded: false,
      });
    });
    rankedResult.dropped.forEach((/** @type {any} */ entry) => contextPanelItems.push({ ...entry.item, type: "ranked", included: false, budgetChars: entry.chars, excluded: false }));
    if (rankedResult.selected.length) {
      rawSections.push(
        [
          "Selected reference excerpts. Use only what these excerpts support; if they are insufficient, say so:",
          ...rankedResult.selected.map((/** @type {any} */ entry) => entry.text),
        ].join("\n\n")
      );
    }
  }

  const rawContextText = rawSections.join("\n\n");
  const gistPacket = typeof buildContextGistPacket === "function" && selectedGistEntries.length
    ? buildContextGistPacket(userText, selectedGistEntries, {
        taskKind: options.taskKind || "",
        rawContextText,
      })
    : null;
  if (gistPacket?.text) {
    sections.push(gistPacket.text);
    if (gistPacket.rolesByCitation) {
      contextPanelItems.forEach((/** @type {any} */ contextItem) => {
        if (contextItem.included === false || contextItem.excluded || !contextItem.citationId) return;
        const role = gistPacket.rolesByCitation[contextItem.citationId];
        if (role) contextItem.gistRole = role;
      });
    }
  } else if (rawContextText) {
    sections.push(rawContextText);
  }

  lastContextBudget = {
    ...budgetInfo,
    budgetChars: contextBudget,
    usedChars: gistPacket?.text ? gistPacket.text.length : usedChars,
    rawChars: usedChars,
    ...(gistPacket?.stats ? { gist: gistPacket.stats } : {}),
    ...(gistPacket?.fallbackReason ? { gistFallbackReason: gistPacket.fallbackReason } : {}),
  };
  lastRetrievedContextItems = contextPanelItems;
  scheduleRenderTasks("contextPanel");

  const manifestSources = contextPanelItems
    .filter((/** @type {any} */ item) => item.included === true && !item.excluded)
    .map((/** @type {any} */ item) => {
      const policy = finderLabelContextPolicy(item);
      return {
        id: item.id || item.sourceKey || "",
        label: typeof contextSourceLabel === "function" ? contextSourceLabel(item) : "",
        tag: policy.tag || item.gistRole || "",
        contentHash: contextContentHash(item.content || item.text || ""),
      };
    });
  const manifestExcluded = contextPanelItems
    .filter((/** @type {any} */ item) => item.included === false || item.excluded)
    .map((/** @type {any} */ item) => ({
      id: item.id || item.sourceKey || "",
      reason: item.excludedReason || (item.excluded ? "disabled by user" : "budget or ranking"),
    }));
  const contextManifest = {
    invocationId: invocation?.id || "",
    projectId: invocation?.projectId || String(activeProjectId || ""),
    schemaVersion: 1,
    capturedAt: new Date().toISOString(),
    taskKind: String(options.taskKind || "chat"),
    documentId: typeof activeTextFileId !== "undefined" ? String(activeTextFileId || "") : "",
    sources: manifestSources,
    authorJudgments: manifestSources.filter((/** @type {any} */ source) => source.tag === "author-judgment"),
    counterMaterials: manifestSources.filter((/** @type {any} */ source) => source.tag === "counter-material"),
    excluded: manifestExcluded,
    rules: finderLabelContextRulesSnapshot(),
    contentHashes: manifestSources.map((/** @type {any} */ source) => source.contentHash),
    // Retrieval happens before the task's model role is resolved, so the
    // manifest must not claim to know the actual model here. The task/run
    // layer fills requestedRole + actualModel + fallbackReason after the
    // model is chosen (see recordContextLoadout in chat-messages.js).
    requestedRole: "",
    model: null,
    tokenBudget: {
      contextTokens: Number(budgetInfo.contextTokens || 0),
      budgetChars: Number(contextBudget || 0),
      usedChars: Number(lastContextBudget?.usedChars || 0),
    },
  };

  window.lastContextManifest = contextManifest;
  if (invocation) {
    invocation.contextManifest = clioTaskSnapshot(contextManifest);
    invocation.contextBudget = clioTaskSnapshot(lastContextBudget);
  }
  options.onContextManifest?.(contextManifest);
  return sections.join("\n\n");
}

/**
 * @param {any} [userText]
 * @param {any} [options]
 * @returns {Promise<any>}
 */
async function buildBudgetedProjectContext(userText, options = {}) {
  const projectId = String(activeProjectId || "");
  await rankChunksForQuery(userText, options.signal);
  assertClioTaskInvocationActive(options.invocation || { projectId }, options.signal, true);
  const budgetInfo = getRagContextBudget(userText, [], {
    capChars: options.budget || maxPipelineContextChars,
  });
  return retrieveContext(userText, {
    budget: Math.min(options.budget || maxPipelineContextChars, budgetInfo.budgetChars),
    budgetInfo,
    taskKind: options.taskKind || "project-context",
    invocation: options.invocation,
    onContextManifest: options.onContextManifest,
    topK: options.topK || maxPipelineReferenceChunks,
    maxReferenceChunks: options.maxReferenceChunks || maxPipelineReferenceChunks,
    maxCuratedContextItems: options.maxCuratedContextItems || 6,
    itemLimit: options.itemLimit || maxContextItemChars,
  });
}

/**
 * @param {any} [userText]
 * @param {any} [signal]
 * @returns {Promise<any>}
 */
async function rankChunksForQuery(userText, signal) {
  if (!isProjectMounted || !activeProjectId) return;
  const projectChunks = ragChunks.filter((/** @type {any} */ chunk) => chunk.projectId === activeProjectId && Array.isArray(chunk.embedding));
  if (!projectChunks.length) return;
  const endPerf = window.AISystem6Perf?.start("rag_rank", { chunks: projectChunks.length });
  const cacheKey = `${normalizeSearchText(userText)}::${ragRankContextVersion(projectChunks)}`;
  const cached = ragRankCache.get(cacheKey);
  if (cached) {
    projectChunks.forEach((/** @type {any} */ chunk) => {
      chunk.lastQueryScore = cached.get(chunk.id || `${chunk.source}:${chunk.chunkIndex}`) || 0;
    });
    endPerf?.({ cached: true });
    return;
  }

  try {
    const [queryEmbedding] = await embedTexts([userText], signal, { asQuery: true });
    const scores = new Map();
    projectChunks.forEach((/** @type {any} */ chunk) => {
      const score = cosineSimilarity(queryEmbedding, chunk.embedding);
      chunk.lastQueryScore = score;
      scores.set(chunk.id || `${chunk.source}:${chunk.chunkIndex}`, score);
    });
    rememberRagRankCache(cacheKey, scores);
    endPerf?.({ cached: false });
  } catch (error) {
    console.warn("Embedding ranking failed; falling back to keyword search.", error);
    projectChunks.forEach((/** @type {any} */ chunk) => {
      chunk.lastQueryScore = 0;
    });
    endPerf?.({ error: true });
  }
}
