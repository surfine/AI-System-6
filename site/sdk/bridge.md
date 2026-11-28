# Bridge

One implementation on each side: the desk's host and the client
`ais6-bridge.js` that every app ships. No app writes `postMessage` by hand.

## Connecting

```ts
const client = await window.AIS6Bridge.connect({
  appId: "myApp", window: "myApp", version: "1.0.0",
  timeout,        // optional, ms to wait for the desk (default 10 s)
  applyAppearance // optional, default true: the kit applies the desk's tokens
});
```

1. The desk creates the iframe with `src="/apps/<id>/<entry>?v=<version>&lang=<en|zh>"`.
2. The client posts `{ ais6: "hello", protocol: 1, appId, window }` to its
   parent. A built-in frame is same-origin; an installed app's frame is
   sandboxed and its origin is opaque (`"null"`).
3. The desk accepts it only from the frame it created (by the message's
   source window, not by an origin string), with the `appId` and `window` it
   expects, and answers with a `welcome` and one `MessagePort`. Every later
   message travels on that port.
4. No hello within 10 s marks the window as failed; a later success never
   overwrites that.
5. With no parent (`window.parent === window`) `connect` resolves a
   **standalone** client instead (see [Getting started](getting-started.md)).

If `version` differs from the version the desk pinned, the page reloads once;
if it still differs, the client reports `version-mismatch` and refuses.

A frame has one connection. A second hello from the same frame (a reload)
gets a new port and the earlier port is closed.

## Installed apps run sandboxed

A built-in app is pinned and reviewed in the repository and runs in the
desk's own origin. An app the writer installs through Get More is not: its
frame carries `sandbox="allow-scripts allow-downloads allow-forms"` and no
`allow-same-origin`, so its origin is opaque. That is the desk's protection,
not something to work around:

- No `window.parent` or `window.top` beyond posting the hello: the desk's DOM
  and globals are unreadable, and the desk cannot be navigated.
- No `localStorage`, `sessionStorage`, `IndexedDB` or `document.cookie`: the
  browser throws on them, and the desk's databases are out of reach.
- No `fetch("/api/…")`: the desk's `/api` refuses a cross-site request from
  the frame, including install and remove.
- Everything the desk gives or takes goes through the bridge.

Your own files are the exception: the static server sends them with
`Access-Control-Allow-Origin: *`, so your scripts, styles, images, fonts and
`fetch()` of your own assets load normally from the opaque origin. The hello
and the `MessagePort` work exactly as before; `connect()` needs no change.

The same holds when someone opens `/apps/<id>/` directly on the local desk:
the response carries a `sandbox` policy, so the page has no storage.

## The client

| Member | Does |
|---|---|
| `client.welcome` | The welcome object (below) |
| `client.standalone` | `true` on the app's own page |
| `client.call(method, params)` | A request; resolves with the result or rejects with a `BridgeError` (`code`, `message`) |
| `client.on(event, fn)` | Listen to a desk event |
| `client.handle(method, fn)` | Answer a desk request (`menu.command`, `lifecycle.*`, `intent.deliver`, `window.snapshotRequest`) |
| `client.ready()` | First paint is done |
| `client.status({ text?, key?, host? })` | The desk's status line for this window |
| `client.menuState({ available, checked, reasons? })` | Which menu actions are enabled or checked; the desk caches it and never asks synchronously |
| `client.setTitle(title)` | The window title |
| `client.enableSnapshots(config)`, `client.snapshotNow()` | Pictures for window peek and minimize (see [Styling](styling.md)) |
| `client.close()` | Drop the connection |

`AIS6Bridge.producers.canvas` and `.dom` are the two snapshot producers.

## Welcome

```
{ protocol: 1, appId, window, version,
  language: "en" | "zh",
  appearance: { id, colorMode: "light" | "dark", oneBit, touch, reducedMotion, tokens, kitUrl },
  capabilities: [ ... ],      // the granted subset of the manifest's list
  readOnly: bool,             // this desk cannot write right now
  profile: "desktop" | "writing", phone: 0 | 1 | 2,
  launch: null | { ... } }    // what the opener handed over
```

## Envelope and errors

```
request   { v: 1, id, kind: "request",  method, params }
response  { v: 1, id, kind: "response", ok: true,  result }
          { v: 1, id, kind: "response", ok: false, error: { code, message } }
event     { v: 1,     kind: "event",    method, params }
```

Error codes are a closed set: `unknown-method`, `not-permitted`, `read-only`,
`not-found`, `conflict`, `invalid`, `timeout`, `cancelled`, `unavailable`,
`internal`. Requests time out after 15 s unless the method says otherwise.
Unknown fields are ignored. Binary data travels as a transferred
`ArrayBuffer`.

## Lifecycle and desk events

| Direction | Method | Kind | Meaning |
|---|---|---|---|
| app → desk | `app.ready` | event | First paint done (`client.ready()`) |
| app → desk | `app.status` | event | Status line text |
| app → desk | `menu.state` | event | Enabled and checked menu actions |
| app → desk | `window.setTitle`, `window.activate` | event | Title; a pointer-down in the frame raises the window |
| app → desk | `input.shortcut` | event | A modified key the app did not use, so ⌘W and menu shortcuts keep working (the client forwards these itself) |
| desk → app | `menu.command` | request | `{ action, arg? }` → `{ handled }` |
| desk → app | `language.changed`, `appearance.changed`, `lease.changed` | event | New language, a full appearance object, `{ readOnly }` |
| desk → app | `launch.changed` | event | `{ launch }` for a window that was already open |
| desk → app | `lifecycle.suspend`, `resume`, `dispose` | request | Save what must be saved; the desk waits up to 3 s |
| desk → app | `state.changed` | event | `{ key }` another window of the same app wrote |

`lifecycle.suspend` carries `{ cause: "close" | "away" }`. Only for `close`
may the app answer `{ keepOpen: true }` (for example, an unsaved city that
failed to save) after saying why on its status line; the desk then leaves the
window open. A late or missing reply never holds a window open.
