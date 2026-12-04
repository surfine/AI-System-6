import { applyLanguage, projectCdItems, projectDisplayName, projects, draftSectionSelectEl, outlineContentEl } from "../../../../app.ts";
import { tr } from "../../../core/config.ts";
import { ensureMarkdownSectionIds } from "../../../core/markdown.ts";
import { setStatus } from "../../../core/persistence-status.ts";
import { registerEditHistory, updateMenuState } from "../../../core/window-manager.ts";
import { projectHandDateDay, renderProjectDiskDesktopIcons } from "../../../features/project-disk.ts";
import { holdForComposition } from "../../composition.ts";
import {
  CLIO_PROJECT_COLUMN_GAP,
  CLIO_PROJECT_MARGIN,
  CLIO_PROJECT_OWN_INDENT,
  CLIO_PROJECT_PILE_ID,
  CLIO_PROJECT_ROW_GAP,
  CLIO_PROJECT_SIZES,
  type ClioProjectColumn,
  type ClioProjectEditHistory,
  type ClioProjectHistorySnapshot,
  type ClioProjectLayout,
  type ClioProjectModelApi,
  type ClioProjectPosition,
  clioProjectActive,
  clioProjectColumns,
  clioProjectConnector,
  clioProjectDayKey,
  clioProjectFactText,
  clioProjectFilesFor,
  clioProjectHandoffText,
  clioProjectHanger,
  clioProjectHistories,
  clioProjectLocale,
  clioProjectNodeTitle,
  clioProjectOutlineFor,
  clioProjectShortDate,
  clioProjectSizeOf,
  clioProjectWritingDays,
} from "./model.ts";

// @ts-check
// Feature module: ClioProject 项目表 — the window half of the plan.
//
// The model half lives in app/core/clio-project.js and is the authority on
// what this window may show and keep. The plan is DERIVED: nodes and arrows
// are computed from the route and the Outline on every render, exactly the
// way the outline tree is derived from Markdown. Only the writer's decisions
// persist — ticks, typed dates, notes, the tasks they hang, and their answer to
// the one first-open question — and they live on the project record itself
// (`project.clioProject`), so they travel with the disk through backups.
//
// Two views of one model, switched from the menu bar's View menu the way
// MacProject moved between its charts (decided 2026-08-21):
//
// - **Plan.** The route runs left to right. Route stops are milestones
//   (rounded, MacProject's own legend); sections and the writer's tasks are
//   tasks (square). Sections fan out of Section Drafts and rejoin at the
//   manuscript. Finished work folds into the done pile at the far left, so the
//   picture starts where the project actually is, and unticking something
//   brings it back out of the pile. Bold — border, line, type — is the whole
//   vocabulary for 「卡住交付的链」/ "the chain blocking the handoff", which is
//   not a critical path and must not be called one.
// - **All Disks.** A read-only month calendar: every disk's handoff date, the
//   days a disc was burned, and the days the writer's word count changed.
//   Dates move in the plan, never on the calendar.
//
// One click selects and double-click opens, like every other object on this
// desk. Editing lives in one Get Info pane beside the diagram instead of an
// input on every card.
//
// Layout is automatic. A nudge (dragging a card) is a session-local courtesy,
// deliberately not persisted: the diagram is derived, and a stored geometry
// would be a second copy waiting to go stale. Reset Layout clears the nudges.
//
// Contract: tests/features/clio-project-window.test.mjs

function installClioProjectWindow() {
  if (typeof document === "undefined") return;
  if (document.querySelector('[data-window="clioProject"]')) return;
  window.AISystem6ApplicationShell.createWindow({
    windowName: "clioProject",
    windowClass: "clio-project-window",
    labelledBy: "clio-project-title",
    // Naming law: ClioProject stays untranslated in both languages, like
    // ClioTalk. No titleKey on purpose — there is nothing to translate. The
    // disk's name is added after it, the way a document window names its file.
    title: "ClioProject",
    statusClass: "compact-status-bar",
    statusHtml: `<span class="status-bar-leading clio-project-status" id="clio-project-status"></span>`,
    paneClass: "clio-project-pane",
    paneHtml: `
          <div class="clio-project-plan" id="clio-project-plan">
            <div class="clio-project-canvas-scroll" id="clio-project-canvas-scroll">
              <div class="clio-project-canvas" id="clio-project-canvas">
                <svg class="clio-project-edges" id="clio-project-edges" aria-hidden="true" focusable="false"></svg>
              </div>
            </div>
            <aside class="clio-project-info" id="clio-project-info" aria-live="polite"></aside>
          </div>
          <div class="clio-project-calendar" id="clio-project-calendar" hidden></div>
          <div class="clio-project-sheet" id="clio-project-sheet" role="dialog" aria-modal="true" aria-labelledby="clio-project-sheet-title" hidden></div>`,
  });
  if (typeof applyLanguage === "function") applyLanguage();
}

// ClioProject is a lazy application, so its menus arrive with it, the way
// ClioChart's do: the boot shell does not carry the rows of a window that is
// not open. View switches the two charts of one model, the way MacProject's
// View menu did; Plan acts on the selected card. The vocabulary (menu,
// menuItem, menuSeparator, editWithSelection) is menus.js's, and a bare
// context such as a module contract has none of it, so it is guarded.
const CLIO_PROJECT_MENUS =
  typeof window.menu === "function" && typeof window.menuItem === "function"
    ? [
        window.menu("file", "menu_file", [window.menuItem("close-active-window", "close", "close-window")]),
        window.menu("edit", "menu_edit", window.editWithSelection),
        window.menu("view", "menu_view", [
          window.menuItem("clio-project-view-plan", "clio_project_plan_view", "", { dataset: { clioProjectView: "plan" } }),
          window.menuItem("clio-project-view-calendar", "clio_project_calendar_view", "", {
            dataset: { clioProjectView: "calendar" },
          }),
        ]),
        window.menu("plan", "menu_plan", [
          window.menuItem("clio-project-add-task", "clio_project_add_task"),
          window.menuItem("clio-project-mark-done", "clio_project_mark_done_command"),
          window.menuItem("clio-project-open-node", "clio_project_open_node"),
          window.menuSeparator,
          window.menuItem("clio-project-report-slides", "clio_project_report_slides"),
          window.menuItem("clio-project-timeline-chart", "clio_project_timeline_chart"),
          window.menuSeparator,
          window.menuItem("clio-project-reset-layout", "clio_project_reset_layout"),
        ]),
      ]
    : null;

export type ClioProjectViewMode = "plan" | "calendar";

export type ClioProjectEditableField = "title" | "date" | "note";

export interface ClioProjectNudge {
  dx: number;
  dy: number;
}

export interface ClioProjectWindowParts {
  root: HTMLElement;
  title: HTMLElement | null;
  status: HTMLElement | null;
  plan: HTMLElement | null;
  scroll: HTMLElement | null;
  canvas: HTMLElement;
  edges: SVGSVGElement | null;
  info: HTMLElement | null;
  calendar: HTMLElement | null;
  sheet: HTMLElement | null;
}

export interface ClioProjectRemovedTask {
  task: ClioProjectOwnTask;
  index: number;
}

export type ClioProjectRecordInput = ClioProjectRecord | Partial<ClioProjectRecord> | Record<string, unknown>;

export type ClioProjectRecordChange = (record: ClioProjectRecord, now: string) => ClioProjectRecord;

export type ClioProjectCalendarEventKind = "handoff" | "burn" | "wrote";

export interface ClioProjectCalendarEvent {
  kind: ClioProjectCalendarEventKind;
  text: string;
}

export interface ClioProjectCalendarUnreadEntry {
  handoff: string;
  name: string;
}

export interface ClioProjectDragState {
  card: HTMLElement;
  id: string;
  startX: number;
  startY: number;
  base: ClioProjectNudge;
  moved: boolean;
  pointerId: number;
}

export interface ClioProjectTimelineNode {
  id: string;
  label: string;
  quote: string;
  head: boolean;
}

export interface ClioProjectDiagramOrigin {
  app: "clioProject";
  fileId: string;
  rev: string;
}

export interface ClioProjectTimelineDiagram {
  kind: "timeline";
  title: string;
  nodes: ClioProjectTimelineNode[];
  edges: never[];
  groups: never[];
  origin?: ClioProjectDiagramOrigin;
}

export interface ClioProjectWindowApi {
  readonly timelineDiagram: (project: ProjectRecord | null | undefined) => ClioProjectTimelineDiagram | null;
  readonly attach: () => void;
  readonly render: () => void;
  readonly resetLayout: () => void;
  readonly currentView: () => ClioProjectViewMode;
}

interface ClioProjectEditHistoryFactory {
  createEditHistory(options: {
    read: () => ClioProjectHistorySnapshot;
    write: (snapshot: ClioProjectHistorySnapshot) => void;
    limit?: number;
  }): ClioProjectEditHistory;
}

interface ClioProjectEditEmbedsApi {
  contentRev(value: unknown): string;
  embedMarkdown(options: {
    kind: "diagram";
    alt: string;
    svg: string;
    data: ClioProjectTimelineDiagram;
    source: ClioProjectDiagramOrigin;
  }): string;
}

interface ClioProjectClioDiagramApi {
  layout(diagram: ClioProjectTimelineDiagram): unknown;
  svg(layout: unknown, theme?: { paper?: string }, options?: { fit?: boolean }): string;
  load(
    diagram: ClioProjectTimelineDiagram,
    options?: { temporary?: boolean; source?: { label: string; text: string } },
  ): void;
}

interface ClioProjectClioStageApi {
  confirmDiscard?: () => Promise<boolean>;
  open?: (options: { title: string; sourceKind: string; temporary: boolean; markdown: string }) => Promise<unknown>;
}

interface ClioProjectClioChartApi {
  showDiagramMode?: () => void;
}

// Where a card sits after the writer pushed it. Session-local on purpose.
const clioProjectNudges = new Map<string, ClioProjectNudge>();

let clioProjectParts: ClioProjectWindowParts | null = null;

let clioProjectWired = false;

let clioProjectSelected = "";

let clioProjectView: ClioProjectViewMode = "plan";

let clioProjectCalendarMonth: Date | null = null;

let clioProjectLastRemoved: ClioProjectRemovedTask | null = null;

let clioProjectFirstLookShownFor = "";

function clioProjectFields(): ClioProjectWindowParts | null {
  if (clioProjectParts?.canvas?.isConnected) return clioProjectParts;
  const root = document.querySelector<HTMLElement>('[data-window="clioProject"]');
  if (!root) return null;
  const canvas = root.querySelector<HTMLElement>("#clio-project-canvas");
  if (!canvas) return null;
  clioProjectParts = {
    root,
    title: root.querySelector<HTMLElement>("#clio-project-title"),
    status: root.querySelector<HTMLElement>("#clio-project-status"),
    plan: root.querySelector<HTMLElement>("#clio-project-plan"),
    scroll: root.querySelector<HTMLElement>("#clio-project-canvas-scroll"),
    canvas,
    edges: root.querySelector<SVGSVGElement>("#clio-project-edges"),
    info: root.querySelector<HTMLElement>("#clio-project-info"),
    calendar: root.querySelector<HTMLElement>("#clio-project-calendar"),
    sheet: root.querySelector<HTMLElement>("#clio-project-sheet"),
  };
  return clioProjectParts;
}

function clioProjectModel(): ClioProjectModelApi {
  return window.AISystem6ClioProject as unknown as ClioProjectModelApi;
}

function clioProjectEditEmbeds(): ClioProjectEditEmbedsApi | undefined {
  return window.AISystem6EditEmbeds as unknown as ClioProjectEditEmbedsApi | undefined;
}

function clioProjectClioDiagram(): ClioProjectClioDiagramApi | undefined {
  return window.AISystem6ClioDiagram as unknown as ClioProjectClioDiagramApi | undefined;
}

function clioProjectClioStage(): ClioProjectClioStageApi | undefined {
  return window.AISystem6ClioStage as unknown as ClioProjectClioStageApi | undefined;
}

function clioProjectClioChart(): ClioProjectClioChartApi | undefined {
  return window.AISystem6ClioChart as unknown as ClioProjectClioChartApi | undefined;
}

function clioProjectRecordFor(project: ProjectRecord | null | undefined): ClioProjectRecord {
  return clioProjectModel().normalizeClioProjectRecord(project?.clioProject || {});
}

function clioProjectPlanFor(project: ProjectRecord | null | undefined): ClioProjectPlan {
  return clioProjectModel().clioProjectPlan(clioProjectRecordFor(project), clioProjectOutlineFor(project));
}

function clioProjectEvidenceFor(project: ProjectRecord | null | undefined): ClioProjectEvidence {
  return clioProjectModel().clioProjectEvidence({
    project: project ?? null,
    outline: clioProjectOutlineFor(project),
    files: clioProjectFilesFor(project),
    cdItems: typeof projectCdItems !== "undefined" ? projectCdItems : [],
  });
}

// The one write path. Prunes against the freshly derived plan on the way out,
// so a deleted section's tick cannot live in storage forever and a task whose
// section went re-hangs instead of vanishing, then saves the desk: the record
// rides inside the project, never in a store of its own.

function writeClioProjectRecord(project: ProjectRecord, next: ClioProjectRecordInput): void {
  const model = clioProjectModel();
  project.clioProject = model.pruneClioProjectRecord(next, clioProjectPlanFor(project));
  project.updatedAt = new Date().toISOString();
  window.AISystem6DeskState.saveDeskState();
  renderClioProject();
  // The desktop disk's risk mark reads these dates; redraw it now rather
  // than on the next unrelated desk render.
  if (typeof renderProjectDiskDesktopIcons === "function") renderProjectDiskDesktopIcons();
}

function clioProjectHistory(project: ProjectRecord | null = clioProjectActive()): ClioProjectEditHistory | null {
  if (!project?.id) return null;
  if (!clioProjectHistories.has(project.id)) {
    const historyFactory = window.AISystem6EditHistory as unknown as ClioProjectEditHistoryFactory;
    clioProjectHistories.set(
      project.id,
      historyFactory.createEditHistory({
        read: () => JSON.stringify(project.clioProject || {}),
        write: (snapshot) => {
          clioProjectLastRemoved = null;
          writeClioProjectRecord(project, JSON.parse(snapshot) as ClioProjectRecordInput);
        },
        limit: 100,
      }),
    );
  }
  return clioProjectHistories.get(project.id) ?? null;
}

function commitClioProject(change: ClioProjectRecordChange, label = "edit_step_change"): void {
  const project = clioProjectActive();
  if (!project) return;
  clioProjectHistory(project)?.change(label, () =>
    writeClioProjectRecord(project, change(clioProjectRecordFor(project), new Date().toISOString())),
  );
}

function clioProjectLayout(plan: ClioProjectPlan): ClioProjectLayout {
  const positions = new Map<string, ClioProjectPosition>();
  const columns = clioProjectColumns(plan);
  const heightOf = (column: ClioProjectColumn): number =>
    column.items.reduce(
      (sum, id, index) => sum + clioProjectSizeOf(plan, id).h + (index ? CLIO_PROJECT_ROW_GAP : 0),
      0,
    );
  const tallest = Math.max(
    CLIO_PROJECT_SIZES.stop.h,
    ...columns.map((column) =>
      // A stop sits ON the spine and its tasks hang below, so it needs twice its
      // hanging height; a fan is centred, so it needs only its own.
      column.kind === "fan" ? heightOf(column) : 2 * heightOf(column) - CLIO_PROJECT_SIZES.stop.h,
    ),
  );
  const spine = CLIO_PROJECT_MARGIN + tallest / 2;

  let x = CLIO_PROJECT_MARGIN;
  columns.forEach((column) => {
    const width = Math.max(...column.items.map((id) => clioProjectSizeOf(plan, id).w));
    let y =
      column.kind === "fan"
        ? spine - heightOf(column) / 2
        : spine - clioProjectSizeOf(plan, column.items[0] ?? "").h / 2;
    column.items.forEach((id, index) => {
      const size = clioProjectSizeOf(plan, id);
      const hangs = (index > 0 && column.kind !== "fan") || plan.nodes.find((node) => node.id === id)?.kind === "own";
      positions.set(id, {
        x: x + (hangs ? CLIO_PROJECT_OWN_INDENT : 0),
        y,
        w: size.w - (hangs ? CLIO_PROJECT_OWN_INDENT : 0),
        h: size.h,
      });
      y += size.h + CLIO_PROJECT_ROW_GAP;
    });
    x += width + CLIO_PROJECT_COLUMN_GAP;
  });

  positions.forEach((position, id) => {
    const nudge = clioProjectNudges.get(id);
    if (!nudge) return;
    position.x = Math.max(0, position.x + nudge.dx);
    position.y = Math.max(0, position.y + nudge.dy);
  });
  return { positions, columns };
}

// ---- Render ---------------------------------------------------------------

function renderClioProject(): void {
  const parts = clioProjectFields();
  if (!parts) return;
  const project = clioProjectActive();
  if (parts.title) {
    parts.title.textContent =
      project && typeof projectDisplayName === "function"
        ? `ClioProject — ${projectDisplayName(project)}`
        : "ClioProject";
  }
  if (parts.plan) parts.plan.hidden = clioProjectView !== "plan";
  if (parts.calendar) parts.calendar.hidden = clioProjectView !== "calendar";
  if (clioProjectView === "calendar") {
    if (parts.sheet) parts.sheet.hidden = true;
    renderClioProjectCalendar(parts);
    return;
  }
  if (!project) {
    if (parts.status) parts.status.textContent = tr("no_project_mounted");
    parts.canvas.querySelectorAll(".clio-project-node").forEach((node) => {
      node.remove();
    });
    parts.edges?.replaceChildren();
    parts.info?.replaceChildren();
    if (parts.sheet) parts.sheet.hidden = true;
    return;
  }

  const model = clioProjectModel();
  const plan = clioProjectPlanFor(project);
  const chain = model.clioProjectBlockingChain(plan);
  const evidence = clioProjectEvidenceFor(project);
  const layout = clioProjectLayout(plan);
  const visible = [...layout.positions.keys()];
  if (!visible.includes(clioProjectSelected)) clioProjectSelected = chain[0] || visible[0] || "";

  renderClioProjectCanvas(parts, plan, layout, new Set(chain), evidence);
  renderClioProjectInfo(parts, plan, evidence);
  renderClioProjectStatus(parts, plan, chain);
  maybeAskClioProjectFirstLook(parts, project, plan, evidence);
}

function renderClioProjectEdges(
  parts: ClioProjectWindowParts,
  plan: ClioProjectPlan,
  layout: ClioProjectLayout,
  chainSet: Set<string>,
): void {
  if (!parts.edges) return;
  const { positions, columns } = layout;
  const svgNS = "http://www.w3.org/2000/svg";
  let width = 0;
  let height = 0;
  positions.forEach((position) => {
    width = Math.max(width, position.x + position.w);
    height = Math.max(height, position.y + position.h);
  });
  width += CLIO_PROJECT_MARGIN;
  height += CLIO_PROJECT_MARGIN;
  parts.edges.setAttribute("viewBox", `0 0 ${width} ${height}`);
  parts.edges.setAttribute("width", String(width));
  parts.edges.setAttribute("height", String(height));
  parts.canvas.style.setProperty("--clio-project-canvas-w", `${width}px`);
  parts.canvas.style.setProperty("--clio-project-canvas-h", `${height}px`);

  const paths: SVGPathElement[] = [];
  const draw = (d: string, className: string): void => {
    const path = document.createElementNS(svgNS, "path");
    path.setAttribute("d", d);
    if (className) path.setAttribute("class", className);
    paths.push(path);
  };
  for (let index = 1; index < columns.length; index += 1) {
    const prevColumn = columns[index - 1];
    const currColumn = columns[index];
    if (!prevColumn || !currColumn) continue;
    prevColumn.head.forEach((fromId) => {
      currColumn.head.forEach((toId) => {
        const from = positions.get(fromId);
        const to = positions.get(toId);
        if (!from || !to) return;
        draw(clioProjectConnector(from, to), chainSet.has(fromId) && chainSet.has(toId) ? "is-blocking" : "");
      });
    });
  }
  plan.nodes
    .filter((node) => node.kind === "own" && positions.has(node.id))
    .forEach((node) => {
      const parent = positions.get(node.parent) || positions.get(CLIO_PROJECT_PILE_ID);
      const taskPosition = positions.get(node.id);
      if (parent && taskPosition) draw(clioProjectHanger(parent, taskPosition), "is-hung");
    });
  parts.edges.replaceChildren(...paths);
}

function renderClioProjectCanvas(
  parts: ClioProjectWindowParts,
  plan: ClioProjectPlan,
  layout: ClioProjectLayout,
  chainSet: Set<string>,
  evidence: ClioProjectEvidence,
): void {
  const focusedId = document.activeElement?.closest?.<HTMLElement>(".clio-project-node")?.dataset.nodeId || "";
  renderClioProjectEdges(parts, plan, layout, chainSet);
  parts.canvas.querySelectorAll(".clio-project-node").forEach((node) => {
    node.remove();
  });

  const done = plan.nodes.filter((node) => node.done);
  layout.positions.forEach((position, id) => {
    const card = document.createElement("div");
    card.dataset.nodeId = id;
    card.tabIndex = id === clioProjectSelected ? 0 : -1;
    card.setAttribute("role", "button");
    card.style.setProperty("--clio-project-x", `${position.x}px`);
    card.style.setProperty("--clio-project-y", `${position.y}px`);
    card.style.setProperty("--clio-project-w", `${position.w}px`);
    if (id === clioProjectSelected) card.classList.add("is-selected");
    card.setAttribute("aria-pressed", String(id === clioProjectSelected));

    if (id === CLIO_PROJECT_PILE_ID) {
      card.className = `clio-project-node clio-project-pile${id === clioProjectSelected ? " is-selected" : ""}`;
      const stops = done.filter((node) => node.kind === "stop").length;
      const title = document.createElement("span");
      title.className = "clio-project-node-title";
      title.textContent = tr("clio_project_done_pile", done.length);
      const meta = document.createElement("span");
      meta.className = "clio-project-node-meta";
      meta.textContent = tr("clio_project_done_pile_detail", stops, done.length - stops);
      card.setAttribute("aria-label", tr("clio_project_done_pile", done.length));
      card.append(title, meta);
      parts.canvas.append(card);
      return;
    }

    const node = plan.nodes.find((candidate) => candidate.id === id);
    if (!node) return;
    card.className = `clio-project-node is-${node.kind === "stop" ? "milestone" : node.kind === "own" ? "own" : "task"}`;
    if (chainSet.has(id)) card.classList.add("is-blocking");
    if (id === clioProjectSelected) card.classList.add("is-selected");
    if (!node.addressable) card.classList.add("is-pending");

    const check = document.createElement("input");
    check.type = "checkbox";
    check.checked = node.done;
    // A pending node keeps its real disabled state (the dotted card is the
    // grey hatching), and carries the shared one-tap reason the hit-test reads
    // so a tap on an untickable section answers instead of doing nothing.
    check.disabled = !node.addressable;
    if (!node.addressable) check.dataset.balloonHelpDisabled = "clio_project_fact_awaiting_stamp";
    else delete check.dataset.balloonHelpDisabled;
    check.tabIndex = -1;
    check.dataset.clioProjectDone = node.id;
    check.setAttribute("aria-label", tr("clio_project_mark_done", clioProjectNodeTitle(node)));

    const title = document.createElement("span");
    title.className = "clio-project-node-title";
    title.textContent = clioProjectNodeTitle(node);
    card.append(check, title);

    const fact = node.kind === "own" ? null : (evidence[node.id] || [])[0];
    if (fact || node.date) {
      const meta = document.createElement("span");
      meta.className = "clio-project-node-meta";
      if (fact) {
        const words = document.createElement("span");
        words.textContent = clioProjectFactText(fact);
        meta.append(words);
      }
      if (node.date) {
        const date = document.createElement("span");
        date.className = "clio-project-node-date";
        date.textContent = node.date;
        meta.append(date);
      }
      card.append(meta);
    }
    card.setAttribute(
      "aria-label",
      [clioProjectNodeTitle(node), fact ? clioProjectFactText(fact) : "", node.date].filter(Boolean).join(", "),
    );
    parts.canvas.append(card);
  });

  const focusTarget = focusedId
    ? parts.canvas.querySelector<HTMLElement>(`[data-node-id="${CSS.escape(focusedId)}"]`)
    : null;
  if (focusTarget) focusTarget.focus({ preventScroll: true });
}

function clioProjectLabeledField(labelKey: string, control: HTMLElement): HTMLLabelElement {
  const label = document.createElement("label");
  label.className = "clio-project-field";
  const text = document.createElement("span");
  text.textContent = tr(labelKey);
  label.append(text, control);
  return label;
}

function clioProjectButton(labelKey: string, action: string, extraClass = ""): HTMLButtonElement {
  const button = document.createElement("button");
  button.type = "button";
  button.className = `btn${extraClass ? ` ${extraClass}` : ""}`;
  button.dataset.clioProjectAction = action;
  button.textContent = tr(labelKey);
  return button;
}

// Get Info: the one place a node is edited. It shows what the record knows,
// the writer's date and note, and the two things you can do from here.

function renderClioProjectInfo(
  parts: ClioProjectWindowParts,
  plan: ClioProjectPlan,
  evidence: ClioProjectEvidence,
): void {
  const info = parts.info;
  if (!info) return;
  // A Get Info field mid-composition keeps its element (template §4).
  if (holdForComposition(info, renderClioProject)) return;
  info.replaceChildren();
  const head = document.createElement("div");
  head.className = "clio-project-info-head";
  const kind = document.createElement("div");
  kind.className = "clio-project-info-kind";
  const body = document.createElement("div");
  body.className = "clio-project-info-body";
  const foot = document.createElement("div");
  foot.className = "clio-project-info-foot";

  if (clioProjectSelected === CLIO_PROJECT_PILE_ID) {
    kind.textContent = tr("clio_project_done_pile", plan.nodes.filter((node) => node.done).length);
    const title = document.createElement("div");
    title.className = "clio-project-info-title";
    title.textContent = tr("clio_project_done_pile_title");
    head.append(kind, title);
    const list = document.createElement("ul");
    list.className = "clio-project-done-list";
    plan.nodes
      .filter((node) => node.done)
      .forEach((node) => {
        const row = document.createElement("li");
        const label = document.createElement("label");
        const check = document.createElement("input");
        check.type = "checkbox";
        check.checked = true;
        check.dataset.clioProjectDone = node.id;
        const name = document.createElement("span");
        name.textContent = clioProjectNodeTitle(node);
        label.append(check, name);
        row.append(label);
        list.append(row);
      });
    const hint = document.createElement("p");
    hint.className = "clio-project-info-hint";
    hint.textContent = tr("clio_project_done_pile_hint");
    body.append(list, hint);
    info.append(head, body);
    return;
  }

  const node = plan.nodes.find((candidate) => candidate.id === clioProjectSelected);
  if (!node) return;
  kind.textContent = tr(`clio_project_kind_${node.kind}`);
  head.append(kind);
  if (node.kind === "own") {
    const title = document.createElement("input");
    title.type = "text";
    title.id = "clio-project-task-title";
    title.className = "clio-project-info-title-field";
    title.value = node.title;
    title.dataset.clioProjectField = "title";
    head.append(clioProjectLabeledField("clio_project_task_title_label", title));
  } else {
    const title = document.createElement("div");
    title.className = "clio-project-info-title";
    title.textContent = clioProjectNodeTitle(node);
    head.append(title);
  }

  const facts = document.createElement("ul");
  facts.className = "clio-project-facts";
  const lines = (evidence[node.id] || []).map(clioProjectFactText);
  if (node.kind === "own") {
    const parent = plan.nodes.find((candidate) => candidate.id === node.parent);
    lines.push(tr("clio_project_hung_from", clioProjectNodeTitle(parent)));
    if (node.orphanedFrom) lines.push(tr("clio_project_orphaned_from", node.orphanedFrom));
  }
  if (!lines.length) lines.push(tr("clio_project_fact_none"));
  lines.forEach((line) => {
    const item = document.createElement("li");
    item.textContent = line;
    facts.append(item);
  });
  body.append(facts);

  if (node.addressable) {
    const date = document.createElement("input");
    date.type = "text";
    date.id = "clio-project-date";
    date.value = node.date;
    date.placeholder = tr("clio_project_date_placeholder");
    date.dataset.clioProjectField = "date";
    const note = document.createElement("textarea");
    note.id = "clio-project-note";
    note.rows = 2;
    note.value = node.note;
    note.dataset.clioProjectField = "note";
    body.append(
      clioProjectLabeledField("clio_project_date_label", date),
      clioProjectLabeledField("clio_project_note_label", note),
    );
  }

  if (node.kind === "own") foot.append(clioProjectButton("clio_project_remove_task", "remove"));
  else if (node.addressable) foot.append(clioProjectButton("clio_project_add_task", "add"));
  foot.append(clioProjectButton("clio_project_open_node", "open", "default"));
  info.append(head, body, foot);
}

function renderClioProjectStatus(parts: ClioProjectWindowParts, plan: ClioProjectPlan, chain: string[]): void {
  const status = parts.status;
  if (!status) return;
  status.replaceChildren();
  /** @param {string} text @param {string} [className] */
  const add = (text: string, className = ""): HTMLSpanElement => {
    const span = document.createElement("span");
    if (className) span.className = className;
    span.textContent = text;
    status.append(span);
    return span;
  };
  if (chain.length) {
    add(tr("clio_project_chain", chain.length), "is-blocking");
    const next = plan.nodes.find((node) => node.id === chain[0]);
    add(tr("clio_project_status_next", clioProjectNodeTitle(next)));
  } else {
    add(tr("clio_project_chain_clear"));
  }
  const handoff = plan.nodes.find((node) => node.id === clioProjectModel().CLIO_PROJECT_HANDOFF_ID);
  add(clioProjectHandoffText(handoff?.date || ""));

  if (clioProjectLastRemoved) {
    const undo = document.createElement("button");
    undo.type = "button";
    undo.className = "btn details-bar-button status-bar-trailing";
    undo.dataset.clioProjectAction = "undo-remove";
    undo.textContent = tr("clio_project_undo");
    add(tr("clio_project_removed", clioProjectLastRemoved.task.title), "status-bar-trailing");
    status.append(undo);
  }
}

// ---- The first-open question (asked once) ----------------------------------
//
// A project that was already under way when ClioProject arrived would open
// with every box empty and a chain the length of the route. So the first time
// a plan with no decisions in it opens, the record's evidence is offered as a
// list the writer ticks from. Nothing is ticked until they answer, and either
// answer — including "none" — is remembered so the question never returns.

function maybeAskClioProjectFirstLook(
  parts: ClioProjectWindowParts,
  project: ProjectRecord,
  plan: ClioProjectPlan,
  evidence: ClioProjectEvidence,
): void {
  const model = clioProjectModel();
  const sheet = parts.sheet;
  if (!sheet) return;
  if (!model.clioProjectRecordIsUntouched(project.clioProject || {})) {
    sheet.hidden = true;
    return;
  }
  const proposed = model.clioProjectEvidencedDone(plan, evidence);
  if (!proposed.length) {
    sheet.hidden = true;
    return;
  }
  // Rebuilt only when what it proposes changes (a section just got its stamp),
  // so a re-render never resets the boxes the writer already unticked.
  const shownFor = `${project.id}|${proposed.join(",")}`;
  if (!sheet.hidden && clioProjectFirstLookShownFor === shownFor) return;
  clioProjectFirstLookShownFor = shownFor;

  sheet.replaceChildren();
  const panel = document.createElement("div");
  panel.className = "clio-project-sheet-panel";
  const title = document.createElement("h2");
  title.id = "clio-project-sheet-title";
  title.textContent = tr("clio_project_first_look_title");
  const lede = document.createElement("p");
  lede.textContent = tr("clio_project_first_look_body");
  const list = document.createElement("ul");
  list.className = "clio-project-sheet-list";
  proposed.forEach((id) => {
    const node = plan.nodes.find((candidate) => candidate.id === id);
    const row = document.createElement("li");
    const label = document.createElement("label");
    const check = document.createElement("input");
    check.type = "checkbox";
    check.checked = true;
    check.value = id;
    const name = document.createElement("b");
    name.textContent = clioProjectNodeTitle(node);
    const fact = document.createElement("span");
    fact.textContent = (evidence[id] || []).map(clioProjectFactText).join(" · ");
    label.append(check, name, fact);
    row.append(label);
    list.append(row);
  });
  const buttons = document.createElement("div");
  buttons.className = "clio-project-sheet-buttons";
  buttons.append(
    clioProjectButton("clio_project_first_look_skip", "first-look-skip"),
    clioProjectButton("clio_project_first_look_apply", "first-look-apply", "default"),
  );
  panel.append(title, lede, list, buttons);
  sheet.append(panel);
  sheet.hidden = false;
  requestAnimationFrame(() => sheet.querySelector<HTMLElement>(".btn.default")?.focus());
}

function answerClioProjectFirstLook(apply: boolean): void {
  const parts = clioProjectFields();
  if (!parts?.sheet) return;
  const ids = apply
    ? [...parts.sheet.querySelectorAll<HTMLInputElement>('input[type="checkbox"]:checked')].map((input) => input.value)
    : [];
  parts.sheet.hidden = true;
  commitClioProject((record, now) => clioProjectModel().answerClioProjectFirstLook(record, ids, now));
}

function renderClioProjectCalendar(parts: ClioProjectWindowParts): void {
  const root = parts.calendar;
  if (!root) return;
  const today = new Date();
  if (!clioProjectCalendarMonth) clioProjectCalendarMonth = new Date(today.getFullYear(), today.getMonth(), 1);
  const month = clioProjectCalendarMonth;
  const locale = clioProjectLocale();
  const disks = (typeof projects !== "undefined" ? projects : []).filter((project): project is ProjectRecord =>
    Boolean(project && !project.archived),
  );
  const events = new Map<string, ClioProjectCalendarEvent[]>();
  const addEvent = (key: string, event: ClioProjectCalendarEvent): void => {
    let list = events.get(key);
    if (!list) {
      list = [];
      events.set(key, list);
    }
    list.push(event);
  };

  const unread: ClioProjectCalendarUnreadEntry[] = [];
  let dated = 0;
  disks.forEach((project) => {
    const name = typeof projectDisplayName === "function" ? projectDisplayName(project) : String(project.name || "");
    const handoff = String(project.clioProject?.tasks?.projectCd?.date || "");
    if (handoff) {
      const day = projectHandDateDay(handoff);
      if (day === null) unread.push({ handoff, name });
      else {
        dated += 1;
        const at = new Date(day * 864e5);
        addEvent(clioProjectDayKey(new Date(at.getUTCFullYear(), at.getUTCMonth(), at.getUTCDate())), {
          kind: "handoff",
          text: tr("clio_project_calendar_handoff", name),
        });
      }
    }
    clioProjectWritingDays(project).forEach((key) => {
      addEvent(key, { kind: "wrote", text: name });
    });
  });
  const cdItems: readonly Record<string, unknown>[] = typeof projectCdItems !== "undefined" ? projectCdItems : [];
  cdItems.forEach((item) => {
    const project = disks.find((candidate) => candidate.id === item?.projectId);
    const at = Date.parse(String(item?.createdAt || item?.burnedAt || ""));
    if (!project || !Number.isFinite(at)) return;
    const name = typeof projectDisplayName === "function" ? projectDisplayName(project) : String(project.name || "");
    addEvent(clioProjectDayKey(new Date(at)), { kind: "burn", text: tr("clio_project_calendar_burn", name) });
  });

  root.replaceChildren();
  const head = document.createElement("div");
  head.className = "clio-project-calendar-head";
  const prev = clioProjectButton("clio_project_calendar_prev", "month-prev", "mini-btn");
  const next = clioProjectButton("clio_project_calendar_next", "month-next", "mini-btn");
  const title = document.createElement("b");
  title.textContent = new Intl.DateTimeFormat(locale, { year: "numeric", month: "long" }).format(month);
  const note = document.createElement("span");
  note.className = "clio-project-calendar-note";
  note.textContent = tr("clio_project_calendar_readonly");
  head.append(prev, title, next, note);

  const grid = document.createElement("div");
  grid.className = "clio-project-calendar-grid";
  grid.setAttribute("role", "grid");
  const weekday = new Intl.DateTimeFormat(locale, { weekday: "narrow" });
  for (let index = 0; index < 7; index += 1) {
    const cell = document.createElement("div");
    cell.className = "clio-project-calendar-dow";
    cell.setAttribute("role", "columnheader");
    // 2026-09-20 was a Sunday: the Macintosh calendar starts its week there.
    cell.textContent = weekday.format(new Date(2026, 8, 20 + index));
    grid.append(cell);
  }
  const lead = month.getDay();
  const length = new Date(month.getFullYear(), month.getMonth() + 1, 0).getDate();
  const todayKey = clioProjectDayKey(today);
  for (let index = 0; index < lead; index += 1) {
    const blank = document.createElement("div");
    blank.className = "clio-project-calendar-day is-outside";
    grid.append(blank);
  }
  for (let day = 1; day <= length; day += 1) {
    const key = clioProjectDayKey(new Date(month.getFullYear(), month.getMonth(), day));
    const cell = document.createElement("div");
    cell.className = "clio-project-calendar-day";
    cell.setAttribute("role", "gridcell");
    if (key === todayKey) cell.classList.add("is-today");
    const number = document.createElement("span");
    number.className = "clio-project-calendar-number";
    number.textContent = String(day);
    cell.append(number);
    const dayEvents = events.get(key) || [];
    const wrote = dayEvents.filter((event) => event.kind === "wrote");
    if (wrote.length) {
      const mark = document.createElement("span");
      mark.className = "clio-project-calendar-wrote";
      mark.title = `${tr("clio_project_calendar_wrote")}: ${wrote.map((event) => event.text).join(", ")}`;
      mark.setAttribute("aria-label", mark.title);
      number.after(mark);
    }
    dayEvents
      .filter((event) => event.kind !== "wrote")
      .forEach((event) => {
        const chip = document.createElement("span");
        chip.className = `clio-project-calendar-event is-${event.kind}`;
        chip.textContent = event.text;
        chip.title = event.text;
        cell.append(chip);
      });
    grid.append(cell);
  }
  const tail = (7 - ((lead + length) % 7)) % 7;
  for (let index = 0; index < tail; index += 1) {
    const blank = document.createElement("div");
    blank.className = "clio-project-calendar-day is-outside";
    grid.append(blank);
  }

  const legend = document.createElement("div");
  legend.className = "clio-project-calendar-legend";
  (
    [
      ["handoff", "clio_project_calendar_legend_handoff"],
      ["burn", "clio_project_calendar_legend_burn"],
    ] as const
  ).forEach(([kind, key]) => {
    const item = document.createElement("span");
    const chip = document.createElement("span");
    chip.className = `clio-project-calendar-event is-${kind}`;
    chip.textContent = tr(key);
    item.append(chip);
    legend.append(item);
  });
  const wroteItem = document.createElement("span");
  const wroteMark = document.createElement("span");
  wroteMark.className = "clio-project-calendar-wrote";
  wroteItem.append(wroteMark, document.createTextNode(tr("clio_project_calendar_wrote")));
  legend.append(wroteItem);
  unread.forEach(({ handoff, name }) => {
    const item = document.createElement("span");
    item.textContent = tr("clio_project_calendar_unread", handoff, name);
    legend.append(item);
  });

  root.append(head, grid, legend);
  if (parts.status) {
    parts.status.replaceChildren();
    const count = document.createElement("span");
    count.textContent = tr("clio_project_calendar_count", dated);
    parts.status.append(count);
  }
}

// ---- Commands -------------------------------------------------------------

function clioProjectSelectedNode(plan: ClioProjectPlan | null = null): ClioProjectNode | null {
  const project = clioProjectActive();
  if (!project) return null;
  return (plan || clioProjectPlanFor(project)).nodes.find((node) => node.id === clioProjectSelected) || null;
}

function selectClioProjectNode(id: string | undefined, { focus = false }: { focus?: boolean } = {}): void {
  clioProjectSelected = String(id || "");
  renderClioProject();
  if (focus)
    clioProjectFields()
      ?.canvas.querySelector<HTMLElement>(`[data-node-id="${CSS.escape(clioProjectSelected)}"]`)
      ?.focus();
}

function toggleClioProjectDone(nodeId: string, done: boolean): void {
  commitClioProject(
    (record, now) => clioProjectModel().setClioProjectTaskDone(record, nodeId, done, now),
    done ? "edit_step_done" : "edit_step_not_done",
  );
}

function commitClioProjectField(field: ClioProjectEditableField | (string & {}), value: string): void {
  const node = clioProjectSelectedNode();
  if (!node?.addressable) return;
  const model = clioProjectModel();
  if (field === "date" && String(value || "").trim() === node.date) return;
  if (field === "note" && String(value || "") === node.note) return;
  if (field === "title" && String(value || "").trim() === node.title) return;
  commitClioProject(
    (record, now) => {
      if (field === "date") return model.setClioProjectTaskDate(record, node.id, value, now);
      if (field === "note") return model.setClioProjectTaskNote(record, node.id, value, now);
      return model.updateClioProjectOwnTask(record, node.id, { title: value }, now);
    },
    field === "date" ? "edit_step_date" : field === "note" ? "edit_step_note" : "edit_step_rename",
  );
}

// A task hangs from the selected stop or section, or — when a task is
// selected — from that task's own parent: the plan has two levels.
function addClioProjectTask(): void {
  const project = clioProjectActive();
  if (!project) return;
  const plan = clioProjectPlanFor(project);
  const selected = clioProjectSelectedNode(plan);
  const parent =
    selected?.kind === "own"
      ? plan.nodes.find((node) => node.id === selected.parent)
      : selected?.addressable
        ? selected
        : plan.nodes.find(
            (node) => node.id === (clioProjectModel().clioProjectBlockingChain(plan)[0] || "sectionDrafts"),
          );
  if (!parent || parent.kind === "own") return;
  const id = `task:${crypto.randomUUID()}`;
  commitClioProject(
    (record, now) =>
      clioProjectModel().addClioProjectOwnTask(
        record,
        {
          id,
          title: tr("clio_project_new_task"),
          parent: parent.id,
          parentTitle: clioProjectNodeTitle(parent),
        },
        now,
      ),
    "edit_step_add_task",
  );
  selectClioProjectNode(id);
  const field = clioProjectFields()?.info?.querySelector<HTMLInputElement>("#clio-project-task-title");
  if (field) {
    field.focus();
    field.select();
  }
}

function removeClioProjectTask(): void {
  const project = clioProjectActive();
  const node = clioProjectSelectedNode();
  if (!project || node?.kind !== "own") return;
  const record = clioProjectRecordFor(project);
  const index = record.ownTasks.findIndex((task) => task.id === node.id);
  const removed = record.ownTasks[index];
  if (index < 0 || !removed) return;
  clioProjectLastRemoved = { task: removed, index };
  clioProjectSelected = node.parent;
  commitClioProject(
    (current, now) => clioProjectModel().removeClioProjectOwnTask(current, node.id, now),
    "edit_step_remove_task",
  );
}

function undoClioProjectRemove(): void {
  const removed = clioProjectLastRemoved;
  if (!removed) return;
  clioProjectLastRemoved = null;
  commitClioProject((record, now) => {
    const next = clioProjectModel().normalizeClioProjectRecord(record);
    next.ownTasks.splice(Math.min(removed.index, next.ownTasks.length), 0, removed.task);
    next.updatedAt = now;
    return next;
  }, "edit_step_restore");
  clioProjectSelected = removed.task.id;
  renderClioProject();
}

function markClioProjectSelectedDone(): void {
  const node = clioProjectSelectedNode();
  if (!node?.addressable || node.done) return;
  toggleClioProjectDone(node.id, true);
}

// Section Drafts reads its section picker when it opens, and the picker is
// filled by the lazy Writing Flow module, so the first open loads and fills it
// and the second stands on the section — the same choice the writer would
// make with the picker, matched by the section's title.

async function openClioProjectSection(title: string): Promise<void> {
  if (typeof window.openSectionDrafts !== "function") return;
  await window.openSectionDrafts();
  const picker = typeof draftSectionSelectEl !== "undefined" ? draftSectionSelectEl : null;
  const option =
    picker &&
    [...picker.options].find((candidate) => (candidate.textContent || "").trim() === String(title || "").trim());
  if (!option || picker.value === option.value) return;
  picker.value = option.value;
  await window.openSectionDrafts();
}

// Double-click goes there: that stop, or Section Drafts standing on that
// section. A task opens what it hangs from.

function openClioProjectNode(nodeId: string | undefined = clioProjectSelected): void | Promise<void> {
  const project = clioProjectActive();
  if (!project) return;
  const plan = clioProjectPlanFor(project);
  let node = plan.nodes.find((candidate) => candidate.id === nodeId);
  if (nodeId === CLIO_PROJECT_PILE_ID) return selectClioProjectNode(CLIO_PROJECT_PILE_ID);
  if (node?.kind === "own") {
    const parentId = node.parent;
    node = plan.nodes.find((candidate) => candidate.id === parentId) || node;
  }
  if (!node) return;
  if (node.kind === "section") return openClioProjectSection(node.title);
  if (node.id === "sectionDrafts" && typeof window.openSectionDrafts === "function") return window.openSectionDrafts();
  window.AISystem6WindowManager.openWindow(node.window);
}

function resetClioProjectLayout(): void {
  clioProjectNudges.clear();
  renderClioProject();
}

function setClioProjectView(view: ClioProjectViewMode | string): void {
  clioProjectView = view === "calendar" ? "calendar" : "plan";
  renderClioProject();
  if (typeof updateMenuState === "function") updateMenuState();
}

function stepClioProjectCalendar(delta: number): void {
  const month = clioProjectCalendarMonth || new Date();
  clioProjectCalendarMonth = new Date(month.getFullYear(), month.getMonth() + delta, 1);
  renderClioProject();
}

// Arrow keys walk the cards in drawing order, so the diagram is usable
// without a pointer: Return opens, Space ticks.

function moveClioProjectSelection(step: number): void {
  const parts = clioProjectFields();
  if (!parts) return;
  const cards = [...parts.canvas.querySelectorAll<HTMLElement>(".clio-project-node")];
  const index = cards.findIndex((card) => card.dataset.nodeId === clioProjectSelected);
  const target = cards[Math.max(0, Math.min(cards.length - 1, index + step))];
  if (target) selectClioProjectNode(target.dataset.nodeId, { focus: true });
}

// Dragging a card is the nudge. The card follows the pointer 1:1 from where
// it was grabbed and only its own arrows are redrawn while it moves; the full
// render waits for the release.

function wireClioProjectDrag(parts: ClioProjectWindowParts): void {
  let drag: ClioProjectDragState | null = null;
  parts.canvas.addEventListener("pointerdown", (event) => {
    const target = event.target as Element | null;
    if (event.button !== 0 || target?.closest("input, button")) return;
    const card = target?.closest<HTMLElement>(".clio-project-node");
    if (!card) return;
    const id = card.dataset.nodeId || "";
    const nudge = clioProjectNudges.get(id) || { dx: 0, dy: 0 };
    drag = {
      card,
      id,
      startX: event.clientX,
      startY: event.clientY,
      base: nudge,
      moved: false,
      pointerId: event.pointerId,
    };
  });
  parts.canvas.addEventListener("pointermove", (event) => {
    if (!drag || event.pointerId !== drag.pointerId) return;
    const dx = event.clientX - drag.startX;
    const dy = event.clientY - drag.startY;
    if (!drag.moved && Math.hypot(dx, dy) < 4) return;
    if (!drag.moved) {
      drag.moved = true;
      parts.canvas.setPointerCapture(event.pointerId);
      drag.card.classList.add("is-dragging");
    }
    drag.card.style.transform = `translate(${dx}px, ${dy}px)`;
    clioProjectNudges.set(drag.id, { dx: drag.base.dx + dx, dy: drag.base.dy + dy });
    const project = clioProjectActive();
    if (!project) return;
    const plan = clioProjectPlanFor(project);
    renderClioProjectEdges(
      parts,
      plan,
      clioProjectLayout(plan),
      new Set(clioProjectModel().clioProjectBlockingChain(plan)),
    );
  });
  const stop = (event: PointerEvent): void => {
    if (!drag || event.pointerId !== drag.pointerId) return;
    const moved = drag.moved;
    drag.card.style.transform = "";
    drag = null;
    if (parts.canvas.hasPointerCapture?.(event.pointerId)) parts.canvas.releasePointerCapture(event.pointerId);
    if (moved) {
      // Swallow the click that ends a drag, so a nudge never also selects.
      parts.canvas.addEventListener("click", (click) => click.stopPropagation(), { capture: true, once: true });
      renderClioProject();
    }
  };
  parts.canvas.addEventListener("pointerup", stop);
  parts.canvas.addEventListener("pointercancel", stop);
}

function attachClioProject(): void {
  const parts = clioProjectFields();
  if (!parts) return;
  if (!clioProjectWired) {
    clioProjectWired = true;
    parts.root.addEventListener("change", (event) => {
      const target = event.target as Element | null;
      const done = target?.closest<HTMLInputElement>("[data-clio-project-done]");
      if (done && !parts.sheet?.contains(done)) toggleClioProjectDone(done.dataset.clioProjectDone || "", done.checked);
      const field = target?.closest<HTMLInputElement | HTMLTextAreaElement>("[data-clio-project-field]");
      if (field) commitClioProjectField(field.dataset.clioProjectField || "", field.value);
    });
    parts.root.addEventListener("keydown", (event) => {
      const target = event.target as Element | null;
      const field = target?.closest<HTMLInputElement>("input[data-clio-project-field]");
      if (field && event.key === "Enter") {
        event.preventDefault();
        field.blur();
        return;
      }
      if (parts.sheet && !parts.sheet.hidden && event.key === "Escape") {
        event.preventDefault();
        answerClioProjectFirstLook(false);
        return;
      }
      const card = target?.closest<HTMLElement>(".clio-project-node");
      if (!card) return;
      if (event.key === "Enter") {
        event.preventDefault();
        openClioProjectNode(card.dataset.nodeId);
      } else if (event.key === " ") {
        event.preventDefault();
        const check = card.querySelector<HTMLInputElement>("input[type=checkbox]:not(:disabled)");
        if (check) toggleClioProjectDone(check.dataset.clioProjectDone || "", !check.checked);
      } else if (event.key === "ArrowRight" || event.key === "ArrowDown") {
        event.preventDefault();
        moveClioProjectSelection(1);
      } else if (event.key === "ArrowLeft" || event.key === "ArrowUp") {
        event.preventDefault();
        moveClioProjectSelection(-1);
      }
    });
    parts.root.addEventListener("click", (event) => {
      const target = event.target as Element | null;
      const action = target?.closest<HTMLElement>("[data-clio-project-action]")?.dataset.clioProjectAction;
      if (action === "add") return addClioProjectTask();
      if (action === "remove") return removeClioProjectTask();
      if (action === "undo-remove") return undoClioProjectRemove();
      if (action === "open") return openClioProjectNode();
      if (action === "first-look-apply") return answerClioProjectFirstLook(true);
      if (action === "first-look-skip") return answerClioProjectFirstLook(false);
      if (action === "month-prev") return stepClioProjectCalendar(-1);
      if (action === "month-next") return stepClioProjectCalendar(1);
      if (target?.closest("input")) return;
      const card = target?.closest<HTMLElement>(".clio-project-node");
      if (card && card.dataset.nodeId !== clioProjectSelected) selectClioProjectNode(card.dataset.nodeId);
    });
    parts.canvas.addEventListener("dblclick", (event) => {
      const target = event.target as Element | null;
      if (target?.closest("input")) return;
      const card = target?.closest<HTMLElement>(".clio-project-node");
      if (card) openClioProjectNode(card.dataset.nodeId);
    });
    wireClioProjectDrag(parts);
  }
  renderClioProject();
}

async function openClioProject(): Promise<void> {
  await window.AISystem6WindowManager.openWindow("clioProject");
  stampClioProjectSections();
  renderClioProject();
}

// A section the Outline has not stamped yet cannot be ticked, so opening the
// plan stamps them — on the RECORD, with the same pure function every outline
// edit stamps with (ensureMarkdownSectionIds), written through the one outline
// setter. It deliberately does not call the Writing Flow's
// stampOutlineSectionIds: that pass reads the Outline field and dispatches an
// input event on it, and during the manuscript phase that event wrote the
// whole manuscript into project.outline (reproduced 2026-09-23 on the DTK
// disk: 2,462 → 8,899 characters). Only ids are added; nothing is stamped
// while the writer's caret is in the Outline; and an Outline window that is
// already open is handed the new record through its own projection.
function stampClioProjectSections(): boolean {
  const project = clioProjectActive();
  if (
    !project ||
    typeof ensureMarkdownSectionIds !== "function" ||
    typeof window.AISystem6ProjectDisk?.setProjectOutlineMarkdown !== "function"
  )
    return false;
  if (typeof outlineContentEl !== "undefined" && outlineContentEl && document.activeElement === outlineContentEl)
    return false;
  const sections = clioProjectOutlineFor(project).sections || [];
  if (!sections.some((section) => !section?.id)) return false;
  const stamped = ensureMarkdownSectionIds(project.outline || "");
  if (!stamped.changed) return false;
  window.AISystem6ProjectDisk.setProjectOutlineMarkdown(project, stamped.markdown);
  project.updatedAt = new Date().toISOString();
  if (window.AISystem6WritingFlowLoaded && typeof window.AISystem6WritingFlow?.syncOutlineDomFromProject === "function")
    window.AISystem6WritingFlow.syncOutlineDomFromProject(project);
  window.AISystem6DeskState.saveDeskState();
  return true;
}

function clioProjectIsFront(): boolean {
  return document.querySelector<HTMLElement>(".window.is-active")?.dataset.window === "clioProject";
}

// ---- Reporting the plan ------------------------------------------------------
// Two hand-offs, both computed from the plan with no model call: a progress
// deck for the person the work goes to, and the dated work as a ClioChart
// timeline. The plan itself stays derived from the route and is not stored;
// these are copies, and a slide that carries the timeline can later say when
// the plan moved on (app/core/edit-embeds.js).

function clioProjectTimelineDiagram(project: ProjectRecord | null | undefined): ClioProjectTimelineDiagram | null {
  if (!project) return null;
  const plan = clioProjectPlanFor(project);
  const dated = plan.nodes
    .filter((node) => node.addressable && node.date)
    .sort((left, right) => String(left.date).localeCompare(String(right.date)))
    .slice(0, 12);
  if (!dated.length) return null;
  return {
    kind: "timeline",
    title: project.name || tr("clio_project_label"),
    // The date is each box's source: it is the writer's own entry in the plan.
    nodes: dated.map((node, index) => ({
      id: `t${index + 1}`,
      label: clioProjectNodeTitle(node).slice(0, 40),
      quote: String(node.date),
      head: node.id === clioProjectModel().CLIO_PROJECT_HANDOFF_ID,
    })),
    edges: [],
    groups: [],
  };
}

function clioProjectReportMarkdown(project: ProjectRecord): string {
  const model = clioProjectModel();
  const plan = clioProjectPlanFor(project);
  const clean = (text: string | undefined): string =>
    String(text || "")
      .replace(/\s+/g, " ")
      .replace(/-->/g, "—>")
      .trim();
  const line = (node: ClioProjectNode): string =>
    `- ${clean(clioProjectNodeTitle(node))}${node.date ? ` · ${node.date}` : ""}`;
  const done = plan.nodes.filter((node) => node.addressable && node.done);
  const chain = model
    .clioProjectBlockingChain(plan)
    .map((id) => model.clioProjectNode(plan, id))
    .filter((node): node is ClioProjectNode => Boolean(node));
  const handoff = model.clioProjectNode(plan, model.CLIO_PROJECT_HANDOFF_ID);
  const pages = [
    [
      "<!-- _class: cover -->",
      "",
      `# ${clean(project.name)}`,
      "",
      tr("clio_project_report_subtitle"),
      "",
      new Date().toISOString().slice(0, 10),
    ].join("\n"),
  ];
  pages.push(
    [
      `## ${tr("clio_project_report_done")}`,
      "",
      ...(done.length ? done.slice(0, 8).map(line) : [tr("clio_project_report_none")]),
    ].join("\n"),
  );
  pages.push(
    [
      `## ${tr("clio_project_report_next")}`,
      "",
      ...(chain.length ? chain.slice(0, 8).map(line) : [tr("clio_project_chain_clear")]),
    ].join("\n"),
  );
  const timeline = clioProjectTimelineDiagram(project);
  const embeds = clioProjectEditEmbeds();
  const diagramApi = clioProjectClioDiagram();
  if (timeline && embeds && diagramApi?.svg) {
    const svg = diagramApi.svg(diagramApi.layout(timeline), { paper: "transparent" }, { fit: true });
    pages.push(
      [
        "<!-- _class: evidence light -->",
        "",
        `## ${tr("clio_project_report_timeline")}`,
        "",
        embeds.embedMarkdown({
          kind: "diagram",
          alt: tr("clio_project_report_timeline"),
          svg,
          data: timeline,
          source: { app: "clioProject", fileId: project.id, rev: embeds.contentRev(timeline) },
        }),
      ].join("\n"),
    );
  }
  pages.push(["<!-- _class: closing -->", "", `## ${clean(clioProjectHandoffText(handoff?.date || ""))}`].join("\n"));
  return [
    "---",
    "marp: true",
    "theme: default",
    "paginate: true",
    "size: 16:9",
    "---",
    "",
    pages.join("\n\n---\n\n"),
  ].join("\n");
}

async function sendClioProjectReport(): Promise<boolean> {
  const project = clioProjectActive();
  if (!project) return false;
  // The timeline page draws with ClioChart's canvas, so it is loaded first.
  await window.AISystem6LazyLoader.ensureClioChartModule();
  await window.AISystem6LazyLoader.ensureClioStageModule();
  // An unsaved deck already in ClioStage is the writer's work: ask first.
  const stage = clioProjectClioStage();
  if (stage?.confirmDiscard && !(await stage.confirmDiscard())) return false;
  return !!(await stage?.open?.({
    title: tr("clio_project_report_title", project.name || ""),
    sourceKind: "generated",
    temporary: true,
    markdown: clioProjectReportMarkdown(project),
  }));
}

async function sendClioProjectTimeline(): Promise<boolean> {
  const project = clioProjectActive();
  const diagram = clioProjectTimelineDiagram(project);
  if (!project || !diagram) {
    setStatus(tr("clio_project_timeline_no_dates"));
    return false;
  }
  diagram.origin = {
    app: "clioProject",
    fileId: project.id,
    rev: clioProjectEditEmbeds()?.contentRev(diagram) || "",
  };
  await window.AISystem6LazyLoader.ensureClioChartModule();
  window.AISystem6WindowManager.openWindow("clioChart");
  const chart = clioProjectClioChart();
  chart?.showDiagramMode?.();
  clioProjectClioDiagram()?.load(diagram, { temporary: true, source: { label: project.name || "", text: "" } });
  return true;
}
export function installClioProjectWindowModule(): void {
  // Every name the classic file put on window goes back on window (P3 step 10):
  // other desk scripts, adapters and the shell call them by name.
  Object.assign(window, {
    addClioProjectTask,
    attachClioProject,
    clioProjectActive,
    clioProjectButton,
    clioProjectColumns,
    clioProjectConnector,
    clioProjectDayKey,
    clioProjectEvidenceFor,
    clioProjectFactText,
    clioProjectFields,
    clioProjectFilesFor,
    clioProjectHandoffText,
    clioProjectHanger,
    clioProjectHistory,
    clioProjectIsFront,
    clioProjectLabeledField,
    clioProjectLayout,
    clioProjectLocale,
    clioProjectModel,
    clioProjectNodeTitle,
    clioProjectOutlineFor,
    clioProjectPlanFor,
    clioProjectRecordFor,
    clioProjectReportMarkdown,
    clioProjectSelectedNode,
    clioProjectShortDate,
    clioProjectSizeOf,
    clioProjectTimelineDiagram,
    clioProjectWritingDays,
    commitClioProject,
    commitClioProjectField,
    installClioProjectWindow,
    markClioProjectSelectedDone,
    maybeAskClioProjectFirstLook,
    moveClioProjectSelection,
    openClioProject,
    openClioProjectNode,
    openClioProjectSection,
    removeClioProjectTask,
    renderClioProject,
    renderClioProjectCalendar,
    renderClioProjectCanvas,
    renderClioProjectEdges,
    renderClioProjectInfo,
    renderClioProjectStatus,
    resetClioProjectLayout,
    selectClioProjectNode,
    sendClioProjectReport,
    sendClioProjectTimeline,
    setClioProjectView,
    stampClioProjectSections,
    stepClioProjectCalendar,
    toggleClioProjectDone,
    undoClioProjectRemove,
    wireClioProjectDrag,
    writeClioProjectRecord,
  });
  installClioProjectWindow();

  if (CLIO_PROJECT_MENUS) window.AISystem6RegisterApplicationMenuSet?.("clioProject", CLIO_PROJECT_MENUS);

  registerEditHistory("clioProject", () => clioProjectHistory());

  window.AISystem6Runtime?.registerApplication({
    id: "clioProject",
    windowName: "clioProject",
    mount: attachClioProject,
    restore: attachClioProject,
    commands: {
      "open-clio-project": { handler: () => openClioProject(), isAvailable: () => true },
      "clio-project-reset-layout": {
        handler: () => resetClioProjectLayout(),
        isAvailable: () => clioProjectIsFront() && clioProjectView === "plan",
      },
      "clio-project-view-plan": { handler: () => setClioProjectView("plan"), isAvailable: clioProjectIsFront },
      "clio-project-view-calendar": { handler: () => setClioProjectView("calendar"), isAvailable: clioProjectIsFront },
      "clio-project-add-task": {
        handler: () => addClioProjectTask(),
        isAvailable: () => clioProjectIsFront() && clioProjectView === "plan" && !!clioProjectActive(),
      },
      "clio-project-mark-done": {
        handler: () => markClioProjectSelectedDone(),
        isAvailable: () => {
          if (!clioProjectIsFront() || clioProjectView !== "plan") return false;
          const node = clioProjectSelectedNode();
          return !!node && node.addressable && !node.done;
        },
      },
      "clio-project-report-slides": {
        handler: () => sendClioProjectReport(),
        isAvailable: () => clioProjectIsFront() && !!clioProjectActive(),
      },
      "clio-project-timeline-chart": {
        handler: () => sendClioProjectTimeline(),
        isAvailable: () => clioProjectIsFront() && !!clioProjectTimelineDiagram(clioProjectActive()),
      },
      "clio-project-open-node": {
        handler: () => openClioProjectNode(),
        isAvailable: () => clioProjectIsFront() && clioProjectView === "plan" && !!clioProjectSelectedNode(),
      },
    },
  });

  const api: ClioProjectWindowApi = Object.freeze({
    timelineDiagram: clioProjectTimelineDiagram,
    attach: attachClioProject,
    render: renderClioProject,
    resetLayout: resetClioProjectLayout,
    currentView: () => clioProjectView,
  });
  window.AISystem6ClioProjectWindow = api;

  window.AISystem6ClioProjectWindowLoaded = true;
}
