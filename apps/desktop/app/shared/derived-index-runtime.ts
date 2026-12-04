// Pure post-commit derived-index queue contracts.
// Source text is accepted as transient input but is never copied into queue state.

/**
 * The one install slot this runtime fills on the page global.
 */
export interface DerivedIndexRoot {
    AISystem6DerivedIndexRuntime?: unknown;
}

/**
 * The page global, read through `window` because the file also runs under a
 * CommonJS test harness where only `globalThis` exists.
 */
export interface DerivedIndexGlobalRegistry {
    window?: DerivedIndexRoot;
}

/**
 * A source as a caller hands it in, before it is normalized.
 */
export interface DerivedSourceInput {
    projectId?: unknown;
    sourceId?: unknown;
    sourceKind?: unknown;
    sourceVersion?: unknown;
    title?: unknown;
    content?: unknown;
}

/**
 * One derived product of a source, as stored beside that source.
 */
export interface DerivedProduct {
    kind?: string;
    sourceHash?: string;
    version?: number;
    status?: string;
    stale?: boolean;
    updatedAt?: string;
    data?: unknown;
}

/** One normalized source, still holding the source text.
 */
export interface DerivedSource {
    projectId: string;
    sourceId: string;
    sourceKind: string;
    sourceVersion: string;
    title: string;
    content: string;
}

/** One source as the queue stores it: the text itself is never copied in.
 */
export interface DerivedSourceRecord {
    projectId: string;
    sourceId: string;
    sourceKind: string;
    sourceVersion: string;
    title: string;
    sourceHash?: string;
    observedAt?: string;
    products?: Record<string,DerivedProduct>;
}

/** One queued derivation job.
 */
export interface DerivedJob {
    id: string;
    sourceKey: string;
    sourceHash: string;
    kind: string;
    status: string;
    attempts: number;
    error: string;
    nextRetryAt: string;
    createdAt: string;
    updatedAt: string;
}

/** Durable queue state.
 */
export interface DerivedIndexState {
    schemaVersion: number;
    sources: Record<string,DerivedSourceRecord>;
    jobs: DerivedJob[];
    updatedAt: string;
}

/** A state as a caller hands it in, or as it was read back from storage.
 */
export interface DerivedIndexStateInput {
    sources?: Record<string,DerivedSourceRecord>;
    jobs?: DerivedJob[];
    updatedAt?: unknown;
}

/**
 * The clock and retry policy a queue step reads; a caller may pass a fixed
 * `now` and its own attempt cap.
 */
export interface DerivedJobOptions {
    now?: unknown;
    maxAttempts?: unknown;
    retryBaseMs?: unknown;
}

/**
 * The gist every committed source gets: two lengths of its opening text and
 * its first headings.
 */
export interface DerivedGist {
    coarse: string;
    detail: string;
    anchors: string[];
}

/**
 * The document map of a source: its headings as depth + title nodes.
 */
export interface DerivedDocMap {
    title: string;
    nodes: Array<{ id: string; depth: number; title: string; }>;
}

/**
 * What a product derivation may call back into: the retrieval chunker and the
 * embedding route.
 */
export interface DerivedDependencies {
    chunkText?: (content: unknown,meta: Record<string,unknown>) => unknown;
    embed?: (source: DerivedSourceInput|undefined) => unknown;
}

export const schemaVersion = 1;
export const productKinds = Object.freeze(["chunks", "gist", "docmap", "embeddings"]);

/** @param value */
function clone<T>(value: T): T {
  if (value === undefined) return value;
  return JSON.parse(JSON.stringify(value));
}

export function stableHash(value: string = ""): string {
  const text = String(value || "");
  let hash = 2166136261;
  for (let index = 0; index < text.length; index += 1) {
    hash ^= text.charCodeAt(index);
    hash = Math.imul(hash, 16777619);
  }
  return `fnv1a-${(hash >>> 0).toString(16).padStart(8, "0")}`;
}

export function createDerivedIndexState(value: DerivedIndexStateInput = {}): DerivedIndexState {
  return {
    schemaVersion,
    sources: value?.sources && typeof value.sources === "object" ? clone(value.sources) : {},
    jobs: Array.isArray(value?.jobs) ? clone(value.jobs) : [],
    updatedAt: String(value?.updatedAt || ""),
  };
}

export function sourceKey(source: DerivedSourceInput = {}): string {
  return `${String(source.projectId || "")}/${String(source.sourceKind || "source")}/${String(source.sourceId || "")}`;
}

export function sourceHash(source: DerivedSourceInput = {}): string {
  return stableHash([
    String(source.projectId || ""),
    String(source.sourceId || ""),
    String(source.sourceKind || "source"),
    String(source.content || ""),
  ].join("\u241f"));
}

function normalizeSource(source: DerivedSourceInput = {}): DerivedSource|null {
  const projectId = String(source.projectId || "");
  const sourceId = String(source.sourceId || "");
  if (!projectId || !sourceId) return null;
  return {
    projectId,
    sourceId,
    sourceKind: String(source.sourceKind || "source"),
    sourceVersion: String(source.sourceVersion || ""),
    title: String(source.title || ""),
    content: String(source.content || ""),
  };
}

function jobId(key: string, hash: string, kind: string): string {
  return `${key}@${hash}:${kind}`;
}

export function synchronizeDerivedSources(currentState: DerivedIndexStateInput, sources: DerivedSourceInput[] = [], options: DerivedJobOptions = {}): { state: DerivedIndexState; changedSourceKeys: string[]; removedSourceKeys: string[]; } {
  const now = String(options.now || new Date().toISOString());
  const state = createDerivedIndexState(currentState);
  const incoming: Map<string,DerivedSource> = new Map();
  const changedSourceKeys: string[] = [];
  ((sources.map(normalizeSource).filter(Boolean) as DerivedSource[])).forEach((source) => {
    const key = sourceKey(source);
    incoming.set(key, source);
    const hash = sourceHash(source);
    const previous = state.sources[key];
    // A short source indexed before chunkText kept a sole short chunk holds
    // a ready, empty chunk product for text that now yields one; it is
    // derived again once instead of waiting for its content to change. Long
    // sources keep their products (no chunkingVersion bump).
    const previousChunks = previous?.products?.chunks;
    const emptyChunksForText = previous?.sourceHash === hash
      && previousChunks?.status === "ready"
      && Array.isArray(previousChunks.data)
      && previousChunks.data.length === 0
      && source.content.replace(/\u0000/g, "").trim() !== "";
    if (emptyChunksForText) {
      state.jobs = state.jobs.filter((job) => !(job.sourceKey === key && job.sourceHash === hash));
    } else if (previous?.sourceHash === hash) {
      state.sources[key] = {
        ...previous,
        sourceVersion: source.sourceVersion,
        title: source.title,
        observedAt: now,
      };
      return;
    }

    changedSourceKeys.push(key);
    state.jobs.forEach((job) => {
      if (job.sourceKey === key && job.status !== "completed") {
        job.status = "superseded";
        job.updatedAt = now;
      }
    });
    const staleProducts = Object.fromEntries(
      Object.entries(previous?.products || {}).map(([kind, product]) => ([
        kind,
        { ...product, stale: true },
      ] as [string, DerivedProduct]))
    );
    state.sources[key] = {
      projectId: source.projectId,
      sourceId: source.sourceId,
      sourceKind: source.sourceKind,
      sourceVersion: source.sourceVersion,
      sourceHash: hash,
      title: source.title,
      products: staleProducts,
      observedAt: now,
    };
    productKinds.forEach((kind) => {
      state.jobs.push({
        id: jobId(key, hash, kind),
        sourceKey: key,
        sourceHash: hash,
        kind,
        status: "pending",
        attempts: 0,
        error: "",
        nextRetryAt: "",
        createdAt: now,
        updatedAt: now,
      });
    });
  });

  const removedSourceKeys = Object.keys(state.sources).filter((key) => !incoming.has(key));
  removedSourceKeys.forEach((key) => {
    delete state.sources[key];
    state.jobs.forEach((job) => {
      if (job.sourceKey === key && job.status !== "completed") {
        job.status = "superseded";
        job.updatedAt = now;
      }
    });
  });
  state.jobs = state.jobs
    .filter((job, index, jobs) => jobs.findIndex((candidate) => candidate.id === job.id) === index)
    .slice(-4000);
  state.updatedAt = now;
  return { state, changedSourceKeys, removedSourceKeys };
}

export function nextClaimableDerivedJobKind(currentState: DerivedIndexStateInput, options: DerivedJobOptions = {}): string|null {
  // A peek at claimNextDerivedJob's own pick, without claiming it: the queue
  // defers an embeddings job inside the boot window and needs to know what
  // it would claim before marking anything running.
  const now = String(options.now || new Date().toISOString());
  const maxAttempts = (Number.isInteger(options.maxAttempts) ? (options.maxAttempts as number) : 3);
  const state = createDerivedIndexState(currentState);
  const nowMs = Date.parse(now) || 0;
  const job = state.jobs.find((candidate) => {
    if (candidate.status === "pending") return true;
    if (candidate.status !== "failed" || candidate.attempts >= maxAttempts) return false;
    return !candidate.nextRetryAt || (Date.parse(candidate.nextRetryAt) || 0) <= nowMs;
  });
  return job ? String(job.kind || "") : null;
}

export function claimNextDerivedJob(currentState: DerivedIndexStateInput, options: DerivedJobOptions = {}): { state: DerivedIndexState; job: DerivedJob|null; } {
  const now = String(options.now || new Date().toISOString());
  const maxAttempts = (Number.isInteger(options.maxAttempts) ? (options.maxAttempts as number) : 3);
  const state = createDerivedIndexState(currentState);
  const nowMs = Date.parse(now) || 0;
  const job = state.jobs.find((candidate) => {
    if (candidate.status === "pending") return true;
    if (candidate.status !== "failed" || candidate.attempts >= maxAttempts) return false;
    return !candidate.nextRetryAt || (Date.parse(candidate.nextRetryAt) || 0) <= nowMs;
  });
  if (!job) return { state, job: null };
  job.status = "running";
  job.attempts += 1;
  job.error = "";
  job.updatedAt = now;
  state.updatedAt = now;
  return { state, job: clone(job) };
}

export function completeDerivedJob(currentState: DerivedIndexStateInput, completedJob: DerivedJob|null, data: unknown, options: DerivedJobOptions = {}): DerivedIndexState {
  const now = String(options.now || new Date().toISOString());
  const state = createDerivedIndexState(currentState);
  const job = state.jobs.find((candidate) => candidate.id === completedJob?.id);
  const source = state.sources[job?.sourceKey || ""];
  if (!job) return state;
  if (!source || source.sourceHash !== job.sourceHash) {
    job.status = "superseded";
    job.updatedAt = now;
    state.updatedAt = now;
    return state;
  }
  source.products = source.products || {};
  source.products[job.kind] = {
    kind: job.kind,
    sourceHash: job.sourceHash,
    version: 1,
    status: "ready",
    stale: false,
    updatedAt: now,
    data: clone(data),
  };
  job.status = "completed";
  job.error = "";
  job.nextRetryAt = "";
  job.updatedAt = now;
  state.updatedAt = now;
  return state;
}

export function failDerivedJob(currentState: DerivedIndexStateInput, failedJob: DerivedJob|null, error: unknown, options: DerivedJobOptions = {}): DerivedIndexState {
  const now = String(options.now || new Date().toISOString());
  const retryBaseMs = (Number.isFinite(options.retryBaseMs) ? (options.retryBaseMs as number) : 30000);
  const state = createDerivedIndexState(currentState);
  const job = state.jobs.find((candidate) => candidate.id === failedJob?.id);
  if (!job) return state;
  job.status = "failed";
  job.error = String(((error as { message?: unknown }))?.message || error || "Derived indexing failed.");
  job.nextRetryAt = new Date((Date.parse(now) || Date.now()) + retryBaseMs * (2 ** Math.max(0, job.attempts - 1))).toISOString();
  job.updatedAt = now;
  state.updatedAt = now;
  return state;
}

function buildGist(content: unknown = ""): DerivedGist {
  const paragraphs = String(content).split(/\n{2,}/).map((item) => item.trim()).filter(Boolean);
  const anchors = String(content)
    .split("\n")
    .map((line) => line.match(/^#{1,6}\s+(.+)/)?.[1]?.trim() || "")
    .filter((heading) => heading !== null)
    .slice(0, 12);
  return {
    coarse: paragraphs.slice(0, 2).join("\n\n").slice(0, 1200),
    detail: paragraphs.slice(0, 6).join("\n\n").slice(0, 4800),
    anchors,
  };
}

function buildDocMap(content: unknown = "", title: unknown = ""): DerivedDocMap {
  const headings = String(content)
    .split("\n")
    .map((line) => {
      const match = line.match(/^(#{1,6})\s+(.+)/);
      return match ? { depth: String(match[1] || "").length, title: String(match[2] || "").trim() } : null;
    })
    .filter((heading) => heading !== null)
    .slice(0, 120);
  return {
    title: String(title || headings[0]?.title || ""),
    nodes: headings.map((heading, index) => {
      const h = (heading as { depth: number, title: string });
      return {
        id: `heading-${index + 1}`,
        depth: h.depth,
        title: h.title,
      };
    }),
  };
}

export function buildDerivedProduct(kind: string, source: DerivedSourceInput, dependencies: DerivedDependencies = {}): unknown {
  if (!productKinds.includes(kind)) throw new TypeError(`Unknown derived product: ${kind}`);
  if (kind === "gist") return buildGist(source?.content);
  if (kind === "docmap") return buildDocMap(source?.content, source?.title);
  if (kind === "chunks") {
    if (typeof dependencies.chunkText !== "function") throw new TypeError("Chunk derivation requires chunkText().");
    return dependencies.chunkText(source?.content || "", {
      projectId: source?.projectId,
      sourceId: source?.sourceId,
      sourceKind: source?.sourceKind,
      title: source?.title,
    });
  }
  if (typeof dependencies.embed !== "function") throw new TypeError("Embedding derivation requires embed().");
  return dependencies.embed(source);
}


const api = Object.freeze({
  schemaVersion,
  productKinds,
  stableHash,
  createDerivedIndexState,
  sourceKey,
  sourceHash,
  synchronizeDerivedSources,
  claimNextDerivedJob,
  nextClaimableDerivedJobKind,
  completeDerivedJob,
  failDerivedJob,
  buildDerivedProduct,
});
const root = (globalThis as unknown as DerivedIndexGlobalRegistry).window;
if (root) root.AISystem6DerivedIndexRuntime = api;
