// ClioChart's projections as Preact views (P4 pre, lane 2): bars, the
// comparison matrix, the trace, the spatial grid, the score bars and the
// qualitative comparison, plus the sixth projection button's two labels and
// the gallery's reading placeholder. Pure: props in, the classic markup out.
// What each projection shows (sorting, deltas, widths, which rows are held back
// in presentation mode, every translated string) is worked out in window.ts;
// a view only lays it out, so styles/87-clio-chart.css and every appearance
// read the markup unchanged.
//
// Not drawn here, on purpose (template §4): the data grid (#clio-chart-grid)
// is the editing surface, its cells turn into text inputs in place, so it stays
// string markup (clioChartGridMarkup in model.ts); the source view is one
// textarea; a gallery card's picture is the export SVG that the deck and the
// PNG copy also use.
//
// Each class attribute is spelled as the classic template spelled it (the
// doubled spaces of an empty modifier included), and each element's text is
// one string, so the DOM is the classic DOM node for node.

export interface ClioChartBenchRow {
  reference: boolean;
  aggregate: boolean;
  /** The row's label, `~ ` first for an aggregate row. */
  name: string;
}

export interface ClioChartBarRow extends ClioChartBenchRow {
  /** `is-presentation-muted` or "". */
  reveal: string;
  pattern: string;
  width: number;
  extension: { left: number; width: number } | null;
  uncertain: boolean;
  value: string;
  delta: string;
}

export interface ClioChartBarsProps {
  /** Nothing measured yet: every row with an empty track. */
  bench: readonly ClioChartBenchRow[] | null;
  rows: readonly ClioChartBarRow[];
  legend: { reference: string; aggregate: string; extension: string; smaller: string };
}

export function ClioChartBars({ bench, rows, legend }: ClioChartBarsProps) {
  if (bench) {
    return (
      <>
        {bench.map((row) => (
          <div class={`clio-chart-row ${row.reference ? "is-reference" : ""} ${row.aggregate ? "is-aggregate" : ""}`}>
            <div class="clio-chart-row-name">{`${row.reference ? "▶ " : ""}${row.name}`}</div>
            <div class="clio-chart-track" />
            <div class="clio-chart-value" />
          </div>
        ))}
      </>
    );
  }
  return (
    <>
      {rows.map((row) => (
        <div
          class={`clio-chart-row ${row.reference ? "is-reference" : ""} ${row.aggregate ? "is-aggregate" : ""} ${row.reveal}`}
        >
          <div class="clio-chart-row-name" title={row.name}>{`${row.reference ? "▶ " : ""}${row.name}`}</div>
          <div class="clio-chart-track">
            {row.extension ? (
              <span
                class="clio-chart-extension"
                style={{ left: `${row.extension.left}%`, width: `${row.extension.width}%` }}
              />
            ) : null}
            <span
              class={`clio-chart-bar ${row.uncertain ? "is-uncertain" : ""}`}
              data-pattern={row.pattern}
              style={{ width: `${row.width}%` }}
            />
          </div>
          <div class="clio-chart-value">
            {`${row.value} `}
            <em>{row.delta || null}</em>
          </div>
        </div>
      ))}
      <div class="clio-chart-legend">
        <span>
          <i data-pattern="0" />
          {legend.reference}
        </span>
        <span>
          <i data-pattern="aggregate" />
          {legend.aggregate}
        </span>
        <span>
          <i data-pattern="extension" />
          {legend.extension}
        </span>
        {legend.smaller ? <span>{legend.smaller}</span> : null}
      </div>
    </>
  );
}

export type ClioChartMatrixCell =
  | { kind: "empty" }
  | { kind: "reference"; text: string }
  | { kind: "value"; text: string; delta: string };

export interface ClioChartMatrixProps {
  labelColumn: string;
  /** The reference object first, then the others. */
  objects: readonly string[];
  rows: readonly { reveal: string; metric: string; cells: readonly ClioChartMatrixCell[] }[];
  rollupLabel: string;
  /** Per object: "reference", "" (no delta to average) or the average. */
  rollup: readonly string[];
  note: string;
}

export function ClioChartMatrix({ labelColumn, objects, rows, rollupLabel, rollup, note }: ClioChartMatrixProps) {
  return (
    <>
      <div class="clio-chart-matrix-scroller">
        <table class="clio-chart-matrix">
          <thead>
            <tr>
              <th class="is-metric" scope="col">
                {labelColumn || null}
              </th>
              {objects.map((name) => (
                <th scope="col">{name || null}</th>
              ))}
            </tr>
          </thead>
          <tbody>
            {rows.map((row) => (
              <tr class={row.reveal}>
                <th class="is-metric" scope="row">
                  {row.metric || null}
                </th>
                {row.cells.map((cell) =>
                  cell.kind === "empty" ? (
                    <td />
                  ) : cell.kind === "reference" ? (
                    <td class="is-reference-column">{cell.text || null}</td>
                  ) : (
                    <td>
                      {cell.text || null}
                      {cell.delta ? <span class="clio-chart-delta">{cell.delta}</span> : null}
                    </td>
                  ),
                )}
              </tr>
            ))}
            <tr class="is-rollup">
              <th class="is-metric" scope="row">
                {rollupLabel || null}
              </th>
              {rollup.map((average) =>
                average === "reference" ? <td class="is-reference-column">—</td> : <td>{average || null}</td>,
              )}
            </tr>
          </tbody>
        </table>
      </div>
      <p class="clio-chart-matrix-note">{note || null}</p>
    </>
  );
}

/** The sentence a projection shows when the table gives it nothing to draw. */
export function ClioChartEmptyProjection({ text }: { text: string }) {
  return <p class="clio-chart-empty-projection">{text || null}</p>;
}

export interface ClioChartTraceProps {
  label: string;
  minX: string;
  maxX: string;
  maxY: string;
  minY: string;
  paths: readonly { reveal: string; pattern: number; d: string }[];
  legend: readonly { reveal: string; pattern: number; text: string }[];
}

export function ClioChartTrace({ label, minX, maxX, maxY, minY, paths, legend }: ClioChartTraceProps) {
  return (
    <div class="clio-chart-trace">
      <svg viewBox="0 0 640 260" role="img" aria-label={label}>
        <line class="clio-chart-axis" x1="52" y1="230" x2="620" y2="230" />
        <line class="clio-chart-axis" x1="52" y1="18" x2="52" y2="230" />
        <text x="52" y="250">
          {minX || null}
        </text>
        <text x="620" y="250" text-anchor="end">
          {maxX || null}
        </text>
        <text x="46" y="24" text-anchor="end">
          {maxY || null}
        </text>
        <text x="46" y="230" text-anchor="end">
          {minY || null}
        </text>
        {paths.map((path) => (
          <path
            class={`clio-chart-trace-line is-drawn ${path.reveal}`}
            data-pattern={String(path.pattern)}
            pathLength="100"
            d={path.d}
          />
        ))}
      </svg>
      <div class="clio-chart-trace-legend">
        {legend.map((item) => (
          <span class={item.reveal}>
            <i data-pattern={String(item.pattern)} />
            {item.text}
          </span>
        ))}
      </div>
    </div>
  );
}

export interface ClioChartSpatialGridProps {
  columns: number;
  cells: readonly { reveal: string; density: string; label: string; text: string }[];
  summary: readonly { label: string; value: string }[];
}

export function ClioChartSpatialGrid({ columns, cells, summary }: ClioChartSpatialGridProps) {
  return (
    <>
      <div class={`clio-chart-spatial-grid columns-${columns}`}>
        {cells.map((cell) => (
          <div class={`clio-chart-spatial-cell ${cell.reveal}`} data-density={cell.density}>
            <span>{cell.label || null}</span>
            <b>{cell.text || null}</b>
          </div>
        ))}
      </div>
      <div class="clio-chart-spatial-summary">
        {summary.map((item) => (
          <span>
            {`${item.label}: `}
            <b>{item.value || null}</b>
          </span>
        ))}
      </div>
    </>
  );
}

export interface ClioChartScoresProps {
  rows: readonly { reveal: string; label: string; width: number; text: string }[];
  note: string;
}

export function ClioChartScores({ rows, note }: ClioChartScoresProps) {
  return (
    <>
      {rows.map((row) => (
        <div class={`clio-chart-score-row ${row.reveal}`}>
          <span>{row.label || null}</span>
          <div class="clio-chart-score-track">
            <i style={{ width: `${row.width}%` }} />
          </div>
          <b>{row.text || null}</b>
        </div>
      ))}
      <p class="clio-chart-score-note">{note || null}</p>
    </>
  );
}

export interface ClioChartCompareCell {
  /** full / partial / none, or "" for a cell that is the source's own phrase. */
  mark: string;
  text: string;
  /** The mark's spoken name for a screen reader. */
  spoken: string;
}

export interface ClioChartCompareProps {
  labelColumn: string;
  columns: readonly string[];
  rows: readonly { reveal: string; label: string; cells: readonly ClioChartCompareCell[] }[];
  /** The marks' key, or "" when no cell uses a mark. */
  legend: string;
}

export function ClioChartCompare({ labelColumn, columns, rows, legend }: ClioChartCompareProps) {
  return (
    <>
      <div class="clio-chart-matrix-scroller">
        <table class="clio-chart-compare">
          <thead>
            <tr>
              <th scope="col" class="is-label-column">
                {labelColumn || null}
              </th>
              {columns.map((text) => (
                <th scope="col">{text || null}</th>
              ))}
            </tr>
          </thead>
          <tbody>
            {rows.map((row) => (
              <tr class={row.reveal}>
                <th scope="row">{row.label || null}</th>
                {row.cells.map((cell) =>
                  cell.mark ? (
                    <td class="is-mark" data-mark={cell.mark}>
                      <span aria-hidden="true">{cell.text || null}</span>
                      <span class="visually-hidden">{cell.spoken || null}</span>
                    </td>
                  ) : (
                    <td>{cell.text || null}</td>
                  ),
                )}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {legend ? <p class="clio-chart-compare-note">{legend}</p> : null}
    </>
  );
}

/** The sixth projection button's two labels (long on a wide window, short on a phone). */
export function ClioChartCompareButtonLabels({ long, short }: { long: string; short: string }) {
  return (
    <>
      <span class="mobile-control-long" data-i18n="clio_chart_compare">
        {long || null}
      </span>
      <span class="mobile-control-short" data-i18n="clio_chart_compare_short">
        {short || null}
      </span>
    </>
  );
}

/** A gallery card held open while the model is still reading. */
export function ClioChartGalleryReading({ text }: { text: string }) {
  return <span class="clio-chart-gallery-caption">{text || null}</span>;
}
