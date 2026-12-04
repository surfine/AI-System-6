// WebArchive importer copied from server-importers.js. Supports the
// macOS plutil XML conversion path plus the bundled binary plist
// parser fallback.



import fsSync from "node:fs";
import os from "node:os";
import path from "node:path";
import { execFileSync } from "node:child_process";

import {
  cleanImportedText,
  decodeTextBuffer,
  decodeUtf16BE,
} from "./shared.ts";
import { decodeHtml } from "../lib/text.ts";
import { extractHtmlText } from "./text.ts";

const webArchiveMaxBytes = 25 * 1024 * 1024;

/** A value decoded from a binary plist. */
type PlistValue = boolean | number | string | Buffer | null | PlistValue[] | { [key: string]: PlistValue };

/** The WebResource keys this importer reads; any of them may be missing. */
interface WebResourceRecord {
  WebResourceData?: unknown;
  WebResourceMIMEType?: unknown;
  WebResourceTextEncodingName?: string;
  WebResourceURL?: unknown;
}

interface WebArchiveRecord {
  WebMainResource?: unknown;
  WebSubframeArchives?: unknown;
}

// A corrupt plist can point outside the buffer. An out-of-range byte read as
// `?? NaN` behaves exactly as the undefined it replaces did: NaN in arithmetic,
// 0 in bitwise operations, false in comparisons.

/**
 * @param {Buffer} buffer
 * @param {number} offset
 * @param {number} size
 * @returns {number}
 */
function readUInt(buffer: Buffer, offset: number, size: number) {
  let value = 0;
  for (let index = 0; index < size; index += 1) {
    value = (value * 256) + (buffer[offset + index] ?? NaN);
  }
  return value;
}

/**
 * @param {Buffer} buffer
 *
 */
function parseBinaryPlist(buffer: Buffer): PlistValue {
  if (buffer.subarray(0, 8).toString("ascii") !== "bplist00") {
    throw new Error("Not a binary plist.");
  }

  let trailerOffset = buffer.length - 32;
  for (let i = buffer.length - 32; i >= Math.max(0, buffer.length - 1024); i--) {
    if (buffer[i] === 0 && buffer[i + 1] === 0 && buffer[i + 2] === 0 && buffer[i + 3] === 0 && buffer[i + 4] === 0) {
      const offsetIntSize = buffer[i + 6] ?? NaN;
      const objectRefSize = buffer[i + 7] ?? NaN;
      if ([1, 2, 4, 8].includes(offsetIntSize) && [1, 2, 4, 8].includes(objectRefSize)) {
        try {
          const objectCount = Number(buffer.readBigUInt64BE(i + 8));
          const offsetTableOffset = Number(buffer.readBigUInt64BE(i + 24));
          if (offsetTableOffset + (objectCount * offsetIntSize) === i) {
            trailerOffset = i;
            break;
          }
        } catch {}
      }
    }
  }

  const trailer = buffer.subarray(trailerOffset, trailerOffset + 32);
  const offsetIntSize = trailer[6] ?? NaN;
  const objectRefSize = trailer[7] ?? NaN;
  const objectCount = Number(trailer.readBigUInt64BE(8));
  const topObject = Number(trailer.readBigUInt64BE(16));
  const offsetTableOffset = Number(trailer.readBigUInt64BE(24));
  const offsets: number[] = [];

  for (let index = 0; index < objectCount; index += 1) {
    offsets.push(readUInt(buffer, offsetTableOffset + (index * offsetIntSize), offsetIntSize));
  }

  /**
   * @param {number} offset
   * @param {number} lowNibble
   * @returns {{ length: number, offset: number }}
   */
  function readLength(offset: number, lowNibble: number) {
    if (lowNibble < 0x0f) return { length: lowNibble, offset };
    const marker = buffer[offset] ?? NaN;
    const type = marker >> 4;
    const size = 2 ** (marker & 0x0f);
    if (type !== 0x1) throw new Error("Invalid binary plist length.");
    return {
      length: readUInt(buffer, offset + 1, size),
      offset: offset + 1 + size,
    };
  }

  /**
   * @param {number} index
   *
   */
  function parseObject(index: number): PlistValue {
    const objectOffset = offsets[index] ?? NaN;
    const marker = buffer[objectOffset] ?? NaN;
    const type = marker >> 4;
    const info = marker & 0x0f;
    let cursor = objectOffset + 1;

    if (type === 0x0) {
      if (info === 0x8) return false;
      if (info === 0x9) return true;
      return null;
    }
    if (type === 0x1) {
      return readUInt(buffer, cursor, 2 ** info);
    }
    if (type === 0x4) {
      const result = readLength(cursor, info);
      return buffer.subarray(result.offset, result.offset + result.length);
    }
    if (type === 0x5) {
      const result = readLength(cursor, info);
      return buffer.toString("ascii", result.offset, result.offset + result.length);
    }
    if (type === 0x6) {
      const result = readLength(cursor, info);
      return decodeUtf16BE(buffer.subarray(result.offset, result.offset + (result.length * 2)));
    }
    if (type === 0xa) {
      const result = readLength(cursor, info);
      cursor = result.offset;
      return Array.from({ length: result.length }, (_, itemIndex) =>
        parseObject(readUInt(buffer, cursor + (itemIndex * objectRefSize), objectRefSize))
      );
    }
    if (type === 0xd) {
      const result = readLength(cursor, info);
      cursor = result.offset;
      const keysOffset = cursor;
      const valuesOffset = cursor + (result.length * objectRefSize);
      const dict: { [key: string]: PlistValue } = {};
      for (let itemIndex = 0; itemIndex < result.length; itemIndex += 1) {
        const keyRef = readUInt(buffer, keysOffset + (itemIndex * objectRefSize), objectRefSize);
        const valueRef = readUInt(buffer, valuesOffset + (itemIndex * objectRefSize), objectRefSize);
        dict[String(parseObject(keyRef))] = parseObject(valueRef);
      }
      return dict;
    }

    return null;
  }

  return parseObject(topObject);
}

/**
 * @param value
 * @returns {Buffer}
 */
function decodeWebArchiveData(value: unknown) {
  if (!value) return Buffer.alloc(0);
  if (Buffer.isBuffer(value)) return Buffer.from(value);
  if (value instanceof Uint8Array) {
    return Buffer.from(value);
  }
  if (typeof value === "string") return Buffer.from(value, "base64");
  if (Array.isArray(value)) return Buffer.from(value);
  if (typeof value === "object") {
    const record = value as { data?: unknown, NSData?: unknown };
    if (typeof record.data === "string") return Buffer.from(record.data, "base64");
    if (Array.isArray(record.data)) return Buffer.from(record.data);
    if (typeof record.NSData === "string") return Buffer.from(record.NSData, "base64");
    if (Buffer.isBuffer(record.data)) return Buffer.from(record.data);
    if (record.data && record.data instanceof Uint8Array) {
      return Buffer.from(record.data);
    }
  }
  return Buffer.alloc(0);
}

/**
 * @param {Buffer} buffer
 * @returns {string}
 */
function parseWebArchiveXmlWithPlutil(buffer: Buffer) {
  const tempDir = fsSync.mkdtempSync(path.join(os.tmpdir(), "ai-system6-webarchive-"));
  const tempPath = path.join(tempDir, "source.webarchive");

  try {
    fsSync.writeFileSync(tempPath, buffer);
    return execFileSync("plutil", ["-convert", "xml1", "-o", "-", tempPath], {
      encoding: "utf8",
      maxBuffer: 64 * 1024 * 1024,
    });
  } finally {
    fsSync.rmSync(tempDir, { recursive: true, force: true });
  }
}

/**
 * @param {string} dictXml
 * @param {string} key
 * @returns {string}
 */
function extractXmlPlistValue(dictXml: string, key: string) {
  const escapedKey = key.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const pattern = new RegExp(`<key>${escapedKey}</key>\\s*<(string|data)>((?:.|\\n)*?)<\\/\\1>`, "i");
  const match = dictXml.match(pattern);
  if (!match) return "";
  // Both groups are required by the pattern, so a match fills them.
  const value = match[2]!.replace(/\s+/g, match[1]!.toLowerCase() === "data" ? "" : " ").trim();
  return match[1]!.toLowerCase() === "data" ? value : decodeHtml(value);
}

/**
 * @param {string} resourceXml
 * @returns {string}
 */
function extractWebResourceTextFromXml(resourceXml: string) {
  if (!resourceXml) return "";

  const data = decodeWebArchiveData(extractXmlPlistValue(resourceXml, "WebResourceData"));
  const mimeType = extractXmlPlistValue(resourceXml, "WebResourceMIMEType").toLowerCase();
  const encoding = extractXmlPlistValue(resourceXml, "WebResourceTextEncodingName") || "utf-8";
  if (!data.length) return "";

  if (/html|xhtml/.test(mimeType)) {
    return extractHtmlText(data, encoding);
  }
  if (/^text\//.test(mimeType) || /json|xml/.test(mimeType)) {
    return cleanImportedText(decodeTextBuffer(data, encoding));
  }
  return "";
}

/**
 * @param resource
 * @returns {string}
 */
function extractWebResourceText(resource: unknown) {
  if (!resource || typeof resource !== "object") return "";
  const record = resource as WebResourceRecord;

  const data = decodeWebArchiveData(record.WebResourceData);
  const mimeType = String(record.WebResourceMIMEType || "").toLowerCase();
  const encoding = record.WebResourceTextEncodingName || "utf-8";
  if (!data.length) return "";

  if (/html|xhtml/.test(mimeType)) {
    return extractHtmlText(data, encoding);
  }
  if (/^text\//.test(mimeType) || /json|xml/.test(mimeType)) {
    return cleanImportedText(decodeTextBuffer(data, encoding));
  }
  return "";
}

/**
 * @param {Buffer} buffer
 * @returns {string}
 */
function extractWebArchiveText(buffer: Buffer) {
  if (buffer.length > webArchiveMaxBytes) {
    throw new Error("This WebArchive is too large for direct File Disk import. Export the page as HTML or PDF first.");
  }

  if (process.platform === "darwin") {
    try {
      const xml = parseWebArchiveXmlWithPlutil(buffer);
      const mainMatch = xml.match(/<key>WebMainResource<\/key>\s*<dict>((?:.|\n)*?)<\/dict>/i);
      const text = cleanImportedText(extractWebResourceTextFromXml(mainMatch?.[1] || ""));
      if (text) return text;
    } catch {
      // Fall through to the bundled parser so macOS imports are not tied to plutil success.
    }
  }

  if (buffer.subarray(0, 8).toString("ascii") === "bplist00") {
    const archive = parseBinaryPlist(buffer);
    const text = cleanImportedText(extractWebResourceText((archive as WebArchiveRecord | null)?.WebMainResource));
    if (!text) throw new Error("Could not find readable text in this WebArchive.");
    return text;
  }

  const xml = buffer.toString("utf8");
  const mainMatch = xml.match(/<key>WebMainResource<\/key>\s*<dict>((?:.|\n)*?)<\/dict>/i);
  const text = cleanImportedText(extractWebResourceTextFromXml(mainMatch?.[1] || ""));
  if (!text) throw new Error("Could not find readable text in this WebArchive.");
  return text;
}

export {
  parseBinaryPlist,
  decodeWebArchiveData,
  parseWebArchiveXmlWithPlutil,
  extractXmlPlistValue,
  extractWebResourceTextFromXml,
  extractWebResourceText,
  extractWebArchiveText,
  extractWebResourceHtml,
  extractWebResourceHtmlFromXml,
  extractWebArchiveResources,
};

/**
 * The HTML bytes of a WebResource, when the resource is a page. The peel
 * layer needs the raw HTML rather than extracted text, because it runs the
 * same cleanHtmlForReader pipeline a fetched URL goes through -- a saved page
 * is where that pipeline matters most, since its navigation chrome is saved
 * with it.
 *
 * @param resource
 * @returns {{ html: string, url: string }}
 */
function extractWebResourceHtml(resource: unknown) {
  if (resource === null || resource === undefined || typeof resource !== "object") {
    return { html: "", url: "" };
  }
  const record = resource as WebResourceRecord;
  const data = decodeWebArchiveData(record.WebResourceData);
  const mimeType = String(record.WebResourceMIMEType || "").toLowerCase();
  const encoding = record.WebResourceTextEncodingName || "utf-8";
  const url = String(record.WebResourceURL || "");
  if (data.length === 0 || /html|xhtml/.test(mimeType) === false) return { html: "", url };
  return { html: decodeTextBuffer(data, encoding), url };
}

/**
 * @param {string} resourceXml
 * @returns {string}
 */
function extractWebResourceHtmlFromXml(resourceXml: string) {
  if (resourceXml === "") return "";
  const data = decodeWebArchiveData(extractXmlPlistValue(resourceXml, "WebResourceData"));
  const mimeType = extractXmlPlistValue(resourceXml, "WebResourceMIMEType").toLowerCase();
  const encoding = extractXmlPlistValue(resourceXml, "WebResourceTextEncodingName") || "utf-8";
  if (data.length === 0 || /html|xhtml/.test(mimeType) === false) return "";
  return decodeTextBuffer(data, encoding);
}

/**
 * @param archive
 * @returns {{ mainHtml: string, mainUrl: string, subframes: Array<{html: string, url: string}> }}
 */
function extractWebArchiveResourcesFromObject(input: unknown) {
  const archive = input as WebArchiveRecord | null | undefined;
  const main = extractWebResourceHtml(archive?.WebMainResource);
  const subframes: Array<{ html: string, url: string }> = [];
  const subArchives: unknown[] = Array.isArray(archive?.WebSubframeArchives) ? archive.WebSubframeArchives : [];
  for (const subArchive of subArchives) {
    const frame = extractWebResourceHtml((subArchive as WebArchiveRecord | null | undefined)?.WebMainResource);
    if (frame.html !== "") subframes.push(frame);
  }
  return { mainHtml: main.html, mainUrl: main.url, subframes };
}

/**
 * In both the XML and the binary plist every frame archive carries its own
 * WebMainResource, in document order. Reading those dicts in order therefore
 * yields the page first and its frames after it, with no array walking.
 *
 * @param {string} xml
 * @returns {{ mainHtml: string, mainUrl: string, subframes: Array<{html: string, url: string}> }}
 */
function extractWebArchiveResourcesFromXml(xml: string) {
  const dicts: string[] = [];
  const pattern = /<key>WebMainResource<\/key>\s*<dict>((?:.|\n)*?)<\/dict>/gi;
  let match;
  while ((match = pattern.exec(xml))) dicts.push(match[1]!);

  const mainXml = dicts.length > 0 ? dicts[0]! : "";
  const subframes: Array<{ html: string, url: string }> = [];
  for (const dictXml of dicts.slice(1)) {
    const html = extractWebResourceHtmlFromXml(dictXml);
    if (html !== "") {
      subframes.push({ html, url: extractXmlPlistValue(dictXml, "WebResourceURL") });
    }
  }
  return {
    mainHtml: extractWebResourceHtmlFromXml(mainXml),
    mainUrl: extractXmlPlistValue(mainXml, "WebResourceURL"),
    subframes,
  };
}

/**
 * The same WebArchive read as raw HTML resources rather than as text: the
 * main resource plus one entry per subframe's main resource. extractWebArchiveText
 * keeps its own behaviour; this is the peel layer's entry point.
 *
 * @param {Buffer} buffer
 * @returns {{ mainHtml: string, mainUrl: string, subframes: Array<{html: string, url: string}> }}
 */
function extractWebArchiveResources(buffer: Buffer) {
  if (buffer.length > webArchiveMaxBytes) {
    throw new Error("This WebArchive is too large for direct File Disk import. Export the page as HTML or PDF first.");
  }

  if (process.platform === "darwin") {
    try {
      const xml = parseWebArchiveXmlWithPlutil(buffer);
      const resources = extractWebArchiveResourcesFromXml(xml);
      if (resources.mainHtml !== "" || resources.subframes.length > 0) return resources;
    } catch {
      // Fall through to the bundled parser, as extractWebArchiveText does.
    }
  }

  if (buffer.subarray(0, 8).toString("ascii") === "bplist00") {
    const resources = extractWebArchiveResourcesFromObject(parseBinaryPlist(buffer));
    if (resources.mainHtml !== "" || resources.subframes.length > 0) return resources;
  } else {
    const resources = extractWebArchiveResourcesFromXml(buffer.toString("utf8"));
    if (resources.mainHtml !== "" || resources.subframes.length > 0) return resources;
  }

  throw new Error("Could not find readable text in this WebArchive.");
}
