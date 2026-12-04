// What the Scrapbook window shows for one scrap and for the list: pure
// functions, so the window and a contract read the same words. The scrap
// records themselves (`scraps`, `createScrap`, the metadata refresh) and the
// selection state live in app.js / features/scrapbook.js because Reader, Time
// Machine, DocMap, chat and selection services read them; this file only reads
// that shape.

import { currentLanguage } from "../../../../app.ts";
import { tr } from "../../../core/config.ts";
import { getCitingDraftsForSource, sourceContractForScrap } from "../../../core/context-retrieval.ts";
import { getScrapStack } from "../../../features/scrapbook.ts";
export interface ScrapSource {
  type?: string;
  title?: string;
  site?: string;
  author?: string;
  date?: string;
  url?: string;
  page?: unknown;
  [field: string]: unknown;
}

export interface ScrapRecord {
  id: string;
  title?: string;
  body: string;
  selectedText?: string;
  source?: ScrapSource | null;
  tags?: string[];
  noteKind?: string;
  status?: string;
  createdAt?: string;
  translatedText?: string;
  translationLanguage?: string;
  translationCreatedAt?: string;
  translationSource?: string;
  translationModel?: string;
  [field: string]: unknown;
}

export function scrapHasTranslation(scrap: ScrapRecord | null | undefined): boolean {
  return Boolean(scrap?.translatedText?.trim());
}

export function scrapCardDate(value: unknown): string {
  const date = value ? new Date(String(value)) : null;
  if (!date || Number.isNaN(date.getTime())) return "";
  return date.toLocaleString([], { month: "short", day: "numeric", hour: "2-digit", minute: "2-digit" });
}

// The line a row previews: the clipped passage when there is one; otherwise the
// first line of the scrap that says something the row does not already say.
export function scrapPreviewLine(scrap: ScrapRecord, meta: string): string {
  const quote = String(scrap.selectedText || "")
    .replace(/\s+/g, " ")
    .trim();
  if (quote) return quote;
  const known = String(meta || "").replace(/\s+/g, "");
  const lines = String(scrap.body || "")
    .split("\n")
    .map((line) => line.replace(/^[>#*\-\s]+/, "").trim())
    .filter(Boolean);
  const telling = lines.find(
    (line) =>
      line.length > 12 &&
      !/[:：]$/.test(line) &&
      !/^(Source|Site|URL|Author|Date|Time|Selected passage|Context (before|after))\s*:/i.test(line) &&
      !known.includes(line.replace(/\s+/g, "")),
  );
  return telling || lines[0] || "";
}

/** What one list row shows, resolved to plain strings (the view escapes by construction). */
export interface ScrapListItemParts {
  isClip: boolean;
  title: string;
  translationBadge: { title: string; text: string } | null;
  questionBadge: { status: string; label: string } | null;
  citation: { key: string; label: string } | null;
  meta: string;
  stats: string;
}

// One row of the list: its icon, title, badges, source/date line and a preview.
// The window owns the button, its selection classes and its gestures; the
// markup inside it is ScrapListItemView (view.tsx), drawn from these parts.
export function scrapListItemParts(scrap: ScrapRecord, stackLabel: string): ScrapListItemParts {
  const stack = typeof getScrapStack === "function" ? getScrapStack(scrap) : "ideas";
  const contract = sourceContractForScrap(scrap);
  const meta = contract.timeRange
    ? `${contract.title} / ${contract.timeRange}`
    : scrap.source?.site || scrap.source?.title || stackLabel;
  const date = scrapCardDate(scrap.createdAt);
  const preview = scrapPreviewLine(scrap, meta).slice(0, 96);
  const citationCount =
    typeof getCitingDraftsForSource === "function" ? getCitingDraftsForSource(`scrap:${scrap.id}`).length : 0;
  return {
    isClip: stack === "sources",
    title: String(scrap.title || ""),
    translationBadge: scrapHasTranslation(scrap)
      ? { title: String(tr("show_translation")), text: String(tr("translation_badge")) }
      : null,
    // S03: an open-question scrap wears its named state (lazy label).
    questionBadge:
      String(scrap?.noteKind || "") === "open-question"
        ? {
            status: String(scrap?.status || "open"),
            label: String(window.AISystem6OpenQuestions?.statusLabel?.(scrap?.status, currentLanguage) || ""),
          }
        : null,
    citation:
      citationCount > 0
        ? { key: `scrap:${String(scrap.id || "")}`, label: String(tr("reference_cited_in_n", citationCount)) }
        : null,
    meta: [meta, date].filter(Boolean).join(" \u00b7 "),
    stats: String(preview || "--"),
  };
}

/** The empty list's words: a filter empties differently from a stack or the book. */
export function scrapEmptyCopy(filterQuery: string, stack: string): string {
  if (filterQuery) return tr("scrap_filter_empty", filterQuery);
  if (stack === "sources") return tr("no_scraps_sources");
  if (stack === "ideas") return tr("no_scraps_ideas");
  if (stack === "assistant") return tr("no_scraps_clio");
  return tr("no_scraps");
}
