// ClioPaint's palette views: the tool buttons, the line-width radios and the
// magnification options. installClioPaintWindow draws them once into the
// containers the shell markup leaves empty, before the translation pass and the
// system select control run over them, so the labels and the select chrome
// arrive exactly as they did when these lists were joined into the markup.
//
// Pure: the lists come in, the classic markup comes out. What is not drawn
// here: the pattern strip, the layer rows and the popovers are built and keyed
// by the window itself; the text tool's input (.clio-paint-text-input) is a
// typing surface the window creates and removes and never enters a slot (IME
// ruling 2026-11-17); the pictures are canvases.

export interface ClioPaintToolButtonsViewProps {
  tools: readonly string[];
  pressed: string;
  keySuffix: (tool: string) => string;
}

export function ClioPaintToolButtonsView({ tools, pressed, keySuffix }: ClioPaintToolButtonsViewProps) {
  return (
    <>
      {tools.map((tool) => (
        <button
          key={tool}
          class="clio-paint-tool"
          type="button"
          data-clio-paint-tool={tool}
          aria-pressed={tool === pressed ? "true" : "false"}
          data-i18n-aria-label={`clio_paint_tool_${keySuffix(tool)}`}
          aria-label={tool}
        >
          <span class="clio-paint-glyph" data-clio-paint-glyph={tool} aria-hidden="true" />
        </button>
      ))}
    </>
  );
}

export interface ClioPaintWidthButtonsViewProps {
  widths: readonly number[];
  checked: number;
}

// Width 0 is "no border": its label is translated; the others are their number.
export function ClioPaintWidthButtonsView({ widths, checked }: ClioPaintWidthButtonsViewProps) {
  return (
    <>
      {widths.map((width) => (
        // biome-ignore lint/a11y/useSemanticElements: the classic markup's button[role=radio]; its arrow keys and check glyph are the window's, and an input would change both
        <button
          key={width}
          class="clio-paint-width"
          type="button"
          role="radio"
          data-clio-paint-width={String(width)}
          aria-checked={width === checked ? "true" : "false"}
          {...(width
            ? { "aria-label": String(width) }
            : { "data-i18n-aria-label": "clio_paint_width_none_label", "aria-label": "No border" })}
        >
          <i class="clio-paint-width-line" aria-hidden="true" />
        </button>
      ))}
    </>
  );
}

export interface ClioPaintZoomOption {
  value: number;
  label: string;
}

// `selected` is set as the property and `defaultSelected` as well, so the
// markup carries the `selected` attribute the joined option list had
// (rebuild-flow's option list does the same).
export function ClioPaintZoomOptionsView({
  options,
  selected,
}: {
  options: readonly ClioPaintZoomOption[];
  selected: number;
}) {
  return (
    <>
      {options.map((option) => {
        const on = option.value === selected;
        const defaultSelectedProp: { defaultSelected: boolean } = { defaultSelected: on };
        return (
          <option key={option.value} value={String(option.value)} selected={on} {...defaultSelectedProp}>
            {option.label}
          </option>
        );
      })}
    </>
  );
}
