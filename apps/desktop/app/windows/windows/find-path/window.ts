// The Searcher window, whole: the online-answer summary, the result list and its
// keyboard gestures, the handoff verbs (Clip, File Floppy, Copy, Insert, Open in
// Reader), the DeepSeek answer provider and the web-search calls.
//
// The file it left (features/findpath.js) is now only this window's installer,
// and the results/selection state other modules drive (`findPathResults`,
// `selectedFindPathIndex`, `findPathHasSearched`, `markFindPathSearched`) stays
// classic there. Searcher's module is lazy, so the window rides the lazy islands
// bundle and installs when that module loads (template §2).

import { h } from "preact";
import { cloudCredentialTransportFields, findPathResults, getLocalModelRequestName, assignSelectedFindPathIndex, findPathCountEl, findPathLimitInput, findPathProviderEl, findPathQueryInput, findPathResultsEl, findPathSummaryEl, searchProviderInput, selectedFindPathIndex, synthesizeFindPathButton } from "../../../../app.ts";
import { revealSelectOpenTapHint } from "../../../core/balloon-help.ts";
import { fetchModelPayload } from "../../../core/chat-messages.ts";
import { paintDeskIsland, tr, withMarkdownModelMessages } from "../../../core/config.ts";
import { readWebSearchStream } from "../../../core/model-stream.ts";
import {
  friendlyErrorDetail,
  getLongTaskSignal,
  insertIntoTeachText,
  setStatus,
} from "../../../core/persistence-status.ts";
import { serviceErrorDetail } from "../../../core/strings.ts";
import { copyMarkdown } from "../../../features/export-import.ts";
import { createScrap } from "../../../features/scrapbook.ts";
import { translateTextWithLocalModel } from "../../../features/translation.ts";
import { finderCoarsePointer } from "../../../shared/finder-rows.ts";
import { drawInto } from "../../slot.ts";
import { FindPathHeaderView, FindPathResultView } from "./view.tsx";
import { renderScraps } from "../scrapbook/window.ts";

interface FindPathResultItem {
  title?: string;
  site?: string;
  snippet?: string;
  translation?: string;
  translationLanguage?: string;
  translationCreatedAt?: string;
  translationSource?: string;
  translationModel?: string;
  url?: string;
  [field: string]: unknown;
}

interface FindPathWebAnswer {
  answer?: string;
  citations?: unknown[];
  results?: FindPathResultItem[];
  [field: string]: unknown;
}

let findPathWebAnswer: FindPathWebAnswer | null = null;
// The text of a search that stopped before its final envelope. Kept beside the
// finished answer so the summary surface can say which of the two it is
// showing: a partial reply is not an answer, and it is not nothing either.
let findPathIncompleteAnswer = "";

type FindPathAction = { label?: string; onClick?: () => void };

function searchProviderLabel(provider: unknown): string {
  if (provider === "bing") return tr("search_bing");
  if (provider === "duckduckgo") return tr("search_duckduckgo");
  if (provider === "deepseek") return tr("search_deepseek");
  return tr("search_auto");
}

function getActiveSearchProviderLabel(): string {
  const provider = searchProviderInput?.value || "auto";
  if (provider === "auto") return window.AISystem6SelectionServices.getSearchProviderLabel();
  return searchProviderLabel(provider);
}

async function fetchMoreResults(): Promise<void> {
  const query = findPathQueryInput.value.trim();
  if (!query) return;
  if (searchProviderInput?.value === "deepseek") return;
  // An MCP server answers one call with everything it has; there is no
  // second page to ask for.
  if (String(searchProviderInput?.value || "").startsWith("mcp:")) return;

  const currentCount = findPathResults.length;
  const targetCount = getFindPathResultLimit();
  const existingUrls = new Set(findPathResults.map((r) => r.url));
  const uniqueResults: FindPathResultItem[] = [];
  let nextStart = currentCount;
  const moreButton = findPathResultsEl.querySelector<HTMLButtonElement>(".find-path-more-btn");
  const originalLabel = moreButton?.textContent || "";

  try {
    if (moreButton) {
      moreButton.disabled = true;
      moreButton.textContent = "...";
    }

    for (let attempt = 0; attempt < 4 && uniqueResults.length < targetCount; attempt += 1) {
      const results = await searchFindPath(query, nextStart);
      if (!results.length) break;

      for (const result of results) {
        if (!result.url || existingUrls.has(result.url)) continue;
        existingUrls.add(result.url);
        uniqueResults.push(result);
        if (uniqueResults.length >= targetCount) break;
      }

      nextStart += getFindPathResultLimit();
    }

    if (uniqueResults.length > 0) {
      findPathResults.push(...uniqueResults);
      renderFindPathResults();
      const newItems = findPathResultsEl.querySelectorAll(".find-path-result");
      newItems[currentCount]?.scrollIntoView({ behavior: "smooth", block: "start" });
    } else if (moreButton) {
      moreButton.disabled = false;
      moreButton.textContent = originalLabel;
    }
  } catch (error) {
    if (moreButton) {
      moreButton.disabled = false;
      moreButton.textContent = originalLabel;
    }
    setStatus(tr("find_path_error", friendlyErrorDetail(error)));
  }
}

function focusFindPathQuery(): void {
  findPathQueryInput?.focus?.();
  findPathQueryInput?.select?.();
}

function renderFindPathResults(): void {
  wireFindPathResults();
  updateFindPathStatusBar();
  findPathResultsEl?.classList.remove("is-hidden");
  const scrollPos = findPathResultsEl.scrollTop;
  findPathResultsEl.replaceChildren();
  const deepSeekProvider = searchProviderInput?.value === "deepseek";

  renderWebAnswerSummary(deepSeekProvider);

  if (!findPathResults.length) {
    if (deepSeekProvider && findPathWebAnswer?.answer) {
      renderFindPathNotice(tr("search_answer_no_sources"));
    } else if (!window.findPathHasSearched) {
      // Goal #2/#6: idle Searcher still needs a tappable next step in the
      // empty pane — the query row is easy to miss once the eye lands here.
      // Not "Search": the query row already has that button, and two buttons
      // with one name read as two different searches (2026-10-09 audit).
      renderFindPathEmptyNext(tr("searcher_idle_empty"), {
        label: tr("type_a_query"),
        onClick: focusFindPathQuery,
      });
    } else {
      renderFindPathEmptyNext(tr("no_find_path_results"), {
        label: tr("searcher_try_another"),
        onClick: focusFindPathQuery,
      });
    }
    synthesizeFindPathButton.hidden = true;
    syncFindPathActions();
    return;
  }

  synthesizeFindPathButton.hidden = deepSeekProvider;

  // Era result-table header (Sherlock idiom). The header is always in the
  // DOM; only the Platinum / Aqua / Snow Leopard appearance CSS shows it.
  // Rows carry all the same text, so screen readers can skip the header.
  const resultsHeader = document.createElement("div");
  resultsHeader.className = "find-path-results-header";
  resultsHeader.setAttribute("aria-hidden", "true");
  drawInto(
    resultsHeader,
    "findPath:header",
    h(FindPathHeaderView, {
      name: tr("searcher_column_name"),
      relevance: tr("searcher_column_relevance"),
      site: tr("searcher_column_site"),
    }),
  );
  findPathResultsEl.append(resultsHeader);

  findPathResults.forEach((result: FindPathResultItem, index) => {
    const resultText = `${result.title || ""}\n${result.snippet || ""}`.trim();
    const targetLanguage = window.AISystem6Translation.getTranslationTargetForUi(resultText);
    const hasTranslation = !!result.translation?.trim();
    const item = document.createElement("div");
    item.className = `find-path-result${index === selectedFindPathIndex ? " is-selected" : ""}`;
    item.tabIndex = 0;
    item.role = "button";
    item.title = tr("searcher_open_link_hint");
    // Rank-mapped relevance bar (Sherlock idiom): the value is the result's
    // rank order, not a score. Only Platinum / Aqua appearance CSS draws it.
    item.style.setProperty("--find-path-relevance", `${Math.max(12, 96 - index * 7)}%`);
    drawInto(
      item,
      "findPath:row",
      h(FindPathResultView, {
        title: String(result.title ?? ""),
        site: String(result.site || result.url || ""),
        snippet: String(result.snippet || ""),
        translateIndex: targetLanguage && !hasTranslation ? index : null,
        translateLabel: tr("translate_result"),
        showActions: Boolean(targetLanguage || hasTranslation),
        translation: hasTranslation
          ? {
              meta: window.AISystem6Translation.formatTranslationMeta(
                result.translationLanguage,
                result.translationCreatedAt,
                "Searcher",
                result.translationModel,
              ),
              text: String(result.translation),
            }
          : null,
      }),
    );
    item.setAttribute("aria-pressed", index === selectedFindPathIndex ? "true" : "false");
    item.dataset.findPathIndex = String(index);
    findPathResultsEl.append(item);
  });

  if (!deepSeekProvider) {
    // Add the localized pagination button at the end of the list.
    const moreButton = document.createElement("button");
    moreButton.type = "button";
    moreButton.className = "find-path-more-btn";
    moreButton.textContent = tr("searcher_more_results");
    moreButton.addEventListener("click", fetchMoreResults);
    findPathResultsEl.append(moreButton);
  }

  findPathResultsEl.scrollTop = scrollPos;
  syncFindPathActions();
}

// Selecting a result marks its row; it no longer rebuilds the list, which
// used to throw away the focused row and with it any keyboard navigation.
function selectFindPathResult(index: number, { focus = false }: { focus?: boolean } = {}): void {
  if (!findPathResults[index]) return;
  assignSelectedFindPathIndex(index);
  findPathResultsEl.querySelectorAll<HTMLElement>(".find-path-result").forEach((row) => {
    const selected = Number(row.dataset.findPathIndex) === index;
    row.classList.toggle("is-selected", selected);
    row.setAttribute("aria-pressed", selected ? "true" : "false");
    if (selected && focus) {
      row.focus({ preventScroll: true });
      row.scrollIntoView({ block: "nearest" });
    }
  });
  syncFindPathActions();
}

// A result goes to Reader, the one surface that opens a source on this desk.
// Double-click used to hand it to a raw browser tab instead.
function openSelectedFindPathInReader(): void {
  window.AISystem6Runtime?.dispatchCommand?.("open-selected-in-reader");
}

// Goal #2: idle / zero-hit Searcher marks data-empty so narrow CSS can stack
// grey handoff chrome instead of packing Send+Reader side-by-side.
function syncFindPathEmptyMarker(): void {
  const win =
    typeof window.AISystem6WindowManager?.getWindow === "function"
      ? window.AISystem6WindowManager.getWindow("findPath")
      : document.querySelector('[data-window="findPath"]');
  if (!win) return;
  const empty = !window.findPathHasSearched || !findPathResults.length;
  if (empty) win.setAttribute("data-empty", "");
  else win.removeAttribute("data-empty");
}

// The handoff verbs act on the selected result; with none selected they are
// unavailable, and Balloon Help says why, instead of answering a click with a
// status line.
function syncFindPathActions(): void {
  const hasResult = !!getSelectedFindPath();
  const pane = findPathResultsEl?.closest(".find-path-pane");
  if (!pane) return;
  // One reason per state: empty search vs results present but none picked.
  const why =
    !window.findPathHasSearched || !findPathResults.length ? "balloon_searcher_needs_search" : "balloon_searcher_needs_result";
  pane
    .querySelectorAll<HTMLButtonElement>(
      '[data-action="open-selected-in-reader"], [data-action="clip-selected-find-path"], [data-action="find-path-to-floppy"], [data-action="copy-search-result-markdown"], [data-action="insert-search-result"]',
    )
    .forEach((button) => {
      button.disabled = !hasResult;
      button.classList.toggle("is-disabled", !hasResult);
      button.dataset.balloonHelpDisabled = why;
      button.dataset.grayAffordance = hasResult ? "0" : "1";
    });
  const menu = pane.querySelector<HTMLDetailsElement>(".find-path-send-menu");
  if (menu) {
    menu.classList.toggle("is-disabled", !hasResult);
    const summary = menu.querySelector<HTMLElement>(":scope > summary");
    if (summary) {
      summary.classList.toggle("is-disabled", !hasResult);
      summary.dataset.balloonHelpDisabled = why;
    }
    if (!hasResult) menu.open = false;
  }
  syncFindPathEmptyMarker();
}

function wireFindPathResults(): void {
  if (!findPathResultsEl || findPathResultsEl.dataset.wired) return;
  findPathResultsEl.dataset.wired = "true";
  const rowIndex = (event: Event): number => {
    const row = (event.target as Element | null)?.closest(".find-path-result");
    return row ? Number((row as HTMLElement).dataset.findPathIndex) : -1;
  };
  findPathResultsEl.addEventListener("click", (event) => {
    if ((event.target as Element | null)?.closest("[data-find-path-translate]")) return;
    const index = rowIndex(event);
    if (index < 0) return;
    if (index === selectedFindPathIndex && finderCoarsePointer()) {
      openSelectedFindPathInReader();
      return;
    }
    selectFindPathResult(index);
    const row = (event.target as Element | null)?.closest<HTMLElement>(".find-path-result");
    if (row) revealSelectOpenTapHint(row, { detail: event.detail });
  });
  findPathResultsEl.addEventListener("dblclick", (event) => {
    const index = rowIndex(event);
    if (index < 0) return;
    selectFindPathResult(index);
    openSelectedFindPathInReader();
  });
  findPathResultsEl.addEventListener("keydown", (event) => {
    const index = rowIndex(event);
    if (index < 0 || (event.target as Element).closest("button")) return;
    const last = findPathResults.length - 1;
    const keys: Record<string, number> = { ArrowDown: index + 1, ArrowUp: index - 1, Home: 0, End: last };
    const next = keys[event.key];
    if (next !== undefined) {
      event.preventDefault();
      selectFindPathResult(Math.max(0, Math.min(last, next)), { focus: true });
    } else if (event.key === " ") {
      event.preventDefault();
      selectFindPathResult(index);
    } else if (event.key === "Enter") {
      event.preventDefault();
      selectFindPathResult(index);
      openSelectedFindPathInReader();
    }
  });
}

/**
 * Show the synthesized online answer above the results list. Keeps the
 * existing .find-path-summary surface so no new styling is needed; the
 * disclaimer makes it explicit that the answer is model output, not evidence.
 */
function renderWebAnswerSummary(deepSeekProvider: boolean): void {
  const answer = deepSeekProvider ? findPathWebAnswer?.answer : "";
  if (!answer && deepSeekProvider && findPathIncompleteAnswer) {
    renderWebSearchIncomplete(findPathIncompleteAnswer);
    return;
  }
  if (!answer) {
    findPathSummaryEl.classList.add("is-hidden");
    findPathSummaryEl.replaceChildren();
    return;
  }
  findPathSummaryEl.classList.remove("is-hidden");
  findPathSummaryEl.replaceChildren();
  const label = document.createElement("div");
  label.className = "hint";
  label.textContent = tr("search_answer_label");
  const body = document.createElement("div");
  body.textContent = answer;
  const note = document.createElement("div");
  note.className = "hint";
  note.setAttribute("data-evidence", "0");
  note.textContent = tr("search_answer_note");
  findPathSummaryEl.append(label, body, note);
  findPathSummaryEl.scrollTop = 0;
}

/**
 * Live preview while the web-search answer streams: label plus accumulated
 * text, replaced by the final summary (with citations) when the stream ends.
 */
function renderWebSearchStreamingText(text: string): void {
  findPathSummaryEl.classList.remove("is-hidden");
  findPathSummaryEl.replaceChildren();
  const label = document.createElement("div");
  label.className = "hint";
  label.textContent = tr("search_answer_label");
  const body = document.createElement("div");
  body.textContent = text;
  findPathSummaryEl.append(label, body);
  findPathSummaryEl.scrollTop = 0;
}

/**
 * The text a stopped search did receive, kept on screen but labelled for what
 * it is. The reply never reached its final envelope, so there are no sources
 * yet - unknown, not absent - and nothing here may read as a finished answer.
 */
function renderWebSearchIncomplete(text: string): void {
  const body = String(text || "").trim();
  if (!body) return;
  findPathSummaryEl.classList.remove("is-hidden");
  findPathSummaryEl.replaceChildren();
  const label = document.createElement("div");
  label.className = "hint";
  label.textContent = tr("search_answer_incomplete_label");
  const content = document.createElement("div");
  content.textContent = body;
  const note = document.createElement("div");
  note.className = "hint";
  note.textContent = tr("search_answer_incomplete_note");
  findPathSummaryEl.append(label, content, note);
  findPathSummaryEl.scrollTop = 0;
}

/**
 * Run Searcher's DeepSeek online-answer provider. The server calls the
 * Responses API web_search tool once and returns the cited answer plus the
 * search results; this function keeps the answer in module state and returns
 * the results so the ordinary result-list rendering can continue to own them.
 */
async function runWebAnswerSearch(
  query: string,
): Promise<Array<{ title: string; url: string; snippet: string; site: string }>> {
  findPathWebAnswer = null;
  findPathIncompleteAnswer = "";
  const response = (await window.AISystem6Capabilities?.requestService?.("search.remote", {
    path: "/api/search/answer",
    init: {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        q: query,
        mode: "answer",
        stream: true,
        ...cloudCredentialTransportFields(),
      }),
    },
  })) as Response;
  if (!response.ok) {
    throw new Error(await response.text());
  }
  let result = null;
  try {
    result = await readWebSearchStream(response, {
      onDelta: (text: string) => renderWebSearchStreamingText(text),
    });
  } catch (caught) {
    const error = caught as { code?: string; partialContent?: string };
    const code = String(error?.code || "");
    if (code !== "web_search_incomplete" && code !== "web_search_invalid_event") throw caught;
    // The partial text stays visible, under the honest label: the summary is
    // drawn from this on the repaint the failure triggers, so the clear that
    // repaint performs cannot wipe it. The failure still travels, so the
    // results pane and the status bar report a search that did not finish
    // instead of an answer that did.
    findPathIncompleteAnswer = String(error?.partialContent || "").trim();
    const stopped: Error & { code?: string; partialContent?: string } = new Error(
      tr(code === "web_search_invalid_event" ? "search_answer_broken_event" : "search_answer_incomplete_note"),
    );
    stopped.code = code;
    stopped.partialContent = String(error?.partialContent || "");
    throw stopped;
  }
  const citations = Array.isArray(result.citations) ? result.citations : [];
  const answer = {
    answer: String(result.answer || ""),
    citations,
    results: webSearchCitationsToResults(citations),
  };
  findPathWebAnswer = answer;
  renderWebAnswerSummary(true);
  return answer.results;
}

/**
 * Derive a bare site label from a citation URL for the results list.
 */
function webSearchSiteFromUrl(url: unknown): string {
  try {
    return new URL(String(url)).hostname.replace(/^www\./, "");
  } catch {
    return "";
  }
}

/**
 * Turn web-search citations into ordinary Searcher result items, so the
 * existing selection / Open in Reader / Clip / Copy / Insert actions keep
 * working in DeepSeek mode (the Responses API returns no raw result list).
 */
function webSearchCitationsToResults(
  citations?: Array<{ url?: string; title?: string }>,
): Array<{ title: string; url: string; snippet: string; site: string }> {
  return (Array.isArray(citations) ? citations : [])
    .filter((citation) => citation && citation.url)
    .map((citation) => ({
      title: String(citation.title || citation.url),
      url: String(citation.url),
      snippet: "",
      site: webSearchSiteFromUrl(citation.url),
    }));
}

function renderFindPathNotice(message: string, tone = ""): void {
  const note = document.createElement("div");
  note.className = `empty-folder-note find-path-notice${tone ? ` is-${tone}` : ""}`;
  note.textContent = message;
  findPathResultsEl.append(note);
}

function renderFindPathEmptyNext(message: unknown, action?: FindPathAction): void {
  const onClick = action?.onClick;
  paintDeskIsland("projectDiskEmpty", findPathResultsEl, {
    message: String(message || ""),
    actionLabel: action?.label ? String(action.label) : "",
    className: "empty-folder-note find-path-notice empty-next-note",
    onAction: typeof onClick === "function" ? () => onClick() : undefined,
  });
}

function normalizeFindPathErrorMessage(error: unknown): string {
  const value = error as { message?: unknown } | null | undefined;
  const raw = String(value?.message || error || "").trim();
  const provider = getActiveSearchProviderLabel();
  if (!raw) return tr("searcher_connection_failed", provider);
  try {
    const payload = JSON.parse(raw);
    return normalizeFindPathErrorMessage(payload.detail || payload.error);
  } catch {
    if (/fetch failed|cannot reach|cannot resolve|network|dns|firewall|tls/i.test(raw)) {
      return tr("searcher_connection_failed", provider);
    }
    // Anything else that still reads as a raw transport/error-code string
    // (rather than an already-human message) gets the same replacement
    // every other model-calling surface uses, so Searcher never shows a
    // bare code either.
    return friendlyErrorDetail(raw);
  }
}

async function translateFindPathResult(index: number): Promise<void> {
  const result = findPathResults[index];
  if (!result) return;

  const content = [result.title, result.site ? `Source: ${result.site}` : "", result.snippet || ""]
    .filter(Boolean)
    .join("\n");
  const targetLanguage = window.AISystem6Translation.getTranslationTargetForUi(content);
  if (!targetLanguage) return;

  const translateButton = findPathResultsEl.querySelector<HTMLButtonElement>(`[data-find-path-translate="${index}"]`);
  const originalLabel = translateButton?.textContent || "";
  if (translateButton) {
    translateButton.disabled = true;
    translateButton.textContent = tr("translating_selection");
  }
  setStatus(tr("translating_selection"));

  try {
    result.translation = await translateTextWithLocalModel(content, targetLanguage, {
      preserveMarkdown: false,
      ...(result.title !== undefined ? { title: result.title } : {}),
    });
    result.translationLanguage = targetLanguage;
    result.translationCreatedAt = new Date().toISOString();
    result.translationSource = "Searcher";
    result.translationModel = window.AISystem6Translation.currentTranslationModel();
    renderFindPathResults();
    setStatus(tr("result_translated"));
  } catch (error) {
    setStatus(tr("translation_failed", friendlyErrorDetail(error)));
  } finally {
    if (translateButton) {
      translateButton.disabled = false;
      translateButton.textContent = originalLabel;
    }
  }
}

async function synthesizeFindPath(): Promise<void> {
  if (findPathResults.length === 0) return;

  const originalLabel = synthesizeFindPathButton.textContent;
  synthesizeFindPathButton.textContent = "...";
  synthesizeFindPathButton.disabled = true;

  try {
    const context = findPathResults.map((r, i) => `[${i + 1}] ${r.title}: ${r.snippet}`).join("\n\n");
    const query = findPathQueryInput.value.trim();

    const prompt = `请根据下面关于“${query}”的搜索结果，生成一段简洁、可靠的研究摘要（3-4 句）。聚焦核心含义和事实，不要编造搜索结果中没有的信息。使用与搜索结果一致的语言；如果主要是中文，使用自然简体中文。

Search Results:
${context}`;

    const response = await fetchModelPayload(
      {
        model: getLocalModelRequestName(),
        messages: withMarkdownModelMessages([{ role: "user", content: prompt }]),
        temperature: 0.7,
        max_tokens: 500,
      },
      getLongTaskSignal(),
    );

    if (!response.ok) throw new Error(serviceErrorDetail(response.status, await response.text()));
    const data = await response.json();
    const summary = data?.choices?.[0]?.message?.content?.trim();

    if (summary) {
      paintDeskIsland("statusCell", findPathSummaryEl, { text: String(summary) });
      findPathSummaryEl.classList.remove("is-hidden");
      findPathSummaryEl.scrollTop = 0;
    }
  } catch (error) {
    console.error("Searcher synthesis failed", error);
    setStatus(tr("find_path_error", friendlyErrorDetail(error)));
  } finally {
    synthesizeFindPathButton.textContent = originalLabel;
    synthesizeFindPathButton.disabled = false;
  }
}

function getSelectedFindPath(): FindPathResultItem | null {
  if (selectedFindPathIndex === null) return null;
  return (findPathResults[selectedFindPathIndex] as FindPathResultItem | undefined) || null;
}

function formatFindPathMarkdown(result: FindPathResultItem): string {
  return [
    `### ${result.title}`,
    "",
    result.site ? `Source: ${result.site}` : "",
    result.snippet || "",
    result.translation ? `\n${tr("translation_label")}:\n${result.translation}` : "",
    result.url || "",
  ]
    .filter(Boolean)
    .join("\n");
}

function insertFindPathIntoTeachText(): void {
  const result = getSelectedFindPath();
  if (!result) {
    setStatus(tr("select_find_path_first"));
    return;
  }

  insertIntoTeachText(formatFindPathMarkdown(result), {
    source: "Searcher",
    title: result.title || tr("find_path"),
    url: result.url || "",
  });
}

function copySelectedFindPath(): void {
  const result = getSelectedFindPath();
  if (!result) {
    setStatus(tr("select_find_path_first"));
    return;
  }

  copyMarkdown(formatFindPathMarkdown(result));
}

function clipSelectedFindPath(): void {
  const result = getSelectedFindPath();
  if (!result) {
    setStatus(tr("select_find_path_first"));
    return;
  }

  const body = [
    result.title,
    "",
    result.snippet || "",
    result.translation ? `${tr("translation_label")}:\n${result.translation}` : "",
    "",
    "---",
    result.site ? `Source: ${result.site}` : "",
    result.url ? `URL: ${result.url}` : "",
    findPathQueryInput.value.trim() ? `Query: ${findPathQueryInput.value.trim()}` : "",
    `Time: ${new Date().toLocaleString()}`,
  ]
    .filter(Boolean)
    .join("\n");
  const scrap = createScrap(`Search: ${String(result.title || "").slice(0, 36)}`, body, {
    translatedText: result.translation || "",
    translationLanguage: result.translationLanguage || "",
    translationCreatedAt: result.translationCreatedAt || "",
    translationSource: result.translationSource || (result.translation ? "Searcher" : ""),
    translationModel: result.translationModel || "",
  });
  if (scrap) {
    scrap.tags = ["search-result", "web"];
    renderScraps();
    window.AISystem6DeskState.saveDeskState();
    setStatus(tr("find_path_clipped"));
  }
}

// Anything a search result carries can be put on the File Floppy, the desk's
// one shelf for temporary material. This is the only landing place for what an
// external MCP server answers, and it works for web results too.
async function putFindPathOnFileFloppy(): Promise<void> {
  const result = getSelectedFindPath();
  if (!result) {
    setStatus(tr("select_find_path_first"));
    return;
  }
  await window.AISystem6LazyLoader.ensureMcpServersModule();
  const name = `${(result.title || tr("find_path")).slice(0, 60)}.md`;
  const outcome = await window.AISystem6McpServers.putOnFileFloppy(name, formatFindPathMarkdown(result), {
    source: result.site ? `search:${result.site}` : "search",
  });
  setStatus(
    outcome.ok ? tr("find_path_on_floppy", outcome.mountedFileNames[0]) : tr("find_path_floppy_failed", outcome.reason),
  );
}

async function searchFindPath(query: string, start = 0): Promise<FindPathResultItem[]> {
  const limit = getFindPathResultLimit();
  const provider = searchProviderInput?.value || "auto";
  // An external MCP server the writer added in Chooser is one more provider
  // here: same results list, same buttons, its own transport.
  if (provider.startsWith("mcp:")) {
    await window.AISystem6LazyLoader.ensureMcpServersModule();
    const serverName = window.AISystem6McpServers.serverNameFromProvider(provider);
    if (findPathProviderEl) {
      paintDeskIsland("statusCell", findPathProviderEl, { text: String(serverName) });
    }
    return window.AISystem6McpServers.searchWithServer(serverName, query, limit);
  }
  const response = (await window.AISystem6Capabilities?.requestService?.("search.remote", {
    query,
    limit,
    start,
    provider,
  })) as Response;
  if (!response.ok) {
    throw new Error(serviceErrorDetail(response.status, await response.text()));
  }

  const data = await response.json();
  if (findPathProviderEl && data.actualProvider && data.actualProvider !== provider) {
    paintDeskIsland("statusCell", findPathProviderEl, {
      text: String(searchProviderLabel(data.actualProvider)),
    });
  }
  return data.results || [];
}

function getFindPathResultLimit(): number {
  return Math.min(Math.max(Number(findPathLimitInput?.value || 5), 3), 8);
}

function updateFindPathStatusBar(): void {
  if (findPathProviderEl) {
    paintDeskIsland("statusCell", findPathProviderEl, {
      text: String(window.AISystem6SelectionServices.getSearchProviderLabel()),
    });
  }
  if (findPathCountEl) {
    paintDeskIsland("statusCell", findPathCountEl, {
      text: String(
        searchProviderInput?.value === "deepseek"
          ? tr("search_source_count", findPathResults.length)
          : tr("search_result_count", findPathResults.length),
      ),
    });
  }
}

const findPathWindow = {
  renderFindPathResults,
  selectFindPathResult,
  syncFindPathActions,
  renderFindPathNotice,
  updateFindPathStatusBar,
  normalizeFindPathErrorMessage,
  runWebAnswerSearch,
  searchFindPath,
  synthesizeFindPath,
  translateFindPathResult,
  insertFindPathIntoTeachText,
  copySelectedFindPath,
  clipSelectedFindPath,
  putFindPathOnFileFloppy,
} as const;

export function installFindPathWindow(): void {
  Object.assign(window, findPathWindow);
}
