// @ts-check
// Model roles for Advanced (manual) mode.
//
// Normal mode keeps one default model and reports role "default". Advanced
// mode (the "Allow manual model/API fields" toggle) can assign a separate
// model per role — Researcher, Writer, Critic, Utility — plus a fallback.
// Every task resolves a role from its task kind; the actual model and any
// fallback reason are recorded on the run manifest. No agent loops, no
// background tasks, no automatic submission.

import { getLocalModelRequestName, modelCatalog } from "../../app.ts";
import { isManualLocalModelMode, setSelectOptions } from "./local-model-connection.ts";

export const modelRoleStorageKey = "ai-system6-role-models";

export const modelRoleNames = Object.freeze(["researcher", "writer", "critic", "utility", "fallback"]);

// Commands that cannot finish without reaching a model.
//
// The writing route used to leave every one of these enabled with no model
// connected. Pressing one could take a destructive confirmation first and then
// fail with the transport's own error string - so the writer's first impression
// of a route that works perfectly well without AI was that the product is
// broken. ClioTalk already answers this by disabling Send and saying why; this
// is the same answer, expressed once for the menus and the button rows.
//
// Membership means "issues a model request", not "is an AI feature": DocMap,
// See as Chart and Marp generation are local transforms and stay available.
export const modelBackedActions = new Set([
  // Question Sheet
  "organize-question-sheet",
  "generate-outline",
  // Outline
  "mingming-outline",
  "structure-outline",
  "expand-outline",
  // Section Drafts
  "draft-current-section",
  "polish-draft",
  "suggest-draft",
  "eli5-rewrite-section",
  "eli5-review-section",
  "one-sentence-rewrite-section",
  "one-sentence-check-section",
  // Manuscript
  "translate-teachtext",
  "print-to-ai",
  // Review Desk
  "review-style-section",
  "review-facts-section",
  "review-facts-section-online",
  "review-facts-online",
  "review-hkrr-section",
  "review-mingming-section",
  "review-mingming-handoff",
  "review-mingming-handoff-backstage",
  // Writing Tools and selection services
  "ai-praise",
  "ai-describe-change",
  "ai-proofread",
  "ai-rewrite",
  "ai-friendly",
  "ai-professional",
  "ai-concise",
  "ai-summary",
  "ai-key-points",
  "ai-list",
  "ai-table",
  "selection-translate",
]);

export function actionNeedsModel(action: unknown): boolean {
  return modelBackedActions.has(String(action || ""));
}

/**
 * Resolve a task's model role from its registered task contract. There is
 * exactly one classification source: taskContractRegistry. Unknown tasks
 * default to "default"; nothing is guessed from the task name's wording.
 */
export function modelRoleForTaskKind(taskKind = ""): string {
  const contract = window.AISystem6ModelTaskRuntime?.taskContractRegistry?.require(taskKind);
  const role = contract?.modelRole;
  return typeof role === "string" && role ? role : "default";
}

/** Role name -> model id, as stored; read back from localStorage, so untrusted. */
type ModelRoleSettings = Record<string, unknown>;

/** Overrides for resolveModelRoleForTask; each one falls back to the live desk. */
type ResolveModelRoleOptions = { roleModels?: ModelRoleSettings; fallback?: unknown; advanced?: boolean };

/** Which model a task runs on, and why when it is not the role's own. */
type ResolvedModelRole = { model: string; role: string; fallbackReason: string };

export function readModelRoleSettings(): ModelRoleSettings {
  try {
    const parsed = JSON.parse(localStorage.getItem(modelRoleStorageKey) || "{}");
    return parsed && typeof parsed === "object" ? parsed : {};
  } catch {
    return {};
  }
}

export function writeModelRoleSettings(settings: ModelRoleSettings|null|undefined): void {
  localStorage.setItem(modelRoleStorageKey, JSON.stringify(settings || {}));
}

export function setModelRoleModel(role: unknown, modelId: unknown): ModelRoleSettings {
  const next: ModelRoleSettings = { ...readModelRoleSettings() };
  next[String(role || "")] = String(modelId || "");
  writeModelRoleSettings(next);
  return next;
}

export function resolveModelRoleForTask(taskKind: string, options: ResolveModelRoleOptions = {}): ResolvedModelRole {
  const roleModels = options.roleModels || readModelRoleSettings();
  const chatModel = String(options.fallback || (typeof getLocalModelRequestName === "function" ? getLocalModelRequestName() : "") || "");
  const fallback = String(roleModels.fallback || chatModel || "");
  const role = modelRoleForTaskKind(taskKind);
  const advanced = options.advanced ?? (typeof isManualLocalModelMode === "function" ? isManualLocalModelMode() : false);
  if (!advanced || role === "default") {
    return { model: fallback, role: "default", fallbackReason: "" };
  }
  const roleModel = String(roleModels[role] || "").trim();
  if (roleModel) {
    return { model: roleModel, role, fallbackReason: "" };
  }
  return { model: fallback, role, fallbackReason: `no model configured for role ${role}` };
}

export function syncModelRoleSelects(catalog: unknown = modelCatalog): void {
  modelRoleNames.forEach((role) => {
    const select = (document.getElementById(`role-model-${role}`) as HTMLSelectElement | null);
    if (!select) return;
    const previous = select.dataset.previous || readModelRoleSettings()[role] || "";
    setSelectOptions(select, Array.isArray(catalog) ? catalog : [], previous);
    select.dataset.previous = select.value;
  });
}

window.AISystem6ModelRoles = Object.freeze({
  roleForTaskKind: modelRoleForTaskKind,
  readSettings: readModelRoleSettings,
  setRoleModel: setModelRoleModel,
  resolveForTask: resolveModelRoleForTask,
  syncSelects: syncModelRoleSelects,
  roleNames: modelRoleNames,
});
