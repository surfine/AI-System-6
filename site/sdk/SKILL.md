---
name: create-ais6-app
description: Create, build and check an app for AI System 6 (a web page that runs in a desk window and talks to the desk only through ais6-bridge.js). Use when asked to make, change or check an AI System 6 app, or an app "for the desk", "for System 6" or "for ClioCode". Publishing a repository, tag or pin is a separate step, taken only when the writer asks for it.
---

# Create an AI System 6 app

An AI System 6 app is a web page inside a desk window. The desk gives it a
window, menus, the writer's appearance and language, and a few services; the
app talks to the desk through one client, `ais6-bridge.js`, and nothing else.
The same page also runs on its own.

An app the writer installs through Get More runs in a **sandboxed** iframe
with an opaque origin. It cannot read the desk's DOM, globals, storage,
cookies or `/api`, and it cannot navigate the desk. The bridge is the only
door; the app's own files are served with CORS. The eleven built-in apps are
pinned and reviewed in the repository and keep their same-origin frames; do
not take them as the pattern for a new app.

You are done when `npm run check` passes in the app's folder (types, lint,
tests, build and `ais6-app check`) and you have run the page and seen the
feature work. Say plainly what you did not try.

## Rules a desk enforces

Break one and the desk refuses the app or the call. Do not work around them.

1. **The bridge is the only door.** No `window.parent` or `window.top`, no
   desk globals (`AISystem6*`), no `localStorage`, `sessionStorage`,
   `indexedDB`, cookies, `BroadcastChannel` or `SharedWorker` in your code.
   No direct `fetch("/api/…")` either: a sandboxed installed app's request is
   refused as cross-site. Keep data with `state.get` / `state.set`; hand
   files out with `files.export`. (On the app's own page outside a desk the
   kit keeps `state.*` in `localStorage` for you; that is the kit's business,
   not your code's. Inside a desk an installed app has no storage at all:
   the frame's opaque origin makes `localStorage`, `IndexedDB` and cookies
   throw. Do not add a fallback.)
2. **Declare every capability.** A method whose capability is not in the
   window's `capabilities` answers `not-permitted`. The set is closed:
   `state`, `files`, `receipts`, `intents`, `snapshot`, `model`, `windows`,
   `appearance`, `access`, `wake`, `services`, `context`, `media`.
3. **No model settings, ever.** The app asks for a named service
   (`service.request`); the desk makes the call with the writer's settings.
   An app can use only service names the desk already serves (see
   [Services](https://aisystem6.aaronlau.me/sdk/services.md)); a new
   service is a change to the desk, not to the app. Say so instead of
   faking one. A call waits 15 s by default; a service that runs a model
   needs longer: `client.call("service.request", { name, params }, { timeout: 240000 })`.
4. **One version.** `version` in `public/app.manifest.json`, `version` in
   `package.json` and `APP_VERSION` in `src/bridge/bridge.ts` are the same
   number. Raise all three together.
5. **Two languages.** Every string the writer sees exists in English and
   Simplified Chinese. The desk draws the window title and the menus, so
   their labels live in the manifest's `strings.en` / `strings.zh`; what the
   app draws inside its frame lives in `src/strings/en.ts` and `zh.ts`. The
   same word in both places is fine (a menu item and a button both saying
   "Start"); the title must read the same in both.
6. **The kit files are not yours.** Never edit `public/ais6-bridge.js` or
   `public/kit.css`. Draw with the kit's classes (`kit-pane`, `kit-button`,
   `kit-field`, `kit-list`, `kit-tabs`, `kit-status-bar`, …) and `--kit-*`
   tokens, never an appearance selector, so the app follows every
   appearance the desk has.
7. **Nothing reaches the writer's project without the writer.** Files are
   created only on the writer's action. Model output shown in the app stays
   temporary until the writer saves or exports it.

## Steps

1. **Create.** In an empty folder name (lower case, digits, dashes):

   ```bash
   npx ais6-app@latest create my-app --name "My App" --name-zh 我的应用
   cd my-app && npm install
   ```

   The template is a working one-window app: a note kept through `state.*`,
   a File menu (Export as Text, Clear, Close), language and lifecycle
   handling, a snapshot for the Dock, unit tests. Run `npm run check` once
   before changing anything; it passes.

2. **Shape the window** in `public/app.manifest.json`: its size,
   `capabilities` (drop the ones you no longer use), `services` if it calls
   any, and its menus. A menu item is
   `{ "type": "item", "action": "my-app-start", "labelKey": "start", "conditionId": "my-app-start" }`:
   prefix the `action` with the app id, set `conditionId` to the same
   string, and put `labelKey` in the manifest's strings. Keep the File menu's
   Close item and the `{ "id": "window", "hostMenu": "window" }` entry; the
   desk fills that menu. Keep one window unless the writer asked for more.

3. **Write the app** in `src/`. Start from `src/main.tsx`: connect, read
   state, render, then call `client.ready()` after the first paint. Answer
   `menu.command` for every menu action you declared, and push `menuState`
   whenever what is enabled changes: an item is enabled only while
   `available[action]` is `true`, so list every action each time.

   `lifecycle.suspend` comes when the window is closed (`cause: "close"`) or
   taken away (`"away"`: hidden, collapsed, minimised); `resume` when it is
   back. Save pending work in `suspend` (the desk waits up to three seconds;
   a no-op is fine when everything is already saved) and stop anything that
   plays or animates. Anything that measures time keeps a deadline or a
   start time, not a count of ticks, and catches up in `resume`.

4. **Run it on its own page:** `npm run dev`. The kit answers in standalone
   mode: state in this browser, files as downloads, services unavailable.
   The app must say plainly what it cannot do there, not break. Opened
   directly at `/apps/<id>/` on a local desk the page is sandboxed instead,
   with no storage.

5. **Check:** `npm run check` until every line is `OK`. Read a `NO` line,
   fix the cause, run again. `npx biome check --write .` fixes formatting.
   Two build messages are expected and harmless: Vite cannot bundle
   `ais6-bridge.js` (a classic script, copied as is) and `kit.css` does not
   exist at build time (it is served beside the page). Never loosen a test, delete a check or edit
   the kit to get a pass. A `--` line is a warning: fix it or say why it
   stays.

6. **Add tests that can fail.** Test behaviour the writer relies on
   (what is saved, what a menu command does, both languages), not a copy of
   the implementation.

7. **Try it in a desk.** Inside a desk the same code gets a hosted client.
   With the local desk running (usually `http://127.0.0.1:4173`), run
   `npx ais6-app install . --desk <url>` from the app folder: it builds, runs
   the same checks and stages the built folder on the desk. It never
   installs. Tell the writer to open Applications → Get More, read the
   capabilities and services the app asks for, and click Install there. Get
   More's Choose button also takes a zip of the built folder, or the folder
   itself. Once installed the app runs sandboxed with an opaque origin: its
   note must survive a close and reopen through the bridge, its export must
   produce the file, and both appearances must look right. Without a running
   desk, stop after the standalone run and the check, and say the app is
   ready to install.

## Publishing (only when asked)

Publishing makes the app a public repository with a tag that a desk pins.
Do not create a repository, push, tag or publish to any registry unless the
writer asked for that step. When asked, follow
[Publishing and checks](https://aisystem6.aaronlau.me/sdk/publishing.md):
`README.md`, `README.zh-CN.md`, `LICENSE` and `LICENSES.md` (one row per
bundled asset: origin, licence, evidence), build from a clean clone,
`npx ais6-app check --build`, then the tag `v<version>`.

## Report

When you hand the work back, give: the folder; what the app does; the
capabilities and services it declares; the output of `npm run check` (the
`OK`/`NO` lines); what you ran on its own page and what you saw; what you
did not try (for example, inside a desk).

## Reference

The SDK, in Markdown: <https://aisystem6.aaronlau.me/sdk/llms.txt> (index)
and <https://aisystem6.aaronlau.me/sdk/llms-full.txt> (every page). Most
useful: [Manifest](https://aisystem6.aaronlau.me/sdk/manifest.md),
[Capabilities and methods](https://aisystem6.aaronlau.me/sdk/capabilities.md),
[State and files](https://aisystem6.aaronlau.me/sdk/state-and-files.md),
[Appearance and styling](https://aisystem6.aaronlau.me/sdk/styling.md).
