// @ts-check
// The durable single-writer fence, on the storage port. localStorage and
// BroadcastChannel keep the UI responsive, but this record is the final
// authority for every persistent mutation.
//
// The fence is a compare-and-set on one keyval row: IndexedDB serializes the
// read-modify-write, so every successful claim gets an epoch greater than the
// previously committed epoch. Release leaves a tombstone so epochs never reset.

window.AISystem6StorageTransactions = (() => {
  const fenceStoreName = "keyval";
  const fenceKey = "__ai_system6_write_fence__";

  function writeFenceError(code: string, message: string): Error&{ code: string; } {
    const error = (new Error(message) as Error & { code: string });
    error.code = code;
    return error;
  }

  function claimWriteFence(ownerId: unknown): Promise<WriteFence> {
    const normalizedOwner = String(ownerId || "");
    if (!normalizedOwner) {
      return Promise.reject(writeFenceError("READ_ONLY_INSTANCE", "A write-fence owner is required."));
    }
    return window.AISystem6StoragePort
      .mutate(fenceStoreName, fenceKey, (current) => {
        const fence = (current as WriteFence | undefined);
        return {
          put: {
            ownerId: normalizedOwner,
            epoch: Math.max(0, Math.floor(Number(fence?.epoch) || 0)) + 1,
            updatedAt: Date.now(),
          },
        };
      })
      .then((decision) => (decision && "put" in decision ? decision.put : null) as WriteFence);
  }

  function releaseWriteFence(expectedFence: WriteFence|null|undefined): Promise<boolean> {
    return window.AISystem6StoragePort
      .mutate(fenceStoreName, fenceKey, (current) => {
        const fence = (current as WriteFence | undefined);
        if (
          !fence
          || fence.ownerId !== expectedFence?.ownerId
          || Number(fence.epoch) !== Number(expectedFence?.epoch)
        ) {
          return null;
        }
        // Keep a tombstone so epochs never reset after a clean release.
        return {
          put: {
            ownerId: "",
            epoch: Number(fence.epoch),
            updatedAt: Date.now(),
          },
        };
      })
      .then((decision) => Boolean(decision));
  }

  function readWriteFence(): Promise<WriteFence|null> {
    return window.AISystem6StoragePort
      .get(fenceStoreName, fenceKey)
      .then((fence) => (fence || null) as WriteFence | null);
  }

  /**
   * Kept for VM fixtures that drive raw fake transactions; the desk's own
   * writes no longer open transactions (the port does).
   */
  function transactionDone(transaction: IDBTransaction): Promise<void> {
    return new Promise((resolve, reject) => {
      transaction.addEventListener("complete", () => resolve(), { once: true });
      transaction.addEventListener("abort", () => reject(transaction.error || writeFenceError("STORAGE_ABORTED", "IndexedDB transaction aborted.")), { once: true });
      transaction.addEventListener("error", () => reject(transaction.error || writeFenceError("STORAGE_FAILED", "IndexedDB transaction failed.")), { once: true });
    });
  }

  return Object.freeze({
    claimWriteFence,
    fenceKey,
    readWriteFence,
    releaseWriteFence,
    transactionDone,
  });
})();
