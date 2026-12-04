// @ts-check
// Droplets.
//
// Droplets are real Application-folder icons that accept file drops and run a
// declared command on the dropped files (source -> DocMap, Markdown ->
// slides, draft -> Project CD, article -> review, document -> .md export).
//
// Every command declares its id, input and output types, project requirement,
// permissions, and undoability, and runs through one runScriptableCommand()
// entry point, so a drop is validated the same way whatever it lands on.
//
// A user-facing Script Editor was considered and dropped (2026-08-06): the
// declarations below describe the Droplets themselves and are not groundwork
// for a scripting UI. Do not re-add command-listing or contract-describing
// helpers here without a caller.
//
// Extending the droplet set was also considered and dropped (2026-08-06). The
// five above are the set; OCR, Transcribe, PDF Printer, and a Bilibili
// publisher are not planned. Adding one means new input types (images, audio,
// video are not project objects), a raw-OS-file drop path, and — for the two
// server-backed ones — a capability that is off in the public deployment.

import { activeProjectId, chatFiles, currentLanguage, docMapMinDocumentChars } from "../../app.ts";
import { exposeDeskGlobals } from "./desk-globals.ts";
import { ensureDocMapModule, ensureFinderObjectsModule, tr } from "./config.ts";
import { addProjectCdItem, downloadMarkdown } from "../features/export-import.ts";
import { getActiveProject, isInActiveProject } from "../features/project-disk.ts";
import { setStatus } from "./persistence-status.ts";
import { openTextFile } from "../features/documents-chat.ts";

window.AISystem6ScriptingLoaded = true;

export type DropletFile={ id: string; name: string; type: string; body: string; };
export type DropletRoute={ appId: string; intent: string; };
export type DropletDefinition={
id: string;
nameZh: string;
nameEn: string;
iconId: string;
iconClass: string;
inputType: string;
outputType: string;
requiresProject: boolean;
permissions: Readonly<{ model: boolean; network: boolean; }>;
undoable: boolean;
accepts: readonly string[];
handler: (files: DropletFile[],context?: { fileIds?: Array<string|undefined>; }) => unknown;
};

export const dropletDefinitions: readonly DropletDefinition[] = Object.freeze([
  {
    id: "droplet-docmap",
    nameZh: "DocMap 制作器",
    nameEn: "DocMap Maker",
    iconId: "docMap",
    iconClass: "folder-icon",
    inputType: "text-file",
    outputType: "docmap",
    requiresProject: true,
    permissions: Object.freeze({ model: true, network: false }),
    undoable: false,
    accepts: Object.freeze(["text"]),
    handler: runDocMapDroplet,
  },
  {
    id: "droplet-slides",
    nameZh: "演示制作器",
    nameEn: "Slides Maker",
    iconId: "clioStage",
    iconClass: "tools-icon",
    inputType: "text-file",
    outputType: "slides",
    requiresProject: true,
    permissions: Object.freeze({ model: true, network: false }),
    undoable: false,
    accepts: Object.freeze(["text"]),
    handler: runSlidesDroplet,
  },
  {
    id: "droplet-projectcd",
    nameZh: "加入项目光盘",
    nameEn: "Add to Project CD",
    iconId: "projectDisc",
    iconClass: "hard-disk-icon",
    inputType: "text-file",
    outputType: "projectCd",
    requiresProject: true,
    permissions: Object.freeze({ model: false, network: false }),
    undoable: false,
    accepts: Object.freeze(["text"]),
    handler: runProjectCdDroplet,
  },
  {
    id: "droplet-review",
    nameZh: "审校",
    nameEn: "Review",
    iconId: "reviewDesk",
    iconClass: "tools-icon",
    inputType: "text-file",
    outputType: "review",
    requiresProject: true,
    permissions: Object.freeze({ model: true, network: false }),
    undoable: false,
    accepts: Object.freeze(["text"]),
    handler: runReviewDroplet,
  },
  {
    id: "droplet-markdown",
    nameZh: "导出 Markdown",
    nameEn: "Export Markdown",
    iconId: "document",
    iconClass: "doc-icon",
    inputType: "text-file",
    outputType: "markdown",
    requiresProject: false,
    permissions: Object.freeze({ model: false, network: false }),
    undoable: false,
    accepts: Object.freeze(["text"]),
    handler: runMarkdownDroplet,
  },
]);

export const scriptableCommandById = new Map(dropletDefinitions.map((command) => [command.id, command]));

// Droplet commands map onto Application Registry intents so a drop and a
// Finder menu entry for the same object type resolve through the same object
// routing contract. The registry owns "which app handles this object"; the
// droplet set itself stays exactly the five declared above.
export const dropletApplicationRoutes = Object.freeze({
  "droplet-docmap": { appId: "docMap", intent: "map" },
  "droplet-slides": { appId: "clioStage", intent: "present" },
  "droplet-projectcd": { appId: "projectCd", intent: "attach" },
  "droplet-review": { appId: "reviewDesk", intent: "review" },
  "droplet-markdown": { appId: "teachText", intent: "export" },
});

export function dropletApplicationRoute(commandId: unknown): DropletRoute|null {
  return (dropletApplicationRoutes as Record<string, DropletRoute>)[String(commandId || "")] || null;
}

export function dropletName(command: DropletDefinition): string {
  return currentLanguage === "zh" ? command.nameZh : command.nameEn;
}

export function getScriptableCommand(id: unknown): DropletDefinition|null {
  return scriptableCommandById.get(String(id || "")) || null;
}

export function getDropletItems() {
  return dropletDefinitions.map((command) => ({
    name: dropletName(command),
    iconId: command.iconId,
    icon: command.iconClass,
    action: `open-droplet:${command.id}`,
    dropletAction: command.id,
    type: "droplet",
    kind: "Droplet",
  }));
}

// Droplet input resolution. Aliases are consumed as their original document
// (Project Hard Disk content semantics), while a broken alias or an alias to
// Scrapbook / Project Reference blocks the run: those objects are valid
// Finder objects but cannot masquerade as project documents. Dragging an
// original together with its alias collapses to one target by id, so a
// droplet never runs twice for the same document.
export async function resolveDropletFiles(fileIds: Array<string|undefined> = []): Promise<{ blocked: boolean; reason: string; file?: (typeof chatFiles)[number]; files: DropletFile[]; }> {
  if (typeof ensureFinderObjectsModule === "function") await ensureFinderObjectsModule();
  const resolver = window.AISystem6FinderObjects?.resolveProjectFileForUse;
  const files: DropletFile[] = [];
  const seenTargetIds = new Set();
  for (const fileId of fileIds) {
    const selected = chatFiles.find((file) => file.id === fileId && isInActiveProject(file));
    if (!selected) continue;
    const resolved = typeof resolver === "function" ? resolver(selected) : null;
    // finder-objects' resolveProjectFileForUse always answers an object (or null when absent).
    const resolution: { reason?: string; target?: DropletFile | null; } | null = resolved && typeof resolved === "object" ? resolved : null;
    if (!resolution || resolution.reason === "broken-alias") {
      return { blocked: true, reason: "broken-alias", file: selected, files: [] };
    }
    if (resolution.reason === "non-file-alias") {
      return { blocked: true, reason: "non-file-alias", file: selected, files: [] };
    }
    const target = (resolution.target || selected as DropletFile);
    if (target && !seenTargetIds.has(target.id)) {
      seenTargetIds.add(target.id);
      files.push(target);
    }
  }
  return { blocked: false, reason: "", files };
}

export async function runScriptableCommand(id: string, context: { fileIds?: Array<string|undefined>; } = {}): Promise<unknown> {
  const command = getScriptableCommand(id);
  if (!command) {
    setStatus(tr("unknown_command"));
    return false;
  }
  if (command.requiresProject && !getActiveProject()) {
    window.AISystem6WindowManager.openWindow("projects");
    setStatus(tr("no_project_mounted"));
    return false;
  }
  const resolved = await resolveDropletFiles(context.fileIds || []);
  if (resolved.blocked) {
    if (resolved.reason === "broken-alias") {
      setStatus(tr("alias_broken", resolved.file?.name || ""));
    } else {
      setStatus(tr("this_droplet_accepts_documents_only"));
    }
    return false;
  }
  const files = resolved.files;
  if (!files.length) {
    setStatus(tr("drag_a_project_hard_disk_document"));
    return false;
  }
  if (files.some((file: DropletFile) => !command.accepts.includes(file.type))) {
    setStatus(tr("this_droplet_accepts_documents_only"));
    return false;
  }
  const route = (dropletApplicationRoute(command.id) as DropletRoute);
  const dispatch = route && window.AISystem6ApplicationRegistry?.dispatchApplicationIntent;
  if (typeof dispatch === "function") {
    return dispatch(route.appId, {
      intent: route.intent,
      items: files,
      sourceAppId: "droplet",
      projectId: activeProjectId,
      options: { dropletId: command.id },
    }).then((result) => result?.ok === true);
  }
  return command.handler(files, context);
}

export async function runDocMapDroplet(files: DropletFile[]): Promise<void> {
  const file = files[0];
  if (!file?.body?.trim()) return;
  await ensureDocMapModule();
  await window.makeDocMapFromCurrentSource(({
    text: file.body.trim(),
    label: file.name,
    scope: "documents",
    meta: { fileId: file.id, fileType: file.type },
    threshold: docMapMinDocumentChars,
  } as Record<string, unknown>));
}

export async function runSlidesDroplet(files: DropletFile[]): Promise<void> {
  const file = files[0];
  if (!file?.body?.trim()) return;
  if (typeof window.AISystem6LazyLoader.ensureSlidesExportModule === "function") await window.AISystem6LazyLoader.ensureSlidesExportModule();
  await window.AISystem6SlidesExport?.generateMarpMarkdownAndOpenClioStage?.(({
    markdown: file.body,
    title: file.name,
    folder: typeof window.AISystem6ProjectDisk.preferredFolderName === "function" ? window.AISystem6ProjectDisk.preferredFolderName() : "",
  } as Record<string, unknown>));
}

export async function runProjectCdDroplet(files: DropletFile[]): Promise<boolean|undefined> {
  const file = files[0];
  if (!file?.body?.trim()) return;
  // The burn assembles the record once (source document included) and awaits
  // the pre-burn revision; a failure returns false and never opens the CD.
  const item = await addProjectCdItem(file.body, file.name, {
    sourceDocumentId: file.id,
    sourceKind: "markdown",
  });
  if (!item) return false;
  window.AISystem6WindowManager.openWindow("projectCd");
  return true;
}

export async function runReviewDroplet(files: DropletFile[]): Promise<void> {
  const file = files[0];
  if (!file?.body?.trim()) return;
  openTextFile(file.id);
  window.AISystem6WindowManager.openWindow("teachText");
  if (typeof window.AISystem6OutlineClaim?.runClaimCheck === "function") await window.AISystem6OutlineClaim?.runClaimCheck?.();
}

export function runMarkdownDroplet(files: DropletFile[]): void {
  const file = files[0];
  if (!file?.body) return;
  downloadMarkdown(file.body, file.name);
}

export async function runDropletDrop(action: string, dragData: { type?: string; id?: string; items?: Array<{ type?: string; id?: string; }>; } = {}): Promise<unknown> {
  if (!action) return;
  if (dragData.type === "clipping-selection") {
    if (typeof ensureFinderObjectsModule === "function") await ensureFinderObjectsModule();
    if (typeof window.AISystem6FinderObjects?.createClippingFile !== "function") return;
    const clipping = window.AISystem6FinderObjects?.createClippingFile({ ...dragData, folderId: null });
    if (!clipping || typeof clipping !== "object") return;
    await runScriptableCommand(action, { fileIds: ["id" in clipping && typeof clipping.id === "string" ? clipping.id : undefined] });
    return;
  }
  const fileIds = Array.isArray(dragData.items)
    ? dragData.items.filter((item: { type?: string; id?: string; }) => item.type === "file").map((item: { type?: string; id?: string; }) => item.id)
    : (dragData.type === "file" && dragData.id ? [dragData.id] : []);
  await runScriptableCommand(action, { fileIds });
}

window.AISystem6Scripting = Object.freeze({
  getDropletItems,
  runDropletDrop,
  runScriptableCommand,
  getScriptableCommand,
});


// Read by code outside the module graph (islands bundles, vendor and head
// scripts, Swift shells, lazy presence checks).
exposeDeskGlobals({
  get dropletName() { return dropletName; },
  get getScriptableCommand() { return getScriptableCommand; },
  get runDropletDrop() { return runDropletDrop; },
});
