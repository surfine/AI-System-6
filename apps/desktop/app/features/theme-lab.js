// @ts-check
// Lazy feature module: theme-lab.

// Loaded on demand as a classic script; shares the AI System 6 global scope.
//
// The Theme Lab window itself is TypeScript: packages/desk-islands/src/windows/
// theme-lab/window.ts, in the lazy islands bundle. This module is the installer
// and the application registration. Its loader (window.AISystem6LazyLoader.ensureThemeLabModule) brings
// the islands bundle in first, so the installer exists when this module loads
// (template §2); the window still builds its own markup and installs its names
// at exactly the moment the classic module did.
//
// What stays classic is what is shared: the theme registry and the appearance
// pipeline the lab previews through (applyTheme, the committed-theme boundary),
// the authoring table, the icon painter, the window shell and the runtime
// application record below. Closing the Lab restores the committed Appearance
// through window.AISystem6ThemeLab.cleanup().

if (window.AISystem6DeskIslands?.installThemeLabWindow) {
  window.AISystem6DeskIslands.installThemeLabWindow();
}

window.AISystem6Runtime?.registerApplication({id:"themeLab",windowName:"themeLab",mount:()=>window.AISystem6ThemeLab?.attach?.(),restore:()=>window.AISystem6ThemeLab?.restore?.(),commands:{"open-theme-lab":{handler:()=>window.AISystem6WindowManager.openWindow("themeLab"),isAvailable:()=>!0}}});
window.AISystem6ThemeLabLoaded = true;
