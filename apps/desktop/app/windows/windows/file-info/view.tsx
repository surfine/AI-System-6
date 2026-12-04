// The File Info window's finder-object views: the clipping's provenance and
// quote permission, the alias's target and its two verbs, the Finder Label
// picker and the AI suggestion beside it.
//
// Pure: props in, the classic markup out. The strings (labels, the already
// escaped source/target text, the suggestion sentence) are resolved by
// window.ts; these components only draw them and hand the events back.
//
// What is not drawn here: the identity block, the kind-action row and the
// run-receipt block, which the window still builds element by element. The
// label <select> is the picker's own: the window sets its value after drawing,
// as the classic markup selected the option itself.

export interface ClippingInfoViewProps {
  /** "Source: …" with the captured stamp, escaped as the classic markup was. */
  line: string;
  allowQuoteText: string;
  allowQuote: boolean;
  onAllowQuote: (allowed: boolean) => void;
}

export function ClippingInfoView({ line, allowQuoteText, allowQuote, onAllowQuote }: ClippingInfoViewProps) {
  return (
    <>
      <p class="hint">{line}</p>
      <label for="info-clipping-allow-quote">
        <input
          type="checkbox"
          id="info-clipping-allow-quote"
          checked={allowQuote}
          onChange={(event) => onAllowQuote(Boolean((event.target as HTMLInputElement).checked))}
        />
        {/* The classic template rendered the newline between the box and the
            label as one space; JSX drops that whitespace. */}{" "}
        <span data-i18n="clipping_allow_quote">{allowQuoteText}</span>
      </label>
    </>
  );
}

export interface AliasInfoViewProps {
  /** "Original: …" with the escaped target text. */
  line: string;
  status: string;
  gatedNote: string;
  showLabel: string;
  replaceLabel: string;
  hasTarget: boolean;
  replaceGated: boolean;
  onShow: () => void;
  onReplace: () => void;
}

export function AliasInfoView({
  line,
  status,
  gatedNote,
  showLabel,
  replaceLabel,
  hasTarget,
  replaceGated,
  onShow,
  onReplace,
}: AliasInfoViewProps) {
  return (
    <>
      <p class="hint">{line}</p>
      <p class="hint">{status}</p>
      {gatedNote ? <p class="hint">{gatedNote}</p> : null}
      <div class="button-row">
        <button
          class="btn"
          type="button"
          data-finder-alias-action="show"
          disabled={!hasTarget}
          data-i18n="alias_show_original"
          onClick={onShow}
        >
          {showLabel}
        </button>
        <button
          class="btn"
          type="button"
          data-finder-alias-action="replace"
          disabled={!hasTarget || replaceGated}
          data-i18n="alias_replace_original"
          onClick={onReplace}
        >
          {replaceLabel}
        </button>
      </div>
    </>
  );
}

export interface FinderLabelOption {
  value: string;
  label: string;
}

export interface FinderLabelPickerViewProps {
  labelText: string;
  options: readonly FinderLabelOption[];
  onSelect: (labelId: string) => void;
}

export function FinderLabelPickerView({ labelText, options, onSelect }: FinderLabelPickerViewProps) {
  return (
    <>
      <label for="info-finder-label-select">{labelText}</label>
      <div class="select-wrap">
        <select
          id="info-finder-label-select"
          onChange={(event) => onSelect((event.target as HTMLSelectElement).value || "")}
        >
          {options.map((option) => (
            <option key={option.value || "none"} value={option.value}>
              {option.label}
            </option>
          ))}
        </select>
      </div>
    </>
  );
}

export interface FinderLabelSuggestionViewProps {
  text: string;
  acceptLabel: string;
  onAccept: () => void;
}

// The suggestion line carries a model/user supplied reason. The classic
// template inserted the translated line with html.raw (unescaped); rendering the
// composed string as a text node escapes the reason, which is the safer reading
// of the same plain-text translation.
export function FinderLabelSuggestionView({ text, acceptLabel, onAccept }: FinderLabelSuggestionViewProps) {
  return (
    <>
      <p class="hint">{text}</p>
      <button class="btn mini-btn" type="button" data-finder-label-accept="" onClick={onAccept}>
        {acceptLabel}
      </button>
    </>
  );
}
