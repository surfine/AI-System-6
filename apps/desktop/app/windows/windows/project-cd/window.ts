// The Project CD window, whole: its count, the burned items (a Finder grid of
// draggable rows with the select / range / open grammar), the empty card, and
// the buttons that follow the selection (Copy, Download, Share, Print, Clear,
// and Open in ClioStage for a slides file). Stack plan P3; method in
// internal/plans/P3-TS-WINDOW-TEMPLATE.md; M4 of
// internal/plans/DESK-TS-PREACT-MIGRATION-2026-12-02.md.
//
// Project CD is a boot window: its classic code rode features/export-import.js,
// so this entry (app/windows/project-cd.ts) is listed in the boot manifest
// right after the Import Utility window's, before documents-chat.js.
//
// What it does not own, and why it stays classic:
//   - the records and what leaves the disk: addProjectCdItem, the burn, the
//     Download / Copy / Share / Print / Word operations, openProjectCdItemInReader,
//     getSelectedProjectCdItem, moveProjectCdItemsToTrash, clearProjectCd and
//     the Spine's burn button (syncProjectCdBurnActionVisibility): TeachText,
//     the Trash, drag and drop and the menus call them too
//     (features/export-import.js);
//   - the Finder row grammar (shared/finder-rows.js): the rows share its tap
//     rule, but a Project CD item's dataset is its own, so the shared stamp
//     is not used.

import { Fragment, h } from "preact";
import {
  activeProjectId,
  assignSelectedProjectCdItemId,
  clearProjectCdButton,
  desktopProjectCdEl,
  downloadProjectCdButton,
  printProjectCdPdfButton,
  projectCdCountEl,
  projectCdGridEl,
  selectedProjectCdItemId,
  selectedProjectCdItemIds,
} from "../../../../app.ts";
import { markGrayAffordance } from "../../../core/balloon-help.ts";
import { tr } from "../../../core/config.ts";
import { updateMenuState } from "../../../core/window-manager.ts";
import {
  openProjectCdItemInReader,
  openSelectedProjectCdInClioStage,
  selectedProjectCdItemIsSlidesMarkdown,
  syncProjectCdBurnActionVisibility,
} from "../../../features/export-import.ts";
import { getProjectCdItems } from "../../../features/project-disk.ts";
import { finderTapSelect } from "../../../shared/finder-rows.ts";
import { FinderEmptyObject } from "../../islands/finder-empty-object.tsx";
import { StatusCell } from "../../islands/status-cell.tsx";
import { drawInto } from "../../slot.ts";
import { projectCdItemMetaHtml } from "./model.ts";
import { ProjectCdItemView } from "./view.tsx";

export function renderProjectCd() {
  if (!projectCdGridEl) return;
  const visibleItems: ProjectCdItem[] = getProjectCdItems();
  const hasVisibleItems = visibleItems.length > 0;
  if (desktopProjectCdEl) desktopProjectCdEl.hidden = !hasVisibleItems;
  syncProjectCdBurnActionVisibility(visibleItems);
  desktopProjectCdEl?.setAttribute("aria-hidden", String(!hasVisibleItems));
  desktopProjectCdEl?.setAttribute("title", tr("project_cd_items_count", visibleItems.length));
  const visibleIds = new Set<unknown>(visibleItems.map((item) => item.id));
  Array.from(selectedProjectCdItemIds).forEach((id) => {
    if (!visibleIds.has(id)) selectedProjectCdItemIds.delete(id);
  });
  if (!visibleItems.some((item) => item.id === selectedProjectCdItemId)) {
    assignSelectedProjectCdItemId(visibleItems[0]?.id || null);
  }
  if (selectedProjectCdItemId && !selectedProjectCdItemIds.size) selectedProjectCdItemIds.add(selectedProjectCdItemId);
  syncProjectCdSelectionControls(visibleItems);
  if (projectCdCountEl) {
    drawInto(
      projectCdCountEl,
      "project-cd:count",
      h(StatusCell, { text: String(tr("project_cd_items_count", visibleItems.length)) }),
    );
  }

  if (!visibleItems.length) {
    // Goal #2/#6: blank Project CD is a next-step object (like Project Hard
    // Disk empty → Add…), not a dead note. TeachText is where a burn starts.
    drawInto(
      projectCdGridEl,
      "project-cd:empty",
      h(FinderEmptyObject, {
        title: String(tr("export_empty_title")),
        body: String(tr("export_empty_body")),
        iconClass: "mini-icon export-empty-icon",
        className: "finder-empty-object project-empty-object export-empty-note",
        onAction: () => window.AISystem6Actions.handleAction("open-teachtext"),
      }),
    );
    return;
  }

  drawInto(
    projectCdGridEl,
    "project-cd:grid",
    h(
      Fragment,
      null,
      visibleItems.map((item) =>
        h(ProjectCdItemView, {
          key: item.id,
          id: item.id,
          projectId: item.projectId || activeProjectId || "",
          selected: selectedProjectCdItemIds.has(item.id),
          title: item.title as string,
          hint: tr("project_cd_open_hint"),
          metaHtml: projectCdItemMetaHtml(item),
          onClick: (event) =>
            finderTapSelect(event, event.currentTarget, {
              alreadySelected: selectedProjectCdItemId === item.id && selectedProjectCdItemIds.has(item.id),
              onOpen: () => openProjectCdItemInReader(item),
              onSelect: (selectEvent) => selectProjectCdItem(selectEvent, item, visibleItems),
            }),
          onDblClick: () => openProjectCdItemInReader(item),
        }),
      ),
    ),
  );
}

/** A plain click selects the row; shift takes the range from the anchor, command / control toggles it. */
function selectProjectCdItem(event: MouseEvent, item: ProjectCdItem, visibleItems: ProjectCdItem[]): void {
  if (event.shiftKey && selectedProjectCdItemId) {
    const anchorIndex = visibleItems.findIndex((entry) => entry.id === selectedProjectCdItemId);
    const itemIndex = visibleItems.findIndex((entry) => entry.id === item.id);
    selectedProjectCdItemIds.clear();
    if (anchorIndex >= 0 && itemIndex >= 0) {
      const start = Math.min(anchorIndex, itemIndex);
      const end = Math.max(anchorIndex, itemIndex);
      visibleItems.slice(start, end + 1).forEach((entry) => {
        selectedProjectCdItemIds.add(entry.id);
      });
    } else {
      selectedProjectCdItemIds.add(item.id);
    }
  } else if (event.metaKey || event.ctrlKey) {
    if (selectedProjectCdItemIds.has(item.id) && selectedProjectCdItemIds.size > 1) {
      selectedProjectCdItemIds.delete(item.id);
    } else {
      selectedProjectCdItemIds.add(item.id);
    }
  } else {
    selectedProjectCdItemIds.clear();
    selectedProjectCdItemIds.add(item.id);
  }
  const firstSelected = selectedProjectCdItemIds.values().next().value;
  assignSelectedProjectCdItemId(
    selectedProjectCdItemIds.has(item.id)
      ? item.id
      : typeof firstSelected === "string" && firstSelected
        ? firstSelected
        : null,
  );
  syncProjectCdSelectionControls(visibleItems);
}

function syncProjectCdSelectionControls(visibleItems: readonly DeskRecord[] = getProjectCdItems()): void {
  const hasSelectedItem = !!selectedProjectCdItemId;
  [
    downloadProjectCdButton,
    printProjectCdPdfButton,
    document.querySelector<HTMLButtonElement>("[data-action='copy-project-cd-markdown']"),
    document.querySelector<HTMLButtonElement>("[data-action='share-project-cd-markdown']"),
  ].forEach((button) => {
    if (!button) return;
    const blocked = !hasSelectedItem;
    if (typeof markGrayAffordance === "function") {
      markGrayAffordance(button, blocked, "balloon_project_cd_select_first");
    } else {
      button.disabled = blocked;
      if (blocked) button.dataset.balloonHelpDisabled = "balloon_project_cd_select_first";
      else delete button.dataset.balloonHelpDisabled;
    }
    button.classList.toggle("is-disabled", blocked);
  });
  if (clearProjectCdButton) {
    const blocked = visibleItems.length === 0;
    if (typeof markGrayAffordance === "function") {
      markGrayAffordance(clearProjectCdButton, blocked, "balloon_project_cd_nothing_to_clear");
    } else {
      clearProjectCdButton.disabled = blocked;
      if (blocked) clearProjectCdButton.dataset.balloonHelpDisabled = "balloon_project_cd_nothing_to_clear";
      else delete clearProjectCdButton.dataset.balloonHelpDisabled;
    }
    clearProjectCdButton.classList.toggle("is-disabled", blocked);
  }
  projectCdGridEl?.querySelectorAll<HTMLElement>("[data-project-cd-item-id]").forEach((button) => {
    button.classList.toggle("is-selected", selectedProjectCdItemIds.has(button.dataset.projectCdItemId));
  });
  syncProjectCdSlidesHtmlButton();
  updateMenuState();
}

function syncProjectCdSlidesHtmlButton() {
  const row = document.querySelector(".project-cd-pane > .button-row");
  if (!row) return;
  let openButton = document.querySelector<HTMLButtonElement>("#open-project-cd-clio-stage");
  if (!openButton) {
    openButton = document.createElement("button");
    openButton.className = "btn";
    openButton.type = "button";
    openButton.id = "open-project-cd-clio-stage";
    openButton.textContent = tr("open_in_clio_stage");
    openButton.addEventListener("click", openSelectedProjectCdInClioStage);
    row.insertBefore(openButton, clearProjectCdButton || null);
  }
  const enabled = selectedProjectCdItemIsSlidesMarkdown();
  openButton.hidden = !enabled;
  openButton.disabled = !enabled;
}

const projectCdWindow = {
  renderProjectCd,
} as const;

export function installProjectCdWindow(): void {
  Object.assign(window, projectCdWindow);
}
