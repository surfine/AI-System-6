// What the TeachText window shows, worked out from the page's text and the
// image album: pure functions, so the window and a contract read the same
// words. The page itself (#teachtext-body) is the writer's typing surface and
// never passes through here.

// The page's structure, as the classes the editor's styles key on.
import { tr } from "../../../core/config.ts";
import { imageAttachmentById } from "../../../core/image-attachments.ts";
import { markdownDocumentTitle } from "../../../core/markdown.ts";
import { countTextWords, imageAttachmentAltText } from "../../../features/teachtext-accessories.ts";
export function teachTextStructureFlags(body: string): {
  hasHeaders: boolean;
  hasLists: boolean;
  hasQuotes: boolean;
  hasCode: boolean;
} {
  const lines = body.split("\n");
  return {
    hasHeaders: lines.some((line) => line.startsWith("#")),
    hasLists: lines.some((line) => line.startsWith("- ") || /^\d+\./.test(line)),
    hasQuotes: lines.some((line) => line.startsWith("> ")),
    hasCode: body.includes("```"),
  };
}

// An album picture's stored Markdown reference resolved to its data: the
// preview copy for the page's preview, the original for an export.
export function resolveImageMarkdownWith(
  markdown: unknown,
  attachments: readonly DeskRecord[],
  options: { original?: boolean; preview?: boolean } = {},
): string {
  const byId = new Map(attachments.map((attachment) => [attachment.id, attachment]));
  return String(markdown || "").replace(
    /!\[([^\]]*)\]\(aisystem6-image:([^)]+)\)/g,
    (match: string, alt: string, id: string) => {
      const attachment = byId.get(id);
      if (!attachment) return match;
      const src = options.original
        ? attachment.originalDataUrl || attachment.previewDataUrl || attachment.dataUrl
        : attachment.previewDataUrl || attachment.dataUrl || attachment.originalDataUrl;
      return `![${alt || imageAttachmentAltText(attachment)}](${src})`;
    },
  );
}

export function countTeachTextSourceBlocks(body: unknown): number {
  const text = String(body || "");
  return text.match(/<!--\s*AI System 6 insertion[\s\S]*?-->/g)?.length || 0;
}

export function formatTeachTextExportTime(isoString: unknown): string {
  if (!isoString) return "";
  return new Date(String(isoString)).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
}

export function extractTeachTextMarkdownTitle(markdown: unknown): string {
  return markdownDocumentTitle(markdown);
}

export function teachTextParagraphBlocks(body: unknown): string[] {
  const normalized = String(body || "")
    .replace(/\r\n?/g, "\n")
    .trim();
  if (!normalized) return [];
  const blankSeparated = normalized
    .split(/\n\s*\n+/)
    .map((part) => part.trim())
    .filter(Boolean);
  if (blankSeparated.length > 1) return blankSeparated;
  return normalized
    .split("\n")
    .map((part) => part.trim())
    .filter(Boolean);
}

export function teachTextHasChartableMarkdownTable(markdown: unknown): boolean {
  const lines = String(markdown || "")
    .replace(/\r\n?/g, "\n")
    .split("\n");
  const isTableRow = (line: string | undefined) => /\|/.test(line || "");
  const isDivider = (line: string | undefined) =>
    /^\s*\|?\s*:?-{3,}:?\s*(?:\|\s*:?-{3,}:?\s*)+\|?\s*$/.test(line || "");
  return lines.some(
    (line, index) =>
      index > 0 &&
      index < lines.length - 1 &&
      isDivider(line) &&
      isTableRow(lines[index - 1]) &&
      isTableRow(lines[index + 1]),
  );
}

// What the boundary cell says: words and paragraphs, and whether one
// paragraph has run past 800 words.
export function teachTextBoundaryText(body: string): { text: string; warning: boolean } {
  if (!body) return { text: String(tr("draft_boundary", 0, 0)), warning: false };
  const paragraphs = teachTextParagraphBlocks(body);
  const words = countTextWords(body);
  const paragraphCount = paragraphs.length;
  const hasLongParagraph = paragraphs.some((part) => countTextWords(part) > 800);
  return {
    text: String(
      hasLongParagraph ? tr("draft_boundary_long", words, paragraphCount) : tr("draft_boundary", words, paragraphCount),
    ),
    warning: hasLongParagraph,
  };
}

/**
 * The album pictures a piece of writing actually cites.
 *
 * Review Desk uses this rather than the whole album, so a review can only ever
 * discuss a figure the manuscript itself points at. An image the writer keeps
 * in the album but never placed is not part of the draft, and a finding about
 * it would be a finding about something the reader will never see.
 *
 * Returns the attachments, in the order the text cites them.
 */
export function teachTextFiguresReferencedIn(markdown: string): DeskRecord[] {
  const text = String(markdown || "");
  if (!text) return [];
  const seen = new Set<string>();
  const cited: DeskRecord[] = [];
  for (const match of text.matchAll(/!\[[^\]]*\]\(aisystem6-image:([^)]+)\)/g)) {
    const id = String(match[1] || "").trim();
    if (!id || seen.has(id)) continue;
    seen.add(id);
    const attachment = imageAttachmentById(id);
    if (attachment) cited.push(attachment);
  }
  return cited;
}
