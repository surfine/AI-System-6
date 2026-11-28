// The extracted-app bridge host, loaded into a contract's VM world the way
// ensureAppHost loads it on the desk: its TypeScript bundle
// (app/islands/desk-app-bridge-host.js, which only offers the installer), then
// the classic installer (app/features/app-bridge-host.js), which installs
// window.AISystem6AppBridgeHost. The world must have `window` (usually the
// context itself). P4 pre batch 10 moved the host into packages/desk-islands.
import vm from "node:vm";
import { read } from "./feature-test-harness.mjs";

export const APP_BRIDGE_HOST_FILES = Object.freeze(["app/islands/desk-app-bridge-host.js", "app/features/app-bridge-host.js"]);

export function runAppBridgeHost(context) {
  for (const path of APP_BRIDGE_HOST_FILES) vm.runInContext(read(path), context, { filename: path });
  return context.AISystem6AppBridgeHost;
}
