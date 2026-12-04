// The Documents window (Chat File / Save Chat / Help Folder files), whole: its
// count and folder label, list and icon views, the folders and files in the
// current folder, the empty steps, and the two row gestures. The selection
// model, the folder tree, the records, the drop readers and the open/duplicate/
// rename/trash commands stay in features/documents-chat.js and the Finder
// engines (stack plan P3; method internal/plans/P3-TS-WINDOW-TEMPLATE.md).
//
// Documents is a boot window whose classic code lived in documents-chat.js, so
// this file is built into its own eager bundle (src/documents.ts ->
// app/windows/documents.js), listed in appModulePaths right after that
// module. renderDocuments is installed for the ~20 modules that refresh it.

import { h } from "preact";
import { activeProjectId, currentLanguage, selectedDocumentItemKeys, windowViewModes, assignSelectedChatFileId, assignSelectedDocumentFolderId, assignSelectedFolderId, documentIconGridEl, documentsCountEl, documentsFolderLabelEl, selectedChatFileId, selectedDocumentFolderId, selectedFolderId } from "../../../../app.ts";
import { tr } from "../../../core/config.ts";
import { updateDocMapEntryButtons } from "../../../core/docmap-entry.ts";
import { collectionVersion, shouldSkipRender } from "../../../core/persistence-status.ts";
import { renderSystemIcon } from "../../../core/system-icons.ts";
import { renderFinderNavigationBar } from "../../../core/window-manager.ts";
import {
  type DocumentFolder,
  documentSelectionKey,
  getDocumentFolderItem,
  labelName,
  openDocumentFileOrAttachToClioTalk,
  selectDocumentItemFromEvent,
} from "../../../features/documents-chat.ts";
import {
  finderPlacementVersion,
  finderSortReversed,
  getFinderItemKindLabel,
  getFinderItemSizeLabel,
  getFolderPath,
  getProjectFiles,
  getProjectFolders,
  getSelectedFolder,
  isFinderListMode,
  normalizeFinderViewMode,
  renderFinderListHeader,
  restoreFinderWindowState,
  setFinderViewClasses,
  sortFinderItemsForView,
  syncFinderWindow,
  updateFinderViewButtons,
} from "../../../features/project-disk.ts";
import {
  finderItemSelected,
  finderItemShape,
  finderTapSelect,
  stampFinderItemDataset,
} from "../../../shared/finder-rows.ts";
import { holdForComposition } from "../../composition.ts";
import { FinderEmptyObject } from "../../islands/finder-empty-object.tsx";
import { ProjectDiskEmpty } from "../../islands/project-disk-empty.tsx";
import { drawInto } from "../../slot.ts";
import type { StaticFinderItem } from "../finder/model.ts";
import { DocumentIconItemView, DocumentListRowView } from "./view.tsx";
import { getProjectFileFinderItem, getProjectFolderDeepItemCount } from "../project-disk/model.ts";
import { renderFolderSuggestions } from "../save-chat/window.ts";

interface FinderRowItem extends StaticFinderItem {
  id: string;
  name?: string;
  type?: string;
  label?: string;
  finderLabel?: string;
  kindLabel?: string;
  iconId?: string;
  updatedAt?: string;
  createdAt?: string;
  [field: string]: unknown;
}

export function renderDocuments(): void {
  if (selectedFolderId !== "all" && !getProjectFolders().some((folder) => folder.id === selectedFolderId)) {
    assignSelectedFolderId("all");
  }

  const selectedFolder = getSelectedFolder();
  const currentParentId = selectedFolder?.id || null;
  const visibleFiles = (
    selectedFolderId === "all"
      ? getProjectFiles().filter((file) => {
          const folder = file.folderId ? getProjectFolders().find((item) => item.id === file.folderId) : null;
          return !folder;
        })
      : getProjectFiles().filter((file) => file.folderId === selectedFolderId)
  ).filter((file) => !(file.placement as { desktop?: unknown } | null | undefined)?.desktop);
  const visibleFolders = getProjectFolders().filter(
    (folder) => (folder.parentId || null) === currentParentId && !folder.placement?.desktop,
  );
  if (!visibleFiles.some((file) => file.id === selectedChatFileId)) assignSelectedChatFileId(null);
  if (!visibleFolders.some((folder) => folder.id === selectedDocumentFolderId)) assignSelectedDocumentFolderId(null);

  restoreFinderWindowState("documents");
  const mode = normalizeFinderViewMode(windowViewModes.documents);
  windowViewModes.documents = mode;
  const grid = documentIconGridEl;
  const signature = [
    activeProjectId,
    selectedFolderId,
    selectedChatFileId,
    selectedDocumentFolderId,
    mode,
    finderSortReversed("documents"),
    currentLanguage,
    collectionVersion(visibleFiles),
    collectionVersion(visibleFolders),
    finderPlacementVersion,
  ].join("::");
  // An inline rename composing in the grid keeps its label (template §4).
  if (holdForComposition(grid, () => renderDocuments())) return;
  if (shouldSkipRender("documents", signature)) return;
  const fragment = document.createDocumentFragment();

  if (documentsCountEl) documentsCountEl.textContent = tr("items_count", visibleFiles.length + visibleFolders.length);
  if (documentsFolderLabelEl) {
    documentsFolderLabelEl.textContent = selectedFolder
      ? getFolderPath(selectedFolder.id).join(" / ")
      : tr("all_folders");
  }
  renderFinderNavigationBar(window.AISystem6WindowManager.getWindow("documents"));
  if (!grid) return;
  grid.dataset.dropTarget = "document-current-folder";
  grid.dataset.folderId = selectedFolder?.id || "";
  grid.replaceChildren();

  updateFinderViewButtons(window.AISystem6WindowManager.getWindow("documents"), mode);
  setFinderViewClasses(grid, mode);

  const folderItems = visibleFolders.map(
    // The overload for a real folder never returns null.
    getDocumentFolderItem as (folder: DocumentFolder) => NonNullable<ReturnType<typeof getDocumentFolderItem>>,
  );
  const fileItems = visibleFiles.map(getProjectFileFinderItem);
  const sortedItems = sortFinderItemsForView(
    [...folderItems, ...fileItems],
    mode,
    finderSortReversed("documents"),
  ) as FinderRowItem[];

  if (isFinderListMode(mode)) {
    fragment.append(renderFinderListHeader("documents", mode, { onChange: () => renderDocuments() }));
    let previousKind = "";
    for (const item of sortedItems) {
      const kind = getFinderItemKindLabel(item);
      if (mode === "kind" && kind !== previousKind) {
        const group = document.createElement("div");
        group.className = "finder-list-group";
        group.textContent = kind;
        fragment.append(group);
        previousKind = kind;
      }
      fragment.append(renderDocumentListRow(item, sortedItems));
    }
  } else {
    if (!visibleFolders.length && !visibleFiles.length) {
      // Goal #2/#6: empty Documents offers one next step (TeachText), matching
      // Project Hard Disk's clickable empty object. Nested empty folders stay
      // a note — the Up control already owns leaving the folder.
      if (selectedFolder) {
        const emptyHost = document.createElement("div");
        fragment.append(emptyHost);
        drawInto(
          emptyHost,
          "documents:empty-folder",
          h(ProjectDiskEmpty, {
            message: String(tr("folder_empty")),
            actionLabel: String(tr("teachtext")),
            action: "open-teachtext",
            className: "empty-folder-note empty-next-note documents-folder-empty-next",
          }),
        );
      } else {
        const empty = document.createElement("div");
        fragment.append(empty);
        drawInto(
          empty,
          "documents:empty-root",
          h(FinderEmptyObject, {
            title: String(tr("documents")),
            body: String(tr("save_chat_empty")),
            iconHtml: String(renderSystemIcon("document", { size: "ordinary" })),
            className: "finder-empty-object project-empty-object",
            onAction: () => window.AISystem6Actions.handleAction("open-teachtext"),
          }),
        );
      }
    }
    for (const item of sortedItems) {
      if (item.type !== "folder") continue;
      fragment.append(renderDocumentIconItem(item, sortedItems, true));
    }
    for (const item of sortedItems) {
      if (item.type === "folder") continue;
      fragment.append(renderDocumentIconItem(item, sortedItems, false));
    }
  }
  grid.append(fragment);
  syncFinderWindow("documents", grid, sortedItems, mode);

  renderFolderSuggestions();
  updateDocMapEntryButtons();
}

function fileLabelName(label: string): string {
  return labelName(label);
}

function renderDocumentListRow(item: FinderRowItem, sortedItems: FinderRowItem[]): HTMLElement {
  const row = document.createElement("div");
  if (item.type === "folder") {
    const folder = item;
    const shape = finderItemShape(folder);
    row.className = `finder-list-row finder-label-${folder.finderLabel || "none"}${finderItemSelected(folder, shape) ? " is-selected" : ""}`;
    stampFinderItemDataset(row, folder, shape);
    drawInto(
      row,
      "documents:list-folder",
      h(DocumentListRowView, {
        iconId: "folder",
        name: String(window.AISystem6ProjectDisk.displayFolderName(folder.name)),
        kind: String(tr("folder_kind")),
        third: String(tr("items_count", getProjectFolderDeepItemCount(String(folder.id || "")))),
        fourth: new Date(String(folder.updatedAt || folder.createdAt || "")).toLocaleDateString(),
      }),
    );
    row.onclick = (event: MouseEvent) =>
      finderTapSelect(event, row, {
        alreadySelected:
          selectedDocumentFolderId === folder.id &&
          selectedDocumentItemKeys.has(documentSelectionKey("folder", String(folder.id || ""))),
        onOpen: () => window.AISystem6DocumentsChat.openDocumentFolder(String(folder.id || "")),
        onSelect: (tapEvent: MouseEvent) =>
          selectDocumentItemFromEvent("folder", String(folder.id || ""), tapEvent, sortedItems),
      });
    row.ondblclick = () => window.AISystem6DocumentsChat.openDocumentFolder(String(folder.id || ""));
    return row;
  }
  const file = item;
  const shape = finderItemShape(file);
  row.className = `finder-list-row label-${file.label || "none"} finder-label-${file.finderLabel || "none"}${finderItemSelected(file, shape) ? " is-selected" : ""}`;
  stampFinderItemDataset(row, file, shape);
  const fileKind = file.kindLabel || (file.type === "text" ? tr("kind_teachtext") : tr("kind_chat"));
  const icon = file.iconId || (file.type === "text" ? "teachText" : "chatFile");
  drawInto(
    row,
    "documents:list-file",
    h(DocumentListRowView, {
      iconId: String(icon),
      name: String(file.name || ""),
      kind: file.label ? `${String(fileKind)} · ${labelName(String(file.label))}` : String(fileKind),
      third: String(getFinderItemSizeLabel(file as { sizeValue?: number })),
      fourth: new Date(String(file.updatedAt || file.createdAt || "")).toLocaleDateString(),
    }),
  );
  row.onclick = (event: MouseEvent) =>
    finderTapSelect(event, row, {
      alreadySelected:
        selectedChatFileId === file.id &&
        selectedDocumentItemKeys.has(documentSelectionKey("file", String(file.id || ""))),
      onOpen: () => openDocumentFileOrAttachToClioTalk(file),
      onSelect: (tapEvent: MouseEvent) =>
        selectDocumentItemFromEvent("file", String(file.id || ""), tapEvent, sortedItems),
    });
  row.ondblclick = () => openDocumentFileOrAttachToClioTalk(file);
  return row;
}

function renderDocumentIconItem(item: FinderRowItem, sortedItems: FinderRowItem[], isFolder: boolean): HTMLElement {
  const button = document.createElement("button");
  button.type = "button";
  const shape = finderItemShape(item);
  const labelClass = isFolder ? "" : ` label-${item.label || "none"}`;
  button.className = `finder-item${labelClass} finder-label-${item.finderLabel || "none"}${finderItemSelected(item, shape) ? " is-selected" : ""}`;
  stampFinderItemDataset(button, item, shape);
  if (isFolder) {
    drawInto(
      button,
      "documents:icon-folder",
      h(DocumentIconItemView, {
        iconId: "folder",
        name: String(window.AISystem6ProjectDisk.displayFolderName(item.name)),
      }),
    );
    button.addEventListener("click", (event) =>
      finderTapSelect(event, button, {
        alreadySelected:
          selectedDocumentFolderId === item.id &&
          selectedDocumentItemKeys.has(documentSelectionKey("folder", String(item.id || ""))),
        onOpen: () => window.AISystem6DocumentsChat.openDocumentFolder(String(item.id || "")),
        onSelect: (tapEvent: MouseEvent) =>
          selectDocumentItemFromEvent("folder", String(item.id || ""), tapEvent, sortedItems),
      }),
    );
    button.addEventListener("dblclick", () => window.AISystem6DocumentsChat.openDocumentFolder(String(item.id || "")));
    return button;
  }
  const iconId = item.iconId || (item.type === "text" ? "teachText" : "chatFile");
  drawInto(
    button,
    "documents:icon-file",
    h(DocumentIconItemView, {
      iconId: String(iconId),
      name: String(item.name || ""),
      label: item.label ? String(fileLabelName(String(item.label))) : "",
    }),
  );
  button.addEventListener("click", (event) =>
    finderTapSelect(event, button, {
      alreadySelected:
        selectedChatFileId === item.id &&
        selectedDocumentItemKeys.has(documentSelectionKey("file", String(item.id || ""))),
      onOpen: () => openDocumentFileOrAttachToClioTalk(item),
      onSelect: (tapEvent: MouseEvent) =>
        selectDocumentItemFromEvent("file", String(item.id || ""), tapEvent, sortedItems),
    }),
  );
  button.addEventListener("dblclick", () => openDocumentFileOrAttachToClioTalk(item));
  return button;
}

const documentsWindow = {
  renderDocuments,
} as const;

export function installDocumentsWindow(): void {
  Object.assign(window, documentsWindow);
}
