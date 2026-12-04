// The ClioTalk shell's Preact views: the sidebar's recent list, a task's cards
// (plan, question, permission, the hand-over reckoning, a follow-up), the
// queue under a running turn, the progress panel's lists, a revised document
// in the panel and its file card in the thread, and ClioWork's list, picks,
// suggestions and job. Pure: props in, the classic markup out. window.ts
// resolves every string and draws these with drawInto() into the elements it
// keeps (each one built once, as before).
//
// Not drawn here (typing surfaces, IME ruling 2026-11-17): the composer
// (#prompt, the classic markup's, moved into .clio-main), ClioWork's prompt
// (textarea.cw-prompt) and the sidebar's search field (.cl-search input). Their
// containers and the window's skeleton (sidebar rows, thread head, strip, the
// panel's head and foot, the empty note, the model menu) stay the elements
// window.ts builds once and keeps handles to; the desk's translation pass
// relabels their keyed words. A reply in the panel is the transcript's own
// text, drawn by the markdown renderer (or as written); window.ts keeps it.
//
// A label is { text, i18n? }: with i18n it carries data-i18n, so the desk's
// translation pass relabels it on a language switch, as say() left it. The
// pass writes the element's text itself, so a keyed element is keyed by its
// label key and the language: a new key or a new language draws a new element
// rather than writing into a text node the pass already replaced.

import type { TargetedEvent, TargetedMouseEvent } from "preact";
import { h } from "preact";
import { ICON_SVG, ICONS } from "./model.ts";

export interface Label {
  text: string;
  i18n?: string;
}

// A text child that may be empty draws no text node, as textContent = "" left none.
const text = (value: string | null | undefined): string | null => (value ? value : null);
const keyOf = (label: Label | null | undefined, lang: string) => (label?.i18n ? `${label.i18n}|${lang}` : undefined);

// ---- Icons ------------------------------------------------------------------

/** One of the shell's line icons, attribute for attribute as icon() builds it. */
export function ShellIcon({ name }: { name: string }) {
  return h(
    "svg",
    Object.fromEntries(ICON_SVG),
    (ICONS[name] || []).map(([tag, attrs]) => h(tag, Object.fromEntries(attrs))),
  );
}

// ---- The recent list ----------------------------------------------------------

export interface RecentRow {
  id: string;
  name: string;
  selected: boolean;
  onClick: (event: TargetedMouseEvent<HTMLButtonElement>) => void;
}

export function RecentListView({ rows, empty }: { rows: RecentRow[]; empty: Label & { i18n: string } }) {
  if (!rows.length) {
    return (
      <div key={empty.i18n} class="cl-recent-empty" data-i18n={empty.i18n}>
        {text(empty.text)}
      </div>
    );
  }
  return (
    <>
      {rows.map((row) => (
        <button
          class={row.selected ? "cl-recent is-sel" : "cl-recent"}
          type="button"
          title={row.name}
          data-chat-file-id={row.id}
          aria-current={row.selected ? "true" : undefined}
          onClick={row.onClick}
        >
          <span class="cl-recent-name">{text(row.name)}</span>
        </button>
      ))}
    </>
  );
}

// ---- Task cards -------------------------------------------------------------------

/** A keyed or plain label in its element. */
function Say({
  tag,
  cls,
  label,
  lang,
  hidden,
  role,
}: {
  tag: "div" | "p" | "span" | "h3" | "b";
  cls?: string;
  label: Label | null;
  lang: string;
  hidden?: boolean;
  role?: "status";
}) {
  return h(
    tag,
    { key: keyOf(label, lang), class: cls, "data-i18n": label?.i18n, hidden: hidden || undefined, role },
    text(label?.text),
  );
}

export interface CardButton {
  cls: string;
  label: Label;
  disabled: boolean;
  onClick: (event: TargetedMouseEvent<HTMLButtonElement>) => void;
}

function Buttons({ buttons, lang }: { buttons: CardButton[]; lang: string }) {
  return (
    <>
      {buttons.map((button) => (
        <button
          key={keyOf(button.label, lang)}
          class={button.cls}
          type="button"
          data-i18n={button.label.i18n}
          disabled={button.disabled}
          onClick={button.onClick}
        >
          {text(button.label.text)}
        </button>
      ))}
    </>
  );
}

export interface PlanCardViewProps {
  lang: string;
  title: Label;
  body: string;
  steps: string[];
  live: boolean;
  buttons: CardButton[];
  note: Label;
}

export function PlanCardView(props: PlanCardViewProps) {
  return (
    <>
      <Say tag="div" cls="cl-card-title" label={props.title} lang={props.lang} />
      <p class="cl-card-body" hidden={!props.body || undefined}>
        {text(props.body)}
      </p>
      <ol class="cl-plan-steps">
        {props.steps.map((step) => (
          <li>{text(step)}</li>
        ))}
      </ol>
      <div class="cl-actions" hidden={!props.live || undefined}>
        <Buttons buttons={props.buttons} lang={props.lang} />
      </div>
      <Say tag="p" cls="cl-card-note" label={props.note} lang={props.lang} hidden={!props.live} />
    </>
  );
}

export interface QuestionOption {
  text: string;
  checked: boolean;
}

export interface QuestionCardViewProps {
  lang: string;
  title: string;
  body: string;
  bodyHidden: boolean;
  multiple: boolean;
  name: string;
  options: QuestionOption[];
  optionsDisabled: boolean;
  /** The boxes as the writer left them, read off the card on every change. */
  onPick: (checked: boolean[]) => void;
  answer: Label | null;
  answerHidden: boolean;
  live: boolean;
  buttons: CardButton[];
}

export function QuestionCardView(props: QuestionCardViewProps) {
  return (
    <>
      <div class="cl-card-title">{text(props.title)}</div>
      <p class="cl-card-body" hidden={props.bodyHidden || undefined}>
        {text(props.body)}
      </p>
      <div
        class="cl-options"
        onChange={(event: TargetedEvent<HTMLDivElement>) =>
          props.onPick(
            [...event.currentTarget.querySelectorAll<HTMLInputElement>("input")].map((input) => !!input.checked),
          )
        }
      >
        {props.options.map((option) => (
          <label class="cl-option">
            <input
              type={props.multiple ? "checkbox" : "radio"}
              name={props.name}
              checked={option.checked}
              disabled={props.optionsDisabled}
            />
            <span>{text(option.text)}</span>
          </label>
        ))}
      </div>
      <Say tag="p" cls="cl-card-answer" label={props.answer} lang={props.lang} hidden={props.answerHidden} />
      <div class="cl-actions" hidden={!props.live || undefined}>
        <Buttons buttons={props.buttons} lang={props.lang} />
      </div>
    </>
  );
}

export interface PermissionCardViewProps {
  lang: string;
  title: string;
  body: string;
  bodyHidden: boolean;
  answer: Label | null;
  answerHidden: boolean;
  live: boolean;
  buttons: CardButton[];
}

export function PermissionCardView(props: PermissionCardViewProps) {
  return (
    <>
      <div class="cl-card-title">{text(props.title)}</div>
      <p class="cl-card-body" hidden={props.bodyHidden || undefined}>
        {text(props.body)}
      </p>
      <Say tag="p" cls="cl-card-answer" label={props.answer} lang={props.lang} hidden={props.answerHidden} />
      <div class="cl-actions" hidden={!props.live || undefined}>
        <Buttons buttons={props.buttons} lang={props.lang} />
      </div>
    </>
  );
}

export interface SummaryViewProps {
  lang: string;
  claimedHead: Label;
  claimed: string;
  measuredHead: Label;
  measured: Label[];
  mismatch: boolean;
  gridLabel: string;
  flag: Label | null;
}

/** 它说交了／实际改了: what the task says beside what the desk measured. */
export function SummaryView(props: SummaryViewProps) {
  return (
    <>
      {/* biome-ignore lint/a11y/useSemanticElements: the classic markup's role on this element, kept as it was */}
      <div class={props.mismatch ? "cl-reckon is-mismatch" : "cl-reckon"} role="group" aria-label={props.gridLabel}>
        <div class="cl-reckon-cell">
          <Say tag="span" cls="cl-reckon-head" label={props.claimedHead} lang={props.lang} />
          <span class="cl-reckon-text cl-reckon-claim">{text(props.claimed)}</span>
        </div>
        <div class="cl-reckon-cell is-measured">
          <Say tag="span" cls="cl-reckon-head" label={props.measuredHead} lang={props.lang} />
          <span class="cl-reckon-text">
            {props.measured.map((line) => (
              <Say tag="span" cls="cl-reckon-line" label={line} lang={props.lang} />
            ))}
          </span>
        </div>
      </div>
      <Say tag="p" cls="cl-reckon-flag" role="status" label={props.flag} lang={props.lang} hidden={!props.mismatch} />
    </>
  );
}

// ---- The queue under a running turn --------------------------------------------------

export interface QueueRow {
  id: string;
  text: string;
  removeLabel: Label;
  removeAria: string;
  onRemove: (button: HTMLButtonElement) => void;
}

export interface QueueViewProps {
  lang: string;
  head: Label | null;
  headHidden: boolean;
  rows: QueueRow[];
  note: Label | null;
  noteHidden: boolean;
}

export function QueueView(props: QueueViewProps) {
  return (
    <>
      <Say tag="p" cls="cl-task-queue-h" label={props.head} lang={props.lang} hidden={props.headHidden} />
      <ul class="cl-task-queue-list" hidden={props.headHidden || undefined}>
        {props.rows.map((row) => (
          <li key={row.id} class="cl-task-queue-item">
            <span class="cl-task-queue-text">{text(row.text)}</span>
            <button
              key={keyOf(row.removeLabel, props.lang)}
              class="btn mini-btn cl-task-queue-remove"
              type="button"
              data-i18n={row.removeLabel.i18n}
              aria-label={row.removeAria}
              onClick={(event: TargetedMouseEvent<HTMLButtonElement>) => row.onRemove(event.currentTarget)}
            >
              {text(row.removeLabel.text)}
            </button>
          </li>
        ))}
      </ul>
      <Say tag="p" cls="cl-task-queue-note" label={props.note} lang={props.lang} hidden={props.noteHidden} />
    </>
  );
}

// ---- The progress panel's lists ------------------------------------------------

export interface StepRow {
  status: string;
  text: string;
}

export function StepsView({ steps }: { steps: StepRow[] }) {
  return (
    <>
      {steps.map((step) => (
        <li class="cl-check" data-status={step.status} aria-current={step.status === "now" ? "step" : undefined}>
          <span class="cl-box" aria-hidden="true" />
          <span class="cl-check-text">{text(step.text)}</span>
        </li>
      ))}
    </>
  );
}

export interface OutputRow {
  name: string;
  format: string;
  onOpen: (event: TargetedMouseEvent<HTMLButtonElement>) => void;
}

export function OutputsView({ rows, empty, lang }: { rows: OutputRow[]; empty: Label; lang: string }) {
  if (!rows.length) return <Say tag="p" cls="cl-progress-empty" label={empty} lang={lang} />;
  return (
    <>
      {rows.map((row) => (
        <button class="cl-progress-row cl-output" type="button" onClick={row.onOpen}>
          <span class="cl-progress-name">{text(row.name)}</span>
          <span class="cl-progress-value">{text(row.format)}</span>
        </button>
      ))}
    </>
  );
}

export interface ProgressRow {
  name: Label;
  value: Label | null;
}

export function UsesView({ rows, lang }: { rows: ProgressRow[]; lang: string }) {
  return (
    <>
      {rows.map((row) => (
        <div class="cl-progress-row">
          <Say tag="span" cls="cl-progress-name" label={row.name} lang={lang} />
          {row.value ? <Say tag="span" cls="cl-progress-value" label={row.value} lang={lang} /> : null}
        </div>
      ))}
    </>
  );
}

export interface ConnectorAskBox {
  title: string;
  args: string;
  cut: Label | null;
  buttons: { label: Label; onClick: () => void }[] | null;
  note: Label | null;
}

export function AsksView({ asks, lang }: { asks: ConnectorAskBox[]; lang: string }) {
  return (
    <>
      {asks.map((ask) => (
        <div class="cl-progress-list">
          <b>{text(ask.title)}</b>
          {ask.args ? <pre class="cl-progress-args">{ask.args}</pre> : null}
          {ask.cut ? <Say tag="p" cls="hint" label={ask.cut} lang={lang} /> : null}
          {ask.buttons ? (
            <div class="button-row">
              {ask.buttons.map((button) => (
                <button
                  key={keyOf(button.label, lang)}
                  class="btn mini-btn"
                  type="button"
                  data-i18n={button.label.i18n}
                  onClick={button.onClick}
                >
                  {text(button.label.text)}
                </button>
              ))}
            </div>
          ) : null}
          {ask.note ? <Say tag="p" cls="cl-progress-empty" label={ask.note} lang={lang} /> : null}
        </div>
      ))}
    </>
  );
}

export interface LedgerViewProps {
  lang: string;
  heading: Label;
  rows: { name: Label; value: string }[];
  flags: Label[];
}

export function LedgerView(props: LedgerViewProps) {
  return (
    <>
      <Say tag="h3" cls="cl-progress-h" label={props.heading} lang={props.lang} />
      {props.rows.map((row) => (
        <div class="cl-progress-row">
          <Say tag="span" cls="cl-progress-name" label={row.name} lang={props.lang} />
          <span class="cl-progress-value">{text(row.value)}</span>
        </div>
      ))}
      {props.flags.map((flag) => (
        <Say tag="p" cls="cl-progress-empty" label={flag} lang={props.lang} />
      ))}
    </>
  );
}

export interface TurnRow {
  label: string;
  fork: Label;
  forkAria: string;
  onFork: (button: HTMLButtonElement) => void;
}

export function TurnsView({ heading, rows, lang }: { heading: Label; rows: TurnRow[]; lang: string }) {
  return (
    <>
      <Say tag="h3" cls="cl-progress-h" label={heading} lang={lang} />
      {rows.map((row) => (
        <div class="cl-progress-row">
          <span class="cl-progress-name">{text(row.label)}</span>
          <button
            key={keyOf(row.fork, lang)}
            class="btn mini-btn cl-task-fork"
            type="button"
            data-i18n={row.fork.i18n}
            aria-label={row.forkAria}
            onClick={(event: TargetedMouseEvent<HTMLButtonElement>) => row.onFork(event.currentTarget)}
          >
            {text(row.fork.text)}
          </button>
        </div>
      ))}
    </>
  );
}

// ---- A revised document ---------------------------------------------------------------

export interface OpenButtonProps {
  label: Label;
  disabled: boolean;
  onOpen: () => void;
  lang: string;
}

function OpenButton({ label, disabled, onOpen, lang }: OpenButtonProps) {
  return (
    <button
      key={keyOf(label, lang)}
      class="btn cl-doc-open"
      type="button"
      data-i18n={label.i18n}
      disabled={disabled}
      onClick={(event: TargetedMouseEvent<HTMLButtonElement>) => {
        event.stopPropagation();
        onOpen();
      }}
    >
      {text(label.text)}
    </button>
  );
}

/** One paragraph: its text in runs, the revised runs as <ins> and <del>. */
export interface DocParagraph {
  id: string;
  heading: boolean;
  runs: { text: string; mark: "" | "ins" | "del" }[];
}

export interface RevisionCard {
  paragraphId: string;
  kind: string;
  voice: boolean;
  title: string;
  note: string;
  take: Label;
  back: Label;
  onTake: () => void;
  onBack: () => void;
  onShow: () => void;
}

export interface DocPaneViewProps {
  lang: string;
  cardsLabel: string;
  /** No adapter yet: the waiting note and the open button only. */
  waiting: Label | null;
  paragraphs: DocParagraph[];
  failure: string;
  cards: RevisionCard[];
  done: Label | null;
  open: OpenButtonProps;
}

export function DocPaneView(props: DocPaneViewProps) {
  return (
    <>
      {props.waiting ? null : (
        <div class="cl-doc-text">
          {props.paragraphs.map((p) => {
            const Tag = p.heading ? "h3" : "p";
            return (
              <Tag class={p.heading ? "cl-doc-h" : "cl-doc-p"} data-pid={p.id}>
                {p.runs.map((run) =>
                  run.mark === "ins" ? <ins>{run.text}</ins> : run.mark === "del" ? <del>{run.text}</del> : run.text,
                )}
              </Tag>
            );
          })}
        </div>
      )}
      {/* biome-ignore lint/a11y/useSemanticElements: the classic markup's role on this element, kept as it was */}
      <div class="cl-doc-cards" role="list" aria-label={props.cardsLabel}>
        {props.waiting ? <Say tag="p" cls="cl-doc-note" label={props.waiting} lang={props.lang} /> : null}
        {!props.waiting && props.failure ? (
          <p class="cl-doc-note" role="alert">
            {props.failure}
          </p>
        ) : null}
        {props.waiting
          ? null
          : props.cards.map((card) => (
              // biome-ignore lint/a11y/useSemanticElements lint/a11y/useKeyWithClickEvents: a listitem card whose click outside its buttons shows its paragraph, as the classic card was
              <section
                key={card.paragraphId}
                class={card.voice ? "cl-rev-card is-voice" : "cl-rev-card"}
                role="listitem"
                data-pid={card.paragraphId}
                data-kind={card.kind}
                aria-label={card.title}
                onClick={(event: TargetedMouseEvent<HTMLElement>) => {
                  if (event.target instanceof Element && event.target.closest("button")) return;
                  card.onShow();
                }}
              >
                <div class="cl-rev-title">{text(card.title)}</div>
                <p class="cl-rev-note">{text(card.note)}</p>
                <div class="cl-actions">
                  <Buttons
                    lang={props.lang}
                    buttons={[
                      {
                        cls: `btn cl-rev-take${card.voice ? "" : " default"}`,
                        label: card.take,
                        disabled: false,
                        onClick: card.onTake,
                      },
                      {
                        cls: `btn cl-rev-return${card.voice ? " default" : ""}`,
                        label: card.back,
                        disabled: false,
                        onClick: card.onBack,
                      },
                    ]}
                  />
                </div>
              </section>
            ))}
        {props.done ? <Say tag="p" cls="cl-doc-note" label={props.done} lang={props.lang} /> : null}
        <OpenButton {...props.open} />
      </div>
    </>
  );
}

export interface FileCardViewProps {
  lang: string;
  name: string;
  sub: Label;
  onMain: (event: TargetedMouseEvent<HTMLButtonElement>) => void;
  open: OpenButtonProps;
}

/** The file card in the conversation: its kind, its name, what waits in it. */
export function FileCardView(props: FileCardViewProps) {
  return (
    <>
      <button class="cl-file-main" type="button" onClick={props.onMain}>
        <span class="cl-file-tile" aria-hidden="true">
          DOCX
        </span>
        <span class="cl-file-text">
          <b class="cl-file-name">{text(props.name)}</b>
          <Say tag="span" cls="cl-file-sub" label={props.sub} lang={props.lang} />
        </span>
      </button>
      <OpenButton {...props.open} />
    </>
  );
}

// ---- ClioWork -------------------------------------------------------------------

export interface WorkRow {
  id: string;
  name: string;
  format: string;
  tile: string;
  picked: boolean;
  pickDisabled: boolean;
  pickLabel: string;
  onPick: (checked: boolean) => void;
  sub: string;
  state: string;
  open: string;
  openTitle: string;
  openLabel: string;
  onOpen: () => void;
}

export interface WorkEmpty {
  title: Label;
  body: Label;
  button: Label;
  action: string;
}

export function WorkListView({ rows, empty, lang }: { rows: WorkRow[]; empty: WorkEmpty | null; lang: string }) {
  if (empty) {
    return (
      <div class="cw-empty">
        <Say tag="b" cls="cw-empty-title" label={empty.title} lang={lang} />
        <Say tag="p" cls="cw-empty-body" label={empty.body} lang={lang} />
        <button
          key={keyOf(empty.button, lang)}
          class="btn"
          type="button"
          data-i18n={empty.button.i18n}
          data-action={empty.action}
        >
          {text(empty.button.text)}
        </button>
      </div>
    );
  }
  return (
    <>
      {rows.map((row) => (
        // biome-ignore lint/a11y/useSemanticElements: the classic markup's role on this element, kept as it was
        <div key={row.id} class={row.picked ? "cw-doc is-picked" : "cw-doc"} role="listitem" data-file-id={row.id}>
          <label class="cw-doc-main">
            <input
              class="cw-pick"
              type="checkbox"
              checked={row.picked}
              disabled={row.pickDisabled}
              aria-label={row.pickLabel}
              onChange={(event: TargetedEvent<HTMLInputElement>) => row.onPick(event.currentTarget.checked)}
            />
            <span class="cl-file-tile cw-tile" aria-hidden="true" data-format={row.format}>
              {text(row.tile)}
            </span>
            <span class="cw-doc-text">
              <span class="cw-doc-name" title={row.name}>
                {text(row.name)}
              </span>
              <span class="cw-doc-sub">{text(row.sub)}</span>
            </span>
          </label>
          <span class="cw-doc-state" hidden={!row.state || undefined}>
            {text(row.state)}
          </span>
          <button
            class="btn cw-doc-open"
            type="button"
            title={row.openTitle}
            aria-label={row.openLabel}
            onClick={row.onOpen}
          >
            {text(row.open)}
          </button>
        </div>
      ))}
    </>
  );
}

export interface WorkChip {
  id: string;
  kind: string;
  name: string;
  label: string;
  onUnpick: () => void;
}

export interface WorkPicksViewProps {
  lang: string;
  hint: Label | null;
  label: Label;
  chips: WorkChip[];
  limit: Label | null;
}

export function WorkPicksView(props: WorkPicksViewProps) {
  if (props.hint) return <Say tag="span" cls="cw-picks-hint" label={props.hint} lang={props.lang} />;
  return (
    <>
      <Say tag="span" cls="cw-picks-label" label={props.label} lang={props.lang} />
      {props.chips.map((chip) => (
        <button
          key={chip.id}
          class="cw-chip"
          type="button"
          aria-label={chip.label}
          title={chip.label}
          onClick={chip.onUnpick}
        >
          <span class="cw-chip-kind" aria-hidden="true">
            {text(chip.kind)}
          </span>
          <span class="cw-chip-name">{text(chip.name)}</span>
          <ShellIcon name="close" />
        </button>
      ))}
      {props.limit ? <Say tag="span" cls="cw-limit" label={props.limit} lang={props.lang} /> : null}
    </>
  );
}

export function WorkSuggestView({ buttons, lang }: { buttons: { label: Label; onClick: () => void }[]; lang: string }) {
  return (
    <Buttons
      lang={lang}
      buttons={buttons.map((button) => ({
        cls: "btn cw-suggestion",
        label: button.label,
        disabled: false,
        onClick: button.onClick,
      }))}
    />
  );
}

export interface WorkJobViewProps {
  lang: string;
  label: Label;
  title: string;
  state: Label | null;
  docs: string;
  back: Label;
  onBack: (event: TargetedMouseEvent<HTMLButtonElement>) => void;
}

export function WorkJobView(props: WorkJobViewProps) {
  return (
    <>
      <div class="cw-job-text">
        <Say tag="span" cls="cw-job-label" label={props.label} lang={props.lang} />
        <b class="cw-job-title">{text(props.title)}</b>
        <Say tag="span" cls="cw-job-state" label={props.state} lang={props.lang} />
        <span class="cw-job-docs">{text(props.docs)}</span>
      </div>
      <Buttons
        lang={props.lang}
        buttons={[{ cls: "btn cw-job-back", label: props.back, disabled: false, onClick: props.onBack }]}
      />
    </>
  );
}
