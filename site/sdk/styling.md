# Appearance and styling

The desk has twelve appearances, from System 6's one-bit Classic to Liquid
Glass, in light and dark. An app should look like it belongs in every one of
them without knowing which one it is in.

## The kit stylesheet

Load `kit.css` (copied from the kit into your app) before your own styles.
It is **token-only**: about a hundred `--kit-*` custom properties (ink,
paper, window background, fonts, control sizes, focus ring, button colours…)
and a few component classes that use them: `.kit-pane`, `.kit-button`,
`.kit-link-button`, `.kit-field`, `.kit-select-wrap`, `.kit-list`,
`.kit-list-row`, `.kit-tabs`, `.kit-tab`, `.kit-scroll`, `.kit-sheet`,
`.kit-hint`, `.kit-status-bar`.

Inside the desk, the client writes the desk's resolved token values onto your
page's root on connect and on every `appearance.changed`; the fallbacks in
`kit.css` are what your page looks like on its own. A sandboxed installed app
also loads the desk's kit stylesheet and its era fonts by URL; the desk serves
those, and your own files, with the CORS headers an opaque origin needs. Style your own parts
with the same tokens (`color: var(--kit-ink)`, `font: var(--kit-control-size)
var(--kit-ui-font)`) and never with an appearance selector.

The client also sets these on `<html>`:

| Attribute | Value |
|---|---|
| `data-appearance` | The appearance id (for the rare case a picture must change) |
| `data-color-mode` | `light` or `dark` |
| `data-touch` | `true` on touch screens: keep hit targets at `--kit-hit-target` |
| `data-reduced-motion` | `true`: no motion that is not essential |

`welcome.appearance.oneBit` is true in the one-bit appearances (Classic):
draw without grey or colour if your app can.

## The window frame is the desk's

The title bar, the menu bar, alerts, the file picker and the window's
details bar are drawn by the desk, not by your page. The desk gives every
app window the classes `extracted-app-window`, `extracted-app-pane`,
`extracted-app-frame` and, with a `statusClass`, `extracted-app-status`,
and sizes the frame to fill the pane. Your manifest's `windowClass` and
`paneClass` are added beside them; you do not need to copy any other app's
class names.

## Visiting an appearance

An app that previews appearances (Theme Lab does) can ask the desk to show
one for a moment: `appearance.visit { theme }` → `{ theme }`, and
`appearance.visit { theme: null }` to end the visit.

## Snapshots

Window peek and the minimize effect show a picture of each window. The desk
cannot look inside your frame, so your app hands it one:

```ts
client.enableSnapshots({ producer: "canvas", target: document.querySelector("#stage") });
```

`producer: "canvas"` composites the canvases under `target` (cheap; use it
for games and drawings); `"dom"` (the default) rasterises the DOM, which is
slower: do not use it for a page that changes every frame. The client sends a
picture after first paint, on suspend, and at most once a second after a
visible change, and answers the desk's `window.snapshotRequest`. A picture
never leaves the page and is dropped when the window closes. The sandbox does
not change this: the desk cannot look inside the frame, but your own images
are served with CORS, so the picture can still include them.
