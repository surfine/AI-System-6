

import { createRequire } from "node:module";
const require = createRequire(import.meta.url);
import { extractImageTextWithVisionHelper } from "./vision-helper.ts";

import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { createWorker } from "tesseract.js";
import { cleanImportedText, errorMessage } from "./shared.ts";
import {
  imageBufferToDataUrl,
  postLocalVisionAnalysis,
} from "../vision.ts";
import { postCloudVisionAnalysis } from "../cloud-vision.ts";

const execFileAsync = promisify(execFile);
const ocrImageMaxBytes = 10 * 1024 * 1024;
const ocrLangPath = path.join(import.meta.dirname, "../../assets/ocr/tessdata");
const ocrCachePath = path.join(os.tmpdir(), "ai-system6-tessdata-cache");
const visionOcrModel = process.env.AI_SYSTEM6_VISION_MODEL || "";

type CanvasModule = typeof import("canvas");

interface PaddleOcr {
  init(): Promise<unknown>;
  recognize(image: unknown): Promise<{ text?: string | string[] } | null | undefined>;
}

/** The browser globals PaddleOCR Tiny needs; absent on the server. */
interface PaddleBrowserGlobals {
  window?: { Image?: new () => { onload: unknown, onerror: unknown, src: string } };
  document?: unknown;
}

interface CloudVisionRoute {
  active?: boolean;
  apiKey?: string;
  credentialId?: string;
  baseUrl?: string;
  model?: string;
  pinnedAddress?: string;
  pinnedFamily?: number;
}

interface ImageOcrOptions {
  ocrEngine?: string;
  allowOcrFallback?: boolean;
  allowVisionFallback?: boolean;
  cloudVision?: CloudVisionRoute | null;
  onOcrEngine?: (engine: string) => void;
  signal?: AbortSignal;
}

let canvasPromise: Promise<CanvasModule> | null = null;
let ocrWorkerPromise: ReturnType<typeof createWorker> | null = null;
let paddleOcrPromise: Promise<PaddleOcr> | null = null;
let ocrQueue: Promise<unknown> = Promise.resolve();

function normalizeOcrEngine(engine?: string) {
  const value = String(engine || process.env.AI_SYSTEM6_OCR_ENGINE || "auto").toLowerCase();
  return ["auto", "tesseract", "paddle"].includes(value) ? value : "auto";
}

async function getCanvas() {
  if (!canvasPromise) {
    canvasPromise = Promise.resolve()
      .then(() => require("canvas") as CanvasModule)
      .catch((error: unknown) => {
        const message = String((error as { message?: unknown } | null | undefined)?.message || error || "");
        const archMismatch = /incompatible architecture|mach-o/i.test(message);
        if (archMismatch) {
          const runtimeArch = process.arch || "unknown";
          throw new Error(
            `Canvas runtime architecture mismatch (runtime: ${runtimeArch}). Rebuild/reinstall "canvas" for this runtime architecture, or use a matching packaged build target.`
          );
        }
        throw error;
      });
  }
  return canvasPromise;
}

async function getOcrWorker() {
  if (!ocrWorkerPromise) {
    ocrWorkerPromise = createWorker(["chi_sim", "chi_tra", "eng"], 1, {
      langPath: ocrLangPath,
      cachePath: ocrCachePath,
      gzip: true,
      logger: () => {},
    });
  }
  return ocrWorkerPromise;
}

function isLikelyUsefulOcrText(text: string, confidence: number) {
  const value = cleanImportedText(text);
  const readable = value.match(/[\p{Script=Han}\p{L}\p{N}]/gu)?.length || 0;
  if (readable < 4) return false;
  if (readable / Math.max(value.length, 1) < 0.25) return false;
  if (Number.isFinite(confidence) && confidence < 30 && value.length < 80) return false;
  return true;
}

function cleanOcrText(value: unknown) {
  return cleanImportedText(String(value || "")
    .replace(/^```(?:text)?/i, "")
    .replace(/```$/i, "")
    .split(/\r?\n/)
    .map((line) => line
      .replace(/^\s*[©®™•·。、，,;:!！?？]+\s*/g, "")
      .replace(/^\s*[已8]\s+(?=[\p{Script=Han}\p{L}\p{N}])/u, "")
      .replace(/\s+[已8]\s*$/g, "")
      .trim())
    .filter((line) => {
      if (!line) return false;
      if (/^[^\p{Script=Han}\p{L}\p{N}]+$/u.test(line)) return false;
      return true;
    })
    .join("\n"));
}

function imageMimeTypeFromName(name: string, mimeType: string) {
  const type = String(mimeType || "").toLowerCase();
  if (type.startsWith("image/")) return type;
  const ext = path.extname(name || "").toLowerCase();
  if (ext === ".jpg" || ext === ".jpeg") return "image/jpeg";
  if (ext === ".bmp") return "image/bmp";
  if (ext === ".webp") return "image/webp";
  if (ext === ".heic") return "image/heic";
  if (ext === ".heif") return "image/heif";
  if (ext === ".gif") return "image/gif";
  if (ext === ".tif" || ext === ".tiff") return "image/tiff";
  return "image/png";
}

function normalizeImageMimeType(mimeType: string) {
  const type = String(mimeType || "image/png").toLowerCase().split(";")[0]!.trim(); // split always yields at least one item
  return type === "image/jpg" ? "image/jpeg" : type;
}

function imageTempExtension(mimeType: string) {
  const type = normalizeImageMimeType(mimeType);
  if (type === "image/heif") return ".heif";
  if (type === "image/heic") return ".heic";
  if (type === "image/webp") return ".webp";
  if (type === "image/jpeg") return ".jpg";
  if (type === "image/bmp") return ".bmp";
  return ".png";
}

async function convertImageToPngWithCanvas(buffer: Buffer) {
  const canvasModule = await getCanvas();
  if (typeof canvasModule.loadImage !== "function") {
    throw new Error("Canvas image decoder is unavailable.");
  }

  const image = await canvasModule.loadImage(buffer);
  const width = Number(image.width || 0);
  const height = Number(image.height || 0);
  if (!width || !height || width * height > 50000000) {
    throw new Error("Image dimensions are too large for OCR conversion.");
  }

  const canvas = canvasModule.createCanvas(width, height);
  const context = canvas.getContext("2d");
  context.save();
  context.fillStyle = "#ffffff";
  context.fillRect(0, 0, width, height);
  context.restore();
  context.drawImage(image, 0, 0);
  return canvas.toBuffer("image/png");
}

async function enhanceImageForLocalOcr(buffer: Buffer) {
  const canvasModule = await getCanvas();
  if (typeof canvasModule.loadImage !== "function") {
    throw new Error("Canvas image decoder is unavailable.");
  }

  const image = await canvasModule.loadImage(buffer);
  const sourceWidth = Number(image.width || 0);
  const sourceHeight = Number(image.height || 0);
  if (!sourceWidth || !sourceHeight || sourceWidth * sourceHeight > 50000000) {
    throw new Error("Image dimensions are too large for OCR enhancement.");
  }

  const longEdge = Math.max(sourceWidth, sourceHeight);
  const scale = Math.max(1, Math.min(3, 1800 / Math.max(longEdge, 1)));
  const width = Math.ceil(sourceWidth * scale);
  const height = Math.ceil(sourceHeight * scale);
  const canvas = canvasModule.createCanvas(width, height);
  const context = canvas.getContext("2d");
  context.save();
  context.fillStyle = "#ffffff";
  context.fillRect(0, 0, width, height);
  context.imageSmoothingEnabled = true;
  // node-canvas honours this property but its type declarations omit it.
  (context as typeof context & { imageSmoothingQuality: string }).imageSmoothingQuality = "high";
  context.drawImage(image, 0, 0, width, height);
  context.restore();
  return canvas.toBuffer("image/png");
}

async function convertImageToPngWithSips(buffer: Buffer, mimeType: string) {
  if (process.platform !== "darwin") {
    throw new Error("Native image conversion is only available on macOS.");
  }

  const tempDir = await fs.mkdtemp(path.join(os.tmpdir(), "ai-system6-image-"));
  const inputPath = path.join(tempDir, `source${imageTempExtension(mimeType)}`);
  const outputPath = path.join(tempDir, "source.png");

  try {
    await fs.writeFile(inputPath, buffer);
    await execFileAsync("sips", ["-s", "format", "png", inputPath, "--out", outputPath], {
      timeout: 20000,
    });
    return await fs.readFile(outputPath);
  } finally {
    await fs.rm(tempDir, { recursive: true, force: true });
  }
}

async function prepareImageForOcr(buffer: Buffer, mimeType: string) {
  const type = normalizeImageMimeType(mimeType);
  if (["image/png", "image/jpeg", "image/bmp"].includes(type)) {
    return { buffer, mimeType: type };
  }

  if (type === "image/heic" || type === "image/heif") {
    try {
      return { buffer: await convertImageToPngWithSips(buffer, type), mimeType: "image/png" };
    } catch {
      // On Windows/Linux we keep the original buffer so the vision model can try it.
    }
  }

  if (type === "image/webp") {
    try {
      return { buffer: await convertImageToPngWithSips(buffer, type), mimeType: "image/png" };
    } catch {
      // Continue to the bundled canvas decoder below.
    }
    try {
      return { buffer: await convertImageToPngWithCanvas(buffer), mimeType: "image/png" };
    } catch {
      // Some node-canvas builds lack WebP decoding. Fall through to vision fallback.
    }
  }

  return { buffer, mimeType: type || "image/png" };
}

async function extractImageTextWithTesseract(buffer: Buffer) {
  const worker = await getOcrWorker();
  const result = await worker.recognize(buffer);
  const text = cleanOcrText(result?.data?.text || "");
  const confidence = Number(result?.data?.confidence);
  if (!isLikelyUsefulOcrText(text, confidence)) {
    throw new Error("OCR could not find enough readable text in this image.");
  }
  return text;
}

async function getPaddleOcr() {
  if (!paddleOcrPromise) {
    paddleOcrPromise = Promise.resolve()
      .then(() => {
        const browserWindow = (globalThis as PaddleBrowserGlobals).window;
        const browserDocument = (globalThis as PaddleBrowserGlobals).document;
        if (!browserWindow || !browserDocument) {
          throw new Error("PaddleOCR Tiny needs the browser/WebGL runtime; File Floppy OCR currently runs on the local server.");
        }
        return require("@paddlejs-models/ocr") as Partial<PaddleOcr> | null | undefined;
      })
      .then((ocr): PaddleOcr => {
        if (!ocr || typeof ocr.init !== "function" || typeof ocr.recognize !== "function") {
          throw new Error("PaddleOCR Tiny did not expose the expected init/recognize API.");
        }
        return ocr as PaddleOcr;
      });
  }
  return paddleOcrPromise;
}

async function extractImageTextWithPaddle(buffer: Buffer) {
  const ocr = await getPaddleOcr();
  await ocr.init();
  const dataUrl = imageBufferToDataUrl(buffer, "image/png");
  const browserWindow = (globalThis as PaddleBrowserGlobals).window;
  if (!browserWindow?.Image) {
    throw new Error("PaddleOCR Tiny needs a browser Image implementation.");
  }
  const image = new browserWindow.Image();
  const loaded = new Promise((resolve, reject) => {
    image.onload = resolve;
    image.onerror = () => reject(new Error("PaddleOCR Tiny could not load the prepared image."));
  });
  image.src = dataUrl;
  await loaded;
  const result = await ocr.recognize(image);
  const rawText = Array.isArray(result?.text) ? result.text.join("\n") : result?.text;
  const text = cleanOcrText(rawText || "");
  if (!isLikelyUsefulOcrText(text, NaN)) {
    throw new Error("PaddleOCR Tiny could not find enough readable text in this image.");
  }
  return text;
}

async function extractImageTextWithVision(buffer: Buffer, mimeType: string) {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 45000);

  try {
    const data = await postLocalVisionAnalysis({
      dataUrl: imageBufferToDataUrl(buffer, mimeType),
      mode: "ocr",
      model: visionOcrModel,
      signal: controller.signal,
    });
    const extracted = cleanOcrText(data.text || "");
    if (!isLikelyUsefulOcrText(extracted, NaN)) {
      throw new Error("AI Vision OCR did not return enough readable text.");
    }
    return extracted;
  } finally {
    clearTimeout(timeout);
  }
}

// The last rung, and the only one that leaves the machine.
//
// Local OCR is three engines deep before this is reached, so getting here
// means Tesseract, PaddleOCR and the local VLM all failed on an image the
// writer is trying to read. Sending it to the cloud is still not automatic:
// the caller has to hand over an active cloud route, which on this path means
// the writer turned cloud on in Control Panel -- the same switch that already
// sends this import's extracted text to the cloud for repair. With the switch
// off, no cloud route arrives and this rung does not exist.
// Which rung produced the text. The caller needs this to tell the writer when
// an image left the machine -- a cloud read that nothing says out loud is the
// same defect as claiming work that never happened, pointed the other way.
function report(options: ImageOcrOptions, engine: string, text: string) {
  options.onOcrEngine?.(engine);
  return text;
}

async function extractImageTextWithCloudVision(buffer: Buffer, mimeType: string, cloud: CloudVisionRoute) {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 45000);
  try {
    const data = await postCloudVisionAnalysis({
      dataUrl: imageBufferToDataUrl(buffer, mimeType),
      mode: "ocr",
      model: cloud.model || "",
      apiKey: cloud.apiKey || "",
      credentialId: cloud.credentialId || "",
      baseUrl: cloud.baseUrl || "",
      signal: controller.signal,
    });
    const extracted = cleanOcrText(data.text || "");
    if (!isLikelyUsefulOcrText(extracted, NaN)) {
      throw new Error("Cloud Vision OCR did not return enough readable text.");
    }
    return extracted;
  } finally {
    clearTimeout(timeout);
  }
}

// An active route means an api key or a stored credential is actually present.
// A route that only says "active" cannot reach anything, and treating it as a
// usable rung turns a clean local failure into a confusing cloud one.
function cloudVisionRoute(options: ImageOcrOptions) {
  const cloud = options.cloudVision;
  if (!cloud || typeof cloud !== "object" || cloud.active !== true) return null;
  if (!cloud.apiKey && !cloud.credentialId) return null;
  return cloud;
}

async function extractImageText(buffer: Buffer, mimeType: string, options: ImageOcrOptions = {}): Promise<string> {
  if (buffer.length > ocrImageMaxBytes) {
    throw new Error("This image is too large for local OCR. Use a smaller image or OCR it before importing.");
  }

  const run = async () => {
    const image = await prepareImageForOcr(buffer, mimeType);
    const engine = normalizeOcrEngine(options.ocrEngine);
    if (engine === "paddle") {
      try {
        return report(options, "paddle", await extractImageTextWithPaddle(image.buffer));
      } catch (paddleError) {
        if (options.allowOcrFallback === false) throw paddleError;
        try {
          return report(options, "tesseract", await extractImageTextWithTesseract(image.buffer));
        } catch (tesseractError) {
          if (options.allowVisionFallback === false) {
            throw new Error(`${errorMessage(paddleError)} Tesseract OCR also failed: ${errorMessage(tesseractError)}`);
          }
          try {
            return report(options, "local-vision", await extractImageTextWithVision(image.buffer, image.mimeType));
          } catch (visionError) {
            const cloud = cloudVisionRoute(options);
            if (cloud) {
              try {
                return report(options, "cloud-vision", await extractImageTextWithCloudVision(image.buffer, image.mimeType, cloud));
              } catch (cloudError) {
                throw new Error(`${errorMessage(paddleError)} Tesseract OCR also failed: ${errorMessage(tesseractError)}. AI Vision OCR also failed: ${errorMessage(visionError)}. Cloud Vision OCR also failed: ${errorMessage(cloudError)}`);
              }
            }
            throw new Error(`${errorMessage(paddleError)} Tesseract OCR also failed: ${errorMessage(tesseractError)}. AI Vision OCR also failed: ${errorMessage(visionError)}`);
          }
        }
      }
    }
    // On a Mac with macOS 26, the system's document recognition reads the
    // page's structure (titles, lists, tables) as well as its text; the
    // engines below are what every other machine has, and its fallback.
    if (engine === "auto") {
      try {
        const structured = await extractImageTextWithVisionHelper(image.buffer, image.mimeType, { signal: options.signal });
        if (structured && isLikelyUsefulOcrText(structured, 100)) return report(options, "apple-vision", structured);
      } catch {
        // The ladder continues with the next engine.
      }
    }
    try {
      if (engine === "auto") {
        try {
          return report(options, "paddle", await extractImageTextWithPaddle(image.buffer));
        } catch {
          // PaddleOCR Tiny is optional and browser-backed; Auto keeps the stable local path.
        }
      }
      return report(options, "tesseract", await extractImageTextWithTesseract(image.buffer));
    } catch (tesseractError) {
      try {
        const enhanced = await enhanceImageForLocalOcr(image.buffer);
        return report(options, "tesseract-enhanced", await extractImageTextWithTesseract(enhanced));
      } catch {
        // Keep the first Tesseract error; it describes the original input.
      }
      if (options.allowVisionFallback === false) throw tesseractError;
      try {
        return report(options, "local-vision", await extractImageTextWithVision(image.buffer, image.mimeType));
      } catch (visionError) {
        const cloud = cloudVisionRoute(options);
        if (cloud) {
          try {
            return report(options, "cloud-vision", await extractImageTextWithCloudVision(image.buffer, image.mimeType, cloud));
          } catch (cloudError) {
            throw new Error(`${errorMessage(tesseractError)} AI Vision OCR also failed: ${errorMessage(visionError)} Cloud Vision OCR also failed: ${errorMessage(cloudError)}`);
          }
        }
        throw new Error(`${errorMessage(tesseractError)} AI Vision OCR also failed: ${errorMessage(visionError)}`);
      }
    }
  };

  const task = ocrQueue.then(run, run);
  ocrQueue = task.catch(() => {});
  return task;
}

export type { CloudVisionRoute, ImageOcrOptions };
export { getCanvas, imageMimeTypeFromName, extractImageText, normalizeOcrEngine };
