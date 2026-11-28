// Public-safe File Floppy contract: mount → files visible → project scoping →
// eject. No private corpus or fixtures.

import { createFeatureTest, read } from "../../helpers/feature-test-harness.mjs";

const test = createFeatureTest("public-file-floppy");
const html = read("index.html");
const fileDisk = read("app/features/file-disk.js");
const app = read("app.js");
const actions = read("app/core/actions.js");

test.assertIncludes(html, 'id="mounted-text-disk"', "File Floppy has a mounted disk surface on the desktop");
test.assertIncludes(html, 'data-system-icon="fileFloppy"', "File Floppy uses the floppy object icon");
test.assertIncludes(app, "function insertFileFloppyFromWindow", "File Floppy can be mounted");
test.assertIncludes(fileDisk, "function ejectTextDisk", "File Floppy can be ejected");
{
  // The shipped disk surface, on the booted desk: mount -> files visible ->
  // scoped to the project -> eject.
  const { createAppBootVm } = await import("../../helpers/app-boot-vm.mjs");
  const vmw = createAppBootVm();
  await vmw.settleBoot();
  const settle = async () => { for (let turn = 0; turn < 60; turn += 1) await Promise.resolve(); };
  const surface = () => JSON.parse(vmw.run(`JSON.stringify({
    hidden: mountedTextDiskEl.hidden,
    names: Array.from(textDiskGridEl.querySelectorAll("[data-mounted-file]")).map((el) => el.dataset.mountedFile),
  })`));
  vmw.run(`
    isProjectMounted = true;
    Object.assign(mountedTextDisk, { projectId: activeProjectId, files: ["notes.md", "plan.md"], fileBodies: { "notes.md": "plain notes", "plan.md": "the plan" } });
    ragChunks.push({ id: "c-ff1", projectId: activeProjectId, source: "notes.md", text: "plain notes", fromProjectReference: false });
    ragChunks.push({ id: "c-ff2", projectId: activeProjectId, source: "plan.md", text: "the plan", fromProjectReference: false });
    renderMountedTextDisk();
  `);
  await settle();
  const mounted = surface();
  test.assert(mounted.hidden === false && mounted.names.join() === "notes.md,plan.md", "mounted files are visible on the disk surface, and the desktop re-renders it when the disk is mounted");
  // Another project becomes the active one: the floppy's files belong to the first.
  // The other project has indexed text of its own, so only the floppy's own project id keeps this disk off its desk.
  vmw.run(`ragChunks.push({ id: "c-ff3", projectId: "another-project", source: "other.md", text: "x", fromProjectReference: false }); activeProjectId = "another-project"; renderMountedTextDisk();`);
  await settle();
  const elsewhere = surface();
  test.assert(elsewhere.hidden === true && elsewhere.names.length === 0, "File Floppy files are scoped to the active project");
  vmw.run(`activeProjectId = mountedTextDisk.projectId; renderMountedTextDisk();`);
  await settle();
  test.assert(surface().names.length === 2, "and they come back with their project");
  vmw.run("AISystem6Floppy.ejectTextDisk()");
  await settle();
  const ejected = surface();
  test.assert(ejected.hidden === true && ejected.names.length === 0, "ejecting clears the disk surface");
}
test.assertIncludes(actions, '"eject-text-disk": () => window.AISystem6Floppy.ejectTextDisk()', "eject is a real command");
test.assertIncludes(actions, '"insert-text-disk": insertFileFloppyFromWindow', "mounting a disk is a real command");

test.finish();
