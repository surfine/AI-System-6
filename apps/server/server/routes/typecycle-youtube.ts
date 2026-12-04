// GET /api/typecycle/youtube?title=…&artist=…&duration=…
//
// Typecycle's sing-along can play a song from a YouTube video in YouTube's own
// embedded player. This finds the videos worth trying: it reads YouTube's
// search page (no key), keeps uploads whose title names the song and that are
// not a live take, a cover, a karaoke or a lesson, and orders them by how close
// their length is to the song's, since the lyrics' times only fit a video of
// the song's own length. Whether a video may actually be embedded is known
// only to the player itself, so the game tries them in this order.
//
// GET /api/typecycle/audio?title=…&artist=…&duration=…  → { token, videoId, title, duration, mime }
// GET /api/typecycle/audio/<token>                       → the audio, with Range
//
// Most label songs refuse the embedded player, so the sing-along can also take
// a video's sound itself, the way musike does: yt-dlp (installed on this Mac;
// YouTube now refuses plain requests past the first megabyte) fetches the
// audio of the best-fitting upload into a temporary folder before the ride,
// and this server hands it to the game's <audio> element. The owner chose
// this on 2026-11-15, for a pastime that is not published.
//
// Local only: it reads nothing of the writer's and sends YouTube the song's
// title and artist.



import type { IncomingMessage, ServerResponse } from "node:http";
import { execFile } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { sendJson } from "../lib/http.ts";

const SEARCH = "https://www.youtube.com/results";
const HEADERS = {
  "User-Agent": "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 Chrome/128.0 Safari/537.36",
  "Accept-Language": "en-US,en;q=0.9,zh-TW;q=0.8,zh;q=0.7",
};
/** Videos only, in YouTube's own filter encoding. */
const VIDEOS_ONLY = "EgIQAQ%253D%253D";
const NOT_THE_SONG = /\b(live|cover|karaoke|instrumental|remix|nightcore|sped up|slowed|tutorial|lesson|chords|reaction|piano|guitar|mandolin|ukulele|drums?|bass|how to|concert|tour)\b|翻唱|吉他|鋼琴|钢琴|教學|教学|現場|现场|伴奏/i;
/** A title naming a place and a year in brackets is a concert recording: "(Sao Paulo - Brazil, 2010)". */
const AT_A_CONCERT = /[([][^)\]]*\b(19|20)\d{2}\b[^)\]]*[)\]]/;
/** One video result as this route keeps it. */
interface YoutubeVideo {
  videoId: string;
  title: string;
  channel: string;
  duration: number;
}

/** A video ranked against the song asked for. */
interface YoutubeCandidate extends YoutubeVideo {
  off: number;
  ownChannel: boolean | string;
}

/** The part of a ytInitialData videoRenderer this route reads. */
interface VideoRenderer {
  videoId?: string;
  title?: { runs?: Array<{ text?: string }> };
  ownerText?: { runs?: Array<{ text?: string }> };
  lengthText?: { simpleText?: string };
}

const cache: Map<string, Promise<YoutubeCandidate[]>> = new Map();

function fold(value: unknown) {
  return String(value ?? "").normalize("NFKC").toLowerCase().replace(/[\s\p{P}\p{S}]+/gu, "");
}

function seconds(text: string | undefined) {
  const parts = String(text || "").split(":").map(Number);
  if (parts.some((part) => !Number.isFinite(part))) return 0;
  return parts.reduce((total, part) => total * 60 + part, 0);
}

async function search(query: string) {
  const response = await fetch(`${SEARCH}?search_query=${encodeURIComponent(query)}&sp=${VIDEOS_ONLY}`, { headers: HEADERS });
  if (!response.ok) return [];
  const html = await response.text();
  const match = /var ytInitialData = (\{.*?\});<\/script>/s.exec(html);
  if (!match) return [];
  const found: YoutubeVideo[] = [];
  const walk = (node: unknown) => {
    if (!node || typeof node !== "object") return;
    const video = (node as { videoRenderer?: VideoRenderer }).videoRenderer;
    if (video?.videoId) {
      found.push({
        videoId: video.videoId,
        title: (video.title?.runs || []).map((run) => run.text).join(""),
        channel: video.ownerText?.runs?.[0]?.text || "",
        duration: seconds(video.lengthText?.simpleText),
      });
    }
    for (const value of Object.values(node)) walk(value);
  };
  // The pattern has one capturing group, and it matched.
  walk(JSON.parse(match[1]!));
  return found;
}

/** The candidates for a song, best first. */
async function candidates(title: string, artist: string, duration: number): Promise<YoutubeCandidate[]> {
  const key = `${fold(title)}|${fold(artist)}|${Math.round(duration)}`;
  const cached = cache.get(key);
  if (cached) return cached;
  const lookup = (async () => {
    const queries = [`${title} ${artist} official audio`, `${title} ${artist} lyrics`, `${title} ${artist}`, `${title} ${artist} HD`];
    const seen: Map<string, YoutubeVideo> = new Map();
    for (const query of queries) {
      for (const video of await search(query).catch(() => [])) if (!seen.has(video.videoId)) seen.set(video.videoId, video);
    }
    const wanted = fold(title);
    const artistKey = fold(artist).replace(/^the/, "");
    return [...seen.values()]
      .filter((video) => fold(video.title).includes(wanted) && !NOT_THE_SONG.test(video.title) && !AT_A_CONCERT.test(video.title) && video.duration >= 30)
      .map((video) => {
        const off = duration > 0 ? Math.abs(video.duration - duration) : 0;
        const ownChannel = artistKey && fold(video.channel).includes(artistKey);
        return { ...video, off, ownChannel };
      })
      // Closest in length first; the artist's own channel breaks a tie.
      .sort((a, b) => a.off - b.off || Number(b.ownChannel) - Number(a.ownChannel))
      .slice(0, 12);
  })();
  cache.set(key, lookup);
  lookup.catch(() => cache.delete(key));
  return lookup;
}

async function handleTypecycleYoutube(req: IncomingMessage, res: ServerResponse) {
  // Node sets `url` on every request a server receives.
  const url = new URL(req.url!, "http://localhost");
  const title = String(url.searchParams.get("title") || "").trim().slice(0, 200);
  const artist = String(url.searchParams.get("artist") || "").trim().slice(0, 200);
  const duration = Math.max(0, Number(url.searchParams.get("duration")) || 0);
  if (!title) {
    sendJson(res, 400, { error: "A song title is required." }, { "Cache-Control": "no-store" });
    return;
  }
  try {
    const videos = await candidates(title, artist, duration);
    sendJson(res, 200, { videos }, { "Cache-Control": "no-store" });
  } catch {
    sendJson(res, 502, { error: "YouTube could not be searched." }, { "Cache-Control": "no-store" });
  }
}

/** Where fetched songs are kept, so a song is fetched once. The system clears its temporary folder by itself. */
const CACHE = path.join(os.tmpdir(), "ais6-typecycle-audio");
const VIDEO_ID = /^[A-Za-z0-9_-]{11}$/;
const fetching: Map<string, Promise<string | null>> = new Map();

function ytDlp() {
  for (const candidate of ["/opt/homebrew/bin/yt-dlp", "/usr/local/bin/yt-dlp"]) if (fs.existsSync(candidate)) return candidate;
  return "yt-dlp";
}

function cachedFile(videoId: string) {
  if (!VIDEO_ID.test(videoId)) return "";
  const file = path.join(CACHE, `${videoId}.m4a`);
  return fs.existsSync(file) ? file : "";
}

/** The song's sound on this Mac, fetched with yt-dlp the first time. Null when it cannot be fetched. */
function audioOf(videoId: string): Promise<string | null> {
  if (!VIDEO_ID.test(videoId)) return Promise.resolve(null);
  const ready = cachedFile(videoId);
  if (ready) return Promise.resolve(ready);
  const pending = fetching.get(videoId);
  if (pending) return pending;
  const job = new Promise<string | null>((resolve) => {
    fs.mkdirSync(CACHE, { recursive: true });
    execFile(
      ytDlp(),
      ["-f", "140/bestaudio[ext=m4a]", "--no-playlist", "--no-progress", "--quiet", "-o", path.join(CACHE, "%(id)s.%(ext)s"), `https://www.youtube.com/watch?v=${videoId}`],
      { timeout: 120000 },
      () => resolve(cachedFile(videoId) || null),
    );
  });
  fetching.set(videoId, job);
  job.finally(() => fetching.delete(videoId));
  return job;
}

async function handleTypecycleAudio(req: IncomingMessage, res: ServerResponse) {
  // Node sets `url` on every request a server receives.
  const url = new URL(req.url!, "http://localhost");
  const token = url.pathname.split("/")[4] || "";
  if (token) return serve(req, res, token);
  const title = String(url.searchParams.get("title") || "").trim().slice(0, 200);
  const artist = String(url.searchParams.get("artist") || "").trim().slice(0, 200);
  const duration = Math.max(0, Number(url.searchParams.get("duration")) || 0);
  const slack = Math.max(0, Math.min(600, Number(url.searchParams.get("slack")) || 8));
  if (!title) {
    sendJson(res, 400, { error: "A song title is required." }, { "Cache-Control": "no-store" });
    return;
  }
  try {
    const videos = (await candidates(title, artist, duration)).filter((video) => duration === 0 || video.off <= slack);
    for (const video of videos.slice(0, 4)) {
      const file = await audioOf(video.videoId);
      if (!file) continue;
      sendJson(res, 200, { token: video.videoId, videoId: video.videoId, title: video.title, duration: video.duration, mime: "audio/mp4" }, { "Cache-Control": "no-store" });
      return;
    }
    sendJson(res, 404, { error: "No recording of that song could be fetched." }, { "Cache-Control": "no-store" });
  } catch {
    sendJson(res, 502, { error: "YouTube could not be reached." }, { "Cache-Control": "no-store" });
  }
}

/** The fetched file, Range and all, so the <audio> element can seek. */
function serve(req: IncomingMessage, res: ServerResponse, videoId: string) {
  const file = cachedFile(videoId);
  if (!file) {
    res.writeHead(404, { "Cache-Control": "no-store" });
    res.end();
    return;
  }
  const total = fs.statSync(file).size;
  const asked = /^bytes=(\d*)-(\d*)$/.exec(String(req.headers.range || ""));
  let start = 0;
  let end = total - 1;
  if (asked) {
    if (asked[1]) start = Number(asked[1]);
    if (asked[2]) end = asked[1] ? Math.min(total - 1, Number(asked[2])) : total - 1;
    if (!asked[1] && asked[2]) start = Math.max(0, total - Number(asked[2]));
  }
  if (start > end) {
    res.writeHead(416, { "Content-Range": `bytes */${total}`, "Cache-Control": "no-store" });
    res.end();
    return;
  }
  res.writeHead(asked ? 206 : 200, {
    "Content-Type": "audio/mp4",
    "Accept-Ranges": "bytes",
    "Cache-Control": "no-store",
    "Content-Length": String(end - start + 1),
    ...(asked ? { "Content-Range": `bytes ${start}-${end}/${total}` } : {}),
  });
  fs.createReadStream(file, { start, end }).pipe(res);
}

export { handleTypecycleYoutube, handleTypecycleAudio, candidates, audioOf };
