// One More Tune — the desk's half of the Apple-advertising music deck.
//
// Since One More 1.1.0 the deck's source is not in the desk: the pinned tree
// under apps/desktop/apps/one-more-thing/ is the app's built output, and the
// app's own behaviour assertions (its faces, its rules on screen, its sheet,
// its strings, the client run in a vm) live in surfine/one-more-thing
// tests/contracts/one-more-tune.mjs. This desk copy keeps what the desk owns:
//
//   - how the desk admits, declares, names and draws the extracted window
//     (config, index.html, admissions, window registry, launch intent, icons,
//     theme registry, lazy manifests, apps.lock.json, interface guidelines);
//   - the full deck and its evidence file in data/, and the tooling that
//     writes them (the evidence builder, the link sync, the shared join, the
//     sound pin, the demo pack);
//   - the round authorities in apps/server/ (music, relay) and their rules:
//     the wire, fixed sets, the blind-source gate, the bank check, the preview
//     relay and the routes that reach them;
//   - the bridge host's legacy import and Appearance visit.
//
// Where a desk fact used to be read through the deck's client code, it is read
// from the desk's own data file instead, and where it used to pin the deck's
// source it is read from the pinned build (readAppBuild).
//
// The research package's rules this deck is held to (unknown time is null, the
// three clocks stay apart, the gates are derived, a question never carries its
// answer) are the app's to check on its faces; the desk checks them on its full
// deck and on the wire its authority sends.

import vm from "node:vm";
import { installTrBridge } from "../helpers/i18n-bridge.mjs";
import { readFileSync } from "node:fs";
import { readSource } from "../helpers/desk-source.mjs";
import { createRequire } from "node:module";

import { admissionRows, createFeatureTest, exists, read, readAppBuild, windowRegistryRecords } from "../helpers/feature-test-harness.mjs";
import { lazyRuntimePaths } from "../../tooling/runtime-manifest.mjs";
import { lazyStyleBundles } from "../../tooling/style-manifest.mjs";
import { windowInterfaceRegistry } from "../../tooling/interface-guidelines-contract.mjs";

const test = createFeatureTest("one-more-tune");

const APP = "apps/desktop/apps/one-more-thing/";
const config = read("app/core/config.js");
const html = read("index.html");
const icons = read("app/core/system-icons.js");

// ---- Extracted, and actually reachable -------------------------------------
//
// One More Tune is an extracted app: its code is the pinned tree under
// apps/desktop/apps/one-more-thing/, drawn in a same-origin frame by the generic host.
// Nothing of it is in the desk's bundles, eager or lazy.
const oneMoreManifest = JSON.parse(read(`${APP}app.manifest.json`));
const oneMoreLock = JSON.parse(read("apps/desktop/apps.lock.json")).apps.find((entry) => entry.id === "one-more-thing");
test.assert(!lazyRuntimePaths.some((path) => path.includes("one-more-tune")) && !lazyStyleBundles.some((bundle) => bundle.id === "one-more-tune"),
  "no desk module or lazy stylesheet carries the deck any more");
test.assertNotIncludes(config, "AISystem6OneMoreTuneLoaded", "the desk has no loader for it: the extracted-app host opens the frame");
test.assert(oneMoreLock?.protocol === oneMoreManifest.protocol && oneMoreManifest.id === "one-more-thing", "the tree is pinned in apps.lock.json under the group's id");
// The page the manifest names loads the built entry, and that entry starts the
// runtime as this window (1.0.2 read: the page loads one-more-tune.js).
const tunePage = read(`${APP}tune/index.html`);
const tuneEntry = /<script type="module" crossorigin src="\.\.\/(assets\/tune-[\w-]+\.js)"><\/script>/.exec(tunePage)?.[1] || "";
test.assert(!!tuneEntry && exists(`${APP}${tuneEntry}`) && read(`${APP}${tuneEntry}`).includes("appId:`oneMoreTune`,window:`oneMoreTune`"),
  "the page loads the deck's own script");
test.assertIncludes(read("app/core/app-admissions.js"), '"open-one-more-tune"', "the opener is admitted, so the first click opens the frame");
test.assert(admissionRows().oneMoreTune?.extracted === "one-more-thing", "and its admission row names the extracted group");

// ---- The window is declared, not improvised --------------------------------
const record = windowRegistryRecords().oneMoreTune;
test.assert(!!record, "oneMoreTune has a window-registry record");
test.assert(record.app === "oneMoreTune", "and it declares its own application id");
test.assert(record.builtByModule === true, "the markup is built by the module, not shipped in index.html on every boot");
test.assert(!!record.lazy, "the registry knows the window arrives lazily");
test.assertNotIncludes(html, 'data-window="oneMoreTune"', "the window is not duplicated as static markup in index.html");

test.assertIncludes(read("app/core/app-admissions.js"), 'multiFinder: "One More Tune"', "MultiFinder can name the running application from the admission table");
test.assert(
  admissionRows().oneMoreTune?.phone === 1,
  "the phone shell covers the deck like its sibling applications (its admission row)"
);
test.assertIncludes(icons, "oneMoreTune: `", "a system icon is registered");
test.assertIncludes(icons, "bonsaiCity clioPaint clioProject oneMoreTune", "One More Tune participates in the authored era vocabulary");
test.assert(windowInterfaceRegistry.oneMoreTune?.role === "creative-lab", "the interface guidelines register the deck as a creative lab");

// ---- The full deck, as data ------------------------------------------------
//
// The deck lives in a data file the server reads too. The desk's round
// authority is required as the module that ships.
const require = createRequire(import.meta.url);
const serverSource = read("apps/server/server/one-more-tune.ts");
const serverDeck = require("../../apps/server/server/one-more-tune.ts");

const deckFile = JSON.parse(read("data/one-more-tune-deck.json"));

// The research deck, whole: what 资料馆 reads. The client's allCards() is the
// deck file's cards as they are, so the desk reads them straight from the file.
const cards = deckFile.cards;
const units = deckFile.units;
// ---- The game only asks what it can play -----------------------------------
//
// Which card has a store preview or a video of the song is research, done
// backstage by tooling/pin-one-more-tune-sound.mjs and pinned into the deck.
// The shelf, study and rounds see only settled cards with a pinned sound.
const playableIds = deckFile.cards
  .filter((card) => card.product && card.film && card.questionSound?.provider === "preview")
  .map((card) => card.id);
test.assert(playableIds.length >= 80, `most settled cards have a pinned sound (${playableIds.length})`);
test.assert(cards.length >= 70, "the deck carries the package's cards, not a handful");
// The official-playlist crosswalk came with real films and real video ids. A
// deck that kept only the pairings someone could recall from memory would be
// smaller and worse sourced, so the count of linked originals is pinned.
test.assert(cards.filter((card) => card.videoId).length >= 20,
  "the package's resolved YouTube targets are carried over, not dropped");
for (const card of cards.filter((card) => card.videoId)) {
  test.assert(/^[\w-]{11}$/.test(card.videoId), `${card.id} carries a well-formed video id`);
}
test.assert(cards.every((card) => card.song), "every card names a recording");
// A card carried over from the bank may hold its note in one language only:
// the package writes its editorial notes in the language its researcher used,
// and the window shows the side that exists rather than an invented translation.
test.assert(cards.every((card) => card.note?.en || card.note?.zh),
  "every card carries the evidence it rests on, in the language it was written in");
test.assert(cards.filter((card) => card.note?.en && card.note?.zh).length >= 70,
  "and the cards that have been written for this window are bilingual");
// Three kinds of claim, and they are not the same claim: the shared package
// named the pairing, an outside report did, or a first-party credit from the
// people who made the film did. The v0.5 foundation added the third.
const BASES = ["package", "reported", "foundation_v05_first_party_credit"];
test.assert(cards.every((card) => BASES.includes(card.basis)),
  "every card says which kind of source put this pairing on it");
test.assert(cards.filter((card) => card.basis === "foundation_v05_first_party_credit").length >= 20,
  "the v0.5 first-party credits are carried, not summarised away");

// A lesson is three to five associations. Cards with no settled product belong
// to no unit at all: they stay on the shelf rather than padding one out.
for (const unit of units) {
  const size = cards.filter((card) => card.unit === unit.id).length;
  test.assert(size >= 3 && size <= 5, `${unit.id} is a lesson-sized unit (${size})`);
}
const unsettled = cards.filter((card) => !card.product || !card.film);
test.assert(unsettled.length > 0, "the deck admits the pairings it has not settled");
test.assert(unsettled.every((card) => card.unit === ""), "an unsettled card is in no unit, rather than being given a product to fit one");

// ---- Rule 2 on the deck: three clocks, never copied into each other ---------
const anchored = cards.filter((card) => Number.isFinite(card.sourceAnchor));
// Exactly one card has a located film segment today, and it is the only one that
// may: the supervisor's clip resolves to Apple's own video of the 30 October
// 2023 event, 19:18.06 to 19:50.45. Every other card's film clock is empty.
const located = cards.filter((card) => Number.isFinite(card.filmClip?.start));
test.assert(located.length >= 1, "the one located film segment is carried");
for (const card of located) {
  test.assert(String(card.videoId || "").trim() !== "" && String(card.filmClip.basis || "").trim() !== "",
    `${card.id} names both the video and the basis for its film window`);
}
test.assert(anchored.length >= 6, "the six anchors the package recorded are carried over");

// A film that used two songs keeps both (the app's contract checks that neither
// is ever offered as the other's wrong answer).
const twinned = cards.find((card) => card.siblingOf);
test.assert(!!twinned, "the deck keeps the film that used two songs");

// ---- The catalogue says why, not just how many -----------------------------
//
// "0 cards can be asked" is a number; the reason each card is stuck is the
// thing worth reading, and it never travelled with the deck. It arrives in its
// own file, fetched by the catalogue alone, because the reasons name films and
// the source URLs carry product names — nothing on this path may reach a
// question.
const evidence = JSON.parse(readSource(new URL("../../apps/desktop/data/one-more-tune-evidence.json", import.meta.url), "utf8"));
const builder = readSource(new URL("../../tooling/build-one-more-tune-evidence.mjs", import.meta.url), "utf8");
const joinLib = readSource(new URL("../../tooling/lib/one-more-tune-join.mjs", import.meta.url), "utf8");
// The deck is not the package renumbered — a re-projection drifted the ids, so
// package OMT-042 is this deck's OMT-018 — and the first build of this file
// joined on the id and gave 73 cards somebody else's reasons. The join is on
// content now and every entry must prove itself: the song title has to fold to
// the card's, and the product or the film has to agree. A card that cannot prove
// it carries no panel, which is why this number is well under 73 and should be.
test.assert(Object.keys(evidence.cards).length >= 35, "the cards that join by content carry their blockers and sources");
test.assert(Object.keys(evidence.sources).length >= 20, "and the sources they cite are addressable");
const foldTitle = (value) => String(value ?? "").normalize("NFKD").toLowerCase().replace(/[^a-z0-9]+/g, "");
const deckById = new Map(cards.map((card) => [card.id, card]));
for (const [cardId, entry] of Object.entries(evidence.cards)) {
  const card = deckById.get(cardId);
  test.assert(!!card, `${cardId} is a card this deck has`);
  test.assert(typeof entry.from === "string" && entry.from.startsWith("OMT-"),
    `${cardId} records which package entry it was joined to`);
  test.assert(foldTitle(card.song).length > 0, `${cardId} has a song to have been joined on`);
}
test.assertIncludes(joinLib, "Joining on the id", "the shared join records why the id is not the key");
test.assertIncludes(builder, "joinOneMoreTuneCards", "and the evidence generator joins through it");
test.assertNotMatches(builder, /cards\[question\.id\]/, "and never keys its output by the package's id again");
for (const [id, card] of Object.entries(evidence.cards)) {
  for (const code of card.blocked) {
    test.assert(evidence.reasons[code]?.en && evidence.reasons[code]?.zh, `${id}: ${code} reads as a sentence in both languages`);
  }
  for (const item of card.evidence) {
    test.assert(evidence.sources[item.source], `${id}: its evidence names a source the file defines`);
  }
}

// ---- A link is the unit of sharing ----------------------------------------
//
// The set id is base64url: folding its case hands the authority an id it never
// minted. The client table is the allowlist for both.
const launchIntent = read("app/core/launch-intent.js");
test.assertIncludes(launchIntent, '"one-more-tune": { command: "open-one-more-tune"', "the quiz is a launch route");
test.assertIncludes(launchIntent, "const rawParam", "the set is read without folding its case");
test.assertMatches(launchIntent, /OMT\\\.\\d\{1,4\}/, "and validated to the shape the authority mints");

// The scheduler is a vendor file of the app's own tree; the desk's boot never
// carries it.
test.assertNotIncludes(html, "vendor/fsrs.js", "and the desk's index.html never loads it");

// ---- The links the research package found ----------------------------------
//
// The package's link update recorded the film for a number of questions, and
// those ids did not travel into the deck: the shelf was telling people no
// original was linked for cards whose original the research side had already
// written down. tooling/sync-one-more-tune-links.mjs fills that gap, and these
// are the rules it may not break.
const syncTool = readSource(new URL("../../tooling/sync-one-more-tune-links.mjs", import.meta.url), "utf8");
const launchIntentSource = read("app/core/launch-intent.js");
const publicSessionSource = readSource(new URL("../../apps/server/server/security/public-session.ts", import.meta.url), "utf8");
const isVideoId = (value) => /^[\w-]{11}$/.test(String(value || ""));
test.assert(cards.some((card) => isVideoId(card.videoId)), "the deck carries the film links the package recorded");
for (const card of cards) {
  if (!Number.isInteger(card.sourceAnchor)) continue;
  // An anchor may exist with no video at all — those are the keynote rows,
  // which keep their position and give up the link rather than guess an
  // upload. What may never happen is an anchor bound to a *different* upload
  // than the one the card links to.
  if (card.anchorVideoId) {
    test.assert(isVideoId(card.videoId), `${card.id} binds its anchor to a video, so it links one`);
  }
  if (isVideoId(card.videoId) && card.anchorVideoId) {
  test.assert(card.anchorVideoId === card.videoId,
    `${card.id}'s anchor is bound to the upload it was read on, so it can never travel to another`);
  }
}
test.assertIncludes(syncTool, "cardVideo || packageVideo", "the tool fills a missing link and never replaces one");
test.assertIncludes(syncTool, "conflicts.push", "and reports a disagreement instead of overwriting it");
test.assertIncludes(syncTool, "joinOneMoreTuneCards", "joining through the shared rule");
test.assertIncludes(joinLib, "export function joinOneMoreTuneCards", "which is a module because two tools must agree about it");
test.assertIncludes(builder, "joinOneMoreTuneCards", "the evidence panel uses the same join");

// ---- The bank's own cards are in the deck, and its links came with them -----
//
// The deck grew out of an earlier catalogue pass and the editorial bank is a
// second list; for a while the window carried only the overlap. The cards the
// research side pushed hardest — the three its playtest wired up, and Wingspan,
// the first task its instructions name — had no card at all. They do now, and
// the entries the research recorded for hearing the song are on the cards
// rather than in a package nobody opens.
{
  const bySong = (title) => cards.filter((card) => foldTitle(card.song) === foldTitle(title));
  for (const [title, product] of [
    ["Wingspan", "iPhone 16 Pro"],
    ["Down", "AirPods / iPhone 7 · Stroll"],
    ["The Difference (feat. Toro y Moi)", "AirPods Pro"],
  ]) {
    const found = bySong(title);
    test.assert(found.length >= 1, `the deck carries ${title}, which the research bank had and the window did not`);
    test.assert(found.some((card) => card.product === product), `and ${title} is filed under ${product}`);
  }
  // The playtest's third song was already here under the catalogue's own name.
  test.assert(bySong("New Soul").length >= 1, "and New Soul, the third of the three, is carried too");
  // A carried-over card keeps the package's note in the language it was written
  // in; a machine code is not a note.
  for (const card of cards) {
    const note = `${card.note?.en || ""} ${card.note?.zh || ""}`.trim();
    if (!note) continue;
    test.assert(!/^[a-z0-9_]+$/.test(note), `${card.id} carries prose, not an identifier (${note.slice(0, 40)})`);
  }
  // Where the song can be heard, and what the research says about it.
  const withMusic = cards.filter((card) => card.musicEntry);
  test.assert(withMusic.length >= 14, "the research side's music entries reached the deck");
  for (const card of withMusic) {
    test.assert(/^https?:\/\//.test(card.musicEntry.url), `${card.id}'s music entry is an address`);
    test.assert(typeof card.musicEntry.provider === "string" && card.musicEntry.provider,
      `${card.id}'s music entry names where it points`);
    test.assert(card.musicEntry.playbackTested !== true,
      `${card.id} does not claim a link nobody has played through`);
    if (card.musicEntry.provider === "spotify") {
      test.assert(card.musicEntry.use === "reference_only",
        `${card.id} keeps Spotify as a reference: the platform's policy does not permit this game to use its player`);
    }
  }
  const withAlternates = cards.filter((card) => (card.filmAlternates || []).length);
  for (const card of withAlternates) {
    for (const page of card.filmAlternates) {
      test.assert(/^https?:\/\//.test(page.url), `${card.id}'s alternate page is an address`);
      test.assert(page.playbackTested !== true, `${card.id}'s alternate page is not claimed as played`);
    }
  }
  test.assert(cards.some((card) => (card.filmAlternates || []).some((page) => page.provider === "vimeo")),
    "the production company's and the director's backup pages are carried, not left in the package");
}
// ---- The invite has to work for the person who receives it -----------------
//
// The whole point of a challenge link is that somebody else can open it: it
// lands on the challenge, it opens that exact ten, and it does not ask a
// first-time visitor to prove they are a person before the first question.
test.assertMatches(launchIntentSource, /\\d\{1,6\}\|\[A-Za-z0-9_-\]\{6,22\}/, "a shared link's set id may be a number or a legacy token");
for (const pathname of ["/api/one-more-tune/round", "/api/one-more-tune/answer", "/api/one-more-tune/report"]) {
  test.assert(publicSessionSource.includes(`"${pathname}"`),
    `${pathname} is served to a visitor who has not been verified yet`);
}

// ---- Where the progress lives: the host's half -----------------------------
//
// The deck keeps its progress in the group's bridged state (the desk's
// ai-system-6-apps database) under tune:progress. The older records (the deck's
// own database and its localStorage record) are the host's migration source:
// copied once, key by key, and left intact.
{
  const legacy = read("app/features/extracted-apps.js");
  test.assertMatches(legacy, /"tune:progress": \[\s*\{ db: "ai-system-6-one-more-tune", store: "progress", record: "state" \},\s*\{ local: "ai-system-6-one-more-tune-demo-v02" \},?\s*\]/,
    "the host reads the old database first and the old localStorage record when the database has nothing, for this one key");
  test.assertMatches(legacy, /LEGACY_SOURCES\[groupId\][\s\S]{0,200}importLegacySources\(groupId, keys\)/, "and copies them before the app first reads its state");
  // The importer itself (never overwrites a key the bridged state holds,
  // tries each key once, keeps the old record) is the bridge host's, run in
  // tests/features/app-bridge.test.mjs ("Copy-once, key by key").
}

// ---- The challenge is the round the brief describes: the authority ----------
//
// Every round sounds: licensed file, then the store preview, then the song's
// own video. There is no silent round and no generated tone — a game played by
// ear needs the music.
test.assert(serverDeck.publishableCards().length === 0, "the round authority publishes nothing yet");
test.assert((await serverDeck.startRound({})).mode === "preview",
  "so the round it hands out plays the store preview");
{
  const refused = await serverDeck.startRound({ allowPreview: false, allowYoutube: false });
  test.assert(refused.mode === "unavailable" && refused.code === "no_sound" && refused.questions.length === 0,
    "with no source allowed there is no round at all, rather than a silent one");
  const played = await serverDeck.startRound({});
  test.assert(played.questions.length === 10 && played.questions.every((question) => question.media.provider === "preview"),
    "every question a round hands out plays its pinned store preview — none arrives unplayable");
}
test.assertNotMatches(serverSource, /generated_cue|DEMO_CUE_SECONDS|"demo"|mode: "silent"/,
  "and neither does the authority");
test.assert(serverDeck.report().mode === "preview",
  "and the report names the same first source a round would reach for, or the challenge screen prints a sentence about a different round");
// The YouTube route is a live lookup and does not belong in a milliseconds
// contract; what belongs here is its shape. The provider order and the matching
// rules are what decide whether a question could ever play the wrong recording.
test.assertNotIncludes(serverSource, "const licensed = publishableCards();",
  "an unrelated licensed card cannot divert pinned previews to the unfinished file route");
test.assertIncludes(serverSource, "if (!title.includes(wanted)) continue;",
  "a song video is only accepted when its title names the song");
test.assertIncludes(serverSource, "function channelCore(value: unknown): string {",
  "a channel is folded down to the artist inside it, because the artist's own channel is rarely the artist's name verbatim");
test.assertIncludes(serverSource, "&& (channel.includes(wantedArtist) || wantedArtist.includes(channel));",
  "and a song video is only accepted when that folded channel is the artist");
test.assertIncludes(serverSource, 'const alternate = [" live", " remix", " cover",',
  "while a live take, a remix or a cover is refused as a different recording");
// ---- The way back to the film, and the timestamp that may travel with it ----
//
// The timestamp travels only when it was measured on the very video being
// linked (the app's contract checks the link the window builds from it).
{
  const withAnchorAndVideo = cards.filter((card) => Number.isInteger(card.sourceAnchor) && card.videoId);
  test.assert(withAnchorAndVideo.length > 0, "at least one card carries both a video and an anchor");
  for (const card of withAnchorAndVideo) {
    test.assert(card.anchorVideoId === card.videoId,
      `${card.id} binds its anchor to the video it was measured on`);
  }
  // Some keynote anchors still have no video id at all: the position is known
  // and the upload is not, so those rows keep the timestamp and give up the
  // link rather than pointing at a guess. (Three of these gained their film's
  // video when the package's link update was taken into the deck; the rule is
  // that a row with no video stays a row with no video.)
  const anchorNoVideo = cards.filter((card) => Number.isInteger(card.sourceAnchor) && !card.videoId);
  test.assert(anchorNoVideo.length >= 1, "the keynote anchors are kept even though no video is linked");
  test.assert(anchorNoVideo.every((card) => !card.anchorVideoId),
    "and none of them invents an upload to point its anchor at");
  test.assert(anchorNoVideo.every((card) => !card.anchorVideoId), "and none of them is given a video to point at");

  // ---- A game played by ear has to make a sound anywhere -------------------
  //
  // Every question's sound is a store preview, and a network that cannot reach
  // Apple's CDN would leave the game silent. The same bytes come back through
  // this desk's own host when the direct fetch fails; the relay answers only
  // for the URLs the deck itself pins, so it is not a proxy.
  const serverRouteSource = read("apps/server/server/routes/one-more-tune.ts");
  const serverDeckSource = read("apps/server/server/one-more-tune.ts");
  test.assertIncludes(serverDeckSource, "function isPinnedPreviewUrl(value: unknown) {",
    "the relay's allowlist is the deck's own pinned previews");
  test.assertMatches(serverRouteSource, /searchParams\.get\("url"\)[\s\S]{0,220}deck\.isPinnedPreviewUrl\(url\)/,
    "and the route refuses anything the deck did not pin");
  const routerSource = read("apps/server/server/router.ts");
  test.assertIncludes(routerSource, '{ method: "GET", prefix: "/api/one-more-tune/preview", handler: handleOneMoreTunePreview }',
    "the route is registered for the local host and for the public profile");
  const publicSession = read("apps/server/server/security/public-session.ts");
  test.assertIncludes(publicSession, '"/api/one-more-tune/preview",',
    "and a reader with no session may still hear question one");
}

// ---- The authority's gate, its wire and its sets -----------------------------
//
// The gate and the projection live in the round authority, not in the window.
// A store preview fails the gate by name, and so does every card in this deck:
// no asset, no rights review, no auditioned cue.
{
  // A set whose ten all play a store preview: the app's walk of the window
  // needs one, and the authority must be able to name it.
  let previewSet = "";
  for (let number = 1; number <= 400 && !previewSet; number += 1) {
    const probe = await serverDeck.startRound({ challengeId: String(number) });
    if (probe.questions.length === 10 && probe.questions.every((question) => question.media.provider === "preview")) previewSet = String(number);
  }
  test.assert(!!previewSet, "some set plays the store preview on all ten");

  const gate = serverDeck.assessBlindSource({
    mappingVerified: true, deliveryScopeApproved: true, spoilerReviewPassed: true,
    asset: { provider: "store_preview", recordingVerified: true, durationSeconds: 30, noSpoilerPackagingVerified: true },
    rights: { reviewed: true, active: true, evidenceRef: "x", creditsAvailableDuringPlay: true, grants: {} },
    cue: { auditioned: true, startSeconds: 0, endSeconds: 15 },
  });
  test.assert(gate.ready === false, "a store preview can never be a blind question");
  test.assert(gate.reasons.includes("provider_not_licensed_file"), "and the reason names the provider");
  test.assert(serverDeck.blindSourceRecord().rights.reviewed === false, "no card carries a rights review");
  // Rights arriving is not a card becoming answerable. On 2026-09-18 the owner
  // recorded that permission covers the recordings and the store's preview
  // path, and the visitor copy stopped saying otherwise — while the gate did
  // not move, because the eleven other conditions are untouched by it. This is
  // the assertion that stops the next reader "finishing the job" by flipping a
  // card to enabled.
  const serverSource = readSource(new URL("../../apps/server/server/one-more-tune.ts", import.meta.url), "utf8");
  test.assertIncludes(serverSource, '"store_preview_cleared_for_this_project"', "the preview marker records the clearance");
  test.assertIncludes(serverSource, "2026-09-18", "and dates it, with the owner named as its source");
  test.assert(serverDeck.validateBank().enabled.length === 0, "no card is enabled by a project-level clearance");
  test.assert(serverDeck.report().publishable === 0, "and the report still says zero");
  const stillBlocked = serverDeck.assessBlindSource({
    ...serverDeck.blindSourceRecord(),
    rights: { reviewed: true, active: true, evidenceRef: "owner-2026-09-18", creditsAvailableDuringPlay: true,
      grants: { recording: true, composition: true, publicPlayback: true, interactiveQuiz: true, excerpt: true, selfHosting: true, deferredCredits: true } },
  });
  test.assert(stillBlocked.ready === false, "a card with every right granted is still not a question");
  for (const reason of ["provider_not_licensed_file", "unverified_recording", "cue_not_auditioned"]) {
    test.assert(stillBlocked.reasons.includes(reason), `because ${reason} is about listening, not about permission`);
  }
  const serverRound = await serverDeck.startRound({});
  const wireKeys = new Set(Object.keys(serverRound.questions[0]));
  test.assert([...wireKeys].every((key) => ["token", "prompt", "choices", "media", "creditsUrl"].includes(key)),
    "a question on the wire carries only the five allowed fields");
  test.assert(serverRound.questions.every((question) => ["preview", "youtube", "licensed_file", "none"].includes(question.media.provider)),
    "and its sound comes from one of the three declared providers, or is marked as not playing");
  test.assert(serverRound.questions.every((question) => question.choices.every((choice) => Object.keys(choice).join() === "id,label")),
    "and each choice is a token with a word, nothing else");
  const wire = JSON.stringify(serverRound.questions);
  for (const card of cards) {
    test.assertNotIncludes(wire, card.song, `the wire never carries the song ${card.song}`);
  }
  for (const card of cards.slice(0, 16)) {
    // A product label legitimately contains brand words — "iPod + iTunes (U2
    // Special Edition)" contains the artist of its own card — so a secret is
    // only checkable when no choice label already carries it.
    const insideAChoice = cards.some((entry) => String(entry.product || "").includes(card.artist));
    if (!insideAChoice) test.assertNotIncludes(wire, card.artist, `the wire never carries the artist ${card.artist}`);
    test.assertNotIncludes(wire, card.film, `the wire never carries the film ${card.film}`);
  }
  test.assertNotIncludes(wire, "cardId", "the wire names no card");
  test.assertNotIncludes(wire, "correct", "and says nothing about which choice is right");
  test.assert(serverRound.questions.every((question) => question.choices.length === 4),
    "while every question does carry its four choices");

  // A challenge is a fixed set: the same cards, in the same order, with the
  // same options. "不能只是把首页链接发过去，让对方重新随机抽十道."
  const first = await serverDeck.startRound({});
  const reopened = await serverDeck.startRound({ challengeId: first.setId });
  const labels = (round) => round.questions.map((question) => question.choices.map((choice) => choice.label));
  test.assert(!!first.setId && Number.isFinite(first.deckVersion), "a round carries a set id and the bank version");
  test.assert(reopened.questions.length === first.questions.length,
    "the same set reopens with the same ten");
  // The mode is not part of the set: it says which source this open actually
  // obtained, and that depends on the store answering and on what the caller
  // allows. The ten are what two people compare.
  test.assert(["licensed", "preview", "youtube"].includes(reopened.mode),
    "and the round still names the source it played");
  test.assert(JSON.stringify(labels(reopened)) === JSON.stringify(labels(first)),
    "and with the same questions in the same order, options included");
  test.assert(reopened.questions.every((question, index) => question.token !== first.questions[index].token),
    "while every question gets fresh tokens rather than replayable ones");
  const one = await serverDeck.startRound({ challengeId: first.setId, questionIndex: 3 });
  test.assert(one.questions.length === 1
    && JSON.stringify(labels(one)) === JSON.stringify([labels(first)[3]]),
  "and one question can be sent on its own");
  const gone = await serverDeck.startRound({ challengeId: "nosuchset" });
  test.assert(gone.mode === "unavailable" && gone.code === "set_not_found",
    "a set that is no longer open says so instead of quietly becoming a new round");

  // A set is a NUMBER, not an id this process remembers. The links people send
  // each other have to open tomorrow, on a server a deploy restarted in
  // between, and the same ten has to come back for whoever holds the number.
  test.assert(/^\d{1,6}$/.test(String(first.setId)), "a set id is a number a person can read out");
  const byNumber = await serverDeck.startRound({
    challengeId: `OMT.${first.deckVersion}.${first.setId}`,
  });
  test.assert(JSON.stringify(labels(byNumber)) === JSON.stringify(labels(first)),
    "the number and the bank version alone rebuild the same ten, options included");
  const otherNumber = Number(first.setId) === 7 ? 8 : 7;
  const other = await serverDeck.startRound({ challengeId: String(otherNumber) });
  test.assert(JSON.stringify(labels(other)) !== JSON.stringify(labels(first)),
    "and a different number is a different ten");
  const otherVersion = await serverDeck.startRound({
    challengeId: `OMT.${Number(first.deckVersion) + 1}.${first.setId}`,
  });
  test.assert(otherVersion.mode === "unavailable" && otherVersion.code === "set_stale",
    "a set named against another deck says so rather than serving a similar-looking ten");

  // The bank check the design asks to run before shipping.
  const bank = serverDeck.validateBank();
  test.assert(bank.checked === cards.length && bank.problems.length === 0,
    "the real bank passes every structural check it can prove");
  test.assert(bank.enabled.length === 0,
    "and enables nothing, because nothing has a cleared recording");
  const grants = Object.fromEntries(serverDeck.RIGHTS_GRANTS.map((name) => [name, true]));
  const complete = {
    mappingVerified: true, deliveryScopeApproved: true, spoilerReviewPassed: true,
    asset: { provider: "licensed_file", recordingVerified: true, durationSeconds: 10, noSpoilerPackagingVerified: true },
    rights: { reviewed: true, active: true, evidenceRef: "grant", creditsAvailableDuringPlay: true, grants },
    cue: { auditioned: true, startSeconds: 2, endSeconds: 8 },
  };
  const seeded = serverDeck.validateBank({ cards: [
    { id: "OMT-PARTIAL", enabled: true, product: "Something", film: "A film", kind: "product_ad", blindSource: complete },
    { id: "OMT-BROKEN", enabled: true, product: "Other", film: "Another film", kind: "product_ad",
      blindSource: { ...complete, cue: { auditioned: true, startSeconds: 8, endSeconds: 4 } } },
  ] });
  test.assert(seeded.enabled.length === 2, "both seeded cards count as enabled");
  test.assert(seeded.problems.some((problem) => problem.includes("without a recording id")),
    "an enabled card without a recording id is a problem");
  test.assert(seeded.problems.some((problem) => problem.includes("without an asset revision")),
    "so is one without an asset revision");
  test.assert(seeded.problems.some((problem) => problem.includes("invalid_cue_window")),
    "and an enabled card whose out-point is not after its in-point fails the gate it claims to pass");

  // The acceptance list's structural check on the bank: no duplicate ids. (The
  // other one, four distinct choices on any askable card, is the client's
  // options() and lives in the app's contract.)
  const ids = cards.map((card) => card.id);
  test.assert(new Set(ids).size === ids.length, "no card id appears twice");

  // ---- The bank has to be accurate, not merely drawable --------------------
  //
  // A question is only fair when its four options are four different things.
  // Two cards can carry one recording — a catalogue card and the editorial
  // bank's own record of the same music use, which spells the product in another
  // language — and while that pair is undeclared the same sound is asked twice
  // in a ten and the second answer key marks the first name wrong. Three pairs
  // like that were in the deck on 2026-09-20. These are the checks that keep
  // them out, and they run against the shipped deck rather than a fixture.
  const recordingOf = (card) => String(card.questionSound?.url || "");
  const byRecording = new Map();
  for (const card of deckFile.cards) {
    const key = recordingOf(card);
    if (!key || !card.product || !card.film) continue;
    byRecording.set(key, [...(byRecording.get(key) || []), card]);
  }
  const undeclaredTwins = [];
  for (const group of byRecording.values()) {
    if (group.length < 2) continue;
    for (const card of group) {
      if (!group.some((other) => other.id !== card.id && card.siblingOf === other.id)) undeclaredTwins.push(card.id);
    }
  }
  test.assert(undeclaredTwins.length === 0,
    `no two cards carry one recording as two answers (${undeclaredTwins.join(", ")})`);
  test.assert(serverDeck.validateBank().problems.length === 0,
    "and the bank check looks for exactly that, so the next import cannot slip one in");

  // The rule is kept where a round is built, not only where the deck is edited:
  // sixty numbered sets, ten questions each, one recording per set at most and
  // four different labels to every question.
  const repeatedSound = [];
  const repeatedLabel = [];
  for (let number = 1; number <= 60; number += 1) {
    const round = await serverDeck.startRound({ challengeId: String(number) });
    if (round.questions.length !== 10) continue;
    const sounds = round.questions.map((question) => question.media.url);
    if (new Set(sounds).size !== sounds.length) repeatedSound.push(number);
    for (const question of round.questions) {
      const labels = question.choices.map((choice) => choice.label);
      if (new Set(labels).size !== 4) repeatedLabel.push(`${number}: ${labels.join(" / ")}`);
    }
  }
  test.assert(repeatedSound.length === 0,
    `no set asks one recording twice (${repeatedSound.slice(0, 5).join(", ")})`);
  test.assert(repeatedLabel.length === 0,
    `and no question offers one product under two labels (${repeatedLabel.slice(0, 3).join("; ")})`);
}

// ---- The reveal dresses the desk in the card's era ---------------------------
//
// The ladder's names ARE the Appearance names, so the two lists are held to
// each other here rather than by memory. The ladder is the app's (its eras()
// read ONE_MORE_TUNE_ERAS); the desk reads the table the pinned build ships,
// era by era, against its own theme registry.
{
  const themeRegistry = read("app/core/theme-registry.js");
  const labelFor = (id) => {
    const entry = themeRegistry.slice(themeRegistry.indexOf(`id: "${id}"`));
    return /label: "([^"]+)"/.exec(entry)?.[1] || "";
  };
  const builtEras = [...readAppBuild("one-more-thing", "js")
    .matchAll(/\{id:`(\d)`,from:\d+,until:[^,]+,name:`([^`]+)`,theme:`([^`]+)`\}/g)]
    .map((match) => ({ id: match[1], name: match[2], theme: match[3] }));
  for (const id of ["1", "2", "3", "4", "5", "6"]) {
    const era = builtEras.find((entry) => entry.id === id) || { id, name: "", theme: "" };
    test.assert(era.name !== "" && era.name === labelFor(era.theme), `era ${era.id}'s name is the Appearance label of ${era.theme} ("${era.name}")`);
  }
}
{
  // The visit is the host's: one at a time, a preview that never becomes the
  // writer's Appearance, ended by a deliberate change and by the frame going.
  // Run, not read, in tests/features/app-bridge.test.mjs (plan 9.5 block):
  // the visit previews without persisting, announcing or saving; a visit of
  // null gives the writer's own Appearance back; a committed change by the
  // writer ends the visit; a frame that goes takes its visit with it.
}

// v08 joins must never transfer metadata between artists or Chinese films.
{
  const { joinOneMoreTuneCards, foldOneMoreTuneText } = await import("../../tooling/lib/one-more-tune-join.mjs");
  const card = { id: "R", song: "Wave", artist: "A", film: "影片甲", product: "Mac" };
  const question = (id, artist, film) => ({ id, music: { title: "Wave", artist }, appearance: { title: film }, answer: { label: "Mac" } });
  const joined = joinOneMoreTuneCards([card], [question("other-artist", "B", "影片甲"), question("other-film", "A", "影片乙"), question("right", "A", "影片甲")]);
  test.assert(joined.byCard.get("R")?.id === "right", "artist and complete Unicode film disambiguate a shared title");
  test.assert(foldOneMoreTuneText("影片甲") !== foldOneMoreTuneText("影片乙"), "Chinese identity survives normalization");
  test.assert(joinOneMoreTuneCards([card], [question("a", "A", "影片甲"), question("b", "A", "影片甲")]).byCard.size === 0, "ambiguous matches remain unjoined");
}
{
  const round = await serverDeck.startRound();
  const question = round.questions[0];
  const input = { roundToken: round.roundToken, questionToken: question.token };
  test.assert(serverDeck.submitAnswer({ ...input, choiceToken: "foreign-token" }).code === "invalid_choice", "a foreign option is rejected before first-answer consumption");
  const answer = serverDeck.submitAnswer({ ...input, choiceToken: question.choices[0].id });
  test.assert(answer.ok && !answer.repeated, "the first valid answer survives an invalid request");
  // The answer names the right row once the question is answered, so a miss is
  // shown beside the answer; and it is one of this question's own four.
  test.assert(question.choices.some((choice) => choice.id === answer.correctChoice),
    "the answer says which of the four was right");
  test.assert(answer.correct === (answer.correctChoice === question.choices[0].id),
    "and that is the row the score was given against");
  test.assert(!("correctChoice" in question) && !JSON.stringify(round).includes("correctChoice"),
    "while the question itself never carries it");
  test.assert(serverDeck.submitAnswer({ ...input, choiceToken: question.choices[1].id }).repeated, "a retry keeps the first accepted answer");
  const mutable = serverDeck.loadDeck();
  const licensed = { ...mutable.cards[0], id: "SYNTH-LICENSED", enabled: true,
    blindSource: { mappingVerified: true, deliveryScopeApproved: true, spoilerReviewPassed: true,
      asset: { provider: "licensed_file", recordingVerified: true, durationSeconds: 30, noSpoilerPackagingVerified: true },
      cue: { auditioned: true, startSeconds: 1, endSeconds: 10 },
      rights: { reviewed: true, active: true, evidenceRef: "synthetic", creditsAvailableDuringPlay: true, grants: Object.fromEntries(serverDeck.RIGHTS_GRANTS.map((key) => [key, true])) } } };
  mutable.cards.push(licensed);
  try {
    test.assert(serverDeck.publishableCards().some((card) => card.id === licensed.id), "the fixture really enters the licensed gate");
    const mixed = await serverDeck.startRound();
    test.assert(mixed.questions.length === 10 && mixed.questions.every((q) => q.media.provider === "preview" && q.media.endSeconds > q.media.startSeconds), "one licensed record cannot silence a preview round");
  } finally { mutable.cards.pop(); }
  for (let number = 1; number <= 30; number++) {
    const current = await serverDeck.startRound({ challengeId: String(number) });
    const groups = [];
    let safe = current.questions.length === 10;
    for (const q of current.questions) {
      const answer = serverDeck.submitAnswer({ roundToken: current.roundToken, questionToken: q.token, skipped: true });
      const card = mutable.cards.find((c) => c.id === answer.cardId);
      groups.push(card.knowledgeGroup || card.id);
      safe &&= q.choices.filter((c) => (card.excludedAnswerLabels || [card.product]).includes(c.label)).length === 1;
    }
    test.assert(safe && new Set(groups).size === groups.length, `set ${number} excludes alternative uses from distractors and repeats`);
  }
}

// A flaky network during preparation must never delete a working runtime pin.
{
  const pinSource = readSource(new URL("../../tooling/pin-one-more-tune-sound.mjs", import.meta.url), "utf8")
    .replace(/^#!.*\n/, "").replace(/^import .*;\n/gm, "").replaceAll("import.meta.url", '"file:///tooling/pin.mjs"');
  const before = { version: 4, cards: [{ id: "OMT-001", song: "Song", artist: "Artist", film: "Film", product: "Mac", questionSound: { provider: "preview", url: "https://audio.example/old" } }] };
  const written = new Map();
  const pinContext = { readFileSync: () => JSON.stringify(before), writeFileSync: (path, value) => written.set(path, value),
    copyFileSync() {}, renameSync() {}, createRequire: () => () => ({ resolvePreview: async () => null }),
    dirname: () => "/tooling", join: (...parts) => parts.join("/"), fileURLToPath: (value) => value,
    process: { argv: ["node", "pin", "--write"] }, console: { log() {} }, AbortSignal,
    fetch: async () => { throw new Error("temporary outage"); } };
  await vm.runInNewContext(`(async () => { ${pinSource} })()`, pinContext);
  const saved = JSON.parse([...written.values()][0]);
  test.assert(saved.cards[0].questionSound.url === before.cards[0].questionSound.url && saved.version === 4,
    "failed refresh retains the last pin and does not change the question version");
  test.assert(saved.cards[0].soundHealth.transport === "unconfirmed", "transport failure is recorded without claiming an audition");
}

// ---- Keynote Relay ---------------------------------------------------------
const keynoteDeck = require("../../apps/server/server/one-more-tune-keynote.ts");
const keynoteBank = JSON.parse(readSource(new URL("../../apps/server/server/one-more-tune-keynote-bank.json", import.meta.url), "utf8"));
// Twenty-three authored presenter clues now: the eight the relay was built
// with plus the fifteen the 2026-09-22 history package prepared, merged
// 2026-09-23 once every one of them could name the source record it rests on
// (they arrived with empty researchIds; the package's own sixteen sources are
// now in apps/server/server/one-more-tune-history-sources.json). A round still
// asks six distinct topics, which the group rule below proves.
test.assert(keynoteBank.items.length === 23, "the relay starts from twenty-three authored presenter clues");
{
  const relay = keynoteDeck.startRound();
  test.assert(relay.domain === "keynote_person" && relay.questions.length === 6, "a relay round contains six distinct handoffs");
  test.assert(relay.questions.every((question) => question.choices.length === 4 && question.clues.zh.length === 1), "the answer and unopened clues stay server-side");
  const first = relay.questions[0];
  const hinted = keynoteDeck.submitAnswer({ roundToken: relay.roundToken, questionToken: first.token, action: "hint", hintLevel: 1 });
  test.assert(hinted.ok && hinted.question.clues.zh.length === 2 && hinted.question.availablePoints === 2, "opening a hint reveals one clue and costs one point");
  test.assert(keynoteDeck.submitAnswer({ roundToken: relay.roundToken, questionToken: first.token, choiceToken: "foreign" }).code === "invalid_choice", "a foreign presenter token is rejected");
  const answer = keynoteDeck.submitAnswer({ roundToken: relay.roundToken, questionToken: first.token, choiceToken: first.choices[0].id });
  test.assert(answer.ok && answer.repeated === false && answer.reveal.sourceUrl, "a relay answer reveals the presenter story and official source");
  test.assert(keynoteDeck.submitAnswer({ roundToken: relay.roundToken, questionToken: first.token, choiceToken: first.choices[1].id }).repeated === true, "relay submissions remain idempotent");
}

// ---- Standalone: the demo pack the desk's tooling writes ---------------------
//
// The public One More repository ships without the decks and the server, plus
// a demo/ folder written by tooling/apps/one-more-demo.mjs: reduced decks, one
// fixed round recorded from the server's own routes, and authority.js, which
// answers /api/one-more-tune/* from that recording. The app's runtime decides
// when a page reaches for demo/ (its contract checks that side); the desk
// checks that what its tooling writes is reproducible and agrees with the
// server it was recorded from. authority.js is the desk's own file
// (tooling/apps/one-more-demo/authority.js), run here as a browser runs it: a
// script tag whose currentScript names demo/, over a fetch that serves the
// generated folder.
{
  const { buildDemo } = await import("../../tooling/apps/one-more-demo.mjs");
  const { files, recorded } = await buildDemo();
  const again = await buildDemo();
  test.assert(files.size === again.files.size && [...files].every(([name, text]) => again.files.get(name) === text),
    "the demo folder is byte-identical when generated twice: the recorded tokens do not drift");
  const origin = "https://example.test";
  const box = {
    URL, URLSearchParams, Response, setTimeout, clearTimeout, console,
    document: { currentScript: { src: `${origin}/demo/authority.js` } },
    fetch: async (input) => {
      const body = files.get(/\/demo\/(.+)$/.exec(String(input))?.[1]);
      return body === undefined ? new Response("{}", { status: 404 }) : new Response(body, { status: 200 });
    },
  };
  box.window = box;
  vm.createContext(box)
installTrBridge(box);;
  vm.runInContext(files.get("authority.js"), box);
  const authority = box.OneMoreDemo;
  const post = (body) => ({ method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });

  const reply = await authority.request("round", post({ challengeId: "", questionIndex: -1 }));
  const round = await reply.json();
  test.assert(reply.status === 200 && round.roundToken === recorded.round.body.roundToken && round.questions.length === 10,
    "a round is served from the recorded fixture, ten questions");

  // Match the real server module on the same input: the same ten, with the
  // same words and sounds in the same places, and the same verdicts.
  const live = await serverDeck.startFixedRound(recorded.round.body.setId);
  test.assert(live.questions.length === round.questions.length
    && live.questions.every((q, i) => q.prompt === round.questions[i].prompt
      && JSON.stringify(q.media) === JSON.stringify(round.questions[i].media)
      && JSON.stringify(q.choices.map((c) => c.label)) === JSON.stringify(round.questions[i].choices.map((c) => c.label))),
    "the recorded round is the server module's own fixed round: prompts, sounds and choice labels in order");
  let agreed = true;
  let compared = 0;
  for (const [index, question] of round.questions.entries()) {
    for (const choice of [0, 1, 2, 3, "skip"]) {
      // A real round takes each question's answer once, so each real answer
      // comes from a freshly opened copy of the same fixed set.
      const copy = await serverDeck.startFixedRound(recorded.round.body.setId);
      const q = copy.questions[index];
      const real = serverDeck.submitAnswer(choice === "skip"
        ? { roundToken: copy.roundToken, questionToken: q.token, skipped: true }
        : { roundToken: copy.roundToken, questionToken: q.token, choiceToken: q.choices[choice].id });
      const served = await authority.request("answer", post(choice === "skip"
        ? { roundToken: round.roundToken, questionToken: question.token, choiceToken: "", skipped: true }
        : { roundToken: round.roundToken, questionToken: question.token, choiceToken: question.choices[choice].id }));
      const got = await served.json();
      // The two minted rounds carry different tokens; the positions they name agree.
      const position = (choices, id) => choices.findIndex((c) => c.id === id);
      compared += 1;
      agreed = agreed && served.status === 200
        && got.ok === real.ok && got.correct === real.correct && got.points === real.points && got.outcome === real.outcome
        && got.cardId === real.cardId && got.repeated === real.repeated
        && JSON.stringify(got.reveal) === JSON.stringify(real.reveal)
        && position(question.choices, got.correctChoice) === position(q.choices, real.correctChoice);
    }
  }
  test.assert(agreed && compared === 50,
    "every recorded answer (four choices and a skip, ten questions) equals what the server module returns for the same input");

  const credits = await authority.request(round.questions[0].creditsUrl.replace(/^\/api\/one-more-tune\//, ""));
  test.assert(credits.status === 200 && (await credits.json()).credits.length === 0, "credits are served from the recording");
  for (const route of ["report", `media/${"a".repeat(20)}`, "preview?url=https%3A%2F%2Fexample.invalid%2Fx"]) {
    const refused = await authority.request(route, {});
    test.assert(refused.status === 404 && typeof (await refused.json()).error === "string",
      `${route.split(/[/?]/)[0]} is refused with a 404 and the routes' error shape`);
  }
  const foreign = await authority.request("round", post({ domain: "keynote_person" }));
  test.assert(foreign.status === 400 && (await foreign.json()).code === "unknown_domain",
    "a domain this copy does not have is refused as the route refuses an unknown one");
}

test.finish();
