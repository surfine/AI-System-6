// @ts-check
// Image attachments — one picture object, shared by every surface.
//
// TeachText's Picture Album invented this record first and kept it inside the
// project record. Six surfaces now need the same thing, and base64 on every
// project and scrap would swell the records that must stay quick to load. So
// the picture lives in its own IndexedDB store ("imageAttachments", DB v5),
// keyed by id and indexed by projectId, and each surface refers to it.
//
// The rule that keeps this honest: this module hands a picture to a model and
// returns what came back. It never writes the result anywhere. AI output is
// temporary until the writer saves, clips, or inserts it, so the caller owns
// that decision.

import { activeProjectId, cloudConfig, getLocalModelRequestName, imageAttachments } from "../../app.ts";
import { sendLocalModelTask } from "./chat-messages.ts";
import { exposeDeskGlobals } from "./desk-globals.ts";
import { markDeskDeleted, markDeskDirty } from "./persistence-status.ts";
import { tr } from "./config.ts";

export const IMAGE_ATTACHMENT_ACCEPT = "image/*,.bmp,.jpg,.jpeg,.png,.webp,.heic,.heif";
export const IMAGE_ATTACHMENT_NAME_PATTERN = /\.(bmp|jpe?g|png|webp|heic|heif)$/i;
export const IMAGE_ATTACHMENT_DEFAULT_LIMIT = 48;
export const IMAGE_ATTACHMENT_MODEL_LIMIT = 4;
export const CLIO_IMAGE_ACCEPT = "image/jpeg,image/png,image/gif,image/webp,.jpg,.jpeg,.png,.gif,.webp";
export const CLIO_IMAGE_MAX_PIXELS = 640000;
export const CLIO_IMAGE_LOW_MAX_PIXELS = 512 * 512;
export const CLIO_IMAGE_MAX_EDGE = 8192;
export const CLIO_IMAGE_LOW_MAX_EDGE = 512;
export const CLIO_IMAGE_MAX_INLINE_BYTES = 512 * 1024;
export const CLIO_IMAGE_MAX_SOURCE_BYTES = 64 * 1024 * 1024;
export const CLIO_IMAGE_MAX_REQUEST_BYTES = 200 * 1024 * 1024;
export const CLIO_IMAGE_CHAT_CHAR_BUDGET = 12 * 1024 * 1024;
export const CLIO_IMAGE_PROJECT_CHAR_BUDGET = 48 * 1024 * 1024;

/** One stored picture: the record buildImageAttachments makes and the "imageAttachments" store keeps. */
export interface ImageAttachmentRecord extends DeskRecord {
  id: string;
  projectId: string;
  surface: string;
  name: string;
  alt: string;
  type: string;
  size: number;
  originalDataUrl: string;
  previewDataUrl: string;
  width: number;
  height: number;
  previewWidth: number;
  previewHeight: number;
  previewSize: number;
  createdAt: string;
}

/** A record of the "imageAttachments" store: every writer keys it by id (saveImageAttachments, the IndexedDB keyPath). */
export type StoredImageAttachment = DeskRecord & { id: string };

/** The fields a picture (stored record or ClioTalk input) is read through for a model. */
export interface VisionImageSource {
  previewDataUrl?: string;
  dataUrl?: string;
  originalDataUrl?: string;
  inlineDataUrl?: string;
  fileToken?: string;
  fileExpiresAt?: number;
  name?: string;
}

/** One image part of a user message: a provider file, or an inline data URL. */
export type ModelImageBlock =
  | { type: "file"; file_id: string }
  | { type: "image_url"; image_url: { url: string; detail: string } };

/** A chat message as the image helpers see it: only the role and content are read. */
export interface ImageModelMessage {
  role?: string;
  content?: unknown;
  [field: string]: unknown;
}

/** clioInlineDataUrlParts' answer. */
interface ClioInlineDataUrlParts {
  mimeType: string;
  encoded: string;
  decodedBytes: number;
}

/** A decoded source picture ready to draw, with the way to let it go. */
interface ClioImageDrawable {
  drawable: ImageBitmap | HTMLImageElement;
  width: number;
  height: number;
  release: () => void;
}

/** prepareClioImageInline's answer. */
export interface ClioImageInline {
  inlineDataUrl: string;
  inlineBlob: Blob;
  decodedBytes: number;
  width: number;
  height: number;
  sourceWidth: number;
  sourceHeight: number;
  animated: boolean;
}

/** compressImageAttachmentDataUrl's answer. */
interface CompressedImagePreview {
  previewDataUrl: string;
  width: number;
  height: number;
  previewWidth: number;
  previewHeight: number;
  previewSize: number;
}

/** A ClioTalk image input as it arrives (persisted message, picker, registry); every field is coerced. */
export interface ClioImageInputSource {
  clientId?: unknown;
  id?: unknown;
  name?: unknown;
  type?: unknown;
  size?: unknown;
  width?: unknown;
  height?: unknown;
  inlineDataUrl?: unknown;
  transport?: unknown;
  expiresAt?: unknown;
  attachedAt?: unknown;
  removedAt?: unknown;
  file?: unknown;
  objectUrl?: unknown;
  fileToken?: unknown;
  fileExpiresAt?: unknown;
  fileBytes?: unknown;
  credentialScope?: unknown;
  state?: unknown;
  generation?: unknown;
  animated?: unknown;
  inlineBlob?: unknown;
}

/** normalizeClioImageInput's answer; the runtime fields exist only with `includeRuntime`. */
export interface ClioImageInput {
  clientId: string;
  kind: "image";
  name: string;
  type: string;
  size: number;
  width: number;
  height: number;
  inlineDataUrl: string;
  transport: "file" | "inline";
  expiresAt: string;
  attachedAt: string;
  removedAt: string;
  file?: unknown;
  objectUrl?: string;
  fileToken?: string;
  fileExpiresAt?: number;
  fileBytes?: number;
  credentialScope?: string;
  state?: string;
  generation?: number;
  animated?: boolean;
  inlineBlob?: unknown;
}

export function imageFilesFromList(files: ArrayLike<File>|null|undefined): File[] {
  return Array.from(files || []).filter((file: File) => /^image\//i.test(file?.type || "")
    || IMAGE_ATTACHMENT_NAME_PATTERN.test(file?.name || ""));
}

export function normalizeImageAttachments(attachments: unknown = [], limit: number = IMAGE_ATTACHMENT_DEFAULT_LIMIT): DeskRecord[] {
  return Array.isArray(attachments)
    ? attachments
        .filter((item: DeskRecord | null | undefined) => item && item.id)
        .slice(0, limit)
        .map((item: DeskRecord) => ({ ...item }))
    : [];
}

export function readImageAttachmentFile(file: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result || ""));
    reader.onerror = () => reject(reader.error || new Error("Could not read image."));
    reader.readAsDataURL(file);
  });
}

export function loadImageFromDataUrl(dataUrl: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const image = new Image();
    image.onload = () => resolve(image);
    image.onerror = () => reject(new Error("Could not decode image."));
    image.src = dataUrl;
  });
}

export function clioInlineDataUrlParts(dataUrl: unknown = ""): ClioInlineDataUrlParts | null {
  const match = String(dataUrl || "").match(/^data:(image\/(?:jpeg|png|gif|webp));base64,([a-z0-9+/=\s]+)$/i);
  if (!match) return null;
  const encoded = String(match[2] || "").replace(/\s+/g, "");
  if (!encoded || encoded.length % 4 !== 0
    || !/^(?:[A-Za-z0-9+/]{4})*(?:[A-Za-z0-9+/]{2}==|[A-Za-z0-9+/]{3}=)?$/.test(encoded)) {
    return null;
  }
  const padding = encoded.endsWith("==") ? 2 : encoded.endsWith("=") ? 1 : 0;
  return {
    mimeType: String(match[1] || "").toLowerCase(),
    encoded,
    decodedBytes: Math.max(0, Math.floor((encoded.length * 3) / 4) - padding),
  };
}

export function imageDataUrlDecodedBytes(dataUrl: unknown = ""): number {
  return clioInlineDataUrlParts(dataUrl)?.decodedBytes || 0;
}

export function clioInlineDataUrlMimeType(dataUrl: unknown = ""): string {
  const parts = clioInlineDataUrlParts(dataUrl);
  if (!parts) return "";
  let sample;
  try {
    const decoded = atob(parts.encoded.slice(0, 24));
    sample = Uint8Array.from(decoded, (character: string) => character.charCodeAt(0));
  } catch {
    return "";
  }
  const jpeg = sample.length >= 3 && sample[0] === 0xff && sample[1] === 0xd8 && sample[2] === 0xff;
  const png = sample.length >= 8 && [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]
    .every((byte: number, index: number) => sample[index] === byte);
  const prefix = new TextDecoder("latin1").decode(sample);
  const gif = prefix.startsWith("GIF87a") || prefix.startsWith("GIF89a");
  const webp = prefix.slice(0, 4) === "RIFF" && prefix.slice(8, 12) === "WEBP";
  const detected = jpeg ? "image/jpeg" : png ? "image/png" : gif ? "image/gif" : webp ? "image/webp" : "";
  return detected === parts.mimeType ? detected : "";
}

export function imageDataUrlToBlob(dataUrl: unknown = ""): Blob | null {
  const value = String(dataUrl || "");
  const match = value.match(/^data:([^;,]+);base64,(.+)$/s);
  if (!match) return null;
  const bytes = atob(String(match[2] || ""));
  const data = new Uint8Array(bytes.length);
  for (let index = 0; index < bytes.length; index += 1) data[index] = bytes.charCodeAt(index);
  return new Blob([data], { type: match[1] || "image/jpeg" });
}

export function throwIfClioImageAborted(signal: AbortSignal | null | undefined): void {
  if (signal?.aborted) throw new DOMException("Aborted", "AbortError");
}

export async function yieldForClioImageWork(signal: AbortSignal | null | undefined): Promise<void> {
  throwIfClioImageAborted(signal);
  if (typeof globalThis.scheduler?.yield === "function") {
    await globalThis.scheduler.yield();
  } else if (typeof requestAnimationFrame === "function" && !document.hidden) {
    await new Promise<void>((resolve) => requestAnimationFrame(() => resolve()));
  } else {
    await new Promise<void>((resolve) => setTimeout(resolve, 0));
  }
  throwIfClioImageAborted(signal);
}

export async function loadClioImageDrawable(file: Blob, signal: AbortSignal | null | undefined): Promise<ClioImageDrawable> {
  throwIfClioImageAborted(signal);
  if (typeof createImageBitmap === "function") {
    let bitmap: ImageBitmap | null = null;
    try {
      bitmap = await createImageBitmap(file);
      throwIfClioImageAborted(signal);
      return {
        drawable: bitmap,
        width: Math.max(1, bitmap.width || 1),
        height: Math.max(1, bitmap.height || 1),
        release: () => bitmap?.close?.(),
      };
    } catch (error) {
      bitmap?.close?.();
      if ((error as { name?: unknown } | null | undefined)?.name === "AbortError") throw error;
    }
  }

  const sourceUrl = URL.createObjectURL(file);
  try {
    const image = await loadImageFromDataUrl(sourceUrl);
    throwIfClioImageAborted(signal);
    return {
      drawable: image,
      width: Math.max(1, image.naturalWidth || image.width || 1),
      height: Math.max(1, image.naturalHeight || image.height || 1),
      release() {
        image.src = "";
        URL.revokeObjectURL(sourceUrl);
      },
    };
  } catch (error) {
    URL.revokeObjectURL(sourceUrl);
    throw error;
  }
}

export function createClioImageCanvas(width: number, height: number): OffscreenCanvas | HTMLCanvasElement {
  const canvas = typeof OffscreenCanvas === "function"
    ? new OffscreenCanvas(width, height)
    : document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  return canvas;
}

export async function encodeClioCanvasJpeg(canvas: OffscreenCanvas | HTMLCanvasElement, quality: number): Promise<Blob> {
  if ("convertToBlob" in canvas) {
    return canvas.convertToBlob({ type: "image/jpeg", quality });
  }
  if (typeof canvas.toBlob === "function") {
    return new Promise<Blob>((resolve, reject) => {
      canvas.toBlob((blob: Blob | null) => {
        if (blob) resolve(blob);
        else reject(new Error("clio_image_encode_failed"));
      }, "image/jpeg", quality);
    });
  }
  const dataUrl = canvas.toDataURL("image/jpeg", quality);
  const blob = imageDataUrlToBlob(dataUrl);
  if (!blob) throw new Error("clio_image_encode_failed");
  return blob;
}

export async function clioImageFileLooksAnimated(file: Blob & { name?: string }): Promise<boolean> {
  const type = clioVisionFileType(file);
  if (!/image\/(?:gif|webp)/.test(type)) return false;
  // Preserve every GIF through Files API. Reliably distinguishing a static
  // GIF requires parsing its variable-length sub-block stream; a byte scan can
  // mistake compressed pixels for an image separator and is worse than the
  // small extra upload. WebP declares animation near the container header.
  if (type === "image/gif") return true;
  try {
    const bytes = new Uint8Array(await file.slice(0, 256 * 1024).arrayBuffer());
    const text = new TextDecoder("latin1").decode(bytes);
    return text.includes("ANIM") || text.includes("ANMF");
  } catch {
    return false;
  }
}

export function clioVisionFileType(file: { type?: string; name?: string } | null | undefined): string {
  const declared = String(file?.type || "").toLowerCase().split(";", 1)[0]?.trim() || "";
  if (["image/jpeg", "image/png", "image/gif", "image/webp"].includes(declared)) return declared;
  const name = String(file?.name || "").toLowerCase();
  if (/\.jpe?g$/.test(name)) return "image/jpeg";
  if (/\.png$/.test(name)) return "image/png";
  if (/\.gif$/.test(name)) return "image/gif";
  if (/\.webp$/.test(name)) return "image/webp";
  return "";
}

export function clioVisionImageFilesFromList(files: unknown): Array<{ file: File; type: string }> {
  // Callers hand a FileList or File[]; image-prompt-studio still passes it as `unknown`.
  return [...((files || []) as Iterable<File>)]
    .map((file: File) => ({ file, type: clioVisionFileType(file) }))
    .filter((entry: { file: File; type: string }) => entry.type);
}

export function currentModelSupportsImageInputs(): boolean {
  if (typeof cloudConfig !== "undefined" && cloudConfig?.active) {
    return cloudConfig.provider === "deepseek";
  }
  if (typeof window.AISystem6LocalLMStudio?.models !== "function") return true;
  const modelName = typeof getLocalModelRequestName === "function" ? getLocalModelRequestName() : "";
  const listed: LocalModelEntry[] = window.AISystem6LocalLMStudio.models();
  const current = listed
    .find((model: LocalModelEntry) => model.id === modelName || model.name === modelName);
  return !current || current.vision !== false;
}

/**
 * Produce the one bounded inline copy ClioTalk is allowed to persist. The
 * source File is decoded from an object URL, never promoted to a full-size
 * base64 string. Animated GIF/WebP inputs deliberately become their first
 * rendered frame here; the Files path keeps the original animation instead.
 */
export async function prepareClioImageInline(file: File, options: { detail?: string; signal?: AbortSignal | null } = {}): Promise<ClioImageInline> {
  const maxPixels = options.detail === "low" ? CLIO_IMAGE_LOW_MAX_PIXELS : CLIO_IMAGE_MAX_PIXELS;
  const maxEdge = options.detail === "low" ? CLIO_IMAGE_LOW_MAX_EDGE : CLIO_IMAGE_MAX_EDGE;
  const signal = options.signal || null;
  const animationPromise = clioImageFileLooksAnimated(file);
  const source = await loadClioImageDrawable(file, signal);
  let canvas: OffscreenCanvas | HTMLCanvasElement | null = null;
  try {
    const sourceWidth = source.width;
    const sourceHeight = source.height;
    const sourcePixels = sourceWidth * sourceHeight;
    let scale = Math.min(
      1,
      Math.sqrt(maxPixels / Math.max(1, sourcePixels)),
      maxEdge / Math.max(sourceWidth, sourceHeight)
    );
    let width = Math.max(1, Math.floor(sourceWidth * scale));
    let height = Math.max(1, Math.floor(sourceHeight * scale));
    canvas = createClioImageCanvas(width, height);
    const qualities = [0.82, 0.64, 0.46];
    let inlineBlob: Blob | null = null;

    for (let pass = 0; pass < 6; pass += 1) {
      await yieldForClioImageWork(signal);
      canvas.width = width;
      canvas.height = height;
      const context = canvas.getContext("2d", { alpha: false });
      if (!context) throw new Error("clio_image_canvas_unavailable");
      context.fillStyle = "#ffffff";
      context.fillRect(0, 0, width, height);
      context.drawImage(source.drawable, 0, 0, width, height);
      for (const quality of qualities) {
        throwIfClioImageAborted(signal);
        inlineBlob = await encodeClioCanvasJpeg(canvas, quality);
        if (inlineBlob.size <= CLIO_IMAGE_MAX_INLINE_BYTES) break;
      }
      if (inlineBlob && inlineBlob.size <= CLIO_IMAGE_MAX_INLINE_BYTES) break;
      const sizeRatio = Math.sqrt(CLIO_IMAGE_MAX_INLINE_BYTES / Math.max(1, inlineBlob?.size || 1));
      scale *= Math.max(0.5, Math.min(0.82, sizeRatio * 0.94));
      width = Math.max(1, Math.floor(sourceWidth * scale));
      height = Math.max(1, Math.floor(sourceHeight * scale));
    }

    if (!inlineBlob || inlineBlob.size > CLIO_IMAGE_MAX_INLINE_BYTES) {
      throw new Error("clio_image_inline_too_large");
    }
    throwIfClioImageAborted(signal);
    const inlineDataUrl = await readImageAttachmentFile(inlineBlob);
    return {
      inlineDataUrl,
      inlineBlob,
      decodedBytes: inlineBlob.size,
      width,
      height,
      sourceWidth,
      sourceHeight,
      animated: await animationPromise,
    };
  } finally {
    source.release();
    if (canvas) {
      canvas.width = 1;
      canvas.height = 1;
    }
  }
}

export async function compressImageAttachmentDataUrl(dataUrl: string, maxEdge: number = 960): Promise<CompressedImagePreview> {
  const image = await loadImageFromDataUrl(dataUrl);
  const width = image.naturalWidth || image.width || 1;
  const height = image.naturalHeight || image.height || 1;
  const scale = Math.min(1, maxEdge / Math.max(width, height));
  const previewWidth = Math.max(1, Math.round(width * scale));
  const previewHeight = Math.max(1, Math.round(height * scale));

  const canvas = document.createElement("canvas");
  canvas.width = previewWidth;
  canvas.height = previewHeight;
  const context = canvas.getContext("2d");
  if (!context) throw new Error("image_canvas_unavailable");
  context.fillStyle = "#ffffff";
  context.fillRect(0, 0, previewWidth, previewHeight);
  context.drawImage(image, 0, 0, previewWidth, previewHeight);
  const previewDataUrl = canvas.toDataURL("image/jpeg", 0.72);
  return {
    previewDataUrl,
    width,
    height,
    previewWidth,
    previewHeight,
    previewSize: Math.ceil((previewDataUrl.length * 3) / 4),
  };
}

/**
 * Build attachment records from picked or dropped files. Returns the records;
 * storing them is `saveImageAttachments`, so a caller can preview first.
 *
 */
export async function buildImageAttachments(files: ArrayLike<File>, options: { projectId?: string; surface?: string; limit?: number; maxEdge?: number; } = {}): Promise<ImageAttachmentRecord[]> {
  const incoming = imageFilesFromList(files);
  const limit = Number.isFinite(options.limit) ? Number(options.limit) : IMAGE_ATTACHMENT_DEFAULT_LIMIT;
  const selected = incoming.slice(0, Math.max(0, limit));
  const now = new Date().toISOString();
  const built: ImageAttachmentRecord[] = [];

  for (const file of selected) {
    const originalDataUrl = await readImageAttachmentFile(file);
    let compressed;
    try {
      compressed = await compressImageAttachmentDataUrl(originalDataUrl, options.maxEdge || 960);
    } catch {
      compressed = {
        previewDataUrl: originalDataUrl,
        width: 0,
        height: 0,
        previewWidth: 0,
        previewHeight: 0,
        previewSize: Math.ceil((originalDataUrl.length * 3) / 4),
      };
    }
    const label = file.name || (typeof tr === "function" ? tr("image_attachment") : "Image");
    built.push({
      id: crypto.randomUUID(),
      projectId: String(options.projectId || ""),
      surface: String(options.surface || "teachtext"),
      name: label,
      alt: label.replace(/\.[^.]+$/, ""),
      type: file.type || "image/*",
      size: file.size || 0,
      originalDataUrl,
      previewDataUrl: compressed.previewDataUrl,
      width: compressed.width,
      height: compressed.height,
      previewWidth: compressed.previewWidth,
      previewHeight: compressed.previewHeight,
      previewSize: compressed.previewSize,
      createdAt: now,
    });
  }
  return built;
}

/**
 * Newest first, which is the order every surface displays.
 *
 * Staged pictures (an editor's working material, app/core/edit-assets.js) are
 * left out unless asked for, and so are the layers of a layered sketch
 * (`includeParts`): the picture other apps see is its composite.
 */
export function imageAttachmentsForProject(projectId: string, options: { surface?: string; limit?: number; includeStaged?: boolean; includeParts?: boolean; } = {}): StoredImageAttachment[] {
  const id = String(projectId || "");
  if (!id) return [];
  const surface = options.surface ? String(options.surface) : "";
  // The filter checks no id type. Store writers mint string ids (buildImageAttachments);
  // a migrated legacy record keeps the id it had, so the string id is the
  // writers' contract that callers already rely on, not a runtime guarantee.
  return (imageAttachments
    .filter((item: DeskRecord) => item && item.projectId === id && (!surface || item.surface === surface) && (item.status !== "staged" || options.includeStaged)
      // A layered sketch is its composite here; its layers are parts of it.
      && (options.includeParts || !(["sketch-layer", "sketch-tracing", "cutout-mask"] as readonly unknown[]).includes(item.role)))
    .sort((left: DeskRecord, right: DeskRecord) => String(right.createdAt || "").localeCompare(String(left.createdAt || "")))
    .slice(0, Number.isFinite(options.limit) ? Number(options.limit) : IMAGE_ATTACHMENT_DEFAULT_LIMIT)) as StoredImageAttachment[];
}

export function imageAttachmentById(id: string): StoredImageAttachment|null {
  const key = String(id || "");
  return key ? imageAttachments.find((item: DeskRecord): item is StoredImageAttachment => !!item && item.id === key) || null : null;
}

export function saveImageAttachments(records: DeskRecord[]): void {
  (Array.isArray(records) ? records : []).forEach((record: DeskRecord) => {
    if (!record || !record.id) return;
    const index = imageAttachments.findIndex((item: DeskRecord) => item && item.id === record.id);
    if (index >= 0) imageAttachments.splice(index, 1, record);
    else imageAttachments.unshift(record);
    // Pictures are their own collection, and saving one twice replaces a
    // record that is already on disk. Say which record moved, so a save plan
    // that trusts the writers instead of scanning every record still carries
    // it - the same reason every other collection's writers report.
    markDeskDirty("imageAttachments", record.id);
  });
}

export function removeImageAttachment(id: string): boolean {
  const index = imageAttachments.findIndex((item: DeskRecord) => item && item.id === String(id || ""));
  if (index < 0) return false;
  imageAttachments.splice(index, 1);
  markDeskDeleted("imageAttachments", id);
  return true;
}

/**
 * Move an older project's inline album into the store. Idempotent: records are
 * matched by id, so replaying a restored backup cannot duplicate a picture.
 *
 * how many records moved
 */
export function migrateLegacyProjectImageAttachments(project: DeskRecord | null | undefined): number {
  if (!project || !Array.isArray(project.imageAttachments) || !project.imageAttachments.length) return 0;
  const moved = normalizeImageAttachments(project.imageAttachments).map((record: DeskRecord) => ({
    ...record,
    projectId: record.projectId || project.id,
    surface: record.surface || "teachtext",
  }));
  saveImageAttachments(moved);
  delete project.imageAttachments;
  return moved.length;
}

export function imageAttachmentVisionDataUrl(attachment: VisionImageSource | null | undefined): string {
  return attachment?.previewDataUrl || attachment?.dataUrl || attachment?.originalDataUrl || "";
}

export function normalizeClioImageInput(input: ClioImageInputSource = {}, options: { includeRuntime?: boolean } = {}): ClioImageInput | null {
  const inlineDataUrl = typeof input.inlineDataUrl === "string" ? input.inlineDataUrl : "";
  const decodedBytes = imageDataUrlDecodedBytes(inlineDataUrl);
  if (inlineDataUrl && (!clioInlineDataUrlMimeType(inlineDataUrl) || decodedBytes > CLIO_IMAGE_MAX_INLINE_BYTES)) {
    return null;
  }
  const clientId = String(input.clientId || input.id || "").trim();
  if (!clientId) return null;
  const normalized: ClioImageInput = {
    clientId,
    kind: "image",
    name: String(input.name || "").slice(0, 512),
    type: String(input.type || "image/jpeg").slice(0, 128),
    size: Math.max(0, Number(input.size || 0) || 0),
    width: Math.max(0, Number(input.width || 0) || 0),
    height: Math.max(0, Number(input.height || 0) || 0),
    inlineDataUrl,
    transport: input.transport === "file" ? "file" : "inline",
    expiresAt: String(input.expiresAt || ""),
    attachedAt: String(input.attachedAt || ""),
    removedAt: String(input.removedAt || ""),
  };
  if (options.includeRuntime === true) {
    // These fields are request-only. No persistence caller is allowed to opt
    // into them; the explicit option exists only for the in-memory registry.
    normalized.file = input.file || null;
    normalized.objectUrl = String(input.objectUrl || "");
    normalized.fileToken = String(input.fileToken || "");
    normalized.fileExpiresAt = Number(input.fileExpiresAt || 0) || 0;
    normalized.fileBytes = Math.max(0, Number(input.fileBytes || 0) || 0);
    normalized.credentialScope = String(input.credentialScope || "");
    normalized.state = String(input.state || "pending");
    normalized.generation = Number(input.generation || 0) || 0;
    normalized.animated = input.animated === true;
    normalized.inlineBlob = input.inlineBlob || null;
  }
  return normalized;
}

export function normalizeClioImageInputs(inputs: unknown = [], options: { includeRuntime?: boolean } = {}): ClioImageInput[] {
  const seen = new Set<string>();
  const result: ClioImageInput[] = [];
  for (const input of Array.isArray(inputs) ? inputs : []) {
    const normalized = normalizeClioImageInput(input, options);
    if (!normalized || seen.has(normalized.clientId)) continue;
    seen.add(normalized.clientId);
    result.push(normalized);
    if (result.length >= IMAGE_ATTACHMENT_MODEL_LIMIT) break;
  }
  return result;
}

export function attachmentsAsImageBlocks(attachments: readonly (VisionImageSource | null | undefined)[], options: { limit?: number; } = {}): ModelImageBlock[] {
  const limit = Number.isFinite(options.limit) ? Number(options.limit) : IMAGE_ATTACHMENT_MODEL_LIMIT;
  return (Array.isArray(attachments) ? attachments : [])
    .slice(0, Math.max(0, limit))
    .map((attachment: VisionImageSource | null | undefined): ModelImageBlock | null => {
      if (attachment?.fileToken && Number(attachment.fileExpiresAt || 0) > Date.now()) {
        return { type: "file", file_id: String(attachment.fileToken) };
      }
      const url = attachment?.inlineDataUrl || imageAttachmentVisionDataUrl(attachment);
      return url ? { type: "image_url", image_url: { url, detail: "original" } } : null;
    })
    .filter((block): block is ModelImageBlock => Boolean(block));
}

/**
 * Append image blocks to the last user message. This is the one integration
 * point every surface uses: the payload then carries image content, and
 * fetchModelPayload routes it to the cloud vision model on its own.
 *
 * The provider rejects images in system or assistant messages, so they only
 * ever ride in a user message.
 *
 * the same array, for chaining
 */
export function attachImagesToModelMessages(messages: ImageModelMessage[], attachments: readonly (VisionImageSource | null | undefined)[], options: { limit?: number; } = {}): ImageModelMessage[] {
  if (!Array.isArray(messages) || !messages.length) return messages;
  const blocks = attachmentsAsImageBlocks(attachments, options);
  if (!blocks.length) return messages;

  for (let index = messages.length - 1; index >= 0; index -= 1) {
    const message = messages[index];
    if (!message || message.role !== "user") continue;
    const existing = Array.isArray(message.content)
      ? message.content
      : [{ type: "text", text: String(message.content || "") }];
    messages[index] = { ...message, content: [...existing, ...blocks] };
    return messages;
  }
  return messages;
}

/**
 * Read one picture with the current model. Returns the text; stores nothing.
 *
 */
export async function analyzeImageAttachment(attachment: (VisionImageSource & { name?: unknown }) | null | undefined, options: { mode?: string; modelName?: string; taskKind?: string; signal?: AbortSignal|null; } = {}): Promise<{ text: string; model: string; mode: string; updatedAt: string; }> {
  const dataUrl = imageAttachmentVisionDataUrl(attachment);
  if (!dataUrl) throw new Error("image_vision_no_preview");
  const mode = String(options.mode || "writing-context");
  const taskKind = options.taskKind
    || (mode === "ocr" ? "extract-vision-ocr" : "extract-vision-writing-context");
  const model = String(options.modelName || "");

  const result = await sendLocalModelTask({
    payload: {
      model,
      messages: window.AISystem6ModelTaskRuntime.buildVisionMessages({
        projectId: activeProjectId,
        mode,
        name: attachment?.name || "",
        dataUrl,
      }),
      temperature: 0.2,
      max_tokens: mode === "ocr" ? 1400 : 900,
      stream: false,
      ai_system6_task_kind: taskKind,
    },
    signal: options.signal || null,
    taskKind,
    streamPreference: "json",
  });

  return {
    text: String(result?.text || "").trim(),
    model: String(result?.model || model),
    mode,
    updatedAt: new Date().toISOString(),
  };
}

/**
 * One provenance line, so no surface can imply a picture was read when it was
 * not. The model id is stated, because a reader deserves to know which model
 * looked at their image.
 *
 */
export function imageAttachmentEvidenceMarkdown(attachment: { name?: unknown } | null | undefined, options: { mode?: string; model?: string; } = {}): string {
  const name = attachment?.name || (typeof tr === "function" ? tr("image_attachment") : "Image");
  const model = String(options.model || "").trim();
  const label = options.mode === "ocr"
    ? (typeof tr === "function" ? tr("image_vision_ocr_title", name) : `Text in ${name}`)
    : (typeof tr === "function" ? tr("image_vision_notes_title", name) : `Notes on ${name}`);
  return model ? `${label} — ${model}` : label;
}


// Read by code outside the module graph (islands bundles, vendor and head
// scripts, Swift shells, lazy presence checks).
exposeDeskGlobals({
  get CLIO_IMAGE_ACCEPT() { return CLIO_IMAGE_ACCEPT; },
  get IMAGE_ATTACHMENT_ACCEPT() { return IMAGE_ATTACHMENT_ACCEPT; },
  get analyzeImageAttachment() { return analyzeImageAttachment; },
  get attachImagesToModelMessages() { return attachImagesToModelMessages; },
  get buildImageAttachments() { return buildImageAttachments; },
  get imageAttachmentById() { return imageAttachmentById; },
  get imageAttachmentVisionDataUrl() { return imageAttachmentVisionDataUrl; },
  get imageAttachmentsForProject() { return imageAttachmentsForProject; },
  get imageFilesFromList() { return imageFilesFromList; },
  get loadImageFromDataUrl() { return loadImageFromDataUrl; },
  get removeImageAttachment() { return removeImageAttachment; },
  get saveImageAttachments() { return saveImageAttachments; },
});
