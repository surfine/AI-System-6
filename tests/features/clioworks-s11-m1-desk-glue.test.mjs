// ClioWorks S11 M1 contract: the workbook on the real desk (spec §15.2).
//
// Boots the real eager module set, loads the ClioChart and workbook modules through
// the desk's own lazy loaders, mounts the frozen budget-s11.xlsx through the REAL
// ledger-adapter, and drives the seams that live outside the workbook module:
//   - the menu bar (S5): 文件 · 编辑 · 查看 · 数据 · 审阅 · 特别 for a mounted workbook —
//     存储 / 复原到上次存储… (File), fill (Edit), freeze (View), rows, columns and sheets
//     (Data), 加批注… (Review) are listed only for a mounted workbook, grey with a reason
//     when the workbook's own commandState says no; one editing mode (D1): no mode row,
//     ⌘E is not taken;
//   - the chart's commands (Chart menu, ⌘1–6, ⌘R) are refused while a workbook is
//     mounted, with a reason, and run again after it unmounts;
//   - ⌘M with a workbook in front adds a comment and does not minimize; without one
//     it still minimizes;
//   - the close box and switchProject ask about unsaved edits, and Cancel aborts.
import { readFileSync } from "node:fs";
import { readSource } from "../helpers/desk-source.mjs";
import { createFeatureTest, resolveProjectPath } from "../helpers/feature-test-harness.mjs";
import { createAppBoot } from "../helpers/app-boot.mjs";

const test = createFeatureTest("clioworks-s11-m1-desk-glue");
const fixture = new Uint8Array(readSource(resolveProjectPath("tests/fixtures/clioworks-s11/budget-s11.xlsx")));

const isShimNode = (value) => !!value && typeof value === "object" && (typeof value.tagName === "string" || typeof value.nodeType === "number");

async function bootDesk() {
  const vm = await createAppBoot({ location: { href: "http://localhost/", reload: () => {}, search: "" } });
  Object.defineProperty(vm.window.Node, Symbol.hasInstance, { value: isShimNode });
  const createElement = vm.document.createElement;
  vm.document.createElement = (tag) => {
    const el = createElement(tag);
    if (typeof el.getClientRects !== "function") el.getClientRects = () => [];
    return el;
  };
  await vm.settleBoot();
  return vm;
}

const vm = await bootDesk();
const w = vm.window;
vm.run('window.AISystem6WindowManager.openWindow("clioChart")');
await vm.waitFor(() => w.AISystem6ClioChartLoaded);
await vm.run("AISystem6LazyLoader.ensureClioChartWorkbookModule()");
await vm.run("ensureLazySystemModule('app/vendor/clioworks-v3/ledger-adapter.js', 'ClioWorksLedgerAdapter')");
test.assert(!!w.AISystem6ClioChartWorkbook && !!w.ClioWorksLedgerAdapter, "workbook module and real ledger adapter loaded");

const SHEET = "预算";
const doc = vm.document;
const chartWin = doc.querySelector('[data-window="clioChart"]');
// Shim patch: the shim's static elements carry no ownerDocument; the surface builds its DOM through it.
chartWin.ownerDocument = doc;
// Shim patch: the shim has no :scope or child combinators, and no title bar built for this window; the desk's minimizable-window test asks for its close box.
const shimQuery = chartWin.querySelector.bind(chartWin);
const withCloseBox = (on) => { chartWin.querySelector = on ? (selector) => (String(selector).includes(".close-box") ? {} : shimQuery(selector)) : shimQuery; };
const menuRow = (action) => doc.querySelector(`[data-app-menu] [data-action="${action}"]`);
const menuOf = (id) => doc.querySelector(`[data-app-menu][data-menu-id="${id}"]`);
const rowState = (action) => {
  const el = menuRow(action);
  return el ? { hidden: el.classList.contains("is-hidden"), disabled: !!el.disabled, checked: el.classList.contains("is-checked"), help: el.dataset.balloonHelp || "" } : null;
};
const refresh = () => { vm.run("updateMenuState()"); };
const fire = (key, extra = {}) => {
  const event = { type: "keydown", key, metaKey: true, target: doc.body, defaultPrevented: false, preventDefault() { this.defaultPrevented = true; }, stopPropagation() {}, ...extra };
  doc.dispatchEvent(event);
  return event;
};
const answers = [];
const asked = [];
w.showSystemModal = async (message, kind, options) => { asked.push({ message, kind, options }); return answers.length ? answers.shift() : "cancel"; };
const saves = [];
const hostWith = (revert) => {
  w.AISystem6ClioWorks = {
    saveNativeDocument: async (name) => { saves.push(name); return { ok: true }; },
    ...(revert ? { revertNativeDocument: async () => ({ ok: true }) } : {}),
  };
};
const mount = async (name = "budget-s11.xlsx") => {
  const adapter = await w.ClioWorksLedgerAdapter.open(fixture, { name });
  const out = await w.AISystem6ClioChartWorkbook.open({ liveAdapter: adapter, mountedName: name, fileName: name }, {});
  refresh();
  return { adapter, out };
};
let commentOpens = 0;
const realComments = w.AISystem6ClioChartComments;
let commentRequest = null;
w.AISystem6ClioChartComments = { ...realComments, open: (request) => { commentOpens += 1; commentRequest = request; return { close() {}, refresh() {} }; } };

// ---- minimize still works on a chart with no workbook -------------------------
w.AISystem6Theme = { ...w.AISystem6Theme, hasCapability: () => true };
w.localStorage.setItem("ai-system-6-minimize", JSON.stringify({ enabled: true }));
await vm.run("ensureLazySystemModule('app/core/window-minimize.js', 'AISystem6WindowMinimizeLoaded')");
vm.run('window.AISystem6WindowManager.focusWindow(window.AISystem6WindowManager.getWindow("clioChart"))');
vm.run('AISystem6MenuInternals.renderAppMenuBar("clioChart", { force: true })');
refresh();
test.assert(w.AISystem6WindowMinimize.minimizeEnabled() === true, "(control) the desk's Minimize is switched on in this harness");
withCloseBox(true);
fire("m");
await vm.settleBoot();
withCloseBox(false);
test.assert(chartWin.classList.contains("is-minimized"), "no workbook: ⌘M minimizes the front window as before");
w.AISystem6WindowMinimize.restore(chartWin);
chartWin.classList.remove("is-minimized");
vm.run('window.AISystem6WindowManager.focusWindow(window.AISystem6WindowManager.getWindow("clioChart"))');

// ---- before a workbook: nothing of it shows, the chart's commands are live --------
test.assert(rowState("clio-chart-workbook-save")?.hidden === true && rowState("clio-chart-workbook-revert")?.hidden === true && rowState("clio-chart-workbook-comment")?.hidden === true,
  "no workbook: 存储, 复原到上次存储… and 加批注… are not listed");
test.assert(menuOf("view")?.classList.contains("is-hidden") === true && menuOf("review")?.classList.contains("is-hidden") === true, "no workbook: the workbook's 查看 and 审阅 menus are not listed");
test.assert(w.AISystem6Runtime.commandAvailability("clio-chart-matrix").available === true, "no workbook: the chart's own commands stay available");

// ---- a workbook whose host has no revert ------------------------------------------------
hostWith(false);
let { adapter, out } = await mount();
test.assert(out.ok === true && w.AISystem6ClioChartWorkbook.current()?.mountedName === "budget-s11.xlsx", "the budget workbook mounts through the real ledger adapter");
test.assert(rowState("clio-chart-workbook-save")?.hidden === false && menuOf("view")?.classList.contains("is-hidden") === false,
  "a mounted workbook lists 存储 (File) and its 查看 menu (frozen panes)");
const shownMenus = [...doc.querySelectorAll(".menu-bar > [data-app-menu]")].filter((el) => !el.classList.contains("is-hidden")).map((el) => el.dataset.menuId).filter((id) => id !== "window");
test.assert(shownMenus.join(" ") === "file edit view data review special", `S5: a mounted workbook's menus read 文件 · 编辑 · 查看 · 数据 · 审阅 · 特别 (${shownMenus.join(" ")})`);
test.assert(!menuRow("clio-chart-workbook-mode") && !!menuOf("review").querySelector('[data-action="clio-chart-workbook-comment"]'),
  "D1: no mode row anywhere; 加批注… lives in 审阅");
for (const action of ["clio-chart-workbook-fill-down", "clio-chart-workbook-freeze-rows", "clio-chart-workbook-row-above", "clio-chart-workbook-cols-delete", "clio-chart-workbook-sheet-insert"]) {
  test.assert(rowState(action)?.hidden === false, `the structure command ${action} has its menu-bar row (it lived only in the 命令… pop-up)`);
}
test.assert(rowState("clio-chart-workbook-row-above").disabled === false, "在上方插入行 is live from the menu bar");
test.assert(rowState("clio-chart-workbook-revert")?.hidden === true, "a host without revert: 复原到上次存储… is not listed at all");
test.assert(rowState("clio-chart-workbook-comment")?.hidden === false && rowState("clio-chart-workbook-comment")?.disabled === false, "加批注… is listed and live when the adapter carries comments");
let save = rowState("clio-chart-workbook-save");
test.assert(save.disabled === true && save.help === w.AISystem6ClioChartWorkbook.commandState("file.save").reason && save.help.length > 0,
  `a clean workbook: 存储 is grey and gives the workbook's own reason (${save.help})`);
test.assert(menuRow("clio-chart-workbook-save").dataset.shortcut === "⌘S" && menuRow("clio-chart-workbook-comment").dataset.shortcut === "⌘M" && menuRow("clio-chart-workbook-fill-down").dataset.shortcut === "⌘D",
  "the rows show ⌘S, ⌘M and ⌘D");

// 查看 › 冻结行 carries the checkmark the 命令… pop-up showed: checked when the
// selection's row is the frozen one (choosing it then unfreezes), not otherwise.
{
  const pick = (row) => w.AISystem6ClioChartWorkbook.findContext().select({ locator: { sheet: SHEET, row, col: 1 } });
  pick(4);
  test.assert(rowState("clio-chart-workbook-freeze-rows")?.checked === false, "nothing frozen: 冻结行 is not checked");
  await vm.run('AISystem6Actions.handleAction("clio-chart-workbook-freeze-rows")');
  test.assert(w.AISystem6ClioChartWorkbook.session().freezeInfo()?.r === 3 && rowState("clio-chart-workbook-freeze-rows")?.checked === true,
    "rows frozen at the selection: 冻结行 reads checked in the menu bar");
  // An app switch rebuilds the bar without the workbook's own redraw; the
  // desk's updateMenuState pass must hand the mark back.
  w.document.querySelectorAll('[data-action="clio-chart-workbook-freeze-rows"]').forEach((btn) => btn.classList.remove("is-checked"));
  await vm.run("updateMenuState()");
  test.assert(rowState("clio-chart-workbook-freeze-rows")?.checked === true, "after the menu bar is rebuilt, 冻结行 is checked again");
  pick(6);
  test.assert(rowState("clio-chart-workbook-freeze-rows")?.checked === false, "a selection on another row: the checkmark follows it off");
  pick(4);
  await vm.run('AISystem6Actions.handleAction("clio-chart-workbook-freeze-rows")');
  test.assert(!w.AISystem6ClioChartWorkbook.session().freezeInfo() && rowState("clio-chart-workbook-freeze-rows")?.checked === false, "the checked row unfreezes, and its checkmark goes");
}

// The chart underneath is hidden: its commands leave the menus (hidden, not grey: Q-M1-6)
// and the keys still refuse with a reason.
test.assert(menuOf("chart")?.classList.contains("is-hidden") === true, "a mounted workbook hides the whole Chart menu");
for (const action of ["clio-chart-import", "clio-chart-from-text", "clio-chart-save-document", "clio-chart-save-template", "clio-chart-hand-back"]) {
  test.assert(rowState(action)?.hidden === true, `${action} is not listed in File while a workbook is mounted`);
}
const templateMenu = [...doc.querySelectorAll("[data-app-menu] .menu-submenu")].find((el) => el.querySelector('[data-action="clio-chart-new-blank"]'));
test.assert(!!templateMenu && templateMenu.classList.contains("is-hidden"), "the 'New from template' submenu is hidden with its seven rows");
const fileVisibleChartRows = [...menuOf("file").querySelectorAll("[data-action]")].filter((el) => el.dataset.action.startsWith("clio-chart-") && !el.dataset.action.startsWith("clio-chart-workbook-") && !el.classList.contains("is-hidden") && !el.closest(".menu-submenu.is-hidden"));
test.assert(fileVisibleChartRows.length === 0, `File lists no chart command (${fileVisibleChartRows.map((el) => el.dataset.action).join(",")})`);
test.assert(rowState("clio-chart-bars")?.disabled === true && rowState("clio-chart-reverse-sort")?.disabled === true, "(keys) the hidden chart rows are still refused");
const projectionBefore = vm.run("AISystem6ClioChart.state().projection");
await vm.run('AISystem6Actions.handleAction("clio-chart-matrix")');
fire("2");
test.assert(vm.run("AISystem6ClioChart.state().projection") === projectionBefore, "⌘2 and the Chart menu do not command the hidden chart");
test.assert(w.AISystem6Runtime.commandAvailability("clio-chart-score").reason === "clio_chart_workbook_reason_chart_off", "the runtime names the reason for any chart command");

// D1: one editing mode — ⌘E switches nothing, and nothing touches dirty.
adapter.setCell(SHEET, "B2", { value: 250 });
refresh();
test.assert(adapter.isDirty() === true && rowState("clio-chart-workbook-save").disabled === false, "an edited workbook: 存储 turns live");
const eKey = fire("e");
refresh();
test.assert(!eKey.defaultPrevented && !("mode" in w.AISystem6ClioChartWorkbook.current()) && adapter.isDirty() === true && saves.length === 0,
  "⌘E (focus outside the grid) is not a workbook key any more: nothing switches, nothing saves, dirty untouched");

// ⌘M with a workbook in front adds a comment and does not minimize.
withCloseBox(true);
const mKey = fire("m");
await vm.settleBoot();
withCloseBox(false);
test.assert(mKey.defaultPrevented && commentOpens === 1 && !chartWin.classList.contains("is-minimized"), "⌘M with a workbook in front opens 加批注… and does not minimize");
// D2: the workbook's 旁注栏 (the shared rail rides the workbook loader): ⌘M
// opened it on its one tab, 批注, and the comment list was handed that panel
// instead of floating a windoid over the grid.
{
  const panel = commentRequest && commentRequest.panel;
  test.assert(!!w.AISystem6ClioWorksRail && !!panel && typeof panel.body === "object" && panel.root?.dataset?.railPanel === "comments" && panel.root.hidden === false,
    `D2: ⌘M opens the workbook's rail on 批注 and the list draws into that panel (${panel ? panel.root?.dataset?.railPanel : "no panel"})`);
}
const mComposing = fire("m", { isComposing: true });
test.assert(commentOpens === 1 && !mComposing.defaultPrevented, "⌘M during composition is not taken by the workbook");

// ---- the close box --------------------------------------------------------------------------
answers.push("cancel");
let closed = await vm.run('window.AISystem6WindowManager.closeWindow("clioChart")');
test.assert(closed === false && asked.length === 1 && asked[0].kind === "confirm" && asked[0].options?.confirmKey === "clio_chart_workbook_cmd_save" && asked[0].options?.altKey === "clio_chart_workbook_dont_save" && asked[0].options?.defaultAction === "cancel", "the close box over unsaved edits asks the three-way question in the surface's own words (存储 / 不存储 / 取消), default Cancel");
test.assert(!chartWin.classList.contains("is-hidden") && !!w.AISystem6ClioChartWorkbook.current(), "Cancel keeps the window and the workbook");
test.assert(chartWin.classList.contains("is-workbook-mounted"), "and the workbook still owns the window's chrome");

// ---- switching project -----------------------------------------------------------------------
vm.run('projects.push({ id: "glue-other", name: "Other", createdAt: 1, updatedAt: 1 })');
const activeBefore = vm.run("activeProjectId");
answers.push("cancel");
const switched = await vm.run('switchProject("glue-other")');
test.assert(switched === false && asked.length === 2 && asked[1].kind === "confirm", "switching project over unsaved edits asks the same question");
test.assert(vm.run("activeProjectId") === activeBefore && !!w.AISystem6ClioChartWorkbook.current(), "Cancel keeps the project and the workbook");

// Discard: the close box closes, unmounts and gives the chart its chrome back.
answers.push("no");
closed = await vm.run('window.AISystem6WindowManager.closeWindow("clioChart")');
test.assert(!w.AISystem6ClioChartWorkbook.current() && chartWin.classList.contains("is-hidden") && !chartWin.classList.contains("is-workbook-mounted"), "Don't Save closes the window, unmounts the workbook and restores the chart's chrome");
vm.run('window.AISystem6WindowManager.openWindow("clioChart")'); vm.run('window.AISystem6WindowManager.focusWindow(window.AISystem6WindowManager.getWindow("clioChart"))');
refresh();
test.assert(rowState("clio-chart-workbook-save")?.hidden === true && menuOf("chart")?.classList.contains("is-hidden") === false && rowState("clio-chart-import")?.hidden === false && w.AISystem6Runtime.commandAvailability("clio-chart-matrix").available === true, "after it unmounts the Chart menu and File rows are back; the workbook's rows are gone and the chart's commands are live again");

// ---- a host with revert; a clean close unmounts without asking --------------------------------
hostWith(true);
({ adapter } = await mount("budget-s11.xlsx"));
test.assert(rowState("clio-chart-workbook-revert")?.hidden === false && rowState("clio-chart-workbook-revert").disabled === true && rowState("clio-chart-workbook-revert").help.length > 0,
  "a host with revert lists 复原到上次存储… (grey with a reason while clean)");
adapter.setCell(SHEET, "B2", { value: 251 });
refresh();
test.assert(rowState("clio-chart-workbook-revert").disabled === false, "and live once the workbook is edited");
answers.push("no");
await vm.run('window.AISystem6WindowManager.closeWindow("clioChart")');
vm.run('window.AISystem6WindowManager.openWindow("clioChart")');
({ adapter } = await mount("budget-s11.xlsx"));
const askedBefore = asked.length;
closed = await vm.run('window.AISystem6WindowManager.closeWindow("clioChart")');
test.assert(asked.length === askedBefore && !w.AISystem6ClioChartWorkbook.current() && !chartWin.classList.contains("is-workbook-mounted"), "a clean workbook closes without a question, and is unmounted");
// A clean workbook does not travel into the next project: switching unmounts it without asking.
({ adapter } = await mount("budget-s11.xlsx"));
const askedAtSwitch = asked.length;
const switchedAway = await vm.run('switchProject("glue-other")');
test.assert(switchedAway !== false && asked.length === askedAtSwitch && !w.AISystem6ClioChartWorkbook.current() && !chartWin.classList.contains("is-workbook-mounted"), "switching project with a clean workbook unmounts it, no question");
const switchedClean = await vm.run('switchProject("no-such-project")');
test.assert(switchedClean === undefined, "(control) an unknown project is still refused as before");

test.finish();
