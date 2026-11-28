// One booted desk for the Context Panel's contracts. The window installs from
// the eager accessories bundle, so a boot is enough; tests seed the classic
// loadout/budget/registry globals and call the window's own render.
import { createAppBootVm } from "./app-boot-vm.mjs";

export async function createContextPanelVm() {
  const vmw = createAppBootVm();
  await vmw.settleBoot();
  await vmw.waitFor(() => vmw.run("typeof renderContextPanel === 'function'"));
  return vmw;
}

// The island paints and the classic render settle over a few microtasks.
export async function renderPanel(vmw, turns = 40) {
  vmw.run("renderContextPanel()");
  for (let turn = 0; turn < turns; turn += 1) await Promise.resolve();
}

// A project file makes buildProjectSourceRegistry() produce one registry row.
export function seedRegistryFile(vmw, name = "Notes To Self") {
  vmw.run(`
    const now = "2026-11-20T00:00:00.000Z";
    chatFiles.push({ id: "cp-file", projectId: activeProjectId, type: "text", name: ${JSON.stringify(name)}, body: "registry body text", folderId: null, createdAt: now, updatedAt: now });
  `);
}
