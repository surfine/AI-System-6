// Manifest-to-source path helpers for the TypeScript desk.
import { existsSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

const desk = fileURLToPath(new URL("../../apps/desktop/", import.meta.url));

// A manifest name is the `.js` path the loaders ask for; the source is the
// `.ts` file beside it when there is one.
export function deskSource(path) {
  if (path.endsWith(".js")) {
    const ts = `${path.slice(0, -3)}.ts`;
    if (existsSync(join(desk, ts))) return ts;
  }
  return path;
}

export const isWindowEntry = (path) => /^app\/windows\/.+\.ts$/.test(path);
