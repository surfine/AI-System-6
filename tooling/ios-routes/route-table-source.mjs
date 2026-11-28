// Reads apps/server/server/router.js (the desktop's route table, the single source of truth) and
// joins every route key with its iOS class. Throws when a key or module is unclassified, so a new
// desktop route cannot ship to iOS without a decision.
import fs from "node:fs";
import path from "node:path";
import { CLASSES, KEY_CLASSES, SHELL_KEYS, MAC_ONLY, PRELOAD, IOS_HANDLERS } from "../../platform/ios/AISystem6Shell/Routes/route-classes.mjs";

const root = path.resolve(import.meta.dirname, "../..");
export const routerPath = path.join(root, "apps/server/server/router.js");

export function readRouteTable(source = fs.readFileSync(routerPath, "utf8")) {
  const handlers = new Map();
  for (const m of source.matchAll(/const (\w+) = lazyHandler\(\(\) => require\("\.\/([^"]+)"\), "[^"]+", "(\w+)"\)/g)) {
    handlers.set(m[1], { module: m[2], exportName: m[3] });
  }
  const exact = [];
  const exactBlock = source.slice(source.indexOf("const localExactRoutes"), source.indexOf("const publicExactRouteKeys"));
  for (const m of exactBlock.matchAll(/\["(GET|POST|PUT|PATCH|DELETE|OPTIONS) ([^"]+)", (\w+)\]/g)) exact.push({ method: m[1], path: m[2], handler: m[3], prefix: false });
  const prefixes = [];
  const prefixBlock = source.slice(source.indexOf("const localPrefixRoutes"), source.indexOf("const publicPrefixRouteKeys"));
  for (const m of prefixBlock.matchAll(/\{ method: "(\w+)", prefix: "([^"]+)", handler: (\w+) \}/g)) prefixes.push({ method: m[1], path: m[2], handler: m[3], prefix: true });
  const entries = [];
  for (const r of [...exact, ...prefixes]) {
    const h = handlers.get(r.handler);
    if (!h) throw new Error(`router.js: no lazyHandler for ${r.handler}`);
    const key = `${r.method} ${r.path}${r.prefix ? "*" : ""}`;
    const plainKey = `${r.method} ${r.path}`;
    const moduleName = path.basename(h.module);
    const classed = KEY_CLASSES[plainKey] || (h.module.startsWith("routes/") ? CLASSES[moduleName] : null);
    if (!classed) throw new Error(`iOS route class missing for ${key} (${h.module})`);
    const [klass, capability, note] = classed;
    const shell = SHELL_KEYS.includes(plainKey);
    if (shell && klass !== "N") throw new Error(`${key} is answered by the shell but classed ${klass}`);
    const macOnly = klass === "M" ? (MAC_ONLY[plainKey] || MAC_ONLY[moduleName]) : null;
    if (klass === "M" && !macOnly) throw new Error(`Mac-only reason missing for ${key}`);
    const ios = IOS_HANDLERS[plainKey];
    if (ios && klass === "M") throw new Error(`${key} has an iOS handler but is classed M`);
    entries.push({
      key, method: r.method, path: r.path, prefix: r.prefix, module: h.module, exportName: h.exportName,
      ...(ios ? { iosModule: ios[0], exportName: ios[1] } : {}),
      class: klass, capability, note, run: klass === "M" ? "mac-only" : shell ? "shell" : "js",
      macOnly: macOnly ? { en: macOnly[0], zh: macOnly[1] } : null,
      preload: klass === "M" ? [] : PRELOAD[moduleName] || [],
    });
  }
  return entries;
}
