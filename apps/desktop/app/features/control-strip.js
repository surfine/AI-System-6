// @ts-check
// Lazy feature module: the Control Strip's installer and its public API.
//
// Reproduces Mac OS 9's Control Strip as a floating status surface on the
// desk. The strip itself — the module registry, the floating shell, the
// module buttons and mini player, the menus, geometry, scroll, the hot key,
// the drag and drop, and the Control Panel tab's module list — is TypeScript:
// packages/desk-islands/src/windows/control-strip/window.ts, in the lazy
// islands bundle. This module is lazy too, so the window installs here, when
// the module loads (template §2); its loader brings the islands bundle in
// first.
//
// What stays classic is the desk's own record and the modules' own runtimes:
// the persisted ControlStripState record and its normaliser
// (core/persistence-status.js), the first-party descriptors and every module's
// own runtime (features/control-strip-modules.js, Soundscape, the themes,
// notifications, the clock, Balloon Help and the held place), the Control
// Panel's static markup and DOM handles, the shared sounds / status line /
// window opener, and the AISystem6ControlStrip object below, which other
// modules call by that shape.
//
// Contract: tests/features/control-strip.test.mjs

if (window.AISystem6DeskIslands?.installControlStripWindow) {
  window.AISystem6DeskIslands.installControlStripWindow();
}

// Every member resolves the installed name when it runs, never at module
// evaluation: the window names exist only after the installer above has run.
/** @type {ControlStripApi} */
const controlStripApi = {
  enable: () => enable(),
  disable: () => disable(),
  isEnabled: () => isEnabled(),
  registerModule: (descriptor) => registerModule(descriptor),
  unregisterModule: (id) => unregisterModule(id),
  listModules: () => listModules(),
  refreshStrip: (moduleId) => refreshStrip(moduleId),
  refreshLanguage: () => refreshLanguage(),
  getMount: () => getControlStripMount(),
  getState: () => stripPrefs(),
  handleModuleDrop: (dragData, event) => handleModuleDrop(dragData, event),
  renderSettings: () => renderSettings(),
  beginHotkeyRecording: () => beginHotkeyRecording(),
  clearHotkey: () => clearHotkey(),
  captureHotkey: (event) => captureHotkey(event),
  moveModuleInSettings: (direction) => moveModuleInSettings(direction),
  setModuleEnabledFromSettings: (enabled) => setModuleEnabledFromSettings(enabled),
  selectModuleInSettings: (moduleId) => selectModuleInSettings(moduleId),
  openModuleOwner: (moduleId) => openModuleOwner(moduleId),
  resetToDefaults: () => resetToDefaults(),
};

window.AISystem6ControlStrip = Object.freeze(controlStripApi);
window.AISystem6ControlStripLoaded = true;
