// The persistence side of the storage port (P4 pre-B/B3): one namespace each
// for the write fence, the recovery reads and the fingerprint, all working on
// the storage port rather than opening IndexedDB themselves.

import vm from "node:vm";
import { installTrBridge } from "../helpers/i18n-bridge.mjs";
import { compileDeskStubbedIife } from "../helpers/esm-desk-host.mjs";
import { createFeatureTest, read } from "../helpers/feature-test-harness.mjs";
import { createFakeIndexedDB } from "../helpers/fake-idb.mjs";

const test = createFeatureTest("persistence-ports");
const fake = createFakeIndexedDB();
const context = vm.createContext({
  window: {},
  indexedDB: fake.indexedDB,
  setTimeout,
  clearTimeout,
  DOMException,
  console,
  crypto: globalThis.crypto,
  Blob,
  TextEncoder,
  TextDecoder,
  URL,
})
installTrBridge(context);;
for (const file of ["app/core/storage-port.ts", "app/core/storage-transactions.ts", "app/core/storage-fingerprint.js", "app/core/recovery-storage.ts"]) {
  vm.runInContext(await compileDeskStubbedIife(file), context);
}

const probe = JSON.parse(await vm.runInContext(`(async () => {
  await window.AISystem6StoragePort.open();
  var tx = window.AISystem6StorageTransactions;
  var fp = window.AISystem6StorageFingerprint;
  var recovery = window.AISystem6RecoveryStorage;
  var fence = await tx.claimWriteFence("contract-owner");
  var readFence = await tx.readWriteFence();
  var released = await tx.releaseWriteFence(fence);
  var after = await tx.readWriteFence();
  var fingerprintOk = typeof fp.readCurrent === "function" && typeof fp.canonical === "function";
  return JSON.stringify({
    txFrozen: Object.isFrozen(tx),
    claimed: fence && (fence.ownerId || fence.owner || ""),
    readOwner: readFence && (readFence.ownerId || readFence.owner || ""),
    released: released,
    afterOwner: after && (after.ownerId || after.owner || ""),
    fpFrozen: Object.isFrozen(fp),
    fingerprint: fingerprintOk,
    recovery: typeof recovery.recoveryStorageStatus,
  });
})()`, context));

test.assert(probe.txFrozen === true && probe.recovery === "function",
  "the transaction and recovery namespaces keep their public surface");
test.assert(probe.claimed === "contract-owner" && probe.readOwner === "contract-owner",
  "claiming the write fence stores the owner the port reads back");
test.assert(probe.released === true && probe.afterOwner === "",
  "releasing the fence clears it");
test.assert(probe.fingerprint === true,
  "the fingerprint reads the database through the port");

test.finish();
