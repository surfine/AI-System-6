import { admittedApplicationGroup, createFeatureTest, read, windowApp } from "../helpers/feature-test-harness.mjs";
import { audioFile, bootSoundscapeDesk } from "../helpers/soundscape-desk.mjs";

const test = createFeatureTest("soundscape");
// The window is TypeScript now; its classic file is only the installer, the
// command names and the application registration. What the window does is run
// on the booted desk at the end of this file.
const installer = read("app/features/soundscape.js");
const serviceProviders = read("app/core/service-providers.js");
const html = read("index.html");
const css = read("styles/88-soundscape.css");
const liquid = read("styles/70-liquid-glass.css");
const styleManifest = read("tooling/style-manifest.mjs");
const runtimeManifest = read("tooling/runtime-manifest.mjs");
const config = read("app/core/config.js");
const windowManager = read("app/core/window-manager.js");
const windowRegistrySource = read("app/core/window-registry.js");
const menus = read("app/data/menus.js");
const app = read("app.js");
const icons = read("app/core/system-icons.js");
const router = read("apps/server/server/router.js");
const systemMusicRoute = read("apps/server/server/routes/system-music.js");
const gamdlModule = read("apps/server/server/gamdl.js");
const gamdlRoute = read("apps/server/server/routes/gamdl.js");
const en = read("app/data/translations-en.js");
const zh = read("app/data/translations-zh.js");

// Application identity and lazy loading.
test.assertIncludes(html, 'data-window="soundscape"', "Soundscape has a real System 6 window");
test.assertIncludes(html, 'data-action="open-soundscape"', "Applications has a static Soundscape launcher");
test.assert(admittedApplicationGroup("open-soundscape") === "create", "dynamic Applications listings include Soundscape");
test.assert(windowApp("soundscape") === "soundscape", "the window owns a MultiFinder application");
test.assertIncludes(menus, "soundscape: soundscapeMenus", "Soundscape owns its menu set");
test.assertIncludes(installer, '"open-soundscape"', "the launcher opens the System 6 window through its registered command");
test.assertIncludes(installer, "SOUNDSCAPE_COMMAND_NAMES", "the Soundscape menu commands are registered with the application");
test.assertIncludes(read("app/core/app-admissions.js"), '"open-soundscape"', "the launcher loads Soundscape before dispatching");
test.assertIncludes(runtimeManifest, '"app/features/soundscape.js"', "the module is a lazy runtime path");
test.assertNotIncludes(html, 'src="app/features/soundscape.js"', "the lazy feature does not inflate startup");
// The stylesheet travels with the module: Soundscape is summoned, and every
// selector left in its sheet is scoped to the window (the shared level controls
// moved to styles/30-surfaces.css, because Quick Draft's Listen tab draws them
// too and would have lost its styling).
test.assertIncludes(config, 'createLazyModuleLoader("AISystem6SoundscapeLoaded", ["app/islands/desk-islands.js", "app/features/soundscape.js"], false, ["styles.soundscape.css"])', "the feature has one guarded lazy loader that also brings its stylesheet");
test.assertIncludes(styleManifest, 'output: "styles.soundscape.css"', "the lazy style bundle is declared");
test.assertNotIncludes(styleManifest, '"styles/88-soundscape.css",\n  "styles/89', "the sheet has left the boot bundle");
test.assertIncludes(windowRegistrySource, "attach: () => window.AISystem6Soundscape?.attach?.()", "session restore reattaches the feature");
test.assertIncludes(icons, "soundscape:", "Soundscape has a system icon in both visual languages");
test.assertIncludes(icons, 'M8 16h3l2-6 3 12 3-10 2 7h3', "the icon uses a sound-wave landscape instead of a decorative disc");
test.assertIncludes(icons, "const transportIconPaths = {", "transport keys share one set of 1-bit paths across both themes");
for (const glyph of ["play", "pause", "previousTrack", "nextTrack", "shuffleTracks", "repeatTracks", "speaker"]) {
  test.assertIncludes(icons, `${glyph}: \``, `${glyph} is drawn art, not a Unicode character`);
}
test.assertNotIncludes(html, 'id="soundscape-play-glyph" aria-hidden="true">\u25b6', "the play key is not a font glyph");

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
test.assertIncludes(html, 'id="soundscape-gamdl-form"', "the queue drawer offers the Apple Music link download form");
test.assertIncludes(html, 'id="soundscape-gamdl-input" type="url"', "the link field is a real URL input");
test.assertIncludes(html, 'id="soundscape-gamdl-submit"', "the download action is a visible button");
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
test.assertIncludes(read("apps/server/server/music-tools.js"), "AI_SYSTEM6_GAMDL_COOKIES_PATH", "the host cookie path comes from the server environment");
test.assertIncludes(gamdlModule, "candidate.startsWith(`${base}${path.sep}`)", "downloaded file paths are traversal-guarded");
test.assertIncludes(gamdlRoute, "createReadStream(filePath", "downloaded audio streams from disk");
test.assertIncludes(gamdlRoute, '"Accept-Ranges": "bytes"', "downloaded audio serves byte ranges");
test.assertIncludes(gamdlRoute, "decodeURIComponent(part)", "file paths are decoded one segment at a time");
test.assertNotIncludes(gamdlRoute, "shell: true", "gamdl never runs through a shell");

// A real basic player has explicit playback modes and a local queue that can
// be removed or cleared without pretending to control Music's hidden queue.
test.assertNotIncludes(html, 'id="soundscape-progress" type="range"', "position is not a browser-native slider");
test.assertNotIncludes(html, 'id="soundscape-volume" type="range"', "volume is not a browser-native slider");
test.assertIncludes(html, 'id="soundscape-progress" class="system-track" role="slider"', "position is a System 6 track that still reports a slider role");
test.assertIncludes(html, 'id="soundscape-volume" class="system-segments" role="slider"', "volume uses Sound control panel segment cells");
test.assertIncludes(html, 'id="soundscape-intensity" class="system-segments" role="slider"', "Enter Scene uses the same level control as volume");
test.assertNotIncludes(liquid, "--system-track-fill: linear-gradient", "the position track reports position in both themes, never percent complete");

for (const id of ["soundscape-shuffle", "soundscape-repeat", "soundscape-mute", "soundscape-clear-queue"]) {
  test.assertIncludes(html, `id="${id}"`, `${id} is a visible player control`);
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
test.assertIncludes(html, 'id="soundscape-save-moment"', "Save This Moment is a primary visible action");

// The Photographic Styles-inspired field is direct, keyboard operable, and
// constrained to six memorable starting points.
for (const preset of ["standard", "coldMist", "warmWood", "nightSail", "sunlight", "pulse"]) {
}
test.assertIncludes(html, 'id="soundscape-style-field"', "the 2D sensory field is visible");
test.assertIncludes(html, 'class="soundscape-axis soundscape-axis-top" data-i18n="soundscape_tension"', "tension owns the bright top edge");
test.assertIncludes(html, 'class="soundscape-axis soundscape-axis-bottom" data-i18n="soundscape_calm"', "calm owns the muted bottom edge");
test.assertNotIncludes(css, "rgba(31, 36, 47, 0.54)", "calm reads as low contrast without being darkened");
test.assertNotIncludes(css, "!important", "the new surface adds no important overrides");
test.assertNotIncludes(css, "body[data-theme=\"liquid-glass\"]", "Classic and Liquid Glass share one token-driven structure");
test.assertIncludes(styleManifest, '"styles/88-soundscape.css"', "the component stylesheet is in the style manifest");

// Mini Player first: one persistent listening surface and one tabbed drawer at
// every width, including the full-screen mobile app shell.
test.assertIncludes(html, 'class="soundscape-mode-switch" role="tablist"', "queue, style, and saved moments share one drawer");
test.assertIncludes(html, 'data-soundscape-action-for="queue"', "the switch strip carries the queue drawer's own action");
test.assertIncludes(html, 'data-soundscape-action-for="style"', "the switch strip carries the style drawer's own action");
test.assertIncludes(html, 'data-soundscape-action-for="saved"', "the switch strip carries the saved drawer's own action");
test.assertNotIncludes(html, "soundscape-section-index", "the three drawers are peers, not numbered steps");
test.assertNotIncludes(html, "soundscape-eyebrow", "the deck drops the landing-page eyebrow");
test.assertIncludes(html, 'data-soundscape-panel="queue"', "the queue is one drawer panel");
test.assertIncludes(html, 'data-soundscape-panel="style" hidden', "the sensory field is hidden until requested");
test.assertIncludes(html, 'data-soundscape-panel="saved" hidden', "saved moments are hidden until requested");
test.assertIncludes(windowManager, '"soundscape",', "Soundscape participates in the mobile full-screen app shell");

// Project Hard Disk linkage only happens after an actual save and a mounted
// project selection.
test.assertIncludes(html, 'id="soundscape-recover-moment"', "a stale moment offers a way back to its real source");

// Saved moments can be tidied where they live: removal is bookkeeping, and
// renaming reuses Use This Style instead of growing a second writer.
test.assertIncludes(html, 'id="soundscape-delete-moment"', "a saved moment can be removed from the Saved drawer");
test.assertIncludes(html, 'id="soundscape-rename-moment"', "renaming has an entrance from the Saved drawer");
for (const key of ["soundscape_rename_moment", "soundscape_delete_moment", "soundscape_moment_deleted"]) {
  test.assertIncludes(en, key, `${key} is translated for English`);
  test.assertIncludes(zh, key, `${key} is translated for Chinese`);
}

// The palette is a chart of named colours, not three adjectives over a 240px
// field. Every cell has a name, and the six preset buttons are six of them.
// (The chart is exercised on the booted desk at the end of this file.)

// Enter Scene decides how far the colour reaches, and the ceiling keeps every
// tinted surface paper.
test.assertNotIncludes(css, ".soundscape-window .title-bar", "the title bar's shared striped background is left alone");
test.assertNotIncludes(css, "var(--system-segment-on-bg))", "no color-mix runs over a Liquid Glass gradient token");

// Bilingual and bootstrap-safe.
test.assertIncludes(app, "var translations = window.AISystem6Data?.translations || {}", "early restored controls can translate without a lexical dead zone");

// GAMDL is an optional local-Mac capability, not a system dependency: missing
// gamdl / cookies must degrade to a friendly message without touching local
// audio or macOS Music control.

// ---- The window, run on the booted desk -------------------------------------
// Everything below drives the shipped window through its own buttons, menu
// commands and keys on the real index.html, and reads what the writer sees (the
// DOM), what the browser's audio element was told, and what was sent to the
// Mac's Music app. No line reads the window's source.
const ev = (type, init = {}) => ({ type, preventDefault() { this.defaultPrevented = true; }, ...init });
const fire = (el, type, init = {}) => el.dispatchEvent(ev(type, { target: el, ...init }));
// The window delegates clicks on rows to their list; the page world has no bubbling, so hit the list with the row as its target.
const within = (list, row, type = "click") => list.dispatchEvent(ev(type, { target: row }));
const musicCalls = (d) => d.requests.filter((r) => r.url.includes("/api/music/system"));
const gamdlCalls = (d) => d.requests.filter((r) => r.url.includes("/api/music/gamdl"));
const trio = () => [audioFile("a.mp3"), audioFile("b.mp3"), audioFile("c.mp3")];
const rowsOf = (d, id, attr) => d.ui(id).querySelectorAll(`[${attr}]`);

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
  await d.click("soundscape-clear-queue");
  test.assert(d.revoked.length === released + 1 && d.revoked.includes(d.created[2]) && !d.audio().src, "clearing the queue releases the URL and unloads the element");
}

// A local moment can be restored while the session lives, and never from disk.
{
  const d = await bootSoundscapeDesk();
  await d.chooseLocal([audioFile("a.mp3"), audioFile("b.mp3")]);
  d.api().runMenuCommand("save-moment");
  await d.click("soundscape-next");
  test.assert(d.api().getPlayerSnapshot().currentIndex === 1, "next moves to the second track");
  await d.click("soundscape-restore");
  test.assert(d.api().getPlayerSnapshot().currentIndex === 0 && d.audio().src === d.created[0] && !d.audio().paused, "local files can be restored during the current session: the saved moment plays the first file again");
  test.assert(!JSON.stringify(d.saved()).includes("blob:"), "but no playback URL is ever persisted");
  const next = await bootSoundscapeDesk({ storage: d.storageMap });
  test.assert(next.api().getPlayerSnapshot().queue.length === 2, "the next launch still lists the moment's tracks");
  await next.click("soundscape-restore");
  test.assert(next.audio().playCalls === 0 && /Choose the local files again/.test(next.text("soundscape-status")), "after a reload the moment asks for the files again instead of pretending to play");
  test.assert(!next.ui("soundscape-recover-moment").disabled, "and offers the way back to the real source (the file picker)");
}

// Music on this Mac: every command goes through the service capability.
{
  const d = await bootSoundscapeDesk();
  test.assert(musicCalls(d).length === 0, "nothing is asked of Music until the writer connects");
  await d.click("soundscape-connect-apple");
  const [first] = musicCalls(d);
  test.assert(first.method === "GET" && first.body === null && d.text("soundscape-now-title") === "Blue in Green", "the player reads real Music app state and shows the track Music is on");
  await d.click("soundscape-toggle-play");
  const play = musicCalls(d).at(-1);
  test.assert(play.method === "POST" && play.body.action === "play-pause" && d.music.playerState === "playing", "the main transport controls the Music app");
  d.api().runMenuCommand("repeat-all");
  await d.settle();
  test.assert(musicCalls(d).at(-1).body.action === "set-repeat" && musicCalls(d).at(-1).body.mode === "all" && d.music.repeat === "all", "repeat mode is written to the active playback engine");
  d.api().runMenuCommand("shuffle-on");
  await d.settle();
  test.assert(musicCalls(d).at(-1).body.action === "set-shuffle" && musicCalls(d).at(-1).body.enabled === true && d.music.shuffle === true, "shuffle is written to the active playback engine");
  const sent = JSON.stringify(d.requests.map((r) => [r.url, r.body, r.init.headers || null]));
  test.assert(!/mediaUserToken|developerToken|cookie/i.test(sent + JSON.stringify(d.saved())), "Soundscape sends and persists no Apple Music user token, developer token or cookie file");
}
{
  const d = await bootSoundscapeDesk();
  d.w.AISystem6Capabilities.disableCapability("system.music");
  await d.click("soundscape-connect-apple");
  test.assert(musicCalls(d).length === 0 && /Start AI System 6 on this Mac/.test(d.text("soundscape-status")), "Soundscape routes Music commands through the service capability: with it off, nothing reaches the network");
}
{
  const d = await bootSoundscapeDesk({ publicWeb: true });
  d.w.AISystem6LocalLMStudio.isSafariPublicWebUnsupported = () => true;
  await d.click("soundscape-connect-apple");
  test.assert(musicCalls(d).length === 0 && /Safari cannot reach Music on this Mac/.test(d.text("soundscape-status")), "Safari on the public desk cannot reach Music on this Mac: it says so and sends nothing");
}
{
  const d = await bootSoundscapeDesk();
  d.music.networkDown = true;
  await d.click("soundscape-connect-apple");
  test.assert(/Start AI System 6 on this Mac, then connect again/.test(d.text("soundscape-status")), "an unavailable Mac bridge has a specific low-friction explanation");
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
  const submit = async (link) => { d.ui("soundscape-gamdl-input").value = link; fire(d.ui("soundscape-gamdl-form"), "submit"); await d.settle(); };
  await d.chooseLocal([audioFile("local.mp3")]);
  test.assert(gamdlCalls(d).length === 0, "the download is an explicit user command: nothing is asked of gamdl until a link is submitted");
  await submit("   ");
  test.assert(gamdlCalls(d).length === 0, "an empty link starts nothing");
  const before = d.windowIntervals().length;
  await submit("https://music.apple.com/us/album/x/1");
  const start = gamdlCalls(d).find((r) => r.method === "POST");
  test.assert(JSON.stringify(Object.keys(start.body)) === '["url","playable"]', "the browser sends a link and the formats it can play, and nothing else (no cookie, no token, no path)");
  test.assert(d.windowIntervals().length === before + 1 && d.ui("soundscape-gamdl-submit").disabled, "the bridge polls one download at a time: a poll timer starts and the button is busy");
  await submit("https://music.apple.com/us/album/y/2");
  test.assert(gamdlCalls(d).filter((r) => r.method === "POST").length === 1, "a second link while one is downloading is ignored");
  const poll = d.windowIntervals().at(-1);
  await poll.fn();
  await d.settle();
  test.assert(/Fetching 1 of 2/.test(d.text("soundscape-status")) && !poll.cleared, "a running job reports its progress and keeps polling");
  await poll.fn();
  await d.settle(300);
  const snapshot = d.api().getPlayerSnapshot();
  test.assert(poll.cleared && !d.ui("soundscape-gamdl-submit").disabled && d.ui("soundscape-gamdl-input").value === "", "a finished job stops its poll and frees the form");
  test.assert(snapshot.source === "gamdl" && snapshot.queue.length === 2, "downloaded tracks carry their own queue source");
  test.assert(d.audio().src === "/api/music/gamdl/files/k1/aac/1.m4a" && !d.audio().paused, "downloaded tracks play through the local audio engine");
  const persisted = d.saved();
  test.assert(persisted.source === "gamdl" && persisted.queue[0].ref.cacheKey === "k1" && persisted.queue[0].sourceUrl === DONE.sourceUrl && !JSON.stringify(persisted).includes("/api/music/gamdl/files"), "the saved queue keeps each track's ref and link, never its playable URL");
  test.assert(!/cookie|token/i.test(JSON.stringify(d.requests.map((r) => [r.url, r.body])) + JSON.stringify(persisted)), "the browser never holds or names a cookie file path");
}
{
  const d = await bootSoundscapeDesk({ publicWeb: true, gamdl: { jobs: [] } });
  d.gamdl.start = { jobId: "j" };
  d.ui("soundscape-gamdl-input").value = "https://music.apple.com/us/album/x/1";
  fire(d.ui("soundscape-gamdl-form"), "submit");
  await d.settle();
  const urls = gamdlCalls(d).map((r) => r.url);
  test.assert(urls.length > 0 && urls.every((url) => url.startsWith("http://127.0.0.1:4173/api/music/gamdl/")), "public-web Soundscape knows it is on the loopback bridge: every gamdl request goes to the Mac on 127.0.0.1");
}
for (const [code, message] of [
  ["gamdl_unavailable", /No Apple Music download tool is installed/],
  ["gamdl_cookies_missing", /Apple Music cookies are missing on this Mac/],
]) {
  const d = await bootSoundscapeDesk({ gamdl: { startStatus: 400, start: { code } } });
  d.ui("soundscape-gamdl-input").value = "https://music.apple.com/us/album/x/1";
  fire(d.ui("soundscape-gamdl-form"), "submit");
  await d.settle(300);
  test.assert(message.test(d.text("soundscape-status")) && !d.ui("soundscape-gamdl-submit").disabled, `${code} maps to a friendly message and frees the form`);
  test.assert(d.audio().playCalls === 0 && d.api().getPlayerSnapshot().queue.length === 0, `${code} leaves local audio and the queue untouched`);
}

// The custom controls: pointer, keyboard, and what they report.
{
  const d = await bootSoundscapeDesk();
  await d.chooseLocal(trio());
  const audio = d.audio();
  audio.learnDuration(200);
  const track = d.ui("soundscape-progress");
  track.getBoundingClientRect = () => ({ left: 100, width: 200, top: 0, height: 8 });
  fire(track, "pointerdown", { clientX: 200, pointerId: 1 });
  test.assert(audio.currentTime === 100 && d.text("soundscape-current-time") === "1:40", "the position track is pointer operable: pressing halfway seeks to halfway");
  fire(track, "pointermove", { clientX: 250, pointerId: 1 });
  test.assert(audio.currentTime === 150, "and dragging follows the pointer");
  fire(track, "pointerup", { clientX: 250, pointerId: 1 });
  audio.emit("timeupdate");
  test.assert(track.getAttribute("aria-valuenow") === "150" && track.getAttribute("aria-valuetext") === "2:30 / 3:20" && track.getAttribute("role") === "slider", "the custom position control reports its value to assistive tech");
  fire(track, "keydown", { key: "End" });
  test.assert(audio.currentTime === 200, "End jumps to the end");
  fire(track, "keydown", { key: "Home" });
  test.assert(audio.currentTime === 0, "Home jumps to the start");
  fire(track, "keydown", { key: "ArrowRight" });
  test.assert(audio.currentTime === 4, "the custom controls stay keyboard operable: an arrow moves 2%");
  fire(track, "keydown", { key: "ArrowRight", shiftKey: true });
  test.assert(Math.abs(audio.currentTime - 24) < 1e-6, "and Shift moves 10%");
  fire(track, "keydown", { key: "a" });
  test.assert(Math.abs(audio.currentTime - 24) < 1e-6, "other keys do nothing");
  const volume = d.ui("soundscape-volume");
  volume.getBoundingClientRect = () => ({ left: 0, width: 120, top: 0, height: 8 });
  fire(volume, "pointerdown", { clientX: 60, pointerId: 1 });
  fire(volume, "pointerup", { clientX: 60, pointerId: 1 });
  test.assert(volume.getAttribute("aria-valuenow") === "50" && volume.getAttribute("aria-valuetext") === "6 of 12" && audio.volume === 0.5, "the level control reports its value (6 of 12 cells) and sets the element's volume");
  test.assert(volume.children.filter((cell) => cell.classList.contains("is-on")).length === 6, "six of its twelve cells are lit");
  fire(volume, "keydown", { key: "ArrowRight" });
  test.assert(Number(volume.getAttribute("aria-valuenow")) > 50, "the level control answers the keyboard");
  track.setAttribute("aria-disabled", "true");
  fire(track, "keydown", { key: "End" });
  test.assert(Math.abs(audio.currentTime - 24) < 1e-6, "a disabled control ignores the keyboard");
}

// Repeat, shuffle and the local queue.
{
  const d = await bootSoundscapeDesk();
  await d.chooseLocal(trio());
  const api = d.api();
  const audio = d.audio();
  const cycle = [];
  for (let i = 0; i < 3; i += 1) {
    await d.click("soundscape-repeat");
    cycle.push(`${api.currentRepeatMode()}/${audio.loop}`);
  }
  test.assert(cycle.join(" ") === "all/false one/true off/false", "repeat supports off, all, and one, in that cycle; only one loops the element");
  for (const mode of ["one", "all", "off"]) {
    api.runMenuCommand(`repeat-${mode}`);
    await d.settle();
    test.assert(api.currentRepeatMode() === mode && d.saved().repeat === mode && audio.loop === (mode === "one"), `the ${mode} row sets the mode directly, and the menu reads the real mode from the loaded feature`);
  }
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
    await d.click("soundscape-next");
    const index = api.getPlayerSnapshot().currentIndex;
    always = always && index !== previous && index >= 0 && index < 3;
    seen.add(index);
    previous = index;
  }
  test.assert(always && seen.size >= 2, "local shuffle chooses a real queue item other than the one playing");
  api.runMenuCommand("shuffle-off");
  const list = d.ui("soundscape-queue");
  const released = d.revoked.length;
  within(list, rowsOf(d, "soundscape-queue", "data-remove-queue-index")[2]);
  await d.settle(100);
  test.assert(api.getPlayerSnapshot().queue.map((item) => item.title).join() === "a,b" && d.revoked.length === released + 1 && d.text("soundscape-queue-count") === "2", "local queue rows can be removed, and the removed file's URL is released");
  within(list, rowsOf(d, "soundscape-queue", "data-remove-queue-index")[0]);
  await d.settle(100);
  const rest = api.getPlayerSnapshot().queue;
  test.assert(rest.length === 1 && rest[0].title === "b" && rest[0].current, "removing the playing row moves on to the next one");
  await d.click("soundscape-clear-queue");
  test.assert(api.getPlayerSnapshot().queue.length === 0 && /Queue cleared/.test(d.text("soundscape-status")), "the local queue can be cleared");
}
{
  const d = await bootSoundscapeDesk();
  await d.click("soundscape-connect-apple");
  await d.click("soundscape-clear-queue");
  test.assert(d.api().getPlayerSnapshot().queue.length === 1 && /Manage the Apple Music queue in Music/.test(d.text("soundscape-status")), "Music's hidden queue is delegated honestly: Clear does not touch it and says where to manage it");
  test.assert(rowsOf(d, "soundscape-queue", "data-remove-queue-index").length === 0, "and no row offers a remove button for a Music track");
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
  test.assert(!api.canSaveMoment() && d.ui("soundscape-save-moment").disabled, "with nothing playing there is nothing to save");
  await d.chooseLocal([audioFile("a.mp3"), audioFile("b.mp3")]);
  d.audio().learnDuration(200);
  d.audio().currentTime = 42;
  api.runMenuCommand("shuffle-on");
  api.runMenuCommand("repeat-all");
  await d.click("soundscape-mute");
  within(d.ui("soundscape-style-strip"), rowsOf(d, "soundscape-style-strip", "data-soundscape-style").find((b) => b.dataset.soundscapeStyle === "pulse"));
  test.assert(d.saved().saved.length === 0, "nothing is saved until the writer saves it");
  await d.click("soundscape-save-moment");
  const moment = d.saved().saved[0];
  test.assert(moment.queue.length === 2 && moment.queue[0].title === "a" && moment.currentIndex === 0, "a moment captures its queue");
  test.assert(moment.position === 42, "a moment captures playback position");
  test.assert(moment.volume === 32 && moment.muted === true, "a moment captures volume and mute");
  test.assert(moment.shuffle === true && moment.repeat === "all", "a moment captures shuffle and repeat");
  test.assert(JSON.stringify(moment.style) === '{"preset":"pulse","x":68,"y":14,"intensity":76}', "a moment captures the sensory style");
  test.assert(JSON.stringify(d.saved()).includes(moment.id) && d.text("soundscape-saved-count") === "1", "moments persist locally and the Saved drawer counts them");
  for (const interval of d.windowIntervals()) await interval.fn();
  d.audio().emit("timeupdate");
  await d.settle();
  test.assert(d.saved().saved.length === 1, "nothing saves itself behind the user's back, however long the window runs");
}

// The sensory field: six starting points, a direct field, and an honest migration.
{
  const d = await bootSoundscapeDesk();
  const strip = d.ui("soundscape-style-strip");
  const presets = { standard: "Standard", coldMist: "Cold Mist", warmWood: "Warm Wood", nightSail: "Night Sail", sunlight: "Sunlight", pulse: "Pulse" };
  const buttons = rowsOf(d, "soundscape-style-strip", "data-soundscape-style");
  test.assert(buttons.map((b) => b.dataset.soundscapeStyle).join() === Object.keys(presets).join(), "the field offers exactly six first-class presets");
  for (const [key, label] of Object.entries(presets)) {
    within(strip, buttons.find((b) => b.dataset.soundscapeStyle === key));
    test.assert(d.saved().style.preset === key && d.text("soundscape-style-words").startsWith(`${label} · `), `${key} is a first-class style preset that lands on its own named cell, ${label}`);
  }
  test.assert(JSON.stringify(d.saved().style) === '{"preset":"pulse","x":68,"y":14,"intensity":76}', "Pulse lands in the warm, tense, immersive corner");
  const field = d.ui("soundscape-style-field");
  field.getBoundingClientRect = () => ({ left: 0, top: 0, width: 200, height: 200 });
  fire(field, "pointerdown", { clientX: 150, clientY: 40, pointerId: 1 });
  fire(field, "pointermove", { clientX: 20, clientY: 180, pointerId: 1 });
  fire(field, "pointerup", { clientX: 20, clientY: 180, pointerId: 1 });
  test.assert(JSON.stringify(d.saved().style) === '{"preset":"custom","x":10,"y":90,"intensity":76}', "the field follows direct pointer movement");
  fire(field, "keydown", { key: "ArrowLeft" });
  test.assert(d.saved().style.x === 8 && d.saved().style.y === 90, "the field is keyboard operable: an arrow moves 2 points");
  fire(field, "keydown", { key: "ArrowDown", shiftKey: true });
  test.assert(d.saved().style.y === 100, "and Shift moves 10, stopping at the edge");
  const root = d.doc.querySelector(".soundscape-window");
  test.assert(root.style.getPropertyValue("--ss-field-x") === "8%" && root.style.getPropertyValue("--ss-field-y") === "100%", "the field maps state into visual custom properties");
}
{
  // A moment saved before the vertical meaning flipped keeps its look.
  const old = (style) => ({ id: "m1", createdAt: "2026-01-01T00:00:00Z", name: "Old", source: "local", queue: [], currentIndex: 0, style });
  const legacy = await bootSoundscapeDesk({ storage: new Map([["ai-system-6-soundscape-v1", JSON.stringify({ schemaVersion: 1, selectedSavedId: "m1", style: { preset: "custom", x: 30, y: 20, intensity: 40 }, saved: [old({ x: 30, y: 10, intensity: 40 })] })]]) });
  within(legacy.ui("soundscape-saved-list"), rowsOf(legacy, "soundscape-saved-list", "data-saved-id")[0]);
  test.assert(legacy.saved().style.y === 90 && legacy.saved().saved[0].style.y === 90, "saved styles migrate when the vertical meaning flips: calm and tension do not silently reverse");
  const current = await bootSoundscapeDesk({ storage: new Map([["ai-system-6-soundscape-v1", JSON.stringify({ schemaVersion: 2, selectedSavedId: "m1", style: { preset: "custom", x: 30, y: 20, intensity: 40 }, saved: [old({ x: 30, y: 10, intensity: 40 })] })]]) });
  within(current.ui("soundscape-saved-list"), rowsOf(current, "soundscape-saved-list", "data-saved-id")[0]);
  test.assert(current.saved().style.y === 10 && current.saved().saved[0].style.y === 10, "and a record already on the new meaning is left alone");
}

// The colour chart: every cell has a name, and the name does not flicker on a grid line.
{
  const d = await bootSoundscapeDesk();
  const field = d.ui("soundscape-style-field");
  field.getBoundingClientRect = () => ({ left: 0, top: 0, width: 700, height: 700 });
  const names = [];
  for (let row = 0; row < 7; row += 1) {
    for (let col = 0; col < 7; col += 1) {
      fire(field, "pointerdown", { clientX: col * 100 + 50, clientY: row * 100 + 50, pointerId: 1 });
      fire(field, "pointerup", { clientX: col * 100 + 50, clientY: row * 100 + 50, pointerId: 1 });
      names.push(d.text("soundscape-style-words").split(" · ")[0]);
    }
  }
  test.assert(names.length === 49 && names.every(Boolean), "the colour chart names all 7 x 7 cells");
  test.assert(new Set(names).size === 49, "no cell name is used twice");
  for (const preset of ["Standard", "Cold Mist", "Warm Wood", "Night Sail", "Sunlight", "Pulse"]) {
    test.assert(names.includes(preset), `the ${preset} preset is a landmark on the chart, not a separate word`);
  }
  test.assert(d.ui("soundscape-style-field").getAttribute("aria-valuetext").startsWith(names.at(-1)), "a point on the field resolves to a named colour and the field announces its cell to a screen reader");
  // The accessible description keeps the axis words.
  within(d.ui("soundscape-style-strip"), rowsOf(d, "soundscape-style-strip", "data-soundscape-style").find((b) => b.dataset.soundscapeStyle === "pulse"));
  test.assert(d.ui("soundscape-style-words").getAttribute("aria-label") === "Pulse（Warm、Tension）· Immersed", "the axis words survive as the accessible description");
  within(d.ui("soundscape-style-strip"), rowsOf(d, "soundscape-style-strip", "data-soundscape-style").find((b) => b.dataset.soundscapeStyle === "standard"));
  test.assert(d.ui("soundscape-style-words").getAttribute("aria-label") === "Standard（Neutral、Focused）· Touch", "the middle of the field is neutral and focused");
  // The swatch is a crop of the field: contour lines whose spacing carries the second axis.
  const root = d.doc.querySelector(".soundscape-window");
  const crop = () => root.style.getPropertyValue("--ss-crop");
  const gap = (text) => Number(/transparent 1px ([\d.]+)px/.exec(text)?.[1]);
  const tension = (fire(field, "keydown", { key: "ArrowUp", shiftKey: true }), crop());
  test.assert(/^repeating-linear-gradient\(0deg, rgba\(16, 17, 20, [\d.]+\) 0 1px, transparent 1px [\d.]+px\), rgb\(\d+ \d+ \d+\)$/.test(tension), "the swatch is a crop of the field, not a flat colour: contour lines over the cell's colour");
  for (let i = 0; i < 6; i += 1) fire(field, "keydown", { key: "ArrowDown", shiftKey: true });
  test.assert(gap(crop()) > gap(tension) + 3, "the crop carries the contour density that encodes the second axis: calmer rows are sparser");
  // Resting on a grid line never flips the name while dragging.
  field.getBoundingClientRect = () => ({ left: 0, top: 0, width: 100, height: 100 });
  const name = () => d.text("soundscape-style-words").split(" · ")[0];
  fire(field, "pointerdown", { clientX: 50, clientY: 54, pointerId: 1 });
  const inside = name();
  fire(field, "pointermove", { clientX: 42.5, clientY: 54, pointerId: 1 });
  const onLine = name();
  fire(field, "pointermove", { clientX: 40, clientY: 54, pointerId: 1 });
  const across = name();
  fire(field, "pointermove", { clientX: 43, clientY: 54, pointerId: 1 });
  const backOnLine = name();
  fire(field, "pointermove", { clientX: 50, clientY: 54, pointerId: 1 });
  const home = name();
  fire(field, "pointerup", { clientX: 50, clientY: 54, pointerId: 1 });
  test.assert(onLine === inside && across !== inside && backOnLine === across && home === inside, "a name does not flicker while the pointer rests on a grid line");
}

// Enter Scene decides how far the colour reaches, one quarter of the control per surface.
{
  const d = await bootSoundscapeDesk();
  const root = d.doc.querySelector(".soundscape-window");
  const reach = () => ["deck", "drawer", "frame"].map((surface) => root.style.getPropertyValue(`--ss-reach-${surface}`)).join(" ");
  const press = (name) => within(d.ui("soundscape-style-strip"), rowsOf(d, "soundscape-style-strip", "data-soundscape-style").find((b) => b.dataset.soundscapeStyle === name));
  press("standard");
  test.assert(reach() === "0.000 0.000 0.000", "Enter Scene resolves to a reach per surface: a light touch tints nothing");
  press("nightSail");
  test.assert(reach() === "1.000 0.320 0.000", "at 58 the deck is fully tinted and the drawer a third of the way");
  press("pulse");
  test.assert(reach() === "1.000 1.000 0.040", "at 76 the window frame begins to take the colour");
}

// Panels, projects, and tidying saved moments.
{
  const d = await bootSoundscapeDesk();
  const api = d.api();
  const visibleActions = () => d.doc.querySelectorAll("[data-soundscape-action-for]").filter((b) => !b.hidden).map((b) => b.dataset.soundscapeActionFor).join();
  test.assert(visibleActions() === "queue", "only the active drawer's action is visible: Queue");
  for (const panel of ["style", "saved"]) {
    within(d.doc.querySelector(".soundscape-mode-switch"), d.doc.querySelectorAll("[data-soundscape-panel-target]").find((b) => b.dataset.soundscapePanelTarget === panel));
    test.assert(visibleActions() === panel, `only the active drawer's action is visible: ${panel}`);
  }
  await d.chooseLocal([audioFile("a.mp3")]);
  d.ui("soundscape-style-name").value = "First";
  api.runMenuCommand("save-moment");
  d.ui("soundscape-style-name").value = "Second";
  api.runMenuCommand("save-moment");
  await d.settle();
  const titles = () => d.ui("soundscape-saved-list").querySelectorAll(".soundscape-saved-item").map((b) => b.querySelector("strong").textContent);
  test.assert(titles().join() === "Second,First", "saved moments list newest first under the writer's own names");

  test.assert(api.canLinkProject(), "a saved moment can be linked deliberately once a project is mounted");
  api.runMenuCommand("link-project");
  const projectId = d.vm.run("activeProjectId");
  const secondId = d.saved().selectedSavedId;
  test.assert(d.saved().projectLinks[projectId] === secondId, "the project link records a real saved object, for the mounted project");
  d.vm.run("isProjectMounted = false");
  test.assert(!api.canLinkProject(), "with no project mounted there is nothing to link to");
  api.runMenuCommand("link-project");
  test.assert(/Mount a project first/.test(d.text("soundscape-status")) && Object.keys(d.saved().projectLinks).length === 1, "and linking says so instead of guessing");
  d.vm.run("isProjectMounted = true");

  d.ui("soundscape-restore-project").dispatchEvent(ev("click"));
  await d.settle();
  test.assert(/Project soundscape restored/.test(d.text("soundscape-status")), "a project can restore its linked atmosphere");

  d.ui("soundscape-delete-moment").dispatchEvent(ev("click"));
  await d.settle(20);
  const ask = d.question();
  test.assert(ask.open && /Remove “Second” from Saved/.test(ask.message) && d.doc.querySelector("#system-modal-yes").textContent === "Remove", "removal asks first, through the shared System 6 confirm");
  await ask.answer("cancel");
  test.assert(titles().length === 2, "cancelling the question removes nothing");
  d.ui("soundscape-delete-moment").dispatchEvent(ev("click"));
  await d.settle(20);
  await d.question().answer("yes");
  test.assert(titles().join() === "First" && !(projectId in d.saved().projectLinks), "removing a moment clears the projects that pointed at it");
  test.assert(!d.audio().paused && d.api().getPlayerSnapshot().queue.length === 1, "removal never touches the audio itself: the music keeps playing");

  d.ui("soundscape-rename-moment").dispatchEvent(ev("click"));
  await d.settle();
  test.assert(d.ui("soundscape-style-name").value === "First" && !d.doc.querySelector('[data-soundscape-panel="style"]').hidden, "the rename entrance is a route into the existing writer: the Style panel opens with the moment's own name");
  d.ui("soundscape-style-name").value = "Renamed";
  d.ui("soundscape-apply-style").dispatchEvent(ev("click"));
  await d.settle();
  test.assert(d.saved().saved.length === 1 && d.saved().saved[0].name === "Renamed", "renaming still goes through Use This Style and changes nothing else");
  test.assert(d.ui("soundscape-saved-list").querySelectorAll(".soundscape-saved-swatch").length === 1, "each saved row shows its own crop of the field");
}

// A moment whose source is gone says so, and sends the writer back to the real source.
{
  const d = await bootSoundscapeDesk();
  await d.chooseLocal([audioFile("a.mp3")]);
  d.api().runMenuCommand("save-moment");
  test.assert(d.ui("soundscape-recover-moment").disabled, "while its files are in this session a local moment is not stale");
  const next = await bootSoundscapeDesk({ storage: d.storageMap });
  test.assert(!next.ui("soundscape-recover-moment").disabled && next.text("soundscape-recover-moment") === "Choose the Files Again", "after a reload the moment is detected as stale, not assumed to be fine");
  const pickers = () => [...next.doc.body.children].filter((node) => node.tagName === "INPUT" && node.type === "file").length;
  const before = pickers();
  next.ui("soundscape-recover-moment").dispatchEvent(ev("click"));
  test.assert(pickers() === before + 1, "recovery hands the user back to the file picker");
  const music = await bootSoundscapeDesk();
  await music.click("soundscape-connect-apple");
  music.api().runMenuCommand("save-moment");
  await music.settle();
  test.assert(music.ui("soundscape-recover-moment").disabled, "a Music moment is never stale: Music keeps its own library");
}

// The browser's media session treats downloaded tracks like local files.
{
  const install = (w) => {
    w.MediaMetadata = class MediaMetadata { constructor(init) { Object.assign(this, init); } };
    w.navigator.mediaSession = { metadata: null, playbackState: "none", setActionHandler() {} };
  };
  const DONE = { status: "done", quality: "aac", sourceUrl: "https://music.apple.com/us/album/x/1", results: [{ title: "Track One", artist: "A", album: "Alb", duration: 100, file: "1.m4a", url: "/api/music/gamdl/files/k/aac/1.m4a", ref: { cacheKey: "k", quality: "aac", file: "1.m4a" } }] };
  const d = await bootSoundscapeDesk({ gamdl: { jobs: [DONE] }, beforeOpen: install });
  d.ui("soundscape-gamdl-input").value = "https://music.apple.com/us/album/x/1";
  fire(d.ui("soundscape-gamdl-form"), "submit");
  await d.settle();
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
  await system.click("soundscape-connect-apple");
  test.assert(system.w.navigator.mediaSession.metadata === null, "while Music itself plays, Soundscape publishes no media session of its own");
}

test.finish();
