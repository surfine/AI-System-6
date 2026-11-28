// The real desk, booted, with ClioStage open: the shipped boot bundle, the
// shipped lazy loader, the shipped ClioStage bundle and installer, the real
// index.html. Contracts drive it through the window's own API and read what the
// writer would see (the DOM), not the source text.
//
// Browser APIs missing from the boot page world stand in here, as in
// application-lifecycle.test.mjs: Element.attachShadow (below) and btoa/atob.
// attachShadow: The page host mounts the
// printed page into a shadow root; the stand-in returns a detached element and
// records it as `host.shadowRoot`, which is the part of the API the window reads.
import { createAppBootVm } from "./app-boot-vm.mjs";

export const DESK_DECK = [
  "---",
  "marp: true",
  "theme: default",
  "size: 16:9",
  "---",
  "",
  "<!-- _class: lead -->",
  "<!-- header: HDR-TEXT -->",
  "<!-- footer: FTR-TEXT -->",
  "<!-- notes: say **this** slowly -->",
  "",
  "# One",
  "",
  "---",
  "",
  "## Two",
  "",
  "- a",
  "",
].join("\n");

export async function bootClioStageDesk({ open = true } = {}) {
  const vm = createAppBootVm({ location: { href: "http://localhost/", reload: () => {}, search: "" } });
  const isShimNode = (value) => !!value && typeof value === "object" && (typeof value.tagName === "string" || typeof value.nodeType === "number");
  Object.defineProperty(vm.window.Node, Symbol.hasInstance, { value: isShimNode });
  const createElement = vm.document.createElement;
  vm.document.createElement = (tag) => {
    const el = createElement(tag);
    if (typeof el.getClientRects !== "function") el.getClientRects = () => [];
    return el;
  };
  await vm.settleBoot();
  const w = vm.window;
  // btoa/atob are browser globals the Node-hosted page world lacks; the edit-embed envelope writes
  // pictures through them. Node's own are the same functions.
  if (typeof w.btoa !== "function") w.btoa = globalThis.btoa;
  if (typeof w.atob !== "function") w.atob = globalThis.atob;
  const doc = vm.document;
  const proto = Object.getPrototypeOf(doc.createElement("div"));
  if (!proto.attachShadow) {
    proto.attachShadow = function attachShadow() {
      const root = doc.createElement("div");
      this.shadowRoot = root;
      return root;
    };
  }
  if (open) {
    vm.run('window.AISystem6WindowManager.openWindow("clioStage")');
    await vm.waitFor(() => w.AISystem6ClioStageLoaded);
  }
  const stage = () => w.AISystem6ClioStage;
  const viewport = () => doc.querySelector("#clio-stage-viewport");
  const state = () => stage().auditContext().state;
  return {
    vm,
    w,
    doc,
    stage,
    viewport,
    state,
    /** The desk recomputes every window's availability (and the ask bars) on its menu pass. */
    refreshMenus: () => vm.run("updateMenuState()"),
    openDeck: (markdown = DESK_DECK, options = {}) => stage().open({ markdown, title: "deck.md", temporary: true, ...options }),
  };
}
