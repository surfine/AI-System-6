// The System Status window, whole: the clock, the Model State and Cloud Model
// panels, the Model Meter, the about-stats list, and the two panels it appends
// (the assistant activity row and the recent runs), repainted every time the
// window opens or one of its facts changes.
//
// The window's markup stays in index.html: its labels are translated by the
// language pass and its cells are also written by the model monitor and the
// chat route (renderLocalModelState, the meter), so those cells are written
// here by textContent as before. The two panels the window used to build with
// createElement are Preact views (view.tsx) drawn into their containers.
//
// A boot window: tooling/runtime-manifest.mjs lists app/windows/system-status.js
// right after persistence-status.js, where renderSystemStatus used to live, so
// the names exist from that point of boot on. The callers (the window
// registry's onOpen, the cloud model, the chat route and About's repaint) call
// them by name.
//
// What stays classic: renderSystemClock (the menu bar clock shares it),
// renderLocalModelState (the Control Panel's model controls share it), the
// version and the project/disk records.

import { h } from "preact";
import {
  cloudConfig,
  cloudCredentialReady,
  getLocalModelDisplayName,
  isProjectMounted,
  localModelState,
  modelStatePanelEl,
  mountedTextDisk,
  projectReferences,
  sideAskEnabled,
  statusContextEl,
  statusCurrentTaskEl,
  statusModeEl,
  statusModelEl,
  statusModelStateEl,
  statusProjectEl,
  statusTextDiskEl,
  statusVersionEl,
  activeProjectId,
} from "../../../../app.ts";
import {
  cloudBalanceText,
  cloudModelRouteLabel,
  cloudUsageText,
  currentContextWindowText,
  latestCloudUsage,
  sessionCloudUsage,
} from "../../../core/chat-messages.ts";
import { tr } from "../../../core/config.ts";
import { modelStateCurrentStep, renderLocalModelState } from "../../../core/local-model-connection.ts";
import { isMultiFinderMode } from "../../../core/multi-finder.ts";
import { formatAppVersionCompact, renderSystemClock } from "../../../core/persistence-status.ts";
import { workspaceProfile, workspaceProfileDesktop } from "../../../core/workspace-profile.ts";
import { openTextFile } from "../../../features/documents-chat.ts";
import {
  getActiveProject,
  getMountedTextDiskChunks,
  getProjectFiles,
  getProjectScraps,
} from "../../../features/project-disk.ts";
import { drawInto } from "../../slot.ts";
import { runReceiptAppLabel } from "./model.ts";
import { AssistantActivityView, type AssistantActivityViewProps, RecentRunsView, type RecentRunRow } from "./view.tsx";

export function renderCloudStatePanel() {
  const nameEl = document.getElementById("system-cloud-name");
  const dotEl = document.getElementById("system-cloud-dot");
  const statusEl = document.getElementById("system-cloud-status");
  const contextEl = document.getElementById("system-cloud-context");
  const latestEl = document.getElementById("system-cloud-latest");
  const sessionEl = document.getElementById("system-cloud-session");
  const balanceEl = document.getElementById("system-cloud-balance");
  if (!nameEl) return;

  const cfg = (typeof cloudConfig !== "undefined") ? cloudConfig : null;
  nameEl.textContent = typeof cloudModelRouteLabel === "function"
    ? cloudModelRouteLabel(cfg)
    : (cfg?.model || "-");

  const realDot = document.getElementById("cloud-status-indicator");
  const connected = realDot?.classList.contains("is-connected");
  const errored = realDot?.classList.contains("is-error");
  if (dotEl) {
    dotEl.className = "cloud-status-dot" + (connected ? " is-connected" : errored ? " is-error" : "");
  }
  if (statusEl) {
    statusEl.textContent = connected ? tr("cloud_connected") : errored ? tr("cloud_error") : String(tr("cloud_active_hint").split(".")[0] || "");
  }

  if (contextEl) {
    contextEl.textContent = typeof currentContextWindowText === "function" ? currentContextWindowText(cfg) : "-";
  }

  if (latestEl) latestEl.textContent = (typeof cloudUsageText === "function" && typeof latestCloudUsage !== "undefined") ? cloudUsageText(latestCloudUsage) : "-";
  if (sessionEl) sessionEl.textContent = (typeof cloudUsageText === "function" && typeof sessionCloudUsage !== "undefined") ? cloudUsageText(sessionCloudUsage) : "-";

  if (balanceEl) {
    if (cfg?.balance) {
      balanceEl.textContent = typeof cloudBalanceText === "function" ? cloudBalanceText(cfg) : `${cfg.balance.currency || "CNY"} ${Number(cfg.balance.total).toFixed(2)}`;
    } else {
      try {
        // JSON.parse(null) is null, which the next line handles.
        const local = JSON.parse((localStorage.getItem("ai-system6-cloud-usage") as string));
        balanceEl.textContent = local?.cost_cny ? `Spent ¥${local.cost_cny.toFixed(4)}` : "-";
      } catch { balanceEl.textContent = "-"; }
    }
  }
}

export function renderSystemStatus() {
  const now = new Date();
  const project = getActiveProject();
  const projectFiles = getProjectFiles();
  const projectScraps = getProjectScraps();
  const projectRefs = isProjectMounted
    ? projectReferences.filter((reference) => reference.projectId === activeProjectId)
    : [];
  const mountedChunks = getMountedTextDiskChunks();
  const textDiskMounted = isProjectMounted
    && mountedTextDisk.projectId === activeProjectId
    && mountedChunks.length > 0;

  const isCloud = (typeof cloudConfig !== "undefined") && cloudConfig?.active && cloudCredentialReady();
  const cloudChosen = (typeof cloudConfig !== "undefined") && cloudConfig?.active && cloudConfig?.provider;

  renderSystemClock(now);
  // The Model State panel narrates the local LM Studio pipeline. When a cloud
  // model is active it is not the route in use, and showing "LM Studio
  // server … Waiting" next to a working cloud model reads as a broken status.
  // hidden coerces: a provider name hides the panel, false or undefined shows it.
  if (modelStatePanelEl) modelStatePanelEl.hidden = ((cloudChosen as unknown) as boolean);
  if (statusModelEl) statusModelEl.textContent = getLocalModelDisplayName();
  renderLocalModelState();
  renderCloudStatePanel();
  if (statusVersionEl) statusVersionEl.textContent = formatAppVersionCompact();
  if (statusProjectEl) statusProjectEl.textContent = project?.name || tr("no_project_mounted");
  if (statusTextDiskEl) {
    statusTextDiskEl.textContent = textDiskMounted
      ? tr("about_text_disk_summary", mountedTextDisk.files.length, mountedChunks.length)
      : tr("about_text_disk_none");
  }
  if (statusContextEl) {
    statusContextEl.textContent = tr("about_context_summary", projectFiles.length, projectScraps.length, projectRefs.length);
  }
  if (statusModelStateEl) {
    statusModelStateEl.textContent = isCloud
      ? tr("cloud_model")
      : (cloudChosen ? tr("cloud_model_pending") : modelStateCurrentStep());
  }
  if (statusCurrentTaskEl) {
    statusCurrentTaskEl.textContent = localModelState.running
      ? (localModelState.task || tr("working_locally"))
      : tr("no_current_task");
  }
  if (statusModeEl) {
    const modeLabel = isMultiFinderMode()
      ? `${tr("multifinder")} (${tr("multifinder_multi_task")})`
      : `${tr("finder")} (${tr("finder_single_task")})`;
    const workspaceLabel = tr(workspaceProfile === workspaceProfileDesktop ? "workspace_desktop" : "workspace_writing");
    statusModeEl.textContent = !isMultiFinderMode() && sideAskEnabled
      ? `${workspaceLabel} · ${modeLabel} · ${tr("sideask")}`
      : `${workspaceLabel} · ${modeLabel}`;
  }
  const activity = typeof window.AISystem6AssistantActivity?.getState === "function"
    ? window.AISystem6AssistantActivity.getState()
    : null;
  renderAssistantActivityRow(activity);
  const recentRuns = typeof window.AISystem6RunReceipts?.queryReceipts === "function"
    ? window.AISystem6RunReceipts.queryReceipts({ limit: 5 })
    : [];
  renderSystemRecentRuns(recentRuns);
  window.AISystem6WebPlatform?.renderProjectStorageStatus?.();
}

function ensureSystemStatusPanelContainer(id: string) {
  const pane = document.querySelector(".system-status-pane");
  if (!pane) return null;
  let el = document.getElementById(id);
  if (!el) {
    el = document.createElement("div");
    el.id = id;
    el.className = "system-status-subpanel";
    pane.append(el);
  }
  return el;
}

function renderAssistantActivityRow(activity: AssistantActivityState | null) {
  const container = ensureSystemStatusPanelContainer("assistant-activity-panel");
  if (!container) return;
  const stateName = activity?.state || "idle";
  const labelKey = activity?.labelKey || `activity_${stateName}`;
  const props: AssistantActivityViewProps = {
    title: tr("assistant_activity_label"),
    stateName,
    labelKey,
    label: tr(labelKey),
    runId: activity?.runId ? activity.runId : undefined,
    cancel: activity?.cancellable && typeof window.AISystem6AssistantActivity?.cancelActiveRun === "function"
      ? { text: tr("stop_generation"), onClick: () => window.AISystem6AssistantActivity.cancelActiveRun() }
      : null,
    front: (activity?.bringToFrontTarget || activity?.ownerAppId) && typeof window.AISystem6AssistantActivity?.bringToFront === "function"
      ? { text: tr("run_receipt_bring_to_front"), onClick: () => window.AISystem6AssistantActivity.bringToFront() }
      : null,
  };
  drawInto(container, "system-status-activity", h(AssistantActivityView, props));
}

function renderSystemRecentRuns(receipts: RunReceiptFile[] = []) {
  const container = ensureSystemStatusPanelContainer("system-recent-runs-panel");
  if (!container) return;
  const rows: RecentRunRow[] = receipts.map((receipt) => {
    const status = String(receipt.runReceipt?.status || "completed");
    const app = runReceiptAppLabel(receipt.runReceipt?.sourceAppId || "");
    const stamp = receipt.createdAt ? new Date(receipt.createdAt).toLocaleString() : "";
    return {
      id: receipt.id || "",
      text: `${tr(`run_status_${status}`)} · ${app} · ${stamp}`,
      onOpen: () => {
        if (typeof openTextFile === "function") openTextFile(receipt.id);
      },
    };
  });
  drawInto(
    container,
    "system-status-runs",
    h(RecentRunsView, { title: tr("recent_runs"), emptyText: tr("run_receipt_no_runs"), rows }),
  );
}

const systemStatusWindow = { renderSystemStatus, renderCloudStatePanel } as const;

export function installSystemStatusWindow(): void {
  Object.assign(window, systemStatusWindow);
}
