// The static Finder windows, whole: Finder / System Folder, Startup Disk,
// Help Folder, Applications and the demonstration Project Disks all draw
// through one renderer in app.js. That renderer, its row/icon vocabulary,
// selection and folder navigation move here; the item data, the file-system
// records and the desk-wide view-mode commands stay in the desk (stack plan P3;
// method internal/plans/P3-TS-WINDOW-TEMPLATE.md).
//
// These are boot windows whose classic code lived in app.js, so this file is
// built into its own eager bundle (src/finder.ts -> app/windows/finder.js),
// listed in appModulePaths right after the one Preact runtime. The rows carry
// `data-static-finder-action`; the desk's action dispatcher still opens them.
//
// What it does not own, and why it stays classic:
//   - the item data: systemFolderPathDefinitions and the System Folder,
//     Applications, Startup Disk, Help Folder and demo-disk builders, the
//     Admissions and prompt-file sources, and the workspace filter;
//   - the file-system records and their write paths (Project Hard Disk,
//     File Floppy, Documents and the other Finder-family windows);
//   - the desk-wide view commands (applyDesktopViewMode, toggleViewMode,
//     setActiveViewMode) and the desktop icon grid;
//   - the marquee and the drag/drop engines.

import { h } from "preact";
import { applicationsFolderCurrentLabel, applyDesktopViewMode, getApplicationsFolderPathDefinition, getApplicationsItems, getStartupDiskItems, getSystemFolderPathDefinition, isStartupApplicationItem, setStartupSelectedApplication, startupSelectedApplicationAction, startupSelectedApplicationName, systemFolderCurrentLabel, windowViewModes, applicationsFinderPath, assignApplicationsFinderPath, assignSelectedStaticFinderAction, assignSelectedStaticFinderWindowName, assignSystemFinderPath, selectedStaticFinderAction, selectedStaticFinderWindowName, startupSelectedItemsLabelEl, } from "../../../../app.ts";
import { tr } from "../../../core/config.ts";
import { renderFinderNavigationBar, updateMenuState } from "../../../core/window-manager.ts";
import {
  isFinderListMode,
  normalizeFinderViewMode,
  setFinderViewClasses,
  sortFinderItemsForView,
  updateFinderViewButtons,
} from "../../../features/project-disk.ts";
import { drawInto } from "../../slot.ts";
import { getStaticFinderItemsForWindow } from "./model.ts";
import { FinderGridView, type FinderRow } from "./view.tsx";

// The grid is reused across renders; a serial makes every draw a fresh one,
// like the wholesale innerHTML replacement it replaces.
let finderDrawSerial = 0;

function normalizeViewMode(mode: unknown): string {
  return normalizeFinderViewMode(mode);
}

function splitApplicationsSections(
  items: Array<Record<string, unknown>> = [],
): { apps: Array<Record<string, unknown>>; droplets: Array<Record<string, unknown>> } | null {
  const apps: Array<Record<string, unknown>> = [];
  const droplets: Array<Record<string, unknown>> = [];
  for (const item of items) (item.dropletAction ? droplets : apps).push(item);
  return droplets.length ? { apps, droplets } : null;
}

export function getSelectedStaticFinderItem(winName = selectedStaticFinderWindowName): Record<string, unknown> | null {
  if (!winName || winName !== selectedStaticFinderWindowName || !selectedStaticFinderAction) return null;
  return getStaticFinderItemsForWindow(winName).find((item) => item.action === selectedStaticFinderAction) || null;
}

export function selectStaticFinderItem(winName: string, action: string): void {
  const item = getStaticFinderItemsForWindow(winName).find((entry) => entry.action === action);
  if (!item) return;
  const alreadySelected = selectedStaticFinderWindowName === winName && selectedStaticFinderAction === action;
  assignSelectedStaticFinderWindowName(winName);
  assignSelectedStaticFinderAction(action);
  if (isStartupApplicationItem(item)) {
    setStartupSelectedApplication(item);
    window.AISystem6DeskState.saveDeskState();
  }
  if (!alreadySelected) renderStaticFinderWindow(winName);
  updateMenuState();
}

export function syncStartupSelectedItemsLabel(): void {
  if (!startupSelectedItemsLabelEl) return;
  const item = getStartupSelectedApplicationItem();
  startupSelectedItemsLabelEl.textContent = String(
    item?.name || startupSelectedApplicationName || tr("startup_selected_items"),
  );
}

export function getStartupSelectedApplicationItem(): Record<string, unknown> | null {
  return (
    [...getApplicationsItems(), ...getStartupDiskItems()].find(
      (item) => item.type === "application" && item.action === startupSelectedApplicationAction,
    ) || null
  );
}

export function guardFinderRows(grid: Element | null): void {
  if (!grid) return;
  grid.querySelectorAll<HTMLElement>(".finder-item, .finder-list-row").forEach((row) => {
    const icons = row.querySelectorAll(".sys-icon").length;
    const name = (row.querySelector(".finder-item-label")?.textContent || "").trim();
    if (icons === 1 && name) return;
    console.warn(
      `AI System 6: Finder row "${row.dataset.staticFinderAction || "(no action)"}" ` +
        `rendered with ${icons} icon(s) and ${name ? "a name" : "no name"}.`,
    );
  });
}

export function syncWritingDemoFinderToggles(): void {
  if (typeof window.AISystem6WritingDemo?.syncToggleState === "function") {
    window.AISystem6WritingDemo.syncToggleState();
  }
}

export function renderStaticFinderWindow(winName: string): void {
  const win = window.AISystem6WindowManager.getWindow(winName);
  if (!win) return;

  const grid = win.querySelector<HTMLElement>(".window-pane");
  const mode = normalizeViewMode(windowViewModes[winName]);
  windowViewModes[winName] = mode;
  const items = sortFinderItemsForView(getStaticFinderItemsForWindow(winName), mode);
  const selected = getSelectedStaticFinderItem(winName);
  const count = win.querySelector<HTMLElement>(".details-bar > span:first-child");
  if (count) count.textContent = tr("items_count", items.length);
  if (winName === "finder") {
    // Browsing into a folder renames the window it reuses, the way a System 6
    // Finder window does; the root name comes back from the translation table.
    const title = win.querySelector<HTMLElement>(":scope > .title-bar h2");
    if (title) title.textContent = systemFolderCurrentLabel();
  }
  if (winName === "applications") {
    const title = win.querySelector<HTMLElement>(":scope > .title-bar h2");
    if (title) title.textContent = applicationsFolderCurrentLabel();
  }

  // Get More is inside this window and lazy: the first visit loads the module
  // and its sheet, then that module owns the grid (lists, approval sheet,
  // Choose button). Everything else below is the Finder's own rendering.
  if (winName === "applications" && applicationsFinderPath === "getMore") {
    const getMoreGrid = win.querySelector<HTMLElement>(".window-pane");
    if (count) count.textContent = "";
    if (getMoreGrid && window.AISystem6GetMore?.render) {
      window.AISystem6GetMore.render(win, getMoreGrid);
    } else if (getMoreGrid) {
      const loading = document.createElement("p");
      loading.className = "get-more-loading";
      loading.textContent = String(tr("get_more_loading"));
      getMoreGrid.replaceChildren(loading);
      window.AISystem6LazyLoader.ensureGetMoreModule()
        .then(() => {
          if (applicationsFinderPath === "getMore") renderStaticFinderWindow("applications");
        })
        .catch((error: unknown) => {
          if (getMoreGrid) {
            const alert = document.createElement("p");
            alert.className = "get-more-alert";
            alert.setAttribute("role", "alert");
            alert.textContent = String(tr("get_more_error", (error as Error)?.message || String(error)));
            getMoreGrid.replaceChildren(alert);
          }
        });
    }
    return;
  }

  updateFinderViewButtons(win, mode);

  if (grid) setFinderViewClasses(grid, mode);
  const sectioned = winName === "applications" ? splitApplicationsSections(items) : null;
  const apps = sectioned ? sectioned.apps : items;
  const droplets = sectioned ? sectioned.droplets : [];
  const compact = isFinderListMode(mode) || normalizeFinderViewMode(mode) === "small-icon";
  const toRow = (item: Record<string, unknown>): FinderRow => ({
    action: String(item.action || ""),
    name: String(item.name || ""),
    selected: selected?.action === item.action,
    iconSrc: item.iconSrc ? String(item.iconSrc) : undefined,
    iconId: item.iconId ? String(item.iconId) : item.icon ? String(item.icon) : undefined,
    iconClass: item.iconClass ? String(item.iconClass) : undefined,
    iconBase: item.iconBase ? String(item.iconBase) : undefined,
    compact,
    moduleId: item.moduleId ? String(item.moduleId) : undefined,
    dropletAction: item.dropletAction ? String(item.dropletAction) : undefined,
    cells: isFinderListMode(mode)
      ? (Array.isArray(item.listCells)
          ? item.listCells
          : [
              item.kind,
              item.sizeLabel || "--",
              item.updatedAt ? new Date(String(item.updatedAt)).toLocaleDateString() : "--",
            ]
        ).map((cell: unknown) => String(cell))
      : undefined,
  });
  const rows = apps.map(toRow);
  const dropletRows = droplets.map(toRow);
  const heads = isFinderListMode(mode)
    ? [
        String(tr("file_name")),
        ...(
          (window.AISystem6FinderListHeads?.[winName]?.() || [tr("kind"), tr("size"), tr("modified")]) as unknown[]
        ).map(String),
      ]
    : undefined;
  if (grid) {
    finderDrawSerial += 1;
    drawInto(
      grid,
      `finder:${winName}:${finderDrawSerial}`,
      h(FinderGridView, {
        windowName: winName,
        heads,
        rows,
        droplets: dropletRows,
        sectionLabel: droplets.length ? String(tr("droplets_section")) : "",
        list: isFinderListMode(mode),
      }),
    );
  }
  syncWritingDemoFinderToggles();
  guardFinderRows(grid);
}

export function navigateSystemFolderPath(path = ""): void {
  assignSystemFinderPath(getSystemFolderPathDefinition(path) ? path : "");
  assignSelectedStaticFinderAction("");
  renderStaticFinderWindow("finder");
  if (typeof renderFinderNavigationBar === "function") renderFinderNavigationBar("finder");
}

export function navigateApplicationsFolderPath(path = ""): void {
  assignApplicationsFinderPath(getApplicationsFolderPathDefinition(path) ? path : "");
  assignSelectedStaticFinderAction("");
  renderStaticFinderWindow("applications");
  if (typeof renderFinderNavigationBar === "function") renderFinderNavigationBar("applications");
}

export function renderFinder(): void {
  applyDesktopViewMode(normalizeFinderViewMode(windowViewModes.finder));
  renderStaticFinderWindow("finder");
}

const finderWindow = {
  renderFinder,
  renderStaticFinderWindow,
  getSelectedStaticFinderItem,
  selectStaticFinderItem,
  syncStartupSelectedItemsLabel,
  getStartupSelectedApplicationItem,
  guardFinderRows,
  syncWritingDemoFinderToggles,
  navigateSystemFolderPath,
  navigateApplicationsFolderPath,
} as const;

export function installFinderWindow(): void {
  Object.assign(window, finderWindow);
}
