// The storage port's own contract: one fresh database, CRUD, batches, the
// write-fence transaction, mutate, index reads, app state and erase — through
// the public boundary only. The fake is the port's smallest audience; the real
// IndexedDB is exercised when desk callers move over.

import vm from "node:vm";
import { installHttpApiOrigin } from "../helpers/api-origin-port.mjs";
import { installTrBridge } from "../helpers/i18n-bridge.mjs";
import { codeOnly, createFeatureTest, read } from "../helpers/feature-test-harness.mjs";
import { createFakeIndexedDB } from "../helpers/fake-idb.mjs";

const test = createFeatureTest("storage-port");
const fake = createFakeIndexedDB();
const context = vm.createContext({
  window: {},
  indexedDB: fake.indexedDB,
  setTimeout,
  clearTimeout,
  DOMException,
  console,
})
installTrBridge(context);;
vm.runInContext(read("app/core/storage-port.js"), context);
const port = context.window.AISystem6StoragePort;

test.assert(port.kind === "web", "the web adapter is the default kind");
test.assert(port.available() === true, "the adapter reports IndexedDB availability");
await port.open();
const health = await port.health();
test.assert(health.name === "ai-system-6-store" && health.version === 1, "a fresh profile opens ai-system-6-store version 1");
test.assert(
  health.stores.length === 12
  && ["projects", "scraps", "trashItems", "chatFolders", "chatFiles", "projectReferences", "imageAttachments",
    "cities", "bonsaiCities", "transitPlans", "nativeDocuments", "keyval"].every((store) => health.stores.includes(store)),
  "the schema has every store the desk uses",
);

// Plain records: key-path store and out-of-line keyval store.
await port.put("projects", { id: "p1", name: "First" });
await port.putKeyed("keyval", { theme: "classic" }, "settings");
test.assert((await port.get("projects", "p1"))?.name === "First", "put/get round-trips a key-path record");
test.assert((await port.get("keyval", "settings"))?.theme === "classic", "putKeyed/get round-trips an out-of-line key");
test.assert((await port.getAll("projects")).length === 1, "getAll returns the store");
test.assert((await port.keys("projects")).join() === "p1", "keys returns the primary keys");
test.assert((await port.count("projects")) === 1, "count answers the store size");

// Batches: all requests are issued before the first await.
const batch = await port.readBatch([
  { store: "projects", key: "p1" },
  { store: "projects", key: "missing" },
]);
test.assert(
  batch[0]?.ok === true && batch[0]?.value?.name === "First" && batch[1]?.ok === true && batch[1]?.value === undefined,
  "readBatch reads hits and misses in one transaction",
);
const all = await port.readAllBatch(["projects", "keyval"]);
test.assert(all.projects?.length === 1 && all.keyval?.length === 1, "readAllBatch returns every requested store");
const keys = await port.keysBatch(["projects", "scraps"]);
test.assert(keys.projects?.join() === "p1" && keys.scraps?.length === 0, "keysBatch returns keys per store");

const snapshot = await port.readSnapshot(["projects", "scraps"]);
test.assert(
  snapshot.projects?.values.length === 1 && snapshot.projects?.keys.join() === "p1" && snapshot.scraps?.values.length === 0,
  "readSnapshot returns values and keys from one transaction",
);

// Index reads are named, not an escape hatch.
await port.put("projectReferences", { id: "r1", projectId: "p1" });
await port.put("projectReferences", { id: "r2", projectId: "p2" });
const refs = await port.referencesForProject("p1");
test.assert(refs.length === 1 && refs[0]?.id === "r1", "referencesForProject reads the projectId index");
await port.put("transitPlans", { id: "plan", cityId: "c1" });
test.assert((await port.transitPlansForCity("c1")).length === 1, "transitPlansForCity reads the cityId index");
await port.put("imageAttachments", { id: "img", projectId: "p1" });
test.assert((await port.imageAttachmentsForProject("p1")).length === 1, "imageAttachmentsForProject reads its index");

// Mutate: one transaction, a synchronous decision.
await port.putKeyed("keyval", 1, "counter");
const incremented = await port.mutate("keyval", "counter", (current) => ({ put: Number(current) + 1 }));
test.assert(incremented?.put === 2 && (await port.get("keyval", "counter")) === 2, "mutate reads, decides and writes in one transaction");
test.assert((await port.mutate("keyval", "counter", () => null)) === null && (await port.get("keyval", "counter")) === 2, "mutate with null leaves the row");

// Batched compare-and-set: one transaction, decisions after every read, and an
// abortIf that refuses the whole save when any row moved.
await port.put("projects", { id: "cas", name: "base" });
const cas = await port.mutateBatch([
  { store: "projects", key: "cas", decide: (current) => ({ put: { ...current, name: "next" } }) },
  { store: "keyval", key: "cas-marker", decide: () => null },
]);
test.assert(cas[0]?.put?.name === "next" && (await port.get("projects", "cas"))?.name === "next", "mutateBatch writes after deciding on the stored value");
let refused = null;
try {
  await port.mutateBatch([
    { store: "projects", key: "cas", decide: () => ({ put: { id: "cas", name: "should-not-land" } }) },
    { store: "projects", key: "other", decide: () => ({ put: { id: "other", name: "should-not-land" } }) },
  ], { abortIf: () => new Error("conflict") });
} catch (error) { refused = error; }
test.assert(refused?.message === "conflict", "abortIf refuses the batched save");
test.assert(
  (await port.get("projects", "cas"))?.name === "next" && (await port.get("projects", "other")) === undefined,
  "an aborted mutateBatch rolled every write back",
);

// The fence rides in the same write transaction; a stale window's writes roll back.
await port.putKeyed("keyval", { ownerId: "w1", epoch: 4 }, port.fenceKey);
await port.writeBatch([{ op: "put", store: "projects", value: { id: "p2", name: "Second" } }], {
  expectFence: { ownerId: "w1", epoch: 4 },
});
test.assert((await port.get("projects", "p2"))?.name === "Second", "writeBatch commits under the current fence");
let stale = null;
try {
  await port.writeBatch([
    { op: "put", store: "projects", value: { id: "p3", name: "Third" } },
    { op: "delete", store: "projects", key: "p1" },
  ], { expectFence: { ownerId: "w1", epoch: 3 } });
} catch (error) {
  stale = error;
}
test.assert(stale?.code === "STALE_WRITE_FENCE", "a stale fence rejects the write batch");
test.assert(
  (await port.get("projects", "p1")) !== undefined
  && (await port.get("projects", "p3")) === undefined,
  "the rejected batch rolled its writes back",
);

// A closed port reopens on demand.
port.close();
test.assert((await port.get("keyval", "counter")) === 2, "a closed port reopens for the next operation");

// Extracted-app state lives behind the same boundary.
await port.appState.put("cmf", "recipe", { finish: "blue" });
test.assert((await port.appState.get("cmf", "recipe"))?.finish === "blue", "appState round-trips a [groupId, key] record");
await port.appState.delete("cmf", "recipe");
test.assert((await port.appState.get("cmf", "recipe")) === undefined, "appState deletes a record");

// Extracted-app state: group keys, batch reads and one multi-key write.
await port.appState.put("group", "one", { v: 1 });
await port.appState.put("group", "two", { v: 2 });
await port.appState.put("other", "else", { v: 3 });
test.assert((await port.appState.keys("group")).sort().join() === "one,two", "appState.keys lists only the group's keys");
const many = await port.appState.getMany("group", ["one", "two", "missing"]);
test.assert(many.one?.v === 1 && many.two?.v === 2 && many.missing === undefined, "appState.getMany reads a group's keys in one transaction");
await port.appState.putMany("group", [{ key: "three", value: { v: 3 } }, { key: "index", value: ["one"] }]);
test.assert((await port.appState.get("group", "three"))?.v === 3 && (await port.appState.get("group", "index"))[0] === "one", "appState.putMany writes a save and its index together");
await port.appState.delete("group", "three");
test.assert((await port.appState.get("group", "three")) === undefined, "appState.delete removes one record");
test.assert((await port.legacyAppDatabaseExists("no-such-app-db")) === false, "legacyAppDatabaseExists never creates a database");

// Erase: the project database is gone and the port reopens it empty; the
// extracted-app state space is not part of a project-disk reset.
await port.appState.put("keep", "row", { value: 1 });
await port.eraseAll();
test.assert((await port.count("projects")) === 0, "eraseAll leaves an empty store behind");
test.assert((await port.appState.get("keep", "row"))?.value === 1, "eraseAll leaves extracted-app state alone");
test.assert((await port.health()).ok === true, "health answers after erase");

// The boundary census: every desk runtime file the manifest loads is scanned
// for raw IndexedDB. Only the port and the pre-boot fingerprint may touch it.
{
  const manifest = read("tooling/runtime-manifest.mjs");
  const files = [...manifest.matchAll(/"(app\/[^"]+\.js)"/g)]
    .map((match) => match[1])
    .filter((path) => !path.startsWith("app/vendor/") && !path.startsWith("app/content/"));
  const allowed = new Set(["app/core/storage-port.js", "app/core/storage-fingerprint.js"]);
  const forbidden = /indexedDB\.(?:open|deleteDatabase|databases)\b|\bobjectStore\(|\bIDBKeyRange\b|\bIDBObjectStore\b|\bIDBDatabase\b/;
  const offenders = [...new Set(files)].filter((path) => !allowed.has(path) && forbidden.test(codeOnly(read(path))));
  test.assert(offenders.length === 0, `no desk file outside the port opens IndexedDB (${offenders.join(", ") || "none"})`);
  test.assert(files.length > 100 && codeOnly(read("app/core/storage-port.js")).includes("indexedDB.open("), "the census read the manifest and found the port's own open");
}

// The boundary itself: only this file may name the new database, and nothing
// in it may name the abandoned one.
const source = read("app/core/storage-port.js");
test.assert(source.includes("ai-system-6-store"), "the port owns the new database name");
test.assert(!codeOnly(source).includes("ai-system-6-db"), "the port's code never names the abandoned database");

// P1b Apple adapter: AISystem6NativeShell.storage.ready selects the HTTP port.
{
  const memory = new Map();
  const appleFake = createFakeIndexedDB();
  const appleContext = vm.createContext({
    window: { AISystem6NativeShell: { storage: { ready: true, endpoint: "/api/storage" } } },
    indexedDB: appleFake.indexedDB,
    setTimeout,
    clearTimeout,
    AbortController,
    DOMException,
    console,
    fetch: async (url, init = {}) => {
      const path = String(url);
      if (path.endsWith("/health")) {
        return {
          ok: true,
          json: async () => ({ ok: true, ready: true, stores: [
            "projects", "scraps", "trashItems", "chatFolders", "chatFiles",
            "projectReferences", "imageAttachments", "cities", "bonsaiCities",
            "transitPlans", "nativeDocuments", "keyval",
          ] }),
        };
      }
      const body = JSON.parse(String(init.body || "{}"));
      if (body.op === "put") {
        memory.set(`${body.store}:${body.key}`, body.value);
        return { ok: true, json: async () => ({ ok: true }) };
      }
      if (body.op === "get") {
        const value = memory.has(`${body.store}:${body.key}`) ? memory.get(`${body.store}:${body.key}`) : null;
        return { ok: true, json: async () => ({ ok: true, value }) };
      }
      if (body.op === "keys") {
        const prefix = `${body.store}:`;
        const keys = [...memory.keys()].filter((k) => k.startsWith(prefix)).map((k) => k.slice(prefix.length)).sort();
        return { ok: true, json: async () => ({ ok: true, keys }) };
      }
      if (body.op === "getAll") {
        const prefix = `${body.store}:`;
        const values = [...memory.keys()].filter((k) => k.startsWith(prefix)).sort()
          .map((k) => memory.get(k));
        return { ok: true, json: async () => ({ ok: true, values }) };
      }
      if (body.op === "delete") {
        memory.delete(`${body.store}:${body.key}`);
        return { ok: true, json: async () => ({ ok: true }) };
      }
      return { ok: false, status: 400, json: async () => ({ ok: false, code: "BAD_REQUEST", error: "unhandled" }) };
    },
  })
installTrBridge(appleContext);;
  installHttpApiOrigin(appleContext);
  vm.runInContext(read("app/core/storage-port.js"), appleContext);
  const apple = appleContext.window.AISystem6StoragePort;
  test.assert(apple.kind === "apple", "the Apple adapter is selected when NativeShell.storage.ready");
  const appleHealth = await apple.health();
  test.assert(appleHealth.kind === "apple" && appleHealth.ok === true, "Apple adapter health reads /api/storage/health");
  await apple.put("projects", { id: "n1", name: "Native" });
  test.assert((await apple.get("projects", "n1"))?.name === "Native", "Apple adapter put/get round-trips through /api/storage/op");
  test.assert((await apple.get("projects", "missing")) === undefined, "Apple adapter maps JSON null misses to undefined");

  await apple.putKeyed("keyval", { ownerId: "w1", epoch: 2 }, apple.fenceKey);
  await apple.writeBatch([{ op: "put", store: "projects", value: { id: "n2", name: "Fenced" } }], {
    expectFence: { ownerId: "w1", epoch: 2 },
  });
  test.assert((await apple.get("projects", "n2"))?.name === "Fenced", "Apple writeBatch commits under the current fence");
  let appleStale = null;
  try {
    await apple.writeBatch(
      [{ op: "put", store: "projects", value: { id: "n3", name: "Stale" } }],
      { expectFence: { ownerId: "w1", epoch: 1 } },
    );
  } catch (error) { appleStale = error; }
  test.assert(appleStale?.code === "STALE_WRITE_FENCE", "Apple writeBatch rejects a stale fence");
  test.assert((await apple.get("projects", "n3")) === undefined, "Apple stale writeBatch leaves no partial put");

  const appleCas = await apple.mutateBatch([
    { store: "projects", key: "n1", decide: (current) => ({ put: { ...current, name: "Mutated" } }) },
  ], { expectFence: { ownerId: "w1", epoch: 2 } });
  test.assert(appleCas[0]?.put?.name === "Mutated" && (await apple.get("projects", "n1"))?.name === "Mutated",
    "Apple mutateBatch honours expectFence and writes after decide");

  await apple.appState.put("cmf", "recipe", { finish: "blue" });
  test.assert((await apple.appState.getMany("cmf", ["recipe", "missing"])).recipe?.finish === "blue",
    "Apple appState.getMany returns a key map like the web port");
  await apple.appState.putMany("cmf", [{ key: "index", value: ["recipe"] }]);
  test.assert((await apple.appState.get("cmf", "index"))[0] === "recipe",
    "Apple appState.putMany accepts { key, value } entries");

  const snap = await apple.readSnapshot(["projects", "scraps"]);
  test.assert(snap.projects?.keys.includes("n1") && snap.projects?.values.some((row) => row?.id === "n1"),
    "Apple readSnapshot returns keys and values for boot");
}

test.finish();
