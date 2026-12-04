// @ts-check
// Feature module: soundscape.

// Loaded on demand as a classic script; shares the AI System 6 global scope.
//
// The Soundscape window itself is TypeScript: apps/desktop/app/windows/windows/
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

  // Menu command id -> the player's own command name.
  const SOUNDSCAPE_MENU_COMMANDS = {
    "soundscape-choose-local": "choose-local",
    "soundscape-gamdl-download": "gamdl-download",
    "soundscape-save-moment": "save-moment",
    "soundscape-toggle-play": "toggle-play",
    "soundscape-previous": "previous",
    "soundscape-next": "next",
    "soundscape-shuffle": "shuffle",
    "soundscape-repeat": "repeat",
    "soundscape-shuffle-on": "shuffle-on",
    "soundscape-shuffle-off": "shuffle-off",
    "soundscape-shuffle-songs": "shuffle-songs",
    "soundscape-shuffle-albums": "shuffle-albums",
    "soundscape-shuffle-groupings": "shuffle-groupings",
    "soundscape-repeat-off": "repeat-off",
    "soundscape-repeat-all": "repeat-all",
    "soundscape-repeat-one": "repeat-one",
    "soundscape-reset-style": "reset-style",
    "soundscape-link-project": "link-project",
  };

  function soundscapeCommandAvailable(action: string): boolean {
    if (action === "open-soundscape") return true;
    const activeWindow = (document.querySelector(".window.is-active") as HTMLElement | null);
    if (activeWindow?.dataset.window !== "soundscape") return false;
    if (action === "soundscape-save-moment") {
      return !!window.AISystem6Soundscape?.canSaveMoment?.();
    }
    if (action === "soundscape-link-project") {
      return !!window.AISystem6Soundscape?.canLinkProject?.();
    }
    if (
      action &&
      ["soundscape-choose-local", "soundscape-gamdl-download", "soundscape-reset-style"]
        .includes(action)
    ) {
      return true;
    }
    return !!window.AISystem6Soundscape?.hasQueue?.();
  }

  // The window is the extracted app's (app-admissions.js owns open-soundscape);
  // the player and the commands the desk's Soundscape menu sends stay here.
  Object.entries(SOUNDSCAPE_MENU_COMMANDS).forEach(([action, command]) => {
    window.AISystem6Runtime?.registerCommand?.(action, {
      handler: () => window.AISystem6Soundscape?.runMenuCommand?.(command),
      isAvailable: () => soundscapeCommandAvailable(action),
    });
  });

  window.AISystem6SoundscapeLoaded = true;
})();
