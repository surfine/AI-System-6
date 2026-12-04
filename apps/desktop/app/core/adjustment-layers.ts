// @ts-check
// Quick Draft adjustment layers — pure data.
//
// The image-editor metaphor: the writer's own text is the negative, and
// 铭铭视角 / 落落接收 / HKRR 提亮 / 密度 are adjustment layers that sit on top
// of it. The first three are also ClioTalk commands; density is an adjustment
// only — it has no command button of its own, its three strengths mean
// "less compression / standard / more compression", and it composes the body.
// Each layer has a switch and a strength parameter; a layer reads the negative
// and never the output of another layer, so no rewrite is ever a lossy
// re-encode of a previous rewrite (the rule that keeps "×n" readings honest).
// A layer may also carry a mask: line-number ranges that scope where the
// layer applies (a textarea cannot paint spans, so the honest representation
// is line ranges — "3-5, 8" — and the mask is always re-clamped against the
// current body at use time).
//
// This module takes data and returns data: no DOM, no record, no translations.
// The record-aware and rendering layers live in Draft Desk's feature modules,
// and the prompt copy that turns a strength into instructions lives beside the
// prompts that consume it.

// 清稿 (clean) sits first: a walk's transcript is the negative, verbatim, and
// clean-up is a layer over it -- fillers and repeats out, a self-correction
// kept at its last wording, spoken lists as lists, misheard words and
// punctuation fixed -- never a rewrite of the wording or the voice. It has no
// strength: the writer chose all four operations, always, as one switch.
import { exposeDeskGlobals } from "./desk-globals.ts";

/** One mask range: 1-based, inclusive line numbers. */
export type AdjustmentMaskRange = { start: number; end: number; };

/** A layer as the stack carries it: kind, switch, strength and line mask. */
export type AdjustmentLayer = { kind: string; enabled: boolean; strength: number; mask: AdjustmentMaskRange[]; };

/** A stored layer before normalization: any field may be missing or of another type. */
type AdjustmentLayerInput = { kind?: unknown; enabled?: unknown; strength?: unknown; mask?: unknown; };

export const ADJUSTMENT_LAYER_KINDS = ["clean", "mingming", "luoluo", "hkrr", "density"];
export const ADJUSTMENT_STRENGTHS = [25, 50, 75];
export const ADJUSTMENT_DEFAULT_STRENGTH = 50;

export function defaultAdjustmentLayers(): AdjustmentLayer[] {
  return ADJUSTMENT_LAYER_KINDS.map((kind) => ({
    kind,
    enabled: false,
    strength: ADJUSTMENT_DEFAULT_STRENGTH,
    mask: [],
  }));
}

export function normalizeAdjustmentStrength(value: unknown): number {
  return ADJUSTMENT_STRENGTHS.includes(Number(value)) ? Number(value) : ADJUSTMENT_DEFAULT_STRENGTH;
}

// Accepts "3-5, 8", [3, 5], [{ start: 3, end: 5 }], or empty (= whole body).
// Returns sorted, merged, 1-based inclusive ranges; line numbers below 1 are
// clamped away, and a bare "8" means the single line 8.
export function normalizeAdjustmentLayerMask(value: unknown): AdjustmentMaskRange[] {
  const ranges: AdjustmentMaskRange[] = [];
  const push = (start: unknown, end: unknown) => {
    const from = Math.max(1, Math.floor(Number(start) || 0));
    const to = Math.max(from, Math.floor(Number(end) || from));
    ranges.push({ start: from, end: to });
  };
  if (Array.isArray(value)) {
    value.forEach((item: { start?: unknown; end?: unknown; } | null | undefined) => {
      if (!item || typeof item !== "object") return;
      push(item.start, item.end);
    });
  } else {
    String(value || "").split(/[,，;；\s]+/).forEach((part) => {
      const match = String(part).match(/^(\d+)(?:\s*[-–—]\s*(\d+))?$/);
      if (match) push(match[1], match[2] || match[1]);
    });
  }
  const sorted = ranges.sort((a, b) => a.start - b.start || a.end - b.end);
  const merged: AdjustmentMaskRange[] = [];
  for (const range of sorted) {
    const last = merged[merged.length - 1];
    if (last && range.start <= last.end + 1) {
      last.end = Math.max(last.end, range.end);
    } else {
      merged.push({ ...range });
    }
  }
  return merged;
}

// The mask is stored as line numbers but the body changes, so at use time it
// is clamped to the current line count. An empty result means "no mask" (the
// layer applies to the whole body).
export function adjustmentLayerMaskRanges(layer: { mask?: unknown; } | null | undefined, lineCount: unknown = 0): AdjustmentMaskRange[] {
  const lines = Math.max(0, Math.floor(Number(lineCount) || 0));
  const ranges = normalizeAdjustmentLayerMask(layer?.mask);
  if (!lines || !ranges.length) return [];
  return ranges
    .map((range) => ({ start: Math.min(range.start, lines), end: Math.min(range.end, lines) }))
    .filter((range) => range.start <= lines);
}

export function adjustmentMaskSummary(ranges: AdjustmentMaskRange[] = []): string {
  return ranges.map((range) => (range.start === range.end ? String(range.start) : `${range.start}-${range.end}`)).join(", ");
}

// The stack preserves the stored order (the user can reorder layers), fills in
// any missing known layer at the end, and drops unknown kinds — so a record
// that has never touched the layers still behaves as three standard layers,
// and a record that disabled or moved one keeps that state.
export function normalizeAdjustmentLayers(value: unknown): AdjustmentLayer[] {
  // Stored entries are checked one by one below; anything not an object is skipped.
  const source: (AdjustmentLayerInput | null | undefined)[] = Array.isArray(value) ? value : [];
  const ordered: AdjustmentLayer[] = [];
  const seen: Set<string> = new Set();
  source.forEach((item) => {
    if (!item || typeof item !== "object") return;
    const kind = String(item.kind || "");
    if (!ADJUSTMENT_LAYER_KINDS.includes(kind) || seen.has(kind)) return;
    seen.add(kind);
    ordered.push({
      kind,
      // A stored pre-1.0.28 layer without an enabled field used the old
      // implicit-on meaning. Preserve that migration meaning; only genuinely
      // new/missing layers use the off defaults below.
      enabled: Object.prototype.hasOwnProperty.call(item, "enabled") ? item.enabled !== false : true,
      strength: normalizeAdjustmentStrength(item.strength),
      mask: normalizeAdjustmentLayerMask(item.mask),
    });
  });
  ADJUSTMENT_LAYER_KINDS.forEach((kind) => {
    if (seen.has(kind)) return;
    ordered.push({ kind, enabled: false, strength: ADJUSTMENT_DEFAULT_STRENGTH, mask: [] });
  });
  return ordered;
}

export function adjustmentLayer(kind = "", layers?: unknown): AdjustmentLayer | null {
  return normalizeAdjustmentLayers(layers).find((layer) => layer.kind === kind) || null;
}

// A disabled layer has no strength: the command is off, not "zero-strength on".
export function adjustmentStrength(kind = "", layers?: unknown): number | null {
  const layer = adjustmentLayer(kind, layers);
  return layer && layer.enabled ? layer.strength : null;
}


// Read by code outside the module graph (islands bundles, vendor and head
// scripts, Swift shells, lazy presence checks).
exposeDeskGlobals({
  get ADJUSTMENT_DEFAULT_STRENGTH() { return ADJUSTMENT_DEFAULT_STRENGTH; },
  get adjustmentLayer() { return adjustmentLayer; },
  get adjustmentLayerMaskRanges() { return adjustmentLayerMaskRanges; },
  get adjustmentMaskSummary() { return adjustmentMaskSummary; },
  get normalizeAdjustmentLayerMask() { return normalizeAdjustmentLayerMask; },
  get normalizeAdjustmentLayers() { return normalizeAdjustmentLayers; },
});

// Names other desk modules read through window (they publish here, and a
// reader that must not import this module reads them as window properties).
declare global {
  interface Window {
    ADJUSTMENT_DEFAULT_STRENGTH: number;
    adjustmentLayer(kind?: string, layers?: QuickDraftAdjustmentLayer[]): QuickDraftAdjustmentLayer | null;
    adjustmentLayerMaskRanges(
      layer: QuickDraftAdjustmentLayer | null,
      lineCount?: number,
    ): QuickDraftLineRange[];
    adjustmentMaskSummary(ranges?: QuickDraftLineRange[]): string;
    normalizeAdjustmentLayerMask(value: unknown): QuickDraftLineRange[];
    normalizeAdjustmentLayers(value: unknown): QuickDraftAdjustmentLayer[];
  }
}
