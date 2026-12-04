// The Soundscape window, whole: the player and its transport, the position and
// level controls, the queue, the sensory style field and its six presets, the
// saved moments and their commands, the project link, and the two host-Mac
// bridges (Music on This Mac and Apple Music links fetched by gamdl).
//
// The file it left (features/soundscape.js) is now only this window's installer
// and its application registration. The window is lazy: its classic module is
// summoned, so installSoundscapeWindow() runs when that module loads (its
// loader brings the islands bundle in first; template §2), not when the bundle
// does.
//
// What stays classic, and why:
//   - the window's static markup (#soundscape-*) in index.html: the window
//     reads and writes those cells but never builds, re-keys or replaces them,
//     the same choice the Dictionary and Translation Pad windows made;
//   - the capability router (core/service-providers.js) and the host services
//     it reaches (Music on This Mac, the gamdl downloader): shared boot
//     services, not this window's;
//   - the shared window services the window calls by bare name: the grey-control
//     explanation (markGrayAffordance), the icon painter (hydrateSystemIcons),
//     the system notification, the transient file picker, the System 6 confirm,
//     the mounted project record, and the islands it draws into a status cell
//     (statusCell) or an empty drawer (projectDiskEmpty);
//   - the application registration and the module's loaded flag
//     (features/soundscape.js), because the lazy loader polls the flag.
//
// The audio element and the session's object URLs are the window's own: nothing
// else reads them, and the Control Strip reaches playback through the API this
// file installs.

import { isProjectMounted, openTransientFilePicker, projectDisplayName } from "../../../../app.ts";
import { markGrayAffordance } from "../../../core/balloon-help.ts";
import { paintDeskIsland } from "../../../core/config.ts";
import { showSystemModal } from "../../../core/modal.ts";
import { pushSystemNotification } from "../../../core/persistence-status.ts";
import { hydrateSystemIcons } from "../../../core/system-icons.ts";
import { getActiveProject } from "../../../features/project-disk.ts";
import { installDesktopDancerPet } from "./dancer-pet.tsx";

interface SoundscapeStyle {
  preset: string;
  x: number;
  y: number;
  intensity: number;
}

interface SoundscapeQueueItem {
  id: string;
  source: string;
  persistentId?: string;
  title?: string;
  artist?: string;
  album?: string;
  artwork?: string;
  duration?: number;
  query?: string;
  url?: string;
  urlSignedAt?: number;
  ref?: SoundscapeGamdlRef | null;
  sourceUrl?: string;
  unavailable?: boolean;
  name?: string;
  [field: string]: unknown;
}

interface SoundscapeGamdlRef {
  cacheKey: string;
  quality: string;
  file: string;
  [field: string]: unknown;
}

interface SoundscapeMoment {
  id: string;
  createdAt: string;
  name: string;
  sentence: string;
  source: string;
  queue: SoundscapeQueueItem[];
  currentIndex: number;
  position: number;
  volume: number;
  muted: boolean;
  shuffle: boolean;
  repeat: string;
  style: SoundscapeStyle;
  [field: string]: unknown;
}

interface SoundscapePlayerSnapshot {
  playerState: string;
  isPlaying: boolean;
  source: string;
  currentIndex: number;
  currentTitle: string;
  shuffle: boolean;
  shuffleKind: string;
  repeat: string;
  queue: Array<{ id: string; title: string; current: boolean }>;
}

interface SoundscapeSubscriberSnapshot extends SoundscapePlayerSnapshot {
  volume: number;
  muted: boolean;
}

interface SoundscapeSystemTrack {
  id?: string;
  persistentId?: string;
  title?: string;
  artist?: string;
  album?: string;
  duration?: number;
  [field: string]: unknown;
}

interface SoundscapeSystemSnapshot {
  available?: boolean;
  error?: string;
  code?: string;
  playerState?: string;
  position?: number;
  volume?: number;
  muted?: boolean;
  shuffle?: boolean;
  shuffleMode?: string;
  repeat?: string;
  track?: SoundscapeSystemTrack | null;
  results?: SoundscapeSystemTrack[];
  [field: string]: unknown;
}

interface SoundscapeGamdlSample {
  bitDepth?: number;
  sampleRate?: number;
}

interface SoundscapeGamdlResultItem extends SoundscapeGamdlSample {
  ref?: SoundscapeGamdlRef | null;
  file?: string;
  title?: string;
  artist?: string;
  album?: string;
  duration?: number;
  url?: string;
  [field: string]: unknown;
}

interface SoundscapeGamdlResponse {
  code?: string;
  status?: string;
  progress?: { done?: number; total?: number };
  results?: SoundscapeGamdlResultItem[];
  urls?: string[];
  sourceUrl?: string;
  quality?: string;
  fallbackReason?: string;
  jobId?: string;
  paired?: boolean;
  consent?: boolean;
  [field: string]: unknown;
}

interface SoundscapeState {
  schemaVersion: number;
  source: string;
  queue: SoundscapeQueueItem[];
  currentIndex: number;
  position: number;
  volume: number;
  muted: boolean;
  shuffle: boolean;
  shuffleKind: string;
  repeat: string;
  playerState: string;
  activePanel: string;
  style: SoundscapeStyle;
  saved: SoundscapeMoment[];
  selectedSavedId: string;
  projectLinks: Record<string, string>;
}

interface DragHandlers {
  ratio(): number;
  onInput(ratio: number): void;
  onCommit(): void;
}

const STORAGE_KEY = "ai-system-6-soundscape-v1";
const SCHEMA_VERSION = 2;
const MAX_SAVED_MOMENTS = 48;
const SYSTEM_POLL_MS = 1500;
const GAMDL_POLL_MS = 1500;
const REPEAT_MODES = Object.freeze(["off", "all", "one"]);
const PANELS = Object.freeze(["queue", "style", "saved"]);
const STYLE_PRESETS: Readonly<Record<string, { x: number; y: number; intensity: number }>> = Object.freeze({
  standard: Object.freeze({ x: 50, y: 54, intensity: 24 }),
  coldMist: Object.freeze({ x: 22, y: 74, intensity: 42 }),
  warmWood: Object.freeze({ x: 78, y: 65, intensity: 48 }),
  nightSail: Object.freeze({ x: 31, y: 28, intensity: 58 }),
  sunlight: Object.freeze({ x: 84, y: 82, intensity: 56 }),
  pulse: Object.freeze({ x: 68, y: 14, intensity: 76 }),
});

// The field draws a 34px grid over a 240px square, so seven bands per axis
// put every name change on a line the user can already see. Each cell is a
// real colour - hue from x, contour density from y - so it gets a real name
// instead of a coordinate. The six preset buttons are six landmarks on this
// chart, not a separate vocabulary: their coordinates land on their own
// cells, and they keep their existing translation keys.
const CHART_BANDS = 7;
// biome-ignore format: the chart is a literal table, and the soundscape
// contract reads this declaration as one.
const CHART_CELLS = Object.freeze([
  // Row 1: densest contours, hardest colour.
  ["cell_deep_sea", "cell_ink_blue", "cell_graphite", "cell_type_metal", "style_pulse", "cell_ochre", "cell_ember"],
  ["cell_indigo", "cell_whetstone", "style_night_sail", "cell_charcoal", "cell_sealing_wax", "cell_brass", "cell_rust"],
  ["cell_ice_lake", "cell_celadon", "cell_glass", "cell_inkstone", "cell_kraft", "cell_resin", "cell_amber"],
  ["cell_steel", "cell_slate", "cell_lead", "style_standard", "cell_hemp", "cell_leather", "cell_honey"],
  ["cell_snow_blue", "cell_washed_blue", "cell_thin_smoke", "cell_linen", "cell_bone", "style_warm_wood", "cell_hay"],
  ["cell_thin_ice", "style_cold_mist", "cell_moonlight", "cell_xuan_paper", "cell_oat", "style_sunlight", "cell_dusk"],
  // Row 7: sparsest contours, closest to paper.
  ["cell_frost", "cell_breath", "cell_mica", "cell_chalk", "cell_eggshell", "cell_fine_sand", "cell_almond"],
].map((row) => Object.freeze(row.map((key) => `soundscape_${key}`))));
const STANDARD_STYLE = STYLE_PRESETS.standard as { x: number; y: number; intensity: number };

const ENTER_SCENE_STEPS = Object.freeze([
  Object.freeze({ key: "soundscape_style_whisper", fallback: "Touch" }),
  Object.freeze({ key: "soundscape_style_present", fallback: "Present" }),
  Object.freeze({ key: "soundscape_style_around", fallback: "Around" }),
  Object.freeze({ key: "soundscape_style_immersive", fallback: "Immersed" }),
]);

// The one media element this window plays local audio and downloaded Apple
// Music files in. It is created when the window installs, exactly when the
// classic module created it as it evaluated -- the bundle can load earlier, for
// another window's island, and must not leave a media element behind for a
// window that was never summoned.
let localAudio!: HTMLAudioElement;
const sessionLocalUrls = new Map<string, string>();

let installed = false;
let initialized = false;
let runtimeInitialized = false;
let systemMusicConnected = false;
let systemRequestInFlight = false;
let systemPollTimer = 0;
let styleDragging = false;
let lastProgressRender = 0;
let searchResults: SoundscapeQueueItem[] = [];
let gamdlJobTimer = 0;
let activeGamdlJobId = "";
const playerListeners = new Set<(snapshot: SoundscapeSubscriberSnapshot) => void>();
let playerNotifyFrame = 0;

const defaultState = (): SoundscapeState => ({
  schemaVersion: SCHEMA_VERSION,
  source: "none",
  queue: [],
  currentIndex: -1,
  position: 0,
  volume: 32,
  muted: false,
  shuffle: false,
  shuffleKind: "songs",
  repeat: "off",
  playerState: "stopped",
  activePanel: "queue",
  style: { preset: "standard", ...STANDARD_STYLE },
  saved: [],
  selectedSavedId: "",
  projectLinks: {},
});

function clamp(value: unknown, min = 0, max = 100): number {
  return Math.min(max, Math.max(min, Number(value) || 0));
}

const SHUFFLE_KINDS = Object.freeze(["songs", "albums", "groupings"]);

function normalizeShuffleKind(value?: unknown): string {
  return SHUFFLE_KINDS.includes(value as string) ? (value as string) : "songs";
}

function normalizeRepeat(value?: unknown): string {
  return REPEAT_MODES.includes(value as string) ? (value as string) : "off";
}

function normalizeStyle(
  style?: Partial<SoundscapeStyle> | Record<string, unknown> | null,
  invertLegacyY = false,
): SoundscapeStyle {
  const fallback = STANDARD_STYLE;
  const y = clamp(style?.y ?? fallback.y);
  return {
    preset: typeof style?.preset === "string" && style.preset ? style.preset : "standard",
    x: Math.round(clamp(style?.x ?? fallback.x)),
    y: Math.round(invertLegacyY ? 100 - y : y),
    intensity: Math.round(clamp(style?.intensity ?? fallback.intensity)),
  };
}

function normalizeSource(value?: unknown): string {
  return value === "apple" ? "system" : String(value || "none");
}

function loadState(): SoundscapeState {
  try {
    const parsed = JSON.parse(localStorage.getItem(STORAGE_KEY) || "null") as
      | (Partial<SoundscapeState> & {
          queue?: Array<Partial<SoundscapeQueueItem>>;
          saved?: Array<Partial<SoundscapeMoment>>;
          [field: string]: unknown;
        })
      | null;
    if (!parsed || typeof parsed !== "object") return defaultState();
    const fallback = defaultState();
    const legacyStyleAxis = Number(parsed.schemaVersion) < SCHEMA_VERSION;
    const queue: SoundscapeQueueItem[] = Array.isArray(parsed.queue)
      ? parsed.queue.map((item) => ({
          ...item,
          id: String(item.id || ""),
          source: normalizeSource(item.source),
          url: item.source === "ipod-ads" && typeof item.url === "string" ? item.url : "",
          unavailable:
            item.source === "local" ||
            (item.source === "gamdl" && !item.ref) ||
            (item.source === "ipod-ads" && !item.url),
        }))
      : [];
    const saved: SoundscapeMoment[] = Array.isArray(parsed.saved)
      ? parsed.saved.slice(0, MAX_SAVED_MOMENTS).map((moment) => ({
          ...moment,
          id: String(moment.id || ""),
          createdAt: String(moment.createdAt || ""),
          name: String(moment.name || ""),
          sentence: String(moment.sentence || ""),
          currentIndex: Number(moment.currentIndex) || 0,
          position: Number(moment.position) || 0,
          volume: clamp(moment.volume),
          muted: Boolean(moment.muted),
          shuffle: Boolean(moment.shuffle),
          source: normalizeSource(moment.source),
          repeat: normalizeRepeat(moment.repeat),
          style: normalizeStyle(moment.style, legacyStyleAxis),
          queue: Array.isArray(moment.queue)
            ? moment.queue.map((item) => ({
                ...item,
                id: String(item.id || ""),
                source: normalizeSource(item.source),
              }))
            : [],
        }))
      : [];
    return {
      ...fallback,
      ...parsed,
      schemaVersion: SCHEMA_VERSION,
      source: normalizeSource(parsed.source),
      queue,
      saved,
      repeat: normalizeRepeat(parsed.repeat),
      muted: Boolean(parsed.muted),
      shuffle: Boolean(parsed.shuffle),
      shuffleKind: normalizeShuffleKind(parsed.shuffleKind),
      activePanel: PANELS.includes(String(parsed.activePanel || "")) ? String(parsed.activePanel) : "queue",
      style: normalizeStyle(parsed.style, legacyStyleAxis),
      projectLinks:
        parsed.projectLinks && typeof parsed.projectLinks === "object"
          ? (parsed.projectLinks as Record<string, string>)
          : {},
    };
  } catch {
    return defaultState();
  }
}

// The window's state is read when it installs, as the classic module read it
// when it evaluated (the bundle itself loads earlier, for other windows).
let state: SoundscapeState = defaultState();

function ui<T extends HTMLElement = HTMLElement>(id: string): T | null {
  return document.getElementById(id) as T | null;
}

function translate(key: string, fallback: string, ...args: unknown[]): string {
  const globalTr = (globalThis as { tr?: (k: string, ...a: unknown[]) => string }).tr;
  if (typeof globalTr !== "function") return fallback;
  const value = globalTr(key, ...args);
  return value && value !== key ? value : fallback;
}

// The player's last word to the writer. The window that shows it is the
// extracted app's frame, so it travels in the media snapshot (`status`).
let statusText = "";

function setStatus(message: unknown): void {
  statusText = String(message ?? "");
  paintSoundscapeText(ui("soundscape-status"), message);
  notifyPlayerListeners();
}

function safeId(): string {
  return window.crypto?.randomUUID?.() || `soundscape-${Date.now()}-${Math.random().toString(16).slice(2)}`;
}

// System 6 has no slider. Position uses a dithered scroll-bar track and level
// uses the Sound control panel's segment cells, so both are drawn here rather
// than delegated to a browser-native range input. Both keep role="slider",
// aria-valuenow, and full keyboard control.

// Pointer capture throws when the id is no longer active; a dropped capture
// must not abort the drag handler.
function capturePointer(element: Element | null, pointerId: number): void {
  try {
    element?.setPointerCapture?.(pointerId);
  } catch {
    /* the drag still works without capture */
  }
}

function releasePointer(element: Element | null, pointerId: number): void {
  try {
    element?.releasePointerCapture?.(pointerId);
  } catch {
    /* already released */
  }
}

function isControlDisabled(element: Element): boolean {
  return element.getAttribute("aria-disabled") === "true";
}

function pointerRatio(element: Element, event: PointerEvent): number {
  const rect = element.getBoundingClientRect();
  if (!rect.width) return 0;
  return clamp(((event.clientX - rect.left) / rect.width) * 100) / 100;
}

function bindDragControl(element: HTMLElement | null, handlers: DragHandlers): void {
  if (!element) return;
  let dragging = false;
  const apply = (event: PointerEvent) => handlers.onInput(pointerRatio(element, event));
  element.addEventListener("pointerdown", (event) => {
    if (isControlDisabled(element)) return;
    dragging = true;
    capturePointer(element, event.pointerId);
    apply(event);
  });
  element.addEventListener("pointermove", (event) => {
    if (dragging) apply(event);
  });
  element.addEventListener("pointerup", (event) => {
    if (!dragging) return;
    dragging = false;
    releasePointer(element, event.pointerId);
    handlers.onCommit();
  });
  element.addEventListener("keydown", (event) => {
    if (isControlDisabled(element)) return;
    const step = event.shiftKey ? 0.1 : 0.02;
    const delta = (
      {
        ArrowLeft: -step,
        ArrowDown: -step,
        ArrowRight: step,
        ArrowUp: step,
      } as Record<string, number>
    )[event.key];
    // The literal is indexed by a keyboard key, pinned by the soundscape contract.
    const jump = { Home: 0, End: 1 }[event.key];
    if (delta === undefined && jump === undefined) return;
    event.preventDefault();
    handlers.onInput(jump === undefined ? clamp((handlers.ratio() + (delta ?? 0)) * 100) / 100 : jump);
    handlers.onCommit();
  });
}

function renderTrack(element: HTMLElement | null, ratio: number): void {
  if (!element) return;
  element.style.setProperty("--system-track-position", `${clamp(ratio * 100)}%`);
}

function segmentCount(element: HTMLElement): number {
  return Number(element.dataset.segments) || 12;
}

function renderSegments(element: HTMLElement | null, value: unknown): void {
  if (!element) return;
  const count = segmentCount(element);
  if (element.childElementCount !== count) {
    element.replaceChildren(...Array.from({ length: count }, () => document.createElement("span")));
  }
  const filled = Math.round((clamp(value) / 100) * count);
  const cells = Array.from(element.children);
  for (const [index, cell] of cells.entries()) {
    cell.classList.toggle("is-on", index < filled);
  }
  element.setAttribute("aria-valuenow", String(Math.round(clamp(value))));
  element.setAttribute("aria-valuetext", translate("soundscape_level_of", `${filled} of ${count}`, filled, count));
}

function segmentValueFromRatio(element: HTMLElement | null, ratio: number): number {
  const count = element ? segmentCount(element) : 12;
  const index = Math.min(count, Math.max(0, Math.ceil(ratio * count)));
  return clamp((index / count) * 100);
}

function formatDuration(seconds: unknown): string {
  const safeSeconds = Math.max(0, Math.floor(Number(seconds) || 0));
  const minutes = Math.floor(safeSeconds / 60);
  return `${minutes}:${String(safeSeconds % 60).padStart(2, "0")}`;
}

function formatMomentTime(value: unknown): string {
  const date = value instanceof Date ? value : new Date(value as string);
  if (Number.isNaN(date.getTime())) return "";
  return new Intl.DateTimeFormat(undefined, { hour: "2-digit", minute: "2-digit" }).format(date);
}

function serializeQueue(queue: SoundscapeQueueItem[] = state.queue): SoundscapeQueueItem[] {
  return queue.map((item) => ({
    id: item.id,
    source: normalizeSource(item.source),
    persistentId: item.persistentId || "",
    title: item.title || "",
    artist: item.artist || "",
    album: item.album || "",
    artwork: item.artwork || "",
    duration: Number(item.duration) || 0,
    query: item.query || "",
    ...(item.source === "gamdl" ? { ref: item.ref || null, sourceUrl: item.sourceUrl || "" } : {}),
    // An iPod ad track plays from its public preview address, which is not a
    // session or desk URL: it is kept, so the playlist and its moments survive.
    ...(item.source === "ipod-ads" ? { url: item.url || "" } : {}),
    unavailable:
      item.source === "local" || (item.source === "gamdl" && !item.ref) || (item.source === "ipod-ads" && !item.url),
  }));
}

function persist(): void {
  const snapshot = {
    ...state,
    schemaVersion: SCHEMA_VERSION,
    position: currentPosition(),
    queue: serializeQueue(),
  };
  localStorage.setItem(STORAGE_KEY, JSON.stringify(snapshot));
  window.AISystem6ControlStrip?.refreshStrip?.();
  notifyPlayerListeners();
}

function currentItem(): SoundscapeQueueItem | null {
  return state.queue[state.currentIndex] || null;
}

function hasQueue(): boolean {
  return Boolean(currentItem() || state.queue.length || (state.source === "system" && systemMusicConnected));
}

function canSaveMoment(): boolean {
  return Boolean(currentItem());
}

function selectedMoment(): SoundscapeMoment | null {
  return state.saved.find((moment) => moment.id === state.selectedSavedId) || null;
}

function activeProject(): ProjectRecord | null {
  if (typeof isProjectMounted !== "undefined" && !isProjectMounted) return null;
  return typeof getActiveProject === "function" ? getActiveProject() : null;
}

function canLinkProject(): boolean {
  return Boolean(selectedMoment() && activeProject());
}

// Local files, downloaded Apple Music tracks, and iPod Ads previews all play in the one audio element.
function usesLocalAudio(): boolean {
  return state.source === "local" || state.source === "gamdl" || state.source === "ipod-ads";
}

function currentPosition(): number {
  if (usesLocalAudio()) return Number(localAudio.currentTime) || state.position || 0;
  return state.position || 0;
}

function currentDuration(): number {
  if (usesLocalAudio()) return Number(localAudio.duration) || Number(currentItem()?.duration) || 0;
  return Number(currentItem()?.duration) || 0;
}

function isPlaying(): boolean {
  if (usesLocalAudio()) return !localAudio.paused && !localAudio.ended;
  if (state.source === "system") return state.playerState === "playing";
  return false;
}

function sourceLabel(): string {
  if (state.source === "system") return translate("soundscape_system_source", "Music on This Mac");
  if (state.source === "local") return translate("soundscape_local_source", "Local Audio");
  if (state.source === "gamdl") return translate("soundscape_gamdl_source", "Apple Music");
  if (state.source === "ipod-ads") return translate("soundscape_ipod_ads_source", "iPod Ad Playlist");
  return translate("soundscape_no_source", "No source");
}

function updateSourceLabel(): void {
  paintSoundscapeText(ui("soundscape-source"), sourceLabel());
}

// Names change on a grid line, so a pointer resting exactly on one would
// flicker between two names. A band is only left once the value is past the
// shared edge by 1.5%.
const lastBand: Record<"col" | "row" | "step", number | null> = { col: null, row: null, step: null };

function bandIndex(value: unknown, bands: number, slot: "col" | "row" | "step"): number {
  const width = 100 / bands;
  const at = clamp(value);
  const raw = Math.min(bands - 1, Math.max(0, Math.floor(at / width)));
  const prev = lastBand[slot];
  // Only a drag can rest on an edge. A preset button or a restored moment is
  // a jump, and must land on the band it actually names.
  if (!styleDragging || prev === null || prev === raw) {
    lastBand[slot] = raw;
    return raw;
  }
  const edge = Math.max(prev, raw) * width;
  if (Math.abs(at - edge) < 1.5) return prev;
  lastBand[slot] = raw;
  return raw;
}

// Read-only band lookup for styles that are not the live one (saved moments).
function staticBand(value: unknown, bands: number): number {
  return Math.min(bands - 1, Math.max(0, Math.floor(clamp(value) / (100 / bands))));
}

function cellName(style: SoundscapeStyle = state.style, live = false): string {
  const col = live ? bandIndex(style.x, CHART_BANDS, "col") : staticBand(style.x, CHART_BANDS);
  const row = live ? bandIndex(style.y, CHART_BANDS, "row") : staticBand(style.y, CHART_BANDS);
  const key = CHART_CELLS[row]?.[col] || "";
  return translate(key, key);
}

function enterSceneWord(style: SoundscapeStyle = state.style, live = false): string {
  const steps = ENTER_SCENE_STEPS.length;
  const index = live ? bandIndex(style.intensity, steps, "step") : staticBand(style.intensity, steps);
  const step = ENTER_SCENE_STEPS[index];
  return translate(step?.key || "", step?.fallback || "");
}

function styleSummary(style: SoundscapeStyle = state.style, live = false): string {
  return `${cellName(style, live)} · ${enterSceneWord(style, live)}`;
}

// The colour name carries no information for a screen reader or a colour
// blind reader, so the axis words stay alive as the accessible description.
function styleWords(style: SoundscapeStyle = state.style): string[] {
  const temperature =
    style.x < 38
      ? translate("soundscape_cold", "Cold")
      : style.x > 62
        ? translate("soundscape_warm", "Warm")
        : translate("soundscape_style_neutral", "Neutral");
  const energy =
    style.y < 34
      ? translate("soundscape_tension", "Tension")
      : style.y > 68
        ? translate("soundscape_calm", "Calm")
        : translate("soundscape_style_focus", "Focused");
  return [temperature, energy, enterSceneWord(style)];
}

function styleDescription(style: SoundscapeStyle = state.style, live = false): string {
  const [temperature, energy] = styleWords(style);
  return `${cellName(style, live)}（${temperature}、${energy}）· ${enterSceneWord(style, live)}`;
}

// The swatch walks the same cold -> paper -> warm ramp as the sensory field.
// Interpolating hue instead would pass through green and disagree with the
// field the user actually set the value in.
function mixChannels(from: readonly number[], to: readonly number[], ratio: number): number[] {
  return from.map((value, index) => Math.round(value + ((to[index] ?? value) - value) * ratio));
}

function styleColor(style: SoundscapeStyle = state.style): string {
  const [red = 0, green = 0, blue = 0] = cellChannels(style);
  return `rgb(${red} ${green} ${blue})`;
}

// A flat colour can only report x, so the swatch used to look identical all
// the way down the neutral column. The swatch is instead a crop of the field
// at this point - the same hue wash, the same contour density, the same mist
// - which is what the icon's square viewfinder already promises.
// One place computes a cell's colour, mirroring the field's own background in
// the sensory field (now drawn by the app): cold -> neutral mid -> warm across x, then a
// lightness wash toward paper down y. If these drift apart, the swatch stops
// being a crop of the field.
const FIELD_COLD = Object.freeze([88, 168, 236]);
const FIELD_MID = Object.freeze([172, 170, 162]);
const FIELD_WARM = Object.freeze([244, 168, 62]);
const FIELD_PAPER = Object.freeze([242, 242, 238]);

function overPaper(channels: readonly number[], alpha: number): number[] {
  return channels.map((value) => Math.round(255 - alpha * (255 - value)));
}

function cellChannels(style: SoundscapeStyle = state.style): number[] {
  const across = clamp(style.x) / 100;
  const down = clamp(style.y) / 100;
  const mid = overPaper(FIELD_MID, 0.85);
  const hue =
    across < 0.5
      ? mixChannels(mid, overPaper(FIELD_COLD, 0.8), 1 - across / 0.5)
      : mixChannels(mid, overPaper(FIELD_WARM, 0.8), (across - 0.5) / 0.5);
  return mixChannels(hue, FIELD_PAPER, 0.85 * down);
}

function fieldCrop(style: SoundscapeStyle = state.style): string {
  const [red = 0, green = 0, blue = 0] = cellChannels(style);
  const down = clamp(style.y) / 100;
  const gap = (5 + 11 * down).toFixed(1);
  const contour = (0.34 - 0.14 * down).toFixed(3);
  return [
    `repeating-linear-gradient(0deg, rgba(16, 17, 20, ${contour}) 0 1px, transparent 1px ${gap}px)`,
    `rgb(${red} ${green} ${blue})`,
  ].join(", ");
}

// Enter Scene decides how far the sensory colour reaches into the window:
// deck fills, then the drawer paper, then the window shell. Each stage is
// one quarter of the control, so the surface lights up on the same cell the
// word changes on.
function reachAt(intensity: unknown, from: number): string {
  return Math.min(1, Math.max(0, (clamp(intensity) - from) / 25)).toFixed(3);
}

function updateStyleVisuals(): void {
  const root = document.querySelector<HTMLElement>(".soundscape-window");
  if (!root) return;
  root.style.setProperty("--ss-field-x", `${state.style.x}%`);
  root.style.setProperty("--ss-field-y", `${state.style.y}%`);
  root.style.setProperty("--ss-crop", fieldCrop());
  root.style.setProperty("--ss-tint", styleColor());
  root.style.setProperty("--ss-reach-deck", reachAt(state.style.intensity, 25));
  root.style.setProperty("--ss-reach-drawer", reachAt(state.style.intensity, 50));
  root.style.setProperty("--ss-reach-frame", reachAt(state.style.intensity, 75));

  const words = ui("soundscape-style-words");
  if (words) {
    words.textContent = styleSummary(state.style, true);
    words.setAttribute("aria-label", styleDescription(state.style, true));
  }
  const field = ui("soundscape-style-field");
  if (field) field.setAttribute("aria-valuetext", styleDescription(state.style, true));
  renderSegments(ui("soundscape-intensity"), state.style.intensity);
  for (const button of document.querySelectorAll<HTMLElement>("[data-soundscape-style]")) {
    button.classList.toggle("is-active", button.dataset.soundscapeStyle === state.style.preset);
  }
}

function setStyle(nextStyle: Partial<SoundscapeStyle>, persistNow = true): void {
  state.style = normalizeStyle({ ...state.style, ...nextStyle });
  updateStyleVisuals();
  if (persistNow) persist();
}

function applyStylePreset(presetName?: string): void {
  const preset = STYLE_PRESETS[presetName || ""];
  if (!preset) return;
  setStyle({ preset: presetName || "standard", ...preset });
}

function resetStyle(): void {
  applyStylePreset("standard");
}

function styleFromPointer(event: PointerEvent): void {
  const field = ui("soundscape-style-field");
  if (!field) return;
  const rect = field.getBoundingClientRect();
  setStyle(
    {
      preset: "custom",
      x: ((event.clientX - rect.left) / rect.width) * 100,
      y: ((event.clientY - rect.top) / rect.height) * 100,
      intensity: state.style.intensity,
    },
    false,
  );
}

function setActivePanel(panelName: string, focusTab = false, persistNow = true): void {
  const nextPanel = PANELS.includes(panelName) ? panelName : "queue";
  state.activePanel = nextPanel;
  for (const button of document.querySelectorAll<HTMLElement>("[data-soundscape-panel-target]")) {
    const active = button.dataset.soundscapePanelTarget === nextPanel;
    button.setAttribute("aria-selected", String(active));
    button.tabIndex = active ? 0 : -1;
    if (active && focusTab) button.focus();
  }
  for (const panel of document.querySelectorAll<HTMLElement>("[data-soundscape-panel]")) {
    panel.hidden = panel.dataset.soundscapePanel !== nextPanel;
  }
  // The switch strip carries the active drawer's own action, so each panel
  // holds content only.
  for (const button of document.querySelectorAll<HTMLElement>("[data-soundscape-action-for]")) {
    button.hidden = button.dataset.soundscapeActionFor !== nextPanel;
  }
  if (persistNow) persist();
}

function updateProgress(force: unknown = false): void {
  const now = performance.now();
  if (!force && now - lastProgressRender < 120) return;
  lastProgressRender = now;
  const position = currentPosition();
  const duration = currentDuration();
  state.position = position;
  const track = ui("soundscape-progress");
  if (track) {
    track.setAttribute("aria-disabled", String(!duration));
    track.tabIndex = duration ? 0 : -1;
    track.setAttribute("aria-valuemax", String(Math.round(duration)));
    track.setAttribute("aria-valuenow", String(Math.round(position)));
    track.setAttribute("aria-valuetext", `${formatDuration(position)} / ${formatDuration(duration)}`);
    renderTrack(track, duration ? position / duration : 0);
  }
  if (ui("soundscape-current-time"))
    (ui("soundscape-current-time") as HTMLElement).textContent = formatDuration(position);
  if (ui("soundscape-duration")) (ui("soundscape-duration") as HTMLElement).textContent = formatDuration(duration);
}

function repeatLabel(): string {
  const labels = {
    off: translate("soundscape_repeat_off", "Repeat off"),
    all: translate("soundscape_repeat_all", "Repeat all"),
    one: translate("soundscape_repeat_one", "Repeat one"),
  };
  return (labels as Record<string, string>)[state.repeat] || "";
}

function updateTransport(): void {
  const playing = isPlaying();
  const available = hasQueue();
  // A grey transport still says why: with nothing queued, the next tap on
  // Play, Shuffle, Repeat or Mute speaks the empty-queue sentence instead of
  // doing nothing. One reason per control, shared with the empty state.
  const emptyQueueReason = "soundscape_empty_queue";
  const markTransport = (control: Element | null, blocked: boolean, reasonKey: string) => {
    if (!control) return;
    if (typeof markGrayAffordance === "function") markGrayAffordance(control, blocked, reasonKey);
    else {
      (control as HTMLButtonElement).disabled = blocked;
      if (blocked && reasonKey) (control as HTMLElement).dataset.balloonHelpDisabled = reasonKey;
      else delete (control as HTMLElement).dataset.balloonHelpDisabled;
    }
  };
  const glyph = ui("soundscape-play-glyph");
  const toggle = ui("soundscape-toggle-play");
  const nextGlyph = playing ? "pause" : "play";
  if (glyph && glyph.dataset.systemIcon !== nextGlyph) {
    glyph.dataset.systemIcon = nextGlyph;
    if (typeof hydrateSystemIcons === "function") hydrateSystemIcons(glyph.parentElement || document);
  }
  if (toggle) {
    toggle.setAttribute("aria-label", playing ? translate("pause", "Pause") : translate("play", "Play"));
    markTransport(toggle, !available, emptyQueueReason);
  }
  markTransport(ui("soundscape-previous"), !available, emptyQueueReason);
  markTransport(ui("soundscape-next"), !available, emptyQueueReason);

  const shuffle = ui("soundscape-shuffle");
  if (shuffle) {
    markTransport(shuffle, !available, emptyQueueReason);
    shuffle.classList.toggle("is-active", state.shuffle);
    shuffle.setAttribute("aria-pressed", String(state.shuffle));
  }

  const repeat = ui("soundscape-repeat");
  if (repeat) {
    markTransport(repeat, !available, emptyQueueReason);
    repeat.classList.toggle("is-active", state.repeat !== "off");
    repeat.dataset.repeat = state.repeat;
    repeat.setAttribute("aria-pressed", String(state.repeat !== "off"));
    repeat.setAttribute("aria-label", repeatLabel());
  }
  const repeatBadge = ui("soundscape-repeat-badge");
  if (repeatBadge) repeatBadge.textContent = state.repeat === "one" ? "1" : state.repeat === "all" ? "∞" : "";

  // Muted uses the native 1-bit inversion of the same speaker glyph rather
  // than a second icon.
  const mute = ui("soundscape-mute");
  if (mute) {
    markTransport(mute, state.source === "none", emptyQueueReason);
    mute.classList.toggle("is-active", state.muted);
    mute.setAttribute("aria-pressed", String(state.muted));
  }
  const volume = ui("soundscape-volume");
  if (volume) {
    volume.setAttribute("aria-disabled", String(state.source === "none"));
    volume.tabIndex = state.source === "none" ? -1 : 0;
    renderSegments(volume, state.muted ? 0 : state.volume);
  }
  updateProgress(true);
}

function renderArtwork(item: SoundscapeQueueItem | null): void {
  const image = ui<HTMLImageElement>("soundscape-artwork-image");
  const fallback = ui("soundscape-artwork")?.querySelector<HTMLElement>(".sys-icon");
  if (!image) return;
  if (item?.artwork) {
    image.src = item.artwork.replace("{w}", "500").replace("{h}", "500");
    image.hidden = false;
    if (fallback) fallback.hidden = true;
  } else {
    image.removeAttribute("src");
    image.hidden = true;
    if (fallback) fallback.hidden = false;
  }
}

function updateMediaSession(item: SoundscapeQueueItem | null): void {
  if (!("mediaSession" in navigator) || !["local", "gamdl"].includes(state.source)) return;
  if (!item) {
    navigator.mediaSession.metadata = null;
    return;
  }
  navigator.mediaSession.metadata = new MediaMetadata({
    title: item.title || "",
    artist: item.artist || "",
    album: item.album || "",
    artwork: item.artwork ? [{ src: item.artwork.replace("{w}", "512").replace("{h}", "512") }] : [],
  });
  syncMediaSessionState();
}

// The browser's media session follows the audio element itself, not the last
// render: play, pause and ended all fire on the element, and the lock screen
// and media keys read this state.
function syncMediaSessionState(): void {
  if (!("mediaSession" in navigator) || !["local", "gamdl"].includes(state.source)) return;
  navigator.mediaSession.playbackState = isPlaying() ? "playing" : "paused";
}

function paintSoundscapeText(target: Element | null | undefined, text: unknown): void {
  if (!target) return;
  if (typeof paintDeskIsland === "function") {
    paintDeskIsland("statusCell", target, { text: String(text ?? "") });
  } else {
    target.textContent = String(text ?? "");
  }
}

function renderNowPlaying(): void {
  const item = currentItem();
  const title = ui("soundscape-now-title");
  const artist = ui("soundscape-now-artist");
  paintSoundscapeText(title, item?.title || translate("soundscape_waiting", "Waiting for music"));
  paintSoundscapeText(
    artist,
    item
      ? [item.artist, item.album].filter(Boolean).join(" — ")
      : translate("soundscape_pick_source", "Connect Music on this Mac or choose local audio."),
  );
  renderArtwork(item);
  updateMediaSession(item);
  if (ui("soundscape-save-moment")) (ui("soundscape-save-moment") as HTMLButtonElement).disabled = !item;
  updateSourceLabel();
  updateTransport();
}

function createTextPair(title: string, subtitle: string): HTMLSpanElement {
  const text = document.createElement("span");
  const strong = document.createElement("strong");
  const small = document.createElement("small");
  strong.textContent = title;
  small.textContent = subtitle;
  text.append(strong, small);
  return text;
}

function renderSearchResults(): void {
  const list = ui("soundscape-search-results");
  if (!list) return;
  list.replaceChildren();
  list.hidden = !searchResults.length;
  searchResults.forEach((item, index) => {
    const button = document.createElement("button");
    button.type = "button";
    button.className = "soundscape-search-result";
    button.dataset.searchIndex = String(index);
    const marker = document.createElement("span");
    marker.className = "soundscape-queue-index";
    marker.textContent = String(index + 1).padStart(2, "0");
    button.append(marker, createTextPair(item.title || "", [item.artist, item.album].filter(Boolean).join(" — ")));
    list.append(button);
  });
}

function renderQueue(): void {
  const list = ui("soundscape-queue");
  const count = ui("soundscape-queue-count");
  if (count) count.textContent = String(state.queue.length);
  const clear = ui("soundscape-clear-queue");
  if (clear) {
    const clearBlocked = state.source === "system" || !state.queue.length;
    if (typeof markGrayAffordance === "function") {
      markGrayAffordance(clear, clearBlocked, "soundscape_empty_queue");
    } else {
      (clear as HTMLButtonElement).disabled = clearBlocked;
      if (clearBlocked) (clear as HTMLElement).dataset.balloonHelpDisabled = "soundscape_empty_queue";
      else delete (clear as HTMLElement).dataset.balloonHelpDisabled;
    }
  }
  if (!list) return;
  list.replaceChildren();
  if (!state.queue.length) {
    const empty = document.createElement("p");
    empty.className = "soundscape-empty";
    empty.textContent =
      state.source === "system"
        ? translate("soundscape_system_waiting", "Start something in Music; it will appear here.")
        : translate("soundscape_empty_queue", "Choose music to begin.");
    list.append(empty);
    return;
  }
  state.queue.forEach((item, index) => {
    const row = document.createElement("div");
    row.className = "soundscape-queue-item";
    row.classList.toggle("is-current", index === state.currentIndex);

    const marker = document.createElement("span");
    marker.className = "soundscape-queue-index";
    marker.textContent = String(index + 1).padStart(2, "0");
    row.append(marker);

    const select = document.createElement("button");
    select.type = "button";
    select.className = "soundscape-queue-select";
    select.dataset.queueIndex = String(index);
    const title = document.createElement("span");
    const artist = document.createElement("small");
    title.textContent = item.title || translate("untitled", "Untitled");
    artist.textContent = item.unavailable
      ? translate("soundscape_track_unavailable", "Choose this file again to play it.")
      : item.artist || sourceLabel();
    select.append(title, artist);
    row.append(select);

    if (item.source !== "system") {
      const remove = document.createElement("button");
      remove.type = "button";
      remove.className = "soundscape-queue-remove";
      remove.dataset.removeQueueIndex = String(index);
      remove.setAttribute("aria-label", translate("soundscape_remove_track", "Remove track"));
      remove.textContent = "×";
      row.append(remove);
    }
    list.append(row);
  });
}

function momentTitle(moment: SoundscapeMoment): string {
  // The writer's own name always wins; the cell name is only the default for
  // a moment saved with nothing playing.
  const track = moment.queue[moment.currentIndex]?.title || cellName(moment.style || ({} as SoundscapeStyle));
  return moment.name || `${track} · ${formatMomentTime(moment.createdAt)}`;
}

function renderSaved(): void {
  const list = ui("soundscape-saved-list");
  const count = ui("soundscape-saved-count");
  if (count) count.textContent = String(state.saved.length);
  if (!list) return;
  list.replaceChildren();
  if (!state.saved.length) {
    // Goal #2/#6: empty Saved names Choose Music — switch to Queue and open
    // the local picker so the step is tappable, not only descriptive.
    paintDeskIsland("projectDiskEmpty", list, {
      message: String(translate("soundscape_no_saved", "Your saved listening moments will appear here.")),
      actionLabel: String(translate("soundscape_choose_local", "Choose Music")),
      className: "soundscape-empty empty-next-note",
      onAction: () => {
        setActivePanel("queue", true);
        const local = ui<HTMLButtonElement>("soundscape-choose-local");
        if (local && !local.disabled) local.click();
        else local?.focus({ preventScroll: true });
      },
    });
  }
  state.saved.forEach((moment) => {
    const button = document.createElement("button");
    button.type = "button";
    button.className = "soundscape-saved-item";
    button.classList.toggle("is-selected", moment.id === state.selectedSavedId);
    button.dataset.savedId = moment.id;
    const copy = document.createElement("span");
    const title = document.createElement("strong");
    const detail = document.createElement("small");
    title.textContent = momentTitle(moment);
    const momentSource =
      moment.source === "system"
        ? translate("soundscape_system_source", "Music on This Mac")
        : translate("soundscape_local_source", "Local Audio");
    detail.textContent = `${momentSource} · ${styleSummary(moment.style)}`;
    copy.append(title, detail);
    // Saved rows stay a list: the crop reports the moment's own cell, but the
    // reach tint never runs behind a row, or neighbouring moments would
    // fight each other for the same paper.
    const swatch = document.createElement("span");
    swatch.className = "soundscape-saved-swatch";
    swatch.style.setProperty("--soundscape-swatch", fieldCrop(moment.style));
    swatch.title = styleDescription(moment.style);
    button.append(copy, swatch);
    list.append(button);
  });
  const selected = selectedMoment();
  if (ui("soundscape-restore")) (ui("soundscape-restore") as HTMLButtonElement).disabled = !selected;
  if (ui("soundscape-link-project")) (ui("soundscape-link-project") as HTMLButtonElement).disabled = !selected;
  if (ui("soundscape-rename-moment")) (ui("soundscape-rename-moment") as HTMLButtonElement).disabled = !selected;
  if (ui("soundscape-delete-moment")) (ui("soundscape-delete-moment") as HTMLButtonElement).disabled = !selected;
  updateRecoverAction();
}

// Renaming already existed: Use This Style writes the name and the sentence
// back to the selected moment. It was only reachable from the Style panel,
// so from Saved there was no sign a moment could be renamed at all. This is
// the missing entrance, not a second way to write the name — and it loads
// the moment's own style first, so writing the name back cannot quietly
// replace the style the moment was saved with.
function renameSelectedMoment(): void {
  const moment = selectedMoment();
  if (!moment) return;
  setStyle(moment.style || STYLE_PRESETS.standard, false);
  setActivePanel("style");
  const note = ui("soundscape-style-note");
  if (note) {
    note.hidden = false;
    ui("soundscape-style-note-toggle")?.setAttribute("aria-expanded", "true");
  }
  const name = ui<HTMLInputElement>("soundscape-style-name");
  if (name) name.value = moment.name || "";
  if (ui<HTMLTextAreaElement>("soundscape-style-sentence"))
    (ui<HTMLTextAreaElement>("soundscape-style-sentence") as HTMLTextAreaElement).value = moment.sentence || "";
  name?.focus();
  name?.select?.();
  setStatus(translate("soundscape_rename_hint", "Name it, then choose Use This Style."));
}

// Removing a saved moment is bookkeeping, not playback: nothing stops, and
// no audio file is touched. A project that pointed at this moment loses the
// link with it, or returning to that project's soundscape would keep naming
// a moment that is no longer there.
async function deleteSelectedMoment(): Promise<void> {
  const moment = selectedMoment();
  if (!moment) return;
  const title = momentTitle(moment);
  if (typeof showSystemModal === "function") {
    const answer = await showSystemModal(
      translate("soundscape_delete_confirm", `Remove “${title}” from Saved? The music itself is untouched.`, title),
      "confirm",
      { confirmKey: "soundscape_delete_moment", defaultAction: "cancel", danger: true },
    );
    if (answer !== "yes") return;
  }
  const index = state.saved.findIndex((item) => item.id === moment.id);
  state.saved = state.saved.filter((item) => item.id !== moment.id);
  for (const projectId of Object.keys(state.projectLinks || {})) {
    if (state.projectLinks[projectId] === moment.id) delete state.projectLinks[projectId];
  }
  const next = state.saved[Math.min(Math.max(index, 0), state.saved.length - 1)];
  state.selectedSavedId = next?.id || "";
  persist();
  renderSaved();
  setStatus(translate("soundscape_moment_deleted", "Removed from Saved. The music keeps playing."));
}

// A saved moment can outlive its source: a local file is gone after reload,
// and a Music track can be removed from the library. Recovery hands the user
// back to the real source instead of substituting similar music.
function momentUnavailable(moment: SoundscapeMoment | null = selectedMoment()): boolean {
  if (!moment) return false;
  if (moment.source === "system") return false;
  // Downloads made before refs were kept cannot be found again by path.
  if (moment.source === "gamdl") return !moment.queue.some((item) => item.ref);
  if (moment.source === "ipod-ads") return !moment.queue.some((item) => item.url);
  return !moment.queue.some((item) => sessionLocalUrls.get(item.id));
}

function updateRecoverAction(): void {
  const button = ui<HTMLButtonElement>("soundscape-recover-moment");
  if (!button) return;
  const moment = selectedMoment();
  const needed = momentUnavailable(moment);
  button.disabled = !needed;
  if (moment?.source === "gamdl") {
    button.textContent = translate("soundscape_gamdl_fetch_again", "Fetch the Link Again");
    return;
  }
  button.textContent =
    moment?.source === "system"
      ? translate("soundscape_find_again_music", "Find It in Music")
      : translate("soundscape_choose_local_again", "Choose the Files Again");
}

function recoverSelectedMoment(): void {
  const moment = selectedMoment();
  if (!moment) return;
  if (moment.source === "system") {
    void openSystemMusic();
    return;
  }
  if (moment.source === "ipod-ads") {
    void loadIpodAdPlaylistFromSoundscape();
    return;
  }
  if (moment.source === "gamdl") {
    const sourceUrl = moment.queue.find((item) => item.sourceUrl)?.sourceUrl || "";
    if (sourceUrl) {
      void downloadFromAppleMusic(sourceUrl);
    } else {
      setActivePanel("queue");
      ui("soundscape-gamdl-input")?.focus();
    }
    return;
  }
  promptSoundscapeLocalFiles();
}

function renderAll(): void {
  renderQueue();
  renderNowPlaying();
  renderSaved();
  updateStyleVisuals();
  setActivePanel(state.activePanel, false, false);
}

function revokeLocalQueueUrls(): void {
  for (const url of sessionLocalUrls.values()) URL.revokeObjectURL(url);
  sessionLocalUrls.clear();
}

function systemMusicError(error: unknown): string {
  const code = (error as { code?: string } | null)?.code || "";
  if (code === "automation_denied") {
    return translate(
      "soundscape_system_permission",
      "Allow AI System 6 to control Music in System Settings, then try again.",
    );
  }
  if (code === "mac_only") {
    return translate("soundscape_system_mac_only", "Music control is available on the host Mac only.");
  }
  if (code === "music_unavailable") {
    return translate("soundscape_system_unavailable", "Open the Music app, then try again.");
  }
  if (code === "local_music_bridge_unavailable") {
    return translate("soundscape_local_bridge_unavailable", "Start AI System 6 on this Mac, then connect again.");
  }
  return translate("soundscape_system_failed", "Music on this Mac did not respond.");
}

async function requestSystemMusic(
  action = "state",
  payload: Record<string, unknown> = {},
): Promise<SoundscapeSystemSnapshot> {
  const capabilities = window.AISystem6Capabilities as SoundscapeCapabilityRouter;
  const publicWeb = window.AISystem6LocalLMStudio?.isPublicWebMode?.();
  let response: Response;
  try {
    response = (await capabilities.requestService("system.music", {
      action,
      payload,
      publicWeb,
    })) as Response;
  } catch {
    const error = new Error("Local Music bridge unavailable.") as Error & { code?: string };
    error.code = "local_music_bridge_unavailable";
    throw error;
  }
  const data = (await response.json().catch(() => ({}))) as SoundscapeSystemSnapshot;
  if (!response.ok || data.available === false) {
    const error = new Error(data.error || "Music command failed.") as Error & { code?: string };
    error.code = data.code || "music_command_failed";
    throw error;
  }
  return data;
}

function systemItem(track: SoundscapeSystemTrack): SoundscapeQueueItem {
  return {
    id: `system-${track.persistentId || track.id || safeId()}`,
    source: "system",
    persistentId: track.persistentId || "",
    title: track.title || translate("untitled", "Untitled"),
    artist: track.artist || "",
    album: track.album || "",
    artwork: "",
    duration: Number(track.duration) || 0,
    unavailable: false,
  };
}

function applySystemSnapshot(snapshot: SoundscapeSystemSnapshot, persistNow = true): void {
  systemMusicConnected = true;
  localAudio.pause();
  state.source = "system";
  state.playerState = snapshot.playerState || "stopped";
  state.position = Number(snapshot.position) || 0;
  state.volume = clamp(snapshot.volume);
  state.muted = Boolean(snapshot.muted);
  state.shuffle = Boolean(snapshot.shuffle);
  state.shuffleKind = normalizeShuffleKind(snapshot.shuffleMode);
  state.repeat = normalizeRepeat(snapshot.repeat);
  if (snapshot.track) {
    state.queue = [systemItem(snapshot.track)];
    state.currentIndex = 0;
  } else {
    state.queue = [];
    state.currentIndex = -1;
  }
  renderAll();
  if (persistNow) persist();
  else notifyPlayerListeners();
}

async function connectSystemMusic(options: { quiet?: boolean } = {}): Promise<boolean> {
  if (window.AISystem6LocalLMStudio?.isSafariPublicWebUnsupported?.()) {
    if (!options.quiet) {
      setStatus(
        translate(
          "soundscape_safari_unsupported",
          "Safari cannot reach Music on this Mac from this page. Open the desk in Chrome, or use AI System 6 on the Mac.",
        ),
      );
    }
    return false;
  }
  if (!options.quiet) setStatus(translate("soundscape_system_connecting", "Connecting to Music on this Mac..."));
  try {
    const snapshot = await requestSystemMusic("state");
    applySystemSnapshot(snapshot);
    if (!options.quiet) {
      setStatus(translate("soundscape_system_ready", "Music on this Mac is connected."));
    }
    return true;
  } catch (error) {
    if (!options.quiet) setStatus(systemMusicError(error));
    return false;
  }
}

async function syncSystemMusic(): Promise<void> {
  // The strip keeps playing status live after the window closes: the sync
  // only requires a real system source, never a visible Soundscape window.
  // (The old `is-hidden` check stopped polling as soon as the window was
  // collapsed, so a closed window froze the strip's Play/Pause button.)
  if (!systemMusicConnected || state.source !== "system" || systemRequestInFlight) return;
  systemRequestInFlight = true;
  try {
    const snapshot = await requestSystemMusic("state");
    applySystemSnapshot(snapshot, false);
  } catch (error) {
    systemMusicConnected = false;
    setStatus(systemMusicError(error));
    updateTransport();
  } finally {
    systemRequestInFlight = false;
  }
}

async function runSystemAction(
  action: string,
  payload: Record<string, unknown> = {},
): Promise<SoundscapeSystemSnapshot | null> {
  if (!systemMusicConnected && !(await connectSystemMusic())) return null;
  try {
    const snapshot = await requestSystemMusic(action, payload);
    applySystemSnapshot(snapshot);
    return snapshot;
  } catch (error) {
    setStatus(systemMusicError(error));
    return null;
  }
}

async function openSystemMusic(): Promise<void> {
  try {
    const snapshot = await requestSystemMusic("open");
    applySystemSnapshot(snapshot);
    setStatus(translate("soundscape_system_opened", "Music is open."));
  } catch (error) {
    setStatus(systemMusicError(error));
  }
}

async function searchSystemLibrary(query: unknown): Promise<void> {
  const term = String(query || "").trim();
  if (!term) return;
  if (!systemMusicConnected && !(await connectSystemMusic())) return;
  setStatus(translate("soundscape_searching", "Searching your Music library..."));
  try {
    const response = await requestSystemMusic("search-library", { query: term });
    searchResults = (response.results || [])
      .map((item) => ({
        ...systemItem(item),
        query: term,
      }))
      .filter((item) => item.persistentId);
    renderSearchResults();
    setStatus(
      searchResults.length
        ? translate("soundscape_system_ready", "Music on this Mac is connected.")
        : translate("soundscape_no_results", "No songs found in your library."),
    );
  } catch (error) {
    searchResults = [];
    renderSearchResults();
    setStatus(systemMusicError(error));
  }
}

// Apple Music links are fetched on the writer's own Mac: directly when this
// desk is served from it, through the loopback bridge from a public page
// (VPS or Pages). The browser sends a link and the formats it can play and
// gets finished audio back; cookies, tokens and tool output never reach it.
const GAMDL_SIGNATURE_REFRESH_MS = 11 * 60 * 60 * 1000;
const GAMDL_CACHE_NOTICE_KEY = "ai-system-6-soundscape-gamdl-cache-notice";
let gamdlPlayable: { alac: boolean; flac: boolean; aac: boolean } | null = null;
const gamdlNoticesShown = new Set<string>();

function gamdlPublicWeb(): boolean {
  return window.AISystem6LocalLMStudio?.isPublicWebMode?.() === true;
}

// What this browser can play decides the quality; the writer never picks.
function gamdlPlayableFormats(): { alac: boolean; flac: boolean; aac: boolean } {
  if (gamdlPlayable) return gamdlPlayable;
  let probe: HTMLAudioElement | null = null;
  try {
    probe = document.createElement("audio");
  } catch {}
  const can = (type: string) => {
    try {
      return Boolean(probe?.canPlayType?.(type));
    } catch {
      return false;
    }
  };
  gamdlPlayable = { alac: can('audio/mp4; codecs="alac"'), flac: can("audio/flac"), aac: true };
  return gamdlPlayable;
}

function gamdlCodeError(code: string): Error {
  const error = new Error(code) as Error & { code?: string };
  error.code = code;
  return error;
}

async function gamdlRequest(
  input: Record<string, unknown>,
): Promise<{ response: Response; data: SoundscapeGamdlResponse }> {
  const capabilities = window.AISystem6Capabilities as SoundscapeCapabilityRouter;
  let response: Response;
  try {
    response = (await capabilities.requestService("soundscape.gamdl", {
      ...input,
      publicWeb: gamdlPublicWeb(),
    })) as Response;
  } catch {
    throw gamdlCodeError("local_music_bridge_unavailable");
  }
  const data = (await response.json().catch(() => ({}))) as SoundscapeGamdlResponse;
  return { response, data };
}

function gamdlBridgeToken(): string {
  try {
    return localStorage.getItem(window.AISystem6LocalBridge?.tokenKey || "") || "";
  } catch {
    return "";
  }
}

function forgetGamdlBridgeToken(): void {
  try {
    localStorage.removeItem(window.AISystem6LocalBridge?.tokenKey || "");
  } catch {}
}

function gamdlMediaUrl(url: unknown): string {
  if (!url) return "";
  return gamdlPublicWeb() && String(url).startsWith("/")
    ? `${window.AISystem6LocalBridge?.origin || ""}${url}`
    : String(url);
}

function localGamdlPath(ref: SoundscapeGamdlRef): string {
  return `/api/music/gamdl/files/${ref.cacheKey}/${ref.quality}/${ref.file}`;
}

function gamdlError(code: unknown): string {
  const messages: Record<string, [string, string]> = {
    gamdl_cookies_missing: ["soundscape_gamdl_cookies_missing", "Apple Music cookies are missing on this Mac."],
    gamdl_cookies_expired: [
      "soundscape_gamdl_cookies_expired",
      "The Apple Music cookies on this Mac have expired. Export them again.",
    ],
    gamdl_unavailable: ["soundscape_gamdl_unavailable", "No Apple Music download tool is installed on this Mac."],
    gamdl_queue_full: ["soundscape_gamdl_busy", "Five downloads are already waiting."],
    gamdl_invalid_url: ["soundscape_gamdl_invalid_url", "Paste an Apple Music album, song or playlist link."],
    apple_music_unsupported_kind: [
      "soundscape_gamdl_unsupported_kind",
      "Soundscape takes album, song and playlist links, not videos, stations or artists.",
    ],
    gamdl_too_many_tracks: ["soundscape_gamdl_too_many_tracks", "That link has more than 200 tracks."],
    gamdl_library_full: ["soundscape_gamdl_library_full", "The Soundscape download folder on this Mac is full."],
    bridge_rate_limited: [
      "soundscape_gamdl_rate_limited",
      "This page has started many downloads in the last hour. Try again later.",
    ],
    bridge_downloads_disabled: [
      "soundscape_gamdl_bridge_disabled",
      "Downloads from web pages are turned off on this Mac.",
    ],
    bridge_pairing_denied: ["soundscape_gamdl_pairing_denied", "Not allowed on the Mac. Nothing was downloaded."],
    bridge_popup_blocked: ["soundscape_gamdl_popup_blocked", "Allow pop-ups for this page, then press Download again."],
    bridge_safari_https: [
      "soundscape_gamdl_safari_https",
      "Safari cannot reach this Mac from here. Use the Mac app or Chrome.",
    ],
    consent_declined: ["soundscape_gamdl_consent_declined", "Nothing was downloaded."],
    local_music_bridge_unavailable: [
      "soundscape_local_bridge_unavailable",
      "Start AI System 6 on this Mac, then connect again.",
    ],
  };
  const [key, fallback] = messages[code as string] || ["soundscape_gamdl_failed", "The download did not complete."];
  return translate(key || "", fallback || "");
}

function gamdlQualityLabel(quality: unknown, sample?: SoundscapeGamdlSample): string {
  if (quality === "aac") return "AAC";
  const name = quality === "flac" ? "FLAC" : "ALAC";
  const bits = sample?.bitDepth ? `${sample.bitDepth}-bit` : "";
  const rate = sample?.sampleRate ? `${Number((sample.sampleRate / 1000).toFixed(1))} kHz` : "";
  const detail = [bits, rate].filter(Boolean).join("/");
  return `${translate("soundscape_gamdl_lossless", "Lossless", name)} ${name}${detail ? ` ${detail}` : ""}`;
}

function gamdlFallbackNote(reason: unknown): string {
  if (reason === "lossless_login_required")
    return translate("soundscape_gamdl_fallback_login", "the lossless engine is not signed in");
  if (reason === "lossless_wake_timeout")
    return translate("soundscape_gamdl_fallback_wake", "the lossless engine did not start");
  return translate("soundscape_gamdl_fallback_other", "lossless was not available");
}

function noticeOnce(key: string, message: string): void {
  if (gamdlNoticesShown.has(key) || typeof pushSystemNotification !== "function") return;
  gamdlNoticesShown.add(key);
  pushSystemNotification(message);
}

function gamdlNotices(code: unknown, fallbackReason: unknown): void {
  if (code === "gamdl_cookies_missing" || code === "gamdl_cookies_expired") {
    noticeOnce(
      "cookies",
      translate(
        "soundscape_gamdl_cookies_steps",
        "To fetch Apple Music links, export your Apple Music cookies on this Mac, then try again.",
      ),
    );
  }
  if (fallbackReason === "lossless_login_required") {
    noticeOnce(
      "lossless-login",
      translate(
        "soundscape_gamdl_login_steps",
        "The lossless engine on this Mac has not signed in to an Apple ID, so this came in as AAC. Sign in once in Terminal with wrapper-lite's --login option; Soundscape never asks for your password.",
      ),
    );
  }
}

function gamdlCacheNoticeOnce(): void {
  try {
    if (localStorage.getItem(GAMDL_CACHE_NOTICE_KEY)) return;
    localStorage.setItem(GAMDL_CACHE_NOTICE_KEY, "1");
  } catch {
    return;
  }
  if (typeof pushSystemNotification === "function") {
    pushSystemNotification(
      translate(
        "soundscape_gamdl_cache_notice",
        "Downloaded music stays on this Mac in ~/.ai-system6/soundscape-gamdl. The same link plays again without downloading; delete that folder to free the space.",
      ),
    );
  }
}

function gamdlItem(item: SoundscapeGamdlResultItem, sourceUrl?: string): SoundscapeQueueItem {
  const ref = item.ref && typeof item.ref === "object" ? item.ref : null;
  return {
    id: `gamdl-${ref ? `${ref.cacheKey}-${ref.quality}-` : ""}${item.file || ""}`,
    source: "gamdl",
    title: item.title || translate("untitled", "Untitled"),
    artist: item.artist || translate("soundscape_gamdl_source", "Apple Music"),
    album: item.album || "",
    artwork: "",
    duration: Number(item.duration) || 0,
    url: gamdlMediaUrl(item.url),
    urlSignedAt: Date.now(),
    ref,
    sourceUrl: sourceUrl || "",
    unavailable: false,
  };
}

// A restored queue keeps only each track's ref; the playable URL is built
// again here — a plain path on this Mac, a fresh signed URL from a public
// page (signatures last 12 hours and die with a server restart).
async function ensureGamdlUrls(items: SoundscapeQueueItem[]): Promise<void> {
  const publicWeb = gamdlPublicWeb();
  const stale = (item: SoundscapeQueueItem) =>
    !item.url || (publicWeb && Date.now() - (Number(item.urlSignedAt) || 0) > GAMDL_SIGNATURE_REFRESH_MS);
  const missing = items.filter((item) => item?.source === "gamdl" && item.ref && stale(item));
  if (!missing.length) return;
  if (!publicWeb) {
    missing.forEach((item) => {
      item.url = localGamdlPath(item.ref as SoundscapeGamdlRef);
    });
    return;
  }
  try {
    const { response, data } = await gamdlRequest({ action: "sign", refs: missing.map((item) => item.ref) });
    if (!response.ok) return;
    missing.forEach((item, index) => {
      const url = Array.isArray(data.urls) ? data.urls[index] : "";
      if (url) {
        item.url = gamdlMediaUrl(url);
        item.urlSignedAt = Date.now();
      }
    });
  } catch {}
}

function setGamdlBusy(busy: boolean): void {
  const submit = ui<HTMLButtonElement>("soundscape-gamdl-submit");
  if (submit) submit.disabled = busy;
}

function finishGamdlForm(clearInput = true): void {
  if (gamdlJobTimer) {
    window.clearInterval(gamdlJobTimer);
    gamdlJobTimer = 0;
  }
  activeGamdlJobId = "";
  setGamdlBusy(false);
  const input = ui<HTMLInputElement>("soundscape-gamdl-input");
  if (input && clearInput) input.value = "";
}

function gamdlProgressStatus(data: SoundscapeGamdlResponse): string {
  if (data.status === "queued") return translate("soundscape_gamdl_queued", "Waiting for the download before it...");
  if (data.status === "waking")
    return translate("soundscape_gamdl_waking", "Waking the lossless engine (about 1-2 minutes)...");
  const done = Number(data.progress?.done) || 0;
  const total = Number(data.progress?.total) || 0;
  if (total > 0) return translate("soundscape_gamdl_progress", `Fetching ${done} of ${total}...`, done, total);
  return translate("soundscape_gamdl_started", "Fetching from Apple Music...");
}

async function applyGamdlResults(data: SoundscapeGamdlResponse): Promise<void> {
  const results = Array.isArray(data.results) ? data.results : [];
  const items = results.map((item) => gamdlItem(item, data.sourceUrl));
  if (systemMusicConnected) await requestSystemMusic("pause").catch(() => {});
  localAudio.pause();
  revokeLocalQueueUrls();
  state.source = "gamdl";
  state.playerState = "stopped";
  state.queue = items;
  state.currentIndex = 0;
  state.position = 0;
  state.muted = false;
  setActivePanel("queue");
  const quality = gamdlQualityLabel(data.quality, results[0]);
  const added = translate("soundscape_gamdl_done", `Added ${items.length} track(s)`, items.length);
  const note = data.fallbackReason ? ` (${gamdlFallbackNote(data.fallbackReason)})` : "";
  setStatus(`${added} · ${quality}${note}`);
  gamdlNotices("", data.fallbackReason);
  gamdlCacheNoticeOnce();
  await playIndex(0);
  setStatus(`${added} · ${quality}${note}`);
  persist();
  renderAll();
}

async function handleGamdlJobData(data: SoundscapeGamdlResponse): Promise<boolean> {
  if (data.status === "done" && Array.isArray(data.results) && data.results.length) {
    finishGamdlForm();
    await applyGamdlResults(data);
    return true;
  }
  if (data.status === "error" || data.status === "done") {
    finishGamdlForm(false);
    setStatus(gamdlError(data.code || "gamdl_failed"));
    gamdlNotices(data.code, "");
    return true;
  }
  setStatus(gamdlProgressStatus(data));
  return false;
}

async function pollGamdlJob(): Promise<void> {
  if (!activeGamdlJobId) {
    finishGamdlForm(false);
    return;
  }
  try {
    const { response, data } = await gamdlRequest({ jobId: activeGamdlJobId });
    if (!response.ok) throw gamdlCodeError(data.code || "gamdl_failed");
    await handleGamdlJobData(data);
  } catch (error) {
    finishGamdlForm(false);
    setStatus(gamdlError((error as { code?: string } | null)?.code));
  }
}

function openGamdlPairingWindow(): Window | null {
  const origin = window.AISystem6LocalBridge?.origin || "";
  const lang = String(document.documentElement.lang || "")
    .toLowerCase()
    .startsWith("zh")
    ? "zh"
    : "en";
  const url = `${origin}/bridge/pair?origin=${encodeURIComponent(window.location.origin)}&lang=${lang}`;
  try {
    return window.open(url, "ai-system6-bridge-pair", "popup,width=560,height=720");
  } catch {
    return null;
  }
}

// The pairing page on this Mac answers with postMessage, from its own
// loopback origin only; anything else is ignored.
function waitForGamdlPairing(popup: Window | null): Promise<string> {
  return new Promise((resolve) => {
    const origin = window.AISystem6LocalBridge?.origin || "";
    let settled = false;
    let closedTimer = 0;
    let timeout = 0;
    const finish = (outcome: string) => {
      if (settled) return;
      settled = true;
      window.removeEventListener("message", onMessage);
      window.clearInterval(closedTimer);
      window.clearTimeout(timeout);
      resolve(outcome);
    };
    const onMessage = (event: MessageEvent) => {
      if (event.origin !== origin || (event.source as unknown) !== popup) return;
      if (event.data?.type === "ai-system6-bridge-paired" && typeof event.data.token === "string") {
        try {
          localStorage.setItem(window.AISystem6LocalBridge?.tokenKey || "", event.data.token);
        } catch {}
        finish("paired");
      } else if (event.data?.type === "ai-system6-bridge-denied") {
        finish("denied");
      }
    };
    window.addEventListener("message", onMessage);
    closedTimer = window.setInterval(() => {
      if (popup?.closed) window.setTimeout(() => finish("closed"), 400);
    }, 800);
    timeout = window.setTimeout(() => finish("timeout"), 10 * 60 * 1000);
  });
}

async function readGamdlStatus(): Promise<SoundscapeGamdlResponse> {
  const { response, data } = await gamdlRequest({ action: "status" });
  if (!response.ok) throw gamdlCodeError(data.code || "local_music_bridge_unavailable");
  return data;
}

async function ensureGamdlConsent(status: SoundscapeGamdlResponse): Promise<boolean> {
  if (status.consent) return true;
  if (typeof showSystemModal !== "function") return false;
  const answer = await showSystemModal(
    translate(
      "soundscape_gamdl_consent",
      "This uses your own Apple Music subscription to save music you are entitled to listen to, on this Mac, for your personal listening. Follow the Apple Media Services terms and the law where you live; whether to use it is your decision and responsibility. AI System 6 is not affiliated with Apple and does not provide, host or distribute any audio. Downloads rely on third-party open-source tools whose behavior this project does not guarantee.",
    ),
    "confirm",
    { confirmKey: "soundscape_gamdl_consent_accept", defaultAction: "cancel" },
  );
  if (answer !== "yes") return false;
  const { response } = await gamdlRequest({ action: "consent" });
  return response.ok;
}

async function downloadFromAppleMusic(text?: unknown): Promise<void> {
  const link = String(text || "").trim();
  if (!link || activeGamdlJobId) return;
  const publicWeb = gamdlPublicWeb();
  if (publicWeb && window.AISystem6LocalLMStudio?.isSafariPublicWebUnsupported?.()) {
    setStatus(gamdlError("bridge_safari_https"));
    return;
  }
  // A pop-up opens only inside the click that asked for it, so an unpaired
  // public page opens the Mac's pairing page before waiting on anything.
  let popup = publicWeb && !gamdlBridgeToken() ? openGamdlPairingWindow() : null;
  setGamdlBusy(true);
  setStatus(translate("soundscape_gamdl_checking", "Checking this Mac..."));
  try {
    let status = await readGamdlStatus();
    if (publicWeb && (status.paired === false || status.consent === false)) {
      if (!popup || popup.closed) popup = openGamdlPairingWindow();
      if (!popup) throw gamdlCodeError("bridge_popup_blocked");
      setStatus(translate("soundscape_gamdl_pairing", "Allow this page in the window that opened from this Mac."));
      const outcome = await waitForGamdlPairing(popup);
      if (outcome !== "paired") throw gamdlCodeError("bridge_pairing_denied");
      status = await readGamdlStatus();
      if (status.paired === false) throw gamdlCodeError("bridge_pairing_denied");
    } else if (popup && !popup.closed) {
      popup.close();
    }
    if (!publicWeb && !(await ensureGamdlConsent(status))) throw gamdlCodeError("consent_declined");
    const { response, data } = await gamdlRequest({ url: link, playable: gamdlPlayableFormats() });
    if (!response.ok) {
      if (data.code === "bridge_pairing_required") forgetGamdlBridgeToken();
      throw gamdlCodeError(data.code || "gamdl_failed");
    }
    if (await handleGamdlJobData(data)) return;
    activeGamdlJobId = data.jobId || "";
    if (!activeGamdlJobId) {
      finishGamdlForm(false);
      return;
    }
    if (!gamdlJobTimer) gamdlJobTimer = window.setInterval(pollGamdlJob, GAMDL_POLL_MS);
  } catch (error) {
    finishGamdlForm(false);
    setStatus(gamdlError((error as { code?: string } | null)?.code));
    gamdlNotices((error as { code?: string } | null)?.code, "");
  }
}

// One Choose-button picker for the whole desktop, not a permanent hidden
// file input parked in the markup.
function promptSoundscapeLocalFiles(): void {
  openTransientFilePicker({ accept: "audio/*", multiple: true, onSelect: chooseLocalFiles });
}

async function chooseLocalFiles(files?: ArrayLike<File> | null): Promise<void> {
  const audioFiles = Array.from(files || []).filter(
    (file) => file.type.startsWith("audio/") || /\.(mp3|m4a|aac|wav|aiff|flac|ogg)$/i.test(file.name),
  );
  if (!audioFiles.length) return;
  if (systemMusicConnected) await requestSystemMusic("pause").catch(() => {});
  localAudio.pause();
  revokeLocalQueueUrls();
  state.source = "local";
  state.playerState = "stopped";
  state.queue = audioFiles.map((file) => {
    const id = safeId();
    const url = URL.createObjectURL(file);
    sessionLocalUrls.set(id, url);
    return {
      id,
      source: "local",
      title: file.name.replace(/\.[^.]+$/, ""),
      artist: translate("soundscape_local_source", "Local Audio"),
      album: "",
      artwork: "",
      duration: 0,
      url,
      unavailable: false,
    };
  });
  state.currentIndex = 0;
  state.position = 0;
  state.muted = false;
  setStatus(translate("soundscape_local_ready", `${audioFiles.length} local tracks ready.`, audioFiles.length));
  setActivePanel("queue");
  await playIndex(0);
  persist();
  renderAll();
}

function missingItemMessage(item?: SoundscapeQueueItem | null): string {
  return item?.source === "gamdl"
    ? translate("soundscape_gamdl_missing", "This download is not on this Mac anymore. Fetch the link again.")
    : translate("soundscape_local_missing", "Choose the local files again to resume this moment.");
}

async function playLocalIndex(index: number, startAt = 0, retried = false): Promise<boolean> {
  const item = state.queue[index];
  if (item?.source === "gamdl") await ensureGamdlUrls(state.queue);
  if (!item?.url) {
    setStatus(missingItemMessage(item));
    return false;
  }
  state.source = item.source === "gamdl" ? "gamdl" : item.source === "ipod-ads" ? "ipod-ads" : "local";
  state.currentIndex = index;
  state.playerState = "paused";
  if (localAudio.src !== item.url) localAudio.src = item.url;
  localAudio.volume = state.muted ? 0 : state.volume / 100;
  ensureAudioAnalyser();
  if (startAt > 0) {
    const seek = () => {
      localAudio.currentTime = Math.min(startAt, Number(localAudio.duration) || startAt);
      localAudio.removeEventListener("loadedmetadata", seek);
    };
    if (localAudio.readyState >= 1) seek();
    else localAudio.addEventListener("loadedmetadata", seek);
  }
  try {
    await localAudio.play();
    state.playerState = "playing";
    setStatus(translate("soundscape_playing", "Playing."));
    return true;
  } catch (error) {
    // A download's URL can go stale: its signature expires, or the Mac's
    // server restarted and signs with a new key. Sign again once and retry;
    // a browser refusing autoplay is not that, so it is left alone.
    if (
      item.source === "gamdl" &&
      item.ref &&
      !retried &&
      (error as { name?: string } | null)?.name !== "NotAllowedError"
    ) {
      item.url = "";
      return playLocalIndex(index, startAt, true);
    }
    setStatus(translate("soundscape_playback_failed", "Playback could not start."));
    return false;
  }
}

async function playSystemItem(item: SoundscapeQueueItem | null | undefined, startAt = 0): Promise<boolean> {
  if (!item?.persistentId) {
    setStatus(translate("soundscape_system_track_missing", "Find this track again in Music."));
    return false;
  }
  const snapshot = await runSystemAction("play-library-track", { persistentId: item.persistentId });
  if (!snapshot) return false;
  if (startAt > 0) await runSystemAction("set-position", { position: startAt });
  setStatus(translate("soundscape_playing", "Playing."));
  return true;
}

async function playIndex(index: number, startAt = 0): Promise<boolean> {
  const item = state.queue[index];
  if (!item) return false;
  state.currentIndex = index;
  state.position = startAt;
  renderQueue();
  renderNowPlaying();
  const played = item.source === "system" ? await playSystemItem(item, startAt) : await playLocalIndex(index, startAt);
  renderAll();
  persist();
  return played;
}

async function togglePlay(): Promise<void> {
  if (state.source === "system") {
    const snapshot = await runSystemAction("play-pause");
    if (snapshot) {
      setStatus(
        snapshot.playerState === "playing"
          ? translate("soundscape_playing", "Playing.")
          : translate("soundscape_paused", "Paused."),
      );
    }
    return;
  }
  const item = currentItem();
  if (!item) return;
  if (isPlaying()) {
    localAudio.pause();
    state.playerState = "paused";
    setStatus(translate("soundscape_paused", "Paused."));
  } else if (localAudio.src) {
    await localAudio
      .play()
      .catch(() => setStatus(translate("soundscape_playback_failed", "Playback could not start.")));
  } else {
    await playIndex(state.currentIndex, state.position);
  }
  updateTransport();
  persist();
}

function randomQueueIndex(): number {
  if (state.queue.length < 2) return state.currentIndex;
  let nextIndex = state.currentIndex;
  while (nextIndex === state.currentIndex) nextIndex = Math.floor(Math.random() * state.queue.length);
  return nextIndex;
}

async function moveTrack(delta: number): Promise<void> {
  if (state.source === "system") {
    await runSystemAction(delta > 0 ? "next" : "previous");
    return;
  }
  if (!state.queue.length) return;
  if (delta < 0 && localAudio.currentTime > 3) {
    localAudio.currentTime = 0;
    return;
  }
  let nextIndex = state.shuffle ? randomQueueIndex() : state.currentIndex + delta;
  if (nextIndex >= state.queue.length) nextIndex = state.repeat === "all" ? 0 : -1;
  if (nextIndex < 0) nextIndex = state.repeat === "all" ? state.queue.length - 1 : 0;
  if (nextIndex >= 0) await playIndex(nextIndex);
}

async function cycleRepeat(): Promise<void> {
  await setRepeatMode(REPEAT_MODES[(REPEAT_MODES.indexOf(state.repeat) + 1) % REPEAT_MODES.length]);
}

// The deck key cycles; the menu names all three modes and picks one directly,
// the way a System 6 menu shows a closed set with the active row checked.
// The kind is Music's own setting. Choosing one never switches shuffle on:
// that is a separate row, exactly as Music separates the two groups.
async function setShuffleKind(kind: unknown): Promise<void> {
  const next = normalizeShuffleKind(kind);
  state.shuffleKind = next;
  if (state.source === "system") await runSystemAction("set-shuffle-mode", { mode: next });
  else persist();
  setStatus(translate(`soundscape_shuffle_kind_${next}`, next));
}

async function setRepeatMode(mode: unknown): Promise<void> {
  const next = normalizeRepeat(mode);
  state.repeat = next;
  if (state.source === "system") await runSystemAction("set-repeat", { mode: next });
  else {
    localAudio.loop = next === "one";
    persist();
    updateTransport();
  }
  setStatus(repeatLabel());
}

async function toggleShuffle(): Promise<void> {
  await setShuffle(!state.shuffle);
}

// Music names shuffle as a closed set too, so the menu picks a state instead
// of flipping whatever it currently is. Music's shuffle *kind* (songs, album,
// grouping) is not exposed here: the bridge only reads a boolean, and naming
// a mode Soundscape cannot read would be a claim it can't back.
async function setShuffle(enabled: unknown): Promise<void> {
  const next = Boolean(enabled);
  state.shuffle = next;
  if (state.source === "system") await runSystemAction("set-shuffle", { enabled: next });
  else {
    persist();
    updateTransport();
  }
  setStatus(
    next ? translate("soundscape_shuffle_on", "Shuffle on.") : translate("soundscape_shuffle_off", "Shuffle off."),
  );
}

async function toggleMute(): Promise<void> {
  if (state.source === "system") {
    await runSystemAction("toggle-mute");
    return;
  }
  state.muted = !state.muted;
  localAudio.volume = state.muted ? 0 : state.volume / 100;
  persist();
  updateTransport();
}

async function removeQueueIndex(index: number): Promise<void> {
  if (!["local", "gamdl"].includes(state.source) || !state.queue[index]) return;
  const wasCurrent = index === state.currentIndex;
  const removed = state.queue.splice(index, 1)[0] as SoundscapeQueueItem;
  const url = sessionLocalUrls.get(removed.id);
  if (url) URL.revokeObjectURL(url);
  sessionLocalUrls.delete(removed.id);
  if (!state.queue.length) {
    localAudio.pause();
    localAudio.removeAttribute("src");
    state.currentIndex = -1;
    state.position = 0;
    state.playerState = "stopped";
  } else if (wasCurrent) {
    state.currentIndex = Math.min(index, state.queue.length - 1);
    await playIndex(state.currentIndex);
    return;
  } else if (index < state.currentIndex) {
    state.currentIndex -= 1;
  }
  persist();
  renderAll();
}

function clearLocalQueue(): void {
  if (!["local", "gamdl"].includes(state.source)) {
    setStatus(translate("soundscape_system_queue_managed", "Manage the Apple Music queue in Music."));
    return;
  }
  localAudio.pause();
  localAudio.removeAttribute("src");
  revokeLocalQueueUrls();
  state.queue = [];
  state.currentIndex = -1;
  state.position = 0;
  state.playerState = "stopped";
  persist();
  renderAll();
  setStatus(translate("soundscape_queue_cleared", "Queue cleared."));
}

async function handleLocalEnded(): Promise<void> {
  if (state.repeat === "one") {
    localAudio.currentTime = 0;
    await localAudio.play().catch(() => {});
    return;
  }
  if (state.queue.length > 1) {
    if (state.shuffle) {
      await playIndex(randomQueueIndex());
      return;
    }
    if (state.currentIndex < state.queue.length - 1) {
      await playIndex(state.currentIndex + 1);
      return;
    }
    if (state.repeat === "all") {
      await playIndex(0);
      return;
    }
  } else if (state.repeat === "all" && state.queue.length === 1) {
    await playIndex(0);
    return;
  }
  state.position = 0;
  state.playerState = "stopped";
  updateTransport();
  persist();
  setStatus(translate("soundscape_finished", "Finished."));
}

function saveMoment(): void {
  const item = currentItem();
  if (!item) return;
  const now = new Date();
  const moment: SoundscapeMoment = {
    id: safeId(),
    createdAt: now.toISOString(),
    name: ui<HTMLInputElement>("soundscape-style-name")?.value.trim() || "",
    sentence: ui<HTMLTextAreaElement>("soundscape-style-sentence")?.value.trim() || "",
    source: state.source,
    queue: serializeQueue(),
    currentIndex: state.currentIndex,
    position: currentPosition(),
    volume: state.volume,
    muted: state.muted,
    shuffle: state.shuffle,
    repeat: state.repeat,
    style: { ...state.style },
  };
  state.saved.unshift(moment);
  state.saved = state.saved.slice(0, MAX_SAVED_MOMENTS);
  state.selectedSavedId = moment.id;
  persist();
  renderSaved();
  setActivePanel("saved");
  setStatus(translate("soundscape_moment_saved", "This moment is saved."));
}

async function restoreMoment(moment: SoundscapeMoment | null = selectedMoment()): Promise<void> {
  if (!moment) return;
  state.source = normalizeSource(moment.source);
  state.queue = moment.queue.map((item) => {
    const url =
      item.source === "local" ? sessionLocalUrls.get(item.id) || "" : item.source === "ipod-ads" ? item.url || "" : "";
    return {
      ...item,
      source: normalizeSource(item.source),
      url,
      unavailable: (item.source === "local" && !url) || (item.source === "gamdl" && !item.ref),
    };
  });
  await ensureGamdlUrls(state.queue);
  state.currentIndex = Math.max(0, Math.min(moment.currentIndex, state.queue.length - 1));
  state.position = Number(moment.position) || 0;
  state.volume = clamp(moment.volume);
  state.muted = Boolean(moment.muted);
  state.shuffle = Boolean(moment.shuffle);
  state.repeat = normalizeRepeat(moment.repeat);
  setStyle(moment.style || STYLE_PRESETS.standard, false);
  localAudio.volume = state.muted ? 0 : state.volume / 100;
  localAudio.loop = state.repeat === "one";
  if (ui<HTMLInputElement>("soundscape-style-name"))
    (ui<HTMLInputElement>("soundscape-style-name") as HTMLInputElement).value = moment.name || "";
  if (ui<HTMLTextAreaElement>("soundscape-style-sentence"))
    (ui<HTMLTextAreaElement>("soundscape-style-sentence") as HTMLTextAreaElement).value = moment.sentence || "";
  renderAll();
  if (moment.source === "system") {
    await playIndex(state.currentIndex, state.position);
  } else if (currentItem()?.url) {
    await playIndex(state.currentIndex, state.position);
  } else {
    setStatus(missingItemMessage(currentItem()));
  }
  persist();
  if (moment.source === "system" || currentItem()?.url) {
    setStatus(translate("soundscape_moment_restored", "You are back in this moment."));
  }
}

function applyStyleToSelected(): void {
  const moment = selectedMoment();
  if (moment) {
    moment.style = { ...state.style };
    moment.name = ui<HTMLInputElement>("soundscape-style-name")?.value.trim() || moment.name || "";
    moment.sentence = ui<HTMLTextAreaElement>("soundscape-style-sentence")?.value.trim() || moment.sentence || "";
    setStatus(translate("soundscape_moment_updated", "The saved style is updated."));
    renderSaved();
  }
  persist();
}

function projectName(project: ProjectRecord): string {
  if (typeof projectDisplayName === "function") return projectDisplayName(project);
  return project?.name || translate("projects", "Project");
}

function linkSelectedToProject(): void {
  const moment = selectedMoment();
  const project = activeProject();
  if (!moment || !project) {
    setStatus(translate("soundscape_project_missing", "Mount a project first."));
    return;
  }
  state.projectLinks[project.id] = moment.id;
  persist();
  setStatus(translate("soundscape_project_linked", `Added to ${projectName(project)}.`, projectName(project)));
}

async function restoreProjectSoundscape(): Promise<void> {
  const project = activeProject();
  if (!project) {
    setStatus(translate("soundscape_project_missing", "Mount a project first."));
    return;
  }
  const momentId = state.projectLinks[project.id];
  const moment = state.saved.find((item) => item.id === momentId);
  if (!moment) {
    setStatus(translate("soundscape_project_no_soundscape", "This project has no saved soundscape."));
    return;
  }
  state.selectedSavedId = moment.id;
  await restoreMoment(moment);
  setStatus(translate("soundscape_project_restored", "Project soundscape restored."));
}

function selectSavedMoment(momentId: string): void {
  state.selectedSavedId = momentId;
  const moment = selectedMoment();
  if (moment) {
    setStyle(moment.style || STYLE_PRESETS.standard, false);
    if (ui<HTMLInputElement>("soundscape-style-name"))
      (ui<HTMLInputElement>("soundscape-style-name") as HTMLInputElement).value = moment.name || "";
    if (ui<HTMLTextAreaElement>("soundscape-style-sentence"))
      (ui<HTMLTextAreaElement>("soundscape-style-sentence") as HTMLTextAreaElement).value = moment.sentence || "";
  }
  persist();
  renderSaved();
}

function bindMediaSession(): void {
  if (!("mediaSession" in navigator)) return;
  navigator.mediaSession.setActionHandler("play", () => {
    if (usesLocalAudio() && !isPlaying()) void togglePlay();
  });
  navigator.mediaSession.setActionHandler("pause", () => {
    if (usesLocalAudio() && isPlaying()) void togglePlay();
  });
  navigator.mediaSession.setActionHandler("previoustrack", () => {
    if (usesLocalAudio()) void moveTrack(-1);
  });
  navigator.mediaSession.setActionHandler("nexttrack", () => {
    if (usesLocalAudio()) void moveTrack(1);
  });
}

function bindDomEvents(): void {
  ui("soundscape-connect-apple")?.addEventListener("click", () => void connectSystemMusic());
  ui("soundscape-open-music")?.addEventListener("click", () => void openSystemMusic());
  ui("soundscape-choose-local")?.addEventListener("click", promptSoundscapeLocalFiles);
  ui("soundscape-ipod-ads")?.addEventListener("click", () => {
    void loadIpodAdPlaylistFromSoundscape();
  });
  ui("soundscape-search-form")?.addEventListener("submit", (event) => {
    event.preventDefault();
    void searchSystemLibrary(ui<HTMLInputElement>("soundscape-search-input")?.value);
  });
  ui("soundscape-gamdl-form")?.addEventListener("submit", (event) => {
    event.preventDefault();
    void downloadFromAppleMusic(ui<HTMLInputElement>("soundscape-gamdl-input")?.value);
  });
  ui("soundscape-search-results")?.addEventListener("click", async (event) => {
    const button = (event.target as Element | null)?.closest<HTMLElement>("[data-search-index]");
    if (!button) return;
    const item = searchResults[Number(button.dataset.searchIndex)];
    if (!item) return;
    state.queue = [item];
    state.currentIndex = 0;
    await playIndex(0);
  });
  ui("soundscape-queue")?.addEventListener("click", (event) => {
    const target = event.target as Element | null;
    const remove = target?.closest<HTMLElement>("[data-remove-queue-index]");
    if (remove) {
      void removeQueueIndex(Number(remove.dataset.removeQueueIndex));
      return;
    }
    const select = target?.closest<HTMLElement>("[data-queue-index]");
    if (select) void playIndex(Number(select.dataset.queueIndex));
  });
  ui("soundscape-clear-queue")?.addEventListener("click", clearLocalQueue);
  ui("soundscape-toggle-play")?.addEventListener("click", () => void togglePlay());
  ui("soundscape-previous")?.addEventListener("click", () => void moveTrack(-1));
  ui("soundscape-next")?.addEventListener("click", () => void moveTrack(1));
  ui("soundscape-shuffle")?.addEventListener("click", () => void toggleShuffle());
  ui("soundscape-repeat")?.addEventListener("click", () => void cycleRepeat());
  ui("soundscape-mute")?.addEventListener("click", () => void toggleMute());
  ui("soundscape-save-moment")?.addEventListener("click", saveMoment);
  const progress = ui("soundscape-progress");
  bindDragControl(progress, {
    ratio: () => {
      const duration = currentDuration();
      return duration ? currentPosition() / duration : 0;
    },
    onInput: (ratio) => {
      const duration = currentDuration();
      state.position = duration * ratio;
      if (usesLocalAudio()) localAudio.currentTime = state.position;
      renderTrack(progress, ratio);
      if (ui("soundscape-current-time"))
        (ui("soundscape-current-time") as HTMLElement).textContent = formatDuration(state.position);
    },
    onCommit: async () => {
      if (state.source === "system") await runSystemAction("set-position", { position: state.position });
      persist();
    },
  });

  const volume = ui("soundscape-volume");
  bindDragControl(volume, {
    ratio: () => (state.muted ? 0 : state.volume) / 100,
    onInput: (ratio) => {
      state.volume = segmentValueFromRatio(volume, ratio);
      state.muted = false;
      if (usesLocalAudio()) localAudio.volume = state.volume / 100;
      renderSegments(volume, state.volume);
      updateTransport();
    },
    onCommit: async () => {
      if (state.source === "system") await runSystemAction("set-volume", { volume: state.volume });
      persist();
    },
  });
  ui("soundscape-style-strip")?.addEventListener("click", (event) => {
    const button = (event.target as Element | null)?.closest<HTMLElement>("[data-soundscape-style]");
    if (button) applyStylePreset(button.dataset.soundscapeStyle);
  });
  ui("soundscape-reset-style")?.addEventListener("click", resetStyle);
  const intensity = ui("soundscape-intensity");
  // Registered before the drag binding so the flag is already correct when
  // the binding's own handler renders: only a live drag gets edge hysteresis.
  intensity?.addEventListener("pointerdown", () => {
    styleDragging = true;
  });
  intensity?.addEventListener("pointerup", () => {
    styleDragging = false;
  });
  bindDragControl(intensity, {
    ratio: () => state.style.intensity / 100,
    onInput: (ratio) => {
      setStyle({ ...state.style, preset: "custom", intensity: segmentValueFromRatio(intensity, ratio) }, false);
    },
    onCommit: persist,
  });

  const field = ui("soundscape-style-field");
  field?.addEventListener("pointerdown", (event) => {
    styleDragging = true;
    capturePointer(field, event.pointerId);
    styleFromPointer(event);
  });
  field?.addEventListener("pointermove", (event) => {
    if (styleDragging) styleFromPointer(event);
  });
  field?.addEventListener("pointerup", (event) => {
    styleDragging = false;
    releasePointer(field, event.pointerId);
    persist();
  });
  field?.addEventListener("keydown", (event) => {
    const step = event.shiftKey ? 10 : 2;
    const delta = (
      {
        ArrowLeft: [-step, 0],
        ArrowRight: [step, 0],
        ArrowUp: [0, -step],
        ArrowDown: [0, step],
      } as Record<string, readonly [number, number]>
    )[event.key];
    if (!delta) return;
    event.preventDefault();
    setStyle({ ...state.style, preset: "custom", x: state.style.x + delta[0], y: state.style.y + delta[1] });
  });

  ui("soundscape-style-note-toggle")?.addEventListener("click", (event) => {
    const note = ui("soundscape-style-note");
    if (!note) return;
    note.hidden = !note.hidden;
    (event.currentTarget as HTMLElement).setAttribute("aria-expanded", String(!note.hidden));
    if (!note.hidden) ui("soundscape-style-name")?.focus();
  });
  ui("soundscape-apply-style")?.addEventListener("click", applyStyleToSelected);
  ui("soundscape-saved-list")?.addEventListener("click", (event) => {
    const button = (event.target as Element | null)?.closest<HTMLElement>("[data-saved-id]");
    if (button) selectSavedMoment(button.dataset.savedId || "");
  });
  ui("soundscape-restore")?.addEventListener("click", () => void restoreMoment());
  ui("soundscape-link-project")?.addEventListener("click", linkSelectedToProject);
  ui("soundscape-recover-moment")?.addEventListener("click", recoverSelectedMoment);
  ui("soundscape-rename-moment")?.addEventListener("click", renameSelectedMoment);
  ui("soundscape-delete-moment")?.addEventListener("click", () => void deleteSelectedMoment());
  ui("soundscape-restore-project")?.addEventListener("click", () => void restoreProjectSoundscape());

  const modeSwitch = document.querySelector(".soundscape-mode-switch");
  modeSwitch?.addEventListener("click", (event) => {
    const button = (event.target as Element | null)?.closest<HTMLElement>("[data-soundscape-panel-target]");
    if (button) setActivePanel(button.dataset.soundscapePanelTarget || "queue");
  });
  modeSwitch?.addEventListener("keydown", (event) => {
    const key = (event as KeyboardEvent).key;
    if (!["ArrowLeft", "ArrowRight", "Home", "End"].includes(key)) return;
    event.preventDefault();
    const currentIndex = PANELS.indexOf(state.activePanel);
    const nextIndex =
      key === "Home"
        ? 0
        : key === "End"
          ? PANELS.length - 1
          : (currentIndex + (key === "ArrowRight" ? 1 : -1) + PANELS.length) % PANELS.length;
    setActivePanel(PANELS[nextIndex] || "queue", true);
  });

  localAudio.addEventListener("timeupdate", updateProgress);
  localAudio.addEventListener("durationchange", () => {
    const item = currentItem();
    if (item && Number.isFinite(localAudio.duration)) item.duration = localAudio.duration;
    updateProgress(true);
  });
  ensureLocalAudioEvents();
}

let localAudioEventsBound = false;

function ensureLocalAudioEvents(): void {
  if (localAudioEventsBound) return;
  localAudioEventsBound = true;
  localAudio.addEventListener("timeupdate", () => {
    if (!usesLocalAudio()) return;
    state.position = Number.isFinite(localAudio.currentTime) ? localAudio.currentTime : 0;
    updateTransport();
  });
  localAudio.addEventListener("loadedmetadata", () => {
    if (!usesLocalAudio()) return;
    const item = currentItem();
    if (item && Number.isFinite(localAudio.duration) && localAudio.duration > 0) {
      item.duration = localAudio.duration;
    }
    updateTransport();
  });
  localAudio.addEventListener("play", () => {
    state.playerState = "playing";
    updateTransport();
    syncMediaSessionState();
  });
  localAudio.addEventListener("pause", () => {
    if (!localAudio.ended) state.playerState = "paused";
    updateTransport();
    syncMediaSessionState();
  });
  localAudio.addEventListener("ended", () => {
    syncMediaSessionState();
    return handleLocalEnded();
  });
  localAudio.addEventListener("error", () =>
    setStatus(translate("soundscape_playback_failed", "Playback could not start.")),
  );
  bindMediaSession();
  window.addEventListener("beforeunload", revokeLocalQueueUrls, { once: true });
}

// Runtime (audio element defaults, the system-music poll) is separable from
// window DOM so the Control Strip can track and control playback without
// binding the Soundscape window's controls. attach() stays the full-window
// entry; ensureRuntime() is the light adapter the strip calls.
function ensureRuntime(): Promise<boolean> {
  if (!runtimeInitialized) {
    runtimeInitialized = true;
    localAudio.volume = state.muted ? 0 : state.volume / 100;
    localAudio.loop = state.repeat === "one";
    ensureLocalAudioEvents();
    systemPollTimer = window.setInterval(syncSystemMusic, SYSTEM_POLL_MS);
  }
  if (state.source === "system" && !systemMusicConnected) {
    connectSystemMusic({ quiet: true }).catch(() => {});
  }
  return Promise.resolve(true);
}

function attach(): void {
  if (!initialized) {
    initialized = true;
    bindDomEvents();
  }
  void ensureRuntime();
  renderAll();
}

function runMenuCommand(command: string): unknown {
  const commands: Record<string, (() => unknown) | undefined> = {
    "choose-local": promptSoundscapeLocalFiles,
    "gamdl-download": () => ui("soundscape-gamdl-input")?.focus(),
    "save-moment": saveMoment,
    "toggle-play": () => void togglePlay(),
    previous: () => void moveTrack(-1),
    next: () => void moveTrack(1),
    shuffle: () => void toggleShuffle(),
    "toggle-mute": () => void toggleMute(),
    "shuffle-on": () => void setShuffle(true),
    "shuffle-off": () => void setShuffle(false),
    "shuffle-songs": () => void setShuffleKind("songs"),
    "shuffle-albums": () => void setShuffleKind("albums"),
    "shuffle-groupings": () => void setShuffleKind("groupings"),
    repeat: () => void cycleRepeat(),
    "repeat-off": () => setRepeatMode("off"),
    "repeat-all": () => setRepeatMode("all"),
    "repeat-one": () => setRepeatMode("one"),
    "reset-style": resetStyle,
    "link-project": linkSelectedToProject,
  };
  return commands[command]?.();
}

function currentRepeatMode(): string {
  return state.repeat;
}

function currentShuffleMode(): string {
  return state.shuffle ? "on" : "off";
}

function currentShuffleKind(): string {
  return state.shuffleKind;
}

// The Control Strip's volume module reads and sets the same app volume this
// window edits. The strip menu offers eight levels (OS 9's Sound Volume
// module); 0 maps to muted, 7 to full.
function getVolumeSnapshot(): { volume: number; muted: boolean } {
  return { volume: state.volume, muted: state.muted };
}

function setVolumeLevel(level: unknown): void {
  const next = Math.max(0, Math.min(7, Math.round(Number(level) || 0)));
  state.volume = Math.round((next / 7) * 100);
  state.muted = next === 0;
  if (usesLocalAudio() && typeof localAudio !== "undefined") localAudio.volume = state.volume / 100;
  renderSegments(ui("soundscape-volume"), state.volume);
  if (state.source === "system") void runSystemAction("set-volume", { volume: state.volume });
  persist();
}

// The Control Strip's Soundscape module reads playback state and lets the
// user toggle play and pick a scene, without opening the Soundscape window.
function getPlayerSnapshot(): SoundscapePlayerSnapshot {
  const item = currentItem();
  return {
    playerState: state.playerState,
    isPlaying: isPlaying(),
    source: state.source,
    currentIndex: state.currentIndex,
    currentTitle: item?.title || item?.name || "",
    // Shuffle/repeat ride along so a synchronous poll (the Control Strip's
    // menu checkmarks) reads the same state the subscription path carries.
    shuffle: state.shuffle,
    shuffleKind: state.shuffleKind,
    repeat: state.repeat,
    queue: (state.queue || []).map((entry, index) => ({
      id: entry.id,
      title: entry.title || entry.name || String(index + 1),
      current: index === state.currentIndex,
    })),
  };
}

function playerSnapshotForSubscribers(): SoundscapeSubscriberSnapshot {
  return {
    ...getPlayerSnapshot(),
    volume: state.volume,
    muted: state.muted,
  };
}

// One subscription surface for the Control Strip's Soundscape and Volume
// modules. The listener gets the current snapshot immediately, and later
// updates are coalesced into one frame so a burst of state changes repaints
// once. A throwing listener never blocks the others.
function subscribePlayer(listener: (snapshot: SoundscapeSubscriberSnapshot) => void): () => void {
  if (typeof listener !== "function") return () => {};
  playerListeners.add(listener);
  try {
    listener(playerSnapshotForSubscribers());
  } catch (error) {
    console.error("Soundscape subscriber failed on initial snapshot.", error);
  }
  return () => {
    playerListeners.delete(listener);
  };
}

function notifyPlayerListeners(): void {
  if (playerNotifyFrame) return;
  const scheduleFrame =
    typeof requestAnimationFrame === "function"
      ? requestAnimationFrame
      : (callback: FrameRequestCallback) => window.setTimeout(callback, 0);
  playerNotifyFrame = scheduleFrame(() => {
    playerNotifyFrame = 0;
    const snapshot = playerSnapshotForSubscribers();
    playerListeners.forEach((listener) => {
      try {
        listener(snapshot);
      } catch (error) {
        console.error("Soundscape subscriber failed.", error);
      }
    });
  });
}

async function playSceneIndex(index: unknown): Promise<boolean> {
  if (!Array.isArray(state.queue) || !state.queue[Number(index)]) return false;
  await playIndex(Number(index));
  return true;
}

// Suspending always stops the system-music poll — a background window has no
// reason to keep asking this Mac what is playing. Audio itself is the user's
// call: a music player that goes silent because you opened another window is
// usually wrong, so the pause is a Control Panel preference, default off.
let resumeLocalPlaybackOnReturn = false;

function shouldPauseAudioInBackground(): boolean {
  return (document.getElementById("pause-audio-in-background") as HTMLInputElement | null)?.checked === true;
}

let audioCtx: AudioContext | null = null;
let audioAnalyser: AnalyserNode | null = null;
let audioFreqBins: Uint8Array<ArrayBuffer> | null = null;
let prevBassEnergy = 0;
let lastBeatAt = 0;
let estimatedBpm = 120;

function ensureAudioAnalyser(): void {
  if (audioAnalyser || typeof AudioContext !== "function" || !localAudio) return;
  try {
    audioCtx = new AudioContext();
    const src = audioCtx.createMediaElementSource(localAudio);
    audioAnalyser = audioCtx.createAnalyser();
    audioAnalyser.fftSize = 256;
    audioAnalyser.smoothingTimeConstant = 0.72;
    src.connect(audioAnalyser);
    audioAnalyser.connect(audioCtx.destination);
    audioFreqBins = new Uint8Array(audioAnalyser.frequencyBinCount);
  } catch {
    audioAnalyser = null;
  }
}

function getBeatSnapshot(): {
  playing: boolean;
  source: string;
  energy: number;
  bass: number;
  mid: number;
  high: number;
  beat: boolean;
  bpm: number;
  t: number;
  color: string;
} {
  const playing = isPlaying();
  const color = styleColor();
  const now = performance.now();
  if (!playing) {
    return {
      playing: false,
      source: state.source,
      energy: 0,
      bass: 0,
      mid: 0,
      high: 0,
      beat: false,
      bpm: 0,
      t: currentPosition(),
      color,
    };
  }
  if (!usesLocalAudio() || !audioAnalyser || !audioFreqBins) {
    // Music on This Mac does not route audio through the browser: signal
    // steady phrase motion so Dancer still moves when system music plays.
    return {
      playing: true,
      source: state.source,
      energy: 0.45,
      bass: 0.4,
      mid: 0.45,
      high: 0.35,
      beat: false,
      bpm: 112,
      t: currentPosition(),
      color,
    };
  }
  if (audioCtx?.state === "suspended") void audioCtx.resume().catch(() => {});
  audioAnalyser.getByteFrequencyData(audioFreqBins);
  const n = audioFreqBins.length || 1;
  let bassSum = 0;
  let midSum = 0;
  let highSum = 0;
  const bassEnd = Math.max(1, Math.floor(n * 0.12));
  const midEnd = Math.max(bassEnd + 1, Math.floor(n * 0.45));
  for (let i = 0; i < n; i += 1) {
    const v = (audioFreqBins[i] || 0) / 255;
    if (i < bassEnd) bassSum += v;
    else if (i < midEnd) midSum += v;
    else highSum += v;
  }
  const bass = bassSum / bassEnd;
  const mid = midSum / (midEnd - bassEnd);
  const high = highSum / Math.max(1, n - midEnd);
  const energy = bass * 0.5 + mid * 0.35 + high * 0.15;
  let beat = false;
  if (bass - prevBassEnergy > 0.045 && bass > 0.14 && now - lastBeatAt > 200) {
    const delta = now - lastBeatAt;
    if (delta > 240 && delta < 1500) {
      const instant = 60000 / delta;
      estimatedBpm = Math.round(estimatedBpm * 0.7 + instant * 0.3);
    }
    lastBeatAt = now;
    beat = true;
  }
  prevBassEnergy = prevBassEnergy * 0.72 + bass * 0.28;
  return {
    playing: true,
    source: state.source,
    energy,
    bass,
    mid,
    high,
    beat,
    bpm: estimatedBpm,
    t: currentPosition(),
    color,
  };
}

let requestedTab = "";
let requestedTabSeq = 0;

function getMediaSnapshot(): Record<string, unknown> {
  const item = currentItem();
  return {
    available: true,
    ...getPlayerSnapshot(),
    ...getVolumeSnapshot(),
    title: item?.title || item?.name || "",
    artist: item?.artist || "",
    album: item?.album || "",
    artwork: item?.artwork || "",
    playing: isPlaying(),
    position: currentPosition(),
    duration: currentDuration(),
    color: styleColor(),
    style: { ...state.style },
    styleLabel: styleDescription(state.style),
    requestedTab,
    requestedTabSeq,
    status: statusText,
    // One Apple Music download at a time: the app greys its Fetch key meanwhile.
    gamdlBusy: Boolean(gamdlJobTimer),
    dancerVisible: Boolean(isPlaying()),
    systemConnected: systemMusicConnected,
    canSaveMoment: canSaveMoment(),
    canLinkProject: canLinkProject(),
    // Nothing to play yet: the app greys its transport and says why.
    hasQueue: hasQueue(),
    selectedSavedId: state.selectedSavedId,
    saved: state.saved.map((m) => ({
      id: m.id,
      name: momentTitle(m),
      sentence: m.sentence,
      source: m.source,
      createdAt: m.createdAt,
      count: m.queue.length,
      unavailable: momentUnavailable(m),
    })),
  };
}

async function loadIpodAdPlaylistFromSoundscape(): Promise<void> {
  const sf = String(document.documentElement.lang || "")
    .toLowerCase()
    .startsWith("zh")
    ? "cn"
    : "us";
  setStatus(translate("soundscape_loading", "Loading iPod Ad Playlist..."));
  try {
    const res = await fetch(`./apps/soundscape/ipod-ads/${sf}.json`);
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const data = (await res.json()) as { songs?: Array<Record<string, unknown>> };
    const songs = Array.isArray(data.songs) ? data.songs.slice(0, 120) : [];
    if (!songs.length) {
      setStatus(translate("soundscape_playback_failed", "Playback could not start."));
      return;
    }
    await runMediaCommand("play-ipod-ad-tracks", { tracks: songs, startIndex: 0 });
  } catch {
    setStatus(translate("soundscape_playback_failed", "Playback could not start."));
  }
}

async function runMediaCommand(action: string, params: Record<string, unknown> = {}): Promise<Record<string, unknown>> {
  await ensureRuntime();
  if (action === "set-volume") {
    setVolumeLevel(params.level);
    notifyPlayerListeners();
    return { ok: true, snapshot: getMediaSnapshot() };
  }
  if (action === "play-index") {
    const ok = await playSceneIndex(params.index);
    notifyPlayerListeners();
    return { ok, snapshot: getMediaSnapshot() };
  }
  if (action === "seek") {
    const pos = Math.max(0, Number(params.position) || 0);
    if (usesLocalAudio()) {
      localAudio.currentTime = pos;
      state.position = pos;
    } else if (state.source === "system") {
      await runSystemAction("set-position", { position: pos });
      state.position = pos;
    }
    notifyPlayerListeners();
    return { ok: true, snapshot: getMediaSnapshot() };
  }
  if (action === "clear-queue") {
    clearLocalQueue();
    notifyPlayerListeners();
    return { ok: true, snapshot: getMediaSnapshot() };
  }
  if (action === "remove-queue-item") {
    await removeQueueIndex(Number(params.index));
    notifyPlayerListeners();
    return { ok: true, snapshot: getMediaSnapshot() };
  }
  if (action === "set-style") {
    const preset = typeof params.preset === "string" ? STYLE_PRESETS[params.preset] : null;
    if (preset) {
      setStyle({ preset: String(params.preset), ...preset });
    } else {
      // A point on the field is the writer's own, not the preset it left.
      const moved = typeof params.x === "number" || typeof params.y === "number";
      setStyle({
        ...(moved ? { preset: "custom" } : {}),
        ...(typeof params.x === "number" ? { x: params.x } : {}),
        ...(typeof params.y === "number" ? { y: params.y } : {}),
        ...(typeof params.intensity === "number" ? { intensity: params.intensity } : {}),
      });
    }
    notifyPlayerListeners();
    return { ok: true, snapshot: getMediaSnapshot() };
  }
  if (action === "connect-system") {
    const ok = await connectSystemMusic();
    notifyPlayerListeners();
    return { ok, snapshot: getMediaSnapshot() };
  }
  if (action === "open-music-app") {
    await runSystemAction("open-app");
    return { ok: true, snapshot: getMediaSnapshot() };
  }
  if (action === "gamdl-download") {
    await downloadFromAppleMusic(params.url);
    notifyPlayerListeners();
    return { ok: true, snapshot: getMediaSnapshot() };
  }
  if (action === "restore-moment") {
    const m = state.saved.find((item) => item.id === String(params.id || "")) || selectedMoment();
    await restoreMoment(m);
    notifyPlayerListeners();
    return { ok: true, snapshot: getMediaSnapshot() };
  }
  // The app's Saved drawer: rename writes the name only (the style stays the
  // one the moment was saved with); recover hands back the real source.
  if (action === "rename-moment") {
    const moment = state.saved.find((item) => item.id === String(params.id || ""));
    const name = typeof params.name === "string" ? params.name.trim().slice(0, 120) : "";
    if (!moment || !name) return { ok: false, snapshot: getMediaSnapshot() };
    moment.name = name;
    persist();
    notifyPlayerListeners();
    return { ok: true, snapshot: getMediaSnapshot() };
  }
  if (action === "recover-moment") {
    if (typeof params.id === "string") state.selectedSavedId = params.id;
    recoverSelectedMoment();
    notifyPlayerListeners();
    return { ok: true, snapshot: getMediaSnapshot() };
  }
  if (action === "delete-moment") {
    if (typeof params.id === "string") selectSavedMoment(params.id);
    await deleteSelectedMoment();
    notifyPlayerListeners();
    return { ok: true, snapshot: getMediaSnapshot() };
  }
  if (action === "open-stage") {
    requestedTab = "stage";
    requestedTabSeq += 1;
    const wm = window.AISystem6WindowManager as { openWindow?: (name: string) => void } | undefined;
    wm?.openWindow?.("soundscape");
    notifyPlayerListeners();
    return { ok: true, snapshot: getMediaSnapshot() };
  }
  if (action === "open-pocket-player") {
    const wm = window.AISystem6WindowManager as { openWindow?: (name: string) => void } | undefined;
    wm?.openWindow?.("pocketPlayer");
    return { ok: true, snapshot: getMediaSnapshot() };
  }
  if (action === "summon-dancer") {
    window.dispatchEvent(new CustomEvent("ais6-dancer-summon"));
    notifyPlayerListeners();
    return { ok: true, snapshot: getMediaSnapshot() };
  }
  if (action === "toggle-floating-stage") {
    window.dispatchEvent(new CustomEvent("ais6-floating-stage-toggle"));
    return { ok: true, snapshot: getMediaSnapshot() };
  }
  if (action === "play-ipod-ad-tracks" && Array.isArray(params.tracks)) {
    const items: SoundscapeQueueItem[] = params.tracks
      .filter(
        (t): t is Record<string, unknown> =>
          !!t && typeof t === "object" && typeof (t as Record<string, unknown>).previewUrl === "string",
      )
      .map((t, idx) => ({
        id: String(t.id || `ipod-ad-${idx}`),
        source: "ipod-ads",
        title: String(t.name || t.title || "Untitled"),
        artist: String(t.artistName || t.artist || ""),
        album: String(t.albumName || t.album || ""),
        duration: Number(t.durationInMillis) ? Number(t.durationInMillis) / 1000 : 30,
        url: String(t.previewUrl),
      }));
    if (!items.length) return { ok: false };
    if (usesLocalAudio() === false && isPlaying()) {
      await runSystemAction("pause").catch(() => {});
    }
    revokeLocalQueueUrls();
    state.source = "ipod-ads";
    state.queue = items;
    state.currentIndex = Math.max(0, Math.min(items.length - 1, Number(params.startIndex) || 0));
    state.position = 0;
    persist();
    renderAll();
    const ok = await playLocalIndex(state.currentIndex, 0);
    notifyPlayerListeners();
    return { ok, snapshot: getMediaSnapshot() };
  }
  await runMenuCommand(action);
  notifyPlayerListeners();
  return { ok: true, snapshot: getMediaSnapshot() };
}

// The names the desk calls this window by, exactly as the classic module
// published them at its own evaluation.
const soundscapeWindow = {
  attach,
  ensureRuntime,
  runMenuCommand,
  hasQueue,
  canSaveMoment,
  canLinkProject,
  currentRepeatMode,
  currentShuffleMode,
  currentShuffleKind,
  getVolumeSnapshot,
  setVolumeLevel,
  getPlayerSnapshot,
  subscribePlayer,
  playSceneIndex,
  getBeatSnapshot,
  getMediaSnapshot,
  runMediaCommand,
};

export function installSoundscapeWindow(): void {
  if (installed) return;
  installed = true;
  if (!localAudio) {
    localAudio = new Audio();
    localAudio.crossOrigin = "anonymous";
    localAudio.preload = "metadata";
  }
  state = loadState();
  Object.assign(window, { AISystem6Soundscape: soundscapeWindow });
  installDesktopDancerPet();
  // The window is the extracted app's frame, which registers the app's default
  // lifecycle part; the player is a second part, so both hear a suspend.
  window.AISystem6ApplicationRegistry?.registerApplicationLifecycle?.("soundscape", {
    part: "player",
    onSuspend: () => {
      resumeLocalPlaybackOnReturn = false;
      if (shouldPauseAudioInBackground() && usesLocalAudio() && isPlaying()) {
        resumeLocalPlaybackOnReturn = true;
        localAudio.pause();
        state.playerState = "paused";
        updateTransport();
      }
      // The Control Strip shows live transport state with no window open, so
      // the poll only stops once nothing is moving for it to report.
      if (systemPollTimer && !isPlaying()) {
        window.clearInterval(systemPollTimer);
        systemPollTimer = 0;
      }
    },
    onResume: async () => {
      if (runtimeInitialized && !systemPollTimer) {
        systemPollTimer = window.setInterval(syncSystemMusic, SYSTEM_POLL_MS);
      }
      if (!resumeLocalPlaybackOnReturn) return;
      resumeLocalPlaybackOnReturn = false;
      await localAudio.play().catch(() => {});
      updateTransport();
    },
    onDispose: () => {
      if (systemPollTimer) {
        window.clearInterval(systemPollTimer);
        systemPollTimer = 0;
      }
      resumeLocalPlaybackOnReturn = false;
      localAudio.pause();
      state.playerState = "stopped";
    },
  });
}
