// The Control Panel window, whole: its tab strip (drawn through drawInto from
// the selected section), the tab switch and what each section does when it is
// shown, and the Local Model controls' find / load / set-up flow.
//
// The sections' panels stay in index.html. They are made of the settings' text
// fields and selects (endpoint, model names, context length, keys), which the
// input-method rule keeps out of any slot (tests/e2e/ime-control-panel.spec.mjs),
// and other modules fill them (local-model-connection, cloud-model,
// built-in-model-door, ios-app-switches, tinyjs-shell's native section). So the
// window draws the strip and shows or hides the panels by hand, as before.
// The status lines (#model-picker-status, #load-model-status) are written by
// those same modules too, so they stay textContent writes here.
//
// A boot window: app/windows/control-panel.js is listed in the runtime manifest
// right after core/persistence-status.js, where setControlTab() used to be
// declared and exposed, and installs setControlTab, wireControlTabs,
// refreshControlPanelModels, findLmStudioModels, loadSelectedLmStudioModel and
// setupLocalLmStudioModel on window from that point of boot on.

import { h } from "preact";
import { assignActiveChatModelIdentifier, contextLengthInput, contextMaxByModel, embeddingModelInput, findModelsButton, loadModelButton, loadModelStatusEl, localLmStudioConnectionEnabled, localModelState, modelInput, modelPickerStatusEl, refreshSystemSelectControls, setControlLoading, setupLocalModelButton } from "../../../../app.ts";
import { tr } from "../../../core/config.ts";
import { connectLocalLmStudio, findMatchingModel, friendlyLocalModelError, getContextLoadConfig, localModelSelectEl, modelContextKey, renderLocalConnectionStatus, setModelPickerOptions, syncLoadedLocalModel, updateContextMaxForCurrentModel, updateLocalModelState } from "../../../core/local-model-connection.ts";
import { scheduleSettingsSave } from "../../../core/persistence-status.ts";
import { hydrateSystemIcons } from "../../../core/system-icons.ts";
import { drawInto } from "../../slot.ts";
import { CONTROL_TABS, controlTabTarget } from "./model.ts";
import { controlTab } from "./state.ts";
import { ControlTabsView } from "./view.tsx";

/** The strip is this window's: the Chooser's rail wears the same class. */
function drawControlTabs() {
  const strip = document.querySelector<HTMLElement>(".control-panel .control-chooser");
  if (!strip) return;
  drawInto(strip, "control:tabs", h(ControlTabsView, { tabs: CONTROL_TABS, active: controlTab.value, label: tr, onSelect: setControlTab }));
  hydrateSystemIcons(strip);
}

export function setControlTab(name?: string) {
  const localInUse = typeof localModelState !== "undefined"
    && (localModelState?.ready || localModelState?.loaded);
  const target = controlTabTarget(name, localInUse);
  controlTab.value = target;
  drawControlTabs();
  // A tab the strip does not draw (the native section tinyjs-shell adds) is toggled by hand.
  (document.querySelectorAll(".control-panel [data-control-tab]") as NodeListOf<HTMLElement>).forEach((button) => {
    if (CONTROL_TABS.some((tab) => tab.name === button.dataset.controlTab)) return;
    const active = button.dataset.controlTab === target;
    button.classList.toggle("is-active", active);
    button.setAttribute("aria-selected", active ? "true" : "false");
  });
  (document.querySelectorAll(".control-panel [data-control-panel]") as NodeListOf<HTMLElement>).forEach((panel) => {
    const active = panel.dataset.controlPanel === target;
    panel.classList.toggle("is-active", active);
    panel.hidden = !active;
  });
  if (target === "local" && window.AISystem6Capabilities?.capabilityAvailable("device.status")) {
    // The module defines AISystem6BuiltInModelDoor when it loads, which is what the promise waits for.
    window.AISystem6LazyLoader.ensureBuiltInModelDoorModule().then(() => (window.AISystem6BuiltInModelDoor as NonNullable<Window["AISystem6BuiltInModelDoor"]>).show(), () => {});
  }
  // iPhone and iPad: the apps' switches live in General (ios-app-switches.js).
  if (target === "general" && window.AISystem6NativeShell?.platform === "ios") {
    window.AISystem6LazyLoader.ensureIosAppSwitchesModule().then(() => window.AISystem6IosAppSwitches?.show(), () => {});
  }
  if (typeof refreshSystemSelectControls === "function") refreshSystemSelectControls();
  if (typeof window.syncAiSourceChoice === "function") window.syncAiSourceChoice();

  // Control Panel has one stable desktop size. Clear any old session height
  // left by the former content-sized behavior while preserving its user-chosen
  // position; the portrait rule can still choose its own automatic height.
  const win: HTMLElement|null = document.querySelector(".control-panel");
  if (win) {
    win.style.height = "";
    win.style.maxHeight = "";
    window.AISystem6WorkingSession.scheduleWorkingSessionSave?.();
  }
}

export function wireControlTabs() {
  drawControlTabs();
  // Local model readiness is not known yet this early in boot; the markup's
  // own default (Cloud) stands until the window is actually opened, where
  // setControlTab() re-picks with real state.
}

let modelRefreshPromise: Promise<void>|null = null;

export async function refreshControlPanelModels() {
  if (!window.AISystem6LocalLMStudio) await window.AISystem6LazyLoader.ensureLocalLmStudioModule();
  if (modelRefreshPromise || localModelState.running) return modelRefreshPromise;
  modelRefreshPromise = findLmStudioModels({ automatic: true })
    .finally(() => {
      modelRefreshPromise = null;
    });
  return modelRefreshPromise;
}

export async function findLmStudioModels(options: { automatic?: boolean; } = {}) {
  setControlLoading(findModelsButton, true, tr("models_loading"));
  modelPickerStatusEl.textContent = tr("models_loading");
  updateLocalModelState({ server: false, models: false, loaded: false, ready: false, task: tr("models_loading") });

  try {
    if (!localLmStudioConnectionEnabled) {
      const connected = await connectLocalLmStudio({ toggle: false, silent: options.automatic === true });
      if (!connected) return;
    }
    const data = await window.AISystem6LocalLMStudio.listModels();

    const chatModels = Array.isArray(data.chatModels) ? data.chatModels : Array.isArray(data.models) ? data.models : [];
    const embeddingModels = Array.isArray(data.embeddingModels) ? data.embeddingModels : [];
    setModelPickerOptions(chatModels, embeddingModels);
    modelPickerStatusEl.textContent = tr("models_found_split", chatModels.length, embeddingModels.length);
    const loadedModel = syncLoadedLocalModel(data, chatModels);
    const selectedModel = findMatchingModel(chatModels, modelInput.value.trim());
    const loadedMatchesSelected = !!(loadedModel && selectedModel && (
      loadedModel.id === selectedModel.id || loadedModel.name === selectedModel.name
    ));
    const autoLoadReady = !!(data.autoLoad && selectedModel);
    updateLocalModelState({
      server: true,
      models: chatModels.length > 0,
      selected: !!modelInput.value.trim(),
      loaded: loadedMatchesSelected || autoLoadReady,
      ready: loadedMatchesSelected || autoLoadReady,
      task: "",
    });
    renderLocalConnectionStatus("ready", data);
    if (loadedModel) {
      modelPickerStatusEl.textContent = loadedMatchesSelected
        ? tr("models_auto_selected", loadedModel.name || loadedModel.id)
        : `${tr("models_found_split", chatModels.length, embeddingModels.length)} · Loaded: ${loadedModel.name || loadedModel.id}`;
    }

    if (!loadedModel && (chatModels.length === 1 || (chatModels.length && !chatModels.some((model) => model.id === modelInput.value.trim())))) {
      // The branch above requires at least one chat model.
      const selected = (chatModels[0] as LocalModelEntry);
      assignActiveChatModelIdentifier( "");
      modelInput.value = selected.id;
      if (localModelSelectEl()) (localModelSelectEl() as HTMLSelectElement).value = selected.id;
      updateContextMaxForCurrentModel();
      modelPickerStatusEl.textContent = tr("models_auto_selected", selected.name || selected.id);
      updateLocalModelState({ selected: true });
      scheduleSettingsSave();
    } else if (chatModels.length) {
      updateLocalModelState({ selected: !!modelInput.value.trim() });
    }
  } catch (error) {
    setModelPickerOptions([], []);
    modelPickerStatusEl.textContent = tr("models_failed", friendlyLocalModelError((error as Error).message));
    updateLocalModelState({ server: false, models: false, selected: !!modelInput.value.trim(), loaded: false, ready: false, task: "" });
  } finally {
    setControlLoading(findModelsButton, false);
  }
}

export async function loadSelectedLmStudioModel() {
  const model = modelInput.value.trim();
  if (!model) {
    loadModelStatusEl.textContent = tr("models_failed", tr("no_models_found"));
    return;
  }
  const contextConfig = getContextLoadConfig();
  if (!contextConfig) return;

  setControlLoading(loadModelButton, true, tr("load_model_loading"));
  loadModelStatusEl.textContent = tr("load_model_loading");
  updateLocalModelState({ server: true, selected: true, loaded: false, ready: false, running: true, task: tr("load_model_loading") });

  try {
    if (!localLmStudioConnectionEnabled) {
      const connected = await connectLocalLmStudio({ toggle: false });
      if (!connected) throw new Error("lmstudio_server_offline");
    }
    const data = await window.AISystem6LocalLMStudio.loadModel(model, {
      contextLength: contextConfig.contextLength,
    });
    const embeddingModel = embeddingModelInput?.value?.trim() || "";
    let embeddingWarning = "";
    if (embeddingModel) {
      try {
        await window.AISystem6LocalLMStudio.loadModel(embeddingModel);
      } catch (error) {
        embeddingWarning = (error as Error | undefined)?.message || String(error);
      }
    }

    assignActiveChatModelIdentifier( "");
    const loadedModel = data.model || model;
    const loadedContext = data.context_length || contextConfig.contextLength;
    modelInput.value = loadedModel;
    contextLengthInput.value = String(loadedContext);
    if (data.max_context_length) {
      contextMaxByModel[modelContextKey(loadedModel)] = {
        max: data.max_context_length,
        source: data.max_context_source || contextConfig.maxContextSource,
      };
      updateContextMaxForCurrentModel();
    }
    loadModelStatusEl.textContent = embeddingWarning
      ? `${tr("load_model_done", loadedModel, loadedContext)} ${tr("models_failed", embeddingWarning)}`
      : tr("load_model_done", loadedModel, loadedContext);
    updateLocalModelState({ server: true, models: true, selected: true, loaded: true, ready: true, running: false, task: "" });
    scheduleSettingsSave();
  } catch (error) {
    const message = friendlyLocalModelError((error as Error).message);
    loadModelStatusEl.textContent = tr("load_model_failed", message);
    updateLocalModelState({ server: message !== tr("lm_studio_unavailable_short"), loaded: false, ready: false, running: false, task: "" });
  } finally {
    setControlLoading(loadModelButton, false);
  }
}

export async function setupLocalLmStudioModel() {
  if (!setupLocalModelButton) return;
  setControlLoading(setupLocalModelButton, true, tr("load_model_loading"));
  setControlLoading(findModelsButton, true, tr("models_loading"));
  try {
    const connected = await connectLocalLmStudio({ toggle: false });
    if (connected && modelInput.value.trim()) await loadSelectedLmStudioModel();
  } finally {
    setControlLoading(setupLocalModelButton, false);
    setControlLoading(findModelsButton, false);
  }
}

const controlPanelWindow = {
  setControlTab,
  wireControlTabs,
  refreshControlPanelModels,
  findLmStudioModels,
  loadSelectedLmStudioModel,
  setupLocalLmStudioModel,
};

export type ControlPanelWindowApi = typeof controlPanelWindow;

export function installControlPanelWindow(): void {
  Object.assign(window, controlPanelWindow);
}
