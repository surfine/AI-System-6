

import zlib from "node:zlib";
import { TextDecoder } from "node:util";
import {
  cleanImportedText,
  decodeTextBuffer,
  stripXml,
} from "./shared.ts";
import { readZipEntries } from "./zip.ts";

const iworkMaxInflatedXmlBytes = Math.max(
  1024 * 1024,
  Number(process.env.AI_SYSTEM6_IWORK_MAX_XML_BYTES || 8 * 1024 * 1024)
);
// ClioWorks v4.3 (I43-01 / Q01): Snappy output is capped BEFORE any
// allocation. A tiny IWA chunk can declare an arbitrarily large expanded
// length; without this cap the header alone decides how much memory the
// import grabs. The cap is per block AND per import job (every chunk of every
// .iwa entry shares one budget), so a file made of many "modest" chunks cannot
// slip past it either.
const iworkMaxSnappyOutputBytes = Math.max(
  1024 * 1024,
  Number(process.env.AI_SYSTEM6_IWORK_MAX_SNAPPY_BYTES || 128 * 1024 * 1024)
);

// Binary readers below index buffers only inside bounds they have already
// checked, so indexed reads use `!` where the loop or a length test above
// guarantees the byte exists.

interface IwaBudget {
  remaining: number;
}

interface IwaReport {
  files: number;
  skippedFiles: number;
  archives: number;
  skippedArchives: number;
  messages: number;
  multiMessageArchives: number;
  repeatedIdentifiers: number;
}

interface IwaDecodeOptions {
  budget?: IwaBudget | null;
  report?: IwaReport | null;
}

interface IwaMessage {
  id: string;
  type: number;
  ordinal: number;
  payload: Buffer;
  file: string;
}

type ProtoField =
  | { field: number, wireType: 0, value: bigint }
  | { field: number, wireType: 1 | 2 | 5, value: Buffer };

interface NumbersTileRef {
  tileId: number;
  tile: string;
}

interface NumbersDataStore {
  tiles: NumbersTileRef[];
  stringTable: string;
  richTextTable: string;
  formatTable: string;
  multipleChoiceListFormatTable: string;
}

interface NumbersListEntry {
  key: number | null;
  string: string;
  reference: string;
  richTextPayload: string;
}

interface NumbersTileRow {
  rowIndex: number;
  cellCount: number;
  storagePreBnc: Buffer | null;
  offsetsPreBnc: Buffer | null;
  storage: Buffer | null;
  offsets: Buffer | null;
  wideOffsets: boolean;
}

function iwaError(code: string, message: string) {
  const error: Error & { code?: string } = new Error(message);
  error.code = code;
  return error;
}

/** Budget errors abort the whole import: they mean the input asked for more
 * memory than the job allows, and silently skipping only that chunk would turn
 * a refused bomb into a half-read file (the exact "silent loss" class v4 was
 * told to close). Parse errors on individual chunks stay non-fatal and are
 * counted in the archive report instead. */
function isFatalIwaError(error: unknown) {
  const candidate = error as { code?: unknown } | null | undefined;
  return candidate && typeof candidate.code === "string" && candidate.code.startsWith("IWORK_");
}

function createIwaDecodeBudget(totalBytes: number = iworkMaxSnappyOutputBytes): IwaBudget {
  return { remaining: totalBytes };
}
import { extractPdfText, renderPdfOcrImages } from "./pdf.ts";
import { extractImageText } from "./image-ocr.ts";
import type { PdfImportOptions, PdfRenderOptions } from "./pdf.ts";

const pagesStorageArchiveTypes = new Set([
  2001, 2005, 2101, 2102, 2104, 2105, 2107, 2108, 2113, 2114, 2115, 2116, 2117,
  2118, 2119, 2120, 2121, 2122, 2206, 2207, 2231, 2232, 2400, 2401, 2402,
  2403, 2404, 2405, 2406, 2411,
]);
const numbersTableModelTypes = new Set([
  3061, 6001, 6030, 6100, 6205, 6207, 6208, 6209, 6210, 6211, 6212, 6213,
  6214, 6215, 6216, 6221, 6222, 6223, 6224, 6225, 6226, 6228, 6229, 6231,
  6232, 6233, 6234, 6237, 6238, 6240, 6241, 6242, 6244, 6245, 6246, 6248,
  6249, 6250, 6251, 6252, 6254, 6255, 6256, 6267, 6305, 6318, 6366,
]);
const pagesUtf8Decoder = new TextDecoder("utf-8");

function readProtoVarint(buffer: Buffer, offset: number = 0) {
  let value = 0n;
  let shift = 0n;
  let index = offset;

  while (index < buffer.length) {
    const byte = buffer[index]!;
    index += 1;
    value |= BigInt(byte & 0x7f) << shift;
    if ((byte & 0x80) === 0) {
      return { value, offset: index };
    }
    shift += 7n;
    if (shift > 70n) throw new Error("Protobuf varint is too long.");
  }

  throw new Error("Truncated protobuf varint.");
}

function readProtoVarintNumber(buffer: Buffer, offset: number = 0) {
  const result = readProtoVarint(buffer, offset);
  if (result.value > BigInt(Number.MAX_SAFE_INTEGER)) {
    throw new Error("Protobuf varint is too large.");
  }
  return { value: Number(result.value), offset: result.offset };
}

function skipProtoValue(buffer: Buffer, offset: number, wireType: number) {
  if (wireType === 0) return readProtoVarint(buffer, offset).offset;
  if (wireType === 1) return offset + 8;
  if (wireType === 2) {
    const length = readProtoVarintNumber(buffer, offset);
    return length.offset + length.value;
  }
  if (wireType === 5) return offset + 4;
  throw new Error(`Unsupported protobuf wire type ${wireType}.`);
}

function readProtoFields(buffer: Buffer) {
  const fields: ProtoField[] = [];
  let offset = 0;

  while (offset < buffer.length) {
    const key = readProtoVarintNumber(buffer, offset);
    offset = key.offset;
    const field = key.value >> 3;
    const wireType = key.value & 0x07;

    if (wireType === 0) {
      const value = readProtoVarint(buffer, offset);
      offset = value.offset;
      fields.push({ field, wireType, value: value.value });
      continue;
    }

    if (wireType === 1) {
      if (offset + 8 > buffer.length) throw new Error("Truncated protobuf fixed64.");
      fields.push({ field, wireType, value: buffer.subarray(offset, offset + 8) });
      offset += 8;
      continue;
    }

    if (wireType === 2) {
      const length = readProtoVarintNumber(buffer, offset);
      offset = length.offset;
      const end = offset + length.value;
      if (end > buffer.length) throw new Error("Truncated protobuf bytes.");
      fields.push({ field, wireType, value: buffer.subarray(offset, end) });
      offset = end;
      continue;
    }

    if (wireType === 5) {
      if (offset + 4 > buffer.length) throw new Error("Truncated protobuf fixed32.");
      fields.push({ field, wireType, value: buffer.subarray(offset, offset + 4) });
      offset += 4;
      continue;
    }

    throw new Error(`Unsupported protobuf wire type ${wireType}.`);
  }

  return fields;
}

function uncompressSnappyBlock(input: Buffer, { maxOutputBytes = iworkMaxSnappyOutputBytes, budget = null }: { maxOutputBytes?: number, budget?: IwaBudget | null } = {}) {
  const header = readProtoVarintNumber(input, 0);
  let offset = header.offset;

  // The declared expansion is checked against the single-block cap AND the
  // remaining job budget BEFORE Buffer.allocUnsafe runs: a header that lies
  // about its size must never reach an allocation (I43-01 / Q01).
  if (header.value > maxOutputBytes) {
    throw iwaError("IWORK_SNAPPY_BLOCK_LIMIT",
      `Snappy block declares ${header.value} bytes; the per-block limit is ${maxOutputBytes}.`);
  }
  if (budget) {
    if (!Number.isSafeInteger(budget.remaining) || budget.remaining < header.value) {
      throw iwaError("IWORK_SNAPPY_JOB_LIMIT",
        `Snappy expansion budget exhausted (needed ${header.value}, ${Math.max(budget.remaining, 0)} left).`);
    }
    budget.remaining -= header.value;
  }

  const output = Buffer.allocUnsafe(header.value);
  let outOffset = 0;

  while (offset < input.length) {
    const tag = input[offset]!;
    offset += 1;
    const type = tag & 0x03;

    if (type === 0) {
      let literalLength = tag >> 2;
      if (literalLength < 60) {
        literalLength += 1;
      } else {
        const lengthBytes = literalLength - 59;
        if (offset + lengthBytes > input.length) throw new Error("Invalid Snappy literal length.");
        literalLength = 0;
        for (let index = 0; index < lengthBytes; index += 1) {
          literalLength |= input[offset + index]! << (8 * index);
        }
        offset += lengthBytes;
        literalLength += 1;
      }

      if (offset + literalLength > input.length || outOffset + literalLength > output.length) {
        throw new Error("Invalid Snappy literal length.");
      }
      input.copy(output, outOffset, offset, offset + literalLength);
      offset += literalLength;
      outOffset += literalLength;
      continue;
    }

    let copyLength = 0;
    let copyOffset = 0;

    if (type === 1) {
      if (offset >= input.length) throw new Error("Invalid Snappy copy command.");
      copyLength = ((tag >> 2) & 0x07) + 4;
      copyOffset = ((tag & 0xe0) << 3) | input[offset]!;
      offset += 1;
    } else if (type === 2) {
      if (offset + 2 > input.length) throw new Error("Invalid Snappy copy command.");
      copyLength = (tag >> 2) + 1;
      copyOffset = input[offset]! | (input[offset + 1]! << 8);
      offset += 2;
    } else {
      if (offset + 4 > input.length) throw new Error("Invalid Snappy copy command.");
      copyLength = (tag >> 2) + 1;
      copyOffset = (input[offset]! | (input[offset + 1]! << 8) | (input[offset + 2]! << 16) | (input[offset + 3]! << 24)) >>> 0;
      offset += 4;
    }

    if (!copyOffset || copyOffset > outOffset || outOffset + copyLength > output.length) {
      throw new Error("Invalid Snappy copy command.");
    }
    for (let index = 0; index < copyLength; index += 1) {
      output[outOffset + index] = output[outOffset - copyOffset + index]!;
    }
    outOffset += copyLength;
  }

  if (outOffset !== output.length) {
    throw new Error("Snappy block length mismatch.");
  }
  return output;
}

function decompressIwa(buffer: Buffer, { budget = null }: { budget?: IwaBudget | null } = {}) {
  const chunks: Buffer[] = [];
  let offset = 0;

  while (offset < buffer.length) {
    if (offset + 4 > buffer.length || buffer[offset] !== 0x00) {
      throw new Error("Invalid IWA Snappy chunk header.");
    }
    const length = buffer[offset + 1]! | (buffer[offset + 2]! << 8) | (buffer[offset + 3]! << 16);
    offset += 4;
    if (length === 0 || offset + length > buffer.length) throw new Error("Truncated IWA Snappy chunk.");
    // Each chunk also sees the job budget, so a single .iwa entry cannot
    // outrun the whole import by splitting itself into chunks.
    chunks.push(uncompressSnappyBlock(buffer.subarray(offset, offset + length), { budget }));
    offset += length;
  }

  return Buffer.concat(chunks);
}

function parseIwaMessageInfo(buffer: Buffer) {
  const info = { type: 0, length: 0 };
  let offset = 0;

  while (offset < buffer.length) {
    const key = readProtoVarintNumber(buffer, offset);
    offset = key.offset;
    const field = key.value >> 3;
    const wireType = key.value & 0x07;

    if (wireType === 0) {
      const value = readProtoVarintNumber(buffer, offset);
      offset = value.offset;
      if (field === 1) info.type = value.value;
      if (field === 3) info.length = value.value;
    } else {
      offset = skipProtoValue(buffer, offset, wireType);
    }
  }

  return info;
}

function parseIwaArchiveInfo(buffer: Buffer) {
  const archive: { identifier: string, messageInfos: Array<{ type: number, length: number }> } = { identifier: "", messageInfos: [] };
  let offset = 0;

  while (offset < buffer.length) {
    const key = readProtoVarintNumber(buffer, offset);
    offset = key.offset;
    const field = key.value >> 3;
    const wireType = key.value & 0x07;

    if (wireType === 0) {
      const value = readProtoVarint(buffer, offset);
      offset = value.offset;
      if (field === 1) archive.identifier = value.value.toString();
      continue;
    }

    if (wireType === 2) {
      const length = readProtoVarintNumber(buffer, offset);
      offset = length.offset;
      const payload = buffer.subarray(offset, offset + length.value);
      offset += length.value;
      if (field === 2) archive.messageInfos.push(parseIwaMessageInfo(payload));
      continue;
    }

    offset = skipProtoValue(buffer, offset, wireType);
  }

  return archive;
}

function parsePagesObjectAttributeIndexes(buffer: Buffer) {
  const indexes: number[] = [];
  let offset = 0;

  while (offset < buffer.length) {
    const key = readProtoVarintNumber(buffer, offset);
    offset = key.offset;
    const field = key.value >> 3;
    const wireType = key.value & 0x07;

    if (field !== 1 || wireType !== 2) {
      offset = skipProtoValue(buffer, offset, wireType);
      continue;
    }

    const length = readProtoVarintNumber(buffer, offset);
    offset = length.offset;
    const end = offset + length.value;
    let characterIndex: number | null = null;

    while (offset < end) {
      const entryKey = readProtoVarintNumber(buffer, offset);
      offset = entryKey.offset;
      const entryField = entryKey.value >> 3;
      const entryWireType = entryKey.value & 0x07;

      if (entryField === 1 && entryWireType === 0) {
        const value = readProtoVarintNumber(buffer, offset);
        characterIndex = value.value;
        offset = value.offset;
      } else {
        offset = skipProtoValue(buffer, offset, entryWireType);
      }
    }

    if (Number.isFinite(characterIndex)) indexes.push(characterIndex as number); // finite, so not null
  }

  return indexes;
}

function cleanPagesIwaText(value: unknown) {
  return cleanImportedText(
    String(value || "")
      .replace(/\uFFFC/g, "")
      .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, "")
      .replace(/[ \t]+\n/g, "\n")
  );
}

function extractPagesStorageArchiveText(buffer: Buffer) {
  const textParts: string[] = [];
  let paragraphIndexes: number[] = [];
  let offset = 0;

  while (offset < buffer.length) {
    const key = readProtoVarintNumber(buffer, offset);
    offset = key.offset;
    const field = key.value >> 3;
    const wireType = key.value & 0x07;

    if (wireType !== 2) {
      offset = skipProtoValue(buffer, offset, wireType);
      continue;
    }

    const length = readProtoVarintNumber(buffer, offset);
    offset = length.offset;
    const payload = buffer.subarray(offset, offset + length.value);
    offset += length.value;

    if (field === 3) {
      textParts.push(pagesUtf8Decoder.decode(payload));
    } else if (field === 5) {
      paragraphIndexes = parsePagesObjectAttributeIndexes(payload);
    }
  }

  const text = textParts.join("");
  const runes = Array.from(text);
  const indexes = Array.from(new Set(paragraphIndexes))
    .filter((index) => index >= 0 && index <= runes.length)
    .sort((a, b) => a - b);

  if (indexes.length > 1) {
    const paragraphs: string[] = [];
    for (let index = 0; index < indexes.length; index += 1) {
      const start = indexes[index]!;
      const end = index + 1 < indexes.length ? indexes[index + 1]! : runes.length;
      const paragraph = cleanPagesIwaText(runes.slice(start, end).join(""));
      if (paragraph) paragraphs.push(paragraph);
    }
    return paragraphs.join("\n");
  }

  return cleanPagesIwaText(text);
}

/**
 * The readable paragraph chunks of a Pages document, in storage order. Each
 * chunk is one storage archive's paragraphs (already cleaned); the N9 copy
 * path turns each chunk into a document paragraph, so the chunk list — not the
 * joined text — is the faithful unit here.
 * @param {Map<string, Buffer>} entries
 * @param {{ budget?: { remaining: number }, report?: object }} [options]
 * @returns {string[]}
 */
function extractPagesIwaChunks(entries: Map<string, Buffer>, { budget = createIwaDecodeBudget(), report = null }: IwaDecodeOptions = {}) {
  const store = parseIwaArchive(entries, { budget, report });
  const chunks: string[] = [];
  let sawStorageArchive = false;

  // The previous scan deduplicated extracted text and required >= 12 readable
  // characters, which deleted short notes and every repeated sentence (Q03).
  // Objects are already unique through the archive store, so text is appended
  // as-is; finding pages storage structure is what proves a readable document,
  // and a 2-character note reads back whole.
  for (const message of store.all()) {
    if (!pagesStorageArchiveTypes.has(message.type)) continue;
    sawStorageArchive = true;

    let text = "";
    try {
      text = extractPagesStorageArchiveText(message.payload);
    } catch {
      continue;
    }
    if (text) chunks.push(text);
  }

  return sawStorageArchive ? chunks : [];
}

function extractPagesIwaText(entries: Map<string, Buffer>, { budget = createIwaDecodeBudget(), report = null }: IwaDecodeOptions = {}) {
  const chunks = extractPagesIwaChunks(entries, { budget, report });
  return chunks.length ? cleanPagesIwaText(chunks.join("\n\n")) : "";
}

function extractPagesXmlText(entries: Map<string, Buffer>) {
  const xml = entries.get("index.xml") || entries.get("Index/index.xml");
  if (xml?.length) return cleanImportedText(stripXml(decodeTextBuffer(xml)));

  const gzippedXml = entries.get("index.xml.gz") || entries.get("Index/index.xml.gz");
  if (gzippedXml?.length) {
    return cleanImportedText(stripXml(decodeTextBuffer(zlib.gunzipSync(gzippedXml, {
      maxOutputLength: iworkMaxInflatedXmlBytes,
    }))));
  }

  return "";
}

function previewImages(entries: Map<string, Buffer>) {
  const candidates: Array<[string, string]> = [
    ["preview.jpg", "image/jpeg"],
    ["preview.jpeg", "image/jpeg"],
    ["preview.png", "image/png"],
    ["preview-web.jpg", "image/jpeg"],
    ["preview-web.jpeg", "image/jpeg"],
    ["preview-web.png", "image/png"],
    ["QuickLook/Thumbnail.jpg", "image/jpeg"],
    ["QuickLook/Thumbnail.jpeg", "image/jpeg"],
    ["QuickLook/Thumbnail.png", "image/png"],
  ];
  return candidates
    .map(([name, mimeType]) => ({ name, mimeType, data: entries.get(name) }))
    .filter((item): item is { name: string, mimeType: string, data: Buffer } => Boolean(item.data?.length))
    .sort((a, b) => b.data.length - a.data.length);
}

function iworkPreviewPdf(entries: Map<string, Buffer>) {
  return entries.get("QuickLook/Preview.pdf") || entries.get("QuickLook/Thumbnail.pdf") || entries.get("preview.pdf");
}

/** Which iWork application a file claims to be, by extension or MIME type.
 * @param {string} name
 * @param {string} [mimeType]
 * @returns {"pages" | "numbers" | "keynote" | ""}
 */
function iworkKindForName(name: string, mimeType: string = "") {
  const lower = String(name || "").toLowerCase();
  if (lower.endsWith(".pages")) return "pages";
  if (lower.endsWith(".numbers")) return "numbers";
  if (lower.endsWith(".key")) return "keynote";
  const type = String(mimeType || "").toLowerCase();
  if (type === "application/vnd.apple.pages") return "pages";
  if (type === "application/vnd.apple.numbers") return "numbers";
  if (type === "application/vnd.apple.keynote") return "keynote";
  return "";
}

/**
 * The iWork bundle's own QuickLook preview PDF — the pages Apple's QuickLook
 * drew of the document. N9 原页阅读 serves exactly these bytes; nothing is
 * rendered here. Null when the bundle shipped no preview PDF.
 * @param {Buffer} buffer an iWork package (a ZIP)
 * @returns {Buffer | null}
 */
function extractIworkPreviewPdf(buffer: Buffer) {
  let entries;
  try {
    entries = readZipEntries(buffer);
  } catch {
    return null;
  }
  const pdf = iworkPreviewPdf(entries);
  return pdf?.length ? pdf : null;
}

/**
 * A .pages/.numbers/.key bundle ships preview.jpg / preview-web.jpg /
 * QuickLook/Thumbnail — renderings of the SAME first page at different sizes,
 * not pages of the document (Q04). OCR gets the single largest one; it is
 * labeled as a preview and the page count stays 0 (unknown), because a preview
 * proves nothing about how many pages the document has.
 */
function imagePreviewOcrPages(entries: Map<string, Buffer>) {
  const images = previewImages(entries);
  const best = images[0];
  if (!best) return [];
  return [{ pageNumber: null, kind: "preview", mimeType: best.mimeType, buffer: best.data }];
}

async function renderIworkOcrImages(buffer: Buffer, kind: string, options: PdfRenderOptions = {}) {
  const entries = readZipEntries(buffer);
  const budget = createIwaDecodeBudget();
  const normalizedKind = String(kind || "").toLowerCase();
  const readableText = normalizedKind === "numbers"
    ? extractNumbersIwaText(entries, { budget })
    : normalizedKind === "keynote"
      ? extractKeynoteIwaText(entries, { budget })
      : extractPagesIwaText(entries, { budget }) || extractPagesXmlText(entries);
  if (readableText) {
    return { text: readableText, pages: [], pageCount: 0, truncated: false };
  }

  const previewPdf = iworkPreviewPdf(entries);
  if (previewPdf) return renderPdfOcrImages(previewPdf, options);

  const pages = imagePreviewOcrPages(entries);
  if (pages.length) return { pages, pageCount: 0, truncated: false, previewOnly: true };

  throw new Error("This iWork file needs a readable PDF or image preview for PaddleOCR.");
}

async function extractPagesText(buffer: Buffer, options: PdfImportOptions = {}): Promise<string> {
  const entries = readZipEntries(buffer);
  const budget = createIwaDecodeBudget();
  const iwaText = extractPagesIwaText(entries, { budget });
  if (iwaText) return iwaText;

  const pagesXmlText = extractPagesXmlText(entries);
  if (pagesXmlText) return pagesXmlText;

  const previewPdf = iworkPreviewPdf(entries);
  if (previewPdf) return extractPdfText(previewPdf, options);

  const images = previewImages(entries);
  if (images.length) {
    const text = await extractImageText(images[0]!.data, images[0]!.mimeType, options); // images.length checked above
    return cleanImportedText(`Pages 预览图 OCR\n${text}`);
  }

  throw new Error("Pages files need a PDF or image preview. Export to DOCX or PDF if this file cannot be read.");
}

/**
 * One pass over every .iwa entry. An archive header may carry several messages
 * for the same identifier (arch variants); the previous map kept only the last
 * one, so objects silently disappeared (Q02). Messages are kept individually
 * as {id, type, ordinal, payload, file}; `get` prefers an expected type and
 * `all` iterates every message in stable file/archive/ordinal order.
 *
 * `report` counts what happened — skipped entries and archives are facts about
 * the file, not noise to swallow. Fatal budget errors propagate; a refused
 * oversized input must not degrade into a "successfully read" half file.
 */
function parseIwaArchive(entries: Map<string, Buffer>, { budget = createIwaDecodeBudget(), report = null }: IwaDecodeOptions = {}) {
  const byId = new Map<string, IwaMessage[]>();
  const ordered: IwaMessage[] = [];
  const counts: IwaReport = report || {
    files: 0, skippedFiles: 0, archives: 0, skippedArchives: 0,
    messages: 0, multiMessageArchives: 0, repeatedIdentifiers: 0,
  };

  const iwaEntries = Array.from(entries.entries())
    .filter(([name, data]) => /^Index\/.+\.iwa$/i.test(name) && data?.length)
    .sort(([nameA], [nameB]) => {
      if (nameA === "Index/Document.iwa") return -1;
      if (nameB === "Index/Document.iwa") return 1;
      return nameA.localeCompare(nameB);
    });

  for (const [name, iwaBuffer] of iwaEntries) {
    counts.files += 1;
    let data;
    try {
      data = decompressIwa(iwaBuffer, { budget });
    } catch (error) {
      if (isFatalIwaError(error)) throw error;
      counts.skippedFiles += 1;
      continue;
    }

    let offset = 0;
    while (offset < data.length) {
      let headerLength;
      try {
        headerLength = readProtoVarintNumber(data, offset);
      } catch (_error) {
        counts.skippedArchives += 1;
        break;
      }
      offset = headerLength.offset;
      const headerEnd = offset + headerLength.value;
      if (headerEnd > data.length) {
        counts.skippedArchives += 1;
        break;
      }

      let archive;
      try {
        archive = parseIwaArchiveInfo(data.subarray(offset, headerEnd));
      } catch (_error) {
        counts.skippedArchives += 1;
        offset = headerEnd;
        continue;
      }
      offset = headerEnd;
      counts.archives += 1;
      if (archive.messageInfos.length > 1) counts.multiMessageArchives += 1;
      if (archive.identifier && byId.has(archive.identifier)) counts.repeatedIdentifiers += 1;

      for (const info of archive.messageInfos) {
        const payloadEnd = offset + info.length;
        if (payloadEnd > data.length) {
          counts.skippedArchives += 1;
          offset = data.length;
          break;
        }
        const payload = data.subarray(offset, payloadEnd);
        offset = payloadEnd;
        const message: IwaMessage = {
          id: archive.identifier,
          type: info.type,
          ordinal: archive.messageInfos.indexOf(info),
          payload,
          file: name,
        };
        ordered.push(message);
        counts.messages += 1;
        if (archive.identifier) {
          const list = byId.get(archive.identifier);
          if (list) list.push(message);
          else byId.set(archive.identifier, [message]);
        }
      }
    }
  }

  return {
    report: counts,
    get(identifier: unknown, expectedTypes: number | number[] | null = null) {
      const list = byId.get(String(identifier || ""));
      if (!list) return null;
      if (expectedTypes) {
        const types = Array.isArray(expectedTypes) ? expectedTypes : [expectedTypes];
        for (const type of types) {
          const hit = list.find((message) => message.type === type);
          if (hit) return hit;
        }
      }
      return list[0];
    },
    all() {
      return ordered;
    },
  };
}

type IwaStore = ReturnType<typeof parseIwaArchive>;

function protoNumber(value: unknown) {
  return Number(typeof value === "bigint" ? value : value || 0);
}

function parseIwaReference(buffer: Buffer) {
  for (const field of readProtoFields(buffer)) {
    if (field.field === 1 && field.wireType === 0) return field.value.toString();
  }
  return "";
}

function parseNumbersTileStorage(buffer: Buffer) {
  const tiles: NumbersTileRef[] = [];
  for (const field of readProtoFields(buffer)) {
    if (field.field !== 1 || field.wireType !== 2) continue;

    let tileId = 0;
    let tile = "";
    for (const item of readProtoFields(field.value)) {
      if (item.field === 1 && item.wireType === 0) tileId = protoNumber(item.value);
      if (item.field === 2 && item.wireType === 2) tile = parseIwaReference(item.value);
    }
    if (tile) tiles.push({ tileId, tile });
  }
  return tiles;
}

function parseNumbersDataStore(buffer: Buffer) {
  const store: NumbersDataStore = {
    tiles: [],
    stringTable: "",
    richTextTable: "",
    formatTable: "",
    multipleChoiceListFormatTable: "",
  };

  for (const field of readProtoFields(buffer)) {
    if (field.field === 3 && field.wireType === 2) store.tiles = parseNumbersTileStorage(field.value);
    if (field.field === 4 && field.wireType === 2) store.stringTable = parseIwaReference(field.value);
    if (field.field === 16 && field.wireType === 2) store.multipleChoiceListFormatTable = parseIwaReference(field.value);
    if (field.field === 17 && field.wireType === 2) store.richTextTable = parseIwaReference(field.value);
    if (field.field === 22 && field.wireType === 2) store.formatTable = parseIwaReference(field.value);
  }

  return store;
}

function parseNumbersTableModel(buffer: Buffer) {
  const table: { name: string, rows: number, columns: number, dataStore: NumbersDataStore | null } = { name: "", rows: 0, columns: 0, dataStore: null };

  for (const field of readProtoFields(buffer)) {
    if (field.field === 4 && field.wireType === 2) table.dataStore = parseNumbersDataStore(field.value);
    if (field.field === 6 && field.wireType === 0) table.rows = protoNumber(field.value);
    if (field.field === 7 && field.wireType === 0) table.columns = protoNumber(field.value);
    if (field.field === 8 && field.wireType === 2) table.name = pagesUtf8Decoder.decode(field.value);
  }

  return table;
}

function parseNumbersListEntry(buffer: Buffer) {
  const entry: NumbersListEntry = { key: null, string: "", reference: "", richTextPayload: "" };

  for (const field of readProtoFields(buffer)) {
    if (field.field === 1 && field.wireType === 0) entry.key = protoNumber(field.value);
    if (field.field === 3 && field.wireType === 2) entry.string = pagesUtf8Decoder.decode(field.value);
    if (field.field === 4 && field.wireType === 2) entry.reference = parseIwaReference(field.value);
    if (field.field === 9 && field.wireType === 2) entry.richTextPayload = parseIwaReference(field.value);
  }

  return entry;
}

function parseNumbersTableDataList(buffer: Buffer) {
  const entries: NumbersListEntry[] = [];
  for (const field of readProtoFields(buffer)) {
    if (field.field === 3 && field.wireType === 2) entries.push(parseNumbersListEntry(field.value));
  }
  return entries;
}

function numbersTableDataMap(records: IwaStore, reference: string | undefined) {
  const record = records.get(String(reference || ""));
  const map = new Map<number, NumbersListEntry>();
  if (!record) return map;

  try {
    for (const entry of parseNumbersTableDataList(record.payload)) {
      if (entry.key !== null) map.set(entry.key, entry);
    }
  } catch {
    return new Map();
  }

  return map;
}

function numbersStorageTextByRecord(records: IwaStore, reference: string) {
  const record = records.get(String(reference || ""));
  if (!record) return "";

  try {
    return cleanPagesIwaText(extractPagesStorageArchiveText(record.payload));
  } catch {
    return "";
  }
}

function numbersRichTextValue(records: IwaStore, entry: NumbersListEntry | undefined) {
  if (!entry?.richTextPayload) return "";
  const record = records.get(String(entry.richTextPayload));
  if (!record) return "";

  try {
    for (const field of readProtoFields(record.payload)) {
      if (field.field === 1 && field.wireType === 2) {
        return numbersStorageTextByRecord(records, parseIwaReference(field.value));
      }
    }
  } catch {
    return "";
  }

  return "";
}

function parseNumbersTileRowInfo(buffer: Buffer) {
  const row: NumbersTileRow = {
    rowIndex: 0,
    cellCount: 0,
    storagePreBnc: null,
    offsetsPreBnc: null,
    storage: null,
    offsets: null,
    wideOffsets: false,
  };

  for (const field of readProtoFields(buffer)) {
    if (field.field === 1 && field.wireType === 0) row.rowIndex = protoNumber(field.value);
    if (field.field === 2 && field.wireType === 0) row.cellCount = protoNumber(field.value);
    if (field.field === 3 && field.wireType === 2) row.storagePreBnc = field.value;
    if (field.field === 4 && field.wireType === 2) row.offsetsPreBnc = field.value;
    if (field.field === 6 && field.wireType === 2) row.storage = field.value;
    if (field.field === 7 && field.wireType === 2) row.offsets = field.value;
    if (field.field === 8 && field.wireType === 0) row.wideOffsets = protoNumber(field.value) !== 0;
  }

  return row;
}

function parseNumbersTile(buffer: Buffer) {
  const tile: { rows: NumbersTileRow[] } = { rows: [] };
  for (const field of readProtoFields(buffer)) {
    if (field.field === 5 && field.wireType === 2) tile.rows.push(parseNumbersTileRowInfo(field.value));
  }
  return tile;
}

function countBits16(value: number) {
  let count = 0;
  let current = value & 0xffff;
  while (current) {
    count += 1;
    current &= current - 1;
  }
  return count;
}

function numbersCellKey(storage: Buffer, offset: number) {
  if (offset + 16 <= storage.length) {
    const directKey = storage.readUInt32LE(offset + 12);
    if (directKey) return directKey;
  }

  if (offset + 8 <= storage.length) {
    const flags = storage.readUInt16LE(offset + 4);
    const keyOffset = offset + 8 + countBits16(flags) * 4;
    if (keyOffset + 4 <= storage.length) return storage.readUInt32LE(keyOffset);
  }

  return 0;
}

function numbersCellOffset(offsets: Buffer, column: number, wideOffsets: boolean) {
  const byteOffset = column * (wideOffsets ? 4 : 2);
  if (wideOffsets) {
    if (byteOffset + 4 > offsets.length) return null;
    const value = offsets.readUInt32LE(byteOffset);
    return value === 0xffffffff ? null : value;
  }

  if (byteOffset + 2 > offsets.length) return null;
  const value = offsets.readUInt16LE(byteOffset);
  return value === 0xffff ? null : value;
}

function cleanNumbersCellValue(value: unknown) {
  return String(value || "")
    .replace(/\uFFFC/g, "")
    .replace(/\u2028/g, "\n")
    .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, "")
    .trim();
}

function formatNumbersCellValue(value: unknown) {
  return cleanNumbersCellValue(value)
    .replace(/\s*\n\s*/g, " / ")
    .replace(/\t/g, " ")
    .replace(/[ \u00a0]{2,}/g, " ")
    .trim();
}

function numbersCellValue(records: IwaStore, stringMap: Map<number, NumbersListEntry>, richTextMap: Map<number, NumbersListEntry>, storage: Buffer, offset: number) {
  const cellType = storage[offset] === 5 && offset + 1 < storage.length ? storage[offset + 1]! : 0;
  const key = numbersCellKey(storage, offset);
  if (cellType === 2) return String(key);
  if (!key) return "";

  const stringEntry = stringMap.get(key);
  if (stringEntry?.string) return stringEntry.string;

  const richValue = numbersRichTextValue(records, richTextMap.get(key));
  if (richValue) return richValue;

  return [0, 3, 9].includes(cellType) ? "" : String(key);
}

function extractNumbersTableRows(records: IwaStore, tableRecord: IwaMessage) {
  const model = parseNumbersTableModel(tableRecord.payload);
  const stringMap = numbersTableDataMap(records, model.dataStore?.stringTable);
  const richTextMap = numbersTableDataMap(records, model.dataStore?.richTextTable);
  const rowEntries: Array<{ rowIndex: number, sequence: number, cells: string[] }> = [];
  let sequence = 0;

  for (const tileInfo of model.dataStore?.tiles || []) {
    const tileRecord = records.get(String(tileInfo.tile));
    if (!tileRecord) continue;

    let tile;
    try {
      tile = parseNumbersTile(tileRecord.payload);
    } catch {
      continue;
    }

    for (const rowInfo of tile.rows) {
      const storage = rowInfo.storage?.length ? rowInfo.storage : rowInfo.storagePreBnc;
      const offsets = rowInfo.offsets?.length ? rowInfo.offsets : rowInfo.offsetsPreBnc;
      if (!storage?.length || !offsets?.length) continue;

      const availableColumns = Math.floor(offsets.length / (rowInfo.wideOffsets ? 4 : 2));
      const columnCount = Math.min(Math.max(model.columns || rowInfo.cellCount || availableColumns, 0), availableColumns, 2048);
      const cells: string[] = [];
      for (let column = 0; column < columnCount; column += 1) {
        const cellOffset = numbersCellOffset(offsets, column, rowInfo.wideOffsets);
        if (cellOffset === null || cellOffset >= storage.length) {
          cells.push("");
          continue;
        }
        cells.push(cleanNumbersCellValue(numbersCellValue(records, stringMap, richTextMap, storage, cellOffset)));
      }

      if (cells.some(Boolean)) {
        rowEntries.push({ rowIndex: rowInfo.rowIndex, sequence, cells });
      }
      sequence += 1;
    }
  }

  rowEntries.sort((a, b) => (a.rowIndex - b.rowIndex) || (a.sequence - b.sequence));
  return {
    name: cleanNumbersCellValue(model.name),
    rows: rowEntries.map((row) => row.cells),
  };
}

/**
 * Every readable table of a Numbers document as structure: the cleaned table
 * name and its rows of cleaned cell strings. The same gates as the text
 * extractor (a table with any readable cell is a table; an unnamed one-cell
 * table is noise) so the text form and the N9 copy form never disagree.
 * @param {Map<string, Buffer>} entries
 * @param {{ budget?: { remaining: number }, report?: object }} [options]
 * @returns {{ name: string, rows: string[][] }[]}
 */
function extractNumbersIwaTables(entries: Map<string, Buffer>, { budget = createIwaDecodeBudget(), report = null }: IwaDecodeOptions = {}) {
  const store = parseIwaArchive(entries, { budget, report });
  const tables: Array<{ name: string, rows: string[][] }> = [];

  // Q03: every table model object is a real table of the document; two tables
  // with identical content are still two tables, so there is no text-level
  // dedup any more. Reading enough structure IS the gate — a found table with
  // any readable cell returns, however short (a one-cell "买牛奶" list is a
  // document, not noise).
  for (const record of store.all()) {
    if (!numbersTableModelTypes.has(record.type)) continue;

    let table;
    try {
      table = extractNumbersTableRows(store, record);
    } catch {
      continue;
    }

    const rows = table.rows.filter((row) => row.some(Boolean));
    if (!rows.length) continue;
    const filledCells = rows.reduce((sum, row) => sum + row.filter(Boolean).length, 0);
    if (!table.name && filledCells < 2) continue;

    tables.push({ name: cleanNumbersCellValue(table.name), rows });
  }

  return tables;
}

function extractNumbersIwaText(entries: Map<string, Buffer>, { budget = createIwaDecodeBudget(), report = null }: IwaDecodeOptions = {}) {
  const tables = extractNumbersIwaTables(entries, { budget, report });

  const texts = tables
    .map((table, index) => {
      const title = table.name || `Table ${index + 1}`;
      const lines = table.rows
        .map((row) => row.map(formatNumbersCellValue).join("\t").trimEnd())
        .filter((line) => line.trim());
      return cleanImportedText(`# ${title}\n${lines.join("\n")}`);
    })
    .filter((text) => text);

  return texts.length ? cleanImportedText(texts.join("\n\n")) : "";
}

async function extractNumbersText(buffer: Buffer, options: PdfImportOptions = {}): Promise<string> {
  const entries = readZipEntries(buffer);
  const budget = createIwaDecodeBudget();
  const iwaText = extractNumbersIwaText(entries, { budget });
  if (iwaText) return iwaText;

  const previewPdf = iworkPreviewPdf(entries);
  if (previewPdf) return extractPdfText(previewPdf, options);

  const images = previewImages(entries);
  if (images.length) {
    const text = await extractImageText(images[0]!.data, images[0]!.mimeType, options); // images.length checked above
    return cleanImportedText(`Numbers 预览图 OCR\n${text}`);
  }

  throw new Error("Numbers files need readable tables or a preview image. Export to XLSX or PDF if this file cannot be read.");
}

/**
 * One text-parts array per slide file, in slide order. A slide with no
 * readable object is still a slide (an empty parts array), so the N9 copy
 * path can keep the deck's page count instead of collapsing it.
 * @param {Map<string, Buffer>} entries
 * @param {{ budget?: { remaining: number }, report?: object }} [options]
 * @returns {string[][]}
 */
function extractKeynoteIwaSlides(entries: Map<string, Buffer>, { budget = createIwaDecodeBudget(), report = null }: IwaDecodeOptions = {}) {
  const slideNames = Array.from(entries.keys())
    .filter((name) => /^Index\/Slide(?:-\d+)?\.iwa$/i.test(name))
    .filter((name) => !/^Index\/TemplateSlide/i.test(name));
  if (!slideNames.length) return [];

  const slideOrder = new Map(slideNames.map((name, index) => [name, index]));
  const slides = slideNames.map((): string[] => []);
  const store = parseIwaArchive(entries, { budget, report });

  // Q02/Q03: iterate every message — an archive header with several messages
  // for one identifier used to collapse to its last variant — and keep repeats
  // (the same sentence on two slides is two objects, not one).
  for (const record of store.all()) {
    const slideIndex = slideOrder.get(record.file);
    if (slideIndex === undefined) continue;

    let text = "";
    try {
      if (pagesStorageArchiveTypes.has(record.type)) {
        text = extractPagesStorageArchiveText(record.payload);
      } else if (numbersTableModelTypes.has(record.type)) {
        const table = extractNumbersTableRows(store, record);
        const rows = table.rows.filter((row) => row.some(Boolean));
        if (rows.length) {
          const title = table.name ? `Table: ${table.name}\n` : "";
          text = `${title}${rows.map((row) => row.map(formatNumbersCellValue).join("\t").trimEnd()).join("\n")}`;
        }
      }
    } catch {
      text = "";
    }

    text = cleanPagesIwaText(text);
    if (text) slides[slideIndex]!.push(text); // slideIndex comes from slideNames
  }

  return slides;
}

function extractKeynoteIwaText(entries: Map<string, Buffer>, { budget = createIwaDecodeBudget(), report = null }: IwaDecodeOptions = {}) {
  const slides = extractKeynoteIwaSlides(entries, { budget, report });

  const chunks = slides
    .map((parts, index) => {
      const body = cleanImportedText(parts.join("\n"));
      return body ? `# Slide ${index + 1}\n${body}` : "";
    })
    .filter(Boolean);
  return chunks.length ? cleanImportedText(chunks.join("\n\n")) : "";
}

async function extractKeynoteText(buffer: Buffer, options: PdfImportOptions = {}): Promise<string> {
  const entries = readZipEntries(buffer);
  const budget = createIwaDecodeBudget();
  const iwaText = extractKeynoteIwaText(entries, { budget });
  if (iwaText) return iwaText;

  const previewPdf = iworkPreviewPdf(entries);
  if (previewPdf) return extractPdfText(previewPdf, options);

  const images = previewImages(entries);
  if (images.length) {
    const text = await extractImageText(images[0]!.data, images[0]!.mimeType, options); // images.length checked above
    return cleanImportedText(`Keynote 预览图 OCR\n${text}`);
  }

  throw new Error("Keynote files need readable slides or a preview image. Export to PPTX or PDF if this file cannot be read.");
}

export {
  extractPagesText,
  extractNumbersText,
  extractKeynoteText,
  extractPagesIwaText,
  extractNumbersIwaText,
  extractKeynoteIwaText,
  extractPagesIwaChunks,
  extractNumbersIwaTables,
  extractKeynoteIwaSlides,
  extractIworkPreviewPdf,
  iworkKindForName,
  renderIworkOcrImages,
};
