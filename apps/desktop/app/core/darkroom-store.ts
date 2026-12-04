// @ts-check
// 文字亮室 — where a document's darkroom record is kept.
//
// The shape and the migration are pure and live in app/core/darkroom-record.js;
// this is the durable half. It follows document-revisions.js exactly: one
// keyval entry per document, a synchronous in-memory cache, and asynchronous
// reads and writes around it.
//
// The cache is what makes the move possible without rewriting the darkroom.
// Every reader in Quick Draft asks for the negative, the layers, the locks and
// the chain synchronously, dozens of times per render. Making the store async
// would turn a move of the durable boundary into a rewrite of the surface, so
// the record is loaded once when a draft is opened and answered from memory
// afterwards, the way revisions already are.

import { keyvalStoreName } from "../../app.ts";
import type { DarkroomRecord } from "./darkroom-record.ts";

/**
 * The surface app/core/darkroom-record.js puts on window. It is in the eager
 * boot bundle (types/desk-globals.d.ts declares it present), so it has run.
 */
type DarkroomRecordGlobal = Pick<typeof import("./darkroom-record.ts"), "blankDarkroomRecord" | "darkroomStorageKey" | "migrateDarkroomRecord">
  & NonNullable<Window["AISystem6DarkroomRecord"]>;

export const darkroomCache: Map<string, DarkroomRecord> = new Map();
export const darkroomLoaded: Set<string> = new Set();

export function darkroomKey(projectId: unknown, documentId: unknown): string {
  return (window.AISystem6DarkroomRecord as DarkroomRecordGlobal).darkroomStorageKey(projectId, documentId);
}

/** Synchronous. A document with no record answers with a blank one, never null,
 * so a caller never has to ask whether a draft has been developed before. */
export function darkroomRecord(projectId: unknown, documentId: unknown) {
  if (!documentId) return (window.AISystem6DarkroomRecord as DarkroomRecordGlobal).blankDarkroomRecord();
  const key = darkroomKey(projectId, documentId);
  if (!darkroomCache.has(key)) darkroomCache.set(key, (window.AISystem6DarkroomRecord as DarkroomRecordGlobal).blankDarkroomRecord());
  return darkroomCache.get(key);
}

export function darkroomIsLoaded(projectId: unknown, documentId: unknown): boolean {
  return !documentId || darkroomLoaded.has(darkroomKey(projectId, documentId));
}

export async function loadDarkroomRecord(projectId: unknown, documentId: unknown) {
  if (!documentId) return (window.AISystem6DarkroomRecord as DarkroomRecordGlobal).blankDarkroomRecord();
  if (!darkroomStorageAvailable()) return darkroomRecord(projectId, documentId);
  const key = darkroomKey(projectId, documentId);
  if (darkroomLoaded.has(key)) return darkroomCache.get(key);
  try {
    const stored = await window.AISystem6StoragePort.get(keyvalStoreName, key);
    if (stored && typeof stored === "object") {
      // A record written before schema 2 is read as the current shape; it is
      // written back in that shape the next time anything is written.
      darkroomCache.set(key, (window.AISystem6DarkroomRecord as DarkroomRecordGlobal).migrateDarkroomRecord(stored));
    }
    darkroomLoaded.add(key);
  } catch (error) {
    // A record that could not be read must not be answered with a blank one
    // that then overwrites it: leave it unloaded so the next attempt tries
    // again, and let the caller decide whether to proceed.
    console.warn("Could not read the darkroom record.", error);
    throw error;
  }
  return darkroomCache.get(key) || (window.AISystem6DarkroomRecord as DarkroomRecordGlobal).blankDarkroomRecord();
}

/** Synchronous cache update; the durable write is awaited by the caller. */
export function setDarkroomRecord(projectId: unknown, documentId: unknown, record: DarkroomRecord | null | undefined) {
  if (!documentId) return null;
  const key = darkroomKey(projectId, documentId);
  const next = (window.AISystem6DarkroomRecord as DarkroomRecordGlobal).migrateDarkroomRecord({ ...record, updatedAt: new Date().toISOString() });
  darkroomCache.set(key, next);
  darkroomLoaded.add(key);
  return next;
}

// A missing storage runtime is not a failed write. Executable contracts run
// this module in a bare context with no IndexedDB, and a draft there has
// nothing durable to lose; a real browser always has both, so a throw from
// here is a genuine write failure and must reach the caller.
export function darkroomStorageAvailable() {
  return typeof window.AISystem6StoragePort?.get === "function";
}

export async function persistDarkroomRecord(projectId: unknown, documentId: unknown): Promise<boolean> {
  if (!documentId || !darkroomStorageAvailable()) return false;
  const key = darkroomKey(projectId, documentId);
  try {
    await window.AISystem6StoragePort.putKeyed(keyvalStoreName, darkroomCache.get(key), key);
    return true;
  } catch (error) {
    // The negative, the locks and the chain are the writer's own words. A
    // failed write reaches the caller so it can refuse to claim the develop
    // landed.
    console.warn("Could not persist the darkroom record.", error);
    throw error;
  }
}

export async function deleteDarkroomRecord(projectId: unknown, documentId: unknown): Promise<boolean> {
  if (!documentId || !darkroomStorageAvailable()) return false;
  const key = darkroomKey(projectId, documentId);
  darkroomCache.delete(key);
  darkroomLoaded.delete(key);
  try {
    await window.AISystem6StoragePort.delete(keyvalStoreName, key);
    return true;
  } catch (error) {
    console.warn("Could not delete the darkroom record.", error);
    return false;
  }
}

window.AISystem6DarkroomStore = Object.freeze({
  darkroomIsLoaded,
  darkroomStorageAvailable,
  darkroomRecord,
  deleteDarkroomRecord,
  loadDarkroomRecord,
  persistDarkroomRecord,
  setDarkroomRecord,
});
