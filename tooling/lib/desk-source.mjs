// Reading the desk's sources by their module names (DESK-TS-PREACT-MIGRATION-
// 2026-12-02). Desk files are TypeScript modules; the runtime manifest and the
// contracts still name them `app/.../x.js`. readSource() is readFileSync()
// except that a desk `.js` path with a `.ts` (or `.tsx`) file beside it returns
// that module's JavaScript text (types stripped, JSX compiled, imports and
// exports kept): the source a static reader reads. A contract that runs desk
// code loads the module (tests/helpers/app-boot.mjs, desk-source.mjs,
// esm-desk-host.mjs). sourceExists() answers the same question for
// existsSync().
import { existsSync, readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { stripTypeScriptTypes } from "node:module";
import { transformSync } from "esbuild";

const desktopRoot = fileURLToPath(new URL("../../apps/desktop/", import.meta.url)).replace(/\/$/, "");
// One module's JavaScript text: types stripped, imports kept. Type stripping
// does not take JSX, so a .tsx module is compiled (its JSX becomes the calls
// its bundle carries).
const moduleText = (file) => (file.endsWith(".tsx")
  ? transformSync(readFileSync(file, "utf8"), { loader: "tsx", jsx: "automatic", jsxImportSource: "preact", charset: "utf8" }).code
  : stripTypeScriptTypes(readFileSync(file, "utf8")));

function tsTwin(path) {
  const file = path instanceof URL ? fileURLToPath(path) : String(path);
  if (!file.endsWith(".js") || !file.startsWith(desktopRoot) || existsSync(file)) return null;
  return [".ts", ".tsx"].map((ext) => `${file.slice(0, -3)}${ext}`).find((twin) => existsSync(twin)) || null;
}

// app.bundle.js is a one-line entry that imports the boot chunk
// (chunks/desk-<hash>.js); what "the boot bundle" contains is that chunk.
function bootBundle(path) {
  const file = path instanceof URL ? fileURLToPath(path) : String(path);
  if (file !== `${desktopRoot}/app.bundle.js` || !existsSync(file)) return null;
  const entry = readFileSync(file, "utf8");
  const chunks = [...entry.matchAll(/import\s*"\.\/(chunks\/[^"]+)"/g)].map((m) => readFileSync(`${desktopRoot}/${m[1]}`, "utf8"));
  return [entry, ...chunks].join("\n");
}

export function readSource(path, options) {
  const boot = bootBundle(path);
  if (boot !== null) return options ? boot : Buffer.from(boot);
  const ts = tsTwin(path);
  if (ts) {
    const text = moduleText(ts);
    return options ? text : Buffer.from(text);
  }
  return readFileSync(path, options);
}

export function sourceExists(path) {
  return Boolean(tsTwin(path)) || existsSync(path);
}

// For a tree walk: the name a desk script answers to. A `.js` file is itself;
// a desk TypeScript module (`.ts` or `.tsx`, not a `.d.ts`) answers to its `.js`
// spelling, which readSource() reads as module text. Anything else is not a
// script.
export function deskScriptPath(path) {
  const file = String(path);
  if (/\.js$/i.test(file)) return file;
  if (/\.tsx?$/.test(file) && !file.endsWith(".d.ts") && file.startsWith(desktopRoot)) return file.replace(/\.tsx?$/, ".js");
  return null;
}
