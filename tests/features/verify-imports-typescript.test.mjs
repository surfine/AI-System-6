// tooling/verify-imports.mjs reads the TypeScript windows (apps/desktop/app/windows)
// as the JavaScript esbuild makes of them. Before 2026-11-28 it read them with a
// comment-and-string stripping text pass: one regex literal holding a quote
// blinded that pass for the rest of the file (liquid-cover's window.ts was blind
// from there on, so a bare call to the removed global t() after it was never
// counted), and a seam whose namespace is defined in TypeScript had no member
// check at all (acorn cannot parse TypeScript, so its member set was never read).
//
// The pieces are checked here on small sources; the gate itself runs as
// npm run verify:imports.

import { spawnSync } from "node:child_process";
import { transformSync } from "esbuild";
import { createFeatureTest, root } from "../helpers/feature-test-harness.mjs";
import { countFreeReferences, namespaceMembers } from "../../tooling/lib/top-level-names.mjs";

const test = createFeatureTest("verify-imports-typescript");
const js = (source, loader = "ts") => transformSync(source, { loader }).code;

test.assert(
  countFreeReferences(js(`const re: RegExp = /"/;\nexport function label(key: string): string { return t(key); }`), "t") === 1,
  "a bare call after a regex literal holding a quote is counted (the text pass lost the rest of the file there)",
);
test.assert(
  countFreeReferences(js(`app.addEventListener("input", (e: any) => { const t = e.target; if (t && t.matches) update(t); });`), "t") === 0,
  "a local const of the same name is not the global",
);
test.assert(
  countFreeReferences(js(`for (let i = 0; i < 2; i++) { const t = tints[i]; out[i] = t[0]; }\nexport const later = () => t("key");`), "t") === 1,
  "a block-scoped local shadows only its block: a bare call outside it still counts",
);
test.assert(
  countFreeReferences(js(`function pick(t: number) { return t * 2; }\ntry { run(); } catch (t) { log(t); }`), "t") === 0,
  "a parameter and a catch binding are local",
);
test.assert(
  countFreeReferences(js(`import { t } from "../i18n";\nexport const a = t("x");`), "t") === 0,
  "a module's own import of the name is not the global",
);
test.assert(
  countFreeReferences(js(`export const view = () => <p title={t("k")}>{obj.t}</p>;`, "tsx"), "t") === 1,
  "TSX is read too: the call counts, a property of the same name does not",
);

const host = js(`declare const window: any;\nimport { x } from "./model";\nexport function install() {\n  window.AISystem6Example = Object.freeze({ open, close: () => x });\n}\nfunction open() {}`);
const members = namespaceMembers(host, "AISystem6Example", { module: true });
test.assert(members.has("open") && members.has("close") && members.size === 2,
  `a namespace defined in a TypeScript module has its members read (${[...members].join(", ")})`);

const gate = spawnSync(process.execPath, ["tooling/verify-imports.mjs"], { cwd: root, encoding: "utf8" });
test.assert(gate.status === 0, `the gate passes on the tree as it is (${(gate.stderr || "").trim().split("\n").slice(-2).join(" | ")})`);

test.finish();
