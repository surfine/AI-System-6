// @ts-check
// Lazy feature module: the SideAsk pad's installer and application registration.
//
// The pad is TypeScript: apps/desktop/app/windows/windows/side-ask-pad/window.ts,
// in the lazy islands bundle. This module is lazy too, so the pad installs here,
// when the module loads (template §2); its loader brings the islands bundle in
// first. The window builds itself through the shared application shell.

import { ensureApplicationShell } from "../../app.ts";

if (window.AISystem6DeskIslands?.installSideAskPadWindow) {
  window.AISystem6DeskIslands.installSideAskPadWindow();
}

// Each isAvailable below mirrors the .disabled logic syncSideAskPad() already
// applies to the same button, straight from the DOM (see line ~140). Before
// this, the registry said every one of these was always available while the
// real button sat disabled -- a mouse click could never reach the handler's
// own silent early return, but a keyboard shortcut or this repo's own control
// census, which dispatches by action id rather than by clicking the pixel,
// could and did.
window.AISystem6Runtime?.registerApplication({id:"sideAskPad",windowName:"sideAskPad",mount:async()=>{if(typeof ensureApplicationShell==="function")await ensureApplicationShell().catch(()=>{});return sideAskPad();},restore:async()=>{if(typeof ensureApplicationShell==="function")await ensureApplicationShell().catch(()=>{});return sideAskPad();},commands:{"open-sideask-pad":{handler:()=>openSideAskPad(),isAvailable:()=>!0},"sideask-pad-ask":{handler:()=>askSideAskPad(),isAvailable:()=>sideAskPadAskAvailable()},"sideask-pad-clear":{handler:()=>clearSideAskPad(),isAvailable:()=>sideAskPadClearAvailable()},"sideask-pad-promote":{handler:()=>promoteSideAskPad(),isAvailable:()=>sideAskPadPromoteAvailable()},"sideask-pad-interview":{handler:()=>interviewQuestionSheet(),isAvailable:()=>sideAskPadInterviewAvailable()}}});

window.AISystem6SideAskPadLoaded = true;
