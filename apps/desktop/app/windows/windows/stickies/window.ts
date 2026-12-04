// The Stickies desk accessory, whole: the sticky records and the one-way copy
// of the three old piles, the views, the window it builds, its fields, titles,
// list, detail and commands, the pinned stickies that float on the desk and
// their drag, the wiring, Hold That Thought's way back and the boot.
//
// Stickies／便利贴 — one object where there were three. Note Pad's pages, To
// Do's next actions and Hold That Thought's pile were three small accessories
// doing one job: keep a line you are not ready to put anywhere else. Owner
// ruling 2026-10-31 folds them into one item type, the sticky, with a kind —
// note | action | held — and one window that is home.
//
// What it keeps from GTD: capture to an Inbox in one keystroke, clarify an
// Inbox item into an action or a note with one more, next actions across every
// project, an optional project link, Done, and a Review the writer runs by
// hand. What it keeps from Stickies: it is instant, it has a colour, and any
// one of them can be pinned to the desk, where it stays after a reload.
//
// Storage: deskStickies rides the desk settings (declared eagerly in
// core/held-place.js, saved and restored by core/persistence-status.js), so a
// sticky survives every boot whether or not this window is ever summoned. The
// three old stores are copied in once by mergeLegacyStickies and left
// untouched for one version; the copy is idempotent by id. Those records,
// `stickiesMigrated`, `deskPersistenceWritable`, `notePadPages` and
// `todoDaItems` stay classic, as does every shared action below, because other
// boot modules read them with or without this window.
//
// The window keeps the internal name "todo" (and its loader ensureTodoDaModule)
// so the admission table, the journey gates and saved working sessions that
// name it keep resolving; only what the writer sees changed.
//
// Its classic module is lazy (features/stickies.js), so the window installs
// when that module loads, not when the islands bundle does (template §2); its
// loader brings the islands bundle in first. features/stickies.js keeps the
// application registration and the small window API the desk calls by name.
//
// Contract: tests/features/stickies.test.mjs

import { h } from "preact";
import {
  activeProjectId,
  applyLanguage,
  isProjectMounted,
  notePadPages,
  projectDisplayName,
  todoDaItems,
  trashItems,
} from "../../../../app.ts";
import { paintDeskIsland, tr } from "../../../core/config.ts";
import { type HeldSticky, heldPlaceSentence, heldThoughtAgo, heldThoughtWhere, latestHeldThought, readHeldThoughts, assignDeskStickies, assignStickiesMigrated, deskStickies, stickiesMigrated } from "../../../core/held-place.ts";
import { eventIsTextComposition } from "../../../core/input-guard.ts";
import { deskPersistenceWritable, setStatus } from "../../../core/persistence-status.ts";
import { isNarrowViewport, updateMenuState } from "../../../core/window-manager.ts";
import { getActiveProject } from "../../../features/project-disk.ts";
import { drawInto } from "../../slot.ts";
import { DeskStickyBarView, DeskStickySwatchesView } from "./view.tsx";

type StickyKind = "note" | "action" | "held";
type StickyColour = "yellow" | "blue" | "green" | "pink" | "purple" | "grey";
type StickyView = "inbox" | "next" | "notes" | "held" | "done" | "review";

const STICKY_KINDS = ["note", "action", "held"] as const;
const STICKY_COLOURS = ["yellow", "blue", "green", "pink", "purple", "grey"] as const;
const STICKY_VIEWS = ["inbox", "next", "notes", "held", "done", "review"] as const;
// An open action nobody has touched for this long comes up in Review.
const STICKY_STALE_MS = 7 * 864e5;

// The held thought's captured context: where the writer was, and the way back.
// The window only carries it; core/held-place.js writes and reads the place.
interface StickyHeld {
  where: string;
  title: string;
  fieldId: string;
  start: number;
  end: number;
  sentence: string;
  routeStop: string;
  reading: string;
  clipboard: string;
  handoff: unknown;
  next: string;
  at: number;
}

interface StickyPin {
  x: number;
  y: number;
  collapsed: boolean;
}

interface Sticky {
  id: string;
  kind: StickyKind;
  inbox: boolean;
  text: string;
  done: boolean;
  doneAt: string;
  colour: StickyColour;
  projectId: string;
  projectName: string;
  createdAt: string;
  updatedAt: string;
  pin: StickyPin | null;
  held: StickyHeld | null;
  from: string;
  [field: string]: unknown;
}

interface StickiesViewport {
  width: number;
  height: number;
  top: number;
}

interface StickiesParts {
  root: HTMLElement;
  tabs: NodeListOf<HTMLButtonElement>;
  count: HTMLElement;
  input: HTMLInputElement;
  list: HTMLElement;
  empty: HTMLElement;
  detail: HTMLElement;
  context: HTMLElement;
  text: HTMLTextAreaElement;
  next: HTMLInputElement;
  clarify: HTMLElement;
  makeAction: HTMLButtonElement;
  makeNote: HTMLButtonElement;
  remove: HTMLButtonElement;
  pin: HTMLButtonElement;
  back: HTMLButtonElement;
  done: HTMLButtonElement;
  swatches: NodeListOf<HTMLButtonElement>;
}

// deskStickies is the desk's own binding (classic-desk.d.ts). One cast keeps
// every sticky's fields typed without a second copy of the record shape.
function stickyList(): Sticky[] {
  return deskStickies as unknown as Sticky[];
}

/**
 * @param raw a record as the desk settings or a caller hands it over
 * @returns the sticky, or null for anything that is not a record
 */
function normalizeSticky(raw?: unknown): Sticky | null {
  if (!raw || typeof raw !== "object") return null;
  const record = raw as Record<string, unknown>;
  const kind = STICKY_KINDS.includes(record.kind as StickyKind) ? (record.kind as StickyKind) : "note";
  const rawPin =
    record.pin && typeof record.pin === "object"
      ? (record.pin as { x?: unknown; y?: unknown; collapsed?: unknown })
      : null;
  const pin =
    rawPin &&
    typeof rawPin.x === "number" &&
    Number.isFinite(rawPin.x) &&
    typeof rawPin.y === "number" &&
    Number.isFinite(rawPin.y)
      ? { x: rawPin.x, y: rawPin.y, collapsed: rawPin.collapsed === true }
      : null;
  return {
    id: String(record.id || `st-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`),
    kind,
    inbox: record.inbox === true,
    // Never trimmed: a page that was saved with a trailing newline keeps it.
    text: String(record.text ?? ""),
    done: record.done === true,
    doneAt: String(record.doneAt || ""),
    colour: STICKY_COLOURS.includes(record.colour as StickyColour) ? (record.colour as StickyColour) : "yellow",
    projectId: String(record.projectId || ""),
    projectName: String(record.projectName || ""),
    createdAt: String(record.createdAt || ""),
    updatedAt: String(record.updatedAt || record.createdAt || ""),
    pin,
    held: kind === "held" && record.held && typeof record.held === "object" ? { ...(record.held as StickyHeld) } : null,
    from: String(record.from || ""),
  };
}

// ---- Migration ---------------------------------------------------------------
//
// Pure: the three old shapes in, stickies out, with ids derived from the
// source so a second run recognises what the first one wrote. Nothing is
// trimmed, every done state and timestamp is carried, and an empty Note Pad
// page (the pad's blank first slip) is the only thing left behind.
function stickiesFromLegacy({
  pages = [],
  todos = [],
  held = [],
  now = "",
}: {
  pages?: readonly unknown[];
  todos?: readonly unknown[];
  held?: readonly unknown[];
  now?: string;
} = {}): Sticky[] {
  const out: Array<Record<string, unknown>> = [];
  (Array.isArray(pages) ? pages : []).forEach((page, index) => {
    const text = typeof page === "string" ? page : String((page as { text?: unknown } | null)?.text ?? "");
    if (!text.trim()) return;
    out.push({ id: `notepad-${index}`, kind: "note", text, createdAt: now, updatedAt: now, from: "notePad" });
  });
  (Array.isArray(todos) ? todos : []).forEach((item, index) => {
    const todo = item && typeof item === "object" ? (item as Record<string, unknown>) : null;
    if (!todo || !String(todo.text ?? "").trim()) return;
    out.push({
      id: `todo-${todo.id || index}`,
      kind: "action",
      text: String(todo.text),
      done: todo.done === true,
      doneAt: String(todo.doneAt || ""),
      createdAt: String(todo.createdAt || ""),
      updatedAt: String(todo.doneAt || todo.createdAt || ""),
      projectId: String(todo.projectId || ""),
      projectName: String(todo.projectName || ""),
      from: "todo",
    });
  });
  (Array.isArray(held) ? held : []).forEach((item, index) => {
    const record = item && typeof item === "object" ? (item as Record<string, unknown>) : null;
    const where = String(record?.where || record?.windowName || "");
    if (!where) return;
    const at = Number.isFinite(record?.at) ? (record?.at as number) : 0;
    const stamp = at ? new Date(at).toISOString() : "";
    out.push({
      id: `held-${record?.id || index}`,
      kind: "held",
      text: String(record?.doing ?? record?.note ?? ""),
      createdAt: stamp,
      updatedAt: stamp,
      from: "held",
      held: {
        where,
        title: String(record?.title || ""),
        fieldId: String(record?.fieldId || ""),
        start: typeof record?.start === "number" && Number.isFinite(record.start) ? record.start : 0,
        end: typeof record?.end === "number" && Number.isFinite(record.end) ? record.end : 0,
        sentence: String(record?.sentence || ""),
        routeStop: String(record?.routeStop || ""),
        reading: String(record?.reading || ""),
        clipboard: String(record?.clipboard || ""),
        handoff: record?.handoff || "",
        next: String(record?.next || ""),
        at,
      },
    });
  });
  return out.map(normalizeSticky).filter((sticky): sticky is Sticky => !!sticky);
}

function mergeLegacyStickies(existing: Sticky[] = [], legacy: Sticky[] = []): Sticky[] {
  const have = new Set((existing || []).map((sticky) => sticky.id));
  return [...(existing || []), ...(legacy || []).filter((sticky) => !have.has(sticky.id))];
}

// Runs once per desk, after the desk has really loaded: a migration that ran
// against an empty, not-yet-restored desk would mark itself done and carry
// nothing.
function migrateLegacyStickies(): number {
  if (stickiesMigrated || typeof deskPersistenceWritable === "undefined" || !deskPersistenceWritable) return 0;
  const before = deskStickies.length;
  assignDeskStickies(mergeLegacyStickies(
    deskStickies.map(normalizeSticky).filter((sticky): sticky is Sticky => !!sticky),
    stickiesFromLegacy({
      pages: typeof notePadPages === "undefined" ? [] : notePadPages,
      todos: typeof todoDaItems === "undefined" ? [] : todoDaItems,
      held: typeof readHeldThoughts === "function" ? readHeldThoughts() : [],
      now: new Date().toISOString(),
    }),
  ));
  assignStickiesMigrated(true);
  window.AISystem6DeskState.saveDeskState();
  return deskStickies.length - before;
}

// ---- Views -------------------------------------------------------------------
function stickyIsStale(sticky: Sticky, now = Date.now()): boolean {
  const touched = Date.parse(sticky.updatedAt || sticky.createdAt || "");
  return Number.isFinite(touched) && now - touched >= STICKY_STALE_MS;
}

function stickiesInView(view: string, list: Sticky[] = stickyList(), now = Date.now()): Sticky[] {
  const open = list.filter((sticky) => !sticky.done);
  if (view === "inbox") return open.filter((sticky) => sticky.inbox);
  if (view === "next") return open.filter((sticky) => !sticky.inbox && sticky.kind === "action");
  if (view === "notes") return open.filter((sticky) => !sticky.inbox && sticky.kind === "note");
  if (view === "held")
    return open.filter((sticky) => sticky.kind === "held").sort((a, b) => (b.held?.at || 0) - (a.held?.at || 0));
  if (view === "done")
    return list.filter((sticky) => sticky.done).sort((a, b) => String(b.doneAt).localeCompare(String(a.doneAt)));
  if (view === "review")
    return open.filter((sticky) => sticky.inbox || (sticky.kind === "action" && stickyIsStale(sticky, now)));
  return [];
}

function touchSticky(sticky: Sticky): void {
  sticky.updatedAt = new Date().toISOString();
}

function findSticky(id?: unknown): Sticky | null {
  return stickyList().find((sticky) => sticky.id === id) || null;
}

// A clarified sticky leaves the Inbox and takes the kind the writer chose.
function clarifySticky(sticky: Sticky | null | undefined, kind: unknown): boolean {
  if (!sticky || (kind !== "action" && kind !== "note")) return false;
  sticky.inbox = false;
  sticky.kind = kind;
  touchSticky(sticky);
  return true;
}

// Never under the menu bar, never off the right or bottom edge: a sticky you
// cannot reach is a sticky you lost.
function clampStickyPosition(
  x: number,
  y: number,
  size: { width: number; height: number },
  viewport: StickiesViewport,
): { x: number; y: number } {
  const maxX = Math.max(0, viewport.width - size.width);
  const maxY = Math.max(viewport.top, viewport.height - 24);
  return {
    x: Math.round(Math.min(Math.max(0, x), maxX)),
    y: Math.round(Math.min(Math.max(viewport.top, y), maxY)),
  };
}

// ---- The window ------------------------------------------------------------
let stickiesView: StickyView = "inbox";
let selectedStickyId = "";
let stickiesParts: StickiesParts | null = null;
let stickiesSaveTimer: ReturnType<typeof setTimeout> | undefined;
let lastDeletedSticky: { sticky: Sticky; record: Record<string, unknown>; index: number } | null = null;

function scheduleStickiesSave(): void {
  clearTimeout(stickiesSaveTimer);
  stickiesSaveTimer = setTimeout(() => window.AISystem6DeskState.saveDeskState(), 400);
}

function buildStickiesWindow(): HTMLElement | null {
  if (!window.AISystem6ApplicationShell) return null;
  const tabs = STICKY_VIEWS.map(
    (view) =>
      `<button class="stickies-view" type="button" role="tab" aria-selected="false" tabindex="-1" data-stickies-view="${view}"></button>`,
  ).join("");
  const swatches = STICKY_COLOURS.map(
    (colour) =>
      `<button class="sticky-swatch" type="button" data-sticky-colour="${colour}" data-i18n-aria-label="sticky_colour_${colour}" aria-label="${colour}"></button>`,
  ).join("");
  const win = window.AISystem6ApplicationShell.createWindow({
    windowName: "todo",
    windowClass: "stickies-window",
    labelledBy: "stickies-title",
    titleKey: "stickies",
    title: "Stickies",
    resizable: false,
    shade: false,
    statusClass: "compact-status-bar",
    statusHtml: `
      <span class="status-bar-leading" id="stickies-count"></span>
      <span class="status-bar-trailing" id="stickies-scope" data-i18n="todo_da_scope">Every project</span>`,
    beforePaneHtml: `<div class="stickies-views" role="tablist" data-i18n-aria-label="stickies_views" aria-label="Stickies views">${tabs}</div>`,
    paneClass: "stickies-pane",
    paneHtml: `
      <div class="stickies-add">
        <label class="visually-hidden" for="stickies-input" data-i18n="stickies_add_placeholder">Capture a line, press Return</label>
        <input id="stickies-input" type="text" maxlength="500" autocomplete="off" data-dictation="off" data-i18n-placeholder="stickies_add_placeholder" placeholder="Capture a line, press Return" />
        <button class="btn" type="button" data-action="stickies-add" data-i18n="todo_da_add">Add</button>
      </div>
      <ul class="stickies-list" id="stickies-list" role="listbox" data-i18n-aria-label="stickies" aria-label="Stickies"></ul>
      <p class="hint stickies-empty" id="stickies-empty"></p>
      <div class="stickies-detail" id="stickies-detail" hidden>
        <dl class="stickies-context" id="stickies-context" hidden></dl>
        <label class="visually-hidden" for="stickies-text" data-i18n="stickies_text">Sticky text</label>
        <textarea id="stickies-text" rows="4" data-dictation="off"></textarea>
        <label class="visually-hidden" for="stickies-next" data-i18n="held_thought_next">First thing back?</label>
        <input id="stickies-next" type="text" maxlength="240" autocomplete="off" data-dictation="off" data-i18n-placeholder="held_thought_next" placeholder="First thing back?" hidden />
        <div class="stickies-tools" id="stickies-clarify">
          <button class="btn mini-btn" type="button" id="stickies-make-action" data-action="stickies-make-action" data-i18n="stickies_make_action">Make Action</button>
          <button class="btn mini-btn" type="button" id="stickies-make-note" data-action="stickies-make-note" data-i18n="stickies_make_note">Make Note</button>
        </div>
        <div class="stickies-tools">
          <span class="stickies-swatches" role="group" data-i18n-aria-label="sticky_colour" aria-label="Colour">${swatches}</span>
          <span class="spacer"></span>
          <button class="btn mini-btn" type="button" id="stickies-pin" data-action="stickies-pin" data-i18n="stickies_pin">Pin to Desk</button>
        </div>
        <div class="button-row stickies-actions">
          <button class="btn" type="button" id="stickies-delete" data-action="stickies-delete" data-i18n="delete">Delete</button>
          <span class="spacer"></span>
          <button class="btn" type="button" id="stickies-back" data-action="stickies-back" hidden>Back</button>
          <button class="btn default" type="button" id="stickies-done" data-action="stickies-done" data-i18n="stickies_mark_done">Mark Done</button>
        </div>
      </div>`,
  });
  if (typeof applyLanguage === "function") applyLanguage();
  return win;
}

function stickiesFields(): StickiesParts | null {
  if (stickiesParts?.root.isConnected) return stickiesParts;
  const root = document.querySelector<HTMLElement>('[data-window="todo"]') || buildStickiesWindow();
  if (!root) return null;
  const part = <T extends Element>(id: string): T => root.querySelector(`#stickies-${id}`) as T;
  stickiesParts = {
    root,
    tabs: root.querySelectorAll<HTMLButtonElement>("[data-stickies-view]"),
    count: part("count"),
    input: part("input"),
    list: part("list"),
    empty: part("empty"),
    detail: part("detail"),
    context: part("context"),
    text: part("text"),
    next: part("next"),
    clarify: part("clarify"),
    makeAction: part("make-action"),
    makeNote: part("make-note"),
    remove: part("delete"),
    pin: part("pin"),
    back: part("back"),
    done: part("done"),
    swatches: root.querySelectorAll<HTMLButtonElement>("[data-sticky-colour]"),
  };
  return stickiesParts;
}

function stickyTitle(sticky: Sticky | null | undefined): string {
  const line =
    String(sticky?.text || "")
      .split("\n")
      .find((part) => part.trim()) || "";
  if (line.trim()) return line.trim();
  if (sticky?.kind === "held" && typeof heldThoughtWhere === "function") return heldThoughtWhere(sticky as HeldSticky);
  return tr("stickies_untitled");
}

function selectedSticky(): Sticky | null {
  const shown = stickiesInView(stickiesView);
  return shown.find((sticky) => sticky.id === selectedStickyId) || shown[0] || null;
}

function stickyMeta(sticky: Sticky, now = Date.now()): string {
  const project = typeof getActiveProject === "function" ? getActiveProject() : null;
  if (stickiesView === "review") {
    return sticky.inbox
      ? tr("stickies_review_unclarified")
      : tr("stickies_review_stale", Math.floor((now - Date.parse(sticky.updatedAt || sticky.createdAt)) / 864e5));
  }
  if (sticky.kind === "held" && typeof heldThoughtAgo === "function") return heldThoughtAgo(sticky as HeldSticky);
  if (sticky.projectName && sticky.projectId !== (project?.id || "")) return sticky.projectName;
  return "";
}

function renderStickiesContext(sticky: Sticky | null | undefined): void {
  const parts = stickiesFields();
  if (!parts) return;
  const held = sticky?.kind === "held" ? sticky.held : null;
  const contextRows: Array<[string, string]> = held
    ? [
        [tr("held_thought_where"), heldThoughtWhere(sticky as HeldSticky)],
        [tr("held_thought_sentence"), held.sentence || ""],
        [tr("held_thought_reading"), held.reading || ""],
        [tr("held_thought_clipboard"), held.clipboard || ""],
        [tr("held_thought_handoff"), String(held.handoff || "")],
      ]
    : [];
  const rows = contextRows.filter(([, value]) => !!value);
  parts.context.replaceChildren();
  rows.forEach(([label, value]) => {
    const term = document.createElement("dt");
    term.textContent = label;
    const detail = document.createElement("dd");
    detail.textContent = value;
    parts.context.append(term, detail);
  });
  parts.context.hidden = !rows.length;
}

function renderStickies(): void {
  const parts = stickiesFields();
  if (!parts) return;
  // Journey nag gate: a list, not a win-count board; a held thought leaves on Esc.
  window.AISystem6JourneyGates?.markShellWindow?.(parts.root, "todo");
  parts.root.setAttribute("data-accept-hold", "1");
  const now = Date.now();
  parts.tabs.forEach((tab) => {
    const view = tab.dataset.stickiesView || "";
    const current = view === stickiesView;
    // Counts only where a number asks for attention; six counted tabs do not fit a DA.
    const count = ["inbox", "held", "review"].includes(view) ? stickiesInView(view, stickyList(), now).length : 0;
    tab.textContent = count ? `${tr(`stickies_view_${view}`)} ${count}` : tr(`stickies_view_${view}`);
    tab.classList.toggle("is-active", current);
    tab.setAttribute("aria-selected", current ? "true" : "false");
    tab.tabIndex = current ? 0 : -1;
  });

  const shown = stickiesInView(stickiesView, stickyList(), now);
  const sticky = selectedSticky();
  selectedStickyId = sticky?.id || "";
  const floating = stickiesFloat();
  parts.list.replaceChildren();
  shown.forEach((item) => {
    const row = document.createElement("li");
    row.className = `stickies-row${item.id === selectedStickyId ? " is-current" : ""}${item.done ? " is-done" : ""}`;
    row.dataset.stickyId = item.id;
    row.dataset.colour = item.colour;
    row.setAttribute("role", "option");
    row.setAttribute("aria-selected", item.id === selectedStickyId ? "true" : "false");
    row.tabIndex = item.id === selectedStickyId ? 0 : -1;
    if (item.kind === "action" && !item.inbox) {
      const check = document.createElement("input");
      check.type = "checkbox";
      check.checked = item.done;
      check.dataset.stickyToggle = item.id;
      check.setAttribute("aria-label", stickyTitle(item));
      row.append(check);
    } else {
      const chip = document.createElement("span");
      chip.className = "stickies-chip";
      chip.setAttribute("aria-hidden", "true");
      row.append(chip);
    }
    const text = document.createElement("span");
    text.className = "stickies-row-text";
    text.textContent = stickyTitle(item);
    row.append(text);
    const meta = [stickyMeta(item, now), item.pin ? tr(floating ? "stickies_pinned" : "stickies_pinned_here") : ""]
      .filter(Boolean)
      .join(" · ");
    if (meta) {
      const small = document.createElement("small");
      small.textContent = meta;
      row.append(small);
    }
    parts.list.append(row);
  });
  parts.list.hidden = !shown.length;
  parts.empty.hidden = !!shown.length;
  paintDeskIsland("statusCell", parts.empty, {
    text: String(tr(`stickies_empty_${stickiesView}`)),
  });
  paintDeskIsland("statusCell", parts.count, {
    text: String(
      tr(
        "stickies_count",
        stickiesInView("inbox", stickyList(), now).length,
        stickiesInView("next", stickyList(), now).length,
      ),
    ),
  });

  parts.detail.hidden = !sticky;
  if (!sticky) return;
  renderStickiesContext(sticky);
  // The window textarea is a typing surface: never write its value while it
  // has the caret (a write ends a real input method's composition).
  if (document.activeElement !== parts.text) parts.text.value = sticky.text;
  // A property write is an attribute mutation even for the same text, and this
  // field is a typing surface: only say something that changed.
  const placeholder = sticky.kind === "held" ? tr("held_thought_doing") : tr("stickies_text");
  if (parts.text.placeholder !== placeholder) parts.text.placeholder = placeholder;
  parts.next.hidden = sticky.kind !== "held";
  if (sticky.kind === "held" && document.activeElement !== parts.next) parts.next.value = sticky.held?.next || "";
  const clarifiable = !sticky.done && sticky.kind !== "held";
  parts.makeAction.hidden = !clarifiable || (!sticky.inbox && sticky.kind === "action");
  parts.makeNote.hidden = !clarifiable || (!sticky.inbox && sticky.kind === "note");
  parts.clarify.hidden = parts.makeAction.hidden && parts.makeNote.hidden;
  parts.swatches.forEach((swatch) => {
    const current = swatch.dataset.stickyColour === sticky.colour;
    swatch.classList.toggle("is-current", current);
    swatch.setAttribute("aria-pressed", current ? "true" : "false");
  });
  parts.pin.textContent = tr(sticky.pin ? "stickies_unpin" : "stickies_pin");
  parts.pin.hidden = sticky.done;
  const canGoBack = sticky.kind === "held" && !!sticky.held;
  parts.back.hidden = !canGoBack;
  if (canGoBack) parts.back.textContent = tr("held_place_resume_at", heldThoughtWhere(sticky as HeldSticky));
  parts.done.textContent = tr(sticky.done ? "stickies_undone" : "stickies_mark_done");
  parts.back.classList.toggle("default", canGoBack);
  parts.done.classList.toggle("default", !canGoBack);
}

export async function openStickies(view: string = stickiesView, id = "", focusText = false): Promise<void> {
  if (STICKY_VIEWS.includes(view as StickyView)) stickiesView = view as StickyView;
  if (id) selectedStickyId = id;
  migrateLegacyStickies();
  await window.AISystem6WindowManager.openWindow("todo");
  attachStickies();
  const parts = stickiesFields();
  if (focusText && parts?.text && !parts.detail.hidden) {
    parts.text.focus();
  } else {
    parts?.input?.focus();
  }
}

function setStickiesView(view: unknown): void {
  if (!STICKY_VIEWS.includes(view as StickyView)) return;
  stickiesView = view as StickyView;
  selectedStickyId = "";
  renderStickies();
}

function selectSticky(id?: unknown): void {
  selectedStickyId = String(id || "");
  renderStickies();
}

function stickiesChanged(sticky: Sticky | null): void {
  if (sticky) touchSticky(sticky);
  window.AISystem6DeskState.saveDeskState();
  renderStickies();
  renderDeskStickies();
  if (typeof updateMenuState === "function") updateMenuState();
  window.AISystem6ControlStrip?.refreshStrip?.("heldPlace");
}

function addStickyFromInput(): void {
  const parts = stickiesFields();
  if (!parts) return;
  const text = parts.input.value;
  if (!text.trim()) {
    setStatus(tr("stickies_add_empty"));
    return;
  }
  addSticky({ text, inbox: true });
  parts.input.value = "";
  parts.input.focus();
}

// The one way in that is not a migration. Quick add lands in the Inbox; a
// line sent from elsewhere on the desk (dictation, a selection, About) is
// already a note and says so.
function addSticky({
  text = "",
  kind = "note",
  inbox = false,
}: {
  text?: string;
  kind?: string;
  inbox?: boolean;
} = {}): Sticky {
  const project = typeof getActiveProject === "function" ? getActiveProject() : null;
  const mounted = !!project && (typeof isProjectMounted === "undefined" || isProjectMounted);
  const now = new Date().toISOString();
  const sticky = normalizeSticky({
    kind,
    inbox,
    text,
    createdAt: now,
    updatedAt: now,
    projectId: mounted && project ? project.id : "",
    projectName: mounted && project ? projectDisplayName(project) : "",
  }) as Sticky;
  deskStickies.push(sticky);
  if (!inbox) selectedStickyId = sticky.id;
  stickiesChanged(null);
  setStatus(tr(inbox ? "stickies_added_inbox" : "stickies_added_note"));
  return sticky;
}

function clarifySelectedSticky(kind: unknown): void {
  const sticky = selectedSticky();
  if (!clarifySticky(sticky, kind)) return;
  // The Inbox's next item takes the selection, so a run of A/N presses
  // clears the Inbox without touching the mouse.
  if (stickiesView !== "review") selectedStickyId = "";
  stickiesChanged(null);
  setStatus(tr(kind === "action" ? "stickies_clarified_action" : "stickies_clarified_note"));
}

function toggleStickyDone(sticky: Sticky | null | undefined, done = !sticky?.done): void {
  if (!sticky) return;
  sticky.done = done === true;
  sticky.doneAt = sticky.done ? new Date().toISOString() : "";
  if (sticky.done && sticky.pin) sticky.pin = null;
  stickiesChanged(sticky);
}

// Delete goes through the Trash like every other object on this desk, so it
// can be pulled back out — and ⌘Z right after puts it back without a trip
// there (actions.js asks undoStickyDelete() first).
function deleteSelectedSticky(): void {
  const sticky = selectedSticky();
  if (!sticky) return;
  const index = deskStickies.indexOf(sticky);
  if (index === -1) return;
  const record = {
    projectId: activeProjectId,
    title: stickyTitle(sticky),
    body: sticky.text,
    originalPath: tr("stickies"),
    originalType: "sticky",
    originalData: sticky,
  };
  trashItems.unshift(record);
  deskStickies.splice(index, 1);
  lastDeletedSticky = { sticky, record, index };
  selectedStickyId = "";
  stickiesChanged(null);
  setStatus(tr("stickies_deleted"));
}

function undoStickyDelete(): boolean {
  const front = document.querySelector('[data-window="todo"].is-active:not(.is-hidden)');
  const typing = document.activeElement?.matches?.("textarea, input[type=text]");
  if (!lastDeletedSticky || !front || typing) return false;
  const { sticky, record, index } = lastDeletedSticky;
  lastDeletedSticky = null;
  const at = trashItems.indexOf(record);
  if (at !== -1) trashItems.splice(at, 1);
  if (!findSticky(sticky.id)) deskStickies.splice(Math.min(index, deskStickies.length), 0, sticky);
  selectedStickyId = sticky.id;
  stickiesChanged(null);
  return true;
}

function setStickyColour(sticky: Sticky | null | undefined, colour: unknown): void {
  if (!sticky || !STICKY_COLOURS.includes(colour as StickyColour)) return;
  sticky.colour = colour as StickyColour;
  stickiesChanged(sticky);
}

// ---- Pinned to the desk -------------------------------------------------------
//
// A pinned sticky is the same object, drawn a second time where the writer can
// see it. On a phone there is no room for a floating layer, so a pinned sticky
// stays in the window, marked as pinned, and nothing floats over a 390px page.
function stickiesFloat(): boolean {
  return typeof isNarrowViewport === "function" ? !isNarrowViewport() : true;
}

function stickyViewport(): StickiesViewport {
  const bar = document.querySelector(".menu-bar")?.getBoundingClientRect();
  return { width: window.innerWidth, height: window.innerHeight, top: Math.ceil(bar?.bottom || 0) };
}

function pinSticky(sticky: Sticky | null | undefined): void {
  if (!sticky) return;
  if (sticky.pin) {
    sticky.pin = null;
    stickiesChanged(sticky);
    setStatus(tr("stickies_unpinned"));
    return;
  }
  const viewport = stickyViewport();
  const count = deskStickies.filter((item) => item.pin).length;
  sticky.pin = {
    ...clampStickyPosition(
      viewport.width - 260 - (count % 6) * 24,
      viewport.top + 36 + (count % 6) * 24,
      { width: 200, height: 140 },
      viewport,
    ),
    collapsed: false,
  };
  stickiesChanged(sticky);
  setStatus(tr(stickiesFloat() ? "stickies_pinned_status" : "stickies_pinned_phone"));
}

function deskStickiesHost(): HTMLElement {
  let host = document.getElementById("desk-stickies");
  if (!host) {
    host = document.createElement("div");
    host.id = "desk-stickies";
    host.className = "desk-stickies";
    (document.querySelector(".desktop") || document.body).append(host);
  }
  return host;
}

function buildDeskSticky(sticky: Sticky): HTMLElement {
  const node = document.createElement("article");
  node.className = "desk-sticky";
  node.dataset.stickyId = sticky.id;
  // Three children: the bar and the swatches are drawn (paintDeskStickyBar,
  // paintDeskStickySwatches); the textarea between them is the typing surface
  // (template §4) and stays the window's own element, outside both slots.
  const bar = document.createElement("div");
  bar.className = "desk-sticky-bar";
  const text = document.createElement("textarea");
  text.className = "desk-sticky-text";
  text.dataset.dictation = "off";
  text.setAttribute("aria-label", tr("stickies_text"));
  const colours = document.createElement("div");
  colours.className = "desk-sticky-colours";
  colours.setAttribute("role", "group");
  colours.setAttribute("aria-label", tr("sticky_colour"));
  node.append(bar, text, colours);
  return node;
}

function paintDeskStickyBar(node: HTMLElement, sticky: Sticky): void {
  const bar = node.querySelector(".desk-sticky-bar");
  if (!bar) return;
  drawInto(
    bar,
    "stickies:desk-bar",
    h(DeskStickyBarView, {
      unpinLabel: String(tr("stickies_unpin")),
      title: String(stickyTitle(sticky)),
      collapseLabel: String(tr("stickies_collapse")),
      expanded: !sticky.pin?.collapsed,
    }),
  );
}

function paintDeskStickySwatches(node: HTMLElement, sticky: Sticky): void {
  const colours = node.querySelector(".desk-sticky-colours");
  if (!colours) return;
  drawInto(
    colours,
    "stickies:desk-colours",
    h(DeskStickySwatchesView, {
      swatches: STICKY_COLOURS.map((colour) => ({ colour, label: String(tr(`sticky_colour_${colour}`)) })),
      current: sticky.colour,
    }),
  );
}

function renderDeskStickies(): void {
  const host = deskStickiesHost();
  const floating = stickiesFloat();
  const pinned = floating ? stickyList().filter((sticky) => sticky.pin && !sticky.done) : [];
  host.hidden = !pinned.length;
  const keep = new Set(pinned.map((sticky) => sticky.id));
  host.querySelectorAll<HTMLElement>(".desk-sticky").forEach((node) => {
    if (!keep.has(node.dataset.stickyId as string)) node.remove();
  });
  pinned.forEach((sticky) => {
    let node = host.querySelector<HTMLElement>(`.desk-sticky[data-sticky-id="${CSS.escape(sticky.id)}"]`);
    if (!node) {
      node = buildDeskSticky(sticky);
      host.append(node);
    }
    node.dataset.colour = sticky.colour;
    node.classList.toggle("is-collapsed", !!sticky.pin?.collapsed);
    node.style.setProperty("--sticky-x", `${sticky.pin?.x}px`);
    node.style.setProperty("--sticky-y", `${sticky.pin?.y}px`);
    paintDeskStickyBar(node, sticky);
    const text = node.querySelector(".desk-sticky-text") as HTMLTextAreaElement;
    // The pinned textarea is a typing surface too: keep the caret's own value.
    if (document.activeElement !== text) text.value = sticky.text;
    paintDeskStickySwatches(node, sticky);
  });
}

// 1:1 with the pointer: the grab offset is kept, so the corner you took hold
// of stays under the pointer the whole way.
function startDeskStickyDrag(event: PointerEvent, node: HTMLElement, bar: HTMLElement): void {
  const sticky = findSticky(node.dataset.stickyId);
  if (!sticky?.pin || event.button !== 0) return;
  const rect = node.getBoundingClientRect();
  const grabX = event.clientX - rect.left;
  const grabY = event.clientY - rect.top;
  bar.setPointerCapture?.(event.pointerId);
  node.classList.add("is-dragging");
  const move = (moveEvent: PointerEvent): void => {
    const pin = sticky.pin;
    if (!pin) return;
    const at = clampStickyPosition(moveEvent.clientX - grabX, moveEvent.clientY - grabY, rect, stickyViewport());
    pin.x = at.x;
    pin.y = at.y;
    node.style.setProperty("--sticky-x", `${at.x}px`);
    node.style.setProperty("--sticky-y", `${at.y}px`);
  };
  const end = (): void => {
    bar.removeEventListener("pointermove", move);
    bar.removeEventListener("pointerup", end);
    bar.removeEventListener("pointercancel", end);
    node.classList.remove("is-dragging");
    window.AISystem6DeskState.saveDeskState();
  };
  bar.addEventListener("pointermove", move);
  bar.addEventListener("pointerup", end);
  bar.addEventListener("pointercancel", end);
  event.preventDefault();
}

let deskStickiesWired = false;
function wireDeskStickies(): void {
  if (deskStickiesWired) return;
  deskStickiesWired = true;
  const host = deskStickiesHost();
  host.addEventListener("pointerdown", (event: PointerEvent) => {
    const target = event.target as Element | null;
    const bar = target?.closest<HTMLElement>(".desk-sticky-bar");
    if (!bar || target?.closest("button")) return;
    startDeskStickyDrag(event, bar.closest(".desk-sticky") as HTMLElement, bar);
  });
  host.addEventListener("click", (event: MouseEvent) => {
    const target = event.target as Element | null;
    const node = target?.closest<HTMLElement>(".desk-sticky");
    const sticky = findSticky(node?.dataset.stickyId);
    if (!sticky) return;
    const colour = target?.closest<HTMLElement>("[data-sticky-colour]")?.dataset.stickyColour;
    if (colour) return setStickyColour(sticky, colour);
    const verb = target?.closest<HTMLElement>("[data-desk-sticky]")?.dataset.deskSticky;
    if (verb === "unpin") return pinSticky(sticky);
    if (verb === "collapse") {
      if (!sticky.pin) return;
      sticky.pin.collapsed = !sticky.pin.collapsed;
      window.AISystem6DeskState.saveDeskState();
      renderDeskStickies();
    }
  });
  // Double-clicking the bar collapses, the way a Stickies title bar does.
  host.addEventListener("dblclick", (event: MouseEvent) => {
    const target = event.target as Element | null;
    const sticky = findSticky(
      target?.closest(".desk-sticky-bar")?.closest<HTMLElement>(".desk-sticky")?.dataset.stickyId,
    );
    if (!sticky?.pin) return;
    sticky.pin.collapsed = !sticky.pin.collapsed;
    window.AISystem6DeskState.saveDeskState();
    renderDeskStickies();
  });
  host.addEventListener("input", (event: Event) => {
    const target = event.target as Element | null;
    const field = target?.closest<HTMLTextAreaElement>(".desk-sticky-text");
    const sticky = findSticky(field?.closest<HTMLElement>(".desk-sticky")?.dataset.stickyId);
    if (!sticky || !field) return;
    sticky.text = field.value;
    touchSticky(sticky);
    const node = field.closest<HTMLElement>(".desk-sticky");
    if (node) paintDeskStickyBar(node, sticky);
    scheduleStickiesSave();
    if (stickiesParts?.root.isConnected) renderStickies();
  });
  window.addEventListener("resize", () => renderDeskStickies());
}

// ---- Wiring -------------------------------------------------------------------
let stickiesWired = false;

function attachStickies(): void {
  const parts = stickiesFields();
  if (!parts) return;
  if (!stickiesWired) {
    stickiesWired = true;
    parts.root.addEventListener("click", (event: MouseEvent) => {
      const target = event.target as Element | null;
      const tab = target?.closest<HTMLElement>("[data-stickies-view]");
      if (tab) return setStickiesView(tab.dataset.stickiesView);
      const colour = target?.closest<HTMLElement>(".stickies-detail [data-sticky-colour]")?.dataset.stickyColour;
      if (colour) return setStickyColour(selectedSticky(), colour);
      const row = target?.closest<HTMLElement>(".stickies-row");
      if (row && !target?.closest("[data-sticky-toggle]")) selectSticky(row.dataset.stickyId);
    });
    parts.list.addEventListener("change", (event: Event) => {
      const toggle = (event.target as Element | null)?.closest<HTMLInputElement>("[data-sticky-toggle]");
      if (toggle) toggleStickyDone(findSticky(toggle.dataset.stickyToggle), toggle.checked);
    });
    // One key clarifies: A makes an action, N a note. Arrow keys walk the list.
    parts.list.addEventListener("keydown", (event: KeyboardEvent) => {
      if (event.metaKey || event.ctrlKey || event.altKey) return;
      const key = event.key.toLowerCase();
      const sticky = selectedSticky();
      if ((key === "a" || key === "n") && sticky?.inbox) {
        event.preventDefault();
        clarifySelectedSticky(key === "a" ? "action" : "note");
        parts.list.querySelector<HTMLElement>(".stickies-row.is-current")?.focus();
        return;
      }
      if (event.key === "ArrowDown" || event.key === "ArrowUp") {
        event.preventDefault();
        const shown = stickiesInView(stickiesView);
        const at = shown.findIndex((item) => item.id === sticky?.id);
        const next = shown[Math.min(shown.length - 1, Math.max(0, at + (event.key === "ArrowDown" ? 1 : -1)))];
        if (next) selectSticky(next.id);
        parts.list.querySelector<HTMLElement>(".stickies-row.is-current")?.focus();
      }
    });
    parts.input.addEventListener("keydown", (event: KeyboardEvent) => {
      if (event.key !== "Enter" || (typeof eventIsTextComposition === "function" && eventIsTextComposition(event)))
        return;
      event.preventDefault();
      addStickyFromInput();
    });
    parts.text.addEventListener("input", () => {
      const sticky = selectedSticky();
      if (!sticky) return;
      sticky.text = parts.text.value;
      touchSticky(sticky);
      scheduleStickiesSave();
      const row = parts.list.querySelector<HTMLElement>(
        `.stickies-row[data-sticky-id="${CSS.escape(sticky.id)}"] .stickies-row-text`,
      );
      if (row) row.textContent = stickyTitle(sticky);
      renderDeskStickies();
    });
    parts.next.addEventListener("input", () => {
      const sticky = selectedSticky();
      if (!sticky?.held) return;
      sticky.held.next = parts.next.value;
      touchSticky(sticky);
      scheduleStickiesSave();
    });
    // Escape leaves at once; whatever was typed is already on the sticky.
    parts.root.addEventListener("keydown", (event: KeyboardEvent) => {
      if (event.key !== "Escape") return;
      event.preventDefault();
      clearTimeout(stickiesSaveTimer);
      window.AISystem6DeskState.saveDeskState();
      window.AISystem6WindowManager.closeWindow("todo");
    });
  }
  renderStickies();
}

// The way back, and the only way out of a held thought. The window opens and
// the caret returns to the character you left. A window that no longer holds
// that field still opens: being back in the right room is most of the point.
async function resumeMyPlace(): Promise<void> {
  const chosen = stickiesParts?.root.isConnected && stickiesView === "held" ? selectedSticky() : null;
  const thought = (chosen?.held ? chosen : latestHeldThought()) as HeldSticky | null;
  const held = thought?.held;
  if (!held) return;
  window.AISystem6WindowManager.closeWindow("todo");
  await window.AISystem6WindowManager.openWindow(held.where);
  const field = held.fieldId ? document.getElementById(held.fieldId) : null;
  if (!(field instanceof HTMLTextAreaElement)) {
    setStatus(tr("held_place_slip_back", heldThoughtWhere(thought), heldThoughtAgo(thought)));
    return;
  }
  const start = Math.min(held.start, field.value.length);
  const end = Math.min(Math.max(held.end, start), field.value.length);
  field.focus({ preventScroll: true });
  field.setSelectionRange(start, end);
  const landed = !held.sentence || heldPlaceSentence(field.value, start) === held.sentence;
  setStatus(
    landed
      ? tr("held_place_slip_back", heldThoughtWhere(thought), heldThoughtAgo(thought))
      : tr("held_place_slip_moved", heldThoughtWhere(thought)),
  );
}

function bootStickies(): void {
  migrateLegacyStickies();
  wireDeskStickies();
  renderDeskStickies();
  if (typeof updateMenuState === "function") updateMenuState();
}

// The names the classic desk calls this window by. features/stickies.js calls
// the installer first thing when the lazy module loads (template §2), then
// registers the application, then boots it.
const stickiesWindow = {
  normalizeSticky,
  stickiesFromLegacy,
  mergeLegacyStickies,
  migrateLegacyStickies,
  stickyIsStale,
  stickiesInView,
  touchSticky,
  findSticky,
  clarifySticky,
  clampStickyPosition,
  scheduleStickiesSave,
  buildStickiesWindow,
  stickiesFields,
  stickyTitle,
  selectedSticky,
  stickyMeta,
  renderStickiesContext,
  renderStickies,
  openStickies,
  setStickiesView,
  selectSticky,
  stickiesChanged,
  addStickyFromInput,
  addSticky,
  clarifySelectedSticky,
  toggleStickyDone,
  deleteSelectedSticky,
  undoStickyDelete,
  setStickyColour,
  stickiesFloat,
  stickyViewport,
  pinSticky,
  deskStickiesHost,
  buildDeskSticky,
  renderDeskStickies,
  startDeskStickyDrag,
  wireDeskStickies,
  attachStickies,
  resumeMyPlace,
  bootStickies,
} as const;

export function installStickiesWindow(): void {
  Object.assign(window, stickiesWindow);
}

// Names other desk modules read through window (they publish here, and a
// reader that must not import this module reads them as window properties).
declare global {
  interface Window {
    openStickies: typeof openStickies;
  }
}
