import { readdirSync, readFileSync } from "node:fs";
import { readSource } from "../helpers/desk-source.mjs";
// Harvest UX, booted: the one-reason-per-grey-control and one-next-step-per-empty-state checks whose
// subject is a window of its own, run on the real desk (the shipped boot bundle, lazy loader and islands
// bundle, the real index.html) and read in the DOM the writer sees. They used to read the window's
// TypeScript source for a call or a key; what is asserted now is what the control does.
//
// They live beside tests/features/harvest-ux.test.mjs rather than in it: each booted desk stays in memory
// for the life of the process, and that contract already boots two dozen.

import { audioFile, bootSoundscapeDesk } from "../helpers/soundscape-desk.mjs";
import { bootClioPaintDesk } from "../helpers/clio-paint-desk.mjs";
import { bootClioProjectDesk } from "../helpers/clio-project-desk.mjs";
import { bootLiquidCoverDesk } from "../helpers/liquid-cover-desk.mjs";
import { createAppBoot } from "../helpers/app-boot.mjs";
import { createFeatureTest } from "../helpers/feature-test-harness.mjs";

const test = createFeatureTest("harvest-ux-booted");

// One booted desk at a time. A booted desk is the page's own global scope, so booting a second one
// replaces the first: each desk's blocks run before the next desk boots.

// Import Utility and Note Pad share one desk.
const genericDesk = await createAppBoot();
await genericDesk.settleBoot();

{
  // Import Utility with nothing chosen: the empty note's one next step is Choose Files, and pressing it
  // is pressing the window's own Choose button (the native picker stays behind it).
  const desk = genericDesk;
  await desk.context.AISystem6WindowManager.openWindow("importUtility");
  desk.run("renderImportPreview()");
  const note = JSON.parse(desk.run(`JSON.stringify((() => {
    const host = document.querySelector("#import-preview");
    const action = host.querySelector("button");
    return { className: host.className, text: host.textContent, action: action?.textContent, actionId: action?.dataset.action, message: tr("import_empty"), label: tr("select_files_button") };
  })())`));
  test.assert(note.text.includes(note.message) && note.action === note.label && note.actionId === "select-import-files", `Import empty note offers Choose Files as next step (${JSON.stringify(note)})`);
  desk.run('window.__chosen = 0; document.querySelector("#import-files-button").click = () => { window.__chosen += 1; }');
  desk.run('document.querySelector("#import-preview button").dispatchEvent(new Event("click", { bubbles: true }))');
  test.assert(desk.run("window.__chosen") === 1, "and that next step opens the Choose Files picker");
}

{
  // Note Pad, booted: turning pages re-renders the slip text and the visible slip label, and the
  // destination row follows the cycle.
  const desk = genericDesk;
  await desk.context.AISystem6WindowManager.openWindow("notePad");
  await desk.waitFor(() => !desk.windowElement("notePad")?.classList.contains("is-hidden"));
  const text = desk.document.querySelector("#note-pad-text");
  const label = () => desk.document.querySelector("#note-pad-page-label").textContent;
  const destination = () => desk.document.querySelector("#note-pad-destination").textContent;
  const tr = (key, ...args) => String(desk.run(`tr(${JSON.stringify(key)}${args.map((arg) => "," + JSON.stringify(arg)).join("")})`));
  const type = (value) => { text.value = value; text.dispatchEvent(new desk.context.Event("input", { bubbles: true })); };
  desk.run("mountNotePadRuntime()");
  type("first slip");
  await desk.context.AISystem6Actions.handleAction("note-pad-new-slip");
  test.assert(label() === tr("note_pad_slip", 2, 2) && text.value === "", `a new slip shows its own empty text and the slip label follows (${label()})`);
  type("second slip");
  desk.document.querySelector("#note-pad-prev").dispatchEvent(new desk.context.Event("click", { bubbles: true }));
  test.assert(label() === tr("note_pad_slip", 1, 2) && text.value === "first slip" && desk.document.querySelector("#note-pad-prev").disabled === true, "Note Pad pages re-render slip text and destination: back on slip 1 the first text returns and Previous greys");
  const before = destination();
  await desk.context.AISystem6Actions.handleAction("note-pad-cycle-destination");
  test.assert(destination() !== before && destination() === String(desk.run("notePadDestinationLabel()")), `the destination label follows the cycle (${before} -> ${destination()})`);
}

// Soundscape's two checks share one desk (the empty drawer first, then the empty queue).
const soundscapeDesk = await bootSoundscapeDesk();

{
  // Soundscape with nothing saved: the Saved drawer's one next step is Choose Music. The drawer is the
  // extracted app's (its pinned bundle); pressing the step sends choose-local, which opens the desk's picker.
  const desk = soundscapeDesk;
  const deck = readdirSync(new URL("../../apps/desktop/apps/soundscape/assets/", import.meta.url))
    .filter((file) => /^soundscape-.+\.js$/.test(file))
    .map((file) => readSource(new URL(`../../apps/desktop/apps/soundscape/assets/${file}`, import.meta.url), "utf8"))
    .join("\n");
  test.assert(desk.snap().saved.length === 0 && /`empty_saved`[\s\S]{0,400}`choose-local`[\s\S]{0,80}`choose_local`/.test(deck), "Soundscape saved empty offers Choose Music as next step");
  const pickers = () => [...desk.doc.body.children].filter((node) => node.tagName === "INPUT" && node.type === "file").length;
  const before = pickers();
  await desk.cmd("choose-local");
  test.assert(pickers() === before + 1, "and that next step opens the Choose Music picker");
}

{
  // Soundscape with an empty queue: the app greys Previous, Play and Next and says the existing
  // empty-queue sentence beside them (Clear only appears with a queue); once music is chosen the
  // player reports a queue and the keys are live.
  const desk = soundscapeDesk;
  const deck = readdirSync(new URL("../../apps/desktop/apps/soundscape/assets/", import.meta.url))
    .filter((file) => /^soundscape-.+\.js$/.test(file))
    .map((file) => readSource(new URL(`../../apps/desktop/apps/soundscape/assets/${file}`, import.meta.url), "utf8"))
    .join("\n");
  test.assert(desk.snap().hasQueue === false, "with nothing chosen the player tells the app there is no queue");
  test.assert(/hasQueue===!1/.test(deck) && (deck.match(/disabled:[\w$]+,"aria-describedby":[\w$]+\?`ss-transport-reason`/g) || []).length === 3, "and the app greys Previous, Play and Next on it");
  test.assert(deck.includes(desk.w.tr("soundscape_empty_queue")), "the reason is the desk's existing empty-queue sentence");
  await desk.chooseLocal([audioFile("a.mp3")]);
  test.assert(desk.snap().hasQueue === true, "once music is chosen the transport is live and carries no reason");
}

{
  // Cover Glass, booted: one default key (Export) that greys with its reason when the cover has
  // nothing to export, and the layer budget that greys every adder with the one reason on a tap.
  const desk = await bootLiquidCoverDesk();
  const win = desk.doc.querySelector('[data-window="liquidCover"]');
  const defaults = [...win.querySelectorAll("button")].filter((button) => button.classList.contains("default")).map((button) => button.id);
  test.assert(defaults.includes("lc-export") && defaults.filter((id) => id !== "").join() === "lc-export", `Cover Glass has one Export primary (${JSON.stringify(defaults)})`);
  const field = desk.$("lc-text");
  const type = async (value) => { field.value = value; field.dispatchEvent(new desk.w.Event("input", { bubbles: true })); await desk.vm.settleBoot(); };
  test.assert(desk.$("lc-export").disabled === false, "a cover with text on it can be exported");
  await type("");
  test.assert(desk.$("lc-export").disabled === true && desk.$("lc-export").dataset.balloonHelpDisabled === "balloon_cover_needs_image", "Cover export names the empty-state reason");
  await type("Back");
  test.assert(desk.$("lc-export").disabled === false, "and is live again once the cover has something to export");
  const add = desk.$("lc-add-layer");
  const adders = ["lc-add-layer", "lc-duplicate-layer", "lc-add-shape", "lc-add-inside-text"];
  const reasons = () => adders.map((id) => desk.$(id).dataset.balloonHelpDisabled || "");
  test.assert(reasons().every((reason) => reason === ""), "with room left no adder carries a reason");
  for (let step = 0; step < 20 && !add.disabled; step += 1) {
    add.dispatchEvent(new desk.w.Event("click", { bubbles: true }));
    await desk.vm.settleBoot();
  }
  test.assert(add.disabled === true && reasons().every((reason) => reason === "balloon_cover_layers_full"), `Cover Glass full layer budget explains on one tap (${JSON.stringify(reasons())})`);
  desk.$("lc-del-layer").dispatchEvent(new desk.w.Event("click", { bubbles: true }));
  await desk.vm.settleBoot();
  test.assert(add.disabled === false && reasons().every((reason) => reason === ""), "deleting a layer gives the budget back and takes the reason off every adder");
}

{
  // The plan, booted: a section with no stamp yet cannot be ticked and says why on one tap; a stamped one can.
  // The plan opens and stamps its sections; an outline edited a moment later has a section with no id yet.
  const plan = await bootClioProjectDesk();
  plan.page('projects[0].outline = "# Title\\n\\n## Fresh\\n\\nNo id yet.\\n\\n## Two {#b2e9d4}\\n\\nBody"; renderClioProject();');
  await plan.settle();
  const boxes = plan.qa(".clio-project-node").map((card) => ({ pending: card.classList.contains("is-pending"), box: card.querySelector("input") })).filter((entry) => entry.box);
  const pending = boxes.filter((entry) => entry.pending);
  const stamped = boxes.filter((entry) => !entry.pending);
  test.assert(pending.length >= 1 && stamped.length >= 1, `the plan shows both unstamped and stamped sections (${pending.length}/${stamped.length})`);
  test.assert(pending.every((entry) => entry.box.disabled === true && entry.box.dataset.balloonHelpDisabled === "clio_project_fact_awaiting_stamp"), "an unstamped plan fact says why it cannot be ticked");
  test.assert(stamped.every((entry) => entry.box.disabled === false && entry.box.dataset.balloonHelpDisabled === undefined), "and a stamped one can be ticked without a reason");
}

{
  // ClioPaint's touch-bar history keys, booted: grey with the empty-history reason until there is a step to take.
  const paint = await bootClioPaintDesk();
  const key = (action) => paint.doc.querySelector(`[data-window="clioPaint"] .clio-paint-touchbar [data-action="${action}"]`);
  const grey = (action) => ({ aria: key(action).getAttribute("aria-disabled"), reason: key(action).dataset.balloonHelpDisabled || "", title: key(action).title });
  test.assert(grey("clio-paint-undo").aria === "true" && grey("clio-paint-undo").reason === "clio_paint_nothing_to_undo" && grey("clio-paint-undo").title === paint.tr("clio_paint_nothing_to_undo"), `ClioPaint history greys with its empty-history reason (${JSON.stringify(grey("clio-paint-undo"))})`);
  test.assert(grey("clio-paint-redo").aria === "true" && grey("clio-paint-redo").reason === "clio_paint_nothing_to_redo", "and so does redo");
  await paint.drag([10, 10], [30, 10]);
  test.assert(grey("clio-paint-undo").aria !== "true" && grey("clio-paint-undo").reason === "" && grey("clio-paint-redo").reason === "clio_paint_nothing_to_redo", "after a stroke undo is live and redo still says there is nothing to redo");
  paint.api().undo();
  test.assert(grey("clio-paint-redo").aria !== "true" && grey("clio-paint-redo").reason === "" && grey("clio-paint-undo").reason === "clio_paint_nothing_to_undo", "after an undo redo is live and undo is back to its reason");
}

test.finish();
process.exit(0);
