// The island mounts: Preact components the classic desk draws inside its own
// windows through paintDeskIsland (app/core/config.js): a status cell, an
// empty folder's note, the TDI tabs and stack, Disk Peek's two views. They are
// in the boot bundle (R1, 2026-12-02): the desk paints the Project Hard Disk's
// label through one before it appears, and these used to come only with the
// whole islands bundle, which a slow phone then downloaded on its boot path.
// They are installed on window.AISystem6DeskIslandMounts, once, in this
// bundle only, so every slot has one owner.

import { type ComponentChild, h } from "preact";
import { FinderEmptyObject, type FinderEmptyObjectProps } from "./islands/finder-empty-object.tsx";
import { ProjectDiskEmpty, type ProjectDiskEmptyProps } from "./islands/project-disk-empty.tsx";
import { StatusCell, type StatusCellProps } from "./islands/status-cell.tsx";
import { TdiDocumentStack, type TdiDocumentStackProps } from "./islands/tdi-document-stack.tsx";
import { TdiTabs, type TdiTabsProps } from "./islands/tdi-tabs.tsx";
import { drawInto, releaseSlot } from "./slot.ts";
import {
  type DiskPeekDocRow,
  DiskPeekDocsView,
  type DiskPeekFactRow,
  DiskPeekFactsView,
} from "./windows/disk-peek/view.tsx";

interface IslandProps {
  diskPeekDocs: { docs: readonly DiskPeekDocRow[]; selected: string };
  diskPeekFacts: { rows: ReadonlyArray<DiskPeekFactRow> };
  statusCell: StatusCellProps;
  tdiTabs: TdiTabsProps;
  tdiDocumentStack: TdiDocumentStackProps;
  projectDiskEmpty: ProjectDiskEmptyProps;
  finderEmptyObject: FinderEmptyObjectProps;
}

export type IslandName = keyof IslandProps;

const ISLANDS: { [Name in IslandName]: (props: IslandProps[Name]) => ComponentChild } = {
  diskPeekDocs: (props) => h(DiskPeekDocsView, props),
  diskPeekFacts: (props) => h(DiskPeekFactsView, props),
  statusCell: (props) => h(StatusCell, props),
  tdiTabs: (props) => h(TdiTabs, props),
  tdiDocumentStack: (props) => h(TdiDocumentStack, props),
  projectDiskEmpty: (props) => h(ProjectDiskEmpty, props),
  finderEmptyObject: (props) => h(FinderEmptyObject, props),
};

export interface IslandHandle<Name extends IslandName> {
  update(props: IslandProps[Name]): void;
  destroy(): void;
}

function draw<Name extends IslandName>(name: Name, container: Element, props: IslandProps[Name]): void {
  const view = ISLANDS[name];
  if (!view) throw new Error(`Unknown desk island: ${String(name)}`);
  drawInto(container, `island:${name}`, view(props));
}

export function mount<Name extends IslandName>(
  name: Name,
  container: Element,
  props: IslandProps[Name],
): IslandHandle<Name> {
  draw(name, container, props);
  return {
    update(next) {
      draw(name, container, next);
    },
    destroy() {
      release(container);
    },
  };
}

/** Render or update in one call: the classic renderers call this every time they repaint. */
export function paint<Name extends IslandName>(name: Name, container: Element, props: IslandProps[Name]): void {
  draw(name, container, props);
}

export function release(container: Element): void {
  releaseSlot(container);
}

declare global {
  interface Window {}
}

export function installIslandMounts(): void {
  window.AISystem6DeskIslandMounts = Object.freeze({
    mount,
    paint,
    release,
    names: Object.freeze(Object.keys(ISLANDS) as IslandName[]),
  });
}
