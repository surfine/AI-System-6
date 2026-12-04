// @ts-check
// Assistant Activity — a single source of truth for "what the AI is doing
// right now", derived only from real runtime events (model readiness, writing
// agent run transitions, long tasks, checkpoints, completion, failure,
// cancellation). It never invents states and never fakes a "Thinking…"
// animation. The appearance system is not consulted; surfaces consume the
// state through data-* hooks or subscribe().

import { activeAbortController } from "../../app.ts";
import { bringAppToFront } from "./multi-finder.ts";
import { tr } from "./config.ts";

export const assistantActivityStates = Object.freeze(["offline", "idle", "reading", "working", "waiting", "ready", "error"]);
export const assistantActivityStaleRunMs = 5 * 60 * 1000;
export const assistantActivityStaleCheckMs = 30 * 1000;
export const assistantActivityReadyClearMs = 4000;

/** The desk's one activity record. Fields are written by the transitions
 * below; runId stays empty when no run or operation owns the desk.
 */
export type ActivityState={ state: string; labelKey: string; runId: string; projectId: string; ownerAppId: string; targetObjectId: string; startedAt: string; cancellable: boolean; bringToFrontTarget: string; lastTransitionAt: number; };
/** The fields a transition may set; state and lastTransitionAt are the transition's own. */
export type ActivityMeta=Partial<Omit<ActivityState, "state" | "lastTransitionAt">>;
/** A run reported by the writing-agent runtime (it carries more than this).
 */
export type ActivityRun={ taskKind?: string; state?: string; id?: string; projectId?: string; sourceScope?: { sourceIds?: string[]; }; targetObjectId?: string; startedAt?: string; };
/** An operation registered through beginOperation, and its real cancel path.
 */
export type ActivityOperation={ runId: string; projectId: string; ownerAppId: string; windowName: string; targetObjectId: string; labelKey: string; cancellable: boolean; cancel: (() => void)|null; startedAt: string; };
/** The cancel capability a run reports.
 */
export type ActivityCancelCapability={ cancel?: () => void; };
export type ActivityListenerSet=Set<(state: ActivityState) => void>;
/** Fields a transition may overwrite.  @typedef {Partial<ActivityState>} ActivityMeta */
export const activityListeners: ActivityListenerSet = new Set();
export let activityState: ActivityState = {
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
export let modelReadyOverride: boolean|null = null;
export let modelReadySource: (() => unknown)|null = null;
export let activeOperation: ActivityOperation|null = null;
// The real cancel path for run-transition reporting. It is set only when a
// genuine cancel function exists (an explicit capability from the reporting
// runtime, or the live activeAbortController that owns the run's signal), so
// cancellable === true never advertises a Stop that cannot stop anything.
export let activeRunCapability: { runId: string; cancel: () => void; }|null = null;
export let staleCheckTimer: number|null = null;
export let readyClearTimer: number|null = null;

export function activityLabelKey(state: string): string {
  return `activity_${state}`;
}

export function activityModelReady() {
  if (modelReadyOverride !== null) return modelReadyOverride === true;
  if (typeof modelReadySource === "function") return modelReadySource() === true;
  return false;
}

export function cloneActivityState<T>(state: T): T {
  return { ...state };
}

export function emitActivity() {
  activityListeners.forEach((listener) => {
    try {
      listener(cloneActivityState(activityState));
    } catch (error) {
      console.warn("Assistant activity listener failed.", error);
    }
  });
}

export function scheduleStaleCheck() {
  if (staleCheckTimer || typeof setInterval !== "function") return;
  staleCheckTimer = setInterval(() => {
    checkStaleActivity();
  }, assistantActivityStaleCheckMs);
}

export function clearReadyTimer() {
  if (readyClearTimer && typeof clearTimeout === "function") {
    clearTimeout(readyClearTimer);
    readyClearTimer = null;
  }
}

export function transitionActivity(nextState: string, meta: ActivityMeta = {}): ActivityState {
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

export function ownerForRun(run: ActivityRun = {}): { ownerAppId: string; windowName: string; } {
  const taskKind = String(run.taskKind || "").toLowerCase();
  if (taskKind === "reader") return { ownerAppId: "reader", windowName: "reader" };
  if (taskKind === "scrapbook") return { ownerAppId: "scrapbook", windowName: "scrapbook" };
  if (taskKind === "docmap-question") return { ownerAppId: "teachText", windowName: "questionSheet" };
  return { ownerAppId: "clioTalk", windowName: "assistant" };
}

export function getAssistantActivity() {
  const derived = { ...activityState };
  if (!derived.runId && !activeOperation && !activityModelReady()) {
    derived.state = "offline";
    derived.labelKey = activityLabelKey("offline");
    derived.cancellable = false;
  }
  return cloneActivityState(derived);
}

export function reportModelReady(ready: boolean): ActivityState {
  modelReadyOverride = ready === true;
  if (!activityState.runId && !activeOperation) {
    transitionActivity(modelReadyOverride ? "idle" : "offline", { runId: "", cancellable: false });
  } else {
    emitActivity();
  }
  return getAssistantActivity();
}

export function setModelReadySource(source: (() => unknown)|null): ActivityState {
  modelReadySource = typeof source === "function" ? source : null;
  if (!activityState.runId && !activeOperation) {
    transitionActivity(activityModelReady() ? "idle" : "offline", { runId: "", cancellable: false });
  }
  return getAssistantActivity();
}

export const runTransitionActivityMap = Object.freeze({
  preparing: "working",
  retrieving: "reading",
  generating: "working",
  awaitingCommit: "waiting",
  committed: "ready",
  aborted: "idle",
  failed: "error",
});

export function runCancelFunction(capability: ActivityCancelCapability|null): (() => void)|null {
  if (capability && typeof capability.cancel === "function") return capability.cancel;
  if (typeof activeAbortController?.abort !== "function") return null;
  const controller = activeAbortController;
  return () => controller.abort();
}

export function reportRunTransition(run: ActivityRun = {}, transition: string = "", capability: ActivityCancelCapability|null = null): ActivityState {
  const stateName = String(transition || run.state || "");
  const nextState = (runTransitionActivityMap as Record<string, string>)[stateName] || "working";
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

export function beginOperation(meta: { runId?: string; projectId?: string; ownerAppId?: string; windowName?: string; targetObjectId?: string; labelKey?: string; cancellable?: boolean; cancel?: (() => void)|null; state?: string; } = {}): ActivityOperation {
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

export function endOperation(handle: { runId?: string; }|null, { ok = true, error = null }: { ok?: boolean; error?: unknown; } = {}): ActivityState {
  if (!activeOperation) return getAssistantActivity();
  if (handle && String(handle.runId || "") !== String(activeOperation.runId || "")) {
    return getAssistantActivity();
  }
  activeRunCapability = null;
  const cancelled = (error as { name?: string } | null)?.name === "AbortError";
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

export function cancelActiveRun() {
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

export function bringActivityToFront() {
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

export function checkStaleActivity(now: number = Date.now()): boolean {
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

export function clearActivity(reason: string = ""): ActivityState {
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

export function resetForProject(projectId: string): ActivityState {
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

export function subscribeAssistantActivity(listener: (state: ActivityState) => void): () => void {
  if (typeof listener !== "function") return () => {};
  activityListeners.add(listener);
  return () => activityListeners.delete(listener);
}

export function runReceiptUuidLike(prefix: string): string {
  if (typeof crypto?.randomUUID === "function") return crypto.randomUUID();
  return `${prefix}-${Date.now()}-${Math.random().toString(16).slice(2)}`;
}

export function attachActivitySurface(el: HTMLElement|null): () => void {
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

window.AISystem6AssistantActivity = (Object.freeze({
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
}) as NonNullable<Window["AISystem6AssistantActivity"]>);
