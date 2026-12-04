// Load a fresh server graph with test-owned transport/provider dependencies.
// Node 24 resolves these hooks for both import and synchronous require(ESM).
import { registerHooks } from "node:module";
import { pathToFileURL } from "node:url";
import { randomUUID } from "node:crypto";

export function mockServerModules(modules) {
  const id = randomUUID();
  const key = Symbol.for(id);
  const values = new Map([...modules].map(([path, exports]) => [pathToFileURL(path).href, exports]));
  globalThis[key] = values;
  const serverRoot = new URL("../../apps/server/", import.meta.url).href;
  const hook = registerHooks({
    resolve(specifier, context, next) {
      const result = next(specifier, context);
      if (!values.has(result.url) && !result.url.startsWith(serverRoot)) return result;
      const url = new URL(result.url);
      url.searchParams.set("test", id);
      return { ...result, url: url.href };
    },
    load(url, context, next) {
      const target = new URL(url);
      if (target.searchParams.get("test") !== id) return next(url, context);
      target.searchParams.delete("test");
      const exports = values.get(target.href);
      if (!exports) return next(url, context);
      const source = Object.keys(exports).filter((name) => name !== "__esModule").map((name, index) =>
        `const value${index} = globalThis[Symbol.for(${JSON.stringify(id)})].get(${JSON.stringify(target.href)})[${JSON.stringify(name)}]; export { value${index} as ${JSON.stringify(name)} };`
      ).join("\n");
      return { format: "module", source, shortCircuit: true };
    },
  });
  return () => {
    hook.deregister();
    delete globalThis[key];
  };
}
