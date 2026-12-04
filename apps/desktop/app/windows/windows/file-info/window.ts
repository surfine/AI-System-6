// The File Info window, whole: the entry (which got an item, or the project's
// own Info), the identity block (name, dates, kind, size, location, folder,
// source, description, durable context, comments, stationery), the icon, the
// per-kind verbs, the ClioWrite font row, the download rule, and the object
// blocks Get Info owes the Finder's objects (clipping provenance, alias target,
// user labels, run receipts). Sources: this file only; the records, the icon
// renderer and the one label writer stay in the desk.
//

import { type ComponentChild, h } from "preact";
import { activeProjectId, chatFiles, chatFolders, currentLanguage, projectDisplayName, projects, scraps, assignFileInfoItem, fileInfoCommentsEl, fileInfoContextEl, fileInfoCreatedEl, fileInfoDescriptionEl, fileInfoDescriptionLabelEl, fileInfoDownloadMarkdownButton, fileInfoFolderEl, fileInfoIconEl, fileInfoItem, fileInfoKindEl, fileInfoLocationEl, fileInfoModifiedEl, fileInfoNameEl, fileInfoSizeEl, fileInfoSourceEl, fileInfoStationeryEl, infoFinderObjectsBlockEl } from "../../../../app.ts";
import { tr } from "../../../core/config.ts";
import { getActiveItem, infoAt } from "../../../core/desktop-runtime.ts";
import { setStatus } from "../../../core/persistence-status.ts";
import { escapeHtml } from "../../../core/strings.ts";
import { normalizeSystemIconId, systemIconSvg } from "../../../core/system-icons.ts";
import { getActionAvailability } from "../../../core/window-manager.ts";
import { parseMountedSkillPackage } from "../../../features/documents-chat.ts";
import { byteLen, getActiveProject, getFinderItemKindLabel } from "../../../features/project-disk.ts";
import { scrapDocumentText } from "../../../features/scrapbook.ts";
import { drawInto, releaseSlot } from "../../slot.ts";
import { getFinderItemPathLabel, getProjectFolderPathLabel, getProjectFileFinderItem, getProjectFolderDeepItemCount } from "../project-disk/model.ts";
import {
  AliasInfoView,
  ClippingInfoView,
  type FinderLabelOption,
  FinderLabelPickerView,
  FinderLabelSuggestionView,
} from "./view.tsx";

// Every draw of a finder-object block is a new drawing, not an update: the
// classic code wrote each one with innerHTML, so a node was a new node, a class
// added to the old node was lost, and the label picker's <select> was selected
// by the markup itself. drawInto names the drawing, so a serial makes each call
// a new one and keeps that behaviour.
let fileInfoDrawSerial = 0;

function drawFresh(container: Element, name: string, view: ComponentChild): void {
  fileInfoDrawSerial += 1;
  drawInto(container, `${name}:${fileInfoDrawSerial}`, view);
}

// File Info is a lazy window: its classic code lived in the lazy
// features/finder-objects.js module, so the window installs there, when that
// module loads (installFileInfoWindow, template §2), and that module's lazy
// loader brings the islands bundle in first.

export function openFileInfo(): void {
  // getActiveItem's inferred union (finder-item literals plus records) is the
  // shape DeskActiveItem describes; every member is a Finder item.
  const item = getActiveItem() as DeskActiveItem | null;
  if (!item) {
    window.openProjectInfo();
    return;
  }

  assignFileInfoItem(item);
  fileInfoNameEl.textContent = String(item.name || item.title || "");
  fileInfoCreatedEl.textContent = infoAt(item.createdAt);
  fileInfoModifiedEl.textContent = infoAt(item.updatedAt);

  let kindLabel = "Unknown";
  let iconClass = "scrapbook-icon";
  let iconId = "scrap";
  let sizeBytes = 0;

  if (item.type === "alias") {
    kindLabel = tr("kind_alias");
    iconClass = "alias-icon";
    iconId = "alias";
    sizeBytes = 0;
  } else if (item.artifactKind === "clipping") {
    kindLabel = tr("kind_clipping");
    iconClass = "scrap-icon";
    iconId = "clipping";
    sizeBytes = byteLen(item.body);
  } else if (item.type === "text") {
    kindLabel = tr("kind_teachtext");
    iconClass = "teachtext-icon";
    iconId = String(getProjectFileFinderItem(item).iconId || "teachText");
    sizeBytes = byteLen(item.body);
  } else if (item.type === "chat") {
    kindLabel = tr("kind_chat");
    iconClass = "doc-icon";
    iconId = "chatFile";
    sizeBytes = JSON.stringify(item.messages || []).length;
  } else if (item.type === "office") {
    kindLabel = tr(`kind_office_${item.format}`);
    iconClass = "doc-icon";
    iconId = String(getProjectFileFinderItem(item).iconId || "document");
    sizeBytes = item.byteLength || 0;
  } else if (item.type === "folder") {
    kindLabel = tr("folder_kind");
    iconClass = "folder-icon";
    iconId = "folder";
    sizeBytes = item.itemCount ?? getProjectFolderDeepItemCount(String(item.id || ""));
  } else if (item.type === "finder-root") {
    kindLabel = item.kindLabel || tr("folder_kind");
    iconClass = item.iconClass || "folder-icon";
    iconId = item.iconId || iconClass;
    sizeBytes = item.itemCount || 0;
  } else if (item.type === "finder-volume") {
    kindLabel = item.kindLabel || tr("project_disk");
    iconClass = item.iconClass || "hard-disk-icon";
    iconId = item.iconId || "startupDisk";
    sizeBytes = item.itemCount || 0;
  } else if (item.type === "mountedFile") {
    kindLabel = item.kindLabel || tr("mounted_text_disk");
    iconClass = item.iconClass || "doc-icon";
    iconId = item.iconId || "document";
    sizeBytes = item.sizeValue ?? byteLen(item.body);
  } else if (item.type === "projectCdItem") {
    kindLabel = item.kindLabel || tr("project_cd");
    iconClass = item.iconClass || "doc-icon";
    iconId = item.iconId || "document";
    sizeBytes = item.sizeValue ?? byteLen(item.body);
  } else if (item.type === "trashRoot") {
    kindLabel = item.kindLabel || tr("trash_kind");
    iconClass = item.iconClass || "trash-icon";
    iconId = item.iconId || "trash";
    sizeBytes = item.itemCount || 0;
  } else if (item.type === "trashItem") {
    kindLabel = item.kindLabel || tr("trash_kind");
    iconClass = item.iconClass || "doc-icon";
    iconId = item.iconId || "document";
    sizeBytes = item.sizeValue ?? byteLen(item.body);
  } else if (projects.includes(item as ProjectRecord)) {
    kindLabel = tr("project_disk");
    iconClass = "project-disk-icon";
    iconId = "projectDisk";
    sizeBytes =
      chatFiles.filter((file) => file.projectId === item.id).length +
      scraps.filter((scrap) => scrap.projectId === item.id).length;
  } else if (item.body !== undefined) {
    kindLabel = tr("kind_scrap");
    iconClass = "scrapbook-icon";
    iconId = "scrap";
    sizeBytes = byteLen(item.body);
  } else if (item.virtual) {
    kindLabel = item.kind || tr("system_component");
    iconClass = item.icon || "doc-icon";
    iconId = item.iconId || item.icon || "document";
  }

  fileInfoKindEl.textContent = `${tr("kind")}: ${kindLabel}`;
  fileInfoSizeEl.textContent =
    item.sizeLabel ||
    (projects.includes(item as ProjectRecord) ||
    item.type === "finder-volume" ||
    item.type === "finder-root" ||
    item.type === "trashRoot" ||
    item.type === "folder"
      ? tr("items_count", sizeBytes)
      : tr("bytes_count", sizeBytes));
  const project = item.projectId ? projects.find((entry) => entry.id === item.projectId) : getActiveProject();
  fileInfoLocationEl.textContent = item.location || (project ? projectDisplayName(project) : tr("project_disk"));
  const folder = item.folderId ? chatFolders.find((entry) => entry.id === item.folderId) : null;
  const sourceMatch = (item.body || "").match(/URL:\s*(https?:\/\/\S+)/i);
  fileInfoFolderEl.textContent =
    item.type === "finder-volume" || item.type === "trashRoot"
      ? item.name || ""
      : item.type === "finder-root"
        ? getFinderItemPathLabel(item)
        : item.type === "folder"
          ? getFinderItemPathLabel(item)
          : // A trashed object's folder is the place it will go back to, which is the
            // only address it still has.
            item.type === "trashItem"
            ? item.folderLabel || item.location || ""
            : item.type === "mountedFile" || item.type === "projectCdItem"
              ? item.location || ""
              : folder
                ? getProjectFolderPathLabel(String(folder.id || ""), item.projectId || activeProjectId)
                : getProjectFolderPathLabel(null, item.projectId || activeProjectId);
  fileInfoSourceEl.textContent = sourceMatch?.[1] || tr("local_source");
  const description = String(item.description || "").trim();
  fileInfoDescriptionLabelEl.hidden = !description;
  fileInfoDescriptionEl.hidden = !description;
  fileInfoDescriptionEl.textContent = description;
  fileInfoContextEl.textContent = item.virtual
    ? tr("local_desktop")
    : item.type === "mountedFile"
      ? tr("durable_no")
      : // Trashed material carries a projectId, so without this branch Get Info
        // read "Saved on Project Hard Disk" for something already thrown away.
        item.type === "trashRoot" || item.type === "trashItem"
        ? tr("durable_trash")
        : item.projectId ||
            projects.includes(item as ProjectRecord) ||
            item.type === "finder-volume" ||
            item.type === "finder-root" ||
            item.type === "folder"
          ? tr("durable_yes")
          : tr("durable_no");
  fileInfoCommentsEl.value = item.comments || "";
  fileInfoCommentsEl.disabled = item.readOnly === true;
  // Stationery Pad: the shared eligibility policy (editable project files
  // only, office included, N4; derived artifacts and read-only records are out).
  const stationeryAvailable = typeof isStationeryCapableFile === "function" && isStationeryCapableFile(item);
  fileInfoStationeryEl.checked = item.stationery === true;
  fileInfoStationeryEl.disabled = !stationeryAvailable;
  // The object blocks live in this window; the module is loaded by definition
  // (it is what installs this window), so no lazy hop is needed here.
  renderFinderObjectInfo(item);

  fileInfoIconEl.className = `info-icon-artwork sys-icon ${iconClass}`;
  fileInfoIconEl.dataset.systemIcon = normalizeSystemIconId(iconId);
  fileInfoIconEl.innerHTML = systemIconSvg(iconId, {
    displaySize: 128,
    modernSourceSize: 128,
    platinumSourceSize: 42,
  });

  renderFileInfoKindActions(item);
  renderFileInfoFonts(item);
  // Download .md is for text-bearing objects. Folders, volumes, and aliases have
  // nothing honest to serialize — grey the control and say why once.
  if (fileInfoDownloadMarkdownButton) {
    const blockedKind =
      item.type === "folder" || item.type === "finder-root" || item.type === "finder-volume" || item.type === "alias";
    const downloadOk =
      !blockedKind &&
      (item.type === "text" ||
        item.type === "chat" ||
        item.artifactKind === "clipping" ||
        Boolean(typeof scrapDocumentText === "function" && String(scrapDocumentText(item) || "").trim()) ||
        Boolean(String(item.body || "").trim()));
    fileInfoDownloadMarkdownButton.disabled = !downloadOk;
    if (downloadOk) delete fileInfoDownloadMarkdownButton.dataset.balloonHelpDisabled;
    else fileInfoDownloadMarkdownButton.dataset.balloonHelpDisabled = "balloon_get_info_download";
  }
  window.AISystem6WindowManager.openWindow("fileInfo");
}

function renderFileInfoFonts(item: DeskActiveItem | null): void {
  (
    window.AISystem6ClioWriteFonts as
      | { fillInfo?(item: DeskActiveItem | null, isCurrent: () => boolean): unknown }
      | undefined
  )?.fillInfo?.(item, () => fileInfoItem === item);
}

interface FileInfoAction {
  kind?: string;
  action: string;
  labelKey: string;
}

const fileInfoKindActions: FileInfoAction[] = [
  { kind: "ai-skill", action: "toggle-project-skill", labelKey: "enable_disable_project_skill" },
  { kind: "project-memory", action: "toggle-project-memory", labelKey: "toggle_project_memory" },
  { kind: "retrospective", action: "attach-retrospective-next-task", labelKey: "attach_retrospective_next_task" },
  {
    kind: "retrospective",
    action: "create-skill-draft-from-retrospective",
    labelKey: "create_skill_draft_from_retrospective",
  },
  { kind: "skill-draft", action: "create-project-skill-from-draft", labelKey: "create_project_skill_from_draft" },
  { kind: "skill-auto-call-receipt", action: "disable-auto-called-skill", labelKey: "disable_auto_called_skill" },
  {
    kind: "teachtext-modification-suggestion",
    action: "view-modification-suggestion-diff",
    labelKey: "view_modification_suggestion_diff",
  },
  {
    kind: "teachtext-modification-suggestion",
    action: "accept-modification-suggestion",
    labelKey: "accept_modification_suggestion",
  },
  {
    kind: "teachtext-modification-suggestion",
    action: "reject-modification-suggestion",
    labelKey: "reject_modification_suggestion",
  },
  { kind: "task-config-draft", action: "create-task-config-from-draft", labelKey: "create_task_config_from_draft" },
  { kind: "skill-auto-call-settings", action: "configure-skill-auto-call", labelKey: "configure_skill_auto_call" },
];

// Whole-volume verbs, keyed by the Finder volume the Get Info was opened from.
// Writing a File Floppy through to the Project Hard Disk acts on the mounted
// volume, not on a selected file, so it belongs to the volume's own window —
// where it used to be reachable only as one button among three.
const finderVolumeKindActions = new Map<string, FileInfoAction[]>([
  ["textDisk", [{ action: "add-text-disk-project", labelKey: "add_to_project_disk" }]],
]);

// A burned Project CD item had four verbs and no surface of its own: Receipt
// and Copy Markdown were buttons in the volume window, and Download and Print
// to PDF were bare button ids no command could reach.
const projectCdItemKindActions: FileInfoAction[] = [
  { action: "open-finishing-receipt", labelKey: "finishing_receipt_ellipsis" },
  { action: "copy-project-cd-markdown", labelKey: "copy_markdown" },
  { action: "download-project-cd-item", labelKey: "download" },
  { action: "print-project-cd-item", labelKey: "print_to_pdf" },
];

function finderVolumeWindowNameForItem(item?: DeskActiveItem | null): string {
  return String(item?.id || "").startsWith("finder-volume:")
    ? String(item?.id || "").slice("finder-volume:".length)
    : "";
}

function fileInfoActionsForItem(item?: DeskActiveItem | null): FileInfoAction[] {
  if (item?.type === "mountedFile") {
    return [
      { action: "install-mounted-skill", labelKey: "install_skill" },
      { action: "preview-mounted-skill", labelKey: "preview_skill" },
    ].filter(
      () => typeof parseMountedSkillPackage === "function" && Boolean(parseMountedSkillPackage(item.name).valid),
    );
  }
  if (item?.type === "finder-volume") {
    return finderVolumeKindActions.get(finderVolumeWindowNameForItem(item)) || [];
  }
  if (item?.type === "projectCdItem") return projectCdItemKindActions;
  return fileInfoKindActions.filter((entry) => entry.kind === item?.artifactKind);
}

function renderFileInfoKindActions(item?: DeskActiveItem | null): void {
  const row = document.querySelector("#info-kind-actions");
  if (!row) return;
  row.replaceChildren();

  const entries = fileInfoActionsForItem(item);
  // A kind verb exists only while its object does, but existing is not the
  // same as being able to act. When the shared availability map answers for
  // the verb, the button reports that answer the way a menu row does: grey
  // and genuinely refusing the click, never grey-looking but still live.
  const availability = typeof getActionAvailability === "function" ? getActionAvailability() : {};

  entries.forEach((entry) => {
    const button = document.createElement("button");
    button.className = "btn";
    button.type = "button";
    button.dataset.action = entry.action;
    button.dataset.i18n = entry.labelKey;
    button.textContent = tr(entry.labelKey);
    if (availability[entry.action] !== undefined) {
      button.disabled = !availability[entry.action];
      button.classList.toggle("is-disabled", !availability[entry.action]);
    }
    row.append(button);
  });
  (row as HTMLElement).hidden = entries.length === 0;
}

function renderClippingFileInfo(item?: DeskActiveItem | null): void {
  const isClipping = item?.artifactKind === "clipping";
  if (!isClipping || !item) return;
  infoFinderObjectsBlockEl.hidden = false;
  const clipMeta = item.clipping || {};
  const sourceLabel = escapeHtml(clipMeta.sourceTitle || "--");
  const sourceUrl = escapeHtml(clipMeta.sourceUrl || "");
  const captured = clipMeta.capturedAt
    ? ` · ${tr("clipping_captured_label")} ${new Date(clipMeta.capturedAt).toLocaleString()}`
    : "";
  // The source text was escaped into the classic markup's text once already;
  // it stays that string, so the line reads exactly as it did.
  drawFresh(
    infoFinderObjectsBlockEl,
    "fileInfo:clipping",
    h(ClippingInfoView, {
      line: `${tr("clipping_source_label")}: ${sourceLabel}${sourceUrl ? ` (${sourceUrl})` : ""}${captured}`,
      allowQuoteText: tr("clipping_allow_quote"),
      allowQuote: clipMeta.allowQuote !== false,
      onAllowQuote: (allowed) => {
        const item = fileInfoItem as DeskActiveItem | null;
        if (!item || item.artifactKind !== "clipping") return;
        item.clipping = item.clipping || {};
        item.clipping.allowQuote = allowed;
        item.updatedAt = new Date().toISOString();
        window.AISystem6DeskState.saveDeskState();
      },
    }),
  );
  // The classic markup's `checked` attribute is the block's state, as the
  // picker's selected option is; Preact's checked property alone leaves the
  // attribute absent.
  const allowQuoteBox = infoFinderObjectsBlockEl.querySelector<HTMLInputElement>("#info-clipping-allow-quote");
  if (allowQuoteBox) {
    if (clipMeta.allowQuote !== false) allowQuoteBox.setAttribute("checked", "");
    else allowQuoteBox.removeAttribute("checked");
  }
}

function renderAliasFileInfo(item?: DeskActiveItem | null): void {
  const isAlias = item?.type === "alias";
  if (!isAlias || !item) return;
  infoFinderObjectsBlockEl.hidden = false;
  const target = window.resolveAliasTarget(item);
  const targetKind = item.aliasTarget?.kind || "file";
  let targetText = "--";
  if (target) {
    if (targetKind === "scrap") {
      const summary = String(target.body || target.title || "")
        .replace(/\s+/g, " ")
        .trim()
        .slice(0, 24);
      targetText = tr("alias_target_scrap", escapeHtml(summary));
    } else if (targetKind === "reference") {
      targetText = tr("alias_target_reference", escapeHtml(target.name || ""));
    } else {
      const kind =
        typeof getProjectFileFinderItem === "function"
          ? String(getProjectFileFinderItem(target).kindLabel || "")
          : getFinderItemKindLabel(target);
      targetText = `${escapeHtml(kind)} · ${escapeHtml(target.name)}`;
    }
  }
  // Scrap and reference aliases cannot materialize their target into the
  // alias record: that would produce a mis-typed chatFile. Replace Original
  // stays gated — only file aliases can be replaced with the original.
  const replaceGated = !!target && targetKind !== "file";
  // targetText carries the escaped kind and name, as the classic markup did.
  drawFresh(
    infoFinderObjectsBlockEl,
    "fileInfo:alias",
    h(AliasInfoView, {
      line: `${tr("alias_target_label")}: ${targetText}`,
      status: target ? tr("alias_status_ok") : tr("alias_status_broken"),
      gatedNote: replaceGated ? tr("alias_replace_file_only") : "",
      showLabel: tr("alias_show_original"),
      replaceLabel: tr("alias_replace_original"),
      hasTarget: !!target,
      replaceGated,
      onShow: () => {
        if (!fileInfoItem || fileInfoItem.type !== "alias") return;
        window.AISystem6FinderObjects.openAliasFile(fileInfoItem);
      },
      onReplace: () => {
        if (!fileInfoItem || fileInfoItem.type !== "alias") return;
        window.replaceAliasWithOriginal(fileInfoItem);
      },
    }),
  );
}

// Finder Labels: user-set status colors on project files (Cite, To Verify,
// Counter, Judgment, Final, Blocked). They live in their own field so they
// never collide with the writing route's draft/ai/final workflow labels.
// Users set them in Get Info; AI may suggest but never write them silently.
const finderLabelVocabulary = Object.freeze([
  { id: "cite", zh: "引用", en: "Cite" },
  { id: "verify", zh: "待核实", en: "To Verify" },
  { id: "counter", zh: "反方材料", en: "Counter" },
  { id: "judgment", zh: "个人判断", en: "Judgment" },
  { id: "final", zh: "最终稿", en: "Final" },
  { id: "blocked", zh: "禁止使用", en: "Blocked" },
]);

function finderLabelDisplay(labelId: string): string {
  const entry = finderLabelVocabulary.find((item) => item.id === labelId);
  return entry ? (currentLanguage === "zh" ? entry.zh : entry.en) : "";
}

export function renderFinderLabelInfo(item?: DeskActiveItem | null): void {
  const labelable =
    item && (item.type === "text" || item.type === "chat" || item.type === "alias" || item.type === "folder");
  if (!labelable) return;
  infoFinderObjectsBlockEl.querySelector("[data-finder-label-picker]")?.remove();
  infoFinderObjectsBlockEl.querySelector(".finder-label-suggestion")?.remove();
  infoFinderObjectsBlockEl.hidden = false;
  const noneLabel = currentLanguage === "zh" ? "无标签" : "No Label";
  const options: FinderLabelOption[] = [""]
    .concat(finderLabelVocabulary.map((entry) => entry.id))
    .map((id) => ({ value: id, label: id ? finderLabelDisplay(id) : noneLabel }));
  const picker = document.createElement("div");
  picker.className = "info-comments";
  picker.dataset.finderLabelPicker = "";
  infoFinderObjectsBlockEl.append(picker);
  drawInto(
    picker,
    "fileInfo:label-picker",
    h(FinderLabelPickerView, {
      labelText: currentLanguage === "zh" ? "标签:" : "Label:",
      options,
      onSelect: (labelId) => {
        if (!fileInfoItem) return;
        window.AISystem6FinderObjects.applyFinderLabel(fileInfoItem, labelId);
      },
    }),
  );
  // The value and the option's own selected attribute are the window's, as the
  // classic markup wrote them; the picker only draws the options.
  const labelSelect = picker.querySelector<HTMLSelectElement>("#info-finder-label-select");
  if (labelSelect) {
    // The classic markup only marked the current label when the record had one
    // (`item.finderLabel === id`); no label leaves every option unmarked.
    const selectedId = item.finderLabel == null ? null : String(item.finderLabel);
    labelSelect.value = selectedId ?? "";
    for (const option of Array.from(labelSelect.children)) {
      if (option.tagName !== "OPTION") continue;
      if (selectedId !== null && (option as HTMLOptionElement).value === selectedId)
        option.setAttribute("selected", "");
      else option.removeAttribute("selected");
    }
  }

  // AI suggestions render in Get Info only — never on file rows, icons, or
  // lists. Adopting one is the same write path as the picker; ignoring it
  // lets the next Claim Check overwrite the suggestion. A folder label does not inherit
  // down to the files inside it, so "why is this blocked" stays traceable to
  // the exact object the user judged.
  const suggestion = item.finderLabelSuggestion;
  if (suggestion?.id) {
    const row = document.createElement("div");
    row.className = "finder-label-suggestion";
    const suggestionLabel = finderLabelDisplay(suggestion.id) || suggestion.id;
    picker.after(row);
    drawInto(
      row,
      "fileInfo:label-suggestion",
      h(FinderLabelSuggestionView, {
        text: tr("finder_label_suggestion", suggestionLabel, suggestion.reason || ""),
        acceptLabel: tr("finder_label_accept"),
        onAccept: () => {
          const pending = (fileInfoItem as DeskActiveItem | null)?.finderLabelSuggestion;
          if (!fileInfoItem || !pending?.id) return;
          window.AISystem6FinderObjects.applyFinderLabel(fileInfoItem, pending.id);
        },
      }),
    );
  }
}

function renderFinderObjectInfo(item?: DeskActiveItem | null): void {
  // Each opening starts from an empty, hidden block: an item that draws no
  // clipping or alias view must not keep the previous item's, and only a view
  // that draws shows the block.
  releaseSlot(infoFinderObjectsBlockEl);
  infoFinderObjectsBlockEl.replaceChildren();
  infoFinderObjectsBlockEl.hidden = true;
  renderClippingFileInfo(item);
  renderAliasFileInfo(item);
  renderFinderLabelInfo(item);
  renderRunReceiptInfo(item);
}

function ensureInfoRunReceiptBlock(): HTMLElement | null {
  if (typeof infoFinderObjectsBlockEl === "undefined" || !infoFinderObjectsBlockEl) return null;
  let block = document.getElementById("info-run-receipt-block");
  if (!block) {
    block = document.createElement("div");
    block.id = "info-run-receipt-block";
    block.className = "info-comments";
    infoFinderObjectsBlockEl.after(block);
  }
  return block;
}

interface RunReceiptEntry {
  status?: string;
  sourceAppId?: string;
  sourceChatId?: string;
  sourceMessageId?: string;
  replayContract?: unknown;
}

interface RunReceiptSourceItem {
  createdAt?: string;
  runReceipt?: RunReceiptEntry;
  runRecord?: RunReceiptEntry;
}

function runReceiptInfoAppLabel(sourceAppId: unknown, record: RunReceiptEntry): string {
  if (String(sourceAppId || "").startsWith("guest:"))
    return tr("guest_receipt_label", String(sourceAppId).slice("guest:".length));
  if (sourceAppId) return String(sourceAppId);
  if (record?.sourceChatId || record?.sourceMessageId) return "ClioTalk";
  return "—";
}

function renderRunReceiptInfo(item?: DeskActiveItem | null): void {
  const block = ensureInfoRunReceiptBlock();
  if (!block || !item) return;
  block.replaceChildren();
  const receipts =
    typeof window.AISystem6RunReceipts?.queryReceiptsByOutput === "function"
      ? (window.AISystem6RunReceipts.queryReceiptsByOutput(String(item.id || "")) as RunReceiptSourceItem[])
      : [];
  const isReceiptFile = item.artifactKind === "clio-run-record";
  if (!isReceiptFile && !receipts.length) {
    block.hidden = true;
    return;
  }
  block.hidden = false;
  const title = document.createElement("b");
  title.textContent = tr("run_receipt_produced_by");
  title.dataset.i18n = "run_receipt_produced_by";
  block.append(title);
  const list = document.createElement("ul");
  list.className = "run-receipt-info-list";
  const source: RunReceiptSourceItem[] = isReceiptFile ? [item] : receipts;
  source.slice(0, 3).forEach((receipt) => {
    const record = receipt.runReceipt || receipt.runRecord || {};
    const status = String(record.status || "completed");
    const li = document.createElement("li");
    const stamp = receipt.createdAt ? new Date(receipt.createdAt).toLocaleString() : "";
    li.textContent = `${tr(`run_status_${status}`)} · ${runReceiptInfoAppLabel(record.sourceAppId, record)} · ${stamp}`;
    list.append(li);
  });
  block.append(list);
  if (
    isReceiptFile &&
    item.runReceipt?.replayContract &&
    typeof window.AISystem6RunReceipts?.repeatReceipt === "function"
  ) {
    const row = document.createElement("div");
    row.className = "button-row";
    const repeat = document.createElement("button");
    repeat.type = "button";
    repeat.className = "btn mini-btn";
    repeat.textContent = tr("run_receipt_repeat");
    repeat.addEventListener("click", async () => {
      const result = await window.AISystem6RunReceipts?.repeatReceipt?.(String(item.id || ""));
      if (!result?.ok && typeof setStatus === "function") {
        setStatus(tr("run_receipt_repeat_failed"));
      }
    });
    row.append(repeat);
    block.append(row);
  }
}

const fileInfoWindow = {
  openFileInfo,
  renderFinderLabelInfo,
} as const;

export function installFileInfoWindow(): void {
  Object.assign(window, fileInfoWindow);
}
