// The Control Panel's own state: the section whose tab is selected. The panels
// themselves stay in index.html (they are made of the settings' text fields
// and selects), so this signal only drives the tab strip the window draws.

import { signal } from "@preact/signals";

/** The selected section; "cloud" is the markup's own default. */
export const controlTab = signal("cloud");
