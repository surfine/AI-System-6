// The Notification Center window, whole: its summary, its list of desk-wide
// system messages (state, time, the button that goes back to where a message
// points), and the unread count its title-bar button shows.
//
// The window's markup stays in index.html: this window writes its summary,
// draws the list (a Preact view, view.tsx, in #notification-center-list) and
// clears the unread marker when the list is drawn. What stays classic is the
// notification channel itself (push, persist, restore, the button label and
// the way back), because every window pushes through it.
//
// It rides the lazy small-windows bundle (app/windows/small-windows.js,
// owner ruling 3, 2026-11-27). Every caller of the renderer guards on typeof:
// until the bundle loads the window cannot be on screen, and its record draws
// the list on open.

import { h } from "preact";
import { systemNotifications, assignUnreadSystemNotifications, notificationCenterListEl, notificationCenterSummaryEl, } from "../../../../app.ts";
import { tr } from "../../../core/config.ts";
import {
  formatNotificationTime,
  notificationStateLabel,
  openSystemNotification,
  renderSystemNotificationActionLabel,
  renderSystemNotificationText,
  syncNotificationClearControl,
  updateNotificationIndicator,
} from "../../../core/persistence-status.ts";
import { drawInto } from "../../slot.ts";
import { NotificationListView, type NotificationRow } from "./view.tsx";

function renderNotificationCenter(): void {
  if (!notificationCenterListEl) return;
  assignUnreadSystemNotifications(0);
  updateNotificationIndicator();

  if (notificationCenterSummaryEl) {
    notificationCenterSummaryEl.textContent = systemNotifications.length
      ? tr("notifications_count", systemNotifications.length)
      : tr("notifications_empty");
  }

  syncNotificationClearControl();

  // Every string is resolved here, through the desk's renderers, at draw time:
  // a keyed message reads in the current language.
  const rows: NotificationRow[] = systemNotifications.map((item) => {
    const state = notificationStateLabel(item.state);
    const time = formatNotificationTime(item.createdAt);
    return {
      id: item.id,
      state: item.state || "",
      message: renderSystemNotificationText(item),
      meta: state ? `${state} · ${time}` : time,
      action: item.windowName || item.actionId ? renderSystemNotificationActionLabel(item) : null,
    };
  });
  drawInto(
    notificationCenterListEl,
    "notification-center",
    h(NotificationListView, { rows, emptyText: tr("notifications_empty_detail"), onOpen: openSystemNotification }),
  );
}

const notificationCenterWindow = { renderNotificationCenter } as const;

export function installNotificationCenterWindow(): void {
  Object.assign(window, notificationCenterWindow);
}
