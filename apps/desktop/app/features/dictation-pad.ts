// @ts-check
import {
  cleanTranscript,
  clearDictationTranscript,
  currentDictationSession,
  dictationCleanOrCancel,
  mountDictationPad,
  renderDictation,
  sendTranscript,
  shapeDictationTranscript,
  startDictation,
  stopDictation,
  updateDictationTranscriptButtons,
} from "../windows/windows/dictation/window.ts";
import type { DictationCleanOptions } from "../windows/windows/dictation/model.ts";

// Feature module: dictation-pad — the Dictation Pad window.
//
// Lazy on purpose. The field-targeting service in dictation.js is what the desk
// needs at boot; this is the long-dump surface for when there is no field to
// speak into, and it costs nothing until the window is opened.
//
// The window itself is TypeScript: apps/desktop/app/windows/windows/dictation/
// (the session mirror, the commands, the preferences and the wiring). This
// module is the installer: it publishes the namespace the rest of the desk
// reaches the pad by, and mounts the pad. The speech engine other windows use
// stays in dictation.js.
//
// Every entry point into this half goes through withDictationPad() in the
// service, because a bare reference to one of these functions resolves at boot
// and takes the whole action registry down with it.

window.AISystem6DictationPadLoaded = true;
window.AISystem6DictationPad = {
  render: () => renderDictation(),
  mount: () => mountDictationPad(),
  session: () => currentDictationSession(),
  updateDictationTranscriptButtons,
  startDictation,
  stopDictation: (origin?: unknown) => stopDictation(origin as string | undefined),
  clearDictationTranscript,
  shapeDictationTranscript,
  cleanTranscript: (options?: unknown) => cleanTranscript(options as DictationCleanOptions | undefined),
  dictationCleanOrCancel,
  sendTranscript,
};

// The window is in index.html from boot; this file is what arrives when it is
// first used. Wiring here — not in the boot half — is what keeps the pad lazy
// while still connecting its own controls.
mountDictationPad();
