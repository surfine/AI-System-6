// The desk files M1 converts: application files in a runtime manifest that
// are not UMD modules shared with the server (those stay classic for now).
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { appRuntimePaths, clioWorksNativeRuntimePaths, lazyRuntimePaths } from "../runtime-manifest.mjs";
const desk = fileURLToPath(new URL("../../apps/desktop/", import.meta.url));
const all = [...new Set([...appRuntimePaths, ...lazyRuntimePaths, ...clioWorksNativeRuntimePaths])]
  .filter((p) => /^(app\.js|app\/(core|features|shared|dev|data)\/)/.test(p) && p.endsWith(".js"));
const serverRead = ["app/core/storage-fingerprint.js"];
console.log(all.filter((p) => !serverRead.includes(p) && !/\bmodule\.exports\b/.test(readFileSync(desk + p, "utf8"))).map((p) => `apps/desktop/${p}`).join("\n"));
