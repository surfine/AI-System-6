// @ts-check
/**
 * The desk's one storage boundary (P1a). Every persistent read and write goes
 * through this object; nothing below it may open IndexedDB or name a database.
 *
 * The Web adapter owns a fresh database (`ai-system-6-store`, version 1). The
 * old `ai-system-6-db` is abandoned: not opened, not imported, not written.
 * See `internal/plans/STORAGE-PORT-API-DRAFT.md` for the boundary rules.
 *
 * IndexedDB closes a transaction at the first async gap, so the port exposes
 * operations and batches instead of live transactions: a batch issues all of
 * its requests up front and awaits them together. That shape also maps to one
 * call on the Apple native adapter (P1b).
 */

window.AISystem6StoragePort = (() => {
  "use strict";

  const DATABASE_NAME = "ai-system-6-store";
  const SCHEMA_VERSION = 1;
  const APP_STATE_DATABASE = "ai-system-6-apps";
  const APP_STATE_STORE = "state";
  const FENCE_STORE = "keyval";
  const FENCE_KEY = "__ai_system6_write_fence__";
  const OPEN_TIMEOUT_MS = 12_000;

  /**
   * @typedef {"projects"|"scraps"|"trashItems"|"chatFolders"|"chatFiles"
   *   |"projectReferences"|"imageAttachments"|"cities"|"bonsaiCities"
   *   |"transitPlans"|"nativeDocuments"|"keyval"} DeskStoreName
   * @typedef {DeskStoreName} StoreName
   * @typedef {{ store: StoreName, key: IDBValidKey }} ReadOp
   * @typedef {{ op: "put"|"delete"|"clear", store: StoreName, value?: unknown, key?: IDBValidKey }} WriteOp
   * @typedef {{ put: unknown } | { delete: true }} MutateResult
   * @typedef {{ ownerId: string, epoch: number, updatedAt?: number }} WriteFence
   * @typedef {{ keyPath: string | null, autoIncrement?: boolean, indexes?: Record<string, string> }} StoreSchema
   */

  /** @type {Readonly<Record<DeskStoreName, StoreSchema>>} */
  const SCHEMA = Object.freeze({
    projects: { keyPath: "id" },
    scraps: { keyPath: "id" },
    trashItems: { keyPath: null, autoIncrement: true },
    chatFolders: { keyPath: "id" },
    chatFiles: { keyPath: "id" },
    projectReferences: { keyPath: "id", indexes: { projectId: "projectId" } },
    imageAttachments: { keyPath: "id", indexes: { projectId: "projectId" } },
    cities: { keyPath: "id" },
    bonsaiCities: { keyPath: "id" },
    transitPlans: { keyPath: "id", indexes: { cityId: "cityId" } },
    nativeDocuments: { keyPath: "id" },
    keyval: { keyPath: null },
  });

  /** @type {DeskStoreName[]} */
  const STORE_NAMES = /** @type {DeskStoreName[]} */ (Object.keys(SCHEMA));

  /**
   * @param {string} code
   * @param {string} message
   * @returns {Error & { code: string }}
   */
  function portError(code, message) {
    const error = /** @type {Error & { code: string }} */ (new Error(message));
    error.code = code;
    return error;
  }

  /**
   * @template T
   * @param {IDBRequest<T>} request
   * @returns {Promise<T>}
   */
  function requestResult(request) {
    return new Promise((resolve, reject) => {
      request.addEventListener("success", () => resolve(request.result), { once: true });
      request.addEventListener("error", () => reject(request.error), { once: true });
    });
  }

  /**
   * @param {IDBTransaction} transaction
   * @returns {Promise<void>}
   */
  function transactionDone(transaction) {
    return new Promise((resolve, reject) => {
      transaction.addEventListener("complete", () => resolve(), { once: true });
      transaction.addEventListener("abort", () => reject(transaction.error || portError("STORAGE_ABORTED", "Storage transaction aborted.")), { once: true });
      transaction.addEventListener("error", () => reject(transaction.error || portError("STORAGE_FAILED", "Storage transaction failed.")), { once: true });
    });
  }

  /** @type {IDBDatabase | null} */
  let connection = null;
  /** @type {Promise<IDBDatabase> | null} */
  let opening = null;

  /**
   * @param {IDBDatabase} database
   */
  function createSchema(database) {
    for (const name of STORE_NAMES) {
      if (database.objectStoreNames.contains(name)) continue;
      const schema = SCHEMA[name];
      const store = schema.keyPath === null
        ? database.createObjectStore(name, schema.autoIncrement ? { autoIncrement: true } : undefined)
        : database.createObjectStore(name, { keyPath: schema.keyPath });
      for (const [indexName, keyPath] of Object.entries(schema.indexes || {})) {
        store.createIndex(indexName, keyPath, { unique: false });
      }
    }
  }

  /**
   * @returns {Promise<IDBDatabase>}
   */
  function openMain() {
    if (connection) return Promise.resolve(connection);
    if (opening) return opening;
    opening = new Promise((resolve, reject) => {
      let settled = false;
      const timer = setTimeout(() => {
        finish(portError("STORAGE_OPEN_TIMEOUT", "Opening the project store timed out."));
      }, OPEN_TIMEOUT_MS);
      /** @param {Error} error */
      function finish(error) {
        if (settled) return;
        settled = true;
        clearTimeout(timer);
        opening = null;
        reject(error);
      }
      let request;
      try {
        request = indexedDB.open(DATABASE_NAME, SCHEMA_VERSION);
      } catch (error) {
        finish(portError("STORAGE_UNAVAILABLE", String(error)));
        return;
      }
      request.onupgradeneeded = () => createSchema(request.result);
      request.onsuccess = () => {
        if (settled) {
          request.result.close();
          return;
        }
        settled = true;
        clearTimeout(timer);
        opening = null;
        connection = request.result;
        connection.onversionchange = () => {
          connection?.close();
          connection = null;
        };
        resolve(connection);
      };
      request.onerror = () => finish(portError("STORAGE_UNAVAILABLE", String(request.error || "open failed")));
      request.onblocked = () => finish(portError("STORAGE_BLOCKED", "The project store is held by another window."));
    });
    return opening;
  }

  /**
   * @param {readonly StoreName[]} names
   * @param {IDBTransactionMode} mode
   * @returns {Promise<IDBTransaction>}
   */
  async function transaction(names, mode) {
    const database = await openMain();
    const unique = [...new Set(names)];
    if (mode === "readwrite") {
      try {
        return database.transaction(unique, mode, { durability: "strict" });
      } catch {
        // WebKit has no durability option; the default readwrite transaction is durable there.
      }
    }
    return database.transaction(unique, mode);
  }

  /**
   * @param {StoreName} store
   * @param {IDBValidKey} key
   * @returns {Promise<unknown>}
   */
  async function get(store, key) {
    const tx = await transaction([store], "readonly");
    const done = transactionDone(tx);
    const value = await requestResult(tx.objectStore(store).get(key));
    await done;
    return value;
  }

  /**
   * @param {StoreName} store
   * @returns {Promise<unknown[]>}
   */
  async function getAll(store) {
    const tx = await transaction([store], "readonly");
    const done = transactionDone(tx);
    const values = await requestResult(tx.objectStore(store).getAll());
    await done;
    return values;
  }

  /**
   * @param {StoreName} store
   * @returns {Promise<IDBValidKey[]>}
   */
  async function keys(store) {
    const tx = await transaction([store], "readonly");
    const done = transactionDone(tx);
    const values = await requestResult(tx.objectStore(store).getAllKeys());
    await done;
    return values;
  }

  /**
   * @param {StoreName} store
   * @returns {Promise<number>}
   */
  async function count(store) {
    const tx = await transaction([store], "readonly");
    const done = transactionDone(tx);
    const value = await requestResult(tx.objectStore(store).count());
    await done;
    return value;
  }

  /**
   * @param {StoreName} store
   * @param {unknown} value
   * @returns {Promise<void>}
   */
  async function put(store, value) {
    const tx = await transaction([store], "readwrite");
    const done = transactionDone(tx);
    await requestResult(tx.objectStore(store).put(value));
    await done;
  }

  /**
   * @param {StoreName} store
   * @param {unknown} value
   * @param {IDBValidKey} key
   * @returns {Promise<void>}
   */
  async function putKeyed(store, value, key) {
    const tx = await transaction([store], "readwrite");
    const done = transactionDone(tx);
    await requestResult(tx.objectStore(store).put(value, key));
    await done;
  }

  /**
   * @param {StoreName} store
   * @param {IDBValidKey} key
   * @returns {Promise<void>}
   */
  async function remove(store, key) {
    const tx = await transaction([store], "readwrite");
    const done = transactionDone(tx);
    await requestResult(tx.objectStore(store).delete(key));
    await done;
  }

  /**
   * @param {StoreName} store
   * @returns {Promise<void>}
   */
  async function clear(store) {
    const tx = await transaction([store], "readwrite");
    const done = transactionDone(tx);
    await requestResult(tx.objectStore(store).clear());
    await done;
  }

  /**
   * Reads many keys in one transaction. Every request is issued before the
   * first await, so WebKit cannot close the transaction under the reads.
   * @param {ReadOp[]} ops
   * @returns {Promise<Array<{ op: ReadOp, ok: boolean, value?: unknown }>>}
   */
  async function readBatch(ops) {
    if (!ops.length) return [];
    const tx = await transaction(ops.map((op) => op.store), "readonly");
    const done = transactionDone(tx);
    const results = ops.map((op) => requestResult(tx.objectStore(op.store).get(op.key))
      .then((value) => ({ op, ok: true, value }))
      .catch(() => ({ op, ok: false })));
    const values = await Promise.all(results);
    await done;
    return values;
  }

  /**
   * @param {StoreName[]} stores
   * @returns {Promise<Record<string, unknown[]>>}
   */
  async function readAllBatch(stores) {
    const tx = await transaction(stores, "readonly");
    const done = transactionDone(tx);
    /** @type {Record<string, unknown[]>} */
    const result = {};
    const reads = stores.map((store) => requestResult(tx.objectStore(store).getAll())
      .then((values) => { result[store] = values; }));
    await Promise.all(reads);
    await done;
    return result;
  }

  /**
   * Values and keys for several stores from one readonly transaction, so a boot
   * snapshot cannot see two different instants of the desk.
   * @param {StoreName[]} stores
   * @returns {Promise<Record<string, { values: unknown[], keys: IDBValidKey[] }>>}
   */
  async function readSnapshot(stores) {
    const tx = await transaction(stores, "readonly");
    const done = transactionDone(tx);
    /** @type {Record<string, { values: unknown[], keys: IDBValidKey[] }>} */
    const result = {};
    const reads = stores.map((store) => {
      const objectStore = tx.objectStore(store);
      const values = requestResult(objectStore.getAll());
      const keys = requestResult(objectStore.getAllKeys());
      return Promise.all([values, keys]).then(([valueList, keyList]) => {
        result[store] = { values: valueList, keys: keyList };
      });
    });
    await Promise.all(reads);
    await done;
    return result;
  }

  /**
   * @param {StoreName[]} stores
   * @returns {Promise<Record<string, IDBValidKey[]>>}
   */
  async function keysBatch(stores) {
    const tx = await transaction(stores, "readonly");
    const done = transactionDone(tx);
    /** @type {Record<string, IDBValidKey[]>} */
    const result = {};
    const reads = stores.map((store) => requestResult(tx.objectStore(store).getAllKeys())
      .then((values) => { result[store] = values; }));
    await Promise.all(reads);
    await done;
    return result;
  }

  /**
   * @param {unknown} current
   * @param {WriteFence | undefined} expected
   */
  function fenceMatches(current, expected) {
    const fence = /** @type {WriteFence | null | undefined} */ (current);
    if (!fence || !fence.ownerId) return false;
    return fence.ownerId === expected?.ownerId
      && Number(fence.epoch) === Number(expected?.epoch);
  }

  /**
   * Applies writes in one durable transaction. With `expectFence`, the fence
   * row is read in the same transaction and the whole transaction aborts when
   * this window has lost it — writes never land from a stale window.
   * @param {WriteOp[]} ops
   * @param {{ expectFence?: WriteFence }} [options]
   * @returns {Promise<void>}
   */
  async function writeBatch(ops, options = {}) {
    if (!ops.length && !options.expectFence) return;
    const names = /** @type {StoreName[]} */ (ops.map((op) => op.store));
    if (options.expectFence) names.push(FENCE_STORE);
    const tx = await transaction(names, "readwrite");
    const done = transactionDone(tx);
    const fenceRequest = options.expectFence
      ? tx.objectStore(FENCE_STORE).get(FENCE_KEY)
      : null;
    const writes = ops.map((op) => {
      const store = tx.objectStore(op.store);
      if (op.op === "put") {
        return op.key === undefined
          ? requestResult(store.put(op.value))
          : requestResult(store.put(op.value, op.key));
      }
      if (op.op === "delete") {
        // A delete without a key is a caller bug: the schema has no implicit key.
        if (op.key === undefined) return Promise.reject(portError("STORAGE_INVALID_OP", "delete needs a key"));
        return requestResult(store.delete(op.key));
      }
      return requestResult(store.clear());
    });
    try {
      if (fenceRequest && options.expectFence) {
        const current = await requestResult(fenceRequest);
        if (!fenceMatches(current, options.expectFence)) {
          throw portError("STALE_WRITE_FENCE", "This window's persistent write fence is stale.");
        }
      }
      await Promise.all(writes);
      await done;
    } catch (error) {
      try { tx.abort(); } catch {}
      await done.catch(() => {});
      throw error;
    }
  }

  /**
   * Read-modify-write with a synchronous decision, so two windows cannot
   * interleave between the read and the write. `decide` returns
   * `{ put }`, `{ delete: true }`, or null to leave the row alone.
   * @param {StoreName} store
   * @param {IDBValidKey} key
   * @param {(current: unknown) => MutateResult | null} decide
   * @returns {Promise<MutateResult | null>}
   */
  async function mutate(store, key, decide) {
    const tx = await transaction([store], "readwrite");
    const done = transactionDone(tx);
    const objectStore = tx.objectStore(store);
    try {
      const current = await requestResult(objectStore.get(key));
      const decision = decide(current);
      if (decision) {
        if ("put" in decision) {
          await requestResult(SCHEMA[store].keyPath === null
            ? objectStore.put(decision.put, key)
            : objectStore.put(decision.put));
        } else {
          await requestResult(objectStore.delete(key));
        }
      }
      await done;
      return decision;
    } catch (error) {
      try { tx.abort(); } catch {}
      await done.catch(() => {});
      throw error;
    }
  }

  /**
   * Batched compare-and-set: one readwrite transaction, every read issued up
   * front, then one synchronous decision per row, then the writes. `decide`
   * sees the stored value (or undefined) and returns what to write, what to
   * delete, or null to leave the row alone. `abortIf` runs after all decisions;
   * returning an error aborts the whole transaction, so a save that found one
   * conflicting record writes none of them.
   * An op without `decide` is a plain write of `value` at `key` and needs no
   * read; an op with `decide` reads first. Both go out in one transaction.
   * @param {Array<{ store: StoreName, key?: IDBValidKey, value?: unknown, decide?: (current: unknown) => MutateResult | null }>} ops
   * @param {{ expectFence?: WriteFence, abortIf?: () => Error | null }} [options]
   * @returns {Promise<Array<MutateResult | null>>}
   */
  async function mutateBatch(ops, options = {}) {
    if (!ops.length && !options.expectFence) return [];
    const names = /** @type {StoreName[]} */ (ops.map((op) => op.store));
    if (options.expectFence) names.push(FENCE_STORE);
    const tx = await transaction(names, "readwrite");
    const done = transactionDone(tx);
    try {
      const fenceRequest = options.expectFence
        ? tx.objectStore(FENCE_STORE).get(FENCE_KEY)
        : null;
      // Every read is issued before the first await, so the transaction stays
      // active on WebKit; the writes follow the same turn the reads resolve in.
      const reads = ops.map((op) => (op.decide
        ? requestResult(tx.objectStore(op.store).get(/** @type {IDBValidKey} */ (op.key)))
        : Promise.resolve(undefined)));
      // A plain write needs no read; the fence read above is still in the same
      // transaction, so a stale window's whole batch aborts.
      if (fenceRequest && options.expectFence) {
        const current = await requestResult(fenceRequest);
        if (!fenceMatches(current, options.expectFence)) {
          throw portError("STALE_WRITE_FENCE", "This window's persistent write fence is stale.");
        }
      }
      const values = await Promise.all(reads);
      /** @type {Array<MutateResult | null>} */
      const decisions = [];
      ops.forEach((op, index) => decisions.push(op.decide ? op.decide(values[index]) : { put: op.value }));
      const failure = options.abortIf?.();
      if (failure) throw failure;
      /** @type {Promise<unknown>[]} */
      const writes = [];
      ops.forEach((op, index) => {
        const decision = decisions[index];
        if (!decision) return;
        const store = tx.objectStore(op.store);
        if ("put" in decision) {
          writes.push(SCHEMA[op.store].keyPath === null
            ? requestResult(store.put(decision.put, /** @type {IDBValidKey} */ (op.key)))
            : requestResult(store.put(decision.put)));
        } else {
          writes.push(requestResult(store.delete(/** @type {IDBValidKey} */ (op.key))));
        }
      });
      await Promise.all(writes);
      await done;
      return decisions;
    } catch (error) {
      try { tx.abort(); } catch {}
      await done.catch(() => {});
      throw error;
    }
  }

  /**
   * @param {StoreName} store
   * @param {string} indexName
   * @param {IDBValidKey} key
   * @returns {Promise<unknown[]>}
   */
  async function indexAll(store, indexName, key) {
    const tx = await transaction([store], "readonly");
    const done = transactionDone(tx);
    const values = await requestResult(tx.objectStore(store).index(indexName).getAll(key));
    await done;
    return values;
  }

  /**
   * @returns {Promise<DeskStoreName[]>}
   */
  async function storeNames() {
    const database = await openMain();
    return /** @type {DeskStoreName[]} */ ([...database.objectStoreNames]);
  }

  /**
   * @returns {Promise<{ ok: boolean, kind: string, name: string, version: number, stores: string[] }>}
   */
  async function health() {
    const database = await openMain();
    return {
      ok: true,
      kind: "web",
      name: database.name,
      version: database.version,
      stores: [...database.objectStoreNames],
    };
  }

  // Extracted app state: its own database, keyed [groupId, key]. It is not the
  // abandoned database, so it keeps its name; it is still reached only here.
  /** @type {IDBDatabase | null} */
  let stateConnection = null;
  /** @type {Promise<IDBDatabase> | null} */
  let stateOpening = null;

  function close() {
    connection?.close();
    connection = null;
    stateConnection?.close();
    stateConnection = null;
  }

  /**
   * @param {string} name
   * @returns {Promise<void>}
   */
  function deleteDatabase(name) {
    return new Promise((resolve, reject) => {
      const request = indexedDB.deleteDatabase(name);
      request.onsuccess = () => resolve();
      request.onerror = () => reject(portError("STORAGE_ERASE_FAILED", String(request.error || "erase failed")));
      request.onblocked = () => reject(portError("STORAGE_BLOCKED", "The store is held by another window."));
    });
  }

  /** @returns {boolean} Whether this environment has IndexedDB at all. */
  function available() {
    return typeof indexedDB !== "undefined";
  }

  /** @returns {Promise<void>} */
  async function eraseAll() {
    // The system reset wipes the project disk only; extracted-app state has
    // its own life, as it had before the port.
    close();
    await deleteDatabase(DATABASE_NAME);
    await openMain();
  }

  /** @returns {Promise<IDBDatabase>} */
  function openAppState() {
    if (stateConnection) return Promise.resolve(stateConnection);
    if (stateOpening) return stateOpening;
    stateOpening = new Promise((resolve, reject) => {
      let request;
      try {
        request = indexedDB.open(APP_STATE_DATABASE, 1);
      } catch (error) {
        reject(portError("STORAGE_UNAVAILABLE", String(error)));
        return;
      }
      request.onupgradeneeded = () => {
        if (!request.result.objectStoreNames.contains(APP_STATE_STORE)) {
          request.result.createObjectStore(APP_STATE_STORE);
        }
      };
      request.onsuccess = () => {
        stateOpening = null;
        stateConnection = request.result;
        stateConnection.onversionchange = () => {
          stateConnection?.close();
          stateConnection = null;
        };
        resolve(stateConnection);
      };
      request.onerror = () => reject(portError("STORAGE_UNAVAILABLE", String(request.error || "open failed")));
      request.onblocked = () => reject(portError("STORAGE_BLOCKED", "The app state store is held by another window."));
    });
    return stateOpening;
  }

  /**
   * @param {string} groupId
   * @param {string} key
   * @returns {Promise<unknown>}
   */
  async function appStateGet(groupId, key) {
    const database = await openAppState();
    const tx = database.transaction(APP_STATE_STORE, "readonly");
    const done = transactionDone(tx);
    const value = await requestResult(tx.objectStore(APP_STATE_STORE).get([groupId, key]));
    await done;
    return value;
  }

  /**
   * @param {string} groupId
   * @param {string} key
   * @param {unknown} value
   * @returns {Promise<void>}
   */
  async function appStatePut(groupId, key, value) {
    const database = await openAppState();
    const tx = database.transaction(APP_STATE_STORE, "readwrite");
    const done = transactionDone(tx);
    await requestResult(tx.objectStore(APP_STATE_STORE).put(value, [groupId, key]));
    await done;
  }

  /**
   * @param {string} groupId
   * @param {string[]} keys
   * @returns {Promise<Record<string, unknown>>}
   */
  async function appStateGetMany(groupId, keys) {
    if (!keys.length) return {};
    const database = await openAppState();
    const tx = database.transaction(APP_STATE_STORE, "readonly");
    const done = transactionDone(tx);
    const store = tx.objectStore(APP_STATE_STORE);
    const reads = keys.map((key) => requestResult(store.get([groupId, key])));
    const values = await Promise.all(reads);
    await done;
    return Object.fromEntries(keys.map((key, index) => [key, values[index]]));
  }

  /**
   * @param {string} groupId
   * @returns {Promise<string[]>}
   */
  async function appStateKeys(groupId) {
    const database = await openAppState();
    const tx = database.transaction(APP_STATE_STORE, "readonly");
    const done = transactionDone(tx);
    const keys = await requestResult(tx.objectStore(APP_STATE_STORE).getAllKeys());
    await done;
    return keys
      .filter((key) => Array.isArray(key))
      .map((key) => /** @type {unknown[]} */ (key))
      .filter((key) => key[0] === groupId)
      .map((key) => String(key[1]));
  }

  /**
   * One transaction for a group's multi-key write (a save plus its index).
   * @param {string} groupId
   * @param {Array<{ key: string, value: unknown }>} entries
   * @returns {Promise<void>}
   */
  async function appStatePutMany(groupId, entries) {
    if (!entries.length) return;
    const database = await openAppState();
    const tx = database.transaction(APP_STATE_STORE, "readwrite");
    const done = transactionDone(tx);
    const store = tx.objectStore(APP_STATE_STORE);
    const writes = entries.map((entry) => requestResult(store.put(entry.value, [groupId, entry.key])));
    await Promise.all(writes);
    await done;
  }

  /**
   * Read-only look at a database an extracted app kept before extraction. The
   * database is never created and nothing is written; undefined means absent.
   * @param {{ db: string, store: string, record: IDBValidKey }} source
   * @returns {Promise<unknown>}
   */
  function legacyAppRecord(source) {
    return new Promise((resolve) => {
      let request;
      try {
        request = indexedDB.open(source.db);
      } catch {
        resolve(undefined);
        return;
      }
      request.onupgradeneeded = () => {
        try { request.transaction?.abort(); } catch {}
      };
      request.onerror = () => resolve(undefined);
      request.onblocked = () => resolve(undefined);
      request.onsuccess = () => {
        const database = request.result;
        try {
          if (!database.objectStoreNames.contains(source.store)) {
            database.close();
            resolve(undefined);
            return;
          }
          const get = database.transaction(source.store, "readonly").objectStore(source.store).get(source.record);
          get.onsuccess = () => { database.close(); resolve(get.result ?? undefined); };
          get.onerror = () => { database.close(); resolve(undefined); };
        } catch {
          database.close();
          resolve(undefined);
        }
      };
    });
  }

  /**
   * @param {string} name
   * @returns {Promise<boolean>}
   */
  async function legacyAppDatabaseExists(name) {
    if (typeof indexedDB.databases !== "function") return true;
    try {
      return (await indexedDB.databases()).some((entry) => entry?.name === name);
    } catch {
      return true;
    }
  }

  /**
   * @param {string} groupId
   * @param {string} key
   * @returns {Promise<void>}
   */
  async function appStateDelete(groupId, key) {
    const database = await openAppState();
    const tx = database.transaction(APP_STATE_STORE, "readwrite");
    const done = transactionDone(tx);
    await requestResult(tx.objectStore(APP_STATE_STORE).delete([groupId, key]));
    await done;
  }

  /**
   * @param {string} projectId
   * @returns {Promise<unknown[]>}
   */
  function referencesForProject(projectId) {
    return indexAll("projectReferences", "projectId", projectId);
  }

  /**
   * @param {string} cityId
   * @returns {Promise<unknown[]>}
   */
  function transitPlansForCity(cityId) {
    return indexAll("transitPlans", "cityId", cityId);
  }

  /**
   * @param {string} projectId
   * @returns {Promise<unknown[]>}
   */
  function imageAttachmentsForProject(projectId) {
    return indexAll("imageAttachments", "projectId", projectId);
  }

  const webPort = Object.freeze({
    kind: "web",
    databaseName: DATABASE_NAME,
    available,
    schemaVersion: SCHEMA_VERSION,
    open: () => openMain().then(() => undefined),
    close,
    get,
    getAll,
    keys,
    count,
    put,
    putKeyed,
    delete: remove,
    clear,
    readBatch,
    readAllBatch,
    keysBatch,
    readSnapshot,
    writeBatch,
    mutate,
    mutateBatch,
    stores: storeNames,
    health,
    eraseAll,
    fenceKey: FENCE_KEY,
    referencesForProject,
    transitPlansForCity,
    imageAttachmentsForProject,
    appState: Object.freeze({
      get: appStateGet,
      getMany: appStateGetMany,
      keys: appStateKeys,
      put: appStatePut,
      putMany: appStatePutMany,
      delete: appStateDelete,
    }),
    legacyAppRecord,
    legacyAppDatabaseExists,
  });

  // P1b: OS 26 shell injects AISystem6NativeShell.storage = { ready: true }.
  // The Apple adapter talks to /api/storage/* on the ais6:// origin (no IDB).
  /**
   * @param {{ ready?: boolean, endpoint?: string }} bridge
   */
  function createAppleStoragePort(bridge) {
    const endpoint = String(bridge?.endpoint || "/api/storage").replace(/\/$/, "");
    // WKURLSchemeHandler on ais6:// is MainActor-serial; concurrent fetch from
    // Promise.all can wedge the scheme task sink and freeze boot (Sad Mac on
    // advertise, tick5/tick6). One in-flight request at a time.
    /** @type {Promise<unknown>} */
    let storageGate = Promise.resolve();

    /**
     * @template T
     * @param {() => Promise<T>} work
     * @returns {Promise<T>}
     */
    function enqueueStorage(work) {
      const run = storageGate.then(work, work);
      storageGate = run.then(() => undefined, () => undefined);
      return run;
    }

    /**
     * @param {string} op
     * @param {Record<string, unknown>} [fields]
     */
    function storageOp(op, fields = {}) {
      return enqueueStorage(async () => {
        // Custom-scheme fetch can hang forever on a wedged WKURLSchemeTask; cap
        // each round trip so boot's write-lease / desk timeouts can still fire.
        const controller = typeof AbortController === "function" ? new AbortController() : null;
        const timeoutId = controller
          ? setTimeout(() => controller.abort(), 4000)
          : null;
        let response;
        try {
          response = await window.AISystem6ApiOrigin.fetch(`${endpoint}/op`, {
            method: "POST",
            headers: { "Content-Type": "application/json", Accept: "application/json" },
            body: JSON.stringify({ op, ...fields }),
            signal: controller?.signal,
          });
        } catch (error) {
          const name = error instanceof Error ? error.name : "";
          const message = error instanceof Error ? error.message : String(error);
          throw portError(
            "STORAGE_TIMEOUT",
            `Native storage ${op} failed (${name === "AbortError" ? "timeout" : (message || "network")}).`,
          );
        } finally {
          if (timeoutId) clearTimeout(timeoutId);
        }
        const json = /** @type {Record<string, unknown>} */ (await response.json().catch(() => ({})));
        if (!response.ok || json?.ok === false) {
          throw portError(
            String(json?.code || "STORAGE_FAILED"),
            String(json?.error || `Native storage ${op} failed (${response.status}).`),
          );
        }
        return json;
      });
    }

    /**
     * @param {string} store
     * @param {unknown} value
     * @param {IDBValidKey} [key]
     * @returns {string}
     */
    function recordKey(store, value, key) {
      if (key !== undefined && key !== null) return String(key);
      const schema = SCHEMA[/** @type {DeskStoreName} */ (store)];
      const record = value && typeof value === "object" ? /** @type {Record<string, unknown>} */ (value) : null;
      if (schema?.keyPath && record && record[schema.keyPath] != null) {
        return String(record[schema.keyPath]);
      }
      throw portError("INVALID_KEY", `No key for store ${store}.`);
    }

    /**
     * @param {unknown} current
     * @param {WriteFence | undefined} expected
     * @returns {boolean}
     */
    function fenceMatches(current, expected) {
      const fence = /** @type {{ ownerId?: string, epoch?: number } | null | undefined} */ (current);
      if (!fence || !fence.ownerId) return false;
      return fence.ownerId === expected?.ownerId
        && Number(fence.epoch) === Number(expected?.epoch);
    }

    /**
     * @param {string} store
     * @param {IDBValidKey} key
     * @returns {Promise<unknown>}
     */
    async function get(store, key) {
      const json = await storageOp("get", { store, key: String(key) });
      // Native API uses JSON null for a miss; the web port uses undefined.
      if (json.value === undefined || json.value === null) return undefined;
      return json.value;
    }
    /**
     * @param {string} store
     * @returns {Promise<unknown[]>}
     */
    async function getAll(store) {
      const json = await storageOp("getAll", { store });
      return Array.isArray(json.values) ? json.values : [];
    }
    /**
     * @param {string} store
     * @returns {Promise<string[]>}
     */
    async function keys(store) {
      const json = await storageOp("keys", { store });
      return Array.isArray(json.keys) ? json.keys : [];
    }
    /**
     * @param {string} store
     * @returns {Promise<number>}
     */
    async function count(store) {
      return (await keys(store)).length;
    }
    /**
     * @param {string} store
     * @param {unknown} value
     * @returns {Promise<void>}
     */
    async function put(store, value) {
      await storageOp("put", { store, key: recordKey(store, value), value });
    }
    /**
     * @param {string} store
     * @param {unknown} value
     * @param {IDBValidKey} key
     * @returns {Promise<void>}
     */
    async function putKeyed(store, value, key) {
      await storageOp("put", { store, key: String(key), value });
    }
    /**
     * @param {string} store
     * @param {IDBValidKey} key
     * @returns {Promise<void>}
     */
    async function remove(store, key) {
      await storageOp("delete", { store, key: String(key) });
    }
    /**
     * @param {string} store
     * @returns {Promise<void>}
     */
    async function clear(store) {
      await storageOp("clear", { store });
    }
    /**
     * @param {Array<{ store: string, key: IDBValidKey }>} ops
     * @returns {Promise<Array<{ op: unknown, ok: boolean, value?: unknown, error?: unknown }>>}
     */
    async function readBatch(ops) {
      const out = [];
      for (const op of ops || []) {
        try {
          out.push({ op, ok: true, value: await get(op.store, op.key) });
        } catch (error) {
          out.push({ op, ok: false, error });
        }
      }
      return out;
    }
    /**
     * @param {string[]} stores
     * @returns {Promise<Record<string, unknown[]>>}
     */
    async function readAllBatch(stores) {
      /** @type {Record<string, unknown[]>} */
      const out = {};
      for (const store of stores || []) out[store] = await getAll(store);
      return out;
    }
    /**
     * @param {string[]} stores
     * @returns {Promise<Record<string, string[]>>}
     */
    async function keysBatch(stores) {
      /** @type {Record<string, string[]>} */
      const out = {};
      for (const store of stores || []) out[store] = await keys(store);
      return out;
    }
    /**
     * @param {string[]} stores
     * @returns {Promise<Record<string, { values: unknown[], keys: string[] }>>}
     */
    async function readSnapshot(stores) {
      // getAll already walks keys in order on the native side — one round trip
      // per store, and the storageGate keeps those trips from overlapping.
      /** @type {Record<string, { values: unknown[], keys: string[] }>} */
      const out = {};
      for (const store of stores || []) {
        const storeKeys = await keys(store);
        const values = await getAll(store);
        out[store] = { values, keys: storeKeys };
      }
      return out;
    }
    /**
     * @param {Array<{ op: string, store: string, key?: IDBValidKey, value?: unknown }>} ops
     * @param {{ expectFence?: WriteFence }} [options]
     * @returns {Promise<void>}
     */
    async function writeBatch(ops, options = {}) {
      if (options.expectFence) {
        const current = await get("keyval", FENCE_KEY);
        if (!fenceMatches(current, options.expectFence)) {
          throw portError("STALE_WRITE_FENCE", "This window's persistent write fence is stale.");
        }
      }
      for (const op of ops || []) {
        if (op.op === "clear") await clear(op.store);
        else if (op.op === "delete") await remove(op.store, /** @type {IDBValidKey} */ (op.key));
        else if (op.op === "put") {
          if (op.key !== undefined) await putKeyed(op.store, op.value, /** @type {IDBValidKey} */ (op.key));
          else await put(op.store, op.value);
        }
      }
    }
    /**
     * @param {string} store
     * @param {IDBValidKey} key
     * @param {(current: unknown) => { put: unknown } | { delete: true } | null} fn
     * @returns {Promise<{ put: unknown } | { delete: true } | null>}
     */
    async function mutate(store, key, fn) {
      const current = await get(store, key);
      const decision = fn(current);
      if (!decision) return null;
      if ("delete" in decision && decision.delete) await remove(store, key);
      else if ("put" in decision) {
        if (SCHEMA[/** @type {DeskStoreName} */ (store)]?.keyPath) await put(store, decision.put);
        else await putKeyed(store, decision.put, key);
      }
      return decision;
    }
    /**
     * @param {Array<{ store: string, key?: IDBValidKey, value?: unknown, decide?: (current: unknown) => { put: unknown } | { delete: true } | null, fn?: (current: unknown) => { put: unknown } | { delete: true } | null }>} ops
     * @param {{ expectFence?: WriteFence, abortIf?: () => Error | null }} [options]
     * @returns {Promise<Array<{ put: unknown } | { delete: true } | null>>}
     */
    async function mutateBatch(ops, options = {}) {
      if (!ops?.length && !options.expectFence) return [];
      if (options.expectFence) {
        const current = await get("keyval", FENCE_KEY);
        if (!fenceMatches(current, options.expectFence)) {
          throw portError("STALE_WRITE_FENCE", "This window's persistent write fence is stale.");
        }
      }
      // Read every row first (decide is sync), then abortIf, then write — matches
      // the web adapter's shape so a refused save does not leave partial puts.
      /** @type {unknown[]} */
      const currents = [];
      for (const op of ops || []) currents.push(await get(op.store, /** @type {IDBValidKey} */ (op.key)));
      /** @type {Array<{ put: unknown } | { delete: true } | null>} */
      const decisions = [];
      (ops || []).forEach((op, index) => {
        const decide = op.decide || op.fn;
        decisions.push(typeof decide === "function" ? decide(currents[index]) : (op.value !== undefined ? { put: op.value } : null));
      });
      if (typeof options.abortIf === "function") {
        const refuse = options.abortIf();
        if (refuse) throw refuse;
      }
      for (let index = 0; index < (ops || []).length; index += 1) {
        const op = ops[index];
        const decision = decisions[index];
        if (!op || !decision) continue;
        if ("delete" in decision && decision.delete) await remove(op.store, /** @type {IDBValidKey} */ (op.key));
        else if ("put" in decision) {
          if (SCHEMA[/** @type {DeskStoreName} */ (op.store)]?.keyPath) await put(op.store, decision.put);
          else await putKeyed(op.store, decision.put, /** @type {IDBValidKey} */ (op.key));
        }
      }
      return decisions;
    }
    /**
     * @param {string} store
     * @param {string} indexName
     * @param {unknown} value
     * @returns {Promise<unknown[]>}
     */
    async function indexAll(store, indexName, value) {
      const all = await getAll(store);
      return all.filter((row) => row && typeof row === "object" && (/** @type {Record<string, unknown>} */ (row))[indexName] === value);
    }
    /**
     * @param {string} groupId
     * @param {string} key
     * @returns {string}
     */
    const appStatePrefix = (groupId, key) => `appState:${groupId}:${key}`;
    const appState = Object.freeze({
      /**
       * @param {string} groupId
       * @param {string} key
       * @returns {Promise<unknown>}
       */
      async get(groupId, key) {
        return get("keyval", appStatePrefix(groupId, key));
      },
      /**
       * @param {string} groupId
       * @param {string[]} keysList
       * @returns {Promise<Record<string, unknown>>}
       */
      async getMany(groupId, keysList) {
        if (!keysList?.length) return {};
        const values = await Promise.all(
          keysList.map((key) => get("keyval", appStatePrefix(groupId, key))),
        );
        return Object.fromEntries(keysList.map((key, index) => [key, values[index]]));
      },
      /**
       * @param {string} groupId
       * @returns {Promise<string[]>}
       */
      async keys(groupId) {
        const prefix = `appState:${groupId}:`;
        return (await keys("keyval"))
          .filter((k) => String(k).startsWith(prefix))
          .map((k) => String(k).slice(prefix.length));
      },
      /**
       * @param {string} groupId
       * @param {string} key
       * @param {unknown} value
       * @returns {Promise<void>}
       */
      async put(groupId, key, value) {
        await putKeyed("keyval", value, appStatePrefix(groupId, key));
      },
      /**
       * @param {string} groupId
       * @param {Array<{ key: string, value: unknown }>} entries
       * @returns {Promise<void>}
       */
      async putMany(groupId, entries) {
        for (const entry of entries || []) {
          if (!entry || entry.key === undefined) continue;
          await putKeyed("keyval", entry.value, appStatePrefix(groupId, entry.key));
        }
      },
      /**
       * @param {string} groupId
       * @param {string} key
       * @returns {Promise<void>}
       */
      async delete(groupId, key) {
        await remove("keyval", appStatePrefix(groupId, key));
      },
    });

    return Object.freeze({
      kind: "apple",
      databaseName: "apple-native-primary",
      available: () => true,
      schemaVersion: SCHEMA_VERSION,
      open: async () => undefined,
      close() {},
      get,
      getAll,
      keys,
      count,
      put,
      putKeyed,
      delete: remove,
      clear,
      readBatch,
      readAllBatch,
      keysBatch,
      readSnapshot,
      writeBatch,
      mutate,
      mutateBatch,
      stores: async () => STORE_NAMES.slice(),
      health: async () => enqueueStorage(async () => {
        const controller = typeof AbortController === "function" ? new AbortController() : null;
        const timeoutId = controller ? setTimeout(() => controller.abort(), 4000) : null;
        try {
          const response = await window.AISystem6ApiOrigin.fetch(`${endpoint}/health`, {
            headers: { Accept: "application/json" },
            signal: controller?.signal,
          });
          const json = /** @type {Record<string, unknown>} */ (await response.json().catch(() => ({})));
          return {
            ok: Boolean(json?.ready ?? json?.ok),
            kind: "apple",
            name: "apple-native-primary",
            version: SCHEMA_VERSION,
            stores: Array.isArray(json?.stores) ? json.stores : STORE_NAMES.slice(),
          };
        } catch {
          return {
            ok: false,
            kind: "apple",
            name: "apple-native-primary",
            version: SCHEMA_VERSION,
            stores: STORE_NAMES.slice(),
          };
        } finally {
          if (timeoutId) clearTimeout(timeoutId);
        }
      }),
      eraseAll: async () => { await storageOp("eraseAll"); },
      fenceKey: FENCE_KEY,
      referencesForProject: (/** @type {string} */ projectId) => indexAll("projectReferences", "projectId", projectId),
      transitPlansForCity: (/** @type {string} */ cityId) => indexAll("transitPlans", "cityId", cityId),
      imageAttachmentsForProject: (/** @type {string} */ projectId) => indexAll("imageAttachments", "projectId", projectId),
      appState,
      legacyAppRecord: async () => undefined,
      legacyAppDatabaseExists: async () => false,
    });
  }

  const nativeShell = typeof window !== "undefined" ? (window.AISystem6NativeShell || window.AISystem6ShellNative) : null;
  const nativeBridge = nativeShell?.storage;
  // The Apple adapter mirrors the Web adapter's surface; the d.ts is the
  // authority for callers, so the union is cast at the one boundary.
  return /** @type {DeskStoragePort} */ (
    nativeBridge?.ready === true ? createAppleStoragePort(nativeBridge) : webPort
  );
})();