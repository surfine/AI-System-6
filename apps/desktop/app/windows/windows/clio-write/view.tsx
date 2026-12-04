// ClioWrite's Preact views: the chrome around the document, not the document.
// Pure: props in, the classic markup out. window.ts resolves every string and
// draws these with drawInto(); the slots (the empty state, the page strip, a
// pop-up menu, the alert layer, a fonts panel's body) are elements it builds.
//
// Not drawn here (typing surfaces, IME ruling 2026-11-17): the document itself
// (the Quire layout root, contenteditable, its composition path, the page
// view's layout and the caret), the comments panel (its composer and reply
// textareas sit among the threads it lists) and the windoid frame that holds
// it. Those stay the elements window.ts builds by hand.

// A text child that may be empty draws no text node, as textContent = "" left none.
const text = (value: string) => value || null;

/** The empty window: what ClioWrite is, before a document is open. */
export interface ClioWriteEmptyViewProps {
  title: string;
  body: string;
}

export function ClioWriteEmptyView({ title, body }: ClioWriteEmptyViewProps) {
  return (
    <>
      <b>{text(title)}</b>
      <p>{text(body)}</p>
    </>
  );
}

/** N2b/N2c: the page view's strip — pages, paper, margins, orientation, the
 * substituted fonts, then 打印… and the ⌘. close. A title the strip never set
 * is undefined (no attribute); the fonts note keeps the last title it had. */
export interface PageStripViewProps {
  count: string;
  paper: string;
  margins: string;
  marginsTitle?: string | undefined;
  orient: string;
  fonts: string;
  fontsHidden: boolean;
  fontsTitle?: string | undefined;
  printLabel: string;
  printHint?: string | undefined;
  closeLabel: string;
  closeHint?: string | undefined;
  onPrint?: (() => void) | undefined;
  onClose?: (() => void) | undefined;
}

export function PageStripView(props: PageStripViewProps) {
  return (
    <>
      <span class="cw-page-count">{text(props.count)}</span>
      <span class="cw-page-paper">{text(props.paper)}</span>
      <span class="cw-page-margins" title={props.marginsTitle}>
        {text(props.margins)}
      </span>
      <span class="cw-page-orient">{text(props.orient)}</span>
      <span class="cw-page-fonts" hidden={props.fontsHidden} title={props.fontsTitle}>
        {text(props.fonts)}
      </span>
      <span class="cw-pagebar-actions">
        <button type="button" class="btn cw-pagebar-print" title={props.printHint} onClick={props.onPrint}>
          {text(props.printLabel)}
        </button>
        <button type="button" class="btn cw-pagebar-close" title={props.closeHint} onClick={props.onClose}>
          {text(props.closeLabel)}
        </button>
      </span>
    </>
  );
}

/** One row of a pop-up menu (the M1/M2 pattern), or a separator. */
export type PopMenuItem =
  | { separator: true }
  | {
      separator?: false | undefined;
      id: string;
      label: string;
      checked?: boolean | undefined;
      enabled?: boolean | undefined;
      reason?: string | undefined;
      shortcut?: string | undefined;
    };

export interface PopMenuItemsViewProps {
  items: PopMenuItem[];
  onChoose: (index: number) => void;
}

// The caret stays in the document while a pop-up is chosen from.
const keepCaret = (event: MouseEvent) => event.preventDefault();

export function PopMenuItemsView({ items, onChoose }: PopMenuItemsViewProps) {
  return (
    <>
      {items.map((item, index) => {
        if (item.separator) return <hr key={index} />;
        const disabled = item.enabled === false;
        const className = [item.checked ? "is-checked" : "", disabled ? "is-disabled" : ""].filter(Boolean).join(" ");
        return (
          // biome-ignore lint/a11y/useAriaPropsSupportedByRole: the role is menuitemcheckbox whenever aria-checked is set, as the classic row was
          <button
            key={index}
            type="button"
            role={item.checked !== undefined ? "menuitemcheckbox" : "menuitem"}
            class={className || undefined}
            data-menu-command={item.id}
            aria-checked={item.checked !== undefined ? (item.checked ? "true" : "false") : undefined}
            aria-disabled={disabled ? "true" : undefined}
            onMouseDown={keepCaret}
            onClick={() => onChoose(index)}
          >
            <span class="cw-menu-label">
              {text(item.label)}
              {disabled && item.reason ? <small>{item.reason}</small> : null}
            </span>
            {item.shortcut ? <kbd>{item.shortcut}</kbd> : null}
          </button>
        );
      })}
    </>
  );
}

/** One half of the first-save list: its heading line and up to six items (the last may say how many more). */
export interface FirstSaveGroup {
  heading: string;
  lines: string[];
}

export interface FirstSaveAlertViewProps {
  titleId: string;
  title: string;
  converted: FirstSaveGroup | null;
  lost: FirstSaveGroup | null;
  note: string;
  cancelLabel: string;
  saveLabel: string;
  onClick: (event: MouseEvent) => void;
  onKeyDown: (event: KeyboardEvent) => void;
}

function FirstSaveGroupView({ group }: { group: FirstSaveGroup | null }) {
  if (!group) return null;
  return (
    <>
      <p>{text(group.heading)}</p>
      <ul>
        {group.lines.map((line, index) => (
          <li key={index}>{text(line)}</li>
        ))}
      </ul>
    </>
  );
}

/** The first-save list: what this save converts or leaves out, Cancel first. */
export function FirstSaveAlertView(props: FirstSaveAlertViewProps) {
  return (
    <div
      class="cw-alert"
      role="alertdialog"
      aria-modal="true"
      aria-labelledby={props.titleId}
      onClick={props.onClick}
      onKeyDown={props.onKeyDown}
    >
      <div class="cw-alert-in">
        <b id={props.titleId}>{text(props.title)}</b>
        <FirstSaveGroupView group={props.converted} />
        <FirstSaveGroupView group={props.lost} />
        <p class="cw-alert-note">{text(props.note)}</p>
        <div class="cw-alert-row">
          <button type="button" class="btn default" data-choice="cancel">
            {text(props.cancelLabel)}
          </button>
          <button type="button" class="btn" data-choice="save">
            {text(props.saveLabel)}
          </button>
        </div>
      </div>
    </div>
  );
}

/** N12: the substituted fonts, as the 字体 panel and the windoid list them. */
export interface FontsListViewProps {
  summary: string;
  rows: string[];
}

export function FontsListView({ summary, rows }: FontsListViewProps) {
  return (
    <>
      <p class="windoid-note">{text(summary)}</p>
      <ul class="windoid-threads cw-fonts-list">
        {rows.map((row, index) => (
          <li key={index} class="windoid-thread cw-fonts-row">
            {text(row)}
          </li>
        ))}
      </ul>
    </>
  );
}

/** A panel with nothing to list. */
export function PanelEmptyView({ text: value }: { text: string }) {
  return <p class="windoid-empty">{text(value)}</p>;
}
