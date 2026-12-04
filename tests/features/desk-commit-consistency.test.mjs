// Desk commit consistency: one queue, per-record rollback, explicit write
// snapshots, and the two cross-window signals (a record feed and a mirror
// hint) that may not overwrite work the writer has not saved.
//
// These run the real eager module set in a VM (the same bundle index.html
// loads) and stub only the parts that need a browser: IndexedDB itself is
// stubbed here and exercised for real in tests/e2e/durability-browser.spec.mjs
// and the cross-window spec, where two same-origin pages share one database.

import { createFeatureTest } from "../helpers/feature-test-harness.mjs";
import { createAppBoot } from "../helpers/app-boot.mjs";

const test = createFeatureTest("desk-commit-consistency");

// One desk, mounted, with the write lease held and the two DOM-heavy
// follow-ups neutralised (they run after the commit, and the state-store test
// already covers their own contracts).
const seedDesk = `
  projects.length = 0;
  projects.push({ id: "p1", name: "P1", title: "before", questionSheet: "before", outline: "", drafts: [] });
  chatFiles.length = 0;
  chatFolders.length = 0;
  scraps.length = 0;
  trashItems.length = 0;
  activeProjectId = "p1";
  selectedProjectId = "p1";
  startupProjectId = "p1";
  isProjectMounted = true;
  deskPersistenceWritable = true;
  renderPipeline = function noopRenderPipeline() {};
  renderDocuments = function noopRenderDocuments() {};
  renderProjectDisks = function noopRenderProjectDisks() {};
  // persistDeskState is an import inside the state stores, so the fixture
  // stands in one level lower, at the storage port's one transaction call:
  // window.__portWrite decides what the write does, and a write it throws
  // from is a save the disk refused (persistDeskState answers false).
  window.__portWrite = async () => {};
  window.__disk = new Map();
  window.AISystem6StoragePort = Object.assign({}, window.AISystem6StoragePort, {
    // As in the real transaction, each operation decides its put from the
    // frozen plan against what the disk holds when the write opens; the hook
    // then holds, refuses or completes that write, and only a completed write
    // reaches the disk.
    mutateBatch: async (ops, options) => {
      const decided = ops.map((op) => [op, op.decide?.(window.__disk.get(op.store + ":" + op.key))]);
      await window.__portWrite(ops, options, decided);
      decided.forEach(([op, decision]) => {
        if (decision && "put" in decision) window.__disk.set(op.store + ":" + op.key, structuredClone(decision.put));
        else if (decision) window.__disk.delete(op.store + ":" + op.key);
      });
    },
  });
  // The derived index is a follow-up of a commit, not part of it. Boot's
  // maintenance pass asks it to rebuild the seeded disk and does not catch
  // the refusal this storage-less desk gives (desktop-maintenance.ts); the
  // rebuild still runs, its refusal is only kept from ending the process.
  const derivedIndexQueue = window.AISystem6DerivedIndexQueue;
  window.AISystem6DerivedIndexQueue = Object.freeze({
    ...derivedIndexQueue,
    rebuildProject: (...args) => Promise.resolve(derivedIndexQueue.rebuildProject(...args)).catch(() => false),
  });
  window.AISystem6WriteLease = Object.assign({}, window.AISystem6WriteLease, {
    isReadOnly: () => false,
    canMutate: () => true,
    reconcile: async () => null,
    assertCanWrite: () => ({ ownerId: "fixture", epoch: 1 }),
  });
`;

// The record feed (applyDeskRecordChanges) is private to persistence-status.js;
// its one door is the "desk-records" message another window broadcasts on the
// live-progress channel. A BroadcastChannel stand-in lets a test be that window.
async function bootDesk() {
  const channels = [];
  class FakeBroadcastChannel {
    constructor() { this.listeners = []; channels.push(this); }
    addEventListener(type, handler) { if (type === "message") this.listeners.push(handler); }
    postMessage() {}
    close() {}
  }
  const vmw = await createAppBoot({ stubbableExports: true, BroadcastChannel: FakeBroadcastChannel });
  vmw.deliver = async (message) => {
    channels.forEach((channel) => channel.listeners.forEach((listener) => listener({ data: { from: "another-window", ...message } })));
    await new Promise((resolve) => setTimeout(resolve, 25));
  };
  vmw.announce = (changes, deletes) => vmw.deliver({ type: "desk-records", changes, deletes });
  vmw.run(seedDesk);
  return vmw;
}

// A deferred the VM can await, so a test never depends on a sleep to reach the
// moment a write is open.
function deferredSource(name) {
  return `
    const ${name} = (() => {
      let resolve;
      const promise = new Promise((r) => { resolve = r; });
      return { promise, resolve };
    })();
  `;
}

// --- Commit order and rollback ----------------------------------------------

// An earlier failed commit never erases a later commit that succeeds.
{
  const vmw = await bootDesk();
  const outcome = await vmw.run(`
    (async () => {
      ${deferredSource("firstGate")}
      ${deferredSource("secondGate")}
      let call = 0;
      let diskTitle = "";
      window.__portWrite = async () => {
        const n = ++call;
        await (n === 1 ? firstGate.promise : secondGate.promise);
        if (n === 1) throw new Error("the disk refused the write");
        diskTitle = projects[0].title;
      };
      const stores = window.AISystem6StateStores;
      const a = stores.projects.commit((draft) => { draft.projects[0].title = "A"; })
        .then(() => ({ ok: true }), (error) => ({ code: error.code }));
      const b = stores.projects.commit((draft) => { draft.projects[0].title = "B"; })
        .then(() => ({ ok: true }), (error) => ({ code: error.code }));
      firstGate.resolve();
      const resultA = await a;
      secondGate.resolve();
      const resultB = await b;
      return { resultA, resultB, memory: projects[0].title, disk: diskTitle };
    })()
  `);
  test.assert(
    outcome.resultA?.code === "STORE_PERSIST_FAILED",
    "the refused commit reports its own failure to its own caller"
  );
  test.assert(outcome.resultB?.ok === true, "the queued commit behind it still succeeds");
  test.assert(
    outcome.memory === "B" && outcome.disk === "B",
    "the failure does not put back a snapshot that predates the later commit"
  );
}

// A failed commit puts back only its own records.
{
  const vmw = await bootDesk();
  const outcome = await vmw.run(`
    (async () => {
      ${deferredSource("writeOpened")}
      ${deferredSource("release")}
      window.__portWrite = async () => { writeOpened.resolve(); await release.promise; throw new Error("the disk refused the write"); };
      const commit = window.AISystem6StateStores.projects.commit((draft) => {
        draft.chatFiles.unshift({ id: "failed-file", projectId: "p1", type: "text", body: "must not survive" });
      }).then(() => ({ ok: true }), (error) => ({ code: error.code }));
      await writeOpened.promise;
      // Another operation lands while this write is open. It is not part of
      // the refused commit, so no rollback of that commit may touch it.
      chatFiles.push({ id: "other-file", projectId: "p1", type: "text", body: "another operation" });
      release.resolve();
      const result = await commit;
      return { result, ids: chatFiles.map((file) => file.id) };
    })()
  `);
  test.assert(outcome.result?.code === "STORE_PERSIST_FAILED", "the commit is refused");
  test.assert(
    !outcome.ids.includes("failed-file"),
    "the record the refused commit created is withdrawn"
  );
  test.assert(
    outcome.ids.includes("other-file"),
    "a record another operation added during the write is left alone"
  );
}

// A keystroke during the write stays on the desk instead of being rolled back.
{
  const vmw = await bootDesk();
  const outcome = await vmw.run(`
    (async () => {
      ${deferredSource("writeOpened")}
      ${deferredSource("release")}
      window.__portWrite = async () => { writeOpened.resolve(); await release.promise; };
      const commit = window.AISystem6StateStores.writing.commit((draft) => {
        draft.projects[0].questionSheet = "COMMITTED";
      });
      await writeOpened.promise;
      projects[0].questionSheet = "TYPED DURING SAVE";
      release.resolve();
      const result = await commit;
      let nextWrite = null;
      // What the next save writes is read at the transaction: the put each
      // project operation would store.
      window.__portWrite = async (ops, options, decided) => {
        decided.forEach(([op, decision]) => {
          if (decision && "put" in decision && decision.put.id === projects[0].id) nextWrite = decision.put.questionSheet;
        });
      };
      await AISystem6DeskState.saveDeskState();
      return { ok: result.ok, onScreen: projects[0].questionSheet, nextWrite };
    })()
  `);
  test.assert(outcome.ok === true, "the commit still reports the write it confirmed");
  test.assert(
    outcome.onScreen === "TYPED DURING SAVE",
    "the newer keystroke survives the commit that was already in flight"
  );
  test.assert(
    outcome.nextWrite === "TYPED DURING SAVE",
    "the text the disk does not have is what the next save writes"
  );
}

// A render failure after a committed save never rolls the record back.
{
  const vmw = await bootDesk();
  const outcome = await vmw.run(`
    (async () => {
      let disk = null;
      window.__portWrite = async () => { disk = projects[0].title; };
      // The repaint after a committed save goes through the Writing Flow.
      window.AISystem6WritingFlow = { ...window.AISystem6WritingFlow, renderPipeline: () => { throw new Error("injected render failure"); } };
      const result = await window.AISystem6StateStores.writing.commit((draft) => {
        draft.projects[0].title = "saved";
      }).then(() => ({ ok: true }), (error) => ({ code: error.code, message: String(error.message) }));
      return { result, memory: projects[0].title, disk };
    })()
  `);
  test.assert(outcome.disk === "saved", "the write really landed in this scenario");
  test.assert(
    outcome.memory === "saved",
    "an interface failure after the transaction does not restore the older record"
  );
  test.assert(
    outcome.result?.ok === true,
    "and it is not reported to the caller as a failed save"
  );
}

// A commit keeps the project object every caller already holds.
{
  const vmw = await bootDesk();
  const outcome = await vmw.run(`
    (async () => {
      window.__portWrite = async () => {};
      const held = getActiveProject();
      await window.AISystem6StateStores.writing.commit((draft) => {
        draft.projects[0].title = "changed";
      });
      held.questionSheet = "LATE AI RESULT";
      const live = getActiveProject();
      return {
        sameObject: live === held,
        stillInArray: projects.includes(held),
        onScreen: live.questionSheet,
      };
    })()
  `);
  test.assert(
    outcome.sameObject && outcome.stillInArray,
    "the handle taken before the commit is still the live record"
  );
  test.assert(
    outcome.onScreen === "LATE AI RESULT",
    "a write through that handle reaches the record the route reads"
  );
}

// --- The record feed and the mirror -----------------------------------------

// The feed reads the store through openAppDb/idbRequest, so the fixture
// replaces exactly those two and the rest of the path stays real.
const stubStoreSource = `
  window.__stored = new Map();
  function fakeRequest(result) {
    return {
      result,
      error: null,
      addEventListener(type, handler) { if (type === "success") Promise.resolve().then(handler); },
    };
  }
  openAppDb = async () => ({
    transaction: () => ({
      objectStore: () => ({ get: (id) => fakeRequest(window.__stored.get(id) ?? null) }),
    }),
    close() {},
  });
  idbRequest = (request) => Promise.resolve(request.result);
  window.AISystem6StorageTransactions = Object.assign({}, window.AISystem6StorageTransactions, {
    transactionDone: async () => {},
  });
  window.AISystem6StoragePort = Object.assign({}, window.AISystem6StoragePort, {
    readBatch: async (ops) => ops.map((op) => ({ op, ok: true, value: window.__stored.get(op.key) ?? null })),
    get: async (store, key) => window.__stored.get(key) ?? null,
    readSnapshot: async (stores) => Object.fromEntries(stores.map((store) => [store, { values: [], keys: [] }])),
    mutateBatch: async (ops) => ops.map((op) => {
      const decision = op.decide(window.__stored.get(op.key));
      if (decision && "put" in decision) window.__stored.set(op.key, decision.put);
      else if (decision) window.__stored.delete(op.key);
      return decision;
    }),
  });
`;

function seedRecord({ body, saved }) {
  return `
    projects.length = 0;
    chatFiles.length = 0;
    chatFiles.push({ id: "f1", projectId: "p1", type: "text", body: ${JSON.stringify(body)} });
    activeProjectId = "p1";
    storageRecordFingerprintCache.set("chatFiles", new Map([["f1", {
      id: "f1",
      fingerprint: JSON.stringify({ id: "f1", projectId: "p1", type: "text", body: ${JSON.stringify(saved)} }),
    }]]));
    ${stubStoreSource}
  `;
}

// An announced delete keeps a record with unsaved edits, and records why.
{
  const vmw = await bootDesk();
  // Boot finishes loading the (empty) stored desk before the record is seeded,
  // or it would replace the seeded record while the notice is being applied.
  await vmw.settleBoot();
  vmw.run(seedRecord({ body: "LOCAL UNSAVED", saved: "saved" }));
  await vmw.announce([], [{ key: "chatFiles", id: "f1" }]);
  const outcome = await vmw.run(`
    ({
      kept: chatFiles.map((file) => file.body),
      conflicts: window.AISystem6DeskPersistence.conflictCount(),
    })
  `);
  test.assert(
    outcome.kept.length === 1 && outcome.kept[0] === "LOCAL UNSAVED",
    "the writer's own text is not deleted by a notice from another window"
  );
  test.assert(outcome.conflicts === 1, "and the deletion is recorded as a conflict, by collection and id");
}

// An announced delete removes a clean record.
{
  const vmw = await bootDesk();
  // Boot finishes loading the (empty) stored desk before the record is seeded,
  // or it would replace the seeded record while the notice is being applied.
  await vmw.settleBoot();
  vmw.run(seedRecord({ body: "saved", saved: "saved" }));
  await vmw.announce([], [{ key: "chatFiles", id: "f1" }]);
  const outcome = await vmw.run(`
    ({
      remaining: chatFiles.length,
      base: storageRecordFingerprintCache.get("chatFiles").has("f1"),
      conflicts: window.AISystem6DeskPersistence.conflictCount(),
    })
  `);
  test.assert(outcome.remaining === 0, "a record with nothing unsaved is deleted");
  test.assert(outcome.base === false, "and its base goes with it, so it is not written back");
  test.assert(outcome.conflicts === 0, "a clean delete is not a conflict");
}

// A late delete for a record that is back on the store is an update.
{
  const vmw = await bootDesk();
  // Boot finishes loading the (empty) stored desk before the record is seeded,
  // or it would replace the seeded record while the notice is being applied.
  await vmw.settleBoot();
  vmw.run(seedRecord({ body: "saved", saved: "saved" }));
  vmw.run(`window.__stored.set("f1", { id: "f1", projectId: "p1", type: "text", body: "REMOTE NEW" });`);
  await vmw.announce([], [{ key: "chatFiles", id: "f1" }]);
  const outcome = await vmw.run(`({ bodies: chatFiles.map((file) => file.body) })`);
  test.assert(
    outcome.bodies.length === 1 && outcome.bodies[0] === "REMOTE NEW",
    "the store's current content decides, not the notice that arrived late"
  );
}

// A save carrying a base may not re-create a record the store deleted.
{
  const vmw = await bootDesk();
  await vmw.settleBoot();
  vmw.run(seedDesk);
  // The compare-and-set rule is private to persistence-status.js; it is asked
  // the way the save asks it: a real save plans a put for a record that carries
  // a base, and the port's transaction finds the store without that record.
  const outcome = await vmw.run(`
    (async () => {
      window.AISystem6WriteLease = { ...window.AISystem6WriteLease, assertCanWrite: () => ({ ownerId: "fixture", epoch: 1 }) };
      let decisions = null;
      let refusal = null;
      window.AISystem6StoragePort = Object.assign({}, window.AISystem6StoragePort, {
        mutateBatch: async (ops, options = {}) => {
          decisions = ops.filter((op) => op.store === "chatFiles" && String(op.key) === "f1").map((op) => op.decide(undefined));
          refusal = options.abortIf?.() ?? null;
          if (refusal) throw refusal;
        },
      });
      chatFiles.length = 0;
      chatFiles.push({ id: "f1", projectId: "p1", type: "text", body: "re-created" });
      storageRecordFingerprintCache.set("chatFiles", new Map([["f1", { id: "f1", fingerprint: "the-fingerprint-this-window-last-saw" }]]));
      markDeskDirty("chatFiles", "f1");
      await persistDeskState();
      return { conflicts: refusal?.conflicts ?? [], decisions };
    })()
  `);
  test.assert(
    outcome.conflicts.length === 1 && outcome.conflicts[0].id === "f1",
    "the write is refused as a conflict instead of silently re-creating the record"
  );
  test.assert(outcome.decisions?.length === 1 && outcome.decisions[0] === null, "and the rule returns no write for the port");
}

// The mirror hint never assigns another window's text onto the record.
{
  const vmw = await bootDesk();
  await vmw.settleBoot();
  vmw.run(seedDesk);
  vmw.run(`
    projects[0].questionSheet = "LOCAL UNSAVED";
    ${stubStoreSource}
    window.__stored.set("p1", { id: "p1", name: "P1", title: "before", questionSheet: "REMOTE OLD", outline: "", drafts: [] });
  `);
  await vmw.deliver({ type: "working-text", projectId: "p1", questionSheet: "REMOTE OLD", outline: "", drafts: [] });
  const outcome = await vmw.run(`({ onRecord: projects[0].questionSheet })`);
  test.assert(
    outcome.onRecord === "LOCAL UNSAVED",
    "a window with unsaved edits keeps them; the message is a hint, not a version"
  );
}

// A receipt is never edited before the commit that persists it is confirmed.
{
  const vmw = await bootDesk();
  const outcome = await vmw.run(`
    (async () => {
      window.__portWrite = async () => {};
      const created = await window.AISystem6RunReceipts.createReceipt({
        projectId: "p1",
        sourceAppId: "reviewDesk",
        intent: "review",
      });
      // The save is refused from here on.
      window.__portWrite = async () => { throw new Error("the disk refused the write"); };
      const before = JSON.stringify(window.AISystem6RunReceipts.getReceipt(created.receiptId).runReceipt);
      const finished = await window.AISystem6RunReceipts.finishReceipt(created.receiptId, { status: "completed" });
      const after = JSON.stringify(window.AISystem6RunReceipts.getReceipt(created.receiptId).runReceipt);
      return { ok: finished.ok, reason: finished.reason, unchanged: before === after };
    })()
  `);
  test.assert(outcome.ok === false, "a refused write is reported as a failure");
  test.assert(
    outcome.unchanged === true,
    "the live receipt is untouched, so the refusal withdraws a change that was never made"
  );
}

// Why the save plan still scans every record.
//
// A record edited in place with nothing marking it dirty is a writer that did
// not report, and the plan has to hold both halves of that at once:
//
//   - on a collection whose writers all report (chatFiles is on the trust list
//     today), an unreported in-place edit is NOT written. That is the trade the
//     trust list buys - the save costs what the edit costs - and the evidence
//     that the writers report was a shadow-comparison run over the app's own
//     entry points (that instrument is retired; see persistence-status.js);
//   - on a collection that still has direct writers (projects: the outline
//     claim, DocMap, the dictionary, the Finder labels), the plan keeps the
//     full scan, so an unreported edit there is still caught.
//
// This case used to assert only the second half, on the day nothing was
// trusted; it now pins the boundary between the two.
{
  const vmw = await bootDesk();
  const outcome = await vmw.run(`
    (() => {
      chatFiles.push({ id: "unmarked", projectId: "p1", type: "text", name: "Unmarked.md", body: "first", folderId: null });
      const chatDefinition = () => deskCollectionDefinitions().find((entry) => entry.key === "chatFiles");
      const firstPlan = deskCollectionPlan(chatDefinition());
      const wroteAtFirstPlan = firstPlan.puts.some((put) => put.id === "unmarked");
      storageRecordFingerprintCache.set("chatFiles", firstPlan.current);

      // No markDeskDirty, no store commit: exactly the legacy writer shape.
      chatFiles[0].body = "edited in place";
      const trustedPlan = deskCollectionPlan(chatDefinition());
      const trustedCatch = trustedPlan.puts.some((put) => put.id === "unmarked");

      // The same shape on a collection that is still fully scanned.
      projects.push({ id: "scan-me", name: "Scan Me", questionSheet: "", outline: "", drafts: [] });
      const projectDefinition = () => deskCollectionDefinitions().find((entry) => entry.key === "projects");
      const projectFirst = deskCollectionPlan(projectDefinition());
      storageRecordFingerprintCache.set("projects", projectFirst.current);
      projects.find((item) => item.id === "scan-me").questionSheet = "edited in place";
      const projectSecond = deskCollectionPlan(projectDefinition());
      const scannedCatch = projectSecond.puts.some(
        (put) => put.id === "scan-me" && put.item.questionSheet === "edited in place"
      );
      return { wroteAtFirstPlan, trustedCatch, scannedCatch };
    })()
  `);
  test.assert(outcome.wroteAtFirstPlan === true, "a new record is written on the first save");
  test.assert(
    outcome.trustedCatch === false,
    "a trusted collection is not scanned: an unreported in-place edit there is not written"
  );
  test.assert(
    outcome.scannedCatch === true,
    "a collection that still has direct writers keeps the full scan, so its unreported edits are still caught"
  );
}

test.finish();
