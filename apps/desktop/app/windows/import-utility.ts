// The Import Utility window: a boot window. tooling/runtime-manifest.mjs lists this entry in
// appModulePaths, and the desk build (apps/desktop/vite.config.ts)
// calls bootWindow() at that place, so the window's names exist from that
// point of boot on. Installing reads nothing else: every call into the desk
// happens later, inside the installed functions.
export { installImportUtilityWindow as bootWindow } from "./windows/import-utility/window.ts";
