// The Project Peek window's own state: which disk is being looked inside
// (empty = the overview), which row is selected, and the darkroom marks for
// the peeked disk's documents. All of it is about looking; nothing is written
// to a record.
//
// Held in signals so the window has one owner for it (template §3). Every
// change happens inside a function in window.ts that repaints right after it,
// in the classic order (the peek is drawn only once window.AISystem6WindowManager.openWindow has opened the
// window), so there is no effect to subscribe to and no second copy that could
// go stale.

import { signal } from "@preact/signals";

/** "" shows the overview: no disk is being looked inside. */
export const peekedProjectId = signal("");

/** The selected row; "" falls back to the first row (selectedPeekFile). */
export const peekedFileId = signal("");

/**
 * documentId -> version count, for documents in the peeked project that have a
 * darkroom record. Filled once when the disk is opened, so render stays sync.
 */
export const peekDarkroomVersions = signal<ReadonlyMap<string, number>>(new Map());
