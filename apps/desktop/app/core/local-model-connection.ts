// @ts-check
// Local model connection and selection.
//
// Owns: which local provider endpoint the desk is pointed at, whether it can be
// reached, which chat/embedding models it offers, which one is selected and
// loaded, the context-length options that follow from those models, and the
// Control Panel surfaces that report all of it.
//
// Depends on: the local model client (window.AISystem6LocalLMStudio), the desk's
// model state in app.js (localModelState, localLmStudioConnectionEnabled, the
// context-length maps), the Control Panel handles, and saveDeskState() when a
// choice is persisted. It does not own saving, the write lease, cross-window
// protocol, or the readiness poll - those live in persistence-status.js and
// local-model-monitor.js respectively. It was split out of persistence-status.js
// so a change to how the desk talks to a local server cannot reach into the
// save path.
//
// Entry points: connectLocalLmStudio(), detectLocalModelConnection(),
// resetAiConnection(), updateLocalModelState(), renderLocalModelState(),
// findLmStudioModels(), setupLocalLmStudioModel(), loadSelectedLmStudioModel().
// Behaviour is covered by the boot, Control Panel and model-state contracts.

import { activeChatModelIdentifier, assignActiveChatModelIdentifier, assignCloudConfig, assignEmbeddingModelCatalog, assignLocalLmStudioConnectionEnabled, assignLocalModelState, assignModelCatalog, cloudConfig, connectLocalModelButton, contextLengthByModel, contextLengthInput, contextLengthUserOverrides, contextMaxByModel, contextRamStatusEl, embeddingModelCatalog, embeddingModelInput, endpointInput, getLocalModelDisplayName, loadModelButton, loadModelStatusEl, localApiTokenInput, localAuthStatusEl, localBrowserPermissionStatusEl, localConnectionStatusEl, localCorsStatusEl, localLmStudioConnectionEnabled, localModelState, localProviderEl, modelCatalog, modelInput, modelPickerStatusEl, modelStateNextEl, modelStatePanelEl, refreshSystemSelectControls, saveCloudConfig, setCloudRuntimeApiKey, setControlLoading, statusCurrentTaskEl, statusModelStateEl } from "../../app.ts";
import { knownCloudContextWindow, refreshCloudUsageDisplay } from "./chat-messages.ts";
import { currentModelMaxContextTokens } from "./context-retrieval.ts";
import { exposeDeskGlobals } from "./desk-globals.ts";
import { isSmallLocalContext, tr } from "./config.ts";
import { scheduleRenderTasks, scheduleSettingsSave, setStatus } from "./persistence-status.ts";
import { setControlTab } from "../windows/windows/control-panel/window.ts";

/** A model's context ceiling and where it came from (the shape contextMaxByModel stores). */
export type ContextMaxRecord = { max: number; source?: string };

/** A model entry as this module reads it: the fields local-lmstudio-client's listModels() sets. */
export type LocalModelChoice = LocalModelEntry & {
  loaded?: boolean;
  loaded_context_length?: number;
  max_context_length?: number;
  max_context_source?: string;
};

/** The Control Panel model state (app.ts localModelState). */
type LocalModelStateFields = typeof localModelState;

/** The fields of a thrown value or an error body that carry its text. */
type ErrorTextFields = { message?: unknown; detail?: unknown; error?: unknown; code?: unknown; type?: unknown };

export function modelStateCurrentStep() {
  if (localModelState.running) return tr("model_step_running");
  if (localModelState.ready) return tr("model_step_ready");
  if (localModelState.loaded) return tr("model_step_loaded");
  if (localModelState.selected) return tr("model_step_selected");
  if (localModelState.models) return tr("model_step_models");
  if (localModelState.server) return tr("model_step_server");
  return tr("model_step_waiting");
}

export function modelStateNextKey(state: LocalModelStateFields = localModelState): string {
  if (state.running) return "model_next_running";
  if (!state.server) return "model_next_start_lm";
  if (!state.models) return "model_next_find_models";
  if (!state.selected) return "model_next_select_model";
  if (!state.loaded) return "model_next_load_model";
  return "model_next_ready";
}

export function updateLocalModelState(patch: Partial<LocalModelStateFields> = {}): void {
  assignLocalModelState( {
    ...localModelState,
    selected: !!modelInput.value.trim(),
    ...patch,
  });
  localModelState.next = modelStateNextKey(localModelState);
  // The menu-bar model indicator is the global status surface for both cloud
  // and local routes. Keep it in the same state transition as Control Panel so
  // a successful load (or disconnect) cannot leave the two surfaces disagreeing
  // until a later render frame or monitor poll.
  if (typeof refreshCloudUsageDisplay === "function") refreshCloudUsageDisplay();
  scheduleRenderTasks("localModelState");
}

export const contextMinLength = 4096;
export const contextDefaultLength = 8192;

export function parsePositiveInteger(value: unknown): number {
  const number = Number(value);
  return Number.isFinite(number) && number > 0 ? Math.floor(number) : 0;
}

export function modelContextKey(value: unknown = modelInput?.value): string {
  return String(value || "").trim().toLowerCase();
}

export function contextMaxRecordForModel(value: unknown = modelInput?.value): ContextMaxRecord | null {
  const key = modelContextKey(value);
  if (!key) return null;
  const stored = contextMaxByModel[key];
  if (stored?.max) return stored;

  const catalogMatch = findMatchingModel(modelCatalog, value);
  if (catalogMatch?.max_context_length) {
    return {
      max: catalogMatch.max_context_length,
      source: catalogMatch.max_context_source || "detected",
    };
  }

  return null;
}

export function describeContextMaxSource(source: unknown): string {
  if (source === "known") return tr("context_ram_source_known");
  return tr("context_ram_source_detected");
}

export function setContextMaxStatus(record: ContextMaxRecord | null | undefined): void {
  if (!contextRamStatusEl) return;
  if (!record?.max) {
    contextRamStatusEl.textContent = tr("context_ram_unknown");
    contextRamStatusEl.dataset.state = "unavailable";
    return;
  }
  const base = tr("context_ram_status", record.max, describeContextMaxSource(record.source));
  contextRamStatusEl.textContent = record.max < 131072
    ? `${base} ${tr("context_ram_below_ideal")}`
    : base;
  contextRamStatusEl.dataset.state = "ready";
}

export function updateContextMaxForCurrentModel(): ContextMaxRecord | null {
  const cloudActive = (typeof cloudConfig !== "undefined") && cloudConfig?.active;
  const cloudCtx = cloudActive && typeof knownCloudContextWindow === "function"
    ? knownCloudContextWindow(cloudConfig)
    : 0;
  const record = cloudActive
    ? (cloudCtx ? { max: cloudCtx, source: "known" } : null)
    : contextMaxRecordForModel();
  setContextMaxStatus(record);
  if (cloudCtx) setContextLengthOptions(record);
  else if (!cloudActive) normalizeContextLengthInput({ silent: true });
  return record;
}

export function contextLengthOptionsForMax(max: unknown): number[] {
  const limit = parsePositiveInteger(max);
  if (limit < contextMinLength) return [];
  const values: number[] = [];
  for (let value = contextMinLength; value <= limit; value *= 2) {
    values.push(value);
  }
  if (!values.includes(limit)) values.push(limit);
  return values;
}

export function rememberContextLengthForCurrentModel(userOverride: unknown = false): number {
  const key = modelContextKey();
  const value = parsePositiveInteger(contextLengthInput?.value);
  if (key && value) contextLengthByModel[key] = value;
  if (key && userOverride) contextLengthUserOverrides[key] = true;
  return value;
}

// A model that LM Studio already holds answers only at the length it was
// loaded with; a request that names another length is not addressed to that
// instance. So the loaded length outranks the model's maximum, and only a
// length the writer chose for the next Load outranks it.
export function loadedContextLengthForModel(value: unknown = modelInput?.value): number {
  const loaded = findMatchingModel(modelCatalog, value);
  return loaded?.loaded ? parsePositiveInteger(loaded.loaded_context_length) : 0;
}

export function setContextLengthOptions(record: ContextMaxRecord | null | undefined, loadedLength: number = 0): number {
  if (!contextLengthInput) return 0;
  const previous = parsePositiveInteger(contextLengthInput.value);
  contextLengthInput.disabled = false;
  if (!record?.max) {
    renderContextLengthPresets();
    return previous || 0;
  }

  const options = contextLengthOptionsForMax(record.max);
  const key = modelContextKey();
  const hasUserOverride = !!contextLengthUserOverrides[key];
  const remembered = hasUserOverride ? contextLengthByModel[key] : 0;
  const preferred = [remembered, hasUserOverride && previous && previous <= record.max ? previous : 0, loadedLength, record.max]
    .map(parsePositiveInteger)
    .find((value: number) => value && value <= record.max);
  if (!(localPhaseComposing && document.activeElement === contextLengthInput)) {
    contextLengthInput.value = String(preferred || options[options.length - 1] || "");
    rememberContextLengthForCurrentModel();
  }
  renderContextLengthPresets();
  return parsePositiveInteger(contextLengthInput.value);
}

export function normalizeContextLengthInput(options: { silent?: boolean } = {}): number {
  if (!contextLengthInput) return contextDefaultLength;
  if (localPhaseComposing && document.activeElement === contextLengthInput) {
    return parsePositiveInteger(contextLengthInput.value) || 0;
  }
  const record = contextMaxRecordForModel();
  let value = parsePositiveInteger(contextLengthInput.value);
  if (!record?.max) {
    setContextLengthOptions(record);
    setContextMaxStatus(record);
    if (value) rememberContextLengthForCurrentModel();
    return value || 0;
  }
  const loadedLength = loadedContextLengthForModel();
  setContextLengthOptions(record, loadedLength);
  value = parsePositiveInteger(contextLengthInput.value) || setContextLengthOptions(record, loadedLength);
  if (value > record.max) {
    value = record.max;
    contextLengthInput.value = String(value);
    if (!options.silent && loadModelStatusEl) {
      loadModelStatusEl.textContent = tr("context_length_clamped", record.max);
    }
  }
  contextLengthInput.value = String(value);
  rememberContextLengthForCurrentModel();
  setContextMaxStatus(record);
  return value;
}

export function getContextLoadConfig() {
  const model = modelInput.value.trim();
  const record = contextMaxRecordForModel(model);
  const userContextLength = parsePositiveInteger(contextLengthInput?.value);
  if (!record?.max) {
    if (!userContextLength) {
      loadModelStatusEl.textContent = tr("context_ram_required");
      return null;
    }
    rememberContextLengthForCurrentModel(true);
    return {
      contextLength: userContextLength,
      maxContextLength: userContextLength,
      maxContextSource: "user",
    };
  }

  const contextLength = normalizeContextLengthInput();
  if (!contextLength) {
    loadModelStatusEl.textContent = tr("context_ram_required");
    return null;
  }
  return {
    contextLength,
    maxContextLength: record.max,
    maxContextSource: record.source,
  };
}

export function currentContextRouteConfig() {
  const model = modelInput?.value?.trim() || "";
  const record = contextMaxRecordForModel(model);
  const contextLength = parsePositiveInteger(contextLengthInput?.value);
  if (!contextLength && !record?.max) return {};
  return {
    ...(contextLength ? { context_length: contextLength } : {}),
    ...(record?.max ? {
      max_context_length: record.max,
      max_context_source: record.source,
    } : contextLength ? {
      max_context_length: contextLength,
      max_context_source: "user",
    } : {}),
  };
}

export function renderLocalModelState() {
  const steps: Array<"server" | "models" | "selected" | "loaded" | "ready"> = ["server", "models", "selected", "loaded", "ready"];
  if (modelStatePanelEl) {
    steps.forEach((step: keyof LocalModelStateFields) => {
      const row = modelStatePanelEl.querySelector(`[data-model-step="${step}"]`);
      if (!row) return;
      const isDone = !!localModelState[step];
      row.classList.toggle("is-done", isDone);
      row.classList.toggle("is-current", !isDone && step === steps.find((candidate: keyof LocalModelStateFields) => !localModelState[candidate]));
      const status = row.querySelector("small");
      if (status) status.textContent = isDone ? tr("model_step_done") : tr("model_step_waiting");
    });
    modelStatePanelEl.classList.toggle("is-running", localModelState.running);
  }
  if (modelStateNextEl) {
    modelStateNextEl.textContent = localModelState.next === "model_next_running"
      ? tr("model_next_running", localModelState.task || tr("working_locally"))
      : tr(localModelState.next);
  }
  if (localModelState.ready && !localModelState.running) {
    const displayModel = getLocalModelDisplayName();
    if (loadModelButton) {
      loadModelButton.hidden = true;
      loadModelButton.disabled = false;
      loadModelButton.textContent = tr("load_model");
    }
    if (modelPickerStatusEl) {
      modelPickerStatusEl.hidden = true;
      modelPickerStatusEl.textContent = "";
    }
    if (loadModelStatusEl) loadModelStatusEl.textContent = tr("load_model_done", displayModel, contextLengthInput.value || 8192);
  } else {
    if (modelPickerStatusEl) modelPickerStatusEl.hidden = false;
    if (loadModelButton) {
      loadModelButton.hidden = false;
      loadModelButton.textContent = tr("load_model");
    }
  }
  if (statusModelStateEl) statusModelStateEl.textContent = modelStateCurrentStep();
  if (statusCurrentTaskEl) statusCurrentTaskEl.textContent = localModelState.running
    ? (localModelState.task || tr("working_locally"))
    : tr("no_current_task");
  if (typeof refreshCloudUsageDisplay === "function") refreshCloudUsageDisplay();
}

export const contextLengthPresetValues = [8192, 32768, 65536, 131072, 262144];

export function localModelSelectEl(): HTMLSelectElement | null {
  return document.getElementById("model-select") as HTMLSelectElement | null;
}

export function localEmbeddingModelSelectEl(): HTMLSelectElement | null {
  return document.getElementById("embedding-model-select") as HTMLSelectElement | null;
}

export function localManualModelInputEl(): HTMLInputElement | null {
  return document.getElementById("manual-model-fields") as HTMLInputElement | null;
}

export function contextLengthPresetEl(): HTMLSelectElement | null {
  return document.getElementById("context-length-preset") as HTMLSelectElement | null;
}

export function localConnectionErrorKey(error: unknown): string {
  const message = String((error as ErrorTextFields | null | undefined)?.message || error || "");
  if (/ollama_api_incompatible/.test(message)) return "local_connection_ollama_incompatible";
  if (/ollama_cors_or_offline|ollama_bad_response|ollama_unreachable/.test(message)) return "local_connection_ollama_unavailable";
  if (/ollama_model_missing/.test(message)) return "local_connection_ollama_no_models";
  if (/lmstudio_auth_failed/.test(message)) return "local_connection_auth_failed";
  if (/lmstudio_safari_unsupported/.test(message)) return "local_connection_safari_unsupported";
  if (/lmstudio_browser_permission_denied/.test(message)) return "local_connection_browser_permission_denied";
  // The desk's own server could not open the connection. CORS is irrelevant
  // on that path, so the message must not send the writer to LM Studio's CORS
  // switch.
  if (/lmstudio_unreachable/.test(message)) return "local_connection_lmstudio_down";
  if (/lmstudio_v1_required/.test(message)) return "local_connection_v1_required";
  if (/lmstudio_loopback_required|lmstudio_endpoint_invalid|local_model_path_not_allowed/.test(message)) return "local_connection_loopback_required";
  return "local_connection_cors_failed";
}

export function setLocalConnectionDetailStatus(element: HTMLElement | null | undefined, key: string): void {
  if (!element || !key) return;
  element.textContent = tr(key);
  element.dataset.state = /failed|denied/.test(key) ? "unavailable" : /verified|granted/.test(key) ? "ready" : "";
  // These diagnostics sit inside a collapsed disclosure so a healthy connection
  // reads as one line. A real failure has to stay visible, though, so anything
  // that went wrong opens it — including the token field, which is what an auth
  // failure needs the user to fill in.
  const details = element.closest("details");
  if (details && element.dataset.state === "unavailable") details.open = true;
}

export function configurePublicLmStudioControls() {
  if (!window.AISystem6LocalLMStudio) return;
  if (!window.AISystem6LocalLMStudio?.isPublicWebMode?.()) return;
  if (localProviderEl) {
    [...localProviderEl.options].forEach((option: HTMLOptionElement) => {
      const unavailable = option.value === "custom";
      option.hidden = unavailable;
      option.disabled = unavailable;
    });
    localProviderEl.disabled = false;
  }
  endpointInput.value = window.AISystem6LocalLMStudio.normalizeBaseUrl(endpointInput.value);
}

export function isOllamaLocalProvider() {
  return window.AISystem6LocalLMStudio?.currentProvider?.() === "ollama";
}

export function syncLocalProviderUi() {
  const ollama = isOllamaLocalProvider();
  const tokenField = document.getElementById("local-api-token")?.closest<HTMLElement>(".control-field");
  if (tokenField) tokenField.hidden = ollama;
  if (localAuthStatusEl) localAuthStatusEl.textContent = tr(ollama ? "local_auth_status_ollama" : "local_auth_status_optional");
}

export function openLocalModelApp() {
  const slashes = String.fromCharCode(47, 47);
  if (isOllamaLocalProvider()) {
    window.open(`https:${slashes}ollama.com/download`, "_blank", "noopener,noreferrer");
    return;
  }
  window.location.assign(`lmstudio:${slashes}`);
}

export function connectOrLaunchLocalModel() {
  const safariNeedsHttpEntry = window.AISystem6LocalLMStudio?.isSafariPublicWebUnsupported?.();
  if (localLmStudioConnectionEnabled || isOllamaLocalProvider() || safariNeedsHttpEntry) {
    connectLocalLmStudio({ toggle: true });
    return;
  }
  renderLocalConnectionStatus("connecting");
  openLocalModelApp();
  setTimeout(() => connectLocalLmStudio({ toggle: false }), 1200);
}

// Local setup is two sequential steps, and showing both at once was most of
// what made this panel feel long: before a connection exists the model pickers
// are empty and cannot do anything. Once it exists, the address you just
// connected to stops being worth a row of its own.
//
// The connect fields are *moved* between the two places rather than duplicated,
// so ids stay unique and their existing listeners keep working.
export let localPhaseComposing = false;
export let localPhaseHeld: boolean | undefined;
globalThis.document?.addEventListener?.("compositionstart", () => { localPhaseComposing = true; }, true);
globalThis.document?.addEventListener?.("compositionend", () => { localPhaseComposing = false; }, true);
export function syncLocalModelPhase(connected: boolean | undefined): void {
  const section = document.querySelector('[data-control-panel="local"]');
  if (!section) return;
  const connectFields = section.querySelector(".local-connect-fields");
  const modelFields = section.querySelector<HTMLElement>(".local-model-fields");
  const advanced = section.querySelector("#local-advanced-details");
  const connectButton = section.querySelector("#connect-local-model");
  const detectButton = section.querySelector("#detect-local-models");
  const loadButton = section.querySelector("#load-model");
  if (!connectFields || !modelFields || !advanced || !connectButton) return;

  // Moving the fields drops focus and the composition in them (template §4):
  // while a field in connectFields is focused or composing, the move waits
  // until it loses focus. Keep modelFields visible while connectFields is still
  // inside it so hiding modelFields does not hide and blur the focused field.
  const active = document.activeElement;
  const holding = !!(active && connectFields.contains(active) && (localPhaseComposing || active.matches("input, textarea")));
  modelFields.hidden = !connected && !(holding && advanced.contains(connectFields));
  if (holding) {
    if (localPhaseHeld === undefined) active.addEventListener("focusout", () => {
      const next = localPhaseHeld;
      localPhaseHeld = undefined;
      syncLocalModelPhase(next);
    }, { once: true });
    localPhaseHeld = connected;
  } else if (connected) {
    if (!advanced.contains(connectFields)) advanced.prepend(connectFields);
  } else if (advanced.contains(connectFields)) {
    connectButton.before(connectFields);
  }
  // One default per Local Model phase: Connect before a link exists, Load after.
  detectButton?.classList.remove("default");
  connectButton.classList.toggle("default", !connected);
  loadButton?.classList.toggle("default", !!connected);
  if (typeof refreshSystemSelectControls === "function") refreshSystemSelectControls();
}

export function renderLocalConnectionStatus(state: string, data: LocalModelList|null = null): void {
  const status = typeof localConnectionStatusEl !== "undefined"
    ? localConnectionStatusEl
    : document.getElementById("local-connection-status");
  const button = (typeof connectLocalModelButton !== "undefined"
    ? connectLocalModelButton
    : document.getElementById("connect-local-model") as HTMLButtonElement | null);
  if (!status || !button) return;
  syncLocalProviderUi();
  const ollama = isOllamaLocalProvider();
  if (state === "local_connection_waiting" && ollama) state = "local_connection_ollama_waiting";
  if (state === "local_connection_waiting" && window.AISystem6LocalLMStudio?.isSafariPublicWebUnsupported?.()) {
    state = "local_connection_safari_unsupported";
  }
  const safariUnsupported = state === "local_connection_safari_unsupported";
  const idleState = ["local_connection_waiting", "local_connection_ollama_waiting"].includes(state);
  status.dataset.state = state === "ready" ? "ready" : state.startsWith("local_connection_") && !idleState ? "unavailable" : "";
  syncLocalModelPhase(state === "ready");
  const hasToken = !!(typeof localApiTokenInput !== "undefined" && localApiTokenInput?.value?.trim());
  // The desk's own server reached LM Studio on this Mac: CORS and the
  // browser's local-network permission never entered the request, so the
  // detail lines say so instead of naming a switch the writer does not need.
  const viaDeskServer = data?.transport === "server";
  if (state === "connecting") {
    status.textContent = tr(ollama ? "local_connection_ollama_connecting" : "local_connection_connecting");
    setLocalConnectionDetailStatus(localAuthStatusEl, ollama ? "local_auth_status_ollama" : hasToken ? "local_auth_status_token" : "local_auth_status_optional");
    setLocalConnectionDetailStatus(localCorsStatusEl, "local_cors_status_waiting");
    setLocalConnectionDetailStatus(localBrowserPermissionStatusEl, "local_browser_permission_waiting");
    button.disabled = true;
    return;
  }
  button.disabled = safariUnsupported;
  if (state === "ready") {
    status.textContent = tr(
      ollama ? "local_connection_ollama_ready" : hasToken ? "local_connection_ready" : "local_connection_ready_no_token",
      data?.chatModels?.length || 0,
      data?.embeddingModels?.length || 0
    );
    setLocalConnectionDetailStatus(localAuthStatusEl, ollama ? "local_auth_status_ollama" : hasToken ? "local_auth_status_verified" : "local_auth_status_optional");
    setLocalConnectionDetailStatus(localCorsStatusEl, viaDeskServer ? "local_cors_status_not_required" : "local_cors_status_verified");
    const permission = viaDeskServer
      ? "server"
      : (["granted", "prompt", "denied"] as readonly unknown[]).includes(data?.browserPermission)
        ? data?.browserPermission
        : "unsupported";
    setLocalConnectionDetailStatus(localBrowserPermissionStatusEl, `local_browser_permission_${permission}`);
    button.textContent = tr(ollama ? "disconnect_ollama" : "disconnect_local_model");
    return;
  }
  if (state === "local_connection_no_models") {
    // The server answered; there is simply nothing installed to ask yet. The
    // connection stays on (embedding work may still use it) and the button
    // stays the disconnect toggle it was a moment ago.
    status.textContent = tr(ollama ? "local_connection_ollama_no_models" : "local_connection_no_models");
    button.textContent = tr(ollama ? "disconnect_ollama" : "disconnect_local_model");
    setLocalConnectionDetailStatus(localAuthStatusEl, ollama ? "local_auth_status_ollama" : hasToken ? "local_auth_status_verified" : "local_auth_status_optional");
    setLocalConnectionDetailStatus(localCorsStatusEl, viaDeskServer ? "local_cors_status_not_required" : "local_cors_status_verified");
    const permission = viaDeskServer
      ? "server"
      : (["granted", "prompt", "denied"] as readonly unknown[]).includes(data?.browserPermission)
        ? data?.browserPermission
        : "unsupported";
    setLocalConnectionDetailStatus(localBrowserPermissionStatusEl, `local_browser_permission_${permission}`);
    return;
  }
  button.textContent = tr(ollama ? "connect_ollama" : "open_and_connect_lm_studio");
  status.textContent = tr(state === "disconnected"
    ? (ollama ? "local_connection_ollama_disconnected" : "local_connection_disconnected")
    : state);
  setLocalConnectionDetailStatus(localAuthStatusEl, state === "local_connection_auth_failed"
    ? "local_auth_status_failed"
    : hasToken ? "local_auth_status_token" : "local_auth_status_optional");
  // A server-side connection that failed to open still proves the path: CORS
  // and browser access are not the cause, so neither line blames them.
  const deskServerAuthProblem = ["local_connection_auth_failed", "local_connection_v1_required"].includes(state);
  setLocalConnectionDetailStatus(localCorsStatusEl, deskServerAuthProblem
    ? "local_cors_status_verified"
    : state === "local_connection_lmstudio_down"
      ? "local_cors_status_not_required"
      : state === "disconnected" || idleState || safariUnsupported
        ? "local_cors_status_waiting"
        : "local_cors_status_failed");
  setLocalConnectionDetailStatus(localBrowserPermissionStatusEl, "local_browser_permission_waiting");
  if (state === "local_connection_lmstudio_down") {
    setLocalConnectionDetailStatus(localBrowserPermissionStatusEl, "local_browser_permission_server");
  } else if (state === "local_connection_browser_permission_denied") {
    setLocalConnectionDetailStatus(localBrowserPermissionStatusEl, "local_browser_permission_denied");
  } else if (safariUnsupported) {
    setLocalConnectionDetailStatus(localBrowserPermissionStatusEl, "local_browser_safari_unsupported");
  }
}

export async function connectLocalLmStudio(options: { toggle?: boolean; silent?: boolean; signal?: AbortSignal | null } = {}): Promise<LocalModelList | null> {
  if (!window.AISystem6LocalLMStudio) await window.AISystem6LazyLoader.ensureLocalLmStudioModule();
  if (window.AISystem6LocalLMStudio?.isSafariPublicWebUnsupported?.()) {
    renderLocalConnectionStatus("local_connection_safari_unsupported");
    return null;
  }
  if (localLmStudioConnectionEnabled && options.toggle !== false) {
    assignLocalLmStudioConnectionEnabled( false);
    setModelPickerOptions([], []);
    updateLocalModelState({ server: false, models: false, loaded: false, ready: false, running: false, task: "" });
    renderLocalConnectionStatus("disconnected");
    scheduleSettingsSave();
    return null;
  }
  renderLocalConnectionStatus("connecting");
  try {
    endpointInput.value = window.AISystem6LocalLMStudio.normalizeBaseUrl(endpointInput.value);
    const data = await window.AISystem6LocalLMStudio.listModels({ signal: options.signal });
    const chatModels: LocalModelChoice[] = Array.isArray(data.chatModels) ? data.chatModels : Array.isArray(data.models) ? data.models : [];
    const embeddingModels: LocalModelChoice[] = Array.isArray(data.embeddingModels) ? data.embeddingModels : [];
    setModelPickerOptions(chatModels, embeddingModels);
    const loadedModel = syncLoadedLocalModel(data, chatModels);
    let selectedModel: LocalModelChoice | null | undefined = loadedModel
      || findMatchingModel(chatModels, activeChatModelIdentifier)
      || findMatchingModel(chatModels, modelInput.value.trim());
    if (selectedModel && loadedModel) {
      modelInput.value = selectedModel.id;
      const modelSelect = localModelSelectEl();
      if (modelSelect) modelSelect.value = selectedModel.id;
      updateContextMaxForCurrentModel();
    }
    // A previous endpoint can leave its model id in the shared input. Normal
    // picker mode must select from the new endpoint's actual inventory or the
    // connection looks successful while every composer remains disabled.
    // Manual mode intentionally keeps the operator's explicit model id.
    if (!selectedModel && chatModels.length && !isManualLocalModelMode()) {
      selectedModel = chatModels[0];
      modelInput.value = selectedModel?.id ?? "";
      const modelSelect = localModelSelectEl();
      if (modelSelect) modelSelect.value = selectedModel?.id ?? "";
      updateContextMaxForCurrentModel();
    }
    const ready = !!(selectedModel && (data.autoLoad || loadedModel?.id === selectedModel.id));
    if (modelPickerStatusEl) {
      modelPickerStatusEl.textContent = tr("models_found_split", chatModels.length, embeddingModels.length);
    }
    updateLocalModelState({
      server: true,
      models: chatModels.length > 0,
      selected: !!selectedModel,
      loaded: ready,
      ready,
      running: false,
      task: "",
    });
    assignLocalLmStudioConnectionEnabled( true);
    // Reaching the server is not the same as having a chat model to ask.
    // "Connected · 0 chat" read as a success while every composer stayed
    // disabled; say the one thing the writer has to do.
    renderLocalConnectionStatus(chatModels.length ? "ready" : "local_connection_no_models", data);
    scheduleSettingsSave();
    return data;
  } catch (error) {
    assignLocalLmStudioConnectionEnabled( false);
    renderLocalConnectionStatus(localConnectionErrorKey(error));
    updateLocalModelState({ server: false, models: false, loaded: false, ready: false, running: false, task: "" });
    if (!options.silent) setStatus(tr(localConnectionErrorKey(error)), { notify: false });
    return null;
  }
}

export function isManualLocalModelMode() {
  return !!localManualModelInputEl()?.checked;
}

export function optionTextForModel(model: LocalModelChoice | null | undefined): string {
  return model?.name && model.name !== model.id ? `${model.name} (${model.id})` : model?.id || "";
}

export function setSelectOptions(select: HTMLSelectElement | null | undefined, models: readonly LocalModelChoice[], value: unknown): void {
  if (!select) return;
  const currentValue = String(value || "").trim();
  select.replaceChildren();
  models.forEach((model: LocalModelChoice) => {
    const option = document.createElement("option");
    option.value = model.id;
    option.textContent = optionTextForModel(model);
    select.append(option);
  });
  if (currentValue && ![...select.options].some((option: HTMLOptionElement) => option.value === currentValue)) {
    const option = document.createElement("option");
    option.value = currentValue;
    option.textContent = currentValue;
    select.append(option);
  }
  select.value = currentValue || select.options[0]?.value || "";
  select.disabled = select.options.length === 0;
}

export function syncLocalModelControls() {
  const manual = isManualLocalModelMode();
  const modelSelect = localModelSelectEl();
  const embeddingSelect = localEmbeddingModelSelectEl();
  if (modelSelect) {
    modelSelect.hidden = manual;
    modelSelect.disabled = manual || modelSelect.options.length === 0;
  }
  if (embeddingSelect) {
    embeddingSelect.hidden = manual;
    embeddingSelect.disabled = manual || embeddingSelect.options.length === 0;
  }
  if (modelInput) {
    modelInput.hidden = !manual;
    modelInput.disabled = !manual;
  }
  if (embeddingModelInput) {
    embeddingModelInput.hidden = !manual;
    embeddingModelInput.disabled = !manual;
  }
  if (typeof refreshSystemSelectControls === "function") refreshSystemSelectControls();
}

export function renderContextLengthPresets() {
  const select = contextLengthPresetEl();
  if (!select) return;
  const currentValue = String(contextLengthInput?.value || "").trim();
  const max = Number(typeof currentModelMaxContextTokens === "function" ? currentModelMaxContextTokens() : 0);
  const values = contextLengthPresetValues.filter((value: number) => !max || value <= max);
  if (max && !values.includes(max)) values.push(max);
  if (currentValue && !values.includes(Number(currentValue))) values.push(Number(currentValue));
  values.sort((a: number, b: number) => a - b);
  select.replaceChildren();
  const placeholder = document.createElement("option");
  placeholder.value = "";
  placeholder.textContent = typeof tr === "function" ? tr("context_length_preset") : "Preset";
  select.append(placeholder);
  values.filter((value: number) => Number.isFinite(value) && value > 0).forEach((value: number) => {
    const option = document.createElement("option");
    option.value = String(value);
    option.textContent = String(value);
    select.append(option);
  });
  select.value = "";
  if (typeof refreshSystemSelectControls === "function") refreshSystemSelectControls();
  syncSmallContextHint();
}

// Under 16K the desk switches to the short guardrails (config.js); the
// Control Panel says so beside the length, so a small window is a choice the
// writer can see rather than a quiet downgrade.
export function syncSmallContextHint() {
  const hint = document.getElementById("context-length-small-hint");
  if (!hint) return;
  const value = parsePositiveInteger(contextLengthInput?.value);
  hint.hidden = !(typeof isSmallLocalContext === "function" && isSmallLocalContext(value));
}

export function setModelPickerOptions(chatModels: readonly LocalModelChoice[] | null | undefined, embeddingModels: readonly LocalModelChoice[] | null | undefined = []): void {
  const previousChatModel = modelInput?.value || "";
  const previousEmbeddingModel = embeddingModelInput?.value || "";
  const modelSelect = localModelSelectEl();
  const embeddingSelect = localEmbeddingModelSelectEl();
  assignModelCatalog( Array.isArray(chatModels) ? chatModels : []);
  assignEmbeddingModelCatalog( Array.isArray(embeddingModels) ? embeddingModels : []);

  if (modelCatalog.length) {
    const selected = findMatchingModel(modelCatalog, previousChatModel) || (previousChatModel ? null : modelCatalog[0]);
    if (selected) modelInput.value = selected.id;
    if (selected?.max_context_length) {
      contextMaxByModel[modelContextKey(selected.id)] = {
        max: selected.max_context_length,
        source: selected.max_context_source || "detected",
      };
    }
  }
  setSelectOptions(modelSelect, modelCatalog, modelInput?.value || previousChatModel);

  if (embeddingModelCatalog.length) {
    const selectedEmbedding = findMatchingModel(embeddingModelCatalog, previousEmbeddingModel) || (previousEmbeddingModel ? null : embeddingModelCatalog[0]);
    if (selectedEmbedding) embeddingModelInput.value = selectedEmbedding.id;
  }
  setSelectOptions(embeddingSelect, embeddingModelCatalog, embeddingModelInput?.value || previousEmbeddingModel);
  window.AISystem6ModelRoles?.syncSelects?.(modelCatalog);
  syncLocalModelControls();
  updateContextMaxForCurrentModel();
  renderContextLengthPresets();
}

export function friendlyLocalModelError(message: unknown = ""): string {
  const text = String(message || "");
  if (/ollama_cors_or_offline|ollama_bad_response/i.test(text)) return tr("local_connection_ollama_unavailable");
  if (/ollama_api_incompatible/i.test(text)) return tr("local_connection_ollama_incompatible");
  if (/ollama_model_missing/i.test(text)) return tr("local_connection_ollama_no_models");
  if (/ECONNREFUSED|Failed to fetch|fetch failed|NetworkError|ENOTFOUND|EHOSTUNREACH|ETIMEDOUT/i.test(text)) {
    return tr("lm_studio_unavailable_short");
  }
  // The commonest local failure by far, and the one that reached a reader raw:
  // the server is up and answering, but the model this desk has selected is not
  // among the ones downloaded into it. The name is the useful part, so it is
  // kept; the upstream code is not a sentence and was never meant to be read.
  const missingModel = text.match(/(?:Failed to load LLM|not found in downloaded models)[^'"“]*['"“]([^'"”]+)['"”]/i)
    || text.match(/model_not_found[^'"“]*['"“]([^'"”]+)['"”]/i);
  if (missingModel) return tr("local_model_not_downloaded", missingModel[1]);
  if (/model_not_found|not found in downloaded models|Failed to load LLM/i.test(text)) {
    return tr("local_model_not_downloaded", "");
  }
  return text || tr("lm_studio_unavailable_short");
}

export function firstErrorText(...values: unknown[]): string {
  for (const value of values) {
    if (!value) continue;
    if (typeof value === "string") return value;
    if (typeof value === "object") {
      const fields: ErrorTextFields = value;
      const nested = firstErrorText(fields.message, fields.detail, fields.error, fields.code, fields.type);
      if (nested) return nested;
      try {
        return JSON.stringify(value);
      } catch {
        return String(value);
      }
    }
    return String(value);
  }
  return "";
}

export function findMatchingModel(models: readonly LocalModelChoice[], value: unknown): LocalModelChoice | null {
  const modelName = String(value || "").trim();
  if (!modelName) return null;
  return models.find((model: LocalModelChoice) => model.id === modelName || model.name === modelName)
    || models.find((model: LocalModelChoice) => model.id.includes(modelName) || model.name?.includes(modelName))
    || null;
}

export function loadedChatModelFromResponse(data: LocalModelList | null | undefined, chatModels: readonly LocalModelChoice[]): LocalModelChoice | null {
  if (!data?.loaded) return null;
  return findMatchingModel(chatModels, data.loaded_model || data.loadedModel || data.model || "")
    || chatModels.find((model: LocalModelChoice) => model.loaded)
    || null;
}

export function syncLoadedLocalModel(data: LocalModelList, chatModels: readonly LocalModelChoice[]): LocalModelChoice | null {
  const loadedModel = loadedChatModelFromResponse(data, chatModels);
  if (!loadedModel) return null;
  assignActiveChatModelIdentifier( "");
  if (data.loaded_context_length) {
    contextLengthInput.value = String(data.loaded_context_length);
    syncSmallContextHint();
  }
  if (loadedModel.max_context_length) {
    contextMaxByModel[modelContextKey(loadedModel.id)] = {
      max: loadedModel.max_context_length,
      source: loadedModel.max_context_source || "detected",
    };
  }
  return loadedModel;
}

export async function detectLocalModelConnection(): Promise<boolean> {
  const provider = (document.getElementById("local-provider") as HTMLSelectElement | null);
  const status = document.getElementById("local-detection-status");
  const button = (document.getElementById("detect-local-models") as HTMLButtonElement | null);
  if (!provider) return false;
  setControlLoading(button, true, tr("local_detection_checking"));
  for (const candidate of ["lm-studio", "ollama"]) {
    provider.value = candidate;
    provider.dispatchEvent(new Event("change", { bubbles: true }));
    const data = await connectLocalLmStudio({ toggle: false, silent: true });
    if (data) {
      if (status) status.textContent = tr(candidate === "ollama" ? "local_detection_found_ollama" : "local_detection_found_lm_studio");
      setControlLoading(button, false);
      return true;
    }
  }
  if (status) status.textContent = tr("local_detection_none");
  setControlLoading(button, false);
  return false;
}

export async function resetAiConnection() {
  if (!window.AISystem6LocalLMStudio) await window.AISystem6LazyLoader.ensureLocalLmStudioModule();
  window.AISystem6ClioImages?.invalidateCredentials?.("clio_image_connection_reset");
  window.AISystem6ClioProvider?.setPreference?.("auto", { persist: false });
  assignLocalLmStudioConnectionEnabled( false);
  const provider = (document.getElementById("local-provider") as HTMLSelectElement | null);
  if (provider) provider.value = "lm-studio";
  endpointInput.value = window.AISystem6LocalLMStudio.defaultBaseUrl("lm-studio");
  modelInput.value = "";
  if (typeof embeddingModelInput !== "undefined" && embeddingModelInput) embeddingModelInput.value = "";
  setModelPickerOptions([], []);
  updateLocalModelState({ server: false, models: false, selected: false, loaded: false, ready: false, running: false, task: "" });
  renderLocalConnectionStatus("local_connection_waiting");
  if (typeof cloudConfig !== "undefined") assignCloudConfig( null);
  if (typeof saveCloudConfig === "function") saveCloudConfig();
  if (typeof setCloudRuntimeApiKey === "function") setCloudRuntimeApiKey("");
  const cloudProvider = (document.getElementById("cloud-provider") as HTMLSelectElement | null);
  const cloudKey = (document.getElementById("cloud-api-key") as HTMLInputElement | null);
  const cloudModel = (document.getElementById("cloud-model") as HTMLInputElement | null);
  if (cloudProvider) cloudProvider.value = "";
  if (cloudKey) cloudKey.value = "";
  if (cloudModel) cloudModel.value = "";
  document.getElementById("cloud-model-select")?.replaceChildren();
  await window.AISystem6DeskState.saveDeskState();
  setStatus(tr("reset_ai_connection_done"), { notify: false });
  setControlTab("cloud");
  return true;
}

// Control Panel used to be one long scroll; a phone user could not always
// reach the close box below it. It is now three tabs (Local Model / Cloud
// Model / General), each short enough to fit one screen, following the same
// static tab-switch pattern as the Liquid Cover inspector.


// Read by code outside the module graph (islands bundles, vendor and head
// scripts, Swift shells, lazy presence checks).
exposeDeskGlobals({
  get friendlyLocalModelError() { return friendlyLocalModelError; },
});
