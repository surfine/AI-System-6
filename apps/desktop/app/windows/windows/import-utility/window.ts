// The Import Utility window (Write to Project Hard Disk), whole: the importer
// status line, the chosen-file preview and its empty next step, the
// Write-to-Project-Hard-Disk button's availability, and the Project backup
// preview with its Import button. The extraction pipeline (previewImportFiles),
// the backup validation / remap / commit operations, the file pickers and the
// records (`importCandidates`, `selectedImportFiles`, `previewedProjectBackup`)
// stay in features/export-import.js (stack plan P3; method
// internal/plans/P3-TS-WINDOW-TEMPLATE.md).
//
// Import Utility is a boot window whose classic code lived in
// features/export-import.js, so this file is built into its own eager bundle
// (src/import-utility.ts -> app/windows/import-utility.js), listed in
// appModulePaths right after that module. It paints its cells and empty notes
// through the classic eager seam paintDeskIsland; the two row shapes of the
// previews are components (view.tsx) drawn into the rows it makes.

import { h } from "preact";
import { importCandidates, refreshSystemSelectControl, assignPreviewedProjectBackup, importDocumentsButton, importFilesButton, importPreviewEl, importProjectBackupButton, importerModeInput, importerStatusEl, ocrEngineInput, projectBackupPreviewEl } from "../../../../app.ts";
import { paintDeskIsland, tr } from "../../../core/config.ts";
import { getDeploymentCapabilities } from "../../../features/export-import.ts";
import { drawInto } from "../../slot.ts";
import { BackupPreviewRowView, ImportFileRowView } from "./view.tsx";

interface ImportValidation {
  valid?: boolean;
  [field: string]: unknown;
}

function compactStatusDetail(detail: unknown): string {
  return String(detail || "")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, 160);
}

function setImporterStatus(text: string): void {
  paintDeskIsland("statusCell", importerStatusEl, { text: String(text) });
}

export async function refreshImporterStatus(): Promise<void> {
  if (!importerStatusEl) return;
  importerStatusEl.classList.remove("is-hidden");
  setImporterStatus(String(tr("importer_status_checking")));
  importerStatusEl.dataset.state = "checking";

  try {
    const capabilities = await getDeploymentCapabilities();
    if ((capabilities as NonNullable<typeof capabilities>).public_deployment) {
      setImporterStatus(String(tr("importer_status_browser")));
      importerStatusEl.dataset.state = "ready";
      importerStatusEl.title = tr("importer_status_browser_detail");
      if (ocrEngineInput) {
        ocrEngineInput.value = "paddle";
        ocrEngineInput.disabled = true;
        refreshSystemSelectControl(ocrEngineInput);
      }
      if (importerModeInput) {
        importerModeInput.value = "builtin";
        importerModeInput.disabled = true;
        refreshSystemSelectControl(importerModeInput);
      }
      return;
    }
    if (!window.AISystem6Capabilities?.capabilityAvailable?.("importer.remote")) {
      setImporterStatus(String(tr("importer_status_browser")));
      importerStatusEl.dataset.state = "ready";
      importerStatusEl.title = tr("importer_status_browser_detail");
      if (ocrEngineInput) {
        ocrEngineInput.value = "paddle";
        ocrEngineInput.disabled = true;
        refreshSystemSelectControl(ocrEngineInput);
      }
      if (importerModeInput) {
        importerModeInput.value = "builtin";
        importerModeInput.disabled = true;
        refreshSystemSelectControl(importerModeInput);
      }
      return;
    }
    const service = window.AISystem6Capabilities?.requestService;
    if (!service) throw new Error(tr("importer_status_unavailable"));
    const response = await service<Response>("importer.remote", {
      path: "/api/importer-status",
    });
    const status = await response.json().catch(() => ({}));
    if (!response.ok) throw new Error(status.detail || response.statusText);

    if (status.markitdown) {
      setImporterStatus(String(tr("importer_status_ready", status.python || "python3")));
      importerStatusEl.dataset.state = "ready";
    } else if (status.enabled === false) {
      setImporterStatus(String(tr("importer_status_disabled")));
      importerStatusEl.dataset.state = "disabled";
    } else {
      const detail = compactStatusDetail(status.detail);
      setImporterStatus(
        String(detail ? tr("importer_status_unavailable_detail", detail) : tr("importer_status_unavailable")),
      );
      importerStatusEl.dataset.state = "unavailable";
      importerStatusEl.title = [status.detail || "", status.python ? `Python: ${status.python}` : ""]
        .filter(Boolean)
        .join("\n");
    }
  } catch (error) {
    const detail = compactStatusDetail((error as Error).message || String(error));
    setImporterStatus(
      String(detail ? tr("importer_status_unavailable_detail", detail) : tr("importer_status_unavailable")),
    );
    importerStatusEl.dataset.state = "unavailable";
    importerStatusEl.title = (error as Error).message || String(error);
  }
}

export function syncImportEmptyChrome(isEmpty?: unknown): void {
  const win =
    typeof window.AISystem6WindowManager?.getWindow === "function"
      ? window.AISystem6WindowManager.getWindow("importUtility")
      : document.querySelector('[data-window="importUtility"]');
  if (isEmpty) win?.setAttribute("data-empty", "");
  else win?.removeAttribute("data-empty");
}

export function paintImportEmptyNext(): void {
  syncImportEmptyChrome(true);
  paintDeskIsland("projectDiskEmpty", importPreviewEl, {
    message: String(tr("import_empty")),
    actionLabel: String(tr("select_files_button")),
    action: "select-import-files",
    className: "empty-folder-note empty-next-note import-empty-next",
    onAction: () => importFilesButton?.click(),
  });
}

export function renderImportPreview(): void {
  importPreviewEl.replaceChildren();
  const readyCount = importCandidates.filter((item) => item.supported).length;
  if (importDocumentsButton) {
    importDocumentsButton.disabled = readyCount === 0;
    importDocumentsButton.dataset.balloonHelpDisabled = "balloon_import_needs_files";
  }
  if (!importCandidates.length) {
    paintImportEmptyNext();
    return;
  }
  syncImportEmptyChrome(false);

  for (const item of importCandidates) {
    const row = document.createElement("div");
    row.className = `import-row${item.supported ? "" : " is-unsupported"}`;
    drawInto(
      row,
      "import-utility:file-row",
      h(ImportFileRowView, {
        supported: Boolean(item.supported),
        name: String(item.name),
        line: `${item.supported ? tr("import_supported") : tr("import_unsupported")} · ${item.size} bytes`,
      }),
    );
    importPreviewEl.append(row);
  }
}

function backupArrayCount(bundle: Record<string, unknown> | null | undefined, key: string): number {
  const list = bundle?.[key];
  return Array.isArray(list) ? list.length : 0;
}

export function renderBackupPreview(
  bundle: (BackupBundle & { project?: { name?: unknown } }) | null | undefined,
  fileName = "",
  validation: ImportValidation | null = null,
): void {
  if (!projectBackupPreviewEl) return;
  projectBackupPreviewEl.replaceChildren();
  assignPreviewedProjectBackup(null);
  if (importProjectBackupButton) {
    importProjectBackupButton.disabled = true;
    importProjectBackupButton.dataset.balloonHelpDisabled = "balloon_import_backup_needs_file";
  }

  if (!bundle || bundle.format !== "ai-system-6-project-disk" || validation?.valid === false) {
    paintDeskIsland("projectDiskEmpty", projectBackupPreviewEl, {
      message: String(bundle ? tr("backup_preview_invalid") : tr("backup_preview_empty")),
      className: "empty-folder-note",
    });
    return;
  }

  const rows: Array<[string, string]> = [
    [tr("backup_project_name"), String(bundle.project?.name || fileName || tr("untitled_project"))],
    [tr("backup_format"), `${bundle.format} v${bundle.formatVersion || 1}`],
    [tr("backup_exported_at"), bundle.exportedAt ? new Date(String(bundle.exportedAt)).toLocaleString() : "--"],
    [tr("storage_version"), String(bundle.storageVersion || "--")],
    [
      tr("backup_counts"),
      [
        `${tr("documents")}: ${backupArrayCount(bundle, "files")}`,
        `${tr("scrapbook")}: ${backupArrayCount(bundle, "scraps")}`,
        `${tr("trash")}: ${backupArrayCount(bundle, "trash")}`,
        `${tr("project_cd")}: ${backupArrayCount(bundle, "projectCdItems")}`,
        `${tr("references")}: ${backupArrayCount(bundle, "references")}`,
      ].join(" · "),
    ],
  ];

  for (const [label, value] of rows) {
    const row = document.createElement("div");
    row.className = "import-row backup-preview-row";
    drawInto(row, "import-utility:backup-row", h(BackupPreviewRowView, { label: String(label), value: String(value) }));
    projectBackupPreviewEl.append(row);
  }

  assignPreviewedProjectBackup(bundle);
  if (importProjectBackupButton) importProjectBackupButton.disabled = false;
}

const importUtilityWindow = {
  refreshImporterStatus,
  syncImportEmptyChrome,
  paintImportEmptyNext,
  renderImportPreview,
  renderBackupPreview,
} as const;

export function installImportUtilityWindow(): void {
  Object.assign(window, importUtilityWindow);
}
