// @ts-check
// Application Registry — one place that decides which app handles which
// object/intent.
//
// System semantics live here; the appearance system is never consulted and
// no theme knowledge exists in this module. App-internal logic stays in the
// target apps: registry handlers are thin adapters over existing entry
// points (openTextFile, runClaimCheck, makeDocMapFromCurrentSource, ...).
// The droplets keep their declared command contract; this registry only
// owns the object -> app routing decision.

// "develop" is 文字亮室's intent, and it is its own rather than a reuse: edit
// belongs to TeachText, which is the default opener for a text object, and
// review belongs to the Review Desk. A document is developed, not edited, when
// the negative is left alone and the change is a stack of adjustments the
// writer can switch off again.
//
// "publish" hands a draft to 文思泉涌 (wensiQuanyong), whose descriptor —
// registered by that window's own lane — accepts item kind "text" with intents
// open/edit/publish and recordsRuns ["publish"]. Its handler contract for this
// intent: a text item arriving with intent "publish" opens the new-draft flow
// and carries the item's body into the draft form; the run receipt records the
// handoff. Publishing to the site itself (git/Micropub, P3) lives behind the
// blog app's own server routes — this intent only delivers the draft in and
// records that it was delivered.
import { activeProjectId, chatFiles, clioChartMinSourceChars, docMapMinDocumentChars } from "../../app.ts";
import { isExportedDocMapMarkdown } from "./docmap-entry.ts";
import { ensureClioWorksLedgerModule, ensureCoverGlassModule, ensureDocMapModule, ensureFinderObjectsModule, ensureNativeBinariesModule, ensureUnifiedSpecContractsModule, tr } from "./config.ts";
import { addProjectCdItem, downloadMarkdown } from "../features/export-import.ts";
import { friendlyErrorDetail, setStatus } from "./persistence-status.ts";
import { getActiveProject, isInActiveProject } from "../features/project-disk.ts";
import { openTextFile } from "../features/documents-chat.ts";
import { openChatFileWindow } from "../windows/windows/chat-file/window.ts";

/**
 * A project object as the registry routes it: a Project Hard Disk record
 * (chatFiles) or the object a caller hands in. Only the fields routing reads
 * are named; the rest stay the record's own.
 */
interface ApplicationItem extends DeskRecord {
  type?: unknown;
  format?: unknown;
  clioDiagram?: unknown;
  artifactKind?: unknown;
  cover?: unknown;
  body?: string;
  source?: unknown;
  docMap?: unknown;
  projectId?: unknown;
}

/** What dispatch hands a handler beside the items. */
type ApplicationDispatchContext = {
  intent: string;
  sourceAppId: unknown;
  projectId: string;
  options: Record<string, unknown>;
  receiptId: string;
};

/**
 * A handler's answer follows the contract above dispatchApplicationIntent
 * ({ ok, reason?, publicErrorReason?, outputObjectIds?, affectedObjectIds?,
 * destination? }); a lazy host may answer with its own shape, so dispatch
 * reads it as unknown and narrows.
 */
type ApplicationHandler = (items: ApplicationItem[], context: ApplicationDispatchContext) => Promise<unknown>;

/** What a registration declares (registerApplication validates it again). */
type ApplicationDescriptor = {
  id: string;
  labelKey?: string;
  descriptionKey?: string;
  windowName?: string;
  acceptedItemKinds?: readonly string[];
  acceptedIntents?: readonly string[];
  defaultOpener?: boolean;
  recordsRuns?: readonly string[];
  handler: ApplicationHandler;
};

/** A registered application, frozen. */
type ApplicationRecord = {
  readonly id: string;
  readonly labelKey: string;
  readonly descriptionKey: string;
  readonly windowName: string;
  readonly acceptedItemKinds: readonly string[];
  readonly acceptedIntents: readonly string[];
  readonly defaultOpener: boolean;
  readonly recordsRuns: readonly string[];
  readonly handler: ApplicationHandler;
};

type ApplicationResolution =
  | { ok: false; reason: string; appId: string; app?: undefined }
  | { ok: true; appId: string; app: ApplicationRecord; reason: string };

type DispatchItems =
  | { blocked: true; reason: string; file: ApplicationItem; files: ApplicationItem[] }
  | { blocked: false; files: ApplicationItem[] };

/** What an alias resolver answers (finder-objects.js resolveProjectFileForUse). */
type AliasResolution = { reason?: unknown; target?: unknown };

/** The options bag of window.AISystem6ApplicationRegistry.dispatchApplicationIntent; callers reach it through the untyped global. */
type ApplicationDispatchRequest = {
  intent?: unknown;
  items?: unknown;
  sourceAppId?: unknown;
  projectId?: unknown;
  options?: unknown;
};

type ApplicationDispatchOutcome = {
  ok: boolean;
  appId: string;
  reason?: string;
  receiptId?: string;
  result?: unknown;
  error?: unknown;
};

type ProjectObjectResolution =
  | { ok: true; item: ApplicationItem; reason: string }
  | { ok: false; item: null; reason: string };

function isRegistryRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null;
}

// The string fields DeskRecord names (and the body routing reads) are checked,
// so the type claims only what was seen.
function isOptionalString(value: unknown): value is string | undefined {
  return value === undefined || typeof value === "string";
}

// Any stored object is an item, as it always was: records from old backups and
// imports can carry a null title or a numeric timestamp, and refusing them here
// would make Open do nothing on them.
function isApplicationItem(value: unknown): value is ApplicationItem {
  return isRegistryRecord(value);
}

export const applicationIntents = Object.freeze(["open", "read", "edit", "review", "develop", "map", "chart", "present", "attach", "export", "publish"]);
export const applicationsById: Map<string, ApplicationRecord> = new Map();

export function normalizeApplicationIntent(intent: unknown): string {
  const value = String(intent || "").toLowerCase();
  return applicationIntents.includes(value) ? value : "";
}

// The item kind is the routing key. A saved DocMap file is a "docmap" object,
// not a plain TeachText document, so open routing never misplaces it.
export function applicationItemKind(item: unknown): string {
  if (!isApplicationItem(item)) return "";
  if (item.type === "chat") return "chat";
  if (item.type === "alias") return "alias";
  // A native OOXML package rides on the desk's native-binaries store, or (N0)
  // lives on the Project Hard Disk as an "office" item: the kind is the file
  // extension, never a text body guess.
  if ((item.type === "nativeBinary" || item.type === "office") && typeof item.format === "string") return item.format.toLowerCase();
  if (item.type === "text") {
    if (item.clioDiagram) return "clio-diagram";
    // A saved Cover Glass cover: the layer JSON rides on the document.
    if (item.artifactKind === "cover" && item.cover) return "cover";
    // A saved deck and a saved chart open in the applications that made them.
    // Older files without the mark are recognised by what they are: a Marp
    // front matter, or ClioChart's table document.
    if (item.artifactKind === "slides" || /^---\s*\n[\s\S]{0,400}?^marp:\s*true\b/m.test(String(item.body || "").slice(0, 600))) return "slides";
    if (item.artifactKind === "chart-table" || (item.source === "ClioChart" && /^\|.+\|\s*$/m.test(String(item.body || "")))) return "chart-table";
    if (item.docMap || (typeof isExportedDocMapMarkdown === "function" && isExportedDocMapMarkdown(String(item.body || "")))) {
      return "docmap";
    }
    return "text";
  }
  return String(item.type || item.artifactKind || "");
}

export function registerApplication(descriptor: ApplicationDescriptor): ApplicationRecord {
  if (!descriptor || typeof descriptor.id !== "string" || !descriptor.id.trim()) {
    throw new TypeError("Application id is required.");
  }
  if (applicationsById.has(descriptor.id)) {
    throw new Error(`Application already registered: ${descriptor.id}`);
  }
  if (typeof descriptor.handler !== "function") {
    throw new TypeError(`Application ${descriptor.id} requires a handler.`);
  }
  const intents = [...new Set((descriptor.acceptedIntents || []).map(normalizeApplicationIntent).filter(Boolean))];
  const kinds = [...new Set((descriptor.acceptedItemKinds || []).map(String).filter(Boolean))];
  const recordRuns = [...new Set((descriptor.recordsRuns || []).map(normalizeApplicationIntent).filter(Boolean))];
  const record = Object.freeze({
    id: descriptor.id,
    labelKey: String(descriptor.labelKey || ""),
    descriptionKey: String(descriptor.descriptionKey || ""),
    windowName: String(descriptor.windowName || ""),
    acceptedItemKinds: Object.freeze(kinds),
    acceptedIntents: Object.freeze(intents),
    defaultOpener: descriptor.defaultOpener === true,
    recordsRuns: Object.freeze(recordRuns),
    handler: descriptor.handler,
  });
  applicationsById.set(record.id, record);
  return record;
}

export function getApplication(appId: unknown): ApplicationRecord | null {
  return applicationsById.get(String(appId || "")) || null;
}


export function resolveApplicationForItem(item: unknown, intent: unknown = "open"): ApplicationResolution {
  const normalized = normalizeApplicationIntent(intent);
  if (!normalized) return { ok: false, reason: "unknown-intent", appId: "" };
  const kind = applicationItemKind(item);
  if (!kind) return { ok: false, reason: "unknown-kind", appId: "" };
  const candidates = [...applicationsById.values()].filter((app) =>
    app.acceptedItemKinds.includes(kind) && app.acceptedIntents.includes(normalized)
  );
  if (!candidates.length) return { ok: false, reason: "no-handler", appId: "" };
  const opener = normalized === "open" || normalized === "read"
    ? candidates.find((app) => app.defaultOpener)
    : null;
  const chosen = opener || candidates[0];
  if (!chosen) return { ok: false, reason: "no-handler", appId: "" };
  return { ok: true, appId: chosen.id, app: chosen, reason: "" };
}

export async function resolveDispatchItems(items: readonly unknown[] = []): Promise<DispatchItems> {
  const files: ApplicationItem[] = [];
  const seenTargetIds = new Set<unknown>();
  if (typeof ensureFinderObjectsModule === "function") await ensureFinderObjectsModule();
  for (const item of items) {
    if (!isApplicationItem(item)) continue;
    if (item.type !== "alias") {
      if (!seenTargetIds.has(item.id)) {
        seenTargetIds.add(item.id);
        files.push(item);
      }
      continue;
    }
    const resolver = window.AISystem6FinderObjects?.resolveProjectFileForUse;
    const found = typeof resolver === "function" ? resolver(item) : null;
    const resolution: AliasResolution | null = !found ? null : isRegistryRecord(found) ? found : {};
    if (!resolution || resolution.reason === "broken-alias") {
      return { blocked: true, reason: "broken-alias", file: item, files: [] };
    }
    if (resolution.reason === "non-file-alias") {
      return { blocked: true, reason: "non-file-alias", file: item, files: [] };
    }
    const target = resolution.target;
    if (isApplicationItem(target) && !seenTargetIds.has(target.id)) {
      seenTargetIds.add(target.id);
      files.push(target);
    }
  }
  return { blocked: false, files };
}

export async function recordDispatchFailure(appId: string, receiptId: string, activityHandle: unknown, { status, publicErrorReason, reason, result = null, error = null }: { status: string; publicErrorReason?: string; reason: string; result?: unknown; error?: unknown; }): Promise<ApplicationDispatchOutcome> {
  if (receiptId && typeof window.AISystem6RunReceipts?.finishReceipt === "function") {
    const resultRecord = isRegistryRecord(result) ? result : null;
    try {
      await window.AISystem6RunReceipts.finishReceipt(receiptId, {
        status,
        publicErrorReason,
        outputObjectIds: Array.isArray(resultRecord?.outputObjectIds) ? resultRecord.outputObjectIds : [],
        destination: String(resultRecord?.destination || ""),
      });
    } catch (receiptError) {
      console.warn("Run receipt failure recording failed.", receiptError);
    }
  }
  if (activityHandle && typeof window.AISystem6AssistantActivity?.endOperation === "function") {
    try {
      window.AISystem6AssistantActivity.endOperation(activityHandle, { ok: false, error });
    } catch (activityError) {
      console.warn("Assistant activity error recording failed.", activityError);
    }
  }
  return { ok: false, appId, receiptId, reason, result, error };
}

export function applicationDispatchStatus(reason: unknown): string {
  if (reason === "broken-alias") return tr("alias_broken", "—");
  if (reason === "non-file-alias") return tr("application_dispatch_non_file");
  if (reason === "cross-project") return tr("application_dispatch_cross_project");
  if (reason === "no-handler") return tr("application_dispatch_no_handler");
  if (reason === "unsupported-intent") return tr("application_dispatch_unsupported_intent");
  if (reason === "unsupported-kind") return tr("application_dispatch_unsupported_kind");
  if (reason === "no-items") return tr("select_finder_item_first");
  return "";
}

// Handler result contract: { ok, reason?, publicErrorReason?,
// outputObjectIds?, affectedObjectIds?, destination? }. `ok:false` is a
// normal business failure (empty input, failed attach, ...), not an
// exception; it must produce an unsuccessful terminal path so receipts are
// never marked completed and Assistant Activity never enters ready.
export async function dispatchApplicationIntent(appId: unknown, { intent, items = [], sourceAppId = "", projectId = "", options = {} }: ApplicationDispatchRequest = {}): Promise<ApplicationDispatchOutcome> {
  const normalized = normalizeApplicationIntent(intent);
  const dispatchOptions: Record<string, unknown> = isRegistryRecord(options) ? options : {};
  if (!normalized) {
    return { ok: false, reason: "unknown-intent", appId: "" };
  }

  const resolved = await resolveDispatchItems(Array.isArray(items) ? items : [items]);
  if (resolved.blocked) {
    const message = applicationDispatchStatus(resolved.reason);
    if (message && typeof setStatus === "function") setStatus(message);
    return { ok: false, reason: resolved.reason, appId: "" };
  }
  if (!resolved.files.length) {
    if (typeof setStatus === "function") setStatus(applicationDispatchStatus("no-items"));
    return { ok: false, reason: "no-items", appId: "" };
  }

  const targetProjectId = String(
    projectId
    || (typeof getActiveProject === "function" ? getActiveProject()?.id : "")
    || activeProjectId
    || ""
  );
  const foreign = resolved.files.find((file) =>
    targetProjectId && String(file.projectId || "") && String(file.projectId) !== targetProjectId
  );
  if (foreign) {
    if (typeof setStatus === "function") setStatus(applicationDispatchStatus("cross-project"));
    return { ok: false, reason: "cross-project", appId: "" };
  }

  let app = appId ? getApplication(appId) : null;
  if (!app) {
    const resolution = resolveApplicationForItem(resolved.files[0], normalized);
    app = resolution.ok ? resolution.app : null;
  }
  if (!app) {
    if (typeof setStatus === "function") setStatus(applicationDispatchStatus("no-handler"));
    return { ok: false, reason: "no-handler", appId: "" };
  }

  // Explicit appId cannot bypass descriptor capability; fail closed before
  // the handler runs so no receipt is created on a mismatch.
  if (!app.acceptedIntents.includes(normalized)) {
    if (typeof setStatus === "function") setStatus(applicationDispatchStatus("unsupported-intent"));
    return { ok: false, reason: "unsupported-intent", appId: app.id };
  }
  const unsupportedKind = resolved.files.find((file) => !app.acceptedItemKinds.includes(applicationItemKind(file)));
  if (unsupportedKind) {
    if (typeof setStatus === "function") setStatus(applicationDispatchStatus("unsupported-kind"));
    return { ok: false, reason: "unsupported-kind", appId: app.id };
  }

  const shouldRecord = app.recordsRuns.includes(normalized);
  let receiptId = "";
  if (shouldRecord && typeof window.AISystem6RunReceipts?.createReceipt === "function") {
    try {
      const created = await window.AISystem6RunReceipts.createReceipt({
        projectId: targetProjectId,
        sourceAppId: sourceAppId || app.id,
        intent: normalized,
        inputObjectIds: resolved.files.map((file) => file.id),
        sourceScope: dispatchOptions.sourceScope || null,
        provider: dispatchOptions.provider || "",
        model: dispatchOptions.model || "",
        options: { labelKey: app.labelKey },
        replayContract: {
          appId: app.id,
          intent: normalized,
          inputObjectIds: resolved.files.map((file) => file.id),
        },
      });
      if (created?.ok) receiptId = String(created.receiptId || "");
    } catch (error) {
      console.warn("Run receipt creation failed; dispatch continues.", error);
    }
  }

  let activityHandle: unknown = null;
  if (shouldRecord && typeof window.AISystem6AssistantActivity?.beginOperation === "function") {
    try {
      activityHandle = window.AISystem6AssistantActivity.beginOperation({
        runId: receiptId || "",
        projectId: targetProjectId,
        ownerAppId: app.id,
        windowName: app.windowName,
        targetObjectId: resolved.files[0]?.id || "",
        labelKey: app.labelKey || "",
        cancellable: dispatchOptions.cancellable === true,
      });
    } catch (error) {
      console.warn("Assistant activity begin failed; dispatch continues.", error);
    }
  }

  try {
    const result = await app.handler(resolved.files, {
      intent: normalized,
      sourceAppId,
      projectId: targetProjectId,
      options: dispatchOptions,
      receiptId,
    });
    const resultRecord = isRegistryRecord(result) ? result : null;
    if (resultRecord?.ok === false) {
      const publicErrorReason = String(resultRecord.publicErrorReason || "");
      if (publicErrorReason && typeof setStatus === "function") setStatus(publicErrorReason);
      return recordDispatchFailure(app.id, receiptId, activityHandle, {
        status: "failed",
        publicErrorReason,
        reason: String(resultRecord.reason || "handler-rejected"),
        result,
      });
    }
    const outputObjectIds = Array.isArray(resultRecord?.outputObjectIds) ? resultRecord.outputObjectIds : [];
    const affectedObjectIds = Array.isArray(resultRecord?.affectedObjectIds) ? resultRecord.affectedObjectIds : [];
    const destination = String(resultRecord?.destination || "");
    if (receiptId && typeof window.AISystem6RunReceipts?.finishReceipt === "function") {
      try {
        await window.AISystem6RunReceipts.finishReceipt(receiptId, {
          status: "completed",
          outputObjectIds,
          affectedObjectIds,
          destination,
        });
      } catch (error) {
        console.warn("Run receipt finish failed.", error);
      }
    }
    if (activityHandle && typeof window.AISystem6AssistantActivity?.endOperation === "function") {
      try {
        window.AISystem6AssistantActivity.endOperation(activityHandle, { ok: true });
      } catch (error) {
        console.warn("Assistant activity end failed.", error);
      }
    }
    return { ok: true, appId: app.id, receiptId, result };
  } catch (error) {
    const errorRecord = isRegistryRecord(error) ? error : null;
    const signal = dispatchOptions.signal;
    const cancelled = errorRecord?.name === "AbortError" || (isRegistryRecord(signal) && signal.aborted === true);
    if (typeof setStatus === "function") {
      setStatus(cancelled ? tr("stopped") : friendlyErrorDetail(error));
    }
    return recordDispatchFailure(app.id, receiptId, activityHandle, {
      status: cancelled ? "cancelled" : "failed",
      publicErrorReason: cancelled ? "" : String(errorRecord?.message || error),
      reason: cancelled ? "cancelled" : "handler-error",
      error,
    });
  }
}

/**
 * The object an entry names, resolved now.
 *
 * An id is a claim made by whoever drew the row; this is where it is checked
 * again. A menu drawn a moment ago can name a file another window has since
 * deleted, or one that belongs to a project the writer has left, and routing
 * the open through one resolver is what keeps every entry - menu, toolbar,
 * shortcut, double-click - answering the same way about the same id.
 */
export function resolveProjectObject(itemOrId: unknown): ProjectObjectResolution {
  if (isApplicationItem(itemOrId)) return { ok: true, item: itemOrId, reason: "" };
  const id = String(itemOrId || "");
  if (!id) return { ok: false, item: null, reason: "no-items" };
  if (typeof chatFiles === "undefined" || typeof isInActiveProject !== "function") {
    return { ok: false, item: null, reason: "missing" };
  }
  const item = chatFiles.find((file) => file.id === id && isInActiveProject(file)) || null;
  return item ? { ok: true, item, reason: "" } : { ok: false, item: null, reason: "missing" };
}

/**
 * Could this intent be performed on this object right now?
 *
 * Cheap and side-effect free, so a menu can ask while drawing: it resolves the
 * object and the application the way the dispatch would, and answers with the
 * same reason the execution would report. Nothing is loaded and no model call
 * is made - drawing a menu may not start work.
 */
export function applicationObjectAvailability(itemOrId: unknown, intent: unknown = "open", appId: unknown = ""): { available: boolean; reason: string; appId: string } {
  const resolved = resolveProjectObject(itemOrId);
  if (!resolved.ok) return { available: false, reason: resolved.reason, appId: "" };
  const normalized = normalizeApplicationIntent(intent);
  if (!normalized) return { available: false, reason: "unknown-intent", appId: "" };
  const target = appId ? getApplication(appId) : resolveApplicationForItem(resolved.item, normalized).app;
  if (!target) return { available: false, reason: "no-handler", appId: "" };
  if (!target.acceptedIntents.includes(normalized)) {
    return { available: false, reason: "unsupported-intent", appId: target.id };
  }
  if (!target.acceptedItemKinds.includes(applicationItemKind(resolved.item))) {
    return { available: false, reason: "unsupported-kind", appId: target.id };
  }
  return { available: true, reason: "", appId: target.id };
}

export async function openProjectObject(itemOrId: unknown, intent: unknown = "open"): Promise<ApplicationDispatchOutcome | { ok: false; reason: string }> {
  const resolved = resolveProjectObject(itemOrId);
  if (!resolved.ok) {
    if (typeof setStatus === "function") setStatus(tr("select_finder_item_first"));
    return { ok: false, reason: resolved.reason };
  }
  return dispatchApplicationIntent("", { intent, items: [resolved.item], sourceAppId: "finder" });
}

// ---- First-phase registrations -------------------------------------------
// These are thin adapters over existing entry points; the registry owns the
// routing decision only. `recordsRuns` marks intents that produce a durable
// Run Receipt (model-backed or artifact-transforming work); plain opens are
// not logged so the Run Records folder stays quiet.

registerApplication({
  id: "teachText",
  labelKey: "teachtext_label",
  windowName: "teachText",
  acceptedItemKinds: ["text"],
  acceptedIntents: ["open", "read", "edit", "export"],
  defaultOpener: true,
  recordsRuns: ["export"],
  handler: async (items, context) => {
    const file = items[0];
    if (!file) return { ok: false, reason: "missing" };
    if (context.intent === "export") {
      if (typeof downloadMarkdown !== "function") return { ok: false, reason: "no-handler" };
      const downloaded = downloadMarkdown(String(file.body || ""), file.name);
      if (!downloaded) return { ok: false, reason: "download-failed" };
      // A download is not a Project durable object; the source document is
      // only affected (read + exported), never produced by this run.
      return { ok: true, affectedObjectIds: [file.id], destination: "download" };
    }
    if (typeof openTextFile === "function") openTextFile(file.id);
    return { ok: true };
  },
});

registerApplication({
  id: "docMap",
  labelKey: "docmap",
  windowName: "docMap",
  acceptedItemKinds: ["text", "docmap"],
  acceptedIntents: ["open", "map"],
  defaultOpener: true,
  recordsRuns: ["map"],
  handler: async (items, context) => {
    const file = items[0];
    if (!file) return { ok: false, reason: "missing" };
    if (context.intent === "map") {
      if (!String(file.body || "").trim()) {
        return { ok: false, reason: "empty", publicErrorReason: tr("docmap_no_text") };
      }
      if (typeof ensureDocMapModule === "function") await ensureDocMapModule();
      if (typeof window.makeDocMapFromCurrentSource !== "function") {
        return { ok: false, reason: "docmap-unavailable" };
      }
      const mapped = await window.makeDocMapFromCurrentSource({
        text: String(file.body || "").trim(),
        label: file.name,
        scope: "documents",
        meta: { fileId: file.id, fileType: file.type },
        threshold: typeof docMapMinDocumentChars === "number" ? docMapMinDocumentChars : 1,
      });
      // Whether a map was drawn is the builder's answer, not this function's
      // hope. Reporting "ok" regardless wrote a receipt saying the run
      // completed for a request that never reached a model.
      if (!mapped) return { ok: false, reason: "not-mapped" };
      // DocMap renders a temporary UI map; it creates no durable Project
      // file here, so nothing was produced. The source is the affected object.
      return { ok: true, affectedObjectIds: [file.id] };
    }
    if (!window.AISystem6DocMapLoaded && typeof ensureDocMapModule === "function") {
      await ensureDocMapModule();
    }
    if (typeof window.AISystem6DocMap?.openSavedDocMapFile === "function" && window.AISystem6DocMap?.openSavedDocMapFile(file)) {
      return { ok: true };
    }
    return { ok: false, reason: "not-docmap" };
  },
});

registerApplication({
  id: "coverGlass",
  // The window and its title belong to the module this opens; the registry
  // only decides that a saved cover goes there.
  acceptedItemKinds: ["cover"],
  acceptedIntents: ["open"],
  defaultOpener: true,
  handler: async (items) => {
    const file = items[0];
    if (!file || !file.cover) return { ok: false, reason: "missing" };
    if (typeof ensureCoverGlassModule === "function") await ensureCoverGlassModule();
    return { ok: !!(await window.AISystem6CoverGlass?.openSavedCover?.(file)) };
  },
});

registerApplication({
  id: "clioWorksLedger",
  labelKey: "clioworks_ledger_label",
  // What this application opens, in the words Get Info and the Applications
  // description use.
  descriptionKey: "clio_chart_opens_formats",
  // The workbook surface is the chart window the native host opens; there is
  // no "clioWorks" window (the window-registry contract walks every literal
  // windowName, and a named-but-unbuilt window hides from its instruments).
  windowName: "clioChart",
  acceptedItemKinds: ["xlsx"],
  acceptedIntents: ["open", "read", "edit", "export"],
  defaultOpener: true,
  recordsRuns: ["edit", "export"],
  handler: async (items, context) => {
    const file = items[0];
    if (!file) return { ok: false, reason: "missing" };
    if (typeof ensureNativeBinariesModule !== "function" || typeof ensureClioWorksLedgerModule !== "function") {
      return { ok: false, reason: "clioworks-unavailable" };
    }
    await ensureNativeBinariesModule();
    await ensureClioWorksLedgerModule();
    // Read → Reader's text projection (never the native bytes); edit/open → the workbook surface. The split lives in the lazy host.
    return window.AISystem6ClioWorks.dispatchIntent(file, context);
  },
});

// ClioWorks v4 (V4-01): Word and PowerPoint packages get the same read/edit
// intent split as workbooks. Edit goes through the real Quire/Lectern adapters
// (no upstream window substitute; the S11 editor screens arrive later); read
// opens the text projection in Reader and never touches the native bytes.
for (const [appId, labelKey, kind, windowName] of [
  ["clioWorksQuire", "clioworks_quire_label", "docx", "clioWrite"],
  ["clioWorksLectern", "clioworks_lectern_label", "pptx", "clioStage"],
] as const) {
  registerApplication({
    id: appId,
    labelKey,
    // A presentation is edited inside ClioStage (S11 M2), a Word document in ClioWrite (S11 M3).
    windowName,
    acceptedItemKinds: [kind],
    acceptedIntents: ["open", "read", "edit", "export"],
    recordsRuns: ["edit", "export"],
    handler: async (items, context) => {
      const file = items[0];
      if (!file) return { ok: false, reason: "missing" };
      if (typeof ensureNativeBinariesModule !== "function" || typeof ensureClioWorksLedgerModule !== "function") {
        return { ok: false, reason: "clioworks-unavailable" };
      }
      await ensureNativeBinariesModule();
      await ensureClioWorksLedgerModule();
      // The intent split (read → Reader, edit/open → the native surface) lives in the lazy host.
      return window.AISystem6ClioWorks.dispatchIntent(file, context);
    },
  });
}

registerApplication({
  id: "reviewDesk",
  labelKey: "review_desk",
  windowName: "reviewDesk",
  acceptedItemKinds: ["text"],
  acceptedIntents: ["open", "review"],
  recordsRuns: ["review"],
  handler: async (items, context) => {
    const file = items[0];
    if (!file) return { ok: false, reason: "missing" };
    if (context.intent === "open") {
      if (typeof window.AISystem6ReviewDesk?.openDocument === "function") {
        const opened = await window.AISystem6ReviewDesk.openDocument({
          documentId: file.id,
          mode: context.options?.mode || "facts",
        });
        return { ok: opened !== false };
      }
      if (typeof openTextFile === "function") openTextFile(file.id);
      if (typeof window.AISystem6WindowManager.openWindow === "function") window.AISystem6WindowManager.openWindow("reviewDesk");
      return { ok: true };
    }
    if (typeof openTextFile === "function") openTextFile(file.id);
    if (typeof window.AISystem6WindowManager.openWindow === "function") window.AISystem6WindowManager.openWindow("teachText");
    if (typeof window.AISystem6OutlineClaim?.runClaimCheck !== "function") return { ok: false, reason: "no-handler" };
    // Whether a report was produced is the checker's answer, not this
    // function's hope — the same correction the map intent needed.
    const checked = await window.AISystem6OutlineClaim?.runClaimCheck?.();
    if (!checked) return { ok: false, reason: "not-checked" };
    // Review Desk shows its results in the window; the manuscript is
    // inspected (affected) but not produced by this run.
    return { ok: true, affectedObjectIds: [file.id] };
  },
});

registerApplication({
  id: "clioChart",
  labelKey: "clio_chart_label",
  windowName: "clioChart",
  acceptedItemKinds: ["text", "clio-diagram", "chart-table"],
  acceptedIntents: ["chart", "open"],
  recordsRuns: ["chart"],
  handler: async (items, context) => {
    const file = items[0];
    if (!file || !String(file.body || "").trim()) return { ok: false, reason: "empty" };
    if (typeof window.AISystem6LazyLoader.ensureClioChartModule === "function") await window.AISystem6LazyLoader.ensureClioChartModule();
    if (applicationItemKind(file) === "chart-table") return { ok: !!window.AISystem6ClioChart?.openSavedTable?.(file) };
    if (context?.intent === "open" || file.clioDiagram) {
      return { ok: !!window.AISystem6ClioChart?.openSavedDiagram?.(file) };
    }
    const charted = await window.AISystem6ClioChart?.makeFromSource?.({
      text: String(file.body || "").trim(),
      label: file.name,
      scope: "documents",
      meta: { fileId: file.id, fileType: file.type },
      threshold: typeof clioChartMinSourceChars === "number" ? clioChartMinSourceChars : 1,
    });
    if (!charted) return { ok: false, reason: "not-charted" };
    // The chart stays temporary until the writer saves it, so this run made
    // nothing durable; the document was read.
    return { ok: true, affectedObjectIds: [file.id] };
  },
});

registerApplication({
  id: "clioStage",
  labelKey: "clio_stage_label",
  windowName: "clioStage",
  acceptedItemKinds: ["text", "docmap", "slides"],
  acceptedIntents: ["present", "open"],
  recordsRuns: ["present"],
  handler: async (items) => {
    const file = items[0];
    if (!file || !String(file.body || "").trim()) return { ok: false, reason: "empty" };
    // A saved deck opens as itself; only other text is drafted into a deck.
    if (applicationItemKind(file) === "slides") {
      if (typeof window.AISystem6LazyLoader.ensureClioStageModule === "function") await window.AISystem6LazyLoader.ensureClioStageModule();
      return { ok: !!(await window.AISystem6ClioStage?.openFile?.(file)) };
    }
    if (typeof window.AISystem6LazyLoader.ensureSlidesExportModule === "function") await window.AISystem6LazyLoader.ensureSlidesExportModule();
    let deck: unknown = null;
    if (typeof window.AISystem6SlidesExport?.generateMarpMarkdownAndOpenClioStage === "function") {
      deck = await window.AISystem6SlidesExport?.generateMarpMarkdownAndOpenClioStage?.({
        markdown: file.body,
        title: file.name,
        folder: typeof window.AISystem6ProjectDisk.preferredFolderName === "function" ? window.AISystem6ProjectDisk.preferredFolderName() : "",
      });
    }
    if (!deck) return { ok: false, reason: "present-failed" };
    // The deck opens as a temporary draft in ClioStage; saving it is the
    // writer's own step and writes its own document. This run read the source.
    return { ok: true, affectedObjectIds: [file.id] };
  },
});

registerApplication({
  id: "lightroom",
  labelKey: "lightroom_title",
  windowName: "lightroom",
  acceptedItemKinds: ["text"],
  acceptedIntents: ["develop"],
  // Opening the darkroom produces nothing on its own: it reads a document and
  // shows what earlier passes did to it. Develop, the action that writes, keeps
  // its own receipt where it happens.
  recordsRuns: [],
  handler: async (items) => {
    const file = items[0];
    if (!file) return { ok: false, reason: "missing" };
    const runtime = window.AISystem6QuickDraft;
    if (typeof runtime?.developDocument !== "function") return { ok: false, reason: "no-handler" };
    const opened = await runtime.developDocument(file.id);
    if (!opened) return { ok: false, reason: "develop-failed" };
    return { ok: true, affectedObjectIds: [file.id], destination: "lightroom" };
  },
});

registerApplication({
  id: "projectCd",
  labelKey: "project_cd",
  windowName: "projectCd",
  acceptedItemKinds: ["text"],
  acceptedIntents: ["attach"],
  recordsRuns: ["attach"],
  handler: async (items) => {
    const file = items[0];
    if (!file || !String(file.body || "").trim()) return { ok: false, reason: "empty" };
    if (typeof addProjectCdItem === "function") {
      const item = await addProjectCdItem(file.body as string, file.name, {
        sourceDocumentId: file.id,
        sourceKind: "markdown",
      });
      if (!item) return { ok: false, reason: "attach-failed" };
      if (typeof window.AISystem6WindowManager.openWindow === "function") window.AISystem6WindowManager.openWindow("projectCd");
      return { ok: true, outputObjectIds: [item.id], destination: "projectCd" };
    }
    return { ok: false, reason: "no-handler" };
  },
});

registerApplication({
  id: "clioTalk",
  labelKey: "assistant_label",
  windowName: "assistant",
  acceptedItemKinds: ["chat"],
  acceptedIntents: ["open", "read", "edit", "attach"],
  defaultOpener: true,
  recordsRuns: [],
  handler: async (items) => {
    const file = items[0];
    if (!file) return { ok: false, reason: "missing" };
    if (typeof openChatFileWindow === "function") openChatFileWindow(file.id);
    return { ok: true };
  },
});

// 文思泉涌 (the blog writing studio): a text manuscript handed over with the
// publish intent becomes a new draft there ("把稿交进文思泉涌"); open/edit just
// open the studio window. The publish vocabulary itself is lane A's word-list
// change; normalizeApplicationIntent drops the intent silently until it lands,
// and this descriptor then starts routing without another edit.
registerApplication({
  id: "wensiQuanyong",
  labelKey: "wensi_quanyong_label",
  windowName: "wensiQuanyong",
  acceptedItemKinds: ["text"],
  acceptedIntents: ["open", "edit", "publish"],
  recordsRuns: ["publish"],
  handler: async (items, context) => {
    const file = items[0];
    if (!file) return { ok: false, reason: "missing" };
    const studio = window.AISystem6WensiQuanyong;
    if (context.intent === "publish") {
      if (typeof studio?.openDraftFromText !== "function") return { ok: false, reason: "no-handler" };
      const opened = await studio.openDraftFromText({ title: String(file.name || ""), body: String(file.body || "") });
      if (!opened) return { ok: false, reason: "draft-failed" };
      // The draft becomes the studio's working copy; the source was read.
      return { ok: true, affectedObjectIds: [file.id], destination: "wensiQuanyong" };
    }
    if (typeof studio?.open !== "function") return { ok: false, reason: "no-handler" };
    return { ok: !!(await studio.open()) };
  },
});

// ---- Application lifecycle -----------------------------------------------
// Optional. An application that registers no lifecycle behaves exactly as it
// did before: the desktop only calls hooks an app declared.
//
//   onSuspend()  save recoverable state, stop the continuing cost
//   onResume()   bring the running app back; never re-initialize it
//   onDispose()  release everything
//
// The registry owns the state machine and the error boundary, and reads no
// DOM: the caller decides which applications are in the foreground and hands
// that set in. The same contract therefore covers a hidden window, a hidden
// MultiFinder app, and a backgrounded Home Screen App.

export const applicationLifecycles: Map<string, ApplicationLifecycleRecord> = new Map();
// One application can have more than one part that must hear its lifecycle:
// an extracted app's frame and the desk-side engine it drives (Soundscape's
// player keeps the audio while the frame is its window). A registration names
// its part; the unnamed part is the default, and registering it again replaces
// it, exactly as before parts existed. Every part's hook runs, in the order the
// parts first registered.
/**
 * @typedef {(event: { appId: string, reason: string }) => unknown} LifecycleHook
 * @typedef {{ part?: string, onSuspend?: LifecycleHook, onResume?: LifecycleHook, onDispose?: LifecycleHook }} LifecycleHandlers
 */
type LifecycleHook = (event: { appId: string, reason: string }) => unknown;
type LifecycleHandlers = { part?: string, onSuspend?: LifecycleHook, onResume?: LifecycleHook, onDispose?: LifecycleHook };
type LifecycleHookName = "onSuspend" | "onResume" | "onDispose";
type ApplicationLifecycleState = "active" | "suspended" | "disposed";
/** The vendored lane (app/vendor/unified-spec/contracts.mjs createLifecycleLane). */
interface LifecycleLane {
  setDesired(next: ApplicationLifecycleState): Promise<unknown>;
  snapshot(): { actual: ApplicationLifecycleState; running: boolean };
}
type ApplicationLifecycleRecord = {
  id: string;
  state: ApplicationLifecycleState;
  lane: LifecycleLane | null;
  onSuspend: LifecycleHook | null;
  onResume: LifecycleHook | null;
  onDispose: LifecycleHook | null;
};

// Registrations arrive through the untyped global; every hook is checked with
// typeof before it runs, so an object is all this needs to see.
function isLifecycleLane(value: unknown): value is LifecycleLane {
  return isRegistryRecord(value) && typeof value.setDesired === "function" && typeof value.snapshot === "function";
}

export const applicationLifecycleParts: Map<string,Map<string,Record<string, unknown> | null>> = new Map();

export function combinedLifecycleHook(parts: Map<string,Record<string, unknown> | null>, name: LifecycleHookName): LifecycleHook|undefined {
  const hooks = [...parts.values()].map((handlers) => handlers?.[name]).filter((hook) => typeof hook === "function");
  if (!hooks.length) return undefined;
  return async (event) => {
    for (const hook of hooks) await hook(event);
  };
}

export function registerApplicationLifecycle(appId: unknown, handlers: unknown = {}): () => void {
  const id = String(appId || "").trim();
  if (!id) throw new TypeError("Application lifecycle requires an app id.");
  const ownHandlers = isRegistryRecord(handlers) ? handlers : null;
  const part = String(ownHandlers?.part || "");
  const parts = applicationLifecycleParts.get(id) || new Map<string, Record<string, unknown> | null>();
  parts.set(part, ownHandlers);
  applicationLifecycleParts.set(id, parts);
  installApplicationLifecycleRecord(id, {
    onSuspend: combinedLifecycleHook(parts, "onSuspend"),
    onResume: combinedLifecycleHook(parts, "onResume"),
    onDispose: combinedLifecycleHook(parts, "onDispose"),
  });
  return () => {
    if (parts.get(part) !== ownHandlers) return;
    parts.delete(part);
    if (!parts.size) {
      applicationLifecycleParts.delete(id);
      applicationLifecycles.delete(id);
      return;
    }
    installApplicationLifecycleRecord(id, {
      onSuspend: combinedLifecycleHook(parts, "onSuspend"),
      onResume: combinedLifecycleHook(parts, "onResume"),
      onDispose: combinedLifecycleHook(parts, "onDispose"),
    });
  };
}

export function installApplicationLifecycleRecord(id: string, handlers: LifecycleHandlers): ApplicationLifecycleRecord {
  // W05: the vendored lane contract is lazy; ask for it now and upgrade this
  // record (and any earlier lane-less ones) when it arrives. Until then the
  // legacy hook path below keeps working — the upgrade is behavior-preserving.
  if (!window.ClioWorksUnifiedContracts && typeof ensureUnifiedSpecContractsModule === "function") {
    ensureUnifiedSpecContractsModule()
      .then(() => upgradeLifecycleLanes())
      .catch(() => {});
  }
  const hook = (name: LifecycleHookName): LifecycleHook | null => {
    const handler = handlers[name];
    return typeof handler === "function" ? handler : null;
  };
  // ClioWorks unified spec (W05): each application instance carries its own
  // lifecycle lane (the vendored reference contract createLifecycleLane).
  // One lane per app means a slow suspend never blocks another application's
  // transitions, and a fast suspend→resume flip during one hook's await
  // converges: after the hook settles, the lane re-reads the LATEST desired
  // state and continues toward it, instead of the stale transition winning.
  const contracts = window.ClioWorksUnifiedContracts;
  const createdLane = contracts?.createLifecycleLane
    ? contracts.createLifecycleLane({
        suspend: async () => { await hook("onSuspend")?.({ appId: id, reason: pendingReasons.get(id) || "" }); },
        resume: async () => { await hook("onResume")?.({ appId: id, reason: pendingReasons.get(id) || "" }); },
        dispose: async () => { await hook("onDispose")?.({ appId: id, reason: pendingReasons.get(id) || "" }); },
      }, "active")
    : null;
  const lane = isLifecycleLane(createdLane) ? createdLane : null;
  const record: ApplicationLifecycleRecord = {
    id,
    state: "active",
    lane,
    onSuspend: hook("onSuspend"),
    onResume: hook("onResume"),
    onDispose: hook("onDispose"),
  };
  applicationLifecycles.set(id, record);
  return record;
}

// The reason a drive was requested with, consumed by whichever hook run the
// lane performs for it (a queued drive overwrites it — the last request's
// reason is what the settling hook should see).
export const pendingReasons: Map<string, string> = new Map();

/** Attach lanes to records registered before the lazy contract arrived.
 * Behavior-preserving: a record already driving through runApplicationLifecycle
 * Hook switches to the lane mid-flight safely, because both paths converge on
 * the same hooks and the lane starts from the record's CURRENT state. */
export function upgradeLifecycleLanes() {
  const contract = window.ClioWorksUnifiedContracts;
  if (!contract?.createLifecycleLane) return;
  for (const record of applicationLifecycles.values()) {
    if (record.lane) continue;
    const createdLane = contract.createLifecycleLane({
      suspend: async () => { await record.onSuspend?.({ appId: record.id, reason: pendingReasons.get(record.id) || "" }); },
      resume: async () => { await record.onResume?.({ appId: record.id, reason: pendingReasons.get(record.id) || "" }); },
      dispose: async () => { await record.onDispose?.({ appId: record.id, reason: pendingReasons.get(record.id) || "" }); },
    }, record.state === "active" ? "active" : record.state === "suspended" ? "suspended" : "disposed");
    record.lane = isLifecycleLane(createdLane) ? createdLane : null;
  }
}

/** Drive one app's lane toward the desired state. Returns the lane's promise
 * when the vendored contract is available, so failures stay per-app. */
export async function driveLifecycleLane(record: ApplicationLifecycleRecord, nextState: ApplicationLifecycleState, reason: unknown): Promise<boolean> {
  pendingReasons.set(record.id, String(reason || ""));
  if (record.lane) {
    try {
      await record.lane.setDesired(nextState);
      // The lane may have converged through MORE than one transition (a
      // suspend→resume flip while the first hook was in flight), so the
      // record's settled state is whatever the lane actually reached.
      record.state = record.lane.snapshot().actual;
      return true;
    } catch (error) {
      // The lane rejects all current waiters on a hook failure; the record's
      // state stays at the last settled value and future transitions retry.
      console.warn(`Application ${record.id} transition to ${nextState} failed.`, error);
      record.state = record.lane.snapshot().actual;
      return false;
    }
  }
  return runApplicationLifecycleHook(record, nextState === "suspended" ? "onSuspend" : nextState === "active" ? "onResume" : "onDispose", nextState, reason);
}

export function getApplicationLifecycleState(appId: unknown): ApplicationLifecycleState | "" {
  return applicationLifecycles.get(String(appId || ""))?.state || "";
}

// A throwing hook must not wedge the app: the state still advances, so an app
// whose suspend half-failed can still be resumed instead of staying dark.
export async function runApplicationLifecycleHook(record: ApplicationLifecycleRecord, hookName: LifecycleHookName, nextState: ApplicationLifecycleState, reason: unknown): Promise<boolean> {
  const handler = record[hookName];
  record.state = nextState;
  if (!handler) return true;
  try {
    await handler({ appId: record.id, reason: String(reason || "") });
    return true;
  } catch (error) {
    console.warn(`Application ${record.id} ${hookName} failed.`, error);
    return false;
  }
}

export async function suspendApplication(appId: unknown, reason: unknown = ""): Promise<boolean> {
  const record = applicationLifecycles.get(String(appId || ""));
  if (!record || record.state === "disposed") return false;
  // A settled no-op stays free: suspending an already-suspended (and not
  // mid-transition) app runs nothing. Mid-flight (lane running) requests go
  // through — the lane converges them (W05).
  if (record.state === "suspended" && !(record.lane && record.lane.snapshot().running)) return false;
  return driveLifecycleLane(record, "suspended", reason);
}

export async function resumeApplication(appId: unknown, reason: unknown = ""): Promise<boolean> {
  const record = applicationLifecycles.get(String(appId || ""));
  if (!record || record.state === "disposed") return false;
  if (record.state === "active" && !(record.lane && record.lane.snapshot().running)) return false;
  return driveLifecycleLane(record, "active", reason);
}

// Total release. Nothing resumes a disposed app; its next attach registers the
// lifecycle again, and that is what makes it active.
export async function disposeApplication(appId: unknown, reason: unknown = ""): Promise<boolean> {
  const record = applicationLifecycles.get(String(appId || ""));
  if (!record || record.state === "disposed") return false;
  return driveLifecycleLane(record, "disposed", reason);
}

export async function syncApplicationLifecycle({ foregroundAppIds = [], documentHidden = false, reason = "" }: { foregroundAppIds?: unknown[] | Set<unknown>; documentHidden?: boolean; reason?: string; } = {}): Promise<boolean[]> {
  const foreground = foregroundAppIds instanceof Set ? foregroundAppIds : new Set(foregroundAppIds);
  const pending: Promise<boolean>[] = [];
  for (const record of applicationLifecycles.values()) {
    if (record.state === "disposed") continue;
    const shouldRun = !documentHidden && foreground.has(record.id);
    if (shouldRun && record.state === "suspended") {
      pending.push(resumeApplication(record.id, reason || "foreground"));
    } else if (!shouldRun && record.state === "active") {
      pending.push(suspendApplication(record.id, reason || "background"));
    }
  }
  return Promise.all(pending);
}

window.AISystem6ApplicationRegistry = Object.freeze({
  intents: applicationIntents,
  registerApplication,
  getApplication,
  // The registry reads by id and registers by id; this enumerator is what
  // surfaces that must list every application (the guest bridge's
  // list_desk_applications) read instead of hard-coding the ids.
  applications: () => [...applicationsById.values()],
  resolveApplicationForItem,
  dispatchApplicationIntent,
  resolveProjectObject,
  applicationObjectAvailability,
  openProjectObject,
  itemKind: applicationItemKind,
  applicationsForItemKind: (kind: unknown) => [...applicationsById.values()].filter((a) => typeof kind === "string" && a.acceptedItemKinds.includes(kind) && a.acceptedIntents.includes("open")),
  registerApplicationLifecycle,
  upgradeLifecycleLanes,
  getApplicationLifecycleState,
  suspendApplication,
  resumeApplication,
  disposeApplication,
  syncApplicationLifecycle,
});
