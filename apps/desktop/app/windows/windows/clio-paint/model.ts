// The ClioPaint document model (stack plan P3). The window moved from
// app/features/clio-paint.js into apps/desktop/app/windows/windows/clio-paint.
// This file is the 1-bit picture itself: the packed bitmap, its tiles, the
// layer snapshots and their copy-on-write history accounting, the selection
// geometry, the original 1-bit glyphs and the 38 dither patterns, and the two
// sketch-read prompts. Pure: a document, a layer or a snapshot goes in, a
// record comes out; no DOM and no window state. window.ts owns the tools, the
// canvas, the gestures and the persistence. Nothing here runs at module load.

// @ts-check
// Feature module: ClioPaint — the first Claris piece, a 1-bit painting
// surface in the MacPaint lineage, plus 草图变大纲 (sketch to outline).
//
// Lazy-loaded by the Applications finder-item and by open-clio-paint. Its
// stylesheet (styles.clio-paint.css) travels with it — see
// ensureClioPaintModule in app/core/config.js.
//
// Object model, kept deliberately small:
//   - The picture lives in the existing imageAttachments store (DB v5,
//     surface "clioPaint"), one project's worth at a time — no new store, no
//     new persistence boundary. A picture opens at the size it was saved at:
//     the three papers (480x300, the original Macintosh screen 512x342,
//     MacPaint's 576x720 page) are sizes of the same PNG.
//   - Layers (decided by the owner on 2026-10-09, overturning "ClioPaint adds
//     no layer storage format"): a picture is a stack of 1-bit layers, each
//     its own imageAttachments record grouped under the picture
//     (app/core/edit-assets.js: roles sketch-layer / sketch-tracing, bottom
//     first), plus ONE composite record (role sketch-composite) — the
//     picture the Picture Album and every other app sees, and what a sketch
//     read sends. A tracing layer is a guide shown under the picture at
//     reduced strength and never part of the composite. A picture saved before
//     layers (one PNG, no group) opens as a single layer with all of it.
//   - Sketch to Outline / Sketch to Image Prompt are one-way, one-time
//     reads. Nothing here writes back to the sketch, and nothing here
//     reaches into the writing route on its own: the writer reviews the
//     result and explicitly applies or copies it. See
//     internal/evidence/drafts/sketch-to-outline/index.html for the prior
//     design draft this reuses evidence from (four loss-stop rules: an
//     always-visible "could not read" note, never inventing more sections
//     than the sketch can support, routing output through the Outline's own
//     validateGeneratedWritingOutline guardrail, and a side-by-side echo so
//     a bad read is visible rather than silently trusted).
//   - The window follows the 2026-09-24 redesign draft
//     (https://claude.ai/artifact/TrFLV24khy4mGME6KHTdmi): the grammar of
//     Claris MacPaint 2.0 (a two-column tool palette whose shapes come in
//     hollow/filled pairs, a line-width box with a check mark, 38 patterns
//     beside a large current-pattern swatch, FatBits with an actual-size
//     inset, double-clicking a tool as its shortcut) and the precision of
//     Photoshop 1.0 (stepped magnification, coordinates while drawing).
//     Observed evidence: MacPaint 2.0's torn-off tool palette (4 columns,
//     actions beside hollow/filled pairs) and its 5x8 pattern palette, and
//     Photoshop 1.0's 2x10 toolbox. The tool glyphs, the 38 patterns and the
//     cursors in this file are ORIGINAL 1-bit drawings in that grammar, not
//     Apple's resources, and nothing here claims to be MacPaint's pixels.
//     Behaviour recalled rather than observed — the double-click shortcuts,
//     the pencil drawing white on black, the lasso lifting only ink — is to
//     be checked against the MacPaint 1.3 source (CHM, 2010) before any of
//     it is called MacPaint's.
//   - The document is a packed 1-bit bitmap, not a canvas: the ACTIVE layer's.
//     Every tool writes bits directly, so nothing is ever antialiased and
//     thresholded back. A history step is only the 64x64 tiles one operation
//     touched (see "Layers and history").
//   - What JS Paint (1j01/jspaint) taught this file, kept because each one is
//     about the drawing loop rather than about features: a paint document
//     earns its keep with a real history (a stack of undo steps with redo,
//     and the step still being drawn held apart so a mis-drag is cancelled
//     instead of committed), a selection that can be MOVED instead of only
//     cleared, and Shift meaning "constrain proportions" while a shape is
//     drawn. History lives and dies with the window: nothing here adds a
//     persistence boundary.

import { currentLanguage } from "../../../../app.ts";
export const CLIO_PAINT_CANVAS_W = 480;
export const CLIO_PAINT_CANVAS_H = 300;
export const CLIO_PAINT_PAPERS = Object.freeze({
  banner: Object.freeze({
    width: CLIO_PAINT_CANVAS_W,
    height: CLIO_PAINT_CANVAS_H,
    labelKey: "clio_paint_paper_banner",
  }),
  screen: Object.freeze({ width: 512, height: 342, labelKey: "clio_paint_paper_screen" }),
  page: Object.freeze({ width: 576, height: 720, labelKey: "clio_paint_paper_page" }),
});
export type ClioPaintPaperKey = keyof typeof CLIO_PAINT_PAPERS;

// A saved picture opens at its own size, up to this side: past it the PNG is
// not a ClioPaint picture and is scaled down rather than held at any size.
export const CLIO_PAINT_MAX_SIDE = 1440;
// Two columns, read across: the first five rows are actions, the last five
// are the same shape hollow and filled. The order is the palette's order.
export const CLIO_PAINT_TOOLS = [
  "lasso",
  "marquee",
  "hand",
  "text",
  "fill",
  "spray",
  "brush",
  "pencil",
  "line",
  "eraser",
  "rect",
  "rect-filled",
  "rrect",
  "rrect-filled",
  "oval",
  "oval-filled",
  "free",
  "free-filled",
  "poly",
  "poly-filled",
] as const;
export type ClioPaintTool = (typeof CLIO_PAINT_TOOLS)[number];
export const CLIO_PAINT_LINE_WIDTHS = [0, 1, 2, 3, 5];
export const CLIO_PAINT_ZOOMS = [0.25, 0.5, 1, 2, 4, 8];
export const CLIO_PAINT_FATBITS_ZOOM = 8;
export const CLIO_PAINT_DESK_MARGIN = 20;
export const CLIO_PAINT_GRID = 8;

export function clioPaintToolKeySuffix(tool: string): string {
  return String(tool).replace(/-/g, "_");
}

export function clioPaintZoomLabel(zoom: number): string {
  return zoom >= 1 ? `${zoom}:1` : `1:${Math.round(1 / zoom)}`;
}

// --- 1-bit artwork ---------------------------------------------------------
//
// Glyphs are 16x16 strings, "#" for ink. They are drawn for this window, in
// MacPaint's grammar, and are not transcriptions of Apple's resources.

export interface ClioPaintPoint {
  x: number;
  y: number;
}

export interface ClioPaintBitmap {
  width: number;
  height: number;
  bits: Uint8Array;
}

export interface ClioPaintImageDataLike {
  width: number;
  height: number;
  data: Uint8ClampedArray;
}

export type ClioPaintShapeKind = "rect" | "rrect" | "oval";
export type ClioPaintConstrainKind = "line" | ClioPaintShapeKind;
export type ClioPaintBrushKind = "round" | "square" | "slash" | "back" | "hbar" | "vbar";

export function clioPaintBitmap(width: number, height: number): ClioPaintBitmap {
  return { width, height, bits: new Uint8Array(width * height) };
}

export function clioPaintBitmapFromRows(rows: readonly string[]): ClioPaintBitmap {
  const bitmap = clioPaintBitmap(rows[0]?.length ?? 0, rows.length);
  rows.forEach((row, y) => {
    for (let x = 0; x < row.length; x += 1) if (row[x] === "#") bitmap.bits[y * bitmap.width + x] = 1;
  });
  return bitmap;
}

/** Bresenham: every pixel from one point to another, inclusive. Pure. */

export function clioPaintLinePixels(
  x0: number,
  y0: number,
  x1: number,
  y1: number,
  plot: (x: number, y: number) => void,
): void {
  const dx = Math.abs(x1 - x0);
  const sx = x0 < x1 ? 1 : -1;
  const dy = -Math.abs(y1 - y0);
  const sy = y0 < y1 ? 1 : -1;
  let err = dx + dy;
  let x = x0;
  let y = y0;
  for (;;) {
    plot(x, y);
    if (x === x1 && y === y1) break;
    const e2 = 2 * err;
    if (e2 >= dy) {
      err += dy;
      x += sx;
    }
    if (e2 <= dx) {
      err += dx;
      y += sy;
    }
  }
}

/**
 * Whether a pixel lies inside a rectangle, a rounded rectangle or an oval
 * spanning the box x0..x1, y0..y1 (inclusive). The shape tools draw a border by
 * asking this twice — the box, and the box inset by the line width — so a
 * border is exactly as thick as the chosen line on every side. Pure.
 */

export function clioPaintShapeContains(
  kind: string,
  x0: number,
  y0: number,
  x1: number,
  y1: number,
  x: number,
  y: number,
  maxRadius = 8,
): boolean {
  if (x1 < x0 || y1 < y0 || x < x0 || x > x1 || y < y0 || y > y1) return false;
  if (kind === "rect") return true;
  const w = x1 - x0 + 1;
  const h = y1 - y0 + 1;
  const px = x + 0.5;
  const py = y + 0.5;
  if (kind === "oval") {
    const dx = (px - (x0 + w / 2)) / (w / 2);
    const dy = (py - (y0 + h / 2)) / (h / 2);
    return dx * dx + dy * dy <= 1.0001;
  }
  if (kind === "rrect") {
    const r = Math.max(1, Math.min(maxRadius, Math.floor(Math.min(w, h) / 2)));
    const cx = px < x0 + r ? x0 + r : Math.min(px, x1 + 1 - r);
    const cy = py < y0 + r ? y0 + r : Math.min(py, y1 + 1 - r);
    return (px - cx) ** 2 + (py - cy) ** 2 <= r * r + 0.01;
  }
  return false;
}

/** Even-odd point-in-polygon, for the lasso, the polygon and the freehand shape. */

export function clioPaintPointInPolygon(points: readonly ClioPaintPoint[], px: number, py: number): boolean {
  let inside = false;
  for (let i = 0, j = points.length - 1; i < points.length; j = i, i += 1) {
    const a = points[i];
    const b = points[j];
    if (!a || !b) continue;
    if (a.y > py !== b.y > py && px < ((b.x - a.x) * (py - a.y)) / (b.y - a.y) + a.x) inside = !inside;
  }
  return inside;
}

export function clioPaintShapeGlyph(kind: ClioPaintShapeKind, filled: boolean): ClioPaintBitmap {
  const glyph = clioPaintBitmap(16, 16);
  for (let y = 0; y < 16; y += 1) {
    for (let x = 0; x < 16; x += 1) {
      if (!clioPaintShapeContains(kind, 1, 3, 14, 12, x, y, 3)) continue;
      const inner = clioPaintShapeContains(kind, 2, 4, 13, 11, x, y, 3);
      if (!inner || (filled && (x + y) % 2 === 0)) glyph.bits[y * 16 + x] = 1;
    }
  }
  return glyph;
}

export function clioPaintPolygonGlyph(filled: boolean): ClioPaintBitmap {
  const glyph = clioPaintBitmap(16, 16);
  const points: ClioPaintPoint[] = [
    { x: 1, y: 12 },
    { x: 4, y: 3 },
    { x: 12, y: 3 },
    { x: 9, y: 8 },
    { x: 14, y: 12 },
  ];
  if (filled) {
    for (let y = 0; y < 16; y += 1)
      for (let x = 0; x < 16; x += 1) {
        if ((x + y) % 2 === 0 && clioPaintPointInPolygon(points, x + 0.5, y + 0.5)) glyph.bits[y * 16 + x] = 1;
      }
  }
  points.forEach((point, index) => {
    const next = points[(index + 1) % points.length];
    clioPaintLinePixels(point.x, point.y, next?.x ?? 0, next?.y ?? 0, (x, y) => {
      glyph.bits[y * 16 + x] = 1;
    });
  });
  return glyph;
}

export const CLIO_PAINT_FREE_ROWS = [
  "................",
  "................",
  "....####........",
  "...#....##......",
  "..#.......#.....",
  "..#........#....",
  "...#........##..",
  "....#.........#.",
  "....#.........#.",
  "...#.........#..",
  "..#.........#...",
  "..#.......##....",
  "...#######......",
  "................",
  "................",
  "................",
];

export function clioPaintFreeGlyph(filled: boolean): ClioPaintBitmap {
  const glyph = clioPaintBitmapFromRows(CLIO_PAINT_FREE_ROWS);
  if (!filled) return glyph;
  const outline = glyph.bits.slice();
  const inked = (x: number, y: number): boolean => outline[y * 16 + x] === 1;
  for (let y = 0; y < 16; y += 1)
    for (let x = 0; x < 16; x += 1) {
      if (inked(x, y) || (x + y) % 2) continue;
      let left = false;
      let right = false;
      let up = false;
      let down = false;
      for (let i = 0; i < x; i += 1) if (inked(i, y)) left = true;
      for (let i = x + 1; i < 16; i += 1) if (inked(i, y)) right = true;
      for (let j = 0; j < y; j += 1) if (inked(x, j)) up = true;
      for (let j = y + 1; j < 16; j += 1) if (inked(x, j)) down = true;
      if (left && right && up && down) glyph.bits[y * 16 + x] = 1;
    }
  return glyph;
}

export const CLIO_PAINT_GLYPHS: Record<string, ClioPaintBitmap> = (() => {
  const undo = clioPaintBitmapFromRows([
    "................",
    "................",
    ".....#..........",
    "....##..........",
    "...########.....",
    "..##########....",
    "...########.##..",
    "....##......##..",
    ".....#.......##.",
    ".............##.",
    ".............##.",
    "............##..",
    "......#######...",
    "......######....",
    "................",
    "................",
  ]);
  const glyphs: Record<string, ClioPaintBitmap> = {
    lasso: clioPaintBitmapFromRows([
      "................",
      ".....######.....",
      "...##......##...",
      "..#..........#..",
      ".#............#.",
      ".#............#.",
      ".#............#.",
      "..#..........#..",
      "...##......##...",
      ".....###.##.....",
      ".......##.......",
      "......#.#.......",
      "......#.........",
      ".......#........",
      "........##......",
      "..........#.....",
    ]),
    hand: clioPaintBitmapFromRows([
      "......#.........",
      ".....#.##.......",
      "....##.#.#......",
      "...#.#.#.##.....",
      "...#.#.#.#.#....",
      "...#.#.#.#.#....",
      ".###.#.#.#.#....",
      "#..#.#.#.#.#....",
      "#....#.#.#.#....",
      ".#.........#....",
      "..#........#....",
      "...#.......#....",
      "....#......#....",
      ".....#....#.....",
      "......####......",
      "................",
    ]),
    text: clioPaintBitmapFromRows([
      "................",
      "................",
      "................",
      ".......##.......",
      ".......##.......",
      "......#.##......",
      "......#.##......",
      ".....#...##.....",
      ".....#...##.....",
      "....#######.....",
      "....#.....##....",
      "...#......##....",
      "...#.......##...",
      "..###.....####..",
      "................",
      "................",
    ]),
    fill: clioPaintBitmapFromRows([
      "................",
      "......#.........",
      ".....#.#........",
      "....#...#.......",
      "...#.#...#......",
      "..#...#...#.....",
      ".#.....#...#....",
      "#.......#...#...",
      ".#.......#.#.#..",
      "..#.......#...#.",
      "...#.....#....#.",
      "....#...#.....#.",
      ".....#.#......#.",
      "......#......###",
      "..............#.",
      "................",
    ]),
    spray: clioPaintBitmapFromRows([
      "..#.#...........",
      ".#.#.#..........",
      "..#.#..###......",
      ".#.#...#.#......",
      ".......###......",
      "......#####.....",
      ".....#.....#....",
      ".....#.....#....",
      ".....#.###.#....",
      ".....#.#.#.#....",
      ".....#.###.#....",
      ".....#.....#....",
      ".....#.....#....",
      ".....#.....#....",
      ".....#######....",
      "................",
    ]),
    brush: clioPaintBitmapFromRows([
      ".......##.......",
      "......#..#......",
      "......#..#......",
      "......#..#......",
      "......#..#......",
      "......#..#......",
      ".....######.....",
      ".....#....#.....",
      ".....######.....",
      "....#......#....",
      "....#......#....",
      "...#........#...",
      "...##########...",
      "...##########...",
      "....##.##.##....",
      "................",
    ]),
    pencil: clioPaintBitmapFromRows([
      "...........#....",
      "..........###...",
      ".........#.###..",
      "........#...#...",
      ".......#...#....",
      "......#...#.....",
      ".....#...#......",
      "....#...#.......",
      "...#.#.#........",
      "...#..#.........",
      "..#..#..........",
      "..###...........",
      ".###............",
      ".#..............",
      "................",
      "................",
    ]),
    eraser: clioPaintBitmapFromRows([
      "................",
      "................",
      "................",
      ".......#########",
      "......#.......##",
      ".....#.......#.#",
      "....#.......#..#",
      "...#.......#..#.",
      "..#.......#..#..",
      ".#########..#...",
      ".#.......#.#....",
      ".#.......##.....",
      ".#########......",
      "................",
      "................",
      "................",
    ]),
    undo,
    rect: clioPaintShapeGlyph("rect", false),
    "rect-filled": clioPaintShapeGlyph("rect", true),
    rrect: clioPaintShapeGlyph("rrect", false),
    "rrect-filled": clioPaintShapeGlyph("rrect", true),
    oval: clioPaintShapeGlyph("oval", false),
    "oval-filled": clioPaintShapeGlyph("oval", true),
    free: clioPaintFreeGlyph(false),
    "free-filled": clioPaintFreeGlyph(true),
    poly: clioPaintPolygonGlyph(false),
    "poly-filled": clioPaintPolygonGlyph(true),
  };
  const marquee = clioPaintBitmap(16, 16);
  let step = 0;
  const dash = (x: number, y: number) => {
    if ((step++ >> 1) % 2 === 0) marquee.bits[y * 16 + x] = 1;
  };
  for (let x = 1; x <= 14; x += 1) dash(x, 2);
  for (let y = 3; y <= 13; y += 1) dash(14, y);
  for (let x = 13; x >= 1; x -= 1) dash(x, 13);
  for (let y = 12; y >= 3; y -= 1) dash(1, y);
  glyphs.marquee = marquee;
  const line = clioPaintBitmap(16, 16);
  clioPaintLinePixels(2, 13, 13, 2, (x, y) => {
    line.bits[y * 16 + x] = 1;
  });
  glyphs.line = line;
  const redo = clioPaintBitmap(16, 16);
  for (let y = 0; y < 16; y += 1)
    for (let x = 0; x < 16; x += 1) redo.bits[y * 16 + (15 - x)] = undo.bits[y * 16 + x] ?? 0;
  glyphs.redo = redo;
  return glyphs;
})();

export const CLIO_PAINT_CHECK_GLYPH = clioPaintBitmapFromRows([
  ".......",
  "......#",
  ".....#.",
  "#...#..",
  ".#.#...",
  "..#....",
  ".......",
]);

// --- Pattern palette -------------------------------------------------------
//
// Thirty-eight original 8x8 patterns, one byte per row, bit 7 on the left:
// white and black, an ordered-dither density ramp, lines, then textures. The
// families follow MacPaint's palette; the pixels are this file's own, not a
// transcription of Apple's QuickDraw pattern list.

export const CLIO_PAINT_BAYER = [
  [0, 32, 8, 40, 2, 34, 10, 42],
  [48, 16, 56, 24, 50, 18, 58, 26],
  [12, 44, 4, 36, 14, 46, 6, 38],
  [60, 28, 52, 20, 62, 30, 54, 22],
  [3, 35, 11, 43, 1, 33, 9, 41],
  [51, 19, 59, 27, 49, 17, 57, 25],
  [15, 47, 7, 39, 13, 45, 5, 37],
  [63, 31, 55, 23, 61, 29, 53, 21],
];

export function clioPaintPatternRows(): number[][] {
  const bayer = (threshold: number): number[] =>
    CLIO_PAINT_BAYER.map((row) => row.reduce((byte, value, x) => byte | (value < threshold ? 128 >> x : 0), 0));
  return [
    [0, 0, 0, 0, 0, 0, 0, 0],
    [255, 255, 255, 255, 255, 255, 255, 255],
    bayer(4),
    bayer(8),
    bayer(16),
    bayer(24),
    bayer(32),
    bayer(40),
    bayer(48),
    bayer(56),
    [255, 0, 0, 0, 255, 0, 0, 0],
    [255, 0, 255, 0, 255, 0, 255, 0],
    [0x88, 0x88, 0x88, 0x88, 0x88, 0x88, 0x88, 0x88],
    [0xaa, 0xaa, 0xaa, 0xaa, 0xaa, 0xaa, 0xaa, 0xaa],
    [255, 255, 0, 0, 255, 255, 0, 0],
    [0xcc, 0xcc, 0xcc, 0xcc, 0xcc, 0xcc, 0xcc, 0xcc],
    [0x11, 0x22, 0x44, 0x88, 0x11, 0x22, 0x44, 0x88],
    [0x88, 0x44, 0x22, 0x11, 0x88, 0x44, 0x22, 0x11],
    [0x01, 0x02, 0x04, 0x08, 0x10, 0x20, 0x40, 0x80],
    [0x80, 0x40, 0x20, 0x10, 0x08, 0x04, 0x02, 0x01],
    [0xff, 0x88, 0x88, 0x88, 0xff, 0x88, 0x88, 0x88],
    [0xff, 0x80, 0x80, 0x80, 0x80, 0x80, 0x80, 0x80],
    [0x81, 0x42, 0x24, 0x18, 0x18, 0x24, 0x42, 0x81],
    [0xff, 0x80, 0x80, 0x80, 0xff, 0x08, 0x08, 0x08],
    [0x00, 0x7f, 0x7f, 0x7f, 0x00, 0xf7, 0xf7, 0xf7],
    [0xf5, 0x05, 0xf5, 0x05, 0x5f, 0x50, 0x5f, 0x50],
    [0x14, 0x22, 0x41, 0x80, 0x14, 0x22, 0x41, 0x80],
    [0x3c, 0x42, 0x81, 0x81, 0xc3, 0x24, 0x18, 0x18],
    [0x10, 0x38, 0x7c, 0x38, 0x10, 0x00, 0x00, 0x00],
    [0x10, 0x10, 0x7c, 0x10, 0x10, 0x00, 0x00, 0x00],
    [0x38, 0x44, 0x44, 0x44, 0x38, 0x00, 0x00, 0x00],
    [0x30, 0x48, 0x84, 0x03, 0x00, 0x00, 0x00, 0x00],
    [0x80, 0x41, 0x22, 0x14, 0x08, 0x00, 0x00, 0x00],
    [0x80, 0xc0, 0xe0, 0xf0, 0x00, 0x00, 0x00, 0x00],
    [0x82, 0x10, 0x44, 0x01, 0x28, 0x80, 0x12, 0x40],
    [0x60, 0x02, 0x02, 0x00, 0x0c, 0x00, 0x40, 0x40],
    [0x80, 0x00, 0x00, 0x00, 0x08, 0x00, 0x00, 0x00],
    [0x10, 0x54, 0x38, 0xfe, 0x38, 0x54, 0x10, 0x00],
  ];
}

// --- Document --------------------------------------------------------------

export function clioPaintGetBit(doc: ClioPaintBitmap, x: number, y: number): number {
  if (x < 0 || y < 0 || x >= doc.width || y >= doc.height) return 0;
  const pixel = y * doc.width + x;
  return ((doc.bits[pixel >> 3] ?? 0) >> (7 - (pixel & 7))) & 1;
}

export function clioPaintSetBit(doc: ClioPaintBitmap, x: number, y: number, value: number | boolean): void {
  if (x < 0 || y < 0 || x >= doc.width || y >= doc.height) return;
  const pixel = y * doc.width + x;
  const byteIndex = pixel >> 3;
  const mask = 128 >> (pixel & 7);
  if (value) doc.bits[byteIndex] = (doc.bits[byteIndex] ?? 0) | mask;
  else doc.bits[byteIndex] = (doc.bits[byteIndex] ?? 0) & ~mask;
}

// --- Layers and history ----------------------------------------------------
//
// A picture is a stack of 1-bit layers. A layer is a sheet of ink on nothing:
// a set bit is black, an unset bit is transparent, and the picture is the
// union of every shown ink layer on white paper. (A 1-bit layer has no
// opacity to blend with, so the order of the stack decides which layer a
// merge lands in, not what the page looks like.) A tracing layer is a guide:
// it is drawn under the picture at reduced strength and is never part of the
// picture that is saved, read or exported.
//
// The document the tools draw into is always the ACTIVE layer's packed bitmap
// (`clioPaintState.doc`), so every tool keeps writing bits directly. History
// is kept next to it as snapshots of the whole stack in which a layer is a
// sparse map of 64x64 tiles. A snapshot shares every tile it did not change
// with its neighbours, so a step costs the tiles one operation touched and
// nothing else: a one-pixel stroke on a large page is one tile, where a
// full-picture copy was the whole page. The kernel history
// (app/core/edit-history.js) holds the snapshots, caps them by bytes instead
// of by count, and drops the oldest first.
//
// `pending` is the active layer as it was when the operation now in progress
// began, packed whole. A shape preview repaints from it and Escape puts it
// back without writing a step; committing compares it with the layer, finds
// the tiles that differ, and derives the next snapshot from the last.

// ---- Pure: bits, tiles, layer snapshots, selection masks, bounds ------------
// Nothing between here and "end of pure" reaches the window, the canvas or
// clioPaintState, so the executable contract runs it bare.

export const CLIO_PAINT_TILE = 64;
export const CLIO_PAINT_TILE_BYTES = (CLIO_PAINT_TILE * CLIO_PAINT_TILE) / 8;
export const CLIO_PAINT_HISTORY_LIMIT = 100;
// Four megabytes of tiles: thousands of strokes on a page, a few full clears
// of a large one. Oldest steps go first; the newest always survives.
export const CLIO_PAINT_HISTORY_BUDGET = 4 * 1024 * 1024;
export const CLIO_PAINT_TILE_OVERHEAD = 32;
export const CLIO_PAINT_LAYER_OVERHEAD = 96;

export type ClioPaintLayerKind = "ink" | "tracing";
export type ClioPaintTileMap = Map<string, Uint8Array>;

export interface ClioPaintTileCoords {
  tx: number;
  ty: number;
}

export interface ClioPaintLayerRecordInput {
  id: string;
  name?: string | undefined;
  kind?: string | undefined;
  visible?: boolean | undefined;
  locked?: boolean | undefined;
  tiles?: ClioPaintTileMap | null | undefined;
}

export interface ClioPaintLayerPatch {
  id?: string | undefined;
  name?: string | undefined;
  kind?: ClioPaintLayerKind | string | undefined;
  visible?: boolean | undefined;
  locked?: boolean | undefined;
  tiles?: ClioPaintTileMap | undefined;
}

export interface ClioPaintLayerSnapshotRecord {
  id: string;
  name: string;
  kind: ClioPaintLayerKind;
  visible: boolean;
  locked: boolean;
  tiles: ClioPaintTileMap;
}

export interface ClioPaintSnapshot {
  width: number;
  height: number;
  layers: ClioPaintLayerSnapshotRecord[];
}

export interface ClioPaintLiveLayer {
  id: string;
  name: string;
  kind: ClioPaintLayerKind;
  visible: boolean;
  locked: boolean;
  doc: ClioPaintBitmap;
}

export type ClioPaintWeightMode = "older" | "newer";

export interface ClioPaintSnapshotCostEntry {
  older?: number | undefined;
  newer?: number | undefined;
}

export interface ClioPaintCompositeEntry {
  kind: ClioPaintLayerKind | string;
  visible: boolean;
  bits: Uint8Array;
}

export interface ClioPaintBounds {
  x: number;
  y: number;
  w: number;
  h: number;
}

export type ClioPaintSelectionMode = "replace" | "add" | "subtract" | "intersect";
export type ClioPaintSelectionSegment = [number, number, number, number];

export interface ClioPaintHole {
  x: number;
  y: number;
  w: number;
  h: number;
  mask: Uint8Array;
}

export interface ClioPaintSelection {
  x: number;
  y: number;
  w: number;
  h: number;
  cover: Uint8Array;
  opaque: Uint8Array;
  lifted?: boolean | undefined;
  layerId?: string | undefined;
  bits?: Uint8Array | undefined;
  mask?: Uint8Array | undefined;
  hole?: ClioPaintHole | null | undefined;
  label?: string | undefined;
  outlineFor?: Uint8Array | undefined;
  outline?: ClioPaintSelectionSegment[] | null | undefined;
}

export interface ClioPaintRegionRect {
  kind?: string | undefined;
  x: number;
  y: number;
  w: number;
  h: number;
  cover?: Uint8Array | undefined;
  outlineFor?: Uint8Array | undefined;
  outline?: ClioPaintSelectionSegment[] | null | undefined;
}

export interface ClioPaintRemappedSelection {
  cover: Uint8Array;
  opaque: Uint8Array;
  bits: Uint8Array;
  mask: Uint8Array;
}

export interface ClioPaintMenuItemSpec {
  type: "item";
  action: string;
  labelKey: string;
  conditionId: string;
  dataset?: Record<string, string> | undefined;
}

/**
 * One packed bitmap: bit `x + y * width` set for a black pixel.
 * Pure — takes and returns plain data, so it can be checked without a canvas.
 */
export function clioPaintPackImageData(imageData: ClioPaintImageDataLike): Uint8Array {
  const width = imageData.width;
  const height = imageData.height;
  const bits = new Uint8Array(Math.ceil((width * height) / 8));
  const data = imageData.data;
  const total = width * height;
  for (let pixel = 0; pixel < total; pixel += 1) {
    const i = pixel * 4;
    // A saved picture is already black or white; the alpha test is what keeps
    // a transparent corner white instead of reading as black.
    if ((data[i + 3] ?? 0) > 32 && (data[i] ?? 0) < 128) {
      const byteIndex = pixel >> 3;
      bits[byteIndex] = (bits[byteIndex] ?? 0) | (128 >> (pixel & 7));
    }
  }
  return bits;
}

/** Write packed bits back into an ImageData-shaped object, in place. */

export function clioPaintApplyPackedBits(imageData: ClioPaintImageDataLike, bits: Uint8Array): ClioPaintImageDataLike {
  const total = imageData.width * imageData.height;
  const data = imageData.data;
  for (let pixel = 0; pixel < total; pixel += 1) {
    const value = (bits[pixel >> 3] ?? 0) & (128 >> (pixel & 7)) ? 0 : 255;
    const i = pixel * 4;
    data[i] = data[i + 1] = data[i + 2] = value;
    data[i + 3] = 255;
  }
  return imageData;
}

export function clioPaintBitsEqual(a: Uint8Array | null | undefined, b: Uint8Array | null | undefined): boolean {
  if (!a || !b || a.length !== b.length) return false;
  for (let i = 0; i < a.length; i += 1) {
    if (a[i] !== b[i]) return false;
  }
  return true;
}

export function clioPaintTileKey(tx: number, ty: number): string {
  return `${tx},${ty}`;
}

export function clioPaintTileCoords(key: string): ClioPaintTileCoords {
  const [tx = 0, ty = 0] = String(key).split(",").map(Number);
  return { tx, ty };
}

/**
 * The 64x64 tile at (tx, ty) of a packed document, eight bytes a row, or null
 * when it holds no ink. Cells past the page edge read as empty.
 */

export function clioPaintExtractTile(doc: ClioPaintBitmap, tx: number, ty: number): Uint8Array | null {
  const size = CLIO_PAINT_TILE;
  const x0 = tx * size;
  const y0 = ty * size;
  const x1 = Math.min(doc.width, x0 + size);
  const y1 = Math.min(doc.height, y0 + size);
  let tile: Uint8Array | null = null;
  for (let y = y0; y < y1; y += 1) {
    let pixel = y * doc.width + x0;
    for (let x = x0; x < x1; x += 1, pixel += 1) {
      if (!(((doc.bits[pixel >> 3] ?? 0) >> (7 - (pixel & 7))) & 1)) continue;
      if (!tile) tile = new Uint8Array(CLIO_PAINT_TILE_BYTES);
      const i = x - x0;
      const tileByteIndex = (y - y0) * (size >> 3) + (i >> 3);
      tile[tileByteIndex] = (tile[tileByteIndex] ?? 0) | (128 >> (i & 7));
    }
  }
  return tile;
}

/** Put a tile (or, for null, an empty one) back into a packed document. */

export function clioPaintWriteTile(doc: ClioPaintBitmap, tx: number, ty: number, tile: Uint8Array | null): void {
  const size = CLIO_PAINT_TILE;
  const x0 = tx * size;
  const y0 = ty * size;
  const x1 = Math.min(doc.width, x0 + size);
  const y1 = Math.min(doc.height, y0 + size);
  for (let y = y0; y < y1; y += 1) {
    let pixel = y * doc.width + x0;
    for (let x = x0; x < x1; x += 1, pixel += 1) {
      const i = x - x0;
      const on = tile ? ((tile[(y - y0) * (size >> 3) + (i >> 3)] ?? 0) >> (7 - (i & 7))) & 1 : 0;
      const docByteIndex = pixel >> 3;
      const mask = 128 >> (pixel & 7);
      if (on) doc.bits[docByteIndex] = (doc.bits[docByteIndex] ?? 0) | mask;
      else doc.bits[docByteIndex] = (doc.bits[docByteIndex] ?? 0) & ~mask;
    }
  }
}

/**
 * The tiles in which two packed bitmaps of one size differ. A byte compare
 * finds the differing bytes; only those are opened up into pixels.
 */

export function clioPaintChangedTileKeys(
  before: Uint8Array,
  after: Uint8Array,
  width: number,
  height: number,
): Set<string> {
  const keys = new Set<string>();
  const total = width * height;
  const length = Math.min(before.length, after.length);
  for (let i = 0; i < length; i += 1) {
    const diff = (before[i] ?? 0) ^ (after[i] ?? 0);
    if (!diff) continue;
    for (let bit = 0; bit < 8; bit += 1) {
      if (!(diff & (128 >> bit))) continue;
      const pixel = i * 8 + bit;
      if (pixel >= total) break;
      const y = Math.floor(pixel / width);
      const x = pixel - y * width;
      keys.add(clioPaintTileKey(Math.floor(x / CLIO_PAINT_TILE), Math.floor(y / CLIO_PAINT_TILE)));
    }
  }
  return keys;
}

/** Every tile of a packed document that holds ink, by key. */

export function clioPaintTilesOfDoc(doc: ClioPaintBitmap): ClioPaintTileMap {
  const tiles: ClioPaintTileMap = new Map();
  const cols = Math.ceil(doc.width / CLIO_PAINT_TILE);
  const rows = Math.ceil(doc.height / CLIO_PAINT_TILE);
  for (let ty = 0; ty < rows; ty += 1) {
    for (let tx = 0; tx < cols; tx += 1) {
      const tile = clioPaintExtractTile(doc, tx, ty);
      if (tile) tiles.set(clioPaintTileKey(tx, ty), tile);
    }
  }
  return tiles;
}

/** The next tile map: the previous one with only `keys` re-read from the document. */

export function clioPaintDeriveTiles(
  previous: ClioPaintTileMap,
  doc: ClioPaintBitmap,
  keys: Iterable<string>,
): ClioPaintTileMap {
  const tiles = new Map(previous);
  for (const key of keys) {
    const { tx, ty } = clioPaintTileCoords(key);
    const tile = clioPaintExtractTile(doc, tx, ty);
    if (tile) tiles.set(key, tile);
    else tiles.delete(key);
  }
  return tiles;
}

/** A layer as a snapshot holds it. Tile maps and tiles are never mutated once made. */

export function clioPaintLayerRecord({
  id,
  name = "",
  kind = "ink",
  visible = true,
  locked = false,
  tiles = null,
}: ClioPaintLayerRecordInput): ClioPaintLayerSnapshotRecord {
  return {
    id: String(id),
    name: String(name),
    kind: kind === "tracing" ? "tracing" : "ink",
    visible: visible !== false,
    locked: locked === true,
    tiles: tiles || new Map(),
  };
}

export function clioPaintSnapshot(
  width: number,
  height: number,
  layers: ClioPaintLayerSnapshotRecord[],
): ClioPaintSnapshot {
  return { width, height, layers };
}

/** A snapshot of live layers ({id, name, kind, visible, locked, doc}), bottom first. */

export function clioPaintSnapshotOfLayers(
  layers: readonly ClioPaintLiveLayer[],
  width: number,
  height: number,
): ClioPaintSnapshot {
  return clioPaintSnapshot(
    width,
    height,
    layers.map((layer) => clioPaintLayerRecord({ ...layer, tiles: clioPaintTilesOfDoc(layer.doc) })),
  );
}

export function clioPaintSnapshotIndex(snapshot: ClioPaintSnapshot, id: string): number {
  return snapshot.layers.findIndex((layer) => layer.id === id);
}

export function clioPaintSnapshotReplaceLayer(
  snapshot: ClioPaintSnapshot,
  id: string,
  patch: ClioPaintLayerPatch,
): ClioPaintSnapshot {
  const index = clioPaintSnapshotIndex(snapshot, id);
  const existing = index >= 0 ? snapshot.layers[index] : undefined;
  if (!existing) return snapshot;
  const layers = snapshot.layers.slice();
  layers[index] = clioPaintLayerRecord({ ...existing, ...patch, id: patch.id ?? existing.id });
  return clioPaintSnapshot(snapshot.width, snapshot.height, layers);
}

export function clioPaintSnapshotInsertLayer(
  snapshot: ClioPaintSnapshot,
  layer: ClioPaintLayerSnapshotRecord,
  index: number,
): ClioPaintSnapshot {
  const layers = snapshot.layers.slice();
  layers.splice(Math.max(0, Math.min(layers.length, index)), 0, layer);
  return clioPaintSnapshot(snapshot.width, snapshot.height, layers);
}

export function clioPaintSnapshotRemoveLayer(snapshot: ClioPaintSnapshot, id: string): ClioPaintSnapshot | null {
  if (snapshot.layers.length < 2) return null;
  const index = clioPaintSnapshotIndex(snapshot, id);
  if (index < 0) return null;
  return clioPaintSnapshot(
    snapshot.width,
    snapshot.height,
    snapshot.layers.filter((layer) => layer.id !== id),
  );
}

/** Move a layer to `toIndex` in the stack (0 is the bottom). */

export function clioPaintSnapshotMoveLayer(
  snapshot: ClioPaintSnapshot,
  id: string,
  toIndex: number,
): ClioPaintSnapshot {
  const from = clioPaintSnapshotIndex(snapshot, id);
  if (from < 0) return snapshot;
  const to = Math.max(0, Math.min(snapshot.layers.length - 1, toIndex));
  if (to === from) return snapshot;
  const layers = snapshot.layers.slice();
  const [moved] = layers.splice(from, 1);
  if (!moved) return snapshot;
  layers.splice(to, 0, moved);
  return clioPaintSnapshot(snapshot.width, snapshot.height, layers);
}

/** A copy one above the original. It shares the original's tiles: no pixels are copied. */

export function clioPaintSnapshotDuplicateLayer(
  snapshot: ClioPaintSnapshot,
  id: string,
  newId: string,
  name: string,
): ClioPaintSnapshot | null {
  const index = clioPaintSnapshotIndex(snapshot, id);
  const original = index >= 0 ? snapshot.layers[index] : undefined;
  if (!original) return null;
  const copy = clioPaintLayerRecord({ ...original, id: newId, name, locked: false });
  return clioPaintSnapshotInsertLayer(snapshot, copy, index + 1);
}

export function clioPaintTilesEqual(a: ClioPaintTileMap, b: ClioPaintTileMap): boolean {
  if (a === b) return true;
  if (a.size !== b.size) return false;
  for (const [key, tile] of a) {
    const other = b.get(key);
    if (!other) return false;
    if (other !== tile && !clioPaintBitsEqual(tile, other)) return false;
  }
  return true;
}

export function clioPaintSnapshotsEqual(
  a: ClioPaintSnapshot | null | undefined,
  b: ClioPaintSnapshot | null | undefined,
): boolean {
  if (a === b) return true;
  if (!a || !b || a.width !== b.width || a.height !== b.height || a.layers.length !== b.layers.length) return false;
  return a.layers.every((layer, index) => {
    const other = b.layers[index];
    return (
      !!other &&
      layer.id === other.id &&
      layer.name === other.name &&
      layer.kind === other.kind &&
      layer.visible === other.visible &&
      layer.locked === other.locked &&
      clioPaintTilesEqual(layer.tiles, other.tiles)
    );
  });
}

export function clioPaintTileSet(snapshot: ClioPaintSnapshot): Set<Uint8Array> {
  const set = new Set<Uint8Array>();
  snapshot.layers.forEach((layer) => {
    layer.tiles.forEach((tile) => {
      set.add(tile);
    });
  });
  return set;
}

/**
 * What it costs to keep `snapshot` when `other` is its neighbour in the
 * history: the tiles only it holds, in full, plus a small descriptor for the
 * tiles only the neighbour holds (the step must know to drop them).
 */

export function clioPaintSnapshotCost(
  snapshot: ClioPaintSnapshot,
  other: ClioPaintSnapshot | null | undefined,
): number {
  const mine = clioPaintTileSet(snapshot);
  const theirs = other ? clioPaintTileSet(other) : new Set<Uint8Array>();
  let bytes = snapshot.layers.length * CLIO_PAINT_LAYER_OVERHEAD;
  mine.forEach((tile) => {
    if (!theirs.has(tile)) bytes += CLIO_PAINT_TILE_BYTES + CLIO_PAINT_TILE_OVERHEAD;
  });
  theirs.forEach((tile) => {
    if (!mine.has(tile)) bytes += CLIO_PAINT_TILE_OVERHEAD;
  });
  return bytes;
}

// The cost of a snapshot depends on which neighbour it is weighed against, and
// the history asks only for the snapshot. It is recorded when two snapshots
// become neighbours: `older` is the cost as the state before a step, `newer`
// as the state after it (what Redo keeps).
export const clioPaintSnapshotCosts = new WeakMap<ClioPaintSnapshot, ClioPaintSnapshotCostEntry>();

export function clioPaintLinkSnapshots(previous: ClioPaintSnapshot, next: ClioPaintSnapshot): void {
  clioPaintSnapshotCosts.set(previous, {
    ...(clioPaintSnapshotCosts.get(previous) || {}),
    older: clioPaintSnapshotCost(previous, next),
  });
  clioPaintSnapshotCosts.set(next, {
    ...(clioPaintSnapshotCosts.get(next) || {}),
    newer: clioPaintSnapshotCost(next, previous),
  });
}

export function clioPaintSnapshotWeight(snapshot: ClioPaintSnapshot, mode: ClioPaintWeightMode = "older"): number {
  const known = clioPaintSnapshotCosts.get(snapshot)?.[mode];
  return Math.max(
    1,
    typeof known === "number" && Number.isFinite(known) ? known : clioPaintSnapshotCost(snapshot, null),
  );
}

/**
 * The picture and the guides from a list of {kind, visible, bits}: the union
 * of every shown ink layer, and (separately) the union of every shown tracing
 * layer. Either is null when nothing contributes.
 */

export function clioPaintComposite(entries: readonly ClioPaintCompositeEntry[]): {
  ink: Uint8Array | null;
  trace: Uint8Array | null;
} {
  let ink: Uint8Array | null = null;
  let trace: Uint8Array | null = null;
  entries.forEach((entry) => {
    if (!entry.visible) return;
    if (entry.kind === "tracing") {
      if (!trace) trace = new Uint8Array(entry.bits.length);
      for (let i = 0; i < trace.length; i += 1) trace[i] = (trace[i] ?? 0) | (entry.bits[i] ?? 0);
    } else {
      if (!ink) ink = new Uint8Array(entry.bits.length);
      for (let i = 0; i < ink.length; i += 1) ink[i] = (ink[i] ?? 0) | (entry.bits[i] ?? 0);
    }
  });
  return { ink, trace };
}

/** The box around a layer's ink, or null when it has none. */

export function clioPaintInkBounds(doc: ClioPaintBitmap): ClioPaintBounds | null {
  const total = doc.width * doc.height;
  let x0 = Infinity;
  let y0 = Infinity;
  let x1 = -1;
  let y1 = -1;
  for (let i = 0; i < doc.bits.length; i += 1) {
    const byte = doc.bits[i] ?? 0;
    if (!byte) continue;
    for (let bit = 0; bit < 8; bit += 1) {
      if (!(byte & (128 >> bit))) continue;
      const pixel = i * 8 + bit;
      if (pixel >= total) break;
      const y = Math.floor(pixel / doc.width);
      const x = pixel - y * doc.width;
      if (x < x0) x0 = x;
      if (x > x1) x1 = x;
      if (y < y0) y0 = y;
      if (y > y1) y1 = y;
    }
  }
  return x1 < 0 ? null : { x: x0, y: y0, w: x1 - x0 + 1, h: y1 - y0 + 1 };
}

/**
 * Selections are one coverage mask. `cover` is 1 where the region is,
 * `opaque` is 1 where a white pixel travels with it (a rectangle carries its
 * white, a lasso only its ink), both w x h cells at (x, y).
 */

export function clioPaintRectSelection(x: number, y: number, w: number, h: number): ClioPaintSelection {
  return { x, y, w, h, cover: new Uint8Array(w * h).fill(1), opaque: new Uint8Array(w * h).fill(1) };
}

/**
 * Combine a new region with the one already there. "replace" drops the old,
 * "add" is the union, "subtract" takes the new region out of the old, and
 * "intersect" keeps only where both are. A pixel stays opaque in a union if
 * either side carried its white, and in an intersection only if both did.
 * Returns the result cropped to its coverage, or null when nothing is left.
 */

export function clioPaintCombineSelection(
  base: ClioPaintSelection | null | undefined,
  incoming: ClioPaintSelection | null | undefined,
  mode: ClioPaintSelectionMode,
): ClioPaintSelection | null {
  if (mode === "replace" || !base) return mode === "subtract" || mode === "intersect" ? null : incoming || null;
  if (!incoming) return mode === "intersect" ? null : base;
  const x0 = Math.min(base.x, incoming.x);
  const y0 = Math.min(base.y, incoming.y);
  const x1 = Math.max(base.x + base.w, incoming.x + incoming.w);
  const y1 = Math.max(base.y + base.h, incoming.y + incoming.h);
  const w = x1 - x0;
  const h = y1 - y0;
  const cover = new Uint8Array(w * h);
  const opaque = new Uint8Array(w * h);
  let minX = Infinity;
  let minY = Infinity;
  let maxX = -1;
  let maxY = -1;
  for (let j = 0; j < h; j += 1) {
    for (let i = 0; i < w; i += 1) {
      const px = x0 + i;
      const py = y0 + j;
      const ai = (py - base.y) * base.w + (px - base.x);
      const bi = (py - incoming.y) * incoming.w + (px - incoming.x);
      const a = px >= base.x && px < base.x + base.w && py >= base.y && py < base.y + base.h && base.cover[ai] === 1;
      const b =
        px >= incoming.x &&
        px < incoming.x + incoming.w &&
        py >= incoming.y &&
        py < incoming.y + incoming.h &&
        incoming.cover[bi] === 1;
      let inside: boolean;
      let white: boolean;
      if (mode === "add") {
        inside = a || b;
        white = (a && base.opaque[ai] === 1) || (b && incoming.opaque[bi] === 1);
      } else if (mode === "subtract") {
        inside = a && !b;
        white = a && base.opaque[ai] === 1;
      } else {
        inside = a && b;
        white = a && b && base.opaque[ai] === 1 && incoming.opaque[bi] === 1;
      }
      if (!inside) continue;
      const k = j * w + i;
      cover[k] = 1;
      opaque[k] = white ? 1 : 0;
      if (i < minX) minX = i;
      if (i > maxX) maxX = i;
      if (j < minY) minY = j;
      if (j > maxY) maxY = j;
    }
  }
  if (maxX < 0) return null;
  const cw = maxX - minX + 1;
  const ch = maxY - minY + 1;
  const croppedCover = new Uint8Array(cw * ch);
  const croppedOpaque = new Uint8Array(cw * ch);
  for (let j = 0; j < ch; j += 1) {
    for (let i = 0; i < cw; i += 1) {
      croppedCover[j * cw + i] = cover[(minY + j) * w + minX + i] ?? 0;
      croppedOpaque[j * cw + i] = opaque[(minY + j) * w + minX + i] ?? 0;
    }
  }
  return { x: x0 + minX, y: y0 + minY, w: cw, h: ch, cover: croppedCover, opaque: croppedOpaque };
}

/** Which way a new region combines, from the modifier keys held as it is begun. */

export function clioPaintSelectionMode(shift: boolean, option: boolean): ClioPaintSelectionMode {
  if (shift && option) return "intersect";
  if (option) return "subtract";
  if (shift) return "add";
  return "replace";
}

export function clioPaintToolLabelKey(tool: string): string {
  return tool === "move" ? "clio_paint_op_move" : `clio_paint_tool_${clioPaintToolKeySuffix(tool)}`;
}

/**
 * Text arrives from the browser antialiased; a 1-bit picture keeps a pixel
 * only where the glyph is mostly ink. Returns one flag per pixel.
 */

export function clioPaintThreshold(imageData: ClioPaintImageDataLike): Uint8Array {
  const total = imageData.width * imageData.height;
  const ink = new Uint8Array(total);
  const data = imageData.data;
  for (let pixel = 0; pixel < total; pixel += 1) {
    const i = pixel * 4;
    const alpha = data[i + 3] ?? 0;
    const lum = alpha === 0 ? 255 : 0.299 * (data[i] ?? 0) + 0.587 * (data[i + 1] ?? 0) + 0.114 * (data[i + 2] ?? 0);
    ink[pixel] = alpha > 32 && lum < 150 ? 1 : 0;
  }
  return ink;
}

export function clioPaintBrushShape(kind: ClioPaintBrushKind | string, size: number): ClioPaintBitmap {
  const brush = clioPaintBitmap(size, size);
  const c = (size - 1) / 2;
  for (let y = 0; y < size; y += 1) {
    for (let x = 0; x < size; x += 1) {
      let on = false;
      if (kind === "round") on = (x - c) ** 2 + (y - c) ** 2 <= (size / 2) ** 2 - 0.3;
      else if (kind === "square") on = true;
      else if (kind === "slash") on = Math.abs(x + y - (size - 1)) <= 0.5;
      else if (kind === "back") on = Math.abs(x - y) <= 0.5;
      else if (kind === "hbar") on = Math.abs(y - c) <= 0.5;
      else if (kind === "vbar") on = Math.abs(x - c) <= 0.5;
      if (on) brush.bits[y * size + x] = 1;
    }
  }
  return brush;
}

const CLIO_PAINT_BRUSH_SPECS: ReadonlyArray<readonly [ClioPaintBrushKind, number]> = [
  ["round", 2],
  ["round", 4],
  ["round", 6],
  ["round", 8],
  ["square", 1],
  ["square", 3],
  ["square", 5],
  ["square", 7],
  ["slash", 5],
  ["slash", 8],
  ["back", 5],
  ["back", 8],
  ["hbar", 7],
  ["vbar", 7],
  ["hbar", 11],
  ["round", 11],
];

export const CLIO_PAINT_BRUSHES: ClioPaintBitmap[] = CLIO_PAINT_BRUSH_SPECS.map(([kind, size]) =>
  clioPaintBrushShape(kind, size),
);

/**
 * What Shift means while a shape is being drawn — the same convention JS Paint
 * documents for its box and shape tools ("the size shown is affected by
 * holding Shift to constrain proportions"): a line snaps to 45-degree steps,
 * a rectangle to a square, an oval to a circle. Pure, so the rule can be
 * checked without a canvas.
 */

export function clioPaintConstrainPoint(
  start: ClioPaintPoint,
  end: ClioPaintPoint,
  tool: string,
  constrain: boolean,
): ClioPaintPoint {
  if (!constrain) return { x: end.x, y: end.y };
  const dx = end.x - start.x;
  const dy = end.y - start.y;
  if (tool === "line") {
    const step = Math.PI / 4;
    const angle = Math.round(Math.atan2(dy, dx) / step) * step;
    const length = Math.hypot(dx, dy);
    return {
      x: start.x + Math.round(Math.cos(angle) * length),
      y: start.y + Math.round(Math.sin(angle) * length),
    };
  }
  const size = Math.max(Math.abs(dx), Math.abs(dy));
  return {
    x: start.x + (dx < 0 ? -size : size),
    y: start.y + (dy < 0 ? -size : size),
  };
}

/** The polygon's coverage as a selection: ink only travels (no opaque white). */

export function clioPaintLassoSelection(
  points: readonly ClioPaintPoint[],
  width: number,
  height: number,
): ClioPaintSelection | null {
  let x0 = Infinity;
  let x1 = -Infinity;
  let y0 = Infinity;
  let y1 = -Infinity;
  points.forEach((point) => {
    x0 = Math.min(x0, point.x);
    x1 = Math.max(x1, point.x);
    y0 = Math.min(y0, point.y);
    y1 = Math.max(y1, point.y);
  });
  x0 = Math.max(0, Math.floor(x0));
  y0 = Math.max(0, Math.floor(y0));
  x1 = Math.min(width - 1, Math.floor(x1));
  y1 = Math.min(height - 1, Math.floor(y1));
  if (x1 < x0 || y1 < y0) return null;
  const w = x1 - x0 + 1;
  const h = y1 - y0 + 1;
  const path = points.map((point) => ({ x: point.x - x0, y: point.y - y0 }));
  const cover = new Uint8Array(w * h);
  let hasCoverage = 0;
  for (let j = 0; j < h; j += 1) {
    for (let i = 0; i < w; i += 1) {
      if (clioPaintPointInPolygon(path, i + 0.5, j + 0.5)) {
        cover[j * w + i] = 1;
        hasCoverage = 1;
      }
    }
  }
  return hasCoverage ? { x: x0, y: y0, w, h, cover, opaque: new Uint8Array(w * h) } : null;
}

export function clioPaintClearHole(doc: ClioPaintBitmap, hole: ClioPaintHole | null | undefined): void {
  if (!hole) return;
  for (let j = 0; j < hole.h; j += 1) {
    for (let i = 0; i < hole.w; i += 1) {
      if (hole.mask[j * hole.w + i]) clioPaintSetBit(doc, hole.x + i, hole.y + j, 0);
    }
  }
}

export function clioPaintStampSelectionInto(
  doc: ClioPaintBitmap,
  selection: ClioPaintSelection | null | undefined,
): void {
  if (!selection?.lifted || !selection.mask || !selection.bits) return;
  for (let j = 0; j < selection.h; j += 1) {
    for (let i = 0; i < selection.w; i += 1) {
      const k = j * selection.w + i;
      if (selection.mask[k]) clioPaintSetBit(doc, selection.x + i, selection.y + j, selection.bits[k] ?? 0);
    }
  }
}

/** Turn every per-cell array of a selection through one cell remap (flip, grow). */

export function clioPaintRemapSelection(
  selection: ClioPaintSelection,
  w: number,
  h: number,
  place: (i: number, j: number) => number,
): ClioPaintRemappedSelection {
  const next: ClioPaintRemappedSelection = {
    cover: new Uint8Array(w * h),
    opaque: new Uint8Array(w * h),
    bits: new Uint8Array(w * h),
    mask: new Uint8Array(w * h),
  };
  const keys = ["cover", "opaque", "bits", "mask"] as const;
  for (let j = 0; j < selection.h; j += 1) {
    for (let i = 0; i < selection.w; i += 1) {
      const target = place(i, j);
      const sourceIndex = j * selection.w + i;
      for (const name of keys) {
        next[name][target] = selection[name]?.[sourceIndex] ?? 0;
      }
    }
  }
  return next;
}

/**
 * Marching ants: black dashes over white, stepping one pixel at a time rather
 * than flowing, the way the marquee has always moved. With reduced motion they
 * stand still.
 */
/**
 * The outline of a selection's coverage as unit segments in its own cells,
 * merged into runs. A rectangle needs none. Worked out once per mask, because
 * the marching ants ask for it several times a second.
 */

export function clioPaintSelectionSegments(
  selection: ClioPaintRegionRect | ClioPaintSelection | null | undefined,
): ClioPaintSelectionSegment[] | null {
  if (!selection?.cover) return null;
  if (selection.outlineFor === selection.cover) return selection.outline ?? null;
  const { w, h, cover } = selection;
  let full = true;
  for (let k = 0; k < cover.length; k += 1)
    if (!cover[k]) {
      full = false;
      break;
    }
  let segments: ClioPaintSelectionSegment[] | null = null;
  if (!full) {
    segments = [];
    const at = (i: number, j: number): number => (i >= 0 && j >= 0 && i < w && j < h ? (cover[j * w + i] ?? 0) : 0);
    for (let j = 0; j <= h; j += 1) {
      let start = -1;
      for (let i = 0; i <= w; i += 1) {
        const edge = i < w && at(i, j - 1) !== at(i, j);
        if (edge && start < 0) start = i;
        if (!edge && start >= 0) {
          segments.push([start, j, i, j]);
          start = -1;
        }
      }
    }
    for (let i = 0; i <= w; i += 1) {
      let start = -1;
      for (let j = 0; j <= h; j += 1) {
        const edge = j < h && at(i - 1, j) !== at(i, j);
        if (edge && start < 0) start = j;
        if (!edge && start >= 0) {
          segments.push([i, start, i, j]);
          start = -1;
        }
      }
    }
  }
  selection.outlineFor = cover;
  selection.outline = segments;
  return segments;
}

// --- Keyboard -----------------------------------------------------------------

export const CLIO_PAINT_NUDGE_KEYS: Record<string, readonly [number, number]> = {
  ArrowLeft: [-1, 0],
  ArrowRight: [1, 0],
  ArrowUp: [0, -1],
  ArrowDown: [0, 1],
};

export function clioPaintSketchToOutlinePrompt(): string {
  const zh = currentLanguage === "zh";
  return zh
    ? [
        "你会看到一张手绘的框图草图：方框代表章节，箭头代表顺序，最粗的箭头代表主线。",
        "把它转写成不超过 7 个 `## ` 二级标题，只输出章节标题本身，不要正文、不要工作清单式标题（如核验/下一步/风险/备注）。",
        "章节数不要超过图里能看清的方框数——看不清就少给，不要编。",
        "如果图里有一部分你认不出来（涂改、太潦草、没画完），在最后单独一行写：",
        "读不出：<简短说明，没有就写“无”>",
        "先给章节标题，最后一行才是「读不出」。不要输出其他解释。",
      ].join("\n")
    : [
        "You will see a hand-drawn box-and-arrow sketch: boxes are chapters, arrows are order, the thickest arrow is the main line.",
        "Transcribe it into at most 7 `## ` second-level headings, titles only — no body text, no work-list headings (like verify / next steps / risks / notes).",
        "Do not output more sections than you can clearly make out as boxes in the sketch. Under-produce rather than invent.",
        "If part of the sketch is unreadable (scribbled out, too messy, unfinished), say so on its own final line:",
        "Could not read: <short note, or 'none'>",
        "Chapter titles first, the unreadable line last. No other explanation.",
      ].join("\n");
}

export function clioPaintSketchToPromptPrompt(): string {
  const zh = currentLanguage === "zh";
  return zh
    ? "你会看到一张手绘草图。把它转写成一段给图像生成模型用的提示词，描述画面的构图、主体和氛围。不要提到这是手绘草图，不要加多余解释，只输出提示词本身。"
    : "You will see a hand-drawn sketch. Turn it into one image-generation prompt describing the composition, subject, and mood. Do not mention that it is a hand-drawn sketch, and do not add explanation — output only the prompt text.";
}

export function splitClioPaintUnreadNote(raw: unknown): { markdown: string; unread: string } {
  const lines = String(raw || "").split("\n");
  let unread = "";
  const last = lines[lines.length - 1] || "";
  const match = last.match(/^(?:读不出|could not read)\s*[:：]\s*(.*)$/i);
  if (match) {
    unread = String(match[1] || "").trim();
    lines.pop();
  }
  return { markdown: lines.join("\n").trim(), unread };
}

export function clioPaintUnreadIsEmpty(unread: string | null | undefined): boolean {
  return !unread || /^(none|无|没有|nothing)$/i.test(unread.trim());
}

// --- Commands, menus, wiring -------------------------------------------

export const CLIO_PAINT_SELECTION_COMMANDS = {
  "clio-paint-clear-selection": null,
  "clio-paint-invert": "invert",
  "clio-paint-trace-edges": "trace-edges",
  "clio-paint-flip-horizontal": "flip-horizontal",
  "clio-paint-flip-vertical": "flip-vertical",
  "clio-paint-fill-selection": "fill-selection",
} as const;

export const clioPaintPaperItem = (paper: ClioPaintPaperKey, action: string): ClioPaintMenuItemSpec => ({
  type: "item",
  action,
  labelKey: CLIO_PAINT_PAPERS[paper].labelKey,
  conditionId: action,
});

export const clioPaintCheckItem = (action: string, labelKey: string, check: string): ClioPaintMenuItemSpec => ({
  type: "item",
  action,
  labelKey,
  conditionId: action,
  dataset: { clioPaintCheck: check },
});
