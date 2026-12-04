// ClioCode (M9.6): what the window shows, from the engine's events. Pure: no
// DOM, no requests, so the contract can replay an event log in a VM.
//
// Moved line for line from app/features/code.js (stack plan P3): the strings
// the lazy module carries, the event reducer, the SSE parser and the proposed
// changes (an edit call's own arguments read as a diff). The controller and
// the window that draws this are in window.ts.

export const WINDOW_NAME = "clioCode";
export const API_RUNS = "/api/cliocode/runs";
// Bypass is not offered: the writer's Mac is never an isolated environment.
export const MODES: readonly string[] = Object.freeze(["manual", "acceptEdits", "plan", "auto"]);
export const ACTIVE_STATES: readonly string[] = Object.freeze(["starting", "running", "stopping"]);
export const TERMINAL_STATES: readonly string[] = Object.freeze(["done", "stopped", "error", "discarded"]);
export const DECISIONS: readonly string[] = Object.freeze(["allow", "allow_session", "deny"]);

// App copy lives in this lazy module: the boot budget carries only the label.
export const CLIOCODE_LOCAL_STRINGS: Record<"en" | "zh", Record<string, string>> = {
  en: {
    cliocode_folder: "Code folder",
    cliocode_choose_folder: "Choose folder…",
    cliocode_no_folder: "No code folder yet. Choose one to start.",
    cliocode_mode: "Permission mode",
    cliocode_prompt: "What should ClioCode do?",
    cliocode_start: "Start",
    cliocode_stop: "Stop",
    cliocode_idle: "Idle",
    cliocode_mode_manual: "Ask for everything",
    cliocode_mode_acceptEdits: "Accept edits",
    cliocode_mode_plan: "Plan (read only)",
    cliocode_mode_auto: "Auto",
    cliocode_state_starting: "Starting",
    cliocode_state_running: "Working",
    cliocode_state_stopping: "Stopping",
    cliocode_state_done: "Done",
    cliocode_state_stopped: "Stopped",
    cliocode_state_error: "Stopped by an error",
    cliocode_state_discarded: "Discarded",
    cliocode_log: "Work log",
    cliocode_log_empty: "Nothing yet. Click Start.",
    cliocode_approvals: "Waiting for you",
    cliocode_ask_about: "ClioCode asks to",
    cliocode_allow_once: "Allow once",
    cliocode_allow_session: "Allow for this session",
    cliocode_reject: "Reject",
    cliocode_decided_allow: "Allowed",
    cliocode_decided_allow_session: "Allowed for this session",
    cliocode_decided_deny: "Rejected",
    cliocode_checkpoints: "Checkpoints",
    cliocode_checkpoints_empty: "No checkpoint yet.",
    cliocode_rewind: "Rewind to here",
    cliocode_rewound: "Rewound",
    cliocode_files: "files",
    cliocode_new_file: "new",
    cliocode_plan_only: "This folder is not granted for changes, so the run stays in Plan mode.",
    cliocode_error_generic: "ClioCode could not do that. Try again, or check the Work log.",
    cliocode_why: "Why you are asked:",
    cliocode_danger_generic: "this command can do damage that is hard to undo",
    cliocode_danger_recursive_delete: "deletes files recursively",
    cliocode_danger_delete_outside_project: "deletes files outside the code folder",
    cliocode_danger_force_push: "force-pushes and can overwrite history on the remote",
    cliocode_danger_hard_reset: "discards uncommitted changes (git reset --hard)",
    cliocode_danger_force_clean: "deletes untracked files (git clean -f)",
    cliocode_danger_mirror_delete: "deletes files at the destination (rsync --delete)",
    cliocode_danger_recursive_chmod: "changes permissions or owners recursively",
    cliocode_danger_disk_write: "writes to a disk or wipes data",
    cliocode_danger_privilege_escalation: "runs with administrator rights",
    cliocode_danger_pipe_to_shell: "runs a script downloaded from the network",
    cliocode_danger_sensitive_path: "touches a secrets or system settings location",
  },
  zh: {
    cliocode_folder: "代码文件夹",
    cliocode_choose_folder: "选择文件夹…",
    cliocode_no_folder: "还没有代码文件夹。先选一个再开始。",
    cliocode_mode: "权限模式",
    cliocode_prompt: "要 ClioCode 做什么？",
    cliocode_start: "开始",
    cliocode_stop: "停止",
    cliocode_idle: "空闲",
    cliocode_mode_manual: "每步都问我",
    cliocode_mode_acceptEdits: "自动接受修改",
    cliocode_mode_plan: "计划（只读）",
    cliocode_mode_auto: "自动",
    cliocode_state_starting: "启动中",
    cliocode_state_running: "工作中",
    cliocode_state_stopping: "停止中",
    cliocode_state_done: "已完成",
    cliocode_state_stopped: "已停止",
    cliocode_state_error: "因错误停止",
    cliocode_state_discarded: "已丢弃",
    cliocode_log: "工作记录",
    cliocode_log_empty: "还没有记录。点「开始」。",
    cliocode_approvals: "等你回答",
    cliocode_ask_about: "ClioCode 想要",
    cliocode_allow_once: "允许一次",
    cliocode_allow_session: "本会话允许",
    cliocode_reject: "拒绝",
    cliocode_decided_allow: "已允许",
    cliocode_decided_allow_session: "本会话已允许",
    cliocode_decided_deny: "已拒绝",
    cliocode_checkpoints: "检查点",
    cliocode_checkpoints_empty: "还没有检查点。",
    cliocode_rewind: "回到这里",
    cliocode_rewound: "已回到检查点",
    cliocode_files: "个文件",
    cliocode_new_file: "新建",
    cliocode_plan_only: "这个文件夹没有修改授权，运行只能停在计划模式。",
    cliocode_error_generic: "ClioCode 没能完成这一步。请重试，或看工作记录。",
    cliocode_why: "为什么问你：",
    cliocode_danger_generic: "这条命令可能造成难以撤销的损害",
    cliocode_danger_recursive_delete: "会递归删除文件",
    cliocode_danger_delete_outside_project: "会删除代码文件夹之外的文件",
    cliocode_danger_force_push: "会强制推送，可能覆盖远端历史",
    cliocode_danger_hard_reset: "会丢掉未提交的修改（git reset --hard）",
    cliocode_danger_force_clean: "会删除未跟踪的文件（git clean -f）",
    cliocode_danger_mirror_delete: "会删除目标位置的文件（rsync --delete）",
    cliocode_danger_recursive_chmod: "会递归修改权限或所有者",
    cliocode_danger_disk_write: "会写入磁盘或抹掉数据",
    cliocode_danger_privilege_escalation: "会以管理员权限运行",
    cliocode_danger_pipe_to_shell: "会运行从网络下载的脚本",
    cliocode_danger_sensitive_path: "会碰到密钥或系统设置所在的位置",
  },
};
export const language = (): "zh" | "en" =>
  typeof document !== "undefined" &&
  String(document.documentElement?.lang || "")
    .toLowerCase()
    .startsWith("zh")
    ? "zh"
    : "en";
// The window's newer words are in the desk's translation files; the
// shell's cards read the desk's tables, so installStrings() puts these
// there too.
export const tr = (key: string, ...args: unknown[]): string => {
  const local = CLIOCODE_LOCAL_STRINGS[language() || "en"]?.[key] || CLIOCODE_LOCAL_STRINGS.en[key];
  if (local) return local;
  const globalTr = (globalThis as { tr?: (k: string, ...a: unknown[]) => string }).tr;
  return typeof globalTr === "function" ? globalTr(key, ...args) : key;
};
export function installStrings(): void {
  for (const [code, table] of [
    ["en", "AISystem6TranslationsEn"],
    ["zh", "AISystem6TranslationsZh"],
  ] as const) {
    window[table] ||= {};
    const target = window[table];
    for (const [key, value] of Object.entries(CLIOCODE_LOCAL_STRINGS[code])) if (!(key in target)) target[key] = value;
  }
}

// ---- Events -> view ----------------------------------------------------------

export interface ClioCodeTool {
  id: string;
  title: string;
  kind: string;
  status: string;
  output: string;
  input: Record<string, unknown> | null;
}

export interface ClioCodeCard {
  toolCallId: string;
  action: string;
  reason: string;
  danger: string;
  title: string;
  command: string;
  paths: string[];
  host: string;
  sessionAllowed: boolean;
  // pending -> answering (one POST in flight) -> decided
  status: string;
  decision: string;
}

export interface ClioCodeCheckpoint {
  id: number;
  toolCallId: string;
  action: string;
  title: string;
  files: Array<{ path?: string; existed?: boolean; [field: string]: unknown }>;
  at?: string;
}

export type ClioCodeNote =
  | { kind: "output"; command: string; exitCode: unknown; text: string }
  | { kind: "rewind"; id: number };

export interface ClioCodeView {
  runId: string;
  state: string;
  mode: string;
  folderName: string;
  text: string;
  prompt: string;
  plan: Array<{ content: string; status: string }>;
  tools: ClioCodeTool[];
  approvals: ClioCodeCard[];
  checkpoints: ClioCodeCheckpoint[];
  notes: ClioCodeNote[];
  error: string;
  lastSeq: number;
}

export function emptyView(): ClioCodeView {
  return {
    runId: "",
    state: "idle",
    mode: "manual",
    folderName: "",
    text: "",
    prompt: "",
    plan: [],
    tools: [],
    approvals: [],
    checkpoints: [],
    notes: [],
    error: "",
    lastSeq: 0,
  };
}

function upsertTool(tools: ClioCodeTool[], id: string, patch: Partial<ClioCodeTool>): ClioCodeTool[] {
  const found = tools.find((tool) => tool.id === id);
  if (found) return tools.map((tool) => (tool === found ? { ...tool, ...patch } : tool));
  return [...tools, { id, title: "", kind: "other", status: "pending", output: "", input: null, ...patch }];
}

export type ClioCodeSseEvent = Record<string, unknown> & { type: string };

/**
 * Fold one server event into the view. Pure: the view is replaced, never
 * mutated, so a render can compare and the contract can replay a log.
 */
export function reduceEvent(view: ClioCodeView, event: Record<string, unknown> | null | undefined): ClioCodeView {
  const next: ClioCodeView = { ...view };
  if (!event) return next;
  if (typeof event.seq === "number" && Number.isInteger(event.seq) && event.seq > next.lastSeq)
    next.lastSeq = event.seq;
  switch (String(event?.type || "")) {
    case "status":
      next.state = String(event.state || next.state);
      if (event.mode) next.mode = String(event.mode);
      if (event.folderName) next.folderName = String(event.folderName);
      break;
    case "mode":
      next.mode = String(event.mode || next.mode);
      break;
    case "assistant_text":
      next.text += String(event.text || "");
      break;
    case "tool_call":
      next.tools = upsertTool(next.tools, String(event.id || ""), {
        title: String(event.title || ""),
        kind: String(event.kind || "other"),
        status: String(event.status || "pending"),
        // The call's arguments: what an edit proposes is drawn from them.
        ...(event.rawInput && typeof event.rawInput === "object"
          ? { input: event.rawInput as Record<string, unknown> }
          : {}),
      });
      break;
    case "tool_update":
      next.tools = upsertTool(next.tools, String(event.id || ""), {
        status: String(event.status || ""),
        output: String(event.output || ""),
        ...(event.title ? { title: String(event.title) } : {}),
        ...(event.rawInput && typeof event.rawInput === "object"
          ? { input: event.rawInput as Record<string, unknown> }
          : {}),
      });
      break;
    case "plan":
      // The engine's plan (todo_write, or ACP's own): the latest replaces the last.
      next.plan = (Array.isArray(event.entries) ? event.entries : [])
        .map((entry: { content?: unknown; status?: unknown } | null) => ({
          content: String(entry?.content || ""),
          status: String(entry?.status || "pending"),
        }))
        .filter((entry: { content: string }) => entry.content);
      break;
    case "command_output":
      next.notes = [
        ...next.notes,
        {
          kind: "output",
          command: String(event.command || ""),
          exitCode: event.exitCode ?? null,
          text: String(event.output || ""),
        },
      ];
      break;
    case "permission_request":
      if (!next.approvals.some((card) => card.toolCallId === event.toolCallId)) {
        next.approvals = [
          ...next.approvals,
          {
            toolCallId: String(event.toolCallId || ""),
            action: String(event.action || event.kind || ""),
            reason: String(event.reason || ""),
            danger: String(event.danger || ""),
            title: String(event.title || ""),
            command: String(event.command || ""),
            paths: Array.isArray(event.paths) ? event.paths.map(String) : [],
            host: String(event.host || ""),
            sessionAllowed: event.sessionAllowed === true,
            // pending -> answering (one POST in flight) -> decided
            status: "pending",
            decision: "",
          },
        ];
      }
      break;
    case "permission":
      // The server's decision record settles a card (also one answered from
      // another window, or auto-decided by the mode table).
      next.approvals = next.approvals.map((card) =>
        card.toolCallId === event.toolCallId
          ? { ...card, status: "decided", decision: String(event.decision || "") }
          : card,
      );
      break;
    case "checkpoint":
      if (!next.checkpoints.some((cp) => cp.id === event.id)) {
        next.checkpoints = [
          ...next.checkpoints,
          {
            id: Number(event.id),
            toolCallId: String(event.toolCallId || ""),
            action: String(event.action || ""),
            title: String(event.title || ""),
            files: Array.isArray(event.files) ? event.files : [],
            at: String(event.at || ""),
          },
        ];
      }
      break;
    case "rewind":
      // The ledger is trimmed forward of the checkpoint rewound to.
      next.checkpoints = next.checkpoints.filter((cp) => cp.id <= Number(event.toCheckpoint));
      next.notes = [...next.notes, { kind: "rewind", id: Number(event.toCheckpoint) }];
      break;
    case "error":
      next.error = String(event.message || event.code || "");
      break;
    default:
      break;
  }
  return next;
}

export function parseSse(buffer: unknown): { events: ClioCodeSseEvent[]; rest: string } {
  const events: ClioCodeSseEvent[] = [];
  const blocks = String(buffer).split(/\n\n/);
  const rest = blocks.pop() || "";
  for (const block of blocks) {
    let type = "message";
    const data = [];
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

// ---- Proposed changes (no DOM) -----------------------------------------------
//
// What an edit proposes is read from the tool call's own arguments: an
// old/new pair (edit, multi_edit), a whole body (write) or a patch
// (apply_patch, unified or *** Begin Patch). Each file becomes rows of
// { kind: "add" | "del" | "ctx" | "hunk", text }.

export interface DiffRow {
  kind: "add" | "del" | "ctx" | "hunk";
  text: string;
}

interface FileChange {
  path: string;
  lines: DiffRow[];
}

export interface ProposedChange {
  key: string;
  toolCallId: string;
  path: string;
  lines: DiffRow[];
  status: "waiting" | "refused" | "applied" | "proposed";
  added: number;
  removed: number;
}

const OLD_FIELDS = ["old_string", "oldText", "old_str", "old"];
const NEW_FIELDS = ["new_string", "newText", "new_str", "new"];
const BODY_FIELDS = ["content", "text", "file_text", "new_source"];
export const PATH_FIELDS = ["file_path", "filePath", "path", "notebook_path"];
const PATCH_FIELDS = ["patch", "input", "diff"];
export const pick = (
  object: Record<string, unknown> | null | undefined,
  names: readonly string[],
): string | undefined =>
  names.map((name) => object?.[name]).find((value): value is string => typeof value === "string");
const line = (kind: DiffRow["kind"], text: string): DiffRow => ({ kind, text });

/** Line diff by longest common subsequence; a pair too large to compare is shown whole, removed then added. */
export function lineDiff(before: unknown, after: unknown): DiffRow[] {
  const a = before ? String(before).split("\n") : [];
  const b = after ? String(after).split("\n") : [];
  if (a.length * b.length > 250000)
    return [...a.map((text) => line("del", text)), ...b.map((text) => line("add", text))];
  const common = Array.from({ length: a.length + 1 }, () => new Uint32Array(b.length + 1));
  for (let i = a.length - 1; i >= 0; i -= 1) {
    for (let j = b.length - 1; j >= 0; j -= 1) {
      (common[i] as Uint32Array)[j] =
        a[i] === b[j]
          ? Number(common[i + 1]?.[j + 1] || 0) + 1
          : Math.max(Number(common[i + 1]?.[j] || 0), Number(common[i]?.[j + 1] || 0));
    }
  }
  const rows: DiffRow[] = [];
  let i = 0;
  let j = 0;
  while (i < a.length && j < b.length) {
    if (a[i] === b[j]) {
      rows.push(line("ctx", a[i] as string));
      i += 1;
      j += 1;
    } else if (Number(common[i + 1]?.[j] || 0) >= Number(common[i]?.[j + 1] || 0)) {
      rows.push(line("del", a[i] as string));
      i += 1;
    } else {
      rows.push(line("add", b[j] as string));
      j += 1;
    }
  }
  while (i < a.length) rows.push(line("del", a[i++] as string));
  while (j < b.length) rows.push(line("add", b[j++] as string));
  return rows;
}

/** A unified diff or a *** Begin Patch envelope, one entry per file. */
export function parsePatch(text: unknown): FileChange[] {
  const files: FileChange[] = [];
  const lines = String(text || "").split("\n");
  let file: FileChange | null = null;
  for (let index = 0; index < lines.length; index += 1) {
    const raw = String(lines[index] || "");
    const named = /^\*\*\* (?:Update|Add|Delete) File: (.+)$/.exec(raw);
    if (named) {
      file = { path: String(named[1] || "").trim(), lines: [] };
      files.push(file);
      continue;
    }
    if (/^--- /.test(raw) && /^\+\+\+ /.test(String(lines[index + 1] || ""))) {
      const from = raw.slice(4).replace(/\t.*$/, "").trim();
      const to = String(lines[index + 1] || "")
        .slice(4)
        .replace(/\t.*$/, "")
        .trim();
      file = { path: (to === "/dev/null" ? from : to).replace(/^[ab]\//, ""), lines: [] };
      files.push(file);
      index += 1;
      continue;
    }
    if (
      !file ||
      !raw ||
      /^(\*\*\* |diff --git |index |new file mode|deleted file mode|similarity |rename |\\ No newline)/.test(raw)
    )
      continue;
    if (raw.startsWith("@@")) file.lines.push(line("hunk", raw));
    else if (raw[0] === "+") file.lines.push(line("add", raw.slice(1)));
    else if (raw[0] === "-") file.lines.push(line("del", raw.slice(1)));
    else file.lines.push(line("ctx", raw[0] === " " ? raw.slice(1) : raw));
  }
  return files;
}

const isEditTool = (tool: ClioCodeTool): boolean =>
  tool.title !== "todo_write" && (tool.kind === "edit" || /edit|write|patch|create/i.test(tool.title));

/** The files one edit call proposes to change. */
function changesOf(tool: ClioCodeTool): FileChange[] {
  const input = tool?.input && typeof tool.input === "object" ? tool.input : null;
  if (!input || !isEditTool(tool)) return [];
  const patch = PATCH_FIELDS.map((name) => input[name]).find(
    (value) =>
      typeof value === "string" && /^(\*\*\* Begin Patch|\*\*\* (Update|Add) File|--- |diff --git |@@ )/m.test(value),
  );
  if (patch) return parsePatch(patch);
  const path = pick(input, PATH_FIELDS);
  if (!path) return [];
  if (Array.isArray(input.edits)) {
    return [
      {
        path,
        lines: input.edits.flatMap((edit: Record<string, unknown> | null, index: number) => [
          ...(index ? [line("hunk", "@@")] : []),
          ...lineDiff(pick(edit, OLD_FIELDS) || "", pick(edit, NEW_FIELDS) || ""),
        ]),
      },
    ];
  }
  const after = pick(input, NEW_FIELDS);
  if (after !== undefined) return [{ path, lines: lineDiff(pick(input, OLD_FIELDS) || "", after) }];
  const body = pick(input, BODY_FIELDS);
  return body === undefined ? [] : [{ path, lines: lineDiff("", body) }];
}

/**
 * Every change the run's edit calls propose, with where each stands:
 * waiting (its approval card is open), refused, applied, or proposed.
 */
export function proposedChanges(view: ClioCodeView): ProposedChange[] {
  const cards = new Map(view.approvals.map((card) => [card.toolCallId, card]));
  return view.tools.flatMap((tool) =>
    changesOf(tool).map((file, index) => {
      const card = cards.get(tool.id);
      const status =
        card && card.status !== "decided"
          ? "waiting"
          : card?.decision === "deny" || tool.status === "failed"
            ? "refused"
            : tool.status === "completed"
              ? "applied"
              : "proposed";
      return {
        key: `${tool.id}:${index}`,
        toolCallId: tool.id,
        path: file.path,
        lines: file.lines,
        status,
        added: file.lines.filter((row) => row.kind === "add").length,
        removed: file.lines.filter((row) => row.kind === "del").length,
      };
    }),
  );
}
