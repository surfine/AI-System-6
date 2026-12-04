// The Dictation Pad window (app/windows/windows/dictation) as a script a raw
// vm test can run. The pad used to be one classic file whose private names a
// contract could reach by running it at the top level; the window is an ES
// module now, so this entry puts its exports on the vm's global object, as the
// classic script's top-level names were, and the lazy module
// (app/features/dictation-pad.js) then runs on top of them unchanged. Desk
// names the window imports (the DOM handles, tr, paintDeskIsland, the
// dictation service) are read from the vm's global scope, where the contract
// puts its stand-ins.
import * as pad from "../../apps/desktop/app/windows/windows/dictation/window.ts";

export function bootWindow() {
  Object.assign(globalThis, pad);
}
