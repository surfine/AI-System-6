// The balloon-help surface (P4 pre-B/B4): the reason keys, the menu and window
// sync passes and the target description all answer from one namespace, so a
// caller stops depending on bare window names for help.

import { createFeatureTest } from "../helpers/feature-test-harness.mjs";
import { createAppBootVm } from "../helpers/app-boot-vm.mjs";

const test = createFeatureTest("balloon-help-port");
const vmw = createAppBootVm();
await vmw.settleBoot();

const probe = JSON.parse(await vmw.run(`(function () {
  var port = window.AISystem6BalloonHelp;
  return JSON.stringify({
    frozen: Object.isFrozen(port),
    keys: ["balloonHelpKeyFor", "actionUnavailableReasonKey", "disabledMenuBalloonHelpKey", "syncDisabledMenuBalloonHelp", "syncWindowBalloonHelpTargets", "describeBalloonHelpTarget"].map(function (name) { return typeof port[name]; }),
    mappedReason: port.actionUnavailableReasonKey("balloon_disabled_menu_model"),
  });
})()`));

test.assert(probe.frozen === true && probe.keys.every(function (type) { return type === "function"; }),
  "the balloon-help namespace exposes the reason and sync surface");
test.assert(probe.mappedReason === "balloon_disabled_menu_context",
  "the model-unavailable reason maps to the context help key");

test.finish();
