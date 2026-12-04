# Capabilities and methods

A window may call a method only if its manifest lists the method's
capability; otherwise the answer is `not-permitted`. Unknown methods answer
`unknown-method`.

An installed app runs sandboxed with an opaque origin: it has no storage, no
cookies, no parent page and no desk `/api` of its own. Every method below is
the way to reach the desk; there is no second door.

| Capability | Methods and events | Page |
|---|---|---|
| `state` | `state.get`, `state.set`, `state.remove`, `state.keys`; event `state.changed` | [State and files](state-and-files.md) |
| `files` | `files.pick`, `files.read`, `files.create`, `files.save`, `files.export` | [State and files](state-and-files.md) |
| `intents` | `intent.dispatch`, `intent.available`; request `intent.deliver` from the desk | below |
| `receipts` | `receipts.begin`, `.update`, `.finish`, `.recordModelAnswer`, `.recordUserAction` | below |
| `windows` | `window.open` | below |
| `appearance` | `appearance.visit`; events `appearance.changed`, `language.changed` | [Styling](styling.md) |
| `snapshot` | event `window.snapshot`; request `window.snapshotRequest` | [Styling](styling.md) |
| `services` | `service.request`, `service.cancel` | [Services](services.md) |
| `context` | `context.publish` | [Services](services.md) |
| `access` | `access.session`, `access.verify` | below |
| `wake` | none: the desk keeps the screen awake while the window is in front | below |
| `model` | `model.request`, `model.cancel` (reserved; answer `unavailable`) | [Services](services.md) |
| `media` | `media.snapshot`, `media.beat`, `media.command`; event `media.changed` | below |

## Windows

`window.open { window, launch? } → { opened: true }` opens another window of
**the same app** (`not-permitted` for any other). `launch` must be plain JSON
data (bytes allowed), at most 8 MB; `items` and `intent` are dropped, because
they would grant access to project files. The opened window receives it in
`welcome.launch`, or as `launch.changed` if it was already open.

## Intents

The desk's Finder and other apps hand objects to an app through intents.

- **To the app.** For each entry in the manifest's `intents` the desk opens the
  window, waits for `app.ready`, and sends `intent.deliver { intent, items,
  receiptId, options }`. The app answers `{ ok, reason?, publicErrorReason?,
  outputObjectIds?, affectedObjectIds?, destination? }`. The desk records the
  run receipt around it.
- **From the app.** `intent.dispatch { intent, itemIds, appId?, options? }` →
  `{ ok, reason, appId, receiptId }`; `intent.available { intent, itemId,
  appId? }` says whether an intent would be accepted.
- **Clip to the File Floppy.** `intent.dispatch { intent: "clip", appId:
  "fileFloppy", items }`, each item `{ kind: "image" | "text", name, type,
  blob, alt?, meta? }`, at most 4 items and 8 MB. An image becomes an
  attachment of the active project, text a File Floppy card. With no active
  project the answer is `{ ok: false, reason: "no-project" }`. This is the only
  way an app puts something into a writer's project, and only on the
  writer's own action.

## Receipts

An app that runs work for the writer can record it. The desk stamps the
project and the app; the app never names either and touches only receipts it
began. Unfinished receipts are marked `interrupted` when the frame goes away.

| Method | Params → result |
|---|---|
| `receipts.begin` | `{ intent, inputObjectIds, provider?, model?, sourceScope? }` → `{ receiptId }` |
| `receipts.update` | `{ receiptId, proposal?, attempts?, toolCalls?, provider?, model?, affectedObjectIds? }` |
| `receipts.finish` | `{ receiptId, status, outputObjectIds?, affectedObjectIds?, destination?, publicErrorReason? }` |
| `receipts.recordModelAnswer` | `{ intent, answerText, provider, model, attempts?, inputObjectIds?, usage? }` → `{ receiptId }` |
| `receipts.recordUserAction` | `{ receiptId, action, finalBodyHash? }` |

Receipts hold verifiable facts only: never keys, provider secrets or
reasoning.

## Access

On the public web desk some server routes need a verified session.
`access.session` → `{ profile, verified }` says where the desk runs
(`local`, `public`, …) and whether the visitor is verified;
`access.verify` → `{ verified }` asks the desk to run its check. An installed
app cannot call the desk's `/api` directly (its sandboxed frame is refused as
cross-site); use these to know where you are, and ask the desk for work
through a capability or a service.

## Wake

A window that lists `wake` keeps the screen awake while it is in front of the
writer (a game, a reader). The desk holds and releases the lock; the app
calls nothing.

## Media

The desk has one music player, Soundscape's. It keeps the `<audio>` element,
so music keeps playing after a window closes. A window that lists `media`
works that player; it plays nothing itself.

- `media.snapshot → { playing, title, artist, position, duration, volume,
  muted, shuffle, repeat, queue, saved, … }` is the current state.
- `media.beat → { playing, energy, bass, mid, high, beat, bpm, color }` is the
  beat analysis, for drawing. Ask for it once per frame at most.
- `media.command { action, … } → { ok, snapshot }` sends a command, such as
  `toggle-play`, `next`, `seek { position }` or `set-volume { level }`.
- The event `media.changed` carries a new snapshot when playback changes.
