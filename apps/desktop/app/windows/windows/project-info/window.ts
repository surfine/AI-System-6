// The Project Info window (Get Info with nothing selected): the mounted
// project's name and dates, its document / scrap / reference counts, and the
// total word count, painted into the static Info window.
//
// The window's markup stays in index.html: this window only writes its cells
// and opens it. What stays classic is the record layer it reads (the mounted
// project, chat files, scraps, references), the date formatter shared with
// File Info, and the status line.
//
// Its classic module (core/desktop-runtime.js) rides the boot bundle, so the
// window installs from the desktop-accessories eager bundle
// (app/windows/desktop-accessories.js, template §5), which appModulePaths runs
// before actions.js registers the command that calls it.

import { chatFiles, projectReferences, scraps, infoFileCountEl, infoProjectCreatedEl, infoProjectModifiedEl, infoProjectNameEl, infoRefCountEl, infoScrapCountEl, infoWordCountEl } from "../../../../app.ts";
import { tr } from "../../../core/config.ts";
import { infoAt } from "../../../core/desktop-runtime.ts";
import { setStatus } from "../../../core/persistence-status.ts";
import { getActiveProject } from "../../../features/project-disk.ts";
import { countTextWords } from "../../../features/teachtext-accessories.ts";

function openProjectInfo(): void {
  const project = getActiveProject();
  if (!project) {
    window.AISystem6WindowManager.openWindow("projects");
    setStatus(tr("no_project_mounted"));
    return;
  }

  const projectFiles = chatFiles.filter((file) => file.projectId === project.id);
  const projectScraps = scraps.filter((scrap) => scrap.projectId === project.id);
  const projectRefs = projectReferences.filter((reference) => reference.projectId === project.id);

  // Total word count across files: the TeachText status line's counter (CJK characters plus Latin words).
  const wordCount = projectFiles.reduce((acc, file) => acc + countTextWords(file.body || ""), 0);

  infoProjectNameEl.textContent = String(project.name || "");
  infoProjectCreatedEl.textContent = infoAt(project.createdAt);
  infoProjectModifiedEl.textContent = infoAt(project.updatedAt);

  infoFileCountEl.textContent = String(projectFiles.length);
  infoScrapCountEl.textContent = String(projectScraps.length);
  infoRefCountEl.textContent = String(projectRefs.length);
  infoWordCountEl.textContent = String(wordCount);

  window.AISystem6WindowManager.openWindow("projectInfo");
}

const projectInfoWindow = { openProjectInfo } as const;

export function installProjectInfoWindow(): void {
  Object.assign(window, projectInfoWindow);
}

// Names other desk modules read through window (they publish here, and a
// reader that must not import this module reads them as window properties).
declare global {
  interface Window {
    openProjectInfo: typeof openProjectInfo;
  }
}
