// The real desk, booted, with ClioProject's lazy module loaded and a mounted project: the shipped
// boot bundle, the shipped lazy loader, the shipped islands bundle and the model file, the real
// index.html. Contracts drive the plan through the window's own commands, buttons and events and
// read what the writer would see (the DOM) and what the project record holds.
import { createAppBootVm } from "./app-boot-vm.mjs";

export const OUTLINE = "# Title\n\n## One\n\nBody one.\n\n## Two {#b2e9d4}\n\nBody two.";

export async function bootClioProjectDesk({ outline = OUTLINE, open = true } = {}) {
  const vm = createAppBootVm();
  await vm.settleBoot();
  const page = (code) => vm.run(code);
  page(`
    projects.length = 0;
    projects.push({ id: "cp-1", name: "Column", outline: ${JSON.stringify(outline)}, documentTabs: [], activeDocumentTabIds: {} });
    activeProjectId = "cp-1";
    isProjectMounted = true;
    window.__saves = 0;
    var __realSave = AISystem6DeskState.saveDeskState;
    AISystem6DeskState = { ...AISystem6DeskState, saveDeskState: (...a) => { window.__saves += 1; return __realSave(...a); } };
    window.__opened = [];
  `);
  await vm.run("windowRegistry.clioProject.lazy.ensure()");
  await vm.settleBoot();
  const project = () => page("projects[0]");
  const win = () => vm.document.querySelector('[data-window="clioProject"]');
  const q = (selector) => win()?.querySelector(selector) ?? null;
  const qa = (selector) => [...(win()?.querySelectorAll(selector) || [])];
  const card = (id) => qa(".clio-project-node").find((node) => node.dataset.nodeId === id) || null;
  const event = (type, extra = {}) => ({ type, bubbles: true, defaultPrevented: false, preventDefault() { this.defaultPrevented = true; }, stopPropagation() {}, ...extra });
  const desk = {
    vm,
    page,
    project,
    win,
    q,
    qa,
    card,
    event,
    tr: (key, ...args) => String(page(`tr(${JSON.stringify(key)}${args.map((a) => "," + JSON.stringify(a)).join("")})`)),
    settle: () => vm.settleBoot(),
    openPlan: async () => {
      await page("openClioProject()");
      await vm.settleBoot();
    },
    /** What the window handed to the window manager (openWindow is recorded, then runs). */
    recordOpens: () => page(`
      if (!window.__recordingOpens) {
      window.__recordingOpens = true;
      var __realOpen = AISystem6WindowManager.openWindow;
      AISystem6WindowManager = { ...AISystem6WindowManager, openWindow: (...a) => { window.__opened.push(a[0]); return __realOpen(...a); } };
      }
      window.__opened.length = 0;
    `),
    opened: () => page("window.__opened.splice(0)"),
    // The window listens on its root (click, change, keydown) and its canvas (dblclick, pointer*);
    // the shim does not bubble, so each event goes to the element that owns the listener.
    click: async (element) => {
      win().dispatchEvent(event("click", { target: element }));
      await vm.settleBoot();
    },
    change: async (element) => {
      win().dispatchEvent(event("change", { target: element }));
      await vm.settleBoot();
    },
    key: async (element, key) => {
      const e = event("keydown", { target: element, key });
      win().dispatchEvent(e);
      await vm.settleBoot();
      return e;
    },
    dblclick: async (element) => {
      q("#clio-project-canvas").dispatchEvent(event("dblclick", { target: element }));
      await vm.settleBoot();
    },
    pointer: (type, target, clientX, clientY) => q("#clio-project-canvas").dispatchEvent(event(type, { target, button: 0, clientX, clientY, pointerId: 1 })),
    dispatch: async (commandId) => {
      page(`AISystem6Runtime.dispatchCommand(${JSON.stringify(commandId)})`);
      await vm.settleBoot();
    },
  };
  if (open) await desk.openPlan();
  return desk;
}
