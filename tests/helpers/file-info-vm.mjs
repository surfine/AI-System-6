// One booted desk for the File Info window's contracts: the desk really boots,
// File Info arrives through its own lazy loader (features/finder-objects.js),
// and the window is opened the way the desk opens it — by making a Finder
// window active with a selection and running openFileInfo(). The records are
// seeded per test, not stubbed; every value the window reads is a real one on
// the desk's own arrays.
import { createAppBootVm } from "./app-boot-vm.mjs";

export const FILE_INFO_NOW = "2026-11-20T00:00:00.000Z";

const SEED = `
  const now = "${FILE_INFO_NOW}";
  projects.length = 0;
  projects.push({ id: "fi-project", name: "File Info", createdAt: now, updatedAt: now, scraps: [], drafts: [] });
  activeProjectId = "fi-project";
  selectedProjectId = "fi-project";
  isProjectMounted = true;
  chatFolders.length = 0;
  chatFolders.push({ id: "fi-folder-labelled", projectId: "fi-project", name: "Labelled folder", finderLabel: "blocked", createdAt: now, updatedAt: now });
  chatFiles.length = 0;
  scraps.length = 0;
  scraps.push({ id: "fi-scrap", projectId: "fi-project", title: "Kept line", body: "a kept line", kind: "quote", createdAt: now, updatedAt: now });
  trashItems.length = 0;
  projectCdItems.length = 0;
  chatFiles.push(
    {
      id: "fi-text", projectId: "fi-project", type: "text", name: "Notes Draft",
      body: "Some body text.", folderId: null, createdAt: now, updatedAt: now,
      finderLabel: "cite",
      finderLabelSuggestion: { id: "verify", reason: "The source is contested" },
      description: "A draft of the notes.",
    },
    {
      id: "fi-clip", projectId: "fi-project", artifactKind: "clipping", name: "Clip",
      body: "Clip body", folderId: null, createdAt: now, updatedAt: now,
      clipping: { sourceTitle: "Source Page", sourceUrl: "https://example.com/x", capturedAt: now, allowQuote: true },
    },
    {
      id: "fi-alias", projectId: "fi-project", type: "alias", name: "Notes alias",
      aliasTarget: { kind: "file", id: "fi-text" }, folderId: null, createdAt: now, updatedAt: now,
    },
    {
      id: "fi-scrap-alias", projectId: "fi-project", type: "alias", name: "Scrap alias",
      aliasTarget: { kind: "scrap", id: "fi-scrap" }, folderId: null, createdAt: now, updatedAt: now,
    },
    {
      id: "fi-memory", projectId: "fi-project", type: "text", artifactKind: "project-memory",
      name: "Project Memory", body: "memory", folderId: null, createdAt: now, updatedAt: now,
    },
    {
      id: "fi-stationery", projectId: "fi-project", type: "text", name: "Stationery",
      body: "template", folderId: null, createdAt: now, updatedAt: now, stationery: true,
    },
    {
      id: "fi-office", projectId: "fi-project", type: "office", format: "docx", name: "Letter.docx",
      body: "office", byteLength: 2048, folderId: null, createdAt: now, updatedAt: now, stationery: true,
    },
    {
      id: "fi-folder", projectId: "fi-project", type: "folder", name: "Drafts", itemCount: 2,
      folderId: null, createdAt: now, updatedAt: now,
    },
    {
      id: "fi-child", projectId: "fi-project", type: "text", name: "Child note",
      body: "child", folderId: "fi-folder-labelled", createdAt: now, updatedAt: now,
    },
    {
      id: "fi-chat", projectId: "fi-project", type: "chat", name: "Conversation",
      messages: [], folderId: null, createdAt: now, updatedAt: now, stationery: true,
    },
    {
      id: "fi-readonly", projectId: "fi-project", type: "text", name: "Read-only draft",
      body: "locked", folderId: null, createdAt: now, updatedAt: now, readOnly: true,
    },
    {
      id: "fi-receipt", projectId: "fi-project", type: "text", artifactKind: "clio-run-record",
      name: "Run record", body: "run", folderId: null, createdAt: now, updatedAt: now,
      runReceipt: { replayContract: { kind: "run" }, status: "completed" },
    },
  );
`;

/** Boot the desk, load File Info, and seed the project objects. */
export async function createFileInfoVm(extraSeed = "") {
  const vmw = createAppBootVm();
  await vmw.settleBoot();
  await vmw.run("ensureFinderObjectsModule()");
  await vmw.waitFor(() => vmw.run("typeof openFileInfo === 'function'"));
  vmw.run(SEED);
  if (extraSeed) vmw.run(extraSeed);
  return vmw;
}

/** Open Get Info for a project file through the Documents window. */
export async function showFile(vmw, fileId) {
  // A file inside a folder is only in the Documents view when that folder is
  // open (the All view lists root files only).
  const folderId = vmw.run(`(chatFiles.find((file) => file.id === ${JSON.stringify(fileId)})?.folderId || "all")`);
  vmw.run(`selectedChatFileId = ${JSON.stringify(fileId)}; selectedFolderId = ${JSON.stringify(folderId)};`);
  await vmw.run('window.AISystem6WindowManager.openWindow("documents")');
  vmw.run("renderDocuments()");
  vmw.run('window.AISystem6WindowManager.focusWindow(window.AISystem6WindowManager.getWindow("documents"))');
  await vmw.run("openFileInfo()");
}

/** Open Get Info from the Trash window (the root when no item is selected). */
export async function showTrash(vmw) {
  await vmw.run('window.AISystem6WindowManager.openWindow("trash")');
  vmw.run("renderTrash()");
  vmw.run('window.AISystem6WindowManager.focusWindow(window.AISystem6WindowManager.getWindow("trash"))');
  await vmw.run("openFileInfo()");
}

/** Open Get Info on the mounted File Floppy's own root or a file in it. */
export async function showTextDisk(vmw, fileName = null) {
  // A test that mounted its own floppy keeps it; otherwise the helper seeds one.
  const mounted = fileName && vmw.run(`(mountedTextDisk.files || []).includes(${JSON.stringify(fileName)})`);
  if (!mounted) {
    vmw.run(`
      mountedTextDisk.files = ["notes.md"];
      mountedTextDisk.fileBodies = { "notes.md": "mounted body" };
    `);
  }
  vmw.run(`selectedMountedFile = ${JSON.stringify(fileName)};`);
  await vmw.run('window.AISystem6WindowManager.openWindow("textDisk")');
  vmw.run('window.AISystem6WindowManager.focusWindow(window.AISystem6WindowManager.getWindow("textDisk"))');
  await vmw.run("openFileInfo()");
}

/** Open Get Info on a burned Project CD item. */
export async function showProjectCd(vmw) {
  vmw.run(`
    projectCdItems.push({ id: "fi-cd", projectId: "fi-project", title: "Burned note", body: "cd body", format: "text/markdown" });
    selectedProjectCdItemId = "fi-cd";
  `);
  await vmw.run('window.AISystem6WindowManager.openWindow("projectCd")');
  vmw.run('window.AISystem6WindowManager.focusWindow(window.AISystem6WindowManager.getWindow("projectCd"))');
  await vmw.run("openFileInfo()");
}

/** The text of an element inside the open Get Info window. */
export function infoText(vmw, selector) {
  return vmw.run(`(document.querySelector(${JSON.stringify(selector)})?.textContent || "")`);
}
