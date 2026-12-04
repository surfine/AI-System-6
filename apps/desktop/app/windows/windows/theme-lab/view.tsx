// Theme Lab's Preact views. Pure: props in, the classic markup out. The window
// resolves every label, class and icon (the shared system-icon painter's SVG
// is passed in as a string, as renderSystemIcon() wrote it) and draws these
// with drawInto(); delegated listeners on the hosts stay the window's.
//
// Not drawn here (typing surfaces, IME ruling 2026-11-17): the token panel's
// filter row (its search field) and the token table (a grid of text fields).
// Those stay string markup written by window.ts.

// The icon span renderSystemIcon() writes: the outer span is the component's,
// the SVG inside it is the painter's.
export interface ThemeLabIconProps {
  id: string;
  size: string;
  className: string;
  svg: string;
}

export function ThemeLabSystemIcon({ id, size, className, svg }: ThemeLabIconProps) {
  return (
    <span
      class={`sys-icon sys-icon-${size}${className ? ` ${className}` : ""}`}
      data-system-icon={id}
      aria-hidden="true"
      dangerouslySetInnerHTML={{ __html: svg }}
    />
  );
}

// Theme Lab's icon-inventory tile. A priority object's tile is the button that
// opens its inspector; every other id is an inventory figure. The window
// hydrates the empty icon span afterwards (the shared system-icon painter).
export interface ThemeLabIconTileViewProps {
  id: string;
  label: string;
  selectable: boolean;
}

export function ThemeLabIconTileView({ id, label, selectable }: ThemeLabIconTileViewProps) {
  const icon = <span class="sys-icon" data-system-icon={id} aria-hidden="true" />;
  if (selectable) {
    return (
      <button
        class="theme-lab-icon-tile is-selectable"
        type="button"
        data-theme-lab-inspect={id}
        aria-pressed="false"
        aria-label={label}
      >
        {icon}
        <b>{label}</b>
      </button>
    );
  }
  return (
    // biome-ignore lint/a11y/useSemanticElements: the tile stays the classic div[role=figure], so the DOM (and the sharpness contract's CSS) is unchanged.
    <div class="theme-lab-icon-tile" role="figure" aria-label={label}>
      {icon}
      <b>{label}</b>
    </div>
  );
}

// A row of the posed Finder list specimen: the cells of one .finder-list-row.
export interface ThemeLabFinderRowCellsProps {
  icon: ThemeLabIconProps;
  name: string;
  kind: string;
  meta: string;
  modified: string;
}

export function ThemeLabFinderRowCells({ icon, name, kind, meta, modified }: ThemeLabFinderRowCellsProps) {
  return (
    <>
      <span class="finder-list-name-cell">
        <ThemeLabSystemIcon {...icon} />
        <span>{name}</span>
      </span>
      <span>{kind}</span>
      <span>{meta}</span>
      <span>{modified}</span>
    </>
  );
}

// The era axis: the native range and one tick per appearance, placed by year.
export interface ThemeLabEraStop {
  id: string;
  t: number;
  year: string;
}

export interface ThemeLabEraTimelineViewProps {
  label: string;
  stops: readonly ThemeLabEraStop[];
}

export function ThemeLabEraTimelineView({ label, stops }: ThemeLabEraTimelineViewProps) {
  return (
    <>
      <input
        class="theme-lab-era-range"
        type="range"
        min="0"
        max="1000"
        step="1"
        data-theme-lab-era-range=""
        aria-label={label}
      />
      <div class="theme-lab-era-ticks">
        {stops.map((stop) => (
          <button
            key={stop.id}
            class="theme-lab-era-tick"
            type="button"
            data-theme-lab-era={stop.id}
            style={`--theme-lab-era-t: ${stop.t}`}
          >
            <i aria-hidden="true" />
            <span>{stop.year}</span>
          </button>
        ))}
      </div>
    </>
  );
}

// The lineage readout: year, name, the face it is set in, and the recipe chain.
export interface ThemeLabLineageViewProps {
  year: string;
  label: string;
  setIn: string;
  lineage: string;
}

export function ThemeLabLineageView({ year, label, setIn, lineage }: ThemeLabLineageViewProps) {
  return (
    <>
      <b>{year}</b>
      <em>{label}</em>
      <span>{setIn}</span>
      <span>{lineage}</span>
    </>
  );
}

// The object lab's key: one span per line.
export function ThemeLabLinesView({ lines }: { lines: readonly string[] }) {
  return (
    <>
      {lines.map((line, index) => (
        <span key={index}>{line}</span>
      ))}
    </>
  );
}

// One object at a given tier: the Finder item the boards pose.
export interface ThemeLabObjectItemProps {
  classes: string;
  icon: ThemeLabIconProps;
  label: string;
}

export function ThemeLabObjectItem({ classes, icon, label }: ThemeLabObjectItemProps) {
  return (
    <button type="button" class={classes} tabindex={-1}>
      <ThemeLabSystemIcon {...icon} />
      <span>{label}</span>
    </button>
  );
}

function ObjectItems({ items }: { items: readonly ThemeLabObjectItemProps[] }) {
  return (
    <>
      {items.map((item, index) => (
        <ThemeLabObjectItem key={index} {...item} />
      ))}
    </>
  );
}

// The object card: the inspected object (or, under capture, every object) in
// its four states.
export interface ThemeLabObjectCardProps {
  id: string;
  label: string;
  inspected: boolean;
  provenanceClass: string;
  provenanceTitle: string;
  provenanceShort: string;
  states: readonly ThemeLabObjectItemProps[];
}

export function ThemeLabObjectGridView({ cards }: { cards: readonly ThemeLabObjectCardProps[] }) {
  return (
    <>
      {cards.map((card) => (
        <article
          key={card.id}
          class={`theme-lab-object-card${card.inspected ? " is-inspected" : ""}`}
          data-theme-lab-object={card.id}
        >
          <button
            class="theme-lab-object-inspect"
            type="button"
            data-theme-lab-inspect={card.id}
            aria-pressed={card.inspected ? "true" : "false"}
          >
            <strong>{card.label}</strong>
            <code>{card.id}</code>
          </button>
          <span
            class={`theme-lab-object-class is-class-${card.provenanceClass.toLowerCase()}`}
            title={card.provenanceTitle}
          >
            {card.provenanceShort}
          </span>
          <div class="theme-lab-object-states">
            <ObjectItems items={card.states} />
          </div>
        </article>
      ))}
    </>
  );
}

// The inspector: the chosen object at every zoom of every appearance.
export interface ThemeLabZoomFigure {
  imgClass: string;
  src: string;
  display: number;
  tier: number;
  caption: string;
}

export interface ThemeLabInspectorAppearance {
  appearance: string;
  name: string;
  figures: readonly ThemeLabZoomFigure[];
}

export interface ThemeLabInspectorViewProps {
  label: string;
  id: string;
  provenance: string;
  appearances: readonly ThemeLabInspectorAppearance[];
}

export function ThemeLabInspectorView({ label, id, provenance, appearances }: ThemeLabInspectorViewProps) {
  return (
    <>
      <h4>
        {label}
        <code>{id}</code>
        <small>{provenance}</small>
      </h4>
      <div class="theme-lab-object-appearances">
        {appearances.map((entry) => (
          <div key={entry.appearance} class={`theme-lab-object-appearance is-${entry.appearance}`}>
            {entry.name ? <h5>{entry.name}</h5> : null}
            <div class="theme-lab-object-zooms">
              {entry.figures.map((figure, index) => (
                <figure key={index}>
                  <img
                    class={figure.imgClass}
                    src={figure.src}
                    width={figure.display}
                    height={figure.display}
                    alt=""
                    data-native-size={figure.tier}
                  />
                  <figcaption>{figure.caption}</figcaption>
                </figure>
              ))}
            </div>
          </div>
        ))}
      </div>
    </>
  );
}

// The five context checks. A box holds either a row of items or, for the
// surface check, one row of items per surface.
export interface ThemeLabContextBoxProps {
  title: string;
  cls: string;
  items?: readonly ThemeLabObjectItemProps[];
  surfaces?: readonly { surface: string; items: readonly ThemeLabObjectItemProps[] }[];
}

export function ThemeLabObjectContextsView({ boxes }: { boxes: readonly ThemeLabContextBoxProps[] }) {
  return (
    <>
      {boxes.map((box, index) => (
        <section key={index} class={`theme-lab-object-context${box.cls}`}>
          <h4>{box.title}</h4>
          <div>
            {box.items ? <ObjectItems items={box.items} /> : null}
            {(box.surfaces || []).map((row) => (
              <div key={row.surface} class={`theme-lab-object-surface ${row.surface}`}>
                <ObjectItems items={row.items} />
              </div>
            ))}
          </div>
        </section>
      ))}
    </>
  );
}

// What a seventh appearance would still owe: the line, then (outside System 6)
// one disclosure per token group.
export interface ThemeLabCoverageGroup {
  summary: string;
  items: readonly { name: string; setBy: string }[];
}

export interface ThemeLabTokenCoverageViewProps {
  line: string;
  complete: boolean;
  groups: readonly ThemeLabCoverageGroup[];
}

export function ThemeLabTokenCoverageView({ line, complete, groups }: ThemeLabTokenCoverageViewProps) {
  return (
    <>
      <p class={`theme-lab-coverage-line${complete ? " is-complete" : ""}`}>{line}</p>
      {groups.map((group) => (
        <details key={group.summary} class="theme-lab-coverage-group">
          <summary>{group.summary}</summary>
          <ul>
            {group.items.map((item) => (
              <li key={item.name}>
                <code>{item.name}</code>
                <small>{item.setBy}</small>
              </li>
            ))}
          </ul>
        </details>
      ))}
    </>
  );
}

// The token group chooser's options. The select, its value and the closed-set
// harness refresh stay the window's.
export function ThemeLabOptionsView({ options }: { options: readonly { value: string; label: string }[] }) {
  return (
    <>
      {options.map((option) => (
        <option key={option.value} value={option.value}>
          {option.label}
        </option>
      ))}
    </>
  );
}
