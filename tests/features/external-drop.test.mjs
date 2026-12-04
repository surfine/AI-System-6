// External drop: material from outside AI System 6 gets in, and finished
// material gets out.
//
// One router (app/core/external-drop.js) answers "what is this, and where does
// it belong": a file goes to the File Floppy, a link goes to Reader as one
// source, a paragraph stops at the Clipboard. DocMap, ClioStage, and Reader
// used to carry their own copies of the file rules; they now share this one.
//
// Outgoing, shareArtifact/saveArtifact is the single exit. Every window used
// to build its own <a download>.

import { createFeatureTest, read, readAppBuild } from "../helpers/feature-test-harness.mjs";

const test = createFeatureTest("external-drop");
const html = read("index.html");
const en = read("app/data/translations-en.js");
const zh = read("app/data/translations-zh.js");
const externalDrop = read("app/core/external-drop.js");
const dragDrop = read("app/core/drag-drop.js");
const modal = read("app/core/modal.js");
const webPlatform = read("app/core/web-platform.js");
const wireup = read("app/core/wireup.js");
const reader = read("app/features/reader.js");
const exportImport = read("app/features/export-import.js");
const manifest = read("tooling/runtime-manifest.mjs");

// ---- The router exists and boots ------------------------------------------

test.assertFile("app/core/external-drop.js", "the external-drop router is a core module");
test.assertIncludes(manifest, '"app/core/external-drop.js"', "the router loads at boot, not lazily");
test.assertMatches(
  manifest,
  /"app\/core\/external-drop\.js",\s*\n\s*"app\/core\/drag-drop\.js"/,
  "the router loads before the Finder drop handler that calls it"
);
test.assertIncludes(dragDrop, "initExternalDropSafetyNet()", "the Finder drop wiring installs the external-drop safety net");

// ---- Internal drags keep their own routes ---------------------------------

test.assertIncludes(
  externalDrop,
  'const internalDragDataType = "application/json"',
  "internal Finder drags are recognized by their own payload type"
);
test.assertIncludes(
  externalDrop,
  "if (types.includes(internalDragDataType)) return false;",
  "an internal drag is never re-read as outside material"
);
test.assertIncludes(
  externalDrop,
  "if (types.includes(internalDragDataType)) return null;",
  "the payload reader refuses internal drags"
);
test.assertIncludes(
  dragDrop,
  "if (isExternalDrop(event)) {",
  "the Finder drop handler routes outside material before reading its own payload"
);

// ---- One classification, three destinations -------------------------------

test.assertIncludes(externalDrop, "function classifyExternalDrop", "one function decides where a drop belongs");
test.assertIncludes(externalDrop, 'if (payload.files.length) return "fileFloppy";', "files go to the File Floppy");
test.assertIncludes(externalDrop, 'if (payload.urls.length && payload.hasUriList) return "reader";', "an explicit link drag goes to Reader");
test.assertIncludes(externalDrop, 'if (payload.urls.length && payload.textIsBareUrl) return "choose";', "a bare URL inside plain text is the one ambiguous case");
test.assertIncludes(externalDrop, 'if (payload.text) return "clipboard";', "plain text stops at the Clipboard");
test.assertIncludes(externalDrop, "function fileExternalDropIntoFileFloppy", "the File Floppy route has one implementation");
test.assertIncludes(externalDrop, "function readExternalDropInReader", "the Reader route has one implementation");
test.assertIncludes(externalDrop, "function keepExternalDropOnClipboard", "the Clipboard route has one implementation");

// Reader stays a reading surface: a dropped link is fetched through the
// existing extraction, never opened as a page.
test.assertIncludes(externalDrop, "fetchReaderPage(urls[0])", "a dropped link goes through Reader's own source extraction");
test.assertNotIncludes(externalDrop, "window.open", "no drop route opens a browser window");
test.assertNotIncludes(externalDrop, "iframe", "no drop route renders a page frame");

// AI-mouthpiece and injection safety: dropped text is material, not a command
// and not a document edit.
test.assertIncludes(externalDrop, "setClipboard(text,", "dropped text is held on the Clipboard for the user to place");
test.assertNotIncludes(externalDrop, "teachTextBodyInput", "no drop route writes into the Manuscript by itself");
test.assertNotIncludes(externalDrop, "createScrap", "no drop route writes into Scrapbook by itself");

// ---- The ambiguous case asks once, in a System 6 alert ---------------------

test.assertIncludes(externalDrop, "function chooseExternalDropRouteForUrl", "the ambiguous link asks instead of guessing");
test.assertIncludes(externalDrop, 'altKey: "external_drop_keep_text"', "the question offers the second real answer, not only OK/Cancel");
test.assertIncludes(modal, "systemModalNo.hidden = !options.altKey;", "the confirm alert can show one named alternative");
test.assertIncludes(en, "external_drop_url_question:", "the question is translated in English");
test.assertIncludes(zh, "external_drop_url_question:", "the question is translated in Chinese");
test.assertIncludes(en, "external_drop_read_source:", "the Reader answer is translated in English");
test.assertIncludes(zh, "external_drop_read_source:", "the Reader answer is translated in Chinese");
test.assertIncludes(en, "external_drop_keep_text:", "the Clipboard answer is translated in English");
test.assertIncludes(zh, "external_drop_keep_text:", "the Clipboard answer is translated in Chinese");

// ---- Nothing is claimed that did not happen -------------------------------

test.assertIncludes(
  externalDrop,
  "const mounted = result?.mountedFileNames?.length || 0;",
  "the File Floppy route reports the files the import really mounted"
);
test.assertIncludes(externalDrop, 'tr("file_disk_mount_failed_all", files.length)', "a failed import reports the failure, not a success");
test.assertIncludes(en, "external_drop_filed:", "the success line names the real count in English");
test.assertIncludes(zh, "external_drop_filed:", "the success line names the real count in Chinese");
test.assertIncludes(en, "external_drop_kept_text:", "the Clipboard line is translated in English");
test.assertIncludes(zh, "external_drop_kept_text:", "the Clipboard line is translated in Chinese");
test.assertIncludes(en, "external_drop_canceled:", "a drop that filed nothing says so in English");
test.assertIncludes(zh, "external_drop_canceled:", "a drop that filed nothing says so in Chinese");

// ---- Target windows keep their own behavior -------------------------------

test.assertIncludes(externalDrop, "function registerExternalFileDropSurface", "windows that take files share one registration");
test.assertIncludes(wireup, "registerExternalFileDropSurface(clioStageViewportEl", "ClioStage uses the shared surface");
test.assertNotIncludes(wireup, 'docMapDropZoneEl?.addEventListener("drop"', "DocMap no longer keeps its own copy of the drop rules");
test.assertNotIncludes(wireup, 'clioStageViewportEl?.addEventListener("drop"', "ClioStage no longer keeps its own copy of the drop rules");
test.assertIncludes(reader, "readExternalDropPayload(event)", "Reader reads outside material through the shared payload reader");
test.assertIncludes(reader, "return mountedFileNamesFromDrop(event);", "Reader shares the internal File Floppy drag reader");
test.assertIncludes(
  externalDrop,
  "if (!isExternalDrop(event)) {",
  "a registered surface lets internal object drags bubble to the Finder router"
);
test.assertMatches(
  dragDrop,
  /(?:export\s+)?const externalDropTargets\s*=\s*new Set\(\["desktop", "editor-insert", "clio-attachment", "scrap", "file-floppy"\]\);/,
  "desktop, editable surfaces, Scrapbook, and File Floppy take outside material"
);
test.assertIncludes(
  dragDrop,
  'externalDropTargets.add("wensi-photos")',
  "the photo tray is admitted as a drop surface of its own"
);
test.assertIncludes(dragDrop, "function externalDropHitKind", "outside material hit feedback distinguishes accept from reject");
test.assertIncludes(dragDrop, "function markDropHitReject", "a refuse hit is a visible class, not a silent no-op");
test.assertIncludes(dragDrop, 'markDropHitReject(dropTarget)', "dragover paints reject on surfaces that will not file the drop");
test.assertIncludes(dragDrop, 'event.dataTransfer.dropEffect = "none"', "a refuse hit asks the browser for the none cursor");
test.assertIncludes(html, 'data-drop-target="scrap"', "Scrapbook is a named drop surface");
test.assertIncludes(html, 'data-drop-target="file-floppy"', "File Floppy is a named drop surface");
test.assertIncludes(en, "external_drop_scrap_needs_picture:", "a non-picture Scrapbook drop explains the refuse in English");
test.assertIncludes(zh, "external_drop_scrap_needs_picture:", "a non-picture Scrapbook drop explains the refuse in Chinese");
test.assertIncludes(en, "external_drop_floppy_needs_file:", "a non-file File Floppy drop explains the refuse in English");
test.assertIncludes(zh, "external_drop_floppy_needs_file:", "a non-file File Floppy drop explains the refuse in Chinese");
const responsiveCss = read("styles/60-responsive.css");
test.assertIncludes(responsiveCss, ".is-drop-reject", "accept and reject hit frames are styled");
test.assertIncludes(responsiveCss, '[data-drop-target="project"].is-drag-over', "Project Hard Disk desk icon accept is thickened");
test.assertIncludes(responsiveCss, '[data-drop-target="project"].is-drop-reject', "Project Hard Disk desk icon refuse is thickened");
test.assertIncludes(responsiveCss, '[data-drop-target="droplet"].is-drag-over', "droplet accept hit is thickened");
test.assertIncludes(html, 'id="desktop-file-floppy-starter"', "File Floppy starter icon is on the desk");
test.assertMatches(
  html,
  /id="desktop-file-floppy-starter"[^>]*data-drop-target="file-floppy"/,
  "unmounted File Floppy starter is a named drop surface"
);
test.assertIncludes(
  dragDrop,
  "if (!externalDropHasFiles(event)) return false;",
  "an editable surface keeps the browser's own text insertion at the drop point"
);
test.assertIncludes(en, "external_drop_needs_file:", "a window that only takes files says so in English");
test.assertIncludes(zh, "external_drop_needs_file:", "a window that only takes files says so in Chinese");
test.assertIncludes(en, "external_drop_use_desktop:", "a refused drop points at the desktop in English");
test.assertIncludes(zh, "external_drop_use_desktop:", "a refused drop points at the desktop in Chinese");

// A file dropped on a window with no handler must not navigate the browser
// away from the desktop, which would end the session.
test.assertIncludes(externalDrop, "function initExternalDropSafetyNet", "an unhandled file drop cannot navigate away from the desktop");
test.assertIncludes(externalDrop, "if (event.defaultPrevented || !externalDropHasFiles(event)) return;", "the safety net never steals a handled drop");

// ---- One exit for finished material ---------------------------------------

test.assertIncludes(webPlatform, "async function shareArtifact", "one share exit takes any artifact");
test.assertIncludes(webPlatform, "function saveArtifact", "one save exit takes any artifact");
test.assertIncludes(webPlatform, "function artifactFileFrom", "text, Blob, data URL, and File all become one File");
test.assertIncludes(webPlatform, "navigator.canShare?.({ files: [file] }) === true", "the share sheet is used only when it can really take the file");
test.assertIncludes(webPlatform, 'return { shared: false, method: "cancel" };', "a cancelled share reports a cancel, never a success");
test.assertIncludes(webPlatform, 'if (fallback === "download")', "a platform that cannot share files saves the artifact instead");
test.assertIncludes(webPlatform, "  saveArtifact,\n  shareArtifact,", "both halves are published on the web-platform surface");

// Web Share Target does not exist in WebKit, so there is no incoming share
// hook to claim; material comes back through the picker, drop, paste, or URL.
test.assertNotIncludes(html, "share_target", "no page claims to be a system share destination");

test.assertIncludes(exportImport, "function saveMarkdownArtifact", "Markdown downloads run through the one exit");
test.assertIncludes(exportImport, "window.AISystem6WebPlatform.saveArtifact(projectCdItemArtifact(item))", "the Project CD download runs through the one exit");
test.assertIncludes(exportImport, "async function shareActiveProjectDisk", "the Project Hard Disk backup can be shared, not only downloaded");
test.assertIncludes(exportImport, "async function readyProjectDiskBackup", "export and share assemble the same backup through one path");
test.assertIncludes(html, 'id="share-project-disk"', "Share Project Disk sits beside Export Backup");
test.assertIncludes(html, 'data-i18n="share_project_disk"', "the Share Project Disk button is translated");
test.assertIncludes(en, "share_project_disk:", "Share Project Disk is translated in English");
test.assertIncludes(zh, "share_project_disk:", "Share Project Disk is translated in Chinese");
test.assertIncludes(en, "project_disk_share_canceled:", "a cancelled project-disk share says so in English");
test.assertIncludes(zh, "project_disk_share_canceled:", "a cancelled project-disk share says so in Chinese");

// No window may keep a private download or a permanent hidden file input.
for (const [name, source] of [
  ["export-import", exportImport],
  ["quick-draft-editor", `${read("apps/desktop/app/windows/windows/quick-draft-editor/model.ts")}\n${read("apps/desktop/app/windows/windows/quick-draft-editor/window.ts")}`],
  // CMF Studio is an extracted app: it saves only through the bridge's
  // files.export (packages/cmf-studio/src/bridge/bridge.ts), never a link of its own.
  ["cmf-studio", read("packages/cmf-studio/src/bridge/bridge.ts")],
  ["liquid-cover", `${read("apps/desktop/app/windows/windows/liquid-cover/model.ts")}\n${read("apps/desktop/app/windows/windows/liquid-cover/window.ts")}`],
]) {
  test.assertNotMatches(source, /\.download = /, `${name} has no private download of its own`);
}
// Bureaucracy Meme is an extracted app (surfine/bureaucracy-meme), pinned minified.
const bureaucracyBuild = readAppBuild("bureaucracy-meme", "js");
test.assertNotMatches(bureaucracyBuild, /\.download\s*=(?!=)/, "bureaucracy-meme has no private download of its own");
test.assertNotIncludes(html, 'id="clio-stage-file-input"', "ClioStage uses the one Choose-button picker");
test.assertNotIncludes(html, 'id="clio-chart-file-input"', "ClioChart uses the one Choose-button picker");
test.assertNotIncludes(html, 'id="bureaucracy-upload-input"', "Bureaucracy Meme parks no permanent file input in desk markup");
test.assertMatches(bureaucracyBuild, /(\w)=document\.createElement\(`input`\);\1\.type=`file`/, "Bureaucracy Meme builds a transient image picker on the page");
test.assertIncludes(bureaucracyBuild, "e.call(`files.export`", "Bureaucracy Meme hands PNGs to the desk through files.export");
test.assertNotIncludes(html, 'id="soundscape-local-input"', "Soundscape uses the one Choose-button picker");
test.assertIncludes(reader, "openTransientFilePicker({", "Reader uses the one Choose-button picker");

test.finish();
