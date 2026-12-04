// The pinned desk sticky's chrome: its bar (unpin, title, collapse) and its
// colour swatches. Pure; the window passes the words and the state, and keeps
// the drag, the clicks and the record.
//
// The sticky's textarea is a typing surface (template §4): it sits between
// these two slots as the window's own element, never inside either, so a
// repaint of the bar or the swatches mid-composition cannot touch it.

export interface DeskStickyBarViewProps {
  unpinLabel: string;
  title: string;
  collapseLabel: string;
  expanded: boolean;
}

export function DeskStickyBarView({ unpinLabel, title, collapseLabel, expanded }: DeskStickyBarViewProps) {
  return (
    <>
      <button class="desk-sticky-close" type="button" data-desk-sticky="unpin" aria-label={unpinLabel} />
      <span class="desk-sticky-title">{title}</span>
      <button
        class="desk-sticky-collapse"
        type="button"
        data-desk-sticky="collapse"
        aria-label={collapseLabel}
        aria-expanded={expanded ? "true" : "false"}
      />
    </>
  );
}

export interface DeskStickySwatch {
  colour: string;
  label: string;
}

export interface DeskStickySwatchesViewProps {
  swatches: DeskStickySwatch[];
  current: string;
}

export function DeskStickySwatchesView({ swatches, current }: DeskStickySwatchesViewProps) {
  return (
    <>
      {swatches.map(({ colour, label }) => (
        <button
          key={colour}
          class={colour === current ? "sticky-swatch is-current" : "sticky-swatch"}
          type="button"
          data-sticky-colour={colour}
          aria-label={label}
        />
      ))}
    </>
  );
}
