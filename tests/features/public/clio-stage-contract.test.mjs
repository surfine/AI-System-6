// Public-safe ClioStage contract: Markdown → slide surface with present and
// export actions. Deep visual fidelity stays in maintainer tests.

import { createFeatureTest, read } from "../../helpers/feature-test-harness.mjs";
import { bootClioStageDesk } from "../../helpers/clio-stage-desk.mjs";

const test = createFeatureTest("public-clio-stage");
const html = read("index.html");
const actions = read("app/core/actions.js");
const manifest = read("tooling/runtime-manifest.mjs");

test.assertIncludes(manifest, '"app/features/slides-export.js"', "ClioStage loads lazily");
test.assertIncludes(manifest, '"app/features/clio-stage.js"', "ClioStage is a lazy module");
{
  // The booted desk, with its ClioStage module installed: ask the application what it registered.
  const desk = await bootClioStageDesk({ open: false });
  const runtime = desk.w.AISystem6Runtime;
  const stageWindow = desk.doc.querySelector('[data-window="clioStage"]');
  test.assert(stageWindow.classList.contains("is-hidden"), "(setup) the window starts closed");
  // The lazy module installs on first use: the menu's open-clio-stage action loads it and opens the window.
  await desk.vm.run('window.AISystem6Actions.handleAction("open-clio-stage")');
  await desk.vm.waitFor(() => desk.w.AISystem6ClioStageLoaded && !stageWindow.classList.contains("is-hidden"));
  test.assert(!stageWindow.classList.contains("is-hidden"), "opening ClioStage is a command: running it opens the window");
  const opener = runtime.getCommand("open-clio-stage");
  test.assert(typeof opener?.handler === "function" && opener.isAvailable() === true, "and it stays registered as a command, always available");
  const menuActions = new Set([...read("app/data/menus.js").matchAll(/menuItem\("(open-clio-stage|clio-stage-[a-z-]+|focus-clio-stage-question)/g)].map((match) => match[1]));
  test.assert(menuActions.size >= 20, "the menus name ClioStage's rows (scan floor)");
  for (const action of menuActions) {
    const command = runtime.getCommand(action);
    test.assert(typeof command?.handler === "function" && typeof command?.isAvailable === "function", `${action} is registered with the application`);
  }
}
test.assertIncludes(actions, "generateMarpAndOpenClioStageFromMenu", "ClioStage consumes Markdown");
test.assertIncludes(html, 'data-window="clioStage"', "ClioStage has a window surface");
test.assertIncludes(html, 'id="clio-stage-import-files"', "ClioStage exposes an import control");
test.assertIncludes(html, 'id="clio-stage-slide-view"', "ClioStage exposes a slide presentation view");

test.finish();
