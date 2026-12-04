// The Text Disk window (File Floppy), whole: the mounted-file grid with its
// row gestures (modifier select, one-tap open on a coarse pointer, double-click
// to open), the Do Selected control's availability, the empty next-step note
// and the mounted status cell. The records and the operations that change them
// stay in features/file-disk.js and app.js: `mountedTextDisk`, `ragChunks`,
// `selectedMountedFile` / `selectedMountedFileNames`, the import controller,
// the eject / remove / trash / add-to-project operations, and the diagnostic
// model Reader, Print Directory and the window manager read (stack plan P3;
// method internal/plans/P3-TS-WINDOW-TEMPLATE.md).
//
// Text Disk is a boot window whose classic code lived in features/file-disk.js,
// so this file is built into its own eager bundle (src/text-disk.ts ->
// app/windows/text-disk.js), listed in appModulePaths right after the one
// Preact runtime, like Project Hard Disk's (the file row is a Preact view, so
// the bundle takes Preact from desk-runtime.js at load). The empty note and the
// status line keep painting through the classic eager seam `paintDeskIsland`.

import { h } from "preact";
import { activeProjectId, fileDiskImportController, isProjectMounted, mountedTextDisk, selectedMountedFileNames, assignSelectedMountedFile, indexFilesButton, mountedTextDiskEl, ragStatusEl, selectedMountedFile, spineFileFloppyButtonEl, textDiskCountEl, textDiskGridEl } from "../../../../app.ts";
import { revealSelectOpenTapHint } from "../../../core/balloon-help.ts";
import { paintDeskIsland, tr } from "../../../core/config.ts";
import { updateDocMapEntryButtons } from "../../../core/docmap-entry.ts";
import { setStatus } from "../../../core/persistence-status.ts";
import { updateMenuState } from "../../../core/window-manager.ts";
import { openMountedTextFile } from "../../../features/documents-chat.ts";
import { getMountedTextDiskChunks, updateProjectLabels } from "../../../features/project-disk.ts";
import { finderCoarsePointer } from "../../../shared/finder-rows.ts";
import { drawInto } from "../../slot.ts";
import { MountedFileItemView } from "./view.tsx";
import { renderStaticFinderWindow } from "../finder/window.ts";
import { renderProjectDisks } from "../project-disk/window.ts";

/** One mounted file's diagnostic, as features/file-disk.js records it. */
interface MountedFileReport {
  kind?: string;
  bytes?: number;
  chars?: number;
  chunks?: number;
  warnings?: string[];
  [field: string]: unknown;
}

/** One reason a mounted file's contents may be hard to retrieve. */
function diagnosticWarningLabel(warning: string): string {
  return tr(
    (
      {
        short: "file_disk_warn_short",
        unreadable: "file_disk_warn_unreadable",
        replacement: "file_disk_warn_replacement",
        no_chunks: "file_disk_warn_no_chunks",
      } as Record<string, string>
    )[warning] || "file_disk_warning",
  );
}

function compactFileDiskCount(value: unknown): string {
  const count = Number(value || 0);
  if (count >= 1000000) return `${(count / 1000000).toFixed(1)}M`;
  if (count >= 1000) return `${(count / 1000).toFixed(1)}K`;
  return String(count);
}

function mountedFileMeta(report: MountedFileReport): string {
  return tr("file_disk_meta", compactFileDiskCount(report.chars), report.chunks || 0);
}

function mountedFileDiagnosticTitle(name: string, report: MountedFileReport): string {
  const lines = [
    name,
    `${window.AISystem6Floppy.fileDiskKindLabel(report.kind)} · ${report.bytes || 0} bytes`,
    tr("file_disk_meta", report.chars || 0, report.chunks || 0),
  ];
  if (report.warnings?.length) {
    lines.push(`${tr("file_disk_warning")}: ${report.warnings.map(diagnosticWarningLabel).join(", ")}`);
  }
  return lines.join("\n");
}

export function renderMountedTextDisk(): void {
  const mountedChunkCount = getMountedTextDiskChunks().length;
  const mounted = isProjectMounted && mountedChunkCount > 0 && mountedTextDisk.projectId === activeProjectId;
  mountedTextDiskEl.hidden = !mounted;
  const starter = document.querySelector<HTMLElement>("#desktop-file-floppy-starter");
  if (starter) starter.hidden = mounted;
  if (spineFileFloppyButtonEl) spineFileFloppyButtonEl.hidden = mounted;
  indexFilesButton.textContent = fileDiskImportController
    ? tr("cancel")
    : mounted
      ? tr("add_to_text_disk")
      : tr("mount");
  const files = mounted ? mountedTextDisk.files : [];
  const visibleNames = new Set<unknown>(files);
  for (const name of Array.from(selectedMountedFileNames)) {
    if (!visibleNames.has(name)) selectedMountedFileNames.delete(name);
  }
  if (selectedMountedFile && !selectedMountedFileNames.size && visibleNames.has(selectedMountedFile)) {
    selectedMountedFileNames.add(selectedMountedFile);
  }
  textDiskCountEl.textContent = tr("files_count", files.length);
  textDiskGridEl.replaceChildren();

  if (files.length) {
    for (const name of files) {
      const report = window.AISystem6Floppy.mountedFileDiagnostic(name) as MountedFileReport;
      const hasWarning = (report.warnings?.length || 0) > 0;
      const button = document.createElement("button");
      button.type = "button";
      button.draggable = true;
      button.className = `finder-item${selectedMountedFileNames.has(name) || name === selectedMountedFile ? " is-selected" : ""}`;
      button.dataset.dragType = "mounted-file";
      button.dataset.id = name;
      button.dataset.projectId = activeProjectId || "";
      button.dataset.mountedFile = name;
      drawInto(
        button,
        "text-disk:item",
        h(MountedFileItemView, {
          name,
          meta: mountedFileMeta(report),
          warning: hasWarning ? String(tr("file_disk_warning")) : null,
        }),
      );
      button.title = mountedFileDiagnosticTitle(name, report);
      button.addEventListener("click", (event) => {
        if (
          !event.metaKey &&
          !event.ctrlKey &&
          !event.shiftKey &&
          selectedMountedFile === name &&
          selectedMountedFileNames.has(name) &&
          finderCoarsePointer()
        ) {
          openMountedTextFile(name);
          return;
        }
        if (event.metaKey || event.ctrlKey) {
          if (selectedMountedFileNames.has(name) && selectedMountedFileNames.size > 1)
            selectedMountedFileNames.delete(name);
          else selectedMountedFileNames.add(name);
        } else if (event.shiftKey && selectedMountedFile) {
          const anchorIndex = files.indexOf(selectedMountedFile);
          const itemIndex = files.indexOf(name);
          selectedMountedFileNames.clear();
          if (anchorIndex >= 0 && itemIndex >= 0) {
            for (const fileName of files.slice(
              Math.min(anchorIndex, itemIndex),
              Math.max(anchorIndex, itemIndex) + 1,
            )) {
              selectedMountedFileNames.add(fileName);
            }
          } else {
            selectedMountedFileNames.add(name);
          }
        } else {
          selectedMountedFileNames.clear();
          selectedMountedFileNames.add(name);
        }
        assignSelectedMountedFile(selectedMountedFileNames.has(name)
          ? name
          : ((selectedMountedFileNames.values().next().value || null) as string | null));
        const hintDetail = event.detail;
        const hintAfterSelect = !event.metaKey && !event.ctrlKey && !event.shiftKey;
        renderMountedTextDisk();
        if (hintAfterSelect) {
          const next = textDiskGridEl?.querySelector<HTMLElement>(
            `.finder-item.is-selected[data-mounted-file="${CSS.escape(name)}"]`,
          );
          revealSelectOpenTapHint(next, { detail: hintDetail });
        }
      });
      button.addEventListener("dblclick", () => {
        selectedMountedFileNames.clear();
        selectedMountedFileNames.add(name);
        assignSelectedMountedFile(name);
        renderMountedTextDisk();
        openMountedTextFile(name);
      });
      textDiskGridEl.append(button);
    }
  } else {
    // The insert controls sit above this grid in the same window, so a blank
    // File Floppy only says what to do next.
    paintDeskIsland("projectDiskEmpty", textDiskGridEl, {
      message: String(tr("no_mounted_files")),
      className: "empty-folder-note empty-next-note file-floppy-empty-next",
    });
  }

  if (mounted) {
    paintDeskIsland("statusCell", ragStatusEl, {
      text: String(tr("text_disk_mounted", files.length, mountedChunkCount)),
    });
  } else {
    paintDeskIsland("statusCell", ragStatusEl, { text: String(tr("no_text_disk_mounted")) });
  }
  syncTextDiskActionControls();

  if (!window.AISystem6WindowManager.getWindow("projects")?.classList.contains("is-hidden")) {
    renderProjectDisks();
  }
  if (
    !window.AISystem6WindowManager.getWindow("disk")?.classList.contains("is-hidden") &&
    typeof renderStaticFinderWindow === "function"
  ) {
    renderStaticFinderWindow("disk");
  }
  updateProjectLabels();
  updateDocMapEntryButtons();
  updateMenuState();
}

export function syncTextDiskActionControls(): void {
  const go = document.querySelector<HTMLButtonElement>("#text-disk-more-go");
  const select = document.querySelector<HTMLSelectElement>("#text-disk-more");
  if (!go || !select) return;
  const mountedChunkCount = typeof getMountedTextDiskChunks === "function" ? getMountedTextDiskChunks().length : 0;
  const mounted = !!isProjectMounted && mountedChunkCount > 0 && mountedTextDisk.projectId === activeProjectId;
  const needsMount = select.value === "write" || select.value === "eject";
  const blocked = needsMount && !mounted;
  go.disabled = blocked;
  go.dataset.balloonHelpDisabled = blocked ? "balloon_text_disk_mount_first" : "balloon_text_disk_select_first";
  go.classList.toggle("danger", !blocked && select.value === "eject");
  go.classList.toggle("default", true);
}

export function runTextDiskMoreAction(): void {
  const select = document.querySelector<HTMLSelectElement>("#text-disk-more");
  const value = select?.value || "write";
  const mountedChunkCount = typeof getMountedTextDiskChunks === "function" ? getMountedTextDiskChunks().length : 0;
  const mounted = !!isProjectMounted && mountedChunkCount > 0 && mountedTextDisk.projectId === activeProjectId;
  if ((value === "write" || value === "eject") && !mounted) {
    setStatus(tr("balloon_text_disk_mount_first"));
    return;
  }
  if (value === "write") {
    window.AISystem6Floppy.addMountedTextDiskToProject();
    return;
  }
  if (value === "eject") {
    window.AISystem6Floppy.ejectTextDisk();
    return;
  }
}

const textDiskWindow = {
  renderMountedTextDisk,
  syncTextDiskActionControls,
  runTextDiskMoreAction,
} as const;

export function installTextDiskWindow(): void {
  Object.assign(window, textDiskWindow);
}
