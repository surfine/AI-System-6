// @ts-check
// Feature module: dictionary-help.

// Lazy classic script; shares the AI System 6 global scope. Loaded through
// window.AISystem6LazyLoader.ensureDictionaryHelpModule() when the Dictionary or System Help window opens,
// when the selection popover asks for a word, or when a System Help action runs.
//
// The Dictionary / System Help window itself is TypeScript:
// apps/desktop/app/windows/windows/dictionary/window.ts, in the lazy islands
// bundle. This module is lazy too, so the window installs here, when the module
// loads (template §2); its loader brings the islands bundle in first so the
// installer exists. The system dictionary data (systemDictionaryEntries,
// ensureSystemDictionaryData) stays in app.js because other boot modules load
// and read it, selectedSystemHelpGroup stays there because wireup.js writes it,
// and selectedSystemHelpEntryId stays there because the command registered
// below reads it.

import { selectedSystemHelpEntryId } from "../../app.ts";

if (window.AISystem6DeskIslands?.installDictionaryWindow) {
  window.AISystem6DeskIslands.installDictionaryWindow();
}

window.AISystem6Runtime?.registerApplication({id:"dictionary",windowName:"dictionary",mount:()=>renderDictionaryWords(),restore:()=>renderDictionaryWords(),commands:{"open-dictionary":{handler:()=>window.AISystem6WindowManager.openWindow("dictionary"),isAvailable:()=>!0},"open-system-help":{handler:()=>openSystemHelpEntry(selectedSystemHelpEntryId||"system-help"),isAvailable:()=>!0}}});
window.AISystem6DictionaryHelpLoaded = true;
