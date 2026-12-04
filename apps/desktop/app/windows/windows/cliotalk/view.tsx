// ClioTalk 代理's Preact views: the mode bar, the strip above the composer, a
// run's card body, the Chooser's 共享文件夹 section, and the three windows the
// one put-back <dialog> shows (放回, the web's file list, 借出文档…). Pure: props
// in, the classic markup out. window.ts resolves every string and the state
// behind it, and draws these with drawInto() into the elements it keeps (the
// bar, the strip, the card's .message-content, the Chooser section, the dialog).
//
// Not drawn here: a run's text blocks are the markdown renderer's output
// (markdownToSystemHtml, the transcript's own content column, as Quick Draft's
// reading pane): the view only places the HTML window.ts hands it. The card's
// frame (article, speaker, .message-content) is the transcript's message markup
// and stays window.ts's. None of these views holds a typing surface; the
// composer (#prompt) is the classic markup's.

import type { ComponentChildren, TargetedMouseEvent } from "preact";

// A text child that may be empty draws no text node, as el(tag, cls, "") left none.
const text = (value: string) => (value ? value : null);
// A class that may be empty draws no class attribute, as el(tag, "") left none.
const cls = (value: string) => value || undefined;

/** 详细…: the button and the line it reveals, hidden again on every draw. */
export interface DetailsToggle {
  label: string;
  detail: string;
  detailClass: string;
  /** Changes on every draw, so the line starts hidden each time, as before. */
  drawn: number;
}

// The boot VM's element shims are plain objects, so `instanceof HTMLElement`
// is false there and the button would stop working inside a contract. Ask for
// the property this toggle flips instead of the class.
const isHidable = (node: Element | null): node is HTMLElement => !!node && "hidden" in node;

function Details({ label, detail, detailClass, drawn }: DetailsToggle) {
  const flip = (event: TargetedMouseEvent<HTMLButtonElement>) => {
    const line = event.currentTarget.nextElementSibling;
    if (isHidable(line)) line.hidden = !line.hidden;
  };
  return (
    <>
      <button key={`b${drawn}`} type="button" class="btn mini-btn" onClick={flip}>
        {text(label)}
      </button>
      <span key={`d${drawn}`} class={detailClass} hidden>
        {text(detail)}
      </span>
    </>
  );
}

export interface SelectOption {
  value: string;
  label: string;
  selected: boolean;
  disabled?: boolean;
}

function Select({
  label,
  options,
  onChange,
}: {
  label: string;
  options: SelectOption[];
  onChange?: (value: string) => void;
}) {
  // Preact leaves `value` off an <option> whose text already reads the same
  // (a model id is also its label): the property reads equal, so the diff
  // skips the attribute. Write it after the patch, like the chooser's picker.
  const writeOptionValues = (picker: HTMLSelectElement | null) => {
    if (!picker) return;
    for (const [index, option] of options.entries()) {
      const node = picker.options[index];
      if (node) node.value = option.value;
    }
  };
  return (
    <div class="select-wrap">
      <select
        aria-label={label}
        ref={writeOptionValues}
        onChange={onChange ? (event) => onChange(event.currentTarget.value) : undefined}
      >
        {options.map((option) => (
          <option value={option.value} selected={option.selected} disabled={option.disabled || undefined}>
            {text(option.label)}
          </option>
        ))}
      </select>
    </div>
  );
}

// ---- The mode bar ------------------------------------------------------------

export interface AgentBarMode {
  label: string;
  checked: boolean;
  onClick: () => void;
}

export interface AgentBarCloud {
  filesLabel: string;
  pickLabel: string;
  onPick: () => void;
  overNote: string;
  allowance: string;
  noAllowanceNote: string;
  sharedNote: string;
  engineLabel: string;
  models: SelectOption[];
  onModel: (value: string) => void;
}

export interface AgentBarHarness {
  folderLabel: string;
  folders: SelectOption[] | null;
  onFolder: (value: string) => void;
  shareLabel: string;
  onShare: () => void;
  lend: { label: string; button: string; onClick: () => void } | null;
  engineLabel: string;
  engines: SelectOption[];
  onEngine: (value: string) => void;
  model: string;
  deskTools: boolean;
  deskToolsLabel: string;
  onDeskTools: (checked: boolean) => void;
  note: string;
  missing: { note: string; details: DetailsToggle } | null;
}

export interface AgentBarViewProps {
  switchLabel: string;
  modes: AgentBarMode[];
  cloud: AgentBarCloud | null;
  harness: AgentBarHarness | null;
}

export function AgentBarView({ switchLabel, modes, cloud, harness }: AgentBarViewProps) {
  return (
    <>
      <div class="clio-agent-modes" role="radiogroup" aria-label={switchLabel}>
        {modes.map((mode) => (
          // biome-ignore lint/a11y/useSemanticElements: the classic mode switch's radio buttons, kept as they were
          <button
            class="btn mini-btn clio-agent-mode-choice"
            type="button"
            role="radio"
            aria-checked={mode.checked ? "true" : "false"}
            onClick={mode.onClick}
          >
            {text(mode.label)}
          </button>
        ))}
      </div>
      {cloud ? <CloudFields {...cloud} /> : harness ? <HarnessFields {...harness} /> : null}
    </>
  );
}

function CloudFields(props: AgentBarCloud) {
  return (
    <>
      <label class="clio-agent-field">
        <span>{text(props.filesLabel)}</span>
        <button class="btn mini-btn" type="button" onClick={props.onPick}>
          {text(props.pickLabel)}
        </button>
      </label>
      {props.overNote ? <span class="clio-agent-note">{props.overNote}</span> : null}
      <span class="clio-agent-model">{text(props.allowance)}</span>
      {props.noAllowanceNote ? <span class="clio-agent-note">{props.noAllowanceNote}</span> : null}
      {props.sharedNote ? <span class="clio-agent-note">{props.sharedNote}</span> : null}
      {props.models.length ? (
        // biome-ignore lint/a11y/noLabelWithoutControl: the label wraps its control (a select or button drawn by a child component), as the classic field did
        <label class="clio-agent-field">
          <span>{text(props.engineLabel)}</span>
          <Select label={props.engineLabel} options={props.models} onChange={props.onModel} />
        </label>
      ) : null}
    </>
  );
}

function HarnessFields(props: AgentBarHarness) {
  return (
    <>
      {/* biome-ignore lint/a11y/noLabelWithoutControl: the label wraps its control (a select or button drawn by a child component), as the classic field did */}
      <label class="clio-agent-field">
        <span>{text(props.folderLabel)}</span>
        {props.folders ? (
          <Select label={props.folderLabel} options={props.folders} onChange={props.onFolder} />
        ) : (
          <button class="btn mini-btn" type="button" onClick={props.onShare}>
            {text(props.shareLabel)}
          </button>
        )}
      </label>
      {props.lend ? (
        <label class="clio-agent-field">
          <span>{text(props.lend.label)}</span>
          <button class="btn mini-btn" type="button" onClick={props.lend.onClick}>
            {text(props.lend.button)}
          </button>
        </label>
      ) : null}
      {/* biome-ignore lint/a11y/noLabelWithoutControl: the label wraps its control (a select or button drawn by a child component), as the classic field did */}
      <label class="clio-agent-field">
        <span>{text(props.engineLabel)}</span>
        <Select label={props.engineLabel} options={props.engines} onChange={props.onEngine} />
      </label>
      <span class="clio-agent-model">{text(props.model)}</span>
      <label class="clio-agent-field">
        <input
          type="checkbox"
          checked={props.deskTools}
          onChange={(event) => props.onDeskTools(event.currentTarget.checked)}
        />
        <span>{text(props.deskToolsLabel)}</span>
      </label>
      {props.note ? <span class="clio-agent-note">{props.note}</span> : null}
      {props.missing ? (
        <span class="clio-agent-note">
          {text(props.missing.note)}
          <Details {...props.missing.details} />
        </span>
      ) : null}
    </>
  );
}

// ---- The strip above the composer -----------------------------------------------

export interface AgentStripViewProps {
  shadowCount: string;
  proposalsCount: string;
  putBack: { label: string; disabled: boolean; onClick: () => void } | null;
  discard: { label: string; onClick: () => void } | null;
  stopHint: string;
}

export function AgentStripView({ shadowCount, proposalsCount, putBack, discard, stopHint }: AgentStripViewProps) {
  return (
    <>
      <span class="clio-agent-shadow-count">{text(shadowCount)}</span>
      {proposalsCount ? <span class="clio-agent-shadow-count">{proposalsCount}</span> : null}
      {putBack ? (
        <button
          class="btn mini-btn clio-agent-putback-link"
          type="button"
          disabled={putBack.disabled}
          onClick={putBack.onClick}
        >
          {text(putBack.label)}
        </button>
      ) : discard ? (
        <button class="btn mini-btn clio-agent-discard-link" type="button" onClick={discard.onClick}>
          {text(discard.label)}
        </button>
      ) : null}
      {stopHint ? <span class="clio-agent-stop-hint">{stopHint}</span> : null}
    </>
  );
}

// ---- A run's card body ------------------------------------------------------

export interface RunPlanStep {
  content: string;
  done: boolean;
  current: boolean;
}

export interface RunLogLine {
  status: string;
  verb: string;
  subject: string;
  /** A refused call: the desk word, and 详细… with the error when there is one. */
  failed: { label: string; details: DetailsToggle | null } | null;
}

export interface ConnectorAsk {
  askId: string;
  title: string;
  args: string;
  argsCut: string;
  /** Allow / Don't allow, while the question waits (or the answer failed). */
  buttons: { label: string; onClick: () => void }[] | null;
  note: string;
}

export interface RunCardViewProps {
  plan: { label: string; tally: string; steps: RunPlanStep[] } | null;
  log: { label: string; lines: RunLogLine[] } | null;
  asks: ConnectorAsk[];
  /** markdownToSystemHtml's output, one block per text the run said. */
  textsHtml: string[];
  usage: string;
  /** The notes under the texts, in order (near cap, notices, proposals). */
  notes: string[];
  /** null: no error; a string (even empty) draws the error line. */
  error: string | null;
  waiting: string;
}

export function RunCardView(props: RunCardViewProps) {
  return (
    <>
      {props.plan ? (
        <div class="clio-agent-plan">
          <div class="clio-agent-plan-head">
            <b>{text(props.plan.label)}</b>
            <span>{text(props.plan.tally)}</span>
          </div>
          <ul class="clio-agent-plan-list">
            {props.plan.steps.map((step) => (
              <li class={step.current ? "is-current" : undefined}>
                <label>
                  <input type="checkbox" disabled checked={step.done} />
                  <span>{text(step.content)}</span>
                </label>
              </li>
            ))}
          </ul>
        </div>
      ) : null}
      {props.log ? (
        <ol class="clio-agent-log" aria-label={props.log.label}>
          {props.log.lines.map((line) => (
            <li class={`clio-agent-log-line is-${line.status}`}>
              <span class="clio-agent-log-verb">{text(line.verb)}</span>
              <span class="clio-agent-log-subject">{text(line.subject)}</span>
              {line.failed ? (
                <span class="clio-agent-log-error">
                  <span>{text(line.failed.label)}</span>
                  {line.failed.details ? <Details {...line.failed.details} /> : null}
                </span>
              ) : null}
            </li>
          ))}
        </ol>
      ) : null}
      {props.asks.map((ask) => (
        <div class="clio-agent-plan clio-agent-connector-ask" data-ask-id={ask.askId}>
          <div class="clio-agent-plan-head">
            <b>{text(ask.title)}</b>
          </div>
          <div class="clio-agent-plan-list">
            {ask.args ? <pre class="clio-agent-log-subject clio-agent-connector-args">{ask.args}</pre> : null}
            {ask.argsCut ? <p class="hint">{ask.argsCut}</p> : null}
            {ask.buttons ? (
              <div class="button-row">
                {ask.buttons.map((button) => (
                  <button class="btn mini-btn" type="button" onClick={button.onClick}>
                    {text(button.label)}
                  </button>
                ))}
              </div>
            ) : null}
            {ask.note ? <p class="clio-agent-note">{ask.note}</p> : null}
          </div>
        </div>
      ))}
      {props.textsHtml.map((html) => (
        <div class="clio-agent-text" dangerouslySetInnerHTML={{ __html: html }} />
      ))}
      {props.usage ? <p class="clio-agent-note clio-agent-usage">{props.usage}</p> : null}
      {props.notes.map((note) => (
        <p class="clio-agent-note">{text(note)}</p>
      ))}
      {props.error !== null ? <p class="clio-agent-error">{text(props.error)}</p> : null}
      {props.waiting ? <p class="clio-agent-waiting">{props.waiting}</p> : null}
    </>
  );
}

// ---- Chooser 「共享文件夹」 ------------------------------------------------------

export interface ChooserFolder {
  name: string;
  path: string;
  available: boolean;
  levelLegend: string;
  levels: { name: string; value: string; label: string; checked: boolean; enabled: boolean; onChange: () => void }[];
  ejectLabel: string;
  onEject: () => void;
}

export interface ChooserFoldersViewProps {
  title: string;
  note: string;
  folders: ChooserFolder[];
  noFolders: string;
  levelLabel: string;
  levels: SelectOption[];
  /** Each draw's count: the new folder's level starts at its default again, as before. */
  drawn: number;
  chooseLabel: string;
  /** The level picked in the select, and the button (disabled while choosing). */
  onChoose: (level: string, button: HTMLButtonElement) => void;
  onClioCode: (() => void) | null;
  missing: { note: string; details: DetailsToggle } | null;
  desktopNote: string;
}

export function ChooserFoldersView(props: ChooserFoldersViewProps) {
  return (
    <>
      <h3 id="chooser-folders-title">{text(props.title)}</h3>
      <p class="hint control-status">{text(props.note)}</p>
      <ul class="chooser-folder-list">
        {props.folders.map((folder) => (
          <li class={`chooser-folder${folder.available ? "" : " is-unavailable"}`}>
            <div class="chooser-folder-head">
              <b>{text(folder.name)}</b>
              <small>{text(folder.path)}</small>
            </div>
            <fieldset class="chooser-folder-levels">
              <legend class="visually-hidden">{text(folder.levelLegend)}</legend>
              {folder.levels.map((level) => (
                <label>
                  <input
                    type="radio"
                    name={level.name}
                    value={level.value}
                    checked={level.checked}
                    disabled={!level.enabled}
                    onChange={level.onChange}
                  />
                  <span>{text(level.label)}</span>
                </label>
              ))}
            </fieldset>
            <button class="btn mini-btn" type="button" onClick={folder.onEject}>
              {text(folder.ejectLabel)}
            </button>
          </li>
        ))}
      </ul>
      {props.noFolders ? <p class="hint control-status">{props.noFolders}</p> : null}
      <div class="button-row">
        <Select key={props.drawn} label={props.levelLabel} options={props.levels} />
        <button
          class="btn"
          type="button"
          onClick={(event) => {
            const button = event.currentTarget;
            const select = button.parentElement?.querySelector("select");
            props.onChoose(select instanceof HTMLSelectElement ? select.value : "", button);
          }}
        >
          {text(props.chooseLabel)}
        </button>
        {props.onClioCode ? (
          <button class="btn" type="button" onClick={props.onClioCode}>
            ClioCode
          </button>
        ) : null}
      </div>
      {props.missing ? (
        <p class="hint control-status">
          {text(props.missing.note)}
          <Details {...props.missing.details} />
        </p>
      ) : null}
      <p class="hint control-status">{text(props.desktopNote)}</p>
    </>
  );
}

// ---- The put-back dialog's windows ----------------------------------------------

function DialogForm({
  title,
  children,
  closeLabel,
}: {
  title: string;
  children: ComponentChildren;
  closeLabel: string | null;
}) {
  return (
    <form class="agent-putback-form" method="dialog">
      <h2 id="agent-putback-title">{text(title)}</h2>
      {children}
      {closeLabel !== null ? (
        <div class="button-row finder-operation-actions">
          {/* biome-ignore lint/a11y/useButtonType: the dialog form's submit (its value closes the dialog), untyped as the classic button was */}
          <button class="btn default" value="close">
            {text(closeLabel)}
          </button>
        </div>
      ) : null}
    </form>
  );
}

export interface ChangePreview {
  name: string;
  /** The hints under the name (unsafe name, unshown reason). */
  hints: string[];
  /** Office or binary: the size line and its note. */
  sizes: { line: string; note: string } | null;
  deleted: string;
  /** The diff, one line each, with its class ("is-added", "is-removed" or ""). */
  diff: { line: string; kind: string }[] | null;
}

function ChangePreviewView({ preview }: { preview: ChangePreview | null }) {
  if (!preview) return null;
  return (
    <>
      <b>{text(preview.name)}</b>
      {preview.hints.map((hint) => (
        <p class="hint">{text(hint)}</p>
      ))}
      {preview.sizes ? (
        <>
          <p>{text(preview.sizes.line)}</p>
          <p class="hint">{text(preview.sizes.note)}</p>
        </>
      ) : preview.deleted ? (
        <p>{preview.deleted}</p>
      ) : preview.diff ? (
        <pre class="agent-putback-diff">
          {preview.diff.map((row) => (
            <span class={cls(row.kind)}>{`${row.line}\n`}</span>
          ))}
        </pre>
      ) : null}
    </>
  );
}

export interface ProposalPreview {
  badge: string;
  title: string;
  reason: string;
  /** scrap / review: the quoted words, then the lines under them. */
  quote: string | null;
  comment: string | null;
  files: string[] | null;
  hints: string[];
}

function ProposalPreviewView({ preview }: { preview: ProposalPreview | null }) {
  if (!preview) return null;
  return (
    <>
      <span class="agent-putback-badge">{text(preview.badge)}</span>
      <b>{text(preview.title)}</b>
      {preview.reason ? <p class="agent-proposal-reason">{preview.reason}</p> : null}
      {preview.quote !== null ? <pre class="agent-proposal-quote">{text(preview.quote)}</pre> : null}
      {preview.comment !== null ? <p>{text(preview.comment)}</p> : null}
      {preview.files !== null ? (
        <ul class="agent-proposal-files">
          {preview.files.map((file) => (
            <li>{text(file)}</li>
          ))}
        </ul>
      ) : null}
      {preview.hints.map((hint) => (
        <p class="hint">{text(hint)}</p>
      ))}
    </>
  );
}

export interface PutBackTab {
  label: string;
  active: boolean;
  onClick: () => void;
}

export interface PutBackFileRow {
  focused: boolean;
  checked: boolean;
  disabled: boolean;
  onCheck: (checked: boolean) => void;
  name: string;
  onFocus: () => void;
  badge: string;
  badgeKind: string;
  unshown: string;
}

export interface PutBackProposalRow {
  focused: boolean;
  title: string;
  onFocus: () => void;
  badge: string;
  /** The proposal kind; an id-less kind draws `is-undefined`, as before. */
  kind: string | undefined;
  status: string;
}

export interface PutBackViewProps {
  title: string;
  tabsLabel: string;
  tabs: PutBackTab[];
  proposals: {
    listLabel: string;
    rows: PutBackProposalRow[];
    none: string;
    dropped: string;
    preview: ProposalPreview | null;
    decide: { accept: string; discard: string; busy: boolean; onAccept: () => void; onDiscard: () => void } | null;
    closeLabel: string;
  } | null;
  files: {
    listLabel: string;
    rows: PutBackFileRow[];
    nothing: string;
    preview: ChangePreview | null;
    report: {
      applied: string;
      conflicts: { text: string; overwrite: string; onOverwrite: () => void }[];
      lines: string[];
    } | null;
    discardLabel: string;
    onDiscard: () => void;
    selectedLabel: string;
    onSelected: () => void;
    allLabel: string;
    onAll: () => void;
    closeLabel: string;
  } | null;
}

export function PutBackView({ title, tabsLabel, tabs, proposals, files }: PutBackViewProps) {
  return (
    <DialogForm title={title} closeLabel={proposals ? proposals.closeLabel : null}>
      <div class="agent-putback-tabs" role="tablist" aria-label={tabsLabel}>
        {tabs.map((tab) => (
          <button
            class={tab.active ? "is-active" : undefined}
            type="button"
            role="tab"
            aria-selected={tab.active ? "true" : "false"}
            // Roving tab stops, like every other tablist on the desk: the
            // dialog mounts after the shared behaviors walked the document,
            // so the selected tab carries the stop at render time.
            tabindex={tab.active ? 0 : -1}
            onClick={tab.onClick}
          >
            {text(tab.label)}
          </button>
        ))}
      </div>
      {proposals ? (
        <div class="agent-putback-columns">
          <ul class="agent-putback-list" aria-label={proposals.listLabel}>
            {proposals.rows.map((row) => (
              <li class={row.focused ? "is-focused" : undefined}>
                <label>
                  <button class="agent-putback-name" type="button" onClick={row.onFocus}>
                    {text(row.title)}
                  </button>
                  <span class={`agent-putback-badge is-${row.kind}`}>{text(row.badge)}</span>
                </label>
                {row.status ? <span class="agent-proposal-status">{row.status}</span> : null}
              </li>
            ))}
            {proposals.none ? <li class="hint">{proposals.none}</li> : null}
            {proposals.dropped ? <li class="hint">{proposals.dropped}</li> : null}
          </ul>
          <div class="agent-putback-preview">
            <ProposalPreviewView preview={proposals.preview} />
            {proposals.decide ? (
              <div class="button-row">
                <button
                  class="btn default"
                  type="button"
                  disabled={proposals.decide.busy}
                  onClick={proposals.decide.onAccept}
                >
                  {text(proposals.decide.accept)}
                </button>
                <button class="btn" type="button" disabled={proposals.decide.busy} onClick={proposals.decide.onDiscard}>
                  {text(proposals.decide.discard)}
                </button>
              </div>
            ) : null}
          </div>
        </div>
      ) : null}
      {files ? (
        <>
          <div class="agent-putback-columns">
            <ul class="agent-putback-list" aria-label={files.listLabel}>
              {files.rows.map((row) => (
                <li class={row.focused ? "is-focused" : undefined}>
                  <label>
                    <input
                      type="checkbox"
                      checked={row.checked}
                      disabled={row.disabled}
                      onChange={(event) => row.onCheck(event.currentTarget.checked)}
                    />
                    <button class="agent-putback-name" type="button" onClick={row.onFocus}>
                      {text(row.name)}
                    </button>
                    <span class={`agent-putback-badge is-${row.badgeKind}`}>{text(row.badge)}</span>
                    {row.unshown ? <span class="hint">{row.unshown}</span> : null}
                  </label>
                </li>
              ))}
              {files.nothing ? <li class="hint">{files.nothing}</li> : null}
            </ul>
            <div class="agent-putback-preview">
              <ChangePreviewView preview={files.preview} />
            </div>
          </div>
          {files.report ? (
            <div class="agent-putback-report">
              <p>{text(files.report.applied)}</p>
              {files.report.conflicts.map((conflict) => (
                <p class="agent-putback-conflict">
                  <span>{text(conflict.text)}</span>
                  <button class="btn mini-btn" type="button" onClick={conflict.onOverwrite}>
                    {text(conflict.overwrite)}
                  </button>
                </p>
              ))}
              {files.report.lines.map((line) => (
                <p>{text(line)}</p>
              ))}
            </div>
          ) : null}
          <div class="button-row finder-operation-actions">
            <button class="btn" type="button" onClick={files.onDiscard}>
              {text(files.discardLabel)}
            </button>
            <button class="btn" type="button" onClick={files.onSelected}>
              {text(files.selectedLabel)}
            </button>
            <button class="btn default" type="button" onClick={files.onAll}>
              {text(files.allLabel)}
            </button>
            {/* biome-ignore lint/a11y/useButtonType: the dialog form's submit (its value closes the dialog), untyped as the classic button was */}
            <button class="btn" value="close">
              {text(files.closeLabel)}
            </button>
          </div>
        </>
      ) : null}
    </DialogForm>
  );
}

/** A file row of the web's file list or of 借出文档…: a box, the name, its size. */
export interface PickRow {
  checked: boolean;
  disabled?: boolean;
  onCheck: (checked: boolean) => void;
  name: string;
  size: string;
}

function PickList({ label, rows, nothing }: { label: string; rows: PickRow[]; nothing: string }) {
  return (
    <ul class="agent-putback-list" aria-label={label}>
      {rows.map((row) => (
        <li>
          <label>
            <input
              type="checkbox"
              checked={row.checked}
              disabled={row.disabled || undefined}
              onChange={(event) => row.onCheck(event.currentTarget.checked)}
            />
            <span class="agent-putback-name">{text(row.name)}</span>
            <span class="agent-putback-badge is-size">{text(row.size)}</span>
          </label>
        </li>
      ))}
      {nothing ? <li class="hint">{nothing}</li> : null}
    </ul>
  );
}

export interface FilePickerViewProps {
  title: string;
  rows: PickRow[];
  nothing: string;
  summary: string;
  caps: string;
  over: string;
  note: string;
  closeLabel: string;
}

export function FilePickerView(props: FilePickerViewProps) {
  return (
    <DialogForm title={props.title} closeLabel={props.closeLabel}>
      <div class="agent-putback-columns">
        <PickList label={props.title} rows={props.rows} nothing={props.nothing} />
        <div class="agent-putback-preview" aria-live="polite">
          <b>{text(props.summary)}</b>
          {props.caps ? <p>{props.caps}</p> : null}
          {props.over ? <p class="clio-agent-error">{props.over}</p> : null}
          <p class="hint">{text(props.note)}</p>
        </div>
      </div>
    </DialogForm>
  );
}

export interface LendPickerViewProps {
  title: string;
  rows: PickRow[];
  nothing: string;
  note: string;
  limit: string;
  full: boolean;
  closeLabel: string;
}

export function LendPickerView(props: LendPickerViewProps) {
  return (
    <DialogForm title={props.title} closeLabel={props.closeLabel}>
      <div class="agent-putback-columns">
        <PickList label={props.title} rows={props.rows} nothing={props.nothing} />
        <div class="agent-putback-preview" aria-live="polite">
          <p class="hint">{text(props.note)}</p>
          <p class="clio-agent-error" hidden={!props.full}>
            {text(props.limit)}
          </p>
        </div>
      </div>
    </DialogForm>
  );
}
