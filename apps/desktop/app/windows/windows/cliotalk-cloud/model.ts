// The ClioTalk cloud provider model (stack plan P3).
// The segmenter strips C0 controls and path separators from names by design.
// biome-ignore-all lint/suspicious/noControlCharactersInRegex: see above.

export const OFFICE_FORMATS = { docx: 1, xlsx: 1, pptx: 1 };

export const TERMINAL = { done: 1, stopped: 1, error: 1, discarded: 1 };

export interface CloudUploadEntry {
  fileId: string;
  kind: "text" | "office";
  format: string;
  folderId: string | null;
  name: string | undefined;
  addedExtension: boolean;
  sha256: string;
}

export interface CloudRunIndexEntry {
  projectId: string;
  entries: Record<string, CloudUploadEntry>;
}

export interface CloudFolderNode {
  id?: string;
  name?: string;
  parentId?: string | null;
  projectId?: string;
  createdAt?: string;
}

export interface CloudError extends Error {
  code: string;
  status?: number;
  retryAfter?: number;
}

/** runId → { projectId, entries: { [path]: entry } } for applying later. */
export const runIndex = new Map<string, CloudRunIndexEntry>();

// ---- This page's memory of its runs ---------------------------------------
//
// The server keeps no put-back state and the sandbox is removed 20 minutes
// after a run ends, so what survives a reload is what this page remembers:
// the ticked files, each run's upload entries, the paths already put back,
// the proposal decisions, and whether a run had not ended yet. sessionStorage
// holds exactly that — it lasts the reload and dies with the tab, which is
// the same lifetime the server's workspace already has.

export const RUNS_KEY = "ai-system6-agent-cloud-runs";

export const MOST_RUNS_REMEMBERED = 6;

export function cloudError(code: string, message?: string, extra?: Record<string, unknown>): CloudError {
  const error = new Error(message || code) as CloudError;
  error.code = code;
  if (extra) Object.assign(error, extra);
  return error;
}

export async function json<T = Record<string, unknown>>(response: Response): Promise<T> {
  let body: Record<string, unknown> | null = null;
  try {
    body = (await response.json()) as Record<string, unknown> | null;
  } catch {
    body = null;
  }
  if (!response.ok) {
    throw cloudError(
      String(body?.code || `http_${response.status}`),
      String(body?.error || response.statusText || "Request failed"),
      {
        status: response.status,
        retryAfter: Number(response.headers?.get?.("Retry-After")) || 0,
      },
    );
  }
  return body as T;
}

// Lazy: the desk-islands bundle evaluates this module for every window that
// loads it, where the classic file built these only when the cloud module
// loaded; a VM that loads the bundle may have no TextEncoder / TextDecoder.
// decode() is called without { stream }, so a fresh decoder per call reads the
// same as the classic file's single one.
export const encoder = { encode: (input?: string) => new TextEncoder().encode(input) };

export const decoder = { decode: (input?: AllowSharedBufferSource) => new TextDecoder().decode(input) };

export function segment(name: unknown): string {
  const clean = String(name || "")
    .replace(/[/\\\u0000-\u001f]/g, "-")
    .trim();
  return clean && clean !== "." && clean !== ".." ? clean.slice(0, 120) : "untitled";
}

export function folderPath(folderId: unknown, folders: ReadonlyArray<CloudFolderNode | null | undefined>): string[] {
  const parts: string[] = [];
  const seen = new Set<string | undefined>();
  let current = folders.find((folder) => folder && folder.id === folderId) ?? null;
  while (current && !seen.has(current.id) && parts.length < 16) {
    seen.add(current.id);
    parts.unshift(segment(current.name));
    current = current.parentId ? (folders.find((folder) => folder && folder.id === current?.parentId) ?? null) : null;
  }
  return parts;
}

export function hasExtension(name: unknown): boolean {
  return /\.[A-Za-z0-9]{1,8}$/.test(String(name || ""));
}
