// The Quick Draft intake module's model (stack plan P3). The view moved from
// app/features/quick-draft-tracks.js into
// apps/desktop/app/windows/windows/quick-draft-intake.
// This file is the 兴趣／内容／并排 view's pure half: the traffic standards, the
// source and memory keys and the text helpers. window.ts draws the three
// columns and keeps the mode.

// The one shootable-visual classifier (可拍画面). The intake strategy signals
// and the listen shot list both read THIS pattern — a second copy would be a
// second classifier, and the two would drift.
export const QUICK_DRAFT_SHOOTABLE_PATTERN = /(能拍|录屏|画面|展示|演示)/;

export function textExcerpt(text: unknown = "", limit = 240): string {
  const value = String(text || "")
    .replace(/\s+/g, " ")
    .trim();
  return value.length > limit ? `${value.slice(0, limit)}...` : value;
}

export function dumpEntries(_intake: QuickDraftIntake = intakeSnapshot()): QuickDraftVentEntry[] {
  return [];
}

export function nonDumpVentEntries(intake: QuickDraftIntake = intakeSnapshot()): QuickDraftVentEntry[] {
  return (intake.ventLog || []).filter((entry) => entry.sourceKind !== "quick-draft-dump");
}

export function hasStrategyReport(record: QuickDraftRecord | null = normalizeQuickDraftRecord()): boolean {
  return hasStrategyReportValue(normalizeQuickDraftRecord(record).workspace.strategy);
}
