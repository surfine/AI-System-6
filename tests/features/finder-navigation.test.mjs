// Finder navigation is one shared production model across desktop and phone.
// The path bar must drive the same folder ids and file operations as the File
// menu; it is not a decorative breadcrumb or a second mobile-only filesystem.

import { createFeatureTest, read } from "../helpers/feature-test-harness.mjs";
import { windowSource } from "../helpers/desk-source.mjs";

const test = createFeatureTest("finder-navigation");
const index = read("index.html");
const windowManager = read("app/core/window-manager.js");
const projectDisk = read("app/features/project-disk.js");
const exportImport = read("app/features/export-import.js");
const workingSession = read("app/core/working-session.js");
const domHandles = read("app/core/dom-handles.js");
const documents = read("app/features/documents-chat.js");
const desktopRuntime = read("app/core/desktop-runtime.js");
const app = read("app.js");
const workspaceProfile = read("app/core/workspace-profile.js");
const writingStudioOwnerBlock = workspaceProfile.match(/writingStudioOwnedWindowNames = new Set\(\[[\s\S]*?\]\);/)?.[0] || "";
const startupDiskBlock = app.match(/function getStartupDiskItems\(\) \{[\s\S]*?\n\}/)?.[0] || "";
const actions = read("app/core/actions.js");
const menus = read("app/data/menus.js");
const base = read("styles/40-icons.css");
const appsCss = read("styles/50-apps.css");
const responsive = read("styles/60-responsive.css");
const liquid = read("styles/70-liquid-glass.css");
const en = read("app/data/translations-en.js");
const zh = read("app/data/translations-zh.js");
const desktopIconColumn = index.match(/<section class="icon-column"[\s\S]*?<\/section>/)?.[0] || "";
const applicationsWindow = index.match(/<section class="window finder-window applications-window[\s\S]*?<\/section>/)?.[0] || "";
const writingFlowPanel = index.match(/<section class="writing-spine-panel"[\s\S]*?<\/section>\s*<\/section>/)?.[0] || "";

test.assertMatches(windowManager, /const finderParentWindowNames\b[^=\n]*= new Map\(\[/, "static Finder locations declare their real parents");
test.assertMatches(windowManager, /function finderFolderTrail\(folderId\b/, "folder breadcrumbs retain real folder ids");
test.assertMatches(windowManager, /function navigateFinderFolderLocation\(windowName\b[^,)]*, folderId\b/, "path clicks drive the production folder selection");
test.assertMatches(windowManager, /assignSelectedFolderId\(\s*folderId \|\| "all"\)/, "the path bar shares Finder's canonical current-directory state");
test.assertIncludes(windowManager, "folder.parentId || \"\"", "Back moves to the real parent folder before leaving the window");
test.assertMatches(windowManager, /async function navigateFinderUp\(windowName\b/, "every Finder page has one parent-navigation path");
test.assertMatches(app, /const systemFolderPathDefinitions\b[^=\n]*= new Map\b[^(\n]*\(\[/, "System Folder subfolders are a declared tree, not a hidden mode flag");
test.assertIncludes(app, 'parentPath: "ai-prompts"', "each System Folder subfolder names its real parent");
test.assertMatches(app, /function systemFolderPathTrail\(path\b[^)]*= systemFinderPath\)/, "the System Folder path bar walks the same tree the user walked in");
{
  const { createAppBoot } = await import("../helpers/app-boot.mjs");
  const vmw = await createAppBoot();
  await vmw.settleBoot();
  vmw.run('window.AISystem6WindowManager.openWindow("finder"); navigateSystemFolderPath("");');
  for (let turn = 0; turn < 80; turn += 1) await Promise.resolve();
  const rootTitle = vmw.run('window.AISystem6WindowManager.getWindow("finder")?.querySelector(":scope > .title-bar h2")?.textContent');
  // Pick a declared System Folder child if one exists.
  vmw.run(`
    const paths = [...(systemFolderPathDefinitions?.keys?.() || [])].filter(Boolean);
    window.__sysChild = paths.find((p) => systemFolderPathDefinitions.get(p)?.parentPath === "") || paths[0] || "";
    if (window.__sysChild) navigateSystemFolderPath(window.__sysChild);
  `);
  for (let turn = 0; turn < 80; turn += 1) await Promise.resolve();
  const childTitle = vmw.run('window.AISystem6WindowManager.getWindow("finder")?.querySelector(":scope > .title-bar h2")?.textContent');
  const childLabel = vmw.run('typeof systemFolderCurrentLabel === "function" ? systemFolderCurrentLabel() : ""');
  test.assert(
    vmw.run('typeof navigateSystemFolderPath === "function"'),
    "one entry point owns every System Folder directory change",
  );
  test.assert(
    !vmw.run("window.__sysChild")
      || (childTitle === childLabel && childTitle !== rootTitle),
    "the reused Finder window is renamed to the folder it is showing",
  );
}
test.assertIncludes(windowManager, "navigateSystemFolderPath(definition.parentPath", "Back leaves a System Folder subfolder before leaving the window");
test.assertIncludes(windowManager, "systemFolderPath: entry.path", "System Folder path segments carry a real directory, not a label");
test.assertMatches(windowManager, /function renderFinderNavigationBar\(winOrName\b/, "all Finder windows reuse one navigation component");
test.assertIncludes(windowManager, 'current.setAttribute("aria-current", "page")', "the current path segment is exposed accessibly");
test.assertMatches(windowManager, /const finderVolumeDefinitions\b[^=\n]*= new Map\(\[/, "Finder owns one capability registry for every mounted volume");
test.assertIncludes(windowManager, '["projects", {', "Project Hard Disk is registered as a Finder volume");
test.assertIncludes(windowManager, '["textDisk", {', "File Floppy is registered as a Finder volume");
test.assertIncludes(windowManager, '["projectCd", {', "Project CD is registered as a Finder volume");
test.assertMatches(windowManager, /function getFinderVolumeSelectedItem\(windowName\b/, "volume items share one Finder selection adapter");
test.assertMatches(windowManager, /function getFinderVolumeCapabilities\(windowName\b/, "File-menu availability comes from the current volume");
test.assertIncludes(windowManager, 'win.dataset.finderVolume = volume.kind;', "volume windows expose their real Finder semantics");
test.assertMatches(windowManager, /function replaceVisibleFinderLocation\(targetWindowName\b/, "Finder navigation reuses one browser window");
test.assertIncludes(windowManager, 'win.classList.add("is-hidden");', "opening another Finder location retires the previous location");
test.assertIncludes(windowManager, "placeWindowForExplicitLayout(win, finderReplacementFrame)", "desktop navigation preserves the current Finder frame");
test.assertNotIncludes(writingStudioOwnerBlock, '"projects"', "Writing Studio cannot take Project Hard Disk ownership from Finder");
test.assertNotIncludes(writingStudioOwnerBlock, '"projectCd"', "Writing Studio cannot take Project CD ownership from Finder");
{
  const { createAppBoot } = await import("../helpers/app-boot.mjs");
  const vmw = await createAppBoot();
  await vmw.settleBoot();
  vmw.run(`
    chatFolders.push({ id: "pd-nav", name: "Chapter One", parentId: null, projectId: activeProjectId });
    isProjectMounted = true;
    window.AISystem6WindowManager.openWindow("projects");
    renderProjectDisks();
    openProjectFinderFolder("pd-nav");
    renderProjectDisks();
  `);
  for (let turn = 0; turn < 100; turn += 1) await Promise.resolve();
  test.assert(
    vmw.run(`String(window.AISystem6WindowManager.getWindow("projects")?.textContent || "").includes("Chapter One")`)
      && vmw.run('getProjectFinderCurrentParentId()') === "pd-nav",
    "Project Hard Disk refreshes the shared path after directory changes",
  );
}
{
  const { createAppBoot } = await import("../helpers/app-boot.mjs");
  const vmw = await createAppBoot();
  await vmw.settleBoot();
  vmw.run(`
    projects.length = 0;
    projects.push({
      id: "doc-nav", name: "Docs", documentTabs: [], activeDocumentTabIds: {},
      scraps: [], drafts: [], outline: "",
    });
    activeProjectId = "doc-nav"; isProjectMounted = true;
    chatFiles.length = 0;
    chatFolders.length = 0;
    chatFolders.push({ id: "f1", name: "Chapter One", parentId: null, projectId: "doc-nav" });
    selectedFolderId = "f1";
    window.AISystem6WindowManager.openWindow("documents");
    renderDocuments();
  `);
  for (let turn = 0; turn < 80; turn += 1) await Promise.resolve();
  test.assert(
    vmw.run(`String(documentsFolderLabelEl?.textContent || "").includes("Chapter One")`),
    "Documents refreshes the shared path after directory changes",
  );
}
test.assertIncludes(app, 'type: "volume"', "Startup Disk renders mounted media as volumes instead of applications");
test.assertIncludes(app, 'action: "open-text-disk"', "the File Floppy entry opens the one File Floppy window, mounted or not");
test.assertNotIncludes(startupDiskBlock, 'action: "open-documents"', "Startup Disk does not duplicate Project Hard Disk through a Documents alias");
test.assertNotIncludes(startupDiskBlock, 'action: "open-import-utility"', "Startup Disk keeps file import as a Project Hard Disk command, not a second app");
{
  const { createAppBoot } = await import("../helpers/app-boot.mjs");
  const vmw = await createAppBoot();
  await vmw.settleBoot();
  vmw.run(`
    const now = "2026-11-20T00:00:00.000Z";
    chatFolders.push({ id: "pd-prod", name: "Folder", parentId: null, projectId: activeProjectId });
    chatFiles.push({ id: "pd-file", projectId: activeProjectId, type: "text", name: "Draft", body: "x", folderId: null, createdAt: now, updatedAt: now });
    projectReferences.push({ id: "pd-ref", projectId: activeProjectId, name: "Source", body: "ref", createdAt: now, updatedAt: now });
    isProjectMounted = true;
    window.AISystem6WindowManager.openWindow("projects");
    renderProjectDisks();
  `);
  for (let turn = 0; turn < 100; turn += 1) await Promise.resolve();
  const types = vmw.run(`getProjectRootFinderItems().map((item) => item.type)`);
  test.assert(
    Array.isArray(types)
      && types.includes("folder")
      && types.includes("file")
      && types.includes("projectReference")
      && types.every((type) => ["folder", "file", "projectReference"].includes(type))
      && vmw.run('typeof getProjectSystemFinderItems !== "function"'),
    "Project Hard Disk renders only production filesystem records",
  );
}
test.assertNotIncludes(projectDisk, "function getProjectSystemFinderItems()", "Project Hard Disk no longer injects virtual media and ClioTalk folder substitutes");
{
  // Mounting and ejecting both repaint the Finder root that shows the volume.
  const { createAppBoot } = await import("../helpers/app-boot.mjs");
  const vmw = await createAppBoot();
  await vmw.settleBoot();
  // The Finder root is redrawn when the floppy comes and goes: every node of the window is marked,
  // and a redraw shows as nodes nobody marked.
  vmw.run(`window.AISystem6WindowManager.getWindow("disk").classList.remove("is-hidden"); renderStaticFinderWindow("disk");`);
  const markRoot = () => vmw.run('window.AISystem6WindowManager.getWindow("disk").querySelectorAll("*").forEach((node) => { node.__probe = 1; })');
  const redrawn = () => vmw.run('[...window.AISystem6WindowManager.getWindow("disk").querySelectorAll("*")].filter((node) => !node.__probe).length > 0');
  markRoot();
  test.assert(redrawn() === false, "the Finder root stands as it is until something changes");
  vmw.run(`
    isProjectMounted = true;
    Object.assign(mountedTextDisk, { projectId: activeProjectId, files: ["notes.md"], fileBodies: { "notes.md": "plain notes" } });
    ragChunks.push({ id: "c-nav", projectId: activeProjectId, source: "notes.md", text: "plain notes", fromProjectReference: false });
    renderMountedTextDisk();
  `);
  test.assert(
    redrawn() === true,
    "mounting a floppy refreshes the same Finder root",
  );
  markRoot();
  vmw.run("AISystem6Floppy.ejectTextDisk();");
  test.assert(
    redrawn() === true
      && vmw.run("mountedTextDiskEl.hidden") === true,
    "ejecting a floppy refreshes the same Finder root",
  );
}
test.assertIncludes(desktopRuntime, "getFinderVolumeSelectedItem(name) || getFinderVolumeRootItem(name)", "Get Info consumes the shared volume selection");
test.assertMatches(desktopRuntime, /if \(activeName === "textDisk"\)[\s\S]*ejectTextDisk\(\)/, "Finder Eject removes the whole File Floppy volume");
{
  // Print Directory prints a mounted File Floppy and the Project CD, not only folders. Driven on the
  // booted desk through its own entry point with each volume in front.
  const { createAppBoot } = await import("../helpers/app-boot.mjs");
  const vmw = await createAppBoot();
  await vmw.settleBoot();
  await vmw.run("AISystem6LazyLoader.ensurePrintDirectoryModule()");
  vmw.run(`
    isProjectMounted = true;
    Object.assign(mountedTextDisk, { projectId: activeProjectId, files: ["notes.md", "b.txt"], fileBodies: { "notes.md": "plain notes", "b.txt": "bb" } });
    projectCdItems.push({ id: "cd-print", projectId: activeProjectId, title: "Burned note", body: "xyz", createdAt: "2026-11-20T00:00:00.000Z" });
  `);
  const printed = async (windowName) => {
    vmw.run(`(() => {
      document.querySelectorAll(".window.is-active").forEach((win) => win.classList.remove("is-active"));
      const win = window.AISystem6WindowManager.getWindow(${JSON.stringify(windowName)});
      win.classList.remove("is-hidden");
      win.classList.add("is-active");
      openPrintDirectoryPreview();
    })()`);
    await new Promise((resolve) => setTimeout(resolve, 20));
    return vmw.run(`({ source: document.querySelector("#print-directory-source").textContent, rows: [...document.querySelectorAll("#print-directory-preview table tbody tr")].map((row) => [...row.children].map((cell) => cell.textContent)) })`);
  };
  const floppy = await printed("textDisk");
  test.assert(floppy.source === vmw.run('tr("print_directory_from", tr("mounted_text_disk"))') && JSON.stringify(floppy.rows.map((row) => row[0])) === '["notes.md","b.txt"]' && floppy.rows[0][2] === "11 bytes", `Print Directory supports File Floppy (${JSON.stringify(floppy)})`);
  const cd = await printed("projectCd");
  test.assert(cd.source === vmw.run('tr("print_directory_from", tr("project_cd"))') && JSON.stringify(cd.rows.map((row) => row[0])) === '["Burned note"]' && cd.rows[0][2] === "3 bytes", `Print Directory supports Project CD (${JSON.stringify(cd)})`);
}

// --- Finder objects own their verbs -----------------------------------------
// Each of these verbs existed and worked, but only as a button inside the
// object's own window — so the command was invisible to the menu bar, to the
// keyboard, and to anyone who had not already opened that window. Two homes,
// one rule: a verb that takes no selection is a volume verb and belongs in
// File beside Eject; a verb only one kind of object has belongs to that
// object's Get Info, because System 6 has no contextual menus.

// File Floppy: Insert is Eject's opposite, so it sits in the same File group.
test.assertIncludes(menus, 'menuItem("insert-text-disk", "insert_file_floppy_menu")', "Finder exposes Insert File Floppy");
test.assertMatches(
  menus,
  /menuItem\("insert-text-disk", "insert_file_floppy_menu"\),\s*\n\s*menuItem\("eject-menu-selection", "eject", "eject"\)/,
  "Insert and Eject read as one pair of opposite volume verbs"
);
// The 1992 ellipsis rule: the mark means the command asks for more information
// first. Insert opens a file picker, so it earns the mark — and it must be the
// real U+2026 character, not three periods.
test.assertIncludes(en, 'insert_file_floppy_menu: "Insert File Floppy…"', "English marks Insert File Floppy as asking first");
test.assertIncludes(zh, 'insert_file_floppy_menu: "插入文件软盘…"', "Chinese marks Insert File Floppy as asking first");
// Print Directory opens a preview window and is then done; the 1992 book uses
// Finder's own Get Info as the worked example of a command that must NOT carry
// the mark just because a window appears.
test.assertIncludes(en, 'print_directory: "Print Directory",', "Print Directory does not claim to ask first");
test.assertIncludes(zh, 'print_directory: "打印目录",', "Chinese Print Directory does not claim to ask first");

// Get Info is the home for kind-specific verbs; the window is run through the
// booted desk, and each verb is read off the row it was given.
{
  const { createFileInfoVm, showTextDisk, showProjectCd, showTrash, infoText } = await import("../helpers/file-info-vm.mjs");
  const vmw = await createFileInfoVm();
  const verbs = () => vmw.run(
    'Array.from(document.querySelectorAll("#info-kind-actions button")).map((button) => [button.dataset.action, button.textContent, button.disabled])',
  );
  await showTextDisk(vmw, null);
  const volumeVerbs = verbs();
  test.assert(
    volumeVerbs.length === 1 && volumeVerbs[0][0] === "add-text-disk-project"
      && volumeVerbs[0][1] === vmw.run('tr("add_to_project_disk")'),
    "the File Floppy carries its write-through verb",
  );
  // A verb that cannot act is genuinely disabled, not just dimmed.
  // (with nothing from the floppy in the project's index, the desk does not allow the action)
  vmw.run("isProjectMounted = true; mountedTextDisk.projectId = null; ragChunks.length = 0;");
  await showTextDisk(vmw, null);
  test.assert(verbs()[0][2] === true, "a Get Info verb that cannot act is genuinely disabled, not just dimmed");
  vmw.run(`mountedTextDisk.projectId = activeProjectId; ragChunks.push({ id: "c-verb", projectId: activeProjectId, source: "notes.md", text: "mounted body", fromProjectReference: false });`);
  await showTextDisk(vmw, null);
  test.assert(verbs()[0][2] === false, "and it is live when the desk allows the action");
  vmw.run("ragChunks.length = 0;");
  await showProjectCd(vmw);
  const cdVerbs = verbs();
  test.assert(cdVerbs.length === 4, "a burned Project CD item declares exactly its four verbs");
  for (const [action, labelKey] of [
    ["open-finishing-receipt", "finishing_receipt_ellipsis"],
    ["copy-project-cd-markdown", "copy_markdown"],
    ["download-project-cd-item", "download"],
    ["print-project-cd-item", "print_to_pdf"],
  ]) {
    test.assert(
      cdVerbs.some(([verb, text]) => verb === action && text === vmw.run(`tr("${labelKey}")`)),
      `Project CD Get Info offers ${action}`,
    );
  }
  await showTrash(vmw);
  test.assert(
    infoText(vmw, "#info-file-context") === vmw.run('tr("durable_trash")'),
    "Get Info states that trashed material is not yet removed",
  );
}
// Download and Print to PDF used to hang off a bare button id, so no command
// could reach them. Both now answer the one registry.
test.assertMatches(actions, /"download-project-cd-item": \(\) => (?:window\.AISystem6ExportImport\.)?downloadSelectedProjectCdItem\(\)/, "Download reaches the production Project CD export");
test.assertMatches(actions, /"print-project-cd-item": \(\) => (?:window\.AISystem6ExportImport\.)?printSelectedProjectCdItem\(\)/, "Print to PDF reaches the production Project CD print path");
// A kind verb may exist while being unable to act; then it greys and refuses
// the click, instead of looking grey but staying live.

// The Trash is a Finder object: Get Info must answer for it and for what is
// inside it, and must never call a thrown-away file "Saved on Project Hard Disk".
test.assertIncludes(desktopRuntime, "function getTrashRootFinderItem()", "the Trash itself is a Get Info object");
test.assertMatches(desktopRuntime, /function getTrashItemFinderItem\(item\b/, "a trashed object is a Get Info object");
test.assertIncludes(desktopRuntime, 'name === "trash"', "Get Info reads the Trash window's own selection");
test.assertIncludes(desktopRuntime, 'kindLabel: tr("kind_in_trash", originalKind)', "a trashed object keeps its original kind");
test.assertIncludes(en, 'durable_trash: "In Trash, not yet removed"', "English states the Trash durability honestly");
test.assertIncludes(zh, 'durable_trash: "在废纸篓中，尚未清除"', "Chinese states the Trash durability honestly");

test.assertIncludes(desktopIconColumn, 'data-open="applications"', "the desktop exposes the complete application catalogue through one folder");
test.assertIncludes(app, 'action: "open-scrapbook"', "the rendered Applications registry exposes Scrapbook");
test.assertIncludes(appsCss, "grid-template-columns: minmax(0, 1fr);", "desktop icon labels cannot widen the shared icon column and shift an icon off center");
[
  "open-find-path",
  "open-reader",
  "open-time-machine",
  "open-docmap",
  "open-scrapbook",
  "open-assistant",
  "open-clio-stage",
  "open-clio-chart",
  "open-liquid-cover",
].forEach((action) => {
  test.assertNotIncludes(desktopIconColumn, `data-action="${action}"`, `${action} stays in Applications instead of duplicating onto the desktop`);
  test.assertIncludes(applicationsWindow, `data-action="${action}"`, `${action} remains discoverable in the Applications folder`);
});
test.assertIncludes(desktopIconColumn, 'data-action="open-quick-draft"', "Quick Draft is directly reachable from the desktop");
test.assertIncludes(applicationsWindow, 'data-action="open-quick-draft"', "Quick Draft also remains discoverable in Applications");
test.assertIncludes(desktopIconColumn, 'id="active-project-drop-target"', "the mounted Project Hard Disk is a real desktop drop target");
test.assertIncludes(desktopIconColumn, 'id="desktop-project-cd"', "a burned Project CD can join the current desktop working set");
test.assertMatches(projectDisk, /currentProjectIcon\?\.classList\.remove\("is-hidden"\)[\s\S]*project[\s\S]*currentProjectIcon\.dataset\.dropTarget = "project"[\s\S]*delete currentProjectIcon\.dataset\.dropTarget/, "one Project Hard Disk icon stays visible and becomes a drop target only while mounted");
test.assertIncludes(projectDisk, "scheduleWorkingSessionSave();", "shading Writing Flow updates the resumable session");
test.assertIncludes(windowSource("app/windows/project-cd.js"), "desktopProjectCdEl.hidden = !hasVisibleItems;", "Project CD media state remains independent from workspace visibility");
{
  const { createAppBoot } = await import("../helpers/app-boot.mjs");
  const vmw = await createAppBoot();
  await vmw.settleBoot();
  vmw.run(`
    isProjectMounted = true;
    mountedTextDisk.projectId = activeProjectId;
    mountedTextDisk.files = ["Notes.txt"];
    ragChunks.push({ projectId: activeProjectId, text: "chunk", source: "Notes.txt" });
    renderMountedTextDisk();
  `);
  for (let turn = 0; turn < 100; turn += 1) await Promise.resolve();
  const mountedHidden = vmw.run("mountedTextDiskEl.hidden");
  vmw.run("isProjectMounted = false; renderMountedTextDisk();");
  for (let turn = 0; turn < 100; turn += 1) await Promise.resolve();
  test.assert(
    mountedHidden === false && vmw.run("mountedTextDiskEl.hidden") === true,
    "File Floppy media state remains independent from workspace visibility",
  );
}
test.assertIncludes(appsCss, ".desktop-icon[hidden]", "unmounted desktop media stays hidden even when its workspace is visible");
test.assert(appsCss.indexOf(".desktop-icon {") >= 0 && appsCss.indexOf(".desktop-icon {") < appsCss.indexOf(".desktop-icon[hidden]"), "the hidden-icon rule follows the icon grid it hides, in the same sheet");
test.assertIncludes(domHandles, 'document.querySelector("#desktop-project-cd")', "the Project CD desktop volume uses a centralized DOM handle");
test.assertIncludes(workingSession, 'toolsShaded: writingToolsPanelEl?.classList.contains("is-shaded") || false', "Working Session remembers the Writing Flow shade state");
test.assertIncludes(workingSession, 'toolsViewMode: writingToolsViewMode', "Working Session remembers the Writing Flow icon density");
test.assertIncludes(index, 'id="project-switcher-button"', "the menu bar remains the single current-project indicator");
["open-project-disks", "open-project-cd"].forEach((action) => {
  test.assertNotIncludes(writingFlowPanel, `data-action="${action}"`, `${action} remains a volume concern instead of duplicating into Writing Flow`);
});
test.assertIncludes(writingFlowPanel, 'id="spine-file-floppy-button"', "Writing Flow offers an Insert File Floppy action before media is mounted");
test.assertIncludes(writingFlowPanel, 'data-action="open-text-disk"', "the insertion action opens the File Floppy window, which holds the insert controls");
{
  // Before a floppy is mounted Writing Flow offers the insertion action; once
  // it is mounted the desktop volume is the one door and the action steps
  // aside. Driven through the window's own render, not the assignment line.
  const { createAppBoot } = await import("../helpers/app-boot.mjs");
  const vmw = await createAppBoot();
  await vmw.settleBoot();
  vmw.run(`
    isProjectMounted = false;
    Object.assign(mountedTextDisk, { projectId: activeProjectId, files: [], fileBodies: {} });
    renderMountedTextDisk();
    window.__spineBefore = spineFileFloppyButtonEl.hidden;
    isProjectMounted = true;
    Object.assign(mountedTextDisk, { projectId: activeProjectId, files: ["notes.md"], fileBodies: { "notes.md": "x" } });
    ragChunks.push({ id: "c-spine", projectId: activeProjectId, source: "notes.md", text: "x", fromProjectReference: false });
    renderMountedTextDisk();
    window.__spineAfter = spineFileFloppyButtonEl.hidden;
  `);
  test.assert(
    vmw.run("window.__spineBefore") === false && vmw.run("window.__spineAfter") === true,
    "mounting swaps the Writing Flow insertion action for the desktop volume",
  );
}
test.assertIncludes(writingFlowPanel, 'id="spine-burn-project-cd-button"', "Writing Flow keeps the Project CD terminus on the map as stop 6");
test.assertIncludes(writingFlowPanel, 'data-action="export-teachtext-project-cd"', "the burn action uses the production TeachText export path");
test.assertIncludes(writingFlowPanel, 'data-action-availability="independent"', "Writing Flow owns route action availability instead of inheriting the active window menu state");
test.assertIncludes(windowManager, "btn.closest(\"[data-action-availability='independent']\")", "menu availability clears stale disabled state from independent Writing Flow actions");
test.assertIncludes(exportImport, "function projectCdBurnIsAvailable()", "Project CD owns one shared burn-availability decision");
test.assertIncludes(exportImport, "if (!getActiveProject()) return false;", "burning stays hidden until a project is mounted");
test.assertIncludes(exportImport, 'const body = String(teachTextBodyInput?.value || "").trim();', "burning stays hidden while the manuscript is empty");
test.assertIncludes(exportImport, 'activeTeachTextAllows("projectCdExport")', "burning follows the active TeachText document role");
test.assertIncludes(exportImport, 'markGrayAffordance(spineBurnProjectCdButtonEl, stopBlocked, "balloon_project_cd_stop_locked")', "the Writing Flow terminus stays visible and disables with a one-tap reason instead of hiding when nothing can burn");
test.assertIncludes(windowManager, "syncProjectCdBurnActionVisibility();", "Writing Flow burn visibility refreshes with shared menu and document state");
test.assertIncludes(actions, '"export-teachtext-project-cd": exportTeachTextToProjectCd', "the Writing Flow burn action creates a real Project CD item");
test.assertIncludes(en, 'burn_project_cd: "Burn Project CD"', "English names the pre-media action as a burn operation");
test.assertIncludes(zh, 'burn_project_cd: "刻录项目光盘"', "Chinese names the pre-media action as a burn operation");
test.assertNotIncludes(domHandles, "spineProjectNameEl", "removed project status controls leave no dead DOM plumbing");
test.assertNotIncludes(projectDisk, "function updateWritingSpine()", "project updates no longer maintain duplicate Writing Flow volume status");

test.assertIncludes(actions, "function createFolderFromMenu()", "Finder can create a folder in the current directory");
test.assertIncludes(documents, "function renameActiveFile()", "Finder can rename selected files and folders");
test.assertIncludes(documents, "function duplicateActiveFile()", "Finder can duplicate selected files and folder trees");
test.assertIncludes(documents, "function moveActiveFileToTrash()", "Finder can move selected items to Trash");
test.assertIncludes(documents, "function moveDocumentFileToFolder(", "Finder drag-and-drop changes a file's real folder");
test.assertIncludes(documents, "function moveDocumentFolderToFolder(", "Finder drag-and-drop changes a folder's real parent");
test.assertIncludes(menus, 'menuItem("open-file-info", "get_info"', "Finder exposes Get Info");
test.assertIncludes(menus, 'menuItem("rename-file", "rename")', "Finder exposes Rename");
test.assertIncludes(menus, 'menuItem("duplicate-selection", "duplicate"', "Finder exposes Duplicate");
test.assertIncludes(menus, 'menuItem("move-file-trash", "move_to_trash"', "Finder exposes Move to Trash");

test.assertIncludes(base, ".finder-navigation-bar {", "the path bar is shared by phone and desktop");
test.assertIncludes(base, "overflow-x: auto;", "deep paths scroll instead of squeezing content");
test.assertIncludes(responsive, ".finder-navigation-back {", "the phone Back control has a deliberate touch target");
test.assertMatches(responsive, /\.finder-navigation-back \{[^}]*width: 36px;[^}]*margin-inline: 2px;/, "the phone Back control paints a narrower button");
test.assertMatches(responsive, /\.finder-navigation-back::after \{[^}]*inset: -2px -4px;/, "the narrower Back control retains a 44px tap width");
test.assertIncludes(liquid, "--finder-navigation-bg: rgba(255, 255, 255, 0.24)", "Liquid Glass supplies values to the same production path bar");
test.assertIncludes(en, 'finder_location: "Finder location"', "English exposes the path bar to assistive technology");
test.assertIncludes(zh, 'finder_location: "Finder 位置"', "Chinese exposes the path bar to assistive technology");

// ---- Toolbar windows and the Finder sidebar (2026-09-23) ------------------
//
// In the Mac OS X eras a Finder page is a unified title-and-toolbar window,
// and in four of them it carries a sidebar. Which era gets what is a decision
// of the owner's, recorded in the registry, not in each era's tokens:
// Aqua is 10.0-10.2 (toolbar, no sidebar yet); Snow Leopard, Lion and Yosemite put
// the toolbar in its own row over a sidebar; Big Sur and Liquid Glass have one
// row with the lamps over a full-height sidebar. System 6, Platinum and
// NeXTSTEP stay spatial: no layout, no sidebar.
{
  const registry = read("app/core/theme-registry.js");
  const layoutOf = (id) => registry.slice(registry.indexOf(`id: "${id}",`) + id.length + 6).split(/\bid: "/)[0].match(/finderLayout: "([a-z-]+)"/)?.[1] || "";
  for (const [id, layout] of [["aqua", "two-row-plain"], ["snow-leopard", "two-row-sidebar"], ["lion", "two-row-sidebar"], ["yosemite", "two-row-sidebar"], ["big-sur", "one-row"], ["liquid-glass", "one-row"], ["classic", ""], ["platinum", ""], ["nextstep", ""]]) {
    test.assert(layoutOf(id) === layout, `${id} Finder layout is ${layout || "the spatial stack"} (got ${layoutOf(id) || "none"})`);
  }
  test.assertIncludes(registry, "element.dataset.finderLayout = theme.finderLayout", "the registry projects the era's Finder layout onto the page");
  const windowsCss = read("styles/10-windows.css");
  const railCss = read("styles/20-reader-docmap.css");
  test.assertIncludes(railCss, 'display: var(--finder-sidebar-display, none)', "the sidebar is out of the page unless a layout turns it on");
  test.assert(railCss.indexOf(".tdi-rail {") >= 0 && railCss.indexOf(".tdi-rail {") < railCss.indexOf(".is-toolbar-window > .finder-sidebar {"), "the sidebar's hide follows the tdi-rail rule it overrides, in the same sheet");
  test.assert(windowsCss.indexOf(".window.is-toolbar-window {") < windowsCss.indexOf(".window.is-hidden"), "the toolbar-window display rule sits above the hidden-window rules, which must win");
  test.assertMatches(windowsCss, /@media \(min-width: 861px\) and \(not \(\(hover: none\) and \(pointer: coarse\) and \(max-height: 660px\)\)\) \{\s*body\[data-finder-layout\] \{\s*--finder-window-display: grid;/, "the arrangement is a desktop window's: a phone keeps the stacked Finder page with no sidebar and its title");
  test.assertIncludes(windowManager, 'rail.className = "tdi-rail tdi-source-rail finder-sidebar"', "the sidebar is the tdi-rail source list, not a new primitive");
  test.assertIncludes(windowManager, "navigateFinderLocation(windowName, target)", "a sidebar row navigates the way the breadcrumb does");
  test.assert(!/\.reduce\(\(total, el\) => total \+ el\.offsetHeight/.test(windowManager), "chrome height is measured as the strips' extent, not their sum (one toolbar row holds three strips)");
}

test.finish();
