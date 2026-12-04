// MarkItDown extraction path for /api/import-text. The availability
// probe lives in server/markitdown.js; this file adds the actual
// adapter invocation used by the importer.



import fsSync from "node:fs";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { execFile } from "node:child_process";
import { promisify } from "node:util";

import {
  markitdownEnabled,
  markitdownTimeoutMs,
  markitdownAdapterPath,
  markitdownPython,
  markitdownEnv,
} from "../markitdown.ts";
import {
  importExtension,
  safeTempExtension,
  readableTextRatio,
} from "./shared.ts";

const execFileAsync = promisify(execFile);

const markitdownExtensions = new Set([
  ".txt",
  ".text",
  ".md",
  ".mdx",
  ".markdown",
  ".mdown",
  ".mkd",
  ".mkdn",
  ".csv",
  ".json",
  ".htm",
  ".html",
  ".xhtml",
  ".pdf",
  ".docx",
  ".epub",
  ".pptx",
  ".xlsx",
  ".xls",
]);

/**
 * @param {string} name
 * @param {string} mimeType
 * @returns {boolean}
 */
function markitdownCanHandle(name: string, mimeType: string) {
  if (!markitdownEnabled || !fsSync.existsSync(markitdownAdapterPath)) return false;

  const ext = importExtension(name);
  if (markitdownExtensions.has(ext)) return true;

  const type = String(mimeType || "").toLowerCase();
  return type.startsWith("text/")
    || type === "application/json"
    || type === "application/markdown"
    || type === "application/pdf"
    || type === "application/epub+zip"
    || type === "application/vnd.openxmlformats-officedocument.wordprocessingml.document"
    || type === "application/vnd.openxmlformats-officedocument.presentationml.presentation"
    || type === "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet";
}

/**
 * @param {string} text
 * @returns {boolean}
 */
function shouldFallbackFromMarkitdown(text: string) {
  const value = String(text || "");
  if (!value.trim()) return true;
  if (value.length > 200 && readableTextRatio(value) < 0.18) return true;

  const replacementCount = value.match(/\uFFFD/g)?.length || 0;
  return replacementCount >= 3 && replacementCount / Math.max(value.length, 1) > 0.01;
}

/**
 * @param {string} name
 * @param {string} mimeType
 * @param {Buffer} buffer
 * @returns {Promise<string | null>}
 */
async function tryExtractWithMarkitdown(name: string, mimeType: string, buffer: Buffer) {
  if (!markitdownCanHandle(name, mimeType)) return null;

  const tempDir = await fs.mkdtemp(path.join(os.tmpdir(), "ai-system6-markitdown-"));
  const inputPath = path.join(tempDir, `input${safeTempExtension(name)}`);
  try {
    await fs.writeFile(inputPath, buffer);

    const { stdout } = await execFileAsync(
      markitdownPython,
      [markitdownAdapterPath, inputPath, "--name", name || "", "--mime", mimeType || ""],
      {
        timeout: markitdownTimeoutMs,
        maxBuffer: 20 * 1024 * 1024,
        env: markitdownEnv(),
      }
    );
    const result = JSON.parse(stdout);
    if (!result.ok) {
      throw new Error(result.error || "MarkItDown conversion failed.");
    }
    const text = String(result.text || "");
    if (shouldFallbackFromMarkitdown(text)) return null;
    return text;
  } catch {
    return null;
  } finally {
    await fs.rm(tempDir, { recursive: true, force: true }).catch(() => {});
  }
}

export { markitdownCanHandle, shouldFallbackFromMarkitdown, tryExtractWithMarkitdown };
