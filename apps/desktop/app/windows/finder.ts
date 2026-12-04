// The static Finder windows (Finder, Startup Disk, Help Folder, Applications, demo disks): a boot window. tooling/runtime-manifest.mjs lists this entry in
// appModulePaths, and the desk build (apps/desktop/vite.config.ts)
// calls bootWindow() at that place, so the window's names exist from that
// point of boot on. Installing reads nothing else: every call into the desk
// happens later, inside the installed functions.
export { installFinderWindow as bootWindow } from "./windows/finder/window.ts";
