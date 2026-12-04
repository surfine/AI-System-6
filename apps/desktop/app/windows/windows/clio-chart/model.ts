// The ClioChart table model (stack plan P3). The window moved from
// app/features/clio-chart.js into apps/desktop/app/windows/windows/clio-chart.
// This file is the load-bearing half: a GFM table is the source of truth on
// disk, and the round trip through it must be byte-exact for every line the
// writer did not touch. Parsing, serialization, the config comment, fill
// series, column rules, shape edits, delimited paste, prose grounding and the
// templates are pure: they read and write records, never the DOM or the
// window's own state. window.ts draws and wires them. Nothing here runs at
// module load.

// --- Notebookcheck's own typography, used verbatim as our syntax ------------
// column header suffix " *"  -> smaller is better
// cell "76.3 ?"              -> value is uncertain
// cell ""                    -> not measured. Never zero, never inferred.
// cell "572 (184-1095, n=31)"-> value + range + sample size
// cell "1794 (min: 1717)"    -> value + lower bound (drawn as an extension)
// row label prefix "~"       -> aggregate reference row, not a real object
// cell "88 / 98 -> 90%"      -> raw / max -> normalized (score projection)
import { tr } from "../../../core/config.ts";
import { escapeHtml, html } from "../../../core/strings.ts";
export const CLIO_CHART_PROJECTIONS = ["bars", "matrix", "trace", "grid", "score", "compare"];
export const CLIO_CHART_PERCENT_BASES = ["reference", "max", "none"];
export const CLIO_CHART_SORTS = ["desc", "asc", "source"];
export const CLIO_CHART_CONFIG_PATTERN = /^\s*<!--\s*cliochart\s*:\s*(.*?)\s*-->\s*$/i;
export const CLIO_CHART_DIVIDER_PATTERN = /^\s*\|?\s*:?-{1,}:?\s*(\|\s*:?-{1,}:?\s*)+\|?\s*$/;

export type ClioChartProjection = "bars" | "matrix" | "trace" | "grid" | "score" | "compare";
export type ClioChartValidLevel = "stop" | "warn" | "info";
export type ClioChartGridDensity = "missing" | "0" | "12" | "25" | "50" | "75" | "100";
export type ClioChartCompareMark = "full" | "partial" | "none";
export type ClioChartShapeOp = "insert-row" | "delete-row" | "move-row" | "insert-column" | "delete-column";

export interface ClioChartSplitRow {
  cells: string[];
  leadingPipe: boolean;
  trailingPipe: boolean;
}

export interface ClioChartCellScore {
  raw: number;
  max: number;
  normalized: number;
}

export interface ClioChartCell {
  text: string;
  value: number | null;
  range: [number, number] | null;
  sample: number | null;
  minimum: number | null;
  score: ClioChartCellScore | null;
  uncertain: boolean;
  unparsed: boolean;
}

export interface ClioChartColumn {
  text: string;
  name: string;
  unit: string;
  lower: boolean;
}

export interface ClioChartRowLabel {
  text: string;
  label: string;
  aggregate: boolean;
}

export interface ClioChartConfig {
  projection: string;
  reference: string;
  percent: string;
  sort: string;
  unit: string;
  valid: string;
}

export type ClioChartConfigPatch = {
  [K in keyof ClioChartConfig]?: ClioChartConfig[K] | undefined;
};

export interface ClioChartValidRule {
  column: string;
  min: number | null;
  max: number | null;
  level: ClioChartValidLevel;
}

export interface ClioChartGridView {
  column: number;
  selection: { row: number; column: number };
  circled: boolean;
  canReorder: boolean;
}

export interface ClioChartInvalidCell {
  row: number;
  column: number;
  level: ClioChartValidLevel;
}

export interface ClioChartTableStyle {
  leadingPipe: boolean;
  trailingPipe: boolean;
  padded: boolean;
  widths: number[];
}

export interface ClioChartRow {
  lineIndex: number;
  dirty: boolean;
  label: string;
  labelText: string;
  aggregate: boolean;
  cells: ClioChartCell[];
}

export interface ClioChartTable {
  reference: string;
  eol: "\r\n" | "\n";
  offset: number;
  lines: string[];
  lineCount: number;
  configIndex: number;
  configDirty: boolean;
  headerIndex: number;
  dividerIndex: number;
  headerDirty: boolean;
  style: ClioChartTableStyle;
  labelColumn: ClioChartColumn;
  columns: ClioChartColumn[];
  rows: ClioChartRow[];
  config: ClioChartConfig;
}

export interface ClioChartShapeOptions {
  index?: number | undefined;
  from?: number | undefined;
  to?: number | undefined;
}

export interface ClioChartTableBlock {
  start: number;
  end: number;
  text: string;
  table: ClioChartTable;
}

export interface ClioChartTemplatePreset {
  id: string;
  name: string;
  labels: string[];
  columns: string[];
  labelHeader?: string | undefined;
  projection?: ClioChartProjection | undefined;
}

export interface ClioChartBuiltInTemplate {
  id: string;
  name: string;
  markdown: string;
}

export interface ClioChartGroundingSource {
  folded: string;
  sentences: string[];
  values: Set<number>;
}

export interface ClioChartValueParts {
  value: string;
  unit: string;
  approximate: boolean;
}

export interface ClioChartProseAnchor {
  row: number;
  column: number;
  quote: string;
}

export interface ClioChartGroundedCandidate {
  markdown: string;
  kind: "qualitative" | "quantitative";
  title: string;
  reading: string;
  anchors: ClioChartProseAnchor[];
  kept: number;
  blanked: number;
  reference: string;
}

interface ClioChartRawCandidateColumn {
  text?: unknown;
  name?: unknown;
  unit?: unknown;
  lower?: unknown;
}

interface ClioChartRawCandidateCell {
  text?: unknown;
  quote?: unknown;
}

interface ClioChartRawCandidateRow {
  label?: unknown;
  aggregate?: unknown;
  cells?: unknown;
}

interface ClioChartRawCandidate {
  kind?: unknown;
  subject?: unknown;
  reference?: unknown;
  title?: unknown;
  reading?: unknown;
  columns?: unknown;
  rows?: unknown;
}

export function clioChartLineEnding(text: unknown): "\r\n" | "\n" {
  return /\r\n/.test(String(text || "")) ? "\r\n" : "\n";
}

export function clioChartSplitLines(text: unknown): string[] {
  return String(text || "").split(/\r\n|\r|\n/);
}

// Splits one Markdown table line into its cells while remembering whether the
// author wrote the outer pipes, so a rebuilt line keeps the same shape.
export function clioChartSplitRow(line: unknown): ClioChartSplitRow {
  const text = String(line || "");
  const trimmed = text.trim();
  const leadingPipe = trimmed.startsWith("|");
  const trailingPipe = trimmed.length > 1 && trimmed.endsWith("|");

  let body = trimmed;
  if (leadingPipe) body = body.slice(1);
  if (trailingPipe) body = body.slice(0, -1);

  const cells: string[] = [];
  let current = "";
  let escaped = false;
  for (const char of body) {
    if (escaped) {
      current += char;
      escaped = false;
      continue;
    }
    if (char === "\\") {
      current += char;
      escaped = true;
      continue;
    }
    if (char === "|") {
      cells.push(current);
      current = "";
      continue;
    }
    current += char;
  }
  cells.push(current);
  return { cells, leadingPipe, trailingPipe };
}

export function clioChartIsTableLine(line: unknown): boolean {
  return String(line || "").includes("|") && !!String(line || "").trim();
}

export function clioChartParseNumber(text: unknown): number | null {
  const match = String(text || "")
    .trim()
    .match(/^[+-]?\d[\d,]*(?:\.\d+)?/);
  if (!match) return null;
  const value = Number(match[0].replace(/,/g, ""));
  return Number.isFinite(value) ? value : null;
}

// One table cell. `text` is what the user typed and what we write back; the
// derived fields are only ever read by the renderer.
export function clioChartParseCell(raw: unknown): ClioChartCell {
  const text = String(raw || "").trim();

  const cell: ClioChartCell = {
    text,
    value: null,
    range: null,
    sample: null,
    minimum: null,
    score: null,
    uncertain: /\?/.test(text),
    unparsed: false,
  };
  if (!text) return cell;

  const score = text.match(/^([\d.]+)\s*\/\s*([\d.]+)\s*(?:→|->)\s*([\d.]+)\s*%/);
  if (score) {
    cell.score = { raw: Number(score[1]), max: Number(score[2]), normalized: Number(score[3]) };
    cell.value = cell.score.normalized;
    return cell;
  }

  cell.value = clioChartParseNumber(text);
  if (cell.value === null) {
    cell.unparsed = true;
    return cell;
  }

  const parenthetical = text.match(/\(([^)]*)\)/);
  if (parenthetical) {
    const inside = String(parenthetical[1] || "");
    const minimum = inside.match(/min\s*:\s*([\d.]+)/i);
    if (minimum) cell.minimum = Number(minimum[1]);
    const range = inside.match(/([\d.]+)\s*[–—-]\s*([\d.]+)/);
    if (range) cell.range = [Number(range[1]), Number(range[2])];
    const sample = inside.match(/\bn\s*=\s*(\d+)/i);
    if (sample) cell.sample = Number(sample[1]);
  }
  return cell;
}

export function clioChartParseColumn(raw: unknown): ClioChartColumn {
  const text = String(raw || "").trim();
  const lower = /\*\s*$/.test(text);
  let name = lower ? text.replace(/\*\s*$/, "").trim() : text;
  let unit = "";
  const unitMatch = name.match(/[（(]([^)）]+)[)）]\s*$/);
  if (unitMatch) {
    unit = String(unitMatch[1] || "").trim();
    name = name.slice(0, unitMatch.index).trim();
  }
  return { text, name, unit, lower };
}

export function clioChartParseRowLabel(raw: unknown): ClioChartRowLabel {
  const text = String(raw || "").trim();
  const aggregate = /^~\s*/.test(text);
  return { text, label: aggregate ? text.replace(/^~\s*/, "") : text, aggregate };
}

export function clioChartDefaultConfig(): ClioChartConfig {
  return {
    projection: "bars",
    reference: "",
    percent: "reference",
    sort: "desc",
    unit: "",
    valid: "",
  };
}

export function clioChartParseConfigComment(line: unknown): ClioChartConfig | null {
  const match = String(line || "").match(CLIO_CHART_CONFIG_PATTERN);
  if (!match) return null;
  const config = clioChartDefaultConfig();
  const body = String(match[1] || "");
  const tokens = body.match(/(?:[^\s,"]|"[^"]*")+/g) || [];
  tokens.forEach((token, index) => {
    const pair = token.match(/^([A-Za-z_]+)=(.*)$/);
    if (!pair) {
      if (index === 0 && CLIO_CHART_PROJECTIONS.includes(token.toLowerCase())) {
        config.projection = token.toLowerCase();
      }
      return;
    }
    const key = (pair[1] ?? "").toLowerCase();
    const value = (pair[2] ?? "").replace(/^"|"$/g, "");
    if (key === "reference") config.reference = value;
    else if (key === "percent" && CLIO_CHART_PERCENT_BASES.includes(value)) config.percent = value;
    else if (key === "sort" && CLIO_CHART_SORTS.includes(value)) config.sort = value;
    else if (key === "unit") config.unit = value;
    else if (key === "valid") config.valid = value;
  });
  return config;
}

export function clioChartFormatConfigComment(config: Partial<ClioChartConfig>): string {
  const base = clioChartDefaultConfig();
  const parts = [config.projection || base.projection];
  if (config.reference) parts.push(`reference="${config.reference}"`);
  if (config.percent && config.percent !== base.percent) parts.push(`percent=${config.percent}`);
  if (config.sort && config.sort !== base.sort) parts.push(`sort=${config.sort}`);
  if (config.unit) parts.push(`unit="${config.unit}"`);
  if (config.valid) parts.push(`valid="${config.valid}"`);
  return `<!-- cliochart: ${parts.join(", ")} -->`;
}

// --- fill series and validation (gridcraft) ----------------------------------
// Both are the writer's own commands; nothing here runs by itself.
export const CLIO_CHART_SERIES_LISTS = [
  ["一月", "二月", "三月", "四月", "五月", "六月", "七月", "八月", "九月", "十月", "十一月", "十二月"],
  ["1月", "2月", "3月", "4月", "5月", "6月", "7月", "8月", "9月", "10月", "11月", "12月"],
  [
    "January",
    "February",
    "March",
    "April",
    "May",
    "June",
    "July",
    "August",
    "September",
    "October",
    "November",
    "December",
  ],
  ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"],
  ["Q1", "Q2", "Q3", "Q4"],
  ["第一季度", "第二季度", "第三季度", "第四季度"],
  ["周一", "周二", "周三", "周四", "周五", "周六", "周日"],
  ["星期一", "星期二", "星期三", "星期四", "星期五", "星期六", "星期日"],
  ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"],
  ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"],
  ["甲", "乙", "丙", "丁", "戊", "己", "庚", "辛", "壬", "癸"],
];

/**
 * The next `count` entries after the seeds, or null when the seeds do not
 * make a series. A named list (months, quarters, weekdays) continues and
 * wraps; text around one number counts on ("第1轮" → "第2轮"); two or more
 * plain numbers continue their least-squares line, and when `estimate` is set
 * (data columns) each one is written with a "?" — a projection is not a
 * measurement, and the chart already draws "?" cells as uncertain.
 */

export function clioChartSeries(
  seeds: readonly unknown[] | null | undefined,
  count: number,
  { estimate = false }: { estimate?: boolean | undefined } = {},
): string[] | null {
  const values = (seeds || []).map((seed) => String(seed || "").trim()).filter(Boolean);
  if (!values.length || count < 1) return null;
  for (const list of CLIO_CHART_SERIES_LISTS) {
    const at = values.map((value) => list.indexOf(value));
    if (at.every((index) => index >= 0)) {
      const lastAt = at[at.length - 1];
      if (lastAt === undefined) continue;
      const prevAt = at[at.length - 2];
      const step = prevAt !== undefined ? (lastAt - prevAt + list.length) % list.length || 1 : 1;
      return Array.from({ length: count }, (_, index) => list[(lastAt + step * (index + 1)) % list.length] ?? "");
    }
  }
  const matched = values
    .map((value) => value.match(/^(.*?)(-?\d+(?:\.\d+)?)(\D*)$/))
    .filter((part): part is RegExpMatchArray => Boolean(part));
  const first = matched[0];
  if (
    matched.length !== values.length ||
    !first ||
    matched.some((part) => part[1] !== first[1] || part[3] !== first[3])
  ) {
    return null;
  }
  const prefix = first[1] ?? "";
  const suffix = first[3] ?? "";
  const numbers = matched.map((part) => Number(part[2]));
  const decimals = Math.max(...matched.map((part) => ((part[2] ?? "").split(".")[1] || "").length));
  const plain = !prefix && !suffix.trim();
  if (numbers.length === 1) {
    // One labelled number counts on; one bare data value is not a series.
    if (estimate && plain) return null;
    const baseNumber = numbers[0] ?? 0;
    return Array.from(
      { length: count },
      (_, index) => `${prefix}${(baseNumber + index + 1).toFixed(decimals)}${suffix}${estimate ? "?" : ""}`,
    );
  }
  const n = numbers.length;
  const meanX = (n - 1) / 2;
  const meanY = numbers.reduce((sum, value) => sum + value, 0) / n;
  const slope =
    numbers.reduce((sum, value, index) => sum + (index - meanX) * (value - meanY), 0) /
    numbers.reduce((sum, _value, index) => sum + (index - meanX) ** 2, 0);
  const intercept = meanY - slope * meanX;
  return Array.from(
    { length: count },
    (_, index) => `${prefix}${(intercept + slope * (n + index)).toFixed(decimals)}${suffix}${estimate ? "?" : ""}`,
  );
}

// valid="name:min..max:level;…" — one rule per column, by column name.
export const CLIO_CHART_VALID_LEVELS = ["stop", "warn", "info"];
export const clioChartValidName = (name: unknown): string =>
  String(name || "").replace(/[%;:"]/g, (char) => encodeURIComponent(char));

export function clioChartParseValid(text: unknown): ClioChartValidRule[] {
  return String(text || "")
    .split(";")
    .map((part): ClioChartValidRule | null => {
      const match = part.match(/^(.+):(-?[\d.]*)\.\.(-?[\d.]*):(stop|warn|info)$/);
      if (!match) return null;
      const column = match[1];
      const level = match[4];
      if (column === undefined || (level !== "stop" && level !== "warn" && level !== "info")) return null;
      return {
        column: decodeURIComponent(column),
        min: match[2] === "" || match[2] === undefined ? null : Number(match[2]),
        max: match[3] === "" || match[3] === undefined ? null : Number(match[3]),
        level,
      };
    })
    .filter((rule): rule is ClioChartValidRule => rule !== null);
}

export function clioChartFormatValid(rules: readonly ClioChartValidRule[]): string {
  return rules
    .map((rule) => `${clioChartValidName(rule.column)}:${rule.min ?? ""}..${rule.max ?? ""}:${rule.level}`)
    .join(";");
}

/** The level a cell breaks its column's rule at, or "" when it keeps it. A blank cell is unknown, never invalid. */

export function clioChartCellViolation(
  rule: ClioChartValidRule | null | undefined,
  cell: ClioChartCell | null | undefined,
): ClioChartValidLevel | "" {
  if (!rule || !cell?.text) return "";
  if (cell.value === null) return rule.level;
  if (rule.min !== null && cell.value < rule.min) return rule.level;
  if (rule.max !== null && cell.value > rule.max) return rule.level;
  return "";
}

export function clioChartRuleFor(
  table: ClioChartTable | null | undefined,
  columnIndex: number,
): ClioChartValidRule | null {
  const name = table?.columns?.[columnIndex]?.name;
  return name ? clioChartParseValid(table.config.valid).find((rule) => rule.column === name) || null : null;
}

// The data grid (#clio-chart-grid) as markup. The grid is the window's editing
// surface: a cell, a header or a row label turns into a text input in place
// (startClioChartEdit), so it stays string markup with every value escaped and
// is never a Preact view (template §4, IME). `view` is what the window shows:
// the charted column, the selected cell, whether invalid cells are circled and
// whether rows can be dragged.
export function clioChartGridMarkup(table: ClioChartTable, view: ClioChartGridView): string {
  const header = [
    `<th scope="col" class="is-label-column">${escapeHtml(table.labelColumn.text || "")}</th>`,
    ...table.columns.map(
      (column, index) =>
        `<th scope="col" class="${index === view.column ? "is-charted" : ""}" data-column="${index}">${escapeHtml(column.text)}</th>`,
    ),
  ].join("");

  const body = table.rows
    .map((row, rowIndex) => {
      const classes = [row.label === table.reference ? "is-reference" : "", row.aggregate ? "is-aggregate" : ""]
        .filter(Boolean)
        .join(" ");
      const cells = row.cells
        .map((cell, columnIndex) => {
          const selected = view.selection.row === rowIndex && view.selection.column === columnIndex;
          // Words are the content of a comparison table, not a misread number.
          const unreadable = cell.unparsed && table.config.projection !== "compare";
          const broken = clioChartCellViolation(clioChartRuleFor(table, columnIndex), cell);
          const circled = view.circled && (broken || unreadable);
          const cellClasses = [
            selected ? "is-selected" : "",
            unreadable ? "is-unreadable" : "",
            broken ? `is-invalid-${broken}` : "",
            circled ? "is-circled" : "",
          ]
            .filter(Boolean)
            .join(" ");
          const title = unreadable ? ` title="${escapeHtml(tr("clio_chart_unreadable", cell.text))}"` : "";
          const columnText = table.columns[columnIndex]?.text ?? "";
          return `<td class="${cellClasses}" data-row="${rowIndex}" data-cell="${columnIndex}" data-label="${escapeHtml(columnText)}"${title}>${escapeHtml(cell.text)}</td>`;
        })
        .join("");
      // The full label in a title, because the column is narrow enough to
      // ellipsize a long machine name and a truncated name is not a name.
      const draggable = view.canReorder ? ' draggable="true"' : "";
      return `<tr class="${classes}" data-row="${rowIndex}"><td class="is-label" data-row="${rowIndex}"${draggable} data-label="${escapeHtml(table.labelColumn.text)}" title="${escapeHtml(row.label)}">${escapeHtml(row.aggregate ? `~ ${row.label}` : row.label)}</td>${cells}</tr>`;
    })
    .join("");

  return html`<thead><tr>${html.raw(header)}</tr></thead><tbody>${html.raw(body)}</tbody>`;
}

/** Every cell that breaks a rule, and in a non-comparison table every cell that is not a number. */

export function clioChartInvalidCells(table: ClioChartTable | null | undefined): ClioChartInvalidCell[] {
  const out: ClioChartInvalidCell[] = [];
  if (!table) return out;
  table.rows.forEach((row, rowIndex) => {
    row.cells.forEach((cell, columnIndex) => {
      const level =
        clioChartCellViolation(clioChartRuleFor(table, columnIndex), cell) ||
        (cell.unparsed && table.config.projection !== "compare" ? "info" : "");
      if (level) out.push({ row: rowIndex, column: columnIndex, level });
    });
  });
  return out;
}

// Column widths are read from the table as written — the divider row is the
// author's own statement of column width — so an untouched table keeps its
// alignment and a rebuilt row slots straight back into it.
export function clioChartTableStyle(headerLine: unknown, dividerLine: unknown): ClioChartTableStyle {
  const parts = clioChartSplitRow(headerLine);
  const divider = clioChartSplitRow(dividerLine).cells;
  const padded = parts.cells.every((cell) => /^ /.test(cell) || !cell.trim());
  return {
    leadingPipe: parts.leadingPipe,
    trailingPipe: parts.trailingPipe,
    padded,
    widths: parts.cells.map((cell, index) =>
      Math.max(padded ? Math.max(cell.length - 2, 0) : cell.trim().length, (divider[index] || "").trim().length),
    ),
  };
}

export function clioChartBuildLine(style: ClioChartTableStyle, cells: readonly unknown[]): string {
  const rendered = cells.map((cell, index) => {
    const text = String(cell || "");
    if (!style.padded) return text;
    const width = style.widths[index] || 0;
    return text.length >= width ? text : text + " ".repeat(width - text.length);
  });
  const inner = style.padded ? rendered.map((cell) => ` ${cell} `).join("|") : rendered.join(" | ");
  return `${style.leadingPipe ? "|" : ""}${inner}${style.trailingPipe ? "|" : ""}`.replace(/\s+$/, "");
}

// Parses one table block. `offset` is the block's first line index inside the
// document it came from, so write-back can splice it into the original place.
export function parseClioChartTable(text: unknown, offset = 0): ClioChartTable | null {
  const eol = clioChartLineEnding(text);
  const lines = clioChartSplitLines(text);
  let configIndex = -1;
  let headerIndex = -1;

  for (let index = 0; index < lines.length; index += 1) {
    const currentLine = lines[index] ?? "";
    if (configIndex < 0 && CLIO_CHART_CONFIG_PATTERN.test(currentLine)) {
      configIndex = index;
      continue;
    }
    if (clioChartIsTableLine(currentLine) && CLIO_CHART_DIVIDER_PATTERN.test(lines[index + 1] || "")) {
      headerIndex = index;
      break;
    }
  }
  if (headerIndex < 0) return null;

  const dividerIndex = headerIndex + 1;
  const headerLine = lines[headerIndex] ?? "";
  const dividerLine = lines[dividerIndex] ?? "";
  const style = clioChartTableStyle(headerLine, dividerLine);
  const headerCells = clioChartSplitRow(headerLine).cells.map((cell) => cell.trim());
  if (headerCells.length < 2) return null;

  const rows: ClioChartRow[] = [];
  for (let index = dividerIndex + 1; index < lines.length; index += 1) {
    const line = lines[index] ?? "";
    if (!clioChartIsTableLine(line)) break;
    const parts = clioChartSplitRow(line).cells.map((cell) => cell.trim());
    const label = clioChartParseRowLabel(parts[0]);
    rows.push({
      lineIndex: index,
      dirty: false,
      label: label.label,
      labelText: label.text,
      aggregate: label.aggregate,
      cells: headerCells.slice(1).map((_, column) => clioChartParseCell(parts[column + 1])),
    });
  }
  if (!rows.length) return null;

  const configLine = configIndex >= 0 ? lines[configIndex] : undefined;
  const config =
    (configLine !== undefined ? clioChartParseConfigComment(configLine) : null) ?? clioChartDefaultConfig();
  const columns = headerCells.slice(1).map(clioChartParseColumn);
  const labelColumn = clioChartParseColumn(headerCells[0]);
  // The resolved reference is derived, never written back: an inferred default
  // must not turn "the user looked at a chart" into a file edit.
  const declared = rows.some((row) => row.label === config.reference) ? config.reference : "";
  const firstReal = rows.find((row) => !row.aggregate);
  const reference = declared || (firstReal ? firstReal.label : "");

  return {
    reference,
    eol,
    offset,
    lines: lines.slice(),
    lineCount: lines.length,
    configIndex,
    configDirty: false,
    headerIndex,
    dividerIndex,
    headerDirty: false,
    style,
    labelColumn,
    columns,
    rows,
    config,
  };
}

// The contract: an untouched table serializes back to the exact bytes it came
// from, and a touched one only rewrites the lines that actually changed.
export function serializeClioChartTable(table: ClioChartTable | null | undefined): string {
  if (!table) return "";
  const lines = table.lines.slice();

  if (table.headerDirty) {
    lines[table.headerIndex] = clioChartBuildLine(table.style, [
      table.labelColumn.text,
      ...table.columns.map((column) => column.text),
    ]);
  }
  table.rows.forEach((row) => {
    if (!row.dirty) return;
    lines[row.lineIndex] = clioChartBuildLine(table.style, [
      row.aggregate ? `~ ${row.label}` : row.label,
      ...row.cells.map((cell) => cell.text),
    ]);
  });

  if (table.configDirty) {
    const comment = clioChartFormatConfigComment(table.config);
    if (table.configIndex >= 0) {
      lines[table.configIndex] = comment;
    } else {
      lines.splice(table.headerIndex, 0, comment, "");
    }
  }
  return lines.join(table.eol);
}

export function setClioChartCell(
  table: ClioChartTable | null | undefined,
  rowIndex: number,
  columnIndex: number,
  text: unknown,
): boolean {
  const row = table?.rows?.[rowIndex];
  const cell = row?.cells[columnIndex];
  if (!row || !cell) return false;
  const next = String(text ?? "").trim();
  if (cell.text === next) return false;
  row.cells[columnIndex] = clioChartParseCell(next);
  row.dirty = true;
  return true;
}

export function setClioChartRowLabel(
  table: ClioChartTable | null | undefined,
  rowIndex: number,
  text: unknown,
): boolean {
  const row = table?.rows?.[rowIndex];
  if (!row) return false;
  const parsed = clioChartParseRowLabel(text);
  if (row.label === parsed.label && row.aggregate === parsed.aggregate) return false;
  row.label = parsed.label;
  row.labelText = parsed.text;
  row.aggregate = parsed.aggregate;
  row.dirty = true;
  return true;
}

// The header row belongs to the table, so it is edited in the grid like any
// other row. One editable surface covers renaming, the unit, and the
// smaller-is-better flag; there is no separate settings panel to drift from it.
export function setClioChartColumnText(
  table: ClioChartTable | null | undefined,
  columnIndex: number,
  text: unknown,
): boolean {
  const column = table?.columns?.[columnIndex];
  if (!table || !column) return false;
  const next = String(text ?? "").trim();
  if (!next || column.text === next) return false;
  table.columns[columnIndex] = clioChartParseColumn(next);
  table.headerDirty = true;
  return true;
}

export function setClioChartColumnLower(
  table: ClioChartTable | null | undefined,
  columnIndex: number,
  lower: unknown,
): boolean {
  const column = table?.columns?.[columnIndex];
  if (!table || !column || column.lower === !!lower) return false;
  column.lower = !!lower;
  const base = column.unit ? `${column.name} (${column.unit})` : column.name;
  column.text = column.lower ? `${base} *` : base;
  table.headerDirty = true;
  return true;
}

export function setClioChartConfig(
  table: ClioChartTable | null | undefined,
  patch: ClioChartConfigPatch = {},
): boolean {
  if (!table) return false;
  let changed = false;
  (["projection", "reference", "percent", "sort", "unit", "valid"] as const).forEach((key) => {
    if (!(key in patch)) return;
    const value = patch[key];
    if (value === undefined || table.config[key] === value) return;
    table.config[key] = value;
    changed = true;
  });
  if (changed) {
    table.configDirty = true;
    if ("reference" in patch && patch.reference !== undefined) table.reference = patch.reference;
  }
  return changed;
}

// --- grid shape ------------------------------------------------------------
// Adding and removing rows and columns is the difference between "the template
// happened to fit" and "the writer can work". A shape change rebuilds every
// line (the parsed row indices are positions in the old text, so a splice would
// leave them pointing at the wrong rows), then re-parses: one code path for
// insert, delete and reorder, through the same undo stack and the same
// write-back as a cell edit.
export function clioChartSerializeFresh(table: ClioChartTable): string {
  const lines: string[] = [];
  if (table.configIndex >= 0) {
    lines.push(clioChartFormatConfigComment(table.config), "");
  }
  const header = clioChartBuildLine(table.style, [
    table.labelColumn.text,
    ...table.columns.map((column) => column.text),
  ]);
  const divider = clioChartBuildLine(
    table.style,
    table.style.widths.map((width) => "-".repeat(Math.max(3, width || 3))),
  );
  lines.push(header, divider);
  table.rows.forEach((row) => {
    lines.push(
      clioChartBuildLine(table.style, [
        row.aggregate ? `~ ${row.label}` : row.label,
        ...row.cells.map((cell) => cell.text),
      ]),
    );
  });
  return lines.join(table.eol);
}

// Pure: a parsed table plus an edit name in, the new markdown out (or null when
// the edit is not allowed). Keeping the shape logic here is what lets the
// contract test the artifact instead of the DOM.
export function clioChartShapeMutate(
  draft: ClioChartTable,
  op: ClioChartShapeOp | string,
  options: ClioChartShapeOptions = {},
): boolean {
  const clamp = (value: number | undefined, max: number) => Math.max(0, Math.min(Number(value) || 0, max));
  if (op === "insert-row") {
    const at = clamp(Number(options.index) + 1, draft.rows.length);
    const label = `${tr("clio_chart_template_object")} ${draft.rows.length + 1}`;
    // A new row is empty by construction: a plausible-looking number is exactly
    // the invented figure the guardrail forbids.
    draft.rows.splice(at, 0, {
      lineIndex: -1,
      dirty: true,
      label,
      labelText: label,
      aggregate: false,
      cells: draft.columns.map(() => clioChartParseCell("")),
    });
    return true;
  }
  if (op === "delete-row") {
    if (draft.rows.length <= 1) return false;
    draft.rows.splice(clamp(options.index, draft.rows.length - 1), 1);
    return true;
  }
  if (op === "move-row") {
    const from = clamp(options.from, draft.rows.length - 1);
    const to = clamp(options.to, draft.rows.length - 1);
    if (from === to) return false;
    const [row] = draft.rows.splice(from, 1);
    if (!row) return false;
    draft.rows.splice(to, 0, row);
    return true;
  }
  if (op === "insert-column") {
    const at = clamp(Number(options.index) + 1, draft.columns.length);
    const name = `${tr("clio_chart_template_metric")} ${draft.columns.length + 1}`;
    draft.columns.splice(at, 0, clioChartParseColumn(name));
    draft.style.widths.splice(at, 0, Math.max(3, name.length));
    draft.rows.forEach((row) => {
      row.cells.splice(at, 0, clioChartParseCell(""));
    });
    return true;
  }
  if (op === "delete-column") {
    if (draft.columns.length <= 1) return false;
    const at = clamp(options.index, draft.columns.length - 1);
    draft.columns.splice(at, 1);
    draft.style.widths.splice(at, 1);
    draft.rows.forEach((row) => {
      row.cells.splice(at, 1);
    });
    return true;
  }
  return false;
}

export function clioChartShapeApply(
  table: ClioChartTable | null | undefined,
  op: ClioChartShapeOp | string,
  options: ClioChartShapeOptions = {},
): string | null {
  if (!table) return null;
  const draft: ClioChartTable = {
    ...table,
    columns: table.columns.slice(),
    style: { ...table.style, widths: table.style.widths.slice() },
    rows: table.rows.map((row) => ({ ...row, cells: row.cells.slice() })),
  };
  if (!clioChartShapeMutate(draft, op, options)) return null;
  return clioChartSerializeFresh(draft);
}

// Zero-mark recognition: any GFM table whose first column reads as labels and
// which has at least one mostly-numeric column is chartable. No opt-in marker
// is required, so the file stays a normal Markdown table everywhere else.
export function isChartableClioChartTable(table: ClioChartTable | null | undefined): boolean {
  if (!table || table.columns.length < 1 || table.rows.length < 2) return false;
  // A table that declares the comparison projection is words and marks by
  // design; the numeric test below would refuse every one of them.
  if (table.config?.projection === "compare") return true;
  const labelled = table.rows.filter((row) => row.label && clioChartParseNumber(row.label) === null);
  const numericAxis = table.rows.every((row) => clioChartParseNumber(row.label) !== null);
  if (labelled.length < table.rows.length - 1 && !numericAxis) return false;
  return table.columns.some((_, columnIndex) => {
    const filled = table.rows
      .map((row) => row.cells[columnIndex])
      .filter((cell): cell is ClioChartCell => Boolean(cell?.text));
    if (filled.length < 2) return false;
    return filled.filter((cell) => cell.value !== null).length * 2 >= filled.length;
  });
}

// Scans a whole document and returns every chartable table with the line range
// it occupies, so TeachText can hand one block over and take it back.
export function findClioChartTables(markdown: unknown): ClioChartTableBlock[] {
  const lines = clioChartSplitLines(markdown);
  const eol = clioChartLineEnding(markdown);

  const found: ClioChartTableBlock[] = [];
  for (let index = 0; index < lines.length; index += 1) {
    if (!clioChartIsTableLine(lines[index]) || !CLIO_CHART_DIVIDER_PATTERN.test(lines[index + 1] || "")) continue;
    let end = index + 2;
    while (end < lines.length && clioChartIsTableLine(lines[end])) end += 1;
    let start = index;
    if (start > 0 && CLIO_CHART_CONFIG_PATTERN.test(lines[start - 1] ?? "")) start -= 1;
    else if (start > 1 && !(lines[start - 1] ?? "").trim() && CLIO_CHART_CONFIG_PATTERN.test(lines[start - 2] ?? "")) {
      start -= 2;
    }
    const block = lines.slice(start, end).join(eol);
    const table = parseClioChartTable(block, start);
    if (table && isChartableClioChartTable(table)) {
      found.push({ start, end, text: block, table });
    }
    index = end - 1;
  }
  return found;
}

// Splices a serialized block back into the document it came from. Everything
// outside [start, end) is untouched — that is what makes the hand-back safe.
export function replaceClioChartTableBlock(
  markdown: unknown,
  block: Pick<ClioChartTableBlock, "start" | "end">,
  nextText: unknown,
): string {
  const eol = clioChartLineEnding(markdown);
  const lines = clioChartSplitLines(markdown);
  const replacement = clioChartSplitLines(nextText);
  lines.splice(block.start, block.end - block.start, ...replacement);
  return lines.join(eol);
}

// --- delimited paste -------------------------------------------------------
// Pasted TSV/CSV becomes a Markdown table first, so there is exactly one
// internal representation and the round-trip contract still applies.
export function clioChartDelimitedToMarkdown(text: unknown): string {
  const firstLine = clioChartSplitLines(text).find((line) => line.trim()) || "";
  const delimiter = firstLine.includes("\t") ? "\t" : ",";
  const rows = clioChartDelimitedRows(text, delimiter);
  const firstRow = rows[0];
  if (!firstRow || rows.length < 2) return "";
  const width = firstRow.length;
  if (width < 2 || rows.some((row) => row.length !== width)) return "";
  const widths = firstRow.map((_, index) => Math.max(...rows.map((row) => (row[index] || "").length)));
  const line = (cells: readonly string[]) =>
    `| ${cells.map((cell, index) => String(cell || "").padEnd(widths[index] ?? 0)).join(" | ")} |`;
  return [
    line(firstRow),
    `| ${widths.map((size) => "-".repeat(Math.max(size, 3))).join(" | ")} |`,
    ...rows.slice(1).map(line),
  ].join("\n");
}

// A real field reader, not a split: a quoted cell may hold the delimiter, or a
// line break, and a spreadsheet paste is the highest-volume way data gets here.
export function clioChartDelimitedRows(text: unknown, delimiter: string): string[][] {
  const source = String(text || "");

  const rows: string[][] = [];

  let row: string[] = [];
  let field = "";
  let quoted = false;
  for (let index = 0; index < source.length; index += 1) {
    const char = source[index] ?? "";
    if (quoted) {
      if (char === '"') {
        if (source[index + 1] === '"') {
          field += '"';
          index += 1;
        } else quoted = false;
      } else {
        field += char;
      }
      continue;
    }
    if (char === '"' && field.trim() === "") {
      quoted = true;
      field = "";
      continue;
    }
    if (char === delimiter) {
      row.push(field);
      field = "";
      continue;
    }
    if (char === "\n") {
      row.push(field);
      rows.push(row);
      row = [];
      field = "";
      continue;
    }
    if (char === "\r") continue;
    field += char;
  }
  row.push(field);
  rows.push(row);
  return rows.map((cells) => cells.map((cell) => cell.trim())).filter((cells) => cells.some((cell) => cell));
}

export function clioChartTextToTable(text: unknown): ClioChartTable | null {
  const direct = findClioChartTables(text);
  if (direct[0]) return direct[0].table;
  const converted = clioChartDelimitedToMarkdown(text);
  if (!converted) return null;
  const table = parseClioChartTable(converted);
  return table && isChartableClioChartTable(table) ? table : null;
}

// --- P1 ranked bars --------------------------------------------------------

// Both directions express "how much better than the reference", as a share of
// the reference: (value - base)/base normally, (base - value)/base when smaller
// is better. Reproduces Notebookcheck's published figures exactly.
export function clioChartPercentAgainst(
  value: number | null | undefined,
  base: number | null | undefined,
  lower: boolean | undefined,
): number | null {
  if (!base || value === null || value === undefined) return null;
  const gain = lower ? base - value : value - base;
  return Math.round((gain / base) * 100);
}

// --- P2 comparison matrix --------------------------------------------------
// Rows are metrics, columns are objects, the reference object is the first
// column. Rollup rows are arithmetic over measurements and are marked as such
// — they are the one place in ClioChart where a number was not measured.
export function clioChartMatrixDelta(
  value: number | null | undefined,
  base: number | null | undefined,
  lower: boolean | undefined,
): string {
  const percent = clioChartPercentAgainst(value, base, lower);
  if (percent === null) return "";
  return `${percent > 0 ? "+" : ""}${percent}%`;
}

// --- P4 spatial grid -------------------------------------------------------
export function clioChartGridDensity(value: number | null | undefined, min: number, max: number): ClioChartGridDensity {
  if (value === null || value === undefined) return "missing";
  if (max === min) return "100";
  const ratio = (value - min) / (max - min);
  if (ratio <= 0) return "0";
  if (ratio <= 0.125) return "12";
  if (ratio <= 0.25) return "25";
  if (ratio <= 0.5) return "50";
  if (ratio < 1) return "75";
  return "100";
}

export function clioChartFormatNumber(value: number): string {
  if (!Number.isFinite(value)) return "";
  return Number.isInteger(value) ? String(value) : String(Math.round(value * 100) / 100);
}

// --- P6 qualitative comparison ---------------------------------------------
// Text with no comparable numbers still compares things: objects down the side,
// the dimensions the source itself names across the top, and in each cell only
// the source's own short phrase or one of three marks. Nothing is scored and
// nothing is ranked — a mark is a reading of the text, not a measurement.
export const CLIO_CHART_COMPARE_MARKS = Object.freeze({ "●": "full", "○": "partial", "—": "none" });

export function clioChartCompareMark(text: unknown): ClioChartCompareMark | "" {
  return (CLIO_CHART_COMPARE_MARKS as Record<string, ClioChartCompareMark>)[String(text || "").trim()] || "";
}

// --- the projection as a portable drawing ----------------------------------
// The chart that reaches a deck is an image the deck owns, not a live DOM
// subtree: a slides.md that carries a picture can be saved, reopened, printed
// and handed to Marp, and the picture cannot disagree with a stylesheet that
// stayed behind. Drawings are 1-bit in spirit — one ink, one tint, and patterns
// instead of hues — so a printed page and a dark era theme both stay legible.
export function clioChartSvgEscape(value: unknown): string {
  return String(value === null || value === undefined ? "" : value)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

export function clioChartBase64(text: unknown): string {
  // UTF-8 first, then base64: a drawing carries Chinese labels, and a bare
  // btoa() refuses anything above Latin-1.
  const utf8 = encodeURIComponent(String(text)).replace(/%([0-9A-F]{2})/g, (_match, hex: string) =>
    String.fromCharCode(parseInt(hex, 16)),
  );
  return btoa(utf8);
}

// --- templates -------------------------------------------------------------
// A Markdown table is genuinely awkward to type by hand, so ClioChart never
// starts from a blank sheet. Built-in shapes come from the three projections
// that actually earn their keep; user templates are ordinary documents, so
// naming, renaming, deleting and re-editing are the Finder's job, not a second
// half-built manager inside this window.

// The presets are the Notebookcheck review's own section shapes: the metric
// vocabulary, the units, the smaller-is-better flags and the aggregate
// reference rows are all reproduced. Every value cell is deliberately EMPTY —
// a template is a shape, not data, and shipping plausible-looking benchmark
// numbers is exactly the kind of invented figure the guardrail forbids.
// Benchmark names stay in their canonical spelling so a table pasted straight
// from a review lines up with the preset.
export function clioChartTemplatePresets(): ClioChartTemplatePreset[] {
  const device = tr("clio_chart_template_device");
  const rival = tr("clio_chart_template_rival");
  const classAverage = tr("clio_chart_template_class_average");
  const chipAverage = tr("clio_chart_template_chip_average");
  const objects = [device, `${rival} 1`, `${rival} 2`, `${rival} 3`, `~ ${chipAverage}`, `~ ${classAverage}`];

  return [
    {
      id: "cpu-gpu",
      name: tr("clio_chart_template_cpu_gpu"),
      labels: objects,
      columns: [
        "Cinebench 2024 Multi",
        "Cinebench 2024 Single",
        "Geekbench 6.7 Multi",
        "3DMark Steel Nomad",
        "Blender Classroom (Seconds) *",
      ],
    },
    {
      id: "gaming",
      name: tr("clio_chart_template_gaming"),
      labels: ["Cyberpunk 2077", "Baldur's Gate 3", "Shadow of the Tomb Raider", "Assassin's Creed Shadows"],
      columns: [`low (fps)`, `medium (fps)`, `high (fps)`, `ultra (fps)`],
      labelHeader: tr("clio_chart_template_game"),
    },
    {
      id: "battery-power",
      name: tr("clio_chart_template_battery"),
      labels: objects,
      columns: [
        `${tr("clio_chart_template_runtime")} (h)`,
        `Idle Average (Watt) *`,
        `Load Average (Watt) *`,
        `Load Maximum (Watt) *`,
      ],
    },
    {
      id: "noise-heat",
      name: tr("clio_chart_template_noise_heat"),
      labels: objects,
      columns: ["Idle Average (dB) *", "Load Average (dB) *", "Maximum Upper Side (°C) *", "Maximum Bottom (°C) *"],
    },
    {
      id: "display",
      name: tr("clio_chart_template_display"),
      labels: objects,
      columns: [
        `${tr("clio_chart_template_brightness")} (cd/m²)`,
        `${tr("clio_chart_template_contrast")} (:1)`,
        "sRGB (%)",
        "DCI-P3 (%)",
        "Colorchecker dE 2000 *",
      ],
    },
    {
      id: "rating",
      name: tr("clio_chart_template_rating"),
      projection: "score",
      labelHeader: tr("clio_chart_template_criterion"),
      labels: [
        tr("clio_chart_template_chassis"),
        tr("clio_chart_template_keyboard"),
        tr("clio_chart_template_display_short"),
        tr("clio_chart_template_battery_short"),
        tr("clio_chart_template_noise"),
        tr("clio_chart_template_temperature"),
      ],
      columns: [`${tr("clio_chart_template_rating_column")} (%)`],
    },
    {
      id: "blank",
      name: tr("clio_chart_template_blank"),
      labels: [
        `${tr("clio_chart_template_object")} A`,
        `${tr("clio_chart_template_object")} B`,
        `${tr("clio_chart_template_object")} C`,
        `~ ${classAverage}`,
      ],
      columns: [tr("clio_chart_template_metric")],
    },
  ];
}

export function clioChartBuildTemplateMarkdown(preset: ClioChartTemplatePreset): string {
  const header = [preset.labelHeader || tr("clio_chart_template_object"), ...preset.columns];
  const rows = preset.labels.map((label) => [label, ...preset.columns.map(() => "")]);
  const widths = header.map((_cell, index) =>
    Math.max(3, ...[header, ...rows].map((row) => [...String(row[index] ?? "")].length)),
  );
  const line = (cells: readonly string[]) =>
    `| ${cells
      .map((cell, index) => {
        const text = String(cell ?? "");
        return text + " ".repeat(Math.max(0, Number(widths[index] ?? 0) - [...text].length));
      })
      .join(" | ")} |`;
  const table = [line(header), `| ${widths.map((width) => "-".repeat(width)).join(" | ")} |`, ...rows.map(line)].join(
    "\n",
  );
  return preset.projection ? `<!-- cliochart: ${preset.projection} -->\n\n${table}` : table;
}

export function clioChartBuiltInTemplates(): ClioChartBuiltInTemplate[] {
  return clioChartTemplatePresets().map((preset) => ({
    id: preset.id,
    name: preset.name,
    markdown: clioChartBuildTemplateMarkdown(preset),
  }));
}

// --- prose to chart --------------------------------------------------------
// Any text in, one chart out — the way DocMap takes any text and gives a map.
// The model proposes the matrix; it never owns a number. A value cell is kept
// only when its digits stand in the source, inside a sentence the writer can
// be shown; otherwise it is left blank, exactly like an unmeasured cell. A
// qualitative matrix may hold only the source's own short phrases or the three
// marks ● ○ —. The checks below are pure so the contract can execute them.
export const CLIO_CHART_PROSE_MAX_ROWS = 12;
export const CLIO_CHART_PROSE_MAX_COLUMNS = 6;
export const CLIO_CHART_PROSE_SOURCE_BUDGET = 9000;
export const CLIO_CHART_PROSE_PHRASE_MAX = 24;

export function clioChartFold(text: unknown): string {
  return String(text || "")
    .normalize("NFKC")
    .replace(/\s+/g, " ")
    .trim()
    .toLowerCase();
}

// Every number written in a piece of text, as values: "1,234" and "1234" are
// the same number, "3,4" is two.
export function clioChartNumbersIn(text: unknown): number[] {
  return (
    String(text || "")
      .normalize("NFKC")
      .match(/\d{1,3}(?:,\d{3})+(?:\.\d+)?|\d+(?:\.\d+)?/g) || []
  )
    .map((token) => Number(token.replace(/,/g, "")))
    .filter(Number.isFinite);
}

export function clioChartSourceSentences(sourceText: unknown): string[] {
  // Enders (CJK/Latin) end a sentence at once; a period only when whitespace
  // follows; a newline is a boundary of its own. Scanned, not split on
  // lookbehinds: older WebKit (macOS 12) rejects those at parse time.
  const text = String(sourceText || "").normalize("NFKC");
  const ENDS = "。！？!?；;";

  const parts: string[] = [];
  let start = 0;
  for (let index = 0; index < text.length; index += 1) {
    const char = text[index];
    if (char === "\n") {
      parts.push(text.slice(start, index));
      start = index + 1;
    } else if (ENDS.includes(String(char || ""))) {
      parts.push(text.slice(start, index + 1));
      start = index + 1;
    } else if (char === "." && /\s/.test(text[index + 1] || "")) {
      parts.push(text.slice(start, index + 1));
      let end = index + 1;
      while (end < text.length && /\s/.test(String(text[end] || ""))) end += 1;
      start = end;
      index = end - 1;
    }
  }
  if (start < text.length) parts.push(text.slice(start));
  return parts.map((sentence) => sentence.trim()).filter(Boolean);
}

export function clioChartGroundingSource(sourceText: unknown): ClioChartGroundingSource {
  return {
    folded: clioChartFold(sourceText),
    sentences: clioChartSourceSentences(sourceText),
    values: new Set(clioChartNumbersIn(sourceText)),
  };
}

// True when every number in `text` is a number the source wrote.
export function clioChartNumbersStandInSource(
  text: unknown,
  source: Pick<ClioChartGroundingSource, "values">,
): boolean {
  return clioChartNumbersIn(text).every((value) => source.values.has(value));
}

// The sentence a value stands on. The model's own quote wins when it is the
// source's words and carries the value; otherwise a source sentence that holds
// both the value and the row's name. A number with no such sentence is not
// grounded, even if the same digits appear somewhere else in the text.
export function clioChartAnchorFor(
  cellText: unknown,
  quote: unknown,
  label: unknown,
  source: ClioChartGroundingSource,
): string {
  const numbers = clioChartNumbersIn(cellText);
  if (!numbers.length) return "";
  const holds = (sentence: unknown) => {
    const values = clioChartNumbersIn(sentence);
    return numbers.every((value) => values.includes(value));
  };
  const foldedQuote = clioChartFold(quote);
  if (foldedQuote && source.folded.includes(foldedQuote) && holds(quote)) return String(quote).trim();
  const foldedLabel = clioChartFold(label);
  if (!foldedLabel) return "";
  return source.sentences.find((sentence) => holds(sentence) && clioChartFold(sentence).includes(foldedLabel)) || "";
}

// A qualitative cell stands on a sentence that names its row: "没有内置 AI"
// said of one tool is not evidence about the next one.
export function clioChartPhraseAnchor(
  text: unknown,
  quote: unknown,
  label: unknown,
  source: ClioChartGroundingSource,
): string {
  const foldedLabel = clioChartFold(label);
  const namesRow = (sentence: string) => !foldedLabel || clioChartFold(sentence).includes(foldedLabel);
  const foldedQuote = clioChartFold(quote);
  if (
    foldedQuote &&
    source.sentences.some((sentence) => clioChartFold(sentence).includes(foldedQuote) && namesRow(sentence))
  ) {
    return String(quote).trim();
  }
  const folded = clioChartFold(text);
  if (!folded) return "";
  return source.sentences.find((sentence) => clioChartFold(sentence).includes(folded) && namesRow(sentence)) || "";
}

export function clioChartSmallerIsBetterName(name: unknown): boolean {
  const text = String(name || "");
  if (/续航|电池|寿命|battery|endurance|life/i.test(text)) return false;
  return /耗时|用时|时间|时长|延迟|噪音|噪声|温度|功耗|能耗|重量|价格|售价|成本|费用|体积|厚度|错误|故障|time|latency|delay|noise|temp|power|weight|price|cost|size|thickness|error/i.test(
    text,
  );
}

// Yes/no words become the three marks, so "无" and "—" read the same way.
export function clioChartAsMark(text: unknown): ClioChartCompareMark | string {
  const value = String(text || "").trim();
  if (clioChartCompareMark(value)) return value;
  if (/^(?:无|没有|不支持|不可|否|不|no|none|n\/a|×|✗|✕)$/i.test(value)) return "—";
  if (/^(?:有|支持|可以|可|是|yes|✓|✔|√)$/i.test(value)) return "●";
  if (/^(?:部分|部分支持|有限|partial|partly|limited)$/i.test(value)) return "○";
  return "";
}

export function clioChartCleanText(value: unknown, max = 80): string {
  return String(value ?? "")
    .replace(/[|\r\n]+/g, " ")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, max);
}

// Splits "约 299 元" into the value the grid parses ("299"), the unit the
// source wrote after it ("元") and whether the source hedged it.
export function clioChartValueParts(text: unknown): ClioChartValueParts | null {
  const normalized = String(text || "")
    .normalize("NFKC")
    .trim();
  const match = normalized.match(/[+-]?\d{1,3}(?:,\d{3})+(?:\.\d+)?%?|[+-]?\d+(?:\.\d+)?%?/);
  if (!match) return null;
  return {
    value: match[0],
    unit: normalized
      .slice((match.index || 0) + match[0].length)
      .replace(/[?？]/g, "")
      .trim(),
    approximate: /约|大约|左右|上下|近|超过|逾|about|approx|around|roughly|~|≈|\?|？/i.test(normalized),
  };
}

/**
 * Grounds one model candidate (one entry of the model's `candidates`) against
 * `sourceText`, dropping any cell whose numbers or phrases do not stand in the
 * source.
 */
export function groundClioChartCandidate(
  candidate: unknown,
  sourceText: unknown,
  options: { language?: string | undefined } = {},
): ClioChartGroundedCandidate | null {
  if (!candidate || typeof candidate !== "object") return null;
  const rawCandidate = candidate as ClioChartRawCandidate;
  const sourceStr = String(sourceText || "");
  const source = clioChartGroundingSource(sourceStr);
  const qualitative = rawCandidate.kind === "qualitative";
  const zh = options.language ? options.language === "zh" : /[㐀-鿿]/.test(sourceStr);
  const columns = (Array.isArray(rawCandidate.columns) ? rawCandidate.columns : [])
    .slice(0, CLIO_CHART_PROSE_MAX_COLUMNS)
    .map((column) => {
      const col = column && typeof column === "object" ? (column as ClioChartRawCandidateColumn) : null;
      return {
        name: clioChartCleanText(typeof column === "string" ? column : col?.text || col?.name, 40),
        unit: qualitative ? "" : clioChartCleanText(col?.unit, 16),
        lower: !qualitative && col?.lower === true,
      };
    })
    // "Smaller is better" reorders the chart, and a model sets it carelessly
    // (a battery-life column marked smaller-is-better ranks the worst first).
    // It is believed only for the quantities where smaller is better.
    .map((column) => ({ ...column, lower: column.lower && clioChartSmallerIsBetterName(column.name) }));
  const rows = (Array.isArray(rawCandidate.rows) ? rawCandidate.rows : [])
    .map((row) => {
      const rawRow = row && typeof row === "object" ? (row as ClioChartRawCandidateRow) : null;
      return {
        label: clioChartCleanText(rawRow?.label, 48).replace(/^~\s*/, ""),
        aggregate: rawRow?.aggregate === true,
        cells: Array.isArray(rawRow?.cells) ? (rawRow.cells as unknown[]) : [],
      };
    })
    .filter((row) => row.label)
    .slice(0, CLIO_CHART_PROSE_MAX_ROWS);
  if (!columns.length || columns.some((column) => !column.name) || rows.length < 2) return null;

  const anchors: ClioChartProseAnchor[] = [];
  let kept = 0;
  let blanked = 0;
  const units = columns.map(() => new Map<string, number>());
  const grid: Array<Array<string | ClioChartValueParts>> = rows.map((row, rowIndex) =>
    columns.map((_column, columnIndex) => {
      const raw = row.cells[columnIndex];
      const rawObj = typeof raw === "object" && raw ? (raw as ClioChartRawCandidateCell) : null;
      const text = clioChartCleanText(typeof raw === "string" || typeof raw === "number" ? raw : rawObj?.text, 40);
      const quote = rawObj ? String(rawObj.quote || "") : "";
      if (!text) return "";
      if (qualitative) {
        // A mark is the model's reading, so it must point at the words it read.
        const mark = clioChartAsMark(text);
        if (mark) {
          const anchor = clioChartPhraseAnchor("", quote, row.label, source);
          if (!anchor) {
            blanked += 1;
            return "";
          }
          anchors.push({ row: rowIndex, column: columnIndex, quote: anchor });
          kept += 1;
          return mark;
        }
        // One character ("有") is found in almost any text; a phrase has to be
        // long enough to mean the source said it.
        const anchor =
          text.length >= 2 && text.length <= CLIO_CHART_PROSE_PHRASE_MAX && source.folded.includes(clioChartFold(text))
            ? clioChartPhraseAnchor(text, quote, row.label, source)
            : "";
        if (!anchor) {
          blanked += 1;
          return "";
        }
        anchors.push({ row: rowIndex, column: columnIndex, quote: anchor });
        kept += 1;
        return text;
      }
      const parts = clioChartValueParts(text);
      const anchor = parts ? clioChartAnchorFor(parts.value, quote, row.label, source) : "";
      if (!anchor || !parts) {
        blanked += 1;
        return "";
      }
      anchors.push({ row: rowIndex, column: columnIndex, quote: anchor });
      kept += 1;
      const unitCounts = units[columnIndex];
      if (parts.unit && unitCounts) unitCounts.set(parts.unit, (unitCounts.get(parts.unit) || 0) + 1);
      return parts;
    }),
  );

  // One unit per column. When the model gave none and every value carries the
  // same one, it moves into the header. A value written in another unit keeps
  // its unit and is marked uncertain — converting it would be our arithmetic.
  columns.forEach((column, columnIndex) => {
    if (qualitative) return;
    const seen = [...(units[columnIndex]?.keys() ?? [])];
    if (!column.unit && seen.length === 1 && seen[0]) column.unit = seen[0];
  });
  const cellText = (value: string | ClioChartValueParts, columnIndex: number): string => {
    if (!value || typeof value === "string") return value || "";
    const unit = columns[columnIndex]?.unit ?? "";
    const foreign = !!value.unit && value.unit !== unit && value.unit !== "%";
    const body = foreign ? `${value.value}${value.unit}` : value.value;
    return foreign || value.approximate ? `${body} ?` : body;
  };

  const header = (column: { name: string; unit: string; lower: boolean }) => {
    const unit = column.unit ? (zh ? `（${column.unit}）` : ` (${column.unit})`) : "";
    return `${column.name}${unit}${column.lower ? " *" : ""}`;
  };
  const subject = clioChartCleanText(rawCandidate.subject, 24);
  const labelHeader = subject && !columns.some((column) => column.name === subject) ? subject : zh ? "对象" : "Item";
  const lines = [
    `| ${[labelHeader, ...columns.map(header)].join(" | ")} |`,
    `| ${[labelHeader, ...columns].map(() => "---").join(" | ")} |`,
    ...rows.map(
      (row, rowIndex) =>
        `| ${[row.aggregate ? `~ ${row.label}` : row.label, ...(grid[rowIndex] ?? []).map(cellText)].join(" | ")} |`,
    ),
  ];

  const referenceLabel = clioChartCleanText(rawCandidate.reference, 48);
  // A title or reading that states a number the source did not write is our
  // arithmetic speaking; it is dropped rather than shown.
  const title = clioChartCleanText(rawCandidate.title, 60);
  const reading = clioChartCleanText(rawCandidate.reading, 140);
  return {
    markdown: lines.join("\n"),
    kind: qualitative ? "qualitative" : "quantitative",
    title: clioChartNumbersStandInSource(title, source) ? title : "",
    reading: clioChartNumbersStandInSource(reading, source) ? reading : "",
    anchors,
    kept,
    blanked,
    reference: referenceLabel && rows.some((row) => row.label === referenceLabel) ? referenceLabel : "",
  };
}

// A table written "metrics down, objects across" (每人写作时间（小时） | 2 | 1)
// is the transpose of the matrix ClioChart draws. When every row label carries
// a unit and no column header does, the rows are the metrics: turn it round so
// one axis never mixes hours with counts.
export function clioChartOrientForChart(table: ClioChartTable): ClioChartTable {
  if (!table || table.rows.length < 2 || table.columns.length < 1) return table;
  const hasUnit = (text: unknown) => /[（(][^)）]+[)）]\s*\*?\s*$/.test(String(text || ""));
  if (!table.rows.every((row) => hasUnit(row.label)) || table.columns.some((column) => hasUnit(column.text)))
    return table;
  const line = (cells: readonly unknown[]) =>
    `| ${cells.map((cell) => String(cell || "").replace(/\|/g, "/")).join(" | ")} |`;
  const markdown = [
    line(["", ...table.rows.map((row) => row.label)]),
    line(["", ...table.rows].map(() => "---")),
    ...table.columns.map((column, columnIndex) =>
      line([column.name || column.text, ...table.rows.map((row) => row.cells[columnIndex]?.text || "")]),
    ),
  ].join("\n");
  return parseClioChartTable(markdown) || table;
}

// The projection a deck page draws: several metrics across a few objects are
// the matrix (each object as a percentage of the first), otherwise the
// matrix's own suggestion.
export function clioChartDeckProjection(table: ClioChartTable): ClioChartProjection {
  const suggested = clioChartSuggestProjection(table);
  const measured = table.columns.filter(
    (_, columnIndex) =>
      table.rows.filter((row) => {
        const cell = row.cells[columnIndex];
        return cell && cell.value !== null;
      }).length >= 2,
  ).length;
  return suggested === "bars" && measured >= 2 && table.rows.length <= 6 ? "matrix" : suggested;
}

// The projection that answers the matrix's own question. Qualitative is the
// comparison grid; a time axis is a trace; scores are scores; several measured
// metrics across several objects are the matrix; one metric is ranked bars.
export function clioChartSuggestProjection(table: ClioChartTable | null | undefined, kind = ""): ClioChartProjection {
  if (!table) return "bars";
  if (kind === "qualitative" || table.config?.projection === "compare") return "compare";
  const scored = table.rows.some((row) => row.cells.some((cell) => cell.score));
  if (scored && table.rows.every((row) => row.cells.every((cell) => !cell.text || cell.score))) return "score";
  const measuredColumns = table.columns.filter(
    (_, columnIndex) =>
      table.rows.filter((row) => {
        const cell = row.cells[columnIndex];
        return cell && cell.value !== null;
      }).length >= 2,
  ).length;
  const timeLabel =
    /^(?:\d{4}(?:[-/.年]\d{1,2}(?:月)?)?年?|\d{1,2}月|Q[1-4](?:\s*\d{2,4})?|\d{4}\s*Q[1-4]|v?\d+(?:\.\d+)+|第?\d+(?:天|周|月|季|年|期|版))$/i;
  if (table.rows.length >= 3 && measuredColumns >= 1 && table.rows.every((row) => timeLabel.test(row.label.trim())))
    return "trace";
  if (measuredColumns >= 3 && table.rows.length >= 3) return "matrix";
  return "bars";
}

// A ready table from a grounded candidate: the suggested projection and, for a
// prose chart, no percentage column unless the source named a baseline.
export function clioChartTableFromGrounded(grounded: ClioChartGroundedCandidate): ClioChartTable | null {
  const draft = parseClioChartTable(grounded.markdown);
  if (!draft) return null;
  // The matrix states every object as a percentage of the first column. With
  // no baseline named in the source that column is an accident of order, so a
  // prose chart without one ranks the first metric instead.
  const suggested = clioChartSuggestProjection(draft, grounded.kind);
  const projection = suggested === "matrix" && !grounded.reference ? "bars" : suggested;
  const config: string[] = [projection];
  if (grounded.reference) config.push(`reference="${grounded.reference}"`);
  else config.push("percent=none");
  if (projection === "trace" || projection === "compare") config.push("sort=source");
  return parseClioChartTable(`<!-- cliochart: ${config.join(", ")} -->\n\n${grounded.markdown}`);
}

// What the model reads. A long text keeps every paragraph with a number in it
// before anything else, so an article does not lose its data to a character
// limit; the remaining budget is filled in reading order.
export function clioChartPackSource(text: unknown, budget: number = CLIO_CHART_PROSE_SOURCE_BUDGET): string {
  const source = String(text || "").trim();
  if (source.length <= budget) return source;
  const paragraphs = source
    .split(/\n{2,}/)
    .map((paragraph) => paragraph.trim())
    .filter(Boolean);
  const keep = new Set<number>();
  let used = 0;
  const take = (index: number) => {
    const paragraph = paragraphs[index];
    if (paragraph === undefined || keep.has(index) || used + paragraph.length > budget) return;
    keep.add(index);
    used += paragraph.length + 2;
  };
  paragraphs.forEach((paragraph, index) => {
    if (/\d/.test(paragraph)) take(index);
  });
  paragraphs.forEach((_, index) => {
    take(index);
  });
  return [...keep]
    .sort((a, b) => a - b)
    .map((index) => paragraphs[index] ?? "")
    .join("\n\n");
}

export function clioChartParseModelJson(text: unknown): Record<string, unknown> | null {
  const body = String(text || "")
    .replace(/^\s*```(?:json)?\s*/i, "")
    .replace(/```\s*$/i, "")
    .trim();
  const start = body.indexOf("{");
  const end = body.lastIndexOf("}");
  if (start < 0 || end <= start) return null;
  try {
    return JSON.parse(body.slice(start, end + 1)) as Record<string, unknown>;
  } catch {
    return null;
  }
}
