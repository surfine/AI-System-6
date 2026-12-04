// The Context Panel window, whole: what the desk loaded for the current run
// (the estimate, the folded run details, the entries and what was skipped),
// the boundary records it retrieved, the project source registry, and the
// per-item Open / Enable / Disable / Forget verbs.
//
// The window's markup stays in index.html: this window writes its count and
// budget cells and its list. What stays classic is the retrieval model it
// reads (the loadout, the budget, the excluded keys, the project files and
// scraps, the source registry and the citation openers), because ClioTalk and
// the retrieval pipeline own them.
//
// Its classic module (features/scrapbook.js) rides the boot bundle, so the
// window installs from the desktop-accessories eager bundle
// (app/windows/desktop-accessories.js, template §5), which runs before boot.js
// registers its render task.

import { h } from "preact";
import { activeProjectId, currentLanguage, excludedContextKeys, lastContextBudget, projectReferences, assignLastRetrievedContextItems, lastRetrievedContextItems } from "../../../../app.ts";
import { paintDeskIsland, tr } from "../../../core/config.ts";
import {
  buildProjectSourceRegistry,
  clipContextContent,
  contextSourceLabel,
  getContextSourceKey,
  sourceLabelFromRegistryItem,
  sourceTextForRegistryItem,
} from "../../../core/context-retrieval.ts";
import {
  collectionVersion,
  scheduleSettingsSave,
  setStatus,
  shouldSkipRender,
} from "../../../core/persistence-status.ts";
import { openCitationContextItem, openRegistrySource } from "../../../core/review-sections.ts";
import { html } from "../../../core/strings.ts";
import { getProjectFiles, getProjectScraps } from "../../../features/project-disk.ts";
import {
  contextGistBudgetText,
  contextGistRoleLabel,
  moveFileToTrashById,
  moveScrapToTrash,
} from "../../../features/scrapbook.ts";
import { drawInto } from "../../slot.ts";
import { ContextLoadoutHeaderView, ContextSourceHeaderView } from "./view.tsx";

interface ContextPanelItem {
  id?: string;
  kind?: string;
  content?: string;
  included?: boolean;
  excluded?: boolean;
  gistRole?: unknown;
  [field: string]: unknown;
}

interface ContextPanelEntry {
  kind?: string;
  estimatedTokens?: unknown;
  content?: string;
  label?: string;
  reason?: string;
  [field: string]: unknown;
}

interface ContextPanelLoadout {
  promptTokens?: number;
  contextTokens?: number;
  compaction?: unknown;
  entries?: ContextPanelEntry[];
  skipped?: ContextPanelEntry[];
  [field: string]: unknown;
}

interface ContextPanelSource {
  key: string;
  [field: string]: unknown;
}

interface ContextPanelRenderDetails {
  renderInto?(listEl: Element, compaction: unknown, usage: unknown, language: string): void;
}

function rawHtml(value: unknown): string {
  return (html as unknown as { raw(input: unknown): string }).raw(value);
}

export function renderContextPanel(): void {
  const listEl = document.querySelector("#context-panel-list");
  const countEl = document.querySelector("#context-panel-count");
  const budgetEl = document.querySelector("#context-panel-budget");
  if (!listEl || !countEl) return;

  const loadout = (window.lastContextLoadout as ContextPanelLoadout | null) || null;
  const usedContextItems = lastRetrievedContextItems.filter(
    (contextItem) => contextItem.included !== false && !contextItem.excluded,
  );
  const droppedContextItems = lastRetrievedContextItems.length - usedContextItems.length;
  paintDeskIsland("statusCell", countEl, {
    text: String(tr("context_items_count", usedContextItems.length)),
  });
  if (budgetEl) {
    const budgetText = loadout?.promptTokens
      ? currentLanguage === "zh"
        ? `估算装入 ${loadout.promptTokens}/${loadout.contextTokens || "—"} tokens`
        : `Estimated load ${loadout.promptTokens}/${loadout.contextTokens || "—"} tokens`
      : lastContextBudget
        ? lastContextBudget.promptTokens
          ? tr(
              "context_budget_token_summary",
              lastContextBudget.promptTokens,
              lastContextBudget.contextTokens,
              lastContextBudget.availableOutputTokens,
              lastContextBudget.budgetSource,
              droppedContextItems,
            )
          : tr(
              "context_budget_summary",
              lastContextBudget.usedChars,
              lastContextBudget.budgetChars,
              droppedContextItems,
            )
        : tr("context_budget_empty");
    const gistText = contextGistBudgetText(
      lastContextBudget?.gist as Parameters<typeof contextGistBudgetText>[0],
      lastContextBudget?.gistFallbackReason as string | undefined,
    );
    paintDeskIsland("statusCell", budgetEl, {
      text: String(gistText ? `${budgetText} · ${gistText}` : budgetText),
    });
  }
  const signature = [
    activeProjectId,
    currentLanguage,
    JSON.stringify(lastContextBudget || {}),
    collectionVersion(lastRetrievedContextItems),
    collectionVersion(projectReferences.filter((reference) => reference.projectId === activeProjectId)),
    collectionVersion(getProjectFiles()),
    collectionVersion(getProjectScraps()),
    [...excludedContextKeys].sort().join(","),
  ].join("::");
  if (shouldSkipRender("contextPanel", signature)) return;
  listEl.replaceChildren();

  // C08: the folded run details (lazy; no-ops unless there is something to fold).
  (window.AISystem6ChatRunDetails as ContextPanelRenderDetails | undefined)?.renderInto?.(
    listEl,
    loadout?.compaction || null,
    window.lastClioTalkUsage || null,
    currentLanguage,
  );

  if (loadout?.entries?.length) {
    const title = document.createElement("div");
    title.className = "context-section-title";
    title.textContent = tr("actual_request_loadout_estimate");
    listEl.append(title);
    loadout.entries.forEach((entry) => {
      const item = document.createElement("div");
      item.className = "context-item";
      const labels: Record<string, string> = {
        system: currentLanguage === "zh" ? "系统提示词与安全边界" : "System prompt and safety boundary",
        "current-conversation": currentLanguage === "zh" ? "当前对话" : "Current conversation",
        conversation: currentLanguage === "zh" ? "当前对话" : "Current conversation",
        "compressed-memory": currentLanguage === "zh" ? "压缩连续性记忆" : "Compressed continuity memory",
        "project-memory": currentLanguage === "zh" ? "项目记忆" : "Project Memory",
        retrospective: currentLanguage === "zh" ? "本次附加复盘" : "Attached retrospective",
        "retrieved-context": currentLanguage === "zh" ? "来源与项目文件" : "Sources and project files",
      };
      drawInto(
        item,
        "contextPanel:loadout-header",
        h(ContextLoadoutHeaderView, {
          // String(x ?? "") is html``'s interpolation rule: a missing kind
          // paints nothing, never the word "undefined".
          label: labels[entry.kind || ""] || String(entry.kind ?? ""),
          tokens: `${String(entry.estimatedTokens)} ${String(tr("estimated_tokens"))}`,
        }),
      );
      const body = document.createElement("div");
      body.className = "context-body";
      body.textContent = String(entry.content || "").slice(0, 900);
      item.append(body);
      if (entry.kind === "project-memory") {
        const disable = document.createElement("button");
        disable.className = "btn";
        disable.textContent = tr("disable_project_memory");
        disable.onclick = () => {
          const ids = [...String(entry.content || "").matchAll(/\[memory:([^\]]+)\]/g)].map((match) => match[1]);
          getProjectFiles()
            .filter((file) => ids.includes(file.id))
            .forEach((file) => {
              file.memoryStatus = "disabled";
              file.updatedAt = new Date().toISOString();
            });
          window.AISystem6DeskState.saveDeskState();
          renderContextPanel();
        };
        item.append(disable);
      }
      listEl.append(item);
    });
    loadout.skipped?.forEach((entry) => {
      const item = document.createElement("div");
      item.className = "context-item is-dropped";
      item.textContent = `${entry.label} — ${tr("not_loaded")}${entry.reason}`;
      listEl.append(item);
    });
  }
  if (window.lastTaskSkillReceipt?.length) {
    const receipt = document.createElement("div");
    receipt.className = "context-item";
    receipt.textContent = `${tr("skill_adoption_order")}${window.lastTaskSkillReceipt
      .map((item) => `${item.id} v${item.version}`)
      .join(" → ")}`;
    listEl.append(receipt);
  }

  const sourceRegistry = buildProjectSourceRegistry().filter((source) => sourceTextForRegistryItem(source).trim());
  const contextWin =
    typeof window.AISystem6WindowManager?.getWindow === "function"
      ? window.AISystem6WindowManager.getWindow("contextPanel")
      : document.querySelector('[data-window="contextPanel"]');
  const contextEmpty = !lastRetrievedContextItems.length && !loadout?.entries?.length && !sourceRegistry.length;
  if (contextEmpty) contextWin?.setAttribute("data-empty", "");
  else contextWin?.removeAttribute("data-empty");

  if (contextEmpty) {
    // Goal #2/#6 empty-next: materials live on File Floppy, not a demo load
    // or a ClioTalk hunt. One real next step.
    paintDeskIsland("projectDiskEmpty", listEl, {
      message: String(tr("no_recent_context")),
      actionLabel: String(tr("file_floppy")),
      action: "open-text-disk",
      className: "empty-folder-note empty-next-note context-panel-empty-note",
    });
  } else if (lastRetrievedContextItems.length) {
    const retrievedTitle = document.createElement("div");
    retrievedTitle.className = "context-section-title";
    retrievedTitle.textContent = tr("context_boundary_records");
    listEl.append(retrievedTitle);

    lastRetrievedContextItems.forEach((contextItem) => {
      const item = document.createElement("div");
      item.className = `context-item${contextItem.included === false || contextItem.excluded ? " is-dropped" : ""}`;

      const header = document.createElement("div");
      header.className = "context-header";
      const badge = contextItem.excluded
        ? tr("context_excluded")
        : contextItem.included === false
          ? tr("context_dropped")
          : tr("context_used");
      const gistRole = contextGistRoleLabel(contextItem.gistRole as string);
      const badgeText =
        gistRole && contextItem.included !== false && !contextItem.excluded ? `${badge} · ${gistRole}` : badge;
      const sourceLabel = contextSourceLabel(contextItem);
      drawInto(
        header,
        "contextPanel:boundary-header",
        h(ContextSourceHeaderView, { label: String(sourceLabel), badge: String(badgeText) }),
      );

      const body = document.createElement("div");
      body.className = "context-body";
      body.textContent = String(contextItem.content || "");

      const footer = document.createElement("div");
      footer.className = "button-row";

      const sourceKey = getContextSourceKey(contextItem);
      if (sourceKey) {
        const openBtn = document.createElement("button");
        openBtn.className = "btn";
        openBtn.textContent = tr("open_source");
        openBtn.onclick = () => openCitationContextItem(contextItem);
        footer.append(openBtn);

        const toggleBtn = document.createElement("button");
        toggleBtn.className = "btn";
        toggleBtn.textContent = excludedContextKeys.has(sourceKey) ? tr("enable_source") : tr("disable_source");
        toggleBtn.onclick = () => {
          if (excludedContextKeys.has(sourceKey)) {
            excludedContextKeys.delete(sourceKey);
          } else {
            excludedContextKeys.add(sourceKey);
          }
          assignLastRetrievedContextItems(lastRetrievedContextItems.map((current) => ({
            ...current,
            excluded: excludedContextKeys.has(getContextSourceKey(current)),
          })));
          scheduleSettingsSave();
          renderContextPanel();
        };
        footer.append(toggleBtn);
      }

      if (contextItem.kind === "scrap" || contextItem.kind === "file") {
        const forgetBtn = document.createElement("button");
        forgetBtn.className = "btn";
        forgetBtn.textContent = tr("forget");
        forgetBtn.onclick = () => {
          // Forgetting moves the item to the Trash, where it stays recoverable
          // until the trash is emptied, so there is nothing to ask about.
          if (contextItem.kind === "scrap") moveScrapToTrash(String(contextItem.id));
          else moveFileToTrashById(String(contextItem.id));
          assignLastRetrievedContextItems(lastRetrievedContextItems.filter((current) => current.id !== contextItem.id));
          setStatus(tr("items_moved_trash", 1));
          renderContextPanel();
        };
        footer.append(forgetBtn);
      }

      item.append(header, body, footer);
      listEl.append(item);
    });
  }

  if (sourceRegistry.length) {
    const sourceTitle = document.createElement("div");
    sourceTitle.className = "context-section-title";
    sourceTitle.textContent = tr("source_registry");
    listEl.append(sourceTitle);

    sourceRegistry.forEach((source) => {
      const item = document.createElement("div");
      item.className = `context-item source-registry-item${excludedContextKeys.has(source.key) ? " is-dropped" : ""}`;

      const header = document.createElement("div");
      header.className = "context-header";
      const sourceLabel = sourceLabelFromRegistryItem(source);
      drawInto(
        header,
        "contextPanel:registry-header",
        h(ContextSourceHeaderView, {
          label: String(sourceLabel),
          badge: String(excludedContextKeys.has(source.key) ? tr("context_excluded") : tr("context_available")),
        }),
      );

      const body = document.createElement("div");
      body.className = "context-body";
      body.textContent = clipContextContent(sourceTextForRegistryItem(source), 360);

      const footer = document.createElement("div");
      footer.className = "button-row";

      const openBtn = document.createElement("button");
      openBtn.className = "btn";
      openBtn.textContent = tr("open_source");
      openBtn.onclick = () => openRegistrySource(source);
      footer.append(openBtn);

      const toggleBtn = document.createElement("button");
      toggleBtn.className = "btn";
      toggleBtn.textContent = excludedContextKeys.has(source.key) ? tr("enable_source") : tr("disable_source");
      toggleBtn.onclick = () => {
        if (excludedContextKeys.has(source.key)) excludedContextKeys.delete(source.key);
        else excludedContextKeys.add(source.key);
        assignLastRetrievedContextItems(lastRetrievedContextItems.map((contextItem) => ({
          ...contextItem,
          excluded: excludedContextKeys.has(getContextSourceKey(contextItem)),
        })));
        scheduleSettingsSave();
        renderContextPanel();
      };
      footer.append(toggleBtn);

      item.append(header, body, footer);
      listEl.append(item);
    });
  }
}

const contextPanelWindow = { renderContextPanel } as const;

export function installContextPanelWindow(): void {
  Object.assign(window, contextPanelWindow);
}
