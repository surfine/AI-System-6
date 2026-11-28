# State and files

An app keeps its own data as app state and the writer's work as project files. Choose by what the thing **is**, not by its size.

## App state (capability `state`)

Saves, preferences, caches: anything the writer never sees as a file.

| Method | Params → result |
|---|---|
| `state.get` | `{ key }` → `{ value \| null }` |
| `state.set` | `{ key, value }` → `{}`; `read-only` while the desk cannot write |
| `state.remove` | `{ key }` → `{}` |
| `state.keys` | `{ prefix? }` → `{ keys }` |
| `state.changed` (event) | `{ key }`: another window of the same app wrote it |

Values are structured-cloneable, up to 8 MB each. Keys belong to the app:
the desk stamps the app's id, so a key can never reach another app's data.
On the app's own page outside a desk the same calls are kept in
`localStorage`. Inside a desk an installed app has no storage of its own: its
frame is sandboxed with an opaque origin, so `localStorage`, `sessionStorage`,
`IndexedDB` and cookies throw or are unavailable. `state.*` through the
bridge is the only place app data lives; do not add a storage fallback.

### Several windows, one state

Windows of one app share its state, and the state has no compare-and-set.
Two windows that read a list, change it and write it back in the same
instant keep only one change. Store **one key per record** (for example
`letter:<box>:<id>`), list them with `state.keys`, and let each window write
only its own records. Read before you write; never keep a long-lived copy
that you write back whole.

### Bringing old data along

When an app moves into the desk from somewhere that kept data (its own
`localStorage` or database), the desk can copy that data once, read-only, into
the app's state keys on first open. The mapping lives in the desk; ask for it
with the app, and list every old key.

## Project files (capability `files`)

Anything that appears on the writer's Project Hard Disk.

| Method | Params → result |
|---|---|
| `files.pick` | `{ kinds, multiple? }` → `{ items }`; the desk shows its own picker |
| `files.read` | `{ id }` → `{ item }`; only ids the desk handed over (pick, launch, intent) or the app created |
| `files.create` | `{ name, kind, body \| bytes, folder?, artifactKind? }` → `{ id, hash }` |
| `files.save` | `{ id, body \| bytes, baseHash }` → `{ hash }`, or `conflict` if the file changed since `baseHash` |
| `files.export` | `{ name, mime, body \| bytes }` → `{}`; a download, not a project file |

An item is `{ id, name, kind, artifactKind, body?, bytes?, format?, hash,
updatedAt, projectId }`. Rules the desk enforces:

- An app overwrites only a file it created or one delivered to it to edit,
  and never a document the writing route owns. An app may **create** an
  artifact; moving it into a manuscript is the writer's step.
- `baseHash` is required on every save.
- Writes honour the desk's write lease; under a read-only lease they are
  refused `read-only`.
