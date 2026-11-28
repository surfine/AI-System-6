// Endfield source cards. The renderers live in the extracted app
// (surfine/endfield-terminal), which the desk pins as a minified build since
// 1.1.0. Every assertion this contract ran over the classic renderers (the
// welcome's five questions, the progress order, five cards and the missing
// dialogue row, four groups, the track and its stops, two verdicts, three inline
// citations, the progress fold, the source links and the missing-link
// statement, and the clip's success and refusal) is carried one for one in the
// app's tests/unit/desk-source-cards.test.ts. The desk keeps the hooks its own
// launch and clip paths rely on, which survive minification.
import { createFeatureTest, read, readAppBuild } from "../helpers/feature-test-harness.mjs";

const test = createFeatureTest("endfield-source-cards");
const build = readAppBuild("endfield-terminal", "js");
const lock = JSON.parse(read("apps/desktop/apps.lock.json")).apps.find((entry) => entry.id === "endfield-terminal");

test.assert(lock?.source === "tag" && /^v1\.(?:[1-9]\d*)\.\d+$/.test(lock.tag), `the desk pins a published Endfield build that carries the source-card tests (${lock?.tag})`);
test.assertIncludes(build, 'id="endfield-evidence-${', "each card has the numbered id a desk-made launch scrolls to");
test.assertIncludes(build, 'data-evidence-index="${', "each card names its evidence number");
test.assertIncludes(build, "data-source-url-missing", "a missing source link is stated, not fabricated");
test.assertIncludes(build, 'rel="noopener"', "a source link opens out of the terminal safely");
test.assertIncludes(build, "endfield-track-stop", "the answer shows the story progress track");
test.assertIncludes(build, "call(`intent.dispatch`,{intent:`clip`", "a source is clipped to File Floppy through the desk's clip intent");

test.finish();
