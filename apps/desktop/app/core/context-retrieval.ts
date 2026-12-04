// @ts-check
// The mounted project as retrieval reads it, in one place.
import { activeProjectId, activeTextFileId, assignLastContextBudget, assignLastRetrievedContextItems, assignSelectedDraftIndex, attachedClipIds, chatFiles, cloudConfig, cloudCredentialReady, cloudCredentialTransportFields, contextCharsPerToken, contextLengthInput, draftBodyInput, embeddingModelInput, excludedContextKeys, isProjectMounted, isSubscriptionCloudProvider, lastContextBudget, lastRetrievedContextItems, localLmStudioConnectionEnabled, maxContextChars, maxContextItemChars, maxCuratedContextItems, maxPipelineContextChars, maxPipelineReferenceChunks, maxReferenceChunks, mountedTextDisk, outlineContentEl, projectReferences, questionSheetBodyInput, ragBudgetShare, ragChunks, reservedOutputTokens, reservedSafetyTokens, selectedDraftIndex } from "../../app.ts";
import { assertClioTaskInvocationActive, clioTaskSnapshot, invalidateSessionContextAfterTrash, normalizeMountedChunkText, type ClioTaskInvocation } from "./chat-messages.ts";
import { contextMaxRecordForModel, contextMinLength } from "./local-model-connection.ts";
import { serviceErrorDetail } from "./strings.ts";
import { exposeDeskGlobals } from "./desk-globals.ts";
import type { ContextGistEntry, ContextGistOptions, ContextGistPacket } from "./context-gist.ts";
import type { DocumentFile } from "../features/documents-chat.ts";
import type { ProjectReference } from "../features/project-disk.ts";
import { ensureLazySystemModule, ensureNativeBinariesModule, tr } from "./config.ts";
import { scrapDocumentText } from "../features/scrapbook.ts";
import { getActiveProject, getMountedTextDiskChunks, getProjectFiles, getProjectReferenceText, getProjectScraps, isInActiveProject } from "../features/project-disk.ts";
import { scheduleRenderTasks, setStatus } from "./persistence-status.ts";

/** One passage chunkText cuts (app/shared/retrieval-runtime.js chunkText). */
type RetrievalTextChunk<S = unknown> = { source: S; content: string; chunkIndex: number; start: number; end: number; chunkHash: string; chunkingVersion: string };
/** One embedding vector, from any backend. */
type EmbeddingVector = number[];
/** The OpenAI-shaped body an embeddings endpoint answers. */
type EmbeddingsResponse = { data: { embedding: EmbeddingVector }[] };
/** The HTTP answer readVectors reads: a fetch Response, or the boot VM's stand-in without text(). */
type EmbeddingsHttpResponse = { ok: boolean; status: number; text?: () => Promise<string>; json: () => Promise<EmbeddingsResponse> };
/** The capabilities event's detail (app/shared/embedding-route.ts setHostedRoute). */
type CapabilitiesEventDetail = { features?: { cloud_embeddings?: boolean; cloud_embeddings_model?: string; cloud_embeddings_dimensions?: number } };
/** A ragChunks entry: a File Floppy passage or a Project Reference passage (app.js indexing). */
type RagChunk = {
  id?: string;
  projectId?: string | null;
  source?: string;
  content?: string;
  referenceId?: string;
  referenceName?: string;
  fromProjectReference?: boolean;
  chunkIndex?: number;
  referenceChunkIndex?: number;
  embedding?: EmbeddingVector | null;
  lastQueryScore?: number;
};
/** The Finder Label rule for one label. */
type FinderLabelRule = { tag: string; reason: string };
/** What the Finder Label policy decides for one context item. */
type FinderLabelPolicy = { include: boolean; tag: string; reason: string };
/**
 * A context item as the label, key and policy helpers read it. Callers hold
 * looser records (ContextGistItem, chat history items), so the text fields a
 * label is built from stay unknown.
 */
type ContextItemLike = {
  id?: string;
  kind?: string;
  type?: string;
  source?: unknown;
  title?: unknown;
  name?: unknown;
  referenceName?: unknown;
  referenceId?: unknown;
  sourceKey?: unknown;
  sourceId?: unknown;
  fileId?: unknown;
  chatFileId?: unknown;
  projectFileId?: unknown;
  finderLabel?: unknown;
  fromProjectReference?: unknown;
  chunkIndex?: unknown;
  referenceChunkIndex?: unknown;
  citationId?: string;
  projectId?: unknown;
  tags?: readonly string[];
  sourceType?: string;
  url?: string;
  site?: string;
};
/** A retrieval item as retrieveContext builds it: a curated scrap or file, or a ranked chunk. */
type ContextItem = Omit<RagChunk, "projectId"> & {
  projectId?: unknown;
  kind?: string;
  type?: string;
  title?: string;
  name?: string;
  sourceKey?: string;
  sourceId?: string;
  sourceType?: string;
  site?: string;
  url?: string;
  tags?: readonly string[];
  citationId?: string;
  finderLabel?: string;
  text?: string;
  score?: number;
  excluded?: boolean | string;
  excludedReason?: string | boolean;
  included?: boolean;
  gistRole?: string;
  labelPolicy?: FinderLabelPolicy;
  budgetChars?: number;
};
/** Where a scrap came from (features/scrapbook.js, reader clips, video transcripts). */
type ScrapSource = {
  type?: string;
  url?: string;
  site?: string;
  title?: unknown;
  origin?: unknown;
  sourceTitle?: unknown;
  readerKind?: string;
  fileName?: string;
  fileId?: string;
  sourceKind?: string;
  sourceId?: string;
  timeStart?: string;
  timeEnd?: string;
  timeRange?: { start?: string; end?: string };
  originalBlockIds?: unknown[];
  originalSrtBlockIds?: unknown[];
};
/** A Scrapbook record as retrieval reads it. */
type ScrapRecord = {
  id?: string;
  title?: string;
  body?: string;
  selectedText?: string;
  projectId?: string | null;
  tags?: readonly string[];
  source?: ScrapSource;
  sourceKind?: string;
  sourceTitle?: unknown;
  timeStart?: string;
  timeEnd?: string;
  sourceId?: string;
  originalBlockIds?: unknown[];
};
/** sourceContractForScrap also reads a scrap rebuilt from a context item, whose title is loose. */
type ScrapLike = Omit<ScrapRecord, "title" | "source"> & { title?: unknown; source?: ScrapSource | null };
/** The scrap kinds a source contract tells apart. */
type ScrapSourceKind = "readerClip" | "documentClip" | "searchResult" | "scrap";
/** A Project Reference record as retrieval reads it (app.js projectReferences). */
type ProjectReferenceRecord = ProjectReference;
/** A Scrapbook record as getProjectScraps declares it. */
type ProjectScrapRecord = ReturnType<typeof getProjectScraps>[number];
/** A project file (getProjectFiles). */
type ProjectFileRecord = ReturnType<typeof getProjectFiles>[number] & { source?: unknown };
/** A mounted File Floppy chunk: a ragChunks entry (getMountedTextDiskChunks). */
type MountedChunkRecord = ReturnType<typeof getMountedTextDiskChunks>[number] & RagChunk;
/** Fields every Project Source Registry entry carries. */
type SourceRegistryBase = { key: string; title: string; subtitle: unknown; url?: unknown; sourceId?: unknown; citationPrefix?: string };
/** One Project Source Registry entry, by the kind of object it numbers. */
export type SourceRegistryItem =
  | (SourceRegistryBase & { kind: ScrapSourceKind; item: ProjectScrapRecord })
  | (SourceRegistryBase & { kind: "file"; item: ProjectFileRecord })
  | (SourceRegistryBase & { kind: "reference"; item: ProjectReferenceRecord })
  | (SourceRegistryBase & { kind: "textDisk"; item: MountedChunkRecord });
/** A registry entry that numbers a scrap. */
type ScrapRegistryItem = Extract<SourceRegistryItem, { kind: ScrapSourceKind }>;
/** A project's persisted source numbering (normalised by ensureProjectSourceRegistry). */
type ProjectSourceRegistry = { allocations: Record<string, unknown>; nextN: number; [key: string]: unknown };
/** A project as the source registry reads it. */
type SourceRegistryHost = { sourceRegistry?: { allocations?: Record<string, unknown>; [key: string]: unknown } };
/** The fields every source contract carries. */
type SourceContractSummary = { kind: string; label: string; title: unknown; origin: unknown; target: string; citation?: unknown };
/** One place a draft, outline or Question Sheet cites a source. */
type CitationHit = { surface: string; surfaceLabel: string; sectionTitle: string; index: number; sourceId: unknown };
/** One bibliography line. */
type BibliographyEntry = { sourceId: string; title: string; url: unknown; kind: string; missing: boolean };
/** A trashed object as purgeContextForTrashedItems reads it. */
type TrashedContextRecord = {
  id?: unknown;
  type?: unknown;
  originalType?: unknown;
  kind?: unknown;
  name?: unknown;
  files?: readonly { id?: unknown; name?: unknown; type?: unknown }[];
  item?: TrashedContextRecord;
  originalData?: TrashedContextRecord;
};
/** What an Office document's linked text copy does when the document moves (core/native-binaries.js). */
type OfficeFollowStep = "dropTextCopies" | "restoreTextCopies";
/** An object followOfficeDocuments checks for Office documents. */
type OfficeFollowItem = { type?: unknown; files?: readonly ({ type?: unknown } | null | undefined)[]; [field: string]: unknown };
/** One formatted item and its size, kept or dropped against a budget. */
type BudgetEntry<T> = { item: T; text: string; chars: number };
/** The Clio task invocation retrieval records its manifest on (core/chat-messages.js). */
type ContextInvocation = ClioTaskInvocation | null;
/** A chat message as the budget counts it. */
type BudgetMessage = { content?: unknown };
/** The context budget getRagContextBudget works out. */
type RagContextBudget = ReturnType<typeof getRagContextBudget>;
/** The sources a request was given, recorded with the run. */
type ContextManifest = {
  invocationId: string;
  projectId: string;
  schemaVersion: number;
  capturedAt: string;
  taskKind: string;
  documentId: string;
  sources: ContextManifestSource[];
  authorJudgments: ContextManifestSource[];
  counterMaterials: ContextManifestSource[];
  excluded: { id: string; reason: string | boolean }[];
  rules: string[];
  contentHashes: string[];
  requestedRole: string;
  model: null;
  tokenBudget: { contextTokens: number; budgetChars: number; usedChars: number };
};
/** One source a manifest lists. */
type ContextManifestSource = { id: string; label: unknown; tag: string; contentHash: string };
/** A curated or ranked item with its retrieval score. */
type ScoredContextItem = ContextItem & { score: number };
/** A ragChunks entry ranked for one query. */
type RankedChunk = RagChunk & { kind: string; score: number; labelPolicy: FinderLabelPolicy };
/** A ragChunks entry that carries its embedding. */
type EmbeddedRagChunk = RagChunk & { embedding: EmbeddingVector };
/** Options retrieveContext reads. */
type RetrieveContextOptions = {
  invocation?: ContextInvocation;
  signal?: AbortSignal | null;
  includeCurated?: boolean;
  includeProjectReferences?: boolean;
  includeTextDisk?: boolean;
  budgetInfo?: RagContextBudget;
  topK?: number;
  budget?: number;
  itemLimit?: number;
  maxCuratedContextItems?: number;
  maxReferenceChunks?: number;
  taskKind?: string;
  onContextManifest?: (manifest: ContextManifest) => void;
};
/** Options buildBudgetedProjectContext reads. */
type BudgetedProjectContextOptions = Omit<RetrieveContextOptions, "budgetInfo" | "includeCurated" | "includeProjectReferences" | "includeTextDisk">;
/** The context-gist builder another module installs on globalThis (core/context-gist.js). */
type ContextGistGlobal = typeof globalThis & { buildContextGistPacket?: (userText: string, entries?: ContextGistEntry[], options?: ContextGistOptions) => ContextGistPacket | null };

export function ctxProject() {
  return typeof getActiveProject === "function" ? getActiveProject() : null;
}


export const ragRankCache = new Map<string, Map<string, number>>();
export const ragRankCacheLimit = 24;
export let hasShownDeepseekEmbeddingNotice = false;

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
export function hostedEmbeddingsAvailable() {
  // The service provider being registered is not the same claim as a model the
  // deployment can serve: desktop and VPS registrations answer that provider
  // from LM Studio, and those vectors are not the edge model's. Only a
  // deployment that named its model has a hosted route.
  return Boolean(window.AISystem6EmbeddingRoute?.hostedRoute?.());
}

export function currentHostedEmbeddingRoute() {
  return hostedEmbeddingsAvailable()
    ? window.AISystem6EmbeddingRoute?.hostedRoute?.() || { provider: "workers-ai", model: "", dimensions: 0 }
    : null;
}

// The identity of the vectors this session produces. app/shared/embedding-route.js
// owns the rule; this only feeds it the local half.
export function embeddingRouteKey() {
  return window.AISystem6EmbeddingRoute?.key?.({
    localModel: String(embeddingModelInput?.value?.trim() || ""),
    localConnected: !!localLmStudioConnectionEnabled,
  }) || "unknown";
}

// The retrieval module is also loaded in bare vm contexts by its contracts, so
// the listener is installed only where there is something to listen on.
if (typeof window.addEventListener === "function") {
  window.addEventListener("ai-system6:capabilities", (event: Event) => {
    window.AISystem6EmbeddingRoute?.setHostedRoute?.((event as CustomEvent<CapabilitiesEventDetail> | undefined)?.detail?.features || {});
  });
}

export function ragRankContextVersion(chunks: readonly RagChunk[] = []): string {
  const isCloud = typeof cloudConfig !== "undefined" && cloudConfig?.active && cloudConfig?.provider !== "deepseek";
  return window.AISystem6RetrievalRuntime.buildRetrievalCacheVersion({
    projectId: activeProjectId,
    chunks,
    embeddingProvider: currentHostedEmbeddingRoute() ? "workers-ai" : isCloud ? cloudConfig!.provider : "local",
    embeddingModel: currentHostedEmbeddingRoute()
      ? String((currentHostedEmbeddingRoute() as { model?: unknown } | null)?.model || "")
      : isCloud
        ? String(cloudConfig?.model || "")
        : String(embeddingModelInput?.value || ""),
    embeddingDimensions: chunks.find((chunk: RagChunk) => Array.isArray(chunk.embedding))?.embedding?.length || 0,
  });
}

export function rememberRagRankCache(key: string, scores: Map<string, number>): void {
  ragRankCache.set(key, scores);
  if (ragRankCache.size > ragRankCacheLimit) {
    const oldestKey = ragRankCache.keys().next().value;
    if (oldestKey !== undefined) ragRankCache.delete(oldestKey);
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

export const contextBlockedLiftKeys = new Set<string>();

export function liftBlockedContextKey(key: unknown): void {
  contextBlockedLiftKeys.add(String(key || ""));
}

export function isBlockedContextKeyLifted(key: unknown): boolean {
  return contextBlockedLiftKeys.has(String(key || ""));
}

export function finderLabelForContextItem(item: ContextItemLike | null | undefined): string {
  if (!item) return "";
  if (item.finderLabel) return String(item.finderLabel);
  const candidateIds = [item.id, item.sourceKey, item.sourceId, item.fileId, item.chatFileId, item.referenceId, item.projectFileId];
  for (const id of candidateIds) {
    if (!id) continue;
    const file: (DocumentFile & { finderLabel?: unknown }) | undefined = chatFiles.find((candidate: DocumentFile) => candidate.id === id && isInActiveProject(candidate));
    if (file?.finderLabel) return String(file.finderLabel);
  }
  return "";
}

export function finderLabelContextPolicy(item: ContextItemLike | null | undefined): FinderLabelPolicy {
  const label = finderLabelForContextItem(item);
  const key = String(item?.id || item?.sourceKey || "");
  if (label === "blocked") {
    if (isBlockedContextKeyLifted(key)) {
      return { include: true, tag: "blocked-lifted", reason: "blocked label temporarily lifted by the user for this session" };
    }
    return { include: false, tag: "blocked", reason: "excluded by Finder Label (Blocked)" };
  }
  const policyByLabel: Record<string, FinderLabelRule> = {
    verify: { tag: "unverified-material", reason: "" },
    counter: { tag: "counter-material", reason: "" },
    judgment: { tag: "author-judgment", reason: "" },
    cite: { tag: "quotable-source", reason: "" },
    final: { tag: "final-version", reason: "" },
  };
  const policy = policyByLabel[label];
  if (!policy) return { include: true, tag: "", reason: "" };
  return { include: true, tag: policy.tag, reason: policy.reason };
}

export function contextContentHash(text: unknown = ""): string {
  // FNV-1a, browser-safe; stable per string, not cryptographic.
  let hash = 0x811c9dc5;
  const value = String(text || "");
  for (let index = 0; index < value.length; index += 1) {
    hash ^= value.charCodeAt(index);
    hash = Math.imul(hash, 0x01000193);
  }
  return (hash >>> 0).toString(16);
}

export function finderLabelContextRulesSnapshot() {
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


export function chunkText<S = unknown>(text: string, source: S): RetrievalTextChunk<S>[] {
  // The runtime's declaration answers unknown[]; its chunks are RetrievalTextChunk.
  return window.AISystem6RetrievalRuntime.chunkText(text, source, {
    normalize: normalizeMountedChunkText,
  }) as RetrievalTextChunk<S>[];
}

export async function embedTexts(texts: readonly unknown[], signal: AbortSignal | null | undefined, options: { asQuery?: boolean } = {}): Promise<EmbeddingVector[]> {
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

  const readVectors = async (response: EmbeddingsHttpResponse, source: string): Promise<EmbeddingVector[]> => {
    if (!response.ok) {
      const detail = typeof response.text === "function"
        ? serviceErrorDetail(response.status, await response.text())
        : "";
      throw new Error(`${source} embedding failed: ${response.status} ${detail}`.trim());
    }
    const data = await response.json();
    return data.data.map((item: { embedding: EmbeddingVector }) => item.embedding);
  };

  /** Load the lazy in-browser backend once, then embed (e5 query/passage sides). */
  const embedWithBrowser = async (): Promise<EmbeddingVector[]> => {
    if (!window.AISystem6EmbedInBrowser) {
      if (typeof ensureLazySystemModule === "function") {
        await ensureLazySystemModule("app/core/embed-in-browser.js", "AISystem6EmbedInBrowserLoaded");
      }
    }
    if (!window.AISystem6EmbedInBrowser || typeof window.AISystem6EmbedInBrowser.embed !== "function") {
      throw new Error(tr("embedding_model_missing"));
    }
    if (asQuery) {
      const out: EmbeddingVector[] = [];
      // embedQuery's declaration answers unknown[]; it is a number vector.
      // A query embedding is asked for one user string (rankChunksForQuery).
      for (const text of texts) out.push(await window.AISystem6EmbedInBrowser.embedQuery(text as string) as EmbeddingVector);
      return out;
    }
    return window.AISystem6EmbedInBrowser.embed(texts);
  };

  const attempts: Array<() => Promise<EmbeddingVector[]>> = [];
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
            _cloud_base_url: cloudConfig!.baseUrl,
          }),
        },
      });
      return readVectors(response, "cloud");
    });
  }
  if (localModel && localConnected) {
    attempts.push(async () => {
      // embed's declaration answers unknown; local-lmstudio-client.js answers a fetch Response.
      const response = await window.AISystem6LocalLMStudio.embed({ model: localModel, input: texts }, { signal }) as EmbeddingsHttpResponse;
      return readVectors(response, "local");
    });
  }
  attempts.push(embedWithBrowser);

  let lastError: unknown = null;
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
export function preloadBrowserEmbeddingFallback() {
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

export function cosineSimilarity(a: EmbeddingVector, b: EmbeddingVector): number {
  return window.AISystem6RetrievalRuntime.cosineSimilarity(a, b);
}

export function normalizeSearchText(value: unknown): string {
  return window.AISystem6RetrievalRuntime.normalizeSearchText(value);
}

export function getQueryWords(userText: string): Set<string> {
  return window.AISystem6RetrievalRuntime.getQueryWords(userText);
}

export function keywordScore(text: string, queryWords: Set<string>): number {
  return window.AISystem6RetrievalRuntime.keywordScore(text, queryWords);
}

export function chunkSourceName(chunk: RagChunk | null | undefined): string {
  return String(chunk?.referenceName || chunk?.source || "").trim();
}

export function chunkRagSearchText(chunk: RagChunk | null | undefined): string {
  return [
    chunkSourceName(chunk) ? `Source: ${chunkSourceName(chunk)}` : "",
    chunk?.fromProjectReference ? "Kind: Project Reference" : "Kind: File Floppy",
    Number.isFinite(Number(chunk?.chunkIndex || chunk?.referenceChunkIndex))
      ? `Chunk: ${chunk?.referenceChunkIndex || chunk?.chunkIndex}`
      : "",
    chunk?.content || "",
  ].filter(Boolean).join("\n");
}

export function chunkRagEmbeddingText(chunk: RagChunk | null | undefined): string {
  const source = chunkSourceName(chunk);
  return [
    source ? `Source file: ${source}` : "",
    chunk?.fromProjectReference ? "Source type: Project Reference" : "Source type: File Floppy",
    chunk?.content || "",
  ].filter(Boolean).join("\n");
}

export function isComparativeRagQuery(userText: unknown): boolean {
  return /(比较|对比|差异|区别|不同|相同|哪个|哪份|compare|versus|\bvs\.?\b|difference|different|similar)/i.test(String(userText || ""));
}

export function selectDiverseRankedChunks<T extends RagChunk>(candidates: readonly T[], limit: number, userText: unknown): T[] {
  if (candidates.length <= limit) return candidates.slice(0, limit);
  const sourceCount = new Set(candidates.map((chunk: T) => chunkSourceName(chunk) || chunk.source || "unknown")).size;
  if (sourceCount <= 1) return candidates.slice(0, limit);

  const maxPerSource = isComparativeRagQuery(userText)
    ? Math.max(1, Math.ceil(limit / 2))
    : Math.max(2, Math.ceil(limit * 0.75));
  const selected: T[] = [];
  const sourceCounts = new Map<string, number>();
  const used = new Set<number>();

  candidates.forEach((chunk: T, index: number) => {
    if (selected.length >= limit) return;
    const key = chunkSourceName(chunk) || chunk.source || "unknown";
    const count = sourceCounts.get(key) || 0;
    if (count >= maxPerSource) return;
    selected.push(chunk);
    used.add(index);
    sourceCounts.set(key, count + 1);
  });

  candidates.forEach((chunk: T, index: number) => {
    if (selected.length >= limit || used.has(index)) return;
    selected.push(chunk);
  });

  return selected;
}

export function normalizeContextExcerpt(content: unknown): string {
  return String(content || "")
    .replace(/\r\n?/g, "\n")
    .replace(/[ \t]+\n/g, "\n")
    .replace(/\n[ \t]+/g, "\n")
    .replace(/[ ]{2,}/g, " ")
    .replace(/\n{4,}/g, "\n\n\n")
    .trim();
}

export function excerptCutPoint(text: string, limit: number): number {
  if (text.length <= limit) return text.length;
  const floor = Math.floor(limit * 0.65);
  const slice = text.slice(0, limit);
  const breakpoints = ["\n\n", "\n", "。", "！", "？", "；", "; ", ". "]
    .map((marker: string) => {
      const index = slice.lastIndexOf(marker);
      return index >= floor ? index + marker.length : -1;
    })
    .filter((index: number) => index > 0);
  return breakpoints.length ? Math.max(...breakpoints) : limit;
}

export function clipContextContent(content: unknown, limit: number = maxContextItemChars): string {
  const normalized = normalizeContextExcerpt(content);
  if (normalized.length <= limit) return normalized;
  return `${normalized.slice(0, excerptCutPoint(normalized, limit - 3)).trimEnd()}...`;
}

export function sourceKindRank(kind: string): number {
  return ({
    scrap: 10,
    readerClip: 11,
    documentClip: 12,
    searchResult: 13,
    file: 20,
    reference: 30,
    textDisk: 40,
  } as Record<string, number>)[kind] || 90;
}

export function compareSourceItems(a: SourceRegistryItem, b: SourceRegistryItem): number {
  const rank = sourceKindRank(a.kind) - sourceKindRank(b.kind);
  if (rank !== 0) return rank;
  return String(a.title || "").localeCompare(String(b.title || ""));
}

export function getScrapSourceKind(scrap: ScrapLike | null | undefined): ScrapSourceKind {
  const sourceType = scrap?.source?.type || "";
  const tags = scrap?.tags || [];
  if (sourceType === "reader-clip" || tags.includes("reader-clip")) return "readerClip";
  if (sourceType === "document-clip" || tags.includes("document-clip")) return "documentClip";
  if (sourceType === "search-result" || tags.includes("search-result")) return "searchResult";
  return "scrap";
}

export function sourceKindLabel(kind: string | undefined): string {
  return ({
    videoTranscriptClip: "Video Transcript Clip",
    readerClip: tr("source_reader_clip"),
    documentClip: tr("source_document_clip"),
    searchResult: tr("source_search_result"),
    scrap: tr("source_scrapbook_clip"),
    file: tr("source_document"),
    reference: tr("source_project_reference"),
    textDisk: tr("source_text_disk"),
  } as Record<string, string>)[String(kind)] || tr("source_unknown");
}

export function sourceContractForScrap(scrap: ScrapLike | null | undefined) {
  const kind = getScrapSourceKind(scrap);
  const source: ScrapSource = scrap?.source || {};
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

function isScrapRegistryItem(source: SourceRegistryItem): source is ScrapRegistryItem {
  return ["readerClip", "documentClip", "searchResult", "scrap"].includes(source.kind);
}

export function sourceContractForRegistryItem(source: SourceRegistryItem | null | undefined) {
  if (!source) return null;
  if (isScrapRegistryItem(source)) {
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

export function sourceContractForContextItem(contextItem: ContextItemLike | null | undefined): SourceContractSummary | null {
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

export function buildProjectSourceRegistry(): SourceRegistryItem[] {
  const items: SourceRegistryItem[] = [];
  if (!isProjectMounted || !activeProjectId) return items;

  getProjectScraps().forEach((scrap: ProjectScrapRecord) => {
    const kind = getScrapSourceKind(scrap);
    const contract = sourceContractForScrap(scrap);
    items.push({
      key: `scrap:${scrap.id}`,
      kind,
      title: scrap.title || tr("scrapbook"),
      subtitle: contract.origin,
      url: objectSourceUrl(scrap.source) || "",
      item: scrap,
    });
  });

  getProjectFiles()
    .filter((file: ProjectFileRecord) => file.type === "text")
    .forEach((file: ProjectFileRecord) => {
      items.push({
        key: `file:${file.id}`,
        kind: "file",
        title: file.name || tr("documents"),
        subtitle: tr("documents"),
        item: file,
      });
    });

  projectReferences
    .filter((reference: ProjectReferenceRecord) => reference.projectId === activeProjectId && reference.enabled !== false)
    .forEach((reference: ProjectReferenceRecord) => {
      items.push({
        key: `reference:${reference.id}`,
        kind: "reference",
        title: reference.name || tr("references"),
        subtitle: reference.source || tr("project_disk"),
        item: reference,
      });
    });

  getMountedTextDiskChunks()
    .forEach((chunk: MountedChunkRecord) => {
      items.push({
        key: `textdisk:${chunk.source}`,
        kind: "textDisk",
        title: chunk.source || tr("mounted_text_disk"),
        subtitle: tr("mounted_text_disk"),
        item: chunk,
      });
    });

  const seen = new Map<string, SourceRegistryItem>();
  items.sort(compareSourceItems).forEach((item: SourceRegistryItem) => {
    if (!seen.has(item.key)) seen.set(item.key, item);
  });

  const project = ctxProject();
  if (!project) {
    return Array.from(seen.values()).map((item: SourceRegistryItem, index: number): SourceRegistryItem => ({
      ...item,
      sourceId: `S${index + 1}`,
      citationPrefix: `[S${index + 1}]`,
    }));
  }

  const registry = ensureProjectSourceRegistry(project);
  let dirty = false;
  const result = Array.from(seen.values()).map((item: SourceRegistryItem): SourceRegistryItem => {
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

export function ensureProjectSourceRegistry(project: SourceRegistryHost | null | undefined): ProjectSourceRegistry {
  if (!project) return { allocations: {}, nextN: 1 };
  if (!project.sourceRegistry || typeof project.sourceRegistry !== "object") {
    project.sourceRegistry = { allocations: {}, nextN: 1 };
  }
  const registry = project.sourceRegistry;
  if (!registry.allocations || typeof registry.allocations !== "object") {
    registry.allocations = {};
  }
  const maxAllocated = Object.values(registry.allocations).reduce((max: number, id: unknown) => {
    const n = parseInt(String(id).replace(/^S/, ""), 10);
    return Number.isFinite(n) && n > max ? n : max;
  }, 0);
  if (typeof registry.nextN !== "number" || !Number.isFinite(registry.nextN) || registry.nextN <= maxAllocated) {
    registry.nextN = maxAllocated + 1;
  }
  // allocations is an object and nextN a finite number from here on.
  return registry as ProjectSourceRegistry;
}

export function getCitingDraftsForReference(referenceId: unknown): CitationHit[] {
  return getCitingDraftsForSource(referenceId ? `reference:${referenceId}` : "");
}

export function getCitingDraftsForSource(stableKey: string | undefined): CitationHit[] {
  if (!isProjectMounted || !activeProjectId || !stableKey) return [];
  const project = ctxProject();
  if (!project) return [];
  buildProjectSourceRegistry();
  const allocations = project.sourceRegistry?.allocations || {};
  const sourceId = allocations[stableKey];
  if (!sourceId) return [];

  const pattern = new RegExp(`\\[${sourceId}(?::\\d+)?\\]`);
  const hits: CitationHit[] = [];
  const scan = (surface: string, surfaceLabel: string, body: unknown, sectionTitle?: string, index?: number) => {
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
  (project.drafts || []).forEach((draft: { body?: unknown; title?: string; sectionTitle?: string }, index: number) => {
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

export const citationCycleIndex = new Map<string, number>();

export function selectCitationInInput(input: HTMLTextAreaElement | HTMLInputElement | null | undefined, sourceId: unknown): boolean {
  if (!input || typeof input.value !== "string") return false;
  const text = input.value;
  const regex = new RegExp(`\\[${sourceId}(?::\\d+)?\\]`);
  const match = text.match(regex);
  if (!match) return false;
  const start = match.index ?? 0;
  const end = start + match[0].length;
  input.focus();
  try { input.setSelectionRange(start, end); } catch (_) {}
  const linesBefore = text.slice(0, start).split("\n").length;
  const lineHeight = parseFloat(getComputedStyle(input).lineHeight) || 18;
  input.scrollTop = Math.max(0, (linesBefore - 5) * lineHeight);
  return true;
}

export async function jumpToCitation(hit: CitationHit | null | undefined): Promise<boolean> {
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
    if (typeof selectedDraftIndex !== "undefined" && hit.index >= 0) assignSelectedDraftIndex( hit.index);
    if (typeof window.AISystem6WritingFlow?.renderPipeline === "function") window.AISystem6WritingFlow?.renderPipeline?.();
    return selectCitationInInput(typeof draftBodyInput !== "undefined" ? draftBodyInput : null, hit.sourceId);
  }
  return false;
}

export async function cycleCitationJump(stableKey: string | undefined): Promise<boolean> {
  const hits = getCitingDraftsForSource(stableKey);
  if (!stableKey || !hits.length) {
    if (typeof setStatus === "function") setStatus(tr("citation_jump_none"));
    return false;
  }
  const last = citationCycleIndex.get(stableKey) ?? -1;
  const next = (last + 1) % hits.length;
  citationCycleIndex.set(stableKey, next);
  const hit = hits[next];
  if (!hit || !await jumpToCitation(hit)) {
    if (typeof setStatus === "function") setStatus(tr("citation_jump_failed"));
    return false;
  }
  const label = hit.sectionTitle || hit.surfaceLabel;
  if (typeof setStatus === "function") {
    setStatus(tr("citation_jump_status", label, next + 1, hits.length));
  }
  return true;
}

export function collectCitedSourceIds(markdown: unknown): Set<string> {
  const ids = new Set<string>();
  if (typeof markdown !== "string" || !markdown) return ids;
  const pattern = /\[(S\d+)(?::\d+)?\]/g;
  let match;
  while ((match = pattern.exec(markdown))) {
    const id = match[1];
    if (id !== undefined) ids.add(id);
  }
  return ids;
}

// A record's `source.url`, read as `record.source?.url` was: only an object
// source carries one.
function objectSourceUrl(source: unknown): unknown {
  return source && typeof source === "object" && "url" in source ? source.url : undefined;
}

// A record's `source.<key>`, read as `record.source?.<key>` was: only an
// object source carries one.
function objectSourceField(source: unknown, key: "url" | "type" | "site"): unknown {
  if (!source || typeof source !== "object") return undefined;
  if (key === "url") return "url" in source ? source.url : undefined;
  if (key === "type") return "type" in source ? source.type : undefined;
  return "site" in source ? source.site : undefined;
}

// A loose Scrapbook field as the curated list reads it: scraps store these as
// strings, so any other value reads as missing.
function stringField(value: unknown): string | undefined {
  return typeof value === "string" ? value : undefined;
}

export function buildSourceBibliography(markdown: unknown): BibliographyEntry[] {
  const ids = collectCitedSourceIds(markdown);
  if (!ids.size) return [];
  const project = ctxProject();
  if (!project) return [];
  const allocations = project.sourceRegistry?.allocations || {};
  const keyById = new Map<unknown, string>();
  Object.entries(allocations).forEach(([key, id]) => keyById.set(id, key));

  const registry = typeof buildProjectSourceRegistry === "function" ? buildProjectSourceRegistry() : [];
  const sourceById = new Map(registry.map((item: SourceRegistryItem) => [item.sourceId, item]));

  const sortById = (a: string, b: string) => {
    const an = parseInt(String(a).replace(/^S/, ""), 10) || 0;
    const bn = parseInt(String(b).replace(/^S/, ""), 10) || 0;
    return an - bn;
  };

  return [...ids].sort(sortById).map((sourceId: string): BibliographyEntry => {
    const item = sourceById.get(sourceId);
    if (item) {
      const url = item.url || objectSourceUrl(item.item?.source) || "";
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

export function formatBibliographyMarkdown(entries: readonly BibliographyEntry[]): string {
  if (!entries.length) return "";
  const lines = entries.map((entry: BibliographyEntry) => {
    if (entry.missing) return `- [${entry.sourceId}] ${tr("bibliography_missing_source")}`;
    const titlePart = entry.title || `[${entry.sourceId}]`;
    const urlPart = entry.url ? ` — ${entry.url}` : "";
    return `- [${entry.sourceId}] ${titlePart}${urlPart}`;
  });
  return `## ${tr("bibliography_heading")}\n\n${lines.join("\n")}\n`;
}

export function appendBibliographyToMarkdown(markdown: unknown) {
  const entries = buildSourceBibliography(markdown);
  if (!entries.length) return markdown;
  const bibliography = formatBibliographyMarkdown(entries);
  if (!bibliography) return markdown;
  const trimmed = String(markdown || "").replace(/\s+$/, "");
  return `${trimmed}\n\n${bibliography}`;
}

export function sourceTextForRegistryItem(source: SourceRegistryItem | null | undefined): string {
  if (!source?.item) return "";
  if (source.kind === "reference") return getProjectReferenceText(source.item);
  if (source.kind === "file") return source.item.body || "";
  if (source.kind === "textDisk") return (source.item.source ? mountedTextDisk.fileBodies[source.item.source] : undefined) || source.item.content || "";
  return source.item.body || source.item.selectedText || "";
}

export function getSourceRegistryItemForContextItem(contextItem: ContextItemLike | null | undefined): SourceRegistryItem | null {
  const key = getContextSourceKey(contextItem);
  return buildProjectSourceRegistry().find((source: SourceRegistryItem) => source.key === key) || null;
}

export function sourceLabelFromRegistryItem(source: SourceRegistryItem | null | undefined): string {
  if (!source) return "";
  const contract = sourceContractForRegistryItem(source);
  return `${source.citationPrefix} ${contract?.label} / ${contract?.title || tr("source")}`;
}

export function sourceCitationForContextItem(contextItem: ContextItemLike | null | undefined, passageIndex: number | null = null) {
  const source = getSourceRegistryItemForContextItem(contextItem);
  if (!source) return contextItem?.citationId || "";
  if (passageIndex === null || passageIndex === undefined) return source.citationPrefix;
  return `[${source.sourceId}:${passageIndex + 1}]`;
}

export function contextSourceLabel(contextItem: ContextItemLike | null | undefined): unknown {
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
    return `${contract?.label} / ${contract?.title || contextItem.source || "Untitled"}`;
  }
  if (contextItem.kind === "file") return `Documents / ${contextItem.name || contextItem.source || "Untitled"}`;
  if (contextItem.fromProjectReference || contextItem.kind === "reference") {
    return `Project Reference / ${contextItem.referenceName || contextItem.source || "Untitled"} / chunk ${contextItem.referenceChunkIndex || contextItem.chunkIndex || 1}`;
  }
  if (contextItem.kind === "chunk") return `File Floppy / ${contextItem.source || "Untitled"} / chunk ${contextItem.chunkIndex || 1}`;
  return contextItem.source || contextItem.title || "Context";
}

export function getContextSourceKey(contextItem: ContextItemLike | null | undefined): string {
  if (!contextItem) return "";
  if (contextItem.kind === "scrap") return `scrap:${contextItem.id}`;
  if (contextItem.kind === "file") return `file:${contextItem.id}`;
  if (contextItem.fromProjectReference || contextItem.kind === "reference") return `reference:${contextItem.referenceId || contextItem.source}`;
  if (contextItem.kind === "chunk") return `textdisk:${contextItem.source}`;
  return `${contextItem.kind || "context"}:${contextItem.id || contextItem.source || ""}`;
}

export function isContextSourceEnabled(contextItem: ContextItemLike | null | undefined): boolean {
  return !excludedContextKeys.has(getContextSourceKey(contextItem));
}

export function isContextSourceLive(contextItem: ContextItemLike | null | undefined): boolean {
  if (!contextItem || contextItem.projectId !== activeProjectId) return false;
  if (contextItem.kind === "scrap") return getProjectScraps().some((scrap: ProjectScrapRecord) => scrap.id === contextItem.id);
  if (contextItem.kind === "file") return getProjectFiles().some((file: ProjectFileRecord) => file.id === contextItem.id);
  if (contextItem.fromProjectReference || contextItem.kind === "reference") {
    const referenceId = contextItem.referenceId || contextItem.id;
    return projectReferences.some((reference: ProjectReferenceRecord) =>
      reference.projectId === activeProjectId
      && reference.enabled !== false
      && (reference.id === referenceId || reference.name === contextItem.source)
    );
  }
  if (contextItem.kind === "chunk") {
    return mountedTextDisk.projectId === activeProjectId
      && (mountedTextDisk.files as readonly unknown[]).includes(contextItem.source)
      && ragChunks.some((chunk: RagChunk) =>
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
export function followOfficeDocuments(item: OfficeFollowItem | null | undefined, step: OfficeFollowStep): void {
  if ([item, ...(item?.files || [])].some((file: { type?: unknown } | null | undefined) => file?.type === "office")) {
    ensureNativeBinariesModule().then(() => AISystem6NativeBinaries[step]?.(item)).catch(() => {});
  }
}

export function purgeContextForTrashedItems(items: Iterable<TrashedContextRecord | null | undefined> | null | undefined = []): void {
  const records = Array.from(items || []).filter((record): record is TrashedContextRecord => Boolean(record));
  if (!records.length) return;
  const fileNames = new Set<unknown>();
  const fileIds = new Set<unknown>();
  const scrapIds = new Set<unknown>();
  const referenceIds = new Set<unknown>();
  const mountedNames = new Set<unknown>();

  records.forEach((record: TrashedContextRecord) => {
    const type = record.type || record.originalType || record.kind;
    const item = record.item || record.originalData || record;
    // An Office document's linked text copy follows it to the Trash.
    followOfficeDocuments(item, "dropTextCopies");
    if (type === "file") {
      if (record.id || item.id) fileIds.add(record.id || item.id);
      if (item.name || record.name) fileNames.add(item.name || record.name);
    } else if (type === "folder") {
      (item.files || record.files || []).forEach((file: { id?: unknown; name?: unknown }) => {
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
    ...[...fileIds].map((id: unknown) => `file:${id}`),
    ...[...scrapIds].map((id: unknown) => `scrap:${id}`),
    ...[...referenceIds].map((id: unknown) => `reference:${id}`),
    ...[...mountedNames].map((name: unknown) => `textdisk:${name}`),
  ]);
  deadKeys.forEach((key: string) => excludedContextKeys.delete(key));
  scrapIds.forEach((id: unknown) => attachedClipIds.delete(id));

  for (let index = ragChunks.length - 1; index >= 0; index -= 1) {
    const chunk: RagChunk = ragChunks[index]!; // index counts down from length - 1
    const removeReference = chunk.fromProjectReference && (referenceIds.has(chunk.referenceId) || referenceIds.has(chunk.id));
    const removeMounted = !chunk.fromProjectReference && (fileNames.has(chunk.source) || mountedNames.has(chunk.source));
    if (removeReference || removeMounted) ragChunks.splice(index, 1);
  }

  assignLastRetrievedContextItems( lastRetrievedContextItems.filter(isContextSourceLive));
  if (typeof ragRankCache !== "undefined" && typeof ragRankCache.clear === "function") ragRankCache.clear();
  if (typeof invalidateSessionContextAfterTrash === "function") invalidateSessionContextAfterTrash();
  scheduleRenderTasks("contextPanel");
}

export function contextPriority(contextItem: ContextItemLike): number {
  if (contextItem.kind === "scrap") return contextItem.tags?.includes("reader-clip") ? 0.38 : 0.42;
  if (contextItem.kind === "file") return 0.3;
  if (contextItem.fromProjectReference || contextItem.kind === "reference") return 0.22;
  return 0;
}

export function estimateTokens(text: unknown = ""): number {
  return Math.ceil(String(text).length / contextCharsPerToken);
}

export function clampNumber(value: number, min: number, max: number): number {
  return Math.max(min, Math.min(value, max));
}

export var CLOUD_MODEL_CONTEXT_LENGTHS = { "auto": 1000000, "deepseek-flash": 1000000, "deepseek-v4-pro": 1000000, "deepseek-v4-flash": 1000000, "claude-opus-5-5": 1000000, "claude-sonnet-5-5": 1000000, "claude-haiku-5-5": 1000000, "claude-fable-5-2": 1000000, "claude-fable-5-1": 1000000 };

export function currentModelMaxContextTokens() {
  if (typeof cloudConfig !== "undefined" && cloudConfig && cloudConfig.active && cloudConfig.model) {
    const cloudContextLength = (CLOUD_MODEL_CONTEXT_LENGTHS as Record<string, number>)[cloudConfig.model];
    if (cloudContextLength) return cloudContextLength;
  }
  if (typeof contextMaxRecordForModel !== "function") return 0;
  return Number(contextMaxRecordForModel()?.max || 0);
}

export function getEffectiveContextTokens(options: { contextTokens?: number; maxContextTokens?: number } = {}): number {
  // The built-in model's window is its own (16K for Qwen3.5), not LM Studio's setting.
  const builtIn = window.AISystem6BuiltInLocal;
  if (builtIn?.active && (builtIn.contextSize || 0) > 0 && !options.contextTokens) return builtIn.contextSize || 0;
  const requested = Number(options.contextTokens || contextLengthInput.value || 8192);
  const modelMax = Number(options.maxContextTokens || currentModelMaxContextTokens() || 0);
  if (modelMax > 0) return clampNumber(requested, contextMinLength || 1024, modelMax);
  return Math.max(contextMinLength || 1024, requested);
}

export function getDynamicContextCap(contextTokens: number, modelMaxTokens: number = 0): number {
  const effectiveTokens = modelMaxTokens > 0 ? Math.min(contextTokens, modelMaxTokens) : contextTokens;
  if (effectiveTokens >= 262144) return 240000;
  if (effectiveTokens >= 131072) return 140000;
  if (effectiveTokens >= 65536) return 80000;
  if (effectiveTokens >= 32768) return 48000;
  if (effectiveTokens >= 16384) return 28000;
  return maxContextChars;
}

export function getRagContextBudget(userText: string, recentMessages: readonly BudgetMessage[] = [], options: { maxContextTokens?: number; contextTokens?: number; capChars?: number } = {}) {
  const modelMaxTokens = Number(options.maxContextTokens || currentModelMaxContextTokens() || 0);
  const contextTokens = getEffectiveContextTokens({ ...options, maxContextTokens: modelMaxTokens });
  const recentTokens = recentMessages.reduce((sum: number, message: BudgetMessage) => sum + estimateTokens(message.content), 0);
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
export function estimateSystemPromptTokens() {
  const parts: string[] = [];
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

export function getSystemRagTopK(budgetInfo: { contextTokens?: number } | null | undefined, options: { topK?: number; maxReferenceChunks?: number } = {}): number {
  if (typeof options.topK === "number" && Number.isFinite(options.topK)) return options.topK;
  const contextTokens = Number(budgetInfo?.contextTokens || getEffectiveContextTokens());
  const automaticTopK =
    contextTokens >= 262144 ? 12 :
      contextTokens >= 131072 ? 10 :
        contextTokens >= 65536 ? 8 :
          contextTokens >= 32768 ? 6 :
            contextTokens >= 16384 ? 5 : 4;
  return Math.min(automaticTopK, options.maxReferenceChunks || maxReferenceChunks);
}

export function takeWithinBudget<T>(items: Iterable<T>, budget: number, formatItem: (item: T, index: number) => string): string[] {
  const selected: string[] = [];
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

export function takeWithinBudgetDetailed<T>(items: Iterable<T>, budget: number, formatItem: (item: T, index: number) => string): { selected: BudgetEntry<T>[]; dropped: BudgetEntry<T>[]; used: number } {
  const selected: BudgetEntry<T>[] = [];
  const dropped: BudgetEntry<T>[] = [];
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

export function isImplicitProjectSourceFile(file: DeskRecord | null | undefined): boolean {
  return file?.type === "text" && !String(file.artifactKind || "").trim();
}

export function getCuratedContextItems(userText: string, limit: number = maxCuratedContextItems): ScoredContextItem[] {
  const queryWords = getQueryWords(userText);
  const contextItems: ContextItem[] = [
    ...getProjectScraps().map((scrap: ProjectScrapRecord) => ({
      id: scrap.id,
      title: stringField(scrap.title),
      source: stringField(objectSourceField(scrap.source, "url")) || stringField(scrap.title),
      sourceType: stringField(objectSourceField(scrap.source, "type")) || "",
      site: stringField(objectSourceField(scrap.source, "site")) || "",
      url: stringField(objectSourceField(scrap.source, "url")) || "",
      content: (typeof scrapDocumentText === "function" ? scrapDocumentText(scrap) : stringField(scrap.body)),
      kind: "scrap",
      projectId: scrap.projectId,
      tags: scrap.tags || [],
    })),
    ...getProjectFiles()
      .filter(isImplicitProjectSourceFile)
      .map((file: ProjectFileRecord) => ({
        id: file.id,
        name: `${file.name}.text`,
        source: file.name,
        content: file.body,
        kind: "file",
        projectId: file.projectId,
      })),
  ];

  return contextItems
    .filter((contextItem: ContextItem): contextItem is ContextItem & { content: string } => Boolean(contextItem.content?.trim()))
    .filter(isContextSourceLive)
    .map((contextItem: ContextItem & { content: string }) => ({
      ...contextItem,
      score: keywordScore(contextItem.content, queryWords) + contextPriority(contextItem),
    }))
    .filter((contextItem: ScoredContextItem) => contextItem.score > 0 || queryWords.size === 0)
    .sort((a: ScoredContextItem, b: ScoredContextItem) => b.score - a.score)
    .slice(0, limit);
}

export function retrieveContext(userText: string, options: RetrieveContextOptions = {}): string {
  const invocation = options.invocation;
  if (invocation) assertClioTaskInvocationActive(invocation, options.signal, true);
  if (!isProjectMounted || !activeProjectId) {
    assignLastContextBudget( null);
    assignLastRetrievedContextItems( []);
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
  const contextBudget = typeof options.budget === "number" && Number.isFinite(options.budget) ? options.budget : budgetInfo.budgetChars;
  const itemLimit = options.itemLimit || maxContextItemChars;
  const queryWords = getQueryWords(userText);
  const curatedCandidates = includeCurated
    ? getCuratedContextItems(userText, options.maxCuratedContextItems || maxCuratedContextItems)
    : [];
  const curated = curatedCandidates.filter((contextItem: ScoredContextItem) => isContextSourceEnabled(contextItem) && finderLabelContextPolicy(contextItem).include);
  const excludedCurated = curatedCandidates
    .filter((contextItem: ScoredContextItem) => !isContextSourceEnabled(contextItem) || !finderLabelContextPolicy(contextItem).include)
    .map((contextItem: ScoredContextItem) => {
      const policy = finderLabelContextPolicy(contextItem);
      return {
        ...contextItem,
        excludedReason: isContextSourceEnabled(contextItem)
          ? policy.reason
          : (contextItem.excluded ? contextItem.excluded : "disabled by user"),
      };
    });

  const rankedCandidates = ragChunks
    .filter((chunk: RagChunk) => chunk.projectId === activeProjectId)
    .filter((chunk: RagChunk) => {
      if (chunk.fromProjectReference) return includeProjectReferences;
      return includeTextDisk;
    })
    .map((chunk: RagChunk) => {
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
    .filter((chunk: RankedChunk) => chunk.labelPolicy.include)
    .filter(isContextSourceLive)
    .sort((a: RankedChunk, b: RankedChunk) => b.score - a.score)
    .slice(0, candidatePoolSize);
  const ranked = selectDiverseRankedChunks(rankedCandidates.filter(isContextSourceEnabled), topK, userText);
  const excludedRanked = rankedCandidates
    .filter((contextItem: RankedChunk) => !isContextSourceEnabled(contextItem) || !contextItem.labelPolicy.include)
    .map((contextItem: RankedChunk) => ({
      ...contextItem,
      excludedReason: isContextSourceEnabled(contextItem)
        ? (contextItem.labelPolicy?.reason || "excluded")
        : "disabled by user",
    }));

  const sections: string[] = [];
  const rawSections: string[] = [];
  const contextPanelItems: ContextItem[] = [];
  const selectedGistEntries: ContextGistEntry[] = [];
  let usedChars = 0;

  excludedCurated.forEach((contextItem: ContextItem) => contextPanelItems.push({ ...contextItem, type: "curated", included: false, excluded: true, budgetChars: 0 }));
  excludedRanked.forEach((contextItem: ContextItem) => contextPanelItems.push({ ...contextItem, type: "ranked", included: false, excluded: true, budgetChars: 0 }));

  if (curated.length) {
    const curatedResult = takeWithinBudgetDetailed(
      curated,
      Math.floor(contextBudget * 0.4),
      (contextItem: ScoredContextItem, index: number) => {
        const citationId = sourceCitationForContextItem(contextItem, index) || `[M${index + 1}]`;
        return `${citationId} ${contextSourceLabel(contextItem)}\n${clipContextContent(contextItem.content, itemLimit)}`;
      }
    );
    usedChars += curatedResult.used;
    curatedResult.selected.forEach((entry: BudgetEntry<ScoredContextItem>, index: number) => {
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
    curatedResult.dropped.forEach((entry: BudgetEntry<ScoredContextItem>) => contextPanelItems.push({ ...entry.item, type: "curated", included: false, budgetChars: entry.chars, excluded: false }));
    if (curatedResult.selected.length) {
      rawSections.push(
        [
          "Curated context selected or saved by the user:",
          ...curatedResult.selected.map((entry: BudgetEntry<ScoredContextItem>) => entry.text),
        ].join("\n\n")
      );
    }
  }

  if (ranked.length) {
    const rankedResult = takeWithinBudgetDetailed(
      ranked,
      Math.floor(contextBudget * 0.6),
      (chunk: RankedChunk, index: number) => {
        const citationId = sourceCitationForContextItem(chunk, index) || `[R${index + 1}]`;
        return `${citationId} ${contextSourceLabel(chunk)}\n${clipContextContent(chunk.content, itemLimit)}`;
      }
    );
    usedChars += rankedResult.used;
    rankedResult.selected.forEach((entry: BudgetEntry<RankedChunk>, index: number) => {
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
    rankedResult.dropped.forEach((entry: BudgetEntry<RankedChunk>) => contextPanelItems.push({ ...entry.item, type: "ranked", included: false, budgetChars: entry.chars, excluded: false }));
    if (rankedResult.selected.length) {
      rawSections.push(
        [
          "Selected reference excerpts. Use only what these excerpts support; if they are insufficient, say so:",
          ...rankedResult.selected.map((entry: BudgetEntry<RankedChunk>) => entry.text),
        ].join("\n\n")
      );
    }
  }

  const rawContextText = rawSections.join("\n\n");
  const gistPacket = typeof (globalThis as ContextGistGlobal).buildContextGistPacket === "function" && selectedGistEntries.length
    ? (globalThis as ContextGistGlobal).buildContextGistPacket!(userText, selectedGistEntries, {
        taskKind: options.taskKind || "",
        rawContextText,
      })
    : null;
  if (gistPacket?.text) {
    sections.push(gistPacket.text);
    if (gistPacket.rolesByCitation) {
      contextPanelItems.forEach((contextItem: ContextItem) => {
        if (contextItem.included === false || contextItem.excluded || !contextItem.citationId) return;
        const role = gistPacket.rolesByCitation[contextItem.citationId];
        if (role) contextItem.gistRole = role;
      });
    }
  } else if (rawContextText) {
    sections.push(rawContextText);
  }

  assignLastContextBudget( {
    ...budgetInfo,
    budgetChars: contextBudget,
    usedChars: gistPacket?.text ? gistPacket.text.length : usedChars,
    rawChars: usedChars,
    ...(gistPacket?.stats ? { gist: gistPacket.stats } : {}),
    ...(gistPacket?.fallbackReason ? { gistFallbackReason: gistPacket.fallbackReason } : {}),
  });
  assignLastRetrievedContextItems( contextPanelItems);
  scheduleRenderTasks("contextPanel");

  const manifestSources = contextPanelItems
    .filter((item: ContextItem) => item.included === true && !item.excluded)
    .map((item: ContextItem): ContextManifestSource => {
      const policy = finderLabelContextPolicy(item);
      return {
        id: item.id || item.sourceKey || "",
        label: typeof contextSourceLabel === "function" ? contextSourceLabel(item) : "",
        tag: policy.tag || item.gistRole || "",
        contentHash: contextContentHash(item.content || item.text || ""),
      };
    });
  const manifestExcluded = contextPanelItems
    .filter((item: ContextItem) => item.included === false || item.excluded)
    .map((item: ContextItem) => ({
      id: item.id || item.sourceKey || "",
      reason: item.excludedReason || (item.excluded ? "disabled by user" : "budget or ranking"),
    }));
  const contextManifest: ContextManifest = {
    invocationId: invocation?.id || "",
    projectId: invocation?.projectId || String(activeProjectId || ""),
    schemaVersion: 1,
    capturedAt: new Date().toISOString(),
    taskKind: String(options.taskKind || "chat"),
    documentId: typeof activeTextFileId !== "undefined" ? String(activeTextFileId || "") : "",
    sources: manifestSources,
    authorJudgments: manifestSources.filter((source: ContextManifestSource) => source.tag === "author-judgment"),
    counterMaterials: manifestSources.filter((source: ContextManifestSource) => source.tag === "counter-material"),
    excluded: manifestExcluded,
    rules: finderLabelContextRulesSnapshot(),
    contentHashes: manifestSources.map((source: ContextManifestSource) => source.contentHash),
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

export async function buildBudgetedProjectContext(userText: string, options: BudgetedProjectContextOptions = {}): Promise<string> {
  await rankChunksForQuery(userText, options.signal);
  assertClioTaskInvocationActive(options.invocation, options.signal, true);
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

export async function rankChunksForQuery(userText: string, signal?: AbortSignal | null): Promise<void> {
  if (!isProjectMounted || !activeProjectId) return;
  const projectChunks = ragChunks.filter((chunk: RagChunk): chunk is EmbeddedRagChunk => chunk.projectId === activeProjectId && Array.isArray(chunk.embedding));
  if (!projectChunks.length) return;
  const endPerf = window.AISystem6Perf?.start("rag_rank", { chunks: projectChunks.length });
  const cacheKey = `${normalizeSearchText(userText)}::${ragRankContextVersion(projectChunks)}`;
  const cached = ragRankCache.get(cacheKey);
  if (cached) {
    projectChunks.forEach((chunk: EmbeddedRagChunk) => {
      chunk.lastQueryScore = cached.get(chunk.id || `${chunk.source}:${chunk.chunkIndex}`) || 0;
    });
    endPerf?.({ cached: true });
    return;
  }

  try {
    const [queryEmbedding] = await embedTexts([userText], signal, { asQuery: true });
    const scores = new Map<string, number>();
    projectChunks.forEach((chunk: EmbeddedRagChunk) => {
      const score = queryEmbedding ? cosineSimilarity(queryEmbedding, chunk.embedding) : 0;
      chunk.lastQueryScore = score;
      scores.set(chunk.id || `${chunk.source}:${chunk.chunkIndex}`, score);
    });
    rememberRagRankCache(cacheKey, scores);
    endPerf?.({ cached: false });
  } catch (error) {
    console.warn("Embedding ranking failed; falling back to keyword search.", error);
    projectChunks.forEach((chunk: EmbeddedRagChunk) => {
      chunk.lastQueryScore = 0;
    });
    endPerf?.({ error: true });
  }
}


// Read by code outside the module graph (islands bundles, vendor and head
// scripts, Swift shells, lazy presence checks).
exposeDeskGlobals({
  get appendBibliographyToMarkdown() { return appendBibliographyToMarkdown; },
  get buildProjectSourceRegistry() { return buildProjectSourceRegistry; },
  get clipContextContent() { return clipContextContent; },
  get contextSourceLabel() { return contextSourceLabel; },
  get currentHostedEmbeddingRoute() { return currentHostedEmbeddingRoute; },
  get cycleCitationJump() { return cycleCitationJump; },
  get getCitingDraftsForReference() { return getCitingDraftsForReference; },
  get getCitingDraftsForSource() { return getCitingDraftsForSource; },
  get getContextSourceKey() { return getContextSourceKey; },
  get getScrapSourceKind() { return getScrapSourceKind; },
  get rankChunksForQuery() { return rankChunksForQuery; },
  get sourceCitationForContextItem() { return sourceCitationForContextItem; },
  get sourceContractForScrap() { return sourceContractForScrap; },
  get sourceLabelFromRegistryItem() { return sourceLabelFromRegistryItem; },
  get sourceTextForRegistryItem() { return sourceTextForRegistryItem; },
});
