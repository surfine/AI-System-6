// Writing Studio's default entry follows the project's writing state, not a
// chat page. One centralized function owns the mapping; the desktop toggle and
// menus reuse it, and ClioTalk stays summonable but is never the home surface.

import { createAppBoot } from "../helpers/app-boot.mjs";
import { createFeatureTest, read } from "../helpers/feature-test-harness.mjs";

const test = createFeatureTest("writing-studio-entry");
const profile = read("app/core/workspace-profile.js");

test.assertIncludes(profile, "function writingStudioDefaultEntry", "one centralized state decision function exists");
test.assertIncludes(profile, "function openWritingStudioDefaultSurface", "the entry surface opener exists");
test.assertIncludes(profile, "await openWritingStudioDefaultSurface()", "openWritingStudio uses the centralized decision");
test.assertNotIncludes(
  profile.split("function openWritingStudio()")[1].split("function exitWritingStudio")[0],
  'openWindow("assistant")',
  "entering Writing Studio no longer defaults to ClioTalk"
);
test.assertIncludes(profile, '"projects"', "no project lands on Project Hard Disk");
test.assertIncludes(profile, '"questionSheet"', "a new project lands on Question Sheet");
test.assertIncludes(profile, '"outline"', "an outlined project lands on Outline");
test.assertIncludes(profile, '"sectionDrafts"', "a drafting project lands on Section Drafts");
test.assertIncludes(profile, '"reviewDesk"', "a reviewing project lands on Review Desk");
test.assertIncludes(profile, '"teachText"', "a completed project lands on the Manuscript");

const vmw = await createAppBoot();
await vmw.settleBoot();

const opened = [];
const origWindowManager = globalThis.AISystem6WindowManager;
globalThis.AISystem6WindowManager = Object.freeze({
  ...origWindowManager,
  openWindow: async (name, options) => {
    opened.push(name);
    return origWindowManager.openWindow(name, options);
  },
});

const states = {
  fresh: { id: "p1", name: "P", questionSheet: "", outline: "", outlineSections: ["New Section"], drafts: [], flowState: {} },
  outlined: { id: "p2", name: "P", questionSheet: "Q", outline: "## A\n## B", outlineSections: ["A", "B"], drafts: [], flowState: {} },
  drafting: { id: "p3", name: "P", questionSheet: "Q", outline: "## A", outlineSections: ["A"], drafts: [{ id: "d", title: "A", body: "prose" }], flowState: {} },
  reviewing: { id: "p4", name: "P", questionSheet: "Q", outline: "## A", outlineSections: ["A"], drafts: [{ id: "d", title: "A", body: "prose" }], flowState: { check: true } },
  completed: { id: "p5", name: "P", questionSheet: "Q", outline: "## A", outlineSections: ["A"], drafts: [{ id: "d", title: "A", body: "prose" }], flowState: { check: true } },
};

async function entryFor(project, { mounted = true, workflow = "" } = {}) {
  globalThis.projects.length = 0;
  if (project) globalThis.projects.push(project);
  globalThis.activeProjectId = project?.id || "";
  globalThis.isProjectMounted = mounted;
  globalThis.teachTextWorkflowState = workflow;
  opened.length = 0;
  await globalThis.openWritingStudio();
  return opened[0];
}

test.assert((await entryFor(states.fresh)) === "questionSheet", "fresh project -> Question Sheet");
test.assert((await entryFor(states.outlined)) === "outline", "outlined project -> Outline");
test.assert((await entryFor(states.drafting)) === "sectionDrafts", "drafting project -> Section Drafts");
test.assert((await entryFor(states.reviewing)) === "reviewDesk", "reviewing project -> Review Desk");
test.assert((await entryFor(states.completed, { workflow: "final" })) === "teachText", "completed project -> Manuscript");
test.assert((await entryFor(states.fresh, { mounted: false })) === "projects", "no mounted project -> Project Hard Disk");

test.finish();
