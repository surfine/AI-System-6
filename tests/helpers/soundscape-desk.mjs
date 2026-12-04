// The real desk, booted, with Soundscape open: the shipped boot bundle, the
// shipped lazy loader, the shipped islands bundle and installer, the real
// index.html markup. Soundscape's window is the extracted app's frame now, and
// every key in it sends a media command to the desk's player; contracts send
// the same commands (cmd) and the desk's menu commands, and read what the app
// is told (snap: the media snapshot, status included), what the browser's
// audio element was told, and what was sent to the Mac's Music app.
//
// Three browser services stand in, exactly the ones the Node-hosted page lacks:
//   - Audio: a media element that remembers src / currentTime / paused and
//     fires play, pause, ended, durationchange to the listeners the window added;
//   - fetch: answers /api/music/* from a pretend Music app and a pretend gamdl
//     bridge, and records every request (url, method, body);
//   - setInterval: remembers the callbacks so a test can run a poll by hand.
// Nothing else is invented: no name is added that the real page does not have.
import { readFileSync } from "node:fs";
import { readSource } from "./desk-source.mjs";
import { resolve } from "node:path";
import { createAppBoot } from "./app-boot.mjs";

export class FakeAudio {
  constructor(src) {
    this._src = "";
    this.volume = 1;
    this.loop = false;
    this.paused = true;
    this.ended = false;
    this.currentTime = 0;
    this.duration = NaN;
    this.readyState = 0;
    this.listeners = {};
    this.playCalls = 0;
    this.playRejects = null;
    if (src) this.src = src;
    FakeAudio.instances.push(this);
  }
  get src() { return this._src; }
  set src(value) { this._src = String(value); this.ended = false; }
  removeAttribute(name) { if (name === "src") this._src = ""; }
  addEventListener(type, fn) { (this.listeners[type] ||= []).push(fn); }
  removeEventListener(type, fn) { this.listeners[type] = (this.listeners[type] || []).filter((x) => x !== fn); }
  emit(type) { for (const fn of [...(this.listeners[type] || [])]) fn({ type, target: this }); }
  async play() {
    this.playCalls += 1;
    if (this.playRejects) throw this.playRejects;
    this.paused = false;
    this.ended = false;
    this.emit("play");
  }
  pause() {
    if (this.paused) return;
    this.paused = true;
    this.emit("pause");
  }
  load() {}
  canPlayType() { return ""; }
  /** The file finished: the browser sets ended, pauses, then fires ended. */
  finish() {
    this.paused = true;
    this.ended = true;
    this.emit("ended");
  }
  /** The browser learned the length of the file. */
  learnDuration(seconds) {
    this.duration = seconds;
    this.readyState = 4;
    this.emit("durationchange");
  }
}
FakeAudio.instances = [];

/** A pretend Music app on the writer's Mac, reachable at /api/music/system. */
export function createFakeMusic() {
  const music = {
    available: true,
    playerState: "paused",
    position: 12,
    volume: 40,
    muted: false,
    shuffle: false,
    shuffleMode: "songs",
    repeat: "off",
    track: { persistentId: "T1", title: "Blue in Green", artist: "Miles Davis", album: "Kind of Blue", duration: 337 },
    commands: [],
    snapshot() {
      const { available, playerState, position, volume, muted, shuffle, shuffleMode, repeat, track } = music;
      return { available, playerState, position, volume, muted, shuffle, shuffleMode, repeat, track };
    },
    handle(body) {
      music.commands.push(body);
      const { action } = body;
      if (action === "play-pause") music.playerState = music.playerState === "playing" ? "paused" : "playing";
      if (action === "pause") music.playerState = "paused";
      if (action === "set-repeat") music.repeat = body.mode;
      if (action === "set-shuffle") music.shuffle = Boolean(body.enabled);
      if (action === "set-shuffle-mode") music.shuffleMode = body.mode;
      if (action === "set-volume") music.volume = body.volume;
      if (action === "set-position") music.position = body.position;
      if (action === "toggle-mute") music.muted = !music.muted;
      return music.snapshot();
    },
  };
  return music;
}

const json = (status, data) => ({ ok: status >= 200 && status < 300, status, json: async () => data });

export async function bootSoundscapeDesk({ open = true, storage = null, music = createFakeMusic(), gamdl = {}, publicWeb = false, beforeOpen = null } = {}) {
  FakeAudio.instances.length = 0;
  const requests = [];
  const intervals = [];
  const gamdlState = {
    status: { paired: true, consent: true },
    jobs: [],
    start: { jobId: "job-1" },
    startStatus: 200,
    ...gamdl,
  };
  const fetchStub = async (input, init = {}) => {
    const url = String(input?.url || input);
    const entry = { url, method: init.method || "GET", body: init.body ? JSON.parse(init.body) : null, init };
    requests.push(entry);
    const path = url.replace(/^https?:\/\/[^/]+/, "").split("?")[0];
    if (path === "/api/music/system") {
      if (music.networkDown) throw new TypeError("Failed to fetch");
      if (!music.available) return json(200, { available: false, code: "music_unavailable", error: "Music is not open" });
      return json(200, entry.method === "POST" ? music.handle(entry.body) : music.snapshot());
    }
    if (path === "/api/music/gamdl/status") return json(200, gamdlState.status);
    if (path === "/api/music/gamdl/consent") { gamdlState.status = { ...gamdlState.status, consent: true }; return json(200, {}); }
    if (path === "/api/music/gamdl/jobs" && entry.method === "POST") return json(gamdlState.startStatus, gamdlState.start);
    if (path.startsWith("/api/music/gamdl/jobs/")) return json(200, gamdlState.jobs.shift() || { status: "running", progress: { done: 1, total: 2 } });
    if (path === "/api/music/gamdl/sign") return json(200, { urls: [] });
    if (path === "apps/soundscape/app.manifest.json" || path === "/apps/soundscape/app.manifest.json") {
      return json(200, JSON.parse(readSource(resolve(import.meta.dirname, "../../apps/desktop/apps/soundscape/app.manifest.json"), "utf8")));
    }
    throw new Error(`fetch is not available in the boot VM: ${url}`);
  };
  const storageMap = storage || new Map();
  const vm = await createAppBoot({
    location: { href: "http://localhost/", reload: () => {}, search: "" },
    Audio: FakeAudio,
    File,
    fetch: fetchStub,
    setInterval: (fn, ms) => { intervals.push({ fn, ms, cleared: false }); return intervals.length; },
    clearInterval: (handle) => { if (intervals[handle - 1]) intervals[handle - 1].cleared = true; },
    localStorage: {
      getItem: (k) => (storageMap.has(k) ? storageMap.get(k) : null),
      setItem: (k, v) => storageMap.set(k, String(v)),
      removeItem: (k) => storageMap.delete(k),
    },
  });
  await vm.settleBoot();
  const w = vm.window;
  const doc = vm.document;
  const created = [];
  const revoked = [];
  const RealURL = w.URL;
  const URLWithBlobs = class extends RealURL {
    static createObjectURL(blob) { const url = RealURL.createObjectURL(blob); created.push(url); return url; }
    static revokeObjectURL(url) { revoked.push(url); RealURL.revokeObjectURL(url); }
  };
  w.URL = URLWithBlobs;
  if (publicWeb) w.AISystem6LocalLMStudio = { isPublicWebMode: () => true, isSafariPublicWebUnsupported: () => false };
  // On the Mac the desk is served from, the same-origin providers are on; the boot VM
  // has no server to ask which ones, so the desk turns them on the way a served desk does.
  w.AISystem6SameOriginProviders.activate();
  if (beforeOpen) beforeOpen(w);
  const marker = intervals.length;
  if (open) {
    vm.run('window.AISystem6WindowManager.openWindow("soundscape")');
    await vm.waitFor(() => w.AISystem6Soundscape);
    // The window attaches (binds its controls, starts its runtime) a few turns after the module arrives.
    for (let turn = 0; turn < 200; turn += 1) await Promise.resolve();
  }
  // <dialog> has no implementation in the page world: give the desk's one question box the
  // methods a browser gives it, so a question really opens, waits, and closes with the answer
  // the writer chose (pressing a form[method=dialog] button closes with that button's value).
  const questionBox = doc.querySelector("#system-modal");
  questionBox.returnValue = "";
  questionBox.open = false;
  questionBox.showModal = function showModal() { this.open = true; };
  questionBox.close = function close(value) {
    if (!this.open) return;
    this.returnValue = value === undefined ? "" : String(value);
    this.open = false;
    const event = { type: "close", target: this };
    this.dispatchEvent(event);
    if (typeof this.onclose === "function") this.onclose(event);
  };
  const audio = () => FakeAudio.instances[FakeAudio.instances.length - 1];
  const ui = (id) => doc.getElementById(id);
  const settle = async (turns = 60) => { for (let i = 0; i < turns; i += 1) await Promise.resolve(); };
  return {
    vm, w, doc, music, requests, intervals, created, revoked, storageMap, gamdl: gamdlState,
    audio, ui, settle,
    /** The desk's question box: whether it is open, what it asks, and a way to answer it. */
    question: () => ({
      open: questionBox.open === true,
      message: doc.querySelector("#system-modal-message")?.textContent ?? "",
      answer: async (value) => { questionBox.close(value); await settle(); },
    }),
    api: () => w.AISystem6Soundscape,
    /** What the app's frame is sent: the player's media snapshot. */
    snap: () => w.AISystem6Soundscape.getMediaSnapshot(),
    /** The player's last message to the writer, as the app's status line shows it. */
    status: () => String(w.AISystem6Soundscape.getMediaSnapshot().status || ""),
    /** Press a key in the app: it sends this media command to the desk's player. */
    cmd: async (action, params = {}) => {
      const answer = await w.AISystem6Soundscape.runMediaCommand(action, params);
      for (let i = 0; i < 60; i += 1) await Promise.resolve();
      return answer;
    },
    /** Intervals the window started after it opened, still running. */
    windowIntervals: () => intervals.slice(marker).filter((entry) => !entry.cleared),
    /** The persisted record, as the next launch would read it. */
    saved: () => JSON.parse(storageMap.get("ai-system-6-soundscape-v1") || "null"),
    text: (id) => ui(id)?.textContent ?? "",
    click: async (id) => { ui(id).dispatchEvent(new w.Event("click", { bubbles: true })); await settle(); },
    /** Choose files through the real Choose-button picker the menu command opens. */
    async chooseLocal(files) {
      const pickers = () => [...doc.body.children].filter((node) => node.tagName === "INPUT" && node.type === "file");
      const before = pickers().length;
      w.AISystem6Soundscape.runMenuCommand("choose-local");
      const input = pickers().pop();
      if (!input || pickers().length <= before) throw new Error("the picker did not open a file input");
      input.files = files;
      input.dispatchEvent(new w.Event("change"));
      await settle(200);
    },
  };
}

export function audioFile(name, type = "audio/mpeg") {
  return new File([new Uint8Array([1, 2, 3, 4])], name, { type });
}
