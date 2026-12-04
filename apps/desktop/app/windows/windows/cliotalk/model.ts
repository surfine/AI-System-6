// The ClioTalk agent's view model (stack plan P3). The window moved from
// app/features/cliotalk-agent.js into
// apps/desktop/app/windows/windows/cliotalk.
// This file is the agent's pure half: the plan/log reducers, the SSE parser,
// the tool verbs, the badge and notice text, the put-back request shaping and
// the run seeds. The contract drives these without a DOM. window.ts draws the
// mode switch, the plan, the log and the put-back window, and talks to the
// engine host. Nothing here runs at module load.

// ---- Pure view model --------------------------------------------------

import { tr } from "../../../core/config.ts";
/** One entry of the engine's plan (todo_write), as the run view keeps it. */
export interface PlanEntry {
  content: string;
  status: string;
}

/** One real tool call in the work log (todo_write and desk lines aside). */
export interface RunLogLine {
  id: string;
  title: string;
  subject: string;
  status: string;
  output: string;
  /** A desk-tools call (ruling C4); its title is `desk:<tool>`. */
  desk?: boolean;
}

/** A connector's question, waiting for the writer's allow/deny. */
export interface RunConnectorAsk {
  askId: string;
  connector: string;
  tool: string;
  title: string;
  args: string;
  status: string;
  argsTruncated?: boolean;
}

/** What the run changed, as the strip and the card count it. */
export interface RunChanges {
  count: number;
  added?: number;
  modified?: number;
  deleted?: number;
}

/** The engine's proposals, counted when the run settles. */
export interface RunProposalCounts {
  pending: number;
  dropped: number;
}

/** The engine's context counter (Mac) — used, and the window's size. */
export interface RunUsage {
  used: number;
  size: number;
}

/** The cloud run's spend, bounded by its allowance's token cap. */
export interface RunSpend {
  tokens: number;
  modelCalls: number;
  webCalls: number;
}

/** A one-line notice the card draws, translated where it is drawn. */
export interface RunNotice {
  code: string;
  message: string;
  reason: string;
}

/** A server refusal or run error. */
export interface RunErrorInfo {
  code: string;
  message: string;
}

/**
 * One run as the window draws it: the state, the plan, the log, the texts and
 * the counts. `emptyRunView` is the one place it starts, and reduceEvent folds
 * every server event into it.
 */
export interface RunView {
  runId: string;
  state: string;
  plan: PlanEntry[];
  log: RunLogLine[];
  texts: string[];
  changes: RunChanges | null;
  usage: RunUsage | null;
  error: RunErrorInfo | null;
  stopReason: string;
  asks?: RunConnectorAsk[];
  proposals?: RunProposalCounts;
  spend?: RunSpend;
  notices?: RunNotice[];
}

export function emptyRunView(runId = ""): RunView {
  return {
    runId,
    state: "starting",
    plan: [],
    log: [],
    texts: [],
    changes: null,
    usage: null,
    error: null,
    stopReason: "",
  };
}

/** One server event, already parsed: a JSON object with at least its type. */
export interface RunEvent {
  type?: string;
  state?: string;
  id?: string;
  title?: string;
  askId?: string;
  connector?: string;
  tool?: string;
  args?: Record<string, unknown>;
  rawInput?: unknown;
  status?: string;
  output?: string;
  ok?: boolean;
  error?: string;
  text?: unknown;
  allow?: boolean;
  entries?: Array<{ content?: unknown; status?: unknown }>;
  count?: unknown;
  added?: unknown;
  modified?: unknown;
  deleted?: unknown;
  dropped?: unknown;
  used?: unknown;
  size?: unknown;
  stopReason?: unknown;
  tokens?: unknown;
  modelCalls?: unknown;
  webCalls?: unknown;
  code?: unknown;
  message?: unknown;
  reason?: unknown;
}

/** The one path a tool call is about, for the work log. */

export function toolSubject(rawInput: unknown): string {
  if (!rawInput || typeof rawInput !== "object") return "";
  const input = rawInput as Record<string, unknown>;
  for (const key of ["file_path", "path", "pattern", "url", "query", "directory", "name", "skill"]) {
    const value = input[key];
    if (typeof value === "string" && value) return value;
  }
  return "";
}

/** The step the plan is on: the first in progress, else the first pending. */

export function currentStepIndex(plan: readonly PlanEntry[] = []): number {
  const running = plan.findIndex((entry) => entry.status === "in_progress");
  if (running >= 0) return running;
  return plan.findIndex((entry) => entry.status === "pending");
}

/**
 * What assistant-activity should say for an event, in the run-transition
 * vocabulary it already maps (preparing/retrieving/generating/
 * awaitingCommit/committed/aborted/failed). Null when nothing changes.
 */

export function activityTransition(event: RunEvent | null | undefined, view: RunView | null): string | null {
  const data = event || {};
  if (data.type === "status") {
    if (data.state === "starting") return "preparing";
    if (data.state === "running") return "generating";
    if (data.state === "stopped") return "aborted";
    if (data.state === "error") return "failed";
    if (data.state === "done") return (view?.changes?.count || 0) > 0 ? "awaitingCommit" : "committed";
    return null;
  }
  if (data.type === "tool_call") {
    return ["read", "glob", "grep", "ls", "web_search", "web_fetch"].includes(String(data.title || ""))
      ? "retrieving"
      : "generating";
  }
  if (data.type === "assistant_text") return "generating";
  return null;
}

/** +N −M from a unified diff. */

export function diffStats(diff = ""): { added: number; removed: number } {
  let added = 0;
  let removed = 0;
  for (const line of String(diff).split("\n")) {
    if (line.startsWith("+++") || line.startsWith("---")) continue;
    if (line.startsWith("+")) added += 1;
    else if (line.startsWith("-")) removed += 1;
  }
  return { added, removed };
}

// ---- Engine proposals (放回窗口「提议」标签) ---------------------------------
//
// A proposal is a candidate the engine wrote into a write-only directory in
// the shadow (docs/AGENT-HARNESS.md → Proposals). Everything here treats
// payload values as data to show and to file through an existing entry —
// never as instructions.

/** A proposal's payload: open by kind, so values stay data until a reader shows them. */
export interface ProposalPayload {
  quoted?: unknown;
  source?: unknown;
  note?: unknown;
  quote?: unknown;
  comment?: unknown;
  files?: Array<{ name?: unknown; content?: unknown }>;
  summary?: unknown;
  role?: unknown;
  task?: unknown;
}

/** One proposal as the window holds it: fetched payloads plus this tab's decisions. */
export interface ProposalLike {
  id?: string;
  kind?: string;
  title?: unknown;
  reason?: unknown;
  status?: string;
  payload?: ProposalPayload;
  turnId?: string | undefined;
  n?: number;
}

/** The label a proposal row carries, by kind. */

export function proposalBadge(proposal: ProposalLike = {}): { key: string } {
  return proposal.kind === "scrap"
    ? { key: "agent_proposal_kind_scrap" }
    : proposal.kind === "review"
      ? { key: "agent_proposal_kind_review" }
      : proposal.kind === "restore"
        ? { key: "agent_proposal_kind_restore" }
        : { key: "agent_proposal_kind_other" };
}

/**
 * A scrap proposal's body: the passage verbatim, then where it came from —
 * the desk's own clip shape and labels (the source line Finder drops uses),
 * so Scrapbook stacks it with sources in the writer's language. Nothing is
 * summarised.
 */

export function scrapBody(proposal: ProposalLike = {}): string {
  const payload = proposal.payload || {};
  const lines = [
    String(payload.quoted || "").trimEnd(),
    "",
    tr("clipping_drop_source_line", String(payload.source || "")),
  ];
  if (payload.note) lines.push(tr("agent_proposal_note_line", String(payload.note)));
  return lines.join("\n");
}

/** A review comment as review-comments.js's model holds it. */
export interface ReviewCommentMade {
  ok: true;
  text: string;
  author: { role: "reviewer"; name: string };
  anchor: { quote: string; prefix: string; suffix: string; offset: number };
}

/** Why a review proposal is not attached at all. */
export interface ReviewCommentRefused {
  ok: false;
  reason: "no_manuscript" | "anchor_not_found" | "incomplete";
}

export type ReviewCommentResult = ReviewCommentMade | ReviewCommentRefused;

/** The desk context a review proposal is checked against. */
export interface ReviewContext {
  manuscript?: string | null | undefined;
  engineName?: string;
}

/**
 * A review proposal as a review comment, in review-comments.js's own model.
 * The author is the engine's name (a reviewer, never the writer), and the
 * comment is attached only when its anchor quote is really in the
 * manuscript: a quote that matches nothing is not attached at all — the
 * writer locates it, rather than the desk guessing.
 */
export function reviewCommentFromProposal(proposal: ProposalLike, context: ReviewContext): ReviewCommentResult {
  const payload = proposal?.payload || {};
  const quote = String(payload.quote || "");
  const comment = String(payload.comment || "");
  const name = String(context?.engineName || "").trim();
  if (!quote.trim() || !comment.trim() || !name) return { ok: false, reason: "incomplete" };
  const manuscript = context?.manuscript;
  if (manuscript === null || manuscript === undefined) return { ok: false, reason: "no_manuscript" };
  if (!manuscript.includes(quote)) return { ok: false, reason: "anchor_not_found" };
  return {
    ok: true,
    text: comment,
    author: { role: "reviewer", name },
    anchor: { quote, prefix: "", suffix: "", offset: 0 },
  };
}

/** What happened to one accepted proposal: the entry that took it, or a refusal. */
export interface DispatchDone {
  done: string;
  staged?: string[];
}

/** A refused proposal keeps `done` absent, so the caller leaves it pending. */
export interface DispatchRefused {
  done?: undefined;
  ok: false;
  reason: "no_manuscript" | "anchor_not_found" | "incomplete";
}

export type DispatchResult = DispatchDone | DispatchRefused;

/**
 * The desk entries a proposal's kind already has. Each is optional: a handler
 * the window does not pass cannot accept that kind.
 */
export interface ProposalHandlers {
  engineName?: string;
  manuscript?: string | null | (() => string | null);
  saveScrap?: (title: string, body: string) => void;
  attachReview?: (made: ReviewCommentMade) => boolean;
  stageRestore?: (proposal: ProposalLike) => Promise<{ staged: string[] }> | { staged: string[] };
}

/**
 * Hand one accepted proposal to the entry its kind already has: a scrap to
 * Scrapbook, a review note to the review-comments model, a restore to the
 * staged files that then wait in the files tab for the ordinary per-file
 * put-back confirmation. No kind writes anywhere else.
 */
export async function dispatchProposal(
  proposal: ProposalLike,
  handlers: ProposalHandlers = {},
): Promise<DispatchResult> {
  const kind = String(proposal?.kind || "");
  if (kind === "scrap" && handlers.saveScrap) {
    handlers.saveScrap(String(proposal.title || ""), scrapBody(proposal));
    return { done: "scrap" };
  }
  if (kind === "review") {
    const manuscript = typeof handlers.manuscript === "function" ? handlers.manuscript() : handlers.manuscript;
    const made = reviewCommentFromProposal(proposal, { manuscript, engineName: handlers.engineName || "" });
    if (!made.ok) return made;
    if (handlers.attachReview) {
      // The entry's own word: a refused attach leaves the proposal pending.
      const attached = handlers.attachReview(made);
      if (attached === false) return { done: "" };
    }
    return { done: "review" };
  }
  if (kind === "restore" && handlers.stageRestore) {
    const staged = await handlers.stageRestore(proposal);
    return { done: "restore", staged: staged?.staged || [] };
  }
  return { done: "" };
}

/** The provider settings the engine is chosen from. */
export interface EngineChoiceInput {
  cloudActive?: boolean;
  cloudProvider?: string;
  cloudModel?: string;
  localModel?: string;
}

/** The engine (and optional model) ClioTalk would run. */
export interface EngineChoice {
  engine: string;
  model: string;
}

/**
 * The engine ClioTalk would use from the existing provider settings: the
 * active cloud provider when it is DeepSeek or Anthropic, else LM Studio
 * with the local model.
 */

export function engineChoice({
  cloudActive = false,
  cloudProvider = "",
  cloudModel = "",
  localModel = "",
}: EngineChoiceInput = {}): EngineChoice {
  if (cloudActive && (cloudProvider === "deepseek" || cloudProvider === "anthropic")) {
    return { engine: cloudProvider, model: cloudModel && cloudModel !== "default" ? cloudModel : "" };
  }
  if (localModel) return { engine: "lmstudio", model: localModel };
  return { engine: "deepseek", model: "" };
}

/** Engines whose credential check the note reads (`false` means no key). */
export interface EngineKeys {
  "claude-code"?: boolean;
  codex?: boolean;
  deepseek?: boolean;
  [engine: string]: boolean | undefined;
}

/** Under Anthropic, web search runs on the writer's DeepSeek key; say so. Claude Code says what it may do, or that it has no credential. */

export function engineNoteKey(engine: string, keys: EngineKeys = {}): string {
  if (engine === "claude-code")
    return keys["claude-code"] === false ? "agent_claude_code_no_key" : "agent_claude_code_note";
  if (engine === "codex") return keys.codex === false ? "agent_codex_no_login" : "agent_codex_note";
  if (engine === "anthropic" && keys.deepseek) return "agent_web_search_via_deepseek";
  if (engine === "anthropic" && !keys.deepseek) return "agent_web_search_off";
  return "";
}

// ---- The web engine (cloud sandbox) ---------------------------------------
//
// One UI, two engines. On this Mac the engine host works in a shared folder;
// on the public web each run gets a disposable container and only the
// Project Hard Disk files the writer ticks travel (docs/AGENT-HARNESS.md,
// "Cloud sandbox (web)").

/** What the public-access capabilities say about the engines. */
export interface AgentFeatures {
  agent_harness?: boolean;
  agent_cloud?: boolean;
}

/** Which engine 代理 drives: "harness" (this Mac), "cloud" (web) or "" (none). */

export function engineKind(features: AgentFeatures | null | undefined): string {
  if (!features || typeof features !== "object") return "harness";
  if (features.agent_harness) return "harness";
  if (features.agent_cloud) return "cloud";
  return features.agent_harness === false ? "" : "harness";
}

/** One cloud stream event: its type, and the data reduceEvent folds. */
export interface CloudStreamEvent {
  type?: string;
  data?: Record<string, unknown>;
}

/** A cloud stream event ({ type, seq, data }) in the shape reduceEvent reads. */

export function cloudEvent(event: CloudStreamEvent = {}): RunEvent {
  return { ...(event.data || {}), type: String(event.type || "") } as RunEvent;
}

/** The provider settings a cloud allowance is read from. */
export interface CloudAllowanceInput {
  credentialMode?: string;
  shared?: boolean;
}

/** Whose allowance a cloud run spends: the writer's own key wins. */
export function cloudAllowance({ credentialMode = "", shared = false }: CloudAllowanceInput = {}): string {
  if (credentialMode === "byok") return "byok";
  return shared ? "shared" : "";
}

/** The agent's shared allowance block of /api/agent-cloud/status. */
export interface CloudSharedAllowance {
  runs_left?: unknown;
  runs_per_day?: unknown;
  site_open?: unknown;
}

/** The caps the server reported for one allowance. */
export interface CloudAllowanceCaps {
  max_upload_files?: unknown;
  max_upload_bytes?: unknown;
  max_run_tokens?: unknown;
}

/** The part of /api/agent-cloud/status the window reads. */
export interface AgentCloudStatus {
  available?: boolean;
  reason?: string;
  availableRuns?: unknown;
  models?: string[];
  shared?: boolean;
  shared_allowance?: CloudSharedAllowance | null;
  caps?: Record<string, CloudAllowanceCaps | undefined>;
}

/** The shared allowance as the strip's one line reads it. */
export interface CloudSharedLine {
  runsLeft: number;
  runsPerDay: number;
  closed: boolean;
}

/** The agent's own shared allowance (not the chat one), or null when unreported. */

export function cloudSharedLine(status: AgentCloudStatus | null | undefined): CloudSharedLine | null {
  const shared = status?.shared_allowance;
  if (!shared) return null;
  const runsLeft = Math.max(0, Number(shared.runs_left) || 0);
  return {
    runsLeft,
    runsPerDay: Number(shared.runs_per_day) || 0,
    closed: shared.site_open === false || runsLeft === 0,
  };
}

/** The upload caps the server reported for an allowance. */
export interface CloudCaps {
  maxFiles: number;
  maxBytes: number;
  maxRunTokens: number;
}

/** The upload caps an allowance carries, or null. */

export function cloudCaps(status: AgentCloudStatus | null | undefined, allowance: string): CloudCaps | null {
  const caps = status?.caps?.[allowance];
  if (!caps) return null;
  return {
    maxFiles: Number(caps.max_upload_files) || 0,
    maxBytes: Number(caps.max_upload_bytes) || 0,
    maxRunTokens: Number(caps.max_run_tokens) || 0,
  };
}

/** Whether a run has neared its known cap (the one-line notice). */

export function usageNearCap(used: unknown, cap: unknown): boolean {
  const limit = Number(cap) || 0;
  return limit > 0 && (Number(used) || 0) / limit >= 0.8;
}

/**
 * The put-back window opens on the tab that has items: proposals when no
 * file change waits, files otherwise (and when both wait, files — 放回 is
 * the window's main work).
 */

export function putBackInitialTab(changes: readonly unknown[] = [], proposals: readonly unknown[] = []): string {
  return changes.length ? "files" : proposals.length ? "proposals" : "files";
}

/** What the strip may discard: a run with nothing left to put back. */
export interface DiscardableRun {
  runId: string;
  pendingChanges: number;
  pendingProposals?: number;
}

/**
 * The newest finished run when nothing waits in it — the one a strip-side
 * 丢弃 cleans up (a no-change run used to stay on disk with no way out).
 * A run with something to put back is the put-back window's job; a working
 * run offers nothing.
 */

export function discardableRun(runs: readonly DiscardableRun[] = [], busy = false): DiscardableRun | null {
  if (busy) return null;
  const latest = runs[0];
  return latest && !(latest.pendingChanges > 0 || Number(latest.pendingProposals) > 0) ? latest : null;
}

/** A Project Hard Disk file the web run may travel with, as the picker reads it. */
export interface PickableSourceFile {
  id?: unknown;
  name?: unknown;
  type?: unknown;
  projectId?: unknown;
  format?: unknown;
  body?: unknown;
  byteLength?: unknown;
}

/** The picker's row for one travellable file. */
export interface PickableFile {
  id: string;
  name: string;
  format: string;
  size: number;
}

/** Project Hard Disk files of one project that can travel: text and Office. */

export function pickableFiles(files: readonly PickableSourceFile[] = [], projectId = ""): PickableFile[] {
  const encoder = new TextEncoder();
  return files
    .filter(
      (item) =>
        item &&
        item.projectId === projectId &&
        (item.type === "text" || (item.type === "office" && /^(?:docx|xlsx|pptx)$/.test(String(item.format || "")))),
    )
    .map((item) => ({
      id: String(item.id),
      name: String(item.name || ""),
      format: item.type === "office" ? String(item.format) : "",
      size: item.type === "text" ? encoder.encode(String(item.body || "")).length : Number(item.byteLength) || 0,
    }));
}

/** The picker's running total, against the caps (null caps: unknown). */
export interface UploadSummary {
  count: number;
  bytes: number;
  maxFiles: number;
  maxBytes: number;
  over: boolean;
}

/** What the ticked files add up to, against the caps (null caps: unknown). */

export function uploadSummary(
  pickable: readonly PickableFile[] = [],
  ticked: Iterable<string> = [],
  caps: CloudCaps | null = null,
): UploadSummary {
  const wanted = new Set(ticked);
  const chosen = pickable.filter((file) => wanted.has(file.id));
  const bytes = chosen.reduce((sum, file) => sum + file.size, 0);
  const over = Boolean(caps && (chosen.length > caps.maxFiles || bytes > caps.maxBytes));
  return { count: chosen.length, bytes, maxFiles: caps?.maxFiles || 0, maxBytes: caps?.maxBytes || 0, over };
}

/** One file change of a run, as the review and put-back read it. */
export interface FileChange {
  path: string;
  kind?: string;
  diff?: string;
  content?: string;
  binary?: boolean;
  notShown?: string;
  sha256?: string | null;
  baseSha256?: string;
  sizeBefore?: unknown;
  sizeAfter?: unknown;
}

/** One upload entry of a cloud run, as the put-back applies against it. */
export interface CloudUploadEntryLike {
  fileId: string;
  sha256?: string;
}

/** The rows a cloud apply reports back. */
export interface CloudAppliedChange {
  path: string;
  kind?: string;
  fileId?: string;
}

export interface CloudConflict {
  path: string;
  reason: string;
}

export interface CloudApplyResult {
  applied?: CloudAppliedChange[];
  conflicts?: CloudConflict[];
  pendingDeletes?: string[];
}

/** The context one cloud apply is told. */
export interface CloudApplyContext {
  runId: string;
  entries: Record<string, CloudUploadEntryLike>;
  projectId: string;
  paths: unknown[];
  overwriteConflicts: string[];
}

/** The request body one put-back carries, either engine. */
export interface PutBackBody {
  paths?: unknown[];
  overwriteConflicts?: unknown[];
  confirmDeletes?: unknown[];
  confirmUnshown?: unknown[];
}

/** Everything cloudPutBack needs, passed by putBackEngine. */
export interface CloudPutBackInput {
  apply: (changes: readonly FileChange[], context: CloudApplyContext) => Promise<CloudApplyResult>;
  changes?: readonly FileChange[];
  body?: PutBackBody;
  entries?: Record<string, CloudUploadEntryLike>;
  projectId?: string;
  runId?: string;
  currentSha: (fileId: string) => Promise<string>;
  trash: (fileId: string) => Promise<void>;
}

/** What cloudPutBack resolves with: the apply's answer plus the declined lists. */
export interface CloudPutBackResult extends CloudApplyResult {
  applied: CloudAppliedChange[];
  conflicts: CloudConflict[];
  pendingDeletes: string[];
}

/**
 * The cloud half of a put-back, behind the same request runPutBack sends.
 * Edits go through applyCloudChanges (which checks each against the
 * uploaded hash). Deletes come back from it unapplied; only the ones the
 * writer confirmed go to the Trash, after the same hash check, and a
 * conflict waits for 「仍然覆盖」.
 */

export async function cloudPutBack({
  apply,
  changes = [],
  body = {},
  entries = {},
  projectId = "",
  runId = "",
  currentSha,
  trash,
}: CloudPutBackInput): Promise<CloudPutBackResult> {
  const overwrite = (body.overwriteConflicts || []).map(String);
  const result = await apply(changes, {
    runId,
    entries,
    projectId,
    paths: body.paths || [],
    overwriteConflicts: overwrite,
  });
  const confirmed = new Set([...(body.confirmDeletes || []), ...overwrite]);
  const applied = [...(result.applied || [])];
  const conflicts = [...(result.conflicts || [])];

  const pendingDeletes: string[] = [];
  for (const path of result.pendingDeletes || []) {
    if (!confirmed.has(path)) {
      pendingDeletes.push(path);
      continue;
    }
    const entry = entries[path];
    if (!entry) {
      conflicts.push({ path, reason: "not-uploaded" });
      continue;
    }
    const change = changes.find((candidate) => candidate.path === path) || { path };
    // eslint-disable-next-line no-await-in-loop
    const current = await currentSha(entry.fileId);
    if (current && current !== (change.baseSha256 || entry.sha256) && !overwrite.includes(path)) {
      conflicts.push({ path, reason: "changed-since-upload" });
      continue;
    }
    // A file already gone from the desk needs no Trash.
    // eslint-disable-next-line no-await-in-loop
    if (current) await trash(entry.fileId);
    applied.push({ path, kind: "deleted", fileId: entry.fileId });
  }
  return { ...result, applied, conflicts, pendingDeletes };
}

/** Incremental Server-Sent Events parser. */

export function parseSse(buffer: string): { events: RunEvent[]; rest: string } {
  const events: RunEvent[] = [];
  const blocks = String(buffer).split(/\n\n/);
  const rest = blocks.pop() || "";
  for (const block of blocks) {
    let type = "message";
    const data: string[] = [];
    for (const line of block.split("\n")) {
      if (line.startsWith("event:")) type = line.slice(6).trim();
      else if (line.startsWith("data:")) data.push(line.slice(5).replace(/^ /, ""));
    }
    if (!data.length) continue;
    try {
      events.push({ type, ...JSON.parse(data.join("\n")) });
    } catch {}
  }
  return { events, rest };
}

/**
 * A server refusal or run error as the writer reads it: the code's own line
 * from the translation tables (agent_error_<code>) when one exists, else
 * the server's English text — a code the tables have not met yet never
 * shows up naked.
 */

export function agentErrorText(error: unknown): string {
  // A thrown value is unknown: read the two fields the desk words it by.
  const info = (error ?? {}) as { code?: unknown; message?: unknown };
  const code = String(info.code || "");
  if (code) {
    const key = `agent_error_${code}`;
    const line = tr(key);
    if (line && line !== key) return line;
  }
  return String(info.message || code || "");
}

// ---- A reload on the web: the page's own memory of its runs ---------------

/** One run record this tab remembered (sessionStorage, cliotalk-agent-cloud.js). */
export interface CloudSavedRunRecord {
  runId?: string;
  fileIds?: string[];
  model?: string;
  entries?: Record<string, CloudUploadEntryLike>;
  projectId?: string;
  pending?: unknown;
  applied?: string[];
  decisions?: Array<[string, string]>;
  ended?: boolean;
}

/** The run the window keeps in state.cloudRuns. */
export interface SeededCloudRun {
  entries: Record<string, CloudUploadEntryLike>;
  projectId: string;
  pending: number;
  applied: Set<string>;
  proposals: unknown[];
  decisions: Map<string, string>;
}

/**
 * Rebuild state.cloudRuns from what the page remembered (sessionStorage,
 * cliotalk-agent-cloud.js). Returns the records whose run had not ended —
 * at most one can exist (one working run per session on the server).
 */

export function seedCloudRuns(cloudRuns: Map<string, SeededCloudRun>, records: unknown): CloudSavedRunRecord[] {
  const open: CloudSavedRunRecord[] = [];
  const saved = Array.isArray(records) ? (records as CloudSavedRunRecord[]) : [];
  for (const record of saved) {
    if (!record?.runId || cloudRuns.has(record.runId)) continue;
    cloudRuns.set(record.runId, {
      entries: record.entries || {},
      projectId: String(record.projectId || ""),
      pending: Number(record.pending) || 0,
      applied: new Set(record.applied || []),
      proposals: [],
      decisions: new Map(record.decisions || []),
    });
    if (!record.ended) open.push(record);
  }
  return open;
}
