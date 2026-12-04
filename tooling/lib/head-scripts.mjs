// The desk's head scripts: the few classic scripts index.html runs before the
// module bundle (DESK-TS-PREACT-MIGRATION-2026-12-02, M5). The appearance
// registry runs in <head> so the first paint already has the writer's theme;
// the body projection and the crash net run at the top of <body>; the build
// identity runs before app.bundle.js. Their sources are TypeScript under app/;
// the build compiles each to a plain script under chunks/head/ (git-ignored,
// published with the chunks), and index.html loads that file with the build
// stamp. Nothing here is bundled: each source is one script with no imports.
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { transformSync } from "esbuild";
import { desktopRoot } from "./paths.mjs";

export const headScripts = Object.freeze([
  Object.freeze({ source: "app/core/theme-registry.ts", output: "chunks/head/theme-registry.js" }),
  Object.freeze({ source: "app/core/theme-body-init.ts", output: "chunks/head/theme-body-init.js" }),
  Object.freeze({ source: "app/core/boot-safety-net.ts", output: "chunks/head/boot-safety-net.js" }),
  Object.freeze({ source: "app/generated/build-info.ts", output: "chunks/head/build-info.js" }),
]);

export function compileHeadScript(source, text = readFileSync(join(desktopRoot, source), "utf8")) {
  return transformSync(text, {
    loader: "ts",
    sourcefile: source,
    target: "es2022",
    minify: true,
    legalComments: "none",
  }).code;
}

// Every run writes all four: they are small, and a stale copy would be the
// first code a page runs.
export function buildHeadScripts({ root = desktopRoot } = {}) {
  for (const { source, output } of headScripts) {
    const code = compileHeadScript(source, readFileSync(join(root, source), "utf8"));
    if (/^\s*(?:import|export)\b/m.test(code)) throw new Error(`${source}: a head script is a classic script and must not import or export`);
    mkdirSync(dirname(join(root, output)), { recursive: true });
    writeFileSync(join(root, output), code, "utf8");
  }
  return headScripts.map(({ output }) => output);
}
