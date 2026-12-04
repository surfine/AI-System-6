// The Disk Peek window, whole: the shell it builds, the disk it is reading,
// its rail (the stop tabs and the facts), the reading pane, walking the shelf,
// the zoom-rect / grow transitions, and the close / Copy Link / Open a Copy
// paths.
//
// The demonstration disks are what a video description or a README sends a
// person to, and until this window a person could see thirty-five names and
// nothing else: reading any of them meant making a copy of it on this computer
// and being moved into the Writing view first. This is the look before that.
//
// It shows the disk as a site rather than as an article: the rail names what
// the writer left at each stop of the route -- the question sheet, the outline,
// the manuscript, the review record -- and the manuscript is where it opens,
// because the article is what the visitor came for and the rest is one click
// away. That difference is the whole point of a disk over a blog post.
//
// It is read-only by construction, and says so rather than dressing it up (the
// rule projectPeek set): the text is rendered, never an editable surface, and
// nothing here writes a record. The one way out is "Open a Copy", which runs
// the same command a /go/<route> link runs.
//
// It is not projectPeek. That window answers "which of my projects did I file
// that in?" from this computer's own records; these disks are not on this
// computer until they are copied. Folding them in would give one window two
// data sources and a third mode.
//
// The reading pane is TeachText's own preview sheet, so each appearance reads
// it in its own face and measure, and a disk reads here exactly as it will
// after "Open a Copy" lands on the rendered manuscript.
//
// What stays classic: the demonstration disks and the generated index, the
// folder panel and its readers, the Markdown renderer, the appearance, the
// window / record layer (window.AISystem6WindowManager.openWindow, window.AISystem6WindowManager.closeWindow), the status line and the
// session's disk-module loader. Its classic module is lazy;
// features/disk-peek.js is now the installer, and its lazy loader brings the
// islands bundle in first (template §2). The window builds its own shell at
// install time, exactly where the classic module built it at module eval.
//
// Contract: tests/features/demo-disks-panel.test.mjs

import { h } from "preact";
import { getCurrentTheme } from "../../../../app.ts";
import { ensureSharedProjectDiskModule, tr } from "../../../core/config.ts";
import { markdownToSystemHtml } from "../../../core/markdown.ts";
import { setStatus } from "../../../core/persistence-status.ts";
import { drawInto, releaseSlot } from "../../slot.ts";
import { type DiskPeekBackupSource, type DiskPeekDocument, diskPeekDocuments } from "./model.ts";
import { diskPeekDoc, diskPeekRoute } from "./state.ts";
import { DiskPeekDocsView, type DiskPeekFactRow, DiskPeekFactsView } from "./view.tsx";

const DISK_PEEK_WINDOW = "diskPeek";
const DISK_PEEK_LINK_ORIGIN = "https://system6.aaronlau.me";
// The appearances whose Finder opened a window with ZoomRects: dotted outlines
// stepping from the icon to the window. Later Finders grew the window out of the
// icon instead, so those scale from it.
const DISK_PEEK_ZOOM_RECT_THEMES = new Set(["classic", "system-7", "platinum"]);

interface DiskPeekParts {
  root: HTMLElement;
  title: Element | null;
  count: Element | null;
  docs: HTMLElement | null;
  facts: HTMLElement | null;
  reader: HTMLElement | null;
}

/** The window's cells, re-queried whenever the window was rebuilt. */
function diskPeekParts(): DiskPeekParts | null {
  const root = document.querySelector<HTMLElement>(`[data-window="${DISK_PEEK_WINDOW}"]`);
  if (!root) return null;
  return {
    root,
    title: root.querySelector("#disk-peek-title"),
    count: root.querySelector("#disk-peek-count"),
    docs: root.querySelector<HTMLElement>("#disk-peek-docs"),
    facts: root.querySelector<HTMLElement>("#disk-peek-facts"),
    reader: root.querySelector<HTMLElement>("#disk-peek-reader"),
  };
}

/** The token that makes a later backup win over an earlier one that lands after it. */
let diskPeekToken = 0;

function diskPeekPanel(): DiskPeekDemoPanel | null {
  return window.AISystem6DemoDisksPanel || null;
}

function diskPeekIndexEntry(route: string): DiskPeekIndexEntry | null {
  return (window.AISystem6SharedProjectDisksIndex || {})[route] || null;
}

function renderDiskPeekFacts(parts: DiskPeekParts, route: string): void {
  const panel = diskPeekPanel();
  const disk = diskPeekIndexEntry(route) || {};
  const rows: DiskPeekFactRow[] = [
    [tr("demo_disk_column_released"), panel?.releasedLabel(disk) || "--"],
    [tr("demo_disk_column_words"), panel?.wordsLabel(disk) || ""],
    [tr("demo_disk_fact_scraps"), String(Number(disk.scraps) || 0)],
  ];
  if (parts.facts) drawInto(parts.facts, "diskPeek:facts", h(DiskPeekFactsView, { rows }));
}

function renderDiskPeekChrome(parts: DiskPeekParts, route: string): void {
  const panel = diskPeekPanel();
  const disk = diskPeekIndexEntry(route) || {};
  const routes = panel?.orderedRoutes() || [route];
  if (parts.title) parts.title.textContent = panel?.diskLabel(disk, route) || route;
  if (parts.count) parts.count.textContent = tr("demo_disk_count", routes.indexOf(route) + 1, routes.length);
  renderDiskPeekFacts(parts, route);
}

function renderDiskPeekDocuments(parts: DiskPeekParts, documents: DiskPeekDocument[]): void {
  if (!documents.some((doc) => doc.id === diskPeekDoc.value)) {
    diskPeekDoc.value = documents.find((doc) => doc.id === "manuscript") ? "manuscript" : documents[0]?.id || "";
  }
  if (parts.docs) {
    drawInto(
      parts.docs,
      "diskPeek:docs",
      h(DiskPeekDocsView, {
        docs: documents.map((doc) => ({ id: doc.id, label: doc.label })),
        selected: diskPeekDoc.value,
      }),
    );
  }
  const current = documents.find((doc) => doc.id === diskPeekDoc.value);
  if (parts.reader) {
    parts.reader.innerHTML = current ? markdownToSystemHtml(current.body) : "";
    parts.reader.scrollTop = 0;
  }
}

function diskPeekMessage(parts: DiskPeekParts, key: string): void {
  const note = document.createElement("p");
  note.className = "hint disk-peek-message";
  note.textContent = tr(key);
  parts.reader?.replaceChildren(note);
}

// Switching disks is done dozens of times in one sitting, so the text changes
// in place with no motion; the backup arrives on its own and a later request
// wins over an earlier one that lands after it.
async function renderDiskPeek(): Promise<void> {
  const parts = diskPeekParts();
  const route = diskPeekRoute.value;
  if (!parts || !route) return;
  const token = ++diskPeekToken;
  renderDiskPeekChrome(parts, route);
  let backup = (window.AISystem6SharedProjectDisks || {})[route];
  if (!backup) {
    if (parts.docs) releaseSlot(parts.docs);
    diskPeekMessage(parts, "demo_disk_loading");
    try {
      await ensureSharedProjectDiskModule(route);
    } catch {
      if (token === diskPeekToken) diskPeekMessage(parts, "demo_disk_load_failed");
      return;
    }
    if (token !== diskPeekToken) return;
    backup = (window.AISystem6SharedProjectDisks || {})[route];
  }
  if (!backup) {
    diskPeekMessage(parts, "demo_disk_load_failed");
    return;
  }
  renderDiskPeekDocuments(parts, diskPeekDocuments(backup as DiskPeekBackupSource));
  // The next and previous disks are the likely next look; fetch them while
  // this one is being read, so walking the shelf never waits.
  const panel = diskPeekPanel();
  const neighbours = [panel?.step(route, 1), panel?.step(route, -1)].filter(
    (next): next is string => !!next && next !== route,
  );
  for (const next of neighbours) ensureSharedProjectDiskModule(next).catch(() => {});
}

function diskPeekIsOpen(): boolean {
  const root = diskPeekParts()?.root;
  return !!root && !root.classList.contains("is-hidden");
}

function diskPeekRect(element: Element | null | undefined): DOMRect | null {
  const rect = element?.getBoundingClientRect?.();
  return rect && rect.width && rect.height ? rect : null;
}

function prefersReducedMotion(): boolean {
  return window.matchMedia?.("(prefers-reduced-motion: reduce)")?.matches === true;
}

// System 6 opened a window by drawing dotted rectangles stepping from the icon
// out to the window's frame, a trail of three, with no fade: a 1-bit screen has
// no opacity. Nine steps at a frame each is about 200ms, the length of the
// original's sweep. Closing runs the same path back into the icon.
function playDiskPeekZoomRects(from: DOMRect, to: DOMRect): Promise<void> {
  const host = document.querySelector(".desktop") || document.body;
  const steps = 9;
  const trail = 3;
  const rects = Array.from({ length: steps }, (_, index) => {
    const eased = 1 - (1 - (index + 1) / steps) ** 2;
    const rect = document.createElement("div");
    // The drag outline's own primitive: System 6 drew both with the same
    // gray-pattern hairline, inverted against whatever lies beneath.
    rect.className = "window-outline disk-peek-zoom-rect";
    rect.setAttribute("aria-hidden", "true");
    rect.style.setProperty("--outline-left", `${from.left + (to.left - from.left) * eased}px`);
    rect.style.setProperty("--outline-top", `${from.top + (to.top - from.top) * eased}px`);
    rect.style.setProperty("--outline-width", `${from.width + (to.width - from.width) * eased}px`);
    rect.style.setProperty("--outline-height", `${from.height + (to.height - from.height) * eased}px`);
    rect.style.visibility = "hidden";
    host.append(rect);
    return rect;
  });
  return new Promise<void>((resolve) => {
    let frame = 0;
    const tick = () => {
      const visible = rects[frame];
      if (visible) visible.style.visibility = "visible";
      rects[frame - trail]?.remove();
      frame += 1;
      if (frame < steps + trail) requestAnimationFrame(tick);
      else {
        for (const rect of rects) rect.remove();
        resolve();
      }
    };
    requestAnimationFrame(tick);
  });
}

// Later Finders grew the window out of the icon. It starts at 90% rather than
// from nothing, and eases out: an entrance should move fastest when it starts.
function playDiskPeekGrow(win: HTMLElement, from: DOMRect, to: DOMRect, reverse = false): Promise<unknown> {
  if (!win.animate) return Promise.resolve();
  const originX = from.left + from.width / 2 - to.left;
  const originY = from.top + from.height / 2 - to.top;
  const frames = [
    { transform: "scale(0.9)", opacity: 0, transformOrigin: `${originX}px ${originY}px` },
    { transform: "scale(1)", opacity: 1, transformOrigin: `${originX}px ${originY}px` },
  ];
  return win
    .animate(reverse ? frames.reverse() : frames, {
      duration: reverse ? 150 : 200,
      easing: "cubic-bezier(0.23, 1, 0.32, 1)",
    })
    .finished.catch(() => {});
}

async function animateDiskPeek(win: HTMLElement, source: Element | null, closing: boolean): Promise<void> {
  const from = diskPeekRect(source);
  const to = diskPeekRect(win);
  if (!from || !to || prefersReducedMotion() || win.classList.contains("is-mobile-accessory")) return;
  const theme = typeof getCurrentTheme === "function" ? getCurrentTheme() : "";
  if (DISK_PEEK_ZOOM_RECT_THEMES.has(String(theme))) {
    await (closing ? playDiskPeekZoomRects(to, from) : playDiskPeekZoomRects(from, to));
    return;
  }
  await playDiskPeekGrow(win, from, to, closing);
}

async function openDiskPeek(route: string, { from = null }: { from?: Element | null } = {}): Promise<void> {
  if (!route) return;
  const already = diskPeekIsOpen();
  diskPeekRoute.value = route;
  diskPeekDoc.value = "manuscript";
  const parts = diskPeekParts();
  if (already) {
    void renderDiskPeek();
    return;
  }
  // The zoom starts from the icon and ends at the frame, and the window appears
  // when it arrives, so it is placed hidden first and measured there.
  if (parts) parts.root.style.visibility = "hidden";
  await window.AISystem6WindowManager.openWindow(DISK_PEEK_WINDOW);
  void renderDiskPeek();
  const win = diskPeekParts()?.root;
  if (!win) return;
  const zoomRects = DISK_PEEK_ZOOM_RECT_THEMES.has(
    String(typeof getCurrentTheme === "function" ? getCurrentTheme() : ""),
  );
  if (zoomRects) {
    await animateDiskPeek(win, from, false);
    win.style.visibility = "";
  } else {
    win.style.visibility = "";
    void animateDiskPeek(win, from, false);
  }
  diskPeekParts()?.reader?.focus({ preventScroll: true });
}

// Closing folds back into the disk that is selected now, which after walking the
// shelf is not the one it opened from -- the Finder's own behaviour.
async function closeDiskPeek(): Promise<void> {
  const win = diskPeekParts()?.root;
  if (!win || win.classList.contains("is-hidden")) return;
  const source = document.querySelector(
    `[data-window="projectDisks"] [data-static-finder-action="look-shared-disk-${diskPeekRoute.value}"]`,
  );
  if (!DISK_PEEK_ZOOM_RECT_THEMES.has(String(typeof getCurrentTheme === "function" ? getCurrentTheme() : ""))) {
    await animateDiskPeek(win, source, true);
  }
  const frame = diskPeekRect(win);
  await window.AISystem6WindowManager.closeWindow(DISK_PEEK_WINDOW);
  if (frame && DISK_PEEK_ZOOM_RECT_THEMES.has(String(typeof getCurrentTheme === "function" ? getCurrentTheme() : ""))) {
    const icon = diskPeekRect(source);
    if (icon && !prefersReducedMotion()) void playDiskPeekZoomRects(frame, icon);
  }
}

function stepDiskPeek(delta: number): void {
  const panel = diskPeekPanel();
  if (!panel || !diskPeekRoute.value) return;
  const next = panel.step(diskPeekRoute.value, delta);
  if (!next || next === diskPeekRoute.value) return;
  diskPeekRoute.value = next;
  panel.selectRoute(next);
  void renderDiskPeek();
}

async function copyDiskPeekLink(): Promise<void> {
  const route = diskPeekRoute.value;
  if (!route) return;
  const link = `${DISK_PEEK_LINK_ORIGIN}/go/${route}`;
  try {
    await navigator.clipboard.writeText(link);
    setStatus(tr("demo_disk_link_copied", link));
  } catch {
    setStatus(link);
  }
}

// The copy is made by the command a /go/<route> link runs, so the two doors
// cannot disagree about what a copy is or where it lands.
async function openDiskPeekCopy(): Promise<void> {
  const route = diskPeekRoute.value;
  if (!route) return;
  await window.AISystem6WindowManager.closeWindow(DISK_PEEK_WINDOW);
  await window.AISystem6Actions.handleAction(`open-shared-disk-${route}`);
}

function wireDiskPeek(): void {
  const parts = diskPeekParts();
  if (!parts || parts.root.dataset.diskPeekWired === "true") return;
  parts.root.dataset.diskPeekWired = "true";
  parts.root.addEventListener("click", (event) => {
    const target = event.target as Element | null;
    const stepButton = target?.closest<HTMLElement>("[data-disk-peek-step]");
    if (stepButton) {
      stepDiskPeek(Number(stepButton.dataset.diskPeekStep) || 0);
      return;
    }
    const doc = target?.closest<HTMLElement>("[data-disk-peek-doc]");
    if (doc) {
      diskPeekDoc.value = doc.dataset.diskPeekDoc || "";
      void renderDiskPeek();
      return;
    }
    if (target?.closest("[data-disk-peek-copy]")) {
      void copyDiskPeekLink();
      return;
    }
    if (target?.closest("[data-disk-peek-open]")) void openDiskPeekCopy();
  });
  // The close box goes back into the disk the way the space bar does.
  parts.root.querySelector(":scope > .title-bar .close-box")?.addEventListener(
    "click",
    (event) => {
      event.stopImmediatePropagation();
      event.preventDefault();
      void closeDiskPeek();
    },
    true,
  );
}

// Quick Look's keys: the space bar and Escape put it away, left and right walk
// the shelf, Return is the default button. Up and down stay with the reader,
// because the text is what is being scrolled.
function onDiskPeekKeydown(event: KeyboardEvent): void {
  if (event.defaultPrevented || event.metaKey || event.ctrlKey || event.altKey) return;
  const active = document.querySelector<HTMLElement>(".window.is-active:not(.is-hidden)");
  if (active?.dataset.window !== DISK_PEEK_WINDOW) return;
  if (document.querySelector(".menu.is-open")) return;
  const target = event.target as Element | null;
  const onButton = !!target?.closest?.("button");
  if (event.key === "Escape" || (event.key === " " && !onButton)) {
    event.preventDefault();
    void closeDiskPeek();
  } else if (event.key === "ArrowLeft" || event.key === "ArrowRight") {
    event.preventDefault();
    stepDiskPeek(event.key === "ArrowLeft" ? -1 : 1);
  } else if (event.key === "Enter" && !onButton) {
    event.preventDefault();
    void openDiskPeekCopy();
  }
}

// Disk Peek's markup used to live in index.html, downloaded by every boot for
// a window this module already loads on demand. Built here at install, before
// anything below queries its own elements. window.AISystem6WindowManager.openWindow() installs the grow box.
function buildDiskPeekWindow(): void {
  const shell = window.AISystem6ApplicationShell;
  if (!shell || typeof document === "undefined") return;
  if (document.querySelector(`[data-window="${DISK_PEEK_WINDOW}"]`)) return;
  shell.createWindow({
    windowName: DISK_PEEK_WINDOW,
    windowClass: "disk-peek-window",
    labelledBy: "disk-peek-title",
    title: "Project Hard Disk",
    beforePaneHtml: `
      <div class="disk-peek-toolbar">
        <button class="btn disk-peek-step" type="button" data-disk-peek-step="-1" aria-label="Previous disk" data-i18n-aria-label="demo_disk_previous">&lsaquo;</button>
        <span class="disk-peek-count" id="disk-peek-count" aria-live="polite"></span>
        <button class="btn disk-peek-step" type="button" data-disk-peek-step="1" aria-label="Next disk" data-i18n-aria-label="demo_disk_next">&rsaquo;</button>
        <span class="spacer"></span>
        <span class="disk-peek-actions">
          <button class="btn" type="button" data-disk-peek-copy data-i18n="demo_disk_copy_link">Copy Link</button>
          <button class="btn default" type="button" data-disk-peek-open data-i18n="demo_disk_open_copy">Open a Copy</button>
        </span>
      </div>`,
    paneClass: "disk-peek-pane",
    paneHtml: `
      <nav class="disk-peek-rail" aria-label="On this disk" data-i18n-aria-label="demo_disk_on_this_disk">
        <p class="disk-peek-caption" data-i18n="demo_disk_peek_caption">Read only. What this disk holds:</p>
        <div class="disk-peek-docs" role="tablist" id="disk-peek-docs"></div>
        <dl class="disk-peek-facts" id="disk-peek-facts"></dl>
        <p class="disk-peek-note" data-i18n="demo_disk_open_copy_note">Open a Copy puts an editable copy on this computer and leaves this disk as it is.</p>
      </nav>
      <div class="disk-peek-reader teachtext-preview" id="disk-peek-reader" role="tabpanel" tabindex="0" aria-labelledby="disk-peek-title"></div>`,
  });
}

const diskPeekWindow = {
  open: openDiskPeek,
  close: closeDiskPeek,
  render: () => {
    if (diskPeekIsOpen()) void renderDiskPeek();
  },
  attach: wireDiskPeek,
} as const;

export function installDiskPeekWindow(): void {
  buildDiskPeekWindow();
  wireDiskPeek();
  document.addEventListener("keydown", onDiskPeekKeydown);
  window.AISystem6DiskPeek = Object.freeze(diskPeekWindow);
}
