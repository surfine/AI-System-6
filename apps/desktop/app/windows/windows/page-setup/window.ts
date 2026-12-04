// The Page Setup window, whole: the paper, orientation and density choosers,
// the restore from the desk's settings, and the save the controls write back.
// `pageSetupSettings` itself stays in app.js: the print pipeline
// (projectCdPaperMetrics and the print stylesheet) and word-export.js read it,
// and persistence-status.js saves and restores it with the rest of the desk.
//
// Page Setup's classic code lived in features/project-cd-print.js, a lazy
// module, so this window rides the lazy islands bundle and installs when that
// module loads (installPageSetupWindow, template §2).

import { tr } from "../../../core/config.ts";
import { setStatus } from "../../../core/persistence-status.ts";
import { assignPageSetupSettings, pageSetupInputs, pageSetupSettings } from "../../../../app.ts";

const defaultPageSetupSettings = Object.freeze({
  paper: "a4",
  orientation: "portrait",
  density: "manuscript",
});

interface PageSetupState {
  paper: string;
  orientation: string;
  density: string;
  [key: string]: string;
}

interface PageSetupInput {
  paper?: unknown;
  orientation?: unknown;
  density?: unknown;
  [key: string]: unknown;
}

function normalizePageSetupState(state: PageSetupInput = {}): PageSetupState {
  const paper =
    typeof state.paper === "string" && ["a4", "letter"].includes(state.paper)
      ? state.paper
      : defaultPageSetupSettings.paper;
  const orientation =
    typeof state.orientation === "string" && ["portrait", "landscape"].includes(state.orientation)
      ? state.orientation
      : defaultPageSetupSettings.orientation;
  const density =
    typeof state.density === "string" && ["manuscript", "compact"].includes(state.density)
      ? state.density
      : defaultPageSetupSettings.density;
  return { paper, orientation, density };
}

export function syncPageSetupControls(): void {
  assignPageSetupSettings(normalizePageSetupState(pageSetupSettings));
  for (const input of Array.from(pageSetupInputs)) {
    input.checked = pageSetupSettings[(input.dataset.pageSetupKey || "") as keyof typeof pageSetupSettings] === input.value;
  }
}

export function restorePageSetupState(state: PageSetupInput = {}): void {
  assignPageSetupSettings(normalizePageSetupState(state));
  syncPageSetupControls();
}

export function updatePageSetupFromControls(): void {
  const next: PageSetupInput = { ...pageSetupSettings };
  for (const input of Array.from(pageSetupInputs)) {
    if (input.checked) next[input.dataset.pageSetupKey || ""] = input.value;
  }
  assignPageSetupSettings(normalizePageSetupState(next));
  syncPageSetupControls();
  window.AISystem6DeskState.saveDeskState();
  setStatus(tr("page_setup_saved"));
}

export function openPageSetup(): void {
  syncPageSetupControls();
  window.AISystem6WindowManager.openWindow("pageSetup");
}

const pageSetupWindow = {
  openPageSetup,
  restorePageSetupState,
  updatePageSetupFromControls,
} as const;

export function installPageSetupWindow(): void {
  Object.assign(window, pageSetupWindow);
}
