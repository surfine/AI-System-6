// What the Project CD window says about one burned item: the time and size
// line the row ends with. The records, the burn and the Download / Print /
// Share / Word operations stay in features/export-import.js.

import { tr } from "../../../core/config.ts";

/** The row's meta line, as the translation writes it (it carries markup of its own). */
export function projectCdItemMetaHtml(item: ProjectCdItem): string {
  const updatedAt = new Date(
    item.updatedAt || (item.burnedAt === undefined ? Number.NaN : item.burnedAt),
  ).toLocaleTimeString([], {
    hour: "2-digit",
    minute: "2-digit",
  });
  const bytes = new Blob([item.body || ""]).size;
  return tr("export_item_meta", updatedAt, bytes);
}
