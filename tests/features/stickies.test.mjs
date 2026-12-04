// Stickies／便利贴 — Note Pad's notes, To Do's next actions and Hold That
// Thought's pile as one object (owner ruling 2026-10-31). Replaces the
// todo-da, held-place and note-pad contracts.
//
// What this holds: the old piles are copied in faithfully and only once; an
// Inbox capture clarifies into an action or a note; a pin survives the trip
// through storage; ⌥⌘N still captures first and lands as a held sticky.

import vm from "node:vm";
import { installTrBridge } from "../helpers/i18n-bridge.mjs";

import { createFeatureTest, read, windowRegistryRecords } from "../helpers/feature-test-harness.mjs";
import { lazyRuntimePaths } from "../../tooling/runtime-manifest.mjs";
import { createAppBoot } from "../helpers/app-boot.mjs";
import { compileDesk, installDeskStateBridge } from "../helpers/desk-state-bridge.mjs";

const test = createFeatureTest("stickies");

// The window is TypeScript now (stack plan P3); features/stickies.js is its
// installer and its application registration, so the pins below read whichever
// file now owns the line.
const source = read("app/features/stickies.js");
const heldPlace = read("app/core/held-place.js");
const persistence = read("app/core/persistence-status.js");
const config = read("app/core/config.js");
const actions = read("app/core/actions.js");
const accessories = read("app/features/teachtext-accessories.js");
const en = read("app/data/translations-en.js");
const zh = read("app/data/translations-zh.js");

// ---- One lazy window, eager data --------------------------------------------
test.assert(lazyRuntimePaths.includes("app/features/stickies.js"), "the window is a lazy module");
test.assert(!lazyRuntimePaths.includes("app/features/todo-da.js") && !lazyRuntimePaths.includes("app/features/hold-that-thought.js"), "the two old windows are gone, not hidden");
test.assertIncludes(config, '"app/windows/index.js", "app/core/application-shell.js", "app/features/stickies.js"], false, ["styles.stickies.css"]', "one loader brings the islands bundle in first, then the module, and its sheet");
test.assertIncludes(persistence, "    stickies: deskStickies,\n    stickiesMigrated,", "stickies ride the desk settings");
test.assertMatches(persistence, /if \(Array\.isArray\(settings\.stickies\)\) assignDeskStickies\(\s*settings\.stickies\);/, "and come back on every boot, unconditionally");
test.assertIncludes(persistence, "    notePadPages,", "the old Note Pad key is still written as it was, for one version");
test.assertIncludes(persistence, "    todoDaItems,", "and so is the old To Do key");
test.assertNotMatches(heldPlace, /localStorage\.(setItem|removeItem)/, "the held-thought keys are read, never rewritten or removed");
const record = windowRegistryRecords().todo;
test.assert(record?.app === "accessories" && record.builtByModule === true, "Stickies is a Desk Accessory built by its module");
test.assert(!windowRegistryRecords().holdThought, "Hold That Thought's window became the Held view");

// ---- The old commands land in the right view --------------------------------
test.assertIncludes(source, '"open-todo-da": { handler: () => openStickies("next")', "To Do opens Stickies at Next");
test.assertMatches(accessories, /\["open-note-pad",\(\)=>\s*(?:window\.AISystem6LazyLoader\.)?ensureTodoDaModule\(\)\.then\(\(\)=>(?:window\.)?openStickies\("notes"\)\)\]/, "Note Pad opens Stickies at Notes");
test.assertMatches(actions, /"open-hold-thought": async \(\) => \{ await (?:window\.AISystem6LazyLoader\.)?ensureTodoDaModule\(\); await (?:window\.)?openStickies\("held"\); \}/, "Held Thoughts opens the Held view");
// A line sent to the Note Pad becoming a note sticky is executed further down ("Note Pad → Stickies on
// a desk that has not loaded Stickies yet"), on a desk that has not loaded the module.
test.assertIncludes(actions, '"undo": () => window.AISystem6Stickies?.undo() ||', "⌘Z asks Stickies before the Finder and the text field");
// A deleted sticky goes to the Trash, executed in the "Delete goes through the Trash" block below.
test.assertIncludes(read("app/core/desktop-runtime.js"), 'item.originalType === "sticky"', "and can be put back from there");

// ---- Executed: the window the desk loads -----------------------------------------
//
// This used to slice the pure half out of the classic source and run it in a
// bare vm. The window is TypeScript now, in the lazy islands bundle, so the
// real desk boots in the VM, the window loads through its own registered
// loader (which brings the islands bundle in first), the desk state is seeded
// the way a restored session would be, and the installed names are called
// across the VM boundary -- JSON for every value that crosses.
const app = await createAppBoot();
await app.settleBoot();
// The desk has not restored its settings yet (the harness has no IndexedDB):
// the migration must not run against an empty desk, which is the guard the
// last block below exercises. The piles are the desk's own eager state.
app.run(`
  deskPersistenceWritable = false;
  stickiesMigrated = false;
  deskStickies = [];
  notePadPages = [{ text: "first page\\n  keeps its spacing  \\n", from: null }, { text: "", from: null }, "plain string page"];
  todoDaItems = [
    { id: "t1", text: "call the printer", done: true, doneAt: "2026-08-01T00:00:00.000Z", createdAt: "2026-07-30T09:00:00.000Z", projectId: "p1", projectName: "Zine" },
    { id: "t2", text: "send proofs", done: false, doneAt: "", createdAt: "2026-07-31T09:00:00.000Z", projectId: "", projectName: "" },
  ];
  localStorage.setItem("heldThoughts:v1", JSON.stringify([{ id: "h1", at: 1767225600000, where: "teachText", title: "TeachText", fieldId: "teach-text-body", start: 12, end: 12, sentence: "Two sentences in.", reading: "Source A", clipboard: "copied", handoff: "Friday", doing: "mid-argument", next: "finish para 3" }]));
`);
// The registry's own loader is the path the desk takes: it fetches the lazy
// islands bundle ahead of the module, and the module installs the window.
await app.run("windowRegistry.todo.lazy.ensure()");
test.assert(
  app.run("window.AISystem6DeskIslandsLoaded === true && window.AISystem6StickiesLoaded === true && typeof migrateLegacyStickies === 'function' && typeof normalizeSticky === 'function'"),
  "the module's loader brings the islands bundle in and the module installs the TypeScript window",
);
app.run("deskPersistenceWritable = true");
const added = app.run("migrateLegacyStickies()");
const after = JSON.parse(app.run("JSON.stringify(deskStickies)"));
test.assert(added === 5 && after.length === 5, `5 legacy records become 5 stickies (got ${added}); the blank page is the only thing left behind`);
const byId = Object.fromEntries(after.map((sticky) => [sticky.id, sticky]));
test.assert(byId["notepad-0"].text === "first page\n  keeps its spacing  \n" && byId["notepad-0"].kind === "note", "a Note Pad page keeps every byte, as a note");
test.assert(byId["notepad-2"].text === "plain string page", "the oldest string-shaped pages come too");
test.assert(byId["todo-t1"].kind === "action" && byId["todo-t1"].done === true && byId["todo-t1"].doneAt === "2026-08-01T00:00:00.000Z", "a done action stays done, with its timestamp");
test.assert(byId["todo-t1"].createdAt === "2026-07-30T09:00:00.000Z" && byId["todo-t1"].projectName === "Zine", "and keeps when it was made and which project it came from");
test.assert(byId["held-h1"].kind === "held" && byId["held-h1"].text === "mid-argument", "a held thought becomes a held sticky with its words");
test.assert(byId["held-h1"].held.fieldId === "teach-text-body" && byId["held-h1"].held.start === 12 && byId["held-h1"].held.next === "finish para 3" && byId["held-h1"].held.at === 1767225600000, "and keeps the context the way back needs");
test.assert(app.run("stickiesMigrated") === true, "the desk remembers the copy was made");

// Idempotent twice over: the flag stops a second run, and ids stop duplicates
// even if the flag were lost.
test.assert(app.run("migrateLegacyStickies()") === 0 && app.run("deskStickies.length") === 5, "a second run with the flag set adds nothing");
app.run("stickiesMigrated = false");
test.assert(app.run("migrateLegacyStickies()") === 0 && app.run("deskStickies.length") === 5, "and a second run without it adds nothing either");
app.run("stickiesMigrated = false; deskPersistenceWritable = false");
test.assert(app.run("migrateLegacyStickies()") === 0 && app.run("stickiesMigrated") === false, "a desk that has not loaded yet is never marked migrated");

// ---- Clarify: Inbox → action or note ----------------------------------------------
app.run(`deskStickies.push(normalizeSticky({ id: "in1", text: "maybe ring Ana", inbox: true }), normalizeSticky({ id: "in2", text: "a quote I liked", inbox: true }));`);
test.assert(app.run("stickiesInView('inbox').map((s) => s.id).join()") === "in1,in2", "quick-add captures wait in the Inbox");
test.assert(app.run("stickiesInView('review').some((s) => s.id === 'in1')"), "and Review lists them until they are clarified");
app.run("clarifySticky(findSticky('in1'), 'action'); clarifySticky(findSticky('in2'), 'note');");
test.assert(app.run("stickiesInView('inbox').length") === 0, "one press each clears the Inbox");
test.assert(app.run("stickiesInView('next').some((s) => s.id === 'in1')"), "an action lands in Next");
test.assert(app.run("stickiesInView('notes').some((s) => s.id === 'in2')"), "a note lands in Notes");
test.assert(app.run("stickiesInView('next').some((s) => s.id === 'todo-t2') && !stickiesInView('next').some((s) => s.id === 'todo-t1')"), "Next holds open actions only; done ones are in Done");
test.assert(app.run("stickiesInView('review', deskStickies, Date.parse('2026-10-31')).some((s) => s.id === 'todo-t2')"), "an action untouched for a week comes up in Review");
test.assert(!app.run("clarifySticky(findSticky('in2'), 'held')"), "clarifying never invents a held thought");

// ---- Pin / unpin, through storage --------------------------------------------
app.run("findSticky('in2').pin = { x: 400, y: 120, collapsed: true };");
const stored = JSON.parse(app.run("JSON.stringify(deskStickies)"));
const normalized = JSON.parse(app.run(`JSON.stringify(${JSON.stringify(stored)}.map(normalizeSticky))`));
const back = normalized.find((sticky) => sticky.id === "in2");
test.assert(back.pin.x === 400 && back.pin.y === 120 && back.pin.collapsed === true, "a pin survives the trip through the desk settings");
test.assertMatches(persistence, /const bootStickiesModule = \(\) => (?:window\.AISystem6LazyLoader\.)?ensureTodoDaModule\(\)\.then\(\(\) => window\.AISystem6Stickies\?\.boot\(\)\);\n\s*if \(deskStickies\.some\(\(sticky\) => sticky\.pin\) \|\| [^\n]*\) bootStickiesModule\(\);/, "and a pinned desk brings the module in at boot to put them back");
// The one-time copy of the old piles does not hold boot up: it waits for the
// ready desk (R1), where boot.js runs it.
test.assertMatches(persistence, /else if \(!stickiesMigrated\) window\.AISystem6StickiesAfterBoot = bootStickiesModule;/, "an unmigrated desk without pins copies its old piles once the desk is ready, not during boot");
app.run("findSticky('in2').pin = null");
test.assert(JSON.parse(app.run(`JSON.stringify(normalizeSticky(${JSON.stringify({ ...back, pin: null })}).pin)`)) === null, "unpinned stays unpinned");
const parked = JSON.parse(app.run("JSON.stringify(clampStickyPosition(-50, 3, { width: 200, height: 150 }, { width: 1280, height: 800, top: 20 }))"));
test.assert(parked.x === 0 && parked.y === 20, "a sticky cannot be parked under the menu bar or off the left edge");
// Dragging a pinned sticky keeps the grab offset, 1:1 with the pointer: measured in a real Chromium by
// tests/e2e/lane1-tail-stickies-cover.spec.mjs (the page world has no layout to grab a corner of).
{
  // On a phone nothing floats: a pinned sticky stays in the window, and on a desk wide enough it floats.
  const host = () => app.document.getElementById("desk-stickies");
  const floating = () => (host()?.querySelectorAll(".desk-sticky") || []).length;
  app.run("deskStickies = [normalizeSticky({ id: 'fl1', text: 'floats on a desk', kind: 'note', pin: { x: 300, y: 120, collapsed: false } })]; window.matchMedia = () => ({ matches: false, addEventListener() {}, removeEventListener() {} }); renderDeskStickies();");
  test.assert(floating() === 1 && host().hidden === false, "on a wide desk a pinned sticky floats over the desk");
  app.run("window.matchMedia = () => ({ matches: true, addEventListener() {}, removeEventListener() {} }); renderDeskStickies();");
  test.assert(floating() === 0 && host().hidden === true && app.run("deskStickies[0].pin !== null"), "on a phone nothing floats; the sticky keeps its pin and stays in the window");
  app.run("window.matchMedia = () => ({ matches: false, addEventListener() {}, removeEventListener() {} }); renderDeskStickies();");
  test.assert(floating() === 1, "and it floats again when the desk is wide");
}
{
  // Delete goes through the Trash like every other object, and the sticky can be pulled back.
  app.run("deskStickies = []; trashItems.length = 0;");
  const added = app.run('AISystem6Stickies.add({ text: "a thought to delete" })');
  await app.run('AISystem6Stickies.open("notes")');
  await app.run('AISystem6Runtime.dispatchCommand("stickies-delete")');
  const trash = JSON.parse(app.run("JSON.stringify(trashItems.map((item) => ({ type: item.originalType, body: item.body, id: item.originalData?.id })))"));
  test.assert(app.run("deskStickies.length") === 0 && trash.length === 1 && trash[0].type === "sticky" && trash[0].body === "a thought to delete" && trash[0].id === added.id, `a deleted sticky goes to the Trash (${JSON.stringify(trash)})`);
  // ⌘Z asks Stickies first only while the Stickies window is the one in front and no text field has the caret.
  app.run("document.activeElement?.blur?.()");
  app.run('(() => { const win = document.querySelector(\'[data-window="todo"]\'); win.classList.remove("is-hidden"); win.classList.add("is-active"); })()');
  test.assert(app.run("AISystem6Stickies.undo()") === true && app.run("deskStickies.map((sticky) => sticky.id).join()") === added.id && app.run("trashItems.length") === 0, "and ⌘Z puts it straight back, out of the Trash");
}

// ---- ⌥⌘N capture lands as a held sticky --------------------------------------
test.assertIncludes(actions, 'id: "hold-that-thought", key: "n", code: "KeyN", option: true, action: "hold-that-thought", display: "⌥⌘N"', "the capture key is unchanged");
const calls = [];
class HTMLTextAreaElement {}
const titled = (title) => ({ querySelector: () => ({ textContent: title }), classList: { contains: () => true } });
const heldManager = {
  getWindow: (name) => titled(name === "teachText" ? "TeachText" : name),
  getWindowInstance: (name) => titled(name === "teachText" ? "TeachText" : name),
  isOpen: () => true,
  list: () => [],
};
const held = vm.createContext({
  console,
  HTMLTextAreaElement,
  deskPersistenceWritable: true,
  Date,
  window: { AISystem6WindowManager: heldManager, openStickies: async (view, id) => { calls.push(`open:${view}:${id}`); } },
  AISystem6WindowManager: heldManager,
  localStorage: { getItem: () => null },
  document: {
    activeElement: null,
    getElementById: () => null,
    querySelector: (selector) => (selector.startsWith(".window.is-active") ? { dataset: { window: "teachText" } } : null),
    addEventListener() {},
  },
  getWindow: (name) => titled(name === "teachText" ? "TeachText" : name),
  getActiveProject: () => null,
  currentWritingRouteStop: () => "manuscript",
  setStatus: () => {},
  t: (key) => key,
  saveDeskState: () => calls.push("save"),
  ensureTodoDaModule: async () => { calls.push("ensure"); },
  openStickies: async (view, id) => { calls.push(`open:${view}:${id}`); },
})
installTrBridge(held);;
held.AISystem6LazyLoader = new Proxy({}, { get: (_, key) => (typeof held[key] === "function" ? held[key] : async () => undefined) });
held.window.AISystem6LazyLoader = held.AISystem6LazyLoader;
installDeskStateBridge(held);
vm.runInContext(await compileDesk(["app/core/held-place.ts"]), held, { filename: "held-place.js" });
await vm.runInContext("holdThatThought()", held);
const caught = JSON.parse(vm.runInContext("JSON.stringify(deskStickies)", held));
test.assert(caught.length === 1 && caught[0].kind === "held", "⌥⌘N lands one held sticky");
test.assert(caught[0].held.where === "teachText" && caught[0].held.routeStop === "manuscript", "with where the writer was");
test.assert(calls[0] === "save" && calls.at(-1) === `open:held:${caught[0].id}`, "written before the window is asked for, then opened at Held on that sticky");
test.assert(vm.runInContext("hasHeldPlace() && heldThoughtWhere() === 'TeachText'", held), "the Apple menu's way back names the place");
await vm.runInContext("holdThatThought()", held);
test.assert(vm.runInContext("deskStickies.length", held) === 1, "a second press inside a minute, nothing written, refreshes rather than stacks");

// ---- Note Pad → Stickies on a desk that has not loaded Stickies yet --------------
// The send path loads the Stickies module first and only then asks for its
// add(). Reading window.AISystem6Stickies before the load finished found
// nothing, so the first line sent to the Note Pad in a session was dropped.
{
  const fresh = await createAppBoot();
  await fresh.settleBoot();
  fresh.run("deskPersistenceWritable = true; stickiesMigrated = true; deskStickies = [];");
  test.assert(fresh.run("window.AISystem6Stickies === undefined"), "a fresh desk has not loaded Stickies");
  await fresh.run('appendToNotePad("a line for later")');
  const sent = JSON.parse(fresh.run("JSON.stringify(deskStickies)"));
  test.assert(
    sent.length === 1 && sent[0].text === "a line for later" && sent[0].kind === "note",
    `the first line sent to the Note Pad lands as a note sticky (${JSON.stringify(sent)})`,
  );
}

// ---- Copy, both languages ----------------------------------------------------------
test.assertIncludes(en, 'stickies: "Stickies"', "English names the object Stickies");
test.assertIncludes(zh, 'stickies: "便利贴"', "Chinese names it 便利贴");
for (const key of ["stickies_view_inbox", "stickies_view_next", "stickies_view_notes", "stickies_view_held", "stickies_view_done", "stickies_view_review", "stickies_make_action", "stickies_make_note", "stickies_pin", "stickies_unpin", "stickies_empty_inbox", "stickies_empty_review", "stickies_deleted", "sticky_colour_yellow"]) {
  test.assertIncludes(en, `${key}:`, `English names ${key}`);
  test.assertIncludes(zh, `${key}:`, `Chinese names ${key}`);
}
test.assertMatches(zh, /stickies_empty_next: "[^"]*「下一步」|stickies_empty_next: "[^"]*「收件」/, "Chinese empty states quote view names with 「」");

test.finish();
