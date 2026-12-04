// @ts-check
// Core runtime module: context-gist.
//
// Application-level HD-Gist: compress retrieved context into coarse cards,
// reveal detail only for matching sources, and fall back to raw excerpts when
// the compressed packet fails a small reconstruction guard.

import { contextSourceLabel, estimateTokens, getContextSourceKey } from "./context-retrieval.ts";
import { exposeDeskGlobals } from "./desk-globals.ts";

export const contextGistMaxCoarseChars = 280;
export const contextGistMaxDetailChars = 760;
export const contextGistMaxRawChars = 1400;
export const contextGistMaxAnchors = 10;

/** A retrieved source item, as loosely as upstream records carry it.
 */
export type ContextGistItem={ title?: unknown; name?: unknown; referenceName?: unknown; source?: unknown; fileName?: unknown; content?: unknown; body?: unknown; selectedText?: unknown; citationId?: string; id?: string; score?: number; type?: string;[field: string]: unknown; };
/** One retrieved entry before compression.
 */
export type ContextGistEntry=Record<string,unknown>&{ item?: ContextGistItem; rawText?: string; text?: string; citationId?: string; type?: string; score?: number; };
/** One gist card: a source card, or a child detail card under it.
 */
export type ContextGistCard={ id: string; sourceId: string; level: string; title: string; coarse: string; detail: string; anchors: string[]; citationId: string; children: ContextGistCard[]; tokenEstimate: number; rawText?: string; item?: ContextGistItem; sourceType?: unknown; score?: number; };
/** Options for building a packet.
 */
export type ContextGistOptions={ taskKind?: string; rawContextText?: string; };
/** Counts reported with a packet.
 */
export type ContextGistStats={ coarseCards: number; revealedCards: number; rawExcerpts: number; compressionRatio: number; budgetSource: string; usedFallback: boolean; };
/** A compressed packet, or the raw fallback when the guard fails.
 */
export type ContextGistPacket={ text: string; cards: ContextGistCard[]; revealedCards: ContextGistCard[]; rawCards: ContextGistCard[]; usedFallback: boolean; fallbackReason: string; rolesByCitation: Record<string,string>; stats: ContextGistStats; };

export function contextGistNormalizeText(text: unknown = "") {
  return String(text || "")
    .replace(/\r\n?/g, "\n")
    .replace(/[ \t]+\n/g, "\n")
    .replace(/\n[ \t]+/g, "\n")
    .replace(/[ ]{2,}/g, " ")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

export function contextGistPlainText(text = "") {
  return contextGistNormalizeText(text)
    .replace(/[#>*_`~()[\]]+/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

export function contextGistClip(text: unknown = "", limit: number = contextGistMaxCoarseChars) {
  const clean = contextGistNormalizeText(text);
  if (clean.length <= limit) return clean;
  const slice = clean.slice(0, Math.max(0, limit - 3));
  const cut = Math.max(
    slice.lastIndexOf("\n\n"),
    slice.lastIndexOf("\n"),
    slice.lastIndexOf("。"),
    slice.lastIndexOf("！"),
    slice.lastIndexOf("？"),
    slice.lastIndexOf(". "),
    slice.lastIndexOf("; ")
  );
  return `${slice.slice(0, cut > limit * 0.5 ? cut + 1 : slice.length).trimEnd()}...`;
}

export function contextGistWords(text: unknown = "") {
  const normalized = String(text || "").normalize("NFKC").toLowerCase();
  const words: string[] = [];
  const cjkPattern = /[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}\p{Script=Hangul}]+/gu;
  let match;
  while ((match = cjkPattern.exec(normalized))) {
    const runes = Array.from(match[0]);
    if (runes.length >= 2) words.push(runes.slice(0, 10).join(""));
    if (runes.length > 4) {
      for (let index = 0; index <= runes.length - 2 && words.length < 40; index += 1) {
        words.push(runes.slice(index, index + 2).join(""));
      }
    }
  }
  const nonCjkText = normalized.replace(cjkPattern, " ");
  for (const word of nonCjkText.match(/[\p{L}\p{N}][\p{L}\p{N}_-]*/gu) || []) {
    if (word.length > 2) words.push(word);
  }
  return words;
}

export function contextGistTopAnchors(text: unknown = "", title: unknown = "") {
  const stop = new Set([
    "the", "and", "for", "with", "that", "this", "from", "into", "about", "there",
    "these", "those", "have", "has", "was", "were", "are", "you", "your", "user",
    "context", "source", "document", "section",
  ]);
  const counts: Map<string,number> = new Map();
  [...contextGistWords(title), ...contextGistWords(text)].forEach((word) => {
    if (stop.has(word)) return;
    counts.set(word, (counts.get(word) || 0) + (String(title || "").toLowerCase().includes(word) ? 2 : 1));
  });
  return [...counts.entries()]
    .sort((a, b) => b[1] - a[1] || b[0].length - a[0].length)
    .map(([word]) => word)
    .slice(0, contextGistMaxAnchors);
}

export function contextGistParagraphs(text: unknown = "") {
  const clean = contextGistNormalizeText(text);
  const paragraphs = clean.split(/\n{2,}/).map((item) => item.trim()).filter((item) => item.length > 40);
  if (paragraphs.length) return paragraphs;
  return (clean.match(/[^。！？.!?]+[。！？.!?]?/g) || [])
    .map((item) => item.trim())
    .filter((item) => item.length > 40);
}

export function contextGistSourceTitle(item: ContextGistItem) {
  return String(
    item?.title ||
    item?.name ||
    item?.referenceName ||
    item?.source ||
    item?.fileName ||
    "Context"
  ).trim();
}

export function contextGistBaseCitation(citationId = "") {
  const match = String(citationId || "").match(/\[(S\d+)/);
  return match ? match[1] : String(citationId || "").replace(/[[\]]/g, "");
}

export function contextGistSourceKey(item: ContextGistItem, citationId: string = "", index: number = 0) {
  if (typeof getContextSourceKey === "function") {
    const key = getContextSourceKey(item);
    if (key) return key;
  }
  return `${contextGistBaseCitation(citationId) || "gist"}:${index}`;
}

export function contextGistMakeChild(card: ContextGistCard, paragraph: string, index: number): ContextGistCard {
  const detail = contextGistClip(paragraph, contextGistMaxDetailChars);
  return {
    id: `${card.id}:child:${index + 1}`,
    sourceId: card.sourceId,
    level: "detail",
    title: `${card.title} detail ${index + 1}`,
    coarse: contextGistClip(paragraph, 180),
    detail,
    anchors: contextGistTopAnchors(paragraph, card.title),
    citationId: card.citationId,
    children: [],
    tokenEstimate: typeof estimateTokens === "function" ? estimateTokens(detail) : Math.ceil(detail.length / 4),
  };
}

export function contextGistMakeCard(entry: ContextGistEntry, index: number = 0): ContextGistCard {
  const item = entry.item || entry;
  const raw = contextGistNormalizeText(entry.rawText || entry.text || item.content || item.body || item.selectedText || "");
  const title = contextGistSourceTitle(item);
  const sourceLabel = typeof contextSourceLabel === "function" ? contextSourceLabel(item) : title;
  const citationId = entry.citationId || item.citationId || `[G${index + 1}]`;
  const sourceId = contextGistSourceKey(item, citationId, index);
  const paragraphs = contextGistParagraphs(raw);
  const coarseSeed = [
    sourceLabel,
    paragraphs[0] || raw,
  ].filter(Boolean).join("\n");
  const detailSeed = paragraphs.slice(0, 3).join("\n\n") || raw;
  const card: ContextGistCard = {
    id: `${sourceId}:${index + 1}`,
    sourceId,
    level: "source",
    title,
    coarse: contextGistClip(coarseSeed, contextGistMaxCoarseChars),
    detail: contextGistClip(detailSeed, contextGistMaxDetailChars),
    anchors: contextGistTopAnchors(raw, `${title} ${sourceLabel}`),
    citationId,
    children: [],
    tokenEstimate: typeof estimateTokens === "function" ? estimateTokens(coarseSeed) : Math.ceil(coarseSeed.length / 4),
    rawText: raw,
    item,
    sourceType: entry.type || item.type || "",
    score: Number(item.score || entry.score || 0),
  };
  card.children = paragraphs.slice(0, 4).map((paragraph, childIndex) =>
    contextGistMakeChild(card, paragraph, childIndex)
  );
  return card;
}

export function contextGistScore(card: ContextGistCard, queryWords: Set<string>): number {
  const haystack = contextGistPlainText([
    card.title,
    card.coarse,
    card.detail,
    card.anchors.join(" "),
  ].join("\n"));
  let score = Math.max(0, Number(card.score || 0));
  queryWords.forEach((word) => {
    if (haystack.toLowerCase().includes(word)) score += word.length >= 4 ? 2 : 1;
  });
  return score;
}

export function contextGistIsHighRisk(userText = "", taskKind = "") {
  return /(fact|claim|review|hkrr|critique|citation|quote|source|evidence|number|date|compare|verify|audit|检查|核查|事实|引用|证据|数字|日期|原文|对比|比较|审校|审查)/i
    .test(`${userText}\n${taskKind}`);
}

export function contextGistProtectedAtoms(cards: ContextGistCard[], userText: string = "", options: ContextGistOptions = {}): string[] {
  const atoms: Set<string> = new Set();
  const queryWords = new Set(contextGistWords(userText).filter((word) => word.length >= 4 || /[\u3400-\u9fff]/.test(word)));
  const highRisk = contextGistIsHighRisk(userText, options.taskKind || "");
  cards.forEach((card) => {
    const raw = card.rawText || "";
    (raw.match(/\b\d{1,4}(?:[.,:/-]\d{1,4})*\b/g) || []).slice(0, highRisk ? 24 : 8).forEach((atom) => atoms.add(atom));
    (raw.match(/\[[A-Z]?\d+(?::\d+)?\]/g) || []).forEach((atom) => atoms.add(atom));
    (raw.match(/\b[A-Z][a-z]{2,}(?:\s+[A-Z][a-z]{2,}){0,3}\b/g) || []).slice(0, 16).forEach((atom) => atoms.add(atom));
    queryWords.forEach((word) => {
      if (contextGistPlainText(raw).toLowerCase().includes(word)) atoms.add(word);
    });
  });
  return [...atoms].filter((atom) => String(atom).length > 1).slice(0, highRisk ? 48 : 20);
}

export function contextGistMissingAtoms(packetText: string, atoms: string[]): string[] {
  const haystack = contextGistPlainText(packetText).toLowerCase();
  return atoms.filter((atom) => !haystack.includes(String(atom).toLowerCase()));
}

export function contextGistRoleForCard(card: ContextGistCard, revealed: Set<string>, rawCards: Set<string>): string {
  if (rawCards.has(card.id)) return "raw";
  if (revealed.has(card.id)) return "revealed";
  return "coarse";
}

export function contextGistFormatCard(card: ContextGistCard): string {
  const anchors = card.anchors.length ? `\nAnchors: ${card.anchors.join(", ")}` : "";
  return `${card.citationId} ${card.title}\nGist: ${card.coarse}${anchors}`;
}

export function contextGistFormatDetail(card: ContextGistCard): string {
  const children = card.children
    .slice(0, 2)
    .map((child) => `- ${child.citationId} ${child.coarse}`)
    .join("\n");
  return [
    `${card.citationId} ${card.title}`,
    `Detail gist: ${card.detail}`,
    children ? `Focused details:\n${children}` : "",
  ].filter(Boolean).join("\n");
}

export function contextGistFormatRaw(card: ContextGistCard): string {
  return `${card.citationId} ${card.title}\nRaw excerpt for reconstruction guard:\n${contextGistClip(card.rawText, contextGistMaxRawChars)}`;
}

export function buildContextGistPacket(userText: string, entries: ContextGistEntry[] = [], options: ContextGistOptions = {}): ContextGistPacket|null {
  const cards = entries
    .map((entry, index) => contextGistMakeCard(entry, index))
    .filter((card) => card.rawText);
  if (!cards.length) return null;

  // The upstream raw packet has already passed ranking, exclusions and budget.
  // Gist reconstruction of numbers cannot protect a late caveat or counterexample.
  const evidenceTask = /(research|draft|outline|question-sheet|project-context|review|claim|critique|hkrr|humaniz|polish|rewrite|fact|citation|quote|source|evidence)/i.test(options.taskKind || "")
    || /(研究|起草|写作|创作|修稿|改稿|大纲|审稿|证据|引用|核查)/.test(userText);
  if (evidenceTask && options.rawContextText) {
    const text = String(options.rawContextText);
    return {
      text, cards, revealedCards: [], rawCards: cards,
      usedFallback: true, fallbackReason: "preserve evidence qualifications",
      rolesByCitation: Object.fromEntries(cards.map((card) => [card.citationId, "raw"])),
      stats: contextGistStats(cards, [], cards, text, true),
    };
  }

  const queryWords = new Set(contextGistWords(userText));
  const highRisk = contextGistIsHighRisk(userText, options.taskKind || "");
  const revealLimit = highRisk ? 5 : 3;
  const scored = cards
    .map((card) => ({ card, score: contextGistScore(card, queryWords) }))
    .sort((a, b) => b.score - a.score);
  const revealedCards = scored
    .filter((entry, index) => entry.score > 0 || index === 0)
    .slice(0, Math.min(revealLimit, cards.length))
    .map((entry) => entry.card);

  const coarseText = [
    "Hierarchical context gist. Read coarse cards first; use revealed details only when they match the user's request. Cite bracket IDs when useful.",
    ...cards.map(contextGistFormatCard),
  ].join("\n\n");
  const revealedText = revealedCards.length
    ? [
        "Dynamically revealed detail gist for matching sources:",
        ...revealedCards.map(contextGistFormatDetail),
      ].join("\n\n")
    : "";
  let packetText = [coarseText, revealedText].filter(Boolean).join("\n\n");
  const rawCards: Set<string> = new Set();

  if (highRisk) {
    const protectedAtoms = contextGistProtectedAtoms(cards, userText, options);
    let missing = contextGistMissingAtoms(packetText, protectedAtoms);
    if (missing.length) {
      scored.slice(0, Math.min(3, cards.length)).forEach(({ card }) => rawCards.add(card.id));
      const rawText = cards.filter((card) => rawCards.has(card.id)).map(contextGistFormatRaw).join("\n\n");
      packetText = [coarseText, revealedText, rawText ? `Necessary raw excerpts:\n\n${rawText}` : ""].filter(Boolean).join("\n\n");
      missing = contextGistMissingAtoms(packetText, protectedAtoms);
      if (missing.length) {
        return {
          text: options.rawContextText || packetText,
          cards,
          revealedCards,
          rawCards: cards,
          usedFallback: true,
          fallbackReason: `missing ${missing.slice(0, 5).join(", ")}`,
          rolesByCitation: Object.fromEntries(cards.map((card) => [card.citationId, "raw"])),
          stats: contextGistStats(cards, revealedCards, cards, options.rawContextText || packetText, true),
        };
      }
    }
  }

  const revealed = new Set(revealedCards.map((card) => card.id));
  const rawCardList = cards.filter((card) => rawCards.has(card.id));
  const rolesByCitation = Object.fromEntries(cards.map((card) => [
    card.citationId,
    contextGistRoleForCard(card, revealed, rawCards),
  ]));

  return {
    text: packetText,
    cards,
    revealedCards,
    rawCards: rawCardList,
    usedFallback: false,
    fallbackReason: "",
    rolesByCitation,
    stats: contextGistStats(cards, revealedCards, rawCardList, packetText, false),
  };
}

export function contextGistStats(cards: ContextGistCard[], revealedCards: ContextGistCard[], rawCards: ContextGistCard[], packetText: string, usedFallback: boolean): ContextGistStats {
  const rawChars = cards.reduce((sum, card) => sum + (card.rawText || "").length, 0);
  const packetChars = String(packetText || "").length || 1;
  return {
    coarseCards: cards.length,
    revealedCards: revealedCards.length,
    rawExcerpts: rawCards.length,
    compressionRatio: Math.max(1, Math.round((rawChars / packetChars) * 10) / 10),
    budgetSource: usedFallback ? "hd-gist+raw-fallback" : "hd-gist",
    usedFallback,
  };
}

globalThis.AISystem6ContextGist = (Object.freeze({
  buildContextGistPacket,
  contextGistStats,
}) as (Record<string, (...args: unknown[]) => unknown>));


// Read by code outside the module graph (islands bundles, vendor and head
// scripts, Swift shells, lazy presence checks).
exposeDeskGlobals({
  get buildContextGistPacket() { return buildContextGistPacket; },
});
