// The Control Panel's pure parts: the tab strip's rows and which tab a call
// to setControlTab() means.

export interface ControlTabRow {
  /** The section's name: data-control-tab and the suffix of the ids. */
  readonly name: string;
  readonly icon: string;
  readonly i18n: string;
}

/** The four sections the markup ships, in order; the label is the i18n key's text. */
export const CONTROL_TABS: readonly ControlTabRow[] = [
  { name: "local", icon: "localModel", i18n: "control_connection" },
  { name: "cloud", icon: "cloudModel", i18n: "cloud_model" },
  { name: "general", icon: "control", i18n: "control_tab_general" },
  { name: "strip", icon: "controlStrip", i18n: "control_strip_tab" },
];

/**
 * Cloud is the one-step path (key + Connect); local LM Studio needs a separate
 * app already running, so it's more often the dead end on a first look.
 * Default to cloud, unless local is the one actually in use.
 */
export function controlTabTarget(name: string | undefined, localInUse: boolean): string {
  return String(name || (localInUse ? "local" : "cloud"));
}
