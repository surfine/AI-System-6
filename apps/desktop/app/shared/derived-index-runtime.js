// @ts-check
// Pure post-commit derived-index queue contracts.
// Source text is accepted as transient input but is never copied into queue state.

(function exposeDerivedIndexRuntime(root, factory) {
  const api = factory();
  if (typeof module === "object" && module.exports) module.exports = api;
  if (root) root.AISystem6DerivedIndexRuntime = api;
})(typeof globalThis !== "undefined" ? (/** @type {any} */ (globalThis)).window || null : null, () => {
  const schemaVersion = 1;
  const productKinds = Object.freeze(["chunks", "gist", "docmap", "embeddings"]);

  /** @param {any} value @returns {any} */
  function clone(value) {
    if (value === undefined) return undefined;
    return JSON.parse(JSON.stringify(value));
  }

  /** @param {string} [value] @returns {string} */
  function stableHash(value = "") {
    const text = String(value || "");
    let hash = 2166136261;
    for (let index = 0; index < text.length; index += 1) {
      hash ^= text.charCodeAt(index);
      hash = Math.imul(hash, 16777619);
    }
    return `fnv1a-${(hash >>> 0).toString(16).padStart(8, "0")}`;
  }

  /** @param {any} [value] @returns {any} */
  function createDerivedIndexState(value = {}) {
    return {
      schemaVersion,
      sources: value?.sources && typeof value.sources === "object" ? clone(value.sources) : {},
      jobs: Array.isArray(value?.jobs) ? clone(value.jobs) : [],
      updatedAt: String(value?.updatedAt || ""),
    };
  }

  /** @param {any} [source] @returns {string} */
  function sourceKey(source = {}) {
    return `${String(source.projectId || "")}/${String(source.sourceKind || "source")}/${String(source.sourceId || "")}`;
  }

  /** @param {any} [source] @returns {string} */
  function sourceHash(source = {}) {
    return stableHash([
      String(source.projectId || ""),
      String(source.sourceId || ""),
      String(source.sourceKind || "source"),
      String(source.content || ""),
    ].join("\u241f"));
  }

  /** @param {any} [source] @returns {any} */
  function normalizeSource(source = {}) {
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

  /** @param {string} key @param {string} hash @param {string} kind @returns {string} */
  function jobId(key, hash, kind) {
    return `${key}@${hash}:${kind}`;
  }

  /** @param {any} currentState @param {any[]} [sources] @param {any} [options] @returns {any} */
  function synchronizeDerivedSources(currentState, sources = [], options = {}) {
    const now = String(options.now || new Date().toISOString());
    const state = createDerivedIndexState(currentState);
    const incoming = new Map();
    /** @type {string[]} */
    const changedSourceKeys = [];
    sources.map(normalizeSource).filter(Boolean).forEach((source) => {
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
        state.jobs = state.jobs.filter((/** @type {any} */ job) => !(job.sourceKey === key && job.sourceHash === hash));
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
      state.jobs.forEach((/** @type {any} */ job) => {
        if (job.sourceKey === key && job.status !== "completed") {
          job.status = "superseded";
          job.updatedAt = now;
        }
      });
      const staleProducts = Object.fromEntries(
        Object.entries(previous?.products || {}).map(([kind, product]) => [
          kind,
          { ...product, stale: true },
        ])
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
      state.jobs.forEach((/** @type {any} */ job) => {
        if (job.sourceKey === key && job.status !== "completed") {
          job.status = "superseded";
          job.updatedAt = now;
        }
      });
    });
    state.jobs = state.jobs
      .filter((/** @type {any} */ job, /** @type {number} */ index, /** @type {any[]} */ jobs) => jobs.findIndex((/** @type {any} */ candidate) => candidate.id === job.id) === index)
      .slice(-4000);
    state.updatedAt = now;
    return { state, changedSourceKeys, removedSourceKeys };
  }

  /** @param {any} currentState @param {any} [options] @returns {any} */
  function nextClaimableDerivedJobKind(currentState, options = {}) {
    // A peek at claimNextDerivedJob's own pick, without claiming it: the queue
    // defers an embeddings job inside the boot window and needs to know what
    // it would claim before marking anything running.
    const now = String(options.now || new Date().toISOString());
    const maxAttempts = Number.isInteger(options.maxAttempts) ? options.maxAttempts : 3;
    const state = createDerivedIndexState(currentState);
    const nowMs = Date.parse(now) || 0;
    const job = state.jobs.find((/** @type {any} */ candidate) => {
      if (candidate.status === "pending") return true;
      if (candidate.status !== "failed" || candidate.attempts >= maxAttempts) return false;
      return !candidate.nextRetryAt || (Date.parse(candidate.nextRetryAt) || 0) <= nowMs;
    });
    return job ? String(job.kind || "") : null;
  }

  /** @param {any} currentState @param {any} [options] @returns {any} */
  function claimNextDerivedJob(currentState, options = {}) {
    const now = String(options.now || new Date().toISOString());
    const maxAttempts = Number.isInteger(options.maxAttempts) ? options.maxAttempts : 3;
    const state = createDerivedIndexState(currentState);
    const nowMs = Date.parse(now) || 0;
    const job = state.jobs.find((/** @type {any} */ candidate) => {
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

  /** @param {any} currentState @param {any} completedJob @param {any} data @param {any} [options] @returns {any} */
  function completeDerivedJob(currentState, completedJob, data, options = {}) {
    const now = String(options.now || new Date().toISOString());
    const state = createDerivedIndexState(currentState);
    const job = state.jobs.find((/** @type {any} */ candidate) => candidate.id === completedJob?.id);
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

  /** @param {any} currentState @param {any} failedJob @param {any} error @param {any} [options] @returns {any} */
  function failDerivedJob(currentState, failedJob, error, options = {}) {
    const now = String(options.now || new Date().toISOString());
    const retryBaseMs = Number.isFinite(options.retryBaseMs) ? options.retryBaseMs : 30000;
    const state = createDerivedIndexState(currentState);
    const job = state.jobs.find((/** @type {any} */ candidate) => candidate.id === failedJob?.id);
    if (!job) return state;
    job.status = "failed";
    job.error = String(error?.message || error || "Derived indexing failed.");
    job.nextRetryAt = new Date((Date.parse(now) || Date.now()) + retryBaseMs * (2 ** Math.max(0, job.attempts - 1))).toISOString();
    job.updatedAt = now;
    state.updatedAt = now;
    return state;
  }

  /** @param {string} [content] @returns {any} */
  function buildGist(content = "") {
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

  /** @param {string} [content] @param {string} [title] @returns {any} */
  function buildDocMap(content = "", title = "") {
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
        const h = /** @type {{ depth: number, title: string }} */ (heading);
        return {
          id: `heading-${index + 1}`,
          depth: h.depth,
          title: h.title,
        };
      }),
    };
  }

  /** @param {string} kind @param {any} source @param {any} [dependencies] @returns {any} */
  function buildDerivedProduct(kind, source, dependencies = {}) {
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

  return Object.freeze({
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
});
