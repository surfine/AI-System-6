// @ts-check
// 口袋桌面: the iPhone Duo dressed as the appearance's own portable Mac.
//
// The pose is read, never guessed. Safari reports the fold through Device
// Posture and Viewport Segments (behind feature flags in 27.1):
//   table  two stacked segments: the top one is the B side (the inside of the
//          lid, with the desk in its opening), the bottom one the C side (the
//          deck: hinge, working keys, the machine's pointing device).
//   book   two segments side by side: no body, two desk pages.
//   dock   one continuous, wide viewport after a fold was seen: flat open, the
//          body leaves and the normal desk returns.
//   lid    one small viewport after this page saw the device open: the A side,
//          shown only once a close was witnessed. A tap writes one line.
//   none   everything else, including a browser that reports no segments: no
//          machine body and no fold drawn at half height.
// pose() is the only function that decides; sync() is the only one that
// writes the body class (one at a time) and the one geometry token, and the
// body is that token's only owner. core/window-manager.js only asks for this
// module and reads screenBottom() from it.
//
// Everything drawn here is a depicted object: its colours are the machine's
// own materials, copied from the design draft
// (internal/evidence/drafts/duo-redesign/visuals/duo-twelve.html) and its
// evidence ledger; a detail without a source is left out rather than guessed.
// Sources per machine: internal/evidence/drafts/duo-machines/machines.json.
// Each surface carries data-duo-surface so a photographic texture from the
// bitmap work order (jobs-full.json) can later replace the procedural fill
// through --duo-photo without moving any geometry.
//
// Contract: tests/features/duo-pocket-desk.test.mjs.

import { notePadTextInput } from "../../app.ts";
import { playSystemSound } from "../core/desktop-runtime.ts";
import { repairPortraitDeskAccessoryGeometry } from "../core/window-manager.ts";

(function () {
  const VERTICAL = "(vertical-viewport-segments: 2)";
  const HORIZONTAL = "(horizontal-viewport-segments: 2)";
  // Design units: the Duo's segment in the table pose is 626 x 445 CSS px. Every
  // drawing below is laid out at that size and scaled as one piece.
  const DESIGN_W = 626;
  const DESIGN_H = 445;
  // A shut Duo's outer display is narrower than this; flat open is wider.
  const SHUT_MAX = 560;
  // Measured in the Xcode iPhone Duo simulator (iOS 27.2 runtime, device type
  // iPhone19,4), 2026-11-12. The outer display held shut in portrait is 466 x
  // 678 pt. Its declared corner radii are 8 px on the left and 59 px on the
  // right (capabilities.plist, displays[0]), and its framebuffer mask is square
  // on the left: the left edge meets the hinge. The outer camera is a 112 px
  // (37 pt) circle at the top right, by the free edge, centred at (420, 48) pt;
  // the status column runs under it. On the lid drawing that is the corner
  // where the front edge meets the far end, clear of the centred logo and the
  // front-centre sleep light.
  const SHUT_HINGE_SIDE = "left";
  const OUTER_CAMERA_REGION = Object.freeze({ cx: 420, cy: 48, r: 19, width: 466, height: 678 });

  // ---- The twelve machines --------------------------------------------------
  type MachineId = "portable" | "powerbook-170" | "powerbook-5300" | "wallstreet" | "lombard" | "titanium"
    | "aluminum" | "unibody" | "air-2011" | "retina-2014" | "air-m1" | "macbook-pro-14";
  /** The seven material colours, in MATERIAL_VARS order. */
  type MaterialColours = [string, string, string, string, string, string, string];
  interface MachineBase {
    theme: string;
    name: string;
    r: number;
    v: MaterialColours;
    bez: [top: number, side: number, chin: number];
    word?: [text: string, side: string, shift?: number];
    badge?: string;
    hinge: string;
    fn: boolean;
    spk?: string;
    bLight?: string;
    button?: string;
    curves?: boolean;
    grilles?: string;
    lid?: [badge: string, toward: string, finish: string];
    sleep?: string;
    keys?: string;
    padTint?: string;
    brushed?: boolean;
    island?: boolean;
    glass?: boolean;
    cam?: boolean;
    notch?: boolean;
    tall?: boolean;
    touchId?: boolean;
    globe?: boolean;
  }
  /** The pointing device: only a trackpad deck carries pad proportions. */
  type Machine = MachineBase & ({ deck: "portable"; pad?: undefined } | { deck: "ball"; pad?: undefined } | { deck: "pad"; pad: [width: number, height: number] });
  // bez is [top, side, chin] in design px; lid is [badge, logo top points to
  // ("hinge" = upright for the owner when shut, "front" = upright for onlookers
  // when open), finish]. sleep is the front-edge light seen when shut.
  const MACHINES: Record<MachineId, Machine> = {
    portable: { theme: "classic", name: "Macintosh Portable", r: 4,
      v: ["#d8d5ca", "rgba(255,255,255,.55)", "rgba(60,50,30,.35)", "rgba(40,40,40,.75)", "#cfccc0", "#3a3a3a", "#b9b6aa"],
      bez: [26, 26, 46], word: ["Macintosh Portable", "right"], badge: "rainbow", hinge: "knuckles", deck: "portable", fn: false },
    "powerbook-170": { theme: "system-7", name: "PowerBook 170", r: 10,
      v: ["#55575a", "rgba(255,255,255,.16)", "rgba(0,0,0,.5)", "rgba(255,255,255,.78)", "#44464a", "#e2e3e4", "#2f3134"],
      bez: [22, 22, 44], word: ["Macintosh\nPowerBook 170", "left", 28], badge: "rainbow", hinge: "barrel", deck: "ball", fn: false, spk: "slots" },
    "powerbook-5300": { theme: "nextstep", name: "PowerBook 5300", r: 8,
      v: ["#3a3b3e", "rgba(255,255,255,.13)", "rgba(0,0,0,.55)", "rgba(255,255,255,.72)", "#2c2d30", "#d6d7d9", "#202123"],
      bez: [26, 24, 40], word: ["PowerBook 5300c", "right"], hinge: "twin", deck: "pad", pad: [110, 70], button: "one", fn: true, spk: "round", bLight: "flash" },
    wallstreet: { theme: "drawing-board", name: "PowerBook G3", r: 18,
      v: ["#262627", "rgba(255,255,255,.1)", "rgba(0,0,0,.6)", "rgba(255,255,255,.7)", "#1b1b1c", "#cfcfd0", "#101011"],
      bez: [24, 20, 40], word: ["Macintosh PowerBook G3", "left"], hinge: "cover", deck: "pad", pad: [130, 76], button: "crescent", curves: true, fn: true, grilles: "top",
      lid: ["mono", "hinge", "white"] },
    lombard: { theme: "platinum", name: "PowerBook G3", r: 18, keys: "bronze",
      v: ["#29282a", "rgba(255,255,255,.1)", "rgba(0,0,0,.6)", "rgba(255,255,255,.7)", "#6a4f33", "#f1e2cc", "#17130f"],
      bez: [24, 20, 40], word: ["Macintosh PowerBook G3", "left"], hinge: "cover", deck: "pad", pad: [130, 76], button: "crescent", curves: true, fn: true, padTint: "#4a3826",
      lid: ["mono", "hinge", "lit"], sleep: "flash" },
    titanium: { theme: "aqua", name: "PowerBook G4", r: 6, brushed: true,
      v: ["#b7b5ad", "rgba(255,255,255,.5)", "rgba(40,40,30,.4)", "rgba(40,40,40,.7)", "#3f3d39", "#e6e3dc", "#24231f"],
      bez: [10, 10, 26], hinge: "cover", deck: "pad", pad: [150, 84], button: "wide", fn: true, grilles: "sides",
      lid: ["mono", "front", "white"], sleep: "breathe" },
    aluminum: { theme: "tiger", name: "PowerBook G4", r: 8, brushed: true,
      v: ["#c6c8ca", "rgba(255,255,255,.6)", "rgba(30,35,40,.35)", "rgba(50,50,50,.7)", "#bfc1c3", "#3c3c3c", "#a9abad"],
      bez: [14, 14, 28], hinge: "barrel", deck: "pad", pad: [150, 84], button: "wide", fn: true,
      lid: ["mono", "front", "lit"], sleep: "breathe" },
    unibody: { theme: "snow-leopard", name: "MacBook Pro", r: 10, brushed: true, island: true, glass: true, cam: true,
      v: ["#c8cacc", "rgba(255,255,255,.6)", "rgba(30,35,40,.35)", "rgba(255,255,255,.55)", "#161617", "#e9e9ea", "#c0c2c4"],
      bez: [22, 22, 34], hinge: "barrel", deck: "pad", pad: [190, 118], button: "none", fn: true,
      lid: ["mono", "front", "lit"], sleep: "breathe" },
    "air-2011": { theme: "lion", name: "MacBook Air", r: 12, brushed: true, island: true, cam: true,
      v: ["#cdd0d2", "rgba(255,255,255,.65)", "rgba(30,35,40,.3)", "rgba(60,60,60,.6)", "#161617", "#e9e9ea", "#c5c8ca"],
      bez: [20, 20, 30], hinge: "continuous", deck: "pad", pad: [200, 122], button: "none", fn: true,
      lid: ["mono", "front", "lit"] },
    "retina-2014": { theme: "yosemite", name: "MacBook Pro", r: 10, brushed: true, island: true, glass: true, cam: true,
      v: ["#c8cacc", "rgba(255,255,255,.6)", "rgba(30,35,40,.35)", "rgba(255,255,255,.5)", "#161617", "#e9e9ea", "#c0c2c4"],
      bez: [18, 18, 26], hinge: "continuous", deck: "pad", pad: [210, 126], button: "none", fn: true,
      lid: ["mono", "front", "lit"] },
    "air-m1": { theme: "big-sur", name: "MacBook Air", r: 12, brushed: true, island: true, glass: true, cam: true,
      v: ["#8c8e91", "rgba(255,255,255,.4)", "rgba(10,12,15,.45)", "rgba(255,255,255,.5)", "#151516", "#e9e9ea", "#84868a"],
      bez: [14, 14, 24], hinge: "continuous", deck: "pad", pad: [220, 128], button: "none", fn: true, touchId: true, globe: true,
      lid: ["mono", "front", "polish"] },
    "macbook-pro-14": { theme: "liquid-glass", name: "MacBook Pro", r: 14, brushed: true, island: true, glass: true, notch: true, tall: true,
      v: ["#cfd1d3", "rgba(255,255,255,.65)", "rgba(30,35,40,.3)", "rgba(255,255,255,.5)", "#101011", "#ececed", "#0b0b0c"],
      bez: [8, 8, 12], hinge: "continuous", deck: "pad", pad: [230, 130], button: "none", fn: true, touchId: true, globe: true,
      lid: ["mono", "front", "polish"] },
  };
  const THEME_MACHINE = Object.fromEntries(Object.entries(MACHINES).map(([id, machine]) => [machine.theme, id as MachineId]));
  const MATERIAL_VARS = ["--duo-case", "--duo-case-hi", "--duo-case-lo", "--duo-ink", "--duo-key", "--duo-key-ink", "--duo-well"];

  // Apple marks as vectors: the six-colour badge (1977-1998) and the single
  // silhouette, both from the draft's own drawing.
  const APPLE_MONO = "M788.1 340.9c-5.8 4.5-108.2 62.2-108.2 190.5 0 148.4 130.3 200.9 134.2 202.2-.6 3.2-20.7 71.9-68.7 141.9-42.8 61.6-87.5 123.1-155.5 123.1s-85.5-39.5-164-39.5c-76.5 0-103.7 40.8-165.9 40.8s-105.6-57-155.5-127C46.7 790.7 0 663 0 541.8c0-194.4 126.4-297.5 250.8-297.5 66.1 0 121.2 43.4 162.7 43.4 39.5 0 101.1-46 176.3-46 28.5 0 130.9 2.6 198.3 99.2zm-234-181.5c31.1-36.9 53.1-88.1 53.1-139.3 0-7.1-.6-14.3-1.9-20.1-50.6 1.9-110.8 33.7-147.1 75.8-28.5 32.4-55.1 83.6-55.1 135.5 0 7.8 1.3 15.6 1.9 18.1 3.2.6 8.4 1.3 13.6 1.3 45.4 0 102.5-30.4 135.5-71.3z";
  const APPLE_RAINBOW_CLIP = "M150.97 50.8c-9.07.38-19.66 3.95-25.85 8.6-5.62 4.21-10.26 10.47-8.46 16.56 9.9.19 20.130-3.47 26.07-8.18 5.55-4.4 9.77-10.63 8.24-16.99m3.35 24.48c-15.27 0-21.72 4.49-32.31 4.49-10.92 0-19.23-4.49-32.43-4.49-12.98 0-26.77 4.88-35.51 13.21l-.16.16A24.3 24.3 0 0 0 46.88 102c-.76 4.14-.56 8.66.62 13.35a46 46 0 0 0 5.93 13.35 65 65 0 0 0 11.45 13.35c7 6.45 16.2 13.28 28.04 13.34 11.08.07 14.21-4.37 29.24-4.42s17.870 4.47 28.94 4.4c11.35-.05 20.7-7 27.67-13.32l1.98-1.83a70 70 0 0 0 10.12-11.51l.87-1.18c-9.96-2.32-17.03-6.85-20.85-12.18-3-4.18-4-8.86-2.81-13.35 1.31-4.98 5.3-9.73 12.2-13.35a45 45 0 0 1 6.52-2.76c-8.72-6.72-20.95-10.61-32.48-10.61";
  const RAINBOW_BANDS: [fill: string, y: number, h: number][] = [["#75bd21", 37.45, 64.55], ["#ffc728", 88.65, 26.7], ["#ff661c", 102, 26.7], ["#cf0f2b", 115.35, 26.7], ["#b01cab", 128.7, 26.68], ["#00a1de", 142.06, 26.68]];
  const SVG_NS = "http://www.w3.org/2000/svg";
  let clipSerial = 0;

  function svgNode(tag: string, attrs: Record<string, string | number>): SVGElement {
    const node = document.createElementNS(SVG_NS, tag);
    Object.entries(attrs).forEach(([name, value]) => node.setAttribute(name, String(value)));
    return node;
  }

  function appleMark(kind: string): SVGElement {
    if (kind === "rainbow") {
      const id = `duo-apple-clip-${++clipSerial}`;
      const svg = svgNode("svg", { viewBox: "0 0 89.89 104.6", "aria-hidden": "true" });
      const clip = svgNode("clipPath", { id });
      clip.append(svgNode("path", { d: APPLE_RAINBOW_CLIP }));
      const group = svgNode("g", { "clip-path": `url(#${id})`, transform: "matrix(.61862 0 0 1 -28.72 -50.8)" });
      RAINBOW_BANDS.forEach(([fill, y, h]) => group.append(svgNode("rect", { fill, x: 24.86, y, width: 188.44, height: h })));
      svg.append(svgNode("defs", {}), group);
      (svg.firstChild as SVGDefsElement).append(clip);
      return svg;
    }
    const svg = svgNode("svg", { viewBox: "0 0 814 1000", "aria-hidden": "true" });
    svg.append(svgNode("path", { fill: "currentColor", d: APPLE_MONO }));
    return svg;
  }

  // ---- Keys -------------------------------------------------------------------
  // [label, key, width]. The bottom-left key is fn on the machines that had one
  // (Wallstreet on) and carries the globe from the M1 Air on; on the three
  // without fn the same corner is the deck's own globe key, because Chinese
  // input has to be reachable on every machine.
  /** [label, key, width]; a missing width is one unit. */
  type KeySpec = [text: string, code: string, width?: number];
  const MAIN_ROWS: KeySpec[][] = [
    [["`", "`"], ["1", "1"], ["2", "2"], ["3", "3"], ["4", "4"], ["5", "5"], ["6", "6"], ["7", "7"], ["8", "8"], ["9", "9"], ["0", "0"], ["-", "-"], ["=", "="], ["delete", "Backspace", 1.6]],
    [["tab", "Tab", 1.6], ["Q", "q"], ["W", "w"], ["E", "e"], ["R", "r"], ["T", "t"], ["Y", "y"], ["U", "u"], ["I", "i"], ["O", "o"], ["P", "p"], ["[", "["], ["]", "]"], ["\\", "\\"]],
    [["caps", "CapsLock", 1.9], ["A", "a"], ["S", "s"], ["D", "d"], ["F", "f"], ["G", "g"], ["H", "h"], ["J", "j"], ["K", "k"], ["L", "l"], [";", ";"], ["'", "'"], ["return", "Enter", 1.9]],
    [["shift", "Shift", 2.4], ["Z", "z"], ["X", "x"], ["C", "c"], ["V", "v"], ["B", "b"], ["N", "n"], ["M", "m"], [",", ","], [".", "."], ["/", "/"], ["shift", "Shift", 2.4]],
  ];
  const SHIFTED: Record<string, string> = {
    "1": "!", "2": "@", "3": "#", "4": "$", "5": "%", "6": "^", "7": "&", "8": "*", "9": "(",
    "0": ")", "-": "_", "=": "+", "[": "{", "]": "}", "\\": "|", ";": ":", "'": "\"", ",": "<",
    ".": ">", "/": "?", "`": "~",
  };
  type Modifier = "meta" | "ctrl" | "alt" | "shift";
  const MODIFIER_NAMES: Record<string, Modifier> = { Meta: "meta", Control: "ctrl", Alt: "alt", Shift: "shift" };
  const EDITABLE_QUERY = "input:not([type=checkbox]):not([type=radio]):not([type=button])"
    + ":not([type=submit]):not([type=reset]):not([type=file]):not([type=range]):not([type=color]),"
    + " textarea, [contenteditable]:not([contenteditable='false'])";
  const CARET_STEP_PX = 14;

  function rowsFor(machine: Machine): KeySpec[][] {
    const rows: KeySpec[][] = [];
    if (machine.fn) {
      const fkeys = Array.from({ length: 12 }, (_: unknown, i: number): KeySpec => [`F${i + 1}`, `F${i + 1}`]);
      rows.push([["esc", "Escape", machine.tall ? 1.5 : 1], ...fkeys, machine.touchId ? ["", "TouchID"] : ["⏏", "Eject"]]);
    }
    rows.push(...MAIN_ROWS);
    const corner: KeySpec = machine.globe ? ["fn", "globe"] : machine.fn ? ["fn", "globe"] : ["🌐︎", "globe", 1.2];
    rows.push(machine.fn
      ? [corner, ["control", "Control"], ["option", "Alt"], ["⌘", "Meta", 1.3], ["", " ", 5.4], ["⌘", "Meta", 1.3], ["option", "Alt"], ["←", "ArrowLeft"], ["↑", "ArrowUp"], ["↓", "ArrowDown"], ["→", "ArrowRight"]]
      : [corner, ["option", "Alt"], ["⌘", "Meta", 1.3], ["", " ", 6], ["←", "ArrowLeft"], ["→", "ArrowRight"], ["↓", "ArrowDown"], ["↑", "ArrowUp"]]);
    return rows;
  }

  // ---- State --------------------------------------------------------------------
  type Pose = "table" | "book" | "dock" | "lid" | "none";
  /** A field the deck types into: an input, a textarea or a contenteditable host. */
  type TextField = HTMLElement & Partial<Pick<HTMLTextAreaElement,
    "value" | "selectionStart" | "selectionEnd" | "selectionDirection" | "setRangeText" | "setSelectionRange">>;
  /** The writing editor's view, as far as the deck drives it (a CodeMirror EditorView). */
  interface DeckEditorView extends WritingEditorView {
    state: { selection: { main: { anchor: number; head: number } }; doc: { length: number } };
    dispatch(spec: {
      changes?: { from: number; to?: number; insert?: string };
      selection?: { anchor: number; head?: number };
      userEvent?: string;
      scrollIntoView?: boolean;
    }): void;
  }
  interface PalmTrack { id: number; x: number; y: number; axis: "x" | "y" | null; carry: number; scroller: HTMLElement | null }
  type Segments = [DOMRect, DOMRect];
  type Box = readonly [x: number, y: number, w: number, h: number];

  let machineId: MachineId = "portable";
  let machinePinned: MachineId | null = null;
  let currentPose: Pose = "none";
  let seenOpen = false;
  let root: HTMLElement | null = null;
  let keysEl: HTMLElement | null = null;
  let lastField: TextField | null = null;
  let fieldObserver: MutationObserver | null = null;
  let handingOff: TextField | null = null;
  let imeField: TextField | null = null;
  let pendingLine = "";
  let palmTrack: PalmTrack | null = null;
  let listening = false;

  function isMachineId(id: string): id is MachineId {
    return !!(MACHINES as Record<string, Machine | undefined>)[id];
  }

  function label(key: string, fallback: string): string {
    const api = (globalThis as { t?: (key: string) => string }).t;
    return typeof api === "function" && api(key) !== key ? api(key) : fallback;
  }

  function matches(query: string): boolean {
    return typeof matchMedia === "function" && matchMedia(query).matches;
  }

  function segments(): Segments | null {
    const list = window.viewport?.segments;
    return list && list.length === 2 && list[0] && list[1] ? [list[0], list[1]] : null;
  }

  // The one decision. Segments are the evidence; the media queries name the
  // axis when Safari answers them, and the rects decide when it does not.
  function pose(): Pose {
    const segs = segments();
    const prefOff = (window.AISystem6PocketDesk as { preference?: () => string } | undefined)?.preference?.() === "off";
    if (segs) {
      seenOpen = true;
      if (prefOff) return "none";
      const stacked = segs[1].top >= segs[0].bottom - 1;
      if (matches(VERTICAL) || (!matches(HORIZONTAL) && stacked)) return "table";
      return "book";
    }
    if (prefOff || !seenOpen) return "none";
    const short = Math.min(window.innerWidth || 0, window.innerHeight || 0);
    // A shut, small viewport is the lid only when this page watched it close:
    // from the table, the book or flat open.
    if (short < SHUT_MAX) return currentPose === "none" ? "none" : "lid";
    return "dock";
  }

  const POSE_CLASSES = { table: "duo-pocket-desk", book: "duo-book-desk", lid: "duo-lid-shut" };

  function sync() {
    if (!listening) listen();
    const next = pose();
    const was = currentPose;
    currentPose = next;
    const body = document.body;
    Object.entries(POSE_CLASSES).forEach(([name, cls]) => body.classList.toggle(cls, name === next));
    body.style.removeProperty("--duo-fold-y");
    body.style.removeProperty("--duo-page-w");
    const segs = segments();
    if (next === "table") machineId = currentMachine();
    if (next === "table" && segs) body.style.setProperty("--duo-fold-y", `${Math.round(foldBottom(segs))}px`);
    if (next === "book" && segs) body.style.setProperty("--duo-page-w", `${Math.round(segs[0].width)}px`);
    if (next === "table" || next === "lid") {
      body.dataset.duoMachine = currentMachine();
    } else delete body.dataset.duoMachine;

    if (next === "table" && segs) mountTable(segs);
    else if (next === "lid") mountLid();
    else leave(was === "table" && next === "dock");
    if (next === "table" && pendingLine) deliverLine();
  }

  function currentMachine(): MachineId {
    return machinePinned || THEME_MACHINE[String(document.body.dataset.theme || "")] || "portable";
  }

  function listen() {
    listening = true;
    const again = () => sync();
    window.addEventListener("resize", again);
    (navigator as Navigator & { devicePosture?: EventTarget }).devicePosture?.addEventListener?.("change", again);
    [VERTICAL, HORIZONTAL].forEach((query: string) => {
      if (typeof matchMedia === "function") matchMedia(query).addEventListener?.("change", again);
    });
    document.addEventListener("ai-system6-themechange", () => { if (currentPose === "table" || currentPose === "lid") sync(); });
    window.visualViewport?.addEventListener("resize", followSystemKeyboard);
  }

  // ---- Surfaces -----------------------------------------------------------------

  function el<K extends keyof HTMLElementTagNameMap>(tag: K, cls?: string, box?: Box): HTMLElementTagNameMap[K] {
    const node = document.createElement(tag);
    if (cls) node.className = cls;
    if (box) {
      const [x, y, w, h] = box;
      place(node, { left: `${x}px`, top: `${y}px`, width: `${w}px`, height: `${h}px` });
    }
    return node;
  }

  // Geometry goes through custom properties read by one placement rule in the
  // stylesheet (`.duo-pocket .is-placed`), never through inline layout styles.
  function place<T extends HTMLElement>(node: T, props: Record<string, string>): T {
    node.classList.add("is-placed");
    Object.entries(props).forEach(([name, value]) => node.style.setProperty(`--duo-${name}`, value));
    return node;
  }

  function dress(node: HTMLElement, machine: Machine, id: MachineId): void {
    node.dataset.duoMachine = id;
    MATERIAL_VARS.forEach((name: string, i: number) => node.style.setProperty(name, String(machine.v[i])));
    node.style.setProperty("--duo-r", `${machine.r}px`);
    node.classList.toggle("is-brushed", !!machine.brushed);
    node.classList.toggle("is-island", !!machine.island);
    node.classList.toggle("is-bronze", machine.keys === "bronze");
  }

  // B side: the frame around the live opening. It is one masked element, so the
  // bezel can never be thicker than the machine's own: the opening is the
  // segment minus [top, side, chin], and the desk's rules read the same numbers.
  function drawB(machine: Machine, height: number): HTMLDivElement {
    const b = el("div", "duo-b duo-mat");
    b.dataset.duoSurface = "b";
    b.setAttribute("aria-hidden", "true");
    place(b, { height: `${height}px` });
    const [top, side, chin] = machine.bez;
    b.style.setProperty("--duo-bez", `${top}px ${side}px ${chin}px`);
    if (machine.glass) b.append(el("div", "duo-glass"));
    if (machine.notch) b.append(el("div", "duo-notch"));
    if (machine.cam) {
      const cam = el("div", "duo-cam");
      place(cam, { top: `${Math.max(3, top / 2 - 3)}px` });
      b.append(cam);
    }
    if (machine.badge) {
      const badge = el("div", "duo-logo");
      place(badge, { left: `${side + 6}px`, bottom: `${chin / 2 - 12}px`, height: "24px" });
      badge.append(appleMark(machine.badge));
      b.append(badge);
    }
    if (machine.word) {
      const [text, side2, shift = 0] = machine.word;
      const word = el("div", "duo-word");
      word.textContent = text;
      place(word, { bottom: `${Math.max(5, chin / 2 - (text.includes("\n") ? 15 : 8))}px` });
      if (side2 === "left") place(word, { left: `${side + 8 + shift}px` });
      else if (side2 === "right") place(word, { right: `${side + 8}px` });
      else { place(word, { left: "0", right: "0" }); word.classList.add("is-centered"); }
      b.append(word);
    }
    if (machine.bLight) {
      const light = el("div", `duo-sleep is-${machine.bLight}`);
      place(light, { right: `${side + 4}px`, top: `${Math.max(4, top / 2 - 3)}px` });
      b.append(light);
    }
    return b;
  }

  function drawKeyboard(machine: Machine, box: Box): HTMLDivElement {
    const well = el("div", "duo-well", box);
    well.setAttribute("role", "group");
    well.setAttribute("aria-label", label("pocket_desk_keys", "Pocket Desk keyboard"));
    const rows = rowsFor(machine);
    well.style.gridTemplateRows = rows.map((_: KeySpec[], i: number) => (machine.fn && i === 0 && !machine.tall ? ".6fr" : "1fr")).join(" ");
    rows.forEach((row: KeySpec[]) => {
      const line = el("div", "duo-row");
      row.forEach((spec: KeySpec) => line.append(buildKey(spec)));
      well.append(line);
    });
    keysEl = well;
    return well;
  }

  // C side: hinge, keys, the pointing device at its real proportion, and a palm
  // rest that takes input across its whole width.
  function drawC(machine: Machine): HTMLDivElement {
    const c = el("div", "duo-c duo-mat");
    c.dataset.duoSurface = "c";
    const hinge = el("div", "duo-hinge");
    hinge.dataset.hinge = machine.hinge;
    hinge.append(el("i"));
    if (machine.hinge === "twin" || machine.hinge === "knuckles") hinge.append(el("i"));
    hinge.setAttribute("aria-hidden", "true");
    c.append(hinge);
    const art = <T extends HTMLElement>(node: T): T => { node.setAttribute("aria-hidden", "true"); c.append(node); return node; };
    if (machine.spk === "slots") art(el("div", "duo-ribs is-vertical", [283, 6, 60, 14]));
    if (machine.spk === "round") art(el("div", "duo-grille is-round", [301, 1, 24, 24]));

    let palmBox: Box;
    if (machine.deck === "portable") {
      art(el("div", "duo-ribs", [40, 44, 546, 70]));
      c.append(drawKeyboard(machine, [22, 150, 452, 280]));
      art(el("div", "duo-ball", [506, 214, 76, 76]));
      art(el("div", "duo-btn", [494, 322, 100, 46])).style.borderRadius = "8px";
      palmBox = [482, 150, 130, 280];
    } else {
      const kx = machine.grilles === "sides" ? 64 : 24;
      const kh = machine.fn ? 238 : 214;
      const ky = machine.grilles === "top" ? 52 : 36;
      if (machine.grilles === "top") { art(el("div", "duo-grille", [30, 30, 110, 16])); art(el("div", "duo-grille", [486, 30, 110, 16])); }
      c.append(drawKeyboard(machine, [kx, ky, DESIGN_W - 2 * kx, kh]));
      if (machine.grilles === "sides") { art(el("div", "duo-grille", [18, ky + 6, 36, kh - 12])); art(el("div", "duo-grille", [572, ky + 6, 36, kh - 12])); }
      const py = ky + kh + 14;
      const ph = DESIGN_H - py - 14;
      palmBox = [0, py - 6, DESIGN_W, DESIGN_H - py + 6];
      if (machine.curves) { art(el("div", "duo-curve", [-120, py + 10, 330, 260])); art(el("div", "duo-curve", [416, py + 10, 330, 260])); }
      if (machine.deck === "ball") {
        const cy = py + ph / 2;
        art(el("div", "duo-btn is-arc-top", [253, cy - 70, 120, 30]));
        art(el("div", "duo-ball", [283, cy - 30, 60, 60]));
        art(el("div", "duo-btn is-arc-bottom", [253, cy + 40, 120, 30]));
      } else {
        const [pw, padH] = machine.pad;
        const hh = Math.min(padH, ph - (machine.button === "none" ? 0 : 30));
        const pad = art(el("div", "duo-pad", [313 - pw / 2, py, pw, hh]));
        if (machine.button === "none") pad.style.setProperty("--duo-pad", "var(--duo-case)");
        if (machine.padTint) pad.style.setProperty("--duo-pad", machine.padTint);
        if (machine.button === "crescent") art(el("div", "duo-btn is-crescent", [313 - pw / 2 - 16, py + hh + 6, pw + 32, 24]));
        if (machine.button === "one") art(el("div", "duo-btn is-one", [313 - pw / 2, py + hh + 6, pw, 20]));
        if (machine.button === "wide") art(el("div", "duo-btn is-wide", [313 - pw / 2 - 22, py + hh + 6, pw + 44, 20]));
      }
    }
    const palm = el("div", "duo-palm", palmBox);
    palm.setAttribute("aria-hidden", "true");
    palm.addEventListener("touchstart", (event: TouchEvent) => event.preventDefault(), { passive: false });
    palm.addEventListener("pointerdown", palmDown);
    palm.addEventListener("pointermove", palmMove);
    palm.addEventListener("pointerup", palmUp);
    palm.addEventListener("pointercancel", palmUp);
    c.append(palm);
    return c;
  }

  function mountTable(segs: Segments): void {
    const id = currentMachine();
    const machine = MACHINES[id];
    machineId = id;
    const width = segs[0].width;
    const scale = width / DESIGN_W;
    const bHeight = segs[0].height / scale;
    if (!root || root.dataset.pose !== "table" || root.dataset.duoMachine !== id || root.dataset.size !== `${width}x${segs[0].height}x${segs[1].top}`) {
      root?.remove();
      root = el("div", "duo-pocket");
      root.dataset.pose = "table";
      root.dataset.size = `${width}x${segs[0].height}x${segs[1].top}`;
      dress(root, machine, id);
      const b = drawB(machine, bHeight);
      place(b, { scale: String(scale) });
      const c = drawC(machine);
      place(c, { top: `${segs[1].top}px`, scale: String(scale) });
      const status = el("p", "visually-hidden");
      status.setAttribute("aria-live", "polite");
      status.textContent = label("pocket_desk", "Pocket Desk");
      root.append(b, c, status);
      document.body.append(root);
      startTyping();
    }
  }

  // ---- The lid --------------------------------------------------------------------
  // Landscape by nature: the hinge runs along the long edge. Everything on it is
  // placed from the hinge (top of the drawing) and the front edge (bottom), and
  // the drawing turns with the hardware. The note sheet does not turn.
  const LID_W = 520;
  const LID_H = 382;

  function mountLid() {
    const id = currentMachine();
    const machine = MACHINES[id];
    if (root?.dataset.pose === "lid" && root.dataset.duoMachine === id) { placeLid(); return; }
    stopTyping();
    root?.remove();
    root = el("div", "duo-pocket");
    root.dataset.pose = "lid";
    dress(root, machine, id);
    const lid = el("button", "duo-a duo-mat");
    lid.type = "button";
    lid.dataset.duoSurface = "a";
    lid.setAttribute("aria-label", label("duo_lid_open", "Tap to open"));
    place(lid, { width: `${LID_W}px`, height: `${LID_H}px` });
    lid.append(el("span", "duo-hingeline"));
    if (machine.lid) {
      const [kind, toward, finish] = machine.lid;
      const h = 62;
      const logo = el("span", `duo-logo is-${finish}`);
      logo.dataset.toward = toward;
      place(logo, { left: `${LID_W / 2 - (h * 0.814) / 2}px`, top: `${LID_H / 2 - h / 2}px`, height: `${h}px` });
      logo.append(appleMark(kind));
      lid.append(logo);
    }
    if (machine.sleep) {
      const light = el("span", `duo-sleep is-${machine.sleep}`);
      place(light, { left: `${LID_W / 2 - 4}px`, bottom: "10px" });
      lid.append(light);
    }
    lid.addEventListener("click", openNote);
    const note = el("form", "duo-note");
    const input = el("input");
    input.type = "text";
    input.setAttribute("aria-label", label("duo_lid", "Lid when closed"));
    input.enterKeyHint = "done";
    note.append(input);
    note.addEventListener("submit", (event: SubmitEvent) => {
      event.preventDefault();
      const text = input.value.trim();
      if (text) pendingLine = text;
      input.value = "";
      note.classList.remove("is-up");
      input.blur();
    });
    note.hidden = true;
    root.append(lid, note);
    document.body.append(root);
    placeLid();
  }

  // Held flat, the lid fills the shut display as drawn; held upright the hinge
  // is on SHUT_HINGE_SIDE, so the drawing turns a quarter.
  function placeLid() {
    const lid = root?.querySelector<HTMLElement>(".duo-a");
    if (!root || !lid) return;
    const w = window.innerWidth || LID_W;
    const h = window.innerHeight || LID_H;
    const portrait = h > w;
    const scale = portrait ? Math.min(h / LID_W, w / LID_H) : Math.min(w / LID_W, h / LID_H);
    root.dataset.hold = portrait ? "upright" : "flat";
    if (!portrait) place(lid, { translate: "0 0", rotate: "0deg", scale: String(scale) });
    else if (SHUT_HINGE_SIDE === "left") place(lid, { translate: `0 ${LID_W * scale}px`, rotate: "-90deg", scale: String(scale) });
    else place(lid, { translate: `${LID_H * scale}px 0`, rotate: "90deg", scale: String(scale) });
  }

  function openNote() {
    const note = root?.querySelector<HTMLFormElement>(".duo-note");
    if (!note) return;
    note.hidden = false;
    note.classList.add("is-up");
    note.querySelector("input")?.focus();
  }

  // The line lands in Note Pad, as its own slip, once the machine is open.
  async function deliverLine() {
    const text = pendingLine;
    pendingLine = "";
    try {
      // Note Pad is a lazy bundle; the slip calls below need it installed.
      await window.AISystem6LazyLoader.ensureDeskSmallWindowsModule();
      if (typeof window.AISystem6WindowManager.openWindow === "function") window.AISystem6WindowManager.openWindow("notePad");
      if (typeof addNotePadPage === "function" && typeof notePadTextInput !== "undefined") {
        addNotePadPage();
        notePadTextInput.value = text;
        if (typeof syncCurrentNotePadPage === "function") syncCurrentNotePadPage();
        if (typeof renderNotePadPage === "function") renderNotePadPage();
        if (typeof window.AISystem6DeskState?.saveDeskState === "function") window.AISystem6DeskState.saveDeskState();
      }
    } catch { pendingLine = text; }
  }

  // ---- Leaving --------------------------------------------------------------------

  function leave(animated: boolean): void {
    stopTyping();
    const old = root;
    root = null;
    if (!old) return;
    const reduce = matches("(prefers-reduced-motion: reduce)");
    if (!animated || reduce) { old.remove(); return; }
    old.classList.add("is-leaving");
    setTimeout(() => old.remove(), 320);
  }

  // ---- Typing ---------------------------------------------------------------------

  function writingView(): DeckEditorView | null {
    const editor = window.AISystem6WritingEditor;
    const active = editor?.focusedTextarea?.();
    const field = active || (lastField?.isConnected && editor?.isMounted?.(lastField) ? lastField : null);
    return field ? (editor?.viewFor?.(field) as DeckEditorView | null | undefined) || null : null;
  }

  function editableTarget(): TextField | null {
    const active = document.activeElement as TextField | null;
    if (active && active !== document.body && (active.isContentEditable || active.matches?.("input, textarea"))) return active;
    if (lastField?.isConnected) return lastField;
    return null;
  }

  function insert(text: string): void {
    if (!text) return;
    const view = writingView();
    if (view) {
      const head = view.state.selection.main.head;
      view.dispatch({ changes: { from: head, insert: text }, selection: { anchor: head + text.length }, userEvent: "input", scrollIntoView: true });
      return;
    }
    const field = editableTarget();
    if (!field) return;
    const before = field.value;
    let ok = false;
    try { ok = document.execCommand("insertText", false, text); } catch { ok = false; }
    if ((!ok || field.value === before) && typeof field.setRangeText === "function") {
      const at = field.selectionStart ?? (field.value || "").length;
      field.setRangeText(text, at, field.selectionEnd ?? at, "end");
      field.dispatchEvent(new Event("input", { bubbles: true }));
    }
  }

  function deleteBackward() {
    const view = writingView();
    if (view) {
      const head = view.state.selection.main.head;
      if (head > 0) view.dispatch({ changes: { from: head - 1, to: head }, selection: { anchor: head - 1 }, userEvent: "delete", scrollIntoView: true });
      return;
    }
    const field = editableTarget();
    let ok = false;
    try { ok = document.execCommand("delete"); } catch { ok = false; }
    if (!ok && field && typeof field.setRangeText === "function") {
      const from = field.selectionStart ?? 0;
      const to = field.selectionEnd ?? 0;
      if (from !== to || from > 0) {
        field.setRangeText("", from === to ? from - 1 : from, to, "end");
        field.dispatchEvent(new Event("input", { bubbles: true }));
      }
    }
  }

  function moveCaret(step: number, extend: boolean): void {
    const view = writingView();
    if (view) {
      const { anchor, head } = view.state.selection.main;
      const next = Math.max(0, Math.min(view.state.doc.length, head + step));
      view.dispatch({ selection: { anchor: extend ? anchor : next, head: next }, scrollIntoView: true });
      return;
    }
    const field = editableTarget();
    if (!field || typeof field.setSelectionRange !== "function") return;
    const length = (field.value || "").length;
    const from = field.selectionStart ?? 0;
    const to = field.selectionEnd ?? 0;
    if (!extend) {
      const next = Math.max(0, Math.min(length, (from === to ? to : step < 0 ? from : to) + step));
      field.setSelectionRange(next, next);
      return;
    }
    const backward = field.selectionDirection === "backward";
    const anchor = from === to ? to : backward ? to : from;
    const head = Math.max(0, Math.min(length, (from === to ? to : backward ? from : to) + step));
    field.setSelectionRange(Math.min(anchor, head), Math.max(anchor, head), head < anchor ? "backward" : "forward");
  }

  const latched: Record<Modifier, boolean> = { meta: false, ctrl: false, alt: false, shift: false };
  let capsLocked = false;

  function syncLatches() {
    keysEl?.querySelectorAll<HTMLElement>("[data-modifier]").forEach((key: HTMLElement) => {
      const on = !!latched[key.dataset.modifier as Modifier];
      key.classList.toggle("is-latched", on);
      key.setAttribute("aria-pressed", on ? "true" : "false");
    });
    const caps = keysEl?.querySelector('[data-code="CapsLock"]');
    caps?.classList.toggle("is-latched", capsLocked);
    caps?.setAttribute("aria-pressed", capsLocked ? "true" : "false");
  }

  // One path per key: the app sees a real keydown first, so every shortcut the
  // desk knows works from the deck; only an unhandled press edits the field.
  function press(code: string): void {
    const mods = { ...latched };
    const target: Element = document.activeElement && document.activeElement !== document.body ? document.activeElement : lastField || document.body;
    const event = new KeyboardEvent("keydown", {
      key: code, code: code.length === 1 ? "" : code, bubbles: true, cancelable: true, composed: true,
      metaKey: mods.meta, ctrlKey: mods.ctrl, altKey: mods.alt, shiftKey: mods.shift,
    });
    const allowed = target.dispatchEvent(event);
    (Object.keys(latched) as Modifier[]).forEach((name: Modifier) => { latched[name] = false; });
    syncLatches();
    if (!allowed || event.defaultPrevented || mods.meta || mods.ctrl) return;
    if (code === "Backspace") deleteBackward();
    else if (code === "Enter") insert("\n");
    else if (code === "Tab") insert("\t");
    else if (code === "ArrowLeft" || code === "ArrowUp") moveCaret(-1, mods.shift);
    else if (code === "ArrowRight" || code === "ArrowDown") moveCaret(1, mods.shift);
    else if (code.length === 1) {
      const upper = mods.shift !== capsLocked;
      const shifted = SHIFTED[code];
      insert(mods.shift && shifted ? shifted : upper ? code.toUpperCase() : code);
    }
  }

function buildKey([text, code, width]: KeySpec): HTMLButtonElement {
    const button = document.createElement("button");
    button.type = "button";
    button.className = "duo-pocket-key";
    button.dataset.code = code;
    if (width) button.style.setProperty("--w", String(width));
    if (text.length === 1) button.classList.add("is-glyph");
    const caption = document.createElement("span");
    caption.className = "duo-pocket-key-label";
    caption.textContent = text;
    button.append(caption);
    if (code === " ") button.setAttribute("aria-label", "Space");
    if (code === "globe") {
      button.classList.add("is-globe");
      button.setAttribute("aria-label", label("pocket_desk_globe", "Hand typing to the system keyboard"));
    }
    if (code === "TouchID") { button.classList.add("is-touch-id"); button.setAttribute("aria-label", "Touch ID"); }
    const modifier = MODIFIER_NAMES[code];
    if (modifier) { button.dataset.modifier = modifier; button.setAttribute("aria-pressed", "false"); }
    if (code === "CapsLock") button.setAttribute("aria-pressed", "false");
    const activate = () => {
      if (code === "globe") handToSystemKeyboard();
      else if (code === "TouchID" || code === "Eject") return;
      else if (code === "CapsLock") { capsLocked = !capsLocked; syncLatches(); }
      else if (button.dataset.modifier) { const name = button.dataset.modifier as Modifier; latched[name] = !latched[name]; syncLatches(); }
      else press(code);
      if (typeof playSystemSound === "function") playSystemSound("click");
    };
    // The key never takes focus from the field it types into. On iOS a
    // cancelled pointerdown still sends the compatibility mousedown, which
    // blurs the field after the first character (seen in the Duo simulator,
    // 2026-11-12); cancelling the touch itself is what keeps the caret.
    button.addEventListener("touchstart", (event: TouchEvent) => event.preventDefault(), { passive: false });
    button.addEventListener("mousedown", (event: MouseEvent) => event.preventDefault());
    button.addEventListener("pointerdown", (event: PointerEvent) => {
      event.preventDefault();
      button.classList.add("is-pressed");
      activate();
    });
    ["pointerup", "pointercancel", "pointerleave"].forEach((type: string) => button.addEventListener(type, () => button.classList.remove("is-pressed")));
    button.addEventListener("click", (event: MouseEvent) => {
      if (event.detail !== 0) return;
      lastField?.focus?.({ preventScroll: true });
      activate();
    });
    return button;
  }

  // ---- Fields: the drawn keys type, so the system keyboard stays down until fn ----

  function quietField(field: TextField | null | undefined): void {
    if (!field?.matches?.(EDITABLE_QUERY) || field.dataset.duoQuiet || field.closest(".duo-pocket")) return;
    field.dataset.duoInputmode = field.getAttribute("inputmode") ?? "";
    field.setAttribute("inputmode", "none");
    field.dataset.duoQuiet = "true";
  }

  function releaseField(field: TextField | null | undefined): void {
    if (!field?.dataset?.duoQuiet) return;
    const mode = field.dataset.duoInputmode;
    if (mode) field.setAttribute("inputmode", mode);
    else field.removeAttribute("inputmode");
    delete field.dataset.duoInputmode;
    delete field.dataset.duoQuiet;
  }

  function onFocusIn(event: FocusEvent): void {
    const field = event.target as TextField | null;
    if (!field?.matches?.(EDITABLE_QUERY) || field.closest?.(".duo-pocket")) return;
    lastField = field;
    if (field !== handingOff && field !== imeField) quietField(field);
  }

  function onFocusOut(event: FocusEvent): void {
    if (event.target === imeField) endSystemKeyboard();
  }

  function startTyping() {
    if (fieldObserver) return;
    document.addEventListener("focusin", onFocusIn, true);
    document.addEventListener("focusout", onFocusOut, true);
    document.querySelectorAll<TextField>(EDITABLE_QUERY).forEach(quietField);
    fieldObserver = new MutationObserver((records: MutationRecord[]) => records.forEach((record: MutationRecord) => record.addedNodes.forEach((added: Node) => {
      if (added.nodeType !== 1) return;
      const node = added as TextField;
      quietField(node);
      node.querySelectorAll?.<TextField>(EDITABLE_QUERY).forEach(quietField);
    })));
    fieldObserver.observe(document.body, { childList: true, subtree: true });
  }

  function stopTyping() {
    if (!fieldObserver) return;
    fieldObserver.disconnect();
    fieldObserver = null;
    document.removeEventListener("focusin", onFocusIn, true);
    document.removeEventListener("focusout", onFocusOut, true);
    document.querySelectorAll<TextField>("[data-duo-quiet]").forEach(releaseField);
    (Object.keys(latched) as Modifier[]).forEach((name: Modifier) => { latched[name] = false; });
    capsLocked = false;
    imeField = null;
    document.body.classList.remove("duo-system-keyboard");
  }

  // fn: the focused field is handed to iOS for real IME input. The deck stays
  // drawn under the system keyboard and takes over again when it goes away.
  // Measured in the Xcode iPhone Duo simulator (iOS 27.2, table pose, Safari
  // with the Device Posture and Viewport Segments flags on), 2026-11-12: the
  // keyboard occupies only the bottom segment, 446 pt tall, its top 29 pt
  // below the crease; Safari's form bar (up / down / done) sits just above
  // the crease in the top segment. visualViewport shrinks to 256 of 819 px,
  // ending 88 px above the crease, and the segments do not change while the
  // keyboard is up. So the B side's opening loses its bottom 88 px to the
  // form bar, and the deck is fully covered until the keyboard goes.
  function handToSystemKeyboard() {
    const field = editableTarget();
    if (!field?.matches?.(EDITABLE_QUERY)) return false;
    const caret = field.selectionEnd ?? 0;
    handingOff = field;
    imeField = field;
    releaseField(field);
    document.body.classList.add("duo-system-keyboard");
    field.blur();
    field.focus({ preventScroll: true });
    try { field.setSelectionRange?.(caret, caret); } catch {}
    setTimeout(() => { if (handingOff === field) handingOff = null; }, 0);
    return true;
  }

  function endSystemKeyboard() {
    const field = imeField;
    imeField = null;
    document.body.classList.remove("duo-system-keyboard");
    if (field && currentPose === "table") quietField(field);
    refit();
  }

  // The keyboard's own resize drives both directions: while it is up the
  // opening is refitted to what Safari still shows; when the visible area is
  // full height again the drawn keys take over.
  function followSystemKeyboard() {
    if (!imeField) return;
    const vv = window.visualViewport;
    if (!handingOff && vv && vv.height >= (window.innerHeight || 0) - 2) endSystemKeyboard();
    refit();
  }

  function refit() {
    if (currentPose !== "table") return;
    sync();
    if (typeof repairPortraitDeskAccessoryGeometry === "function") repairPortraitDeskAccessoryGeometry();
  }

  // ---- Palm rest: caret and scroll --------------------------------------------------
  // The drawn ball or pad keeps its proportion; the whole palm rest answers.
  // Sideways moves the caret a character per step, up and down scrolls the
  // front window. A press that does not travel does nothing.

  function frontScroller() {
    const windows = [...document.querySelectorAll<HTMLElement>(".window:not(.is-hidden):not(.is-collapsed)")]
      .sort((a: HTMLElement, b: HTMLElement) => Number(b.style.zIndex || 0) - Number(a.style.zIndex || 0));
    const front = windows[0];
    if (!front) return null;
    let best: HTMLElement | null = null as HTMLElement | null;
    front.querySelectorAll<HTMLElement>("*").forEach((node: HTMLElement) => {
      if (node.scrollHeight - node.clientHeight < 2) return;
      if (!/auto|scroll/.test(getComputedStyle(node).overflowY)) return;
      if (!best || node.clientHeight > best.clientHeight) best = node;
    });
    return best;
  }

  function palmDown(event: PointerEvent): void {
    event.preventDefault();
    try { (event.currentTarget as Element).setPointerCapture(event.pointerId); } catch {}
    palmTrack = { id: event.pointerId, x: event.clientX, y: event.clientY, axis: null, carry: 0, scroller: null };
  }

  function palmMove(event: PointerEvent): void {
    if (!palmTrack || event.pointerId !== palmTrack.id) return;
    const dx = event.clientX - palmTrack.x;
    const dy = event.clientY - palmTrack.y;
    if (!palmTrack.axis) {
      if (Math.abs(dx) < 6 && Math.abs(dy) < 6) return;
      palmTrack.axis = Math.abs(dx) > Math.abs(dy) ? "x" : "y";
      if (palmTrack.axis === "y") palmTrack.scroller = frontScroller();
    }
    palmTrack.x = event.clientX;
    palmTrack.y = event.clientY;
    if (palmTrack.axis === "y") {
      if (palmTrack.scroller) palmTrack.scroller.scrollTop -= dy;
      return;
    }
    palmTrack.carry += dx;
    while (Math.abs(palmTrack.carry) >= CARET_STEP_PX) {
      const step = Math.sign(palmTrack.carry);
      moveCaret(step, latched.shift);
      palmTrack.carry -= step * CARET_STEP_PX;
    }
  }

  function palmUp(event: PointerEvent): void {
    if (palmTrack?.id === event.pointerId) palmTrack = null;
  }

  // Where the B side's opening ends, in viewport px: window placement and the
  // Desk Accessory rail stop here. Null when no machine is drawn.
  function screenBottom() {
    if (currentPose !== "table") return null;
    const segs = segments();
    if (!segs) return null;
    return foldBottom(segs) - chinPx(segs);
  }

  function chinPx(segs: Segments): number {
    return MACHINES[machineId].bez[2] * (segs[0].width / DESIGN_W);
  }

  // Where the top segment's usable part ends. Normally the segment's own
  // bottom; while the system keyboard is up, Safari's form bar covers the
  // lower part of the top segment (measured: 88 px of 344), so the end is
  // moved up to keep the opening -- desk, windows, notes, the caret -- inside
  // what is still visible. The drawn bezel stays where the hardware is.
  function foldBottom(segs: Segments): number {
    const bottom = segs[0].bottom;
    const vv = window.visualViewport;
    if (!imeField || !vv) return bottom;
    const visible = (vv.offsetTop || 0) + vv.height;
    return visible < bottom ? visible + chinPx(segs) : bottom;
  }

  window.AISystem6PocketDeskLoaded = true;
  window.AISystem6PocketDeskSurface = Object.freeze({
    sync,
    pose: () => currentPose,
    screenBottom,
    machines: () => Object.keys(MACHINES),
    setMachine: (id: string) => {
      if (!isMachineId(id)) return false;
      machinePinned = id;
      if (root) { root.remove(); root = null; }
      sync();
      return true;
    },
    // The fn key's action, for anything that offers the same hand-off.
    fn: () => handToSystemKeyboard(),
    hingeSide: () => SHUT_HINGE_SIDE,
    outerCamera: () => OUTER_CAMERA_REGION,
  });
})();
