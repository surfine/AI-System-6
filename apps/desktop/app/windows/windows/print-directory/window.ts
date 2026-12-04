// The Print Directory window, whole: which surface is being printed, the
// snapshot of its rows, the Markdown table, the preview chrome and the download.
// The file it left (features/print-directory.js) is now only this window's
// installer; the records it reads (projects, folders, files, Trash, Project CD,
// the mounted disk, the static Finder folders) stay where they are, and its
// module is lazy, so the window rides the lazy islands bundle and installs when
// that module loads (template §2).

import { finderContainerWindowNames, getStaticFinderItems, mountedTextDisk, printableDirectoryWindowNames, projectDisplayName, selectedFolderId, windowViewModes, printDirectoryMetaEl, printDirectoryPreviewEl, printDirectorySourceEl } from "../../../../app.ts";
import { tr } from "../../../core/config.ts";
import { parseMarkdownDocument } from "../../../core/markdown.ts";
import { type DocumentFolder, getDocumentFolderItem } from "../../../features/documents-chat.ts";
import { downloadPlainMarkdown } from "../../../features/export-import.ts";
import {
  finderSortReversed,
  getActiveProject,
  getFinderItemKindLabel,
  getFinderItemModifiedAt,
  getFinderItemName,
  getFinderItemSizeLabel,
  getFinderViewModeLabelKey,
  getProjectCdItems,
  getProjectFiles,
  getProjectFolders,
  getProjectTrashItems,
  normalizeFinderViewMode,
  sortFinderItemsForView,
} from "../../../features/project-disk.ts";
import { getProjectFileFinderItem, getProjectFinderCurrentParentId, getProjectRootFinderItems } from "../project-disk/model.ts";

interface PrintDirectoryRow {
  name: string;
  kind: string;
  size: string;
  modified: string;
}

interface PrintDirectorySnapshot {
  title: string;
  source: string;
  viewMode: string;
  items: PrintDirectoryRow[];
}

let currentPrintDirectoryMarkdown = "";
let currentPrintDirectoryName = "";

function printableDirectoryActiveName(): string {
  const active = document.querySelector<HTMLElement>(".window.is-active:not(.is-hidden)");
  return active?.dataset.window || "";
}

function markdownTableText(value: unknown): string {
  return (
    String(value ?? "--")
      .replace(/\\/g, "\\\\")
      .replace(/\|/g, "\\|")
      .replace(/\r?\n/g, " ")
      .trim() || "--"
  );
}

function printDirectoryDate(value: unknown): string {
  if (!value) return "--";
  const date = new Date(String(value));
  if (Number.isNaN(date.getTime())) return "--";
  return date.toLocaleDateString();
}

function printDirectoryViewLabel(mode: string): string {
  return tr(getFinderViewModeLabelKey(normalizeFinderViewMode(mode)));
}

function printDirectoryItemRow(item: Record<string, unknown>): PrintDirectoryRow {
  return {
    name: getFinderItemName(item),
    kind: getFinderItemKindLabel(item),
    size: getFinderItemSizeLabel(item as { sizeValue?: number }) || "--",
    modified: printDirectoryDate(getFinderItemModifiedAt(item)),
  };
}

function getDocumentsPrintDirectoryItems(mode: string): Array<Record<string, unknown>> {
  const currentParentId = selectedFolderId === "all" ? null : selectedFolderId;
  const visibleFiles =
    selectedFolderId === "all"
      ? getProjectFiles().filter((file) => {
          const folder = file.folderId ? getProjectFolders().find((item) => item.id === file.folderId) : null;
          return !folder;
        })
      : getProjectFiles().filter((file) => file.folderId === currentParentId);
  const visibleFolders = getProjectFolders()
    .filter((folder) => (folder.parentId || null) === currentParentId)
    .map(
      // The overload for a real folder never returns null.
      getDocumentFolderItem as (folder: DocumentFolder) => NonNullable<ReturnType<typeof getDocumentFolderItem>>,
    );
  return sortFinderItemsForView(
    [...visibleFolders, ...visibleFiles.map(getProjectFileFinderItem)],
    mode,
    finderSortReversed("documents"),
  );
}

function getTrashPrintDirectoryItems(): Array<Record<string, unknown>> {
  return getProjectTrashItems().map((item) => ({
    name: item.title,
    kindLabel: item.originalType ? tr(`trash_type_${item.originalType}`) : tr("trash_type_note"),
    sizeLabel: item.body ? `${String(item.body).length} bytes` : "--",
    modifiedAt: item.deletedAt || item.createdAt || "",
  }));
}

function buildPrintDirectorySnapshot(): PrintDirectorySnapshot | null {
  const activeName = printableDirectoryActiveName();
  if (!printableDirectoryWindowNames.has(activeName)) return null;

  if (finderContainerWindowNames.includes(activeName)) {
    const mode = normalizeFinderViewMode(windowViewModes[activeName]);
    const title =
      activeName === "finder"
        ? tr("system_folder")
        : activeName === "helpFolder"
          ? tr("help_folder")
          : activeName === "applications"
            ? tr("applications")
            : tr("startup_disk");
    return {
      title,
      source: title,
      viewMode: mode,
      items: sortFinderItemsForView(getStaticFinderItems(activeName), mode, finderSortReversed(activeName)).map(
        printDirectoryItemRow,
      ),
    };
  }

  if (activeName === "projects") {
    const mode = normalizeFinderViewMode(windowViewModes.projects);
    const parentId = getProjectFinderCurrentParentId();
    const folder = parentId ? getProjectFolders().find((item) => item.id === parentId) : null;
    const project = getActiveProject();
    const title = folder
      ? window.AISystem6ProjectDisk.displayFolderName(folder.name)
      : project
        ? projectDisplayName(project)
        : tr("project_disk");
    return {
      title,
      source: title,
      viewMode: mode,
      items: sortFinderItemsForView(getProjectRootFinderItems(), mode, finderSortReversed("projects")).map(
        printDirectoryItemRow,
      ),
    };
  }

  if (activeName === "documents") {
    const mode = normalizeFinderViewMode(windowViewModes.documents);
    const folder = selectedFolderId === "all" ? null : getProjectFolders().find((item) => item.id === selectedFolderId);
    const title = folder ? window.AISystem6ProjectDisk.displayFolderName(folder.name) : tr("documents");
    return {
      title,
      source: title,
      viewMode: mode,
      items: getDocumentsPrintDirectoryItems(mode).map(printDirectoryItemRow),
    };
  }

  if (activeName === "textDisk") {
    const title = tr("mounted_text_disk");
    const items = mountedTextDisk.files.map((name) => {
      const report = window.AISystem6Floppy.mountedFileDiagnostic(name) as { kind?: unknown; bytes?: unknown };
      return {
        name,
        kindLabel: window.AISystem6Floppy.fileDiskKindLabel(report.kind),
        sizeValue: Number(report.bytes || String(mountedTextDisk.fileBodies?.[name] || "").length),
        modifiedAt:
          (mountedTextDisk.fileSources?.[name] as { lastModified?: string | number } | undefined)?.lastModified || "",
      };
    });
    return {
      title,
      source: title,
      viewMode: "name",
      items: items.map(printDirectoryItemRow),
    };
  }

  if (activeName === "projectCd") {
    const title = tr("project_cd");
    const items = getProjectCdItems().map((item) => ({
      name: item.title,
      kindLabel: tr("project_cd"),
      sizeValue: String(item.body || "").length,
      modifiedAt: item.updatedAt || item.burnedAt || item.createdAt || "",
    }));
    return {
      title,
      source: title,
      viewMode: "name",
      items: items.map(printDirectoryItemRow),
    };
  }

  if (activeName === "trash") {
    const title = tr("trash");
    return {
      title,
      source: title,
      viewMode: "name",
      items: getTrashPrintDirectoryItems().map(printDirectoryItemRow),
    };
  }

  return null;
}

function buildPrintDirectoryMarkdown(snapshot: PrintDirectorySnapshot): string {
  const viewLabel = printDirectoryViewLabel(snapshot.viewMode);
  const date = new Date().toLocaleDateString();
  const rows = snapshot.items.length
    ? snapshot.items.map(
        (item) =>
          `| ${markdownTableText(item.name)} | ${markdownTableText(item.kind)} | ${markdownTableText(item.size)} | ${markdownTableText(item.modified)} |`,
      )
    : [`| ${markdownTableText(tr("folder_empty"))} | -- | -- | -- |`];
  return [
    `# ${snapshot.title}`,
    "",
    "Printed from AI System 6",
    `View: ${viewLabel}`,
    `Date: ${date}`,
    `Items: ${snapshot.items.length}`,
    "",
    "| Name | Kind | Size | Modified |",
    "|---|---|---:|---|",
    ...rows,
  ].join("\n");
}

function renderPrintDirectoryPreview(snapshot: PrintDirectorySnapshot, markdown: string): void {
  currentPrintDirectoryMarkdown = markdown;
  currentPrintDirectoryName = `${snapshot.title} Directory`;
  if (printDirectorySourceEl) printDirectorySourceEl.textContent = tr("print_directory_from", snapshot.source);
  if (printDirectoryMetaEl) {
    printDirectoryMetaEl.textContent = tr(
      "print_directory_meta",
      printDirectoryViewLabel(snapshot.viewMode),
      snapshot.items.length,
    );
  }
  if (printDirectoryPreviewEl) {
    printDirectoryPreviewEl.innerHTML = parseMarkdownDocument(markdown).html;
  }
}

export function openPrintDirectoryPreview(): void {
  const snapshot = buildPrintDirectorySnapshot();
  if (!snapshot) return;
  const markdown = buildPrintDirectoryMarkdown(snapshot);
  renderPrintDirectoryPreview(snapshot, markdown);
  window.AISystem6WindowManager.openWindow("printDirectory");
}

export function downloadPrintedDirectoryMarkdown(): void {
  if (!currentPrintDirectoryMarkdown) return;
  downloadPlainMarkdown(
    currentPrintDirectoryMarkdown,
    currentPrintDirectoryName || tr("print_directory_title"),
    "print_directory_downloaded",
  );
}

const printDirectoryWindow = {
  openPrintDirectoryPreview,
  downloadPrintedDirectoryMarkdown,
} as const;

export function installPrintDirectoryWindow(): void {
  Object.assign(window, printDirectoryWindow);
}
