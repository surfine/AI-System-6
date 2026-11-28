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

let selectedClaimSectionIndex = 0;

// Shared heuristic for spotting checkable claims (numbers, years, percentages,
// announcements, absolutes) used by both the local outline extraction and the
// online claim check.
const onlineClaimPattern = /(\d{4}|\d+%|\d+\s*(?:个|项|种|users?|features?)|宣布|推出|支持|更新|将|首次|available|announced|supports?|will|new\s+features?)/i;

/**
 * @param {any} markdown
 * @returns {any}
 */
function stripRebuildMarkdownFence(markdown) {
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
const SENTENCE_END = "。！？.!?";

/**
 * @param {any} text
 * @returns {any}
 */
function rebuildSentences(text) {
  const parts = [];
  let start = 0;
  for (let index = 0; index < text.length; index += 1) {
    if (!SENTENCE_END.includes(text[index]) || !/\s/.test(text[index + 1] || "")) continue;
    let end = index + 1;
    while (end < text.length && /\s/.test(text[end])) end += 1;
    parts.push(text.slice(start, end));
    start = end;
    index = end - 1;
  }
  if (start < text.length) parts.push(text.slice(start));
  return parts;
}

/**
 * @param {any} text
 * @returns {any}
 */
function getRebuildParagraphs(text) {
  const blocks = String(text || "")
    .split(/\n\s*\n+/)
    .map((/** @type {string} */ item) => item.replace(/\s+/g, " ").trim())
    .filter((/** @type {string} */ item) => item.length > 30);

  if (blocks.length >= 3) return blocks;

  return rebuildSentences(String(text || ""))
    .map((/** @type {string} */ item) => item.replace(/\s+/g, " ").trim())
    .filter((/** @type {string} */ item) => item.length > 30);
}

/**
 * @param {any} paragraphs
 * @returns {any}
 */
function inferRebuildClaims(paragraphs) {
  return paragraphs
    .filter((/** @type {string} */ paragraph) => onlineClaimPattern.test(paragraph))
    .slice(0, 6)
    .map((/** @type {string} */ paragraph) => shortClaimText(paragraph, currentLanguage === "zh" ? 96 : 140));
}

/**
 * @param {any} text
 * @param {any} max
 * @returns {any}
 */
function shortClaimText(text, max = 80) {
  const clean = String(text || "").replace(/\s+/g, " ").trim();
  if (clean.length <= max) return clean;
  return `${clean.slice(0, Math.max(0, max - 1)).trim()}...`;
}

/**
 * @param {any} contextItem
 * @returns {any}
 */
function openCitationContextItem(contextItem) {
  if (!contextItem) {
    setStatus(tr("citation_not_found"));
    return;
  }

  if (contextItem.kind === "scrap" && contextItem.id && isInActiveProject(contextItem)) {
    selectedScrapId = contextItem.id;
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
    selectedProjectReferenceId = contextItem.referenceId;
    renderProjectReferences();
    openSelectedProjectReference();
    setStatus(contextSourceLabel(contextItem));
    return;
  }

  if (contextItem.source && contextItem.projectId === activeProjectId) {
    selectedMountedFile = contextItem.source;
    renderMountedTextDisk();
    window.AISystem6WindowManager.openWindow("textDisk");
    openMountedTextFile(contextItem.source);
    setStatus(contextSourceLabel(contextItem));
    return;
  }

  setStatus(tr("citation_not_found"));
}

// Source Registry Open Source uses the same router as recent-context Open Source
// (openCitationContextItem). Registry rows are not citation context items yet —
// map them the same way ClioTalk citations do, then hand off.
/**
 * @param {any} source
 * @returns {any}
 */
function openRegistrySource(source) {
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

/**
 * @param {any} ref
 * @returns {any}
 */
function resolveCitationRef(ref) {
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

/**
 * @param {any} block
 * @param {any} index
 * @returns {any}
 */
function normalizeReviewSectionBlock(block, index = 0) {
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

/**
 * @param {any} raw
 * @returns {any}
 */
function reviewMarkdownSectionBlocks(raw) {
  const levelTwoBlocks = markdownDocumentSectionBlocks(raw, 2);
  if (levelTwoBlocks.length) return levelTwoBlocks;

  const levelOneBlocks = markdownDocumentSectionBlocks(raw, 1);
  if (levelOneBlocks.length) return levelOneBlocks;

  const levelThreeBlocks = markdownDocumentSectionBlocks(raw, 3);
  if (levelThreeBlocks.length) return levelThreeBlocks;

  return [];
}

/**
 * @param {any} line
 * @param {any} previousLine
 * @param {any} nextLine
 * @returns {any}
 */
function looksLikePlainReviewHeading(line, previousLine, nextLine) {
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

/**
 * @param {any} raw
 * @returns {any}
 */
function plainReviewSectionBlocks(raw) {
  const lines = normalizeMarkdownText(raw).split("\n");
  /** @type {Array<{ index: number, title: string }>} */
  const starts = [];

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

/**
 * @param {any} body
 * @returns {any}
 */
function getTeachTextSectionBlocks(body = teachTextBodyInput?.value || "") {
  const raw = String(body || "").trim();
  if (!raw) return [];

  const markdownBlocks = reviewMarkdownSectionBlocks(raw);
  const blocks = markdownBlocks.length ? markdownBlocks : plainReviewSectionBlocks(raw);

  if (blocks.length) {
    return blocks
      .map((/** @type {any} */ block, /** @type {number} */ index) => normalizeReviewSectionBlock(block, index))
      .filter((/** @type {any} */ block) => block.text);
  }

  return [{
    index: 0,
    title: markdownDocumentTitle(raw) || tr("claim_scope_manuscript"),
    body: raw,
    text: raw,
    offset: 0,
  }];
}

/**
 * @param {any} body
 * @returns {any}
 */
function getClaimCheckSectionBlocks(body = teachTextBodyInput?.value || "") {
  return getTeachTextSectionBlocks(body);
}

// The Review Desk's section picker (its options, its labels, selecting one and
// revealing it in the body) and the panel the checks stream into moved whole
// into the Review Desk window
// (packages/desk-islands/src/windows/review-desk/). What stays here is the
// synchronous section model above and the claim helpers every module calls;
// the lazy claim module paints its reports through the installed names.
