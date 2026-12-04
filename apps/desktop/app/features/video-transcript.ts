// @ts-check
// Lazy feature module: video-transcript.

(function initVideoTranscriptModule() {
  const videoTranscriptDataContract = Object.freeze({
    schemaVersion: 1,
    sourceType: "video_transcript",
    blockFields: Object.freeze(["index", "start", "end", "text"]),
    paragraphFields: Object.freeze(["id", "timeStart", "timeEnd", "blockIds", "text"]),
  });

  /**
   * One cue block of a transcript, after parsing.
 */
type TranscriptBlock={ index: number; start: string; end: string; text: string; };
  /**
   * One paragraph of a transcript, after grouping.
 */
type TranscriptParagraph={ id: string; timeStart: string; timeEnd: string; blockIds: string[]; text: string; };
  /**
   * A paragraph while it is being assembled.
 */
type ParagraphDraft={ timeStart: string; timeEnd: string; startSeconds: number; lastEndSeconds: number; charCount: number; texts: string[]; blockIds: string[]; };
  /**
   * A block as a generator or importer wrote it, before normalisation.
 */
type TranscriptBlockInput={ index?: unknown; start?: unknown; end?: unknown; text?: unknown; };
  /**
   * A paragraph as a generator or importer wrote it, before normalisation.
 */
type TranscriptParagraphInput={ id?: unknown; timeStart?: unknown; timeEnd?: unknown; start?: unknown; end?: unknown; text?: unknown; blockIds?: unknown[]; };
  /**
   * A transcript source before it is normalised.
 */
type TranscriptSourceInput={
id?: unknown;
type?: unknown;
sourceName?: unknown;
blocks?: TranscriptBlockInput[];
paragraphs?: TranscriptParagraphInput[];
[field: string]: unknown;
};

  function asArray<T>(value: T[]|null|undefined): T[] {
    return Array.isArray(value) ? value : [];
  }

  function normalizeVideoTranscriptSource(raw?: TranscriptSourceInput|null, fallbackSourceName: string = "") {
    if (!raw || raw.type === "video_transcript") {
      const blocks = asArray(raw?.blocks)
        .map((block, index) => ({
          index: Number(block?.index) || index + 1,
          start: String(block?.start || ""),
          end: String(block?.end || ""),
          text: String(block?.text || "").trim(),
        }))
        .filter((block) => block.start && block.end && block.text);
      const paragraphs = asArray(raw?.paragraphs)
        .map((paragraph, index) => ({
          id: String(paragraph?.id || `para-${index + 1}`),
          timeStart: String(paragraph?.timeStart || paragraph?.start || ""),
          timeEnd: String(paragraph?.timeEnd || paragraph?.end || ""),
          text: String(paragraph?.text || "").trim(),
          blockIds: asArray(paragraph?.blockIds).map((id) => String(id)),
        }))
        .filter((paragraph) => paragraph.timeStart && paragraph.timeEnd && paragraph.text);
      return {
        id: String(raw?.id || ""),
        type: "video_transcript",
        sourceName: String(raw?.sourceName || fallbackSourceName || ""),
        blocks,
        paragraphs,
      };
    }
    return null;
  }

  function srtTimeToSeconds(value: string) {
    const match = String(value || "").trim().match(/^(\d{2}):(\d{2}):(\d{2}),(\d{3})$/);
    if (!match) return 0;
    return (Number(match[1]) * 3600) + (Number(match[2]) * 60) + Number(match[3]) + (Number(match[4]) / 1000);
  }

  function compactSrtTime(value?: string) {
    const match = String(value || "").trim().match(/^(?:(\d{2}):)?(\d{2}):(\d{2}),\d{3}$/);
    if (!match) return String(value || "");
    const hours = Number(match[1] || 0);
    const minutes = Number(match[2] || 0);
    const seconds = Number(match[3] || 0);
    if (hours > 0) return `${String(hours).padStart(2, "0")}:${String(minutes).padStart(2, "0")}:${String(seconds).padStart(2, "0")}`;
    return `${String(minutes).padStart(2, "0")}:${String(seconds).padStart(2, "0")}`;
  }

  function parseSrtBlocks(rawText: unknown): TranscriptBlock[] {
    const normalized = String(rawText || "").replace(/\r\n/g, "\n").replace(/\r/g, "\n").replace(/^\uFEFF/, "");
    const blocks: TranscriptBlock[] = [];
    normalized.split(/\n{2,}/).forEach((chunk, chunkIndex) => {
      const lines = chunk.trim().split("\n").map((line) => line.trimEnd()).filter((line) => line.trim());
      if (lines.length < 2) return;
      const number = /^\d+$/.test((lines[0] as string).trim()) ? Number((lines.shift() as string).trim()) : chunkIndex + 1;
      const timeline = lines.shift()?.trim() || "";
      const match = timeline.match(/^(\d{2}:\d{2}:\d{2},\d{3})\s+-->\s+(\d{2}:\d{2}:\d{2},\d{3})/);
      if (!match) return;
      const text = lines.join("\n").replace(/<[^>]+>/g, "").trim();
      if (!text) return;
      blocks.push({
        index: number,
        start: (match[1] as string),
        end: (match[2] as string),
        text,
      });
    });
    return blocks;
  }

  function buildTranscriptParagraphs(blocks: TranscriptBlock[]): TranscriptParagraph[] {
    const paragraphs: TranscriptParagraph[] = [];
    let current: ParagraphDraft|null = null;
    const sentenceBreak = /[.!?。！？…」』”）)]$/u;
    const softBreak = /[,，;；:：]$/u;
    const flush = () => {
      if (!current || !current.texts.length) return;
      paragraphs.push({
        id: `para-${paragraphs.length + 1}`,
        timeStart: current.timeStart,
        timeEnd: current.timeEnd,
        blockIds: current.blockIds,
        text: current.texts.join(" ").replace(/\s+/g, " ").trim(),
      });
      current = null;
    };

    blocks.forEach((block) => {
      const text = String(block.text || "").replace(/\s+/g, " ").trim();
      if (!text) return;
      const startSeconds = srtTimeToSeconds(block.start);
      const endSeconds = srtTimeToSeconds(block.end);
      const gap = current ? startSeconds - current.lastEndSeconds : 0;
      const projectedChars = (current?.charCount || 0) + text.length;
      const projectedDuration = current ? endSeconds - current.startSeconds : endSeconds - startSeconds;
      if (current && (gap > 2.4 || projectedChars > 180 || projectedDuration > 42)) flush();
      if (!current) {
        current = {
          timeStart: block.start,
          timeEnd: block.end,
          startSeconds,
          lastEndSeconds: endSeconds,
          charCount: 0,
          texts: [],
          blockIds: [],
        };
      }
      current.texts.push(text);
      current.timeEnd = block.end || current.timeEnd;
      current.lastEndSeconds = endSeconds || current.lastEndSeconds;
      current.charCount += text.length;
      current.blockIds.push(String(block.index));
      if (sentenceBreak.test(text) || (softBreak.test(text) && current.charCount >= 90) || current.texts.length >= 6) flush();
    });
    flush();
    return paragraphs;
  }

  function transcriptParagraphText(paragraph: { timeStart?: string; start?: string; timeEnd?: string; end?: string; text?: string; }) {
    const start = compactSrtTime(paragraph.timeStart || paragraph.start || "");
    const end = compactSrtTime(paragraph.timeEnd || paragraph.end || "");
    return `[${start}-${end}] ${paragraph.text || ""}`.trim();
  }

  function buildVideoTranscriptSource(rawSrt: unknown, sourceName: string = "") {
    const blocks = parseSrtBlocks(rawSrt);
    if (!blocks.length) return null;
    const paragraphs = buildTranscriptParagraphs(blocks);
    return {
      sourceType: "video_transcript",
      type: "video_transcript",
      sourceName: String(sourceName || ""),
      blocks,
      paragraphs,
      text: paragraphs.map(transcriptParagraphText).join("\n\n"),
    };
  }

  function getParagraphForSelection(selection?: Selection|null, root?: Element|null) {
    if (!selection?.rangeCount || !root) return null;
    const range = selection.getRangeAt(0);
    const anchorEl = range.commonAncestorContainer?.nodeType === Node.ELEMENT_NODE
      ? (range.commonAncestorContainer as Element)
      : range.commonAncestorContainer?.parentElement;
    const paragraphEl: HTMLElement|null|undefined = anchorEl?.closest?.("[data-transcript-paragraph-id]");
    if (!paragraphEl || !root.contains(paragraphEl)) return null;
    const blockIds = String(paragraphEl.dataset.transcriptBlockIds || "")
      .split(",")
      .map((id) => id.trim())
      .filter(Boolean);
    return {
      paragraphId: paragraphEl.dataset.transcriptParagraphId || "",
      start: paragraphEl.dataset.transcriptStart || "",
      end: paragraphEl.dataset.transcriptEnd || "",
      blockIds,
    };
  }

  /**
   * What this module installs on the window: the Reader resolves
   * getParagraphForSelection and renders through the rest.
 */
type VideoTranscriptApi={
dataContract: { schemaVersion: number; sourceType: string; blockFields: readonly string[]; paragraphFields: readonly string[]; };
buildVideoTranscriptSource: (rawSrt?: unknown,sourceName?: string) => {
sourceType: string; type: string; sourceName: string;
blocks: TranscriptBlock[]; paragraphs: TranscriptParagraph[]; text: string;
}|null;
compactSrtTime: (value?: string) => string;
normalizeVideoTranscriptSource: (raw?: TranscriptSourceInput|null,fallbackSourceName?: string) => {
id: string; type: string; sourceName: string;
blocks: TranscriptBlock[]; paragraphs: TranscriptParagraph[];
}|null;
getParagraphForSelection: (selection?: Selection|null,root?: Element|null) => {
paragraphId: string; start: string; end: string; blockIds: string[];
}|null;
};
  (window as Omit<typeof window, "AISystem6VideoTranscript"> & { AISystem6VideoTranscript?: VideoTranscriptApi }).AISystem6VideoTranscript = {
    dataContract: videoTranscriptDataContract,
    buildVideoTranscriptSource,
    compactSrtTime,
    normalizeVideoTranscriptSource,
    getParagraphForSelection,
  };
  window.AISystem6VideoTranscriptLoaded = true;
})();
