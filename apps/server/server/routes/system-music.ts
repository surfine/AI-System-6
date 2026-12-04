// GET/POST /api/music/system
//
// Local-only bridge to the signed-in macOS Music app. Apple keeps account
// credentials and streaming inside Music; Soundscape only reads playback state
// and sends a small allowlisted set of player commands.



import type { IncomingMessage, ServerResponse } from "node:http";
import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { readJsonBody, sendJson, respondIfClientError } from "../lib/http.ts";

/** Fields a caught failure may carry; anything thrown is read through this shape. */
type ErrorLike = {
  name?: string;
  message?: string;
  code?: string;
  statusCode?: number;
  status?: number;
  [key: string]: unknown;
};

const execFileAsync = promisify(execFile);
const ALLOWED_ACTIONS = new Set([
  "state",
  "open",
  "play",
  "pause",
  "play-pause",
  "previous",
  "next",
  "set-position",
  "set-volume",
  "toggle-mute",
  "set-shuffle",
  "set-shuffle-mode",
  "set-repeat",
  "search-library",
  "play-library-track",
  "play-catalog-track",
  "catalog-ready",
]);

// Starting a song that is not in the library opens its page and presses the
// page's own Play button, then steps to the track: several seconds of work.
const SLOW_ACTIONS = new Set(["play-catalog-track"]);

const MUSIC_JXA = String.raw`
function cleanText(value) {
  if (value === null || value === undefined) return "";
  return String(value);
}

function readValue(reader, fallback) {
  try {
    const value = reader();
    return value === null || value === undefined ? fallback : value;
  } catch (_) {
    return fallback;
  }
}

function trackPayload(track) {
  if (!track) return null;
  return {
    id: cleanText(readValue(() => track.databaseID(), "")),
    persistentId: cleanText(readValue(() => track.persistentID(), "")),
    title: cleanText(readValue(() => track.name(), "")),
    artist: cleanText(readValue(() => track.artist(), "")),
    album: cleanText(readValue(() => track.album(), "")),
    duration: Number(readValue(() => track.duration(), 0)) || 0,
  };
}

function playerSnapshot(music) {
  return {
    available: true,
    playerState: cleanText(readValue(() => music.playerState(), "stopped")),
    repeat: cleanText(readValue(() => music.songRepeat(), "off")),
    shuffle: Boolean(readValue(() => music.shuffleEnabled(), false)),
    shuffleMode: cleanText(readValue(() => music.shuffleMode(), "songs")),
    volume: Number(readValue(() => music.soundVolume(), 50)) || 0,
    muted: Boolean(readValue(() => music.mute(), false)),
    position: Number(readValue(() => music.playerPosition(), 0)) || 0,
    track: trackPayload(readValue(() => music.currentTrack(), null)),
  };
}

function libraryPlaylist(music) {
  const playlists = music.libraryPlaylists();
  if (!playlists.length) throw new Error("Music library is unavailable.");
  return playlists[0];
}

function run(argv) {
  const action = argv[0] || "state";
  const payload = argv[1] ? JSON.parse(argv[1]) : {};
  const music = Application("Music");

  if (action === "state") {
    return JSON.stringify(playerSnapshot(music));
  }

  if (action === "open") {
    music.activate();
  } else if (action === "play") {
    music.play();
  } else if (action === "pause") {
    music.pause();
  } else if (action === "play-pause") {
    music.playpause();
  } else if (action === "previous") {
    music.backTrack();
  } else if (action === "next") {
    music.nextTrack();
  } else if (action === "set-position") {
    music.playerPosition = Math.max(0, Number(payload.position) || 0);
  } else if (action === "set-volume") {
    music.soundVolume = Math.max(0, Math.min(100, Number(payload.volume) || 0));
  } else if (action === "toggle-mute") {
    music.mute = !Boolean(music.mute());
  } else if (action === "set-shuffle") {
    // Only the switch. Forcing shuffleMode = "songs" here used to silently
    // rewrite whatever kind the user had chosen inside Music.
    music.shuffleEnabled = Boolean(payload.enabled);
  } else if (action === "set-shuffle-mode") {
    const shuffleMode = ["songs", "albums", "groupings"].includes(payload.mode) ? payload.mode : "songs";
    music.shuffleMode = shuffleMode;
  } else if (action === "set-repeat") {
    const repeatMode = ["off", "all", "one"].includes(payload.mode) ? payload.mode : "off";
    music.songRepeat = repeatMode;
  } else if (action === "search-library") {
    const query = cleanText(payload.query).trim().slice(0, 160);
    if (!query) return JSON.stringify({ available: true, results: [] });
    const results = music.search(libraryPlaylist(music), { for: query, only: "all" });
    return JSON.stringify({
      available: true,
      results: results.slice(0, 12).map(trackPayload),
    });
  } else if (action === "play-library-track") {
    const persistentId = cleanText(payload.persistentId).trim();
    if (!persistentId) throw new Error("A persistent track id is required.");
    const matches = libraryPlaylist(music).tracks.whose({ persistentID: persistentId })();
    if (!matches.length) throw new Error("The track is no longer in the Music library.");
    music.play(matches[0]);
  } else if (action === "catalog-ready") {
    // Whether a catalogue song could be started: that needs Accessibility, which only reading Music's window shows.
    let ready = false;
    try {
      // Asking Music anything starts it; its window may take a moment to appear.
      readValue(() => music.playerState(), "");
      const musicProcess = Application("System Events").processes.byName("Music");
      for (let i = 0; i < 20 && !readValue(() => musicProcess.windows.length > 0, false); i += 1) delay(0.25);
      musicProcess.windows[0].name();
      ready = true;
    } catch (_) {
      ready = false;
    }
    return JSON.stringify({ available: true, catalogReady: Boolean(ready) });
  } else if (action === "play-catalog-track") {
    playCatalogTrack(music, payload);
  }

  return JSON.stringify(playerSnapshot(music));
}

// A song from the Apple Music catalogue that is not in the library. Music has
// no scripting command for it, so this does what a listener would: open the
// album's page, press its Play button (through Accessibility, without bringing
// Music to the front), and step forward to the track. The sound is turned
// down while it steps, and put back afterwards.
function playCatalogTrack(music, payload) {
  const link = cleanText(payload.url);
  const found = /^https:\/\/music\.apple\.com\/([a-z]{2})\/album\/(?:[^\/?#]+\/)?(\d+)\?(?:.*&)?i=(\d+)/.exec(link);
  const title = cleanText(payload.title).slice(0, 200);
  const number = Math.max(1, Math.min(200, Number(payload.trackNumber) || 1));
  if (!found || !title) throw new Error("An Apple Music song link and its title are required.");
  const current = () => {
    try {
      const track = music.currentTrack();
      return { name: cleanText(track.name()), album: cleanText(track.album()), playing: music.playerState() === "playing" };
    } catch (_) {
      return { name: "", album: "", playing: false };
    }
  };
  const windows = Application("System Events").processes.byName("Music").windows;
  const tidy = (text) => cleanText(text).trim().toLowerCase();
  const isSong = (name) => tidy(name) === tidy(title);
  const started = Date.now();
  const volume = music.soundVolume();
  let ok = false;
  let refusal = "";
  music.openLocation("itmss://music.apple.com/" + found[1] + "/album/" + found[2] + "?i=" + found[3]);
  try {
    // The page takes a moment to change. Each round presses Play, steps to the track's place on the
    // album and looks at what came on; if it was still the page that was open before, the next round
    // finds the new one.
    while (!ok && Date.now() - started < 24000) {
      delay(1.2);
      let pressed = false;
      try {
        for (const area of windows[0].splitterGroups[0].scrollAreas()) {
          for (const button of area.buttons()) {
            const label = readValue(() => cleanText(button.description()), "");
            if (label === "播放" || label === "Play") {
              music.soundVolume = 0;
              button.actions.byName("AXPress").perform();
              pressed = true;
              break;
            }
          }
          if (pressed) break;
        }
      } catch (error) {
        // Without Accessibility permission the page cannot be read at all: say so, rather than time out.
        refusal = cleanText(error && error.message);
        if (/-25211|-1719|assistive/i.test(refusal)) throw new Error("not allowed assistive access (-25211)");
      }
      if (!pressed) continue;
      let at = current();
      for (let wait = 0; wait < 12 && !at.playing; wait += 1) {
        delay(0.25);
        at = current();
      }
      if (!at.playing) continue;
      for (let step = 1; step < number && !isSong(at.name); step += 1) {
        const before = at.name;
        music.nextTrack();
        for (let wait = 0; wait < 12; wait += 1) {
          delay(0.25);
          at = current();
          if (at.name && at.name !== before) break;
        }
      }
      ok = isSong(current().name);
      if (!ok) music.pause();
    }
    if (ok) music.playerPosition = 0;
  } finally {
    music.soundVolume = volume;
  }
  if (!ok) {
    music.pause();
    throw new Error("The song could not be started in Music.");
  }
}
`;

function musicError(error: unknown) {
  const detail = `${(error as ErrorLike)?.stderr || ""}\n${(error as ErrorLike)?.message || ""}`.trim();
  if (detail.includes("-1743") || /not authorized|not permitted/i.test(detail)) {
    return {
      status: 403,
      code: "automation_denied",
      error: "Music automation permission is required.",
    };
  }
  if (detail.includes("-25211") || detail.includes("-1719") || /assistive access/i.test(detail)) {
    return {
      status: 403,
      code: "accessibility_denied",
      error: "Starting a song that is not in the library needs Accessibility permission.",
    };
  }
  if (/could not be started in Music/i.test(detail)) {
    return {
      status: 502,
      code: "catalog_track_not_started",
      error: "The song could not be started in Music.",
    };
  }
  if (/application.*isn.t running|application.*not found|Music library is unavailable/i.test(detail)) {
    return {
      status: 503,
      code: "music_unavailable",
      error: "The Music app is unavailable.",
    };
  }
  return {
    status: 502,
    code: "music_command_failed",
    error: "The Music app did not complete the command.",
  };
}

async function runMusicAction(action: string, payload: unknown = {}) {
  const { stdout } = await execFileAsync(
    "/usr/bin/osascript",
    ["-l", "JavaScript", "-e", MUSIC_JXA, action, JSON.stringify(payload)],
    {
      encoding: "utf8",
      timeout: SLOW_ACTIONS.has(action) ? 30000 : 7000,
      maxBuffer: 256 * 1024,
    }
  );
  return JSON.parse(String(stdout || "{}").trim() || "{}");
}

async function handleSystemMusic(req: IncomingMessage, res: ServerResponse) {
  if (process.platform !== "darwin") {
    sendJson(res, req.method === "GET" ? 200 : 501, {
      available: false,
      code: "mac_only",
      error: "System Music control is available on the host Mac only.",
    }, { "Cache-Control": "no-store" });
    return;
  }

  try {
    const body = req.method === "POST"
      ? await readJsonBody(req, { limitBytes: 8 * 1024 })
      : {};
    const action = req.method === "GET" ? "state" : String(body?.action || "");
    if (!ALLOWED_ACTIONS.has(action)) {
      sendJson(res, 400, {
        available: true,
        code: "unknown_action",
        error: "Unknown Music command.",
      }, { "Cache-Control": "no-store" });
      return;
    }
    const result = await runMusicAction(action, body);
    sendJson(res, 200, result, { "Cache-Control": "no-store" });
  } catch (error) {
    // The Music app is only asked after the body is accepted. A rejected body
    // must not be reported as a command that the Music app refused, because no
    // command was sent.
    if (respondIfClientError(res, error, { available: true })) return;
    const failure = musicError(error);
    sendJson(res, failure.status, {
      available: true,
      code: failure.code,
      error: failure.error,
    }, { "Cache-Control": "no-store" });
  }
}

export { ALLOWED_ACTIONS, handleSystemMusic, runMusicAction };
