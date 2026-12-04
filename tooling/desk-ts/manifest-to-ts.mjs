// The runtime manifest keeps the desk's module names as `.js` paths: they are
// the names the lazy loaders ask for and the contracts read, and a `.js` name
// resolves to the `.ts` source beside it (deskSource below). M1 only adds the
// module that owns the global surface, ahead of everything that exposes names.
import { readFileSync, writeFileSync } from "node:fs";
const path = new URL("../runtime-manifest.mjs", import.meta.url);
const text = readFileSync(path, "utf8");
if (!text.includes(`"app/core/desk-globals.js"`)) {
  writeFileSync(path, text.replace(`  "app/core/seam-hoist.js",\n`, `  "app/core/seam-hoist.js",\n  "app/core/desk-globals.js",\n`));
}
