// POST /api/import-ocr-pages
//
// Prepares page images for browser-side OCR engines such as PaddleOCR Tiny.
// The server renders PDFs/iWork previews; the browser performs recognition.



import type { IncomingMessage, ServerResponse } from "node:http";
import {
  httpError,
  readJsonBody,
  requestSignal,
  respondIfClientError,
  sendJson,
} from "../lib/http.ts";
import { importExtension, importSignatureMismatch } from "../importers/shared.ts";
import { renderPdfOcrImages } from "../importers/pdf.ts";
import { renderIworkOcrImages } from "../importers/iwork.ts";

const importOcrPagesJsonMaxBytes = Math.max(
  1024 * 1024,
  Number(process.env.AI_SYSTEM6_IMPORT_OCR_PAGES_JSON_MAX_BYTES || 80 * 1024 * 1024)
);

// One rendered page, as both the PDF and the iWork renderers return it.
interface OcrPage { pageNumber: number | null; mimeType?: string; buffer: Uint8Array }

function encodePage(page: OcrPage) {
  return {
    pageNumber: page.pageNumber,
    mimeType: page.mimeType || "image/png",
    data: Buffer.from(page.buffer).toString("base64"),
  };
}

async function prepareOcrPages(name: string, mimeType: string, buffer: Buffer) {
  // The same guard as the text import: a file that is not the format it
  // declares gets a message about the file, at a client status, instead of an
  // internal parser message at status 500.
  const signatureMismatch = importSignatureMismatch(name, mimeType, buffer);
  if (signatureMismatch) throw httpError(signatureMismatch, 422, "import_signature_mismatch");

  const ext = importExtension(name);
  if (ext === ".pdf" || mimeType === "application/pdf") {
    return renderPdfOcrImages(buffer);
  }
  if (ext === ".pages") {
    return renderIworkOcrImages(buffer, "pages");
  }
  if (ext === ".numbers" || mimeType === "application/vnd.apple.numbers") {
    return renderIworkOcrImages(buffer, "numbers");
  }
  if (ext === ".key" || mimeType === "application/vnd.apple.keynote") {
    return renderIworkOcrImages(buffer, "keynote");
  }
  // The caller chose the file, so an unsupported type is a fault in the
  // request. It was reported at status 500, which told the user that the
  // server had broken down when the server had understood the request exactly.
  throw httpError(
    "PaddleOCR page rendering supports PDF, Pages, Numbers, and Keynote files. Choose a file of one of these types.",
    415,
    "unsupported_ocr_file_type"
  );
}

/**
 * @param {import("node:http").IncomingMessage} req
 * @param {import("node:http").ServerResponse} res
 */
async function handleImportOcrPages(req: IncomingMessage, res: ServerResponse) {
  const signal = requestSignal(req, res);
  try {
    const body = await readJsonBody(req, { limitBytes: importOcrPagesJsonMaxBytes });
    if (signal.aborted) return;

    const name = String(body.name || "Untitled");
    const mimeType = String(body.type || "");
    const buffer = Buffer.from(String(body.data || ""), "base64");
    const result = await prepareOcrPages(name, mimeType, buffer);
    if (signal.aborted) return;

    sendJson(res, 200, {
      text: "text" in result && typeof result.text === "string" ? result.text : "",
      pages: Array.isArray(result.pages) ? (result.pages as OcrPage[]).map(encodePage) : [],
      pageCount: Number(result.pageCount) || 0,
      truncated: !!result.truncated,
    });
  } catch (error) {
    if (respondIfClientError(res, error)) return;
    sendJson(res, 500, {
      error: "OCR page rendering failed",
      detail: (error as Error | null)?.message || String(error),
    });
  }
}

export { handleImportOcrPages, prepareOcrPages };
