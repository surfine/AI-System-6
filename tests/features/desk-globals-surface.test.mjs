// exposeDeskGlobals() is the one door from the desk's modules to the global
// object: the islands bundles, vendor and head scripts read names like `tr`
// through it. A surface that publishes undefined is invisible to a contract whose
// world already has every name as a global, and only a real boot shows it. On 2026-12-02 the M3 seam unwrap
// listed plain values (`{ tr, … }`) while the helper only copied getters, and
// the desk could not start. This runs the real helper with both forms.
import vm from "node:vm";
import { createFeatureTest } from "../helpers/feature-test-harness.mjs";
import { loadDeskScripts } from "../helpers/desk-source.mjs";

const test = createFeatureTest("desk-globals-surface");
const context = vm.createContext({});
await loadDeskScripts(context, ["app/core/desk-globals.js"]);
vm.runInContext("globalThis.__expose = exposeDeskGlobals;", context);

vm.runInContext(`
  let counter = 1;
  function tr(key) { return "t:" + key; }
  __expose({ tr, get counter() { return counter; }, set counter(value) { counter = value; } });
  globalThis.__bump = () => { counter += 1; };
`, context);

test.assert(vm.runInContext('typeof tr === "function" && tr("x") === "t:x"', context), "a plain value on the surface (`{ tr }`) is readable as a global");
vm.runInContext("__bump()", context);
test.assert(vm.runInContext("counter", context) === 2, "a getter on the surface stays live with its `let`");
vm.runInContext("counter = 5", context);
test.assert(vm.runInContext("counter", context) === 5, "a setter on the surface writes through");
vm.runInContext("tr = () => 'replaced'", context);
test.assert(vm.runInContext("tr()", context) === "replaced", "assigning a plain-value name replaces it, as assigning a window property did");

test.finish();
