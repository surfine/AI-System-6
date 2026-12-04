// ClioCode window (M9.6) — the page-side client of /api/cliocode/*.
//
// The engine host (apps/server/server/cliocode/*) works in place over a code
// folder the writer granted, asks before it acts according to the permission
// mode, checkpoints before each writing call and can rewind to a checkpoint.
// This module is the desk's half: grant a folder, pick a mode, start/stop a
// run, show tool calls, answer each approval card (allow once / allow for this
// session / reject), list checkpoints and rewind.
//
// The window is built on the ClioTalk shell (cliotalk-shell.js, its skins in
// 99-cliotalk-shell.css): the sidebar lists the granted folders and the
// sessions (runs) in the chosen one; the thread carries the prompt, the
// engine's words, its work log and the shell's own plan and permission
// cards; the right-hand panel shows the proposed changes as a file list and
// a unified diff, and the checkpoint timeline with a rewind at each point.
//
// The reducer and the proposed changes are in model.ts; the controller below
// touches no DOM either, so the contract can run both in a VM; the window is
// a thin render of the controller's view.
//
// Moved line for line from app/features/code.js (stack plan P3), which is now
// the installer: its loader (ensureClioTalkAgentModule) brings the islands
// bundle in first, and the module calls installClioCodeWindow() when it loads
// (template §2), so the names appear exactly when they did before.
//
// No signals and no Preact views here, on purpose. The controller's state is
// one mutable object that AISystem6ClioCode.state() hands out (the contract
// writes its prompt directly), and every render is coalesced into one
// animation frame by schedule(); a signal would add a second, synchronous
// repaint path the classic window never had. The prompt is a typing surface
// (IME ruling, template §4) and the shell's cards are kept as records so a
// re-render never rebuilds a card under the writer's click; both rule out
// handing those nodes to a renderer that re-keys them.
//
// Contract: tests/features/cliocode-client.test.mjs

import { loadClassicScriptOnce } from "../../../core/config.ts";
import {
  ACTIVE_STATES,
  API_RUNS,
  CLIOCODE_LOCAL_STRINGS,
  type ClioCodeCard,
  type ClioCodeCheckpoint,
  type ClioCodeSseEvent,
  type ClioCodeTool,
  type ClioCodeView,
  DECISIONS,
  emptyView,
  installStrings,
  language,
  lineDiff,
  MODES,
  PATH_FIELDS,
  parsePatch,
  parseSse,
  pick,
  proposedChanges,
  reduceEvent,
  TERMINAL_STATES,
  tr,
  WINDOW_NAME,
} from "./model.ts";

/**
 * One JSON answer from the agent host and the engine: every route fills the
 * fields it owns, and `api()` reads only `error`/`code` itself.
 */
interface ClioCodeApiPayload extends Record<string, unknown> {
  error?: string;
  code?: string;
  folders?: ClioCodeFolder[];
  cancelled?: boolean;
  folder?: ClioCodeFolder;
  runs?: Array<Record<string, unknown>>;
  checkpoints?: ClioCodeCheckpoint[];
  id?: string;
  runId?: string;
  state?: string;
  mode?: string;
}

interface ClioCodeFolder {
  id: string;
  name: string;
  available?: boolean;
  [field: string]: unknown;
}

interface ClioCodeRun {
  runId: string;
  folderId: string;
  folderName: string;
  title: string;
  state: string;
  mode: string;
  createdAt: string;
}

interface ClioCodeState {
  view: ClioCodeView;
  folders: ClioCodeFolder[];
  folderId: string;
  mode: string;
  prompt: string;
  busy: boolean;
  message: string;
  abort: AbortController | null;
  // The sessions: the engine's runs, newest first (GET /api/cliocode/runs).
  runs: ClioCodeRun[];
  // The run whose plan "Go Ahead" was sent for (one answer per plan).
  planSent: string;
}

/** A shell card's record: the shell builds `el` and `sync` (cliotalk-shell.js, parts.cards). */
interface ShellCardRecord {
  proposal: { id: string; title: string; reason?: string; payload: Record<string, unknown>; answer?: string };
  live: boolean;
  choices?: Record<string, string>;
  noteKey?: string;
  send: (method?: unknown, decision?: unknown) => void;
  sent: () => boolean;
  focus?: () => void;
  el: HTMLElement;
  sync: () => void;
}

interface ClioCodeUi {
  root: HTMLElement;
  side: HTMLElement;
  foldersLabel: HTMLElement;
  folders: HTMLElement;
  sessionsLabel: HTMLElement;
  sessions: HTMLElement;
  headName: HTMLElement;
  headState: HTMLElement;
  mode: HTMLSelectElement;
  scroller: HTMLElement;
  thread: HTMLElement;
  prompt: HTMLTextAreaElement;
  hint: HTMLElement;
  go: HTMLButtonElement;
  panelName: HTMLElement;
  tabs: HTMLButtonElement[];
  panelBody: HTMLElement;
}

/** A record before the shell's card call fills in its `el` and `sync`. */
type FreshCardRecord = Omit<ShellCardRecord, "el" | "sync">;

type RequestInit2 = {
  method?: string;
  headers?: Record<string, string>;
  body?: string;
  signal?: AbortSignal | undefined;
};

export function installClioCodeWindow(): void {
  if (window.ClioCodeLoaded) return;

  // ---- Transport ---------------------------------------------------------------

  /** The npm-start profile's desk link carries the per-boot token in the fragment. */
  function adoptFragmentToken(): void {
    if (window.AISystem6AgentToken) return;
    let token = "";
    try {
      const found = /(?:^|[#&])ais6-agent-token=([a-f0-9]{64})(?:&|$)/.exec(String(location.hash || ""));
      if (found) {
        token = String(found[1] || "");
        history.replaceState(null, "", location.pathname + location.search);
        sessionStorage.setItem("ai-system6-agent-token", token);
      } else {
        token = String(sessionStorage.getItem("ai-system6-agent-token") || "");
      }
    } catch {}
    if (/^[a-f0-9]{64}$/.test(token)) window.AISystem6AgentToken = token;
  }

  async function request(path: string, init: RequestInit2 = {}): Promise<Response> {
    const headers: Record<string, string> = { ...(init.headers || {}) };
    if (typeof window.AISystem6AgentToken !== "string" || !window.AISystem6AgentToken) adoptFragmentToken();
    if (typeof window.AISystem6AgentToken === "string" && window.AISystem6AgentToken) {
      headers["X-AI-System6-Agent-Token"] = window.AISystem6AgentToken;
    }
    const lang = language();
    if (lang) headers["X-AI-System6-Language"] = lang;
    // /api/agent/folders is the shared-folder grant (the agent.harness service);
    // /api/cliocode/runs is this engine's own local route, a same-origin fetch
    // like the other lazy apps' — it stays out of the eager service table.
    if (path.startsWith("/api/cliocode/"))
      return window.AISystem6ApiOrigin.fetch(path, { ...init, headers } as RequestInit);
    return window.AISystem6Capabilities!.requestService!<Response>("agent.harness", {
      path,
      init: { ...init, headers },
    });
  }

  async function api(
    path: string,
    body?: unknown,
    method = body === undefined ? "GET" : "POST",
  ): Promise<ClioCodeApiPayload> {
    const response = await request(
      path,
      body === undefined && method === "GET"
        ? { method }
        : { method, headers: { "Content-Type": "application/json" }, body: JSON.stringify(body || {}) },
    );
    let payload: ClioCodeApiPayload = {};
    try {
      payload = await response.json();
    } catch {}
    if (!response.ok) {
      const error = new Error(payload.error || `HTTP ${response.status}`);
      (error as Error & { code?: string }).code = payload.code || "";
      throw error;
    }
    return payload;
  }

  // ---- Controller (no DOM) -----------------------------------------------------

  const state: ClioCodeState = {
    view: emptyView(),
    folders: [],
    folderId: "",
    mode: "manual",
    prompt: "",
    busy: false,
    message: "",
    abort: null,
    // The sessions: the engine's runs, newest first (GET /api/cliocode/runs).
    runs: [],
    // The run whose plan "Go Ahead" was sent for (one answer per plan).
    planSent: "",
  };
  const listeners = new Set<(current: ClioCodeState) => void>();
  const notify = () =>
    listeners.forEach((listener) => {
      try {
        listener(state);
      } catch {}
    });
  const isActive = () => ACTIVE_STATES.includes(state.view.state);

  function errorText(error: unknown): string {
    const fault = error as { message?: unknown; code?: unknown } | null | undefined;
    return String(fault?.message || fault?.code || "") || tr("cliocode_error_generic");
  }

  async function refreshFolders(): Promise<ClioCodeFolder[]> {
    const payload = await api("/api/agent/folders");
    state.folders = (payload.folders || []).filter((folder: ClioCodeFolder) => folder.available);
    if (!state.folders.some((folder) => folder.id === state.folderId)) state.folderId = state.folders[0]?.id || "";
    notify();
    return state.folders;
  }

  /** Grant a code folder through the native Chooser; ClioCode edits in place, so the grant is `change`. */
  async function grantFolder() {
    const result = await api("/api/agent/folders/choose", { level: "change" });
    if (!result.cancelled && result.folder) state.folderId = result.folder.id;
    await refreshFolders();
    return result;
  }

  function selectFolder(folderId: unknown): void {
    state.folderId = String(folderId || "");
    notify();
  }

  /**
   * Pick a mode. Before a run it is kept for the start; during a run it is
   * sent at once and takes effect on the next tool call.
   */
  async function setMode(mode: string): Promise<string> {
    if (!MODES.includes(mode)) throw new Error(`Unknown mode ${mode}`);
    state.mode = mode;
    if (state.view.runId && isActive()) {
      await api(`${API_RUNS}/${encodeURIComponent(state.view.runId)}/mode`, { mode });
      state.view = { ...state.view, mode };
    }
    notify();
    return mode;
  }

  async function streamRun(runId: string, signal: AbortSignal | undefined, after = 0): Promise<void> {
    const response = await request(`${API_RUNS}/${encodeURIComponent(runId)}/events${after ? `?after=${after}` : ""}`, {
      method: "GET",
      signal,
    });
    if (!response.ok || !response.body) throw new Error(`HTTP ${response.status}`);
    const reader = response.body.getReader();
    const decoder = new TextDecoder();
    let buffer = "";
    for (;;) {
      const { value, done } = await reader.read();
      if (done) break;
      buffer += decoder.decode(value, { stream: true });
      const parsed = parseSse(buffer);
      buffer = parsed.rest;
      for (const event of parsed.events) onEvent(event);
    }
  }

  function onEvent(event: ClioCodeSseEvent): void {
    state.view = reduceEvent(state.view, event);
    notify();
    if (event?.type === "status" && TERMINAL_STATES.includes(String(event.state || ""))) {
      void refreshCheckpoints().catch(() => {});
      void refreshRuns().catch(() => {});
    }
  }

  /** Start a run over the chosen folder and follow its events. */
  async function start(prompt: unknown = state.prompt) {
    if (isActive()) return null;
    state.prompt = String(prompt || "");
    state.message = "";
    const run = await api(API_RUNS, { folderId: state.folderId, prompt: state.prompt, mode: state.mode });
    state.view = {
      ...emptyView(),
      runId: run.id || run.runId || "",
      state: String(run.state || "starting"),
      mode: String(run.mode || state.mode),
      prompt: state.prompt,
    };
    if (state.view.mode !== state.mode && state.view.mode === "plan") state.message = tr("cliocode_plan_only");
    notify();
    const controller = typeof AbortController === "function" ? new AbortController() : null;
    state.abort = controller;
    // Fire and keep: the stream ends when the run settles.
    void streamRun(state.view.runId, controller?.signal).catch((error) => {
      if (error?.name !== "AbortError") {
        state.message = errorText(error);
        notify();
      }
    });
    void refreshRuns().catch(() => {});
    return run;
  }

  /** The sessions list: every run the engine host knows, newest first. */
  async function refreshRuns(): Promise<ClioCodeRun[]> {
    const payload = await api(API_RUNS);
    state.runs = (Array.isArray(payload.runs) ? payload.runs : [])
      .map((run: Record<string, unknown>) => ({
        runId: String(run.runId || run.id || ""),
        folderId: String(run.folderId || ""),
        folderName: String(run.folderName || ""),
        title: String(run.title || ""),
        state: String(run.state || ""),
        mode: String(run.mode || ""),
        createdAt: String(run.createdAt || ""),
      }))
      .filter((run: ClioCodeRun) => run.runId);
    notify();
    return state.runs;
  }

  /** Let go of the run on screen: its stream stops; the run itself goes on in the host. */
  function release(): void {
    try {
      state.abort?.abort();
    } catch {}
    state.abort = null;
  }

  /** New Session: an empty thread on the chosen folder. */
  function newSession(): boolean {
    release();
    state.view = emptyView();
    state.prompt = "";
    state.message = "";
    notify();
    return true;
  }

  /** Open a session from the list: replay its events and read its checkpoints. */
  async function openRun(runId: unknown) {
    const id = String(runId || "");
    if (!id || state.view.runId === id) return null;
    const run = state.runs.find((entry) => entry.runId === id);
    release();
    state.view = {
      ...emptyView(),
      runId: id,
      state: run?.state || "idle",
      mode: run?.mode || state.mode,
      folderName: run?.folderName || "",
      prompt: run?.title || "",
    };
    if (run?.folderId && state.folders.some((folder) => folder.id === run.folderId)) state.folderId = run.folderId;
    state.message = "";
    notify();
    const controller = typeof AbortController === "function" ? new AbortController() : null;
    state.abort = controller;
    void streamRun(id, controller?.signal).catch((error) => {
      if (error?.name !== "AbortError") {
        state.message = errorText(error);
        notify();
      }
    });
    return refreshCheckpoints().catch(() => []);
  }

  /**
   * Go Ahead on a plan made in Plan mode: during the run the mode becomes
   * Ask for everything (it takes effect on the next tool call); after it, a
   * new run in that mode carries the plan out. The plan itself never writes.
   */
  async function goAhead() {
    const view = state.view;
    if (!view.plan.length || state.planSent === view.runId) return null;
    state.planSent = view.runId;
    notify();
    try {
      if (isActive()) return await setMode("manual");
      state.mode = "manual";
      const steps = view.plan.map((entry, index) => `${index + 1}. ${entry.content}`).join("\n");
      return await start(`${view.prompt}\n\n${tr("cliocode_plan_carry")}\n${steps}`.trim());
    } catch (error) {
      state.planSent = "";
      state.message = errorText(error);
      notify();
      throw error;
    }
  }

  async function stop() {
    if (!state.view.runId) return null;
    const result = await api(`${API_RUNS}/${encodeURIComponent(state.view.runId)}/stop`, {});
    return result;
  }

  /**
   * Answer one approval card. The card goes to `answering` before the POST, so
   * a second click on the same card is a no-op (one answer per card); the
   * server's `permission` event, or the 200 itself, settles it.
   */
  async function answerPermission(toolCallId: string, decision: "allow" | "allow_session" | "deny") {
    if (!DECISIONS.includes(decision)) throw new Error(`Unknown decision ${decision}`);
    const card = state.view.approvals.find((entry) => entry.toolCallId === toolCallId);
    if (!card || card.status !== "pending") return null;
    const mark = (patch: Partial<ClioCodeCard>) => {
      state.view = {
        ...state.view,
        approvals: state.view.approvals.map((entry) =>
          entry.toolCallId === toolCallId ? { ...entry, ...patch } : entry,
        ),
      };
      notify();
    };
    mark({ status: "answering", decision });
    try {
      const result = await api(`${API_RUNS}/${encodeURIComponent(state.view.runId)}/permission`, {
        toolCallId,
        decision,
      });
      mark({ status: "decided", decision });
      return result;
    } catch (error) {
      // The server refused or the request failed: the card is open again so
      // the writer can answer, unless the server says it was already answered.
      mark(
        (error as { code?: unknown } | null)?.code === "permission_unknown"
          ? { status: "decided", decision }
          : { status: "pending", decision: "" },
      );
      state.message = errorText(error);
      notify();
      throw error;
    }
  }

  async function refreshCheckpoints() {
    if (!state.view.runId) return [];
    const payload = await api(`${API_RUNS}/${encodeURIComponent(state.view.runId)}/checkpoints`);
    state.view = {
      ...state.view,
      checkpoints: (payload.checkpoints || []).map((cp: ClioCodeCheckpoint) => ({
        id: Number(cp.id),
        toolCallId: String(cp.toolCallId || ""),
        action: String(cp.action || ""),
        title: String(cp.title || ""),
        files: cp.files || [],
      })),
    };
    notify();
    return state.view.checkpoints;
  }

  /** Rewind the folder to a checkpoint of this run (the engine must not be working). */
  async function rewind(checkpointId: unknown) {
    const id = Number(checkpointId);
    if (!state.view.runId || !Number.isInteger(id) || id < 1) throw new Error("A checkpoint id is needed.");
    try {
      const result = await api(`${API_RUNS}/${encodeURIComponent(state.view.runId)}/rewind`, { toCheckpoint: id });
      state.view = reduceEvent(state.view, { type: "rewind", toCheckpoint: id });
      notify();
      return result;
    } catch (error) {
      state.message = errorText(error);
      notify();
      throw error;
    }
  }

  // ---- Window ------------------------------------------------------------------

  const winEl = () => document.querySelector<HTMLElement>(`[data-window="${WINDOW_NAME}"]`);
  const shellParts = () => window.AISystem6ClioTalkShell?.parts || null;
  // Filled by build(); every render reads it only after build() has run.
  const ui = {} as ClioCodeUi;
  // toolCallId (or "plan") -> the shell card's record, kept so a re-render
  // never rebuilds a card under the writer's click.
  const records = new Map<string, ShellCardRecord>();
  let panelTab = "changes";
  let chosenChange = "";
  let frame = 0;
  let sideKey = "";

  function el<Tag extends keyof HTMLElementTagNameMap>(
    tag: Tag,
    className = "",
    text = "",
  ): HTMLElementTagNameMap[Tag] {
    const node = document.createElement(tag);
    if (className) node.className = className;
    if (text) node.textContent = text;
    return node;
  }

  function button(label: string, onClick: () => unknown, className = "btn"): HTMLButtonElement {
    const node = el("button", className, label);
    node.type = "button";
    node.addEventListener("click", () => {
      Promise.resolve(onClick()).catch(() => {});
    });
    return node;
  }

  function sideRow(iconName: string, labelKey: string, onClick: () => unknown): HTMLButtonElement {
    const row = button("", onClick, "cl-side-row");
    const svg = shellParts()?.icon(iconName);
    if (svg) row.append(svg);
    const label = el("span");
    label.dataset.i18n = labelKey;
    label.textContent = tr(labelKey);
    row.append(label);
    return row;
  }

  function stateLabel(): string {
    const key = `cliocode_state_${state.view.state}`;
    const label = tr(key);
    return label === key ? tr("cliocode_idle") : label;
  }

  function syncSkin(): void {
    if (ui.root) ui.root.dataset.skin = shellParts()?.skinFor(document.body.dataset.theme) || "classic";
  }

  const schedule = () => {
    if (frame) return;
    frame =
      typeof requestAnimationFrame === "function"
        ? requestAnimationFrame(() => {
            frame = 0;
            render();
          })
        : 0;
    if (!frame) render();
  };

  function installWindow(): HTMLElement | null {
    if (winEl()) return winEl();
    installStrings();
    const win = window.AISystem6ApplicationShell!.createWindow({
      windowName: WINDOW_NAME,
      windowClass: "clio-code-window",
      labelledBy: "clio-code-title",
      // Naming law: ClioCode stays untranslated, like ClioTalk and ClioProject.
      title: "ClioCode",
      statusClass: "compact-status-bar",
      statusHtml: `<span class="status-bar-leading" data-cc-status></span>`,
      paneClass: "clio-code-pane",
      paneHtml: `<div class="clio-shell clio-code-shell" data-cc-root></div>`,
    }) as HTMLElement;
    build(win.querySelector("[data-cc-root]") as HTMLElement);
    syncSkin();
    new MutationObserver(syncSkin).observe(document.body, { attributes: true, attributeFilter: ["data-theme"] });
    // A language switch: the words go back into the tables, and the cards
    // (whose labels are drawn) are made again.
    new MutationObserver(() => {
      installStrings();
      records.clear();
      sideKey = "";
      render();
    }).observe(document.documentElement, { attributes: true, attributeFilter: ["lang"] });
    listeners.add(schedule);
    render();
    void refreshFolders().catch(() => {});
    void refreshRuns().catch(() => {});
    return win;
  }

  function build(root: HTMLElement): void {
    ui.root = root;
    const side = el("nav", "clio-sidebar cc-sidebar");
    side.setAttribute("aria-label", "ClioCode");
    ui.side = side;
    ui.foldersLabel = el("div", "cl-side-label");
    ui.folders = el("div", "cl-recent-list");
    ui.sessionsLabel = el("div", "cl-side-label");
    ui.sessions = el("div", "cl-recent-list");
    side.append(
      sideRow("plus", "new_session", newSession),
      sideRow("folder", "agent_choose_folder", grantFolder),
      ui.foldersLabel,
      ui.folders,
      ui.sessionsLabel,
      ui.sessions,
    );

    const main = el("div", "clio-main cc-main");
    const head = el("div", "cc-head");
    ui.headName = el("span", "cc-head-name");
    ui.headState = el("span", "cc-head-state");
    const wrap = el("div", "select-wrap cc-head-mode");
    ui.mode = el("select");
    for (const mode of MODES) {
      const option = el("option");
      option.value = mode;
      ui.mode.append(option);
    }
    ui.mode.addEventListener("change", () => {
      void setMode(ui.mode.value).catch(() => {});
    });
    wrap.append(ui.mode);
    head.append(ui.headName, ui.headState, wrap);
    ui.scroller = el("div", "cc-thread");
    ui.thread = el("div", "clio-task cc-task");
    ui.scroller.append(ui.thread);

    const composer = el("form", "cc-composer");
    ui.prompt = el("textarea");
    ui.prompt.rows = 3;
    ui.prompt.addEventListener("input", () => {
      state.prompt = ui.prompt.value;
      ui.go.disabled = !isActive() && (!state.folderId || !state.prompt.trim());
    });
    // ⌘Return starts, as Return sends in ClioTalk; a plain Return is a new line (code prompts have them).
    ui.prompt.addEventListener("keydown", (event) => {
      if (event.key === "Enter" && (event.metaKey || event.ctrlKey) && !ui.go.disabled) {
        event.preventDefault();
        composer.requestSubmit();
      }
    });
    const bar = el("div", "cc-bar cc-composer-bar");
    ui.hint = el("span", "cc-composer-hint");
    ui.hint.setAttribute("role", "status");
    ui.go = el("button", "btn default");
    ui.go.type = "submit";
    bar.append(ui.hint, ui.go);
    composer.append(ui.prompt, bar);
    composer.addEventListener("submit", (event) => {
      event.preventDefault();
      Promise.resolve(isActive() ? stop() : start()).catch((error) => {
        state.message = errorText(error);
        notify();
      });
    });
    main.append(head, ui.scroller, composer);

    const panel = el("aside", "clio-panel cc-panel");
    const panelHead = el("div", "cl-panel-head");
    ui.panelName = el("span", "cl-panel-name");
    const tabs = el("div", "cl-tabs");
    ui.tabs = [
      ["changes", "cliocode_changes"],
      ["checkpoints", "cliocode_checkpoints"],
    ].map(([id, key]) => {
      const tab = button(
        "",
        () => {
          panelTab = String(id || "");
          render();
        },
        "btn cl-tab",
      );
      tab.dataset.view = String(id || "");
      tab.dataset.key = String(key || "");
      return tab;
    });
    tabs.append(...ui.tabs);
    panelHead.append(ui.panelName, tabs);
    ui.panelBody = el("div", "cl-panel-body cc-panel-body");
    ui.panelBody.tabIndex = 0;
    panel.append(panelHead, ui.panelBody);
    root.append(side, main, panel);
  }

  function render(): void {
    const win = winEl();
    if (!win || !ui.root) return;
    const view = state.view;
    const active = isActive();
    const status = win.querySelector("[data-cc-status]");
    const folder = state.folders.find((entry) => entry.id === state.folderId);
    const place = view.folderName || folder?.name || "";
    if (status) status.textContent = `${place ? `${place} · ` : ""}${stateLabel()}`;
    renderSidebar();

    ui.headName.textContent = place || tr("cliocode_no_folder");
    ui.headState.textContent = view.runId ? stateLabel() : "";
    ui.mode.setAttribute("aria-label", tr("cliocode_mode"));
    for (const option of [...ui.mode.options]) {
      option.textContent = tr(`cliocode_mode_${option.value}`);
    }
    ui.mode.value = view.runId && active ? view.mode : state.mode;

    renderThread(active);

    ui.prompt.placeholder = tr("cliocode_prompt");
    ui.prompt.setAttribute("aria-label", tr("cliocode_prompt"));
    if (ui.prompt.value !== state.prompt) ui.prompt.value = state.prompt;
    ui.prompt.disabled = active;
    ui.go.textContent = tr(active ? "cliocode_stop" : "cliocode_start");
    ui.go.disabled = active ? view.state === "stopping" : !state.folderId || !state.prompt.trim();
    ui.hint.textContent = state.message || view.error || (state.folders.length ? "" : tr("cliocode_no_folder"));

    renderPanel(active);
  }

  function renderSidebar(): void {
    const runs = state.runs.filter((run) => run.folderId === state.folderId);
    const key = JSON.stringify([
      state.folders.map((f) => [f.id, f.name]),
      state.folderId,
      runs.map((r) => [r.runId, r.title, r.state]),
      state.view.runId,
      document.documentElement.lang,
    ]);
    if (key === sideKey) return;
    sideKey = key;
    ui.foldersLabel.textContent = tr("cliocode_folders");
    ui.sessionsLabel.textContent = tr("cliocode_sessions");
    ui.folders.replaceChildren(
      ...state.folders.map((folder) => {
        const row = button(
          "",
          () => selectFolder(folder.id),
          `cl-recent${folder.id === state.folderId ? " is-sel" : ""}`,
        );
        const svg = shellParts()?.icon("folder");
        if (svg) row.append(svg);
        row.append(el("span", "cl-recent-name", folder.name));
        if (folder.id === state.folderId) row.setAttribute("aria-current", "true");
        return row;
      }),
    );
    if (!state.folders.length) ui.folders.append(el("div", "cl-recent-empty", tr("cliocode_no_folder")));
    ui.sessions.replaceChildren(
      ...runs.map((run) => {
        const row = button("", () => openRun(run.runId), `cl-recent${run.runId === state.view.runId ? " is-sel" : ""}`);
        row.append(el("span", "cl-recent-name", run.title || tr("cliocode_untitled")));
        const word = tr(`cliocode_state_${run.state}`);
        if (!word.startsWith("cliocode_")) row.append(el("span", "cl-key", word));
        if (run.runId === state.view.runId) row.setAttribute("aria-current", "true");
        return row;
      }),
    );
    if (!runs.length) ui.sessions.append(el("div", "cl-recent-empty", tr("cliocode_no_sessions")));
  }

  function permissionRecord(card: ClioCodeCard): HTMLElement {
    let record = records.get(card.toolCallId);
    const what = card.command || card.paths.join(", ") || card.host || card.title;
    let text = what;
    if (card.reason === "dangerous_command") {
      // Say why it is asking: the danger code names the rule that matched.
      const why =
        card.danger && CLIOCODE_LOCAL_STRINGS.en[`cliocode_danger_${card.danger}`]
          ? tr(`cliocode_danger_${card.danger}`)
          : tr("cliocode_danger_generic");
      text = `${what}. ${tr("cliocode_why")} ${why}`;
    }
    const proposal = {
      id: card.toolCallId,
      title: `${tr("cliocode_ask_about")} ${card.title || card.action}`.trim(),
      payload: { text },
      answer: card.status === "decided" ? card.decision : "",
    };
    const live = card.status !== "decided";
    if (!record) {
      const choices: Record<string, string> = card.sessionAllowed
        ? { allow: "cliocode_allow_once", allow_session: "cliocode_allow_session", deny: "cliocode_reject" }
        : { allow: "cliocode_allow_once", deny: "cliocode_reject" };
      record = {
        proposal,
        live,
        choices,
        send: (_method, decision) => {
          void answerPermission(card.toolCallId, decision as "allow" | "allow_session" | "deny").catch(() => {});
        },
        sent: () => state.view.approvals.find((entry) => entry.toolCallId === card.toolCallId)?.status === "answering",
      } as FreshCardRecord as ShellCardRecord;
      records.set(card.toolCallId, record);
      shellParts()!.cards.permission(record);
    } else {
      record.proposal = proposal;
      record.live = live;
      record.sync();
    }
    record.el.dataset.toolCallId = card.toolCallId;
    return record.el;
  }

  function planRecord(view: ClioCodeView): HTMLElement {
    const proposal = {
      id: `plan:${view.runId}`,
      title: "",
      reason: "",
      payload: { steps: view.plan.map((entry) => entry.content) },
    };
    const live = view.mode === "plan" && state.planSent !== view.runId && !!state.folderId;
    let record = records.get("plan");
    if (!record || record.proposal.id !== proposal.id) {
      record = {
        proposal,
        live,
        noteKey: "cliocode_plan_note",
        send: () => {
          void goAhead().catch(() => {});
        },
        sent: () => state.planSent === state.view.runId,
        focus: () => ui.prompt?.focus(),
      } as FreshCardRecord as ShellCardRecord;
      records.set("plan", record);
      shellParts()!.cards.plan(record);
    } else {
      record.proposal = proposal;
      record.live = live;
      record.sync();
    }
    return record.el;
  }

  function toolLine(tool: ClioCodeTool): HTMLLIElement {
    const input = tool.input || {};
    const target =
      pick(input, PATH_FIELDS) ||
      (Array.isArray(input.command) ? input.command.join(" ") : pick(input, ["command", "pattern", "url", "query"])) ||
      "";
    const row = el("li", "cc-log-row");
    row.dataset.toolId = tool.id;
    row.dataset.status = tool.status;
    row.append(el("span", "cc-log-title", tool.title || tool.kind), el("span", "cc-log-target", target));
    const word = tr(`cliocode_tool_${tool.status}`);
    row.append(el("span", "cc-log-state", word.startsWith("cliocode_") ? tool.status : word));
    return row;
  }

  function renderThread(active: boolean): void {
    const view = state.view;
    const parts = shellParts();
    const stick = ui.scroller.scrollHeight - ui.scroller.scrollTop - ui.scroller.clientHeight < 24;
    const items: HTMLElement[] = [];
    if (!view.runId && !view.prompt) {
      items.push(el("p", "cc-empty", state.folderId ? tr("cliocode_log_empty") : tr("cliocode_no_folder")));
    }
    if (view.prompt) {
      const said = el("p", "cl-task-prompt", view.prompt);
      said.setAttribute("aria-label", tr("cliocode_you"));
      items.push(said);
    }
    if (view.text) items.push(el("div", "cc-reply", view.text));
    if (view.tools.length || view.notes.length) {
      const log = el("ol", "cc-log");
      log.setAttribute("aria-label", tr("cliocode_log"));
      log.append(...view.tools.map(toolLine));
      for (const note of view.notes) {
        if (note.kind === "rewind") log.append(el("li", "cc-log-row is-note", tr("cliocode_rewound_to", note.id)));
        else if (note.kind === "output")
          log.append(
            el("li", "cc-log-row is-note", `$ ${note.command}${note.exitCode === null ? "" : `  (${note.exitCode})`}`),
          );
      }
      items.push(log);
    }
    if (parts && view.plan.length) items.push(planRecord(view));
    if (parts) for (const card of view.approvals) items.push(permissionRecord(card));
    if (view.runId && !active && !view.tools.length && !view.text && TERMINAL_STATES.includes(view.state)) {
      items.push(el("p", "cc-empty", stateLabel()));
    }
    ui.thread.replaceChildren(...items);
    if (stick) ui.scroller.scrollTop = ui.scroller.scrollHeight;
  }

  function renderPanel(active: boolean): void {
    const view = state.view;
    for (const tab of ui.tabs) {
      tab.textContent = tr(tab.dataset.key as string);
      tab.setAttribute("aria-pressed", String(tab.dataset.view === panelTab));
    }
    if (panelTab === "checkpoints") {
      ui.panelName.textContent = view.checkpoints.length ? `#${view.checkpoints.at(-1)?.id}` : "";
      ui.panelBody.replaceChildren(timeline(active));
      return;
    }
    const changes = proposedChanges(view);
    const added = changes.reduce((sum, change) => sum + change.added, 0);
    const removed = changes.reduce((sum, change) => sum + change.removed, 0);
    ui.panelName.textContent = changes.length ? `+${added} −${removed}` : "";
    if (!changes.length) {
      ui.panelBody.replaceChildren(el("p", "cc-empty", tr("cliocode_changes_empty")));
      return;
    }
    // The shown change: the one picked, else the first waiting on the writer, else the newest.
    const shown = (changes.find((change) => change.key === chosenChange) ||
      changes.find((change) => change.status === "waiting") ||
      changes.at(-1)) as (typeof changes)[number];
    const list = el("ul", "cc-files");
    for (const change of changes) {
      const item = el("li");
      const row = button(
        "",
        () => {
          chosenChange = change.key;
          render();
        },
        "cc-file",
      );
      row.setAttribute("aria-pressed", String(change === shown));
      row.dataset.status = change.status;
      const count = el("span", "cc-file-count");
      count.append(el("span", "cc-n-add", `+${change.added}`), el("span", "cc-n-del", `−${change.removed}`));
      const word = (
        {
          waiting: "cliocode_change_waiting",
          refused: "cliocode_change_refused",
          applied: "cliocode_tool_completed",
          proposed: "cliocode_tool_pending",
        } as Record<string, string>
      )[change.status];
      row.append(el("span", "cc-file-path", change.path), count, el("span", "cc-file-state", tr(String(word || ""))));
      item.append(row);
      list.append(item);
    }
    const diff = el("pre", "cc-diff");
    diff.setAttribute("aria-label", tr("cliocode_changes_label", shown.path));
    diff.tabIndex = 0;
    for (const row of shown.lines) {
      const out = el("span", `cc-line is-${row.kind}`);
      const sign = row.kind === "add" ? "+" : row.kind === "del" ? "-" : row.kind === "hunk" ? "" : " ";
      if (row.kind !== "hunk") out.append(el("span", "cc-sign", sign));
      out.append(document.createTextNode(`${row.text}\n`));
      diff.append(out);
    }
    ui.panelBody.replaceChildren(list, diff);
  }

  function timeline(active: boolean): HTMLElement {
    const view = state.view;
    if (!view.checkpoints.length) return el("p", "cc-empty", tr("cliocode_checkpoints_empty"));
    const list = el("ol", "cc-timeline");
    list.setAttribute("aria-label", tr("cliocode_checkpoints"));
    const origin = el("li", "cc-point is-origin");
    origin.append(el("span", "cc-dot"), el("div", "cc-point-title", tr("cliocode_session_start")));
    list.append(origin);
    const rewound = (view.notes.filter((note) => note.kind === "rewind").at(-1) as { id: number } | undefined)?.id;
    view.checkpoints.forEach((cp, index) => {
      const point = el("li", `cc-point${index === view.checkpoints.length - 1 ? " is-current" : ""}`);
      point.dataset.checkpoint = String(cp.id);
      const body = el("div", "cc-point-body");
      body.append(el("div", "cc-point-title", `#${cp.id} ${cp.title || cp.action}`));
      const names = cp.files
        .map((file) => `${file.path}${file.existed === false ? ` (${tr("cliocode_new_file")})` : ""}`)
        .join(", ");
      if (names) body.append(el("div", "cc-point-files", names));
      const bar = el("div", "cc-bar");
      if (rewound === cp.id) bar.append(el("span", "cc-point-mark", tr("cliocode_rewound")));
      const back = button(tr("cliocode_rewind"), () => rewind(cp.id));
      back.disabled = active;
      bar.append(back);
      body.append(bar);
      point.append(el("span", "cc-dot"), body);
      list.append(point);
    });
    return list;
  }

  async function open(): Promise<boolean> {
    // The application shell and the Clio shell (its skins, cards and sheet)
    // are not part of the loader line (boot budget); load them here.
    if (!window.AISystem6ApplicationShell && typeof loadClassicScriptOnce === "function")
      await loadClassicScriptOnce("app/core/application-shell.js");
    if (typeof window.AISystem6LazyLoader?.ensureClioTalkShellModule === "function")
      await window.AISystem6LazyLoader.ensureClioTalkShellModule().catch(() => {});
    installWindow();
    syncSkin();
    // A window attached before the shell arrived drew its sidebar without icons.
    if (!ui.side?.querySelector(".cl-ico") && shellParts()) {
      for (const [index, row] of [...ui.side.querySelectorAll(":scope > .cl-side-row")].entries()) {
        row.prepend(shellParts()!.icon(index ? "folder" : "plus"));
      }
    }
    sideKey = "";
    render();
    await window.AISystem6WindowManager.openWindow(WINDOW_NAME);
    return true;
  }

  // File and Edit join Special on ClioCode's menu bar (the lazy menu sets,
  // menus.js), so the boot carries none of it.
  const item = (action: string, labelKey: string, shortcutId = "") => ({
    type: "item",
    action,
    labelKey,
    shortcutId,
    conditionId: action,
  });
  const separator = { type: "separator" };
  window.AISystem6RegisterApplicationMenuSet?.("clioCode", [
    {
      id: "file",
      labelKey: "menu_file",
      items: [
        item("cliocode-new-session", "new_session"),
        item("cliocode-choose-folder", "agent_choose_folder"),
        separator,
        item("close-active-window", "close", "close-window"),
      ],
    },
    {
      id: "edit",
      labelKey: "menu_edit",
      items: [
        item("undo", "undo", "undo"),
        separator,
        item("copy", "copy", "copy"),
        item("select-all", "select_all", "select-all"),
      ],
    },
  ]);

  window.AISystem6ClioCode = {
    open,
    // The window registry's lazy attach: build the empty window once the shell exists.
    attach: () => (window.AISystem6ApplicationShell ? installWindow() : null),
    // The controller, for the contract and for the window above.
    reduceEvent,
    emptyView,
    parseSse,
    refreshFolders,
    grantFolder,
    selectFolder,
    setMode,
    start,
    stop,
    answerPermission,
    refreshCheckpoints,
    rewind,
    refreshRuns,
    openRun,
    newSession,
    goAhead,
    proposedChanges,
    lineDiff,
    parsePatch,
    onEvent,
    state: () => state,
    modes: MODES,
  };
  window.AISystem6Runtime?.registerApplication({
    id: "clioCode",
    windowName: WINDOW_NAME,
    mount: open,
    restore: open,
    commands: {
      "open-clio-code": { handler: () => open(), isAvailable: () => true },
      "cliocode-new-session": { handler: () => newSession(), isAvailable: () => !!winEl() },
      "cliocode-choose-folder": { handler: () => grantFolder(), isAvailable: () => !!winEl() && !isActive() },
    },
  });
  window.ClioCodeLoaded = true;
}
