// The window manager's read face (P4 pre-B): callers can ask the namespace
// object instead of the bare globals, while the bare names still exist for the
// call sites that have not moved yet. isOpen and list answer the same visibility
// question getWindow does, with the same hidden/app-hidden classes.

import { createFeatureTest } from "../helpers/feature-test-harness.mjs";
import { createAppBootVm } from "../helpers/app-boot-vm.mjs";

const test = createFeatureTest("window-manager-port");
const vmw = createAppBootVm();
await vmw.settleBoot();

const probe = JSON.parse(await vmw.run(`(function () {
  var port = window.AISystem6WindowManager;
  var win = window.AISystem6WindowManager.getWindow("quickDraft");
  if (!win) return JSON.stringify({ missing: true });
  win.classList.remove("is-hidden", "is-app-hidden");
  var openState = port.isOpen("quickDraft");
  var listed = port.list().indexOf(win) >= 0;
  win.classList.add("is-hidden");
  var closedState = port.isOpen("quickDraft");
  win.classList.remove("is-hidden");
  var bare = window.AISystem6WindowManager.getWindow("quickDraft");
  var other = window.AISystem6WindowManager.getWindow("finder");
  var oldWindow = other.dataset.window;
  other.dataset.window = "quickDraft";
  other.dataset.windowInstance = "second";
  var instanceHit = port.getWindowInstance("quickDraft", "second") === other;
  var mainStill = port.getWindow("quickDraft") === win;
  other.dataset.window = oldWindow;
  delete other.dataset.windowInstance;
  return JSON.stringify({
    instanceHit: instanceHit,
    mainStill: mainStill,
    same: port.getWindow("quickDraft") === bare,
    instanceSame: port.getWindowInstance("quickDraft") === bare,
    openState: openState,
    closedState: closedState,
    listed: listed,
    legacy: bare === win,
  });
})()`));

test.assert(probe.missing !== true, "the boot vm has the quickDraft window");
test.assert(probe.same === true && probe.instanceSame === true && probe.legacy === true,
  "the namespace read face answers the same window the bare getWindow does");
test.assert(probe.openState === true && probe.closedState === false && probe.listed === true,
  "isOpen and list read the same visibility classes the window manager toggles");
test.assert(probe.instanceHit === true && probe.mainStill === true,
  "a non-main instance resolves by its instance id without hiding the main window");

test.finish();
