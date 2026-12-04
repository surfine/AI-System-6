// What the Project Hard Disk window shows for its items (folders, files and
// project references) and where they live: pure builders and path labels, so
// the window and a contract read the same words. The records themselves
// (projects, chatFolders, chatFiles, projectReferences) and the write paths
// stay in features/project-disk.js and the Finder engines.

import { activeProjectId, currentLanguage, projectDisplayName, projectReferences, projects, selectedDocumentFolderId, selectedFolderId, assignSelectedChatFileId, assignSelectedProjectRootItemId, docMapMinDocumentChars, selectedChatFileId, selectedProjectRootItemId } from "../../../../app.ts";
import { tr } from "../../../core/config.ts";
import { getCitingDraftsForReference } from "../../../core/context-retrieval.ts";
import { escapeHtml } from "../../../core/strings.ts";
import {
  getDocumentFolderTree,
  openTextFile,
  withFinderObjects,
} from "../../../features/documents-chat.ts";
import { formatChatFile } from "../../../features/export-import.ts";
import type { ProjectReference } from "../../../features/project-disk.ts";
import {
  getActiveProject,
  getFinderItemSizeLabel,
  getFolderPath,
  getProjectFiles,
  getProjectFolders,
  getProjectReferenceText,
  openProjectReferenceInReader,
} from "../../../features/project-disk.ts";
import { openProjectFinderFolder } from "./window.ts";
import { openChatFileWindow } from "../chat-file/window.ts";

export interface FinderItem {
  id: string;
  type: string;
  name?: string;
  projectId?: string;
  folderId?: string | null;
  parentId?: string | null;
  kindLabel?: string;
  iconClass?: string;
  iconId?: string;
  sizeValue?: number;
  sizeLabel?: string;
  itemCount?: number;
  modifiedAt?: string;
  updatedAt?: string;
  meta?: string;
  metaHtml?: string;
  canDuplicate?: boolean;
  canRename?: boolean;
  canTrash?: boolean;
  canMakeDocMap?: boolean;
  canRunChecks?: boolean;
  open(): unknown;
  [field: string]: unknown;
}

export function getProjectFinderCurrentParentId(): string | null | undefined {
  if (selectedFolderId === "all") return null;
  return getProjectFolders().some((folder) => folder.id === selectedFolderId) ? selectedFolderId : null;
}

export function getProjectFolderDeepItemCount(folderId: string): number {
  const tree = getDocumentFolderTree(folderId);
  return Math.max(0, tree.folders.length - 1) + tree.files.length;
}

export function getProjectFolderFinderItem(folder: Record<string, unknown>): FinderItem {
  const id = String(folder.id || "");
  const count =
    getProjectFolders().filter((entry) => entry.parentId === id).length +
    getProjectFiles().filter((entry) => entry.folderId === id).length;
  return {
    ...folder,
    id,
    type: "folder",
    name: window.AISystem6ProjectDisk.displayFolderName(folder.name),
    kindLabel: tr("folder_kind"),
    iconClass: "folder-icon",
    iconId: "folder",
    itemCount: count,
    sizeValue: count,
    sizeLabel: tr("items_count", count),
    modifiedAt: String(folder.updatedAt || folder.createdAt || ""),
    canDuplicate: true,
    canRename: true,
    canTrash: true,
    open: () => openProjectFinderFolder(id),
  };
}

const projectFileIconIds = new Map([
  ["docmap", "docMapFile"],
  ["slides", "slidesFile"],
  ["chart-table", "chartFile"],
  ["cover", "coverFile"],
  ["clio-diagram", "diagramFile"],
  ["project-memory", "memoryFile"],
  ["docx", "wordFile"],
  ["xlsx", "sheetFile"],
  ["pptx", "deckFile"],
]);

export function getProjectFileFinderItem(file: Record<string, unknown>): FinderItem {
  const isAlias = file.type === "alias";
  const isOffice = file.type === "office";
  const isClipping = file.artifactKind === "clipping";
  const isRunRecord = file.artifactKind === "clio-run-record";
  const kindLabel = isOffice
    ? tr(`kind_office_${String(file.format)}`)
    : isAlias
      ? tr("kind_alias")
      : isClipping
        ? tr("kind_clipping")
        : isRunRecord
          ? tr("kind_run_record")
          : file.artifactKind === "project-memory"
            ? file.memoryStatus === "disabled"
              ? currentLanguage === "zh"
                ? "项目记忆（已停用）"
                : "Project Memory (Disabled)"
              : currentLanguage === "zh"
                ? "项目记忆"
                : "Project Memory"
            : file.type === "text"
              ? tr("kind_teachtext")
              : tr("kind_chat");
  const iconClass = isAlias
    ? "alias-icon"
    : isClipping
      ? "scrap-icon"
      : isRunRecord
        ? "doc-icon"
        : file.type === "text"
          ? "teachtext-icon"
          : "doc-icon";
  const registry = window.AISystem6ApplicationRegistry;
  const kind = file.artifactKind === "project-memory" ? "project-memory" : registry?.itemKind?.(file);
  const format = String(
    file.format ||
      String(file.name || "")
        .split(".")
        .pop() ||
      "",
  ).toLowerCase();
  const iconId = isAlias
    ? "alias"
    : isClipping
      ? "clipping"
      : isOffice
        ? projectFileIconIds.get(format) || "document"
        : isRunRecord
          ? "document"
          : projectFileIconIds.get(String(kind)) || (file.type === "text" ? "teachText" : "chatFile");
  const bodyText = isAlias || isOffice ? "" : file.type === "text" ? String(file.body || "") : formatChatFile(file);
  return {
    ...file,
    id: String(file.id || ""),
    type: "file",
    kindLabel,
    iconClass,
    iconId,
    sizeValue: isOffice ? Number(file.byteLength || 0) : bodyText.length,
    modifiedAt: String(file.updatedAt || file.createdAt || ""),
    canDuplicate: !isOffice,
    canRename: true,
    canTrash: true,
    canMakeDocMap: !isAlias && file.type === "text" && bodyText.trim().length >= docMapMinDocumentChars,
    canRunChecks: !isAlias && file.type === "text" && bodyText.trim().length > 0,
    open: () => {
      assignSelectedChatFileId(String(file.id || ""));
      withFinderObjects(() => {
        if (isAlias) return window.AISystem6FinderObjects.openAliasFile(file);
        if (window.AISystem6FinderObjects.openProjectFileWithStationery(file)) return;
        if (typeof registry?.openProjectObject === "function") {
          registry.openProjectObject(String(file.id || ""), "open");
          return;
        }
        if (file.type === "text") openTextFile(String(file.id || ""));
        else openChatFileWindow(String(file.id || ""));
      });
    },
  };
}

export function getProjectReferenceFinderItem(reference: ProjectReference): FinderItem {
  const text = getProjectReferenceText(reference);
  const updatedAt = String(reference.updatedAt || reference.createdAt || new Date().toISOString());
  const sizeLabel = getFinderItemSizeLabel({ sizeValue: text.length });
  const citationCount =
    typeof getCitingDraftsForReference === "function" ? getCitingDraftsForReference(reference.id).length : 0;
  const citationLabel = citationCount > 0 ? tr("reference_cited_in_n", citationCount) : "";
  const meta = [citationLabel, sizeLabel].filter(Boolean).join(" · ");
  const metaHtml =
    citationCount > 0
      ? `<span class="finder-citation-jump" data-citation-jump-key="reference:${escapeHtml(String(reference.id || ""))}" role="button" tabindex="0">${escapeHtml(citationLabel)}</span>${sizeLabel ? ` · ${escapeHtml(sizeLabel)}` : ""}`
      : "";
  return {
    id: String(reference.id || ""),
    projectId: String(reference.projectId || ""),
    type: "projectReference",
    name: String(reference.name || ""),
    body: text,
    kindLabel: tr("project_sources"),
    iconClass: "text-file-icon",
    iconId: "document",
    sizeValue: text.length,
    meta,
    metaHtml,
    updatedAt,
    modifiedAt: updatedAt,
    canDuplicate: false,
    canRename: false,
    canTrash: true,
    open: () => openProjectReferenceInReader(reference),
  };
}

export function getProjectRootFinderItems(): FinderItem[] {
  const currentParentId = getProjectFinderCurrentParentId();
  const folders = getProjectFolders()
    .filter((folder) => (folder.parentId || null) === currentParentId && !folder.placement?.desktop)
    .map(getProjectFolderFinderItem);
  const files = getProjectFiles()
    .filter(
      (file) =>
        (file.folderId || null) === currentParentId &&
        !(file.placement as { desktop?: unknown } | null | undefined)?.desktop,
    )
    .map(getProjectFileFinderItem);
  if (currentParentId) return [...folders, ...files];
  // An Office document's text copy is a source, not a second file: the document
  // itself is the one icon (ClioWorks N0).
  const references = projectReferences
    .filter((reference) => reference.projectId === activeProjectId && !reference.officeFileId)
    .map(getProjectReferenceFinderItem);
  return [...folders, ...files, ...references];
}

export function getSelectedProjectRootItem(): FinderItem | null {
  const items = getProjectRootFinderItems();
  const selectedFile = selectedChatFileId
    ? items.find((item) => item.id === selectedChatFileId && item.type !== "folder" && item.type !== "finder-root")
    : null;
  if (selectedFile) return selectedFile;
  const selectedFolder = selectedDocumentFolderId
    ? items.find((item) => item.id === selectedDocumentFolderId && item.type === "folder")
    : null;
  if (selectedFolder) return selectedFolder;
  if (!items.some((item) => item.type === "finder-root" && item.id === selectedProjectRootItemId)) {
    assignSelectedProjectRootItemId(null);
  }
  return items.find((item) => item.id === selectedProjectRootItemId) || null;
}

export function getProjectFinderItemMeta(item: FinderItem): string {
  if (item.meta) return item.meta;
  if (item.type === "folder") return tr("items_count", item.itemCount || 0);
  return getFinderItemSizeLabel(item);
}

export function getProjectFolderPathLabel(folderId: string | null, projectId: string | null = activeProjectId): string {
  const project = projects.find((item) => item.id === projectId) || getActiveProject();
  const parts = [project ? projectDisplayName(project) : tr("project_disk")];
  if (folderId) parts.push(...getFolderPath(String(folderId), String(projectId || "")));
  return parts.filter(Boolean).join(" / ");
}

export interface FinderItemPathTarget {
  type?: string;
  parentId?: string | null;
  projectId?: string | null;
  name?: string;
  folderId?: string | null;
}

export function getFinderItemPathLabel(item: FinderItemPathTarget | null): string {
  if (!item) return tr("project_disk");
  if (item.type === "folder")
    return getProjectFolderPathLabel(item.parentId || null, item.projectId || activeProjectId || null);
  if (item.type === "finder-root") {
    const project = getActiveProject();
    return [project ? projectDisplayName(project) : tr("project_disk"), item.name].filter(Boolean).join(" / ");
  }
  if (item.projectId) return getProjectFolderPathLabel(item.folderId || null, String(item.projectId));
  return tr("project_disk");
}
