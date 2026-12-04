import vm from "node:vm";
import { installTrBridge } from "../helpers/i18n-bridge.mjs";
import { createAppBoot } from "../helpers/app-boot.mjs";
import { createFeatureTest, read, windowApp } from "../helpers/feature-test-harness.mjs";
import { compileDesk, installDeskStateBridge } from "../helpers/desk-state-bridge.mjs";

const test = createFeatureTest("desktop-project-disks");
// The boot harness has no IndexedDB on purpose (the peek and overview checks
// work on in-memory projects). The maintenance pass a mount schedules reads the
// stored snapshot after the checks and rejects with STORAGE_UNAVAILABLE; that
// one known rejection is expected here, any other still fails the run.
process.on("unhandledRejection", (error) => {
  if (error?.code === "STORAGE_UNAVAILABLE") return;
  throw error;
});
const projectDisk = read("app/features/project-disk.js");
const dragDrop = read("app/core/drag-drop.js");
const runtime = read("app/core/desktop-runtime.js");
const icons = read("styles/40-icons.css");
const en = read("app/data/translations-en.js");
const zh = read("app/data/translations-zh.js");

// --- The desktop is the portfolio --------------------------------------------
//
// One project could mount at a time and the rest lived in a menu-bar popover: a
// list of names reachable only by opening a menu, which is not how a Macintosh
// says "you have these". Every project is a disk, and disks live on the desk.
test.assertIncludes(projectDisk, "function renderProjectDiskDesktopIcons", "the desktop draws a disk per project");
test.assertIncludes(projectDisk, "renderProjectDiskDesktopIcons();", "and redraws them wherever the project labels are refreshed");

// --- Unmounted disks follow the Finder's own setting --------------------------
//
// The Finder does not draw unmounted volumes on the desktop unless it is asked
// to, and a desk with four projects should not be four "Untitled project"
// ghosts. The switch defaults off, the menu-bar switcher keeps listing every
// disk either way, and turning it on redraws the desk immediately.
test.assertIncludes(read("index.html"), 'id="show-unmounted-disks"', "the Control Panel carries the switch");
test.assertIncludes(read("index.html"), 'data-i18n="show_unmounted_disks"', "with a translated label");
for (const [file, name] of [[en, "English"], [zh, "Chinese"]]) {
  test.assertIncludes(file, "show_unmounted_disks:", `${name} names the switch`);
  test.assertIncludes(file, "balloon_show_unmounted_disks:", `${name} explains it in Balloon Help`);
  test.assertIncludes(file, "unmounted_disks_hidden:", `${name} has the receipt for the default`);
}
test.assertIncludes(
  projectDisk,
  "showUnmountedDisksInput?.checked === true",
  "the desktop draws unmounted disks only when the switch is on",
);
test.assertIncludes(
  read("app/core/persistence-status.js"),
  "showUnmountedDisksInput.checked = settings.showUnmountedDisks === true;",
  "a restored desk defaults the switch off, and remembers a desk that turned it on",
);
test.assertIncludes(
  read("app/core/persistence-status.js"),
  "showUnmountedDisks: showUnmountedDisksInput?.checked === true,",
  "the preference is saved with the desk",
);
test.assertIncludes(read("app.js"), "function applyShowUnmountedDisks", "the switch has one apply path");
test.assertIncludes(read("app.js"), "renderProjectDiskDesktopIcons()", "and that path redraws the desk");
test.assertIncludes(read("app/core/wireup.js"), 'showUnmountedDisksInput?.addEventListener("change"', "the switch is wired");
test.assertIncludes(projectDisk, "function renderProjectSwitcher", "the menu-bar switcher stays, switch or no switch");

// The mounted disk keeps its static markup because it is also the drop target
// for filing into the current project; only the ejected ones are drawn.
test.assertMatches(projectDisk, /currentProjectLabelEl\?\.closest\s*\(".desktop-icon"\)/, "the mounted disk is the existing icon, not a redrawn one");
test.assertIncludes(
  projectDisk,
  'paintDeskIsland("statusCell", currentProjectLabelEl',
  "the mounted disk names its project, because a row of identical labels names nothing",
);

// --- Dimmed is the native thing, not a modern approximation of it -------------
//
// System 6 greyed a 1-bit icon by dropping every other pixel. A lowered opacity
// would be a different effect that merely reads similarly.
test.assertIncludes(icons, ".desktop-icon.is-ejected-disk .sys-icon", "an ejected disk is dimmed on the desk");
test.assertIncludes(icons, "repeating-conic-gradient(#000 0% 25%, transparent 0% 50%)", "dimming is a real 50% checker");
test.assertIncludes(icons, "mask-size: 2px 2px;", "at the icon's own pixel pitch");
test.assertNotMatches(
  icons.slice(icons.indexOf(".desktop-icon.is-ejected-disk")),
  /^\s*opacity:/m,
  "the disk is dithered, not faded",
);

// --- Putting a disk away -----------------------------------------------------
//
// Dragging a disk to the Trash has always meant eject, never erase. Erasing
// already has its own door, so the Trash is free to mean what it means.
// The Trash and disk drop handlers moved to finder-drag.js (lazy, loaded by any
// pointer drag); dispatchInternalDrop in drag-drop.js still routes to them.
const trashDrop = read("app/core/finder-drag.js");
test.assertIncludes(trashDrop, "archiveProjectDiskById(data.id);", "dragging a disk to the Trash puts it away");
test.assertNotIncludes(trashDrop + dragDrop, "moveSelectedProjectToTrash();", "it no longer files the project itself as rubbish");
test.assertIncludes(trashDrop, 'tr("finder_refuse_mounted_disk_trash")', "the disk you are working in is refused, with the reason");
test.assertIncludes(dragDrop, "handleDropToTrash(dragData)", "the shared drop chain still routes the Trash to its handler");
test.assertIncludes(runtime, "function archiveProjectDiskById", "one archive path, addressable by id");
test.assertIncludes(runtime, "archiveProjectDiskById(getSelectedProject()?.id);", "so the menu command and the drag cannot drift apart");

// A drop on an ejected disk is refused in the one shared drop chain, so the
// HTML5 drop and the pointer engine say the same thing.
{
  const statuses = [];
  const moved = [];
  const dropContext = vm.createContext({
    window: { AISystem6FinderDragLoaded: true },
    document: { addEventListener() {}, removeEventListener() {} },
    setStatus: (text) => statuses.push(text),
    t: (key) => key,
    openWindow: () => {},
    chatFiles: [{ id: "f1", projectId: "p1" }],
    scraps: [],
    saveDeskState: () => moved.push("saved"),
    renderDocuments: () => {},
    renderScraps: () => {},
  })
installTrBridge(dropContext);;
  installDeskStateBridge(dropContext);
  vm.runInContext(await compileDesk(["app/core/drag-drop.ts", "app/core/finder-drag.ts"]), dropContext, { filename: "drop-chain.js" });
  const ejectedDisk = { id: "", dataset: { dropTarget: "project", projectId: "p2", ejected: "true" } };
  dropContext.dispatchInternalDrop(ejectedDisk, { type: "file", id: "f1", projectId: "p1" }, null);
  test.assert(statuses.includes("finder_refuse_ejected_readonly") && moved.length === 0, "a drop on an ejected disk is refused with the read-only reason and moves nothing");
  dropContext.dispatchInternalDrop({ id: "", dataset: { dropTarget: "project", projectId: "p2" } }, { type: "file", id: "f1", projectId: "p1" }, null);
  test.assert(moved.length === 1, "a drop on a mounted project disk still files the item there");
}
test.assertNotIncludes(read("index.html"), 'data-drag-type="mounted-disk" draggable="true"', "the mounted File Floppy icon is no HTML5 draggable either");

for (const key of ["ejected_project_disk", "cannot_archive_mounted_project", "finder_refuse_ejected_readonly"]) {
  test.assertIncludes(en, `${key}:`, `English names ${key}`);
  test.assertIncludes(zh, `${key}:`, `Chinese names ${key}`);
}

test.assert(windowApp("projects") === "finder", "the Project Hard Disk window stays a Finder window");

// --- What the drawing actually does ------------------------------------------

function fakeNode(tag = "span") {
  const node = {
    tagName: tag.toUpperCase(),
    dataset: {},
    children: [],
    attributes: {},
    className: "",
    classes: new Set(),
    textContent: "",
    draggable: false,
    removed: false,
    setAttribute(name, value) { this.attributes[name] = value; },
    append(...items) { this.children.push(...items); },
    prepend(...items) { this.children.unshift(...items); },
    querySelector(selector) {
      return this.children.find((child) => `.${child.className}` === selector) || null;
    },
    get firstChild() { return this.children[0]; },
    get lastChild() { return this.children[this.children.length - 1]; },
  };
  node.classList = {
    toggle: (name, force) => {
      if (force === undefined ? !node.classes.has(name) : force) node.classes.add(name);
      else node.classes.delete(name);
    },
    add: (name) => node.classes.add(name),
    remove: (name) => node.classes.delete(name),
    contains: (name) => node.classes.has(name),
  };
  return node;
}

function makeColumn(mountedIcon) {
  const order = [mountedIcon];
  const column = {
    order,
    querySelectorAll: () => order.filter((node) => node.dataset?.ejectedProjectId),
  };
  const wire = (node) => {
    node.after = (next) => {
      const at = order.indexOf(node);
      const existing = order.indexOf(next);
      if (existing !== -1) order.splice(existing, 1);
      order.splice(order.indexOf(node) + 1, 0, next);
      wire(next);
    };
    node.remove = () => { node.removed = true; order.splice(order.indexOf(node), 1); };
  };
  wire(mountedIcon);
  return column;
}

const mountedIcon = fakeNode("button");
const column = makeColumn(mountedIcon);
const label = fakeNode();
label.closest = (selector) => (selector === ".icon-column" ? column : mountedIcon);

const source = await compileDesk(["app/features/project-disk.ts"]);

const context = vm.createContext({
  console,
  currentProjectLabelEl: label,
  isProjectMounted: true,
  activeProjectId: "p1",
  projects: [
    { id: "p1", name: "Warfarin" },
    { id: "p2", name: "Kettle" },
    { id: "p3", name: "Put away", archived: true },
  ],
  projectDisplayName: (project) => project.name,
  t: (key, value) => `${key}:${value}`,
  document: { createElement: (tag) => fakeNode(tag) },
  window: {},
  // Desktop objects (records with placement.desktop) load the spatial desk.
  chatFiles: [],
  chatFolders: [],
  Object,
})
installTrBridge(context);;
installDeskStateBridge(context);
vm.runInContext(source, context, { filename: "project-disk.js" });

// The Finder's default, and the desk's: an unmounted disk is not drawn until
// the writer asks for it. The switcher in the menu bar is where they live.
context.renderProjectDiskDesktopIcons();
test.assert(
  column.order.filter((node) => node.dataset.ejectedProjectId).length === 0,
  "with the switch off, no unmounted disk reaches the desk",
);

context.showUnmountedDisksInput = { checked: true };
context.renderProjectDiskDesktopIcons();
let drawn = column.order.filter((node) => node.dataset.ejectedProjectId);
test.assert(drawn.length === 1 && drawn[0].dataset.ejectedProjectId === "p2", "with the switch on, every project that is not mounted gets a disk");
test.assert(!column.order.some((node) => node.dataset.ejectedProjectId === "p1"), "the mounted project is not drawn twice");
test.assert(!column.order.some((node) => node.dataset.ejectedProjectId === "p3"), "an archived disk is put away, not dimmed on the desk");
test.assert(drawn[0].className.includes("is-ejected-disk"), "the drawn disk carries the ejected state");
test.assert(drawn[0].lastChild.textContent === "Kettle", "and its own project's name");
test.assert(drawn[0].dataset.dragType === "project", "so it can be dragged to the Trash like any disk");
// The pointer engine owns desktop icons (finder-drag.js), so the disk is not an
// HTML5 draggable; it is a read-only drop target, so a drop on it is refused
// with the reason instead of quietly filing something onto it.
test.assert(drawn[0].draggable === false, "the ejected disk is dragged by the pointer engine, not HTML5");
test.assert(drawn[0].dataset.dropTarget === "project" && drawn[0].dataset.ejected === "true", "it is a project drop target marked ejected");
test.assert(column.order.indexOf(drawn[0]) === column.order.indexOf(mountedIcon) + 1, "ejected disks sit beside the mounted one");

// Redrawing reuses the icon that is already there: a desktop that rebuilt every
// icon on every label refresh would drop a drag halfway through.
const first = drawn[0];
context.renderProjectDiskDesktopIcons();
drawn = column.order.filter((node) => node.dataset.ejectedProjectId);
test.assert(drawn.length === 1 && drawn[0] === first, "a redraw reuses the disk already on the desk");

// Mounting the other project swaps which disk is dimmed, with nothing stale left.
context.activeProjectId = "p2";
context.renderProjectDiskDesktopIcons();
drawn = column.order.filter((node) => node.dataset.ejectedProjectId);
test.assert(drawn.length === 1 && drawn[0].dataset.ejectedProjectId === "p1", "switching disks swaps which one is dimmed");
test.assert(first.removed === true, "and the disk that mounted is taken off the ejected row");

// Turning the switch back off clears the desk, without touching the mounted one.
context.showUnmountedDisksInput = { checked: false };
context.renderProjectDiskDesktopIcons();
test.assert(
  column.order.filter((node) => node.dataset.ejectedProjectId).length === 0,
  "turning the switch off takes the unmounted disks off the desk again",
);
test.assert(column.order.includes(mountedIcon), "and leaves the disk you are working in right where it was");

// --- Looking inside a disk you have not mounted ------------------------------
//
// Read-only on purpose. Project Peek is TypeScript (installer only in
// features/project-peek.js). Behaviour below boots the desk; loader / menu
// pins stay on classic files.
const peekInstaller = read("app/features/project-peek.js");
const registry = read("app/core/window-registry.js");
const indexHtml = read("index.html");

test.assert(windowApp("projectPeek") === "accessories", "it floats over the work instead of replacing it");
test.assertIncludes(registry, "ensureProjectPeekModule()", "and loads on demand, like the rest of the summoned surfaces");
test.assertIncludes(peekInstaller, "installProjectPeekWindow()", "and the loaded module installs the TypeScript window");
test.assertNotIncludes(indexHtml, "project-peek-window is-read-only", "and does not carry a class that styles nothing");

{
  const app = await createAppBoot();
  await app.settleBoot();
  await app.run("windowRegistry.projectPeek.lazy.ensure()");
  const shell = app.run(`(() => {
    const win = document.querySelector('[data-window="projectPeek"]');
    const body = document.querySelector("#project-peek-body");
    const readOnly = [...document.querySelectorAll('[data-window="projectPeek"] [data-i18n="read_only"]')]
      .map((el) => el.textContent.trim());
    return {
      built: !!win,
      readonly: body?.hasAttribute("readonly") === true,
      readOnlyLabel: readOnly[0] || "",
      inventedClass: win?.className.includes("is-read-only") === true,
    };
  })()`);
  test.assert(shell.built, "the peek has a window");
  test.assert(
    shell.readOnlyLabel === app.run('tr("read_only")') || shell.readOnlyLabel === "Read only",
    "the window says it is read only",
  );
  test.assert(shell.readonly && !shell.inventedClass, "its text can be read and not written");

  app.run(`
    projects.length = 0;
    projects.push(
      { id: "peek-mounted", name: "Mounted Disk" },
      { id: "peek-other", name: "Other Disk" },
    );
    activeProjectId = "peek-mounted";
    isProjectMounted = true;
    scraps.push({
      id: "peek-scrap",
      projectId: "peek-other",
      title: "Filed quote",
      body: "Words that must not reach TeachText.",
      sourceTitle: "A Source",
      updatedAt: "2026-11-20T00:00:00.000Z",
    });
    if (teachTextBodyInput) teachTextBodyInput.value = "manuscript stays put";
    window.__peekSaves = 0;
    // AISystem6DeskState.saveDeskState looks the bare save up at call time, so
    // wrapping the window's own entry counts every save any feature asks for.
    const __realSave = window.saveDeskState;
    window.saveDeskState = async (...args) => { window.__peekSaves += 1; return __realSave?.(...args); };
    window.__restorePeekSave = () => { window.saveDeskState = __realSave; };
  `);

  await app.run('openProjectPeek("peek-mounted")');
  test.assert(
    app.run('!window.AISystem6WindowManager.getWindow("projectPeek") || window.AISystem6WindowManager.getWindow("projectPeek").classList.contains("is-hidden")')
      && app.run('window.AISystem6WindowManager.getWindow("projects") && !window.AISystem6WindowManager.getWindow("projects").classList.contains("is-hidden")'),
    "peeking at the mounted disk is just opening it",
  );

  await app.run('openProjectPeek("peek-other")');
  app.run(`
    const row = document.querySelector('#project-peek-list [data-peek-file="peek-scrap"]');
    row?.dispatchEvent({ type: "click", target: row });
  `);
  test.assert(
    app.run('document.querySelector("#project-peek-body")?.value || ""').includes("Words that must not reach TeachText")
      && app.run('teachTextBodyInput?.value') === "manuscript stays put",
    "another project's document never reaches the manuscript surface",
  );
  test.assert(
    app.run("window.__peekSaves") === 0,
    "nothing here writes while only looking",
  );
  app.run(`
    window.__peekCloses = 0;
    const __realManager = window.AISystem6WindowManager;
    const __realClose = __realManager.closeWindow;
    window.AISystem6WindowManager = {
      ...__realManager,
      closeWindow: (...args) => {
        if (args[0] === "projectPeek") window.__peekCloses += 1;
        return __realClose(...args);
      },
    };
    window.__restorePeekClose = () => { window.AISystem6WindowManager = __realManager; };
  `);
  await app.run("mountPeekedProject()");
  test.assert(
    app.run("activeProjectId") === "peek-other" && app.run("isProjectMounted") === true,
    "mounting is the one way out of read-only",
  );
  test.assert(
    app.run("window.__peekCloses") === 1
      && app.run('window.AISystem6WindowManager.getWindow("projectPeek").classList.contains("is-hidden")'),
    "and it closes the peek behind you",
  );
  app.run("window.__restorePeekClose()");
  app.run("window.__restorePeekSave()");
}

// The desktop icon is what opens it, and it does not mount by accident.
test.assertIncludes(projectDisk, "icon.dataset.action = `peek-project-disk:${project.id}`;", "an ejected disk opens into the peek");
test.assertIncludes(read("app/core/actions.js"), 'String(action).startsWith("peek-project-disk:")', "the id travels with the action, as it does for the Applications folders");

for (const key of ["project_peek", "project_peek_count", "project_peek_mount"]) {
  test.assertIncludes(en, `${key}:`, `English names ${key}`);
  test.assertIncludes(zh, `${key}:`, `Chinese names ${key}`);
}

// --- A lazy window's buttons were dead, and said nothing ---------------------
//
// Found while proving the Mount button: the dispatch registry folds in the
// runtime's commands **once** and caches. A lazily loaded module registers its
// commands when it loads, which is always after the first dispatch has built
// that cache — so every command a lazy window owns was missing from it,
// handleAction found nothing, and returned in silence. A button carrying a
// data-action did nothing at all and reported nothing.
//
// This was not only this window: Hold That Thought's own mode row and Delete
// were dead through the same hole, in a build that had already shipped.
const actions = read("app/core/actions.js");
test.assertIncludes(actions, "let applicationCommandRegistryRuntimeCount = -1;", "the registry remembers how many runtime commands it folded in");
test.assertIncludes(
  actions,
  "if (applicationCommandRegistryCache && applicationCommandRegistryRuntimeCount === runtimeCommandCount) {",
  "and rebuilds itself when a lazily loaded module has registered more",
);

// --- The risk mark states two facts the desk already has ---------------------
//
// A small diamond beside a disk whose handoff is close or past, or whose
// writer-dated task is overdue (decided 2026-08-21, restored 2026-09-23 after
// a build that marked "14 days untouched" instead). The dates are the ones
// typed into ClioProject; only a date that can mean exactly one day is read,
// and anything else is words, never a risk. Pure, so it is executed here.
const atRisk = context.projectDiskAtRisk;
const readDay = context.projectHandDateDay;

const now = Date.parse("2026-09-23T12:00:00");
const plan = (tasks = {}, ownTasks = []) => ({ id: "p1", clioProject: { tasks, ownTasks } });

test.assert(atRisk({ id: "p1" }, now) === false, "a disk with no plan has no dates, so no risk is claimed");
test.assert(atRisk(plan({ projectCd: { date: "9月30日" } }), now) === true, "a handoff a week out with the handoff unticked is at risk");
test.assert(atRisk(plan({ projectCd: { date: "2026-10-10" } }), now) === false, "a handoff weeks away is not");
test.assert(atRisk(plan({ projectCd: { date: "9/20" } }), now) === true, "a handoff already past is at risk");
test.assert(atRisk(plan({ projectCd: { date: "9/20", done: true } }), now) === false, "a ticked handoff answers the risk");
test.assert(atRisk(plan({ projectCd: { date: "月底前" } }), now) === false, "a date written as words is never read as a deadline");
test.assert(atRisk(plan({ outline: { date: "2026年9月1日" } }), now) === true, "a dated stop left unticked past its day is at risk");
test.assert(atRisk(plan({}, [{ id: "task:a", date: "9/22", done: false }]), now) === true, "so is an overdue task the writer hung");
test.assert(atRisk(plan({}, [{ id: "task:a", date: "9/22", done: true }]), now) === false, "and a finished one is not");
test.assert(atRisk(plan({}, [{ id: "task:a", date: "9/23" }]), now) === false, "a task due today is not overdue yet");
test.assertNotIncludes(projectDisk, "PROJECT_DISK_STALL_DAYS", "the 14-days-untouched rule is gone, not kept beside the dates");

test.assert(readDay("2026-09-30", now) === readDay("9月30日", now), "a year-less date is read in the current year");
test.assert(readDay("2026/9/30", now) === readDay("2026年9月30日", now), "slashes and 年月日 read the same day");
test.assert(readDay("2/30", now) === null, "an impossible day is not rolled into March");
test.assert(readDay("Friday", now) === null && readDay("9.30", now) === null, "anything that could mean two things stays words");

// The mark is drawn where the disks are drawn, prepended so the disk's name
// label stays `lastChild`, and Balloon Help carries the words for it.
test.assertIncludes(projectDisk, "applyProjectDiskRiskMark(icon, project);", "every ejected disk is checked as it is drawn");
test.assertIncludes(projectDisk, "applyProjectDiskRiskMark(mountedIcon,", "and the mounted disk too");
test.assertIncludes(projectDisk, "icon.prepend(mark);", "the mark never displaces the label at lastChild");
test.assertIncludes(projectDisk, 'icon.dataset.balloonHelp = "balloon_project_disk_risk"', "Balloon Help explains the mark");
test.assertIncludes(read("styles/50-apps.css"), ".disk-risk-mark", "the diamond has its 1-bit dress");
test.assertIncludes(en, "balloon_project_disk_risk:", "English says what the mark means");
test.assertIncludes(zh, "balloon_project_disk_risk:", "Chinese says it too");

// --- The overview is the same window, one level up ---------------------------
//
// With nothing peeked it lists the disks — read-only, counted on every render.
{
  const app = await createAppBoot();
  await app.settleBoot();
  await app.run("windowRegistry.projectPeek.lazy.ensure()");
  app.run(`
    projects.length = 0;
    projects.push(
      { id: "ov-a", name: "Alpha", clioProject: { tasks: {}, ownTasks: [] } },
      { id: "ov-b", name: "Beta", clioProject: { tasks: {}, ownTasks: [] } },
    );
    activeProjectId = "";
    isProjectMounted = false;
    scraps.length = 0;
    scraps.push({
      id: "ov-scrap",
      projectId: "ov-b",
      title: "Note",
      body: "Beta filed this.",
      updatedAt: "2026-11-20T00:00:00.000Z",
    });
    window.__peekSwitches = 0;
    const __realSwitch = switchProject;
    switchProject = async (id) => { window.__peekSwitches += 1; return __realSwitch?.(id); };
    window.__restorePeekSwitch = () => { switchProject = __realSwitch; };
  `);
  await app.run("openProjectOverview()");
  const overview = app.run(`(() => {
    const rows = [...document.querySelectorAll("#project-peek-list [data-peek-project]")];
    return {
      hidden: window.AISystem6WindowManager.getWindow("projectPeek").classList.contains("is-hidden"),
      ids: rows.map((row) => row.dataset.peekProject),
      labels: rows.map((row) => row.textContent),
      count: document.querySelector("#project-peek-count")?.textContent || "",
      doneTotal: document.querySelector("#project-peek-list")?.textContent || "",
    };
  })()`);
  test.assert(
    overview.hidden === false && overview.ids.join(",") === "ov-a,ov-b",
    "the overview opens through one function of its own",
  );
  test.assert(
    overview.ids.includes("ov-a") && overview.ids.includes("ov-b"),
    "each project row carries the id its click needs",
  );
  test.assert(
    overview.count === app.run('tr("project_peek_count", 2)')
      || overview.count.includes("2"),
    "what is filed is counted from the loaded arrays",
  );
  test.assert(
    !/\b\d+\s*\/\s*\d+\b/.test(overview.doneTotal) || !/done/i.test(overview.doneTotal),
    "the touched-nodes-only done/total count is gone",
  );
  app.run(`
    const list = document.querySelector("#project-peek-list");
    const row = list?.querySelector('[data-peek-project="ov-b"]');
    list?.dispatchEvent({ type: "click", target: row });
  `);
  await app.waitFor(() => app.run('document.querySelectorAll("#project-peek-list [data-peek-file]").length') >= 1);
  test.assert(
    app.run("window.__peekSwitches") === 0
      && !app.run('window.AISystem6WindowManager.getWindow("projectPeek").classList.contains("is-hidden")'),
    "switchProject still appears exactly once, inside mountPeekedProject() — looking is not mounting",
  );
  test.assert(
    app.run('document.querySelector("#project-peek-body")?.value || ""').includes("Beta filed this"),
    "and the id the row carries is the project's own",
  );
  app.run("window.__restorePeekSwitch()");
}

test.finish();
