// The Scrapbook list row, the content inside each scrap button: an icon (a
// text file for a clip, a scrap otherwise), the title, the badges that apply
// (translated, open question, cited in n drafts), the source/date line and a
// one-line preview. Pure; the window owns the button, its selection classes
// and gestures, and draws this into it from the model's parts.

import type { ScrapListItemParts } from "./model.ts";

export function ScrapListItemView({ item }: { item: ScrapListItemParts }) {
  return (
    <>
      <span class={item.isClip ? "mini-icon text-file-icon" : "mini-icon scrapbook-icon"} />
      <span class="scrap-card-list-title">{item.title}</span>
      {item.translationBadge ? (
        <b class="scrap-translation-badge" title={item.translationBadge.title}>
          {item.translationBadge.text}
        </b>
      ) : null}
      {item.questionBadge ? (
        <b class="scrap-question-badge" data-question-status={item.questionBadge.status}>
          {item.questionBadge.label}
        </b>
      ) : null}
      {item.citation ? (
        // biome-ignore lint/a11y/useFocusableInteractive lint/a11y/useSemanticElements: the classic row's span role=button with tabindex 0 (inside the row's own button, so no nested button), kept as the markup it was
        <span
          class="finder-citation-jump scrap-card-citation-jump"
          data-citation-jump-key={item.citation.key}
          role="button"
          tabindex={0}
        >
          {item.citation.label}
        </span>
      ) : null}
      <small class="scrap-card-list-meta">{item.meta}</small>
      <small class="scrap-card-list-stats">{item.stats}</small>
    </>
  );
}
