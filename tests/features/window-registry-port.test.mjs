// The window registry's read face (P4 pre-B): callers ask the namespace object
// for the record, the retired-name mapping and the lazy builder, and get the
// same answers the bare functions give until those names go.

import { createFeatureTest } from "../helpers/feature-test-harness.mjs";
import { createAppBootVm } from "../helpers/app-boot-vm.mjs";

const test = createFeatureTest("window-registry-port");
const vmw = createAppBootVm();
await vmw.settleBoot();

const probe = JSON.parse(await vmw.run(`(function () {
  var port = window.AISystem6WindowRegistry;
  var record = port.getWindowRecord("quickDraft");
  var lazy = port.lazyWindowRecord("alarmClock");
  return JSON.stringify({
    sameRecord: Boolean(record) && record.app === "quickDraft",
    retired: port.currentWindowName("rag"),
    lazy: Boolean(lazy) && typeof lazy.ensure === "function",
    preview: port.windowPreviewCapability("quickDraft"),
    sidebar: port.sidebarWindowNames(),
    centered: port.isCenteredWindow("quickDraft"),
    width: port.registeredWindowWidth("quickDraft"),
  });
})()`));

test.assert(probe.sameRecord === true && probe.retired === "textDisk",
  "the registry namespace answers the application record and maps retired names");
test.assert(probe.lazy === true && typeof probe.preview === "string" && probe.preview.length > 0,
  "the lazy builder and preview capability stay readable through the namespace");
test.assert(Array.isArray(probe.sidebar) && probe.sidebar.length > 0
  && typeof probe.centered === "boolean" && (probe.width === null || typeof probe.width === "number" || probe.width === undefined),
  "the sidebar and centering questions stay answerable through the namespace");

test.finish();
