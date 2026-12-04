// @ts-check

// A local handle on the desk-state save (floppy budget).
import { activeProjectId, chatFiles, chatFolders, keyvalStoreName, projectCdItems, projectReferences, projects, scraps, trashItems } from "../../app.ts";
import { createDocumentRevision } from "./document-revisions.ts";
import { pushSystemNotification } from "./persistence-status.ts";
import { renderDocuments } from "../windows/windows/documents/window.ts";
import { renderProjectCd } from "../windows/windows/project-cd/window.ts";
import { renderProjectDisks } from "../windows/windows/project-disk/window.ts";
import { renderScraps } from "../windows/windows/scrapbook/window.ts";
import { renderTrash } from "../windows/windows/trash/window.ts";
import { tr } from "./config.ts";

export const saveDM = window.AISystem6DeskState.saveDeskState;
// Invisible background maintenance: "Rebuild Desktop" and "Project Disk First
// Aid" as internal hygiene instead of user tools. It runs on boot idle, on
// project mount/switch, and after backup imports. Document bodies and other
// user-authored content are never rewritten. Derived indexes can be rebuilt.
//
// Repairs follow a two-phase pipeline:
//   1. planDesktopMaintenance() detects issues without mutating anything and
//      returns a repair plan (dry run).
//   2. applyMaintenancePlan() executes the plan and records a bounded Repair
//      Record with a pre-repair snapshot id.
//
// Every relation field is typed (folderId -> folder, parentChatId -> file,
// referenceId -> reference, aliasTarget.kind -> its own kind). A duplicated
// record id never triggers a guess-based remap: the first legal record keeps
// the id, later duplicates are renumbered with a Repair Receipt, and relations
// that only know the old id keep pointing at the first record. Only a
// dangling relation (no object of the typed kind has that id) is repaired.
//
// Derived-index rebuilds are silent. Repairs that touch persistent project
// data persist the snapshot FIRST, then apply, then persist the desk state,
// then record the repair — a failure never leaves a modified project without
// a persisted recovery point.

/** What every planned repair names: the record, the field, and why. */
type MaintenanceRepairBase={
collection: string;
record: DeskRecord;
field: string;
targetKind?: string;
previousValue: string;
reason: string;
};

/**
 * One planned repair. An id repair carries the fresh id; any other repair's
 * `nextValue` is the new value, null to move a record to the root, or
 * undefined to drop a dangling relation.
 */
export type MaintenanceRepairItem=
| MaintenanceRepairBase & { kind: "duplicate-id" | "missing-id"; nextValue: string; }
| MaintenanceRepairBase & { kind: "orphan-parent" | "folder-cycle" | "orphan-folder" | "dangling-link" | "orphan-project"; nextValue: string | null | undefined; };

/** A batch of planned repairs. */
export type MaintenancePlan={ items: MaintenanceRepairItem[]; reason?: string; touchesProjectData?: boolean; };

/** A receipt as appendRepairReceipt reads it; every field is normalized there. */
export type MaintenanceRepairReceiptInput={ kind?: unknown; field?: unknown; previousValue?: unknown; action?: unknown; detectedAt?: unknown; };

/** The collections a repair touched, copied before it ran. */
export type MaintenanceSnapshot={ id: string; takenAt: string; reason: string; collections: Record<string, DeskRecord[]>; };

/** What applyMaintenancePlan changed. */
export type MaintenanceApplied={
changedRecords: { collection: string; recordId: unknown; fields: { field: string; previousValue: string; nextValue: string | null | undefined; }[]; }[];
oldNewIds: { old: string; new: string; }[];
removedDanglingRelations: { collection: string; recordId: unknown; field: string; previousValue: string; }[];
};

/** The derived-index queue as this module reads it (core/derived-index-queue.js). */
type MaintenanceDerivedIndexQueue={
getState?: () => ReturnType<Window["AISystem6DerivedIndexRuntime"]["createDerivedIndexState"]>;
rebuildProject: typeof import("./derived-index-queue.ts").rebuildDerivedIndexProject;
afterProjectCommit: (options?: { silent?: boolean; }) => unknown;
};

(window as Window & { AISystem6DesktopMaintenanceLoaded?: boolean; }).AISystem6DesktopMaintenanceLoaded = true;

export let maintenanceTimer: ReturnType<typeof setTimeout> | undefined = undefined;
export let maintenanceRunning = false;

export function scheduleDesktopMaintenanceRun(reason = "event") {
  clearTimeout(maintenanceTimer);
  maintenanceTimer = setTimeout(() => {
    runDesktopMaintenance(reason);
  }, 400);
}

export const maxRepairReceipts = 16;
export const maxRepairRecords = 24;
export const maxMaintenanceSnapshots = 8;
export const maintenanceSnapshotKey = "desktopMaintenanceSnapshots:v1";
export const maintenanceRepairKey = "desktopMaintenanceRepairs:v1";

// Typed relation schema: every relation field names the kind of record it may
// point at. A relation id is only ever compared against objects of its own
// kind — string equality across kinds is meaningless and is never remapped.
export const relationTargetKinds = Object.freeze({
  folderId: "folder",
  parentId: "folder",
  parentChatId: "file",
  sourceChatId: "file",
  sourceFileId: "file",
  sourceDocumentId: "file",
  claimCheckId: "file",
  referenceId: "reference",
  sourceReferenceId: "reference",
});

// aliasTarget carries its own kind on the record ("file" | "scrap" |
// "reference"); the target kind is read from the record, never guessed.
export const aliasTargetKinds = Object.freeze(["file", "scrap", "reference"]);

export function aliasTargetKind(record: DeskRecord | null | undefined): string {
  const kind = String((record?.aliasTarget as { kind?: unknown; } | null | undefined)?.kind || "");
  return aliasTargetKinds.includes(kind) ? kind : "";
}

export function maintenanceCollectionEntries(): { name: string; records: DeskRecord[]; }[] {
  return [
    { name: "projects", records: projects },
    { name: "chatFiles", records: chatFiles },
    { name: "chatFolders", records: chatFolders },
    { name: "scraps", records: scraps },
    { name: "projectReferences", records: projectReferences },
    { name: "projectCdItems", records: projectCdItems },
    { name: "trashItems", records: trashItems },
  ];
}

export function collectionForName(name: string): DeskRecord[] | null {
  return maintenanceCollectionEntries().find((entry) => entry.name === name)?.records || null;
}

// Every typed relation field plus the aliasTarget envelope. Both directions
// are covered: the id's own record and any record whose field references it.
export const relationFieldNames = Object.keys(relationTargetKinds);

// A repair receipt records one bounded repair on the record it happened to.
// previousValue uses a deliberately neutral field name: backup remapping
// (project-disk-backup.js remapRelations) maps known relation fields by name,
// so storing a stale id under "previousValue" keeps it out of the remap path
// and preserves the historical value verbatim. Receipts are deduplicated on
// kind + field + previousValue + action and capped at the most recent 16.
export function appendRepairReceipt(record: DeskRecord | null | undefined, receipt: MaintenanceRepairReceiptInput | null | undefined): boolean {
  if (!record || typeof record !== "object" || !receipt || typeof receipt !== "object") return false;
  const normalized = {
    kind: String(receipt.kind || ""),
    field: String(receipt.field || ""),
    previousValue: String(receipt.previousValue ?? ""),
    action: String(receipt.action || ""),
    detectedAt: String(receipt.detectedAt || new Date().toISOString()),
  };
  if (!normalized.kind || !normalized.field || !normalized.action) return false;
  const existing: (MaintenanceRepairReceiptInput | null | undefined)[] = Array.isArray(record.repairReceipts) ? record.repairReceipts : [];
  const duplicate = existing.some((entry) =>
    entry
      && entry.kind === normalized.kind
      && entry.field === normalized.field
      && entry.previousValue === normalized.previousValue
      && entry.action === normalized.action
  );
  if (duplicate) return false;
  record.repairReceipts = existing.concat(normalized).slice(-maxRepairReceipts);
  return true;
}

// ---- Dry-run planning ------------------------------------------------------

export function planRecordIdRepairs(collectionName: string, records: DeskRecord[], projectId: unknown): MaintenanceRepairItem[] {
  const plan: MaintenanceRepairItem[] = [];
  const seen: Set<string> = new Set();
  records.forEach((item) => {
    if (item?.projectId !== projectId) return;
    const id = String(item.id || "");
    if (!id || seen.has(id)) {
      plan.push({
        kind: id ? "duplicate-id" : "missing-id",
        collection: collectionName,
        record: item,
        field: "id",
        previousValue: id,
        nextValue: crypto.randomUUID(),
        reason: id ? "duplicate record id" : "record without id",
      });
    } else {
      seen.add(id);
    }
  });
  return plan;
}

export function planFolderParentRepairs(projectId: unknown): MaintenanceRepairItem[] {
  const plan: MaintenanceRepairItem[] = [];
  const folders = (chatFolders as DeskRecord[]).filter((folder) => folder.projectId === projectId);
  const byId: Map<unknown, DeskRecord> = new Map(folders.map((folder) => [folder.id, folder]));
  folders.forEach((folder) => {
    const parent = folder.parentId;
    if (!parent) return;
    const parentFolder = byId.get(parent);
    if (!parentFolder || parentFolder.projectId !== projectId) {
      plan.push({
        kind: "orphan-parent",
        collection: "chatFolders",
        record: folder,
        field: "parentId",
        previousValue: String(parent),
        nextValue: null,
        reason: "folder parent is missing or belongs to another project",
      });
      return;
    }
    const seen: Set<unknown> = new Set();
    let cursor: DeskRecord | null = parentFolder;
    while (cursor && !seen.has(cursor.id)) {
      if (cursor.id === folder.id) {
        plan.push({
          kind: "folder-cycle",
          collection: "chatFolders",
          record: folder,
          field: "parentId",
          previousValue: String(parent),
          nextValue: null,
          reason: "folder parent cycle",
        });
        return;
      }
      seen.add(cursor.id);
      cursor = byId.get(cursor.parentId) || null;
    }
  });
  return plan;
}

export function planFolderReferenceRepairs(projectId: unknown): MaintenanceRepairItem[] {
  const plan: MaintenanceRepairItem[] = [];
  const folderIds: Set<unknown> = new Set((chatFolders as DeskRecord[]).filter((folder) => folder.projectId === projectId).map((folder) => folder.id));
  ["chatFiles", "scraps", "projectCdItems"].forEach((collectionName) => {
    const records = collectionForName(collectionName);
    (records || []).forEach((item) => {
      if (item?.projectId !== projectId || !item.folderId) return;
      if (!folderIds.has(item.folderId)) {
        plan.push({
          kind: "orphan-folder",
          collection: collectionName,
          record: item,
          field: "folderId",
          previousValue: String(item.folderId),
          nextValue: null,
          reason: "record points at a missing folder",
        });
      }
    });
  });
  return plan;
}

export function planDanglingLinkRepairs(projectId: unknown): MaintenanceRepairItem[] {
  const plan: MaintenanceRepairItem[] = [];
  const fileIds: Set<unknown> = new Set((chatFiles as DeskRecord[]).filter((file) => file.projectId === projectId).map((file) => file.id));
  const scrapIds: Set<unknown> = new Set((scraps as DeskRecord[]).filter((scrap) => scrap.projectId === projectId).map((scrap) => scrap.id));
  const referenceIds: Set<unknown> = new Set((projectReferences as DeskRecord[]).filter((ref) => ref.projectId === projectId).map((ref) => ref.id));
  const fileLinkFields = ["parentChatId", "sourceChatId", "sourceDocumentId"];
  const planDangling = (record: DeskRecord, collection: string, field: string, targetKind: string, previousValue: unknown, reason: string) => {
    if (!previousValue) return;
    plan.push({
      kind: "dangling-link",
      collection,
      record,
      field,
      targetKind,
      previousValue: String(previousValue),
      nextValue: undefined,
      reason,
    });
  };
  (chatFiles as DeskRecord[]).forEach((file) => {
    if (file?.projectId !== projectId) return;
    fileLinkFields.forEach((field) => {
      if (file[field] && !fileIds.has(String(file[field]))) {
        planDangling(file, "chatFiles", field, "file", file[field], "file points at a missing project file");
      }
    });
    if (file.referenceId && !referenceIds.has(file.referenceId)) {
      planDangling(file, "chatFiles", "referenceId", "reference", file.referenceId, "file points at a missing project reference");
    }
    const aliasKind = aliasTargetKind(file);
    const alias = file.aliasTarget as { id?: unknown } | null | undefined; // checked to be an object on the next line
    if (alias && typeof alias === "object" && aliasKind) {
      const targetIds = aliasKind === "scrap" ? scrapIds : aliasKind === "reference" ? referenceIds : fileIds;
      if (alias.id && !targetIds.has(alias.id)) {
        planDangling(file, "chatFiles", "aliasTarget.id", aliasKind, alias.id, `alias points at a missing ${aliasKind}`);
      }
    }
  });
  scraps.forEach((scrap) => {
    if (scrap?.projectId !== projectId) return;
    ["sourceFileId", "sourceDocumentId"].forEach((field) => {
      if (scrap[field] && !fileIds.has(String(scrap[field]))) {
        planDangling(scrap, "scraps", field, "file", scrap[field], "scrap points at a missing project file");
      }
    });
    ["sourceReferenceId", "referenceId"].forEach((field) => {
      if (scrap[field] && !referenceIds.has(String(scrap[field]))) {
        planDangling(scrap, "scraps", field, "reference", scrap[field], "scrap points at a missing project reference");
      }
    });
  });
  projectCdItems.forEach((item) => {
    if (item?.projectId !== projectId) return;
    ["sourceDocumentId", "claimCheckId"].forEach((field) => {
      if (item[field] && !fileIds.has(String(item[field]))) {
        planDangling(item, "projectCdItems", field, "file", item[field], "Project CD item points at a missing project file");
      }
    });
  });
  return plan;
}

export function planOrphanRetention(): MaintenanceRepairItem[] {
  const plan: MaintenanceRepairItem[] = [];
  const projectIds: Set<unknown> = new Set((projects as DeskRecord[]).map((project) => project.id));
  projectCdItems.forEach((item) => {
    if (!item || projectIds.has(item.projectId)) return;
    if (hasRetentionReceipt(item, String(item.projectId ?? ""))) return;
    plan.push({
      kind: "orphan-project",
      collection: "projectCdItems",
      record: item,
      field: "projectId",
      previousValue: String(item.projectId ?? ""),
      nextValue: String(item.projectId ?? ""),
      reason: "Project CD item belongs to a missing project; retained",
    });
  });
  trashItems.forEach((item) => {
    if (!item || projectIds.has(item.projectId)) return;
    if (hasRetentionReceipt(item, String(item.projectId ?? ""))) return;
    plan.push({
      kind: "orphan-project",
      collection: "trashItems",
      record: item,
      field: "projectId",
      previousValue: String(item.projectId ?? ""),
      nextValue: String(item.projectId ?? ""),
      reason: "trash item belongs to a missing project; retained",
    });
  });
  return plan;
}

// An orphan that already carries a retained receipt for this exact project id
// is a known, reported situation — re-planning it on every sweep would make
// maintenance non-idempotent and trigger a pointless save each boot.
export function hasRetentionReceipt(record: DeskRecord, projectIdValue: unknown): boolean {
  return ((record.repairReceipts || []) as (MaintenanceRepairReceiptInput | null | undefined)[]).some((receipt) =>
    receipt
      && receipt.kind === "orphan-project"
      && receipt.field === "projectId"
      && String(receipt.previousValue) === String(projectIdValue)
      && receipt.action === "retained"
  );
}

/**
 * Dry run: detect every repair that would touch project data without mutating
 * anything. Returns { items, touchesProjectData, relationSchema }.
 *
 * A duplicated or missing record id only ever renumbers the affected record
 * (the first legal record keeps its id; later duplicates get a fresh id and a
 * Repair Receipt). Relations are never rewritten by string equality: a field
 * that still carries the old id resolves to the first record that kept it,
 * which is exactly the conservative meaning the user asked to preserve. The
 * typed relationSchema is returned so callers and future evidence-based
 * repairs can reason about what each field may point at.
 */
export function planDesktopMaintenance(projectId: unknown): MaintenancePlan & { touchesProjectData: boolean; relationSchema: Record<string, string>; } {
  const items = [
    ...planRecordIdRepairs("chatFolders", chatFolders, projectId),
    ...planRecordIdRepairs("chatFiles", chatFiles, projectId),
    ...planRecordIdRepairs("scraps", scraps, projectId),
    ...planRecordIdRepairs("projectReferences", projectReferences, projectId),
    ...planRecordIdRepairs("projectCdItems", projectCdItems, projectId),
    ...planFolderParentRepairs(projectId),
    ...planFolderReferenceRepairs(projectId),
    ...planDanglingLinkRepairs(projectId),
    ...planOrphanRetention(),
  ];

  // Orphan retention is global (not project-scoped) and the planner runs per
  // project, so dedupe only those. Every other planned repair is per-record
  // and must survive intact — including two records that share one id.
  const merged: MaintenanceRepairItem[] = [];
  const orphanSeen: Set<string> = new Set();
  items.forEach((item) => {
    if (item.kind === "orphan-project") {
      const orphanKey = `${item.collection}:${item.previousValue}`;
      if (orphanSeen.has(orphanKey)) return;
      orphanSeen.add(orphanKey);
    }
    merged.push(item);
  });
  return {
    items: merged,
    touchesProjectData: merged.length > 0,
    relationSchema: {
      ...relationTargetKinds,
      aliasTarget: "aliasTarget.kind",
    },
  };
}

export function planDerivedIndexRepairs(): { items: ({ kind: "rebuild-index"; projectId: string; } | { kind: "resync-index"; })[]; reason: string; } {
  const queue = window.AISystem6DerivedIndexQueue as (MaintenanceDerivedIndexQueue & Window["AISystem6DerivedIndexQueue"]) | undefined;
  if (!queue || typeof queue.getState !== "function") return { items: [], reason: "" };
  const state = queue.getState();
  const schemaOk = state.schemaVersion === 1;
  const indexedProjects = new Set(Object.values(state.sources || {}).map((source) => source.projectId));
  const projectsNeedingBuild = projects
    .map((project) => project.id)
    .filter((projectId) => projectHasIndexableContent(projectId) && !indexedProjects.has(projectId));
  const staleSources = Object.values(state.sources || {})
    // Object.values yields only the products that are there.
    .filter((source) => (Object.values(source.products || {}) as { stale?: boolean; }[]).some((product) => product.stale));
  if (!schemaOk || projectsNeedingBuild.length) {
    const rebuildIds = !schemaOk ? projects.map((project) => project.id) : projectsNeedingBuild;
    return {
      items: rebuildIds.map((projectId) => ({ kind: "rebuild-index", projectId })),
      reason: !schemaOk ? "derived index schema mismatch" : "projects missing derived indexes",
    };
  }
  if (staleSources.length) {
    return { items: [{ kind: "resync-index" }], reason: "stale derived products" };
  }
  return { items: [], reason: "" };
}

// ---- Snapshot + repair records --------------------------------------------

export function maintenanceSnapshotForPlan(plan: MaintenancePlan, reason: string): MaintenanceSnapshot {
  const touchedCollections = new Set(plan.items.map((item) => item.collection));
  const collections: Record<string, DeskRecord[]> = {};
  maintenanceCollectionEntries().forEach(({ name, records }) => {
    if (!touchedCollections.has(name)) return;
    collections[name] = records.map((record) => structuredClone(record));
  });
  return {
    id: crypto.randomUUID(),
    takenAt: new Date().toISOString(),
    reason,
    collections,
  };
}

export function buildRepairRecord(plan: MaintenancePlan, snapshotId: string, applied: MaintenanceApplied) {
  return {
    id: crypto.randomUUID(),
    createdAt: new Date().toISOString(),
    reason: plan.reason || "maintenance",
    snapshotId,
    touchesProjectData: true,
    changedRecords: applied.changedRecords,
    oldNewIds: applied.oldNewIds,
    removedDanglingRelations: applied.removedDanglingRelations,
    repairCount: plan.items.length,
  };
}

export async function readKeyvalEntry(key: string, fallback: unknown): Promise<unknown> {
  try {
    const value = await window.AISystem6StoragePort.get(keyvalStoreName, key);
    return value === undefined ? fallback : value;
  } catch (error) {
    console.warn("Desktop maintenance could not read its records.", error);
    return fallback;
  }
}

export async function writeKeyvalEntry(key: string, value: unknown): Promise<boolean> {
  try {
    await window.AISystem6StoragePort.putKeyed(keyvalStoreName, value, key);
    return true;
  } catch (error) {
    console.warn("Desktop maintenance could not save its records.", error);
    return false;
  }
}

export async function appendMaintenanceRepairRecord(record: ReturnType<typeof buildRepairRecord>): Promise<boolean> {
  const existing = await readKeyvalEntry(maintenanceRepairKey, []);
  const next = [record, ...(Array.isArray(existing) ? existing : [])].slice(0, maxRepairRecords);
  return writeKeyvalEntry(maintenanceRepairKey, next);
}

export async function appendMaintenanceSnapshot(snapshot: MaintenanceSnapshot): Promise<boolean> {
  const existing = await readKeyvalEntry(maintenanceSnapshotKey, []);
  const next = [snapshot, ...(Array.isArray(existing) ? existing : [])].slice(0, maxMaintenanceSnapshots);
  return writeKeyvalEntry(maintenanceSnapshotKey, next);
}

export async function restoreMaintenanceSnapshot(snapshotId: unknown): Promise<boolean> {
  const snapshots = await readKeyvalEntry(maintenanceSnapshotKey, []);
  // Snapshots are the ones appendMaintenanceSnapshot stored.
  const snapshot = ((Array.isArray(snapshots) ? snapshots : []) as (MaintenanceSnapshot | null | undefined)[]).find((entry) => entry?.id === snapshotId);
  if (!snapshot?.collections) return false;
  Object.entries(snapshot.collections).forEach(([collectionName, records]) => {
    const target = collectionForName(collectionName);
    if (!target) return;
    target.splice(0, target.length, ...records.map((record) => structuredClone(record)));
  });
  const saved = await saveDM();
  if (!saved) return false;
  renderDocuments?.();
  renderProjectDisks?.();
  renderScraps?.();
  renderTrash?.();
  renderProjectCd?.();
  pushSystemNotification?.(tr("maintenance_restored", snapshot.reason || "maintenance"), {
    windowName: "notificationCenter",
  });
  return true;
}

export async function listMaintenanceRepairs() {
  return readKeyvalEntry(maintenanceRepairKey, []);
}

// ---- Apply ----------------------------------------------------------------

export function applyMaintenancePlan(plan: MaintenancePlan): MaintenanceApplied {
  const changedRecords: MaintenanceApplied["changedRecords"] = [];
  const oldNewIds: MaintenanceApplied["oldNewIds"] = [];
  const removedDanglingRelations: MaintenanceApplied["removedDanglingRelations"] = [];
  const changedByCollection: Map<string, Map<unknown, MaintenanceApplied["changedRecords"][number]["fields"]>> = new Map();

  plan.items.forEach((item) => {
    const record = item.record;
    if (!record) return;
    if (item.kind === "duplicate-id" || item.kind === "missing-id") {
      appendRepairReceipt(record, {
        kind: item.kind,
        field: "id",
        previousValue: item.previousValue,
        action: "reassigned-id",
      });
      record.id = item.nextValue;
      oldNewIds.push({ old: String(item.previousValue || ""), new: item.nextValue });
    } else if (item.nextValue === undefined) {
      appendRepairReceipt(record, {
        kind: item.kind,
        field: item.field,
        previousValue: item.previousValue,
        action: item.kind === "dangling-link" ? "quarantined" : "moved-to-root",
      });
      if (item.kind === "dangling-link") {
        removedDanglingRelations.push({
          collection: item.collection,
          recordId: record.id,
          field: item.field,
          previousValue: item.previousValue,
        });
      }
      if (item.field === "aliasTarget.id") {
        record.aliasTarget = null;
      } else {
        delete record[item.field];
      }
    } else {
      record[item.field] = item.nextValue;
      appendRepairReceipt(record, {
        kind: item.kind,
        field: item.field,
        previousValue: item.previousValue,
        action: item.kind === "orphan-project" ? "retained" : "moved-to-root",
      });
    }

    const entry = changedByCollection.get(item.collection) || new Map();
    const fields = entry.get(record.id) || [];
    fields.push({ field: item.field, previousValue: item.previousValue, nextValue: item.nextValue });
    entry.set(record.id, fields);
    changedByCollection.set(item.collection, entry);
  });

  changedByCollection.forEach((fieldsByRecord, collection) => {
    fieldsByRecord.forEach((fields, recordId) => {
      changedRecords.push({ collection, recordId, fields });
    });
  });
  return { changedRecords, oldNewIds, removedDanglingRelations };
}

export async function runDesktopMaintenance(reason = "event") {
  if (maintenanceRunning) return;
  maintenanceRunning = true;
  try {
    const indexPlan = planDerivedIndexRepairs();
    const dataPlan: MaintenancePlan & { touchesProjectData: boolean; } = {
      items: [],
      reason,
      touchesProjectData: false,
    };
    const projectIds = new Set(projects.map((project) => project.id));
    projectIds.forEach((projectId) => {
      const plan = planDesktopMaintenance(projectId);
      dataPlan.items.push(...plan.items);
      dataPlan.reason = dataPlan.reason || plan.reason;
    });
    dataPlan.touchesProjectData = dataPlan.items.length > 0;

    if (!dataPlan.touchesProjectData) {
      if (indexPlan.items.length) {
        const queue = window.AISystem6DerivedIndexQueue as (MaintenanceDerivedIndexQueue & Window["AISystem6DerivedIndexQueue"]) | undefined;
        indexPlan.items.forEach((item) => {
          // A failed rebuild leaves the source data as it was; the queue reports it.
          if (item.kind === "rebuild-index") Promise.resolve(queue?.rebuildProject(item.projectId, { silent: true })).catch(() => {});
          else if (item.kind === "resync-index") queue?.afterProjectCommit({ silent: true });
        });
        console.info(`[AI System 6] Desktop maintenance (${reason}): ${indexPlan.items.map((item) => item.kind).join(", ")}`);
      } else {
        console.info(`[AI System 6] Desktop maintenance (${reason}): nothing needed`);
      }
      return;
    }

    // Project data changes follow a strict durability order:
    //   plan -> snapshot -> PERSIST snapshot -> confirm -> apply -> persist
    //   desk state -> save Repair Record -> notify.
    // If the snapshot cannot be persisted, nothing is repaired. If the desk
    // state cannot be persisted, the in-memory apply is rolled back. A Repair
    // Record failure never undoes an already-saved project, but it leaves an
    // error notification.
    const snapshot = maintenanceSnapshotForPlan(dataPlan, reason);
    const snapshotSaved = await appendMaintenanceSnapshot(snapshot);
    if (!snapshotSaved) {
      pushSystemNotification?.(tr("maintenance_snapshot_failed"), {
        windowName: "notificationCenter",
        state: "failed",
      });
      throw new Error("Desktop maintenance could not persist its pre-repair snapshot; no repairs were applied.");
    }
    if (typeof createDocumentRevision === "function") {
      for (const item of dataPlan.items.filter(
        (entry) => entry.collection === "chatFiles" && entry.record?.id && entry.record?.body !== undefined
      )) {
        try {
          await createDocumentRevision({
            // A chat file's project id and body are strings.
            projectId: (item.record.projectId as string | undefined) || activeProjectId,
            documentId: item.record.id,
            body: item.record.body as string,
            origin: "system",
            operation: "maintenance-before",
          });
        } catch (error) {
          pushSystemNotification?.(tr("maintenance_revision_failed"), {
            windowName: "notificationCenter",
            state: "failed",
          });
          throw new Error("Desktop maintenance could not persist a pre-repair revision; no repairs were applied.");
        }
      }
    }
    const applied = applyMaintenancePlan(dataPlan);
    const saved = await saveDM();
    if (!saved) {
      // Roll back the in-memory apply so a failed save never leaves a
      // half-repaired desk in front of the user.
      Object.entries(snapshot.collections).forEach(([collectionName, records]) => {
        const target = collectionForName(collectionName);
        if (!target) return;
        target.splice(0, target.length, ...records.map((record) => structuredClone(record)));
      });
      pushSystemNotification?.(tr("maintenance_save_failed"), {
        windowName: "notificationCenter",
        state: "failed",
      });
      throw new Error("Desktop maintenance could not persist its repair; in-memory changes were rolled back.");
    }
    const record = buildRepairRecord(dataPlan, snapshot.id, applied);
    const recordSaved = await appendMaintenanceRepairRecord(record);
    if (!recordSaved) {
      // The project is already persisted correctly; only the audit record
      // failed. Leave an error notification instead of rolling back.
      renderDocuments?.();
      renderProjectDisks?.();
      renderScraps?.();
      renderTrash?.();
      renderProjectCd?.();
      pushSystemNotification?.(tr("maintenance_record_failed"), {
        windowName: "notificationCenter",
        state: "failed",
      });
      console.warn(
        `[AI System 6] Desktop maintenance (${reason}): repairs persisted, but the Repair Record could not be saved.`
      );
      return;
    }
    renderDocuments?.();
    renderProjectDisks?.();
    renderScraps?.();
    renderTrash?.();
    renderProjectCd?.();
    pushSystemNotification?.(tr("maintenance_repaired", dataPlan.items.length, reason), {
      windowName: "notificationCenter",
      actionLabelKey: "view_repair_report",
    });
    console.info(
      `[AI System 6] Desktop maintenance (${reason}): ${dataPlan.items.length} repair(s), snapshot ${snapshot.id.slice(0, 8)}, record ${record.id.slice(0, 8)}`
    );
  } catch (error) {
    console.warn("Desktop maintenance failed; user data untouched.", error);
  } finally {
    maintenanceRunning = false;
  }
}

export function projectHasIndexableContent(projectId: unknown): boolean {
  return chatFiles.some((file) => file.projectId === projectId)
    || scraps.some((scrap) => scrap.projectId === projectId)
    || projectReferences.some((reference) => reference.projectId === projectId);
}

window.AISystem6DesktopMaintenance = Object.freeze({
  schedule: scheduleDesktopMaintenanceRun,
  runNow: runDesktopMaintenance,
  plan: planDesktopMaintenance,
  planDerived: planDerivedIndexRepairs,
  apply: applyMaintenancePlan,
  listRepairs: listMaintenanceRepairs,
  restoreSnapshot: restoreMaintenanceSnapshot,
});
