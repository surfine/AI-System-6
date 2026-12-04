import { chatFiles, chatFolders } from "../../../../app.ts";
import {
  type CloudFolderNode,
  type CloudUploadEntry,
  cloudError,
  decoder,
  encoder,
  folderPath,
  hasExtension,
  json,
  MOST_RUNS_REMEMBERED,
  OFFICE_FORMATS,
  RUNS_KEY,
  runIndex,
  segment,
  TERMINAL,
} from "./model.ts";

interface CloudRunRecord {
  runId: string;
  projectId: string;
  entries: Record<string, CloudUploadEntry>;
  fileIds: string[];
  model: string;
  applied: string[];
  decisions: unknown[];
  pending: number;
  ended: boolean;
  [field: string]: unknown;
}

interface CloudSavedState {
  runs?: CloudRunRecord[];
  picks?: unknown[];
  [field: string]: unknown;
}

interface CloudUploadFile {
  path: string;
  encoding: "utf8" | "base64";
  content: string;
  sha256: string;
  id: string;
}

interface CloudSkippedItem {
  id: string | undefined;
  reason: string;
}

interface CloudEventPayload {
  type: string;
  seq: number;
  data: Record<string, unknown>;
}

interface CloudChangeItem {
  path?: string;
  kind?: string;
  content?: string;
  contentBase64?: string;
  sha256?: string;
  baseSha256?: string;
  binary?: boolean;
}

interface CloudProjectDraft {
  chatFiles: ChatFileRecord[];
  chatFolders: CloudFolderNode[];
}

interface CloudNativeBinariesApi {
  readDocumentBytes(id: unknown): Promise<{ bytes?: Uint8Array | ArrayLike<number>; sha256?: string } | null>;
  openProjectDocument(fileId: string): Promise<unknown>;
  projectHandle(fileId: string): unknown;
  writeProjectBytes(handle: unknown, bytes: Uint8Array): Promise<unknown>;
  createProjectDocument(input: {
    projectId: string;
    name: string;
    folderId: string | null;
    format: string;
    bytes: Uint8Array;
  }): Promise<{ id?: string } | null>;
}

interface CloudProjectsStore {
  files?(): ChatFileRecord[];
  folders?(): CloudFolderNode[];
  commit(mutate: (draft: CloudProjectDraft) => void): Promise<unknown>;
}

interface CloudAppliedChange {
  path: string;
  kind: "modified" | "added";
  fileId: string;
}

interface CloudApplyResult {
  applied: CloudAppliedChange[];
  conflicts: Array<{ path: string; reason: string }>;
  skipped: Array<{ path: string; reason: string }>;
  pendingDeletes: string[];
}

type CloudTextWrite =
  | { rel: string; kind: "modified"; fileId: string; body: string }
  | { rel: string; kind: "added"; dir: string[]; name: string; body: string };

type CloudOfficeWrite =
  | { rel: string; kind: "modified"; fileId: string; bytes: Uint8Array }
  | { rel: string; kind: "added"; dir: string[]; name: string; format: string; bytes: Uint8Array };

function cloudStateStores(): ({ projects?: CloudProjectsStore } & typeof window.AISystem6StateStores) | undefined {
  return window.AISystem6StateStores as
    | ({ projects?: CloudProjectsStore } & typeof window.AISystem6StateStores)
    | undefined;
}

function cloudNativeBinaries(): (CloudNativeBinariesApi & typeof window.AISystem6NativeBinaries) | undefined {
  return window.AISystem6NativeBinaries as (CloudNativeBinariesApi & typeof window.AISystem6NativeBinaries) | undefined;
}

function savedState(): CloudSavedState {
  try {
    const parsed: unknown = JSON.parse(window.sessionStorage.getItem(RUNS_KEY) || "{}");
    return parsed && typeof parsed === "object" && !Array.isArray(parsed) ? (parsed as CloudSavedState) : {};
  } catch {
    return {};
  }
}

function writeSavedState(state: CloudSavedState): void {
  try {
    window.sessionStorage.setItem(RUNS_KEY, JSON.stringify(state));
  } catch {
    /* full or absent: the run still works, only the reload loses it */
  }
}

function savedRuns(): CloudRunRecord[] {
  const runs = savedState().runs;
  return (Array.isArray(runs) ? runs : []).filter((run): run is CloudRunRecord =>
    Boolean(run && typeof run.runId === "string"),
  );
}

function saveRunRecord(record: CloudRunRecord): void {
  const runs = savedRuns().filter((run) => run.runId !== record.runId);
  runs.push(record);
  while (runs.length > MOST_RUNS_REMEMBERED) {
    // Drop the oldest finished record first; a working run is never the one
    // to forget (and only one can exist per session on the server anyway).
    const oldestEnded = runs.findIndex((run) => run.ended);
    runs.splice(oldestEnded >= 0 ? oldestEnded : 0, 1);
  }
  writeSavedState({ ...savedState(), runs });
}

/** The agent UI folds its own fields in (pending, applied, decisions, …). */

function noteRunState(runId: string, patch: Partial<CloudRunRecord>): void {
  const current = savedRuns().find((run) => run.runId === runId);
  if (current) saveRunRecord({ ...current, ...patch, runId });
}

function forgetRun(runId: string): void {
  writeSavedState({ ...savedState(), runs: savedRuns().filter((run) => run.runId !== runId) });
}

function service(input: Record<string, unknown>): Promise<Response> {
  const requestService = window.AISystem6Capabilities?.requestService;
  if (!requestService) throw cloudError("capabilities_unavailable", "Cloud service capability is unavailable.");
  return requestService<Response>("agent.cloud", input);
}

async function sha256Hex(bytes: Uint8Array): Promise<string> {
  const digest = await window.crypto.subtle.digest("SHA-256", bytes as BufferSource);
  return Array.from(new Uint8Array(digest), (b) => b.toString(16).padStart(2, "0")).join("");
}

function bytesToBase64(bytes: Uint8Array): string {
  let binary = "";
  for (let index = 0; index < bytes.length; index += 0x8000) {
    binary += String.fromCharCode(...bytes.subarray(index, index + 0x8000));
  }
  return window.btoa(binary);
}

function base64ToBytes(text: unknown): Uint8Array {
  const binary = window.atob(String(text || ""));
  const bytes = new Uint8Array(binary.length);
  for (let index = 0; index < binary.length; index += 1) bytes[index] = binary.charCodeAt(index);
  return bytes;
}

function liveFiles(): ChatFileRecord[] {
  return cloudStateStores()?.projects?.files?.() || (typeof chatFiles !== "undefined" ? chatFiles : []);
}

function liveFolders(): CloudFolderNode[] {
  return (
    cloudStateStores()?.projects?.folders?.() ||
    (typeof chatFolders !== "undefined" ? (chatFolders as CloudFolderNode[]) : [])
  );
}

/**
 * The bundle for the ticked items. Only text and Office project files can
 * travel; anything else is listed in `skipped`.
 */
async function buildUploadBundle(fileIds: ReadonlyArray<unknown>, options: { projectId?: string } = {}) {
  const wanted = new Set((fileIds || []).map(String));
  const folders = liveFolders();

  const files: CloudUploadFile[] = [];

  const entries: Record<string, CloudUploadEntry> = {};

  const skipped: CloudSkippedItem[] = [];
  const taken = new Set<string>();
  let projectId = String(options.projectId || "");
  for (const item of liveFiles()) {
    if (!item || !wanted.has(String(item.id))) continue;
    if (projectId && item.projectId !== projectId) {
      skipped.push({ id: item.id, reason: "other-project" });
      continue;
    }
    projectId = projectId || String(item.projectId || "");
    let bytes: Uint8Array;
    let kind: "text" | "office";
    let format = "";
    const binaries = cloudNativeBinaries();
    if (item.type === "text") {
      bytes = encoder.encode(String(item.body || ""));
      kind = "text";
    } else if (
      item.type === "office" &&
      typeof item.format === "string" &&
      (OFFICE_FORMATS as Record<string, number>)[item.format] &&
      binaries?.readDocumentBytes
    ) {
      const row = await binaries.readDocumentBytes(item.nativeDocumentId);
      if (!row?.bytes) {
        skipped.push({ id: item.id, reason: "bytes-missing" });
        continue;
      }
      bytes = row.bytes instanceof Uint8Array ? row.bytes : new Uint8Array(row.bytes);
      kind = "office";
      format = item.format;
    } else {
      skipped.push({ id: item.id, reason: "unsupported-type" });
      continue;
    }
    let name = segment(item.name);
    if (kind === "text" && !hasExtension(name)) name += ".md";
    if (kind === "office" && !name.toLowerCase().endsWith(`.${format}`)) name += `.${format}`;
    const dir = folderPath(item.folderId, folders);
    let rel = [...dir, name].join("/");
    for (let index = 2; taken.has(rel.toLowerCase()); index += 1) {
      rel = [...dir, name.replace(/(\.[^.]+)?$/, ` ${index}$1`)].join("/");
    }
    taken.add(rel.toLowerCase());
    const digest = await sha256Hex(bytes);
    files.push(
      kind === "text"
        ? { path: rel, encoding: "utf8", content: decoder.decode(bytes), sha256: digest, id: String(item.id) }
        : { path: rel, encoding: "base64", content: bytesToBase64(bytes), sha256: digest, id: String(item.id) },
    );
    entries[rel] = {
      fileId: String(item.id),
      kind,
      format,
      folderId: typeof item.folderId === "string" ? item.folderId : null,
      name: item.name,
      addedExtension: name !== segment(item.name),
      sha256: digest,
    };
  }
  return {
    projectId,
    files,
    entries,
    skipped,
    bytes: files.reduce(
      (sum, file) =>
        sum +
        (file.encoding === "base64" ? Math.floor((file.content.length * 3) / 4) : encoder.encode(file.content).length),
      0,
    ),
  };
}

/** Is cloud agent mode served here, and with what caps? Never opens a dialog. */
async function available(): Promise<Record<string, unknown>> {
  const capabilities = await window.AISystem6PublicAccess?.getCapabilities?.().catch(() => null);
  if (!capabilities?.features?.agent_cloud) return { available: false, reason: "not_served" };
  if (capabilities.public_deployment && !window.AISystem6PublicAccess?.hasSession?.()) {
    return { available: true, reason: "verification_required", shared: !!capabilities.features.cloud_shared };
  }
  try {
    return await json(await service({ op: "status" }));
  } catch (error) {
    return { available: false, reason: (error as { code?: string } | null)?.code || "status_failed" };
  }
}

/**
 * Start a run over the ticked items.
 */
// A missing Turnstile session is handled by public-access.js's fetch guard:
// a 401 verification_required opens the check and retries the request.

async function start(
  input: { fileIds?: ReadonlyArray<unknown>; prompt?: string; model?: string; key?: string; projectId?: string } = {},
) {
  const bundle = await buildUploadBundle(input.fileIds || [], input.projectId ? { projectId: input.projectId } : {});

  const body: { prompt: string; files: CloudUploadFile[]; model?: string; key?: string } = {
    prompt: String(input.prompt || ""),
    files: bundle.files,
  };
  if (input.model) body.model = String(input.model);
  if (input.key) body.key = String(input.key);
  const run = await json<{ runId: string; [field: string]: unknown }>(await service({ op: "start", body }));
  runIndex.set(run.runId, { projectId: bundle.projectId, entries: bundle.entries });
  // The key never reaches this record; it lives in the request only.
  saveRunRecord({
    runId: run.runId,
    projectId: bundle.projectId,
    entries: bundle.entries,
    fileIds: (input.fileIds || []).map(String),
    model: String(input.model || ""),
    applied: [],
    decisions: [],
    pending: 0,
    ended: false,
  });
  return { ...run, skipped: bundle.skipped };
}

/**
 * Follow a run's events. Resolves with the last seq when the stream closes
 * (a terminal status closes it); call again with `after` to resume.
 */
async function events(
  runId: string,
  onEvent: (event: CloudEventPayload) => void,
  options: { after?: number; signal?: AbortSignal } = {},
): Promise<number> {
  const response = await service({ op: "events", runId, after: options.after || 0, signal: options.signal });
  if (!response.ok) await json(response);
  if (!response.body) return Number(options.after) || 0;
  const reader = response.body.getReader();
  const textDecoder = new TextDecoder();
  let buffer = "";
  let last = Number(options.after) || 0;
  let terminal = false;
  while (!terminal) {
    const { value, done } = await reader.read();
    if (done) break;
    buffer += textDecoder.decode(value, { stream: true });
    for (let split = buffer.indexOf("\n\n"); split >= 0; split = buffer.indexOf("\n\n")) {
      const block = buffer.slice(0, split);
      buffer = buffer.slice(split + 2);
      let type = "message";
      let data = "";
      for (const line of block.split("\n")) {
        if (line.startsWith("event:")) type = line.slice(6).trim();
        else if (line.startsWith("data:")) data += line.slice(5).trim();
      }
      if (!data) continue;
      let parsed: Record<string, unknown>;
      try {
        parsed = JSON.parse(data) as Record<string, unknown>;
      } catch {
        continue;
      }
      last = Math.max(last, Number(parsed.seq) || 0);
      onEvent({ type, seq: Number(parsed.seq) || 0, data: parsed });
      if (type === "status" && (TERMINAL as Record<string, number>)[String(parsed.state || "")]) terminal = true;
    }
  }
  try {
    reader.cancel();
  } catch {
    /* already closed */
  }
  // A terminal status is the run's end as this page knows it; a stream that
  // merely dropped leaves the record open, so a reload can rejoin.
  if (terminal) noteRunState(runId, { ended: true });
  return last;
}

async function stop(runId: string): Promise<Record<string, unknown>> {
  return json(await service({ op: "stop", runId }));
}

async function changes(runId: string): Promise<Record<string, unknown>> {
  return json(await service({ op: "changes", runId }));
}

async function discard(runId: string): Promise<Record<string, unknown>> {
  const result = await json(await service({ op: "discard", runId }));
  runIndex.delete(runId);
  forgetRun(runId);
  return result;
}

function changeBytes(change: CloudChangeItem): Uint8Array {
  if (typeof change.contentBase64 === "string") return base64ToBytes(change.contentBase64);
  return encoder.encode(String(change.content ?? ""));
}

function resolveFolder(draft: CloudProjectDraft, projectId: string, dirParts: ReadonlyArray<string>): string | null {
  let parentId: string | null = null;
  for (const part of dirParts) {
    let folder = draft.chatFolders.find(
      (candidate) =>
        candidate &&
        candidate.projectId === projectId &&
        (candidate.parentId || null) === parentId &&
        segment(candidate.name) === part,
    );
    if (!folder) {
      folder = { id: window.crypto.randomUUID(), projectId, name: part, parentId, createdAt: new Date().toISOString() };
      draft.chatFolders.push(folder);
    }
    parentId = folder.id || null;
  }
  return parentId;
}

/**
 * Write accepted changes back to the Project Hard Disk.
 */
async function applyCloudChanges(
  list: ReadonlyArray<CloudChangeItem> | null | undefined,
  options: {
    runId?: string;
    projectId?: string;
    entries?: Record<string, CloudUploadEntry>;
    paths?: ReadonlyArray<string>;
    overwriteConflicts?: ReadonlyArray<string>;
  } = {},
): Promise<CloudApplyResult> {
  const index = options.runId ? runIndex.get(options.runId) : undefined;
  const entries = options.entries || index?.entries || {};
  const projectId = String(options.projectId || index?.projectId || "");
  const accepted = options.paths ? new Set(options.paths) : null;
  const overwrite = new Set(options.overwriteConflicts || []);

  const result: CloudApplyResult = { applied: [], conflicts: [], skipped: [], pendingDeletes: [] };
  const files = liveFiles();
  const binaries = cloudNativeBinaries();

  const textWrites: CloudTextWrite[] = [];

  const officeWrites: CloudOfficeWrite[] = [];

  for (const change of Array.isArray(list) ? list : []) {
    const rel = String(change?.path || "");
    if (!rel || (accepted && !accepted.has(rel))) continue;
    const entry = entries[rel] || null;
    if (change.kind === "deleted") {
      result.pendingDeletes.push(rel);
      continue;
    }
    const bytes = changeBytes(change);
    if (change.sha256 && (await sha256Hex(bytes)) !== change.sha256) {
      result.skipped.push({ path: rel, reason: "corrupt" });
      continue;
    }
    if (change.kind === "modified") {
      const item = entry ? files.find((file) => file && String(file.id) === entry.fileId) : null;
      if (!entry || !item) {
        result.conflicts.push({ path: rel, reason: entry ? "deleted-since-upload" : "not-uploaded" });
        continue;
      }
      let current = "";
      if (entry.kind === "text") current = await sha256Hex(encoder.encode(String(item.body || "")));
      else {
        const row = await binaries?.readDocumentBytes(item.nativeDocumentId);
        const rowBytes = row?.bytes
          ? row.bytes instanceof Uint8Array
            ? row.bytes
            : new Uint8Array(row.bytes)
          : new Uint8Array(0);
        current = row ? row.sha256 || (await sha256Hex(rowBytes)) : "";
      }
      if (current !== (change.baseSha256 || entry.sha256) && !overwrite.has(rel)) {
        result.conflicts.push({ path: rel, reason: "changed-since-upload" });
        continue;
      }
      if (entry.kind === "text") {
        if (change.binary) {
          result.skipped.push({ path: rel, reason: "binary-for-text" });
          continue;
        }
        textWrites.push({ rel, kind: "modified", fileId: entry.fileId, body: decoder.decode(bytes) });
      } else {
        officeWrites.push({ rel, kind: "modified", fileId: entry.fileId, bytes });
      }
      continue;
    }
    // Added: a new project file in the folder its path names.
    const parts = rel.split("/");
    const base = parts.pop() || "";
    const extension = (base.match(/\.([A-Za-z0-9]+)$/) || [])[1]?.toLowerCase() || "";
    const name = extension === "md" ? base.slice(0, -3) : base;
    const sameName = files.find(
      (file) =>
        file &&
        file.projectId === projectId &&
        segment(file.name) === segment((OFFICE_FORMATS as Record<string, number>)[extension] ? base : name) &&
        folderPath(file.folderId, liveFolders()).join("/") === parts.join("/"),
    );
    if (sameName && !overwrite.has(rel)) {
      result.conflicts.push({ path: rel, reason: "created-since-upload" });
      continue;
    }
    if ((OFFICE_FORMATS as Record<string, number>)[extension])
      officeWrites.push({ rel, kind: "added", dir: parts, name: base, format: extension, bytes });
    else if (change.binary) result.skipped.push({ path: rel, reason: "unsupported-binary" });
    else textWrites.push({ rel, kind: "added", dir: parts, name, body: decoder.decode(bytes) });
  }

  if (textWrites.length) {
    if (!projectId) throw cloudError("project_required", "A project is required to apply changes.");
    const now = new Date().toISOString();

    const made: Record<string, string> = {};
    await cloudStateStores()?.projects?.commit((draft) => {
      for (const write of textWrites) {
        if (write.kind === "modified") {
          const item = draft.chatFiles.find((file) => file && String(file.id) === write.fileId);
          if (!item) continue;
          item.body = write.body;
          item.updatedAt = now;
        } else {
          const id = window.crypto.randomUUID();
          made[write.rel] = id;
          draft.chatFiles.unshift({
            id,
            projectId,
            type: "text",
            name: write.name,
            folderId: resolveFolder(draft, projectId, write.dir),
            body: write.body,
            source: "ClioTalk",
            durable: true,
            label: "ai",
            createdAt: now,
            updatedAt: now,
          });
        }
      }
    });
    for (const write of textWrites) {
      result.applied.push({
        path: write.rel,
        kind: write.kind,
        fileId: write.kind === "modified" ? write.fileId : made[write.rel] || "",
      });
    }
  }

  for (const write of officeWrites) {
    if (!binaries) continue;
    if (write.kind === "modified") {
      await binaries.openProjectDocument(write.fileId);
      await binaries.writeProjectBytes(binaries.projectHandle(write.fileId), write.bytes);
      result.applied.push({ path: write.rel, kind: "modified", fileId: write.fileId });
    } else {
      let folderId: string | null = null;
      if (write.dir.length) {
        await cloudStateStores()?.projects?.commit((draft) => {
          folderId = resolveFolder(draft, projectId, write.dir);
        });
      }
      const item = await binaries.createProjectDocument({
        projectId,
        name: write.name,
        folderId,
        format: write.format,
        bytes: write.bytes,
      });
      result.applied.push({ path: write.rel, kind: "added", fileId: item?.id || "" });
    }
  }
  // What is applied never waits on the strip again after a reload either.
  if (options.runId && result.applied.length) {
    const current = savedRuns().find((run) => run.runId === options.runId);
    if (current)
      saveRunRecord({
        ...current,
        applied: [...new Set([...(current.applied || []), ...result.applied.map((entry) => entry.path)])],
      });
  }
  return result;
}

export function installClioTalkCloudModule(): void {
  for (const run of savedRuns()) {
    if (run.entries && typeof run.entries === "object")
      runIndex.set(run.runId, { projectId: String(run.projectId || ""), entries: run.entries });
  }

  window.AISystem6AgentCloud = Object.freeze({
    available,
    buildUploadBundle,
    start,
    events,
    stop,
    changes,
    discard,
    applyCloudChanges,
    apply: applyCloudChanges,
    savedRuns,
    noteRunState,
    forgetRun,
    pickedFiles: () => {
      const picks = savedState().picks;
      return Array.isArray(picks) ? picks.map(String) : [];
    },
    notePickedFiles: (ids?: ReadonlyArray<unknown>) => {
      writeSavedState({ ...savedState(), picks: (ids || []).map(String) });
    },
  });
}
