import "../helpers/desk-source.mjs"; // first: it and the harness import each other
import { readdirSync, readFileSync } from "node:fs";
import { readSource } from "../helpers/desk-source.mjs";
import { admittedApplicationGroup, createFeatureTest, read, windowApp } from "../helpers/feature-test-harness.mjs";
import { audioFile, bootSoundscapeDesk } from "../helpers/soundscape-desk.mjs";

const test = createFeatureTest("soundscape");
// Soundscape's window is the extracted app's frame (surfine/soundscape, pinned
// under apps/desktop/apps/soundscape). The desk keeps the player: the islands
// module (apps/desktop/app/windows/windows/soundscape/window.ts) owns the
// <audio> element, the sources, the moments and the style, and the frame
// works it through media commands. Its classic file is the installer and the
// Soundscape menu commands. What the player does is run on the booted desk at
// the end of this file; what the frame offers is read from the pinned bundle,
// the way CMF Studio's contract reads its app's source.
const installer = read("app/features/soundscape.js");
const admissions = read("app/core/app-admissions.js");
const appDir = new URL("../../apps/desktop/apps/soundscape/", import.meta.url);
const appManifest = JSON.parse(readSource(new URL("app.manifest.json", appDir), "utf8"));
const deck = readdirSync(new URL("assets/", appDir))
  .filter((file) => /^soundscape-.+\.(?:js|css)$/.test(file))
  .map((file) => readSource(new URL(`assets/${file}`, appDir), "utf8"))
  .join("\n");
const serviceProviders = read("app/core/service-providers.js");
const html = read("index.html");
const liquid = read("styles/70-liquid-glass.css");
const styleManifest = read("tooling/style-manifest.mjs");
const runtimeManifest = read("tooling/runtime-manifest.mjs");
const config = read("app/core/config.js");
const windowManager = read("app/core/window-manager.js");
const windowRegistrySource = read("app/core/window-registry.js");
const menus = read("app/data/menus.js");
const app = read("app.js");
const icons = read("app/core/system-icons.js");
const router = read("apps/server/server/router.ts");
const systemMusicRoute = read("apps/server/server/routes/system-music.ts");
const gamdlModule = read("apps/server/server/gamdl.ts");
const gamdlRoute = read("apps/server/server/routes/gamdl.ts");
const en = read("app/data/translations-en.js");
const zh = read("app/data/translations-zh.js");

// Application identity and lazy loading.
test.assert(appManifest.windows.some((win) => win.window === "soundscape") && /soundscape: \{ app: "soundscape", extracted: "soundscape"/.test(admissions), "Soundscape has a real System 6 window, built by the extracted app's host");
test.assert(appManifest.windows.some((win) => win.window === "pocketPlayer"), "Pocket Player is the same app's desk accessory");
test.assertIncludes(html, 'data-action="open-soundscape"', "Applications has a static Soundscape launcher");
test.assert(admittedApplicationGroup("open-soundscape") === "create", "dynamic Applications listings include Soundscape");
test.assert(windowApp("soundscape") === "soundscape", "the window owns a MultiFinder application");
test.assertIncludes(menus, "soundscape: soundscapeMenus", "Soundscape owns its menu set");
test.assertIncludes(admissions, 'command: "open-soundscape"', "the launcher opens the System 6 window through its registered command");
test.assertIncludes(installer, "SOUNDSCAPE_MENU_COMMANDS", "the Soundscape menu commands are registered by the player module");
test.assertIncludes(read("app/core/app-admissions.js"), '"open-soundscape"', "the launcher loads Soundscape before dispatching");
test.assertIncludes(runtimeManifest, '"app/features/soundscape.js"', "the module is a lazy runtime path");
test.assertNotIncludes(html, 'src="app/features/soundscape.js"', "the lazy feature does not inflate startup");
// The built-in window's sheet (every selector scoped to .soundscape-window; the
// shared level controls moved to styles/30-surfaces.css for Quick Draft's
// Listen tab) is no longer loaded: the extracted frame carries its own styles,
// and the old rules would size and dress the frame's window.
test.assertIncludes(config, 'createLazyModuleLoader("AISystem6SoundscapeLoaded", ["app/windows/index.js", "app/features/soundscape.js"]);', "the player has one guarded lazy loader, and the built-in window's sheet no longer comes with it");
test.assertNotIncludes(styleManifest, "88-soundscape.css", "the built-in window's sheet is gone from the style manifest, boot and lazy alike");
test.assertIncludes(admissions, 'extracted: "soundscape", hostLoad: ensureSoundscapePlayer', "opening or restoring the window loads and starts the desk's player with it");
test.assertIncludes(icons, "soundscape:", "Soundscape has a system icon in both visual languages");
test.assertIncludes(icons, 'M8 16h3l2-6 3 12 3-10 2 7h3', "the icon uses a sound-wave landscape instead of a decorative disc");
test.assertMatches(icons, /const transportIconPaths\s*(?::[^=]*)?=\s*\{/, "transport keys share one set of 1-bit paths across both themes");
for (const glyph of ["play", "pause", "previousTrack", "nextTrack", "shuffleTracks", "repeatTracks", "speaker"]) {
  test.assertIncludes(icons, `${glyph}: \``, `${glyph} is drawn art, not a Unicode character`);
}
test.assertIncludes(deck, "M10 6l16 10-16 10z", "the app's play key draws the desk's 1-bit play path");
for (const glyph of ["\u25b6", "\u23ee", "\u23ed", "\u21bb", "\u21c4", "\ud83d\udd07", "\ud83d\udd0a"]) {
  test.assertNotIncludes(deck, glyph, `the app's transport keys are not the font glyph ${JSON.stringify(glyph)}`);
}

// Playback stays inside the browser engine. Apple Music keeps streaming in the
// signed-in macOS Music app, and local files stay as revocable session URLs.
// The one download path is the host gamdl bridge: the browser only sends a
// link, never a cookie or a token.
test.assertIncludes(serviceProviders, 'const LOCAL_BRIDGE_ORIGIN = "http://127.0.0.1:4173"', "the public Web app reaches the host Mac on loopback");
test.assertIncludes(serviceProviders, 'localBridgeFetch("/api/music/system", init, input.publicWeb === true)', "the public Web app sends Music commands back to the host Mac");
test.assertIncludes(serviceProviders, 'bridged.targetAddressSpace = "loopback"', "Chromium declares the local bridge address space");
test.assertIncludes(router, '["GET /api/music/system", handleSystemMusic]', "the read-only Music state route is local");
test.assertIncludes(router, '["POST /api/music/system", handleSystemMusic]', "the allowlisted Music command route is local");
test.assertIncludes(systemMusicRoute, "const ALLOWED_ACTIONS = new Set([", "the system bridge has a closed command vocabulary");
test.assertIncludes(systemMusicRoute, 'process.platform !== "darwin"', "non-Mac hosts fail honestly");
test.assertIncludes(systemMusicRoute, '"/usr/bin/osascript"', "the bridge uses the macOS Music scripting surface");
test.assertIncludes(systemMusicRoute, '"Cache-Control": "no-store"', "Music state is never cached");
test.assertNotIncludes(systemMusicRoute, "APPLE_MUSIC_DEVELOPER_TOKEN", "the bridge needs no Apple developer token");

// Apple Music link downloads run on the host through gamdl. The server starts
// a job, polls it to completion, and streams the finished audio; the queue
// plays those files like local audio but their URLs survive a reload.
test.assertIncludes(deck, "ss-gamdl-form", "the queue drawer offers the Apple Music link download form");
test.assertIncludes(deck, "type:`url`", "the link field is a real URL input");
test.assertIncludes(deck, "`gamdl-download`", "the download action is a visible button that sends the link to the desk's player");
test.assertIncludes(menus, 'menuItem("soundscape-gamdl-download", "soundscape_gamdl_download")', "the File menu offers the download command");
test.assertIncludes(router, '["POST /api/music/gamdl/jobs", handleGamdlJobs]', "the gamdl job route is registered");
test.assertIncludes(router, 'prefix: "/api/music/gamdl/jobs"', "the poll route is registered");
test.assertIncludes(router, 'prefix: "/api/music/gamdl/files"', "the file stream route is registered");
const publicRouteKeys = router.match(/const publicExactRouteKeys = new Set\(\[([\s\S]*?)\]\);/);
test.assert(Boolean(publicRouteKeys), "the public route allowlist is declared");
test.assertNotIncludes(publicRouteKeys?.[1] || "", "gamdl", "gamdl downloads stay host-local, never public");
test.assertIncludes(gamdlModule, "music.apple.com", "the URL allowlist names Apple Music");
test.assertIncludes(gamdlModule, "randomUUID()", "each download job owns a unique id");
test.assertIncludes(gamdlModule, '"--no-config-file"', "gamdl runs with deterministic flags");
test.assertIncludes(gamdlModule, '"--cookies-path"', "the cookies path is passed explicitly");
test.assertIncludes(read("apps/server/server/music-tools.ts"), "AI_SYSTEM6_GAMDL_COOKIES_PATH", "the host cookie path comes from the server environment");
test.assertIncludes(gamdlModule, "candidate.startsWith(`${base}${path.sep}`)", "downloaded file paths are traversal-guarded");
test.assertIncludes(gamdlRoute, "createReadStream(filePath", "downloaded audio streams from disk");
test.assertIncludes(gamdlRoute, '"Accept-Ranges": "bytes"', "downloaded audio serves byte ranges");
test.assertIncludes(gamdlRoute, "decodeURIComponent(part)", "file paths are decoded one segment at a time");
test.assertNotIncludes(gamdlRoute, "shell: true", "gamdl never runs through a shell");

// A real basic player has explicit playback modes and a local queue that can
// be removed or cleared without pretending to control Music's hidden queue.
test.assertNotIncludes(deck, "type:`range`", "position and volume are not browser-native sliders");
test.assertIncludes(deck, "role:`slider`", "position is a System 6 track that still reports a slider role");
test.assertIncludes(deck, "`set-volume`", "volume uses Sound control panel segment cells (eight levels, as the Control Strip's)");
test.assert(/`set-style`,\{intensity:/.test(deck), "Enter Scene uses the same level control as volume");
test.assertNotIncludes(liquid, "--system-track-fill: linear-gradient", "the position track reports position in both themes, never percent complete");

for (const action of ["shuffle", "repeat", "toggle-mute", "clear-queue"]) {
  test.assertIncludes(deck, `\`${action}\``, `${action} is a visible player control`);
}
// Desk Balloon Help does not reach into a frame, so each icon-only key names
// itself (label and title) in both languages.
for (const [en, zh] of [["Shuffle", "随机播放"], ["Repeat off", "不重复"], ["Mute", "静音"], ["Previous Track", "上一首"], ["Next Track", "下一首"]]) {
  test.assert(deck.includes(en) && deck.includes(zh), `the icon-only ${en} key can identify itself in both languages`);
}
// Repeat is a closed set, so the menu names all three modes and marks the
// active one instead of hiding them behind a cycling row.
test.assertIncludes(menus, 'submenu("soundscape_repeat", [', "the menu opens repeat as a named closed set");
for (const mode of ["off", "all", "one"]) {
  test.assertIncludes(menus, `repeatMode: "${mode}"`, `the ${mode} repeat mode is its own menu row`);
}
test.assertIncludes(windowManager, "btn.dataset.repeatMode", "the active repeat row carries the System 6 check mark");

// Shuffle is two closed sets, the way Music itself splits them: the switch and
// the kind. Both are mirrored from the real player, never assumed.
test.assertIncludes(menus, 'submenu("soundscape_shuffle", [', "shuffle is a named closed set too");
for (const kind of ["songs", "albums", "groupings"]) {
  test.assertIncludes(menus, `shuffleKind: "${kind}"`, `shuffle by ${kind} is its own menu row`);
}
test.assertIncludes(systemMusicRoute, '"set-shuffle-mode",', "the shuffle kind is an allowlisted bridge command");
test.assertIncludes(systemMusicRoute, "shuffleMode: cleanText(readValue(() => music.shuffleMode()", "the shuffle kind is read from Music, not assumed");
test.assertNotIncludes(systemMusicRoute, 'music.shuffleMode = "songs";', "turning shuffle on no longer rewrites the user's chosen kind");
test.assertIncludes(windowManager, "btn.dataset.shuffleKind", "the active shuffle kind carries the check mark");

// One-click moments are visible objects, not hidden recommendation state.
test.assertIncludes(deck, "ss-btn ss-primary", "Save This Moment is a primary visible action");
test.assertIncludes(deck, "Play a track first, then save this moment.", "a grey Save This Moment says why, beside it and as its title");

// The Photographic Styles-inspired field is direct, keyboard operable, and
// constrained to six memorable starting points.
for (const preset of ["standard", "coldMist", "warmWood", "nightSail", "sunlight", "pulse"]) {
}
test.assertIncludes(deck, "ss-field", "the 2D sensory field is visible");
test.assert(/ss-axis ss-axis-top[\s\S]{0,120}`tension`/.test(deck), "tension owns the bright top edge");
test.assert(/ss-axis ss-axis-bottom[\s\S]{0,120}`calm`/.test(deck), "calm owns the muted bottom edge");
for (const preset of ["standard", "coldMist", "warmWood", "nightSail", "sunlight", "pulse"]) {
  test.assertIncludes(deck, `id:\`${preset}\``, `the app's ${preset} key names a preset the desk's player knows`);
}
// The app's own sheet dresses the frame; it reads the kit's tokens, so
// Classic and Liquid Glass share one structure, and the tint stops at a ceiling.
test.assertNotIncludes(deck, "!important", "the app adds no important overrides");
test.assert(/--ss-tint-ceiling:\s*6%/.test(deck) && /\[data-theme=(?:"|)liquid-glass(?:"|)\]\s*\{\s*--ss-tint-ceiling:\s*14%/.test(deck), "Enter Scene tints the deck under the desk's ceiling: 6%, and 14% in Liquid Glass");

// Mini Player first: one persistent listening surface and one tabbed drawer at
// every width, including the full-screen mobile app shell.
test.assertIncludes(deck, "role:`tablist`", "queue, stage, style, and saved moments share one drawer");
test.assert(/"aria-selected":[\w$]+===`saved`/.test(deck), "one drawer tab is selected at a time, so the field and saved moments wait until requested");
test.assertNotIncludes(deck, "eyebrow", "the deck drops the landing-page eyebrow");
test.assert(/soundscape: \{[^}]*phone: 1/.test(admissions), "Soundscape participates in the mobile full-screen app shell");

// Project Hard Disk linkage only happens after an actual save and a mounted
// project selection.
test.assertIncludes(deck, "`recover-moment`", "a stale moment offers a way back to its real source");

// Saved moments can be tidied where they live: removal is bookkeeping, and
// renaming reuses Use This Style instead of growing a second writer.
test.assertIncludes(deck, "`delete-moment`", "a saved moment can be removed from the Saved drawer");
test.assertIncludes(deck, "`rename-moment`", "renaming has an entrance from the Saved drawer");
for (const key of ["soundscape_rename_moment", "soundscape_delete_moment", "soundscape_moment_deleted"]) {
  test.assertIncludes(en, key, `${key} is translated for English`);
  test.assertIncludes(zh, key, `${key} is translated for Chinese`);
}

// The palette is a chart of named colours, not three adjectives over a 240px
// field. Every cell has a name, and the six preset buttons are six of them.
// (The chart is exercised on the booted desk at the end of this file.)

// Enter Scene decides how far the colour reaches, and the ceiling keeps every
// tinted surface paper.

// Bilingual and bootstrap-safe.
test.assertIncludes(app, "var translations = window.AISystem6Data?.translations || {}", "early restored controls can translate without a lexical dead zone");

// GAMDL is an optional local-Mac capability, not a system dependency: missing
// gamdl / cookies must degrade to a friendly message without touching local
// audio or macOS Music control.

// ---- The player, run on the booted desk -------------------------------------
// Everything below works the shipped player the way the app's keys do: each
// key sends one media command (d.cmd), and the menu sends the desk's Soundscape
// commands. It reads what the app is told (the media snapshot, status line
// included), what the browser's audio element was told, and what was sent to
// the Mac's Music app. No line reads the player's source.
const musicCalls = (d) => d.requests.filter((r) => r.url.includes("/api/music/system"));
const gamdlCalls = (d) => d.requests.filter((r) => r.url.includes("/api/music/gamdl"));
const trio = () => [audioFile("a.mp3"), audioFile("b.mp3"), audioFile("c.mp3")];
const cellName = (d) => String(d.snap().styleLabel || "").split("（")[0];

// Local files play in the browser's own audio element, from session URLs that
// are handed back the moment they are not needed.
{
  const d = await bootSoundscapeDesk();
  await d.chooseLocal([audioFile("a.mp3"), audioFile("b.mp3")]);
  const audio = d.audio();
  test.assert(audio.playCalls === 1 && !audio.paused, "local audio uses the browser playback engine: choosing files starts the first one");
  test.assert(d.created.length === 2 && audio.src === d.created[0], "local files play without being copied: the element plays the URL minted straight from the file");
  test.assert(!d.requests.some((r) => r.method === "POST"), "choosing local files sends nothing anywhere");
  await d.chooseLocal([audioFile("c.mp3")]);
  test.assert(d.revoked.includes(d.created[0]) && d.revoked.includes(d.created[1]), "choosing other files releases the temporary playback URLs of the old ones");
  const released = d.revoked.length;
  await d.cmd("clear-queue");
  test.assert(d.revoked.length === released + 1 && d.revoked.includes(d.created[2]) && !d.audio().src, "clearing the queue releases the URL and unloads the element");
}

// A local moment can be restored while the session lives, and never from disk.
{
  const d = await bootSoundscapeDesk();
  await d.chooseLocal([audioFile("a.mp3"), audioFile("b.mp3")]);
  d.api().runMenuCommand("save-moment");
  await d.cmd("next");
  test.assert(d.api().getPlayerSnapshot().currentIndex === 1, "next moves to the second track");
  await d.cmd("restore-moment", { id: d.snap().saved[0].id });
  test.assert(d.api().getPlayerSnapshot().currentIndex === 0 && d.audio().src === d.created[0] && !d.audio().paused, "local files can be restored during the current session: the saved moment plays the first file again");
  test.assert(!JSON.stringify(d.saved()).includes("blob:"), "but no playback URL is ever persisted");
  const next = await bootSoundscapeDesk({ storage: d.storageMap });
  test.assert(next.api().getPlayerSnapshot().queue.length === 2, "the next launch still lists the moment's tracks");
  await next.cmd("restore-moment", { id: next.snap().saved[0].id });
  test.assert(next.audio().playCalls === 0 && /Choose the local files again/.test(next.status()), "after a reload the moment asks for the files again instead of pretending to play, on the app's status line");
  test.assert(next.snap().saved[0].unavailable === true, "and the Saved row offers the way back to the real source (the file picker)");
}

// Music on this Mac: every command goes through the service capability.
{
  const d = await bootSoundscapeDesk();
  test.assert(musicCalls(d).length === 0, "nothing is asked of Music until the writer connects");
  await d.cmd("connect-system");
  const [first] = musicCalls(d);
  test.assert(first.method === "GET" && first.body === null && d.snap().title === "Blue in Green", "the player reads real Music app state and shows the track Music is on");
  await d.cmd("toggle-play");
  const play = musicCalls(d).at(-1);
  test.assert(play.method === "POST" && play.body.action === "play-pause" && d.music.playerState === "playing", "the main transport controls the Music app");
  d.api().runMenuCommand("repeat-all");
  await d.settle();
  test.assert(musicCalls(d).at(-1).body.action === "set-repeat" && musicCalls(d).at(-1).body.mode === "all" && d.music.repeat === "all", "repeat mode is written to the active playback engine");
  d.api().runMenuCommand("shuffle-on");
  await d.settle();
  test.assert(musicCalls(d).at(-1).body.action === "set-shuffle" && musicCalls(d).at(-1).body.enabled === true && d.music.shuffle === true, "shuffle is written to the active playback engine");
  await d.cmd("toggle-mute");
  test.assert(musicCalls(d).at(-1).body.action === "toggle-mute", "the app's mute key reaches the active playback engine");
  const sent = JSON.stringify(d.requests.map((r) => [r.url, r.body, r.init.headers || null]));
  test.assert(!/mediaUserToken|developerToken|cookie/i.test(sent + JSON.stringify(d.saved())), "Soundscape sends and persists no Apple Music user token, developer token or cookie file");
}
{
  const d = await bootSoundscapeDesk();
  d.w.AISystem6Capabilities.disableCapability("system.music");
  await d.cmd("connect-system");
  test.assert(musicCalls(d).length === 0 && /Start AI System 6 on this Mac/.test(d.status()), "Soundscape routes Music commands through the service capability: with it off, nothing reaches the network");
}
{
  const d = await bootSoundscapeDesk({ publicWeb: true });
  d.w.AISystem6LocalLMStudio.isSafariPublicWebUnsupported = () => true;
  await d.cmd("connect-system");
  test.assert(musicCalls(d).length === 0 && /Safari cannot reach Music on this Mac/.test(d.status()), "Safari on the public desk cannot reach Music on this Mac: it says so and sends nothing");
}
{
  const d = await bootSoundscapeDesk();
  d.music.networkDown = true;
  await d.cmd("connect-system");
  test.assert(/Start AI System 6 on this Mac, then connect again/.test(d.status()), "an unavailable Mac bridge has a specific low-friction explanation");
}

// Apple Music links: an explicit command, one job at a time, played like local audio.
{
  const DONE = {
    status: "done",
    quality: "aac",
    sourceUrl: "https://music.apple.com/us/album/x/1",
    results: ["1", "2"].map((n) => ({ title: `Track ${n}`, artist: "A", album: "Alb", duration: 100, file: `${n}.m4a`, url: `/api/music/gamdl/files/k1/aac/${n}.m4a`, ref: { cacheKey: "k1", quality: "aac", file: `${n}.m4a` } })),
  };
  const d = await bootSoundscapeDesk({ gamdl: { jobs: [{ status: "running", progress: { done: 1, total: 2 } }, DONE] } });
  const submit = async (link) => { await d.cmd("gamdl-download", { url: link }); };
  await d.chooseLocal([audioFile("local.mp3")]);
  test.assert(gamdlCalls(d).length === 0, "the download is an explicit user command: nothing is asked of gamdl until a link is submitted");
  await submit("   ");
  test.assert(gamdlCalls(d).length === 0, "an empty link starts nothing");
  const before = d.windowIntervals().length;
  await submit("https://music.apple.com/us/album/x/1");
  const start = gamdlCalls(d).find((r) => r.method === "POST");
  test.assert(JSON.stringify(Object.keys(start.body)) === '["url","playable"]', "the browser sends a link and the formats it can play, and nothing else (no cookie, no token, no path)");
  test.assert(d.windowIntervals().length === before + 1 && d.snap().gamdlBusy === true, "the bridge polls one download at a time: a poll timer starts and the app's Fetch key greys");
  await submit("https://music.apple.com/us/album/y/2");
  test.assert(gamdlCalls(d).filter((r) => r.method === "POST").length === 1, "a second link while one is downloading is ignored");
  const poll = d.windowIntervals().at(-1);
  await poll.fn();
  await d.settle();
  test.assert(/Fetching 1 of 2/.test(d.status()) && !poll.cleared, "a running job reports its progress and keeps polling");
  await poll.fn();
  await d.settle(300);
  const snapshot = d.api().getPlayerSnapshot();
  test.assert(poll.cleared && d.snap().gamdlBusy === false, "a finished job stops its poll and frees the Fetch key");
  test.assert(snapshot.source === "gamdl" && snapshot.queue.length === 2, "downloaded tracks carry their own queue source");
  test.assert(d.audio().src === "/api/music/gamdl/files/k1/aac/1.m4a" && !d.audio().paused, "downloaded tracks play through the local audio engine");
  const persisted = d.saved();
  test.assert(persisted.source === "gamdl" && persisted.queue[0].ref.cacheKey === "k1" && persisted.queue[0].sourceUrl === DONE.sourceUrl && !JSON.stringify(persisted).includes("/api/music/gamdl/files"), "the saved queue keeps each track's ref and link, never its playable URL");
  test.assert(!/cookie|token/i.test(JSON.stringify(d.requests.map((r) => [r.url, r.body])) + JSON.stringify(persisted)), "the browser never holds or names a cookie file path");
}
{
  const d = await bootSoundscapeDesk({ publicWeb: true, gamdl: { jobs: [] } });
  d.gamdl.start = { jobId: "j" };
  await d.cmd("gamdl-download", { url: "https://music.apple.com/us/album/x/1" });
  const urls = gamdlCalls(d).map((r) => r.url);
  test.assert(urls.length > 0 && urls.every((url) => url.startsWith("http://127.0.0.1:4173/api/music/gamdl/")), "public-web Soundscape knows it is on the loopback bridge: every gamdl request goes to the Mac on 127.0.0.1");
}
for (const [code, message] of [
  ["gamdl_unavailable", /No Apple Music download tool is installed/],
  ["gamdl_cookies_missing", /Apple Music cookies are missing on this Mac/],
]) {
  const d = await bootSoundscapeDesk({ gamdl: { startStatus: 400, start: { code } } });
  await d.cmd("gamdl-download", { url: "https://music.apple.com/us/album/x/1" });
  await d.settle(300);
  test.assert(message.test(d.status()) && d.snap().gamdlBusy === false, `${code} maps to a friendly message and frees the Fetch key`);
  test.assert(d.audio().playCalls === 0 && d.api().getPlayerSnapshot().queue.length === 0, `${code} leaves local audio and the queue untouched`);
}

// Position and level: the app's track and cells send seek and set-volume.
{
  const d = await bootSoundscapeDesk();
  await d.chooseLocal(trio());
  const audio = d.audio();
  audio.learnDuration(200);
  await d.cmd("seek", { position: 100 });
  test.assert(audio.currentTime === 100 && d.snap().position === 100 && d.snap().duration === 200, "seeking moves the element and the app reads the new position and length back");
  await d.cmd("seek", { position: -5 });
  test.assert(audio.currentTime === 0, "a position before the start is the start");
  await d.cmd("set-volume", { level: 4 });
  test.assert(d.snap().volume === 57 && audio.volume === 0.57 && d.snap().muted === false, "the level cells set the element's volume (four of seven)");
  await d.cmd("set-volume", { level: 0 });
  test.assert(d.snap().muted === true, "the lowest level is mute");
  await d.cmd("set-volume", { level: 5 });
  await d.cmd("toggle-mute");
  test.assert(d.snap().muted === true && audio.volume === 0, "the mute key silences local audio");
  await d.cmd("toggle-mute");
  test.assert(d.snap().muted === false && Math.abs(audio.volume - 0.71) < 1e-9, "and gives the level back");
}

// Repeat, shuffle and the local queue.
{
  const d = await bootSoundscapeDesk();
  await d.chooseLocal(trio());
  const api = d.api();
  const audio = d.audio();
  const cycle = [];
  for (let i = 0; i < 3; i += 1) {
    await d.cmd("repeat");
    cycle.push(`${api.currentRepeatMode()}/${audio.loop}`);
  }
  test.assert(cycle.join(" ") === "all/false one/true off/false", "repeat supports off, all, and one, in that cycle; only one loops the element");
  for (const mode of ["one", "all", "off"]) {
    api.runMenuCommand(`repeat-${mode}`);
    await d.settle();
    test.assert(api.currentRepeatMode() === mode && d.saved().repeat === mode && audio.loop === (mode === "one"), `the ${mode} row sets the mode directly, and the menu reads the real mode from the loaded feature`);
  }
  test.assert(d.snap().repeat === "off", "the app's repeat key reads the same mode");
  api.runMenuCommand("repeat-one");
  await d.settle();
  const calls = audio.playCalls;
  audio.currentTime = 90;
  audio.finish();
  await d.settle();
  test.assert(audio.currentTime === 0 && audio.playCalls === calls + 1 && api.getPlayerSnapshot().currentIndex === 0, "single-track repeat actually restarts local audio");
  api.runMenuCommand("repeat-off");
  api.runMenuCommand("shuffle-on");
  await d.settle();
  let previous = api.getPlayerSnapshot().currentIndex;
  let always = true;
  const seen = new Set();
  for (let i = 0; i < 12; i += 1) {
    await d.cmd("next");
    const index = api.getPlayerSnapshot().currentIndex;
    always = always && index !== previous && index >= 0 && index < 3;
    seen.add(index);
    previous = index;
  }
  test.assert(always && seen.size >= 2, "local shuffle chooses a real queue item other than the one playing");
  api.runMenuCommand("shuffle-off");
  const released = d.revoked.length;
  await d.cmd("remove-queue-item", { index: 2 });
  await d.settle(100);
  test.assert(api.getPlayerSnapshot().queue.map((item) => item.title).join() === "a,b" && d.revoked.length === released + 1 && d.snap().queue.length === 2, "local queue rows can be removed, and the removed file's URL is released");
  await d.cmd("remove-queue-item", { index: 0 });
  await d.settle(100);
  const rest = api.getPlayerSnapshot().queue;
  test.assert(rest.length === 1 && rest[0].title === "b" && rest[0].current, "removing the playing row moves on to the next one");
  await d.cmd("clear-queue");
  test.assert(api.getPlayerSnapshot().queue.length === 0 && /Queue cleared/.test(d.status()), "the local queue can be cleared");
}
{
  const d = await bootSoundscapeDesk();
  await d.cmd("connect-system");
  await d.cmd("clear-queue");
  test.assert(d.api().getPlayerSnapshot().queue.length === 1 && /Manage the Apple Music queue in Music/.test(d.status()), "Music's hidden queue is delegated honestly: Clear does not touch it and says where to manage it");
  await d.cmd("remove-queue-item", { index: 0 });
  test.assert(d.api().getPlayerSnapshot().queue.length === 1 && d.snap().source === "system", "and a Music track cannot be removed (the app draws no remove key on Music rows)");
  test.assert(d.api().currentShuffleKind() === "songs", "the shuffle kind starts as Music reports it");
  d.music.shuffleMode = "groupings";
  await d.windowIntervals()[0].fn();
  await d.settle();
  test.assert(d.api().currentShuffleKind() === "groupings" && d.music.commands.length === 0, "every poll mirrors Music's real shuffle kind without sending a command");
}

// Saving a moment is explicit, and captures everything that makes it one.
{
  const d = await bootSoundscapeDesk();
  const api = d.api();
  test.assert(!api.canSaveMoment() && d.snap().canSaveMoment === false, "with nothing playing there is nothing to save, and the app's key is grey");
  await d.chooseLocal([audioFile("a.mp3"), audioFile("b.mp3")]);
  d.audio().learnDuration(200);
  d.audio().currentTime = 42;
  api.runMenuCommand("shuffle-on");
  api.runMenuCommand("repeat-all");
  await d.cmd("toggle-mute");
  await d.cmd("set-style", { preset: "pulse" });
  test.assert(d.saved().saved.length === 0, "nothing is saved until the writer saves it");
  await d.cmd("save-moment");
  const moment = d.saved().saved[0];
  test.assert(moment.queue.length === 2 && moment.queue[0].title === "a" && moment.currentIndex === 0, "a moment captures its queue");
  test.assert(moment.position === 42, "a moment captures playback position");
  test.assert(moment.volume === 32 && moment.muted === true, "a moment captures volume and mute");
  test.assert(moment.shuffle === true && moment.repeat === "all", "a moment captures shuffle and repeat");
  test.assert(JSON.stringify(moment.style) === '{"preset":"pulse","x":68,"y":14,"intensity":76}', "a moment captures the sensory style");
  test.assert(JSON.stringify(d.saved()).includes(moment.id) && d.snap().saved.length === 1, "moments persist locally and the Saved drawer counts them");
  for (const interval of d.windowIntervals()) await interval.fn();
  d.audio().emit("timeupdate");
  await d.settle();
  test.assert(d.saved().saved.length === 1, "nothing saves itself behind the user's back, however long the window runs");
}

// The sensory field: six starting points, a direct field, and an honest migration.
{
  const d = await bootSoundscapeDesk();
  const presets = { standard: "Standard", coldMist: "Cold Mist", warmWood: "Warm Wood", nightSail: "Night Sail", sunlight: "Sunlight", pulse: "Pulse" };
  for (const [key, label] of Object.entries(presets)) {
    await d.cmd("set-style", { preset: key });
    test.assert(d.saved().style.preset === key && cellName(d) === label, `${key} is a first-class style preset that lands on its own named cell, ${label}`);
  }
  test.assert(JSON.stringify(d.saved().style) === '{"preset":"pulse","x":68,"y":14,"intensity":76}', "Pulse lands in the warm, tense, immersive corner");
  await d.cmd("set-style", { x: 10, y: 90 });
  test.assert(JSON.stringify(d.saved().style) === '{"preset":"custom","x":10,"y":90,"intensity":76}', "a point on the field is the writer's own style, not the preset it left");
  await d.cmd("set-style", { x: -20, y: 130 });
  test.assert(d.saved().style.x === 0 && d.saved().style.y === 100, "the field stops at its edges");
  await d.cmd("reset-style");
  test.assert(d.saved().style.preset === "standard", "Reset returns to Standard");
}
{
  // A moment saved before the vertical meaning flipped keeps its look.
  const old = (style) => ({ id: "m1", createdAt: "2026-01-01T00:00:00Z", name: "Old", source: "local", queue: [], currentIndex: 0, style });
  const legacy = await bootSoundscapeDesk({ storage: new Map([["ai-system-6-soundscape-v1", JSON.stringify({ schemaVersion: 1, selectedSavedId: "m1", style: { preset: "custom", x: 30, y: 20, intensity: 40 }, saved: [old({ x: 30, y: 10, intensity: 40 })] })]]) });
  // Choosing the moment's row in Saved (the app sends restore-moment) writes the record.
  await legacy.cmd("restore-moment", { id: "m1" });
  test.assert(legacy.saved().style.y === 90 && legacy.saved().saved[0].style.y === 90, "saved styles migrate when the vertical meaning flips: calm and tension do not silently reverse");
  const current = await bootSoundscapeDesk({ storage: new Map([["ai-system-6-soundscape-v1", JSON.stringify({ schemaVersion: 2, selectedSavedId: "m1", style: { preset: "custom", x: 30, y: 20, intensity: 40 }, saved: [old({ x: 30, y: 10, intensity: 40 })] })]]) });
  await current.cmd("restore-moment", { id: "m1" });
  test.assert(current.saved().style.y === 10 && current.saved().saved[0].style.y === 10, "and a record already on the new meaning is left alone");
}

// The colour chart: every cell has a name.
{
  const d = await bootSoundscapeDesk();
  const names = [];
  for (let row = 0; row < 7; row += 1) {
    for (let col = 0; col < 7; col += 1) {
      await d.cmd("set-style", { x: Math.round(((col + 0.5) / 7) * 100), y: Math.round(((row + 0.5) / 7) * 100) });
      names.push(cellName(d));
    }
  }
  test.assert(names.length === 49 && names.every(Boolean), "the colour chart names all 7 x 7 cells");
  test.assert(new Set(names).size === 49, "no cell name is used twice");
  for (const preset of ["Standard", "Cold Mist", "Warm Wood", "Night Sail", "Sunlight", "Pulse"]) {
    test.assert(names.includes(preset), `the ${preset} preset is a landmark on the chart, not a separate word`);
  }
  await d.cmd("set-style", { preset: "pulse" });
  test.assert(d.snap().styleLabel === "Pulse（Warm、Tension）· Immersed", "the app's style line keeps the axis words and the Enter Scene word");
  await d.cmd("set-style", { preset: "standard" });
  test.assert(d.snap().styleLabel === "Standard（Neutral、Focused）· Touch", "the middle of the field is neutral and focused");
  test.assert(/^rgb\(\d+ \d+ \d+\)$/.test(d.snap().color), "the field's colour reaches the app as one colour the deck tints with");
}

// Enter Scene: one level control, sent as the style's intensity.
{
  const d = await bootSoundscapeDesk();
  await d.cmd("set-style", { preset: "standard" });
  await d.cmd("set-style", { intensity: 86 });
  test.assert(d.saved().style.intensity === 86 && d.saved().style.preset === "standard" && /· Immersed$/.test(d.snap().styleLabel), "Enter Scene changes how far the colour reaches without moving the point on the field");
}

// Tidying saved moments.
{
  const d = await bootSoundscapeDesk();
  const api = d.api();
  await d.chooseLocal([audioFile("a.mp3")]);
  await d.cmd("save-moment");
  await d.cmd("save-moment");
  const [second, first] = d.snap().saved;
  test.assert(d.snap().saved.length === 2, "each save is its own moment");
  await d.cmd("rename-moment", { id: first.id, name: "  First  " });
  await d.cmd("rename-moment", { id: second.id, name: "Second" });
  test.assert(d.snap().saved.map((m) => m.name).join() === "Second,First", "saved moments list newest first under the writer's own names");
  const styleBefore = JSON.stringify(d.saved().saved.find((m) => m.id === first.id).style);
  await d.cmd("rename-moment", { id: first.id, name: "   " });
  test.assert(d.snap().saved.find((m) => m.id === first.id).name === "First" && JSON.stringify(d.saved().saved.find((m) => m.id === first.id).style) === styleBefore, "an empty name changes nothing, and renaming never touches the moment's style");

  d.saved();
  api.runMenuCommand("save-moment");
  await d.settle();
  const selected = d.saved().selectedSavedId;
  test.assert(api.canLinkProject(), "a saved moment can be linked deliberately once a project is mounted");
  api.runMenuCommand("link-project");
  const projectId = d.vm.run("activeProjectId");
  test.assert(d.saved().projectLinks[projectId] === selected, "the project link records a real saved object, for the mounted project");
  d.vm.run("isProjectMounted = false");
  test.assert(!api.canLinkProject(), "with no project mounted there is nothing to link to");
  api.runMenuCommand("link-project");
  test.assert(/Mount a project first/.test(d.status()) && Object.keys(d.saved().projectLinks).length === 1, "and linking says so instead of guessing");
  d.vm.run("isProjectMounted = true");

  const deleting = d.cmd("delete-moment", { id: selected });
  await d.settle(20);
  const ask = d.question();
  test.assert(ask.open && /from Saved/.test(ask.message) && d.doc.querySelector("#system-modal-yes").textContent === "Remove", "removal asks first, through the shared System 6 confirm");
  await ask.answer("cancel");
  await deleting;
  test.assert(d.snap().saved.length === 3, "cancelling the question removes nothing");
  const again = d.cmd("delete-moment", { id: selected });
  await d.settle(20);
  await d.question().answer("yes");
  await again;
  test.assert(d.snap().saved.length === 2 && !(projectId in d.saved().projectLinks), "removing a moment clears the projects that pointed at it");
  test.assert(!d.audio().paused && d.api().getPlayerSnapshot().queue.length === 1, "removal never touches the audio itself: the music keeps playing");
}

// A moment whose source is gone says so, and sends the writer back to the real source.
{
  const d = await bootSoundscapeDesk();
  await d.chooseLocal([audioFile("a.mp3")]);
  await d.cmd("save-moment");
  test.assert(d.snap().saved[0].unavailable === false, "while its files are in this session a local moment is not stale");
  const next = await bootSoundscapeDesk({ storage: d.storageMap });
  test.assert(next.snap().saved[0].unavailable === true && next.snap().saved[0].source === "local", "after a reload the moment is detected as stale, not assumed to be fine, and the app names its way back (Choose the Files Again)");
  const pickers = () => [...next.doc.body.children].filter((node) => node.tagName === "INPUT" && node.type === "file").length;
  const before = pickers();
  await next.cmd("recover-moment", { id: next.snap().saved[0].id });
  test.assert(pickers() === before + 1, "recovery hands the user back to the file picker");
  const music = await bootSoundscapeDesk();
  await music.cmd("connect-system");
  await music.cmd("save-moment");
  test.assert(music.snap().saved[0].unavailable === false, "a Music moment is never stale: Music keeps its own library");
}

// The iPod Ad Playlist plays public preview addresses: unlike a session file,
// a moment saved from it still plays after a reload.
{
  const preview = "https://audio-ssl.itunes.apple.com/itunes-assets/AudioPreview/a.m4a";
  const d = await bootSoundscapeDesk();
  await d.cmd("play-ipod-ad-tracks", { tracks: [{ id: "ad1", name: "Ad One", artistName: "Band", previewUrl: preview }], startIndex: 0 });
  test.assert(d.snap().source === "ipod-ads" && d.audio().src === preview, "the playlist plays its preview address in the browser's audio element");
  await d.cmd("save-moment");
  test.assert(d.snap().saved[0].unavailable === false, "an iPod ad moment is not stale while it plays");
  const next = await bootSoundscapeDesk({ storage: d.storageMap });
  test.assert(next.snap().saved[0].unavailable === false, "and not after a reload either: its preview address was kept");
  await next.cmd("restore-moment", { id: next.snap().saved[0].id });
  test.assert(next.audio().src === preview && /You are back in this moment/.test(next.status()), "restoring it plays the same preview again");
}

// The browser's media session treats downloaded tracks like local files.
{
  const install = (w) => {
    w.MediaMetadata = class MediaMetadata { constructor(init) { Object.assign(this, init); } };
    w.navigator.mediaSession = { metadata: null, playbackState: "none", setActionHandler() {} };
  };
  const DONE = { status: "done", quality: "aac", sourceUrl: "https://music.apple.com/us/album/x/1", results: [{ title: "Track One", artist: "A", album: "Alb", duration: 100, file: "1.m4a", url: "/api/music/gamdl/files/k/aac/1.m4a", ref: { cacheKey: "k", quality: "aac", file: "1.m4a" } }] };
  const d = await bootSoundscapeDesk({ gamdl: { jobs: [DONE] }, beforeOpen: install });
  await d.cmd("gamdl-download", { url: "https://music.apple.com/us/album/x/1" });
  await d.windowIntervals().at(-1).fn();
  await d.settle(300);
  test.assert(d.w.navigator.mediaSession.metadata?.title === "Track One" && d.w.navigator.mediaSession.metadata.album === "Alb", "media session control treats gamdl tracks like local files: the track is published to the browser");
  const session = d.w.navigator.mediaSession;
  test.assert(session.playbackState === "playing", "the media session says playing while the downloaded track plays");
  d.audio().pause();
  test.assert(session.playbackState === "paused", "and paused the moment the audio element pauses, not at the next render");
  await d.audio().play();
  test.assert(session.playbackState === "playing", "and playing again when it resumes");
  d.audio().finish();
  await d.settle();
  test.assert(session.playbackState === "paused", "and paused when the track ends");
  const local = await bootSoundscapeDesk({ beforeOpen: install });
  await local.chooseLocal([audioFile("a.mp3")]);
  test.assert(local.w.navigator.mediaSession.playbackState === "playing", "a local file starts the media session playing");
  local.audio().pause();
  test.assert(local.w.navigator.mediaSession.playbackState === "paused", "and pausing it pauses the media session");
  const system = await bootSoundscapeDesk({ beforeOpen: install });
  await system.cmd("connect-system");
  test.assert(system.w.navigator.mediaSession.metadata === null, "while Music itself plays, Soundscape publishes no media session of its own");
}

test.finish();
