// The working session's public surface (P4 pre-B): one namespace for the
// scope key, the snapshot reads/writes and the restore entry point, so callers
// stop depending on bare window names for the session store.

import { createFeatureTest } from "../helpers/feature-test-harness.mjs";
import { createAppBootVm } from "../helpers/app-boot-vm.mjs";

const test = createFeatureTest("working-session-port");
const vmw = createAppBootVm();
await vmw.settleBoot();

const probe = JSON.parse(await vmw.run(`(async () => {
  var port = window.AISystem6WorkingSession;
  var flushed = false;
  try {
    await port.flushWorkingSessionSave();
    flushed = true;
  } catch (error) {
    flushed = false;
  }
  return JSON.stringify({
    frozen: Object.isFrozen(port),
    restore: typeof port.restoreWindowWorkingSession,
    read: typeof port.readWorkingSessionSnapshot,
    write: typeof port.writeWorkingSessionSnapshot,
    scope: port.workingSessionScopeKey("p1"),
    flushed: flushed,
  });
})()`));

test.assert(probe.frozen === true && probe.restore === "function" && probe.read === "function" && probe.write === "function",
  "the working session namespace exposes the snapshot reads and the restore entry point");
test.assert(probe.scope === "workingSession:v3:project:p1",
  "the scope key names the project inside the working-session store");
test.assert(probe.flushed === true,
  "flushing a scheduled save settles instead of rejecting");

test.finish();
