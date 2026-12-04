// Safe takeover handshake: the request is TARGETED at the stored writer, only
// that writer answers, the old writer enters handoff (frozen for new edits,
// still able to finish pending durable writes), re-checks the stored owner
// before releasing, and restores writer mode on a failed flush. Read-only
// bystanders never interfere.
//
// Because that protocol is lossless - the old writer saves everything BEFORE it
// releases, and refuses outright if it cannot - the common case needs no human
// arbitration. Opening a second window, returning to a window, or trying to
// write in one all take the pen silently. A dialog appears only for the answer
// a person actually has to give: the other window is holding work it could not
// save. The old behaviour stopped every second window with a modal before the
// writer had typed anything, which is how a permission prompt stops being read.

import { readSource } from "../helpers/desk-source.mjs";
import { createFeatureTest } from "../helpers/feature-test-harness.mjs";
import { connectWriteLeaseChannels, createWriteLeaseInstance } from "../helpers/write-lease-vm.mjs";

const test = createFeatureTest("takeover-handshake");

// Clean writer: the request is targeted at A, A flushes in handoff, replies
// ready, B becomes the writer, A turns read-only.
{
  const storage = new Map();
  const a = createWriteLeaseInstance(storage);
  const b = createWriteLeaseInstance(storage);
  connectWriteLeaseChannels([a, b]);
  await a.lease.acquire();
  await b.lease.acquire();
  const flushed = [];
  a.context.flushPendingQuickDraftCommit = async () => { flushed.push("draft"); return true; };
  a.context.AISystem6DraftDesk = { flushPendingQuickDraftCommit: a.context.flushPendingQuickDraftCommit };
  if (a.context.window && a.context.window !== a.context) a.context.window.AISystem6DraftDesk = a.context.AISystem6DraftDesk;
  a.context.flushWorkingSessionCommit = async () => { flushed.push("session"); };
  a.context.saveDeskState = async () => { flushed.push("desk"); return true; };
  const request = b.lease.requestTakeover();
  const requestMessage = b.channels[0]._sent;
  test.assert(
    requestMessage?.type === "takeover-request"
      && requestMessage.targetInstanceId === a.lease.instanceId
      && requestMessage.fromInstanceId === b.lease.instanceId,
    "the takeover request is targeted at the stored writer"
  );
  const result = await request;
  test.assert(result.ok === true && result.writer === true, "takeover succeeds after the old writer flushes");
  test.assert(flushed.join(",") === "draft,session,desk", "the old writer flushes draft, Working Session, then desk state");
  test.assert(a.lease.isOwner() === false && a.lease.isReadOnly() === true, "the old writer is read-only after handoff");
  test.assert(b.lease.isOwner() === true, "the requesting instance becomes the writer");
  test.assert(JSON.parse(storage.get("ai-system6-write-lease")).instanceId === b.lease.instanceId, "the stored lease moves to B");
  await b.lease.release();
}

// Handoff freezes new mutations: while A is flushing, its mutating surfaces are
// frozen - text surfaces go read-only and stay enabled so the writer can still
// read and copy what is on screen, everything else disables - and the flushed
// body is exactly what survives.
{
  const storage = new Map();
  const a = createWriteLeaseInstance(storage);
  const c = createWriteLeaseInstance(storage);
  connectWriteLeaseChannels([a, c]);
  const controls = [
    { id: "quick-draft-draft", tagName: "TEXTAREA", readOnly: false, disabled: false },
    { id: "quick-draft-save", tagName: "BUTTON", readOnly: false, disabled: false },
  ];
  a.context.document = {
    body: { dataset: {} },
    querySelectorAll: () => controls,
    querySelector: () => null,
    addEventListener: () => {},
    visibilityState: "visible",
  };
  await a.lease.acquire();
  await c.lease.acquire();
  let flushedBody = "";
  a.context.flushPendingQuickDraftCommit = async () => {
  a.context.AISystem6DraftDesk = { flushPendingQuickDraftCommit: a.context.flushPendingQuickDraftCommit };
  if (a.context.window && a.context.window !== a.context) a.context.window.AISystem6DraftDesk = a.context.AISystem6DraftDesk;
    // While the flush is in flight the UI must already be frozen.
    test.assert(controls.every((control) => (control.tagName === "TEXTAREA"
      ? control.readOnly === true && control.disabled === false
      : control.disabled === true)), "handoff freezes every mutating surface during the flush");
    test.assert(controls.find((control) => control.id === "quick-draft-draft").readOnly === true, "handoff makes the Draft Desk textarea read-only during the flush");
    flushedBody = "before";
    return true;
  };
  a.context.saveDeskState = async () => true;
  const result = await c.lease.requestTakeover();
  test.assert(result.ok === true, "takeover completes after the handoff flush");
  test.assert(flushedBody === "before", "the flushed body is exactly what was saved before handoff");
  test.assert(c.lease.isOwner() === true && a.lease.isReadOnly() === true, "the new writer owns the lease and the old window is read-only");
  await c.lease.release();
}

// Failed flush: A restores writer mode, the lease stays with A, B is denied.
{
  const storage = new Map();
  const a = createWriteLeaseInstance(storage, { saveDesk: false });
  const b = createWriteLeaseInstance(storage);
  connectWriteLeaseChannels([a, b]);
  await a.lease.acquire();
  await b.lease.acquire();
  const result = await b.lease.requestTakeover();
  test.assert(result.ok === false && result.reason === "unsaved-work", "a failed flush denies the takeover");
  test.assert(a.lease.isOwner() === true && a.lease.isReadOnly() === false, "the old writer keeps write access after a failed handoff");
  test.assert(JSON.parse(storage.get("ai-system6-write-lease")).instanceId === a.lease.instanceId, "the stored lease still belongs to A");
  await b.lease.release();
  await a.lease.release();
}

// Lease moved during flush: A can no longer restore writer, goes read-only,
// and the takeover is denied.
{
  const storage = new Map();
  const a = createWriteLeaseInstance(storage);
  const c = createWriteLeaseInstance(storage);
  connectWriteLeaseChannels([a, c]);
  await a.lease.acquire();
  await c.lease.acquire();
  a.context.flushPendingQuickDraftCommit = async () => {
  a.context.AISystem6DraftDesk = { flushPendingQuickDraftCommit: a.context.flushPendingQuickDraftCommit };
  if (a.context.window && a.context.window !== a.context) a.context.window.AISystem6DraftDesk = a.context.AISystem6DraftDesk;
    // A rival claims the lease while A is flushing.
    storage.set("ai-system6-write-lease", JSON.stringify({ instanceId: "rival", claimedAt: Date.now(), heartbeatAt: Date.now() }));
    return true;
  };
  a.context.saveDeskState = async () => true;
  const result = await c.lease.requestTakeover();
  test.assert(result.ok === false && result.reason === "lease-lost", "a lease that moves mid-flush denies the handoff");
  test.assert(a.lease.isReadOnly() === true, "the old writer cannot restore writer mode once the lease moved");
  await c.lease.release();
}

// The writer that never answers may simply have left. A page that navigates
// away - a launch link opened in the same window, a reload - releases its lease
// on pagehide and cannot reply to a request aimed at it, so silence used to
// become "the other window still has unsaved changes" and a dialog for a window
// that no longer exists.
{
  const storage = new Map();
  // The stored writer of a window that is unloading: fresh when the arriving
  // window boots, and gone by the time the request would have been answered.
  storage.set("ai-system6-write-lease", JSON.stringify({
    instanceId: "window-that-left",
    claimedAt: Date.now(),
    heartbeatAt: Date.now(),
    epoch: 3,
  }));
  const arriving = createWriteLeaseInstance(storage, { fastTimers: true });
  await arriving.lease.acquire();
  test.assert(arriving.lease.isReadOnly() === true, "the arriving window starts read-only while the stored lease is still fresh");
  const request = arriving.lease.requestTakeover();
  // pagehide ran while the request was in flight.
  storage.delete("ai-system6-write-lease");
  const result = await request;
  test.assert(
    result.ok === true && result.writer === true,
    "a writer that left while the request was in flight is claimed silently instead of asked about",
  );
  test.assert(arriving.lease.isOwner() === true && arriving.lease.isReadOnly() === false, "the arriving window is the writer");
  test.assert(
    JSON.parse(storage.get("ai-system6-write-lease")).instanceId === arriving.lease.instanceId,
    "the lease moved off the instance that left",
  );
  await arriving.lease.release();
}

// Silence from a writer that is still there stays a question: it may be
// holding work it could not save, which is the decision a person has to make.
{
  const storage = new Map();
  storage.set("ai-system6-write-lease", JSON.stringify({
    instanceId: "window-still-there",
    claimedAt: Date.now(),
    heartbeatAt: Date.now(),
    epoch: 4,
  }));
  const arriving = createWriteLeaseInstance(storage, { fastTimers: true });
  await arriving.lease.acquire();
  const result = await arriving.lease.requestTakeover();
  test.assert(
    result.ok === false && result.reason === "timeout",
    "a fresh writer that stays silent is still refused, so its unsaved work keeps its protection",
  );
  test.assert(
    JSON.parse(storage.get("ai-system6-write-lease")).instanceId === "window-still-there",
    "the lease stays with the silent writer",
  );
  await arriving.lease.release();
}

// Three instances: A writer, B and C read-only. C's request is answered only
// by A; B never flushes and never replies.
{
  const storage = new Map();
  const a = createWriteLeaseInstance(storage);
  const b = createWriteLeaseInstance(storage);
  const c = createWriteLeaseInstance(storage);
  connectWriteLeaseChannels([a, b, c]);
  await a.lease.acquire();
  await b.lease.acquire();
  await c.lease.acquire();
  let aFlushed = 0;
  let bFlushed = 0;
  const bReplies = [];
  a.context.flushPendingQuickDraftCommit = async () => { aFlushed += 1; return true; };
  a.context.AISystem6DraftDesk = { flushPendingQuickDraftCommit: a.context.flushPendingQuickDraftCommit };
  if (a.context.window && a.context.window !== a.context) a.context.window.AISystem6DraftDesk = a.context.AISystem6DraftDesk;
  a.context.saveDeskState = async () => true;
  b.context.flushPendingQuickDraftCommit = async () => { bFlushed += 1; return true; };
  b.context.AISystem6DraftDesk = { flushPendingQuickDraftCommit: b.context.flushPendingQuickDraftCommit };
  if (b.context.window && b.context.window !== b.context) b.context.window.AISystem6DraftDesk = b.context.AISystem6DraftDesk;
  b.context.saveDeskState = async () => true;
  b.channels.forEach((channel) => {
    const original = channel.postMessage.bind(channel);
    channel.postMessage = (message) => {
      if (message?.type === "takeover-ready" || message?.type === "takeover-denied") bReplies.push(message.type);
      original(message);
    };
  });
  const result = await c.lease.requestTakeover();
  test.assert(result.ok === true && result.writer === true, "C takes over through A");
  test.assert(aFlushed === 1 && bFlushed === 0, "only the targeted writer flushes; bystander B never flushes");
  test.assert(bReplies.length === 0, "the read-only bystander never sends ready or denied");
  test.assert(b.lease.isReadOnly() === true, "bystander B stays read-only and uninvolved");
  await c.lease.release();
  await a.lease.release();
}

// Booting hidden is not a statement of intent. A restored session tab or a
// window opened behind the one in use must not pull the pen out of the window
// the writer is typing in - the same invariant the focus reclaim keeps.
{
  const storage = new Map();
  const a = createWriteLeaseInstance(storage);
  const b = createWriteLeaseInstance(storage);
  connectWriteLeaseChannels([a, b]);
  await a.lease.acquire();
  b.context.document.visibilityState = "hidden";
  let bFlushedA = 0;
  a.context.saveDeskState = async () => { bFlushedA += 1; return true; };
  const booted = await b.lease.acquireAtBoot();
  test.assert(booted.readOnly === true, "a window that boots hidden opens read-only");
  test.assert(a.lease.isOwner() === true, "the visible window keeps the pen");
  test.assert(bFlushedA === 0, "the writer is never asked to flush for a window nobody is looking at");

  // The moment the same window is looked at, the pen follows it.
  b.context.document.visibilityState = "visible";
  const reclaimed = await b.lease.reclaimOnFocus();
  test.assert(reclaimed === true, "focus hands the pen to the window that boots hidden");
  test.assert(b.lease.isOwner() === true && a.lease.isReadOnly() === true, "the pen moved on focus, not on boot");
  await b.lease.release();
}

// --- The handover is silent unless a person must decide ---
{
  const leaseSource = readSource(
    new URL("../../apps/desktop/app/core/write-lease.js", import.meta.url), "utf8");
  test.assertIncludes(leaseSource, "async function takeOverSilentlyOrAsk", "one path decides between a silent handover and a question");
  test.assertMatches(
    leaseSource,
    /async function acquireWriteLeaseAtBoot\(\)[\s\S]*?takeOverSilentlyOrAsk\(\)/,
    "a second window takes the pen silently at boot instead of opening with a modal",
  );
  const bootBody = leaseSource.slice(
    leaseSource.indexOf("async function acquireWriteLeaseAtBoot()"),
  ).split("\n}")[0];
  test.assertNotIncludes(bootBody, "showWriteLeaseDialog", "boot no longer arbitrates a conflict that the protocol can settle itself");
  test.assertIncludes(leaseSource, "async function reclaimWriteLeaseOnFocus", "the pen follows the window the writer is looking at");
  test.assertIncludes(bootBody, 'document.visibilityState === "hidden"', "boot keeps the same guard: a hidden window never takes the pen");
  test.assertIncludes(leaseSource, 'document.visibilityState === "hidden"', "a hidden window never takes the pen; that is the whole guard");
  test.assertIncludes(leaseSource, "showWriteLeaseDialog({ denied: true })", "the surviving dialog is the refusal, which names unsaved work");
}

// TS-1 (2026-11-14): a refusal that names no request while this window asks
// for nothing must be ignored. `takeoverInFlight?.requestId === message.requestId`
// is true when both are undefined, and the branch then read `.resolve` off null:
// the channel handler threw instead of ignoring a reply that was not for it.
{
  const storage = new Map();
  const a = createWriteLeaseInstance(storage);
  await a.lease.acquire();
  let threw = null;
  try {
    a.channels[0]._listener?.({ data: { type: "takeover-denied", fromInstanceId: "elsewhere", reason: "unsaved-work" } });
  } catch (error) {
    threw = error;
  }
  test.assert(threw === null && a.lease.isOwner() === true,
    "a takeover refusal with no request id is ignored when no takeover is in flight");
  await a.lease.release();
}

test.finish();
