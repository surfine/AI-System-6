# Getting started

## The shape of an app repository

New apps use TypeScript, Preact and Vite, as CMF Studio does
(`surfine/cmf-studio`). A repository holds the source; its build writes
`dist/`, which is exactly what a desk vendors and serves under
`/apps/<id>/`.

```
my-app/
  index.html              the page; loads ais6-bridge.js before the app
  public/
    app.manifest.json     windows, menus, strings, capabilities (manifest.md)
    ais6-bridge.js        the bridge client, copied from the kit
    kit.css               the kit stylesheet, copied from the kit
  src/
    bridge/               the typed connection (connect, state, services)
    strings/              English and Simplified Chinese
    main.tsx              start the bridge, then render
  tests/                  unit tests (Vitest)
  package.json            build, test, check
  README.md, README.zh-CN.md, LICENSE, LICENSES.md
```

Plain JavaScript apps (no build step) also work; the eight older apps are
written that way. Their `tools/build.mjs` copies the files a desk embeds into
`dist/`.

## The quick way

```bash
npx ais6-app create my-app --name "My App" --name-zh 我的应用
cd my-app && npm install
npm run dev      # the app on its own page
npm run check    # types, lint, tests, build, then ais6-app check
```

The template is the shape above, filled with your app's id, window name and
titles: a note that keeps itself through `state.*`, a File menu with Export
and Clear, `files.export`, language and lifecycle handling, and a snapshot
for the Dock. It passes `ais6-app check` before you change anything.

## The first run, by hand

1. Copy `ais6-bridge.js` and `kit.css` from the kit into `public/`.
2. Write `public/app.manifest.json` with one window (see [Manifest](manifest.md)).
3. In the page, connect before rendering:

```ts
const client = await window.AIS6Bridge.connect({
  appId: "myApp",          // the window's app in the manifest
  window: "myApp",         // the window name in the manifest
  version: "1.0.0",        // must equal the manifest version
});
client.ready();            // first paint is done
```

4. Open the page on its own page (your dev server or site): `connect`
   resolves with a **standalone** client. State is kept in `localStorage`,
   files become downloads, the appearance follows `prefers-color-scheme`, and
   desk services answer `unavailable`. Design for that: the app must say
   plainly what it cannot do on its own page.
5. Inside a desk, the same code gets a hosted client over a `MessagePort`.
   An app installed through Get More runs sandboxed with an opaque origin: no
   storage, cookies, parent page or desk `/api`, so `state.*` through the
   bridge is the only place its data lives. Its own files are fetched with
   CORS. The same page opened directly at `/apps/<id>/` on the local desk is
   sandboxed too, and its standalone client has no storage.

## What the app owns, and what the desk owns

| The app | The desk |
|---|---|
| Its pixels, inside the frame | The window, its title bar, menus and status line |
| Its own state keys (`state.*`) | The writer's projects and files |
| Its strings, in two languages | The language and appearance in use |
| What it does with a service's answer | Models, provider settings, keys, server routes |
