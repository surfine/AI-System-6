// System Status: the pure part. The label a recent run shows for the app that
// signed its receipt.

import { tr } from "../../../core/config.ts";

const runReceiptAppLabelKeys: Record<string, string> = {
  teachText: "teachtext_label",
  docMap: "docmap",
  reviewDesk: "review_desk",
  clioStage: "clio_stage_label",
  projectCd: "project_cd",
  clioTalk: "assistant_label",
  droplet: "droplet",
  repeat: "run_receipt_repeat",
};

export function runReceiptAppLabel(sourceAppId: unknown): string {
  const id = String(sourceAppId || "");
  // A guest agent signs its receipts guest:<name>; the list shows the name
  // under the desk's own word for it so it never reads as a built-in app.
  if (id.startsWith("guest:")) return tr("guest_receipt_label", id.slice("guest:".length));
  const key = runReceiptAppLabelKeys[id];
  return key ? tr(key) : id || "—";
}
