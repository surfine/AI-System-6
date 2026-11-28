// The application shell's public surface (P4 pre-B): a dynamic window carries
// the System anatomy (Close at the leading edge, Zoom and WindowShade at the
// trailing edge) and a title-bar specimen carries no data-window, so it never
// enters the window manager.

import { createFeatureTest } from "../helpers/feature-test-harness.mjs";
import { createAppBootVm } from "../helpers/app-boot-vm.mjs";

const test = createFeatureTest("application-shell-port");
const vmw = createAppBootVm();
await vmw.settleBoot();

const probe = JSON.parse(await vmw.run(`(function () {
  var shell = window.AISystem6ApplicationShell;
  var win = shell.createWindow({ windowName: "probeWindow", windowClass: "probe-window", labelledBy: "probe-title", title: "Probe", titleKey: "probe", resizable: true, shade: true, statusHtml: "<span>s</span>" });
  var specimen = shell.createTitleBar({ title: "Specimen", labelledBy: "specimen-title" });
  var winButtons = Array.prototype.map.call(win.querySelectorAll(".title-bar button"), function (button) { return button.className; });
  var specimenButtons = Array.prototype.map.call(specimen.querySelectorAll("button"), function (button) { return button.className; });
  return JSON.stringify({
    frozen: Object.isFrozen(shell),
    window: win.dataset.window,
    hidden: win.classList.contains("is-hidden"),
    winButtons: winButtons,
    specimenTag: specimen.tagName,
    specimenWindow: specimen.dataset.window || "",
    specimenButtons: specimenButtons,
  });
})()`));

test.assert(probe.frozen === true && probe.window === "probeWindow" && probe.hidden === true,
  "createWindow makes one hidden System window carrying the requested name");
test.assert(JSON.stringify(probe.winButtons) === JSON.stringify(["close-box", "resize-box", "shade-box"]),
  "the window's title bar keeps Close leading and Zoom/WindowShade trailing");
test.assert(probe.specimenTag === "DIV" && probe.specimenWindow === ""
  && JSON.stringify(probe.specimenButtons) === JSON.stringify(["close-box", "resize-box", "shade-box"]),
  "a title-bar specimen carries the anatomy but no data-window");

test.finish();
