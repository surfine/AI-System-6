// The Disk Peek window's own state: which disk is being read, and which stop
// on its rail is showing. All of it is about looking; nothing here writes a
// record.
//
// Held in signals so the window has one owner for it (template §3). Every
// change happens inside a function in window.ts that repaints right after it,
// in the classic order (the peek is drawn only once window.AISystem6WindowManager.openWindow has opened the
// window), so there is no effect to subscribe to and no second copy that could
// go stale.

import { signal } from "@preact/signals";

/** The disk being read; "" means the window was asked for a disk before one was chosen. */
export const diskPeekRoute = signal("");

/** The stop on the rail; "manuscript" unless the disk did not leave one. */
export const diskPeekDoc = signal("manuscript");
