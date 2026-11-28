// One booted desk for Find File's contracts: the window arrives through its own
// lazy loader, and a search runs over the records the test seeds — the window's
// own ranking and grouping, not a hand-built result list.
import { createAppBootVm } from "./app-boot-vm.mjs";

export async function createFindFileVm() {
  const vmw = createAppBootVm();
  await vmw.settleBoot();
  await vmw.run("AISystem6LazyLoader.ensureDeskFindModule()");
  await vmw.waitFor(() => vmw.run("typeof runFindFileSearch === 'function'"));
  return vmw;
}

export function seedProject(vmw, name, { id = "p-find-file" } = {}) {
  vmw.run(`
    const now = "2026-11-20T00:00:00.000Z";
    projects.length = 0;
    projects.push({ id: ${JSON.stringify(id)}, name: ${JSON.stringify(name)}, createdAt: now, updatedAt: now, scraps: [], drafts: [] });
    activeProjectId = ${JSON.stringify(id)};
    selectedProjectId = ${JSON.stringify(id)};
    isProjectMounted = true;
  `);
}

export async function searchDesk(vmw, query) {
  vmw.run(`findFileQueryInput.value = ${JSON.stringify(query)};`);
  await vmw.run("runFindFileSearch()");
  // A hit renders a .find-file-result button; no hit renders the empty pane's
  // next-step button. Either way the pane ends with a button.
  await vmw.waitFor(() => vmw.run('findFileResultsEl.querySelectorAll("button").length > 0'));
}
