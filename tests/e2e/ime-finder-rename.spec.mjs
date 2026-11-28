// Finder inline-rename IME contract (stack plan P4 pre batch 11, ruling 2026-11-17 IME).
//
//   node tests/e2e/ime-finder-rename.spec.mjs   (npm run test:ime runs it with the others)
//
// The Finder windows' typing surface is the icon label made editable by an
// inline rename (beginInlineRename, core/finder-ops.js: the label span turns
// contenteditable plaintext-only with .is-renaming). New Folder opens one in
// Documents and on the Project Hard Disk. Those windows draw their grid
// (renderDocuments / renderProjectDisks), the folder suggestions, the
// selection view, the More actions and the menus. In a real browser with a
// real input method:
//   1. a repaint with nothing changed (the render skips on an unchanged
//      signature) leaves the renaming label the same element, unwritten,
//      focused, with text, caret and composition intact;
//   2. a repaint that would redraw the grid (another folder lands in the
//      project) does the same: renderDocuments and renderProjectDisks hold
//      the grid while the rename composes and redraw when the label loses
//      focus (holdForComposition, packages/desk-islands/src/composition.ts).

import { bootApp, createProject, dismissGuide, openWindow } from "./helpers.mjs";
import { composeThroughRepaint, runContract } from "./ime-contract.mjs";

const locateRename = () => {
  const field = document.querySelector(".window:not(.is-hidden) .is-renaming[contenteditable]");
  return field ? { field, window: field.closest(".window") } : null;
};

const windows = [
  {
    name: "documents",
    label: "Documents",
    same: () => {
      const win = document.querySelector('[data-window="documents"]');
      renderDocuments(); renderFolderSuggestions(); updateMenuState();
      return { documents: win.querySelectorAll(".finder-item").length, suggestions: 1 };
    },
    forced: () => {
      const win = document.querySelector('[data-window="documents"]');
      // Another folder lands in the project (a sync, another window): the
      // signature changes and the grid is drawn again.
      createFinderFolder("另一个", null);
      renderDocuments();
      return { documents: win.querySelectorAll(".finder-item").length };
    },
  },
  {
    name: "projects",
    label: "Project Hard Disk",
    same: () => {
      const win = document.querySelector('[data-window="projects"]');
      renderProjectDisks(); updateProjectRootSelectionView(); syncProjectDiskMoreActions(); updateMenuState();
      return { projects: win.querySelectorAll(".finder-item").length };
    },
    forced: () => {
      const win = document.querySelector('[data-window="projects"]');
      createFinderFolder("另一个", null);
      renderProjectDisks();
      return { projects: win.querySelectorAll(".finder-item").length };
    },
  },
];

await runContract("ime-finder-rename", async (harness) => {
  const { page, report } = harness;
  await bootApp(page);
  await dismissGuide(page);
  await createProject(page, "IME Finder");
  for (const target of windows) {
    await openWindow(page, target.name);
    const begin = async () => {
      // The previous rename's save redraws the grid on its own schedule:
      // let it land before the next rename opens.
      await page.waitForTimeout(800);
      await page.evaluate((name) => {
        windowViewModes[name] = "icon";
        window.AISystem6WindowManager.focusWindow(window.AISystem6WindowManager.getWindow(name));
        window.AISystem6Actions.handleAction("new-folder");
      }, target.name);
      await page.waitForFunction(() => !!document.querySelector(".window:not(.is-hidden) .is-renaming[contenteditable]"), undefined, { timeout: 10_000 });
    };
    await begin();
    report.check(await page.evaluate((name) => !!document.querySelector(`[data-window="${name}"] .is-renaming[contenteditable]`), target.name), `${target.label}: New Folder opens an inline rename in the window`);
    await composeThroughRepaint(harness, {
      label: `${target.label} rename, unchanged repaint`,
      locate: locateRename,
      repaint: target.same,
      committed: ({ typed }) => {
        const field = document.querySelector(".window:not(.is-hidden) .is-renaming[contenteditable]");
        return { ok: !!field && field.textContent.includes(typed), message: "the committed text is in the renaming label", detail: field?.textContent };
      },
    });
    // The blur at the end saved the rename; New Folder opens the next one.
    await begin();
    await composeThroughRepaint(harness, {
      label: `${target.label} rename, grid redrawn`,
      locate: locateRename,
      repaint: target.forced,
    });
  }
});
