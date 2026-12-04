// @ts-check
// First-party Control Strip module descriptors.
//
// This file is the single source for the eleven built-in modules. It installs
// window.AISystem6ControlStripModules (a frozen descriptor list) that both the
// Control Strip shell and the Control Strip Modules Finder folder consume.
// Nothing here executes third-party code: the registry only accepts trusted
// first-party descriptors, and the folder is a visible system object, not an
// importer of classic CSM binaries or user scripts.
//
// Descriptor shape:
//   id, labelKey, icon(state) -> icon id, finderIcon, defaultOrder,
//   defaultEnabled, state() -> {state, detail, source, ...}, subscribe?,
//   menu() or shared renderMenu(popover), menuClass?, gauge?, ensureRuntime?, openOwner?,
//   renderIcon?, dispose?
// `state` keeps the existing three-state honesty contract: unknown means "no
// real source yet" and the shell renders no slot for it.

import { applyTheme, cloudConfig, cloudCredentialReady, getCurrentTheme, getLocalModelDisplayName, unreadSystemNotifications, writingBellRunning } from "../../app.ts";
import { balloonHelpEnabled, setBalloonHelpEnabled } from "../core/balloon-help.ts";
import { isLocalModelIndicatorReady } from "../core/chat-messages.ts";
import { hasHeldPlace, heldPlaceAgo, heldPlaceResumeLabel, heldPlaceWhere } from "../core/held-place.ts";
import { isMultiFinderMode, setFinderEnvironment } from "../core/multi-finder.ts";
import { getActionAvailability } from "../core/window-manager.ts";
import { formatSystemClockTime, subscribeSystemClock } from "../core/persistence-status.ts";
import { getActiveProject, renderProjectSwitcher } from "./project-disk.ts";
import { tr } from "../core/config.ts";

window.AISystem6ControlStripModulesLoaded = true;

export function controlStripCurrentModelStatus() {
  let ready = false;
  let name = "";
  let mode = "";
  if (typeof cloudConfig !== "undefined"
    && cloudConfig?.active
    && cloudConfig?.provider
    && cloudConfig?.model
    && typeof cloudCredentialReady === "function"
    && cloudCredentialReady()) {
    ready = true;
    name = cloudConfig.model;
    mode = "cloud";
  } else if (typeof isLocalModelIndicatorReady === "function" && isLocalModelIndicatorReady()) {
    ready = true;
    name = typeof getLocalModelDisplayName === "function"
      ? getLocalModelDisplayName()
      : tr("local_model");
    mode = "local";
  }
  return { ready, name, mode };
}

export function controlStripVolumeSnapshot() {
  return typeof window.AISystem6Soundscape?.getVolumeSnapshot === "function"
    ? window.AISystem6Soundscape.getVolumeSnapshot()
    : null;
}

export function controlStripPlayerSnapshot() {
  return typeof window.AISystem6Soundscape?.getPlayerSnapshot === "function"
    ? window.AISystem6Soundscape.getPlayerSnapshot()
    : null;
}

/** The Soundscape player snapshot as the menus read it (desk-globals types it loosely).
 */
type ControlStripPlayerSnapshot={ source?: unknown; currentTitle?: string; isPlaying?: boolean; shuffle?: unknown; repeat?: unknown; };
/** One row of a module's menu, as the Control Strip shell draws it.
 */
export type ControlStripMenuItem=
  | { type: "label" | "section-label"; label: string; }
  | { type: "separator"; }
  | { type: "action"; label: string; run: () => unknown; checked?: boolean; disabled?: boolean; };
/** A control-strip module's tile state, as far as the icon and gauge hooks read it.
 */
export type ControlStripTileState={ state?: string; isPlaying?: boolean; playing?: boolean; level?: number; };
export function controlStripVolumeLevel() {
  const snap = controlStripVolumeSnapshot();
  if (!snap) return -1;
  if (snap.muted) return 0;
  return Math.max(0, Math.min(7, Math.round((Number(snap.volume) || 0) / 100 * 7)));
}

export function controlStripEnsureSoundscapeRuntime() {
  if (typeof window.AISystem6LazyLoader.ensureSoundscapeModule !== "function") return Promise.resolve(true);
  return window.AISystem6LazyLoader.ensureSoundscapeModule().then(() => window.AISystem6Soundscape?.ensureRuntime?.());
}

export function controlStripSubscribeSoundscape(listener: () => void) {
  if (typeof window.AISystem6Soundscape?.subscribePlayer === "function") {
    return window.AISystem6Soundscape.subscribePlayer(listener);
  }
  // The adapter is lazy; null tells the shell the subscription is not live
  // yet, so it re-attaches once the Soundscape runtime is actually loaded.
  return null;
}

export function controlStripSubscribeClock(listener: () => void) {
  // The desk already ticks its clock once per displayed minute; a second,
  // one-second hand here refreshed the same minute sixty times over for one
  // tile. Subscribe to the real clock, and keep the old interval only as a
  // fallback for a page that loaded without the clock module.
  if (typeof subscribeSystemClock === "function") return subscribeSystemClock(listener);
  const timer = window.setInterval(listener, 1000);
  return () => window.clearInterval(timer);
}

export function controlStripSubscribeNotifications(listener: () => void) {
  const indicator = document.querySelector("#notification-center-button");
  if (!indicator || typeof MutationObserver === "undefined") return null;
  const observer = new MutationObserver(listener);
  observer.observe(indicator, { attributes: true, childList: true, subtree: true });
  return () => observer.disconnect();
}

// Whether the desk would actually run a command right now, read from the one
// map the menu rows already use. Mirroring the conditions here would let the
// tile offer a command the menu knows is unavailable.
export function controlStripActionAvailable(action: string) {
  if (typeof getActionAvailability !== "function") return true;
  return getActionAvailability()[action] !== false;
}

export function controlStripSoundscapeSourceLabel(source: unknown) {
  if (source === "system") return tr("soundscape_system_source");
  if (source === "local") return tr("soundscape_local_source");
  return tr("soundscape_no_source");
}

export const controlStripBuiltinModules = Object.freeze([
  {
    id: "soundscape",
    labelKey: "control_strip_soundscape",
    icon: (state: ControlStripTileState) => (state.isPlaying ? "pause" : "play"),
    finderIcon: "soundscape",
    miniPlayer: true,
    defaultOrder: 0,
    defaultEnabled: true,
    openOwner: "soundscape",
    ensureRuntime: controlStripEnsureSoundscapeRuntime,
    subscribe: controlStripSubscribeSoundscape,
    state: () => {
      if (!window.AISystem6SoundscapeLoaded) return { state: "unknown", detail: "", source: "soundscape" };
      const snap = window.AISystem6Soundscape?.getPlayerSnapshot?.() || null;
      if (!snap || snap.source === "none" || !snap.currentTitle) {
        return { state: "unknown", detail: "", source: "soundscape" };
      }
      return {
        state: "ready",
        detail: snap.currentTitle,
        source: snap.source,
        isPlaying: snap.isPlaying === true,
      };
    },
    menu: () => {
      const snap: ControlStripPlayerSnapshot = (window.AISystem6Soundscape?.getPlayerSnapshot?.() as ControlStripPlayerSnapshot | undefined) || { source: "none" };
      const volume = controlStripVolumeSnapshot();
      const items: ControlStripMenuItem[] = [];
      items.push({
        type: "label",
        label: snap.currentTitle || tr("control_strip_soundscape_no_track"),
      });
      items.push({ type: "label", label: controlStripSoundscapeSourceLabel(snap.source) });
      items.push({ type: "separator" });
      items.push({
        type: "action",
        label: tr("control_strip_soundscape_previous"),
        run: () => window.AISystem6Soundscape?.runMenuCommand?.("previous"),
      });
      items.push({
        type: "action",
        label: tr(snap.isPlaying ? "control_strip_soundscape_pause" : "control_strip_soundscape_play"),
        run: () => window.AISystem6Soundscape?.runMenuCommand?.("toggle-play"),
      });
      items.push({
        type: "action",
        label: tr("control_strip_soundscape_next"),
        run: () => window.AISystem6Soundscape?.runMenuCommand?.("next"),
      });
      items.push({ type: "separator" });
      items.push({
        type: "action",
        label: tr("control_strip_soundscape_shuffle"),
        checked: snap.shuffle === true,
        run: () => window.AISystem6Soundscape?.runMenuCommand?.("shuffle"),
      });
      items.push({
        type: "action",
        label: tr("control_strip_soundscape_repeat"),
        checked: snap.repeat !== undefined && snap.repeat !== "off",
        run: () => window.AISystem6Soundscape?.runMenuCommand?.("repeat"),
      });
      items.push({
        type: "action",
        label: tr("control_strip_soundscape_mute"),
        checked: volume?.muted === true,
        run: () => window.AISystem6Soundscape?.runMenuCommand?.("toggle-mute"),
      });
      items.push({ type: "separator" });
      items.push({ type: "action", label: tr("control_strip_open_soundscape"), run: () => window.AISystem6WindowManager.openWindow("soundscape") });
      return items;
    },
  },
  {
    id: "projectDisk",
    labelKey: "control_strip_project_disk",
    icon: () => "projectDisk",
    finderIcon: "projectDisk",
    defaultOrder: 1,
    defaultEnabled: true,
    openOwner: "projects",
    menuClass: "project-switcher-popover",
    state: () => {
      const project = typeof getActiveProject === "function" ? getActiveProject() : null;
      return project
        ? { state: "ready", detail: project.name, source: "project-disk" }
        : { state: "unknown", detail: "", source: "project-disk" };
    },
    renderMenu: (popover: HTMLElement) => renderProjectSwitcher(popover),
  },
  {
    id: "model",
    labelKey: "control_strip_model",
    icon: (state: ControlStripTileState) => (state.state === "ready" ? "cloudModel" : "cloudModelOff"),
    finderIcon: "cloudModel",
    defaultOrder: 2,
    defaultEnabled: true,
    openOwner: "control",
    menuClass: "cloud-model-popover",
    state: () => {
      const status = controlStripCurrentModelStatus();
      return status.ready
        ? { state: "ready", detail: status.name, source: "model-config", mode: status.mode }
        : { state: "idle", detail: tr("control_strip_model_not_ready"), source: "model-config" };
    },
    renderMenu: (popover: HTMLElement) => window.renderCloudModelPopover?.(popover),
  },
  {
    id: "writingBell",
    labelKey: "control_strip_writing_bell",
    icon: () => "writingBell",
    finderIcon: "writingBell",
    defaultOrder: 3,
    defaultEnabled: true,
    openOwner: "writingBell",
    state: () => {
      if (typeof writingBellRunning === "undefined") return { state: "unknown", detail: "", source: "writing-bell" };
      return {
        state: "ready",
        detail: writingBellRunning ? tr("bell_running", writingBellModeLabel()) : tr("bell_ready"),
        source: "writing-bell",
      };
    },
    menu: () => [
      {
        type: "action",
        label: tr("control_strip_writing_bell_on"),
        checked: writingBellRunning === true,
        run: () => startWritingBell(),
      },
      {
        type: "action",
        label: tr("control_strip_writing_bell_off"),
        checked: writingBellRunning !== true,
        run: () => pauseWritingBell(),
      },
    ],
  },
  {
    // The classic strip carried the display's own settings. Appearance is this
    // desk's equivalent — a setting you flip often — and today it is buried in
    // the Special menu.
    id: "appearance",
    labelKey: "control_strip_desk_appearance",
    icon: () => "control",
    finderIcon: "control",
    defaultOrder: 4,
    defaultEnabled: true,
    openOwner: "control",
    state: () => {
      if (typeof getCurrentTheme !== "function") {
        return { state: "unknown", detail: "", source: "appearance" };
      }
      const theme = window.AISystem6Theme?.getTheme?.(String(getCurrentTheme()));
      return {
        state: "ready",
        detail: tr((theme?.labelKey || "theme_classic") as string),
        source: "appearance",
      };
    },
    menu: () => (window.AISystem6Theme?.getReleaseReadyThemes?.() || window.AISystem6Theme?.themes || []).map((theme) => ({
      type: "action",
      label: tr(theme.labelKey),
      checked: theme.id === getCurrentTheme(),
      run: () => applyTheme(theme.id),
    })),
  },
  {
    id: "balloonHelp",
    labelKey: "control_strip_balloon_help",
    icon: () => "stripBalloonHelp",
    finderIcon: "stripBalloonHelp",
    defaultOrder: 5,
    defaultEnabled: true,
    openOwner: "systemHelp",
    state: () => {
      if (typeof balloonHelpEnabled === "undefined") {
        return { state: "unknown", detail: "", source: "balloon-help" };
      }
      return {
        state: "ready",
        detail: tr(balloonHelpEnabled ? "control_strip_balloon_help_on" : "control_strip_balloon_help_off"),
        source: "balloon-help",
      };
    },
    menu: () => [
      {
        type: "action",
        label: tr("control_strip_balloon_help_on"),
        checked: balloonHelpEnabled === true,
        run: () => setBalloonHelpEnabled(true),
      },
      {
        type: "action",
        label: tr("control_strip_balloon_help_off"),
        checked: balloonHelpEnabled !== true,
        run: () => setBalloonHelpEnabled(false),
      },
    ],
  },
  {
    // The classic strip carried an AppleCD Audio Player: it named the track
    // and gave you the transport, right there. This is that module, for the
    // only sound this desk actually owns.
    //
    // It replaces an App Volume module, which was already careful about whose
    // sound it moved — the label and its balloon both said "not the Mac's
    // system volume". What it could not say was whether anything was actually
    // sounding: a strip that only reports how loud the desk could be tells you
    // nothing when the desk is silent. The level lives on below. When nothing
    // is loaded the state stays unknown and the shell renders no slot at all,
    // so a silent desk still shows no player.
    id: "nowPlaying",
    labelKey: "control_strip_now_playing",
    icon: (state: ControlStripTileState) => (state.playing ? "play" : "speaker"),
    finderIcon: "soundscape",
    defaultOrder: 6,
    defaultEnabled: true,
    openOwner: "soundscape",
    ensureRuntime: controlStripEnsureSoundscapeRuntime,
    subscribe: controlStripSubscribeSoundscape,
    gauge: (state: ControlStripTileState) => (state.state === "ready" ? { ratio: (state.level || 0) / 7 } : null),
    state: () => {
      const player = (controlStripPlayerSnapshot() as { queue?: unknown[], currentTitle?: string, isPlaying?: boolean } | null);
      const snap = controlStripVolumeSnapshot();
      if (!player?.queue?.length && !snap) return { state: "unknown", detail: "", source: "soundscape" };
      const level = controlStripVolumeLevel();
      const title = player?.currentTitle || "";
      const playing = !!player?.isPlaying;
      return {
        state: "ready",
        // Say what is sounding, not what could sound. A muted desk is not
        // playing, whatever the transport thinks.
        detail: !title ? tr("control_strip_now_playing_idle")
          : playing && level > 0 ? title
          // Muted is not paused. The transport is still running; it is the
          // desk that has been turned down, and saying "paused" would report
          // the wrong thing about the player.
          : playing ? tr("control_strip_now_playing_muted", title)
          : tr("control_strip_now_playing_paused", title),
        source: "soundscape",
        level,
        playing: playing && level > 0,
      };
    },
    menu: () => {
      const player = (controlStripPlayerSnapshot() as { queue?: unknown[], currentTitle?: string, isPlaying?: boolean } | null);
      const items: ControlStripMenuItem[] = [];
      if (player?.queue?.length) {
        items.push({
          type: "action",
          label: player.isPlaying ? tr("control_strip_pause") : tr("control_strip_play"),
          run: () => window.AISystem6Soundscape?.runMenuCommand?.("toggle-play"),
        });
        items.push({ type: "action", label: tr("control_strip_previous"), run: () => window.AISystem6Soundscape?.runMenuCommand?.("previous") });
        items.push({ type: "action", label: tr("control_strip_next"), run: () => window.AISystem6Soundscape?.runMenuCommand?.("next") });
        items.push({ type: "separator" });
      }
      const level = controlStripVolumeLevel();
      items.push({ type: "section-label", label: tr("control_strip_desk_sound") });
      for (let index = 0; index < 8; index += 1) {
        items.push({
          type: "action",
          label: index === 0 ? tr("control_strip_volume_off") : tr("control_strip_volume_level", index),
          checked: level === index,
          run: () => window.AISystem6Soundscape?.setVolumeLevel?.(index),
        });
      }
      items.push({ type: "separator" });
      items.push({ type: "action", label: tr("control_strip_open_soundscape"), run: () => window.AISystem6WindowManager.openWindow("soundscape") });
      return items;
    },
  },
  {
    id: "finderEnvironment",
    labelKey: "control_strip_finder_environment",
    renderIcon: () => {
      const icon = document.createElement("span");
      icon.className = "multifinder-icon";
      icon.setAttribute("aria-hidden", "true");
      return icon;
    },
    finderIcon: "systemStatus",
    defaultOrder: 7,
    defaultEnabled: true,
    state: () => ({
      state: "ready",
      detail: tr(isMultiFinderMode() ? "multifinder" : "finder"),
      source: "finder-environment",
    }),
    menu: () => [
      { type: "action", label: tr("finder_environment_single_label"), checked: !isMultiFinderMode(), run: () => setFinderEnvironment("finder") },
      { type: "action", label: tr("finder_environment_multi_label"), checked: isMultiFinderMode(), run: () => setFinderEnvironment("multifinder") },
    ],
  },
  {
    id: "notifications",
    labelKey: "control_strip_notifications",
    renderIcon: () => {
      const icon = document.createElement("span");
      icon.className = "notification-center-icon";
      icon.textContent = "!";
      icon.setAttribute("aria-hidden", "true");
      return icon;
    },
    finderIcon: "systemStatus",
    defaultOrder: 8,
    defaultEnabled: true,
    openOwner: "notificationCenter",
    subscribe: controlStripSubscribeNotifications,
    state: () => ({
      state: "ready",
      detail: unreadSystemNotifications > 0
        ? tr("notification_center_unread", unreadSystemNotifications)
        : tr("notifications_empty"),
      source: "system-notifications",
    }),
    menu: () => [
      { type: "action", label: tr("notification_center"), run: () => window.AISystem6WindowManager.openWindow("notificationCenter") },
    ],
  },
  {
    id: "clock",
    labelKey: "control_strip_clock",
    renderIcon: () => {
      const time = document.createElement("span");
      time.className = "control-strip-clock-text";
      time.textContent = formatSystemClockTime();
      time.setAttribute("aria-hidden", "true");
      return time;
    },
    finderIcon: "systemStatus",
    defaultOrder: 9,
    defaultEnabled: true,
    openOwner: "alarmClock",
    subscribe: controlStripSubscribeClock,
    state: () => ({ state: "ready", detail: formatSystemClockTime(), source: "system-clock" }),
    menu: () => [
      { type: "action", label: tr("alarm_clock"), run: () => window.AISystem6WindowManager.openWindow("alarmClock") },
      { type: "action", label: tr("system_status"), run: () => window.AISystem6WindowManager.openWindow("systemStatus") },
    ],
  },
  {
    // Your Place: one home for the desk's pause button.
    //
    // Hold That Thought (⌥⌘N) writes down the window, the character, the
    // sentence around it, what was open in Reader and what was on the
    // clipboard; the way back returns to that sentence. One movement — you are
    // leaving this sentence and you mean to come back — and a small piece of
    // always-there desk state is what a Control Strip module is for.
    //
    // On a phone this tile is not a convenience, it is the way in: there is no
    // ⌥⌘N to press, and hunting through the Apple menu mid-interruption is the
    // interruption. That is the reason it survived the merge.
    //
    // The module owns no state and no command of its own. It reads the eager
    // held-place helpers and dispatches the existing actions, so the tile, the
    // menu rows and the key equivalent can never disagree about what is held.
    id: "heldPlace",
    labelKey: "control_strip_held_place",
    // Two states from two icons already in the vocabulary, no new art: an alias
    // is the classic stand-in that points back at where the real item lives
    // (System 7 evidence, adopted as a metaphor only), and an unmarked page is
    // a desk holding nothing.
    icon: (state: ControlStripTileState) => (state.state === "ready" ? "alias" : "document"),
    finderIcon: "alias",
    defaultOrder: 10,
    defaultEnabled: true,
    // A held thought lives in its own accessory now, so that is the window this
    // module file opens from the Control Strip Modules folder.
    openOwner: "todo",
    state: () => {
      if (typeof hasHeldPlace !== "function") return { state: "unknown", detail: "", source: "held-place" };
      // How long ago stays off the tile: a strip button that rewrites itself
      // every minute is movement without news. The menu says it on arrival.
      return hasHeldPlace()
        ? { state: "ready", detail: tr("control_strip_held_place_at", heldPlaceWhere()), source: "held-place" }
        : { state: "idle", detail: tr("control_strip_held_place_none"), source: "held-place" };
    },
    menu: () => {
      const held = typeof hasHeldPlace === "function" && hasHeldPlace();
      const items: ControlStripMenuItem[] = [];
      if (held) items.push({ type: "label", label: tr("control_strip_held_place_since", heldPlaceAgo()) });
      // The rows never move with the state. Only the middle row's own label
      // changes, and only because it names the place it would take you back to.
      items.push({
        type: "action",
        label: tr("hold_that_thought"),
        disabled: !controlStripActionAvailable("hold-that-thought"),
        run: () => window.AISystem6Actions.handleAction("hold-that-thought"),
      });
      items.push({
        type: "action",
        label: heldPlaceResumeLabel(),
        disabled: !held,
        run: () => window.AISystem6Actions.handleAction("resume-my-place"),
      });
      return items;
    },
  },
]);

window.AISystem6ControlStripModules = controlStripBuiltinModules;

/**
 * One row of a strip module's menu, as the Now Playing menu extra draws it.
 */
export type NowPlayingMenuEntry={ type?: string; label?: unknown; checked?: boolean; disabled?: boolean; run?: () => unknown; };

(function installNowPlayingMenuExtra() {
  if (typeof document === "undefined") return;
  const foundButton = document.getElementById("now-playing-indicator");
  const foundLabel = document.getElementById("now-playing-label");
  const foundPopover = document.getElementById("now-playing-popover");
  const foundModule = controlStripBuiltinModules.find((item) => item.id === "nowPlaying");
  const foundMenu = foundButton?.closest(".menu");
  if (!foundButton || !foundLabel || !foundPopover || !foundModule || !foundMenu) return;
  // Narrowed once here: the closures below run long after this check.
  const button = foundButton;
  const label = foundLabel;
  const popover = foundPopover;
  const mod = foundModule;
  const menu = foundMenu;

  function renderExtra() {
    const st = mod.state();
    const ready = st?.state === "ready";
    button.classList.toggle("is-hidden", !ready);
    if (!ready) {
      label.textContent = "";
      button.removeAttribute("title");
      menu.classList.remove("is-open");
      return;
    }
    const detail = String(st.detail || "");
    label.textContent = detail;
    button.title = detail;
  }

  function renderPopover() {
    const items: NowPlayingMenuEntry[] = typeof mod.menu === "function" ? mod.menu() : [];
    const nodes = items.map((entry) => {
      if (entry.type === "separator") {
        const sep = document.createElement("hr");
        return sep;
      }
      if (entry.type === "section-label" || entry.type === "label") {
        const hdr = document.createElement("div");
        hdr.className = "menu-section-label";
        hdr.textContent = String(entry.label || "");
        return hdr;
      }
      const btn = document.createElement("button");
      btn.type = "button";
      btn.setAttribute("role", "menuitemcheckbox");
      btn.setAttribute("aria-checked", entry.checked ? "true" : "false");
      if (entry.checked) btn.classList.add("is-checked");
      if (entry.disabled) btn.disabled = true;
      btn.textContent = String(entry.label || "");
      btn.addEventListener("click", (event) => {
        event.stopPropagation();
        menu.classList.remove("is-open");
        entry.run?.();
      });
      return btn;
    });
    popover.replaceChildren(...nodes);
  }

  button.addEventListener("pointerdown", () => {
    renderPopover();
  });
  button.addEventListener("keydown", (event) => {
    if (event.key === "Enter" || event.key === " ") renderPopover();
  });

  if (typeof controlStripSubscribeSoundscape === "function") {
    controlStripSubscribeSoundscape(() => renderExtra());
  }
  renderExtra();
})();
