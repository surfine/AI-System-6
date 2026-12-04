// The Project Hard Disk window, whole: its title/path/count cells, the item
// grid (list and icon views), selection and opening, the folder path bar, and
// the "Do Selected" actions (stack plan P3; method in
// internal/plans/P3-TS-WINDOW-TEMPLATE.md).
//
// Project Hard Disk is a boot window: its classic code rode the boot bundle, so
// this file is built into its own eager bundle (src/project-disk.ts ->
// app/windows/project-disk.js), which the boot bundle runs right after
// features/project-disk.js and installs these names at that point. The three
// DOM listeners run from wireup.js (wireProjectDiskWindow).
//
// What it does not own, and why it stays classic:
//   - the record layers: projects, chatFolders, chatFiles and
//     projectReferences, folder creation and the project switcher
//     (features/project-disk.js), and every write path;
//   - the Finder vocabulary and engines: shared/finder-rows.js (row shape,
//     dataset stamps, selection classes, the tap grammar), the drop matrix and
//     operations (core/finder-ops.js), the columns view (finder-columns.js),
//     and the shared navigation bar / view controls / list header
//     (core/window-manager.js, features/project-disk.js);
//   - the other Finder-family windows (File Floppy, Trash, Text Disk,
//     Documents, Import Utility, Page Setup, Print Directory, File Info,
//     Projects, Applications, Find File): they are windows of their own.

import { h } from "preact";
import { activeProjectId, currentLanguage, getDefaultProjectName, selectedDocumentItemKeys, selectedProjectCdItemId, selectedProjectReferenceId, selectedScrapId, windowViewModes, assignSelectedChatFileId, assignSelectedDocumentFolderId, assignSelectedFolderId, assignSelectedProjectId, assignSelectedProjectRootItemId, projectDiskCountEl, projectDiskGridEl, projectDiskNameInput, projectDiskPathEl, projectDiskUpButton, selectedChatFileId, selectedDocumentFolderId, selectedFolderId, selectedProjectLabelEl, selectedProjectRootItemId } from "../../../../app.ts";
import { revealSelectOpenTapHint } from "../../../core/balloon-help.ts";
import { tr } from "../../../core/config.ts";
import { cycleCitationJump } from "../../../core/context-retrieval.ts";
import { collectionVersion, setStatus, shouldSkipRender } from "../../../core/persistence-status.ts";
import { renderFinderNavigationBar, settlePendingFinderFit, updateMenuState } from "../../../core/window-manager.ts";
import {
  clearDocumentSelection,
  documentSelectionKey,
  selectDocumentItemFromEvent,
} from "../../../features/documents-chat.ts";
import {
  ensureActiveProject,
  finderPlacementVersion,
  finderSortReversed,
  getActiveProject,
  getFinderItemKindLabel,
  getFinderItemModifiedAt,
  getFinderItemName,
  getFolderPath,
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
  updateProjectLabels,
} from "../../../features/project-disk.ts";
import {
  finderCoarsePointer,
  finderItemSelected,
  finderItemShape,
  finderTapSelect,
  stampFinderItemDataset,
} from "../../../shared/finder-rows.ts";
import { holdForComposition } from "../../composition.ts";
import { ProjectDiskEmpty } from "../../islands/project-disk-empty.tsx";
import { StatusCell } from "../../islands/status-cell.tsx";
import { drawInto } from "../../slot.ts";
import {
  type FinderItem,
  getFinderItemPathLabel,
  getProjectFileFinderItem,
  getProjectFinderCurrentParentId,
  getProjectFinderItemMeta,
  getProjectFolderDeepItemCount,
  getProjectFolderFinderItem,
  getProjectFolderPathLabel,
  getProjectReferenceFinderItem,
  getProjectRootFinderItems,
  getSelectedProjectRootItem,
} from "./model.ts";
import { ProjectIconItemView, ProjectListRowView } from "./view.tsx";

function drawCell(el: Element | null, cell: string, text: string): void {
  if (!el) return;
  drawInto(el, `projectDisk:${cell}`, h(StatusCell, { text }));
}

export function updateProjectRootSelectionView(): void {
  const selectedRootItem = getSelectedProjectRootItem();
  drawCell(
    selectedProjectLabelEl,
    "selected",
    String(selectedRootItem ? tr("finder_selected_item", selectedRootItem.name) : tr("finder_no_selection")),
  );
  projectDiskGridEl?.querySelectorAll<HTMLElement>("[data-project-root-id], [data-document-item-id]").forEach((el) => {
    const isSystem = el.dataset.projectRootId === selectedProjectRootItemId;
    const key =
      el.dataset.documentItemType && el.dataset.documentItemId
        ? documentSelectionKey(el.dataset.documentItemType, el.dataset.documentItemId)
        : "";
    const isFile =
      el.dataset.documentItemType === "file" &&
      (el.dataset.documentItemId === selectedChatFileId || selectedDocumentItemKeys.has(key));
    const isFolder =
      el.dataset.documentItemType === "folder" &&
      (el.dataset.documentItemId === selectedDocumentFolderId || selectedDocumentItemKeys.has(key));
    el.classList.toggle("is-selected", isSystem || isFile || isFolder);
  });
}

export function selectProjectRootItem(itemId: string): void {
  assignSelectedProjectRootItemId(itemId);
  assignSelectedChatFileId(null);
  assignSelectedDocumentFolderId(null);
  clearDocumentSelection();
  updateProjectRootSelectionView();
  updateMenuState();
}

export function openProjectFinderFolder(folderId: string): void {
  if (!getProjectFolders().some((folder) => folder.id === folderId)) return;
  assignSelectedFolderId(folderId);
  assignSelectedChatFileId(null);
  assignSelectedDocumentFolderId(null);
  assignSelectedProjectRootItemId(null);
  clearDocumentSelection();
  renderProjectDisks();
}

export function openProjectFinderParentFolder(): void {
  const folder = getSelectedFolder();
  assignSelectedFolderId(String(folder?.parentId || "all"));
  assignSelectedChatFileId(null);
  assignSelectedDocumentFolderId(null);
  assignSelectedProjectRootItemId(null);
  clearDocumentSelection();
  renderProjectDisks();
}

export function openProjectRootItem(item: FinderItem | null = getSelectedProjectRootItem()): void {
  if (!item) {
    setStatus(tr("select_finder_item_first"));
    return;
  }
  item.open();
}

function attachCitationJumps(root: Element): void {
  if (typeof cycleCitationJump !== "function") return;
  root.querySelectorAll<HTMLElement>("[data-citation-jump-key]").forEach((el) => {
    el.addEventListener("click", (event) => {
      event.stopPropagation();
      event.preventDefault();
      if (el.dataset.citationJumpKey) cycleCitationJump(el.dataset.citationJumpKey);
    });
    el.addEventListener("keydown", (event) => {
      if (event.key === "Enter" || event.key === " ") {
        event.stopPropagation();
        event.preventDefault();
        if (el.dataset.citationJumpKey) cycleCitationJump(el.dataset.citationJumpKey);
      }
    });
  });
}

function renderProjectRootListItem(
  item: FinderItem,
  project: ProjectRecord | null,
  mode: string,
  orderedItems: FinderItem[],
): HTMLElement {
  const row = document.createElement("div");
  const shape = finderItemShape(item);
  row.className = `finder-list-row${item.label ? ` label-${item.label}` : ""} finder-label-${item.finderLabel || "none"}${finderItemSelected(item, shape) ? " is-selected" : ""}`;
  stampFinderItemDataset(row, item, shape);
  const at = getFinderItemModifiedAt(item);
  const name = String(getFinderItemName(item));
  drawInto(
    row,
    "projectDisk:list-row",
    h(ProjectListRowView, {
      iconId: String(item.iconId || item.iconClass || ""),
      name,
      splitName: item.type?.[0] !== "f" && name.length >= 20,
      kind: String(getFinderItemKindLabel(item)),
      metaHtml: item.metaHtml ? String(item.metaHtml) : "",
      metaText: String(getProjectFinderItemMeta(item)),
      date: at ? new Date(at).toLocaleDateString() : "—",
    }),
  );
  row.title = getFinderItemName(item);
  attachCitationJumps(row);
  row.addEventListener("click", (event) => {
    if (shape.isSystem) {
      if (selectedProjectRootItemId === item.id && finderCoarsePointer()) {
        openProjectRootItem(item);
        return;
      }
      selectProjectRootItem(item.id);
      if (!event.metaKey && !event.ctrlKey && !event.shiftKey) revealSelectOpenTapHint(row, { detail: event.detail });
      return;
    }
    finderTapSelect(event, row, {
      alreadySelected: shape.isFolder
        ? selectedDocumentFolderId === item.id
        : selectedChatFileId === item.id || selectedProjectReferenceId === item.id,
      onOpen: () => openProjectRootItem(item),
      onSelect: (tapEvent: MouseEvent) =>
        selectDocumentItemFromEvent(shape.selectionType, item.id, tapEvent, orderedItems),
      afterSelect: updateProjectRootSelectionView,
    });
  });
  row.addEventListener("dblclick", () => openProjectRootItem(item));
  return row;
}

function renderProjectRootIconItem(item: FinderItem, orderedItems: FinderItem[]): HTMLElement {
  const button = document.createElement("button");
  button.type = "button";
  const shape = finderItemShape(item);
  button.className = `finder-item${item.label ? ` label-${item.label}` : ""} finder-label-${item.finderLabel || "none"}${finderItemSelected(item, shape) ? " is-selected" : ""}`;
  stampFinderItemDataset(button, item, shape);
  const name = String(getFinderItemName(item));
  drawInto(
    button,
    "projectDisk:icon-item",
    h(ProjectIconItemView, {
      iconId: String(item.iconId || item.iconClass || ""),
      name,
      splitName: item.type?.[0] !== "f" && name.length >= 20,
      metaHtml: item.metaHtml ? String(item.metaHtml) : "",
      metaText: String(getProjectFinderItemMeta(item)),
    }),
  );
  button.title = getFinderItemName(item);
  attachCitationJumps(button);
  button.addEventListener("click", (event) => {
    if (shape.isSystem) {
      if (selectedProjectRootItemId === item.id && finderCoarsePointer()) {
        openProjectRootItem(item);
        return;
      }
      selectProjectRootItem(item.id);
      if (!event.metaKey && !event.ctrlKey && !event.shiftKey)
        revealSelectOpenTapHint(button, { detail: event.detail });
      return;
    }
    finderTapSelect(event, button, {
      alreadySelected: shape.isFolder
        ? selectedDocumentFolderId === item.id
        : selectedChatFileId === item.id || selectedProjectReferenceId === item.id,
      onOpen: () => openProjectRootItem(item),
      onSelect: (tapEvent: MouseEvent) =>
        selectDocumentItemFromEvent(shape.selectionType, item.id, tapEvent, orderedItems),
      afterSelect: updateProjectRootSelectionView,
    });
  });
  button.addEventListener("dblclick", () => openProjectRootItem(item));
  return button;
}

export function syncProjectDiskMoreActions(): void {
  const select = document.querySelector<HTMLSelectElement>("#project-disk-more");
  const go = document.querySelector<HTMLButtonElement>("#project-disk-more-go");
  if (!go || !select) return;
  const project = typeof getActiveProject === "function" ? getActiveProject() : null;
  const items = project && typeof getProjectRootFinderItems === "function" ? getProjectRootFinderItems() : [];
  const action = select.value || "open-import-utility";
  const needsDocs = action === "open-project-backup" || action === "open-clio-project";
  const blocked = !project || (needsDocs && !items.length);
  go.disabled = blocked;
  go.dataset.balloonHelpDisabled = !project ? "balloon_disabled_menu_project" : "balloon_project_disk_empty_first";
}

export function runProjectDiskMoreAction(): void {
  const select = document.querySelector<HTMLSelectElement>("#project-disk-more");
  const action = select?.value || "open-import-utility";
  const project = typeof getActiveProject === "function" ? getActiveProject() : null;
  const items = project && typeof getProjectRootFinderItems === "function" ? getProjectRootFinderItems() : [];
  if (!project) {
    setStatus(tr("balloon_disabled_menu_project"));
    return;
  }
  if ((action === "open-project-backup" || action === "open-clio-project") && !items.length) {
    setStatus(tr("balloon_project_disk_empty_first"));
    return;
  }
  if (typeof window.AISystem6Actions?.handleAction === "function") window.AISystem6Actions.handleAction(action);
  else window.AISystem6Runtime?.dispatchCommand?.(action);
}

export function renderProjectDisks(): void {
  window.AISystem6FinderColumns?.sync?.();
  ensureActiveProject();
  if (selectedFolderId !== "all" && !getProjectFolders().some((folder) => folder.id === selectedFolderId)) {
    assignSelectedFolderId("all");
  }
  assignSelectedProjectId(activeProjectId);
  updateProjectLabels();
  syncProjectDiskMoreActions();

  const project = getActiveProject();
  const titleEl = document.querySelector<HTMLElement>("#project-disk-title");
  const currentFolder = getSelectedFolder();
  if (projectDiskNameInput) projectDiskNameInput.value = project?.name || getDefaultProjectName();

  if (!project) {
    projectDiskGridEl.replaceChildren();
    drawCell(titleEl, "title", String(tr("project_disk")));
    drawCell(projectDiskCountEl, "count", "");
    assignSelectedProjectRootItemId(null);
    drawCell(selectedProjectLabelEl, "selected", String(tr("finder_no_selection")));
    // Goal #2/#6 shared shell: no mounted project → New Project Hard Disk.
    drawInto(
      projectDiskGridEl,
      "projectDisk:empty",
      h(ProjectDiskEmpty, {
        message: String(tr("spine_no_project")),
        actionLabel: String(tr("new_project_disk")),
        action: "new-project-disk",
      }),
    );
    return;
  }

  const path = currentFolder ? getFolderPath(currentFolder.id).join(" / ") : tr("project_disk");
  drawCell(titleEl, "title", String(path));
  titleEl?.setAttribute("title", path);
  drawCell(projectDiskPathEl, "path", String(path));
  const projectDiskLocationEl = document.querySelector<HTMLElement>("#project-disk-location");
  if (projectDiskLocationEl) {
    drawCell(projectDiskLocationEl, "location", String(path));
    projectDiskLocationEl.title = path;
  }
  if (projectDiskUpButton) {
    projectDiskUpButton.hidden = true;
    projectDiskUpButton.textContent = currentFolder ? tr("up_one_level") : tr("all_documents");
  }
  renderFinderNavigationBar(window.AISystem6WindowManager.getWindow("projects"));

  projectDiskGridEl.dataset.dropTarget = "document-current-folder";
  projectDiskGridEl.dataset.folderId = currentFolder?.id || "";

  restoreFinderWindowState("projects");
  const mode = normalizeFinderViewMode(windowViewModes.projects);
  windowViewModes.projects = mode;
  const items = sortFinderItemsForView(getProjectRootFinderItems(), mode, finderSortReversed("projects"));
  const selectedRootItem = getSelectedProjectRootItem();
  const signature = [
    activeProjectId,
    selectedFolderId,
    selectedProjectRootItemId,
    selectedChatFileId,
    selectedScrapId,
    selectedProjectCdItemId,
    mode,
    finderSortReversed("projects"),
    currentLanguage,
    collectionVersion(items),
    finderPlacementVersion,
  ].join("::");
  // An inline rename composing in the grid keeps its label (template §4).
  if (holdForComposition(projectDiskGridEl, () => renderProjectDisks())) return;
  if (shouldSkipRender("projectDisks", signature)) return;
  const fragment = document.createDocumentFragment();
  projectDiskGridEl.replaceChildren();
  drawCell(projectDiskCountEl, "count", String(tr("items_count", items.length)));
  drawCell(
    selectedProjectLabelEl,
    "selected",
    String(selectedRootItem ? tr("finder_selected_item", selectedRootItem.name) : tr("finder_no_selection")),
  );

  if (!items.length) {
    // Goal #2/#6 shared shell: empty project root → Import as the in-pane step.
    drawInto(
      projectDiskGridEl,
      "projectDisk:empty",
      h(ProjectDiskEmpty, {
        message: String(tr("project_disk_empty_hint")),
        actionLabel: String(tr("project_disk_empty_title")),
        action: "open-import-utility",
        onAction: () => {
          if (typeof window.AISystem6Actions?.handleAction === "function")
            window.AISystem6Actions.handleAction("open-import-utility");
        },
      }),
    );
    updateFinderViewButtons(window.AISystem6WindowManager.getWindow("projects"), mode);
    setFinderViewClasses(projectDiskGridEl, mode);
    syncFinderWindow("projects", projectDiskGridEl, items, mode);
    syncProjectDiskMoreActions();
    if (typeof settlePendingFinderFit === "function")
      settlePendingFinderFit(window.AISystem6WindowManager.getWindow("projects"));
    return;
  }

  updateFinderViewButtons(window.AISystem6WindowManager.getWindow("projects"), mode);
  setFinderViewClasses(projectDiskGridEl, mode);
  if (isFinderListMode(mode)) {
    const header = renderFinderListHeader("projects", mode, { onChange: () => renderProjectDisks() });
    fragment.append(header);
    let previousKind = "";
    for (const item of items) {
      const kind = getFinderItemKindLabel(item);
      if (mode === "kind" && kind !== previousKind) {
        const group = document.createElement("div");
        group.className = "finder-list-group";
        group.textContent = kind;
        fragment.append(group);
        previousKind = kind;
      }
      fragment.append(renderProjectRootListItem(item, project, mode, items));
    }
  } else {
    for (const item of items) fragment.append(renderProjectRootIconItem(item, items));
  }
  projectDiskGridEl.append(fragment);
  syncFinderWindow("projects", projectDiskGridEl, items, mode);
  if (typeof settlePendingFinderFit === "function")
    settlePendingFinderFit(window.AISystem6WindowManager.getWindow("projects"));
}

// --- Wiring -------------------------------------------------------------------------

let projectDiskWired = false;

export function wireProjectDiskWindow(): void {
  if (projectDiskWired) return;
  projectDiskWired = true;
  projectDiskUpButton?.addEventListener("click", () => openProjectFinderParentFolder());
  document.querySelector("#project-disk-more-go")?.addEventListener("click", () => {
    if (typeof runProjectDiskMoreAction === "function") runProjectDiskMoreAction();
  });
  document.querySelector("#project-disk-more")?.addEventListener("change", () => {
    if (typeof syncProjectDiskMoreActions === "function") syncProjectDiskMoreActions();
  });
}

// --- The names the classic desk calls --------------------------------------------------

const projectDiskWindow = {
  renderProjectDisks,
  updateProjectRootSelectionView,
  selectProjectRootItem,
  openProjectFinderFolder,
  openProjectFinderParentFolder,
  openProjectRootItem,
  syncProjectDiskMoreActions,
  runProjectDiskMoreAction,
  wireProjectDiskWindow,
  getProjectRootFinderItems,
  getSelectedProjectRootItem,
  getProjectFinderItemMeta,
  getProjectFolderFinderItem,
  getProjectFileFinderItem,
  getProjectReferenceFinderItem,
  getProjectFinderCurrentParentId,
  getProjectFolderDeepItemCount,
  getProjectFolderPathLabel,
  getFinderItemPathLabel,
} as const;

export type ProjectDiskWindowApi = typeof projectDiskWindow;

export function installProjectDiskWindow(): void {
  Object.assign(window, projectDiskWindow);
}
