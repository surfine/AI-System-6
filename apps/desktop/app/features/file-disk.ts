// @ts-check
import { activeProjectId, assignSelectedMountedFile, cloudConfig, cloudCredentialReady, embeddingModelInput, filesInput, mountedTextDisk, projectDisplayName, projectReferences, ragChunks, selectedMountedFile, selectedMountedFileNames, trashItems, updateFilePickerLabels } from "../../app.ts";
import { purgeContextForTrashedItems } from "../core/context-retrieval.ts";
import { playSystemSound } from "../core/desktop-runtime.ts";
import { updateMenuState } from "../core/window-manager.ts";
import { closeReaderFileDocumentTabs } from "./reader.ts";
import { friendlyErrorDetail, setStatus } from "../core/persistence-status.ts";
import { getActiveProject, getMountedTextDiskChunks, hashText, putStoredProjectReference } from "./project-disk.ts";
import { tr } from "../core/config.ts";
import { renderMountedTextDisk } from "../windows/windows/text-disk/window.ts";
import { renderTrash } from "../windows/windows/trash/window.ts";

(() => {
// Feature module: file-disk.

// Loaded before app.js as a classic script; shares the AI System 6 global scope.

type MountedFileCandidate={ name?: string; size?: number; };
type FileDiskFailure={ name: string; message: string; };

function fileDiskKindFromName(name: string) {
  const ext = (name.match(/\.([^.]+)$/)?.[1] || "").toLowerCase();
  if (["aac", "aif", "aiff", "amr", "caf", "flac", "m4a", "mp3", "oga", "ogg", "opus", "wav", "webm"].includes(ext)) return "audio";
  if (["csv", "tsv", "xlsx", "numbers"].includes(ext)) return "table";
  if (ext === "pdf") return "pdf";
  if (["bmp", "jpg", "jpeg", "png", "webp", "heic", "heif"].includes(ext)) return "ocr";
  if (["pages", "key"].includes(ext)) return "iwork";
  if (["webarchive", "epub"].includes(ext)) return "archive";
  if (["docx", "pptx", "rtf"].includes(ext)) return "document";
  return "text";
}

function fileDiskKindLabel(kind: string) {
  return tr(({
    table: "file_disk_kind_table",
    pdf: "file_disk_kind_pdf",
    ocr: "file_disk_kind_ocr",
    iwork: "file_disk_kind_iwork",
    archive: "file_disk_kind_archive",
    document: "file_disk_kind_document",
    audio: "file_disk_kind_audio",
    text: "file_disk_kind_text",
  } as Record<string, string>)[kind] || "file_disk_kind_text");
}

function mountedFileChunks(name: string) {
  return ragChunks.filter((chunk) =>
    chunk.source === name && chunk.projectId === activeProjectId && !chunk.fromProjectReference
  );
}

function buildMountedFileDiagnostic(file: MountedFileCandidate, text: unknown, chunks: unknown[]) {
  const value = String(text || "");
  const readable = value.match(/[\p{Script=Han}\p{L}\p{N}]/gu)?.length || 0;
  const replacementCount = value.match(/\uFFFD/g)?.length || 0;
  const warnings: string[] = [];

  if (!chunks.length) warnings.push("no_chunks");
  if (value.trim().length > 0 && value.trim().length < 160) warnings.push("short");
  if (value.length > 200 && readable / Math.max(value.length, 1) < 0.18) warnings.push("unreadable");
  if (replacementCount >= 3) warnings.push("replacement");

  return {
    bytes: Number(file?.size || 0),
    chars: value.length,
    chunks: chunks.length,
    kind: fileDiskKindFromName(file?.name || ""),
    warnings,
  };
}

function mountedFileDiagnostic(name: string) {
  const report = (mountedTextDisk.fileDiagnostics[name] as Record<string, unknown> | undefined);
  if (report) return report;
  const chunks = mountedFileChunks(name);
  return buildMountedFileDiagnostic({ name, size: 0 }, mountedTextDisk.fileBodies[name] || "", chunks);
}

// The Text Disk window (the mounted-file grid, its row gestures, the
// Do Selected control and the empty/status cells) is TypeScript:
// apps/desktop/app/windows/windows/text-disk/window.ts, built into
// app/windows/text-disk.js and installed right after the Preact runtime. What
// stays here is the record layer this file and the rest of the desk share:
// the mounted disk, the diagnostic model, ejection, removal to Trash and the
// add-to-project operation.

function formatFileDiskFailureSummary(failures: FileDiskFailure[], limit: number = 3) {
  if (!failures.length) return "";
  return failures
    .slice(0, limit)
    .map((failure) => tr("file_disk_file_failed", failure.name, failure.message))
    .join("\n");
}

function formatFileDiskFailureTitle(failures: FileDiskFailure[]) {
  return failures
    .map((failure) => tr("file_disk_file_failed", failure.name, failure.message))
    .join("\n");
}

function ejectTextDisk({ silent = false } = {}) {
  if (!silent) playSystemSound("eject");
  for (let index = ragChunks.length - 1; index >= 0; index -= 1) {
    if (!ragChunks[index]!.fromProjectReference) {
      ragChunks.splice(index, 1);
    }
  }
  mountedTextDisk.files = [];
  mountedTextDisk.fileBodies = {};
  mountedTextDisk.fileDiagnostics = {};
  mountedTextDisk.fileSources = {};
  mountedTextDisk.chunks = 0;
  mountedTextDisk.projectId = null;
  assignSelectedMountedFile( null);
  selectedMountedFileNames.clear();
  filesInput.value = "";
  updateFilePickerLabels();
  renderMountedTextDisk();
  if (typeof closeReaderFileDocumentTabs === "function") closeReaderFileDocumentTabs();
  updateMenuState();
  if (!silent) {
    setStatus(tr("text_disk_ejected"));
    window.AISystem6DeskState.saveDeskState();
  }
}

function removeMountedFileChunks(fileNames: Iterable<string>, projectId: string|null = activeProjectId) {
  const names = new Set<string | undefined>(Array.from(fileNames || []).map((name) => String(name || "")).filter(Boolean));
  if (!names.size) return 0;

  let removed = 0;
  for (let index = ragChunks.length - 1; index >= 0; index -= 1) {
    if (
      names.has(ragChunks[index]!.source)
      && ragChunks[index]!.projectId === projectId
      && !ragChunks[index]!.fromProjectReference
    ) {
      ragChunks.splice(index, 1);
      removed += 1;
    }
  }

  return removed;
}

function removeMountedFilesByName(fileNames: Iterable<string>, projectId: string|null = activeProjectId) {
  const names = new Set(Array.from(fileNames || []).map((name) => String(name || "")).filter(Boolean));
  if (!names.size || mountedTextDisk.projectId !== projectId) return 0;

  const removed = removeMountedFileChunks(names, projectId);
  mountedTextDisk.files = mountedTextDisk.files.filter((fileName) => !names.has(fileName));
  names.forEach((name) => {
    delete mountedTextDisk.fileBodies[name];
    delete mountedTextDisk.fileDiagnostics[name];
    delete mountedTextDisk.fileSources[name];
  });
  mountedTextDisk.chunks = getMountedTextDiskChunks().length;
  if (selectedMountedFile && names.has(selectedMountedFile)) assignSelectedMountedFile( mountedTextDisk.files[0] || null);
  names.forEach((name) => selectedMountedFileNames.delete(name));
  if (removed || names.size) {
    renderMountedTextDisk();
    if (typeof closeReaderFileDocumentTabs === "function") closeReaderFileDocumentTabs([...names]);
  }
  return removed;
}

function removeSelectedMountedFile() {
  const names: unknown[] = selectedMountedFileNames.size ? [...selectedMountedFileNames] : selectedMountedFile ? [selectedMountedFile] : [];
  if (!names.some((name) => typeof name === "string" && mountedTextDisk.files.includes(name))) {
    setStatus(tr("no_mounted_file_selected"));
    return;
  }

  removeMountedFilesToTrash(names);
}

function ejectSelectedMountedFile({ silent = false } = {}) {
  const names: unknown[] = selectedMountedFileNames.size ? [...selectedMountedFileNames] : selectedMountedFile ? [selectedMountedFile] : [];
  const mountedNames = names.filter((name): name is string => typeof name === "string" && mountedTextDisk.files.includes(name));
  if (!mountedNames.length) {
    setStatus(tr("no_mounted_file_selected"));
    return 0;
  }

  playSystemSound("eject");
  removeMountedFilesByName(mountedNames, activeProjectId);
  selectedMountedFileNames.clear();
  assignSelectedMountedFile( mountedTextDisk.files[0] || null);
  if (selectedMountedFile) selectedMountedFileNames.add(selectedMountedFile);
  renderMountedTextDisk();
  window.AISystem6DeskState.saveDeskState();
  if (!silent) {
    setStatus(mountedNames.length === 1 ? tr("ejected_mounted_file", mountedNames[0]) : tr("ejected_mounted_files", mountedNames.length));
  }
  return mountedNames.length;
}

function removeMountedFilesToTrash(fileNames: Iterable<unknown> = []) {
  const names = [...new Set(Array.from(fileNames || []).filter((name): name is string => typeof name === "string" && mountedTextDisk.files.includes(name)))];
  if (!names.length) return 0;
  names.forEach((name) => {
    trashItems.unshift({
      projectId: activeProjectId,
      title: name,
      body: mountedTextDisk.fileBodies[name] || "",
      originalPath: [projectDisplayName(getActiveProject()), tr("mounted_text_disk")].filter(Boolean).join(" / "),
      originalType: "mountedFile",
      originalData: {
        name,
        body: mountedTextDisk.fileBodies[name] || "",
        diagnostics: mountedTextDisk.fileDiagnostics[name] || null,
        source: mountedTextDisk.fileSources[name] || null,
      },
    });
  });
  AISystem6DeskUndo.trashed(trashItems.slice(0, names.length));
  removeMountedFilesByName(names, activeProjectId);
  purgeContextForTrashedItems(names.map((name) => ({ type: "mountedFile", id: name, name })));
  selectedMountedFileNames.clear();
  assignSelectedMountedFile( mountedTextDisk.files[0] || null);
  renderMountedTextDisk();
  renderTrash();
  window.AISystem6DeskState.saveDeskState();
  setStatus(names.length === 1 ? tr("removed_mounted_file", names[0]) : tr("mounted_files_moved_trash", names.length));
  return names.length;
}

async function addMountedTextDiskToProject() {
  const mountedChunks = getMountedTextDiskChunks();

  if (!mountedChunks.length || mountedTextDisk.projectId !== activeProjectId) {
    setStatus(tr("no_text_disk_to_save"));
    return;
  }

  const files = mountedTextDisk.files.filter((name) =>
    mountedChunks.some((chunk) => chunk.source === name)
  );

  if (!files.length) {
    setStatus(tr("no_text_disk_to_save"));
    return;
  }

  try {
    const now = new Date().toISOString();
    let savedCount = 0;

    for (const name of files) {
      const body = mountedTextDisk.fileBodies[name] || "";
      const chunks = mountedChunks
        .filter((chunk) => chunk.source === name)
        .map((chunk) => ({
          source: name,
          content: chunk.content,
          embedding: chunk.embedding,
          chunkIndex: chunk.chunkIndex,
          start: chunk.start,
          end: chunk.end,
        }));

      if (!chunks.length) continue;

      const isCloud = typeof cloudConfig !== "undefined" && cloudConfig?.active && cloudCredentialReady();
      const localEmbeddingModel = String((embeddingModelInput?.value || "")).trim();
      const cloudEmbeddingModel = String((cloudConfig?.model || "")).trim();
      const isDeepSeekCloud = isCloud && String(cloudConfig?.provider || "").toLowerCase() === "deepseek";
      const embeddingModelName = isCloud && !isDeepSeekCloud
        ? (cloudEmbeddingModel || localEmbeddingModel || "cloud-embedding")
        : (localEmbeddingModel || "local-embedding");
      const hash = await hashText(`${embeddingModelName}\n${body || chunks.map((chunk) => chunk.content).join("\n\n")}`);
      const existing = projectReferences.find((reference) => reference.name === name);
      const reference = {
        id: existing?.id || crypto.randomUUID(),
        projectId: activeProjectId,
        name,
        body,
        hash,
        chunks,
        embeddingModel: embeddingModelName,
        enabled: true,
        createdAt: existing?.createdAt || now,
        updatedAt: now,
      };

      await putStoredProjectReference(reference);
      savedCount += 1;
    }

    // An Office package keeps its bytes, edits included, as a Project Hard
    // Disk document (ClioWorks N0).
    savedCount += (await window.AISystem6NativeBinaries?.keepFloppyDocuments(activeProjectId))?.length || 0;
    ejectTextDisk({ silent: true });
    await window.AISystem6ProjectDisk.loadActiveProjectReferences();
    window.AISystem6WindowManager.openWindow("projects");
    setStatus(tr("project_reference_saved", savedCount));
  } catch (error) {
    setStatus(tr("project_reference_error", friendlyErrorDetail(error)));
  }
}

// File Floppy's coordination surface (P4 pre-B/B6): mounting, ejecting and
// removing files on the Text Disk, plus their labels and failure copy.
window.AISystem6Floppy = Object.freeze({
  fileDiskKindLabel,
  buildMountedFileDiagnostic,
  mountedFileDiagnostic,
  formatFileDiskFailureSummary,
  formatFileDiskFailureTitle,
  ejectTextDisk,
  removeMountedFileChunks,
  removeMountedFilesByName,
  removeSelectedMountedFile,
  ejectSelectedMountedFile,
  removeMountedFilesToTrash,
  addMountedTextDiskToProject,
});
})();
