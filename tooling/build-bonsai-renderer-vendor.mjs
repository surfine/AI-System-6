import { build } from "esbuild";
import { mkdir } from "node:fs/promises";
import path from "node:path";
import { desktopRoot, toolingRoot } from "./lib/paths.mjs";

// Bonsai City is an extracted app: the renderer bundle is built into its tree,
// beside the pages that import it, and nothing of it is under the desk's app/.
const outputDir = path.join(desktopRoot, "apps", "bonsai-city", "vendor");

await mkdir(outputDir, { recursive: true });
await build({
  entryPoints: [path.join(toolingRoot, "vendor", "bonsai-renderer-entry.mjs")],
  outfile: path.join(outputDir, "bonsai-renderer.js"),
  bundle: true,
  format: "esm",
  minify: true,
  target: ["chrome100", "safari15"],
  legalComments: "eof",
});
