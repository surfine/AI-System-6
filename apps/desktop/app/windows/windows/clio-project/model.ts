// The ClioProject window's model (stack plan P3). The window moved from
// app/features/clio-project-window.js into
// apps/desktop/app/windows/windows/clio-project.
// This file is the plan's geometry and words: the node sizes, the column and
// row gaps, the layout and connectors, the day keys, the fact text and the
// titles. Pure: records in, records out; no DOM and no window state.
// window.ts draws the two views and keeps the writer's ticks, dates and notes.

import { chatFiles, currentLanguage } from "../../../../app.ts";
import { tr } from "../../../core/config.ts";
import { getActiveProject, projectHandDateDay, projectTodayDay } from "../../../features/project-disk.ts";
export type ClioProjectSizeKind = "stop" | "section" | "own" | "pile";

export interface ClioProjectNodeSize {
  readonly w: number;
  readonly h: number;
}

export interface ClioProjectOutline {
  preamble?: string;
  sections: OutlineNode[];
}

export type ClioProjectHistorySnapshot = string;

export interface ClioProjectEditHistory {
  change<T>(label: string, mutate: () => T, options?: { group?: string }): T;
  record(label: string, before: ClioProjectHistorySnapshot, options?: { group?: string; selection?: unknown }): boolean;
  begin(label: string): ClioProjectHistorySnapshot;
  preview(
    fn: (before: ClioProjectHistorySnapshot) => ClioProjectHistorySnapshot | undefined,
  ): ClioProjectHistorySnapshot | undefined;
  commit(): boolean;
  cancel(): boolean;
  undo(): boolean;
  redo(): boolean;
  canUndo(): boolean;
  canRedo(): boolean;
  undoLabel(): string;
  redoLabel(): string;
  endGroup(): void;
  inGesture(): boolean;
  clear(): void;
  size(): { undo: number; redo: number; weight: number };
  [member: string]: unknown;
}

export type ClioProjectFactKey =
  | "files"
  | "clips_cited"
  | "chars"
  | "sections"
  | "in_manuscript"
  | "awaiting_stamp"
  | "drafts_written"
  | "sections_inserted"
  | "reviewed"
  | "burned";

export type ClioProjectKnownFact =
  | { key: "files"; count: number }
  | { key: "clips_cited"; count: number }
  | { key: "chars"; count: number }
  | { key: "sections"; count: number }
  | { key: "in_manuscript" }
  | { key: "awaiting_stamp" }
  | { key: "drafts_written"; count: number; total: number }
  | { key: "sections_inserted"; count: number; total: number }
  | { key: "reviewed" }
  | { key: "burned"; count: number; at: string };

export type ClioProjectColumnKind = "pile" | "stop" | "fan";

export interface ClioProjectColumn {
  kind: ClioProjectColumnKind;
  head: string[];
  items: string[];
}

export interface ClioProjectPosition {
  x: number;
  y: number;
  w: number;
  h: number;
}

export interface ClioProjectLayout {
  positions: Map<string, ClioProjectPosition>;
  columns: ClioProjectColumn[];
}

export type ClioProjectWritingDayEntry = readonly [string, number];

export interface ClioProjectWritingDaysSource {
  writingDays?: readonly ClioProjectWritingDayEntry[] | undefined;
}

export interface ClioProjectRouteStop {
  readonly id: string;
  readonly window: string;
  readonly labelKey: string;
}

export type ClioProjectNextStepResult =
  | { key: "sheet" | "outline" | "review" | "burn" | "ready" }
  | { key: "unwritten" | "uninserted"; count: number; titles: string[] };

export interface ClioProjectEvidenceInput {
  project?: ProjectRecord | null | undefined;
  outline?: ClioProjectOutline | null | undefined;
  files?: readonly ChatFileRecord[];
  cdItems?: readonly Record<string, unknown>[];
}

export interface ClioProjectOwnTaskInput {
  id: string;
  title: string;
  parent: string;
  parentTitle?: string;
}

export interface ClioProjectModelApi {
  readonly CLIO_PROJECT_HANDOFF_ID: string;
  readonly CLIO_PROJECT_ORPHAN_PARENT: string;
  readonly CLIO_PROJECT_ROUTE_STOPS: readonly ClioProjectRouteStop[];
  readonly CLIO_PROJECT_SCHEMA_VERSION: number;
  addClioProjectOwnTask(record: unknown, task: ClioProjectOwnTaskInput, now?: string): ClioProjectRecord;
  answerClioProjectFirstLook(record: unknown, nodeIds: readonly string[], now?: string): ClioProjectRecord;
  blankClioProjectRecord(): ClioProjectRecord;
  clioProjectBlockingChain(plan: ClioProjectPlan | null | undefined): string[];
  clioProjectDoneNodes(plan: ClioProjectPlan | null | undefined): ClioProjectNode[];
  clioProjectEvidence(input?: ClioProjectEvidenceInput): ClioProjectEvidence;
  clioProjectEvidencedDone(plan: ClioProjectPlan | null | undefined, evidence?: ClioProjectEvidence): string[];
  clioProjectNextStep(
    plan: ClioProjectPlan | null | undefined,
    evidence?: ClioProjectEvidence,
  ): ClioProjectNextStepResult;
  clioProjectNode(plan: ClioProjectPlan | null | undefined, id: string): ClioProjectNode | null;
  clioProjectOwnTasksOf(plan: ClioProjectPlan | null | undefined, parentId: string): ClioProjectNode[];
  clioProjectPendingSectionNodeId(index: unknown): string;
  clioProjectPlan(record?: unknown, outline?: ClioProjectOutline | null): ClioProjectPlan;
  clioProjectRecordIsUntouched(record?: unknown): boolean;
  clioProjectSectionNodeId(sectionId: unknown): string;
  normalizeClioProjectRecord(source?: unknown): ClioProjectRecord;
  pruneClioProjectRecord(record: unknown, plan: ClioProjectPlan | null | undefined): ClioProjectRecord;
  removeClioProjectOwnTask(record: unknown, taskId: string, now?: string): ClioProjectRecord;
  setClioProjectTaskDate(record: unknown, nodeId: string, date: string, now?: string): ClioProjectRecord;
  setClioProjectTaskDone(record: unknown, nodeId: string, done: boolean, now?: string): ClioProjectRecord;
  setClioProjectTaskNote(record: unknown, nodeId: string, note: string, now?: string): ClioProjectRecord;
  setClioProjectTasksDone(record: unknown, nodeIds: readonly string[], now?: string): ClioProjectRecord;
  updateClioProjectOwnTask(
    record: unknown,
    taskId: string,
    patch?: Partial<ClioProjectOwnTask>,
    now?: string,
  ): ClioProjectRecord;
}

// Geometry the edges need to know. The card sizes are the CSS's; these
// constants are the same numbers, so an arrow always lands on a card's edge.
export const CLIO_PROJECT_SIZES: Readonly<Record<ClioProjectSizeKind, ClioProjectNodeSize>> = Object.freeze({
  stop: Object.freeze({ w: 116, h: 44 }),
  section: Object.freeze({ w: 136, h: 44 }),
  own: Object.freeze({ w: 128, h: 30 }),
  pile: Object.freeze({ w: 92, h: 44 }),
});

export const CLIO_PROJECT_PILE_ID = "__done";

export const CLIO_PROJECT_COLUMN_GAP = 28;

export const CLIO_PROJECT_ROW_GAP = 10;

export const CLIO_PROJECT_OWN_INDENT = 12;

export const CLIO_PROJECT_MARGIN = 16;

export function clioProjectActive(): ProjectRecord | null {
  return typeof getActiveProject === "function" ? getActiveProject() : null;
}

export function clioProjectOutlineFor(project: ProjectRecord | null | undefined): ClioProjectOutline {
  return typeof markdownOutlineTree === "function" ? markdownOutlineTree(project?.outline || "") : { sections: [] };
}

export function clioProjectFilesFor(project: ProjectRecord | null | undefined): ChatFileRecord[] {
  return typeof chatFiles !== "undefined" && project ? chatFiles.filter((file) => file?.projectId === project.id) : [];
}

// Every decision is one step of a per-disk history (app/core/edit-history.js):
// a tick, a date, a note, a task added or removed. A step is the record as it
// was, written back through the same pruning write path, so Edit > Undo
// reaches all of them and not only a removed task.
export const clioProjectHistories = new Map<string, ClioProjectEditHistory>();

export function clioProjectNodeTitle(node: ClioProjectNode | null | undefined): string {
  if (!node) return "";
  if (node.kind === "stop") return tr(node.labelKey);
  return node.title || tr("untitled");
}

export function clioProjectFactText(fact: ClioProjectFact | ClioProjectKnownFact): string {
  switch (fact.key) {
    case "files":
      return tr("clio_project_fact_files", fact.count);
    case "clips_cited":
      return tr("clio_project_fact_clips_cited", fact.count);
    case "chars":
      return tr(
        "clio_project_fact_chars",
        Number(fact.count).toLocaleString(currentLanguage === "zh" ? "zh-CN" : "en-US"),
      );
    case "sections":
      return tr("clio_project_fact_sections", fact.count);
    case "in_manuscript":
      return tr("clio_project_fact_in_manuscript");
    case "awaiting_stamp":
      return tr("clio_project_fact_awaiting_stamp");
    case "drafts_written":
      return tr("clio_project_fact_drafts_written", fact.count, fact.total);
    case "sections_inserted":
      return tr("clio_project_fact_sections_inserted", fact.count, fact.total);
    case "reviewed":
      return tr("clio_project_fact_reviewed");
    case "burned":
      return tr("clio_project_fact_burned", fact.count, clioProjectShortDate(fact.at));
    default:
      return "";
  }
}

export function clioProjectLocale(): string {
  return currentLanguage === "zh" ? "zh-CN" : "en-US";
}

export function clioProjectShortDate(iso: string | null | undefined): string {
  const at = Date.parse(iso || "");
  if (!Number.isFinite(at)) return "";
  return new Intl.DateTimeFormat(clioProjectLocale(), { month: "short", day: "numeric" }).format(at);
}

// ---- Layout ---------------------------------------------------------------
//
// Columns, left to right: the done pile (when anything is done), then each
// unfinished route stop, with the unfinished sections as one column where
// Section Drafts stands. A task hangs under what it was hung from; a task
// whose parent is already finished hangs under the done pile, because that is
// where its parent went. Every column is centred on one line, so the route
// reads as a straight spine with the fan bulging around it.

export function clioProjectColumns(plan: ClioProjectPlan): ClioProjectColumn[] {
  const nodes = plan.nodes;
  const open = (node: ClioProjectNode): boolean => !node.done;
  const own = (parentId: string): ClioProjectNode[] =>
    nodes.filter((node) => node.kind === "own" && node.parent === parentId && open(node));
  const doneIds = new Set(nodes.filter((node) => node.done).map((node) => node.id));

  const columns: ClioProjectColumn[] = [];

  const loose = nodes.filter((node) => node.kind === "own" && open(node) && doneIds.has(node.parent));
  if (doneIds.size)
    columns.push({
      kind: "pile",
      head: [CLIO_PROJECT_PILE_ID],
      items: [CLIO_PROJECT_PILE_ID, ...loose.map((node) => node.id)],
    });

  nodes
    .filter((node) => node.kind === "stop")
    .forEach((stop) => {
      if (open(stop))
        columns.push({ kind: "stop", head: [stop.id], items: [stop.id, ...own(stop.id).map((node) => node.id)] });
      if (stop.id !== "sectionDrafts") return;
      const sections = nodes.filter((node) => node.kind === "section" && open(node));
      if (!sections.length) return;
      columns.push({
        kind: "fan",
        head: sections.map((node) => node.id),
        items: sections.flatMap((node) => [node.id, ...own(node.id).map((task) => task.id)]),
      });
    });
  return columns;
}

export function clioProjectSizeOf(plan: ClioProjectPlan, id: string): ClioProjectNodeSize {
  if (id === CLIO_PROJECT_PILE_ID) return CLIO_PROJECT_SIZES.pile;
  const node = plan.nodes.find((candidate) => candidate.id === id);
  return (node && CLIO_PROJECT_SIZES[node.kind]) || CLIO_PROJECT_SIZES.stop;
}

// Orthogonal connectors, the way MacProject drew them: out of the right side,
// across, down or up at the midpoint, and into the left side.

export function clioProjectConnector(from: ClioProjectPosition, to: ClioProjectPosition): string {
  const x1 = from.x + from.w;
  const y1 = from.y + from.h / 2;
  const x2 = to.x;
  const y2 = to.y + to.h / 2;
  if (Math.abs(y1 - y2) < 1) return `M${x1} ${y1}H${x2}`;
  const mid = Math.round((x1 + x2) / 2);
  return `M${x1} ${y1}H${mid}V${y2}H${x2}`;
}

// A hung task: a dotted drop from its parent's lower left into its side.

export function clioProjectHanger(parent: ClioProjectPosition, task: ClioProjectPosition): string {
  const x = parent.x + 8;
  return `M${x} ${parent.y + parent.h}V${task.y + task.h / 2}H${task.x}`;
}

// "还有 7 天" only when the handoff is written as a day; anything else is
// shown exactly as the writer wrote it.

export function clioProjectHandoffText(date: string | null | undefined): string {
  if (!date) return tr("clio_project_handoff_unset");
  const day = typeof projectHandDateDay === "function" ? projectHandDateDay(date) : null;
  if (day === null) return tr("clio_project_handoff_text", date);
  const left = day - projectTodayDay();
  if (left === 0) return tr("clio_project_handoff_today", date);
  return left > 0 ? tr("clio_project_handoff_left", date, left) : tr("clio_project_handoff_past", date, -left);
}

// ---- All Disks: the month calendar ----------------------------------------

export function clioProjectDayKey(date: Date): string {
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`;
}

// "Wrote something" = the word count changed that day. The first entry in a
// log is the count the desk found, not a change, so it is never a writing day.

export function clioProjectWritingDays(
  project: ClioProjectWritingDaysSource | ProjectRecord | null | undefined,
): Set<string> {
  const log = Array.isArray(project?.writingDays) ? project.writingDays : [];
  const days = new Set<string>();
  for (let index = 1; index < log.length; index += 1) {
    const current = log[index];
    const previous = log[index - 1];
    if (current && current[1] !== previous?.[1]) days.add(String(current[0]));
  }
  return days;
}
