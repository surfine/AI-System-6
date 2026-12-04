// The Chooser window's view model: the driver rail's drivers and their order,
// the guests / servers section markup the window builds, the tool-permission
// groups, the recent-calls rows and the CSV export. Pure -- the records and
// the desk's strings arrive as arguments -- so a contract can run the same
// functions it reads.

/** One call a guest made, as core/guest-executor.js keeps it in the audit ring. */
export interface ChooserActivityEntry {
  ok?: boolean;
  status?: string;
  error?: string;
  at?: string;
  guest?: string;
  tool?: string;
  argsSummary?: string;
  [field: string]: unknown;
}

/** One approved guest, as core/guest-executor.js stores it. */
export interface ChooserGuestApproval {
  status?: string;
  privilege?: string;
  projects?: string[];
  tools?: Record<string, string>;
  [field: string]: unknown;
}

/** One tool in core/mcp-surface.js's table. */
export interface ChooserMcpTool {
  name: string;
  title?: string;
  level: string;
  [field: string]: unknown;
}

/** The surface slice the permission groups read (the desk's object, as an argument). */
export interface ChooserMcpSurface {
  MCP_TOOLS: readonly ChooserMcpTool[];
  toolNamesForPrivilege(privilege: string | undefined): Iterable<string>;
  toolByName?(name: string): ChooserMcpTool | undefined;
}

export interface ChooserTabRow {
  id: string;
  icon: string;
  label: string;
  controls: string;
  i18n?: string | undefined;
}

export interface ChooserOptionRow {
  value: string;
  label: string;
}

export interface ChooserToolRow {
  name: string;
  title: string;
  rule: string;
  options: ChooserOptionRow[];
  changed: boolean;
}

export interface ChooserToolGroup {
  level: string;
  label: string;
  count: number;
  open: boolean;
  tools: ChooserToolRow[];
}

export interface ChooserMountRow {
  id: string;
  name: string;
  checked: boolean;
}

export type ChooserCallStatus = "done" | "waiting" | "refused" | "failed";

export interface ChooserCallRow {
  status: ChooserCallStatus;
  at: string;
  time: string;
  tool: string;
  guest: string;
  args: string;
  result: string;
  title: string;
}

export interface ChooserLocalStrings {
  en: Record<string, string>;
  zh: Record<string, string>;
}

// The strings the Chooser owns. They live here, in the lazy bundle, because
// only an open Chooser shows them; the desk's translation tables keep every
// other key. Object.assign at install keeps the old module's one write.
export const CHOOSER_LOCAL_STRINGS: ChooserLocalStrings = {
  en: {
    chooser_drivers: "Chooser drivers",
    chooser_mcp: "MCP",
    chooser_mcp_active: "Active",
    chooser_mcp_inactive: "Inactive",
    chooser_mcp_on_note: "Agents you approve under Guests can use this desk.",
    chooser_mcp_off_note: "No outside agent can reach this desk.",
    chooser_calls: "Recent calls",
    chooser_calls_note: "Every call a guest made since this Mac started the bridge, reads and refusals included.",
    chooser_calls_empty: "No guest has made a call yet.",
    chooser_calls_all: "All guests",
    chooser_calls_filter: "Show calls from",
    chooser_calls_export: "Export…",
    chooser_call_done: "Done",
    chooser_call_refused: "Refused",
    chooser_call_failed: "Failed",
    chooser_call_waiting: "Waiting",
    chooser_tools: "Tool permissions",
    chooser_tools_note: "What one approved guest may use. Changes always ask, every time, in the guest's own app.",
    chooser_tools_guest: "Guest",
    chooser_tools_none: "Approve a guest first; its tools appear here.",
    chooser_tools_level_read: "Read only",
    chooser_tools_level_propose: "May propose",
    chooser_tools_level_change: "May change",
    chooser_rule_allow: "Allow",
    chooser_rule_ask: "Ask each time",
    chooser_rule_off: "Off",
    chooser_mount: "Projects",
    chooser_mount_open: "Whichever project is open",
    chooser_mount_only: "Only these projects",
    chooser_mount_untitled: "Untitled project",
  },
  zh: {
    chooser_drivers: "选择器驱动",
    chooser_mcp: "MCP",
    chooser_mcp_active: "启用",
    chooser_mcp_inactive: "停用",
    chooser_mcp_on_note: "在「访客」里批准过的代理可以使用这张桌面。",
    chooser_mcp_off_note: "外部代理连不上这张桌面。",
    chooser_calls: "最近的调用",
    chooser_calls_note: "这台 Mac 打开访客桥以来，访客的每一次调用都在这里，读取和被拒的也算。",
    chooser_calls_empty: "还没有访客调用过。",
    chooser_calls_all: "全部访客",
    chooser_calls_filter: "显示谁的调用",
    chooser_calls_export: "导出…",
    chooser_call_done: "完成",
    chooser_call_refused: "被拒",
    chooser_call_failed: "失败",
    chooser_call_waiting: "等待中",
    chooser_tools: "工具权限",
    chooser_tools_note: "一个已批准的访客可以用哪些工具。改动类的工具，每次都会在访客自己的应用里先问你。",
    chooser_tools_guest: "访客",
    chooser_tools_none: "先批准一个访客，它的工具会列在这里。",
    chooser_tools_level_read: "只读",
    chooser_tools_level_propose: "可提议",
    chooser_tools_level_change: "可改动",
    chooser_rule_allow: "允许",
    chooser_rule_ask: "每次询问",
    chooser_rule_off: "关闭",
    chooser_mount: "项目",
    chooser_mount_open: "桌面上开着哪个项目就是哪个",
    chooser_mount_only: "只限这些项目",
    chooser_mount_untitled: "未命名项目",
  },
};

// One driver per section, in the order the rail shows them. A section is
// matched by its heading or class, so a module that adds its section later
// (Shared Folders) is adopted on the next bind().
export const CHOOSER_DRIVERS = [
  { id: "search", icon: "searcher", titleId: "chooser-search-title", sectionClass: "" },
  { id: "archive", icon: "timeMachine", titleId: "chooser-archive-title", sectionClass: "" },
  { id: "import", icon: "importUtility", titleId: "chooser-import-title", sectionClass: "" },
  { id: "folders", icon: "folder", titleId: "", sectionClass: "chooser-folders-section" },
  { id: "guests", icon: "chooser", titleId: "", sectionClass: "chooser-guests-section" },
  { id: "servers", icon: "hardDisk", titleId: "", sectionClass: "chooser-servers-section" },
] as const;

export type ChooserDriver = (typeof CHOOSER_DRIVERS)[number];

// Guests and Servers are built here rather than carried in index.html: only an
// open Chooser shows them, so their markup no longer rides every boot. The
// strings are the section() call's own trusted html, verbatim from the classic
// module (its innerHTML, not a sketch), because the guest, server and folder
// modules fill these ids by hand.
export const CHOOSER_GUESTS_MARKUP = `
      <p class="hint control-status" data-i18n="chooser_guests_note"></p>
      <ul id="chooser-guest-list" class="chooser-guest-list"></ul>
      <p id="chooser-guest-empty" class="hint control-status" data-i18n="chooser_guests_empty"></p>
      <p id="chooser-guest-bridge" class="hint control-status" data-i18n="guest_bridge_offline"></p>
      <p class="hint control-status"><span data-i18n="chooser_guest_hint"></span> <code id="chooser-guest-command"></code></p>
      <div class="chooser-tools">
        <h4 data-i18n="chooser_tools"></h4>
        <p class="hint" data-i18n="chooser_tools_note"></p>
        <div class="select-wrap"><select id="chooser-tools-guest" data-i18n-aria-label="chooser_tools_guest"></select></div>
        <fieldset id="chooser-mount" class="chooser-mount" hidden>
          <legend data-i18n="chooser_mount"></legend>
          <label class="chooser-mount-choice"><input type="radio" name="chooser-mount" value="open"><span data-i18n="chooser_mount_open"></span></label>
          <label class="chooser-mount-choice"><input type="radio" name="chooser-mount" value="only"><span data-i18n="chooser_mount_only"></span></label>
          <ul id="chooser-mount-list" class="chooser-mount-list"></ul>
        </fieldset>
        <div id="chooser-tool-groups" class="chooser-tool-groups"></div>
        <p id="chooser-tools-empty" class="hint" data-i18n="chooser_tools_none"></p>
      </div>
      <div class="chooser-calls">
        <h4 data-i18n="chooser_calls"></h4>
        <p class="hint" data-i18n="chooser_calls_note"></p>
        <div class="chooser-calls-bar">
          <div class="select-wrap"><select id="chooser-calls-guest" data-i18n-aria-label="chooser_calls_filter"></select></div>
          <button class="btn" type="button" id="chooser-calls-export" data-i18n="chooser_calls_export"></button>
        </div>
        <ol id="chooser-call-list" class="chooser-call-list"></ol>
        <p id="chooser-calls-empty" class="hint" data-i18n="chooser_calls_empty"></p>
      </div>
      <div class="button-row">
        <button class="btn" type="button" id="chooser-guest-invite" data-i18n="guest_invite" data-balloon-help="balloon_chooser_guest_invite"></button>
        <button class="btn" type="button" id="chooser-guest-rotate" data-i18n="guest_rotate_desk" data-balloon-help="balloon_chooser_guest_rotate"></button>
      </div>
      <p id="chooser-guest-invitation" class="hint control-status" hidden></p>`;

export const CHOOSER_SERVERS_MARKUP = `
      <p class="hint control-status" data-i18n="chooser_servers_note"></p>
      <ul id="chooser-server-list" class="chooser-server-list"></ul>
      <p id="chooser-server-empty" class="hint control-status" data-i18n="chooser_servers_empty"></p>
      <div class="button-row">
        <button class="btn" type="button" id="chooser-add-server" data-i18n="mcp_server_add"></button>
      </div>`;

// A change-level tool can never be set to Allow: it asks every time through the
// guest's client. Reading and proposing run unless the writer says otherwise.
export function ruleChoices(level: string | undefined): string[] {
  return level === "change" ? ["ask", "off"] : ["allow", "ask", "off"];
}

export function defaultRule(level: string | undefined): string {
  return level === "change" ? "ask" : "allow";
}

export function mcpNoteKey(active: boolean): string {
  return active ? "chooser_mcp_on_note" : "chooser_mcp_off_note";
}

// The server keeps the last calls of every guest in a bounded ring and sends
// them to the page; this is how a row reads.
export function callStatus(entry: ChooserActivityEntry): ChooserCallStatus {
  if (entry.ok) return "done";
  if (/pending|await/i.test(entry.status || "")) return "waiting";
  if (
    /denied|refused|declined|forbidden|privilege|turned off|not mounted|tool-off/i.test(
      `${entry.status} ${entry.error || ""}`,
    )
  ) {
    return "refused";
  }
  return "failed";
}

export function callTime(at: string | undefined): string {
  const date = new Date(at ?? "");
  if (Number.isNaN(date.getTime())) return "";
  return date.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit", second: "2-digit" });
}

/** The calls the filter shows, newest first (the ring arrives oldest first). */
export function visibleCalls(activity: readonly ChooserActivityEntry[], filter: string): ChooserActivityEntry[] {
  return activity.filter((entry) => !filter || entry.guest === filter).reverse();
}

export function callRows(
  calls: readonly ChooserActivityEntry[],
  filter: string,
  tr: (key: string) => string,
  toolTitle: (name: string | undefined) => string,
): ChooserCallRow[] {
  const rows: ChooserCallRow[] = [];
  for (const entry of calls.slice(0, 100)) {
    const status = callStatus(entry);
    const guest = String(entry.guest || "");
    rows.push({
      status,
      at: String(entry.at || ""),
      time: callTime(entry.at),
      tool: toolTitle(entry.tool),
      // A filtered list already says whose calls they are.
      guest: filter ? "" : guest,
      args: entry.argsSummary && entry.argsSummary !== "{}" ? entry.argsSummary : "",
      result: tr(`chooser_call_${status}`),
      title: String(entry.error || entry.tool || ""),
    });
  }
  return rows;
}

export function csvCell(value: unknown): string {
  const text = String(value ?? "");
  return /[",\n]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
}

export function callCsvRows(
  calls: readonly ChooserActivityEntry[],
  statusOf: (entry: ChooserActivityEntry) => string,
): string[][] {
  const rows: string[][] = [["time", "guest", "tool", "arguments", "result", "error"]];
  for (const entry of calls) {
    rows.push([
      String(entry.at ?? ""),
      String(entry.guest ?? ""),
      String(entry.tool ?? ""),
      String(entry.argsSummary ?? ""),
      statusOf(entry),
      String(entry.error ?? ""),
    ]);
  }
  return rows;
}

/** The approved guests, by name, in the order the pickers show them. */
export function approvedGuestNames(approvals: Record<string, ChooserGuestApproval>): string[] {
  return Object.keys(approvals)
    .filter((name) => approvals[name]?.status === "approved")
    .sort();
}

export function callGuestNames(activity: readonly ChooserActivityEntry[]): string[] {
  return [...new Set(activity.map((entry) => entry.guest).filter((guest): guest is string => !!guest))].sort();
}

/** The tool-permission groups for one approved guest, only what it may use. */
export function toolGroups(
  entry: ChooserGuestApproval | undefined,
  surface: ChooserMcpSurface,
  tr: (key: string) => string,
): ChooserToolGroup[] {
  if (!entry) return [];
  const allowed = new Set(surface.toolNamesForPrivilege(entry.privilege));
  const groups: ChooserToolGroup[] = [];
  for (const level of ["read", "propose", "change"]) {
    const levelTools = surface.MCP_TOOLS.filter((tool) => tool.level === level && allowed.has(tool.name));
    if (!levelTools.length) continue;
    const tools: ChooserToolRow[] = [];
    for (const tool of levelTools) {
      const choices = ruleChoices(level);
      const stored = entry.tools?.[tool.name];
      const rule = stored !== undefined && choices.includes(stored) ? stored : defaultRule(level);
      tools.push({
        name: tool.name,
        title: tool.title || tool.name,
        rule,
        options: choices.map((choice) => ({ value: choice, label: tr(`chooser_rule_${choice}`) })),
        changed: rule !== defaultRule(level),
      });
    }
    groups.push({
      level,
      label: tr(`chooser_tools_level_${level}`),
      count: levelTools.length,
      // A group the writer changed something in opens by itself.
      open: tools.some((tool) => tool.changed),
      tools,
    });
  }
  return groups;
}

export function mountRows(
  projects: readonly ProjectRecord[],
  mounted: ReadonlySet<string>,
  tr: (key: string) => string,
): ChooserMountRow[] {
  const rows: ChooserMountRow[] = [];
  for (const project of projects) {
    if (project.archived) continue;
    const id = String(project.id || "");
    rows.push({ id, name: project.name || tr("chooser_mount_untitled"), checked: mounted.has(id) });
  }
  return rows;
}
