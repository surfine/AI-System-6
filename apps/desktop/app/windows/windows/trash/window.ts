// The Trash window, whole: its count and status icon, the put-away list
// (selection, double-click restore), the empty state, the Restore / Empty
// "Do Selected" controls, and the window's listeners (stack plan P3; method in
// internal/plans/P3-TS-WINDOW-TEMPLATE.md).
//
// Trash is a boot window: its classic code rode features/scrapbook.js, so this
// file is built into its own eager bundle (src/trash.ts -> app/islands/
// desk-trash.js), listed in appModulePaths right after that module. The two
// "Do Selected" listeners run from wireup.js through wireTrashWindow().
//
// What it does not own, and why it stays classic:
//   - the records and the operations: trashItems, getProjectTrashItems,
//     restoreTrashItem, emptyActiveProjectTrash, getTrashOriginalPath,
//     moveScrapToTrash / moveFileToTrashById and the other ways things arrive
//     here (features/scrapbook.js, features/project-disk.js,
//     core/desktop-runtime.js, features/export-import.js);
//   - the other Finder-family windows (Finder, Project Hard Disk, File Floppy,
//     Text Disk, Documents, …): they are windows of their own.

import { h } from "preact";
import { trashItems, messagesEl, trashCountEl, trashListEl } from "../../../../app.ts";
import { addMessage } from "../../../core/chat-messages.ts";
import { tr } from "../../../core/config.ts";
import { emptyActiveProjectTrash, restoreTrashItem, type TrashEntry } from "../../../core/desktop-runtime.ts";
import { setStatus } from "../../../core/persistence-status.ts";
import { systemIconSvg } from "../../../core/system-icons.ts";
import { updateMenuState } from "../../../core/window-manager.ts";
import {
  getFinderItemName,
  getProjectTrashItems,
  getTrashOriginalPath,
  isInActiveProject,
} from "../../../features/project-disk.ts";
import { ProjectDiskEmpty } from "../../islands/project-disk-empty.tsx";
import { StatusCell } from "../../islands/status-cell.tsx";
import { drawInto } from "../../slot.ts";
import { type TrashRecord, trashTypeLabel } from "./model.ts";
import { TrashItemRowView } from "./view.tsx";
import { renderDocuments } from "../documents/window.ts";
import { renderProjectCd } from "../project-cd/window.ts";
import { renderProjectDisks } from "../project-disk/window.ts";
import { renderScraps } from "../scrapbook/window.ts";

let selectedTrashItem: TrashRecord | null = null;

export function getSelectedTrashItem(): TrashRecord | null {
  if (!selectedTrashItem || !trashItems.includes(selectedTrashItem) || !isInActiveProject(selectedTrashItem)) {
    selectedTrashItem = null;
  }
  return selectedTrashItem;
}

export function finishTrashPutAway(item: TrashRecord, restored: unknown): void {
  const itemIndex = trashItems.indexOf(item);
  if (itemIndex !== -1) trashItems.splice(itemIndex, 1);
  selectedTrashItem = null;

  renderScraps();
  renderDocuments();
  renderProjectDisks();
  renderProjectCd();
  renderTrash();
  window.AISystem6DeskState.saveDeskState();
  updateMenuState();
  if (restored) setStatus(tr("trash_restored", item.title));
}

export function putAwayTrashItem(item: TrashRecord | null | undefined): boolean {
  if (!item) return false;
  const restored = restoreTrashItem(item as TrashEntry);
  if (!restored) {
    messagesEl.replaceChildren();
    addMessage("assistant", String(item.body || ""));
    window.AISystem6WindowManager.openWindow("assistant");
  }
  finishTrashPutAway(item, restored);
  return restored;
}

export function putAwaySelectedTrashItem(): void {
  const item = getSelectedTrashItem();
  if (!item) return;
  putAwayTrashItem(item);
}

export function syncTrashActionControls(): void {
  const go = document.querySelector<HTMLButtonElement>("#trash-more-go");
  const select = document.querySelector<HTMLSelectElement>("#trash-more");
  if (!go) return;
  const empty = getProjectTrashItems().length === 0;
  go.disabled = empty;
  go.dataset.balloonHelpDisabled = "balloon_trash_empty_first";
  go.classList.toggle("danger", !empty && select?.value === "empty");
  go.classList.toggle("default", empty || select?.value !== "empty");
}

export function runTrashMoreAction(): void {
  const select = document.querySelector<HTMLSelectElement>("#trash-more");
  if (getProjectTrashItems().length === 0) {
    setStatus(tr("balloon_trash_empty_first"));
    return;
  }
  if (select?.value === "empty") {
    emptyActiveProjectTrash();
    return;
  }
  const item = getSelectedTrashItem() || getProjectTrashItems()[0];
  if (!item) {
    setStatus(tr("balloon_trash_empty_first"));
    return;
  }
  putAwayTrashItem(item);
}

export function renderTrash(): void {
  const visibleTrash = getProjectTrashItems();
  if (selectedTrashItem && !visibleTrash.includes(selectedTrashItem)) selectedTrashItem = null;
  if (trashCountEl)
    drawInto(trashCountEl, "trash:count", h(StatusCell, { text: String(tr("trash_count", visibleTrash.length)) }));
  if (!trashListEl) return;
  trashListEl.replaceChildren();

  const isFull = visibleTrash.length > 0;
  document.querySelectorAll<HTMLElement>("[data-trash-status-icon]").forEach((trashIcon) => {
    trashIcon.classList.toggle("is-full", isFull);
    trashIcon.dataset.systemIcon = isFull ? "trashFull" : "trash";
    trashIcon.innerHTML = systemIconSvg(String(trashIcon.dataset.systemIcon));
  });
  syncTrashActionControls();

  if (!visibleTrash.length) {
    // Goal #2/#6: empty Trash is a resting state — still offer Project Hard
    // Disk so "put something away" has a tappable next step in-pane.
    drawInto(
      trashListEl,
      "trash:empty",
      h(ProjectDiskEmpty, {
        message: String(tr("trash_empty")),
        actionLabel: String(tr("open_project_disks")),
        action: "open-project-disks",
        className: "empty-folder-note trash-empty-state empty-next-note",
      }),
    );
    return;
  }

  visibleTrash.forEach((item, index) => {
    const button = document.createElement("button");
    button.type = "button";
    button.classList.toggle("is-selected", item === selectedTrashItem);
    const typeLabel = trashTypeLabel(item);
    const path = getTrashOriginalPath(item);
    button.title = String(item.title || "");
    const name = String(getFinderItemName(item));
    drawInto(
      button,
      "trash:row",
      h(TrashItemRowView, {
        index: index + 1,
        name,
        // The classic nameCell split a long file name into two <bdi> runs so
        // its extension cannot be reordered by bidi text.
        splitName: item.type?.[0] !== "f" && name.length >= 20,
        detail: path ? `${String(typeLabel)} · ${String(path)}` : String(typeLabel),
      }),
    );
    button.addEventListener("click", async () => {
      selectedTrashItem = item;
      renderTrash();
      updateMenuState();
    });
    button.addEventListener("dblclick", () => {
      // Putting something back from the Trash never loses anything, so the
      // double-click is the answer.
      putAwayTrashItem(item);
    });
    trashListEl.append(button);
  });
}

let trashWired = false;

export function wireTrashWindow(): void {
  if (trashWired) return;
  trashWired = true;
  document.querySelector("#trash-more-go")?.addEventListener("click", () => {
    if (typeof runTrashMoreAction === "function") runTrashMoreAction();
  });
  document.querySelector("#trash-more")?.addEventListener("change", () => {
    if (typeof syncTrashActionControls === "function") syncTrashActionControls();
  });
}

const trashWindow = {
  renderTrash,
  getSelectedTrashItem,
  finishTrashPutAway,
  putAwayTrashItem,
  putAwaySelectedTrashItem,
  syncTrashActionControls,
  runTrashMoreAction,
  wireTrashWindow,
} as const;

export function installTrashWindow(): void {
  Object.assign(window, trashWindow);
}
