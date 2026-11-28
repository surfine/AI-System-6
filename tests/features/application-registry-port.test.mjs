// The application registry already lives on one namespace; this contract keeps
// its read and dispatch faces answering from there (P4 pre-B), not from a
// second bare name.

import { createFeatureTest } from "../helpers/feature-test-harness.mjs";
import { createAppBootVm } from "../helpers/app-boot-vm.mjs";

const test = createFeatureTest("application-registry-port");
const vmw = createAppBootVm();
await vmw.settleBoot();

const probe = JSON.parse(await vmw.run(`(function () {
  var port = window.AISystem6ApplicationRegistry;
  var teach = port.getApplication("teachText");
  var all = port.applications();
  return JSON.stringify({
    frozen: Object.isFrozen(port),
    teachId: teach ? teach.id : "",
    count: all.length,
    openIntent: port.intents.indexOf("open") >= 0,
    itemKind: port.itemKind({ type: "text" }),
    kindsForText: port.applicationsForItemKind("text").length,
    resolved: port.resolveApplicationForItem({ type: "text" }, "open"),
    status: port.applicationDispatchStatus ? "unexpected" : "",
  });
})()`));

test.assert(probe.frozen === true && probe.teachId === "teachText",
  "the registry namespace answers a registered application by id");
test.assert(probe.count > 0 && probe.openIntent === true && probe.kindsForText > 0,
  "the registry lists the applications and their accepted kinds and intents");
test.assert(probe.itemKind === "text" && probe.resolved && typeof probe.resolved.ok === "boolean",
  "the item kind and the dispatch resolver answer through the namespace");

test.finish();
