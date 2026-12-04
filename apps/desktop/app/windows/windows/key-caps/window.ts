// Key Caps' command sheet: every command the application in front offers, with
// its key, searchable and runnable; the shortcut grid below it from the same
// registry; and the character map's insert gesture.
//
// The *craft editors generate their cheat sheet from the same command table
// that builds their menus and dispatches their keys, so it cannot drift. The
// desk already has that table on screen: the menu bar the foreground
// application rendered, with each row's action, label, key equivalent and
// enabled state kept current by updateMenuState(). The sheet reads those rows
// rather than a second list, so a command added to a menu shows up here, and a
// command that is greyed in the menu is greyed here.
//
// Key Caps is a desk accessory, so opening it leaves the menu bar with the
// application behind it; that is the application the sheet describes.
//
// Its classic module (features/command-sheet.js) is lazy, so the window
// installs when that module loads, and its loader brings the islands bundle in
// first (template §2). The window's static markup and the character-map buttons
// stay in index.html; what stays classic is the key-binding registry
// (actions.js), the menu text helpers and the shared text targets the character
// insert reaches.

import { lastTextTarget, promptInput, teachTextBodyInput } from "../../../../app.ts";
import { keyboardShortcutRegistry, shortcutDisplayLabel, shortcutRowText } from "../../../core/actions.ts";
import { tr } from "../../../core/config.ts";
import { setStatus } from "../../../core/persistence-status.ts";

interface CommandSheetState {
  query: string;
  rows: CommandSheetRow[];
}

interface CommandSheetRow {
  action: string;
  label: string;
  menu: string;
  key: string;
  enabled: boolean;
}

const sheetState: CommandSheetState = { query: "", rows: [] };

function commandSheetRows(): CommandSheetRow[] {
  const rows: CommandSheetRow[] = [];
  for (const menu of document.querySelectorAll<HTMLElement>(".menu-bar .menu[data-app-menu]")) {
    if (menu.classList.contains("is-hidden")) continue;
    const menuTitle = menu.querySelector(":scope > button")?.textContent?.trim() || "";
    for (const button of menu.querySelectorAll<HTMLButtonElement>(".menu-popover button[data-action]")) {
      if (button.closest(".is-hidden")) continue;
      const action = button.dataset.action;
      // Rows that only open another document are a list, not a command.
      if (!action || action.startsWith("open-chat-file:")) continue;
      const label = typeof shortcutRowText === "function" ? shortcutRowText(button) : button.textContent?.trim() || "";
      if (!label) continue;
      rows.push({
        action,
        label,
        menu: menuTitle,
        key: button.dataset.shortcut || "",
        enabled: !button.disabled,
      });
    }
  }
  // One action can sit in two menus; the sheet lists it once.
  const seen = new Set<string>();
  return rows.filter((row) => (seen.has(row.action) ? false : (seen.add(row.action), true)));
}

function commandSheetMatches(row: CommandSheetRow, query: string): boolean {
  if (!query) return true;
  const haystack = `${row.label} ${row.menu} ${row.key}`.toLocaleLowerCase();
  return query
    .toLocaleLowerCase()
    .split(/\s+/)
    .filter(Boolean)
    .every((word) => haystack.includes(word));
}

function commandSheetHost(): HTMLElement | null {
  const pane = document.querySelector<HTMLElement>('[data-window="keyCaps"] .key-caps-pane');
  if (!pane) return null;
  let host = pane.querySelector<HTMLElement>(".command-sheet");
  if (host) return host;
  host = document.createElement("section");
  host.className = "command-sheet";
  host.innerHTML = `
      <h3 class="command-sheet-title"></h3>
      <label class="visually-hidden" for="command-sheet-search"></label>
      <input class="command-sheet-search" id="command-sheet-search" type="search" autocomplete="off" spellcheck="false">
      <ul class="command-sheet-list" role="list"></ul>
      <p class="command-sheet-empty" hidden></p>`;
  pane.prepend(host);
  const search = host.querySelector<HTMLInputElement>(".command-sheet-search");
  search?.addEventListener("input", () => {
    sheetState.query = search.value;
    renderCommandSheetList();
  });
  search?.addEventListener("keydown", (event: KeyboardEvent) => {
    if (event.key === "ArrowDown") {
      event.preventDefault();
      host?.querySelector<HTMLElement>(".command-sheet-row:not(:disabled)")?.focus();
    } else if (event.key === "Enter" && !event.isComposing) {
      event.preventDefault();
      host?.querySelector<HTMLElement>(".command-sheet-row:not(:disabled)")?.click();
    }
  });
  host.querySelector<HTMLElement>(".command-sheet-list")?.addEventListener("keydown", (event: KeyboardEvent) => {
    if (event.key !== "ArrowDown" && event.key !== "ArrowUp") return;
    const buttons = [...(host?.querySelectorAll<HTMLButtonElement>(".command-sheet-row:not(:disabled)") || [])];
    const index = buttons.indexOf(document.activeElement as HTMLButtonElement);
    if (index < 0) return;
    event.preventDefault();
    const next = buttons[index + (event.key === "ArrowDown" ? 1 : -1)];
    if (next) next.focus();
    else if (event.key === "ArrowUp") search?.focus();
  });
  host.addEventListener("click", (event) => {
    const button = (event.target as Element | null)?.closest<HTMLButtonElement>(".command-sheet-row");
    if (!button || button.disabled) return;
    // The command runs for the application behind Key Caps, exactly as its
    // menu row would.
    window.AISystem6Actions.handleAction(button.dataset.action || "");
  });
  return host;
}

function renderCommandSheetList(): void {
  const host = commandSheetHost();
  if (!host) return;
  const list = host.querySelector<HTMLElement>(".command-sheet-list");
  if (!list) return;
  const visible = sheetState.rows.filter((row) => commandSheetMatches(row, sheetState.query.trim()));
  const fragment = document.createDocumentFragment();
  let lastMenu = "";
  for (const row of visible) {
    if (row.menu !== lastMenu) {
      lastMenu = row.menu;
      const heading = document.createElement("li");
      heading.className = "command-sheet-menu";
      heading.textContent = row.menu;
      fragment.append(heading);
    }
    const item = document.createElement("li");
    const button = document.createElement("button");
    button.type = "button";
    button.className = "command-sheet-row";
    button.dataset.action = row.action;
    button.disabled = !row.enabled;
    const label = document.createElement("span");
    label.className = "command-sheet-label";
    label.textContent = row.label;
    const key = document.createElement("kbd");
    key.className = "command-sheet-key";
    key.textContent = row.key;
    button.append(label, key);
    item.append(button);
    fragment.append(item);
  }
  list.replaceChildren(fragment);
  const empty = host.querySelector<HTMLElement>(".command-sheet-empty");
  if (empty) {
    empty.hidden = visible.length > 0;
    empty.textContent = tr("command_sheet_none");
  }
}

// Key Caps prints two lists of the same table: this command sheet, and the
// shortcut grid below it. Both are only on screen while the window is open,
// so both live here rather than in the boot bundle — the product's key
// bindings are the registry's (actions.js), read at render time.
function renderShortcutGrid(): void {
  const grid = document.querySelector<HTMLElement>("#shortcut-grid");
  if (!grid) return;
  const fragment = document.createDocumentFragment();
  for (const shortcut of keyboardShortcutRegistry.filter((entry) => entry.keyCaps)) {
    const key = document.createElement("span");
    const label = document.createElement("b");
    key.textContent = shortcutDisplayLabel(shortcut);
    label.textContent = tr(shortcut.labelKey);
    fragment.append(key, label);
  }
  grid.replaceChildren(fragment);
}

function renderCommandSheet({ focus = false }: { focus?: boolean } = {}): void {
  const host = commandSheetHost();
  if (!host) return;
  sheetState.rows = commandSheetRows();
  renderShortcutGrid();
  const appName = document.querySelector("#current-app-menu-label")?.textContent?.trim() || "";
  const title = host.querySelector<HTMLElement>(".command-sheet-title");
  if (title) {
    title.textContent = appName ? tr("command_sheet_title_for", appName) : tr("command_sheet_title");
  }
  const label = host.querySelector<HTMLElement>('label[for="command-sheet-search"]');
  if (label) label.textContent = tr("command_sheet_search");
  const search = host.querySelector<HTMLInputElement>(".command-sheet-search");
  if (search) {
    // Written only when they change: the field may be mid-composition (IME contract).
    const placeholder = tr("command_sheet_search");
    if (search.placeholder !== placeholder) search.placeholder = placeholder;
    if (search.value !== sheetState.query) search.value = sheetState.query;
  }
  renderCommandSheetList();
  if (focus) search?.focus();
}

// ---- The character map ------------------------------------------------------
//
// The board belongs to Key Caps: pressing a character puts it where the writer
// was last typing. wireup.js forwards the click here after making sure this
// module (and so this window) is loaded.

type CharacterInsertTarget = HTMLTextAreaElement | HTMLInputElement;

function getCharacterInsertTarget(): CharacterInsertTarget | null {
  const lastTarget = lastTextTarget as CharacterInsertTarget | null;
  if (lastTarget && document.contains(lastTarget) && !lastTarget.disabled && !lastTarget.readOnly) {
    const host = lastTarget.closest?.("[data-window]");
    if (!host || !host.classList.contains("is-hidden")) return lastTarget;
  }
  const teachText =
    typeof window.AISystem6WindowManager?.getWindow === "function"
      ? window.AISystem6WindowManager.getWindow("teachText")
      : null;
  if (teachText && !teachText.classList.contains("is-hidden")) return teachTextBodyInput;
  const assistant =
    typeof window.AISystem6WindowManager?.getWindow === "function"
      ? window.AISystem6WindowManager.getWindow("assistant")
      : null;
  return assistant && !assistant.classList.contains("is-hidden") ? promptInput : null;
}

function insertCharacter(character: string): void {
  const target = getCharacterInsertTarget();
  if (!target) {
    setStatus(tr("key_caps_needs_text_field"));
    return;
  }
  const start = target.selectionStart ?? target.value.length;
  const end = target.selectionEnd ?? target.value.length;
  target.focus();
  target.setRangeText(character, start, end, "end");
  target.dispatchEvent(new Event("input", { bubbles: true }));
  const where =
    (target.closest?.("[data-window]") as HTMLElement | null)?.querySelector?.(".title-bar h2")?.textContent?.trim() ||
    (target === teachTextBodyInput ? tr("teachtext") : target === promptInput ? tr("assistant_title") : "");
  setStatus(where ? tr("character_inserted_into", where) : tr("character_inserted"), { notify: true });
}

// Exactly the two names the classic module put on window: the frozen API (the
// loader's flag, read as window.AISystem6CommandSheet) and the character map's
// insert, which wireup calls by name. Everything else stays on the API object.
const keyCapsWindow = {
  insertCharacter,
  AISystem6CommandSheet: Object.freeze({
    render: renderCommandSheet,
    renderShortcutGrid,
    rows: commandSheetRows,
    matches: commandSheetMatches,
  }),
} as const;

export function installKeyCapsWindow(): void {
  Object.assign(window, keyCapsWindow);
}
