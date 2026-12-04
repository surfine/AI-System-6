// @ts-check
// Lazy feature module: translation-pad.

// Loaded on demand as a classic script; shares the AI System 6 global scope.
//
// The pad itself is TypeScript: apps/desktop/app/windows/windows/translation-pad/
// window.ts, in the lazy islands bundle. This module is the installer and the
// application registration. Its loader (window.AISystem6LazyLoader.ensureTranslationPadModule) brings the
// islands bundle in first, so the installer exists when this module loads
// (template §2).
//
// The pad's two textareas (#translation-pad-source / #translation-pad-result)
// are static index.html markup: the window reads and sets their values,
// selection and focus, but never renders, re-keys or replaces them (IME ruling
// 2026-11-17).

import { openTranslationPad } from "../windows/windows/translation-pad/window.ts";
if (window.AISystem6DeskIslands?.installTranslationPadWindow) {
  window.AISystem6DeskIslands.installTranslationPadWindow();
}

window.AISystem6Runtime?.registerApplication({id:"translationPad",windowName:"translationPad",mount:mountTranslationPadRuntime,restore:()=>mountTranslationPadRuntime(),commands:{"open-translation-pad":{handler:()=>openTranslationPad(),isAvailable:()=>!0}}});
