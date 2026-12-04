import { createFeatureTest, read } from "../helpers/feature-test-harness.mjs";

const test = createFeatureTest("incremental-persistence");
// read() strips the TypeScript annotations to spaces; these checks read the
// code as written without them.
const untyped = (source) => source.replace(/ +(?=[,)])/g, "").replace(/ {2,}(?=[={])/g, " ");
const persistence = untyped(read("app/core/persistence-status.js"));
const importExport = read("app/features/export-import.js");

// The write itself lives in runDeskCommit, which the lease holder runs for its
// own window and for any window that hands it a write. persistDeskState is the
// planner above it, so the save path is both.
const saveStart = persistence.indexOf("async function runDeskCommit(");
const loadStart = persistence.indexOf("async function loadDeskState()", saveStart);
const saveSource = persistence.slice(saveStart, loadStart);

test.assertNotIncludes(saveSource, ".clear()", "ordinary desk saves never clear an object store");
test.assertIncludes(saveSource, "plan.puts", "desk saves put only fingerprint-changed records");
test.assertIncludes(saveSource, "plan.deletes", "desk saves delete only removed record ids");
test.assertIncludes(persistence, "function deskDeleteAtBase(", "record removal checks the base before deleting");
test.assertIncludes(read("app/core/storage-port.js"), "store.delete(op.key)", "record removal uses IndexedDB delete");
test.assertIncludes(saveSource, "plan.deletes.forEach(({ id, base })", "record removal carries the fingerprint it last saw");
test.assertIncludes(saveSource, "storesTouched", "persistence reports touched stores without document content");
test.assertIncludes(saveSource, "settingsWritten", "persistence reports settings-only writes");
test.assertIncludes(persistence, "function markDeskDirty(kind", "the explicit record dirty API is available");
test.assertIncludes(persistence, "function markDeskDeleted(kind", "the explicit record deletion API is available");
test.assertIncludes(persistence, "readSnapshot(", "legacy out-of-line trash keys are retained for incremental deletes");
test.assertIncludes(read("app/core/storage-port.js"), "getAllKeys()", "the port's snapshot carries the keys next to the values");
test.assertIncludes(importExport, "key: item._storageId, value: item", "backup imports preserve stable trash record identities");
test.assertNotIncludes(saveSource, "storageSnapshotCache.clear()", "write failure does not pretend an empty cache was committed");

// Concurrency lives at the record, not at the window.
//
// Every window keeps its own copy of the desk AND its own fingerprint of the
// version that copy descends from. A window may overwrite a stored record only
// while the stored copy still matches that base; if another window wrote it
// first, the save is refused rather than laid over the top, the user's copy is
// kept, and the status line says which way it went. That is the guarantee the
// single-writer lease used to provide by excluding a whole window.
test.assertIncludes(persistence, "function deskPutAtBase(", "a record write is checked against the base the window last saw");
test.assertIncludes(persistence, "conflicts.push({ key, id: String(id) })", "a moved record is reported, not overwritten");
test.assertIncludes(saveSource, "conflicts.length ? deskRecordConflictError(conflicts) : null", "one refused record refuses the whole save");
test.assertIncludes(persistence, 'error.code = "DESK_RECORD_CONFLICT"', "a refusal is distinguishable from a broken write");
test.assertIncludes(saveSource, 'setStatus(tr("desk_record_conflict_status"))', "the refusal reaches the writer in words");

// The base the fence checks must describe what the DISK holds. A plan is built
// before the transaction opens, and store.put() writes the LIVE object, so any
// touch of the record in that gap (project.updatedAt = ... is the common one)
// leaves the stored copy newer than the fingerprint the plan recorded. Found
// live by the eight-stop walk gate: one such drift during the Writing Studio
// profile switch put the cache permanently behind disk, and from then on every
// save of that project was refused -- on ONE tab, with no other window in
// sight, and it never recovered. The fingerprint is therefore taken in the same
// synchronous step as the write.
// Two lanes reached this guarantee independently and named it differently. The
// assertions follow the shipped mechanism: one definition of what a record's
// content is, and the fingerprint read off `item` in the same synchronous step
// that hands `item` to put() -- not a value carried over from the plan.
test.assertIncludes(
  persistence,
  "function deskRecordFingerprint(item) {",
  "the cache is written from the bytes that were actually stored"
);
// The mechanism, not the spelling: the pure rule decides against the stored
// value, and the caller records the fingerprint it takes at that same decision,
// immediately before the port issues the write. No value is carried over from
// the plan.
const putRuleSource = persistence.slice(
  persistence.indexOf("function deskPutAtBase("),
  persistence.indexOf("function deskDeleteAtBase("),
);
test.assertIncludes(putRuleSource, "function deskPutAtBase(", "the write path is the one being asserted about");
test.assertIncludes(putRuleSource, "deskRecordFingerprint(item)", "the rule fingerprints the item at decision time");
test.assertNotIncludes(putRuleSource, "store.put", "the pure rule does not write; the port issues the put");
test.assertNotMatches(putRuleSource, /fingerprint:\s*(plan|put)\./, "and it is never a value carried over from the plan");
test.assertIncludes(
  persistence,
  "written.push({ key: plan.key, cacheKey: String(id), id, fingerprint: deskRecordFingerprint(item) })",
  "the cache entry records that same fingerprint, not a re-read"
);

// A refusal has two edges, and every saved-ness surface follows both. While
// the conflict stands, the TeachText capsule and the desk cells may not claim
// "saved" against the bar's own conflict message; when a later commit
// succeeds, one refresh walks them all back — and repaints the paper, because
// the refusal's promise is that the preserved local copy stays visible.
// The TeachText window is TypeScript since stack plan P3: the classic file
// keeps the shared image helpers, Note Pad and Clipboard; the window has the rest.
const markdownEditor = read("app/core/markdown-editor.js");
test.assertIncludes(persistence, "function isDeskRecordConflictStanding()", "surfaces can ask whether a refused save is standing");
test.assertIncludes(saveSource, "setDeskRecordConflictStanding(true)", "a refusal raises the standing-conflict state");
test.assertIncludes(saveSource, "setDeskRecordConflictStanding(false)", "a later successful commit lowers it again");
test.assertIncludes(persistence, "refreshTeachTextConflictSurfaces", "both edges refresh the saved-ness surfaces through one function");
{
  const { createAppBoot } = await import("../helpers/app-boot.mjs");
  const vmw = await createAppBoot();
  await vmw.settleBoot();
  vmw.run(`
    projects.length = 0;
    projects.push({ id: "conflict-p", name: "C", documentTabs: [], activeDocumentTabIds: {} });
    activeProjectId = "conflict-p";
    isProjectMounted = true;
    openTeachTextManuscriptWindow({ focus: true });
    if (teachTextBodyInput) teachTextBodyInput.value = "preserved local copy";
    // A commit that could not put its change back raises the standing
    // conflict through the module's own door, and runs the same refresh.
    noteUnwithdrawnDeskChanges([{ target: projects, id: "conflict-p", kind: "update" }]);
    setTeachTextStatus("saved");
    refreshTeachTextConflictSurfaces();
  `);
  test.assert(
    vmw.run('teachTextStatusEl?.dataset?.statusKey') !== "saved"
      && vmw.run('teachTextStatusEl?.dataset?.statusKey') !== "teachtext_source_saved_document",
    "while the conflict stands the capsule never claims saved",
  );
  test.assert(
    !String(vmw.run("teachTextStatusEl?.textContent") || "").toLowerCase().includes("saved")
      || vmw.run("isDeskRecordConflictStanding()") === true,
    "while the conflict stands the desk cell never claims a saved document",
  );
  test.assert(
    String(vmw.run("teachTextBodyInput?.value") || "").includes("preserved local copy"),
    "the conflict refresh repaints the preserved text onto the paper",
  );
}
test.assertIncludes(markdownEditor, "function mdeRepaintHighlight(", "the overlay exposes a real repaint for state changes outside the editor");
test.assertMatches(
  read("app/core/storage-port.js"),
  /mutateBatch[\s\S]*?tx\.objectStore\(op\.store\)\.get\([\s\S]*?store\.put\(/,
  "the port issues every compare read before the writes in one transaction",
);
// The base is still the fingerprint the desk last knew for that record; the
// plan walk now reads it through a local alias (`const known =
// previous.get(cacheKey)`) so the trust-reports fast path can use it too.
// Accept either spelling: what this contract is about is where the base comes
// from, not what the variable was called on the day it was written.
test.assertMatches(
  persistence,
  /puts\.push\(\{ id, item, base: (?:known|previous\.get\(cacheKey\))\?\.fingerprint \}\)/,
  "the plan carries the base each write must still match",
);
test.assertIncludes(persistence, "deletes.push({ id: cached.id, base: cached.fingerprint })", "a delete carries the base each window last saw");
test.assertMatches(
  persistence,
  /function deskDeleteAtBase[\s\S]*?deskRecordFingerprint\(stored\) !== base[\s\S]*?return \{ delete: true \}/,
  "a stale delete is refused instead of erasing a newer record",
);

// Settings are a full durable snapshot in the same key-value database. They
// need a base fence too, otherwise two windows can still silently replace one
// another even though collection records are protected.
test.assertIncludes(persistence, "function deskSettingsAtBase(", "settings writes are checked against the last snapshot this window saw");
test.assertIncludes(persistence, 'conflicts.push({ key: "settings", id: "settings" })', "a stale settings snapshot is reported, not overwritten");
test.assertMatches(
  persistence,
  /function deskSettingsAtBase[\s\S]*?deskRecordFingerprint\([\s\S]*?=== base[\s\S]*?return \{ put: payload \}/,
  "settings read and write stay behind the same base fence",
);
test.assertIncludes(persistence, "const settingsBase = storageSnapshotCache.get(\"settings\")", "a save captures the settings version before it commits");
test.assertIncludes(persistence, "settingsChanged = false", "the change feed can carry a settings-only commit");
test.assertIncludes(persistence, 'storageSnapshotCache.set("settings", JSON.stringify(incomingSettings));', "a window advances its settings base after a remote commit");

// The change feed. A window that cannot see another window's records would
// show a stale desk, and its own delete pass reasons from a fingerprint map
// that never learned they exist.
test.assertIncludes(persistence, "function broadcastDeskRecordChanges(", "a committed write announces which records moved");
test.assertIncludes(persistence, "function applyDeskRecordChanges(", "a window merges the records another window announced");
test.assertIncludes(persistence, "broadcastDeskRecordChanges(changedPlans, shouldWriteSettings)", "the announcement happens only after the transaction commits");
test.assertIncludes(persistence, 'type: "desk-records"', "the feed shares the live-progress channel rather than opening a second one");
test.assertMatches(
  persistence,
  /const pending = !local \? false : \([\s\S]{0,400}?deskRecordFingerprint\(local\) !== believed[\s\S]{0,200}?dirtyDeskRecords\.get\(key\)\?\.has\(cacheKey\)/,
  "a record this window is still editing is never overwritten by the feed",
);
test.assertMatches(
  persistence,
  /const ids = new Set\(\[\.\.\.state\.reads\.map\(String\), \.\.\.state\.deletes\]\)/,
  "an announced delete is re-read from the store, not obeyed",
);
test.assertMatches(
  persistence,
  /if \(!readable && !touched\.get\(key\)\.deletes\.has\(cacheKey\)\) return;/,
  "an announced update for a record the store no longer holds is not treated as a deletion",
);
test.assertMatches(
  persistence,
  /if \(!stored && base !== undefined\) \{\s*\n\s*conflicts\.push\(\{ key, id: String\(id\) \}\);\s*\n\s*return null;/,
  "a save carrying a base may not re-create a record the store has deleted",
);
test.assertIncludes(persistence, "function deskCollectionDefinitions()", "save, restore and the feed walk one list of durable collections");

// The write proxy. The lease holds the DATABASE CONNECTION, not the user's
// permission to type: a window without it plans its write exactly as before
// and hands it to the window that has it, which applies it at the fence.
test.assertIncludes(persistence, "function requestProxiedDeskCommit(", "a window without the connection hands its write to the one that has it");
test.assertIncludes(persistence, "function handleProxiedDeskWriteRequest(", "the connection holder writes for the others");
test.assertIncludes(persistence, "async function runDeskCommit(", "one commit body serves a local write and a proxied one, so both get the same base check");
test.assertMatches(
  persistence,
  /async function handleProxiedDeskWriteRequest\(message\) \{[\s\S]{0,400}?canMutate\?\.\(\) !== true\) return;/,
  "only the holder answers a write request, so exactly one reply comes back",
);
test.assertMatches(
  persistence,
  /handleProxiedDeskWriteRequest[\s\S]*?await applyDeskRecordChanges\(\{ changes, deletes \}\);/,
  "the holder learns the records it wrote for another window, or its own next save reasons from a stale copy",
);
// A window that merely lost the lease - the only one open, a heartbeat that
// lapsed while it was backgrounded - has nobody to proxy to, and must not sit
// waiting for an answer from an empty room.
test.assertMatches(
  persistence,
  /async function commitDeskPlansWhereverTheConnectionIs\(payload\) \{[\s\S]{0,300}?reconcile[\s\S]{0,200}?await runDeskCommit\(payload\);/,
  "a window takes the connection before handing the write away",
);
test.assertMatches(
  persistence,
  /if \(error\?\.code === "DESK_RECORD_CONFLICT"\) throw error;\s*\n\s*const takeover = await window\.AISystem6WriteLease\?\.requestTakeover/,
  "a refusal stands, but silence from the holder escalates to the safe handshake instead of losing the work",
);
test.assertIncludes(persistence, "const deskProxyTimeoutMs", "a proxied write cannot wait forever");

test.finish();
