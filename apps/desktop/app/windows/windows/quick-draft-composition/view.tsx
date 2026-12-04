// 文字亮室's grain view on the paper: the readout (how much of the text is the
// writer's), the zoom buttons, the canvas at one of three magnifications
// (grain, histogram, FatBits) and the legend.
//
// Pure: props in, the classic markup out. window.ts computes the report and
// every string. What is not drawn here: FatBits' sentence cells are typing
// surfaces (contenteditable, IME and all), so their list stays string markup
// from model.ts and window.ts puts it before the legend after the draw
// (template §4). The brush picker and the canvas note above it are drawn here.

import type { JSX } from "preact";

// A text child that may be empty draws no text node, as the parsed markup did.
const text = (value: string) => value || null;

// The classic markup wrote these inline styles as they are; Preact would
// rewrite a style string through style.cssText (`--a: 1%;`). Set as the
// attribute, the markup stays the one the classic code wrote.
const inlineStyle = (value: string) => (element: Element | null) => element?.setAttribute("style", value);

// An option's value and selection, written as the attributes the classic
// markup had, in its order: Preact sets `value` after the children (and skips
// it when the text already reads the same), and `selected` only as a property.
const optionAttributes = (value: string, selected: boolean) => (element: Element | null) => {
  if (!element) return;
  element.setAttribute("value", value);
  if (selected) element.setAttribute("selected", "");
};

/** One readout entry: `<span><b>bold</b> rest</span>`. */
export interface GrainReadoutItem {
  bold: string;
  rest: string;
}

export interface GrainZoomButton {
  zoom: string;
  label: string;
  balloon: string;
  active: boolean;
}

/** A piece of a grain line: a run of text (with its generation chip), or a chip alone. */
export type GrainPiece = { className: string; text: string; chip: number } | { chip: number };

export interface GrainLine {
  className: string;
  pieces: GrainPiece[];
}

export interface HistogramBar {
  height: number;
  model: number;
  range: string;
}

export interface HistogramChart {
  label: string;
  bars: HistogramBar[];
  summary: string;
}

export interface BrushPicker {
  label: string;
  offLabel: string;
  options: { id: string; label: string; selected: boolean }[];
}

export type GrainCanvas =
  | { kind: "grain"; lines: GrainLine[] }
  | { kind: "histogram"; charts: HistogramChart[]; axis: string }
  | { kind: "fatbits"; empty: string; picker: BrushPicker | null; canvasNote: string };

/** One legend entry: a swatch (by its modifier class) or the generation mark, then the label. */
export type GrainLegendItem = { swatch: string; label: string } | { generation: true; label: string };

export interface GrainViewProps {
  readout: GrainReadoutItem[];
  zoom: GrainZoomButton[];
  note: string;
  canvas: GrainCanvas;
  legend: GrainLegendItem[] | null;
}

function Chip({ generation }: { generation: number | string }) {
  return <i class="quick-draft-grain-generation">{`×${generation}`}</i>;
}

function GrainBody({ lines }: { lines: GrainLine[] }) {
  const children: (string | JSX.Element)[] = [];
  lines.forEach((line, lineIndex) => {
    if (lineIndex) children.push("\n");
    children.push(
      <span key={lineIndex} class={line.className}>
        {line.pieces.map((piece, position) =>
          "className" in piece ? (
            <span key={position} class={piece.className}>
              {text(piece.text)}
              {piece.chip ? <Chip generation={piece.chip} /> : null}
            </span>
          ) : (
            <Chip key={position} generation={piece.chip} />
          ),
        )}
      </span>,
    );
  });
  return <pre class="quick-draft-grain-body">{children}</pre>;
}

function Histogram({ chart }: { chart: HistogramChart }) {
  return (
    <figure class="quick-draft-histogram">
      <figcaption>{text(chart.label)}</figcaption>
      <ol class="quick-draft-histogram-bars">
        {chart.bars.map((bar, position) => (
          <li key={position} class="quick-draft-histogram-bar">
            <span class="quick-draft-histogram-column" ref={inlineStyle(`--grain-bar-height:${bar.height}%`)}>
              {bar.model ? (
                <span class="quick-draft-histogram-model" ref={inlineStyle(`--grain-bar-model:${bar.model}%`)} />
              ) : null}
            </span>
            <span class="quick-draft-histogram-tick">{text(bar.range)}</span>
          </li>
        ))}
      </ol>
      <p class="quick-draft-histogram-summary">{text(chart.summary)}</p>
    </figure>
  );
}

function Picker({ picker }: { picker: BrushPicker }) {
  return (
    <div class="quick-draft-brush-picker">
      <label for="quick-draft-brush-source">{text(picker.label)}</label>
      <div class="select-wrap">
        <select id="quick-draft-brush-source" data-quick-draft-brush-source="">
          <option ref={optionAttributes("", false)}>{text(picker.offLabel)}</option>
          {picker.options.map((option) => (
            <option key={option.id} ref={optionAttributes(option.id, option.selected)}>
              {text(option.label)}
            </option>
          ))}
        </select>
      </div>
    </div>
  );
}

function Canvas({ canvas }: { canvas: GrainCanvas }) {
  if (canvas.kind === "grain") return <GrainBody lines={canvas.lines} />;
  if (canvas.kind === "histogram") {
    return (
      <>
        <div class="quick-draft-histograms">
          {canvas.charts.map((chart) => (
            <Histogram key={chart.label} chart={chart} />
          ))}
        </div>
        <p class="quick-draft-grain-note">{text(canvas.axis)}</p>
      </>
    );
  }
  if (canvas.empty) return <p class="quick-draft-grain-note">{canvas.empty}</p>;
  return (
    <>
      {canvas.picker ? <Picker picker={canvas.picker} /> : null}
      {canvas.canvasNote ? <p class="quick-draft-canvas-note">{canvas.canvasNote}</p> : null}
    </>
  );
}

export function GrainView({ readout, zoom, note, canvas, legend }: GrainViewProps) {
  return (
    <>
      <div class="quick-draft-grain-readout">
        {readout.map((item) => (
          <span key={item.bold + item.rest}>
            <b>{text(item.bold)}</b>
            {` ${item.rest}`}
          </span>
        ))}
        <span class="quick-draft-grain-zoom">
          {zoom.map((button) => (
            <button
              key={button.zoom}
              type="button"
              class={button.active ? "btn mini-btn is-active" : "btn mini-btn"}
              data-quick-draft-grain-zoom={button.zoom}
              aria-pressed={button.active ? "true" : "false"}
              data-balloon-help={button.balloon}
            >
              {text(button.label)}
            </button>
          ))}
        </span>
      </div>
      {note ? <p class="quick-draft-grain-note">{note}</p> : null}
      <Canvas canvas={canvas} />
      {legend ? (
        <div class="quick-draft-grain-legend">
          {legend.map((item) => (
            <span key={item.label}>
              {"swatch" in item ? (
                <i class={`quick-draft-grain-swatch ${item.swatch}`} />
              ) : (
                <i class="quick-draft-grain-generation">×n</i>
              )}
              {text(item.label)}
            </span>
          ))}
        </div>
      ) : null}
    </>
  );
}
