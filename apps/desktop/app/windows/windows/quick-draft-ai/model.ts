// The Quick Draft ai module's model (stack plan P3). The view moved from
// app/features/quick-draft-tracks.js into
// apps/desktop/app/windows/windows/quick-draft-ai.
// This file is the 兴趣／内容／并排 view's pure half: the traffic standards, the
// source and memory keys and the text helpers. window.ts draws the three
// columns and keeps the mode.

import { currentLanguage } from "../../../../app.ts";
import { tr } from "../../../core/config.ts";
export interface QuickDraftCommandResultData {
  strategyReport?: Partial<QuickDraftStrategy> | null;
  brief?: {
    support?: unknown;
    counter?: unknown;
    uncertainty?: unknown;
    outline?: unknown;
    risks?: unknown;
    [key: string]: unknown;
  } | null;
  risks?: unknown;
  raw?: unknown;
  [key: string]: unknown;
}

export function quickDraftTaskKind(options: QuickDraftRequestOptions = {}): string {
  return String(options.taskKind || "").trim();
}

export function isVentOutlineTask(options: QuickDraftRequestOptions = {}): boolean {
  return quickDraftTaskKind(options) === "collect-vent-outline";
}

export function commandResultMarkdown(data: QuickDraftCommandResultData = {}, taskKind = ""): string {
  const pieces: string[] = [];
  const strategy = normalizeStrategy(data.strategyReport);
  const brief = data.brief && typeof data.brief === "object" ? data.brief : {};
  const push = (heading: string, value: unknown) => {
    const text = String(value || "").trim();
    if (!text) return;
    pieces.push(`### ${heading}\n${text}`);
  };
  if (taskKind === "praise") {
    push(currentLanguage === "zh" ? "已经很好的地方" : "What Is Already Working", strategy.editorial || brief.support);
    push(
      currentLanguage === "zh" ? "轻量下一步" : "Light Next Steps",
      strategy.adoptionTable || brief.outline || data.risks,
    );
    if (!pieces.length && data.raw) {
      push(currentLanguage === "zh" ? "夸夸" : "Encouragement", data.raw);
    }
    return pieces.join("\n\n").trim();
  }
  push(tr("quick_draft_editorial_strategy"), strategy.editorial);
  push(tr("quick_draft_material_ledger"), strategy.materialLedger);
  push(tr("quick_draft_adoption_table"), strategy.adoptionTable);
  push(tr("quick_draft_talk_points"), brief.outline || brief.support);
  push(tr("quick_draft_boundary_title"), [brief.counter, brief.uncertainty, data.risks].filter(Boolean).join("\n\n"));
  if (!pieces.length && data.raw) {
    push(currentLanguage === "zh" ? "模型原文" : "Model Output", data.raw);
  }
  return pieces.join("\n\n").trim();
}
