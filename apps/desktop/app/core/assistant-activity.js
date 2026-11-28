// @ts-check
// Assistant Activity — a single source of truth for "what the AI is doing
// right now", derived only from real runtime events (model readiness, writing
// agent run transitions, long tasks, checkpoints, completion, failure,
// cancellation). It never invents states and never fakes a "Thinking…"
// animation. The appearance system is not consulted; surfaces consume the
// state through data-* hooks or subscribe().

const assistantActivityStates = Object.freeze(["offline", "idle", "reading", "working", "waiting", "ready", "error"]);
const assistantActivityStaleRunMs = 5 * 60 * 1000;
const assistantActivityStaleCheckMs = 30 * 1000;
const assistantActivityReadyClearMs = 4000;

const activityListeners = new Set();
/** @type {any} */
let activityState = {
  state: "idle",
  labelKey: "",
  runId: "",
  projectId: "",
  ownerAppId: "",
  targetObjectId: "",
  startedAt: "",
  cancellable: false,
  bringToFrontTarget: "",
  lastTransitionAt: 0,
};
/** @type {any} */
let modelReadyOverride = null;
/** @type {any} */
let modelReadySource = null;
/** @type {any} */
let activeOperation = null;
// The real cancel path for run-transition reporting. It is set only when a
// genuine cancel function exists (an explicit capability from the reporting
// runtime, or the live activeAbortController that owns the run's signal), so
// cancellable === true never advertises a Stop that cannot stop anything.
/** @type {any} */
let activeRunCapability = null;
/** @type {any} */
let staleCheckTimer = null;
/** @type {any} */
let readyClearTimer = null;

/**
 * @param {any} [state]
 * @returns {any}
 */
function activityLabelKey(state) {
  return `activity_${state}`;
}

function activityModelReady() {
  if (modelReadyOverride !== null) return modelReadyOverride === true;
  if (typeof modelReadySource === "function") return modelReadySource() === true;
  return false;
}

/**
 * @param {any} [state]
 * @returns {any}
 */
function cloneActivityState(state) {
  return { ...state };
}

function emitActivity() {
  activityListeners.forEach((/** @type {any} */ listener) => {
    try {
      listener(cloneActivityState(activityState));
    } catch (error) {
      console.warn("Assistant activity listener failed.", error);
    }
  });
}

function scheduleStaleCheck() {
  if (staleCheckTimer || typeof setInterval !== "function") return;
  staleCheckTimer = setInterval(() => {
    checkStaleActivity();
  }, assistantActivityStaleCheckMs);
}

function clearReadyTimer() {
  if (readyClearTimer && typeof clearTimeout === "function") {
    clearTimeout(readyClearTimer);
    readyClearTimer = null;
  }
}

/**
 * @param {any} [nextState]
 * @param {any} [meta]
 * @returns {any}
 */
function transitionActivity(nextState, meta = {}) {
  const now = Date.now();
  activityState = {
    ...activityState,
    ...meta,
    state: assistantActivityStates.includes(nextState) ? nextState : "idle",
    labelKey: meta.labelKey !== undefined && meta.labelKey !== ""
      ? meta.labelKey
      : activityLabelKey(nextState),
    lastTransitionAt: now,
  };
  if (nextState === "error") activityState.cancellable = false;
  clearReadyTimer();
  if (nextState === "ready") {
    readyClearTimer = typeof setTimeout === "function" ? setTimeout(() => {
      if (activityState.state === "ready" && !activeOperation) {
        transitionActivity(activityModelReady() ? "idle" : "offline", { runId: "" });
      }
    }, assistantActivityReadyClearMs) : null;
  }
  emitActivity();
  scheduleStaleCheck();
  return cloneActivityState(activityState);
}

/**
 * @param {any} [run]
 * @returns {any}
 */
function ownerForRun(run = {}) {
  const taskKind = String(run.taskKind || "").toLowerCase();
  if (taskKind === "reader") return { ownerAppId: "reader", windowName: "reader" };
  if (taskKind === "scrapbook") return { ownerAppId: "scrapbook", windowName: "scrapbook" };
  if (taskKind === "docmap-question") return { ownerAppId: "teachText", windowName: "questionSheet" };
  return { ownerAppId: "clioTalk", windowName: "assistant" };
}

function getAssistantActivity() {
  const derived = { ...activityState };
  if (!derived.runId && !activeOperation && !activityModelReady()) {
    derived.state = "offline";
    derived.labelKey = activityLabelKey("offline");
    derived.cancellable = false;
  }
  return cloneActivityState(derived);
}

/**
 * @param {any} [ready]
 * @returns {any}
 */
function reportModelReady(ready) {
  modelReadyOverride = ready === true;
  if (!activityState.runId && !activeOperation) {
    transitionActivity(modelReadyOverride ? "idle" : "offline", { runId: "", cancellable: false });
  } else {
    emitActivity();
  }
  return getAssistantActivity();
}

/**
 * @param {any} [source]
 * @returns {any}
 */
function setModelReadySource(source) {
  modelReadySource = typeof source === "function" ? source : null;
  if (!activityState.runId && !activeOperation) {
    transitionActivity(activityModelReady() ? "idle" : "offline", { runId: "", cancellable: false });
  }
  return getAssistantActivity();
}

const runTransitionActivityMap = Object.freeze({
  preparing: "working",
  retrieving: "reading",
  generating: "working",
  awaitingCommit: "waiting",
  committed: "ready",
  aborted: "idle",
  failed: "error",
});

/**
 * @param {any} [capability]
 * @returns {any}
 */
function runCancelFunction(capability) {
  if (capability && typeof capability.cancel === "function") return capability.cancel;
  if (typeof activeAbortController?.abort !== "function") return null;
  const controller = activeAbortController;
  return () => controller.abort();
}

/**
 * @param {any} [run]
 * @param {any} [transition]
 * @param {any} [capability]
 * @returns {any}
 */
function reportRunTransition(run = {}, transition = "", capability = null) {
  const stateName = String(transition || run.state || "");
  const nextState = /** @type {Record<string, string>} */ (runTransitionActivityMap)[stateName] || "working";
  const owner = ownerForRun(run);
  const runId = String(run.id || "");
  // awaitingCommit means generation is done (user acts via Accept/Edit/
  // Reject), so Stop is not advertised there.
  const cancellable = !["committed", "aborted", "failed", "awaitingCommit"].includes(stateName);
  const cancel = cancellable ? runCancelFunction(capability) : null;
  if (cancel && runId) activeRunCapability = { runId, cancel };
  else if (!cancel || !runId || ["committed", "aborted", "failed"].includes(stateName)) activeRunCapability = null;
  return transitionActivity(nextState, {
    runId,
    projectId: String(run.projectId || ""),
    ownerAppId: owner.ownerAppId,
    targetObjectId: run.sourceScope?.sourceIds?.[0] || run.targetObjectId || "",
    startedAt: run.startedAt || "",
    cancellable: cancel !== null,
    bringToFrontTarget: owner.windowName,
  });
}

/**
 * @param {any} [meta]
 * @returns {any}
 */
function beginOperation(meta = {}) {
  const cancel = typeof meta.cancel === "function" ? meta.cancel : null;
  const operation = {
    runId: String(meta.runId || runReceiptUuidLike("op")),
    projectId: String(meta.projectId || ""),
    ownerAppId: String(meta.ownerAppId || ""),
    windowName: String(meta.windowName || ""),
    targetObjectId: String(meta.targetObjectId || ""),
    labelKey: String(meta.labelKey || ""),
    // cancellable is only true when a real cancel path exists right now; the
    // UI Stop button is bound to cancelActiveRun(), which needs one of these.
    cancellable: meta.cancellable === true && (cancel !== null || typeof activeAbortController?.abort === "function"),
    cancel,
    startedAt: new Date().toISOString(),
  };
  activeOperation = operation;
  transitionActivity(String(meta.state || "working"), {
    runId: operation.runId,
    projectId: operation.projectId,
    ownerAppId: operation.ownerAppId,
    targetObjectId: operation.targetObjectId,
    startedAt: operation.startedAt,
    cancellable: operation.cancellable,
    bringToFrontTarget: operation.windowName,
    labelKey: operation.labelKey || activityLabelKey("working"),
  });
  return cloneActivityState(operation);
}

/** @param {any} handle @param {{ ok?: boolean, error?: any }} [options] @returns {any} */
function endOperation(handle, { ok = true, error = null } = {}) {
  if (!activeOperation) return getAssistantActivity();
  if (handle && String(handle.runId || "") !== String(activeOperation.runId || "")) {
    return getAssistantActivity();
  }
  activeRunCapability = null;
  const cancelled = /** @type {any} */ (error)?.name === "AbortError";
  const finishedOperation = activeOperation;
  activeOperation = null;
  if (cancelled) {
    return transitionActivity("idle", {
      runId: "",
      ownerAppId: finishedOperation.ownerAppId,
      targetObjectId: "",
      startedAt: "",
      cancellable: false,
      bringToFrontTarget: "",
      labelKey: activityLabelKey("idle"),
    });
  }
  return transitionActivity(ok ? "ready" : "error", {
    runId: "",
    ownerAppId: finishedOperation.ownerAppId,
    targetObjectId: "",
    startedAt: "",
    cancellable: false,
    bringToFrontTarget: "",
  });
}

function cancelActiveRun() {
  if (activeOperation?.cancellable && typeof activeOperation.cancel === "function") {
    activeOperation.cancel();
    return { ok: true };
  }
  if (activityState.cancellable && activeRunCapability && typeof activeRunCapability.cancel === "function") {
    activeRunCapability.cancel();
    return { ok: true };
  }
  if (activityState.cancellable && typeof activeAbortController?.abort === "function") {
    activeAbortController.abort();
    return { ok: true };
  }
  return { ok: false, reason: "not-cancellable" };
}

function bringActivityToFront() {
  const target = activityState.bringToFrontTarget || "";
  if (target && typeof window.AISystem6WindowManager.openWindow === "function") {
    window.AISystem6WindowManager.openWindow(target);
    return { ok: true, target };
  }
  const owner = activityState.ownerAppId || activeOperation?.ownerAppId || "";
  if (owner && typeof bringAppToFront === "function") {
    bringAppToFront(owner);
    return { ok: true, target: owner };
  }
  return { ok: false, reason: "no-target" };
}

/**
 * @param {any} [now]
 * @returns {any}
 */
function checkStaleActivity(now = Date.now()) {
  if (!["working", "reading", "waiting"].includes(activityState.state)) return false;
  if (!activityState.lastTransitionAt) return false;
  if (now - activityState.lastTransitionAt < assistantActivityStaleRunMs) return false;
  activeOperation = null;
  activeRunCapability = null;
  transitionActivity("error", {
    runId: "",
    cancellable: false,
    labelKey: "activity_interrupted",
  });
  return true;
}

/**
 * @param {any} [reason]
 * @returns {any}
 */
function clearActivity(reason = "") {
  activeOperation = null;
  activeRunCapability = null;
  return transitionActivity(activityModelReady() ? "idle" : "offline", {
    runId: "",
    projectId: "",
    ownerAppId: "",
    targetObjectId: "",
    startedAt: "",
    cancellable: false,
    bringToFrontTarget: "",
    labelKey: reason ? `activity_${reason}` : "",
  });
}

/**
 * @param {any} [projectId]
 * @returns {any}
 */
function resetForProject(projectId) {
  activeOperation = null;
  activeRunCapability = null;
  return transitionActivity(activityModelReady() ? "idle" : "offline", {
    runId: "",
    projectId: String(projectId || ""),
    ownerAppId: "",
    targetObjectId: "",
    startedAt: "",
    cancellable: false,
    bringToFrontTarget: "",
  });
}

/**
 * @param {any} [listener]
 * @returns {any}
 */
function subscribeAssistantActivity(listener) {
  if (typeof listener !== "function") return () => {};
  activityListeners.add(listener);
  return () => activityListeners.delete(listener);
}

/**
 * @param {any} [prefix]
 * @returns {any}
 */
function runReceiptUuidLike(prefix) {
  if (typeof crypto?.randomUUID === "function") return crypto.randomUUID();
  return `${prefix}-${Date.now()}-${Math.random().toString(16).slice(2)}`;
}

/**
 * @param {any} [el]
 * @returns {any}
 */
function attachActivitySurface(el) {
  if (!el) return () => {};
  const apply = () => {
    const state = getAssistantActivity();
    el.dataset.assistantState = state.state;
    el.dataset.runState = state.state;
    el.dataset.activity = state.labelKey || state.state;
    if (state.runId) el.dataset.activityRunId = state.runId;
    else delete el.dataset.activityRunId;
    if (typeof tr === "function" && state.labelKey) {
      el.setAttribute("aria-label", tr(state.labelKey));
    } else {
      el.setAttribute("aria-label", state.state);
    }
  };
  apply();
  return subscribeAssistantActivity(apply);
}

window.AISystem6AssistantActivity = Object.freeze({
  states: assistantActivityStates,
  staleRunMs: assistantActivityStaleRunMs,
  getState: getAssistantActivity,
  subscribe: subscribeAssistantActivity,
  reportModelReady,
  setModelReadySource,
  reportRunTransition,
  beginOperation,
  endOperation,
  cancelActiveRun,
  bringToFront: bringActivityToFront,
  checkStale: checkStaleActivity,
  clearActivity,
  resetForProject,
  attachActivitySurface,
});
