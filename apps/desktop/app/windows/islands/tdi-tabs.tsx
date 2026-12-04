// The TDI rail's rows: the shared tab strip TeachText, Reader, DocMap and Time
// Machine show beside their documents (renderTdiTabStrip, features/project-disk.js).
// The window keeps the rail element, its counts and classes, the compact
// document stack, the tab model and every decision about a tab; this draws
// the rows from data and hands every gesture back through `host`. The markup
// and the drag/drop classes are the ones the classic builder made, so the
// rail's styles and every appearance read it unchanged.

import type { HTMLAttributes } from "preact";

export type TdiRow =
  | { kind: "heading"; key: string; label: string }
  | {
      kind: "tab";
      id: string;
      active: boolean;
      dirty: boolean;
      /** The button's inner markup (icon + copy), built and escaped by the window. */
      html: string;
      closable: boolean;
      closeLabel: string;
    };

export interface TdiHost {
  open(id: string): void;
  close(id: string): void;
  /** Present when the window lets tabs be reordered. */
  move?: (fromId: string, toId: string) => void;
  dragOut(id: string, rail: Element): void;
  dragOutEnd(event: DragEvent): void;
  reorderKey(event: KeyboardEvent, id: string): void;
  /** The desk's gray-affordance marker for a close box that cannot close. */
  markClose(button: HTMLButtonElement, unavailable: boolean): void;
}

export interface TdiTabsProps {
  rows: readonly TdiRow[];
  host: TdiHost;
}

function railOf(element: Element): HTMLElement | null {
  return element.parentElement;
}

export function TdiTabs({ rows, host }: TdiTabsProps) {
  const movable = typeof host.move === "function";
  return (
    <>
      {rows.map((row) => {
        if (row.kind === "heading") {
          return (
            <div key={`heading:${row.key}`} class="tdi-tabs-heading" role="presentation">
              {row.label}
            </div>
          );
        }
        const id = row.id;
        const dragProps: HTMLAttributes<HTMLDivElement> & { "data-document-tab-id"?: string } = movable
          ? {
              draggable: true,
              "data-document-tab-id": id,
              onDragStart: (event) => {
                const wrap = event.currentTarget;
                const rail = railOf(wrap);
                if (!event.dataTransfer || !rail) return;
                event.dataTransfer.effectAllowed = "move";
                event.dataTransfer.setData("text/plain", id);
                (rail as HTMLElement).dataset.draggingTabId = id;
                wrap.classList.add("is-dragging");
                host.dragOut(id, rail);
              },
              onDragEnd: (event) => {
                const wrap = event.currentTarget;
                const rail = railOf(wrap);
                if (rail) delete (rail as HTMLElement).dataset.draggingTabId;
                wrap.classList.remove("is-dragging");
                for (const item of rail?.querySelectorAll(".is-drop-target") ?? [])
                  item.classList.remove("is-drop-target");
                host.dragOutEnd(event);
              },
              onDragOver: (event) => {
                const rail = railOf(event.currentTarget) as HTMLElement | null;
                const draggingId = rail?.dataset.draggingTabId;
                if (!draggingId || draggingId === id) return;
                event.preventDefault();
                if (event.dataTransfer) event.dataTransfer.dropEffect = "move";
                event.currentTarget.classList.add("is-drop-target");
              },
              onDragLeave: (event) => {
                event.currentTarget.classList.remove("is-drop-target");
              },
              onDrop: (event) => {
                event.preventDefault();
                event.currentTarget.classList.remove("is-drop-target");
                const rail = railOf(event.currentTarget) as HTMLElement | null;
                const draggingId = event.dataTransfer?.getData("text/plain") || rail?.dataset.draggingTabId;
                if (!draggingId || draggingId === id) return;
                host.move?.(draggingId, id);
              },
            }
          : {};
        return (
          <div key={`tab:${id}`} class={row.active ? "tdi-tab-wrap is-active" : "tdi-tab-wrap"} {...dragProps}>
            <button
              type="button"
              class={["tdi-tab", row.active ? "is-active" : "", row.dirty ? "is-dirty" : ""].filter(Boolean).join(" ")}
              data-document-tab-id={id}
              aria-keyshortcuts={movable ? "Alt+ArrowLeft Alt+ArrowRight" : undefined}
              onClick={() => host.open(id)}
              onKeyDown={movable ? (event) => host.reorderKey(event, id) : undefined}
              // The window builds and escapes this markup (icon + label), as it did before the island.
              dangerouslySetInnerHTML={{ __html: row.html }}
            />
            <button
              type="button"
              class="tdi-tab-close"
              aria-label={row.closeLabel}
              title={row.closeLabel}
              ref={(button) => {
                if (button) host.markClose(button, !row.closable);
              }}
              onClick={(event) => {
                event.stopPropagation();
                if (!row.closable) return;
                host.close(id);
              }}
            >
              ×
            </button>
          </div>
        );
      })}
    </>
  );
}
