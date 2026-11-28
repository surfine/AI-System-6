// @ts-check
// Lazy feature module: Memory Cards desk accessory.
//
// The game is TypeScript: packages/desk-islands/src/windows/memory-cards/
// window.ts, in the lazy islands bundle. This module is lazy too, so the game
// installs here, when the module loads (template §2); its loader brings the
// islands bundle in first. The five names the desk stubs are installed with it.

if (window.AISystem6DeskIslands?.installMemoryCardsWindow) {
  window.AISystem6DeskIslands.installMemoryCardsWindow();
}

window.AISystem6Runtime?.registerApplication({id:"memoryCards",windowName:"memoryCards",mount:mountMemoryCardsRuntime,restore:()=>mountMemoryCardsRuntime(),commands:{"open-memory-cards":{handler:()=>window.AISystem6WindowManager.openWindow("memoryCards"),isAvailable:()=>!0}}});
