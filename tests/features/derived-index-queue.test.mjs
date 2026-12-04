import { createRequire } from "node:module";
import { createFeatureTest, read } from "../helpers/feature-test-harness.mjs";

const require = createRequire(import.meta.url);
const test = createFeatureTest("derived-index-queue");
const runtime = require("../../apps/desktop/app/shared/derived-index-runtime.ts");

const source = {
  projectId: "project-a",
  sourceId: "source-a",
  sourceKind: "project-file",
  sourceVersion: "v1",
  title: "Source A",
  content: "# First\n\nA committed source paragraph with enough material to derive.",
};
const firstSync = runtime.synchronizeDerivedSources(null, [source], {
  now: "2026-07-30T00:00:00.000Z",
});
const key = runtime.sourceKey(source);
test.assert(firstSync.changedSourceKeys.includes(key), "a new committed source is detected by content hash");
test.assert(
  firstSync.state.jobs.filter((job) => job.sourceKey === key && job.status === "pending").length === 4,
  "chunks, gist, DocMap, and embeddings are queued independently"
);
test.assert(
  !JSON.stringify(firstSync.state).includes("A committed source paragraph"),
  "queue state does not duplicate raw source content"
);

const claimed = runtime.claimNextDerivedJob(firstSync.state, {
  now: "2026-07-30T00:00:01.000Z",
});
test.assert(claimed.job?.kind === "chunks", "derived jobs preserve the deterministic product order");
test.assert(
  runtime.nextClaimableDerivedJobKind(claimed.state) === "gist",
  "the claimable peek reads the next job without claiming it"
);
test.assert(
  runtime.nextClaimableDerivedJobKind(firstSync.state) === "chunks"
    && firstSync.state.jobs.filter((job) => job.status === "pending").length === 4,
  "peeking never mutates the queue the claim would read"
);
const completed = runtime.completeDerivedJob(claimed.state, claimed.job, [{
  content: "Derived chunk",
  chunkHash: "chunk-a",
}], {
  now: "2026-07-30T00:00:02.000Z",
});
test.assert(completed.sources[key].products.chunks.status === "ready", "completed products retain their source hash");

const changedSource = { ...source, sourceVersion: "v2", content: `${source.content}\n\nChanged.` };
const changedSync = runtime.synchronizeDerivedSources(completed, [changedSource], {
  now: "2026-07-30T00:00:03.000Z",
});
test.assert(changedSync.state.sources[key].products.chunks.stale === true, "content changes invalidate old derived products");
test.assert(
  changedSync.state.jobs.filter((job) =>
    job.sourceKey === key && job.sourceHash === runtime.sourceHash(changedSource) && job.status === "pending"
  ).length === 4,
  "content changes queue a complete replacement product set"
);

const changedClaim = runtime.claimNextDerivedJob(changedSync.state, {
  now: "2026-07-30T00:00:04.000Z",
});
const failed = runtime.failDerivedJob(changedClaim.state, changedClaim.job, new Error("offline"), {
  now: "2026-07-30T00:00:05.000Z",
  retryBaseMs: 1000,
});
test.assert(failed.sources[key].sourceHash === runtime.sourceHash(changedSource), "a failed derived job never rolls back source identity");
test.assert(failed.jobs.find((job) => job.id === changedClaim.job.id)?.status === "failed", "derived failures remain retryable queue state");

const removed = runtime.synchronizeDerivedSources(failed, [], {
  now: "2026-07-30T00:00:06.000Z",
});
test.assert(!removed.state.sources[key], "deleted committed sources are pruned from the derived index");

// A short source indexed while chunkText dropped every chunk under 80
// characters holds a ready, empty chunk product; the next sync derives it again
// even though its content is unchanged. A long source with chunks is left alone.
{
  const retrieval = require("../../apps/desktop/app/shared/retrieval-runtime.ts");
  const shortSource = { ...source, sourceId: "short-note", content: "A short walk note." };
  const shortKey = runtime.sourceKey(shortSource);
  let state = runtime.synchronizeDerivedSources(null, [shortSource], { now: "2026-07-30T00:01:00.000Z" }).state;
  for (let turn = 0; turn < 4; turn += 1) {
    const claim = runtime.claimNextDerivedJob(state, { now: "2026-07-30T00:01:01.000Z" });
    if (!claim.job) break;
    state = runtime.completeDerivedJob(claim.state, claim.job, claim.job.kind === "chunks" ? [] : {}, { now: "2026-07-30T00:01:02.000Z" });
  }
  test.assert(state.sources[shortKey].products.chunks.data.length === 0, "the fixture holds an old empty chunk product");
  const resync = runtime.synchronizeDerivedSources(state, [shortSource], { now: "2026-07-30T00:01:03.000Z" });
  test.assert(resync.changedSourceKeys.includes(shortKey), "an unchanged short source with an empty chunk product is derived again");
  const reclaim = runtime.claimNextDerivedJob(resync.state, { now: "2026-07-30T00:01:04.000Z" });
  test.assert(reclaim.job?.kind === "chunks" && reclaim.job.sourceKey === shortKey, "its chunk job is queued and claimable");
  const rederived = runtime.buildDerivedProduct("chunks", shortSource, { chunkText: retrieval.chunkText });
  const done = runtime.completeDerivedJob(reclaim.state, reclaim.job, rederived, { now: "2026-07-30T00:01:05.000Z" });
  test.assert(done.sources[shortKey].products.chunks.data.length === 1, "the short source now holds its one chunk");
  const settled = runtime.synchronizeDerivedSources(done, [shortSource], { now: "2026-07-30T00:01:06.000Z" });
  test.assert(!settled.changedSourceKeys.includes(shortKey), "once it holds a chunk it is not derived again");
  const longSync = runtime.synchronizeDerivedSources(completed, [source], { now: "2026-07-30T00:01:07.000Z" });
  test.assert(!longSync.changedSourceKeys.includes(key), "a source with chunks keeps its products while its content is unchanged");
  const blank = { ...source, sourceId: "blank", content: "   " };
  let blankState = runtime.synchronizeDerivedSources(null, [blank], { now: "2026-07-30T00:01:08.000Z" }).state;
  const blankClaim = runtime.claimNextDerivedJob(blankState, { now: "2026-07-30T00:01:09.000Z" });
  blankState = runtime.completeDerivedJob(blankClaim.state, blankClaim.job, [], { now: "2026-07-30T00:01:10.000Z" });
  test.assert(
    !runtime.synchronizeDerivedSources(blankState, [blank], { now: "2026-07-30T00:01:11.000Z" }).changedSourceKeys.includes(runtime.sourceKey(blank)),
    "a whitespace-only source is not derived again on every sync",
  );
}

const gist = runtime.buildDerivedProduct("gist", source);
const docMap = runtime.buildDerivedProduct("docmap", source);
test.assert(gist.coarse.includes("First"), "gist derivation is deterministic and local");
test.assert(docMap.nodes[0]?.title === "First", "DocMap derivation preserves Markdown headings");

const manifest = read("tooling/runtime-manifest.mjs");
const persistence = read("app/core/persistence-status.js");
const boot = read("app/core/boot.js");
const adapter = read("app/core/derived-index-queue.js");
test.assertIncludes(manifest, '"app/shared/derived-index-runtime.js"', "the pure queue runtime loads with the app");
test.assertIncludes(manifest, '"app/core/derived-index-queue.js"', "the post-commit browser adapter loads with the app");
// The guard is what matters, not whether it is a single statement: other work
// now shares the same `if (saved)` block (see live-progress: whatever is
// persisted is announced).
test.assertMatches(
  persistence,
  /const writtenFingerprints = await commitDeskPlansWhereverTheConnectionIs\([\s\S]{0,6000}?window\.AISystem6DerivedIndexQueue\?\.afterProjectCommit\(\)/,
  "derived work starts only after the source transaction succeeds"
);
test.assertIncludes(boot, "AISystem6DerivedIndexQueue.restore()", "durable pending jobs resume at startup");
test.assertIncludes(adapter, 'const derivedIndexStorageKey = "derived-index:v1"', "derived products use a versioned IndexedDB record");
test.assertIncludes(adapter, "fromDerivedIndex: true", "ready derived chunks are published to retrieval");
test.assertIncludes(adapter, "rebuildDerivedIndexProject", "the queue exposes an explicit project rebuild path");
test.assertNotIncludes(adapter, "saveDeskState(", "derived products cannot recursively save or mutate source stores");

// A picture the writer had read is searchable material.
//
// The album has stored that reading on the picture record for a long time, and
// nothing ever read it back: visionNotes was written in exactly one place and
// consumed in none. A photographed whiteboard sat in the project as an untitled
// thumbnail while the only description of it that existed could not be found.
const queueSource = read("app/core/derived-index-queue.js");
test.assertIncludes(queueSource, 'sourceKind: "picture"',
  "a picture is a kind of source the index knows about");
test.assertIncludes(queueSource, "content: picture.visionNotes",
  "and what it indexes is the reading, which is the only text a picture has");
test.assertIncludes(queueSource, 'String(picture?.visionNotes || "").trim()',
  "a picture with no reading stays out of the index, because there is nothing to match on");

// --- A run speaks only once it has produced something ----------------------
//
// A committed source with no indexable text announced "Derived index ready: 0
// chunks", and only on a machine slow enough for the first project's commit to
// land after the boot restore: a phone's first open got a badge for nothing,
// and two release runs of one tree disagreed on Notification Center (2026-10-09).
test.assertMatches(queueSource, /if \(completedChunks && !derivedIndexRunAnnounced\) \{\s*derivedIndexRunAnnounced = true;\s*updateDerivedIndexNotification\("derived_index_running"/,
  "the running notice waits for the first chunk the run actually produced");
test.assertIncludes(queueSource, "if (notificationSources && (derivedIndexRunAnnounced || notificationEmbeddingFailures)) {",
  "a run that produced nothing and failed nothing says nothing when it ends");
test.assertNotMatches(queueSource, /notificationSources \+= synchronized\.changedSourceKeys\.length;\s*updateDerivedIndexNotification/,
  "a changed source alone no longer announces a run");

// --- Notification language survives a push before the language settles ----
//
// The queue runs on a background timer and can push a notification before the
// writer's language preference has settled, or the notification can sit in
// Notification Center across a later language switch. Rendering the message
// once, at push time, froze it in whatever language happened to be current at
// that instant. The fix: hand pushSystemNotification a translation key + args
// and let it re-render at DRAW time, in the persistence-status.js patch this
// file's adapter depends on.
const persistenceSource = read("app/core/persistence-status.js");
test.assertMatches(
  queueSource,
  /function updateDerivedIndexNotification\(messageKey\s*, messageArgs\s*, state\s*\) \{/,
  "the notification helper takes a translation key + args, not a pre-rendered string"
);
test.assertIncludes(
  queueSource,
  "derivedIndexNotificationId = pushSystemNotification(tr(messageKey, ...messageArgs), {\n    messageKey,\n    messageArgs,",
  "the push carries its own key + args alongside the current-language render"
);
test.assertNotMatches(
  queueSource,
  /updateDerivedIndexNotification\(\s*t\(/,
  "no call site pre-renders the message before handing it to the notification helper"
);
test.assertMatches(
  persistenceSource,
  /function renderSystemNotificationText\(item\s*\)/,
  "the Notification Center owns one function that decides how a notification's text is drawn"
);
test.assertMatches(
  persistenceSource,
  /messageKey: item\.messageKey \|\| "",\s*\n\s*messageArgs: item\.messageKey \? \(item\.messageArgs \|\| \[\]\) : \[\],/,
  "the durable record carries the key + args, not only the rendered snapshot"
);
test.assertMatches(
  persistenceSource,
  /messageKey: String\(item\?\.messageKey \|\| ""\),\s*\n\s*messageArgs: Array\.isArray\(item\?\.messageArgs\) \? item\.messageArgs : \[\],/,
  "restoring a notification is tolerant of an older record with no key (it keeps its frozen rendered text)"
);

{
  // The Notification Center window draws a keyed notification from its key, in the language current
  // when the list is drawn: pushed in English, read after a switch to Chinese, the message and the
  // button beside it are both Chinese, not the English snapshots stored at push time.
  const { createAppBoot } = await import("../helpers/app-boot.mjs");
  const desk = await createAppBoot();
  await desk.settleBoot();
  desk.run(`pushSystemNotification(tr("first_work_backup_reminder"), { messageKey: "first_work_backup_reminder", state: "saved", actionId: "export-project-backup", actionLabelKey: "export_project_backup" })`);
  // The window rides the lazy small-windows bundle; opening it loads and draws it.
  await desk.run('window.AISystem6WindowManager.openWindow("notificationCenter")');
  const drawn = () => JSON.parse(desk.run(`(() => {
    renderNotificationCenter();
    const row = [...document.querySelectorAll("#notification-center-list .notification-item")].find((item) => item.querySelector("b")?.textContent === tr("first_work_backup_reminder"));
    return JSON.stringify({ message: row?.querySelector("b")?.textContent ?? null, button: row?.querySelector("button")?.textContent ?? null, expectedButton: tr("export_project_backup") });
  })()`));
  const english = drawn();
  test.assert(english.message !== null && english.button === english.expectedButton, `the list shows the message and its button (${JSON.stringify(english)})`);
  await desk.run('(async () => { currentLanguage = "zh"; await ensureLanguageFor("zh"); })()');
  const chinese = JSON.parse(desk.run(`(() => {
    renderNotificationCenter();
    const row = [...document.querySelectorAll("#notification-center-list .notification-item")].find((item) => item.querySelector("b")?.textContent === tr("first_work_backup_reminder"));
    return JSON.stringify({ message: row?.querySelector("b")?.textContent ?? null, button: row?.querySelector("button")?.textContent ?? null, expectedMessage: tr("first_work_backup_reminder"), expectedButton: tr("export_project_backup") });
  })()`));
  test.assert(chinese.message === chinese.expectedMessage && chinese.message !== english.message, `the rendered list draws through the key rather than reading the stored snapshot directly (${JSON.stringify(chinese)})`);
  test.assert(chinese.button === chinese.expectedButton && chinese.button !== english.button, "the rendered list labels the button through its key rather than reading the stored snapshot directly");
}

// --- The button beside the message froze the same way ------------------------
//
// The message redrew from its key while `actionLabel` still held the string
// rendered at push time: a writing-bell notification pushed in English and
// then read in Chinese drew the Chinese sentence beside an English "Back".
// The label follows the message exactly -- a key drawn at DRAW time, the
// stored rendered label kept only as the fallback for a record that predates
// the field, and t("open") as the last resort for a message naming no label.
test.assertMatches(
  persistenceSource,
  /function renderSystemNotificationActionLabel\(item\s*\)/,
  "the Notification Center owns one function that decides how a notification's button is labelled"
);
test.assertMatches(
  persistenceSource,
  /if \(item\?\.actionLabelKey && typeof tr === "function"\) \{\s*\n\s*return tr\(item\.actionLabelKey, \.\.\.\(item\.actionLabelArgs \|\| \[\]\)\);/,
  "a label with a key is rendered in the language current at draw time"
);
test.assertMatches(
  persistenceSource,
  /actionLabelKey: item\.actionLabelKey \|\| "",\s*\n\s*actionLabelArgs: item\.actionLabelKey \? \(item\.actionLabelArgs \|\| \[\]\) : \[\],/,
  "the durable record carries the label key + args, not only the rendered snapshot"
);
test.assertMatches(
  persistenceSource,
  /actionLabelKey: String\(item\?\.actionLabelKey \|\| ""\),\s*\n\s*actionLabelArgs: Array\.isArray\(item\?\.actionLabelArgs\) \? item\.actionLabelArgs : \[\],/,
  "restoring is tolerant of an older record with no label key (it keeps its frozen rendered label)"
);
test.assertNotMatches(
  persistenceSource,
  /actionLabel: t\(/,
  "no call site inside the Notification Center pre-renders a button label"
);

// The in-browser model download (runtime plus ONNX weights) is hundreds of
// KB: starting it at boot fought the first paint for bandwidth on slow links.
// The boot VM deliberately has no persistence, so the queue's full run is not
// observable here; the behavioural pin lives in tests/e2e/boot-no-embed-
// download.spec.mjs (a real browser records no /vendor/embed/ request during
// boot). These source assertions pin the mechanics the e2e cannot name: the
// warm-up is gated on real queue work, deferred to idle time, and scheduled
// once.
const queueModuleSource = read("app/core/derived-index-queue.js");
test.assertNotMatches(
  queueModuleSource,
  /async function processDerivedIndexQueue\(\) \{\s*\n\s*(?:\/\/[^\n]*\n\s*)*if \(typeof preloadBrowserEmbeddingFallback === "function"\) \{\s*\n\s*preloadBrowserEmbeddingFallback\(\);/,
  "a queue run does not start the model download unconditionally at its top"
);
test.assertMatches(
  queueModuleSource,
  /candidate\.status === "pending"\)\s*\n?\s*&& typeof preloadBrowserEmbeddingFallback === "function"/,
  "the warm-up is gated on pending queue work"
);
test.assertMatches(
  queueModuleSource,
  /requestIdleCallback\(\(\) => run\(\), \{ timeout: \d+ \}\)/,
  "the warm-up waits for the desk's idle time with a bounded timeout"
);
test.assertMatches(
  queueModuleSource,
  /let browserEmbeddingPreloadScheduled = false;\s*\n((?:export )?function [\s\S]*)?(?:export )?function scheduleBrowserEmbeddingPreload\(\) \{\s*\n\s*if \(browserEmbeddingPreloadScheduled\) return;/,
  "the warm-up schedules itself once, not per queue run"
);

test.finish();
