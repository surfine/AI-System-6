// @ts-check
// Feature module: soundscape.

// Loaded on demand as a classic script; shares the AI System 6 global scope.
//
// The Soundscape window itself is TypeScript: packages/desk-islands/src/windows/
// soundscape/window.ts, in the lazy islands bundle. This module is the
// installer and the application registration. Its loader
// (window.AISystem6LazyLoader.ensureSoundscapeModule) brings the islands bundle in first, so the installer
// exists when this module loads (template §2).
//
// The window's static markup (#soundscape-*) stays in index.html: the window
// reads and writes those cells but never builds, re-keys or replaces them, the
// same choice the Dictionary and Translation Pad windows made.
//
// What stays classic here is what the desk reaches before the window opens: the
// command names the menu marks and checks, and their availability gate, which
// reads only the installed API and the active window. The application record is
// registered here, as it was when the whole module was the window.
(function initSoundscapeFeature() {
  "use strict";

  if (window.AISystem6DeskIslands?.installSoundscapeWindow) {
    window.AISystem6DeskIslands.installSoundscapeWindow();
  }

  const SOUNDSCAPE_COMMAND_NAMES = [
    "soundscape-choose-local",
    "soundscape-gamdl-download",
    "soundscape-save-moment",
    "soundscape-toggle-play",
    "soundscape-previous",
    "soundscape-next",
    "soundscape-shuffle",
    "soundscape-repeat",
    "soundscape-shuffle-on",
    "soundscape-shuffle-off",
    "soundscape-shuffle-songs",
    "soundscape-shuffle-albums",
    "soundscape-shuffle-groupings",
    "soundscape-repeat-off",
    "soundscape-repeat-all",
    "soundscape-repeat-one",
    "soundscape-reset-style",
    "soundscape-link-project",
  ];

  /**
   * @param {any} [action]
   * @returns {any}
   */
  function soundscapeCommandAvailable(action) {
    if (action === "open-soundscape") return true;
    const activeWindow = document.querySelector(".window.is-active");
    if (/** @type {any} */ (activeWindow)?.dataset.window !== "soundscape") return false;
    if (action === "soundscape-save-moment") {
      return !!window.AISystem6Soundscape?.canSaveMoment?.();
    }
    if (action === "soundscape-link-project") {
      return !!window.AISystem6Soundscape?.canLinkProject?.();
    }
    if (
      ["soundscape-choose-local", "soundscape-gamdl-download", "soundscape-reset-style"]
        .includes(action)
    ) {
      return true;
    }
    return !!window.AISystem6Soundscape?.hasQueue?.();
  }

  window.AISystem6Runtime?.registerApplication({
    id: "soundscape",
    windowName: "soundscape",
    mount: () => window.AISystem6Soundscape?.attach?.(),
    restore: () => window.AISystem6Soundscape?.attach?.(),
    commands: Object.fromEntries(
      ["open-soundscape", ...SOUNDSCAPE_COMMAND_NAMES].map((/** @type {any} */ action) => {
        const command = action === "open-soundscape"
          ? () => window.AISystem6WindowManager.openWindow("soundscape")
          : () => window.AISystem6Soundscape?.runMenuCommand?.(action.slice("soundscape-".length));
        return [action, {
          handler: command,
          isAvailable: () => soundscapeCommandAvailable(action),
        }];
      })
    ),
  });
  window.AISystem6SoundscapeLoaded = true;
})();
