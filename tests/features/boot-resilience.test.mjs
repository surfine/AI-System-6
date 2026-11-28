// Contract: boot() actually runs, and a throw from one non-essential step
// never stops the rest of the desk from coming up.
//
// Every other boot contract in this suite (boot-warm-resume, boot-recovery,
// lazy-loader) is a grep over boot.js's source text. That is precisely the
// class of gap that let a temporal-dead-zone ReferenceError in a boot-path
// refactor reach a white screen — the desk never appeared — while all 253
// contracts stayed green: none of them ever called boot(). This one does,
// through the vm harness in tests/helpers/boot-vm.mjs, and injects the same
// class of failure (a throw from a dependency boot() calls) to prove the
// degraded-boot behavior actually holds at runtime, not just in the diff.

import { createFeatureTest, read } from "../helpers/feature-test-harness.mjs";
import { createBootContext } from "../helpers/boot-vm.mjs";

const test = createFeatureTest("boot-resilience");
const actions = read("app/core/actions.js");

function tdzError(name) {
  // The exact shape of the incident this contract exists for: a `let`/`const`
  // referenced before its declaration runs.
  return new ReferenceError(`Cannot access '${name}' before initialization`);
}

// 1. A clean boot reaches the ready state at all — the baseline the fault
// injection below is measured against.
{
  const { context, bodyDataset, consoleErrors } = createBootContext();
  const result = await context.boot();
  test.assert(result === undefined, "boot() returns normally when every step succeeds");
  test.assert(bodyDataset.appReady === "ready", "a clean boot reaches the ready state");
  test.assert(consoleErrors.length === 0, "a clean boot logs no errors");
}

// 2. A non-essential step throws a TDZ-style ReferenceError (the Alarm
// Clock's own initializer, exactly like app/features/alarm-clock.js failing
// to install initializeAlarmClock). The desk must still finish booting, and
// the failure must leave a trace both a user and a developer can find.
{
  const { context, bodyDataset, notifications, consoleErrors } = createBootContext({
    initializeAlarmClock: () => { throw tdzError("alarmClockState"); },
  });
  await context.boot();
  test.assert(bodyDataset.appReady === "ready", "a non-essential step throwing still reaches the ready state");
  test.assert(
    consoleErrors.some((args) => String(args[0]).includes('"alarm_clock"') && args[1] instanceof ReferenceError),
    "the failure is logged with the step name and the real error object (developer trace)"
  );
  test.assert(
    notifications.some((n) => n.message.includes("alarm_clock") && n.message.includes("before initialization")),
    "the failure reaches Notification Center naming what failed (user trace)"
  );
}

// 3. A skipped startup step is recoverable: its notice carries a Retry that
// runs the existing replay command, so a slow-link timeout that left a first
// visit on a bare desk has a way back (2026-11-10 funnel test).
{
  const { context, notifications } = createBootContext({
    openStartupItems: () => { throw tdzError("aboutStartup"); },
  });
  await context.boot();
  const failure = notifications.find((n) => n.message.includes("Startup items"));
  test.assert(failure?.options?.actionId === "replay-clio-introduction", "the notice's Retry runs the door's own command");
  test.assert(failure?.options?.actionLabelKey === "boot_retry", "the Retry label is a key, so it follows a language change");
  test.assert(actions.includes('registerCommand?.("replay-clio-introduction"'), "the command the Retry names is registered");
}

// A step that fails before loadDeskState() runs (Clock, the Alarm Clock
// preload/init, Version) needs special handling: loadDeskState() restores
// the persisted notification list with a wholesale splice-replace, not a
// merge, which would silently erase a notification pushed a moment earlier.
// This reproduces that replace (real loadDeskState does the same thing) and
// proves the queue-then-flush in boot() survives it.
{
  const { context, bodyDataset, notifications } = createBootContext({
    updateClock: () => { throw tdzError("clockFace"); },
    loadDeskState: async () => { notifications.length = 0; },
  });
  await context.boot();
  test.assert(bodyDataset.appReady === "ready", "a pre-loadDeskState step throwing still reaches the ready state");
  test.assert(
    notifications.some((n) => n.message.includes("Clock") && n.message.includes("before initialization")),
    "a failure from before loadDeskState() still survives its wholesale notification-list replace"
  );
}

// 3. The same failure, but on one lazy-preload in the Promise.all block
// (ensureAlarmClockModule rejecting, as a real network/script failure
// would). The sibling preloads in the same batch must still run: one lazy
// module failing to load may not take the rest of the batch with it.
//
// The print module is that sibling on purpose: applySettings() restores saved
// Page Setup through it while loadDeskState() runs, so deferring its preload
// past the ready state breaks boot in a real browser (measured 2026-09-15).
{
  let projectCdPrintLoaded = false;
  const { context, bodyDataset } = createBootContext({
    ensureAlarmClockModule: async () => { throw tdzError("alarmClockModule"); },
    ensureProjectCdPrintModule: async () => { projectCdPrintLoaded = true; },
  });
  await context.boot();
  test.assert(bodyDataset.appReady === "ready", "a rejected Promise.all entry still reaches the ready state");
  test.assert(projectCdPrintLoaded === true, "a sibling preload in the same batch still runs");
}

// 4. A render step for one Finder-style window throws; the windows after it
// in the boot sequence must still render — the concrete "one broken module
// must not blank the rest of the desk" requirement.
{
  const rendered = [];
  const { context, bodyDataset } = createBootContext({
    renderTrash: () => { throw tdzError("trashState"); },
    renderDocuments: () => { rendered.push("documents"); },
    renderMountedTextDisk: () => { rendered.push("mountedTextDisk"); },
    renderProjectCd: () => { rendered.push("projectCd"); },
  });
  await context.boot();
  test.assert(bodyDataset.appReady === "ready", "one window's render throwing still reaches the ready state");
  test.assert(
    rendered.join(",") === "documents,mountedTextDisk,projectCd",
    "every render step after the broken one still ran, in order"
  );
}

// 5. A step scheduled after boot() has already returned (the 8-second
// maintenance timer) is outside boot()'s own try/catch entirely — the
// clearest case where an uncaught throw would previously have been
// completely invisible. It must still surface, not vanish.
{
  const { context, bodyDataset, consoleErrors } = createBootContext({
    scheduleDesktopMaintenance: () => { throw tdzError("maintenanceQueue"); },
  });
  await context.boot();
  test.assert(bodyDataset.appReady === "ready", "boot() itself still completes before the deferred timer fires");
  await new Promise((resolve) => setTimeout(resolve, 40));
  test.assert(
    consoleErrors.some((args) => String(args[0]).includes("Desktop maintenance") && args[1] instanceof ReferenceError),
    "the deferred timer's throw is still logged instead of vanishing as an unhandled exception"
  );
}

// The safety net can declare failure while boot is merely slow (the O101
// false positive): boot then finishes anyway. appReady=ready is the truth
// about success, so the recovery actions and the slow face must yield to it
// instead of riding into the next boot screen.
{
  const classes = {};
  const classLog = (id) => (classes[id] ||= new Set());
  const recordedElement = (id) => ({
    classList: {
      add: (name) => classLog(id).add(name),
      remove: (name) => classLog(id).delete(name),
      contains: (name) => classLog(id).has(name),
    },
  });
  const { context } = createBootContext({
    document: {
      body: { dataset: {} },
      // Real elements only for the two surfaces the reset touches; the rest
      // of the boot path reads them as absent, like the base harness does.
      getElementById: (id) => (id === "boot-failure-actions" || id === "boot-screen" ? recordedElement(id) : null),
      querySelector: () => null,
      createElement: () => ({ classList: { add() {}, remove() {} }, style: {}, append() {}, addEventListener() {}, setAttribute() {} }),
    },
  });
  // The false positive's own DOM effects, as showBootFailure leaves them.
  classLog("boot-failure-actions").delete("is-hidden");
  classLog("boot-screen").add("is-slow");
  await context.boot();
  test.assert(classLog("boot-failure-actions").has("is-hidden"),
    "a false-positive failure that boot outlives hides the recovery actions again");
  test.assert(!classLog("boot-screen").has("is-slow"), "and takes the slow face off the boot screen");
}

// 6. loadDeskState is still special, but not fatal to first paint: a broken
// IndexedDB (iOS Safari / WebClip) must leave an in-memory desk, not Sad Mac.
// The failure still leaves a user-visible notification and a console trace.
{
  const shownFailures = [];
  const { context, bodyDataset, notifications, consoleErrors } = createBootContext({
    loadDeskState: async () => { throw new Error("IndexedDB unavailable"); },
    showBootFailure: (error) => { shownFailures.push(error); },
  });
  await context.boot();
  test.assert(bodyDataset.appReady === "ready", "a desk-state failure still reaches the desk instead of Sad Mac");
  test.assert(shownFailures.length === 0, "Sad Mac is not shown when storage fails and the desk can still paint");
  test.assert(
    notifications.some((n) => String(n.message).includes("project_storage_unavailable_message")),
    "the storage failure still reaches Notification Center"
  );
  test.assert(
    consoleErrors.some((args) => String(args[0]).includes("desk state failed")),
    "the storage failure is still logged for a developer"
  );
}

test.finish();
