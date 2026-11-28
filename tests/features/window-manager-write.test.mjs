// The window manager's write face (P4 pre-B): focus raises a window, close
// hides the one that was named, and maximize records the zoomed state. The bare
// names still exist for the call sites that have not moved; the namespace
// answers the same questions for the ones that have.

import { createFeatureTest } from "../helpers/feature-test-harness.mjs";
import { createAppBootVm } from "../helpers/app-boot-vm.mjs";

const test = createFeatureTest("window-manager-write");
const vmw = createAppBootVm();
await vmw.settleBoot();

const probe = JSON.parse(await vmw.run(`(async () => {
  const port = window.AISystem6WindowManager;
  const win = port.getWindow("quickDraft");
  win.classList.remove("is-hidden", "is-app-hidden", "is-minimized", "is-collapsed");
  port.focusWindow(win);
  const focused = win.classList.contains("is-active");
  const closed = await port.closeWindow("quickDraft", true);
  const hidden = win.classList.contains("is-hidden");
  win.classList.remove("is-hidden");
  port.maximizeWindow(win);
  const zoomed = win.dataset.zoomed === "true";
  return JSON.stringify({ focused, closed, hidden, zoomed });
})()`));

test.assert(probe.focused === true,
  "focusWindow makes the namespace's window the active one");
test.assert(probe.closed === true && probe.hidden === true,
  "closeWindow hides the window it was asked to close");
test.assert(probe.zoomed === true,
  "maximizeWindow records the zoomed state on the window");

test.finish();
