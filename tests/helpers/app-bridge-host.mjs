// The extracted-app bridge host, loaded into a contract's VM world the way
// ensureAppHost loads it on the desk: the lazy bundle that offers the installer
// (app/windows/apps/app-bridge-host), then the module that installs
// window.AISystem6AppBridgeHost (app/features/app-bridge-host). Both are the
// real ES modules, compiled once for the worlds with the desk's other modules
// left to the world's own globals, so the call stays synchronous.
// The world must have `window` (usually the context itself).
import { runInContext } from "node:vm";
import { bundleDeskModule } from "./desk-source.mjs";

export const APP_BRIDGE_HOST_FILES = Object.freeze(["app/windows/apps/app-bridge-host.js", "app/features/app-bridge-host.js"]);

const compiled = await Promise.all([
  "app/core/desk-globals.ts",
  "app/windows/apps/app-bridge-host.ts",
  "app/features/app-bridge-host.ts",
].map(async (path) => [path, `${await bundleDeskModule(path)}\nObject.assign(globalThis, __deskModule);`]));

export function runAppBridgeHost(context) {
  for (const [path, code] of compiled) runInContext(code, context, { filename: path });
  return context.AISystem6AppBridgeHost;
}
