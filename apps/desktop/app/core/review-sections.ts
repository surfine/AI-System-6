// @ts-check
// Review Desk section layer.
//
// The writing-route AI commands (Question Sheet -> Outline, outline critique /
// reduce / structure, draft polish and suggest, Claim Check) live in the lazy
// app/features/outline-claim.js module: they are summoned by a menu item, and
// 68 KB of prompt text should not be parsed at every boot.
//
// What stays here is everything the *eager* surfaces call synchronously, which
// the lazy module therefore cannot own:
//
//   - getTeachTextSectionBlocks() / getClaimCheckSectionBlocks() split the
//     manuscript into review sections. updateMenuState() calls them on every
//     menu open and needs the return value, not a promise.
//   - selectedClaimSectionIndex is written by the Review Desk window and by
//     translation.js. A script-scope binding cannot be replaced by a window
//     stub at all; the window's picker paints through its installed names.
//   - stripRebuildMarkdownFence() / getRebuildParagraphs() / inferRebuildClaims()
//     are pure helpers that actions.js and translation.js call inline, and that
//     two *other* lazy modules (DocMap, Writing Flow) call bare — one lazy
//     module must never depend on another being loaded first.
//   - openCitationContextItem() answers a citation click in ClioTalk and
//     Scrapbook, which have nothing to do with Claim Check.
//
// Everything else — the model calls, prompts, verdict rendering — is lazy.

import { activeProjectId, assignSelectedMountedFile, assignSelectedProjectReferenceId, assignSelectedScrapId, claimCitationContextItems, currentLanguage, selectedScrapIds, teachTextBodyInput } from "../../app.ts";
import { buildProjectSourceRegistry, contextSourceLabel, getContextSourceKey } from "./context-retrieval.ts";
import type { SourceRegistryItem } from "./context-retrieval.ts";
import { markdownDocumentSectionBlocks, markdownDocumentTitle, normalizeMarkdownText, stripMarkdownInlineSyntax, trimMarkdownBlockLines } from "./markdown.ts";
import { exposeDeskGlobals } from "./desk-globals.ts";
import { setStatus } from "./persistence-status.ts";
import { isInActiveProject, openSelectedProjectReference, renderProjectReferences } from "../features/project-disk.ts";
import { openMountedTextFile, openTextFile } from "../features/documents-chat.ts";
import { renderScraps } from "../windows/windows/scrapbook/window.ts";
import { renderMountedTextDisk } from "../windows/windows/text-disk/window.ts";
import { tr } from "./config.ts";

export let selectedClaimSectionIndex = 0;

// Shared heuristic for spotting checkable claims (numbers, years, percentages,
// announcements, absolutes) used by both the local outline extraction and the
// online claim check.
export const onlineClaimPattern = /(\d{4}|\d+%|\d+\s*(?:个|项|种|users?|features?)|宣布|推出|支持|更新|将|首次|available|announced|supports?|will|new\s+features?)/i;

// --- Shapes shared by the claim helpers ----------------------------------

/**
 * A citation context item (core/context-retrieval.js) as this router reads it.
 * Fields beyond these stay unknown.
 */
export type CitationContextItem={ kind?: string; id?: string; source?: unknown; title?: string; projectId?: string|null; fromProjectReference?: boolean; referenceId?: string; referenceName?: string; referenceChunkIndex?: number; chunkIndex?: number; citationId?: string; type?: string; [field: string]: unknown; };
/** A Source Registry row (buildProjectSourceRegistry).
 */
export type SourceRegistryRow={ key?: string; kind?: string; title?: string; item?: { id?: string; source?: string | DeskScrapSource; }; };
/** One normalized Review Desk section.
 */
export type ReviewSectionBlock={ index: number; title: string; body: string; text: string; offset: number; };
/** The loose fields a heading split carries before normalization.
 */
export type ReviewSectionBlockInput={ title?: unknown; body?: unknown; source?: unknown; sourceMarkdown?: unknown; offset?: unknown; };
/** A heading split from plain Markdown.
 */
export type PlainReviewSectionBlock={ title: string; body: string; source: string; offset: number; };

export function stripRebuildMarkdownFence(markdown: unknown): string {
  return String(markdown || "")
    .replace(/^```(?:markdown|md)?\s*/i, "")
    .replace(/```\s*$/i, "")
    .trim();
}

// One block's sentences: a sentence ends after its punctuation and the
// whitespace that follows it (no whitespace, no split). Scanned rather than
// split on a lookbehind: WebKit builds before 16.4, including the macOS 12
// WKWebView, reject one while parsing, and this file is in the boot bundle,
// so a parse error here stops the whole desk before boot() runs.
export const SENTENCE_END = "。！？.!?";

export function rebuildSentences(text: string): string[] {
  const parts: string[] = [];
  let start = 0;
  for (let index = 0; index < text.length; index += 1) {
    if (!SENTENCE_END.includes((text[index] as string)) || !/\s/.test(text[index + 1] || "")) continue;
    let end = index + 1;
    while (end < text.length && /\s/.test((text[end] as string))) end += 1;
    parts.push(text.slice(start, end));
    start = end;
    index = end - 1;
  }
  if (start < text.length) parts.push(text.slice(start));
  return parts;
}

export function getRebuildParagraphs(text: unknown): string[] {
  const blocks = String(text || "")
    .split(/\n\s*\n+/)
    .map((item: string) => item.replace(/\s+/g, " ").trim())
    .filter((item: string) => item.length > 30);

  if (blocks.length >= 3) return blocks;

  return rebuildSentences(String(text || ""))
    .map((item: string) => item.replace(/\s+/g, " ").trim())
    .filter((item: string) => item.length > 30);
}

export function inferRebuildClaims(paragraphs: string[]): string[] {
  return paragraphs
    .filter((paragraph: string) => onlineClaimPattern.test(paragraph))
    .slice(0, 6)
    .map((paragraph: string) => shortClaimText(paragraph, currentLanguage === "zh" ? 96 : 140));
}

export function shortClaimText(text: unknown, max: number = 80): string {
  const clean = String(text || "").replace(/\s+/g, " ").trim();
  if (clean.length <= max) return clean;
  return `${clean.slice(0, Math.max(0, max - 1)).trim()}...`;
}

export function openCitationContextItem(contextItem: CitationContextItem|null): void {
  if (!contextItem) {
    setStatus(tr("citation_not_found"));
    return;
  }

  if (contextItem.kind === "scrap" && contextItem.id && isInActiveProject(contextItem)) {
    assignSelectedScrapId( contextItem.id);
    selectedScrapIds.clear();
    selectedScrapIds.add(contextItem.id);
    renderScraps();
    window.AISystem6WindowManager.openWindow("scrapbook");
    setStatus(contextSourceLabel(contextItem));
    return;
  }

  if (contextItem.kind === "file" && contextItem.id && isInActiveProject(contextItem)) {
    openTextFile(contextItem.id);
    setStatus(contextSourceLabel(contextItem));
    return;
  }

  if (contextItem.fromProjectReference && contextItem.referenceId && contextItem.projectId === activeProjectId) {
    assignSelectedProjectReferenceId( contextItem.referenceId);
    renderProjectReferences();
    openSelectedProjectReference();
    setStatus(contextSourceLabel(contextItem));
    return;
  }

  if (contextItem.source && contextItem.projectId === activeProjectId) {
    assignSelectedMountedFile( contextItem.source as string);
    renderMountedTextDisk();
    window.AISystem6WindowManager.openWindow("textDisk");
    openMountedTextFile(contextItem.source as string);
    setStatus(contextSourceLabel(contextItem));
    return;
  }

  setStatus(tr("citation_not_found"));
}

// Source Registry Open Source uses the same router as recent-context Open Source
// (openCitationContextItem). Registry rows are not citation context items yet —
// map them the same way ClioTalk citations do, then hand off.
export function openRegistrySource(source: SourceRegistryRow | SourceRegistryItem | null): void {
  if (!source) {
    setStatus(tr("citation_not_found"));
    return;
  }
  const projectId = activeProjectId;
  const registryContextItem = source.kind === "file"
    ? { ...source.item, kind: "file", projectId }
    : source.key?.startsWith("scrap:")
      ? { ...source.item, kind: "scrap", projectId }
      : source.key?.startsWith("reference:")
        ? {
          ...source.item,
          kind: "reference",
          fromProjectReference: true,
          referenceId: source.item?.id,
          projectId,
        }
        : source.kind === "textDisk" || source.key?.startsWith("textdisk:")
          ? {
            ...source.item,
            kind: "chunk",
            source: source.item?.source || source.title,
            projectId,
          }
          : { ...source.item, kind: "chunk", projectId };
  openCitationContextItem(registryContextItem);
}

export function resolveCitationRef(ref: string): CitationContextItem|null {
  const rawRef = String(ref || "");
  const exact = claimCitationContextItems.find((contextItem) =>
    contextItem.citationId === rawRef
  );
  if (exact) return exact;

  const sourceMatch = rawRef.match(/\[S(\d+)(?::(\d+))?\]/i);
  if (sourceMatch) {
    const sourceId = `S${sourceMatch[1]}`;
    const sourceItem = buildProjectSourceRegistry().find((source) => source.sourceId === sourceId);
    if (!sourceItem) return null;
    const sourceKey = sourceItem.key;
    const contextItems = claimCitationContextItems.filter((contextItem) => getContextSourceKey(contextItem) === sourceKey);
    if (sourceMatch[2]) return contextItems[Number(sourceMatch[2]) - 1] || contextItems[0] || null;
    return contextItems[0] || null;
  }

  const match = rawRef.match(/\[([MR])(\d+)\]/i);
  if (!match) return null;
  const prefix = String(match[1] || "").toUpperCase();
  const citationId = `[${prefix}${match[2] || ""}]`;
  const byCitationId = claimCitationContextItems.find((contextItem) =>
    contextItem.citationId === citationId
  );
  if (byCitationId) return byCitationId;
  const index = parseInt(String(match[2] || "0"), 10) - 1;
  const contextItems = claimCitationContextItems.filter((contextItem) =>
    prefix === "M" ? contextItem.type === "curated" : contextItem.type === "ranked"
  );
  return contextItems[index] || null;
}

export function normalizeReviewSectionBlock(block: ReviewSectionBlockInput|null, index: number = 0): ReviewSectionBlock {
  const title = String(block?.title || "").trim() || `${tr("claim_check_section")} ${index + 1}`;
  const source = String(block?.source || block?.sourceMarkdown || "").trim();
  const text = source || [`## ${title}`, block?.body || ""].filter(Boolean).join("\n\n");
  return {
    index,
    title,
    body: String(block?.body || "").trim(),
    text: text.trim(),
    offset: Math.max(0, Number(block?.offset) || 0),
  };
}

export function reviewMarkdownSectionBlocks(raw: string): MarkdownSectionBlock[] {
  const levelTwoBlocks = markdownDocumentSectionBlocks(raw, 2);
  if (levelTwoBlocks.length) return levelTwoBlocks;

  const levelOneBlocks = markdownDocumentSectionBlocks(raw, 1);
  if (levelOneBlocks.length) return levelOneBlocks;

  const levelThreeBlocks = markdownDocumentSectionBlocks(raw, 3);
  if (levelThreeBlocks.length) return levelThreeBlocks;

  return [];
}

export function looksLikePlainReviewHeading(line: string, previousLine: string|undefined, nextLine: string): boolean {
  const text = String(line || "").replace(/\s+/g, " ").trim();
  if (!text) return false;
  if (text.length > 32) return false;
  if (/^[>“"']/.test(text)) return false;
  if (/[。！？!?，,；;：:]$/.test(text)) return false;
  if (/^\s*(?:[-*+]|\d+[.)、])\s+/.test(text)) return false;

  const hasBoundaryBefore = !String(previousLine || "").trim();
  const hasBodyAfter = String(nextLine || "").trim().length >= 8;
  if (!hasBoundaryBefore || !hasBodyAfter) return false;

  return /^(?:第.{1,12}[章节]|[一二三四五六七八九十]+[、.]\s*.+|\d+[.)]\s*.+|[\p{L}\p{N}][\p{L}\p{N}\s&/＋+\-—：:·「」《》()（）]{0,31})$/u.test(text);
}

export function plainReviewSectionBlocks(raw: string): PlainReviewSectionBlock[] {
  const lines = normalizeMarkdownText(raw).split("\n");
  const starts: Array<{ index: number; title: string; }> = [];

  lines.forEach((line, index) => {
    const previousLine = index > 0 ? lines[index - 1] : "";
    const nextLine = lines.slice(index + 1).find((item) => item.trim()) || "";
    if (looksLikePlainReviewHeading(line, previousLine, nextLine)) {
      starts.push({ index, title: line.trim() });
    }
  });

  if (starts.length < 2 || starts.length > 24) return [];

  const blocks = starts.map((start, index) => {
    const endLine = starts[index + 1]?.index ?? lines.length;
    const sourceLines = trimMarkdownBlockLines(lines.slice(start.index, endLine));
    const bodyLines = trimMarkdownBlockLines(sourceLines.slice(1));
    const source = sourceLines.join("\n").trim();
    return {
      title: stripMarkdownInlineSyntax(start.title),
      body: bodyLines.join("\n").trim(),
      source,
      offset: raw.indexOf(source),
    };
  }).filter((block) => block.source);

  return blocks.length >= 2 ? blocks : [];
}

export function getTeachTextSectionBlocks(body: string = teachTextBodyInput?.value || ""): ReviewSectionBlock[] {
  const raw = String(body || "").trim();
  if (!raw) return [];

  const markdownBlocks = reviewMarkdownSectionBlocks(raw);
  const blocks = markdownBlocks.length ? markdownBlocks : plainReviewSectionBlocks(raw);

  if (blocks.length) {
    return blocks
      .map((block, index) => normalizeReviewSectionBlock(block, index))
      .filter((block) => block.text);
  }

  return [{
    index: 0,
    title: markdownDocumentTitle(raw) || tr("claim_scope_manuscript"),
    body: raw,
    text: raw,
    offset: 0,
  }];
}

export function getClaimCheckSectionBlocks(body: string = teachTextBodyInput?.value || ""): ReviewSectionBlock[] {
  return getTeachTextSectionBlocks(body);
}

// The Review Desk's section picker (its options, its labels, selecting one and
// revealing it in the body) and the panel the checks stream into moved whole
// into the Review Desk window
// (apps/desktop/app/windows/windows/review-desk/). What stays here is the
// synchronous section model above and the claim helpers every module calls;
// the lazy claim module paints its reports through the installed names.


// Read by code outside the module graph (islands bundles, vendor and head
// scripts, Swift shells, lazy presence checks).
export function assignSelectedClaimSectionIndex(value: typeof selectedClaimSectionIndex) {
  selectedClaimSectionIndex = value;
  return value;
}

exposeDeskGlobals({
  get getClaimCheckSectionBlocks() { return getClaimCheckSectionBlocks; },
  get getTeachTextSectionBlocks() { return getTeachTextSectionBlocks; },
  get openCitationContextItem() { return openCitationContextItem; },
  get openRegistrySource() { return openRegistrySource; },
  get selectedClaimSectionIndex() { return selectedClaimSectionIndex; },
  set selectedClaimSectionIndex(value) { selectedClaimSectionIndex = value; },
  get stripRebuildMarkdownFence() { return stripRebuildMarkdownFence; },
});
