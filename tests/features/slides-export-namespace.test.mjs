// Slides export through its coordination namespace, on the booted desk.
//
// The menu commands "print-to-slides" (File > Print to Slides…) and
// "generate-marp-open-clio-stage" (TeachText's slide handoff) reach the lazy
// slides module only through window.AISystem6SlidesExport, and both callers
// use optional calls (`?.printSlidesWithSetup?.()`), so a namespace that lost
// a member used to be silent: nothing threw and no contract drove the path
// (P4 pre-B6 mutation SL1). Here the writer's own steps run on the real desk —
// a mounted project, the manuscript in front, the menu action dispatched
// through the desk's dispatcher — and what is asserted is what the writer gets:
// a new .slides.md document, or a ClioStage that took the job.
//
// Stand-ins, each for something the Node page world does not have or must not
// do: <dialog>.showModal/close (the setup sheet is a real dialog; the writer's
// OK/Cancel is the close value), modalScrim.getClientRects (layout), and the
// model call itself (sendToLmStudio), as in clio-stage.test.mjs.
import "../helpers/desk-source.mjs"; // first: it and the harness import each other
import { bootClioStageDesk } from "../helpers/clio-stage-desk.mjs";
import { createFeatureTest } from "../helpers/feature-test-harness.mjs";

const test = createFeatureTest("slides-export-namespace");

const desk = await bootClioStageDesk({ open: false });
const { vm, w, doc } = desk;
const turns = async (count) => { for (let index = 0; index < count; index += 1) await new Promise((resolve) => setTimeout(resolve, 5)); };

const createElement = doc.createElement;
doc.createElement = (tag) => {
  const element = createElement(tag);
  if (String(tag).toLowerCase() === "dialog") {
    element.showModal = function showModal() { this.open = true; };
    element.close = function close(value) {
      if (value !== undefined) this.returnValue = value;
      this.open = false;
      this.dispatchEvent({ type: "close", target: this });
    };
  }
  return element;
};
vm.run("modalScrim.getClientRects = () => [];");

vm.run(`{
  const project = { id: "slides-ns", name: "slides", documentTabs: [], activeDocumentTabIds: {} };
  projects.push(project); activeProjectId = project.id; isProjectMounted = true;
}`);
// Both commands belong to the writing profile (studioActionNames).
await vm.run('activateWorkspaceProfile("writing")');
await vm.run('window.AISystem6WindowManager.openWindow("teachText")');
await turns(20);
const manuscript = "# Harbour talk\n\nThe tide sets the timetable.\n\n## Second\n\n- ferries wait";
vm.run(`teachTextBodyInput.value = ${JSON.stringify(manuscript)};`);
test.assert(vm.run('document.querySelector(".window.is-active")?.dataset.window') === "teachText", "(setup) the manuscript is the window in front");

// ---- Print to Slides…: the setup sheet, then a new slides document ----------------------
const slidesFiles = () => JSON.parse(vm.run('JSON.stringify(chatFiles.filter((file) => file.source === "Slides").map((file) => ({ id: file.id, name: file.name, body: file.body })))'));
test.assert(slidesFiles().length === 0, "(setup) the project has no slides document yet");
const printed = vm.run('window.AISystem6Actions.handleAction("print-to-slides")');
await turns(40);
const sheet = doc.querySelector("#clio-deck-setup-modal");
test.assert(!!sheet && sheet.open === true, "Print to Slides… asks its two setup questions in a sheet before making anything");
sheet?.close("ok");
await printed;
await turns(20);
const made = slidesFiles();
test.assert(made.length === 1 && made[0].name === "Harbour talk.slides.md",
  `choosing OK makes one slides document named for the manuscript (${JSON.stringify(made.map((file) => file.name))})`);
test.assert(/^---\nmarp: true\n/.test(made[0]?.body || "") && (made[0]?.body || "").includes("The tide sets the timetable."),
  "the document is a Marp deck that carries the manuscript's own sentence");
test.assert(vm.run("activeTextFileId") === made[0]?.id, "and it becomes the document being worked on");

const cancelled = vm.run('window.AISystem6Actions.handleAction("print-to-slides")');
await turns(40);
doc.querySelector("#clio-deck-setup-modal")?.close("cancel");
await cancelled;
await turns(10);
test.assert(slidesFiles().length === 1, "Cancel in the sheet makes nothing");

// ---- the slide handoff: the deck is drafted for ClioStage -----------------------------
// The one stand-in is the model. It answers with a deck that fails the local
// checks, so the run ends in ClioStage's own failure state; what matters here
// is that the handoff reached the generator, which asked the model and opened
// ClioStage for the job.
// The model is the built-in local route of the desk's own model call: it receives the final
// payload, so the request is read as sent, and answers like a provider's JSON reply.
const slidePrompts = [];
const deckReply = "---\nmarp: true\n---\n\n# Harbour talk\n\nThe tide sets the timetable.\n";
w.AISystem6BuiltInLocal = {
  active: true,
  canServe: () => true,
  chat: async (body) => {
    slidePrompts.push(JSON.stringify(body.messages));
    return { ok: true, status: 200, headers: { get: () => "application/json" }, json: async () => ({ choices: [{ message: { content: deckReply } }] }) };
  },
};
await vm.run('window.AISystem6Actions.handleAction("generate-marp-open-clio-stage")');
await turns(60);
const prompts = slidePrompts;
test.assert(prompts.length >= 1 && prompts[0].includes("The tide sets the timetable."),
  `the slide handoff asks the model for a deck built from the manuscript (${prompts.length} request(s))`);
test.assert(w.AISystem6ClioStageLoaded === true && !doc.querySelector('[data-window="clioStage"]').classList.contains("is-hidden"),
  "and ClioStage opens to receive it");
const statuses = JSON.parse(vm.run("JSON.stringify([statusEl.textContent, ...systemNotifications.map((entry) => entry.message)])"));
test.assert(statuses.some((line) => /Original document was not changed|原稿未被改动/.test(line)),
  `a deck the local checks refuse is reported without touching the source (${JSON.stringify(statuses.slice(0, 2))})`);
test.assert(vm.run("teachTextBodyInput.value") === manuscript, "the manuscript itself is unchanged");

test.finish();
