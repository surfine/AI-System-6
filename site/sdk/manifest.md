# Manifest

`app.manifest.json` sits at the root of what the desk serves. The desk reads
it before it creates any window, and checks it when it pins the app.

```json
{
  "id": "my-app",
  "version": "1.0.0",
  "protocol": 1,
  "kit": ">=1 <2",
  "windows": [
    {
      "window": "myApp",
      "app": "myApp",
      "entry": "index.html",
      "titleKey": "my_app_title",
      "windowClass": "my-app-window",
      "paneClass": "my-app-pane",
      "size": { "width": "960px", "height": "640px" },
      "capabilities": ["state", "appearance", "snapshot"],
      "services": [],
      "menus": []
    }
  ],
  "intents": [],
  "strings": { "en": { "my_app_title": "My App" }, "zh": { "my_app_title": "我的应用" } }
}
```

## Top level

| Field | Meaning |
|---|---|
| `id` | The app's id: the folder under `/apps/` and the repository name. Lower case, dashes |
| `version` | Semantic version. A published tag is `v<version>`, and the client's `connect({ version })` must say the same |
| `protocol` | Bridge protocol. `1` |
| `kit` | The kit range the app was built for, e.g. `">=1 <2"` |
| `windows` | One entry per window (below) |
| `intents` | Intents the app accepts from the desk (see [Capabilities](capabilities.md), intents) |
| `strings` | `{ en: {...}, zh: {...} }` for every key the desk shows on the app's behalf: window titles, menu labels, status text |

## A window

| Field | Meaning |
|---|---|
| `window` | The window name, unique on the desk (camelCase) |
| `app` | The application the window belongs to; the hello must name it |
| `entry` | The page to load, relative to the app root |
| `titleKey` | A `strings` key for the title bar |
| `windowClass`, `paneClass` | Extra class names for the window and its pane. The desk always adds its own frame classes; see [Styling](styling.md) |
| `frameClass`, `statusClass` | Extra classes for the iframe; a `statusClass` gives the window a details bar for the app's status line |
| `size` | Preferred `width` and `height` (CSS lengths); the desk still caps it to the screen |
| `capabilities` | What the window may ask the bridge for (closed set, below) |
| `services` | Names of desk services the window may call (see [Services](services.md)) |
| `menus` | Menu sets as data: `{ id, labelKey, items: [{ type: "item", action, labelKey, shortcutId?, conditionId? }, { type: "separator" }] }`. Every `action` reaches the app as `menu.command` |
| `allow` | Frame permissions, `;`-separated, from a closed list: `fullscreen`, `gamepad`. Anything else is refused when the app is pinned |
| `status` | Optional `{ loading, failed }` string keys for the desk's status line while the frame loads or fails |

## Capabilities

`state`, `files`, `receipts`, `intents`, `snapshot`, `model`, `windows`,
`appearance`, `access`, `wake`, `services`, `context`, `media`. List only what the
window uses; anything else answers `not-permitted`. The desk may grant a
subset (`welcome.capabilities` says which).
