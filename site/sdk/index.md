# AI System 6 App SDK

An AI System 6 app is a web page that runs inside a desk window. The desk
gives it a window, a menu bar, the writer's appearance and language, and
lends it a few services; the app talks to the desk through one small client,
`ais6-bridge.js`, and nothing else. The same page also runs on its own,
outside the desk, for development and for anyone who opens it directly.

An app the writer installs through Get More runs in a **sandboxed** frame
with an opaque origin. It cannot read the desk's page, globals, storage,
cookies or `/api`; the bridge is the only door, and the app's own files are
served to it with CORS. The eleven built-in apps are pinned and reviewed in
the repository and keep their same-origin frames; they are not a pattern for
a new app.

Ten apps already work this way and are published as their own repositories:
DOOM, Micropolis, OpenTTD, One More, 明文, Tidal Letters, Bonsai City (with
Rootline and Joyride), Bureaucracy Meme, Endfield Terminal and CMF Studio.
CMF Studio (`surfine/cmf-studio`) is the reference for new apps: TypeScript,
Preact and Vite.

## Pages

| Page | What it covers |
|---|---|
| [Getting started](getting-started.md) | The shape of an app repository and the first run |
| [Manifest](manifest.md) | `app.manifest.json`: windows, menus, strings, capabilities, services |
| [Bridge](bridge.md) | How the page connects, the message envelope, errors, lifecycle |
| [Capabilities and methods](capabilities.md) | Every method an app may call, grouped by capability |
| [Services and context](services.md) | Models and server routes through the desk; publishing context to other windows |
| [State and files](state-and-files.md) | App state, concurrency, project files, importing old data |
| [Appearance and styling](styling.md) | The kit stylesheet, appearances, the window frame, snapshots |
| [Publishing and checks](publishing.md) | Repository files, scans, clean builds, tags and pins |

## Rules that do not bend

- **The bridge is the only door.** An app never reads or writes the desk's
  globals, storage or DOM, and the desk never reaches into the app's page.
  An installed app is enforced by the browser: its frame is sandboxed with an
  opaque origin, so storage, cookies, the parent page and the desk's `/api`
  are refused.
- **An app never sees a model setting.** Provider, key, credential, base URL
  and endpoint stay on the desk; an app asks for a named service.
- **Nothing reaches the writer's project without the writer.** An app creates
  files only through `files.*` and the clip intent, on the writer's action,
  and never writes into a document the writing route owns.
- **Every capability is declared.** A method whose capability the manifest
  did not list answers `not-permitted`.

## For agents

Every page is plain Markdown. On the site each page is also served as `.md`,
`/sdk/llms.txt` indexes them and `/sdk/llms-full.txt` holds them all.

An agent that makes apps can install the skill `create-ais6-app`
(`/sdk/SKILL.md`, or `npx ais6-app skill`): create, build and check an app,
and publish only when asked. For Claude Code, save it as
`.claude/skills/create-ais6-app/SKILL.md`; for Codex, as
`.agents/skills/create-ais6-app/SKILL.md`.
