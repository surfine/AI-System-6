// All tabbed-document windows share one project-backed model. Wide windows
// expose the existing vertical rail; constrained windows project that same
// state into a compact stack menu without adding another chrome row.

import "../helpers/desk-source.mjs"; // first: it and the harness import each other
import { createAppBoot } from "../helpers/app-boot.mjs";
import { createFeatureTest, read } from "../helpers/feature-test-harness.mjs";

const test = createFeatureTest("tdi-document-stack");
const projectDisk = read("app/features/project-disk.js");
const docMap = read("apps/desktop/app/windows/windows/doc-map/window.ts");
const timeMachine = read("apps/desktop/app/windows/windows/time-machine/window.ts");
const index = read("index.html");
const styles = read("styles/20-reader-docmap.css");
const timeMachineStyles = read("styles/22-time-machine.css");
const foundation = read("styles/00-foundation.css");
const liquid = read("styles/70-liquid-glass.css");
const appJs = read("app.js");
const wireup = read("app/core/wireup.js");
const islands = read("apps/desktop/app/windows/islands/tdi-document-stack.tsx");
const islandMounts = read("apps/desktop/app/windows/island-mounts.ts");

// The compact stack and its dismissal, on the booted desk: the one renderer
// (window.AISystem6TdiRail.renderCompactStack) fills a window's stack host with
// one <details> menu; an outside press and Escape close it, a press inside does not.
{
  const desk = await createAppBoot();
  await desk.settleBoot();
  const tabs = '[{ id: "a", title: "First" }, { id: "b", title: "Second" }]';
  desk.run(`AISystem6TdiRail.renderCompactStack(document.getElementById("reader-tabs"), ${tabs}, { activeId: "a" })`);
  await desk.settleBoot();
  const stacks = () => desk.run('document.querySelectorAll(".tdi-document-stack").length');
  const open = () => desk.run('document.querySelectorAll(".tdi-document-stack[open]").length');
  test.assert(stacks() === 1, "one renderer owns the compact document stack");
  const host = desk.run('document.querySelector(\'[data-tdi-stack-for="reader-tabs"]\')');
  desk.run('document.querySelector(".tdi-document-stack").setAttribute("open", "")');
  desk.document.dispatchEvent({ type: "pointerdown", target: desk.run('document.querySelector(".tdi-document-stack summary") || document.querySelector(".tdi-document-stack")') });
  test.assert(open() === 1, "a press inside an open document stack leaves it open");
  desk.document.dispatchEvent({ type: "pointerdown", target: desk.document.body });
  test.assert(open() === 0, "clicking outside dismisses an open document stack");
  desk.run('document.querySelector(".tdi-document-stack").setAttribute("open", "")');
  desk.document.dispatchEvent({ type: "keydown", key: "Escape", target: desk.document.body, preventDefault() {} });
  test.assert(open() === 0 && !!host, "Escape dismisses an open document stack");
}
test.assertIncludes(projectDisk, "renderTdiDocumentStack(container, visibleTabs, options);", "the compact stack is a projection of every shared TDI tab strip");
test.assertIncludes(projectDisk, "visibleTabs.length <= 1", "a single document still collapses the wide navigation rail");
test.assertIncludes(projectDisk, "const shouldHide = !visibleTabs.length", "compact chrome remains available to identify a single document");
test.assertIncludes(projectDisk, 'paintDeskIsland("tdiDocumentStack"', "the compact stack's rows are drawn by the tdiDocumentStack island");
test.assertIncludes(projectDisk, "if (visibleTabs.length > 1) ensureTdiDocumentStackDismissal()", "multi-document stacks still register outside-click and Escape dismissal");

test.assertIncludes(islandMounts, "tdiDocumentStack:", "the island mounts offer the compact stack island");
test.assertIncludes(islands, "export function TdiDocumentStack", "one Preact component draws the compact stack");
test.assertIncludes(islands, 'class="tdi-stack-summary tdi-stack-single"', "a single compact document uses a passive identity state");
test.assertIncludes(islands, 'aria-current="page"', "assistive technology still receives the active single-document context");
test.assertIncludes(islands, 'role="menu"', "the compact stack exposes menu semantics");
test.assertIncludes(islands, "tdi-stack-active-copy", "compact stacks carry the active document's short title");
test.assertIncludes(islands, "documentsLabel}: ${active.label}", "the compact stack retains the active document name for assistive technology");
test.assertIncludes(islands, 'role="menuitemradio"', "the active document is conveyed to assistive technology");
test.assertIncludes(islands, '["ArrowDown", "ArrowUp", "Home", "End"]', "the stack is keyboard navigable from its summary");
test.assertIncludes(islands, "host.move?.(draggingId, item.id)", "compact and vertical presentations share document reordering");

for (const [id, label] of [
  ["reader-tabs", "Reader"],
  ["teachtext-tabs", "TeachText"],
  ["docmap-tabs", "DocMap"],
  ["time-machine-tabs", "Time Machine"],
]) {
  test.assertIncludes(index, `data-tdi-stack-for="${id}"`, `${label} hosts the shared compact stack in existing chrome`);
}

// Reader / TeachText TDI + title: behaviour in reader.test.mjs / teachtext.test.mjs.
for (const [source, label] of [
  [docMap, "DocMap"],
  [timeMachine, "Time Machine"],
]) {
  test.assertIncludes(source, "renderTdiTabStrip(", `${label} renders through the shared TDI model`);
  test.assertIncludes(source, "compactLabelFor:", `${label} defines its title-bar-safe compact document label`);
}

test.assertIncludes(index, '<h2 id="teachtext-title" data-i18n="teachtext">TeachText</h2>', "TeachText title chrome identifies the application");
test.assertIncludes(index, '<h2 id="reader-title" data-i18n="reader">Reader</h2>', "Reader title chrome identifies the application");
test.assertIncludes(index, '<h2 id="time-machine-title" data-i18n="time_machine">Time Machine</h2>', "Time Machine title chrome identifies the application");
test.assertIncludes(index, '<h2 id="docmap-title" data-i18n="docmap">DocMap</h2>', "DocMap title chrome identifies the application");
// The application name stays in the title cell; the document context moves to
// the tooltip. Run through the booted desk (ticket 5).
{
  const { createTimeMachineVm } = await import("../helpers/time-machine-vm.mjs");
  const vmw = await createTimeMachineVm();
  vmw.run('timeMachineUpdateWindowTitle({ title: "Example Page" }, { capturedAt: "2026-11-20T00:00:00.000Z" }, "", false)');
  test.assert(
    vmw.run('document.getElementById("time-machine-title").textContent') === vmw.run('tr("time_machine")')
      && vmw.run('document.getElementById("time-machine-title").title').includes("Example Page"),
    "Time Machine runtime keeps its application name visible while document context moves to TDI",
  );
}
// TeachText title while document context moves to TDI: behaviour in teachtext.test.mjs.

// The title cells are drawn through drawCell now, so a pin on that call would
// still pass if the cell were never painted: index.html ships the same words
// statically. Boot the desk, overwrite the cells the way a language change
// does, and read back what each window draws (ticket 2 §1a).
{
  const app = await createAppBoot();
  await app.settleBoot();
  const seed = (id) => app.run(`(() => {
    const el = document.querySelector("#${id}");
    el.textContent = "stale"; el.title = "stale";
  })()`);
  const cell = (id) => app.run(`(() => {
    const el = document.querySelector("#${id}");
    return { text: el.textContent, title: el.title };
  })()`);
  const appTitle = (key) => app.run(`tr("${key}")`);

  seed("teachtext-title");
  app.run("syncTeachTextWindowTitle()");
  const teachTextCell = cell("teachtext-title");
  test.assert(
    teachTextCell.text === appTitle("teachtext") && teachTextCell.title.startsWith(appTitle("teachtext")),
    `TeachText's title cell draws the application name (${JSON.stringify(teachTextCell)})`,
  );

  seed("reader-title");
  app.run("setReaderWindowTitle(null)");
  const readerCell = cell("reader-title");
  test.assert(
    readerCell.text === appTitle("reader") && readerCell.title === appTitle("reader"),
    `Reader's title cell draws the application name (${JSON.stringify(readerCell)})`,
  );
  seed("reader-title");
  app.run('setReaderWindowTitle({ title: "A Source" })');
  const readerWithDocument = cell("reader-title");
  test.assert(
    readerWithDocument.text === appTitle("reader")
      && readerWithDocument.title === `${appTitle("reader")} — A Source`,
    `Reader keeps the document context in the tooltip, not in the cell (${JSON.stringify(readerWithDocument)})`,
  );

  await app.run("AISystem6LazyLoader.ensureTimeMachineModule()");
  seed("time-machine-title");
  app.run("timeMachineUpdateWindowTitle(null)");
  const timeMachineCell = cell("time-machine-title");
  test.assert(
    timeMachineCell.text === appTitle("time_machine") && timeMachineCell.title === appTitle("time_machine"),
    `Time Machine's title cell draws the application name (${JSON.stringify(timeMachineCell)})`,
  );
}

test.assertIncludes(index, 'class="tdi-shell time-machine-shell"', "Time Machine now uses the same rail-and-document shell as the other TDI windows");
test.assertIncludes(index, 'class="time-machine-document-pane"', "Time Machine keeps its page and ask bar in one flexible document pane");
{
  // Remembered width is the behaviour: a stored width is applied to the shell
  // before the writer touches the rail. (The VM's localStorage is the page
  // service the desk already uses.)
  const { createTimeMachineVm } = await import("../helpers/time-machine-vm.mjs");
  const vm = await createTimeMachineVm({ beforeLoad: 'localStorage.setItem("aiSystem6.tdiRail.timeMachine", "260");' });
  test.assert(
    vm.run('document.querySelector(".time-machine-shell")?.style.getPropertyValue("--tdi-rail-width")') === "260px",
    "Time Machine remembers its wide vertical rail width",
  );
}
test.assertIncludes(timeMachineStyles, ".time-machine-document-pane {", "Time Machine content fills the shared shell without losing scroll space");
test.assertIncludes(timeMachineStyles, ".time-machine-navigation .tdi-stack-summary {", "Time Machine preserves the stack's title, count, and disclosure columns inside browser navigation");

test.assertIncludes(styles, "@container (max-width: 759px)", "constrained windows switch presentation at one shared breakpoint");
test.assertIncludes(styles, ".tdi-stack-host:not(.is-hidden)", "constrained windows reveal compact document identity whenever a document exists");
test.assertIncludes(styles, "width: fit-content;", "the compact stack shrinks to the active document label instead of reserving long-title width");
test.assertIncludes(styles, ".tdi-shell > .tdi-rail,", "constrained windows remove the rail instead of spending a second row on tabs");
test.assertIncludes(styles, "@container (min-width: 760px)", "wide windows preserve the existing vertical rail");
test.assertIncludes(styles, "flex-direction: column;", "wide rail tabs remain a spatially stable vertical list");
test.assertIncludes(styles, "z-index: var(--z-local-popover)", "the stack menu stays inside the owning window layer");
test.assertIncludes(
  appJs,
  ":scope > .tdi-stack-popover",
  "the stack menu is placed by the same clip-region path as the command menus"
);
test.assertMatches(
  wireup,
  /"\.teachtext-command-menu, \.teachtext-command-submenu, \.tdi-document-stack"/,
  "opening a document stack triggers that placement"
);
test.assertMatches(
  wireup,
  /\.tdi-document-stack\[open\][\s\S]{0,60}?\.forEach\(positionCommandPopover\)/,
  "and a window resize re-places an open stack menu"
);
test.assertIncludes(foundation, "--tdi-stack-popover-border:", "Classic owns the stack material through shared tokens");
test.assertIncludes(liquid, "--tdi-stack-popover-backdrop-filter:", "Liquid Glass supplies its material twin without changing the model");
test.assertNotIncludes(styles, "!important", "the shared stack does not add cascade debt");

test.finish();
