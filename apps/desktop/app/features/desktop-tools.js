// @ts-check
// Feature module: desktop-tools.

// Loaded before app.js as a classic script; shares the AI System 6 global scope.



// Calculator, Writing Bell and Puzzle are TypeScript now
// (packages/desk-islands/src/windows/{calculator,writing-bell,puzzle}/
// window.ts), built into the lazy bundle app/islands/desk-small-windows.js.
// Their window records ensure that bundle before an open, so each mount is
// named inside an arrow and resolved when the window opens; only the
// application registrations below stay classic.

window.AISystem6Runtime?.registerApplication({id:"calculator",windowName:"calculator",mount:()=>mountCalculatorRuntime(),restore:()=>mountCalculatorRuntime(),commands:{"open-calculator":{handler:()=>window.AISystem6WindowManager.openWindow("calculator"),isAvailable:()=>!0}}});

window.AISystem6Runtime?.registerApplication({id:"puzzle",windowName:"puzzle",mount:()=>mountPuzzleRuntime(),restore:()=>mountPuzzleRuntime(),commands:{"open-puzzle":{handler:()=>window.AISystem6WindowManager.openWindow("puzzle"),isAvailable:()=>!0}}});

window.AISystem6Runtime?.registerApplication({id:"writingBell",windowName:"writingBell",mount:()=>mountWritingBellRuntime(),restore:()=>mountWritingBellRuntime(),commands:{"open-writing-bell":{handler:()=>window.AISystem6WindowManager.openWindow("writingBell"),isAvailable:()=>!0}}});
