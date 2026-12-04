// @ts-check
// Lazy feature module: Alarm Clock desk accessory.
//
// The clock is TypeScript: apps/desktop/app/windows/windows/alarm-clock/
// window.ts, in the lazy islands bundle. This module is lazy too, so the
// accessory installs here, when the module loads (template §2); its loader
// brings the islands bundle in first. Boot loads this module in one step and
// calls initializeAlarmClock() in the next, so the installed name is what runs.

if (window.AISystem6DeskBootWindows?.installAlarmClockWindow) {
  window.AISystem6DeskBootWindows.installAlarmClockWindow();
}

window.AISystem6Runtime?.registerApplication({id:"alarmClock",windowName:"alarmClock",mount:()=>initializeAlarmClock(),restore:()=>initializeAlarmClock(),commands:{"open-alarm-clock":{handler:()=>window.AISystem6WindowManager.openWindow("alarmClock"),isAvailable:()=>!0}}});
