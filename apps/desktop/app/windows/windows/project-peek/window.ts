// The Project Peek window, whole: which of its two modes is showing (the
// overview of every disk, or the inside of one disk you have not mounted), the
// rows of either list, the one preview pane and its provenance line, the
// darkroom marks, the commands and the open / select / mount / close paths.
//
// Double-clicking an ejected disk on the desktop opens this. It answers one
// question -- "which project did I file that in?" -- and deliberately answers
// no others: you can read, and that is all. It is not a second Finder, and it
// is not TeachText: another project's document never reaches the manuscript
// surface, because the route's single-owner rule exists to prevent exactly
// that. The text is shown here, inside the window that cannot write it.
//
// What stays classic: the project records and their persistence, the Finder
// vocabulary (getFinderItemName / getFinderItemKindLabel), the desk's window /
// record layer (window.AISystem6WindowManager.openWindow, window.AISystem6WindowManager.closeWindow, switchProject), ClioProject's model,
// the desk's date readers, the lazy ClioProject and darkroom module loaders,
// the status line and the sheet loader. Its classic module is lazy;
// features/project-peek.js is now the installer, and its lazy loader brings the
// islands bundle in first (template §2). The window builds its own shell at
// install time, exactly where the classic module built it at module eval.

import { h } from "preact";
import {
  activeProjectId,
  chatFiles,
  isProjectMounted,
  projectCdItems,
  projectDisplayName,
  projectReferences,
  projects,
  scraps,
} from "../../../../app.ts";
import { loadClassicScriptOnce, loadStylesheetOnce, tr } from "../../../core/config.ts";
import { switchProject } from "../../../core/desktop-runtime.ts";
import {
  getFinderItemKindLabel,
  getFinderItemName,
  projectDiskAtRisk,
  projectHandDateDay,
  projectTodayDay,
} from "../../../features/project-disk.ts";
import { drawInto } from "../../slot.ts";
import {
  type PeekCollections,
  type PeekItem,
  peekedProjectFiles,
  peekPreview,
  projectOverviewItemCount,
  selectedPeekFile,
} from "./model.ts";
import { peekDarkroomVersions, peekedFileId, peekedProjectId } from "./state.ts";
import { type PeekFileRow, type ProjectOverviewRow, ProjectOverviewView, ProjectPeekFilesView } from "./view.tsx";

// How much of an imported reference the peek shows before it says it stopped.
const PEEK_REFERENCE_PREVIEW = 2000;

interface ProjectPeekParts {
  root: HTMLElement;
  pane: Element | null;
  title: Element | null;
  count: Element | null;
  list: HTMLElement | null;
  body: HTMLTextAreaElement | null;
  provenance: HTMLElement | null;
  mount: HTMLButtonElement | null;
  all: HTMLButtonElement | null;
}

/** The window's cells, re-queried whenever the window element was rebuilt. */
let projectPeekParts: ProjectPeekParts | null = null;

function projectPeekFields(): ProjectPeekParts | null {
  if (projectPeekParts?.pane?.isConnected) return projectPeekParts;
  const root = document.querySelector<HTMLElement>('[data-window="projectPeek"]');
  if (!root) return null;
  projectPeekParts = {
    root,
    pane: root.querySelector(".project-peek-pane"),
    title: root.querySelector("#project-peek-title"),
    count: root.querySelector("#project-peek-count"),
    list: root.querySelector<HTMLElement>("#project-peek-list"),
    body: root.querySelector<HTMLTextAreaElement>("#project-peek-body"),
    provenance: root.querySelector<HTMLElement>("#project-peek-provenance"),
    mount: root.querySelector<HTMLButtonElement>("#project-peek-mount"),
    all: root.querySelector<HTMLButtonElement>("#project-peek-all"),
  };
  return projectPeekParts.pane ? projectPeekParts : null;
}

function peekedProject(): ProjectRecord | null {
  return projects.find((project) => project.id === peekedProjectId.value) || null;
}

/** The four record arrays the window lists; optional globals guard as classic did. */
function peekCollections(): PeekCollections {
  return {
    chatFiles,
    scraps: typeof scraps !== "undefined" ? scraps : [],
    projectReferences: typeof projectReferences !== "undefined" ? projectReferences : [],
    projectCdItems: typeof projectCdItems !== "undefined" ? projectCdItems : [],
  };
}

function peekItemName(entry: PeekItem): string {
  if (entry.kind === "document") return getFinderItemName(entry.record);
  return String(entry.record.title || entry.record.name || tr("untitled"));
}

function peekItemKindLabel(entry: PeekItem): string {
  if (entry.kind === "document") return getFinderItemKindLabel(entry.record);
  if (entry.kind === "scrap") return tr("scrapbook");
  if (entry.kind === "reference") return tr("project_references");
  return tr("project_cd");
}

// What the overview says about a project is the one thing still missing and
// when it is due -- both facts the desk already holds. The old "done x/y" line
// counted only the plan nodes the writer had ever touched, so it read like a
// progress figure and was wrong; a busy writer ticks nothing, so the sentence
// is worked out from the record through ClioProject's own evidence, and the
// writer's ticks there outrank it. Nothing is estimated and nothing is stored.
function projectOverviewNextStep(project: ProjectRecord | null): string {
  const model = window.AISystem6ClioProject;
  if (!model || typeof markdownOutlineTree !== "function") return "";
  const outline = markdownOutlineTree(project?.outline || "");
  const plan = model.clioProjectPlan(project?.clioProject || {}, outline);
  const evidence = model.clioProjectEvidence({
    project,
    outline,
    files: chatFiles.filter((file) => file.projectId === project?.id),
    cdItems: typeof projectCdItems !== "undefined" ? projectCdItems : [],
  });
  const step = model.clioProjectNextStep(plan, evidence);
  if (step.key === "unwritten" || step.key === "uninserted") {
    const named = step.titles
      .filter(Boolean)
      .slice(0, 2)
      .map((title: string) => `「${title}」`)
      .join("");
    return tr(`project_overview_left_${step.key}`, step.count, step.count <= 2 ? named : "");
  }
  return tr(`project_overview_left_${step.key}`);
}

// The handoff exactly as the writer typed it on the Project CD stop, with the
// distance only when the words read as a day (the same reader the risk mark
// uses). No date typed is said plainly; a date is never invented.
function projectOverviewHandoff(project: ProjectRecord | null): string {
  const text = String(project?.clioProject?.tasks?.projectCd?.date || "").trim();
  if (!text) return tr("project_overview_handoff_none");
  if (project?.clioProject?.tasks?.projectCd?.done === true) return tr("project_overview_handoff_done", text);
  const day = typeof projectHandDateDay === "function" ? projectHandDateDay(text) : null;
  if (day === null || typeof projectTodayDay !== "function") return tr("project_overview_handoff_words", text);
  const days = day - projectTodayDay();
  if (days > 0) return tr("project_overview_handoff_in", text, days);
  if (days === 0) return tr("project_overview_handoff_today", text);
  return tr("project_overview_handoff_past", text, -days);
}

function renderProjectPeek(): void {
  const parts = projectPeekFields();
  if (!parts) return;
  // Mode follows the same state the click handlers set: no peeked project
  // means there is nothing to look inside, so the window lists the projects
  // themselves. One render, one function — the two modes differ in what they
  // draw, never in who owns the window.
  if (!peekedProjectId.value) {
    renderProjectOverview(parts);
    return;
  }
  const project = peekedProject();
  const collections = peekCollections();
  const files = peekedProjectFiles(peekedProjectId.value, collections);
  const file = selectedPeekFile(files, peekedFileId.value);

  if (parts.title) parts.title.textContent = project ? projectDisplayName(project) : tr("project_peek");
  if (parts.count) parts.count.textContent = tr("project_peek_count", files.length);

  const rows: PeekFileRow[] = [];
  for (const entry of files) {
    const current = entry.id === file?.id;
    // A developed document says so on its own row rather than appearing twice.
    const versions = entry.kind === "document" ? peekDarkroomVersions.value.get(entry.id) : undefined;
    rows.push({
      id: entry.id,
      name: peekItemName(entry),
      kindLabel: peekItemKindLabel(entry),
      current,
      darkroom:
        versions === undefined
          ? ""
          : versions > 0
            ? tr("project_peek_has_darkroom", versions)
            : tr("project_peek_has_darkroom_plain"),
    });
  }
  if (parts.list) {
    drawInto(parts.list, "projectPeek:files", h(ProjectPeekFilesView, { rows }));
    // An empty disk says so rather than showing an empty box that asks a
    // question and never answers it.
    parts.list.hidden = !files.length;
  }

  // What the pane shows depends on what was selected. A scrap without its
  // provenance is just an unattributed paragraph, which is the difference
  // between Scrapbook and a note pad. A reference can be a whole imported PDF,
  // and this window answers "where did I file it", not "read it here", so it
  // shows the opening and says plainly that it stopped.
  const preview = peekPreview(file, PEEK_REFERENCE_PREVIEW);
  if (parts.body) {
    parts.body.value = preview.body;
    parts.body.hidden = !files.length;
  }

  if (parts.provenance) {
    let note = "";
    if (file?.kind === "scrap") {
      const sourceObj =
        file.record.source && typeof file.record.source === "object"
          ? (file.record.source as { title?: unknown })
          : null;
      const source = String(file.record.sourceTitle || sourceObj?.title || "").trim();
      if (source) note = tr("project_peek_from", source);
    } else if (preview.truncated) {
      note = tr("project_peek_truncated");
    }
    parts.provenance.textContent = note;
    parts.provenance.hidden = !note;
  }
  if (parts.mount) {
    parts.mount.textContent = project ? tr("project_peek_mount", projectDisplayName(project)) : tr("mount");
    // The overview hides Mount because nothing is chosen there; coming back to a
    // disk has to hand it over again, or the one door out of read-only stays shut.
    parts.mount.hidden = false;
  }
  if (parts.all) {
    // The way back is offered only when there is somewhere to go back to: a
    // one-project portfolio has no overview worth a button.
    parts.all.textContent = tr("project_peek_all_projects");
    parts.all.hidden = projects.length <= 1;
  }
}

// The overview: every project in the order the portfolio already has them.
// Each row says what is filed, the one thing still missing, and when it is
// due -- the ten-second answer to "which one needs me today". No percentages,
// no stats row, no "recent activity": the sentence is a fact from the record
// and the date is the writer's own words.
function renderProjectOverview(parts: ProjectPeekParts): void {
  const collections = peekCollections();
  if (parts.title) parts.title.textContent = tr("project_overview");
  if (parts.count) parts.count.textContent = tr("project_overview_count", projects.length);

  const rows: ProjectOverviewRow[] = [];
  for (const project of projects) {
    // A second line: the same diamond the disk icon wears, the handoff in the
    // writer's own words, and the one thing still missing.
    const second: string[] = [];
    if (typeof projectDiskAtRisk === "function" && projectDiskAtRisk(project)) {
      second.push(tr("project_overview_risk"));
    }
    second.push(projectOverviewHandoff(project));
    const nextStep = projectOverviewNextStep(project);
    if (nextStep) second.push(nextStep);
    rows.push({
      id: project.id,
      name: projectDisplayName(project),
      items: tr("project_overview_items", projectOverviewItemCount(project.id, collections)),
      mounted: project.id === activeProjectId && isProjectMounted ? tr("project_overview_mounted") : "",
      next: second.join(" · "),
    });
  }
  if (parts.list) {
    drawInto(parts.list, "projectPeek:overview", h(ProjectOverviewView, { rows }));
    parts.list.hidden = !projects.length;
  }

  // The text area, the provenance line and the Mount button belong to looking
  // inside one disk. In the overview there is no disk chosen, so all three are
  // hidden rather than emptied — an empty box would still be a surface.
  if (parts.body) {
    parts.body.value = "";
    parts.body.hidden = true;
  }
  if (parts.provenance) {
    parts.provenance.textContent = "";
    parts.provenance.hidden = true;
  }
  if (parts.mount) parts.mount.hidden = true;
  if (parts.all) {
    parts.all.hidden = true;
    parts.all.textContent = tr("project_peek_all_projects");
  }
}

async function openProjectOverview(): Promise<void> {
  // The "still missing" sentence comes from ClioProject's model. It is loaded
  // here rather than named in the boot loader table, so the overview pays for
  // it and the boot floppy does not; the script loader loads a file only once.
  if (!window.AISystem6ClioProject && typeof loadClassicScriptOnce === "function") {
    await loadClassicScriptOnce("app/core/clio-project.js").catch(() => {});
  }
  // The two-line row is dressed by the lazy project-disks sheet, not the boot one.
  if (typeof loadStylesheetOnce === "function")
    await (loadStylesheetOnce("styles.project-disks.css") as Promise<unknown>).catch(() => {});
  peekedProjectId.value = "";
  peekedFileId.value = "";
  peekDarkroomVersions.value = new Map();
  await window.AISystem6WindowManager.openWindow("projectPeek");
  renderProjectPeek();
}

// Back to the overview. It writes no state beyond which of the two modes the
// window is showing, which is the same state openProjectPeek() writes.
function showProjectOverview(): void {
  peekedProjectId.value = "";
  peekedFileId.value = "";
  renderProjectPeek();
}

async function openProjectPeek(projectId: unknown): Promise<void> {
  const project = projects.find((item) => item.id === projectId);
  if (!project) return;
  // Mounting is the way to write; peeking never becomes it by accident.
  if (project.id === activeProjectId && isProjectMounted) {
    await window.AISystem6WindowManager.openWindow("projects");
    return;
  }
  peekedProjectId.value = project.id;
  peekedFileId.value = "";
  peekDarkroomVersions.value = new Map();
  await window.AISystem6WindowManager.openWindow("projectPeek");
  renderProjectPeek();
  // Darkroom records live one keyval entry per document and load asynchronously,
  // while this render is synchronous by design. So collect them once, after the
  // window is already showing its list, and redraw when they arrive. A disk with
  // nothing developed costs one pass over its documents and changes nothing.
  await collectPeekDarkroomMarks(project.id);
}

async function collectPeekDarkroomMarks(projectId: string): Promise<void> {
  if (typeof window.AISystem6LazyLoader?.ensureDarkroomModule !== "function") return;
  const documents = chatFiles.filter((file) => file.projectId === projectId);
  if (!documents.length) return;
  const marks = new Map<string, number>();
  try {
    await window.AISystem6LazyLoader.ensureDarkroomModule();
    for (const file of documents) {
      const record = await window.AISystem6DarkroomStore?.loadDarkroomRecord?.(projectId, String(file.id || ""));
      if (!record) continue;
      const developed =
        Boolean(String(record.negative || "").trim()) ||
        (record.settings?.layers || []).some((layer: { on?: unknown }) => layer?.on === true) ||
        (record.versions?.length || 0) > 0;
      if (developed) marks.set(String(file.id || ""), record.versions?.length || 0);
    }
  } catch {
    // A disk whose darkroom cannot be read still lists its documents. The mark
    // is extra information, never the reason the window works; a partial pass
    // keeps whatever it read, exactly as the classic map did. A pass that
    // finishes after the person moved to another disk belongs to the old one
    // and must not replace the marks the current disk collected.
    if (peekedProjectId.value === projectId) peekDarkroomVersions.value = marks;
    return;
  }
  if (peekedProjectId.value !== projectId) return;
  peekDarkroomVersions.value = marks;
  renderProjectPeek();
}

function selectPeekFile(fileId: unknown): void {
  peekedFileId.value = String(fileId || "");
  renderProjectPeek();
}

// Choosing a project in the overview looks inside it — read-only, the same
// thing openProjectPeek() does after its render. It does not mount and does not
// switch: looking is not a decision, and mounting keeps its one door.
async function selectOverviewProject(projectId: unknown): Promise<void> {
  const project = projects.find((item) => item.id === projectId);
  if (!project) return;
  peekedProjectId.value = project.id;
  peekedFileId.value = "";
  peekDarkroomVersions.value = new Map();
  renderProjectPeek();
  await collectPeekDarkroomMarks(project.id);
}

// The one door out of read-only, and it is explicit: mounting is a decision,
// never a side effect of having looked.
async function mountPeekedProject(): Promise<void> {
  const project = peekedProject();
  if (!project) return;
  // Switch first, close second. The dispatcher runs updateMenuState() between
  // calling a handler and its promise settling, so closing the window up front
  // put a menu redraw inside the mount and the switch did not land. It is also
  // the right order on its own: if mounting fails the peek is still there.
  await switchProject(project.id);
  peekedProjectId.value = "";
  window.AISystem6WindowManager.closeWindow("projectPeek");
}

function mountProjectPeekRuntime(): void {
  const parts = projectPeekFields();
  if (!parts) return;
  if (parts.root.dataset.projectPeekWired !== "true") {
    parts.root.dataset.projectPeekWired = "true";
    parts.list?.addEventListener("click", (event) => {
      // Project rows and file rows share the one list element, so the project
      // check comes first: a row carries exactly one of the two data-attributes.
      const projectRow = (event.target as Element | null)?.closest<HTMLElement>("[data-peek-project]");
      if (projectRow) {
        selectOverviewProject(projectRow.dataset.peekProject);
        return;
      }
      const row = (event.target as Element | null)?.closest<HTMLElement>("[data-peek-file]");
      if (row) selectPeekFile(row.dataset.peekFile);
    });
    // The All Projects button lives in the button row, outside the list, so it
    // needs its own listener — inside the same guard, so it is wired once.
    parts.root.addEventListener("click", (event) => {
      if ((event.target as Element | null)?.closest("#project-peek-all")) showProjectOverview();
    });
  }
  renderProjectPeek();
}

// projectPeek's markup used to live in index.html, downloaded by every boot for
// a window this module already loads on demand. Built here at install, before
// anything below queries its own elements. window.AISystem6WindowManager.openWindow() installs the grow box.
function buildProjectPeekWindow(): void {
  if (typeof document === "undefined") return;
  if (document.querySelector('[data-window="projectPeek"]')) return;
  window.AISystem6ApplicationShell?.createWindow({
    windowName: "projectPeek",
    windowClass: "project-peek-window",
    labelledBy: "project-peek-title",
    title: "Project Peek",
    statusClass: "compact-status-bar",
    statusHtml: `<span class="status-bar-leading" id="project-peek-count">0 items</span>
          <span class="status-bar-trailing" data-i18n="read_only">Read only</span>`,
    paneClass: "project-peek-pane",
    paneHtml: `
          <ul class="project-peek-list" id="project-peek-list" hidden></ul>
          <p class="hint project-peek-provenance" id="project-peek-provenance" hidden></p>
          <textarea id="project-peek-body" class="project-peek-body" rows="8" readonly hidden></textarea>
          <div class="button-row">
            <button class="btn" type="button" id="project-peek-all">All Projects</button>
            <span class="spacer"></span>
            <button class="btn default" type="button" id="project-peek-mount" data-action="project-peek-mount">Mount</button>
          </div>`,
  });
}

const projectPeekWindow = {
  openProjectOverview,
  showProjectOverview,
  openProjectPeek,
  collectPeekDarkroomMarks,
  selectPeekFile,
  selectOverviewProject,
  mountPeekedProject,
  mountProjectPeekRuntime,
  renderProjectPeek,
} as const;

export function installProjectPeekWindow(): void {
  buildProjectPeekWindow();
  Object.assign(window, projectPeekWindow);
  // The window's command arrives with the module, exactly as the classic
  // registration did at module eval; its availability reads the window's state.
  window.AISystem6Runtime?.registerApplication({
    id: "projectPeek",
    windowName: "projectPeek",
    mount: () => mountProjectPeekRuntime(),
    restore: () => mountProjectPeekRuntime(),
    commands: {
      "project-peek-mount": { handler: () => mountPeekedProject(), isAvailable: () => !!peekedProject() },
    },
  });
}
