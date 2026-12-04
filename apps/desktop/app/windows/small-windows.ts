// biome-ignore-all assist/source/organizeImports: imports stay in the order the windows moved, which is their install order.
// The small windows' lazy bundle (owner ruling 3, 2026-11-27): Calculator,
// Writing Bell, Puzzle, Note Pad, Clipboard, Project Info and the Notification
// Center. They used to ride the boot bundle (desk-accessories.js and
// desk-note-pad.js); now app/core/config.js loads this one file through
// ensureDeskSmallWindowsModule, either when one of the seven opens (the window
// registry's lazy.ensure) or when the desk goes idle after boot, so a first
// open normally finds the names already installed.
//
// It installs every window's names at evaluation, exactly as the two eager
// bundles did. What the desk restored before this file arrived waits in
// window.AISystem6SmallWindowsPending (core/persistence-status.js): the bell
// and the puzzle each own a restore that normalises and paints, so the saved
// records are handed to them here, once, and the hold is dropped.

import { installCalculatorWindow } from "./windows/calculator/window.ts";
import { installWritingBellWindow, restoreWritingBellState } from "./windows/writing-bell/window.ts";
import { installPuzzleWindow, restorePuzzleState } from "./windows/puzzle/window.ts";
import { installNotificationCenterWindow } from "./windows/notification-center/window.ts";
import { installProjectInfoWindow } from "./windows/project-info/window.ts";
import { installNotePadWindow } from "./windows/note-pad/window.ts";
import { installClipboardWindow } from "./windows/clipboard/window.ts";

installCalculatorWindow();
installWritingBellWindow();
installPuzzleWindow();
installNotificationCenterWindow();
installProjectInfoWindow();
installNotePadWindow();
installClipboardWindow();

const pending = window.AISystem6SmallWindowsPending;
if (pending) {
  window.AISystem6SmallWindowsPending = undefined;
  restoreWritingBellState(pending.writingBell as Parameters<typeof restoreWritingBellState>[0]);
  restorePuzzleState((pending.puzzle as { tiles?: unknown; moves?: unknown } | undefined) || {});
}

window.AISystem6DeskSmallWindowsLoaded = true;
