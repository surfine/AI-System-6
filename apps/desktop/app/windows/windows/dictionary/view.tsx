// The Dictionary / System Help window's views: the System Help list (group
// headings and one row per object), the Get Info entry it opens, and the
// Dictionary's answer card.
//
// Pure: props in, the classic markup out. The icon markup arrives as the SVG
// renderSystemIcon has always written (window.ts resolves it), so the classic
// icon set stays outside these components and a theme change repaints it from
// the window exactly as before.
//
// What is not drawn here: the writer's own word list and the recent lookups are
// buttons the window builds and keys itself, and the typing surfaces
// (#dictionary-query, #dictionary-entry-definition, #dictionary-entry-avoid)
// are the shell's and never enter a slot (IME ruling 2026-11-17).

import { Fragment } from "preact";

export interface SystemHelpRow {
  id: string;
  term: string;
  secondary: string;
  iconId: string;
  iconSvg: string;
}

export interface SystemHelpGroup {
  label: string;
  rows: SystemHelpRow[];
}

export interface SystemHelpListViewProps {
  groups: readonly SystemHelpGroup[];
  selected: string;
  onSelect: (id: string) => void;
}

// The icon span renderSystemIcon writes, split so its SVG can enter a vnode:
// same class, same data attribute, same aria-hidden, same inner SVG.
function SystemIcon({ id, svg, size }: { id: string; svg: string; size: string }) {
  return (
    <span
      class={`sys-icon sys-icon-${size}`}
      data-system-icon={id}
      aria-hidden="true"
      dangerouslySetInnerHTML={{ __html: svg }}
    />
  );
}

export function SystemHelpListView({ groups, selected, onSelect }: SystemHelpListViewProps) {
  return (
    <>
      {groups.map((group) => (
        <Fragment key={group.label}>
          {/* A listbox owns options; the group heading is a visual divider. */}
          <p class="system-help-group" role="presentation">
            {group.label}
          </p>
          {group.rows.map((row) => {
            const isSelected = row.id === selected;
            return (
              <button
                key={row.id}
                type="button"
                role="option"
                data-help-entry={row.id}
                aria-selected={isSelected ? "true" : "false"}
                class={isSelected ? "is-selected" : ""}
                onClick={() => onSelect(row.id)}
              >
                <SystemIcon id={row.iconId} svg={row.iconSvg} size="help-row" />
                <b>{row.term}</b>
                <small>{row.secondary}</small>
              </button>
            );
          })}
        </Fragment>
      ))}
    </>
  );
}

export interface SystemHelpRouteStop {
  label: string;
  current: boolean;
}

export interface SystemHelpRelatedRow {
  id: string;
  label: string;
}

export interface SystemHelpDetailLabels {
  position: string;
  definition: string;
  example: string;
  aliases: string;
  related: string;
  lookup: string;
  ask: string;
}

export interface SystemHelpDetailViewProps {
  term: string;
  iconId: string;
  iconSvg: string;
  secondary: string;
  groupLabel: string;
  labels: SystemHelpDetailLabels;
  routeStops: readonly SystemHelpRouteStop[];
  definition: string;
  example: string;
  aliases: readonly string[];
  related: readonly SystemHelpRelatedRow[];
  openLabel: string;
  onLookup: () => void;
  onAsk: () => void;
  onOpen: () => void;
  onRelated: (id: string) => void;
}

// The entry reads like a Get Info window: object header, then labelled rows the
// user does not have to guess at, then the actions the object itself owns.
export function SystemHelpDetailView({
  term,
  iconId,
  iconSvg,
  secondary,
  groupLabel,
  labels,
  routeStops,
  definition,
  example,
  aliases,
  related,
  openLabel,
  onLookup,
  onAsk,
  onOpen,
  onRelated,
}: SystemHelpDetailViewProps) {
  return (
    <article class="system-help-card">
      <header class="system-help-head">
        <SystemIcon id={iconId} svg={iconSvg} size="help-object" />
        <div>
          <h3>{term}</h3>
          <p>{[secondary, groupLabel].filter(Boolean).join(" · ")}</p>
        </div>
      </header>
      <div class="system-help-card-scroll">
        <dl class="system-help-info">
          {routeStops.length ? (
            <>
              <dt>{labels.position}</dt>
              <dd>
                <p class="system-help-route">
                  {routeStops.map((stop, index) => (
                    <Fragment key={`${index}:${stop.label}`}>
                      {index ? <span aria-hidden="true">›</span> : null}
                      <span class={stop.current ? "is-current" : undefined}>{stop.label}</span>
                    </Fragment>
                  ))}
                </p>
              </dd>
            </>
          ) : null}
          <dt>{labels.definition}</dt>
          <dd>{definition}</dd>
          {example ? (
            <>
              <dt>{labels.example}</dt>
              <dd>{example}</dd>
            </>
          ) : null}
          {aliases.length ? (
            <>
              <dt>{labels.aliases}</dt>
              <dd class="system-help-aliases">
                {aliases.map((alias) => (
                  <span key={alias}>{alias}</span>
                ))}
              </dd>
            </>
          ) : null}
          {related.length ? (
            <>
              <dt>{labels.related}</dt>
              <dd class="system-help-related">
                {related.map((entry) => (
                  <button
                    key={entry.id}
                    type="button"
                    class="system-help-related-link"
                    data-system-help-related={entry.id}
                    onClick={() => onRelated(entry.id)}
                  >
                    {entry.label}
                  </button>
                ))}
              </dd>
            </>
          ) : null}
        </dl>
      </div>
      <div class="button-row system-help-actions">
        <button type="button" class="btn" data-system-help-action="lookup" onClick={onLookup}>
          {labels.lookup}
        </button>
        <button type="button" class={openLabel ? "btn" : "btn default"} data-system-help-action="ask" onClick={onAsk}>
          {labels.ask}
        </button>
        {openLabel ? (
          <button type="button" class="btn default" data-system-help-action="open" onClick={onOpen}>
            {openLabel}
          </button>
        ) : null}
      </div>
    </article>
  );
}

export interface DictionaryResultCard {
  term: string;
  language: string;
  kind: string;
  sourceMode: string;
  definition: string;
  chineseExplanation: string;
  example: string;
  sourceContext: string;
  markdown: string;
}

export interface DictionaryResultLabels {
  language: string;
  kind: string;
  sourceMode: string;
  definition: string;
  chinese: string;
  example: string;
  context: string;
  noSource: string;
}

export interface DictionaryResultViewProps {
  result: DictionaryResultCard;
  labels: DictionaryResultLabels;
  languageName: string;
  contextText: string;
  markdownHtml: string;
}

export function DictionaryResultView({
  result,
  labels,
  languageName,
  contextText,
  markdownHtml,
}: DictionaryResultViewProps) {
  if (result.markdown) {
    return (
      <article class="dictionary-card dictionary-markdown-card" dangerouslySetInnerHTML={{ __html: markdownHtml }} />
    );
  }
  return (
    <article class="dictionary-card">
      <h3>{result.term}</h3>
      <dl>
        <dt>{labels.language}</dt>
        <dd>{languageName || result.language || "unknown"}</dd>
        <dt>{labels.kind}</dt>
        <dd>{result.kind || "term"}</dd>
        <dt>{labels.sourceMode}</dt>
        <dd>{result.sourceMode || labels.noSource}</dd>
        <dt>{labels.definition}</dt>
        <dd>{result.definition || ""}</dd>
        {result.chineseExplanation ? (
          <>
            <dt>{labels.chinese}</dt>
            <dd>{result.chineseExplanation}</dd>
          </>
        ) : null}
        {result.example ? (
          <>
            <dt>{labels.example}</dt>
            <dd>{result.example}</dd>
          </>
        ) : null}
        {result.sourceContext ? (
          <>
            <dt>{labels.context}</dt>
            <dd>{contextText}</dd>
          </>
        ) : null}
      </dl>
    </article>
  );
}
