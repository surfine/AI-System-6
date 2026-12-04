// The Chooser window's own state: which driver's page is showing, which guest
// the tool permissions are for, which guest the call list is filtered to, and
// the rail's adopted tabs. All of it is about looking; the MCP switch's
// preference is the writer's, kept in localStorage with the key boot.js reads.
//
// Held in signals so the window has one owner for it (template §3). Every
// change happens inside a function in window.ts that repaints right after it,
// in the classic order, so there is no effect to subscribe to and no second
// copy that could go stale.

import { signal } from "@preact/signals";
import type { ChooserTabRow } from "./model.ts";

/** The driver whose page shows; "search" until another tab is clicked. */
export const chooserDriver = signal("search");

/** The guest the tool-permission groups are for; "" means the first approved one. */
export const chooserToolsGuest = signal("");

/** The guest the recent-calls list shows; "" means every guest. */
export const chooserCallFilter = signal("");

/** The rail's tabs, in driver order, as the sections that exist so far name them. */
export const chooserTabs = signal<readonly ChooserTabRow[]>([]);
