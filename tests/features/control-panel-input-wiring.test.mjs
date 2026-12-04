// Real execution, converting a static family: control-panel-tabs.test.mjs
// (still present, still valid) checks that the Local/Cloud/General tab
// markup and CSS exist. It cannot see whether typing into one of those
// panels' fields actually reaches application state — which is exactly the
// shape of one of this lane's three named P0s ("Control Panel could not be
// typed into"). A disabled input, an unwired listener, or a listener that
// throws before reaching its target all look identical to source-reading: an
// <input> tag exists, with data-* attributes that look right.
//
// This test opens the real Control Panel window and simulates real typing
// (tests/helpers/app-boot-vm.mjs's typeInto: set .value, fire real "input"
// and "change" events through the element's own listener list — see
// makeElement's addEventListener/dispatchEvent) against two real, currently
// wired listeners in app/core/wireup.js: the endpoint field invalidating a
// stale local-model connection, and the settings-autosave listener shared by
// eight Control Panel fields.

import { createAppBoot } from "../helpers/app-boot.mjs";
import { createFeatureTest } from "../helpers/feature-test-harness.mjs";

const test = createFeatureTest("control-panel-input-wiring");

// Case 1: typing a new endpoint invalidates whatever connection state was
// live before — wireup.js's `invalidateLocalConnection`, wired to the
// "input" event on #endpoint and #local-api-token.
{
  const vmw = await createAppBoot();
  const ctx = vmw.context;
  test.assert(
    vmw.run("window.AISystem6LocalLMStudioLoaded !== true"),
    "the local model client stays out of the boot bundle until a local-model surface opens",
  );
  await vmw.run("refreshControlPanelModels()");
  test.assert(
    vmw.run("window.AISystem6LocalLMStudioLoaded === true"),
    "opening the model panel loads the local model client on demand",
  );
  await ctx.AISystem6Actions.handleAction("open-control");

  const endpointInput = vmw.getElementById("endpoint");
  test.assert(endpointInput.disabled !== true, "the Local Model endpoint field is not disabled once Control Panel is open");

  // Seed a "previously connected" state so invalidation is observable.
  vmw.run("localLmStudioConnectionEnabled = true; localModelState.server = true; localModelState.ready = true;");
  test.assert(vmw.run("localLmStudioConnectionEnabled") === true, "the connection-enabled flag starts true (test setup sanity)");

  vmw.typeInto(endpointInput, "http://127.0.0.1:9999/v1/chat/completions");
  test.assert(
    endpointInput.value === "http://127.0.0.1:9999/v1/chat/completions",
    "the endpoint field accepts the typed value (not blocked, not reverted)"
  );
  test.assert(
    vmw.run("localLmStudioConnectionEnabled") === false,
    "typing a new endpoint reaches invalidateLocalConnection() and clears the stale connection flag"
  );
  test.assert(
    vmw.run("localModelState.server") === false && vmw.run("localModelState.ready") === false,
    "typing a new endpoint resets the local model's server/ready state, not just a cosmetic label"
  );
}

// Case 2: typing into any of the fields wireup.js groups together schedules
// a settings save — proven by observing the real debounce actually run
// (setTimeout is inert by default in this harness; overriding it here to
// fire immediately is a deliberate, scoped exception for this one test, not
// a change to the harness's default behavior). Firing inline only nests a few
// levels deep: the boot safety net re-arms itself through the same
// setTimeout, and an unbounded inline callback would recurse until the stack
// ran out instead of proving anything about the debounce. Past that depth the
// timer stays inert, which is the harness's normal behavior.
{
  let timerDepth = 0;
  const vmw = await createAppBoot({
    setTimeout: (fn) => {
      if (timerDepth >= 8) return 1;
      timerDepth += 1;
      try { fn(); } finally { timerDepth -= 1; }
      return 1;
    },
  });
  const ctx = vmw.context;
  await ctx.AISystem6Actions.handleAction("open-control");

  // scheduleSettingsSave calls the module's own saveDeskState (private to
  // persistence-status.js), so the save is observed where it lands: the
  // storage port's one transaction call. A save that really ran asks that
  // transaction to write the settings record. __settingsWrites is a plain
  // property on the context (== globalThis inside the VM — see
  // app-boot-vm.mjs), set directly so it exists before anything reads it.
  ctx.__settingsWrites = 0;
  vmw.run(`
    window.AISystem6WriteLease = { ...window.AISystem6WriteLease, assertCanWrite: () => ({ ownerId: "input-wiring-probe" }) };
    window.AISystem6StoragePort = Object.assign({}, window.AISystem6StoragePort, {
      mutateBatch: async (ops) => { __settingsWrites += ops.filter((op) => op.key === "settings").length; },
    });
  `);

  const contextLengthInput = vmw.getElementById("context-length");
  vmw.typeInto(contextLengthInput, "8192");
  for (let turn = 0; turn < 200; turn += 1) await Promise.resolve();
  test.assert(
    ctx.__settingsWrites >= 1,
    "typing into a Control Panel field (#context-length) schedules and runs a real settings save"
  );

  // A caller outside the module saves through the namespace, which asks the
  // bare global at call time.
  ctx.__saveDeskStateCalls = 0;
  vmw.run("saveDeskState = () => { __saveDeskStateCalls += 1; return true; };");

  // The desk-state namespace is a live delegate, not a copy captured at load.
  // Every raw VM world (and this case's override) replaces the bare global, so
  // a call through window.AISystem6DeskState must reach the replacement; a
  // namespace that called the original function directly would silently save
  // through a path the world cannot observe.
  const namespaceSavesBefore = ctx.__saveDeskStateCalls;
  await vmw.run("window.AISystem6DeskState.saveDeskState()");
  test.assert(
    ctx.__saveDeskStateCalls === namespaceSavesBefore + 1,
    "the desk-state namespace calls the live saveDeskState, so a replaced global is still heard"
  );
}

test.finish();
// A real boot triggers real background async work this test never awaits
// (here: Control Panel's onOpen model-discovery chain, findLmStudioModels).
// test.finish() does not exit on success, so a later rejection from that
// unrelated chain — the VM has no real network or IndexedDB to satisfy it —
// would otherwise flip an already-passed run's exit code. Two existing
// feature tests (cloud-files-node, server-security) use the same guard for
// the same reason.
process.exit(0);
