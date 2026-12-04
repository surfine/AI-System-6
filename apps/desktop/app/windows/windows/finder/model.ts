// The static Finder windows' rows are built in app.js (the system folder,
// applications, startup disk, help folder and demonstration-disk data). This
// module is the seam that reaches them, so the window's renderer does not have
// to know where the desk keeps its item data.

import { getStaticFinderItems } from "../../../../app.ts";
export interface StaticFinderItem {
  name?: string;
  action?: string;
  icon?: string;
  iconId?: string;
  iconSrc?: string;
  iconBase?: string;
  kind?: string;
  sizeLabel?: string;
  updatedAt?: string;
  listCells?: unknown[];
  dropletAction?: string;
  moduleId?: string;
  [field: string]: unknown;
}

// The classic builder (app.js) is still the one place that knows the desk's
// folders; this seam keeps its name out of the window's own exports.
export function getStaticFinderItemsForWindow(winName: string): StaticFinderItem[] {
  return getStaticFinderItems(winName);
}
