// Project Peek reads each document's darkroom record asynchronously, after the
// list is already showing. A person who looks at disk A and moves on to disk B
// before A's records arrive must still see B's darkroom marks: A's late answer
// belongs to A and may not replace what B collected.

import { createAppBootVm } from "../helpers/app-boot-vm.mjs";
import { createFeatureTest } from "../helpers/feature-test-harness.mjs";

const test = createFeatureTest("project-peek-darkroom-race");

const app = createAppBootVm();
await app.settleBoot();
await app.run("windowRegistry.projectPeek.lazy.ensure()");

await app.run(`(() => {
  projects.push({ id: "peek-a", name: "Disk A" }, { id: "peek-b", name: "Disk B" });
  chatFiles.push(
    { id: "doc-a", projectId: "peek-a", title: "A draft", body: "A body", updatedAt: "2026-11-20T00:00:00.000Z" },
    { id: "doc-b", projectId: "peek-b", title: "B draft", body: "B body", updatedAt: "2026-11-20T00:00:00.000Z" },
  );
  // The darkroom store answers when the test says so, one disk at a time.
  window.__darkroomWaiting = {};
  window.AISystem6DarkroomStore = {
    loadDarkroomRecord: (projectId) => new Promise((resolve) => { window.__darkroomWaiting[projectId] = resolve; }),
  };
})()`);

app.run(`void (window.__peekA = openProjectPeek("peek-a"))`);
await app.waitFor(() => app.run('typeof window.__darkroomWaiting["peek-a"] === "function"'));
app.run(`void (window.__peekB = openProjectPeek("peek-b"))`);
await app.waitFor(() => app.run('typeof window.__darkroomWaiting["peek-b"] === "function"'));

// B answers first, then A's slower answer arrives while B is on screen.
await app.run(`(async () => {
  window.__darkroomWaiting["peek-b"]({ versions: [{}, {}] });
  await window.__peekB;
  window.__darkroomWaiting["peek-a"]({ versions: [{}] });
  await window.__peekA;
})()`);

const seen = app.run(`(() => {
  renderProjectPeek();
  return {
    title: document.querySelector("#project-peek-title")?.textContent,
    marks: [...document.querySelectorAll("#project-peek-list .project-peek-darkroom")].map((mark) => mark.textContent),
    expected: tr("project_peek_has_darkroom", 2),
  };
})()`);

test.assert(
  seen.title === app.run('projectDisplayName(projects.find((project) => project.id === "peek-b"))'),
  `the window is still looking at disk B (${JSON.stringify(seen.title)})`,
);
test.assert(
  seen.marks.length === 1 && seen.marks[0] === seen.expected,
  `disk B keeps its own darkroom mark after A's late answer (${JSON.stringify(seen)})`,
);

test.finish();
