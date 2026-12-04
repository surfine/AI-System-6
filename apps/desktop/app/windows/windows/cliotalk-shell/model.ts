// The cliotalk-shell model (stack plan P3).

// The desk's translator, when the page has installed it: a key and its
// arguments in, the words out. Without one the key itself is the text.
type Translator = (key: string, ...args: unknown[]) => string;

export const tr = (key: string, ...args: unknown[]): string => {
  const host = globalThis as { tr?: Translator };
  return typeof host.tr === "function" ? host.tr(key, ...args) : key;
};

// The shell's line icons, as data: the <svg> every icon wears and, per icon,
// its shapes (tag and attributes, in markup order). window.ts builds the
// nodes; nothing here is markup.
export type ShellSvgAttrs = readonly (readonly [name: string, value: string])[];

export type ShellIconShape = readonly [tag: string, attrs: ShellSvgAttrs];

export const ICON_SVG: ShellSvgAttrs = [
  ["class", "cl-ico"],
  ["viewBox", "0 0 16 16"],
  ["fill", "none"],
  ["stroke", "currentColor"],
  ["stroke-width", "1.5"],
  ["aria-hidden", "true"],
  ["focusable", "false"],
];

const path = (d: string): ShellIconShape => ["path", [["d", d]]];

export const ICONS: Record<string, readonly ShellIconShape[]> = {
  plus: [path("M8 3v10M3 8h10")],
  search: [
    [
      "circle",
      [
        ["cx", "7"],
        ["cy", "7"],
        ["r", "4.5"],
      ],
    ],
    path("M10.5 10.5 14 14"),
  ],
  project: [
    [
      "rect",
      [
        ["x", "2.5"],
        ["y", "3"],
        ["width", "11"],
        ["height", "10"],
        ["rx", "2"],
      ],
    ],
    path("M2.5 6.5h11"),
  ],
  work: [path("M3 3h6l4 4v6H3z"), path("M9 3v4h4")],
  code: [path("M6 4 2.5 8 6 12M10 4l3.5 4-3.5 4")],
  folder: [path("M2.5 4.5h4l1.5 1.5h5.5v6.5h-11z")],
  close: [path("M4 4l8 8M12 4l-8 8")],
  back: [path("M10 3.5 5.5 8l4.5 4.5")],
  list: [path("M3 4.5h10M3 8h10M3 11.5h6")],
  up: [path("M4 10l4-4 4 4")],
};

// The model menu's chevron: its own box, not a line icon.
export const CHEVRON_SVG: ShellSvgAttrs = [
  ["class", "cl-chev-down"],
  ["width", "10"],
  ["height", "10"],
  ["viewBox", "0 0 10 10"],
  ["fill", "none"],
  ["stroke", "currentColor"],
  ["stroke-width", "1.5"],
  ["aria-hidden", "true"],
  ["focusable", "false"],
];

export const CHEVRON_SHAPES: readonly ShellIconShape[] = [path("M2 4l3 3 3-3")];

export const RECENT_LIMIT = 40;

// The panel's open and close, and a card's arrival, in ms; the sheet's
// keyframes run as long.
export const PANEL_IN_MS = 180;

export const PANEL_OUT_MS = 180;

export const CARD_IN_MS = 200;

// The phone's sheet rises in 400ms and drops in 280ms; let go of it moving
// down faster than this (px per ms) and it goes, however far it was pulled.
export const SHEET_IN_MS = 400;

export const SHEET_OUT_MS = 280;

export const SHEET_FLICK = 0.5;

// A phone held upright, as the desk's own phone shell reads it
// (window-manager.js: phoneViewportQuery, portrait).
export const PHONE_QUERY = "(max-width: 860px) and (orientation: portrait)";

// A task in one of these has nothing left to run.
export const TASK_ENDED = new Set(["delivered", "stopped", "failed", "settled"]);

export const TASK_LEVELS = new Set(["read", "propose", "change"]);
