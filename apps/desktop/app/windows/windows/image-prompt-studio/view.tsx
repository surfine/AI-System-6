// Image Prompt Studio's drawn views: the aspect and style choices, the
// reference well, the plate, the action row, the universal list and the
// history. Pure; the window passes the words and the state and keeps every
// listener's work.
//
// What is not here is the window's typing surfaces: the idea and title fields
// and the two prompt boxes sit between these slots as the window's own
// elements, never inside one (IME ruling 2026-11-17). Radio inputs are drawn
// with their initial choice only (defaultChecked); the choice lives in the DOM
// from then on and is never a prop, so a repaint cannot undo it.

import { IPS_ASPECTS, type IpsUniversalRow } from "./model.ts";

export function IpsAspectOptionsView() {
  return (
    <>
      {IPS_ASPECTS.map((ratio, index) => (
        <label class="ips-aspect">
          <input type="radio" name="ips-aspect" value={ratio} defaultChecked={index === 0} />
          <span class="ips-aspect-glyph" data-ratio={ratio} aria-hidden="true" />
          <span class="ips-aspect-label">{ratio}</span>
        </label>
      ))}
    </>
  );
}

export function IpsStyleRadiosView() {
  return (
    <>
      <label class="ips-radio">
        <input type="radio" name="ips-style" value="default" defaultChecked />
        <span data-i18n="ips_style_default">Default</span>
      </label>
      <label class="ips-radio">
        <input type="radio" name="ips-style" value="photographic" />
        <span data-i18n="ips_style_photographic">Photographic</span>
      </label>
    </>
  );
}

export interface IpsWellViewProps {
  attached: boolean;
  dataUrl: string;
  /** The hint's translation key while nothing is attached. */
  hintKey: string;
  /** The words shown: the file name while attached, the hint otherwise. */
  text: string;
  onChoose: () => void;
  onRemove: () => void;
}

export function IpsWellView({ attached, dataUrl, hintKey, text, onChoose, onRemove }: IpsWellViewProps) {
  return (
    <>
      {/* a fresh image per state: Preact would write src="" to take a source off */}
      <img
        key={attached ? "attached" : "empty"}
        class="ips-well-thumb"
        id="ips-well-thumb"
        alt=""
        hidden={!attached}
        src={attached ? dataUrl : undefined}
      />
      {/* keyed by what it says: the translation pass rewrites this cell's text behind Preact's back */}
      <span
        key={attached ? `file:${text}` : hintKey}
        class="ips-well-text"
        id="ips-well-text"
        data-i18n={attached ? undefined : hintKey}
      >
        {text}
      </span>
      <button class="btn" type="button" id="ips-ref" data-i18n="ips_ref_choose" hidden={attached} onClick={onChoose}>
        Choose…
      </button>
      <button
        class="btn"
        type="button"
        id="ips-ref-remove"
        data-i18n="ips_ref_remove"
        hidden={!attached}
        onClick={onRemove}
      >
        Remove
      </button>
    </>
  );
}

export interface IpsPlateViewProps {
  aspect: string;
  title: string;
  hasReference: boolean;
  note: string;
}

export function IpsPlateView({ aspect, title, hasReference, note }: IpsPlateViewProps) {
  return (
    <>
      <div class="ips-plate" id="ips-plate" data-ratio={aspect} aria-hidden="true">
        <span class="ips-plate-title" id="ips-plate-title" hidden={!title}>
          {title || null}
        </span>
        <span class="ips-plate-ref" id="ips-plate-ref" data-i18n="ips_ref_label" hidden={!hasReference}>
          Reference image
        </span>
      </div>
      <figcaption class="ips-plate-note" id="ips-plate-note">
        {note}
      </figcaption>
    </>
  );
}

export interface IpsActionsViewProps {
  busy: boolean;
  /** Only a storyboard shot opens the studio with a way back. */
  putBackHidden: boolean;
  putBackDisabled: boolean;
  /** The balloon's reason key while the way back is greyed. */
  putBackReason: string;
  onSideAsk: () => void;
  onPutBack: () => void;
  onCancel: () => void;
  onGenerate: () => void;
}

export function IpsActionsView({
  busy,
  putBackHidden,
  putBackDisabled,
  putBackReason,
  onSideAsk,
  onPutBack,
  onCancel,
  onGenerate,
}: IpsActionsViewProps) {
  return (
    <>
      <button class="btn" type="button" id="ips-sideask" data-i18n="ips_sideask" onClick={onSideAsk}>
        Ask SideAsk
      </button>
      <button
        class="btn"
        type="button"
        id="ips-put-back"
        data-i18n="ips_put_back"
        hidden={putBackHidden}
        disabled={putBackDisabled}
        data-balloon-help-disabled={putBackReason || undefined}
        onClick={onPutBack}
      >
        Put Back in Shot…
      </button>
      <span class="spacer" />
      <button class="btn" type="button" id="ips-cancel" data-i18n="ips_cancel" hidden={!busy} onClick={onCancel}>
        Cancel
      </button>
      <button
        class="btn default"
        type="button"
        id="ips-go"
        data-i18n="ips_generate"
        data-balloon-help="balloon_ips_generate"
        disabled={busy}
        onClick={onGenerate}
      >
        Write Prompt
      </button>
    </>
  );
}

export function IpsUniversalView({ rows }: { rows: IpsUniversalRow[] }) {
  return (
    <>
      {rows.map((row) => (
        <>
          <dt>{row.term || null}</dt>
          <dd class={row.loose ? "is-loose" : undefined}>{row.text || null}</dd>
        </>
      ))}
    </>
  );
}

export interface IpsHistoryRow {
  idea: string;
  /** The title tooltip: the whole idea. */
  title: string;
  ratio: string;
  time: string;
  onRestore: () => void;
}

export function IpsHistoryView({ rows, emptyText }: { rows: IpsHistoryRow[]; emptyText: string }) {
  if (!rows.length) {
    // The key as well as the text: this row is drawn once and then only
    // re-read, so without the attribute the language sweep cannot reach it.
    return (
      <li class="ips-history-empty" data-i18n="ips_history_empty">
        {emptyText}
      </li>
    );
  }
  return (
    <>
      {rows.map((row) => (
        <li>
          <button type="button" class="ips-history-item" title={row.title} onClick={row.onRestore}>
            <span class="ips-aspect-glyph" data-ratio={row.ratio} aria-hidden="true" />
            <span class="ips-history-idea">{row.idea}</span>
            <span class="ips-history-time">{row.time || null}</span>
          </button>
        </li>
      ))}
    </>
  );
}
