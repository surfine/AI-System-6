// biome-ignore-all assist/source/organizeImports: imports stay in the order the windows moved, which is their module evaluation order in the bundle the contracts and parity probes checked; sorting would reorder that evaluation.
// The desk's TypeScript bundle (stack plan P3). Two kinds of thing live here:
//
//   Islands: Preact components the classic desk mounts inside its own windows
//   through mount()/paint(): props in, a handle with update() and destroy()
//   out. An island is a renderer, not a window: the window module keeps
//   ownership of data, gestures and persistence.
//
//   Windows moved whole into TypeScript (windows/*): state, gestures, commands
//   and views together. Each installs the names the classic desk calls it by.
//   The Outline is the first and the template for the rest; Section Drafts
//   is the example of a window whose state is the desk's, not its own
//   (internal/plans/P3-TS-WINDOW-TEMPLATE.md).
//
// The desk loads this bundle through its lazy loaders (app/core/config.js),
// after desk-runtime.js, which holds the one Preact runtime.

import { installDictionaryWindow } from "./windows/dictionary/window.ts";
import { installDocMapWindow } from "./windows/doc-map/window.ts";
import { installAboutThisMacWindow } from "./windows/about-this-mac/window.ts";
import { installFileInfoWindow } from "./windows/file-info/window.ts";
import { installMemoryCardsWindow } from "./windows/memory-cards/window.ts";
import { installFindFileWindow } from "./windows/find-file/window.ts";
import { installFindPathWindow } from "./windows/find-path/window.ts";
import { installOutlineWindow } from "./windows/outline/window.ts";
import { installPrintDirectoryWindow } from "./windows/print-directory/window.ts";
import { installQuestionSheetWindow } from "./windows/question-sheet/window.ts";
import { installRebuildFlowWindow } from "./windows/rebuild-flow/window.ts";
import { installSectionDraftsWindow } from "./windows/section-drafts/window.ts";
import { installSoundscapeWindow } from "./windows/soundscape/window.ts";
import { installThemeLabWindow } from "./windows/theme-lab/window.ts";
import { installTimeMachineWindow } from "./windows/time-machine/window.ts";
import { installTranslationPadWindow } from "./windows/translation-pad/window.ts";
import { installProjectPeekWindow } from "./windows/project-peek/window.ts";
import { installDiskPeekWindow } from "./windows/disk-peek/window.ts";
import { installChooserWindow } from "./windows/chooser/window.ts";
import { installKeyCapsWindow } from "./windows/key-caps/window.ts";
import { installSideAskPadWindow } from "./windows/side-ask-pad/window.ts";
import { installStickiesWindow } from "./windows/stickies/window.ts";
import { installControlStripWindow } from "./windows/control-strip/window.ts";
import { installClioCodeWindow } from "./windows/clio-code/window.ts";

declare global {
  interface Window {
    AISystem6DeskIslands?: Readonly<{
      installWritingRouteWindows: typeof installWritingRouteWindows;
      /** The Rebuild Flow window; it installs when Writing Flow loads (installWritingRouteWindows). */
      installRebuildFlowWindow: typeof installRebuildFlowWindow;
      /** The DocMap window; docmap.js calls this when its lazy module loads. */
      installDocMapWindow: typeof installDocMapWindow;
      /** The Time Machine window; time-machine.js calls this when its lazy module loads. */
      installTimeMachineWindow: typeof installTimeMachineWindow;
      /** The Print Directory window; print-directory.js calls this when its lazy module loads. */
      installPrintDirectoryWindow: typeof installPrintDirectoryWindow;
      /** The Find File window; desk-find.js calls this when its lazy module loads. */
      installFindFileWindow: typeof installFindFileWindow;
      /** The Searcher window; findpath.js calls this when its lazy module loads. */
      installFindPathWindow: typeof installFindPathWindow;
      /** The File Info window; finder-objects.js calls this when its lazy module loads. */
      installFileInfoWindow: typeof installFileInfoWindow;
      /** The Memory Cards accessory; memory-cards.js calls this when its lazy module loads. */
      installMemoryCardsWindow: typeof installMemoryCardsWindow;
      /** The About This Mac window; about-this-mac.js calls this when its lazy module loads. */
      installAboutThisMacWindow: typeof installAboutThisMacWindow;
      /** The Dictionary window; dictionary-help.js calls this when its lazy module loads. */
      installDictionaryWindow: typeof installDictionaryWindow;
      /** The Translation Pad window; translation-pad.js calls this when its lazy module loads. */
      installTranslationPadWindow: typeof installTranslationPadWindow;
      /** The Theme Lab window; theme-lab.js calls this when its lazy module loads. */
      installThemeLabWindow: typeof installThemeLabWindow;
      /** The Soundscape window; soundscape.js calls this when its lazy module loads. */
      installSoundscapeWindow: typeof installSoundscapeWindow;
      /** The Project Peek window; project-peek.js calls this when its lazy module loads. */
      installProjectPeekWindow: typeof installProjectPeekWindow;
      /** The Disk Peek window; disk-peek.js calls this when its lazy module loads. */
      installDiskPeekWindow: typeof installDiskPeekWindow;
      /** The Chooser window; chooser-book.js calls this when its lazy module loads. */
      installChooserWindow: typeof installChooserWindow;
      /** The SideAsk pad; sideask-pad.js calls this when its lazy module loads. */
      installSideAskPadWindow: typeof installSideAskPadWindow;
      /** The Stickies window; stickies.js calls this when its lazy module loads. */
      installStickiesWindow: typeof installStickiesWindow;
      /** The Control Strip; control-strip.js calls this when its lazy module loads. */
      installControlStripWindow: typeof installControlStripWindow;
      /** The Key Caps window; command-sheet.js calls this when its lazy module loads. */
      installKeyCapsWindow: typeof installKeyCapsWindow;
      /** The ClioCode window; code.js calls this when its lazy module loads. */
      installClioCodeWindow: typeof installClioCodeWindow;
    }>;
  }
}

// The writing-route windows that moved whole into TypeScript put the names the
// classic desk calls them by on window -- but only when the route itself loads
// (writing-flow.js calls this first thing). This bundle also loads alone, for
// an island (Disk Peek, the Project Hard Disk's empty note), and the desk's
// boot code asks `typeof <name> === "function"` to mean "the writing route is
// here". Installing at bundle load answers yes while the route's own
// functions are absent; with the Question Sheet window that made entering
// Writing Studio throw on a missing linkedManuscriptTitle (found by
// ime-outline, 2026-11-20).
export function installWritingRouteWindows(): void {
  installOutlineWindow();
  installSectionDraftsWindow();
  installQuestionSheetWindow();
  installRebuildFlowWindow();
}

window.AISystem6DeskIslands = Object.freeze({
  installWritingRouteWindows,
  installRebuildFlowWindow,
  installDocMapWindow,
  installTimeMachineWindow,
  installPrintDirectoryWindow,
  installFindFileWindow,
  installFindPathWindow,
  installFileInfoWindow,
  installMemoryCardsWindow,
  installAboutThisMacWindow,
  installDictionaryWindow,
  installTranslationPadWindow,
  installThemeLabWindow,
  installSoundscapeWindow,
  installProjectPeekWindow,
  installDiskPeekWindow,
  installChooserWindow,
  installSideAskPadWindow,
  installKeyCapsWindow,
  installStickiesWindow,
  installControlStripWindow,
  installClioCodeWindow,
});

window.AISystem6DeskIslandsLoaded = true;
