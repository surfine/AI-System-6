// Quick Draft 听稿 (Listen): the teleprompter on the paper, the findings
// section under the ELI5 bar, and one finding's pending fix.
//
// Pure: props in, the classic markup out. window.ts resolves every string
// (translations, voice names, the finding labels) and draws these with a new
// drawing each time, as the innerHTML they replace did: syncQuickDraftListenBeatUi
// toggles the beat classes and rewrites the button labels by hand between
// draws, so a reconciled node would keep a stale label. Events stay on the
// paper and the findings section (delegated listeners), so nothing here
// carries a handler.
//
// What is not drawn here: the partner's one-line note (an <input> the partner
// types into, IME and all) stays string markup from model.ts and is put at the
// end of the list by window.ts (template §4).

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

const unavailable = (supported: boolean): Record<string, string | boolean> =>
  supported ? {} : { disabled: true, "data-balloon-help-disabled": "quick_draft_listen_no_voice" };

export function ListenEmptyView({ message }: { message: string }) {
  return (
    <div class="draft-desk-listen">
      <p class="draft-desk-listen-empty">{text(message)}</p>
    </div>
  );
}

export interface ListenBeatRow {
  index: number;
  className: string;
  text: string;
}

export interface ListenOptionRow {
  value: string;
  label: string;
  selected: boolean;
}

export interface ListenViewProps {
  beats: ListenBeatRow[];
  supported: boolean;
  rehearseSupported: boolean;
  backLabel: string;
  toggleLabel: string;
  progressLabel: string;
  beatCount: number;
  currentBeat: number;
  position: number;
  rateLabel: string;
  rates: ListenOptionRow[];
  voiceLabel: string;
  voices: ListenOptionRow[];
  rehearseLabel: string;
  lostLabel: string;
}

function Options({ rows }: { rows: ListenOptionRow[] }) {
  return (
    <>
      {rows.map((row) => (
        <option key={row.value} ref={optionAttributes(row.value, row.selected)}>
          {text(row.label)}
        </option>
      ))}
    </>
  );
}

export function ListenView(props: ListenViewProps) {
  return (
    <div class="draft-desk-listen">
      <div class="draft-desk-listen-beats">
        {props.beats.map((beat) => (
          <p key={beat.index} class={beat.className} data-quick-draft-listen-beat={String(beat.index)}>
            {text(beat.text)}
          </p>
        ))}
      </div>
      <div class="draft-desk-listen-transport">
        <button class="btn mini-btn" type="button" data-quick-draft-listen-back="" {...unavailable(props.supported)}>
          {text(props.backLabel)}
        </button>
        <button
          class="btn mini-btn default"
          type="button"
          data-quick-draft-listen-toggle=""
          {...unavailable(props.supported)}
        >
          {text(props.toggleLabel)}
        </button>
        <div
          class="system-track draft-desk-listen-progress"
          role="slider"
          tabIndex={0}
          data-quick-draft-listen-progress=""
          aria-label={props.progressLabel}
          aria-valuemin={1}
          aria-valuemax={props.beatCount}
          aria-valuenow={props.currentBeat + 1}
          ref={inlineStyle(`--system-track-position:${props.position}%`)}
        >
          <div class="system-track-fill" />
          <div class="system-track-thumb" />
        </div>
        <span class="select-wrap select-wrap-inline draft-desk-listen-rate">
          <select data-quick-draft-listen-rate="" aria-label={props.rateLabel}>
            <Options rows={props.rates} />
          </select>
        </span>
        {props.voices.length ? (
          <span class="select-wrap select-wrap-inline draft-desk-listen-voice">
            <select data-quick-draft-listen-voice="" aria-label={props.voiceLabel}>
              <Options rows={props.voices} />
            </select>
          </span>
        ) : null}
        <button
          class="btn mini-btn"
          type="button"
          data-quick-draft-listen-rehearse=""
          {...unavailable(props.rehearseSupported)}
        >
          {text(props.rehearseLabel)}
        </button>
        <button class="btn mini-btn" type="button" data-quick-draft-listen-lost="">
          {text(props.lostLabel)}
        </button>
      </div>
    </div>
  );
}

// ---- findings ---------------------------------------------------------------

export interface FindingAction {
  /** The data attribute that names the verb, e.g. data-quick-draft-finding-jump. */
  attribute: string;
  value: string;
  label: string;
  primary?: boolean;
  /** The visual-dependence exits also carry the finding's index. */
  visualIndex?: string;
}

export interface FindingRow {
  index: number;
  label: string;
  quote: string;
  /** null when the row is not a spoken rewording (an empty one still draws its paragraph). */
  spoken: string | null;
  why: string;
  change: string;
  actions: FindingAction[];
}

export interface FindingsViewProps {
  title: string;
  praiseLabel: string;
  staleNote: string;
  keepLabel: string;
  keep: string[];
  rows: FindingRow[];
}

function ActionButton({ action }: { action: FindingAction }) {
  const attributes: Record<string, string> = { [action.attribute]: action.value };
  if (action.visualIndex !== undefined) attributes["data-quick-draft-visual-index"] = action.visualIndex;
  return (
    <button class={action.primary ? "btn mini-btn default" : "btn mini-btn"} type="button" {...attributes}>
      {text(action.label)}
    </button>
  );
}

export function FindingsView(props: FindingsViewProps) {
  return (
    <>
      <div class="draft-desk-region-head">
        <b>{text(props.title)}</b>
        <button class="btn mini-btn" type="button" data-quick-draft-finding-praise="">
          {text(props.praiseLabel)}
        </button>
      </div>
      {props.staleNote ? <p class="draft-desk-findings-stale">{props.staleNote}</p> : null}
      <ol class="draft-desk-finding-list">
        {props.keep.map((item, position) => (
          <li key={`keep-${position}`} class="draft-desk-finding-row draft-desk-finding-kept">
            <span class="draft-desk-finding-type">{text(props.keepLabel)}</span>
            <blockquote class="draft-desk-finding-quote">{text(item)}</blockquote>
          </li>
        ))}
        {props.rows.map((row) => (
          <li key={`finding-${row.index}`} class="draft-desk-finding-row" data-quick-draft-finding={String(row.index)}>
            <span class="draft-desk-finding-type">{text(row.label)}</span>
            <blockquote class="draft-desk-finding-quote">{text(row.quote)}</blockquote>
            {row.spoken !== null ? <p class="draft-desk-finding-spoken">{text(row.spoken)}</p> : null}
            {row.why ? <p class="draft-desk-finding-why">{row.why}</p> : null}
            {row.change ? <p class="draft-desk-finding-change">{row.change}</p> : null}
            <span class="draft-desk-finding-actions">
              {row.actions.map((action) => (
                <ActionButton key={`${action.attribute}:${action.value}`} action={action} />
              ))}
            </span>
            <div class="draft-desk-fix-diff" data-quick-draft-fix-diff="" hidden />
          </li>
        ))}
      </ol>
    </>
  );
}

export interface FixDiffViewProps {
  index: number;
  original: string;
  /** The candidate as runs: changed runs are marked, adjacent plain runs already merged. */
  candidate: { text: string; changed: boolean }[];
  adoptLabel: string;
  editLabel: string;
  keepLabel: string;
}

export function FixDiffView(props: FixDiffViewProps) {
  const index = String(props.index);
  return (
    <>
      <p class="draft-desk-fix-original">{text(props.original)}</p>
      <p class="draft-desk-fix-candidate">
        {props.candidate.map((run, position) =>
          run.changed ? (
            <mark key={position} class="draft-desk-fix-changed">
              {text(run.text)}
            </mark>
          ) : (
            text(run.text)
          ),
        )}
      </p>
      <span class="draft-desk-finding-actions">
        <button class="btn mini-btn default" type="button" data-quick-draft-fix-adopt={index}>
          {text(props.adoptLabel)}
        </button>
        <button class="btn mini-btn" type="button" data-quick-draft-fix-edit={index}>
          {text(props.editLabel)}
        </button>
        <button class="btn mini-btn" type="button" data-quick-draft-fix-keep={index}>
          {text(props.keepLabel)}
        </button>
      </span>
    </>
  );
}
