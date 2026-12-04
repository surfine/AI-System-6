// Working Session scope, commit boundaries, and the v1/v2 -> v3 migration.
//
// Every Project Hard Disk owns its own desktop scene under its own storage
// key. Switching disks flushes the old scene, mounts the new disk, and brings
// that disk's scene back; Startup Items open only when a disk has no scene.
// Legacy v1/v2 records must reach their v3 scope with nothing lost,
// idempotently, and without being deleted before the v3 record
// reads back intact.

import vm from "node:vm";
import { installTrBridge } from "../helpers/i18n-bridge.mjs";
import { createFeatureTest, read } from "../helpers/feature-test-harness.mjs";
import { compileDeskStubbedIife } from "../helpers/esm-desk-host.mjs";

const test = createFeatureTest("working-session");
const source = read("app/core/working-session.js");
const workingSessionRuntime = await compileDeskStubbedIife(["app/core/desk-globals.ts", "app/core/working-session.ts"]);
const switchProjectSource = read("app/core/desktop-runtime.js");
const exportImportSource = read("app/features/export-import.js") + "\n" + read("app/features/project-backup-export-data.js");
const bootSource = read("app/core/boot.js");

const desktopKey = "workingSession:v3:desktop";
const projectKey = (id) => `workingSession:v3:project:${id}`;
const legacyV2ProjectKey = (id) => `workingSession:v2:project:${id}`;

// `booted: false` keeps the module in the state it actually starts in: locked
// until boot has read the record on disk. Every other block wants a desk that
// is already past that point, which is what boot() does one line after
// restoreWorkingSession() returns.
function createWorkingSessionVm({ failWrites = false, booted = true } = {}) {
  const snapshots = new Map();
  const store = {
    get: async (key) => snapshots.get(key),
    put: async (value, key) => {
      if (failWrites && String(key).startsWith("workingSession:v3:")) throw new Error("forced write failure");
      snapshots.set(key, value);
      return key;
    },
    delete: async (key) => { snapshots.delete(key); return undefined; },
    getAllKeys: async () => [...snapshots.keys()],
  };
  const documentStub = {
    activeElement: null,
    addEventListener: () => {},
    querySelector: () => null,
    querySelectorAll: () => [],
    body: { dataset: {}, classList: { add() {}, remove() {}, contains: () => false } },
  };
  const context = vm.createContext({
    console: { warn: () => {}, error: () => {}, log: () => {} },
    document: documentStub,
    window: {
      innerWidth: 800,
      innerHeight: 600,
      addEventListener: () => {},
      AISystem6StoragePort: {
        get: async (storeName, key) => snapshots.get(key),
        putKeyed: async (storeName, value, key) => {
          if (failWrites && String(key).startsWith("workingSession:v3:")) throw new Error("forced write failure");
          snapshots.set(key, value);
        },
        delete: async (storeName, key) => { snapshots.delete(key); },
        keys: async () => [...snapshots.keys()],
        readBatch: async (ops) => ops.map((op) => ({ op, ok: true, value: snapshots.get(op.key) })),
        mutateBatch: async (ops) => {
          const decisions = ops.map((op) => (op.decide ? op.decide(snapshots.get(op.key)) : { put: op.value }));
          if (failWrites && decisions.some((decision) => decision && "put" in decision)) {
            throw new Error("forced write failure");
          }
          ops.forEach((op, index) => {
            const decision = decisions[index];
            if (decision && "put" in decision) snapshots.set(op.key, decision.put);
            else if (decision) snapshots.delete(op.key);
          });
          return decisions;
        },
      },
    },
    keyvalStoreName: "keyval",
    setTimeout,
    clearTimeout,
    structuredClone,
    JSON,
    Date,
    activeProjectId: "",
    isProjectMounted: false,
    selectedProjectId: "",
    projects: [],
    assignProjectScope: () => {},
    scheduleWorkspaceRender: () => {},
    scheduleStatusRender: () => {},
    renderMultiFinderMenu: () => {},
    updateMenuState: () => {},
    // The `windows` adapter is the scene itself: if it throws, the module now
    // refuses the whole snapshot so a transient frame cannot overwrite a
    // restorable desk. It reads these app-wide globals, so the stub must be
    // real enough for it to capture instead of throwing ReferenceError. The
    // other built-in adapters only warn-and-continue on a missing global.
    activeAppId: "finder",
    runtimeEnvironment: "finder",
    startupEnvironment: "finder",
    sideAskEnabled: false,
    topZ: 0,
    cascadeOffset: 0,
    windowLayerMaxZ: 100,
    writerMode: false,
    // Names the module reads through its imports. A name has to exist on the
    // world when the module loads (the import binds to it then); a block that
    // wants a different value assigns it later and the module sees that.
    conversation: [],
    activeChatFileId: "",
    promptInput: null,
    clioTalkTemporaryMode: false,
    sideAskClioTalkSession: null,
    isSideAskClioTalkActive: () => false,
    compressedConversationMemory: null,
    lastAssistantText: "",
    lastUserText: "",
    messagesEl: null,
  })
installTrBridge(context);;
  vm.runInContext(workingSessionRuntime, context);
  if (booted) context.settleWorkingSessionRestore();
  return {
    context,
    snapshots,
    mount(id) {
      context.activeProjectId = id;
      context.isProjectMounted = true;
      if (!context.projects.some((project) => project.id === id)) {
        context.projects.push({ id, name: id, archived: false });
      }
    },
    eject() {
      context.isProjectMounted = false;
    },
  };
}

// A scene adapter that records whatever the "disk" is showing right now.
function registerSceneAdapter(runtime) {
  runtime.context.registerWorkingSessionAdapter({
    id: "scene",
    capture: () => ({ projectId: runtime.context.activeProjectId, scene: runtime.context.__scene }),
    restore: (state) => { runtime.context.__restored = state; return true; },
    clear: (state, options) => (options.projectId && state.projectId === options.projectId ? undefined : state),
  });
}

// --- scope keys -------------------------------------------------------------
{
  const runtime = createWorkingSessionVm();
  registerSceneAdapter(runtime);

  runtime.context.__scene = "desktop-scene";
  await runtime.context.flushWorkingSessionCommit();
  test.assert(runtime.snapshots.has(desktopKey), "an unmounted desk saves under the desktop scope key");
  test.assert(!runtime.snapshots.has("workingSession:v1"), "the single v1 key is no longer written");

  runtime.mount("project-a");
  runtime.context.__scene = "a-scene";
  await runtime.context.flushWorkingSessionCommit();
  test.assert(runtime.snapshots.has(projectKey("project-a")), "a mounted disk saves under its own scope key");
  test.assert(
    runtime.snapshots.get(desktopKey).adapters.scene.scene === "desktop-scene",
    "the desktop scene is untouched by a project's scene"
  );
  test.assert(
    runtime.snapshots.get(projectKey("project-a")).version === 3,
    "scenes are written at Working Session version 3"
  );
}

// --- A -> B -> A: one disk's scene never overwrites another's ---------------
{
  const runtime = createWorkingSessionVm();
  registerSceneAdapter(runtime);

  runtime.mount("project-a");
  runtime.context.__scene = { windows: ["teachText", "reader"], caret: 1250 };
  await runtime.context.flushWorkingSessionCommit();

  runtime.mount("project-b");
  runtime.context.__scene = { windows: ["cmfStudio"], caret: 3 };
  await runtime.context.flushWorkingSessionCommit();

  const sceneA = runtime.snapshots.get(projectKey("project-a")).adapters.scene.scene;
  const sceneB = runtime.snapshots.get(projectKey("project-b")).adapters.scene.scene;
  test.assert(sceneA.caret === 1250 && sceneA.windows.length === 2, "Project A keeps its own scene after B is mounted");
  test.assert(sceneB.caret === 3 && sceneB.windows[0] === "cmfStudio", "Project B has a scene of its own");

  runtime.mount("project-a");
  const resumed = await runtime.context.restoreWorkingSession({ projectId: "project-a", mounted: true });
  test.assert(resumed === true, "switching back to A restores A's scene");
  test.assert(
    runtime.context.__restored.scene.caret === 1250
      && runtime.context.__restored.scene.windows.join() === "teachText,reader",
    "the scene that comes back is A's, not B's"
  );
}

// The scope key is bound when the scene is captured, so a disk switch that
// happens while the write is still queued cannot misfile the scene.
{
  const runtime = createWorkingSessionVm();
  registerSceneAdapter(runtime);
  runtime.mount("project-a");
  runtime.context.__scene = "a-scene";
  const pending = runtime.context.flushWorkingSessionCommit();
  runtime.mount("project-b");
  await pending;
  test.assert(
    runtime.snapshots.get(projectKey("project-a"))?.adapters.scene.scene === "a-scene"
      && !runtime.snapshots.has(projectKey("project-b")),
    "a queued write lands under the disk that owned the scene, not the one mounted since"
  );
}

// --- v1 migration: nothing is lost, it is idempotent, and it rolls back -----
const legacyV1 = {
  version: 1,
  savedAt: "2026-08-15T12:00:00.000Z",
  projectId: "project-a",
  viewport: { width: 1440, height: 900 },
  adapters: {
    windows: {
      activeAppId: "teachText",
      activeWindowName: "teachText",
      windows: [{ name: "teachText", visible: true, zIndex: 9, frame: { left: "24px", top: "48px" } }],
    },
    teachText: { projectId: "project-a", body: "Half a sentence I was in the middle", editor: { selectionStart: 17 } },
    reader: { projectId: "project-a", scrollTop: 640, currentReaderPage: { title: "Source" } },
  },
};

{
  const runtime = createWorkingSessionVm();
  runtime.mount("project-a");
  runtime.snapshots.set("workingSession:v1", structuredClone(legacyV1));

  const first = await runtime.context.migrateWorkingSessionStorage();
  test.assert(first.migrated === true && first.moved === 1 && runtime.snapshots.has(projectKey("project-a")), "the legacy scene moves to its project scope");
  const moved = runtime.snapshots.get(projectKey("project-a"));
  test.assert(
    JSON.stringify(moved.adapters) === JSON.stringify(legacyV1.adapters),
    "every adapter of the legacy scene survives the move byte for byte"
  );
  test.assert(
    moved.savedAt === legacyV1.savedAt
      && moved.projectId === legacyV1.projectId
      && JSON.stringify(moved.viewport) === JSON.stringify(legacyV1.viewport),
    "the legacy scene keeps its timestamp, owner, and viewport"
  );
  test.assert(moved.version === 3 && moved.migratedFrom === 1, "the moved scene is stamped v3 and records where it came from");
  test.assert(!runtime.snapshots.has("workingSession:v1"), "the legacy record is dropped only after the move is verified");
}

{
  // Idempotent: running the migration twice leaves exactly the same state.
  const runtime = createWorkingSessionVm();
  runtime.mount("project-a");
  runtime.snapshots.set("workingSession:v1", structuredClone(legacyV1));
  await runtime.context.migrateWorkingSessionStorage();
  const afterFirst = JSON.stringify([...runtime.snapshots.entries()].sort());

  const second = createWorkingSessionVm();
  second.mount("project-a");
  runtime.snapshots.forEach((value, key) => second.snapshots.set(key, structuredClone(value)));
  const result = await second.context.migrateWorkingSessionStorage();
  test.assert(result.migrated === false && result.reason === "absent", "a second run finds nothing left to move");
  test.assert(
    JSON.stringify([...second.snapshots.entries()].sort()) === afterFirst,
    "a second migration run leaves storage identical"
  );
}

{
  // A legacy record with no project belongs to the desktop.
  const runtime = createWorkingSessionVm();
  const orphan = { ...structuredClone(legacyV1), projectId: null };
  runtime.snapshots.set("workingSession:v1", orphan);
  const result = await runtime.context.migrateWorkingSessionStorage();
  test.assert(result.migrated === true && runtime.snapshots.has(desktopKey), "a legacy scene with no project id lands on the desktop scope");
  test.assert(
    JSON.stringify(runtime.snapshots.get(desktopKey).adapters) === JSON.stringify(orphan.adapters),
    "the desktop-scoped migration loses nothing either"
  );
}

{
  // Rollback: the v3 write fails, so v1 must still be there for the next boot.
  const runtime = createWorkingSessionVm({ failWrites: true });
  runtime.mount("project-a");
  runtime.snapshots.set("workingSession:v1", structuredClone(legacyV1));
  const result = await runtime.context.migrateWorkingSessionStorage();
  test.assert(result.migrated === false, "a failed write does not report a migration");
  test.assert(
    JSON.stringify(runtime.snapshots.get("workingSession:v1")) === JSON.stringify(legacyV1),
    "the legacy scene is still intact after a failed migration"
  );
}

{
  // A v3 scene already owns the scope: it wins, and the stale v1 record goes.
  const runtime = createWorkingSessionVm();
  runtime.mount("project-a");
  runtime.snapshots.set("workingSession:v1", structuredClone(legacyV1));
  runtime.snapshots.set(projectKey("project-a"), { version: 3, savedAt: "2026-08-16T00:00:00.000Z", projectId: "project-a", adapters: { windows: { windows: [] } } });
  const result = await runtime.context.migrateWorkingSessionStorage();
  test.assert(result.migrated === true, "an already-migrated scope completes the migration");
  test.assert(
    runtime.snapshots.get(projectKey("project-a")).savedAt === "2026-08-16T00:00:00.000Z",
    "the newer v3 scene is never overwritten by the legacy record"
  );
  test.assert(!runtime.snapshots.has("workingSession:v1"), "the superseded legacy record is cleaned up");
}

{
  // A scoped v2 scene migrates without needing the older global v1 key.
  const runtime = createWorkingSessionVm();
  runtime.mount("project-v2");
  runtime.snapshots.set(legacyV2ProjectKey("project-v2"), {
    version: 2,
    savedAt: "2026-08-16T00:00:00.000Z",
    projectId: "project-v2",
    adapters: {
      scene: { scene: "v2-scene" },
      assistant: {
        conversation: [{
          role: "user",
          content: "legacy",
          imageInputIds: ["unsupported-v2-image"],
          imageInputs: [{ clientId: "unsupported-v2-image", fileToken: "must-not-migrate" }],
        }],
      },
    },
  });
  const result = await runtime.context.migrateWorkingSessionStorage();
  const migrated = runtime.snapshots.get(projectKey("project-v2"));
  test.assert(result.migrated === true && migrated?.version === 3 && migrated?.migratedFrom === 2,
    "a scoped v2 scene migrates to v3 with provenance");
  test.assert(migrated?.adapters?.scene?.scene === "v2-scene", "v2 adapter payload survives the v3 migration");
  test.assert(
    !("imageInputIds" in migrated.adapters.assistant.conversation[0])
      && !("imageInputs" in migrated.adapters.assistant.conversation[0]),
    "v2 explicitly migrates with no inline Chat images"
  );
  test.assert(!runtime.snapshots.has(legacyV2ProjectKey("project-v2")), "the v2 key is deleted only after the v3 copy verifies");
}

// --- erasing a disk and capping growth -------------------------------------
{
  const runtime = createWorkingSessionVm();
  registerSceneAdapter(runtime);
  runtime.mount("project-a");
  runtime.context.__scene = "a";
  await runtime.context.flushWorkingSessionCommit();
  runtime.mount("project-b");
  runtime.context.__scene = "b";
  await runtime.context.flushWorkingSessionCommit();
  // The desktop scene still carries A's File Floppy from before the eject.
  runtime.snapshots.set(desktopKey, {
    version: 3, savedAt: "2026-08-16T00:00:00.000Z", projectId: null,
    adapters: { scene: { projectId: "project-a", scene: "left over" } },
  });

  await runtime.context.clearWorkingSession({ projectId: "project-a" });
  test.assert(!runtime.snapshots.has(projectKey("project-a")), "erasing a disk drops that disk's scene");
  test.assert(runtime.snapshots.has(projectKey("project-b")), "another disk's scene is untouched");
  test.assert(
    runtime.snapshots.get(desktopKey).adapters.scene === undefined,
    "the erased disk is scrubbed out of scenes it does not own"
  );

  await runtime.context.clearWorkingSession();
  test.assert(runtime.snapshots.size === 0, "clearing with no project puts the whole desk away");
}

{
  const runtime = createWorkingSessionVm();
  // 30 scenes, one of them for a disk that no longer exists.
  for (let index = 0; index < 30; index += 1) {
    const id = `project-${String(index).padStart(2, "0")}`;
    if (index > 0) runtime.context.projects.push({ id, name: id, archived: false });
    runtime.snapshots.set(projectKey(id), {
      version: 3,
      savedAt: `2026-08-${String(index + 1).padStart(2, "0")}T00:00:00.000Z`,
      projectId: id,
      adapters: {},
    });
  }
  runtime.mount("project-29");
  runtime.snapshots.set(desktopKey, { version: 3, savedAt: "2026-08-01T00:00:00.000Z", projectId: null, adapters: {} });

  await runtime.context.pruneWorkingSessionScopes();
  test.assert(!runtime.snapshots.has(projectKey("project-00")), "an orphan scene of an erased disk is dropped");
  test.assert(runtime.snapshots.has(desktopKey), "the desktop scene is never evicted");
  test.assert(runtime.snapshots.has(projectKey("project-29")), "the mounted disk's scene is never evicted");
  const remaining = [...runtime.snapshots.keys()].filter((key) => key.startsWith("workingSession:v3:project:"));
  test.assert(remaining.length === 24, "project scenes are capped, oldest evicted first");
  test.assert(
    !remaining.includes(projectKey("project-01")) && remaining.includes(projectKey("project-28")),
    "eviction takes the least recently saved scene, not an arbitrary one"
  );
}

// --- an erased or archived disk cannot resume ------------------------------
{
  const runtime = createWorkingSessionVm();
  registerSceneAdapter(runtime);
  runtime.snapshots.set(projectKey("project-gone"), {
    version: 3, savedAt: "2026-08-16T00:00:00.000Z", projectId: "project-gone", adapters: { scene: { scene: "x" } },
  });
  const resumed = await runtime.context.restoreWorkingSession({ projectId: "project-gone" });
  test.assert(resumed === false, "a scene whose disk was erased does not resume");
  test.assert(!runtime.snapshots.has(projectKey("project-gone")), "and its scene is cleaned up on the way out");

  runtime.context.projects.push({ id: "project-away", name: "Away", archived: true });
  runtime.snapshots.set(projectKey("project-away"), {
    version: 3, savedAt: "2026-08-16T00:00:00.000Z", projectId: "project-away", adapters: { scene: { scene: "y" } },
  });
  test.assert(
    await runtime.context.restoreWorkingSession({ projectId: "project-away" }) === false,
    "an archived disk is remounted before its scene returns"
  );
  test.assert(
    runtime.snapshots.has(projectKey("project-away")),
    "an archived disk keeps its scene for the next time it is mounted"
  );
}

// --- what a backup may carry ------------------------------------------------
{
  const runtime = createWorkingSessionVm();
  runtime.mount("project-a");
  runtime.snapshots.set(projectKey("project-a"), {
    version: 3,
    savedAt: "2026-08-16T00:00:00.000Z",
    projectId: "project-a",
    adapters: {
      windows: { windows: [{ name: "teachText" }] },
      teachText: { body: "kept" },
      fileFloppy: { projectId: "project-a", mountedTextDisk: { files: ["big.pdf"], fileBodies: { "big.pdf": "..." } } },
    },
  });
  const exported = await runtime.context.readWorkingSessionForBackup("project-a");
  test.assert(exported.adapters.windows && exported.adapters.teachText, "a backup carries the disk's windows and writing surfaces");
  test.assert(
    exported.adapters.fileFloppy === undefined,
    "File Floppy stays out of a backup: it is temporary context, not durable disk state"
  );
  test.assert(
    JSON.stringify(exported).search(/apiKey|token|password|secret/i) === -1,
    "an exported scene carries no credential-shaped field"
  );
  test.assert(
    await runtime.context.readWorkingSessionForBackup("project-with-no-scene") === null,
    "a disk with no scene contributes nothing to its backup"
  );
}

// --- v3 assistant image context --------------------------------------------
{
  const runtime = createWorkingSessionVm();
  runtime.mount("project-a");
  Object.assign(runtime.context, {
    clioTalkTemporaryMode: false,
    sideAskClioTalkSession: null,
    isSideAskClioTalkActive: () => false,
    activeChatFileId: "chat-a",
    promptInput: { value: "follow up" },
    conversation: [{
      id: "message-image",
      role: "user",
      content: "Read this",
      imageInputIds: ["image-a"],
      imageInputs: [{
        clientId: "image-a",
        kind: "image",
        name: "saved.jpg",
        type: "image/jpeg",
        size: 4,
        width: 1,
        height: 1,
        inlineDataUrl: "data:image/jpeg;base64,/9j/2Q==",
        transport: "inline",
        attachedAt: "2026-08-27T00:00:00.000Z",
      }],
    }],
    compressedConversationMemory: { text: "", sourceMessages: 0, updatedAt: "" },
    lastAssistantText: "",
    lastUserText: "Read this",
    messagesEl: { scrollTop: 0, replaceChildren() {} },
  });
  runtime.context.window.nextTaskInputFileIds = new Set();
  const captured = runtime.context.captureAssistantWorkingSession();
  test.assert(
    captured.conversation[0].imageInputs[0].inlineDataUrl === "data:image/jpeg;base64,/9j/2Q==",
    "Working Session v3 carries the bounded inline image fallback"
  );
  test.assert(
    !JSON.stringify(captured).includes("fileToken") && !JSON.stringify(captured).includes("provider_file_id"),
    "Working Session v3 carries no transient provider handle"
  );
}

// --- static contracts -------------------------------------------------------
test.assertIncludes(source, 'const workingSessionDesktopKey = "workingSession:v3:desktop"', "the desktop scope key is explicit");
test.assertIncludes(source, 'const workingSessionProjectKeyPrefix = "workingSession:v3:project:"', "project scope keys are namespaced per disk");
test.assertIncludes(source, 'const workingSessionV2KeyPrefix = "workingSession:v2:"', "the v2 scope prefix remains known for migration");
test.assertIncludes(source, 'const workingSessionLegacyStorageKey = "workingSession:v1"', "the legacy key is still known, so it can be migrated");
test.assertNotIncludes(
  source,
  "const workingSessionStorageKey =",
  "no single global scene key survives the migration"
);

const migrationBlock = source.match(/async function migrateWorkingSessionStorage\(\)[^{]*\{[\s\S]*?\n\}\n/)?.[0] || "";
test.assert(
  migrationBlock.indexOf("isValidWorkingSessionSnapshot(value)") < migrationBlock.indexOf("mutateBatch"),
  "every migrated scene is validated before the write"
);
test.assertIncludes(
  migrationBlock,
  "AISystem6StoragePort.mutateBatch",
  "the whole migration is one transaction, so a failure cannot leave it half done"
);
test.assertIncludes(
  migrationBlock,
  "decide: (existing) => (existing ? { delete: true } : null)",
  "the legacy record is deleted in the same transaction that writes the v3 record"
);

test.assertIncludes(
  switchProjectSource,
  "flushWorkingSessionCommit()",
  "switchProject flushes the Working Session"
);
test.assertIncludes(
  switchProjectSource,
  "flushPendingQuickDraftCommit",
  "switchProject still flushes the Draft Desk document first"
);
const switchBlock = switchProjectSource.match(/async function switchProject\([^)]*\)[^{]*\{[\s\S]*?\n\}\n/)?.[0] || "";
test.assert(
  switchBlock.indexOf("flushWorkingSessionCommit") < switchBlock.indexOf("parkConversationInProject"),
  "the Working Session flush precedes the conversation park and ownership switch"
);
test.assertIncludes(
  switchBlock,
  "restoreWorkingSession({ projectId: project.id, mounted: true })",
  "mounting a disk restores that disk's own scene"
);
test.assert(
  switchBlock.indexOf("restoreWorkingSession") < switchBlock.indexOf("openStartupItems()"),
  "Startup Items open only when the disk has no scene to resume"
);
test.assertIncludes(
  switchBlock,
  "if (!resumed) openStartupItems()",
  "the Startup Items fallback is conditional on the resume failing"
);
test.assertIncludes(
  switchProjectSource,
  "if (typeof flushWorkingSessionCommit === \"function\") flushWorkingSessionCommit();",
  "ejecting a disk captures its scene while it still owns it"
);

test.assertIncludes(
  source,
  "flushWorkingSessionCommit",
  "the unload/best-effort paths use the shared flush boundary"
);
test.assertIncludes(
  source,
  'new Set(["about", "saveChat"])',
  "only transient system sheets are excluded from the recoverable Working Session"
);
test.assertIncludes(
  source,
  "pinned: typeof isWindowPinned === \"function\"",
  "Working Session captures WindowShade pin ownership with the window layout adapter"
);
test.assertIncludes(
  source,
  "setWindowPinned(win, !!entry.pinned)",
  "Working Session restore reapplies pin through the shared window-core entry"
);
test.assertIncludes(
  bootSource,
  "migrateWorkingSessionStorage()",
  "Boot Recovery reports on scenes only after the legacy record has moved"
);
test.assertIncludes(
  exportImportSource,
  "readWorkingSessionForBackup(projectId)",
  "a Project Hard Disk backup can carry that disk's scene"
);

// A writer typed one sentence, was interrupted, and came back to an empty
// desk: the resume was gated on `guideSeen`, which only flips when the Welcome
// Floppy is closed. Anyone who wrote before closing it lost the work, and
// autosave then wrote the empty desk over their only copy. Nothing about
// keeping someone's words may depend on whether they finished onboarding.
const resumedWorkingSessionBlock =
  bootSource.match(/const resumedWorkingSession =[\s\S]{0,240}?startupTaskWithTimeout\(restoreWorkingSession\(\)[^;]*;/)?.[0] || "";
test.assert(
  resumedWorkingSessionBlock.length > 0,
  "the desk resume still goes through restoreWorkingSession()"
);
test.assertNotIncludes(
  resumedWorkingSessionBlock,
  "guideSeen",
  "resuming the desk never depends on the Welcome Floppy being closed"
);
test.assertNotIncludes(
  resumedWorkingSessionBlock,
  "clioOnboardingCompleted",
  "resuming the desk never depends on onboarding being finished"
);
test.assertMatches(
  bootSource,
  /if \(!clioOnboardingCompleted && !resumedWorkingSession\) \{\s*await runBootStep\("Startup items", \(\) => openStartupItems\(\)\);/,
  "the Clio introduction still owns a true first launch, and only a true first launch"
);

test.finish();


// --- the scene is not written before the saved one has been read ------------
//
// Boot moves windows long before restoreWorkingSession() runs: applySettings()
// reflows them around the writing spine, and every move asks for a save. When
// boot ran slower than the 350 ms autosave debounce, that save landed first —
// capturing the un-booted markup as a scene, overwriting the real record, and
// leaving restore to read back the markup it had just written. The desk came
// up with three collapsed Desk Accessories in front of an inactive ClioTalk
// whose close box a person could not click, and no saved scene ever survived a
// reload. Timing must not decide this, so the module writes nothing at all
// until boot says the restore attempt is over.
{
  const runtime = createWorkingSessionVm({ booted: false });
  registerSceneAdapter(runtime);

  runtime.context.__scene = "pre-restore-markup";
  await runtime.context.flushWorkingSessionCommit();
  test.assert(
    !runtime.snapshots.has(desktopKey),
    "a scene captured before the restore attempt is never written"
  );

  runtime.context.window.AISystem6WorkingSession.scheduleWorkingSessionSave(0);
  await new Promise((resolve) => setTimeout(resolve, 20));
  test.assert(
    !runtime.snapshots.has(desktopKey),
    "a save queued before the restore attempt never lands, debounce or not"
  );

  runtime.context.settleWorkingSessionRestore();
  runtime.context.__scene = "real-work";
  await runtime.context.flushWorkingSessionCommit();
  test.assert(
    runtime.snapshots.get(desktopKey)?.adapters.scene.scene === "real-work",
    "once boot settles the restore attempt, the desk saves normally again"
  );
}

// boot() must actually open that gate, and only after it has read the record.
test.assert(
  /restoreWorkingSession\(\), "restoreWorkingSession"[\s\S]{0,600}?settleWorkingSessionRestore\(\)/.test(bootSource),
  "boot() settles the restore attempt after restoreWorkingSession(), not before"
);
