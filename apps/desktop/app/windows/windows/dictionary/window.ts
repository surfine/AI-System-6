// The Dictionary window, whole: the term lookup that falls back from the
// writer's own word to the system dictionary to a model draft, the writer's own
// word list (Keep / Delete / correct), the recent lookups, and the System Help
// topic list and Get Info entry with its Look Up / Ask / Open actions.
//
// The file it left (features/dictionary-help.js) is now only this window's
// installer and its application registration; the system dictionary data and
// ensureSystemDictionaryData stay in app.js because other boot modules load and
// read them, and selectedSystemHelpGroup stays there because wireup.js writes
// it before this module can load. selectedSystemHelpEntryId also stays in
// app.js: the installer's registered command reads it. The module is lazy, so
// the window rides the lazy islands bundle and installs when the module loads
// (template §2).

import { type ComponentChild, h } from "preact";
import { currentLanguage, ensureSystemDictionaryData, getLocalModelRequestName, refreshSystemSelectControl, selectedSystemHelpGroup, systemDictionaryEntries, assignSelectedSystemHelpEntryId, dictionaryMaxSelectionChars, dictionaryQueryInput, dictionaryRecentEl, dictionaryResultEl, dictionarySourceEl, dictionaryTermEl, promptInput, selectedSystemHelpEntryId, systemHelpCountEl, systemHelpDetailEl, systemHelpGroupSelect, systemHelpListEl, systemHelpQueryInput, systemHelpScopeEl } from "../../../../app.ts";
import { markGrayAffordance } from "../../../core/balloon-help.ts";
import { fetchModelPayload } from "../../../core/chat-messages.ts";
import { paintDeskIsland, tr, withMarkdownModelMessages } from "../../../core/config.ts";
import { friendlyLocalModelError } from "../../../core/local-model-connection.ts";
import { markdownToSystemHtml } from "../../../core/markdown.ts";
import {
  beginLongTask,
  endLongTask,
  getLongTaskSignal,
  isAbortError,
  readChatJson,
  setStatus,
} from "../../../core/persistence-status.ts";
import { resolveWritingRoutePrompt } from "../../../core/question-sheet.ts";
import { normalizeSystemIconId, systemIconSvg } from "../../../core/system-icons.ts";
import { getActiveProject } from "../../../features/project-disk.ts";
import { countSelectionWords, sourceContextText } from "../../../features/selection-services.ts";
import { languageDisplayName } from "../../../features/translation.ts";
import { composingIn } from "../../composition.ts";
import { drawInto } from "../../slot.ts";
import { DictionaryResultView, SystemHelpDetailView, type SystemHelpGroup, SystemHelpListView } from "./view.tsx";

// Each draw of a converted slot is a new drawing, not an update of the last
// one. The classic code wrote every one of these views with innerHTML, which
// replaced the nodes wholesale: a row was a new node, a class the desk's frame
// scroll bars had added to the old node was gone until they added it again, the
// list's scroll offset reset, and an imperative selection toggle could never go
// stale behind a diff. drawInto's key names the drawing, so a serial makes
// every call a new one and keeps that behaviour exactly.
let dictionaryDrawSerial = 0;

function drawFresh(container: Element, name: string, view: ComponentChild): void {
  dictionaryDrawSerial += 1;
  drawInto(container, `${name}:${dictionaryDrawSerial}`, view);
}

interface DictionaryWordParts {
  list: HTMLElement;
  count: HTMLElement;
  definition: HTMLTextAreaElement;
  avoid: HTMLInputElement;
  keep: HTMLButtonElement;
  remove: HTMLButtonElement | null;
}

interface ProjectDictionaryTerm {
  id?: string;
  term: string;
  aliases?: string[];
  definition?: string;
  avoid?: string[];
  kind?: string;
  createdAt?: string;
  updatedAt?: string;
  [field: string]: unknown;
}

interface DictionarySelectionContext {
  surface?: string;
  label?: string;
  text?: string;
  fullText?: string;
  start?: number;
  end?: number;
  source?: { title?: string; [field: string]: unknown };
  [field: string]: unknown;
}

interface DictionaryResultInput {
  term?: unknown;
  language?: string;
  kind?: unknown;
  definition?: string;
  shortDefinition?: string;
  chineseExplanation?: string;
  chinese?: string;
  example?: string;
  exampleSentence?: string;
  examples?: Array<{ text?: string }>;
  markdown?: string;
  sourceLabel?: string;
  sourceContext?: string;
  sourceSurface?: string;
  systemHelpId?: string;
  selectionStart?: number | null;
  selectionEnd?: number | null;
  model?: string;
  updatedAt?: string;
  [field: string]: unknown;
}

interface DictionaryResult {
  term: string;
  language: string;
  kind: string;
  definition: string;
  chineseExplanation: string;
  example: string;
  markdown: string;
  sourceMode: string;
  sourceLabel: string;
  sourceContext: string;
  sourceSurface: string;
  systemHelpId: string;
  selectionStart: number | null;
  selectionEnd: number | null;
  model: string;
  updatedAt: string;
}

let currentDictionaryResult: DictionaryResult | null = null;
let dictionaryRecentResults: DictionaryResult[] = [];

function normalizeDictionaryTerm(text?: unknown): string {
  return String(text || "")
    .replace(/\s+/g, " ")
    .trim()
    .replace(/^[`"'“”‘’「『《（([{<\s]+/, "")
    .replace(/[`"'“”‘’」』》）)\]}>.,;:!?，。；：！？\s]+$/, "")
    .trim();
}

function detectDictionaryTermLanguage(term?: unknown): string {
  const value = String(term || "");
  const hasHan = /[\u3400-\u9fff]/.test(value);
  const hasLatin = /[A-Za-z]/.test(value);
  if (hasHan && hasLatin) return "mixed";
  if (hasHan) return "zh";
  if (hasLatin) return "en";
  return "unknown";
}

function getProjectDictionaryTerm(term?: unknown): ProjectDictionaryTerm | null {
  const project = getActiveProject();
  const terms = project?.dictionaryTerms as ProjectDictionaryTerm[] | undefined;
  const normalized = normalizeDictionaryTerm(term).toLowerCase();
  return (
    terms?.find((item) =>
      [item.term, ...(item.aliases || [])].some((alias) => normalizeDictionaryTerm(alias).toLowerCase() === normalized),
    ) || null
  );
}

// The desk holds the entries as an untyped binding it fills on load; this window reads them as the entries they are.
const deskDictionaryEntries = () => systemDictionaryEntries as SystemDictionaryEntry[];

function getSystemDictionaryTerm(term?: unknown): SystemDictionaryEntry | null {
  const normalized = normalizeDictionaryTerm(term).toLowerCase();
  if (!normalized) return null;
  return (
    deskDictionaryEntries().find((entry) =>
      [entry.term, ...(entry.aliases || [])].some(
        (alias) => normalizeDictionaryTerm(alias).toLowerCase() === normalized,
      ),
    ) || null
  );
}

function systemHelpEntryId(entry?: SystemDictionaryEntry | null): string {
  return (
    entry?.id ||
    normalizeDictionaryTerm(entry?.term)
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-|-$/g, "")
  );
}

function getSystemHelpEntryById(id?: unknown): SystemDictionaryEntry | null {
  return deskDictionaryEntries().find((entry) => systemHelpEntryId(entry) === id) || null;
}

// Group order is the reading order of the window: the writing route first, then
// the tools a writer summons, then models, then the desktop, then the rules.
const systemHelpGroupOrder = ["route", "tools", "model", "desktop", "concept"];

function systemHelpGroupLabel(group?: unknown): string {
  return tr(`system_help_group_${group || "concept"}`);
}

function systemHelpEntryIcon(entry?: SystemDictionaryEntry | null): string {
  return entry?.icon || "systemHelp";
}

function systemHelpRouteEntries(): SystemDictionaryEntry[] {
  return deskDictionaryEntries()
    .filter((entry) => entry.routeStop)
    .sort((left, right) => (left.routeStop || 0) - (right.routeStop || 0));
}

function systemHelpActionLabel(entry?: SystemDictionaryEntry | null): string {
  if (!entry?.action) return "";
  // An entry may name its own verb ("Insert File Floppy"); otherwise the desk
  // opens the object.
  const own = currentLanguage === "zh" ? entry.actionLabelZh : entry.actionLabel;
  if (own) return own;
  const objectName = currentLanguage === "zh" ? entry.termZh || entry.term : entry.term;
  return `${tr("system_help_open_feature")} ${objectName}`;
}

function systemHelpLocalizedDefinition(entry?: SystemDictionaryEntry | null): string {
  if (!entry) return "";
  if (currentLanguage === "zh") {
    return entry.definitionZh || entry.chineseExplanation || entry.definition || "";
  }
  return entry.definition || entry.definitionEn || entry.chineseExplanation || "";
}

function systemHelpLocalizedExample(entry?: SystemDictionaryEntry | null): string {
  if (!entry) return "";
  return currentLanguage === "zh" ? entry.exampleZh || "" : entry.example || "";
}

function systemHelpAssistantPrompt(): string {
  if (currentLanguage === "zh") {
    return "请说明我在当前写作任务里应该怎样使用这个 AI System 6 概念。";
  }
  return "Explain how I should use this AI System 6 concept in my current work.";
}

function systemHelpSearchHaystack(entry: SystemDictionaryEntry): string {
  return [
    entry.term,
    entry.termZh,
    ...(entry.aliases || []),
    entry.category,
    entry.definition,
    entry.definitionZh,
    entry.chineseExplanation,
    entry.example,
    entry.exampleZh,
  ]
    .filter(Boolean)
    .map((value) => String(value).toLowerCase())
    .join("\n");
}

function filteredSystemHelpEntries(): SystemDictionaryEntry[] {
  const query = normalizeDictionaryTerm(systemHelpQueryInput?.value || "").toLowerCase();
  return deskDictionaryEntries().filter((entry) => {
    const groupMatches = selectedSystemHelpGroup === "all" || entry.category === selectedSystemHelpGroup;
    if (!groupMatches) return false;
    if (!query) return true;
    return systemHelpSearchHaystack(entry).includes(query);
  });
}

// The route reads in route order; every other group keeps its authored order.
function orderedSystemHelpEntries(entries: SystemDictionaryEntry[]): SystemDictionaryEntry[] {
  return [...entries].sort((left, right) => {
    const leftGroup = systemHelpGroupOrder.indexOf(left.category);
    const rightGroup = systemHelpGroupOrder.indexOf(right.category);
    if (leftGroup !== rightGroup) return leftGroup - rightGroup;
    if (left.routeStop && right.routeStop) return left.routeStop - right.routeStop;
    if (left.routeStop) return -1;
    if (right.routeStop) return 1;
    return deskDictionaryEntries().indexOf(left) - deskDictionaryEntries().indexOf(right);
  });
}

function syncSystemHelpGroupSelect(): void {
  if (!systemHelpGroupSelect) return;
  const groups = systemHelpGroupOrder.filter((group) =>
    deskDictionaryEntries().some((entry) => entry.category === group),
  );
  const options = [{ value: "all", label: tr("system_help_all") }].concat(
    groups.map((group) => ({ value: group, label: systemHelpGroupLabel(group) })),
  );
  systemHelpGroupSelect.replaceChildren();
  options.forEach(({ value, label }) => {
    const option = document.createElement("option");
    option.value = value;
    option.textContent = label;
    systemHelpGroupSelect.append(option);
  });
  systemHelpGroupSelect.value = options.some((option) => option.value === selectedSystemHelpGroup)
    ? selectedSystemHelpGroup
    : "all";
  // The System 6 select harness mirrors the native options, so repopulating
  // them has to refresh the visible control.
  refreshSystemSelectControl(systemHelpGroupSelect);
}

// Moves the list selection without re-rendering the rows, so the scroll
// offset and keyboard focus survive the tap. Only the detail pane redraws.
function selectSystemHelpEntry(id: string): void {
  if (!systemHelpListEl || !systemHelpDetailEl) return;
  assignSelectedSystemHelpEntryId(id);
  systemHelpListEl.querySelectorAll<HTMLElement>("[data-help-entry]").forEach((row) => {
    const isSelected = row.dataset.helpEntry === id;
    row.classList.toggle("is-selected", isSelected);
    row.setAttribute("aria-selected", isSelected ? "true" : "false");
  });
  renderSystemHelpDetail(getSystemHelpEntryById(id));
}

function renderSystemHelp(): void {
  if (!systemHelpListEl || !systemHelpDetailEl) return;

  const query = normalizeDictionaryTerm(systemHelpQueryInput?.value || "");
  const visibleEntries = orderedSystemHelpEntries(filteredSystemHelpEntries());
  const visibleIds = new Set(visibleEntries.map(systemHelpEntryId));

  if (!selectedSystemHelpEntryId || !visibleIds.has(selectedSystemHelpEntryId)) {
    assignSelectedSystemHelpEntryId(systemHelpEntryId(visibleEntries[0]) || systemHelpEntryId(deskDictionaryEntries()[0]));
  }

  syncSystemHelpGroupSelect();

  if (systemHelpScopeEl) {
    paintDeskIsland("statusCell", systemHelpScopeEl, {
      text: String(query ? tr("system_help_searching", query) : tr("system_help_terms")),
    });
  }
  if (systemHelpCountEl) {
    paintDeskIsland("statusCell", systemHelpCountEl, {
      text: String(tr("system_help_count", visibleEntries.length, deskDictionaryEntries().length)),
    });
  }

  if (!visibleEntries.length) {
    paintDeskIsland("projectDiskEmpty", systemHelpListEl, {
      message: String(tr("system_help_empty")),
      className: "empty-folder-note",
    });
    paintDeskIsland("projectDiskEmpty", systemHelpDetailEl, {
      message: String(tr("system_help_empty")),
      className: "empty-folder-note",
    });
    return;
  }

  // The list is the view's: one heading per group, one option per object. The
  // row click selects through selectSystemHelpEntry, which still moves the
  // selection without rebuilding the list, so the scroll offset and the
  // focused row survive a tap (the list itself is only redrawn when the
  // filter, the query or the language changes it).
  const groups: SystemHelpGroup[] = [];
  let renderedGroup = "";
  let group: SystemHelpGroup | null = null;
  for (const entry of visibleEntries) {
    if (!group || entry.category !== renderedGroup) {
      renderedGroup = entry.category;
      group = { label: systemHelpGroupLabel(entry.category), rows: [] };
      groups.push(group);
    }
    const icon = systemHelpEntryIcon(entry);
    const secondaryName = currentLanguage === "zh" ? entry.termZh || "" : "";
    group.rows.push({
      id: systemHelpEntryId(entry),
      term: entry.term,
      secondary: secondaryName && secondaryName !== entry.term ? secondaryName : "",
      iconId: normalizeSystemIconId(icon),
      iconSvg: systemIconSvg(icon, { size: "help-row" }),
    });
  }
  drawFresh(
    systemHelpListEl,
    "dictionary:system-help-list",
    h(SystemHelpListView, {
      groups,
      selected: String(selectedSystemHelpEntryId || ""),
      onSelect: selectSystemHelpEntry,
    }),
  );

  const selectedEntry = getSystemHelpEntryById(selectedSystemHelpEntryId) || visibleEntries[0];
  renderSystemHelpDetail(selectedEntry);
}

// The entry reads like a Get Info window: object header, then labelled rows the
// user does not have to guess at, then the actions the object itself owns.
function renderSystemHelpDetail(entry?: SystemDictionaryEntry | null): void {
  if (!systemHelpDetailEl || !entry) return;
  // Aliases stay language-matched: an English desk does not list 术语表.
  const aliases = (entry.aliases || []).filter(
    (alias: unknown) =>
      normalizeDictionaryTerm(alias) !== normalizeDictionaryTerm(entry.term) &&
      normalizeDictionaryTerm(alias) !== normalizeDictionaryTerm(entry.termZh) &&
      (currentLanguage === "zh" || detectDictionaryTermLanguage(alias) !== "zh"),
  );
  const relatedEntries = (entry.related || [])
    .map((id) => getSystemHelpEntryById(id))
    .filter((related): related is SystemDictionaryEntry => !!related);
  // System Help never offers to open System Help; the window is already here.
  const actionLabel = entry.action === "open-system-help" ? "" : systemHelpActionLabel(entry);
  const definition = systemHelpLocalizedDefinition(entry);
  const example = systemHelpLocalizedExample(entry);
  const secondaryName = currentLanguage === "zh" && entry.termZh && entry.termZh !== entry.term ? entry.termZh : "";
  const icon = systemHelpEntryIcon(entry);
  // The route line belongs to route objects only.
  const routeStops =
    entry.category === "route"
      ? systemHelpRouteEntries().map((stop) => ({
          label: currentLanguage === "zh" ? stop.termZh || stop.term : stop.term,
          current: stop.id === entry.id,
        }))
      : [];

  drawFresh(
    systemHelpDetailEl,
    "dictionary:system-help-detail",
    h(SystemHelpDetailView, {
      term: entry.term,
      iconId: normalizeSystemIconId(icon),
      iconSvg: systemIconSvg(icon, { size: "help-object" }),
      secondary: secondaryName || "",
      groupLabel: systemHelpGroupLabel(entry.category),
      labels: {
        position: tr("system_help_position"),
        definition: tr("system_help_definition"),
        example: tr("dictionary_example"),
        aliases: tr("system_help_aliases"),
        related: tr("system_help_related"),
        lookup: tr("system_help_lookup_dictionary"),
        ask: tr("system_help_ask_assistant"),
      },
      routeStops,
      definition,
      example,
      aliases: aliases.map((alias: unknown) => String(alias)),
      related: relatedEntries.map((related) => ({
        id: systemHelpEntryId(related),
        label: currentLanguage === "zh" ? related.termZh || related.term : related.term,
      })),
      openLabel: actionLabel,
      onLookup: () => openDictionaryForSystemHelpEntry(entry),
      onAsk: () => askAssistantAboutSystemHelpEntry(entry),
      onOpen: () => {
        if (entry.action) window.AISystem6Actions.handleAction(entry.action);
        setStatus(tr("system_help_opened", entry.term));
      },
      onRelated: (id) => {
        assignSelectedSystemHelpEntryId(id || null);
        renderSystemHelp();
      },
    }),
  );
}

async function openSystemHelpEntry(termOrId?: unknown): Promise<void> {
  await ensureSystemDictionaryData();
  const normalized = normalizeDictionaryTerm(termOrId).toLowerCase();
  const entry =
    getSystemHelpEntryById(termOrId) ||
    deskDictionaryEntries().find((item) =>
      [item.term, ...(item.aliases || [])].some((alias) => normalizeDictionaryTerm(alias).toLowerCase() === normalized),
    );
  if (entry) assignSelectedSystemHelpEntryId(systemHelpEntryId(entry));
  renderSystemHelp();
  window.AISystem6WindowManager.openWindow("systemHelp");
}

function openDictionaryForSystemHelpEntry(entry?: SystemDictionaryEntry | null): void {
  if (!entry) return;
  const result = normalizeSystemDictionaryResult(entry, {
    text: entry.term,
    surface: "systemHelp",
    source: { title: tr("system_help") },
  });
  renderDictionaryResult(result);
  window.AISystem6WindowManager.openWindow("dictionary");
}

function askAssistantAboutSystemHelpEntry(entry?: SystemDictionaryEntry | null): void {
  if (!entry) return;
  const definition = systemHelpLocalizedDefinition(entry);
  const example = systemHelpLocalizedExample(entry);
  promptInput.value = [
    `${tr("system_help")}: ${entry.term}`,
    "",
    definition,
    example ? `${tr("dictionary_example")}: ${example}` : "",
    "",
    systemHelpAssistantPrompt(),
  ]
    .filter(Boolean)
    .join("\n");
  window.AISystem6WindowManager.openWindow("assistant");
  promptInput.focus();
  setStatus(tr("system_help_sent_assistant"));
}

function normalizeSystemDictionaryResult(
  entry: SystemDictionaryEntry,
  context?: DictionarySelectionContext | null,
): DictionaryResult {
  const definition = systemHelpLocalizedDefinition(entry);
  const example = systemHelpLocalizedExample(entry);
  return normalizeDictionaryResult(
    {
      term: entry.term,
      language: currentLanguage,
      kind: entry.kind,
      definition,
      chineseExplanation: "",
      example,
      sourceLabel: tr("system_help"),
      systemHelpId: systemHelpEntryId(entry),
    },
    entry.term,
    context,
    tr("dictionary_system_source"),
  );
}

function quickDictionaryKind(term?: unknown, language = detectDictionaryTermLanguage(term)): string {
  const value = String(term || "").trim();
  if (language === "zh") return value.length > 1 ? "phrase" : "word";
  if (/\s/.test(value)) return "phrase";
  return "word";
}

function stripDictionaryMarkdownFence(markdown?: unknown): string {
  return String(markdown || "")
    .replace(/^```(?:markdown|md)?\s*/i, "")
    .replace(/\s*```$/i, "")
    .trim();
}

function dictionaryMarkdownField(markdown: unknown, labels: string[]): string {
  const source = stripDictionaryMarkdownFence(markdown);
  const labelPattern = labels.map((label) => label.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")).join("|");
  const match = source.match(
    new RegExp(`(?:^|\\n)\\s*(?:[-*]\\s*)?(?:\\*\\*)?(?:${labelPattern})(?:\\*\\*)?\\s*[:：]\\s*(.+)`, "i"),
  );
  return match?.[1]?.trim() || "";
}

function dictionaryMarkdownDefinition(markdown?: unknown): string {
  const source = stripDictionaryMarkdownFence(markdown);
  const headingMatch = source.match(/(?:^|\n)#{2,4}\s*(?:Definition|释义|解释)\s*\n+([\s\S]*?)(?=\n#{2,4}\s+|$)/i);
  if (headingMatch?.[1]) return headingMatch[1].trim();
  const field = dictionaryMarkdownField(source, ["Definition", "释义", "解释"]);
  if (field) return field;
  return source
    .split("\n")
    .map((line) => line.trim())
    .filter((line) => line && !line.startsWith("#") && !/^(kind|类型|language|语言|example|例句)\s*[:：]/i.test(line))
    .join("\n")
    .trim();
}

function dictionaryMarkdownExample(markdown?: unknown): string {
  const source = stripDictionaryMarkdownFence(markdown);
  const headingMatch = source.match(/(?:^|\n)#{2,4}\s*(?:Example|例句|用例)\s*\n+([\s\S]*?)(?=\n#{2,4}\s+|$)/i);
  if (headingMatch?.[1]) return headingMatch[1].trim();
  return dictionaryMarkdownField(source, ["Example", "例句", "用例"]);
}

function normalizeDictionaryMarkdownResult(
  markdown: unknown,
  term: unknown,
  context: DictionarySelectionContext | null | undefined,
  sourceMode = tr("dictionary_ai_source"),
): DictionaryResult {
  const clean = stripDictionaryMarkdownFence(markdown);
  return normalizeDictionaryResult(
    {
      term,
      language: dictionaryMarkdownField(clean, ["Language", "语言"]) || detectDictionaryTermLanguage(term),
      kind: dictionaryMarkdownField(clean, ["Kind", "类型"]) || quickDictionaryKind(term),
      definition: dictionaryMarkdownDefinition(clean),
      example: dictionaryMarkdownExample(clean),
      markdown: clean,
    },
    term,
    context,
    sourceMode,
  );
}

function normalizeDictionaryResult(
  data: DictionaryResultInput | null | undefined,
  term: unknown,
  context: DictionarySelectionContext | null | undefined,
  sourceMode = tr("dictionary_ai_source"),
): DictionaryResult {
  const detectedLanguage = window.AISystem6Translation.detectTextLanguage(term);
  return {
    term: normalizeDictionaryTerm(data?.term || term),
    language:
      data?.language || (detectedLanguage === "unknown" ? detectDictionaryTermLanguage(term) : detectedLanguage),
    kind: String(data?.kind || "term").slice(0, 40),
    definition: String(data?.definition || data?.shortDefinition || "").trim(),
    chineseExplanation: String(data?.chineseExplanation || data?.chinese || "").trim(),
    example: String(data?.example || data?.exampleSentence || data?.examples?.[0]?.text || "").trim(),
    markdown: String(data?.markdown || "").trim(),
    sourceMode,
    sourceLabel: data?.sourceLabel || window.AISystem6SelectionServices.selectionLabelForContext(context),
    sourceContext: data?.sourceContext || sourceContextText(context),
    sourceSurface: data?.sourceSurface || context?.surface || "",
    systemHelpId: data?.systemHelpId || "",
    selectionStart:
      typeof context?.start === "number" && Number.isFinite(context.start)
        ? context.start
        : (data?.selectionStart ?? null),
    selectionEnd:
      typeof context?.end === "number" && Number.isFinite(context.end) ? context.end : (data?.selectionEnd ?? null),
    model:
      sourceMode === tr("dictionary_ai_source")
        ? window.AISystem6Translation.currentTranslationModel()
        : data?.model || "",
    updatedAt: data?.updatedAt || new Date().toISOString(),
  };
}

function rememberDictionaryResult(result?: DictionaryResult | null): void {
  if (!result?.term || !(result.definition || result.chineseExplanation)) return;
  const key = normalizeDictionaryTerm(result.term).toLowerCase();
  dictionaryRecentResults = [
    result,
    ...dictionaryRecentResults.filter((item) => normalizeDictionaryTerm(item.term).toLowerCase() !== key),
  ].slice(0, 5);
  renderDictionaryRecent();
}

function renderDictionaryRecent(): void {
  if (!dictionaryRecentEl) return;
  dictionaryRecentEl.replaceChildren();
  const label = document.createElement("b");
  label.textContent = `${tr("dictionary_recent")}:`;
  dictionaryRecentEl.append(label);
  if (!dictionaryRecentResults.length) {
    const empty = document.createElement("span");
    empty.textContent = tr("dictionary_recent_empty");
    dictionaryRecentEl.append(empty);
    return;
  }
  dictionaryRecentResults.forEach((result) => {
    const button = document.createElement("button");
    button.type = "button";
    button.className = "btn mini-btn";
    button.textContent = result.term;
    button.title = result.term;
    button.addEventListener("click", () => renderDictionaryResult(result));
    dictionaryRecentEl.append(button);
  });
}

function renderDictionaryResult(result?: DictionaryResult | null, message = ""): void {
  if (!dictionaryResultEl) return;
  if (result !== undefined) currentDictionaryResult = result;
  const active = currentDictionaryResult;
  if (dictionaryTermEl) {
    paintDeskIsland("statusCell", dictionaryTermEl, {
      text: String(active?.term || tr("dictionary_no_term")),
    });
  }
  if (dictionarySourceEl) {
    paintDeskIsland("statusCell", dictionarySourceEl, {
      text: String(active?.sourceMode || tr("dictionary_no_source")),
    });
  }
  syncDictionaryEntryForResult(active);

  const usable = !!active && !message && !!(active.definition || active.chineseExplanation);
  const hasSource = active?.sourceMode !== tr("dictionary_no_source");
  if (usable && hasSource) rememberDictionaryResult(active);
  else renderDictionaryRecent();

  if (message) {
    paintDeskIsland("projectDiskEmpty", dictionaryResultEl, {
      message: String(message),
      className: "empty-folder-note",
    });
    return;
  }
  if (!active) {
    paintDeskIsland("projectDiskEmpty", dictionaryResultEl, {
      message: String(tr("dictionary_empty")),
      className: "empty-folder-note",
    });
    return;
  }
  // Every value is passed as the record holds it, not coerced: the classic
  // markup interpolated these through html``, which renders null/undefined as
  // nothing and leaves strings, numbers and booleans to themselves — the same
  // rule Preact's text children follow for null/undefined and strings.
  const card = {
    term: active.term,
    language: active.language || "",
    kind: active.kind || "term",
    sourceMode: active.sourceMode || tr("dictionary_no_source"),
    definition: active.definition || "",
    chineseExplanation: active.chineseExplanation || "",
    example: active.example || "",
    sourceContext: active.sourceContext || "",
    markdown: active.markdown || "",
  };
  drawFresh(
    dictionaryResultEl,
    "dictionary:result",
    h(DictionaryResultView, {
      result: card,
      labels: {
        language: tr("dictionary_language"),
        kind: tr("branch_kind"),
        sourceMode: tr("dictionary_source_mode"),
        definition: tr("dictionary_definition"),
        chinese: tr("dictionary_chinese"),
        example: tr("dictionary_example"),
        context: tr("dictionary_context"),
        noSource: tr("dictionary_no_source"),
      },
      languageName: languageDisplayName(active.language) || "",
      contextText: clipDictionaryContext(active.sourceContext, 240),
      markdownHtml: card.markdown ? markdownToSystemHtml(card.markdown) : "",
    }),
  );
}

function clipDictionaryContext(text?: unknown, max = 240): string {
  const clean = String(text || "")
    .replace(/\s+/g, " ")
    .trim();
  if (clean.length <= max) return clean;
  return `${clean.slice(0, Math.max(0, max - 1)).trim()}...`;
}

async function lookupSelectionTerm(
  context:
    | DictionarySelectionContext
    | null
    | undefined = window.AISystem6SelectionServices.getSelectionServiceContext(),
): Promise<void> {
  if (!context?.text) {
    setStatus(tr("dictionary_select_word"));
    return;
  }
  const term = normalizeDictionaryTerm(context.text);
  if (!term) {
    setStatus(tr("dictionary_select_word"));
    return;
  }
  if (term.length > dictionaryMaxSelectionChars || countSelectionWords(term) > 12) {
    setStatus(tr("dictionary_too_long"));
    window.AISystem6WindowManager.openWindow("dictionary");
    renderDictionaryResult(null, tr("dictionary_too_long"));
    return;
  }

  const pendingResult = normalizeDictionaryResult(
    {
      term,
      language: detectDictionaryTermLanguage(term),
      kind: quickDictionaryKind(term),
    },
    term,
    context,
    tr("dictionary_ai_source"),
  );
  renderDictionaryResult(pendingResult, tr("dictionary_loading"));
  window.AISystem6WindowManager.openWindow("dictionary");

  await ensureSystemDictionaryData();
  const saved = getProjectDictionaryTerm(term);
  if (saved) {
    renderDictionaryResult(normalizeDictionaryResult(saved, term, context, tr("dictionary_project_source")));

    return;
  }

  const systemTerm = getSystemDictionaryTerm(term);
  if (systemTerm) {
    renderDictionaryResult(normalizeSystemDictionaryResult(systemTerm, context));

    return;
  }

  if (!beginLongTask("dictionary", tr("dictionary_loading"))) return;
  try {
    const outputLanguage = currentLanguage === "zh" ? "简体中文" : "English";
    const prompt = `请为写作者解释这个词条。只返回 Markdown，不要 JSON。

# ${term}

- ${tr("dictionary_language")}:
- ${tr("branch_kind")}:

## ${tr("dictionary_definition")}

## ${tr("dictionary_example")}

规则：
- 使用${outputLanguage}。
- 释义控制在 1 到 2 句。
- 例句只给 1 句。
- 如果语境不足，可以说明常见用法，不要编造来源。

词条：${term}

语境：
${sourceContextText(context) || "(none)"}`;

    const response = await fetchModelPayload(
      {
        model: getLocalModelRequestName(),
        messages: withMarkdownModelMessages([
          { role: "system", content: resolveWritingRoutePrompt("other-apps.dictionary-markdown") },
          { role: "user", content: prompt },
        ]),
        temperature: 0.1,
        max_tokens: 180,
        stream: false,
      },
      getLongTaskSignal(),
    );
    const data = await readChatJson(response);
    const content = data?.choices?.[0]?.message?.content || "";
    const result = normalizeDictionaryMarkdownResult(content, term, context, tr("dictionary_ai_source"));
    if (!(result.definition || result.chineseExplanation)) {
      throw new Error("lmstudio_bad_response: empty dictionary explanation");
    }
    renderDictionaryResult(result);
  } catch (error) {
    if (!isAbortError(error)) {
      const message = friendlyLocalModelError((error as { message?: string } | null)?.message || "");
      renderDictionaryResult(pendingResult, tr("dictionary_model_failed", message));
      setStatus(tr("dictionary_model_failed", message));
    }
  } finally {
    endLongTask("dictionary");
  }
}

// ---- The writer's own words -------------------------------------------------
//
// A project has always carried `dictionaryTerms`. ClioTalk has always read up to
// twelve of them into the context of every request, and the writing agent has
// always exposed them as evidence. Nothing in the product could put a word in
// the list, so the one feature that makes a model keep the writer's own sense of
// a word was switched off by a missing button. This is the button.
//
// The model may draft the wording; only the writer keeps it — the same rule the
// SideAsk interview runs on. Ask for what only this person knows, then obey it.
//
// The parts are found from the window itself. A handle built in dom-handles.js,
// listed in its return value and destructured in app.js takes the whole boot
// down when one of the three drifts, and every feature test stays green.
let dictionaryWordParts: DictionaryWordParts | null = null;
let dictionaryEntryTerm = "";
let selectedDictionaryTermId = "";

function dictionaryWordFields(): DictionaryWordParts | null {
  if (dictionaryWordParts?.list?.isConnected) return dictionaryWordParts;
  const root = document.querySelector<HTMLElement>('[data-window="dictionary"]');
  if (!root) return null;
  const list = root.querySelector<HTMLElement>("#dictionary-word-list");
  const definition = root.querySelector<HTMLTextAreaElement>("#dictionary-entry-definition");
  const keep = root.querySelector<HTMLButtonElement>("#dictionary-keep-word");
  if (!list || !definition || !keep) return null;
  const parts: DictionaryWordParts = {
    list,
    count: root.querySelector("#dictionary-words-count") as HTMLElement,
    definition,
    avoid: root.querySelector("#dictionary-entry-avoid") as HTMLInputElement,
    keep,
    remove: root.querySelector<HTMLButtonElement>("#dictionary-delete-word"),
  };
  if (!parts.list || !parts.definition || !parts.keep) return null;
  if (!dictionaryWordParts) {
    parts.definition.addEventListener("input", syncDictionaryEntryButtons);
    parts.avoid?.addEventListener("input", syncDictionaryEntryButtons);
  }
  dictionaryWordParts = parts;
  return dictionaryWordParts;
}

function projectDictionaryTerms(): ProjectDictionaryTerm[] {
  const project = getActiveProject();
  return Array.isArray(project?.dictionaryTerms) ? (project.dictionaryTerms as ProjectDictionaryTerm[]) : [];
}

// One field, either language: commas, Chinese commas, semicolons, middle dots.
// A ban list is short by nature, so it stops at twelve.
function dictionaryAvoidList(text?: unknown): string[] {
  return String(text || "")
    .split(/[,，;；、·]+/)
    .map((word) => word.trim())
    .filter(Boolean)
    .slice(0, 12);
}

function dictionaryAvoidDisplay(list: unknown): string {
  return (Array.isArray(list) ? list : []).join(currentLanguage === "zh" ? "、" : ", ");
}

function renderDictionaryWords(): void {
  const parts = dictionaryWordFields();
  if (!parts) return;
  const terms = projectDictionaryTerms();
  parts.count.textContent = terms.length ? String(terms.length) : "";
  parts.list.replaceChildren();

  if (!terms.length) {
    const empty = document.createElement("p");
    empty.className = "hint";
    empty.textContent = getActiveProject() ? tr("dictionary_words_empty") : tr("dictionary_words_need_project");
    parts.list.append(empty);
    syncDictionaryEntryButtons();
    return;
  }

  terms.forEach((saved) => {
    const row = document.createElement("button");
    row.type = "button";
    row.className = "dictionary-word-row";
    row.classList.toggle("is-selected", saved.id === selectedDictionaryTermId);
    const name = document.createElement("b");
    name.textContent = saved.term;
    const note = document.createElement("span");
    note.textContent = saved.avoid?.length ? tr("dictionary_never_count", saved.avoid.length) : "";
    row.append(name, note);
    row.addEventListener("click", () => selectDictionaryWord(String(saved.id || "")));
    parts.list.append(row);
  });
  syncDictionaryEntryButtons();
}

// A verb that cannot work says so before it is pressed, instead of doing
// nothing when it is.
//
// The read-only sweep over `[data-requires-write]` and this function write the
// same two `disabled` flags, so this one carries the lease as well. Without it
// the pad would re-enable its own write buttons in a read-only window the
// moment the writer typed.
function syncDictionaryEntryButtons(): void {
  const parts = dictionaryWordFields();
  if (!parts) return;
  // The lease is declared without canMutate in the shared seam; the desk's
  // core/write-lease.js exposes it, and the window reads it exactly as before.
  const lease = window.AISystem6WriteLease as { canMutate?(): boolean } | undefined;
  const readOnly = lease?.canMutate?.() === false;
  const term = normalizeDictionaryTerm(dictionaryEntryTerm || dictionaryQueryInput?.value || "");
  const keepBlocked = readOnly || !term || !parts.definition.value.trim() || !getActiveProject();
  const removeBlocked = readOnly || !selectedDictionaryTermId;
  const keepReason = readOnly
    ? "balloon_disabled_menu_context"
    : !getActiveProject()
      ? "balloon_disabled_menu_project"
      : !term
        ? "balloon_dictionary_unlooked"
        : "balloon_dictionary_needs_definition";
  const removeReason = readOnly ? "balloon_disabled_menu_context" : "balloon_dictionary_unlooked";
  // Prefer shared grey affordance so one tap still explains (native disabled
  // swallows the click on many surfaces). Bare test hosts may omit dataset.
  if (typeof markGrayAffordance === "function") {
    markGrayAffordance(parts.keep, keepBlocked, keepReason);
    if (parts.remove) markGrayAffordance(parts.remove, removeBlocked, removeReason);
  } else {
    parts.keep.disabled = keepBlocked;
    if (parts.remove) parts.remove.disabled = removeBlocked;
    if (parts.keep.dataset) parts.keep.dataset.balloonHelpDisabled = keepReason;
    if (parts.remove?.dataset) parts.remove.dataset.balloonHelpDisabled = removeReason;
  }
}

function fillDictionaryEntry(term?: unknown, saved: Partial<ProjectDictionaryTerm> | null = null): void {
  const parts = dictionaryWordFields();
  if (!parts) return;
  dictionaryEntryTerm = String(term || "");
  // A field mid-composition is never written (template §4): it keeps what the
  // writer is typing, and the other field still takes the entry.
  if (!composingIn(parts.definition)) parts.definition.value = saved?.definition || "";
  if (!composingIn(parts.avoid)) parts.avoid.value = dictionaryAvoidDisplay(saved?.avoid);
  syncDictionaryEntryButtons();
}

// A new word arrives in the window: the writer's own entry wins, and with no
// entry the model's wording fills the field as a draft to correct. Typing is
// never interrupted, because the fields only change when the term changes.
function syncDictionaryEntryForResult(active: DictionaryResult | null): void {
  const parts = dictionaryWordFields();
  if (!parts || !active?.term) return;
  const term = normalizeDictionaryTerm(active.term);
  if (!term) return;
  // A lookup renders twice: an empty shell while the model works, then the
  // answer. Only the first pass may be skipped as "same term", or the model's
  // draft would never reach the field.
  const sameTerm = term.toLowerCase() === normalizeDictionaryTerm(dictionaryEntryTerm).toLowerCase();
  if (sameTerm && parts.definition.value.trim()) return;
  const saved = getProjectDictionaryTerm(term);
  if (sameTerm && !saved && !(active.definition || active.chineseExplanation)) return;
  selectedDictionaryTermId = saved?.id || "";
  // The answer to the word already on screen only drafts the definition: the
  // ban list the writer typed while waiting is theirs and stays.
  const typedAvoid = sameTerm && !saved ? dictionaryAvoidList(parts.avoid.value) : undefined;
  fillDictionaryEntry(
    term,
    saved || {
      definition: active.definition || active.chineseExplanation || "",
      ...(typedAvoid ? { avoid: typedAvoid } : {}),
    },
  );
  renderDictionaryWords();
}

function selectDictionaryWord(id: string): void {
  const saved = projectDictionaryTerms().find((item) => item.id === id);
  if (!saved) return;
  selectedDictionaryTermId = id;
  fillDictionaryEntry(saved.term, saved);
  renderDictionaryWords();
  renderDictionaryResult(normalizeDictionaryResult(saved, saved.term, null, tr("dictionary_project_source")));
}

function keepDictionaryWord(): void {
  const parts = dictionaryWordFields();
  if (!parts) return;
  const project = getActiveProject();
  if (!project) {
    setStatus(tr("dictionary_words_need_project"));
    return;
  }
  const term = normalizeDictionaryTerm(dictionaryEntryTerm || dictionaryQueryInput?.value || "");
  if (!term) {
    setStatus(tr("dictionary_select_word"));
    return;
  }
  const definition = parts.definition.value.trim();
  if (!definition) {
    parts.definition.focus();
    setStatus(tr("dictionary_keep_needs_definition"));
    return;
  }

  if (!Array.isArray(project.dictionaryTerms)) project.dictionaryTerms = [];
  const terms = project.dictionaryTerms as ProjectDictionaryTerm[];
  const key = term.toLowerCase();
  const existing = terms.find((item) => normalizeDictionaryTerm(item.term).toLowerCase() === key);
  const now = new Date().toISOString();
  const record: ProjectDictionaryTerm = existing || { id: crypto.randomUUID(), term, createdAt: now };
  record.term = term;
  record.definition = definition;
  record.avoid = dictionaryAvoidList(parts.avoid.value);
  record.kind = record.kind || quickDictionaryKind(term);
  record.updatedAt = now;
  if (!existing) terms.unshift(record);
  project.updatedAt = now;
  window.AISystem6DeskState.saveDeskState();

  selectedDictionaryTermId = String(record.id || "");
  dictionaryEntryTerm = term;
  renderDictionaryWords();
  // The window now holds the writer's own entry, so it shows that rather than
  // the "look something up" note it opened with.
  renderDictionaryResult(normalizeDictionaryResult(record, term, null, tr("dictionary_project_source")));
  setStatus(tr("dictionary_word_kept", term));
}

function deleteDictionaryWord(): void {
  const project = getActiveProject();
  if (!project || !selectedDictionaryTermId) return;
  const terms = Array.isArray(project.dictionaryTerms) ? (project.dictionaryTerms as ProjectDictionaryTerm[]) : [];
  const index = terms.findIndex((item) => item.id === selectedDictionaryTermId);
  if (index < 0) return;
  const [removed] = terms.splice(index, 1);
  if (!removed) return;
  project.updatedAt = new Date().toISOString();
  window.AISystem6DeskState.saveDeskState();
  selectedDictionaryTermId = "";
  renderDictionaryWords();
  setStatus(tr("dictionary_word_deleted", removed.term));
}

function lookupDictionaryInput(event?: Event): void {
  event?.preventDefault();
  const term = normalizeDictionaryTerm(dictionaryQueryInput?.value || "");
  if (!term) {
    dictionaryQueryInput?.focus();
    setStatus(tr("dictionary_select_word"));
    return;
  }
  lookupSelectionTerm({
    surface: "dictionary",
    label: tr("dictionary"),
    text: term,
    fullText: term,
    start: 0,
    end: term.length,
  });
}

const dictionaryWindow = {
  renderDictionaryResult,
  renderDictionaryWords,
  renderSystemHelp,
  lookupDictionaryInput,
  lookupSelectionTerm,
  keepDictionaryWord,
  deleteDictionaryWord,
  openSystemHelpEntry,
} as const;

export function installDictionaryWindow(): void {
  Object.assign(window, dictionaryWindow);
}
