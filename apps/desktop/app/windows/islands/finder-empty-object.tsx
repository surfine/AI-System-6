// Finder-style empty card: one clickable object with icon, title and body.
// Used by Project CD, Documents (root empty) and Scrapbook when the list is
// blank. The window keeps which action the card opens; this draws the shell.
// Icon markup comes from the host (renderSystemIcon or a mini-icon span) so
// the classic icon set stays outside the island bundle.

// The desk's one escapeHtml (app/core/strings), as every desk file uses.
import { escapeHtml } from "../../core/strings.ts";

export interface FinderEmptyObjectProps {
  title: string;
  body: string;
  /** Full markup for the leading icon node (e.g. renderSystemIcon(...)). */
  iconHtml?: string;
  /** Used when iconHtml is empty: class on a bare <span>. */
  iconClass?: string;
  className?: string;
  ariaLabel?: string;
  onAction?: () => void;
}

export function FinderEmptyObject({
  title,
  body,
  iconHtml = "",
  iconClass = "mini-icon",
  className = "finder-empty-object project-empty-object",
  ariaLabel = "",
  onAction,
}: FinderEmptyObjectProps) {
  const icon = iconHtml || `<span class="${escapeHtml(iconClass)}"></span>`;
  const inner = `${icon}<b>${escapeHtml(title)}</b><small>${escapeHtml(body)}</small>`;
  return (
    <button
      type="button"
      class={className}
      aria-label={ariaLabel || undefined}
      onClick={() => onAction?.()}
      dangerouslySetInnerHTML={{ __html: inner }}
    />
  );
}
