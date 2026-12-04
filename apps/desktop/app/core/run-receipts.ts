// @ts-check

// A local handle on the desk-state save (floppy budget).
import { activeProjectId, chatFiles } from "../../app.ts";
import { exposeDeskGlobals } from "./desk-globals.ts";
import type { StateStoreRecord } from "./state-stores.ts";
import { ensureFolder } from "../features/scrapbook.ts";
import { contentHash, nextAvailableFileName } from "../features/documents-chat.ts";
import type { DocumentFile } from "../features/documents-chat.ts";
import { markDeskDirty, setStatus } from "./persistence-status.ts";
import { renderDocuments } from "../windows/windows/documents/window.ts";
import { renderProjectDisks } from "../windows/windows/project-disk/window.ts";
import { tr } from "./config.ts";

export const saveRR = () => window.AISystem6DeskState.saveDeskState();
// Run Receipts — durable, project-scoped records of AI operations.
//
// This extends the existing clio-run-record artifact (one system, no second
// parallel store): new records carry schemaVersion 2 with unified fields and
// live in the same "ClioTalk / Run Records" folder; legacy schemaVersion 1
// records stay readable. A receipt records objectively verifiable run facts
// only — never API keys, provider secrets, or chain-of-thought.
//
// Receipts are ordinary project files, so backup/export/restore, the write
// lease, and saveDeskState already cover them. Writes go through the Project
// Store commit so a failed persist rolls the in-memory state back.

export const runReceiptSchemaVersion = 2;
export const runReceiptStatuses = Object.freeze(["running", "completed", "failed", "cancelled", "interrupted"]);
export const runReceiptTerminalStatuses = new Set(["completed", "failed", "cancelled", "interrupted"]);
export const runReceiptArtifactKind = "clio-run-record";
export const runReceiptListeners = new Set<RunReceiptListener>();

/** Which sources and citations a run was scoped to. */
export type RunReceiptScope = { sourceIds: string[]; citationIds: string[] };

/** One attempt's routing facts — never prompts or reasoning. */
export type RunReceiptAttempt = { model: string; provider: string; outcome: string; at: string };

/** One tool call as the receipt records it. */
export type RunReceiptToolInvocation = { name: string; effect: string; ok: boolean; error: string };

/** A schemaVersion 2 receipt record. */
export type RunReceiptRecord = {
  schemaVersion: number;
  runId: string;
  projectId: string;
  sourceAppId: string;
  intent: string;
  operation: string;
  startedAt: string;
  finishedAt: string;
  sourceScope: RunReceiptScope;
  inputObjectIds: string[];
  affectedObjectIds: string[];
  provider: string;
  model: string;
  attempts: RunReceiptAttempt[];
  allowedTools: string[];
  toolInvocations: RunReceiptToolInvocation[];
  proposal: string;
  checkpointState: string;
  userAction: string;
  finalBodyHash: string;
  outputObjectIds: string[];
  destination: string;
  status: string;
  publicErrorReason: string;
  /** What repeatReceipt dispatches again ({ appId, intent, inputObjectIds }), as the caller stored it. */
  replayContract: unknown;
  /** Whatever AISystem6ChatRunDetails.usageFromInput made of the run's usage. */
  usage: unknown;
};

/** A receipt as read back: legacy (schemaVersion 1) records may lack fields. */
export type RunReceiptView = Partial<RunReceiptRecord>;

/**
 * The caller's facts for a new receipt. createReceipt is reached through
 * window.AISystem6RunReceipts by any caller, so every fact is read as given
 * and normalized by buildRunReceiptRecord (strings via String(), id lists
 * as arrays, scope and attempts by their normalizers).
 */
export type RunReceiptInput = {
  runId?: unknown;
  projectId?: unknown;
  sourceAppId?: unknown;
  intent?: unknown;
  startedAt?: unknown;
  sourceScope?: unknown;
  inputObjectIds?: unknown;
  affectedObjectIds?: unknown;
  provider?: unknown;
  model?: unknown;
  attempts?: unknown;
  replayContract?: unknown;
  usage?: unknown;
  name?: unknown;
  extraFields?: unknown;
};

/** Fields a caller adds to the receipt file beside the receipt itself. */
export type RunReceiptExtraFields = { [field: string]: unknown };

/** The file fields every receipt file carries beside its record. */
type RunReceiptFileFields = {
  id: string;
  projectId: string;
  folderId: string | null;
  type: string;
  artifactKind: string;
  name: string;
  body: string;
  hash: string;
  createdAt: string;
  updatedAt: string;
  [field: string]: unknown;
};

/** The project file a receipt lives in (artifactKind "clio-run-record"), as runReceiptFileFromRecord builds it. */
export type RunReceiptFileRecord = RunReceiptFileFields & { runReceipt: RunReceiptRecord };

/**
 * A receipt file as read back from chatFiles: legacy receipts may lack
 * fields, and ClioTalk's adapter stores the same artifactKind with its own
 * runRecord and no runReceipt.
 */
export type RunReceiptStoredFile = DocumentFile & { runReceipt?: RunReceiptView; [field: string]: unknown };

/** A stored receipt file that holds a receipt record (the `file?.runReceipt` check). */
type RunReceiptHeldFile = RunReceiptStoredFile & { runReceipt: RunReceiptView };

function holdsRunReceipt(file: RunReceiptStoredFile | null): file is RunReceiptHeldFile {
  return Boolean(file?.runReceipt);
}

export type RunReceiptFileOptions = {
  id?: string;
  name?: unknown;
  body?: string;
  extraFields?: unknown;
};

export type RunReceiptPersistResult =
  | { ok: true; file: RunReceiptStoredFile; reason?: undefined }
  | { ok: false; reason: string; error?: unknown; file?: undefined };

export type RunReceiptCreateResult =
  | { ok: true; receiptId: string; file: RunReceiptFileRecord; record: RunReceiptRecord; reason?: undefined }
  | { ok: false; reason: string; receiptId?: undefined; file?: undefined };

/** A receipt update as a caller hands it to updateReceipt; normalized there. */
export type RunReceiptUpdatePatch = {
  toolCalls?: unknown;
  allowedTools?: unknown;
  proposal?: unknown;
  checkpointState?: unknown;
  provider?: unknown;
  model?: unknown;
  attempts?: unknown;
  affectedObjectIds?: unknown;
  replayContract?: unknown;
};

/** What recordModelAnswer hands back to the arrival site. */
export type RunReceiptAnswerResult = { ok: boolean; receiptId?: string; file?: RunReceiptStoredFile; reason: string };

/**
 * What a listener hears after a write. The sync writer is reached through
 * window.AISystem6RunReceipts with ClioTalk's own record shape (runRecord,
 * not runReceipt), so the file is whatever that caller stored.
 */
export type RunReceiptChange = { receiptId: unknown; file: unknown };
export type RunReceiptListener = (change: RunReceiptChange) => void;

// An external value's field, or undefined when the value has no fields.
function receiptField(value: unknown, key: string): unknown {
  return (typeof value === "object" || typeof value === "function") && value !== null
    ? (value as { [field: string]: unknown })[key]
    : undefined;
}

// A caller's id list (`value || []`); anything else listed is not a list.
function receiptIdList(value: unknown): unknown[] {
  const list = value || [];
  if (!Array.isArray(list)) throw new TypeError("A run receipt id list is not an array.");
  return list;
}

export function runReceiptStatusIsTerminal(status: unknown): boolean {
  return runReceiptTerminalStatuses.has(String(status || ""));
}

export function runReceiptNow(): string {
  return new Date().toISOString();
}

export function runReceiptUuid(prefix: string = "receipt"): string {
  if (typeof crypto?.randomUUID === "function") return crypto.randomUUID();
  return `${prefix}-${Date.now()}-${Math.random().toString(16).slice(2)}`;
}

// Which model actually answered. The transport stamps every reply with
// ai_system6_metrics.model; the desk's current selection is only what it would
// ask NEXT, and on the cloud route it is not even the right name. An answer
// that does not say stays empty rather than borrowing a name.
export function servedModelFromResponse(data: unknown): string {
  return String(receiptField(receiptField(data, "ai_system6_metrics"), "model") || receiptField(data, "model") || "");
}

export function normalizeRunReceiptScope(scope: unknown): RunReceiptScope {
  if (!scope || typeof scope !== "object") return { sourceIds: [], citationIds: [] };
  return {
    sourceIds: [...new Set(receiptIdList(receiptField(scope, "sourceIds")).map(String).filter(Boolean))],
    citationIds: [...new Set(receiptIdList(receiptField(scope, "citationIds")).map(String).filter(Boolean))],
  };
}

// A run can spend several attempts before an answer lands (a streamed call
// that failed and was retried, a local reply that was repaired by a second
// call). Each attempt carries only verifiable routing facts — never prompts
// or reasoning. The list is capped at the FIRST 12 because the order is the
// order they happened; later retries are the least informative to keep.
export function normalizeRunReceiptAttempts(value: unknown): RunReceiptAttempt[] {
  if (!Array.isArray(value)) return [];
  return value
    .map((attempt: unknown): RunReceiptAttempt => ({
      model: String(receiptField(attempt, "model") || ""),
      provider: String(receiptField(attempt, "provider") || ""),
      outcome: String(receiptField(attempt, "outcome") || ""),
      at: String(receiptField(attempt, "at") || ""),
    }))
    .filter((attempt) => attempt.model || attempt.provider)
    .slice(0, 12);
}

export function ensureRunReceiptsFolder(): DeskRecord | null {
  if (typeof ensureFolder !== "function") return null;
  const parent = ensureFolder("ClioTalk", null);
  return ensureFolder("Run Records", parent?.id || null);
}

export function buildRunReceiptRecord(input: RunReceiptInput = {}, now: string = runReceiptNow()): RunReceiptRecord {
  return {
    schemaVersion: runReceiptSchemaVersion,
    runId: String(input.runId || runReceiptUuid()),
    projectId: String(input.projectId || ""),
    sourceAppId: String(input.sourceAppId || ""),
    intent: String(input.intent || ""),
    operation: String(input.intent || ""),
    startedAt: String(input.startedAt || now),
    finishedAt: "",
    sourceScope: normalizeRunReceiptScope(input.sourceScope),
    inputObjectIds: [...new Set(receiptIdList(input.inputObjectIds).map(String).filter(Boolean))],
    affectedObjectIds: [...new Set(receiptIdList(input.affectedObjectIds).map(String).filter(Boolean))],
    provider: String(input.provider || ""),
    model: String(input.model || ""),
    attempts: normalizeRunReceiptAttempts(input.attempts),
    allowedTools: [],
    toolInvocations: [],
    proposal: "",
    checkpointState: "none",
    userAction: "",
    finalBodyHash: "",
    outputObjectIds: [],
    destination: "",
    status: "running",
    publicErrorReason: "",
    replayContract: input.replayContract || null,
    // C08: usage rides the receipt — native or a flagged estimate.
    usage: (typeof window !== "undefined" && window.AISystem6ChatRunDetails?.usageFromInput?.(input.usage)) || null,
  };
}

export function runReceiptDefaultName(record: RunReceiptView): string {
  const stamp = String(record.startedAt || "").replace("T", " ").replace(/\.\d{3}Z$/, "");
  const app = String(record.sourceAppId || "");
  const intent = String(record.intent || "run");
  return `Run ${stamp}${app ? ` · ${app}` : ""}${intent && app ? ` · ${intent}` : ""}`;
}

// Adopted is derived, never stored twice: it is true exactly when a user
// checkpoint accepted this run's result, so the line can never drift from
// userAction. A run that finished with a proposal but no accept is exactly
// the case this file exists for — an answer that was already paid for and
// is still sitting here unused, not a run that failed.
export function runReceiptIsAdopted(record: { userAction?: unknown } = {}): boolean {
  return record.userAction === "accept" || record.userAction === "edit";
}

export function formatRunReceiptBody(record: RunReceiptView = {}): string {
  const tools = Array.isArray(record.toolInvocations) ? record.toolInvocations : [];
  const adopted = runReceiptIsAdopted(record);
  const hasProposal = Boolean(String(record.proposal || "").trim());
  const lines = [
    `Run Receipt · ${record.sourceAppId || "—"} · ${record.status || "running"}`,
    `- Run: ${record.runId || "—"}`,
    `- App / intent: ${record.sourceAppId || "—"} / ${record.intent || "—"}`,
    `- Started: ${record.startedAt || "—"}`,
    `- Finished: ${record.finishedAt || "—"}`,
    `- Project: ${record.projectId || "—"}`,
    `- Inputs: ${(record.inputObjectIds || []).join(", ") || "—"}`,
    `- Affected: ${(record.affectedObjectIds || []).join(", ") || "—"}`,
    `- Provider / model: ${record.provider || "—"} / ${record.model || "—"}`,
    // C08: the usage verdict — "—" on receipts older than accounting.
    `- Usage: ${(typeof window !== "undefined" && window.AISystem6ChatRunDetails?.usageLine?.(record.usage)) || "—"}`,
    `- Attempts: ${(record.attempts || []).length ? (record.attempts || []).map((attempt) => `${attempt.model} [${attempt.provider}] ${attempt.outcome}`).join("; ") : "—"}`,
    `- Allowed tools: ${(record.allowedTools || []).join(", ") || "—"}`,
    `- Tool calls: ${tools.length ? tools.map((tool) => `${tool.name} [${tool.effect || ""}] ${tool.ok ? "ok" : "failed"}`).join("; ") : "—"}`,
    `- Proposal: ${record.proposal || "—"}`,
    `- Adopted: ${adopted ? "yes" : "no"}${!adopted && hasProposal ? " (already generated — reuse it here instead of running the command again)" : ""}`,
    `- Checkpoint: ${record.checkpointState || "none"}`,
    `- User action: ${record.userAction || "—"}${record.finalBodyHash ? ` (final body ${record.finalBodyHash})` : ""}`,
    `- Outputs: ${(record.outputObjectIds || []).join(", ") || "—"}`,
    `- Destination: ${record.destination || "—"}`,
    `- Error: ${record.publicErrorReason || "—"}`,
  ];
  return lines.filter((line, index) => line !== "" || lines[index - 1] !== "").join("\n").trim();
}

export function runReceiptFileFromRecord(record: RunReceiptRecord, options: RunReceiptFileOptions = {}): RunReceiptFileRecord {
  const now = runReceiptNow();
  const folder = ensureRunReceiptsFolder();
  const folderId = folder?.id || null;
  const displayName = String(options.name || runReceiptDefaultName(record));
  const body = String(options.body || formatRunReceiptBody(record));
  return {
    id: options.id || runReceiptUuid("receipt-file"),
    projectId: String(record.projectId || ""),
    folderId,
    type: "text",
    artifactKind: runReceiptArtifactKind,
    name: typeof nextAvailableFileName === "function"
      ? nextAvailableFileName(displayName, folderId)
      : displayName,
    body,
    hash: typeof contentHash === "function" ? contentHash(body) : "",
    runReceipt: record,
    createdAt: now,
    updatedAt: now,
    ...(options.extraFields && typeof options.extraFields === "object" ? options.extraFields : {}),
  };
}

export function refreshReceiptFileBody(file: RunReceiptStoredFile | null | undefined): void {
  if (!file?.runReceipt) return;
  const body = formatRunReceiptBody(file.runReceipt);
  file.body = body;
  file.hash = typeof contentHash === "function" ? contentHash(body) : "";
  file.updatedAt = runReceiptNow();
  // The receipt file is a record the desk already holds: say it moved, so a
  // save plan that trusts the writers carries it.
  file.id && markDeskDirty("chatFiles", file.id);
}

// A working copy of a receipt file, detached from the record in memory.
//
// The live record may only be changed by the commit that persists it. Editing
// it first and asking the store afterwards means the commit's own
// before-snapshot already contains the change, so a refused save "puts back"
// the very state it was supposed to withdraw, and the receipt looks saved
// while the disk never saw it.
export function runReceiptWorkingCopy<File extends RunReceiptStoredFile>(file: File): File {
  if (typeof structuredClone === "function") return structuredClone(file);
  return JSON.parse(JSON.stringify(file));
}

export async function persistReceiptFile(file: RunReceiptStoredFile | null | undefined): Promise<RunReceiptPersistResult> {
  if (!file) return { ok: false, reason: "missing" };
  if (typeof window.AISystem6WriteLease?.isReadOnly === "function" && window.AISystem6WriteLease.isReadOnly()) {
    if (typeof setStatus === "function") setStatus(tr("read_only"));
    return { ok: false, reason: "read-only" };
  }
  if (typeof chatFiles === "undefined") return { ok: false, reason: "no-store" };
  try {
    if (typeof window.AISystem6StateStores?.projects?.commit === "function") {
      await window.AISystem6StateStores.projects.commit((draft) => {
        const draftFiles = draft.chatFiles;
        if (!draftFiles) throw new TypeError("The project draft has no chatFiles.");
        const index = draftFiles.findIndex((item: StateStoreRecord) => item.id === file.id);
        if (index >= 0) draftFiles[index] = file;
        else draftFiles.unshift(file);
      });
    } else {
      const index = chatFiles.findIndex((item: DeskRecord) => item.id === file.id);
      if (index >= 0) chatFiles[index] = file;
      else chatFiles.unshift(file);
      const saved = typeof window.AISystem6DeskState?.saveDeskState === "function" ? await saveRR() : true;
      if (!saved) return { ok: false, reason: "persist-failed" };
    }
  } catch (error) {
    console.warn("Run receipt persistence failed.", error);
    return { ok: false, reason: "persist-failed", error };
  }
  // The commit merged these fields onto the record in the collection, which
  // may not be the object the caller handed in. Hand back the live one, so
  // the next update reads the receipt the desk actually shows.
  const live = findReceiptFile(file.id) || file;
  if (typeof renderDocuments === "function") renderDocuments();
  if (typeof renderProjectDisks === "function") renderProjectDisks();
  runReceiptListeners.forEach((listener) => {
    try {
      listener({ receiptId: live.id, file: live });
    } catch (error) {
      console.warn("Run receipt listener failed.", error);
    }
  });
  return { ok: true, file: live };
}

// Synchronous variant for callers with a sync contract (the ClioTalk Run
// Record adapter). It uses the same single write path and listener fan-out;
// durability is best-effort via saveDeskState() like the legacy behavior.
export function persistReceiptFileSync(file: RunReceiptStoredFile | null | undefined): { ok: true; file: unknown } | { ok: false; reason: string } {
  if (!file) return { ok: false, reason: "missing" };
  if (typeof chatFiles === "undefined") return { ok: false, reason: "no-store" };
  const index = chatFiles.findIndex((item: DeskRecord) => item.id === receiptField(file, "id"));
  if (index >= 0) chatFiles[index] = file;
  else chatFiles.unshift(file);
  if (typeof window.AISystem6DeskState?.saveDeskState === "function") saveRR();
  if (typeof renderDocuments === "function") renderDocuments();
  if (typeof renderProjectDisks === "function") renderProjectDisks();
  runReceiptListeners.forEach((listener) => {
    try {
      listener({ receiptId: receiptField(file, "id"), file });
    } catch (error) {
      console.warn("Run receipt listener failed.", error);
    }
  });
  return { ok: true, file };
}

export function findReceiptFile(receiptId: unknown): RunReceiptStoredFile | null {
  const id = String(receiptId || "");
  if (!id || typeof chatFiles === "undefined") return null;
  return chatFiles.find((file: DeskRecord | null | undefined) => file?.id === id && file?.artifactKind === runReceiptArtifactKind) || null;
}

export async function createReceipt(input: unknown = {}): Promise<RunReceiptCreateResult> {
  if (typeof window.AISystem6WriteLease?.isReadOnly === "function" && window.AISystem6WriteLease.isReadOnly()) {
    if (typeof setStatus === "function") setStatus(tr("read_only"));
    return { ok: false, reason: "read-only" };
  }
  if (input === null) throw new TypeError("Cannot read properties of null (reading 'projectId')");
  // A primitive has none of these facts; its own characters were never read.
  const facts: RunReceiptInput = typeof input === "object" || typeof input === "function" ? input : {};
  const projectId = String(facts.projectId || activeProjectId || "");
  if (!projectId) return { ok: false, reason: "no-project" };
  const record = buildRunReceiptRecord({ ...facts, projectId });
  const file = runReceiptFileFromRecord(record, {
    name: facts.name || "",
    extraFields: facts.extraFields || null,
  });
  const persisted = await persistReceiptFile(file);
  if (!persisted.ok) return { ok: false, reason: persisted.reason || "persist-failed" };
  return { ok: true, receiptId: file.id, file, record };
}

// The patch comes from any caller of window.AISystem6RunReceipts, so each
// field is read as given and normalized below.
export async function updateReceipt(receiptId: unknown, patchInput: unknown = {}): Promise<RunReceiptPersistResult> {
  const file = findReceiptFile(receiptId);
  if (!holdsRunReceipt(file)) return { ok: false, reason: "missing" };
  const next = runReceiptWorkingCopy(file);
  const record = next.runReceipt;
  // hasOwnProperty.call refused null here, as it still does; a primitive
  // owns none of the patch fields.
  if (patchInput === null) throw new TypeError("Cannot convert undefined or null to object");
  const patch: RunReceiptUpdatePatch = typeof patchInput === "object" || typeof patchInput === "function" ? patchInput : {};
  if (Object.prototype.hasOwnProperty.call(patch, "toolCalls") && Array.isArray(patch.toolCalls)) {
    record.toolInvocations = patch.toolCalls.map((tool: unknown): RunReceiptToolInvocation => ({
      name: String(receiptField(tool, "name") || ""),
      effect: String(receiptField(tool, "effect") || ""),
      ok: receiptField(tool, "ok") !== false,
      error: receiptField(tool, "error") ? String(receiptField(tool, "error")) : "",
    }));
    record.allowedTools = [...new Set(record.toolInvocations.map((tool) => tool.name))];
  }
  if (Object.prototype.hasOwnProperty.call(patch, "allowedTools") && Array.isArray(patch.allowedTools)) {
    record.allowedTools = patch.allowedTools.map(String);
  }
  if (Object.prototype.hasOwnProperty.call(patch, "proposal")) record.proposal = String(patch.proposal || "");
  // A guest may park an intent that would change the project as a receipt
  // the writer commits later; the checkpoint says so until recordUserAction
  // overwrites it with the writer's own decision.
  if (patch.checkpointState === "awaitingCommit" || patch.checkpointState === "none") record.checkpointState = patch.checkpointState;
  if (Object.prototype.hasOwnProperty.call(patch, "provider")) record.provider = String(patch.provider || "");
  if (Object.prototype.hasOwnProperty.call(patch, "model")) record.model = String(patch.model || "");
  if (Object.prototype.hasOwnProperty.call(patch, "attempts")) record.attempts = normalizeRunReceiptAttempts(patch.attempts);
  if (Object.prototype.hasOwnProperty.call(patch, "affectedObjectIds") && Array.isArray(patch.affectedObjectIds)) {
    record.affectedObjectIds = [...new Set(patch.affectedObjectIds.map(String).filter(Boolean))];
  }
  if (Object.prototype.hasOwnProperty.call(patch, "replayContract")) record.replayContract = patch.replayContract || null;
  refreshReceiptFileBody(next);
  return persistReceiptFile(next);
}

export async function finishReceipt(receiptId: unknown, { status = "completed", outputObjectIds = [], affectedObjectIds = null, destination = "", publicErrorReason = "" }: { status?: string; outputObjectIds?: unknown[]; affectedObjectIds?: unknown[]|null; destination?: string; publicErrorReason?: string; } = {}): Promise<RunReceiptPersistResult> {
  const file = findReceiptFile(receiptId);
  if (!holdsRunReceipt(file)) return { ok: false, reason: "missing" };
  const next = runReceiptWorkingCopy(file);
  const record = next.runReceipt;
  const normalizedStatus = runReceiptStatuses.includes(status) ? status : "failed";
  record.status = normalizedStatus;
  if (runReceiptStatusIsTerminal(normalizedStatus) && !record.finishedAt) record.finishedAt = runReceiptNow();
  if (Array.isArray(outputObjectIds)) record.outputObjectIds = [...new Set(outputObjectIds.map(String).filter(Boolean))];
  if (Array.isArray(affectedObjectIds)) record.affectedObjectIds = [...new Set(affectedObjectIds.map(String).filter(Boolean))];
  if (destination) record.destination = String(destination);
  if (publicErrorReason) record.publicErrorReason = String(publicErrorReason);
  refreshReceiptFileBody(next);
  return persistReceiptFile(next);
}

export async function recordUserAction(receiptId: unknown, { action = "", finalBodyHash = "" }: { action?: string; finalBodyHash?: string; } = {}): Promise<RunReceiptPersistResult> {
  const normalized = ["accept", "edit", "reject"].includes(action) ? action : "";
  if (!normalized) return { ok: false, reason: "invalid-action" };
  const file = findReceiptFile(receiptId);
  if (!holdsRunReceipt(file)) return { ok: false, reason: "missing" };
  const next = runReceiptWorkingCopy(file);
  const record = next.runReceipt;
  record.userAction = normalized;
  record.checkpointState = normalized;
  if (finalBodyHash) record.finalBodyHash = String(finalBodyHash);
  refreshReceiptFileBody(next);
  return persistReceiptFile(next);
}

export function getReceipt(receiptId: unknown): RunReceiptStoredFile | null {
  return findReceiptFile(receiptId);
}

export function queryReceipts({ projectId = "", limit = 20, includeRunning = false } = {}): RunReceiptStoredFile[] {
  if (typeof chatFiles === "undefined") return [];
  const scope = String(projectId || activeProjectId || "");
  return chatFiles
    .filter((file: DeskRecord | null | undefined) => file?.artifactKind === runReceiptArtifactKind)
    .filter((file: RunReceiptStoredFile) => !scope || String(file.projectId || "") === scope)
    .filter((file: RunReceiptStoredFile) => includeRunning || runReceiptStatusIsTerminal(String(file.runReceipt?.status || "completed")))
    .sort((left: RunReceiptStoredFile, right: RunReceiptStoredFile) => String(right.createdAt || "").localeCompare(String(left.createdAt || "")))
    .slice(0, Math.max(0, Number(limit) || 20));
}

export function queryReceiptsByOutput(fileId: unknown): RunReceiptStoredFile[] {
  const id = String(fileId || "");
  if (!id || typeof chatFiles === "undefined") return [];
  return chatFiles
    .filter((file: DeskRecord | null | undefined) => file?.artifactKind === runReceiptArtifactKind)
    .filter((file: RunReceiptStoredFile) => {
      const record: unknown = file.runReceipt || file.runRecord || {};
      const outputObjectIds = receiptField(record, "outputObjectIds");
      if (Array.isArray(outputObjectIds) && outputObjectIds.includes(id)) return true;
      if (receiptField(receiptField(record, "resultUse"), "targetId") === id) return true;
      return false;
    })
    .sort((left: RunReceiptStoredFile, right: RunReceiptStoredFile) => String(right.createdAt || "").localeCompare(String(left.createdAt || "")));
}

export function subscribeRunReceipts(listener: RunReceiptListener): () => void {
  if (typeof listener !== "function") return () => {};
  runReceiptListeners.add(listener);
  return () => runReceiptListeners.delete(listener);
}

// The charter rule: "temporary, but never lost." A model answer is durable
// the moment it arrives, before any decision about whether it lands in the
// writer's prose. This glues the existing three-step receipt lifecycle
// (create -> hold the answer as the proposal -> finish) into one call so
// every arrival site gets the same honest record: which command, when,
// which model, and — via recordUserAction, called later at the landing
// decision — whether it was adopted. No second store, no new UI: the answer
// lives in the same receipt file the Versions/Run Records surfaces already
// read.
export async function recordModelAnswer({
  projectId,
  sourceAppId = "",
  intent = "",
  provider = "",
  model = "",
  attempts = [],
  inputObjectIds = [],
  sourceScope = null,
  answerText = "",
  status = "completed",
  publicErrorReason = "",
  runManifest = null,
  usage = null,
}: { projectId?: string | null; sourceAppId?: string; intent?: string; provider?: string; model?: string; attempts?: unknown; inputObjectIds?: unknown[]; sourceScope?: Partial<RunReceiptScope> | null; answerText?: string; status?: string; publicErrorReason?: string; runManifest?: unknown; usage?: unknown; } = {}): Promise<RunReceiptCreateResult | RunReceiptAnswerResult> {
  const text = String(answerText || "");
  if (!text.trim()) return { ok: false, reason: "empty" };
  const created = await createReceipt({
    projectId, sourceAppId, intent, provider, model, attempts, inputObjectIds, sourceScope,
    // C08: billing facts ride the receipt — native accounting or an
    // explicitly flagged estimate, never an unverified ratio.
    usage,
    extraFields: runManifest ? { runManifest: JSON.parse(JSON.stringify(runManifest)) } : null,
  });
  if (!created.ok) return created;
  await updateReceipt(created.receiptId, { proposal: text });
  const finished = await finishReceipt(created.receiptId, { status, publicErrorReason });
  return { ok: finished.ok, receiptId: created.receiptId, file: finished.file, reason: finished.reason || "" };
}

// `overrides` comes from any caller of window.AISystem6RunReceipts; only its
// `options` are read, spread into the dispatch the way they were given.
export async function repeatReceipt(receiptId: unknown, overrides: unknown = {}): Promise<{ ok: false; reason: string } | Record<string, unknown>> {
  const file = findReceiptFile(receiptId);
  const record = file?.runReceipt;
  if (!record) return { ok: false, reason: "not-replayable" };
  const contract = record.replayContract || {
    appId: record.sourceAppId,
    intent: record.intent,
    inputObjectIds: record.inputObjectIds,
  };
  const appId = receiptField(contract, "appId");
  const intent = receiptField(contract, "intent");
  if (!appId || !intent || typeof chatFiles === "undefined") {
    return { ok: false, reason: "not-replayable" };
  }
  const inputIds = receiptField(contract, "inputObjectIds") || [];
  if (!Array.isArray(inputIds)) throw new TypeError("The replay contract's inputObjectIds is not a list.");
  const inputs = inputIds
    .map((id: unknown) => chatFiles.find((item: DeskRecord) => item.id === id && String(item.projectId || "") === String(record.projectId || "")))
    .filter(Boolean);
  if (inputs.length !== inputIds.length) {
    return { ok: false, reason: "inputs-missing" };
  }
  if (typeof window.AISystem6ApplicationRegistry?.dispatchApplicationIntent !== "function") {
    return { ok: false, reason: "no-dispatcher" };
  }
  if (overrides === null) throw new TypeError("Cannot read properties of null (reading 'options')");
  return window.AISystem6ApplicationRegistry.dispatchApplicationIntent(appId, {
    intent,
    items: inputs,
    sourceAppId: "repeat",
    projectId: record.projectId,
    options: { repeatedFrom: receiptId, ...(receiptField(overrides, "options") || {}) },
  });
}

window.AISystem6RunReceipts = Object.freeze({
  schemaVersion: runReceiptSchemaVersion,
  statuses: runReceiptStatuses,
  artifactKind: runReceiptArtifactKind,
  buildRunReceiptRecord,
  formatRunReceiptBody,
  servedModelFromResponse,
  ensureRunReceiptsFolder,
  persistReceiptFile,
  persistReceiptFileSync,
  createReceipt,
  updateReceipt,
  finishReceipt,
  recordModelAnswer,
  recordUserAction,
  getReceipt,
  queryReceipts,
  queryReceiptsByOutput,
  isAdopted: runReceiptIsAdopted,
  subscribe: subscribeRunReceipts,
  repeatReceipt,
});


// Read by code outside the module graph (islands bundles, vendor and head
// scripts, Swift shells, lazy presence checks).
exposeDeskGlobals({
  get ensureRunReceiptsFolder() { return ensureRunReceiptsFolder; },
});
