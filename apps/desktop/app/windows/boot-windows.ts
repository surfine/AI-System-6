// The windows boot itself opens (R1, 2026-12-02): About (the first visit's
// front door), Page Setup and the finishing receipt (the print module restores
// Page Setup while the desk state loads) and the Alarm Clock. They used to
// come with desk-islands.js, the whole islands bundle, which a slow phone then
// downloaded before the desk could appear. The desk's boot loaders
// (app/core/config.js) load this file instead; the islands bundle stays lazy.
// It also carries the island mounts (island-mounts.ts) the desk paints its
// labels and empty notes through.
import { installIslandMounts } from "./island-mounts.ts";
import { installAboutWindow } from "./windows/about/window.ts";
import { installAlarmClockWindow } from "./windows/alarm-clock/window.ts";
import { installFinishingReceiptWindow } from "./windows/finishing-receipt/window.ts";
import { installPageSetupWindow } from "./windows/page-setup/window.ts";

installIslandMounts();

window.AISystem6DeskBootWindows = Object.freeze({
  installAboutWindow,
  installPageSetupWindow,
  installAlarmClockWindow,
  installFinishingReceiptWindow,
});
