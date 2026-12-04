// Compact document stack: the constrained-window projection of the shared TDI
// tab model (renderTdiDocumentStack in features/project-disk.js). Wide windows
// keep the vertical rail (tdiTabs); narrow windows show this identity /
// disclosure in existing status chrome. The window keeps the host slot, the
// tab model and every gesture; this draws the same <details>/<summary> markup
// the classic builder made so the stack's styles and appearances stay put.
// Native <details> disclosure is kept on purpose (product chrome + CSS), not
// replaced with a Popover API menu.

import { useEffect, useRef } from "preact/hooks";

export interface TdiStackItem {
  id: string;
  label: string;
  compactLabel: string;
  sublabel: string;
  dirty: boolean;
  closable: boolean;
  active: boolean;
}

export interface TdiDocumentStackHost {
  open(id: string): void;
  close(id: string): void;
  move?: (fromId: string, toId: string) => void;
  reorderKey(event: KeyboardEvent, id: string): void;
  markClose(button: HTMLButtonElement, unavailable: boolean): void;
}

export interface TdiDocumentStackProps {
  items: readonly TdiStackItem[];
  documentsLabel: string;
  closeLabel: string;
  host: TdiDocumentStackHost;
}

function focusChoice(choices: HTMLElement[], index: number): void {
  const target = choices[index];
  if (target) requestAnimationFrame(() => target.focus());
}

export function TdiDocumentStack({ items, documentsLabel, closeLabel, host }: TdiDocumentStackProps) {
  const movable = typeof host.move === "function";
  const detailsRef = useRef<HTMLDetailsElement>(null);
  const popoverRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const details = detailsRef.current;
    if (!details) return;
    const onToggle = () => {
      const summary = details.querySelector("summary");
      summary?.setAttribute("aria-expanded", String(details.open));
      if (!details.open) return;
      for (const other of document.querySelectorAll(".tdi-document-stack[open]")) {
        if (other !== details) other.removeAttribute("open");
      }
    };
    details.addEventListener("toggle", onToggle);
    return () => details.removeEventListener("toggle", onToggle);
  }, [items.length]);

  if (!items.length) return null;

  const active = items.find((item) => item.active) || items[0];
  if (!active) return null;
  const activeCopy = `${active.dirty ? "• " : ""}${active.compactLabel}`;

  // One document: identity only — no menu, count, or disclosure.
  if (items.length === 1) {
    return (
      <div class="tdi-document-stack">
        {/* Shipped classic markup: aria-label + aria-current on the identity span. */}
        {/* biome-ignore lint/a11y/useAriaPropsSupportedByRole: preserve classic assistive labels */}
        <span
          class="tdi-stack-summary tdi-stack-single"
          title={active.label}
          aria-label={active.label}
          aria-current="page"
        >
          <span class="tdi-stack-active-copy">{activeCopy}</span>
        </span>
      </div>
    );
  }

  const onSummaryKeyDown = (event: KeyboardEvent) => {
    if (!["ArrowDown", "ArrowUp", "Home", "End"].includes(event.key)) return;
    event.preventDefault();
    const details = detailsRef.current;
    const popover = popoverRef.current;
    if (!details || !popover) return;
    details.open = true;
    const choices = [...popover.querySelectorAll<HTMLElement>(".tdi-stack-open")];
    focusChoice(choices, ["ArrowUp", "End"].includes(event.key) ? choices.length - 1 : 0);
  };

  return (
    <details ref={detailsRef} class="tdi-document-stack">
      {/* <summary> is the native disclosure control; aria-expanded mirrors open state as classic did. */}
      {/* biome-ignore lint/a11y/useAriaPropsSupportedByRole: classic summary attributes */}
      {/* biome-ignore lint/a11y/noStaticElementInteractions: summary is the disclosure control */}
      <summary
        class="btn tdi-stack-summary"
        aria-haspopup="menu"
        aria-expanded="false"
        title={`${active.label} · ${items.length} ${documentsLabel}`}
        aria-label={`${documentsLabel}: ${active.label}`}
        onKeyDown={onSummaryKeyDown}
      >
        <span class="tdi-stack-active-copy">{activeCopy}</span>
        <span class="tdi-stack-count">{String(items.length)}</span>
        <span class="tdi-stack-disclosure" aria-hidden="true" />
      </summary>
      <div ref={popoverRef} class="tdi-stack-popover" role="menu" aria-label={documentsLabel}>
        {items.map((item) => {
          const dragProps = movable
            ? {
                draggable: true as const,
                onDragStart: (event: DragEvent) => {
                  const row = event.currentTarget as HTMLElement;
                  const popover = popoverRef.current;
                  if (!event.dataTransfer || !popover) return;
                  event.dataTransfer.effectAllowed = "move";
                  event.dataTransfer.setData("text/plain", item.id);
                  popover.dataset.draggingTabId = item.id;
                  row.classList.add("is-dragging");
                },
                onDragEnd: (event: DragEvent) => {
                  const row = event.currentTarget as HTMLElement;
                  const popover = popoverRef.current;
                  if (popover) delete popover.dataset.draggingTabId;
                  row.classList.remove("is-dragging");
                  for (const entry of popover?.querySelectorAll(".is-drop-target") ?? []) {
                    entry.classList.remove("is-drop-target");
                  }
                },
                onDragOver: (event: DragEvent) => {
                  const popover = popoverRef.current;
                  const draggingId = popover?.dataset.draggingTabId;
                  if (!draggingId || draggingId === item.id) return;
                  event.preventDefault();
                  if (event.dataTransfer) event.dataTransfer.dropEffect = "move";
                  (event.currentTarget as HTMLElement).classList.add("is-drop-target");
                },
                onDragLeave: (event: DragEvent) => {
                  (event.currentTarget as HTMLElement).classList.remove("is-drop-target");
                },
                onDrop: (event: DragEvent) => {
                  event.preventDefault();
                  (event.currentTarget as HTMLElement).classList.remove("is-drop-target");
                  const popover = popoverRef.current;
                  const draggingId = event.dataTransfer?.getData("text/plain") || popover?.dataset.draggingTabId;
                  if (draggingId && draggingId !== item.id) host.move?.(draggingId, item.id);
                },
              }
            : {};
          return (
            <div
              key={item.id}
              class={["tdi-stack-item", item.active ? "is-active" : "", item.dirty ? "is-dirty" : ""]
                .filter(Boolean)
                .join(" ")}
              data-document-tab-id={item.id}
              {...dragProps}
            >
              <button
                type="button"
                class="tdi-stack-open"
                role="menuitemradio"
                aria-checked={item.active}
                aria-keyshortcuts={movable ? "Alt+ArrowLeft Alt+ArrowRight" : undefined}
                onClick={() => {
                  detailsRef.current?.removeAttribute("open");
                  host.open(item.id);
                }}
                onKeyDown={(event) => {
                  if (movable) host.reorderKey(event, item.id);
                  const popover = popoverRef.current;
                  if (!popover) return;
                  const choices = [...popover.querySelectorAll<HTMLElement>(".tdi-stack-open")];
                  const current = choices.indexOf(event.currentTarget);
                  const next =
                    event.key === "ArrowDown"
                      ? choices[current + 1] || choices[0]
                      : event.key === "ArrowUp"
                        ? choices[current - 1] || choices.at(-1)
                        : event.key === "Home"
                          ? choices[0]
                          : event.key === "End"
                            ? choices.at(-1)
                            : null;
                  if (!next) return;
                  event.preventDefault();
                  next.focus();
                }}
              >
                <span>{`${item.dirty ? "• " : ""}${item.label}`}</span>
                <small>{item.sublabel}</small>
              </button>
              <button
                type="button"
                class="tdi-stack-close"
                aria-label={closeLabel}
                title={closeLabel}
                ref={(button) => {
                  if (button) host.markClose(button, !item.closable);
                }}
                onClick={(event) => {
                  event.stopPropagation();
                  if (item.closable) host.close(item.id);
                }}
              />
            </div>
          );
        })}
      </div>
    </details>
  );
}
