// SRT import and subtitle translation pipeline. Copied from
// server-importers.js so /api/import-text preserves both the plain
// transcript extraction and the generated subtitle sidecar outputs.



import { postJsonWithFallback } from "../lib/fetch.ts";
import {
  buildResponsesPayload,
  callResponsesJson,
  extractResponsesText,
  isResponsesEligible,
  responsesEffortForTask,
} from "../responses.ts";
import {
  cleanImportedText,
  decodePlainTextBuffer,
} from "./shared.ts";

/** What a cloud allowance reservation exposes to the translation calls. */
interface CloudReservation {
  settle(): unknown;
  markUpstreamStarted(): unknown;
  addUsage(usage: unknown): unknown;
}

interface SubtitleTranslationOptions {
  cloudActive?: boolean;
  cloudApiKey?: string;
  cloudBaseUrl?: string;
  cloudModel?: string;
  cloudPinnedAddress?: string;
  cloudPinnedFamily?: number;
  signal?: AbortSignal;
  onUsage?: (totalTokens: number) => void;
  /** Returns a CloudReservation (or nothing) for the payload about to be sent. */
  beforeCloudCall?: (payload: unknown) => unknown;
}

/** The fields read from a Chat Completions reply (or its error body). */
interface ChatCompletionReply {
  raw?: string;
  detail?: string;
  error?: { message?: string };
  choices?: Array<{ message?: { content?: string } }>;
  usage?: { total_tokens?: number };
}

const lmStudioUrl = process.env.LM_STUDIO_URL || "http://127.0.0.1:1234/v1/chat/completions";
const visionOcrModel = process.env.AI_SYSTEM6_VISION_MODEL || "ai-system-main";

// json_schema for subtitle translation output: an ordered {index, text} list
// so count and order are guaranteed instead of parsed from Markdown lists.
const SUBTITLE_SCHEMA_FORMAT = {
  type: "json_schema",
  name: "subtitle_translations",
  schema: {
    type: "object",
    required: ["items"],
    properties: {
      items: {
        type: "array",
        items: {
          type: "object",
          required: ["index", "text"],
          properties: {
            index: { type: "integer" },
            text: { type: "string" },
          },
        },
      },
    },
  },
};

/**
 * Parse schema-enforced subtitle JSON into an ordered string array. Returns
 * null when the model ignored the schema, the count is short, or any item is
 * missing its text, so callers fall back to the Markdown parsing path.
 *
 * @param {string} content
 * @param {number} count
 * @returns {string[] | null}
 */
function parseStructuredSubtitleTranslations(content: string, count: number) {
  const trimmed = String(content || "").trim();
  if (!trimmed) return null;
  let parsed = null;
  try {
    parsed = JSON.parse(trimmed);
  } catch {
    try {
      const match = trimmed.match(/\{[\s\S]*\}/);
      if (match) parsed = JSON.parse(match[0]);
    } catch {
      return null;
    }
  }
  const items = Array.isArray(parsed?.items) ? parsed.items : [];
  if (!items.length || items.length < count) return null;
  const ordered = [...items]
    .sort((a, b) => Number(a?.index || 0) - Number(b?.index || 0))
    .map((item) => String(item?.text || "").trim());
  if (ordered.some((text) => !text)) return null;
  return ordered.slice(0, count);
}

/**
 * Dispatch one subtitle translation batch across the three transports:
 * local LM Studio, official-endpoint Responses API with json_schema, and the
 * existing cloud Chat Completions path. The Responses path degrades back to
 * `parseContent` (the Markdown parser) when the model ignores the schema.
 *
 * @param {{
 *   systemPrompt: string,
 *   userPrompt: string,
 *   count: number,
 *   parseContent: (content: string) => string[] | null,
 *   options: { cloudActive?: boolean, cloudApiKey?: string, cloudBaseUrl?: string, cloudModel?: string, cloudPinnedAddress?: string, cloudPinnedFamily?: number, signal?: AbortSignal, onUsage?: (totalTokens: number) => void, beforeCloudCall?: (payload: unknown) => unknown },
 *   model: string,
 *   structured: boolean,
 *   maxOutputTokens?: number,
 *   errorLabel?: string,
 *   beforeCloudCall?: (payload: unknown) => unknown,
 * }} options
 * @returns {Promise<string[] | null>}
 */
async function runSubtitleCloudTranslation({
  systemPrompt,
  userPrompt,
  count,
  parseContent,
  options,
  model,
  structured = false,
  maxOutputTokens = 4096,
  errorLabel = "Subtitle translation failed",
}: {
  systemPrompt: string,
  userPrompt: string,
  count: number,
  parseContent: (content: string) => string[] | null,
  options: SubtitleTranslationOptions,
  model: string,
  structured?: boolean,
  maxOutputTokens?: number,
  errorLabel?: string,
}): Promise<string[] | null> {
  const cloudActive = !!(options.cloudActive && options.cloudApiKey);
  const messages = [
    { role: "system", content: systemPrompt },
    { role: "user", content: userPrompt },
  ];

  if (!cloudActive) {
    const { response } = await postJsonWithFallback(
      lmStudioUrl,
      { model, temperature: 0, messages },
      options.signal
    );
    const raw = await response.text();
    let data: ChatCompletionReply = {};
    try { data = JSON.parse(raw); } catch { data = { raw }; }
    if (!response.ok) {
      throw new Error(data.detail || data.error?.message || raw || `${errorLabel} (${response.status}).`);
    }
    return parseContent(data?.choices?.[0]?.message?.content || "");
  }

  const apiKey = options.cloudApiKey!; // cloudActive above requires a key
  let reservation: CloudReservation | null = null;
  const settleReservation = () => reservation?.settle();
  if (structured) {
    const payload = buildResponsesPayload({
      model,
      instructions: systemPrompt,
      input: userPrompt,
      textFormat: SUBTITLE_SCHEMA_FORMAT,
      reasoningEffort: responsesEffortForTask("subtitle"),
      maxOutputTokens,
    });
    try {
      reservation = (options.beforeCloudCall?.(payload) || null) as CloudReservation | null;
      const data = await callResponsesJson({
        apiKey,
        payload,
        signal: options.signal,
        onRequest: () => reservation?.markUpstreamStarted(),
      });
      reservation?.addUsage(data?.usage);
      if (typeof options.onUsage === "function") {
        options.onUsage(Number(data?.usage?.total_tokens || 0));
      }
      const content = extractResponsesText(data);
      const structuredTexts = parseStructuredSubtitleTranslations(content, count);
      if (structuredTexts) return structuredTexts;
      return parseContent(content);
    } finally {
      settleReservation();
    }
  }

  const baseUrl = (options.cloudBaseUrl || "").replace(/\/$/, "");
  const targetUrl = `${baseUrl}/v1/chat/completions`;
  try {
    const payload = { model, temperature: 0, messages };
    reservation = (options.beforeCloudCall?.(payload) || null) as CloudReservation | null;
    const { response } = await postJsonWithFallback(
      targetUrl,
      payload,
      options.signal,
      { Authorization: `Bearer ${apiKey}`, "Content-Type": "application/json" },
      {
        pinnedAddress: options.cloudPinnedAddress,
        pinnedFamily: options.cloudPinnedFamily,
        onRequest: () => reservation?.markUpstreamStarted(),
      }
    );
    const raw = await response.text();
    let data: ChatCompletionReply = {};
    try { data = JSON.parse(raw); } catch { data = { raw }; }
    if (!response.ok) {
      throw new Error(data.detail || data.error?.message || raw || `${errorLabel} (${response.status}).`);
    }
    reservation?.addUsage(data?.usage);
    if (typeof options.onUsage === "function") {
      options.onUsage(Number(data?.usage?.total_tokens || 0));
    }
    return parseContent(data?.choices?.[0]?.message?.content || "");
  } finally {
    settleReservation();
  }
}

/**
 * @param {Buffer} buffer
 * @returns {string}
 */
function extractSrtText(buffer: Buffer) {
  const text = decodePlainTextBuffer(buffer);
  return cleanImportedText(
    text
      .split(/\r?\n/)
      .filter((line) => {
        const trimmed = line.trim();
        if (!trimmed) return true;
        if (/^\d+$/.test(trimmed)) return false;
        if (/^\d{2}:\d{2}:\d{2},\d{3}\s+-->\s+\d{2}:\d{2}:\d{2},\d{3}/.test(trimmed)) return false;
        return true;
      })
      .join("\n")
  );
}

/**
 * @param {string} rawText
 * @returns {Array<{
 *   blockIndex: number,
 *   number: string,
 *   timeline: string,
 *   start: string,
 *   end: string,
 *   textLines: string[],
 * }>}
 */
function parseSrtBlocks(rawText: string) {
  const normalized = String(rawText || "").replace(/\r\n/g, "\n").replace(/\r/g, "\n").replace(/^\uFEFF/, "");
  const chunks = normalized.split(/\n{2,}/).map((chunk) => chunk.trim()).filter(Boolean);
  const blocks: Array<{
    blockIndex: number,
    number: string,
    timeline: string,
    start: string,
    end: string,
    textLines: string[],
  }> = [];
  chunks.forEach((chunk, chunkIndex) => {
    const lines = chunk.split("\n").map((line) => line.replace(/\s+$/g, ""));
    if (lines.length < 2) return;
    const number = lines[0]!.trim(); // lines.length >= 2 here
    const timeline = lines[1]!.trim();
    if (!/^\d+$/.test(number)) return;
    if (!/^\d{2}:\d{2}:\d{2},\d{3}\s+-->\s+\d{2}:\d{2}:\d{2},\d{3}/.test(timeline)) return;
    const timelineMatch = timeline.match(/^(\d{2}:\d{2}:\d{2},\d{3})\s+-->\s+(\d{2}:\d{2}:\d{2},\d{3})/);
    const textLines = lines.slice(2);
    blocks.push({
      blockIndex: chunkIndex,
      number,
      timeline,
      start: timelineMatch?.[1] || "",
      end: timelineMatch?.[2] || "",
      textLines,
    });
  });
  return blocks;
}

/**
 * @param {ReturnType<typeof parseSrtBlocks>} blocks
 * @returns {Array<{ id: string, timeStart: string, timeEnd: string, text: string, blockIds: string[] }>}
 */
function buildTranscriptParagraphsFromSrtBlocks(blocks: ReturnType<typeof parseSrtBlocks>) {
  const paragraphs: Array<{ id: string, timeStart: string, timeEnd: string, text: string, blockIds: string[] }> = [];
  let current: { start: string, end: string, texts: string[], blockIds: string[] } | null = null;
  const sentenceBreak = /[.!?。！？…]$/u;

  const flush = () => {
    if (!current || !current.texts.length) return;
    paragraphs.push({
      id: `para-${paragraphs.length + 1}`,
      timeStart: current.start,
      timeEnd: current.end,
      text: current.texts.join(" ").replace(/\s+/g, " ").trim(),
      blockIds: current.blockIds,
    });
    current = null;
  };

  blocks.forEach((block, index) => {
    const blockText = block.textLines.join(" ").replace(/\s+/g, " ").trim();
    if (!blockText) return;
    if (!current) {
      current = {
        start: block.start,
        end: block.end,
        texts: [],
        blockIds: [],
      };
    }
    current.texts.push(blockText);
    current.end = block.end || current.end;
    current.blockIds.push(String(block.number || index + 1));
    if (sentenceBreak.test(blockText) || current.texts.length >= 4) flush();
  });
  flush();

  return paragraphs;
}

/**
 * @param {ReturnType<typeof parseSrtBlocks>} blocks
 * @param {string[]} translatedTexts
 * @returns {string}
 */
function buildSrtFromBlocks(blocks: ReturnType<typeof parseSrtBlocks>, translatedTexts: string[]) {
  return blocks
    .map((block, index) => {
      const translated = String(translatedTexts[index] ?? "").replace(/\r\n/g, "\n").replace(/\r/g, "\n").trim();
      const lines = translated ? translated.split("\n") : [""];
      return [block.number, block.timeline, ...lines].join("\n");
    })
    .join("\n\n")
    .trim();
}

/**
 * @param {string} value
 * @returns {string}
 */
function sanitizeModelJsonText(value: string) {
  const source = String(value || "").trim();
  if (!source) return source;
  if (!source.startsWith("```")) return source;
  const lines = source.split("\n");
  if (lines[0]!.startsWith("```")) lines.shift(); // split never returns []
  if (lines.length && lines[lines.length - 1]!.startsWith("```")) lines.pop();
  return lines.join("\n").trim();
}

/**
 * @param {string} content
 * @param {number} expectedCount
 * @returns {string[] | null}
 */
function parseSubtitleModelTranslations(content: string, expectedCount: number) {
  const clean = sanitizeModelJsonText(content);
  const candidates = [clean];
  const firstBracket = clean.indexOf("[");
  const lastBracket = clean.lastIndexOf("]");
  if (firstBracket >= 0 && lastBracket > firstBracket) {
    candidates.push(clean.slice(firstBracket, lastBracket + 1));
  }

  for (const candidate of candidates) {
    try {
      const parsed = JSON.parse(candidate);
      if (Array.isArray(parsed)) return parsed.map((item) => String(item ?? "").trim());
    } catch {
      // Try the next extraction strategy.
    }
  }

  const tableRows = clean
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter((line) => /^\|.+\|$/.test(line))
    .filter((line) => !/^\|\s*:?-{2,}:?\s*\|/.test(line))
    .filter((line) => !/\|\s*(index|序号|编号)\s*\|/i.test(line))
    .map((line) => line.replace(/^\|/, "").replace(/\|$/, "").split("|").map((cell) => cell.trim()))
    .map((cells) => (cells.length >= 2 ? cells.slice(1).join(" | ") : ""))
    .filter(Boolean);
  if (tableRows.length === expectedCount) return tableRows.map((item) => item.replace(/<br\s*\/?>/gi, "\n"));

  const numbered = [];
  const pattern = /(?:^|\n)\s*(?:[-*]\s*)?(\d{1,4})[.)、]\s*([\s\S]*?)(?=\n\s*(?:[-*]\s*)?\d{1,4}[.)、]\s+|$)/g;
  let match;
  while ((match = pattern.exec(clean))) {
    const value = String(match[2] || "")
      .replace(/\n{2,}/g, "\n")
      .replace(/<br\s*\/?>/gi, "\n")
      .trim();
    if (value) numbered[Number(match[1]) - 1] = value;
  }
  const compactNumbered = numbered.filter((item) => item !== undefined);
  if (compactNumbered.length === expectedCount) return numbered.map((item) => String(item || "").trim());

  const looseLines = clean
    .split(/\r?\n/)
    .map((line) => line
      .replace(/^\s*(?:[-*]|\d+[.)、]|#{1,6})\s*/, "")
      .replace(/^["“”]+|["“”]+$/g, "")
      .trim())
    .filter((line) => line && !/^(输出|翻译|以下|here|translation|translated|markdown|subtitle)/i.test(line));
  if (looseLines.length >= expectedCount) return looseLines.slice(0, expectedCount);
  if (expectedCount === 1 && looseLines.length === 1) return looseLines;

  return null;
}

/**
 * @param {string} content
 * @param {number} expectedCount
 * @returns {string[] | null}
 */
function parseParagraphTranslationMarkdown(content: string, expectedCount: number) {
  const clean = sanitizeModelJsonText(content);
  const byHeading = [];
  const headingPattern = /(?:^|\n)#{2,4}\s*P(\d{1,4})\s*\n([\s\S]*?)(?=\n#{2,4}\s*P\d{1,4}\s*\n|$)/gi;
  let headingMatch;
  while ((headingMatch = headingPattern.exec(clean))) {
    byHeading[Number(headingMatch[1]) - 1] = String(headingMatch[2] || "").trim();
  }
  if (byHeading.filter(Boolean).length === expectedCount) return byHeading.map((item) => item.trim());

  const numbered = [];
  const numberedPattern = /(?:^|\n)\s*(?:[-*]\s*)?P?(\d{1,4})[.)、]\s*([\s\S]*?)(?=\n\s*(?:[-*]\s*)?P?\d{1,4}[.)、]\s+|$)/gi;
  let numberedMatch;
  while ((numberedMatch = numberedPattern.exec(clean))) {
    numbered[Number(numberedMatch[1]) - 1] = String(numberedMatch[2] || "").trim();
  }
  if (numbered.filter(Boolean).length === expectedCount) return numbered.map((item) => item.trim());
  return null;
}

/**
 * @param {string} text
 * @param {number} count
 * @param {"en" | "tw"} mode
 * @returns {string[]}
 */
function splitTranslatedParagraphForBlocks(text: string, count: number, mode: "en" | "tw") {
  const clean = String(text || "").replace(/\s+/g, " ").trim();
  if (count <= 1) return [clean];
  if (!clean) return Array(count).fill("");
  const sentencePattern = mode === "en"
    ? /[^.!?;:]+[.!?;:]?/g
    : /[^。！？；：]+[。！？；：]?/gu;
  const pieces = (clean.match(sentencePattern) || [])
    .map((item) => item.trim())
    .filter(Boolean);
  const out = Array(count).fill("");
  if (pieces.length >= count) {
    pieces.forEach((piece, index) => {
      const bucket = Math.min(count - 1, Math.floor(index * count / pieces.length));
      out[bucket] = out[bucket] ? `${out[bucket]} ${piece}` : piece;
    });
    return out.map((item) => item.trim());
  }

  const words = mode === "en" ? clean.split(/\s+/).filter(Boolean) : Array.from(clean);
  const per = Math.max(1, Math.ceil(words.length / count));
  for (let index = 0; index < count; index += 1) {
    const chunk = words.slice(index * per, (index + 1) * per);
    out[index] = mode === "en" ? chunk.join(" ") : chunk.join("");
  }
  return out.map((item) => item.trim());
}

/**
 * @param {string} text
 * @returns {boolean}
 */
function englishSubtitleStillLooksChinese(text: string) {
  const value = String(text || "");
  const cjk = (value.match(/[\u3400-\u9fff]/gu) || []).length;
  const letters = (value.match(/[A-Za-z]/g) || []).length;
  if (!value.trim()) return true;
  if (/[\u3400-\u9fff]{4,}/u.test(value)) return true;
  return cjk > 0 && (letters === 0 || cjk / Math.max(1, cjk + letters) > 0.08);
}

/**
 * @param {ReturnType<typeof parseSrtBlocks>} blocks
 * @returns {Array<{ id: string, blockIndexes: number[], text: string }>}
 */
function buildSubtitleTranslationParagraphs(blocks: ReturnType<typeof parseSrtBlocks>) {
  const paragraphs = buildTranscriptParagraphsFromSrtBlocks(blocks);
  const blockByNumber = new Map(blocks.map((block, index) => [String(block.number || index + 1), index]));
  return paragraphs.map((paragraph, index) => ({
    id: `P${index + 1}`,
    blockIndexes: paragraph.blockIds
      .map((id) => blockByNumber.get(String(id)))
      .filter((value): value is number => Number.isInteger(value)),
    text: paragraph.text,
  })).filter((paragraph) => paragraph.blockIndexes.length && paragraph.text);
}

/**
 * @param {Array<{ id: string, text: string }>} paragraphs
 * @param {"en" | "tw"} mode
 * @param {{ cloudActive?: boolean, cloudApiKey?: string, cloudBaseUrl?: string, cloudModel?: string, signal?: AbortSignal }} options
 * @returns {Promise<string[] | null>}
 */
function requestParagraphBatchTranslation(paragraphs: Array<{ id: string, text: string }>, mode: "en" | "tw", options: SubtitleTranslationOptions) {
  const cloudActive = !!(options.cloudActive && options.cloudApiKey);
  const model = cloudActive ? (options.cloudModel || "deepseek-flash") : visionOcrModel;
  const structured = cloudActive && isResponsesEligible({ baseUrl: options.cloudBaseUrl, model });
  const systemPrompt = mode === "en"
    ? "你是 AI System 6 的字幕翻译助手。请把中文视频字幕段落翻译成自然、简洁的英文。"
    : "你是 AI System 6 的字幕本地化助手。请把简体中文视频字幕段落本地化为台湾使用的自然繁体中文。";
  const userPrompt = structured
    ? [
        mode === "en" ? "请翻译这些字幕段落。" : "请本地化这些字幕段落。",
        "输出 JSON，不要 Markdown、不要代码围栏。",
        "输出必须符合给定 JSON Schema：{\"items\":[{\"index\":1,\"text\":\"...\"}]}。",
        "items 数量必须与输入段落完全一致，index 从 1 开始递增。",
        "规则：只输出译文；不要增删段落；保留专有名词；英文要适合字幕阅读，台湾繁中要自然。",
        "",
        paragraphs.map((paragraph) => `### ${paragraph.id}\n${paragraph.text}`).join("\n\n"),
      ].join("\n")
    : [
        mode === "en" ? "请翻译这些字幕段落。" : "请本地化这些字幕段落。",
        "返回 Markdown，不要代码围栏。",
        "每个输入段落必须对应一个输出段落，编号必须保持一致。",
        "格式固定：",
        "### P1",
        "译文",
        "### P2",
        "译文",
        "",
        "规则：只返回译文段落，不要解释；不要增删段落；保留专有名词；英文要适合字幕阅读，台湾繁中要自然。",
        "",
        paragraphs.map((paragraph) => `### ${paragraph.id}\n${paragraph.text}`).join("\n\n"),
      ].join("\n");
  return runSubtitleCloudTranslation({
    systemPrompt,
    userPrompt,
    count: paragraphs.length,
    parseContent: (content: string) => parseParagraphTranslationMarkdown(content, paragraphs.length),
    options,
    model,
    structured,
    errorLabel: "Subtitle paragraph translation failed",
  });
}

/**
 * @param {{ id: string, text: string }} paragraph
 * @param {"en" | "tw"} mode
 * @param {{ cloudActive?: boolean, cloudApiKey?: string, cloudBaseUrl?: string, cloudModel?: string, signal?: AbortSignal }} options
 * @returns {Promise<string | null>}
 */
async function retryOneParagraphTranslation(paragraph: { id: string, text: string }, mode: "en" | "tw", options: SubtitleTranslationOptions) {
  const translated = await requestParagraphBatchTranslation([{
    id: "P1",
    text: paragraph.text,
  }], mode, options).catch(() => null);
  return translated?.[0] || null;
}

/**
 * @param {string} sourceText
 * @param {string} translatedText
 * @returns {boolean}
 */
function englishSubtitleTooLong(sourceText: string, translatedText: string) {
  const source = String(sourceText || "").replace(/\s+/g, " ").trim();
  const translated = String(translatedText || "").replace(/\s+/g, " ").trim();
  if (!translated) return false;
  const sourceLen = source.length;
  const translatedLen = translated.length;
  const softLimit = Math.max(42, Math.round(sourceLen * 1.9) + 12);
  return translatedLen > softLimit;
}

/**
 * @param {string[]} texts
 * @param {"en" | "tw"} mode
 * @param {{ cloudActive?: boolean, cloudApiKey?: string, cloudBaseUrl?: string, cloudModel?: string, signal?: AbortSignal }} options
 * @param {string} [attemptLabel]
 * @returns {Promise<string[]>}
 */
async function requestSubtitleBatchTranslation(texts: string[], mode: "en" | "tw", options: SubtitleTranslationOptions, attemptLabel: string = "") {
  const cloudActive = !!(options.cloudActive && options.cloudApiKey);
  const model = cloudActive ? (options.cloudModel || "deepseek-flash") : visionOcrModel;
  const structured = cloudActive && isResponsesEligible({ baseUrl: options.cloudBaseUrl, model });
  const systemPrompt = mode === "en"
    ? "你是 AI System 6 的字幕翻译助手。请把简体中文字幕行翻译成适合屏幕阅读的自然英文字幕。"
    : "你是 AI System 6 的字幕本地化助手。请把简体中文字幕行转换成台湾使用的自然繁体中文字幕。";
  const baseRules = mode === "en"
    ? [
        "规则：",
        "- 只翻译字幕正文，不添加解释。",
        "- 保留每个 item 内必要换行。",
        "- 英文要简洁、自然，适合字幕阅读速度。",
        "- 不要过度扩写，专有名词保持一致。",
      ]
    : [
        "规则：",
        "- 只处理字幕正文，不添加解释。",
        "- 保持原意忠实。",
        "- 使用台湾繁体中文和台湾常用词，不要只是简转繁。",
        "- 优先使用台湾用语，例如：视频->影片，软件->軟體，芯片->晶片，默认->預設，信息->資訊。",
        "- 字幕要短、自然，适合屏幕阅读。专有名词保持一致。",
      ];
  const userPrompt = structured
    ? [
        mode === "en"
          ? `请把 JSON 数组里的每条字幕翻译成英文。${attemptLabel}`.trim()
          : `请把 JSON 数组里的每条字幕本地化为台湾繁体中文。${attemptLabel}`.trim(),
        "输出 JSON，不要 Markdown、不要代码围栏。",
        "输出必须符合给定 JSON Schema：{\"items\":[{\"index\":1,\"text\":\"...\"}]}。",
        "items 数量必须与输入完全一致，index 从 1 开始递增。",
        "如果一条字幕需要换行，用 <br> 表示。",
        ...baseRules,
        "",
        JSON.stringify(texts),
      ].join("\n")
    : [
        mode === "en"
          ? `请把 JSON 数组里的每条字幕翻译成英文。${attemptLabel}`.trim()
          : `请把 JSON 数组里的每条字幕本地化为台湾繁体中文。${attemptLabel}`.trim(),
        "输出格式：",
        "- 返回 Markdown 编号列表，不要代码围栏。",
        "- 每条输入对应一条输出，数量必须完全一致。",
        "- 格式固定为：" + (mode === "en" ? "1. translated subtitle" : "1. 本地化字幕"),
        "- 如果一条字幕需要换行，用 <br> 表示。",
        ...baseRules,
        "",
        JSON.stringify(texts),
      ].join("\n");
  const parsed = await runSubtitleCloudTranslation({
    systemPrompt,
    userPrompt,
    count: texts.length,
    parseContent: (content: string) => parseSubtitleModelTranslations(content, texts.length),
    options,
    model,
    structured,
  });
  if (parsed) return parsed;

  // Last-resort fallback: keep the import/export flow alive even when
  // a local model ignores the requested Markdown list shape.
  return texts.map((text) => String(text || "").trim());
}

/**
 * @param {ReturnType<typeof parseSrtBlocks>} blocks
 * @param {"en" | "tw"} mode
 * @param {{ cloudActive?: boolean, cloudApiKey?: string, cloudBaseUrl?: string, cloudModel?: string, signal?: AbortSignal }} options
 * @returns {Promise<string[]>}
 */
async function translateSubtitleBlocks(blocks: ReturnType<typeof parseSrtBlocks>, mode: "en" | "tw", options: SubtitleTranslationOptions) {
  const paragraphOutputs = await translateSubtitleBlocksByParagraphs(blocks, mode, options).catch(() => null);
  if (paragraphOutputs) return paragraphOutputs;

  const batchSize = 20;
  const outputs = Array(blocks.length).fill("");
  for (let start = 0; start < blocks.length; start += batchSize) {
    const end = Math.min(start + batchSize, blocks.length);
    const batchBlocks = blocks.slice(start, end);
    const sourceTexts = batchBlocks.map((block) => block.textLines.join("\n").trim());
    let translated: string[] | null = null;
    let lastError: unknown = null;
    for (let attempt = 0; attempt < 3; attempt += 1) {
      try {
        translated = await requestSubtitleBatchTranslation(sourceTexts, mode, options);
        if (translated.length !== sourceTexts.length) {
          throw new Error(`Model returned ${translated.length} items for a ${sourceTexts.length}-item batch.`);
        }
        break;
      } catch (error) {
        lastError = error;
      }
    }
    if (!translated) {
      throw new Error(`Subtitle translation failed in batch ${Math.floor(start / batchSize) + 1}: ${(lastError as { message?: unknown } | null)?.message || "unknown error"}`);
    }
    if (mode === "en") {
      // Indexes below all come from sourceTexts/translated, which have equal length.
      const tooLong: number[] = [];
      translated.forEach((text, idx) => {
        if (englishSubtitleTooLong(sourceTexts[idx]!, text)) tooLong.push(idx);
      });
      if (tooLong.length) {
        for (let retry = 0; retry < 2 && tooLong.length; retry += 1) {
          const retrySourceTexts = tooLong.map((idx) => sourceTexts[idx]!);
          const retryTranslated = await requestSubtitleBatchTranslation(
            retrySourceTexts,
            mode,
            options,
            "Some prior outputs were too long; make each one much shorter while preserving meaning."
          );
          if (retryTranslated.length !== retrySourceTexts.length) continue;
          tooLong.forEach((sourceIdx, i) => {
            translated![sourceIdx] = retryTranslated[i]!; // checked non-null after the retry loop
          });
          for (let i = tooLong.length - 1; i >= 0; i -= 1) {
            const sourceIdx = tooLong[i]!;
            if (!englishSubtitleTooLong(sourceTexts[sourceIdx]!, translated[sourceIdx]!)) tooLong.splice(i, 1);
          }
        }
      }
    }
    translated.forEach((text, idx) => {
      outputs[start + idx] = text;
    });
  }
  return outputs;
}

/**
 * @param {ReturnType<typeof parseSrtBlocks>} blocks
 * @param {"en" | "tw"} mode
 * @param {{ cloudActive?: boolean, cloudApiKey?: string, cloudBaseUrl?: string, cloudModel?: string, signal?: AbortSignal }} options
 * @returns {Promise<string[] | null>}
 */
async function translateSubtitleBlocksByParagraphs(blocks: ReturnType<typeof parseSrtBlocks>, mode: "en" | "tw", options: SubtitleTranslationOptions) {
  const paragraphs = buildSubtitleTranslationParagraphs(blocks);
  if (!paragraphs.length) return null;
  const outputs = Array(blocks.length).fill("");
  const batchSize = 8;
  for (let start = 0; start < paragraphs.length; start += batchSize) {
    const batch = paragraphs.slice(start, start + batchSize);
    const translatedParagraphs = await requestParagraphBatchTranslation(batch, mode, options);
    if (!translatedParagraphs || translatedParagraphs.length !== batch.length) return null;
    for (let index = 0; index < batch.length; index += 1) {
      const paragraph = batch[index]!; // index < batch.length
      let translated = translatedParagraphs[index] || "";
      if (mode === "en" && englishSubtitleStillLooksChinese(translated)) {
        translated = await retryOneParagraphTranslation(paragraph, mode, options) || translated;
      }
      if (mode === "en" && englishSubtitleStillLooksChinese(translated)) return null;
      const pieces = splitTranslatedParagraphForBlocks(translated, paragraph.blockIndexes.length, mode);
      paragraph.blockIndexes.forEach((blockIndex, pieceIndex) => {
        outputs[blockIndex] = pieces[pieceIndex] || "";
      });
    }
  }
  blocks.forEach((block, index) => {
    if (!outputs[index]) outputs[index] = block.textLines.join("\n").trim();
  });
  return outputs;
}

/**
 * @param {Buffer} buffer
 * @param {{ cloudActive?: boolean, cloudApiKey?: string, cloudBaseUrl?: string, cloudModel?: string, signal?: AbortSignal }} options
 * @returns {Promise<{ enSrt: string, twSrt: string, blockCount: number }>}
 */
async function translateSrtToEnglishAndTaiwanSrt(buffer: Buffer, options: SubtitleTranslationOptions) {
  const rawText = decodePlainTextBuffer(buffer);
  const blocks = parseSrtBlocks(rawText);
  if (!blocks.length) {
    throw new Error("SRT parse failed: no valid subtitle blocks were found.");
  }
  const enTexts = await translateSubtitleBlocks(blocks, "en", options);
  const twTexts = await translateSubtitleBlocks(blocks, "tw", options);
  if (enTexts.length !== blocks.length || twTexts.length !== blocks.length) {
    throw new Error("Subtitle translation failed: output block count mismatch.");
  }
  return {
    enSrt: buildSrtFromBlocks(blocks, enTexts),
    twSrt: buildSrtFromBlocks(blocks, twTexts),
    blockCount: blocks.length,
  };
}

export {
  SUBTITLE_SCHEMA_FORMAT,
  extractSrtText,
  parseStructuredSubtitleTranslations,
  parseSrtBlocks,
  buildTranscriptParagraphsFromSrtBlocks,
  buildSrtFromBlocks,
  sanitizeModelJsonText,
  englishSubtitleTooLong,
  requestSubtitleBatchTranslation,
  translateSubtitleBlocks,
  translateSrtToEnglishAndTaiwanSrt,
};
