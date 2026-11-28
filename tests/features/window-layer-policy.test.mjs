// WM1 · Window layer bands and focus order.
//
// Pin is stack ownership, not a use: a pinned window stays painted above
// ordinary windows while they keep the keyboard, and last-used order must not
// be rewritten by a raise. These run the real window core in the boot VM.

import { createFeatureTest } from "../helpers/feature-test-harness.mjs";
import { createAppBootVm } from "../helpers/app-boot-vm.mjs";

const test = createFeatureTest("window-layer-policy");
const vmw = createAppBootVm();

await vmw.context.AISystem6WindowManager.openWindow("control");
await vmw.context.AISystem6WindowManager.openWindow("calculator");
await vmw.waitFor(() => vmw.run('!!window.AISystem6WindowManager.getWindow("control") && !!window.AISystem6WindowManager.getWindow("calculator")'));

const z = (name) => Number(vmw.run(`window.AISystem6WindowManager.getWindow("${name}").style.zIndex || 0`));

// A pinned window stays above ordinary windows that take focus afterwards.
vmw.run('setWindowPinned(window.AISystem6WindowManager.getWindow("control"), true)');
vmw.run('window.AISystem6WindowManager.focusWindow(window.AISystem6WindowManager.getWindow("calculator"))');
vmw.run('window.AISystem6WindowManager.focusWindow(window.AISystem6WindowManager.getWindow("control"))');
vmw.run('window.AISystem6WindowManager.focusWindow(window.AISystem6WindowManager.getWindow("calculator"))');
test.assert(
  z("control") > z("calculator"),
  "focusing a plain window never buries a pinned one, so pin is real stack ownership",
);
test.assert(
  vmw.run('window.AISystem6WindowManager.getWindow("calculator").classList.contains("is-active")'),
  "the plain window still takes the keyboard: pin is not a forced activation",
);

// Focus rank advances only on a real focus, and pinning must not touch it.
vmw.run('window.AISystem6WindowManager.focusWindow(window.AISystem6WindowManager.getWindow("control"))');
const rankControl = Number(vmw.run('windowFocusRank(window.AISystem6WindowManager.getWindow("control"))'));
vmw.run('window.AISystem6WindowManager.focusWindow(window.AISystem6WindowManager.getWindow("calculator"))');
const rankCalculator = Number(vmw.run('windowFocusRank(window.AISystem6WindowManager.getWindow("calculator"))'));
test.assert(rankCalculator > rankControl, "a later real focus has the higher last-used rank");
vmw.run('setWindowPinned(window.AISystem6WindowManager.getWindow("control"), false)');
test.assert(
  Number(vmw.run('windowFocusRank(window.AISystem6WindowManager.getWindow("control"))')) === rankControl,
  "pin and unpin do not advance last-used order — only a real focus does",
);

// About is an ordinary window since 2026-10-16 (non-modal, built on demand):
// it focuses inside the normal band like any other window, so the windows it
// opens from its chapters can come in front of it.
await vmw.context.AISystem6WindowManager.openWindow("about");
await vmw.waitFor(() => vmw.run('!!window.AISystem6WindowManager.getWindow("about")'));
vmw.run('window.AISystem6WindowManager.focusWindow(window.AISystem6WindowManager.getWindow("about"))');
const aboutZ = Number(vmw.run('window.AISystem6WindowManager.getWindow("about").style.zIndex || 0'));
test.assert(aboutZ > 0 && aboutZ < 8990, `About focuses in the normal band (${aboutZ}), not as a system sheet`);
test.assert(vmw.run('windowStackLayer(window.AISystem6WindowManager.getWindow("about"))') === "normal", "About's stack layer is normal");

// --- hardening: reserved layers are by role, not by number ------------------
// A big numeric request alone must never lift an ordinary window into the
// pinned or priority bands: menus and system modals live above those.
vmw.run('setWindowLayerZ(window.AISystem6WindowManager.getWindow("calculator"), 99999)');
test.assert(
  z("calculator") < 9000,
  "an ordinary window cannot ask its way into the pinned or priority bands",
);
test.assert(
  vmw.run('reservedWindowLayerZ(window.AISystem6WindowManager.getWindow("calculator")) === null'),
  "an ordinary floating window reserves no layer at all",
);

// A full-screen window owns the priority band by role. A later ordinary raise
// or compaction must put it back on its declared layer, never clamp it down.
vmw.run('window.AISystem6WindowManager.getWindow("calculator").classList.add("is-fullscreen")');
test.assert(
  Number(vmw.run('reservedWindowLayerZ(window.AISystem6WindowManager.getWindow("calculator"))')) === Number(vmw.run('windowPriorityZ')),
  "a full-screen window reserves the priority band",
);
vmw.run('setWindowLayerZ(window.AISystem6WindowManager.getWindow("calculator"), 12)');
test.assert(
  z("calculator") >= Number(vmw.run('windowPriorityZ')),
  "a reserved layer is re-declared on raise, not clamped back into the ordinary band",
);
vmw.run("compactWindowLayerStack()");
test.assert(
  z("calculator") >= Number(vmw.run('windowPriorityZ')),
  "ordinary compaction leaves a reserved layer untouched",
);
vmw.run('window.AISystem6WindowManager.getWindow("calculator").classList.remove("is-fullscreen")');
test.assert(
  vmw.run('windowUsesCssLayer(window.AISystem6WindowManager.getWindow("calculator")) === false'),
  "a window outside the writing route is not a CSS-owned layer",
);

test.finish();
