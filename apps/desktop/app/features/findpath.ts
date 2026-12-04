// @ts-check
import { findPathQueryInput, teachTextBodyInput } from "../../app.ts";

// Names other desk modules read through window (they publish here, and a
// reader that must not import this module reads them as window properties).
declare global {
  interface Window {
    findPathHasSearched: boolean;
  }
}

(() => {
  // Names other files still read as bare globals (see types/seam-exports.d.ts).
  Object.defineProperty(window, "findPathHasSearched", { get: () => findPathHasSearched, set: (value) => { findPathHasSearched = value; }, configurable: true });
// Feature module: findpath.

// Lazy classic script; shares the AI System 6 global scope. Loaded through
// window.AISystem6LazyLoader.ensureFindPathModule() when the Searcher or Find File window opens.
// getSearchProviderLabel and updateSearchProviderLabels live in
// selection-services.js instead, because startup refreshes the selection
// popover label before this module exists.
//
// The Searcher window itself is TypeScript:
// apps/desktop/app/windows/windows/find-path/window.ts, in the lazy islands
// bundle. This module is lazy too, so the window installs here, when the module
// loads (template §2); its loader brings the islands bundle in first so the
// installer exists. The results and selection state the other modules drive
// (findPathResults, selectedFindPathIndex) stays in app.js, and the "has
// searched" flag stays here, beside the installer.

// True after the writer has asked Searcher at least once this session. Idle
// empty copy must not pretend a scan already finished.
let findPathHasSearched = false;

function markFindPathSearched() {
  findPathHasSearched = true;
}

if (window.AISystem6DeskIslands?.installFindPathWindow) {
  window.AISystem6DeskIslands.installFindPathWindow();
}

window.AISystem6Runtime?.registerApplication({id:"findPath",windowName:"findPath",commands:{"open-find-path":{handler:async()=>{const selection=teachTextBodyInput.value.slice(teachTextBodyInput.selectionStart||0,teachTextBodyInput.selectionEnd||0).trim();if(selection&&!findPathQueryInput.value.trim())findPathQueryInput.value=selection;await window.AISystem6WindowManager.openWindow("findPath");renderFindPathResults();findPathQueryInput.focus()},isAvailable:()=>!0}}});
window.AISystem6FindPathLoaded = true;

// Find Path's coordination surface (P4 pre-B/B6): the search-hit marker the
// Searcher keeps after a lookup is answered.
window.AISystem6FindPath = Object.freeze({
  markFindPathSearched,
});
})();
