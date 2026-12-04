// What the Trash window says about one put-away item. The records and the
// restore / empty operations stay in features/scrapbook.js and
// core/desktop-runtime.js; this only reads their shape.

import { tr } from "../../../core/config.ts";
export interface TrashRecord {
  title?: string;
  body?: string;
  originalType?: string;
  projectId?: string | null;
  [field: string]: unknown;
}

/** The type line: a known original type, otherwise a plain note. */
export function trashTypeLabel(item: TrashRecord): string {
  const key = `trash_type_${item.originalType || ""}`;
  return tr(tr(key) === key ? "trash_type_note" : key);
}
