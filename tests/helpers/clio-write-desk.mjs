// The real desk, booted, with the ClioWrite window mounted on a document: the shipped boot bundle, lazy
// loader, ClioWrite bundle and installer, and the real index.html. The editing layer and the document
// adapter are the stand-ins clioworks-s11-m3-write-desk uses (the real contentEditable layer needs a
// layout engine and is held by the editor-VM contracts); everything the writer reads (the window, the
// menu bar, the language) is the page's own.
import { createAppBootVm } from "./app-boot-vm.mjs";

export async function bootClioWriteDesk() {
  const isShimNode = (value) => !!value && typeof value === "object" && (typeof value.tagName === "string" || typeof value.nodeType === "number");
  const vm = createAppBootVm({ location: { href: "http://localhost/", reload: () => {}, search: "" } });
  Object.defineProperty(vm.window.Node, Symbol.hasInstance, { value: isShimNode });
  const createElement = vm.document.createElement;
  vm.document.createElement = (tag) => {
    const el = createElement(tag);
    if (typeof el.getClientRects !== "function") el.getClientRects = () => [];
    return el;
  };
  await vm.settleBoot();
  const w = vm.window;
  const doc = vm.document;
  const model = { main: { blocks: [] }, sect: { pgW: 612, ml: 72, mr: 72 } };
  const adapter = {
    document: () => model,
    paragraphs: () => [{ id: "1", text: "旧书店搬家记", headingLevel: 0, list: null, runs: [] }],
    blocks: () => [{ kind: "paragraph", id: "1", text: "旧书店搬家记" }],
    isDirty: () => false, getEditRevision: () => 0, markSaved() {}, syncExternal: () => false, edit() {},
    canUndo: () => false, canRedo: () => false, undoLabel: () => "", redoLabel: () => "", undo: () => ({ changed: [] }), redo: () => ({ changed: [] }),
    setHeading: () => ({}), toggleRunStyle: () => ({}), setList: () => ({}), comments: () => [], addComment: () => ({ id: "0" }),
    replyComment: () => ({}), setCommentDone: () => ({}), exportReport: async () => ({ converted: [], lost: [] }),
  };
  const editorLayer = () => {
    const layout = { root: null, view: "print", mount(scroller) { this.root = doc.createElement("div"); scroller.append(this.root); }, render() {} };
    const caret = { p: { id: "1", runs: [] }, o: 0 };
    return {
      bus: { on() {}, emit() {} }, layout,
      ed: { sel: null, objSel: null, composing: false, init() {}, syncSel() {}, readDom: () => null, range() { return [caret, caret]; }, setSel(a) { this.sel = { a, f: a }; }, restoreDom() {} },
      D: { doc: null, firstPara: () => null, pos: (p, o) => ({ p, o }) },
    };
  };
  await vm.run("AISystem6LazyLoader.ensureClioWriteModule()");
  w.ClioWorksQuireAdapter = { loadEditor: async () => editorLayer() };
  vm.run('window.AISystem6WindowManager.openWindow("clioWrite")');
  const win = doc.querySelector('[data-window="clioWrite"]');
  await vm.waitFor(() => !win.classList.contains("is-hidden"));
  const record = { liveAdapter: adapter, mountedName: "旧书店搬家记.docx", fileName: "旧书店搬家记.docx" };
  await w.AISystem6ClioWrite.open(record, {});
  vm.run('window.AISystem6WindowManager.focusWindow(window.AISystem6WindowManager.getWindow("clioWrite"))');
  const redrawMenus = () => { vm.run('AISystem6MenuInternals.renderAppMenuBar("clioWrite", { force: true })'); vm.run("updateMenuState()"); };
  redrawMenus();
  /** Switch the interface language the way the page does, and redraw what is on screen. */
  const setLanguage = async (language) => {
    await vm.run(`ensureLanguageFor(${JSON.stringify(language)})`);
    vm.run(`currentLanguage = ${JSON.stringify(language)}; applyLanguage()`);
    await vm.settleBoot();
    redrawMenus();
  };
  const textOf = (node) => String(node?.textContent || "");
  return {
    vm, w, doc, win, redrawMenus, setLanguage,
    menuText: () => [...doc.querySelectorAll("[data-app-menu]")].map(textOf).join("\n"),
    menuLabels: () => [...doc.querySelectorAll(".menu-bar > [data-app-menu]")].map((el) => ({ id: el.dataset.menuId, text: textOf(el.querySelector?.("button, .menu-title") || el).trim() })),
    row: (action) => doc.querySelector(`[data-app-menu] [data-action="${action}"]`),
    windowText: () => textOf(win),
  };
}
