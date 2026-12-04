// The Finder's static grid: the list header, the list rows and the icon tiles,
// with the shared icon (a user app's <img> or the system-icon span) and the
// droplet section label. Pure; selection, drag attributes and clicks are
// resolved by the window, which delegates the rows.
//
// The window passes strings built with String(x ?? ""), which is exactly the
// old html`` interpolation rule (null and undefined paint nothing; numbers and
// booleans paint themselves), so no value can reach the DOM as "undefined".

import type { JSX } from "preact";
import { normalizeSystemIconId, systemIconSvg } from "../../../core/system-icons.ts";

export interface FinderIconProps {
  iconSrc?: string | undefined;
  iconId?: string | undefined;
  iconClass?: string | undefined;
  iconBase?: string | undefined;
  compact: boolean;
}

export function FinderIcon({ iconSrc = "", iconId = "", iconClass = "", iconBase = "", compact }: FinderIconProps) {
  if (iconSrc) return <img class="finder-app-icon" src={iconSrc} alt="" width="22" height="22" />;
  // The window already resolved the icon from iconId || icon (find), not from
  // the legacy iconClass alias; the class is only used by other windows' grids.
  const id = normalizeSystemIconId(iconId);
  const size = compact ? "mini" : iconBase === "icon" ? "desktop" : "finder";
  const displaySize = compact ? 22 : 44;
  return (
    <span
      class={`sys-icon sys-icon-${size}`}
      data-system-icon={id}
      aria-hidden="true"
      dangerouslySetInnerHTML={{ __html: systemIconSvg(id, { size, displaySize }) }}
    />
  );
}

export interface FinderRow {
  action: string;
  name: string;
  selected: boolean;
  iconSrc?: string | undefined;
  iconId?: string | undefined;
  iconClass?: string | undefined;
  iconBase?: string | undefined;
  compact: boolean;
  moduleId?: string | undefined;
  dropletAction?: string | undefined;
  cells?: string[] | undefined;
}

export interface FinderGridProps {
  windowName: string;
  heads?: string[] | undefined;
  rows: FinderRow[];
  droplets?: FinderRow[] | undefined;
  sectionLabel?: string | undefined;
  list: boolean;
}

function FinderRowButton({ windowName, row }: { windowName: string; row: FinderRow }) {
  // The classic markup carried these as strings; Preact's ButtonHTMLAttributes
  // do not model arbitrary data-* or a string draggable, so the row passes them
  // through one typed bag.
  const extra: JSX.IntrinsicElements["button"] & Record<`data-${string}`, string> = {
    "data-static-finder-window": windowName,
    "data-static-finder-action": row.action,
  };
  if (row.moduleId) {
    extra.draggable = true;
    extra["data-drag-type"] = "control-strip-module";
    extra["data-module-id"] = row.moduleId;
  }
  if (row.dropletAction) {
    extra["data-drop-target"] = "droplet";
    extra["data-droplet-action"] = row.dropletAction;
    extra["data-balloon-help"] = "balloon_droplet";
  }
  if (row.cells) {
    return (
      <button class={`finder-list-row${row.selected ? " is-selected" : ""}`} {...extra}>
        <span class="finder-list-name-cell">
          <FinderIcon
            iconSrc={row.iconSrc}
            iconId={row.iconId}
            iconClass={row.iconClass}
            iconBase={row.iconBase}
            compact={row.compact}
          />
          <span class="finder-item-label">{row.name}</span>
        </span>
        {row.cells.map((cell) => (
          <span>{cell}</span>
        ))}
      </button>
    );
  }
  return (
    <button class={`finder-item${row.selected ? " is-selected" : ""}`} {...extra}>
      <FinderIcon
        iconSrc={row.iconSrc}
        iconId={row.iconId}
        iconClass={row.iconClass}
        iconBase={row.iconBase}
        compact={row.compact}
      />
      <span class="finder-item-label">{row.name}</span>
    </button>
  );
}

export function FinderGridView({
  windowName,
  heads = [],
  rows,
  droplets = [],
  sectionLabel = "",
  list,
}: FinderGridProps) {
  const renderRow = (row: FinderRow) => <FinderRowButton windowName={windowName} row={row} />;
  if (list) {
    return (
      <>
        <div class="finder-list-header">
          {heads.map((head) => (
            <span>{head}</span>
          ))}
        </div>
        {rows.map(renderRow)}
        {sectionLabel ? <div class="finder-list-group">{sectionLabel}</div> : null}
        {droplets.map(renderRow)}
      </>
    );
  }
  return (
    <>
      {rows.map(renderRow)}
      {sectionLabel ? <div class="finder-section-label">{sectionLabel}</div> : null}
      {droplets.map(renderRow)}
    </>
  );
}
