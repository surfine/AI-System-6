// Desk modules are ES modules: a name a module reads and neither declares nor
// imports is looked up on the global object when the line runs, and throws a
// ReferenceError when nothing put it there. tsc cannot see this (a global
// declaration is a promise, not a check) and the contracts run the classic
// bridge, where every top-level name of every file is global. On 2026-12-03
// the boot link was deleted while core files still read
// `getTeachTextDocumentName` bare; both stayed green and the built desk could
// not start on a fresh profile.
//
// This reads every desk module (scope analysis, types stripped) and holds its
// free names to four rules:
//   1. a name a boot module declares is imported, never read bare;
//   2. any other bare name is a browser global or one of the published
//      globals listed in tooling/desk-ts/published-globals.json, and the file
//      the list names really publishes it;
//   3. a boot module that reads a lazy module's global without a presence
//      check is listed under afterLoad (the read can only run after that
//      module's loader);
//   4. a name nothing provides is a defect on record under unprovided;
//   5. the windows' global declarations (app/windows/classic-desk.d.ts,
//      restored-globals.d.ts) name only globals some module still reads: a
//      declaration that outlives its global is what kept tsc quiet that day.
// The list may only shrink.
import { readFileSync } from "node:fs";
import { createFeatureTest } from "../helpers/feature-test-harness.mjs";
import { staleSeamDeclarations } from "../../tooling/desk-ts/bare-imports.mjs";
import { census, checkFreeNames, publishedGlobalsFile } from "../../tooling/desk-ts/free-names.mjs";

const test = createFeatureTest("desk-free-names");
const list = JSON.parse(readFileSync(publishedGlobalsFile, "utf8"));
const c = census();
const problems = checkFreeNames(c, list);

test.assert(c.files.length > 400 && c.rows.length > 100, `the census read the desk (${c.files.length} modules, ${c.rows.length} bare names)`);
test.assert(problems.length === 0, `every bare name in a desk module is imported, a browser global, or a listed published global (${problems.length} not):\n  ${problems.slice(0, 40).join("\n  ")}`);

const stale = staleSeamDeclarations(c);
test.assert(stale.length === 0, `the windows' global declarations name only names still read as globals (${stale.length} are imported now or unread; run node tooling/desk-ts/bare-imports.mjs): ${stale.slice(0, 20).map((decl) => decl.name).join(", ")}`);

test.finish();
