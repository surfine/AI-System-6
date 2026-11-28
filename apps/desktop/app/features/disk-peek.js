// @ts-check
// Lazy feature module: disk-peek — looking inside a demonstration Project Hard
// Disk.
//
// The window is TypeScript: packages/desk-islands/src/windows/disk-peek/
// {window.ts,model.ts,view.tsx,state.ts}, in the lazy islands bundle. It shows
// the disk as a site rather than as an article, is read-only by construction,
// and its one way out ("Open a Copy") runs the same command a /go/<route> link
// runs. It is not projectPeek: these disks are not on this computer until they
// are copied.
//
// The window owns the shell it builds, the disk it is reading, the rail and
// reading pane, the previous/next walk and the zoom. The demonstration disks,
// the folder panel and its index, the Markdown renderer, the window / record
// layer and the status line stay classic. This module is lazy too, so the
// window installs here, when the module loads (template §2); its loader brings
// the islands bundle in first.
//
// Contract: tests/features/demo-disks-panel.test.mjs

window.AISystem6DeskIslands?.installDiskPeekWindow?.();

window.AISystem6DiskPeekLoaded = true;
