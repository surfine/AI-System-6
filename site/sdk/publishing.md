# Publishing and checks

A published app is a public repository with a tag. A desk vendors the
tag's build and pins it by commit and by the SHA-256 of the built tree, so
what runs is exactly what anyone can rebuild.

## The repository

| File | Contents |
|---|---|
| `README.md`, `README.zh-CN.md` | What the app is, how to run its page, what a host needs, screenshots of it running in the desk, the licence line |
| `LICENSE` | The code's licence |
| `LICENSES.md` | One row per bundled asset or third-party file: origin, licence, evidence. Assets used with permission are marked so, and the `LICENSE` says it does not cover them |
| `package.json` | `build` writes `dist/`; `start` serves the page; `check` runs typecheck, lint, tests and build |
| `screenshots/` | Pictures for the README; never part of `dist/` |

## Before a tag

1. **Scan the snapshot.** The repository is built from a list of paths and
   scanned for local paths, credentials, personal details and private
   strings. Nothing outside the list is published.
2. **Build from a clean clone.** Clone the tag into an empty folder, install,
   test and build there. A package that works only inside a larger checkout
   (a dependency the parent supplied) is not ready.
3. **`dist/` equals the tree.** The repository's build must reproduce, file
   for file, what the desk will vendor.
4. **The version.** The manifest's `version`, the client's
   `connect({ version })` and the tag `v<version>` agree.

## After the tag

The desk pins the app from the tag, which installs, builds and copies
`dist/` into `apps/<id>/` and records the commit and tree hash. The desk's
own checks then confirm, for every pinned app: the manifest's id, protocol
and kit range; frame permissions from the closed list; that no file in the
app names a desk global; and that the vendored bytes match the pin.

A change that touches only the README or screenshots goes to the
repository's main branch without a new tag; the desk keeps its pin.

## Checking an app yourself

`ais6-app` runs the desk's own checks on your folder:

```
npx ais6-app check                 # the app folder you are in
npx ais6-app check --build         # build first, then check dist/
```

It reports one line per check (`OK`, `NO` for something a desk would
refuse, `--` for a warning) and exits 0 only when nothing is refused:

| Check | What it looks at |
|---|---|
| manifest | ids, version, protocol, kit range, each window, capabilities from the closed set, services, menus, frame permissions, strings in both languages |
| kit | the bridge client beside the manifest |
| bridge only | no parent page, desk globals or desk storage in your code; the installed app's sandboxed frame enforces it anyway |
| versions | the manifest, `package.json` and the version your code connects with agree; a mismatch makes the desk refuse the connection and your app falls back to standalone mode inside the frame |
| repository | both READMEs, a licence, a build script |
| safe to publish | no keys, tokens, local paths or private files |

The desk's own pin, boundary and release checks import the same rules, so an
app that passes here passes there. Run it before every tag.

## Trying it in a desk before you publish

A built app can reach a local desk without a repository or a tag:

```
npx ais6-app install . --desk http://127.0.0.1:4173
```

It builds an app that has a `package.json`, runs the checks above, zips the
built folder and stages it on the running local desk. It never installs.
Open Applications → Get More on that desk, read the capabilities and services
the app asks for, and approve them there. Get More's Choose button installs
the same way from a zip of `dist/` or from the folder itself, and marks the
app Unpublished until it is published and pinned.

Once installed, the app runs in a sandboxed frame with an opaque origin: its
state is the bridge, its own files are fetched with CORS, and it has no
access to the desk's storage, cookies, parent page or `/api`. Try the note,
the export and both appearances after install, not only on the app's own
page.
