import vm from "node:vm";
import { webcrypto } from "node:crypto";
import { read } from "./feature-test-harness.mjs";
import { installDeskStateBridge } from "./desk-state-bridge.mjs";
import { installTrBridge } from "./i18n-bridge.mjs";
import { unwrapSeamModule } from "./seam-unwrap.mjs";
import { FakeElement, FakeText } from "./wensi-fake-dom.mjs";

const sourcePaths = [
  "app/data/draft-desk-presets.js",
  "app/core/adjustment-layers.js",
  "app/core/protected-ranges.js",
  "app/core/text-compose.js",
  "app/core/word-diff.js",
  "app/core/edit-history.js",
  "app/core/darkroom-record.js",
  "app/core/darkroom-develop.js",
  "app/core/darkroom-store.js",
  "app/core/grain-diff.js",
  "app/core/explanation-lens.js",
  "app/core/quick-draft-workspace.js",
  // Quick Draft shows imported pictures to the model through the shared image
  // module, so the runtime world has to carry it too.
  "app/core/image-attachments.js",
  "app/features/draft-desk.js",
  "app/features/quick-draft-intake.js",
  "app/features/quick-draft-editor.js",
  "app/features/quick-draft-composition.js",
  // strings.js ships first: the darkroom preview assembles its markup
  // through the html`` helper.
  "app/core/strings.js",
  "app/features/lightroom-develop.js",
  "app/features/quick-draft-ai.js",
  "app/features/quick-draft-handoff.js",
];

function classList(initial = []) {
  const values = new Set(initial);
  return {
    add: (...names) => names.forEach((name) => values.add(name)),
    remove: (...names) => names.forEach((name) => values.delete(name)),
    contains: (name) => values.has(name),
    toggle: (name, force) => {
      const next = force === undefined ? !values.has(name) : Boolean(force);
      if (next) values.add(name);
      else values.delete(name);
      return next;
    },
    values: () => [...values],
  };
}

function control(id = "") {
  return {
    id,
    value: "",
    textContent: "",
    innerHTML: "",
    hidden: false,
    disabled: false,
    open: false,
    checked: false,
    scrollTop: 0,
    selectionStart: 0,
    selectionEnd: 0,
    selectionDirection: "none",
    dataset: {},
    classList: classList(),
    style: { setProperty: () => {}, removeProperty: () => {} },
    isConnected: true,
    offsetParent: {},
    setAttribute(name, value) { this[name] = String(value); },
    getAttribute(name) { return this[name] ?? null; },
    removeAttribute(name) { delete this[name]; },
    addEventListener: () => {},
    removeEventListener: () => {},
    append: () => {},
    prepend: () => {},
    replaceChildren: () => {},
    remove: () => {},
    click: () => {},
    dispatchEvent: () => true,
    focus() { this.__focused = true; },
    closest: () => null,
    querySelector: () => null,
    querySelectorAll: () => [],
    setSelectionRange(start, end, direction = "none") {
      this.selectionStart = start;
      this.selectionEnd = end;
      this.selectionDirection = direction;
    },
  };
}

// The lightroom paper is drawn by the Quick Draft views (Preact since P4 pre
// ticket 8), so it is an element with a node tree a component can draw into
// and whose innerHTML serializes what was drawn.
function paperElement(id) {
  const element = new FakeElement("div", "http://www.w3.org/1999/xhtml");
  element.id = id;
  element.isConnected = true;
  element.scrollTop = 0;
  element.focus = () => {};
  return element;
}

export function createDraftDeskVm() {
  // The quick-draft-*.js paths are the shipped installers: they install the
  // TypeScript modules from the Quick Draft bundle (loaded below), exactly as the
  // page does, so a name an installer forgets is missing here too.
  // The Quick Draft modules keep their names private (P4 pre-B); this world
  // tests their private logic, so it evaluates each body at the top level.
  const sources = sourcePaths.map((path) => unwrapSeamModule(read(path)));
  const promptRecords = JSON.parse(read("app/generated/ai-prompt-files.json"));
  const coordinator = sources[sourcePaths.indexOf("app/features/draft-desk.js")];
  const ids = [...coordinator.matchAll(/refs\.\w+ = \$\("([^"]+)"\)/g)].map((match) => match[1]);
  const controls = new Map(ids.map((id) => [id, id === "quick-draft-preview" ? paperElement(id) : control(id)]));
  const form = controls.get("quick-draft-form");
  const draft = controls.get("quick-draft-draft");
  const editorContainer = control("quick-draft-editor-container");
  draft.closest = (selector) => selector === ".teachtext-editor-container" ? editorContainer : null;
  const intakeWell = control("quick-draft-intake-well");
  const bodySurface = control("quick-draft-body-surface");
  const quickDraftWindow = control("quick-draft-window");
  quickDraftWindow.classList.add("is-active");

  form.querySelector = (selector) => {
    if (selector === ".draft-desk-drawer-close") return control("drawer-close");
    return null;
  };
  form.querySelectorAll = () => [];

  const documentStub = {
    activeElement: null,
    body: { append: () => {}, dataset: {}, classList: classList() },
    getElementById: (id) => controls.get(id) || null,
    querySelector: (selector) => {
      if (selector === "[data-quick-draft-intake-well]") return intakeWell;
      if (selector === "[data-quick-draft-body-surface]") return bodySurface;
      return null;
    },
    querySelectorAll: () => [],
    addEventListener: () => {},
    createElement: (tag = "div") => control(tag),
    createElementNS: (namespace, tag) => new FakeElement(tag, namespace),
    createTextNode: (data) => new FakeText(data),
  };

  let context;
  context = vm.createContext({
    // The desk's "I changed this record" entry points. The modules under test
    // call them; the desk's own bookkeeping is not part of these contracts.
    markDeskDirty: () => {},
    markDeskDeleted: () => {},
    AbortController,
    Blob,
    Event,
    TextEncoder,
    Uint8Array,
    URL,
    console,
    crypto: webcrypto,
    document: documentStub,
    navigator: { userAgent: "node" },
    structuredClone,
    window: {},
    requestAnimationFrame: (callback) => { callback(); return 1; },
    cancelAnimationFrame: () => {},
    getComputedStyle: () => ({ display: "block" }),
    setTimeout,
    clearTimeout,
    currentLanguage: "zh",
    activeProjectId: "",
    activeProject: null,
    // markDeskDirty lives in app/core/persistence-status.js, which the boot
    // bundle loads eagerly, so every module may call it as a plain global. A
    // VM that loads one module on its own has to install the same global or
    // the call reads as a ReferenceError here and nowhere in the app.
    markDeskDirty: () => {},
    projects: [],
    chatFolders: [],
    chatFiles: [],
    selectedChatFileId: null,
    activeTextFileId: null,
    mountedTextDisk: null,
    cloudConfig: undefined,
    modelInput: { value: "local-model" },
    endpointInput: { value: "" },
    getActiveProject: () => context.activeProject,
    getProjectOutlineSections: (project) => Array.isArray(project?.outlineSections) ? project.outlineSections : [],
    getProjectScraps: () => [],
    getLocalModelRequestName: () => "local-model",
    cloudCredentialReady: () => false,
    cloudCredentialTransportFields: () => ({}),
    sendLocalModelTask: (...args) => context.modelResponder(...args),
    modelResponder: async () => ({ text: "{}" }),
    saveDeskState: async () => {
      context.persistedStatuses.push(context.projects.map((project) => project.quickDraft?.workspace?.savedStatus || ""));
      if (context.persistDeferred) return context.persistDeferred.promise;
      return context.persistSucceeds !== false;
    },
    persistSucceeds: true,
    persistDeferred: null,
    persistedStatuses: [],
    registerWorkingSessionAdapter: (adapter) => { context.workingSessionAdapter = adapter; },
    captureTextControlWorkingSession: (target) => ({
      selectionStart: target?.selectionStart || 0,
      selectionEnd: target?.selectionEnd || 0,
      selectionDirection: target?.selectionDirection || "none",
      scrollTop: target?.scrollTop || 0,
      focused: documentStub.activeElement === target,
    }),
    restoreTextControlWorkingSession: (target, state = {}) => {
      target.scrollTop = Number(state.scrollTop) || 0;
      target.setSelectionRange(Number(state.selectionStart) || 0, Number(state.selectionEnd) || 0, state.selectionDirection || "none");
      if (state.focused) {
        documentStub.activeElement = target;
        target.focus();
      }
    },
    t: (key, ...args) => args.length ? `${key}:${args.join(",")}` : key,
    AISystem6WindowManager: {
      getWindow: (name) => name === "quickDraft" ? quickDraftWindow : null,
      getWindowInstance: (name) => name === "quickDraft" ? quickDraftWindow : null,
      isOpen: (name) => name === "quickDraft" && Boolean(quickDraftWindow),
      list: () => (quickDraftWindow ? [quickDraftWindow] : []),
      openWindow: async () => true,
    },
    showSystemModal: async () => "yes",
    createDocumentRevision: async () => ({}),
    formatReviewVoiceStats: null,
    markdownToSystemHtml: (text) => String(text || ""),
    escapeHtml: (text) => String(text || ""),
    // Preview anchoring measures boxes, which this VM has none of. Stubbed
    // beside the other core-markdown helpers; the wiring is pinned by
    // tests/features/preview-anchor.test.mjs instead.
    enterPreviewAtCaret: () => false,
    leavePreviewToCaret: () => false,
    attachMarkdownEditor: () => {},
    attachMarkdownHighlight: () => {},
    initSystemSelectControls: () => {},
    refreshSystemSelectControls: () => {},
    syncRovingTabStops: () => {},
    updateMenuState: () => {},
    setControlLoading: () => {},
    serviceErrorDetail: (error) => error?.message || String(error || ""),
    writeClipboardText: async () => true,
    downloadTextFile: () => true,
    renderDocuments: () => {},
    renderProjectDisks: () => {},
    ensureFolder: (name) => {
      let folder = context.chatFolders.find((item) => item.projectId === context.activeProjectId && item.name === name);
      if (!folder) {
        folder = { id: `folder-${context.chatFolders.length + 1}`, projectId: context.activeProjectId, name, parentId: null };
        context.chatFolders.push(folder);
      }
      return folder;
    },
    nextAvailableProjectFileName: (title) => title,
    isInActiveProject: (item) => item?.projectId === context.activeProjectId,
    openTextFile: () => {},
    setReviewDeskMode: () => {},
    reviewDeskBodyInput: control("review-desk-body"),
    reviewDeskPreviewEl: control("review-desk-preview"),
    reviewDeskEmptyNoteEl: control("review-desk-empty"),
    reviewDeskDirty: false,
    syncReviewDeskPreview: () => {},
    updateReviewDeskStats: () => {},
    // The shared prompt resolver (question-sheet.js) reads the generated prompt
    // files; a layer's instructions are prompt files now, so the VM needs the
    // same lookup rather than a copy of their text.
    resolveWritingRoutePrompt: (id, language = "zh") => {
      const record = promptRecords.find((item) => item.id === id);
      const body = String(language).toLowerCase().startsWith("zh") ? record?.bodies?.zh : record?.bodies?.en;
      if (!body) throw new Error(`prompt unavailable in the test world: ${id}`);
      return body;
    },
    // The edit kernel's registration (window-manager.js): the darkroom hands its
    // history over by window name, and Edit > Undo asks for it by the same name.
    registerEditHistory: (name, history) => { context.editHistories[name] = history; },
    editHistories: {},
    pushSystemNotification: (message) => { context.notifications.push(message); return "notification-1"; },
    notifications: [],
  });
  context.window.AISystem6TeachText = {
    openDocument: (documentId) => { context.teachTextDocumentId = documentId; return true; },
  };
  context.window.AISystem6ReviewDesk = {
    openDocument: async (options) => { context.reviewDeskOpenOptions = structuredClone(options); return true; },
  };
  // The page's boot-time model task runtime (app/shared/model-task-runtime.js),
  // the two members Quick Draft reaches: message building and the JSON reader.
  context.window.AISystem6ModelTaskRuntime = {
    buildQuickDraftMessages: () => [],
    parseJsonText: (text) => { try { return JSON.parse(text); } catch { return {}; } },
  };

  const exports = `
    window.__draftDeskTest = {
      collectRefs,
      requestQuickDraft,
      captureWorkingSession,
      restoreWorkingSession,
      currentQuickDraftDisplayMode,
      setQuickDraftDisplayMode,
      updateAdjustmentLayer,
      moveAdjustmentLayer,
      protectSelectionFromTextarea,
      scopeSelectionToLayer,
      persistQuickDraftWorkspace,
      commitQuickDraft,
      commitQuickDraftForProject,
      activeProjectQuickDraft,
      projectQuickDraft,
      renderQuickDraft,
      commitQuickDraftProjectDocument,
      saveQuickDraftAsProjectDocument,
      transferQuickDraftToTeachText,
      sendQuickDraftToReviewDesk,
      requestQuickDraft,
      requestMingmingQuickDraft,
      applyAdjustmentLayers,
      developAdjustmentLayers,
      developDocument,
      lightroomWriteDecision,
      lightroomActionState,
      lightroomNegativeReport,
      lightroomReshoot,
      lightroomApplyPreset,
      lightroomCopySettingsTo,
      lightroomLeaveDocument,
      lightroomRunPlan,
      lightroomCurrentSteps,
      lightroomEditHistory,
      lightroomPresets,
      lightroomSavePreset,
      lightroomSetBypass,
      lightroomSetCompare,
      lightroomSetSolo,
      lightroomPreview,
      lightroomDevelop,
      restoreQuickDraftVersion,
      saveLightroomVersion,
      darkroomOf,
      clearLightroomSubject,
      createQuickDraftAsyncTask,
      quickDraftContextSnapshot,
      inferStrategySignals,
    };
  `;
  // On the page window is the global object; the Quick Draft bundle installs onto
  // window and the classic coordinator calls those names bare.
  Object.assign(vm.runInContext("globalThis", context), context.window);
  context.window = vm.runInContext("globalThis", context);
  // writing-flow is lazy (P4 pre-B): resolve its namespace to this world's own
  // stubs at call time, so a case that replaces manuscriptPhase is heard
  // (missing members stay undefined, never a no-op).
  installDeskStateBridge(context);
  installTrBridge(context);
  context.window.AISystem6WritingFlow = new Proxy({}, {
    get: (_, key) => (typeof context[key] === "function" ? (...args) => context[key](...args) : undefined),
  });
  // The lazy loaders moved to a namespace (P4 pre-B); resolve them to this
  // world's own stubs (or a no-op) so a darkroom path can still run.
  context.window.AISystem6LazyLoader = new Proxy({}, { get: (_, key) => (typeof context[key] === "function" ? context[key] : async () => undefined) });
  vm.runInContext(read("app/islands/desk-runtime.js"), context, { filename: "app/islands/desk-runtime.js" });
  vm.runInContext(read("app/islands/desk-quick-draft.js"), context, { filename: "app/islands/desk-quick-draft.js" });
  vm.runInContext(`${sources.join("\n")}\n${exports}`, context);
  context.window.__draftDeskTest.collectRefs();

  function setActiveProject(id) {
    context.activeProjectId = id;
    context.activeProject = context.projects.find((project) => project.id === id) || null;
    if (!context.activeProject) return;
    const record = context.normalizeQuickDraftRecord(context.activeProject.quickDraft);
    context.activeProject.quickDraft = record;
    controls.get("quick-draft-title-input").value = record.workspace.title;
    controls.get("quick-draft-format").value = record.targetFormat;
    controls.get("quick-draft-duration").value = record.targetDuration;
    controls.get("quick-draft-say").value = record.thesis || "";
    controls.get("quick-draft-sources").value = record.pastedSources;
    draft.value = record.workspace.body;
    draft.selectionStart = 0;
    draft.selectionEnd = 0;
    draft.selectionDirection = "none";
  }

  function addProject(id, body = "", workspacePatch = {}) {
    const project = {
      id,
      name: id,
      quickDraft: context.normalizeQuickDraftRecord({
        stage: body ? "draft" : "brief",
        workspace: {
          ...context.blankQuickDraftWorkspace(),
          title: body ? `${id} title` : "",
          body,
          ...workspacePatch,
        },
      }),
    };
    context.projects.push(project);
    if (!context.activeProject) setActiveProject(id);
    return project;
  }

  function deferred() {
    let resolve;
    let reject;
    const promise = new Promise((yes, no) => { resolve = yes; reject = no; });
    return { promise, resolve, reject };
  }

  return {
    addProject,
    context,
    controls,
    deferred,
    document: documentStub,
    editorContainer,
    form,
    setActiveProject,
    testApi: context.window.__draftDeskTest,
  };
}
