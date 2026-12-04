// @ts-check
// Browser adapter for post-commit derived indexing.
// It observes durable project state only after a successful source transaction.

/**
 * One committed source the queue derives products from.
 */
export type DerivedSource={
projectId: string;
sourceId: string;
sourceKind: string;
sourceVersion: unknown;
title: string;
content: string;
};

/** A source as a caller hands it in before it is normalized. */
export type DerivedSourceInput={
content?: unknown;
projectId?: unknown;
sourceId?: unknown;
sourceKind?: unknown;
sourceVersion?: unknown;
title?: unknown;
};

/** One claimed derived job. */
export type DerivedIndexJob={ sourceKey: string; kind?: string; sourceHash?: unknown; };

/** A document chunk produced by the retrieval runtime. */
export type DerivedChunk={ content?: unknown; chunkHash?: unknown; text?: unknown;[field: string]: unknown; };

/** One draft of a project. */
export type DerivedDraft={ id?: unknown; updatedAt?: unknown; title?: unknown; sectionTitle?: unknown; body?: unknown; };

/** One saved document tab of a project. */
export type DerivedDocumentTab={
app?: unknown;
role?: unknown;
id?: unknown;
updatedAt?: unknown;
title?: unknown;
state?: { body?: unknown; map?: unknown; };
};

import { chatFiles, imageAttachments, keyvalStoreName, projectReferences, projects, ragChunks, scraps } from "../../app.ts";
import { embedTexts, embeddingRouteKey, preloadBrowserEmbeddingFallback, ragRankCache } from "./context-retrieval.ts";
import { scrapDocumentText } from "../features/scrapbook.ts";
import { pushSystemNotification } from "./persistence-status.ts";
import { tr } from "./config.ts";

export const derivedIndexStorageKey = "derived-index:v1";
export let derivedIndexState = window.AISystem6DerivedIndexRuntime.createDerivedIndexState();
export let derivedIndexSourceSnapshots: Map<string,DerivedSource> = new Map();
export let derivedIndexTimer: number|null = null;
export let derivedIndexRunning = false;
export let derivedIndexNeedsSync = false;
export let derivedIndexNotificationId = "";
export let derivedIndexSilent = false;
// A run speaks only once it has produced something: a committed source with
// no indexable text used to announce "ready: 0 chunks", and only on a machine
// slow enough for the first project's commit to land after the boot restore.
export let derivedIndexRunSources = 0;
export let derivedIndexRunAnnounced = false;

export function derivedIndexAddSource(target: Map<string,DerivedSource>, source: DerivedSourceInput) {
  const content = String(source?.content || "").trim();
  const projectId = String(source?.projectId || "");
  const sourceId = String(source?.sourceId || "");
  if (!content || !projectId || !sourceId) return;
  const normalized = {
    projectId,
    sourceId,
    sourceKind: String((source as DerivedSourceInput).sourceKind || "source"),
    sourceVersion: String((source as DerivedSourceInput).sourceVersion || ""),
    title: String((source as DerivedSourceInput).title || ""),
    content,
  };
  target.set(window.AISystem6DerivedIndexRuntime.sourceKey(normalized), normalized);
}

export function collectDerivedIndexSources() {
  const sources: Map<string,DerivedSource> = new Map();
  (Array.isArray(projects) ? projects : []).forEach((project) => {
    const projectId = String(project?.id || "");
    if (!projectId) return;
    derivedIndexAddSource(sources, {
      projectId,
      sourceId: "question-sheet",
      sourceKind: "question-sheet",
      sourceVersion: project.updatedAt,
      title: "Question Sheet",
      content: project.questionSheet,
    });
    derivedIndexAddSource(sources, {
      projectId,
      sourceId: "outline",
      sourceKind: "outline",
      sourceVersion: project.updatedAt,
      title: "Outline",
      content: project.outline,
    });
    (Array.isArray(project.drafts) ? project.drafts : []).forEach((draft: DerivedDraft, index: number) => {
      derivedIndexAddSource(sources, {
        projectId,
        sourceId: String(draft?.id || `draft-${index + 1}`),
        sourceKind: "draft",
        sourceVersion: draft?.updatedAt || project.updatedAt,
        title: draft?.title || draft?.sectionTitle || `Draft ${index + 1}`,
        content: draft?.body,
      });
    });
    (Array.isArray(project.documentTabs) ? project.documentTabs : []).forEach((tab: DerivedDocumentTab) => {
      if (tab?.app === "teachText") {
        derivedIndexAddSource(sources, {
          projectId,
          sourceId: String(tab.id || ""),
          sourceKind: tab.role === "manuscript" ? "manuscript" : "teachtext",
          sourceVersion: tab.updatedAt,
          title: tab.title,
          content: tab.state?.body,
        });
      }
      if (tab?.app === "docMap") {
        derivedIndexAddSource(sources, {
          projectId,
          sourceId: String(tab.id || ""),
          sourceKind: "saved-docmap",
          sourceVersion: tab.updatedAt,
          title: tab.title,
          content: JSON.stringify(tab.state?.map || tab.state || {}),
        });
      }
    });
  });
  (Array.isArray(chatFiles) ? chatFiles : [])
    .filter((file) => file?.type === "text" && !file?.artifactKind)
    .forEach((file) => derivedIndexAddSource(sources, {
      projectId: file.projectId,
      sourceId: file.id,
      sourceKind: "project-file",
      sourceVersion: file.updatedAt || file.createdAt,
      title: file.name,
      content: file.body,
    }));
  // A picture the writer had read becomes searchable material.
  //
  // The album already stores that reading on the picture record, and until now
  // nothing ever read the field back: visionNotes was written in one place and
  // consumed in none. So a photographed whiteboard sat in the project as an
  // untitled thumbnail, and the one description of it that existed could not be
  // found. A picture with no reading is still not indexed -- there is nothing
  // to match on, and Scrapbook already says so in as many words.
  (Array.isArray(imageAttachments) ? imageAttachments : [])
    .filter((picture) => String(picture?.visionNotes || "").trim())
    .forEach((picture) => derivedIndexAddSource(sources, {
      projectId: picture.projectId,
      sourceId: picture.id,
      sourceKind: "picture",
      sourceVersion: picture.visionUpdatedAt || picture.createdAt,
      title: picture.name || picture.alt,
      content: picture.visionNotes,
    }));
  (Array.isArray(scraps) ? scraps : []).forEach((scrap) => derivedIndexAddSource(sources, {
    projectId: scrap.projectId,
    sourceId: scrap.id,
    sourceKind: "scrap",
    sourceVersion: scrap.updatedAt || scrap.createdAt,
    title: scrap.title,
    content: (typeof scrapDocumentText === "function" ? scrapDocumentText(scrap) : scrap.body),
  }));
  (Array.isArray(projectReferences) ? projectReferences : [])
    .filter((reference) => reference?.enabled !== false)
    .forEach((reference) => derivedIndexAddSource(sources, {
      projectId: reference.projectId,
      sourceId: reference.id,
      sourceKind: "project-reference",
      sourceVersion: reference.updatedAt || reference.createdAt,
      title: reference.name,
      content: (reference.chunks || []).map((chunk: DerivedChunk) => chunk?.content || chunk?.text || "").join("\n\n"),
    }));
  return sources;
}

export async function readDerivedIndexState() {
  const value = await window.AISystem6StoragePort.get(keyvalStoreName, derivedIndexStorageKey);
  return window.AISystem6DerivedIndexRuntime.createDerivedIndexState(value);
}

export async function writeDerivedIndexState() {
  await window.AISystem6StoragePort.putKeyed(keyvalStoreName, derivedIndexState, derivedIndexStorageKey);
}

export function removePublishedDerivedChunks(sourceKeys: string[] = []) {
  const keys = new Set<string | undefined>(sourceKeys);
  if (!keys.size || !Array.isArray(ragChunks)) return;
  for (let index = ragChunks.length - 1; index >= 0; index -= 1) {
    if (ragChunks[index]?.fromDerivedIndex && keys.has(ragChunks[index]!.derivedSourceKey)) {
      ragChunks.splice(index, 1);
    }
  }
}

export function publishDerivedSourceChunks(key: string) {
  removePublishedDerivedChunks([key]);
  const source = derivedIndexState.sources[key];
  const chunks = source?.products?.chunks;
  if (!source || chunks?.status !== "ready" || chunks.stale || !Array.isArray(chunks.data)) return;
  const embeddingProduct = source.products?.embeddings;
  // Vectors only compare inside the route that produced them: a 384-dimension
  // e5 vector scores zero against a 1024-dimension bge-m3 query, which reads as
  // "nothing matched" instead of "this index is from another model". So the
  // route is part of the product's identity, and a product from another route
  // is not published — the project is re-derived instead.
  const productRoute = String(embeddingProduct?.routeKey || "");
  const routeMatches = typeof embeddingRouteKey === "function"
    ? productRoute === embeddingRouteKey()
    : true;
  const embeddings = embeddingProduct?.status === "ready"
    && !embeddingProduct.stale
    && routeMatches
    && embeddingProduct.sourceHash === source.sourceHash
    && Array.isArray(embeddingProduct.data)
    ? new Map(embeddingProduct.data.map((item) => [item.chunkHash, item.embedding]))
    : new Map();
  if (embeddingProduct && !routeMatches) scheduleDerivedIndexRouteRebuild(source.projectId);
  const nextChunks = chunks.data.map((chunk, index) => ({
    ...chunk,
    id: `derived:${key}:${index + 1}`,
    projectId: source.projectId,
    sourceId: source.sourceId,
    sourceKind: source.sourceKind,
    sourceHash: source.sourceHash,
    sourceVersion: source.sourceVersion,
    source: source.title || source.sourceId,
    content: String(chunk.content || ""),
    embedding: embeddings.get(chunk.chunkHash),
    fromDerivedIndex: true,
    derivedSourceKey: key,
  }));
  ragChunks.push(...nextChunks);
}

export function publishAllDerivedChunks() {
  const publishedKeys = Object.keys(derivedIndexState.sources);
  removePublishedDerivedChunks(publishedKeys);
  publishedKeys.forEach(publishDerivedSourceChunks);
  if (typeof ragRankCache !== "undefined" && typeof ragRankCache.clear === "function") ragRankCache.clear();
}

/**
 * A project whose stored vectors came from another embedding route is rebuilt
 * once, in the background: the on-disk index is re-derived with the route in
 * force now. The set keeps a rebuild from being scheduled again by every chunk
 * of the same project that publishes while it waits.
 */
export const derivedIndexRouteRebuilds = new Set();

export function scheduleDerivedIndexRouteRebuild(projectId: string | undefined) {
  const target = String(projectId || "");
  if (!target || derivedIndexRouteRebuilds.has(target)) return false;
  derivedIndexRouteRebuilds.add(target);
  setTimeout(() => {
    derivedIndexRouteRebuilds.delete(target);
    const queue = window.AISystem6DerivedIndexQueue;
    if (typeof queue?.rebuildProject !== "function") return;
    console.warn(`Derived index: embeddings were built by another route; re-deriving project ${target}.`);
    Promise.resolve(queue.rebuildProject(target, { silent: true })).catch(() => {});
  }, 1500);
  return true;
}

export async function deriveEmbeddingProduct(source: DerivedSource, key: string) {
  const chunkProduct = derivedIndexState.sources[key]?.products?.chunks;
  const chunks = (chunkProduct?.status === "ready" && !chunkProduct.stale
    ? chunkProduct.data
    : window.AISystem6RetrievalRuntime.chunkText(source.content, {
        projectId: source.projectId,
        sourceId: source.sourceId,
        sourceKind: source.sourceKind,
        title: source.title,
      }) as DerivedChunk[]);
  if (!chunks.length) return [];
  const embeddings: { chunkHash?: unknown; embedding?: unknown; }[] = [];
  for (let start = 0; start < chunks.length; start += 32) {
    const batch = chunks.slice(start, start + 32);
    const vectors = await embedTexts(batch.map((chunk) => chunk.content), undefined);
    batch.forEach((chunk, index) => {
      embeddings.push({ chunkHash: chunk.chunkHash, embedding: vectors[index] });
    });
  }
  return embeddings;
}

export async function executeDerivedIndexJob(job: DerivedIndexJob) {
  const source = derivedIndexSourceSnapshots.get(job.sourceKey);
  if (!source) throw new Error("The committed source is no longer available.");
  if (window.AISystem6DerivedIndexRuntime.sourceHash(source) !== job.sourceHash) {
    throw new Error("The committed source changed before derivation completed.");
  }
  if (job.kind === "embeddings") return deriveEmbeddingProduct(source, job.sourceKey);
  return window.AISystem6DerivedIndexRuntime.buildDerivedProduct(job.kind, source, {
    chunkText(text: string, sourceDescriptor: unknown) {
      return window.AISystem6RetrievalRuntime.chunkText(text, sourceDescriptor);
    },
  });
}

// Takes a translation key + args rather than a pre-rendered string: derived
// indexing runs on a background timer that can fire before the writer's
// language preference has settled, or sit in the Notification Center across a
// later language switch. A message rendered once at push time stayed frozen
// in whatever language was current at that instant; pushSystemNotification
// re-renders from messageKey/messageArgs at DRAW time instead, so this only
// needs to hand over the key.
export function updateDerivedIndexNotification(messageKey: string, messageArgs: unknown[], state: string) {
  if (derivedIndexSilent || typeof pushSystemNotification !== "function") return;
  derivedIndexNotificationId = pushSystemNotification(tr(messageKey, ...messageArgs), {
    messageKey,
    messageArgs,
    replaceId: derivedIndexNotificationId,
    state,
  });
  window.AISystem6ControlStrip?.refreshStrip?.();
}

// The in-browser model download (runtime plus ONNX weights) is hundreds of
// KB: starting it at boot fought the first paint for bandwidth on slow links.
// It warms up on the desk's idle time instead, and only once the queue has
// real work — a visitor who never indexes and never searches never downloads.
export let browserEmbeddingPreloadScheduled = false;
export function scheduleBrowserEmbeddingPreload() {
  if (browserEmbeddingPreloadScheduled) return;
  browserEmbeddingPreloadScheduled = true;
  const run = () => {
    const readyState = document.body?.dataset?.appReady;
    // The boot window is the one place a download fights the first paint, so
    // the download itself waits for the ready state: still booting tries the
    // next idle tick, a failed boot gives up.
    if (readyState === "error") return;
    if (readyState !== "ready") {
      if (typeof window.requestIdleCallback === "function") {
        window.requestIdleCallback(run, { timeout: 8000 });
      } else {
        setTimeout(run, 1500);
      }
      return;
    }
    if (typeof preloadBrowserEmbeddingFallback === "function") preloadBrowserEmbeddingFallback();
  };
  if (typeof window.requestIdleCallback === "function") {
    window.requestIdleCallback(() => run(), { timeout: 8000 });
  } else {
    setTimeout(run, 1500);
  }
}

export async function processDerivedIndexQueue() {
  // Seamless first-use warm-up, deferred off the boot path: real queue work
  // justifies the download, and idle time keeps it off the first paint.
  if (
    (derivedIndexState?.jobs || []).some((candidate: { status?: string; }) => candidate.status === "pending")
    && typeof preloadBrowserEmbeddingFallback === "function"
  ) {
    scheduleBrowserEmbeddingPreload();
  }
  let failedEmbeddings = 0;
  let completedChunks = 0;
  let interrupted = false;
  while (true) {
    // The in-browser model behind an embeddings job is hundreds of KB, and
    // running it inside the boot window fought the first paint for bandwidth
    // on slow links. While the desk is still booting, embeddings wait for the
    // next pass once appReady is set — chunks, gist and DocMap are local and
    // run now (the deterministic product order puts embeddings last, so
    // nothing local waits behind it).
    if (
      document.body?.dataset?.appReady !== "ready"
      && window.AISystem6DerivedIndexRuntime.nextClaimableDerivedJobKind(derivedIndexState) === "embeddings"
    ) {
      break;
    }
    const claimed = window.AISystem6DerivedIndexRuntime.claimNextDerivedJob(derivedIndexState);
    derivedIndexState = claimed.state;
    const job = claimed.job;
    if (!job) break;
    await writeDerivedIndexState();
    try {
      const product = await executeDerivedIndexJob(job);
      derivedIndexState = window.AISystem6DerivedIndexRuntime.completeDerivedJob(
        derivedIndexState,
        job,
        product
      );
      // Stamp the route that produced these vectors, so the next publish can
      // tell whether they belong to the model in force now.
      if (job.kind === "embeddings" && typeof embeddingRouteKey === "function") {
        const productRecord = derivedIndexState.sources[job.sourceKey]?.products?.embeddings;
        if (productRecord) productRecord.routeKey = embeddingRouteKey();
      }
      if (job.kind === "chunks") completedChunks += Array.isArray(product) ? product.length : 0;
      if (completedChunks && !derivedIndexRunAnnounced) {
        derivedIndexRunAnnounced = true;
        updateDerivedIndexNotification("derived_index_running", [derivedIndexRunSources], "running");
      }
      if (job.kind === "chunks" || job.kind === "embeddings") publishDerivedSourceChunks(job.sourceKey);
    } catch (error) {
      if (job.kind === "embeddings") failedEmbeddings += 1;
      derivedIndexState = window.AISystem6DerivedIndexRuntime.failDerivedJob(
        derivedIndexState,
        job,
        error
      );
      console.warn(`Derived ${job.kind} indexing failed without rolling back source state.`, error);
    }
    await writeDerivedIndexState();
    if (derivedIndexNeedsSync) {
      interrupted = true;
      break;
    }
  }
  return { failedEmbeddings, completedChunks, interrupted };
}

export async function synchronizeAndProcessDerivedIndex() {
  if (derivedIndexRunning) {
    derivedIndexNeedsSync = true;
    return;
  }
  derivedIndexRunning = true;
  try {
    let notificationSources = 0;
    let notificationChunks = 0;
    let notificationEmbeddingFailures = 0;
    derivedIndexRunSources = 0;
    derivedIndexRunAnnounced = false;
    do {
      derivedIndexNeedsSync = false;
      derivedIndexSourceSnapshots = collectDerivedIndexSources();
      const synchronized = window.AISystem6DerivedIndexRuntime.synchronizeDerivedSources(
        derivedIndexState,
        [...derivedIndexSourceSnapshots.values()]
      );
      derivedIndexState = synchronized.state;
      removePublishedDerivedChunks([...synchronized.changedSourceKeys, ...synchronized.removedSourceKeys]);
      if (synchronized.changedSourceKeys.length || synchronized.removedSourceKeys.length) {
        await writeDerivedIndexState();
      }
      if (synchronized.changedSourceKeys.length) {
        notificationSources += synchronized.changedSourceKeys.length;
        derivedIndexRunSources = notificationSources;
      }
      const outcome = await processDerivedIndexQueue();
      notificationChunks += outcome.completedChunks;
      notificationEmbeddingFailures += outcome.failedEmbeddings;
    } while (derivedIndexNeedsSync);
    if (notificationSources && (derivedIndexRunAnnounced || notificationEmbeddingFailures)) {
      const messageKey = notificationEmbeddingFailures ? "derived_index_keyword_ready" : "derived_index_ready";
      // The keyword index really is ready, and the message says the
      // embeddings will retry. Calling that "Failed" borrows the vocabulary
      // of real failures for the ordinary state of having no model connected
      // yet -- every cold open earned an alarm, which teaches a daily writer
      // to stop reading the notifications that matter.
      updateDerivedIndexNotification(
        messageKey,
        [notificationChunks, notificationSources],
        "done"
      );
    }
  } finally {
    derivedIndexRunning = false;
  }
}

export function scheduleDerivedIndexSync(delay = 120, silent = false) {
  derivedIndexNeedsSync = true;
  if (silent) derivedIndexSilent = true;
  clearTimeout((derivedIndexTimer as number));
  derivedIndexTimer = setTimeout(() => {
    synchronizeAndProcessDerivedIndex().catch((error) => {
      console.warn("Derived index queue failed without affecting committed source state.", error);
    }).finally(() => {
      derivedIndexSilent = false;
    });
  }, delay);
}

export async function restoreDerivedIndexQueue() {
  derivedIndexState = await readDerivedIndexState();
  derivedIndexSourceSnapshots = collectDerivedIndexSources();
  const synchronized = window.AISystem6DerivedIndexRuntime.synchronizeDerivedSources(
    derivedIndexState,
    [...derivedIndexSourceSnapshots.values()]
  );
  derivedIndexState = synchronized.state;
  removePublishedDerivedChunks([...synchronized.changedSourceKeys, ...synchronized.removedSourceKeys]);
  publishAllDerivedChunks();
  if (synchronized.changedSourceKeys.length || synchronized.removedSourceKeys.length) {
    await writeDerivedIndexState();
  }
  scheduleDerivedIndexSync(500);
  return true;
}

export async function rebuildDerivedIndexProject(projectId: string, options: { silent?: boolean; } = {}) {
  const target = String(projectId || "");
  if (!target) return false;
  const keys = Object.entries(derivedIndexState.sources)
    .filter(([, source]) => source.projectId === target)
    .map(([key]) => key);
  keys.forEach((key) => delete derivedIndexState.sources[key]);
  derivedIndexState.jobs = derivedIndexState.jobs.filter((job) => !keys.includes((job.sourceKey as string)));
  removePublishedDerivedChunks(keys);
  await writeDerivedIndexState();
  scheduleDerivedIndexSync(0, options.silent === true);
  return true;
}

window.AISystem6DerivedIndexQueue = (Object.freeze({
  afterProjectCommit(options: { silent?: boolean; } = {}) {
    scheduleDerivedIndexSync(120, options.silent === true);
    return true;
  },
  restore: restoreDerivedIndexQueue,
  rebuildProject: rebuildDerivedIndexProject,
  getState: () => window.AISystem6DerivedIndexRuntime.createDerivedIndexState(derivedIndexState),
  getProjectChunks(projectId: string) {
    return ragChunks.filter((chunk) => chunk.fromDerivedIndex && chunk.projectId === String(projectId || ""));
  },
}) as typeof window.AISystem6DerivedIndexQueue);
