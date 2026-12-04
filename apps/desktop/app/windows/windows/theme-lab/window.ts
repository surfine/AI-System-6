// The Theme Lab window, whole: the appearance workbench.
//
// One specimen set in whichever era is on screen, what that era overrides and
// what it inherits, and an exact pasteable CSS delta that shows the shared
// shell letting a new app inherit every mature Appearance automatically.
// Everything era-specific is data: an era supplies art tiers, appearance
// variants and the stylesheet that owns its delta, never a board of its own.
//
// The file it left (features/theme-lab.js) is now only this window's installer
// and its application registration. The window is lazy and builds itself: its
// markup sits in this file rather than in index.html, and
// installThemeLabWindow() builds it through the shell at the same moment the
// classic module did (its loader brings the islands bundle in first; template
// §2). Its views (the era axis, the lineage, the object lab, the token
// coverage and group chooser, the Finder list rows) are Preact components in
// view.tsx, drawn synchronously with drawInto(). Two stay string markup: the
// token table is a grid of typing surfaces and the token panel's filter row
// holds the search field (IME ruling 2026-11-17); the window specimens are
// built by the shell, the frame-bar builder and Finder's own list view. Live preview is the theme
// application boundary: travel applies a preview without committing, and
// closing restores the committed Appearance.
//
// What stays classic, and why:
//   - the theme registry (window.AISystem6Theme), the appearance pipeline
//     (applyTheme) and the committed/preview boundary, because the desktop and
//     Control Panel own them;
//   - the authoring table (features/theme-authoring.js) and the icon painter,
//     because the lab reads them and never keeps a private copy;
//   - the window shell, the frame-bar builder, the full-screen button and
//     Finder's list/header builders, shared with every real window;
//   - the runtime application registration and the module's loaded flag
//     (features/theme-lab.js), because the lazy loader polls the flag.

import { Fragment, h } from "preact";
// The Lab's markup used to sit in index.html: 35,291 bytes of static window
// that every boot downloaded for a window most sessions never open, while the
// module and stylesheet were already lazy. It is built here instead, when the
// module loads, BEFORE anything below queries its own elements. Nothing eager refers
// to these ids -- checked against every module in appModulePaths and against
// the rest of index.html -- and dom-handles.js never sweeps them.
// The grow box is not built here; window.AISystem6WindowManager.openWindow() calls installGrowBoxes().
import { applyTheme, initSystemSelectControls, refreshSystemSelectControls } from "../../../../app.ts";
import { tr } from "../../../core/config.ts";
import { escapeHtml, html } from "../../../core/strings.ts";
import { hydrateSystemIcons, normalizeSystemIconId, systemIconSvg } from "../../../core/system-icons.ts";
import { renderFinderListHeader } from "../../../features/project-disk.ts";
import { drawInto } from "../../slot.ts";
import {
  type ThemeLabContextBoxProps,
  ThemeLabEraTimelineView,
  ThemeLabFinderRowCells,
  type ThemeLabIconProps,
  ThemeLabIconTileView,
  type ThemeLabInspectorAppearance,
  ThemeLabInspectorView,
  ThemeLabLineageView,
  ThemeLabLinesView,
  type ThemeLabObjectCardProps,
  ThemeLabObjectContextsView,
  ThemeLabObjectGridView,
  type ThemeLabObjectItemProps,
  ThemeLabOptionsView,
  ThemeLabTokenCoverageView,
  type ThemeLabZoomFigure,
} from "./view.tsx";

export function installThemeLabWindow(): void {
  if (typeof document === "undefined") return;
  if (!document.querySelector('[data-window="themeLab"]')) {
    window.AISystem6ApplicationShell?.createWindow({
      windowName: "themeLab",
      windowClass: "theme-lab-window",
      labelledBy: "theme-lab-title",
      titleKey: "theme_lab",
      title: "Theme Lab",
      statusClass: "compact-status-bar",
      statusHtml: `<span class="status-bar-leading" data-i18n="theme_lab_status">Shared control specimen</span>
          <span class="status-bar-context theme-lab-current-era" aria-live="polite">
            <strong data-theme-lab-appearance>System 6</strong>
            <span aria-hidden="true">·</span>
            <span data-theme-lab-font>Chicago</span>
            <span aria-hidden="true">·</span>
            <span><span data-theme-lab-font-size>12</span> pt</span>
          </span>
          <span class="status-bar-trailing" data-i18n="theme_lab_internal">Internal</span>`,
      paneClass: "theme-lab-pane",
      paneHtml: `
          <!-- The era bar is the spine: the same specimen set, six materials.
               It switches the live appearance in place and keeps the open tab,
               the inspected object, and the scroll position, so flipping eras
               reads as one board changing clothes. -->
          <div class="theme-lab-era-bar">
            <div class="theme-lab-era-switch" role="group" aria-label="Appearance" data-i18n-aria-label="appearance" data-theme-lab-era-switch></div>
            <p class="theme-lab-era-lineage" data-theme-lab-lineage aria-live="polite"></p>
          </div>

          <div class="system-tabs-sheet theme-lab-sheet-shell">
            <div class="system-tabs theme-lab-panel-tabs" role="tablist" aria-label="Theme Lab sections" data-i18n-aria-label="theme_lab_sections">
              <button class="system-tab is-active" id="theme-lab-tab-chrome" type="button" role="tab" aria-selected="true" aria-controls="theme-lab-panel-chrome" data-theme-lab-tab="chrome" data-i18n="theme_lab_tab_chrome">Chrome</button>
              <button class="system-tab" id="theme-lab-tab-objects" type="button" role="tab" aria-selected="false" aria-controls="theme-lab-panel-objects" data-theme-lab-tab="objects" data-i18n="theme_lab_tab_objects">Objects</button>
              <button class="system-tab" id="theme-lab-tab-surfaces" type="button" role="tab" aria-selected="false" aria-controls="theme-lab-panel-surfaces" data-theme-lab-tab="surfaces" data-i18n="theme_lab_tab_surfaces">Surfaces</button>
              <button class="system-tab" id="theme-lab-tab-tokens" type="button" role="tab" aria-selected="false" aria-controls="theme-lab-panel-tokens" data-theme-lab-tab="tokens" data-i18n="theme_lab_tab_tokens">Tokens</button>
            </div>

            <div class="system-tab-panel theme-lab-panel" id="theme-lab-panel-chrome" role="tabpanel" aria-labelledby="theme-lab-tab-chrome" data-theme-lab-panel="chrome">
              <section class="theme-lab-group theme-lab-controls" aria-labelledby="theme-lab-controls-title">
                <h3 id="theme-lab-controls-title" data-i18n="theme_lab_controls">Controls</h3>
                <div class="theme-lab-button-row">
                  <button class="btn" type="button" data-i18n="theme_lab_normal">Normal</button>
                  <button class="btn default" type="button" data-i18n="theme_lab_default">Default</button>
                  <button class="btn is-active theme-lab-press-demo" type="button" aria-pressed="true" data-i18n="theme_lab_pressed">Pressed</button>
                  <button class="btn theme-lab-focus-control" type="button" data-i18n="theme_lab_focused">Focused</button>
                  <button class="btn" type="button" disabled data-i18n="theme_lab_disabled">Disabled</button>
                </div>
                <div class="theme-lab-size-row" aria-label="Control size variants">
                  <span data-i18n="theme_lab_sizes">Sizes</span>
                  <button class="btn" type="button" data-i18n="theme_lab_regular">Regular</button>
                  <button class="btn theme-lab-size-small" type="button" data-i18n="theme_lab_small">Small</button>
                  <button class="btn theme-lab-size-mini" type="button" data-i18n="theme_lab_mini">Mini</button>
                </div>
                <div class="theme-lab-choice-matrix" aria-label="Choice control states">
                  <label class="field-row"><input type="checkbox" checked /><span data-i18n="theme_lab_checked">Checked</span></label>
                  <label class="field-row"><input type="checkbox" /><span data-i18n="theme_lab_unchecked">Unchecked</span></label>
                  <label class="field-row"><input type="radio" name="theme-lab-radio" checked /><span data-i18n="theme_lab_selected">Selected</span></label>
                  <label class="field-row"><input type="radio" name="theme-lab-disabled-radio" checked disabled /><span data-i18n="theme_lab_disabled">Disabled</span></label>
                  <label class="field-row theme-lab-era-choice-state"><input class="is-active" type="checkbox" checked /><span data-i18n="theme_lab_pressed">Pressed</span></label>
                  <label class="field-row theme-lab-era-choice-state"><input type="checkbox" checked disabled /><span data-i18n="theme_lab_disabled">Disabled</span></label>
                  <label class="field-row theme-lab-era-choice-state"><input type="radio" name="theme-lab-unselected-radio" /><span data-i18n="theme_lab_unchecked">Unchecked</span></label>
                  <label class="field-row theme-lab-era-choice-state"><input class="is-active" type="radio" name="theme-lab-active-radio" checked /><span data-i18n="theme_lab_pressed">Pressed</span></label>
                </div>
                <div class="theme-lab-form-grid">
                  <label><span data-i18n="theme_lab_text_field">Text field</span><input type="text" value="Macintosh" readonly /></label>
                  <label><span data-i18n="theme_lab_focused_field">Focused field</span><input class="theme-lab-focus-demo" type="text" value="Appearance" readonly /></label>
                  <label><span data-i18n="theme_lab_search">Search</span><input class="theme-lab-search" type="search" value="System" readonly /></label>
                  <label><span data-i18n="theme_lab_popup">Pop-up</span><span class="select-wrap theme-lab-color-popup"><select aria-label="Theme Lab pop-up"><option>Blue</option><option>Graphite</option></select></span></label>
                  <label><span data-i18n="theme_lab_disabled_field">Disabled field</span><input type="text" value="Unavailable" disabled /></label>
                  <label><span data-i18n="theme_lab_disabled_popup">Disabled pop-up</span><span class="select-wrap theme-lab-color-popup"><select aria-label="Disabled Theme Lab pop-up" disabled><option>Blue</option></select></span></label>
                </div>
                <!-- The shipping view switcher, exactly as a Finder window's
                     details bar carries it: two icon-only buttons, is-active on
                     the current view. The replica here had three text-labelled
                     segments, a control this product has never shipped. -->
                <div class="view-controls theme-lab-view-specimen" aria-label="View" data-i18n-aria-label="view_controls">
                  <button class="view-btn is-active" type="button" data-view="icon" aria-label="Icon view" data-i18n-aria-label="view_icon"></button>
                  <button class="view-btn" type="button" data-view="list" aria-label="List view" data-i18n-aria-label="view_list"></button>
                </div>
                <!-- The shipping tablist. Control Panel's section chooser is the
                     same control, and every era already dresses it through
                     --tab-* and --control-chooser-*; the replica that stood here
                     re-derived that wardrobe under its own token family. -->
                <div class="system-tabs-sheet theme-lab-tab-specimen">
                  <div class="system-tabs" role="tablist">
                    <button class="system-tab is-active" type="button" role="tab" aria-selected="true" data-i18n="theme_lab_tab_themes">Themes</button>
                    <button class="system-tab" type="button" role="tab" aria-selected="false" data-i18n="theme_lab_tab_fonts">Fonts</button>
                    <button class="system-tab" type="button" role="tab" aria-selected="false" data-i18n="theme_lab_tab_sound">Sound</button>
                  </div>
                  <div class="system-tab-panel" role="tabpanel"><span data-i18n="appearance">Appearance</span></div>
                </div>
                <!-- The shipping progress meter (rebuild flow, model/import/OCR
                     runs): one part, dressed by --progress-* tokens. Frozen at
                     a fixed fill since a still specimen has no real run. The
                     replica here had its own theme-lab-progress-* wardrobe. -->
                <p class="theme-lab-progress-row"><span data-i18n="theme_lab_progress">Progress</span><span class="progress-meter" role="progressbar" aria-valuemin="0" aria-valuemax="100" aria-valuenow="62" aria-label="Progress" data-i18n-aria-label="theme_lab_progress"><span></span></span></p>
              </section>

              <section class="theme-lab-group theme-lab-window-chrome" aria-labelledby="theme-lab-window-chrome-title">
                <h3 id="theme-lab-window-chrome-title" data-i18n="theme_lab_window_chrome">Window chrome</h3>
                  <!-- Two real windows, built by the shell that builds the
                       other seventy-one. Empty here because createTitleBar
                       returns an element; renderWindowChromeSpecimen fills it. -->
                  <div class="theme-lab-window-specimens" data-theme-lab-window-specimens></div>
                  <!-- A framed document window with more lines than it can
                       show. The scroll bars are the product's own: the frame
                       installer finds the scroller and fits real arrows, track
                       and thumb, so the specimen scrolls the way a window
                       scrolls. Filled by buildWindowChromeSpecimens. -->
                  <div class="theme-lab-scroll-specimen" data-theme-lab-scroll-specimen></div>
              </section>
            </div>

            <div class="system-tab-panel theme-lab-panel" id="theme-lab-panel-objects" role="tabpanel" aria-labelledby="theme-lab-tab-objects" data-theme-lab-panel="objects" hidden>
              <!-- One object lab for all six eras, and one way in. The full
                   semantic set is the inventory; the sixteen priority objects
                   are the tiles you can open, and the card below belongs to the
                   one you opened. The era supplies the art source and its own
                   background list; the states, the zoom ladder and the context
                   checks are identical, so two eras compare by flipping. -->
              <section class="theme-lab-group theme-lab-object-lab" data-theme-lab-object-lab aria-labelledby="theme-lab-object-lab-title">
                <h3 id="theme-lab-object-lab-title" data-i18n="theme_lab_objects">Priority objects</h3>
                <p class="theme-lab-object-intro" data-theme-lab-object-intro></p>
                <p class="theme-lab-object-evidence" data-theme-lab-object-evidence></p>
                <div class="theme-lab-object-key" data-theme-lab-object-key></div>
                <div class="theme-lab-icon-grid" data-theme-lab-icon-grid></div>
                <div class="theme-lab-object-grid" data-theme-lab-object-grid></div>
                <div class="theme-lab-object-inspector" data-theme-lab-object-inspector aria-live="polite"></div>
                <div class="theme-lab-object-contexts" data-theme-lab-object-contexts aria-label="Object context checks" data-i18n-aria-label="theme_lab_object_contexts"></div>
              </section>
            </div>

            <div class="system-tab-panel theme-lab-panel" id="theme-lab-panel-surfaces" role="tabpanel" aria-labelledby="theme-lab-tab-surfaces" data-theme-lab-panel="surfaces" hidden>
              <!-- Polish fidelity boards: measurable data-* specimens for the
                   eras that still (or recently) carried polishTodos. Pattern
                   ported from calm-desktop Theme Lab v211–v212; product CSS
                   tokens own the paint. -->
              <section class="theme-lab-group theme-lab-polish-boards" aria-labelledby="theme-lab-polish-title" data-theme-lab-polish-boards data-theme-lab-calm="quiet-focus">
                <h3 id="theme-lab-polish-title" data-i18n="theme_lab_polish">Polish boards</h3>
                <!-- v222 calm productized: quiet-focus / key-pair / vibrancy-depth /
                     gray-quiet / eraser are measurable here. Remaining polishTodos
                     stay honest — Theme Lab displays them; it does not clear the registry. -->
                <div class="theme-lab-polish-toolbar">
                  <label class="theme-lab-calm-field">
                    <span data-i18n="theme_lab_calm">Calm</span>
                    <span class="select-wrap"><select data-theme-lab-calm-select aria-label="Theme Lab calm">
                      <option value="quiet-focus" data-i18n="theme_lab_calm_quiet_focus">Quiet focus</option>
                      <option value="key-pair" data-i18n="theme_lab_calm_key_pair">Key-window pair</option>
                      <option value="vibrancy-depth" data-i18n="theme_lab_calm_vibrancy_depth">Vibrancy depth</option>
                      <option value="gray-quiet" data-i18n="theme_lab_calm_gray_quiet">Grey quiet</option>
                      <option value="eraser" data-i18n="theme_lab_calm_eraser">Edge eraser</option>
                    </select></span>
                  </label>
                  <p class="theme-lab-polish-pending" data-theme-lab-polish-pending aria-live="polite"></p>
                </div>
                <p class="theme-lab-polish-measures" data-theme-lab-polish-measures aria-live="polite"></p>
                <div class="theme-lab-polish-grid">
                  <div class="theme-lab-polish-board" data-theme-lab-polish="key-window-selection-surfaces">
                    <p class="theme-lab-polish-label">key-window</p>
                    <div class="theme-lab-keywin-pair">
                      <div class="window is-active theme-lab-polish-mini" data-theme-lab-keywin="key"><ul class="theme-lab-polish-list"><li class="is-selected">Selected</li><li>Idle</li></ul></div>
                      <div class="window theme-lab-polish-mini" data-theme-lab-keywin="inactive"><ul class="theme-lab-polish-list"><li class="is-selected">Selected</li><li>Idle</li></ul></div>
                    </div>
                  </div>
                  <div class="theme-lab-polish-board theme-lab-vibrancy-board" data-theme-lab-polish="vibrancy-sidebar-fidelity">
                    <p class="theme-lab-polish-label">vibrancy</p>
                    <div class="theme-lab-vibrancy-stage">
                      <div class="theme-lab-vibrancy-desk" aria-hidden="true"></div>
                      <aside class="theme-lab-sidebar theme-lab-polish-vibrancy" data-theme-lab-vibrancy="sidebar"><strong>Sidebar</strong></aside>
                      <div class="theme-lab-vibrancy-paper"><span data-i18n="theme_lab_vibrancy_paper">Paper first</span></div>
                    </div>
                  </div>
                  <div class="theme-lab-polish-board" data-theme-lab-polish="grayscale-depth-board">
                    <p class="theme-lab-polish-label">grey depth</p>
                    <div class="theme-lab-gray-steps" data-theme-lab-gray-board>
                      <span data-level="0">L0</span><span data-level="1">L1</span><span data-level="2">L2</span><span data-level="3">L3</span>
                    </div>
                  </div>
                  <div class="theme-lab-polish-board" data-theme-lab-polish="textured-painter-board">
                    <p class="theme-lab-polish-label">textured</p>
                    <div class="theme-lab-textured-pair">
                      <span class="theme-lab-textured-swatch is-brushed" data-theme-lab-metal="brushed"></span>
                      <span class="theme-lab-textured-swatch is-unified" data-theme-lab-metal="unified"></span>
                    </div>
                  </div>
                  <div class="theme-lab-polish-board" data-theme-lab-polish="icon-palette-verify">
                    <p class="theme-lab-polish-label">icon palette</p>
                    <div class="theme-lab-icon-palette" data-theme-lab-icon-palette>
                      <i data-swatch="0"></i><i data-swatch="1"></i><i data-swatch="2"></i><i data-swatch="3"></i>
                      <i data-swatch="4"></i><i data-swatch="5"></i><i data-swatch="6"></i><i data-swatch="7"></i>
                    </div>
                  </div>
                  <div class="theme-lab-polish-board" data-theme-lab-polish="pencil-line-content-safe">
                    <p class="theme-lab-polish-label">pencil safe</p>
                    <div class="theme-lab-pencil-safe" data-theme-lab-pencil="safe"><span>Readable line</span></div>
                  </div>
                  <div class="theme-lab-polish-board" data-theme-lab-polish="overlay-scrollbars-accept">
                    <p class="theme-lab-polish-label">overlay scroll</p>
                    <div class="theme-lab-overlay-scroll" data-theme-lab-overlay-scroll="accept"></div>
                  </div>
                  <div class="theme-lab-polish-board" data-theme-lab-polish="full-screen-accept">
                    <p class="theme-lab-polish-label">full-screen</p>
                    <button class="theme-lab-fullscreen-lamp" type="button" data-theme-lab-fullscreen="idle" aria-label="Full Screen"></button>
                  </div>
                </div>
              </section>
              <section class="theme-lab-group theme-lab-navigation" aria-labelledby="theme-lab-navigation-title">
                <h3 id="theme-lab-navigation-title"><span class="theme-lab-navigation-generic-label" data-i18n="theme_lab_navigation">Lists &amp; sidebar</span><span class="theme-lab-column-browser-label" data-i18n="theme_lab_column_browser">Column browser</span></h3>
                <div class="theme-lab-split-view theme-lab-generic-browser theme-lab-generic-fixture">
                  <nav class="theme-lab-sidebar" aria-label="Icon list">
                    <!-- 10.10 Applications source list: Favorites rows + a Devices
                         group. Three plain rows could not silhouette-match the
                         native eight-row capture; icons must paint (PNG tokens). -->
                    <button class="is-selected" type="button"><span class="sys-icon" data-system-icon="applications" aria-hidden="true"></span><span data-i18n="applications">Applications</span></button>
                    <button type="button"><span class="sys-icon" data-system-icon="document" aria-hidden="true"></span><span>Desktop</span></button>
                    <button type="button"><span class="sys-icon" data-system-icon="document" aria-hidden="true"></span><span data-i18n="documents">Documents</span></button>
                    <button type="button"><span class="sys-icon" data-system-icon="document" aria-hidden="true"></span><span>Downloads</span></button>
                    <strong class="theme-lab-sidebar-group">Devices</strong>
                    <button type="button"><span class="sys-icon" data-system-icon="startupDisk" aria-hidden="true"></span><span data-i18n="startup_disk">Startup Disk</span></button>
                    <button type="button"><span class="sys-icon" data-system-icon="trash" aria-hidden="true"></span><span data-i18n="trash">Trash</span></button>
                  </nav>
                  <!-- Finder's own list view (.finder-list / .finder-list-row),
                       posed with fixed rows via window.AISystem6FinderList.create()
                       (project-disk.js) -- the same adoption pattern as the
                       scroll specimen's window.AISystem6WindowFrameBar. The
                       replica here drew its own theme-lab-list-* rows and icon
                       a second time, in every era, and drifted from Finder's. -->
                  <div class="theme-lab-list-frame" data-theme-lab-list-specimen></div>
                </div>
                <div class="theme-lab-snow-source-list" aria-hidden="true" lang="en" translate="no">
                  <h4 class="theme-lab-snow-group" data-i18n="theme_lab_snow_devices">Devices</h4>
                  <button type="button"><span class="sys-icon" data-system-icon="startupDisk" aria-hidden="true"></span><span>Macintosh HD</span></button>
                  <h4 class="theme-lab-snow-group" data-i18n="theme_lab_snow_places">Places</h4>
                  <button type="button"><span class="sys-icon" data-system-icon="folder" aria-hidden="true"></span><span>Desktop</span></button>
                  <button class="is-selected" type="button"><span class="sys-icon" data-system-icon="folder" aria-hidden="true"></span><span>Documents</span></button>
                  <button type="button"><span class="sys-icon" data-system-icon="folder" aria-hidden="true"></span><span>Applications</span></button>
                  <button type="button"><span class="sys-icon" data-system-icon="document" aria-hidden="true"></span><span>Downloads</span></button>
                </div>
                <div class="theme-lab-split-view theme-lab-aqua-browser" aria-label="Aqua column browser" data-theme-lab-reference="guidebook.macosx102.open-dialog" lang="en" translate="no">
                  <div class="theme-lab-browser-column">
                    <nav class="theme-lab-sidebar" aria-label="Column one">
                      <button type="button"><span class="sys-icon" data-system-icon="applications" aria-hidden="true"></span><span>Desktop</span><span class="theme-lab-browser-disclosure" aria-hidden="true"></span></button>
                      <button class="is-selected" type="button" aria-current="true"><span class="sys-icon" data-system-icon="applications" aria-hidden="true"></span><span>Documents</span><span class="theme-lab-browser-disclosure" aria-hidden="true"></span></button>
                      <button type="button"><span class="sys-icon" data-system-icon="applications" aria-hidden="true"></span><span>Library</span><span class="theme-lab-browser-disclosure" aria-hidden="true"></span></button>
                      <button type="button"><span class="sys-icon" data-system-icon="applications" aria-hidden="true"></span><span>Movies</span><span class="theme-lab-browser-disclosure" aria-hidden="true"></span></button>
                      <button type="button"><span class="sys-icon" data-system-icon="applications" aria-hidden="true"></span><span>Music</span><span class="theme-lab-browser-disclosure" aria-hidden="true"></span></button>
                      <button type="button"><span class="sys-icon" data-system-icon="applications" aria-hidden="true"></span><span>Pictures</span><span class="theme-lab-browser-disclosure" aria-hidden="true"></span></button>
                      <button type="button"><span class="sys-icon" data-system-icon="applications" aria-hidden="true"></span><span>Public</span><span class="theme-lab-browser-disclosure" aria-hidden="true"></span></button>
                      <button type="button" disabled><span class="sys-icon" data-system-icon="document" aria-hidden="true"></span><span>Send Registration</span></button>
                      <button type="button"><span class="sys-icon" data-system-icon="applications" aria-hidden="true"></span><span>Sites</span><span class="theme-lab-browser-disclosure" aria-hidden="true"></span></button>
                    </nav>
                    <div class="theme-lab-browser-column-scrollbar" aria-hidden="true"><span class="theme-lab-browser-column-thumb is-active"></span><i class="is-decrement"></i><i class="is-increment"></i></div>
                  </div>
                  <div class="theme-lab-browser-column">
                    <div class="theme-lab-list-frame">
                      <div class="theme-lab-list" role="listbox" aria-label="Column two">
                        <button class="is-selected" type="button" role="option" aria-selected="true"><span class="theme-lab-list-icon" aria-hidden="true"></span><span>Acrobat User Data</span><span class="theme-lab-browser-disclosure" aria-hidden="true"></span></button>
                      </div>
                    </div>
                    <div class="theme-lab-browser-column-scrollbar is-inactive" aria-hidden="true"><i class="is-decrement"></i><i class="is-increment"></i></div>
                  </div>
                  <div class="theme-lab-browser-column">
                    <div class="theme-lab-list-frame"><div class="theme-lab-list" role="listbox" aria-label="Column three"></div></div>
                    <div class="theme-lab-browser-column-scrollbar is-inactive" aria-hidden="true"><i class="is-decrement"></i><i class="is-increment"></i></div>
                  </div>
                  <div class="theme-lab-browser-horizontal-scrollbar" aria-hidden="true"></div>
                </div>
                <div class="theme-lab-open-list-capture theme-lab-platinum-fixture"
                     data-theme-lab-reference="guidebook.macos90.open-file">
                  <div class="theme-lab-open-list-items" role="listbox" aria-label="Mac OS 9 Open list" lang="en" translate="no">
                    <button class="is-selected" type="button" role="option" aria-selected="true"><span class="theme-lab-open-list-icon is-dvd-player" aria-hidden="true"></span><span>Apple DVD Player</span></button>
                    <button type="button" role="option"><span class="theme-lab-open-list-icon is-video-player" aria-hidden="true"></span><span>Apple Video Player ƒ</span></button>
                    <button type="button" role="option"><span class="theme-lab-open-list-icon is-audio-player" aria-hidden="true"></span><span>AppleCD Audio Player ƒ</span></button>
                    <button type="button" role="option"><span class="theme-lab-open-list-icon is-quicktime" aria-hidden="true"></span><span>QuickTime</span></button>
                    <button type="button" role="option"><span class="theme-lab-open-list-icon is-security" aria-hidden="true"></span><span>Security</span></button>
                  </div>
                  <div class="theme-lab-open-scrollbar" aria-hidden="true">
                    <div class="theme-lab-open-scroll-track"></div>
                    <span class="theme-lab-open-scroll-button is-decrement"></span>
                    <span class="theme-lab-open-scroll-button is-increment"></span>
                  </div>
                </div>
              </section>

              <section class="theme-lab-group theme-lab-layered" aria-labelledby="theme-lab-layered-title">
                <h3 id="theme-lab-layered-title" data-i18n="theme_lab_layered">Menus &amp; layered surfaces</h3>
                <div class="theme-lab-layer-grid">
                  <!-- The shipping menu. Tracking is not a class in this
                       product: the real menu swaps three item tokens on hover,
                       so the specimen sets the same three on one row. -->
                  <div class="menu-popover theme-lab-menu-specimen" role="menu">
                    <button type="button" role="menuitem">Open… <span>⌘O</span></button>
                    <button type="button" role="menuitem" data-theme-lab-menu-state="tracking">Appearance</button>
                    <hr />
                    <button type="button" role="menuitem" disabled>Duplicate <span>⌘D</span></button>
                    <button type="button" role="menuitem">Close <span>⌘W</span></button>
                  </div>
                  <!-- The shipping balloon. It is the product's one temporary
                       explanatory surface, and each era names it differently:
                       Balloon Help in the classic lineage, a Help Tag from
                       Aqua on. The labels switch; the object does not. -->
                  <div class="balloon-help theme-lab-popover-specimen" role="tooltip"><b class="theme-lab-popover-generic-label" data-i18n="theme_lab_popover">Popover</b><b class="theme-lab-balloon-label" data-i18n="theme_lab_balloon_help">Balloon Help</b><b class="theme-lab-help-tag-label" data-i18n="theme_lab_help_tag">Help Tag</b><span data-i18n="theme_lab_popover_copy">A temporary system surface.</span></div>
                  <div class="theme-lab-menu-capture theme-lab-platinum-fixture"
                       data-theme-lab-reference="guidebook.macos90.apple-menu">
                    <div class="theme-lab-menu--platinum" role="menu" aria-label="Mac OS 9 Apple menu" lang="en" translate="no">
                      <button class="is-about" type="button" role="menuitem"><span>About This Computer</span></button>
                      <hr />
                      <button class="is-profiler" type="button" role="menuitem"><span class="theme-lab-platinum-menu-icon is-system-profiler" aria-hidden="true"></span><span>Apple System Profiler</span></button>
                      <button type="button" role="menuitem"><span class="theme-lab-platinum-menu-icon is-calculator" aria-hidden="true"></span><span>Calculator</span></button>
                      <button type="button" role="menuitem"><span class="theme-lab-platinum-menu-icon is-chooser" aria-hidden="true"></span><span>Chooser</span></button>
                      <button type="button" role="menuitem"><span class="theme-lab-platinum-menu-icon is-control-panels" aria-hidden="true"></span><span>Control Panels</span><i class="theme-lab-platinum-disclosure" aria-hidden="true"></i></button>
                      <button type="button" role="menuitem"><span class="theme-lab-platinum-menu-icon is-favorites" aria-hidden="true"></span><span>Favorites</span><i class="theme-lab-platinum-disclosure" aria-hidden="true"></i></button>
                      <button type="button" role="menuitem"><span class="theme-lab-platinum-menu-icon is-key-caps" aria-hidden="true"></span><span>Key Caps</span></button>
                      <button type="button" role="menuitem"><span class="theme-lab-platinum-menu-icon is-network-browser" aria-hidden="true"></span><span>Network Browser</span></button>
                      <button type="button" role="menuitem"><span class="theme-lab-platinum-menu-icon is-recent-applications" aria-hidden="true"></span><span>Recent Applications</span><i class="theme-lab-platinum-disclosure" aria-hidden="true"></i></button>
                      <button type="button" role="menuitem"><span class="theme-lab-platinum-menu-icon is-recent-documents" aria-hidden="true"></span><span>Recent Documents</span><i class="theme-lab-platinum-disclosure" aria-hidden="true"></i></button>
                      <button type="button" role="menuitem"><span class="theme-lab-platinum-menu-icon is-remote-access" aria-hidden="true"></span><span>Remote Access Status</span></button>
                      <button type="button" role="menuitem"><span class="theme-lab-platinum-menu-icon is-scrapbook" aria-hidden="true"></span><span>Scrapbook</span></button>
                      <button type="button" role="menuitem"><span class="theme-lab-platinum-menu-icon is-sherlock" aria-hidden="true"></span><span>Sherlock 2</span></button>
                      <button type="button" role="menuitem"><span class="theme-lab-platinum-menu-icon is-stickies" aria-hidden="true"></span><span>Stickies</span></button>
                    </div>
                  </div>
                  <!-- The shipping modal: same frame, same layout, same action
                       row as New Project Hard Disk and Erase Disk. The era
                       caution icon sits in the modal's own subject slot, which
                       is where a Finder operation puts the object it acts on. -->
                  <div class="finder-operation-modal theme-lab-dialog-specimen">
                    <div class="finder-operation-layout">
                      <aside class="finder-operation-subject">
                        <span class="theme-lab-alert-icon" aria-hidden="true"></span>
                        <b data-i18n="appearance">Appearance</b>
                      </aside>
                      <section class="finder-operation-body">
                        <h2 data-i18n="theme_lab_dialog">Dialog</h2>
                        <p class="finder-operation-lede" data-i18n="theme_lab_dialog_copy">Keep this appearance?</p>
                      </section>
                    </div>
                    <div class="button-row finder-operation-actions">
                      <button class="btn theme-lab-dialog-cancel" type="button" data-i18n="cancel">Cancel</button>
                      <button class="btn default" type="button" data-i18n="ok">OK</button>
                    </div>
                  </div>
                  <div class="theme-lab-about-capture theme-lab-platinum-fixture"
                       data-theme-lab-reference="guidebook.macos90.about-application">
                    <div class="theme-lab-dialog--platinum-about" role="dialog" aria-label="About Calculator" lang="en" translate="no">
                      <span class="theme-lab-calculator-icon" aria-hidden="true"></span>
                      <strong>Calculator</strong>
                      <button class="btn default" type="button">OK</button>
                    </div>
                  </div>
                  <div class="window theme-lab-sheet-specimen is-active" data-theme-lab-specimen="sheet-owner" data-theme-lab-reference="macosx102.finder-replace-sheet">
                    <div data-theme-lab-owner-titlebar></div>
                    <div class="theme-lab-sheet-owner-body" aria-hidden="true"></div>
                    <div class="theme-lab-sheet" role="dialog" aria-label="Attached sheet">
                      <span class="theme-lab-sheet-icon" aria-hidden="true"></span>
                      <div class="theme-lab-sheet-copy"><b class="theme-lab-sheet-generic-copy" data-i18n="theme_lab_sheet">Sheet</b><span class="theme-lab-sheet-generic-copy" data-i18n="theme_lab_sheet_copy">Attached to its owning window.</span><b class="theme-lab-sheet-aqua-copy" lang="en" translate="no">Preparing move to “Documents”</b><span class="theme-lab-sheet-aqua-copy" lang="en" translate="no">A file with the same name already exists.</span></div>
                      <div class="theme-lab-sheet-actions"><button class="btn theme-lab-sheet-generic-action" type="button" data-i18n="cancel">Cancel</button><button class="btn default theme-lab-sheet-generic-action" type="button" data-i18n="ok">OK</button><button class="btn theme-lab-sheet-aqua-action" type="button" lang="en" translate="no">Stop</button><button class="btn default theme-lab-sheet-aqua-action" type="button" lang="en" translate="no">Replace</button></div>
                    </div>
                  </div>
                </div>
              </section>

              <section class="theme-lab-group theme-lab-finder" aria-labelledby="theme-lab-finder-title">
                <h3 id="theme-lab-finder-title" data-i18n="theme_lab_finder">Finder surface</h3>
                <!-- A window from the 10.2 capture, wearing the product's own
                     title bar. The fixture reproduces the era's Finder body; its
                     chrome is the System window's, so Close stays at the leading
                     edge and Zoom at the trailing one in every era. -->
                <div class="window theme-lab-finder-window is-active" data-app="finder" data-theme-lab-specimen="finder-window" data-theme-lab-reference="guidebook.macosx102.finder">
                  <div data-theme-lab-finder-titlebar></div>
                  <div class="theme-lab-toolbar">
                    <button class="btn theme-lab-toolbar-back" type="button" data-i18n="theme_lab_back">Back</button>
                    <span class="theme-lab-separator" aria-hidden="true"></span>
                    <strong class="theme-lab-toolbar-location">Macintosh HD</strong>
                    <span class="theme-lab-toolbar-status" data-i18n="theme_lab_finder_status">10 items, 59.1 MB available</span>
                    <div class="theme-lab-toolbar-icon-strip" aria-label="Finder toolbar controls">
                      <button class="theme-lab-toolbar-icon-button" type="button"><span class="theme-lab-toolbar-round-icon is-back" aria-hidden="true"></span><small data-i18n="theme_lab_back">Back</small></button>
                      <button class="theme-lab-toolbar-icon-button" type="button"><span class="theme-lab-toolbar-round-icon is-forward" aria-hidden="true"></span><small>Forward</small></button>
                      <div class="theme-lab-toolbar-view-control"><span class="theme-lab-toolbar-view-buttons" aria-hidden="true"><i class="theme-lab-view-icon is-icon"></i><i class="theme-lab-view-icon is-list"></i><i class="theme-lab-view-icon is-columns"></i></span><small>View</small></div>
                      <span class="theme-lab-toolbar-era-separator" aria-hidden="true"></span>
                      <button class="theme-lab-toolbar-icon-button" type="button"><span class="theme-lab-toolbar-role-icon is-computer" aria-hidden="true"></span><small>Computer</small></button>
                      <button class="theme-lab-toolbar-icon-button" type="button"><span class="theme-lab-toolbar-role-icon is-home" aria-hidden="true"></span><small>Home</small></button>
                      <button class="theme-lab-toolbar-icon-button" type="button"><span class="theme-lab-toolbar-role-icon is-favorites" aria-hidden="true"></span><small>Favorites</small></button>
                      <button class="theme-lab-toolbar-icon-button" type="button"><span class="theme-lab-toolbar-role-icon is-applications" aria-hidden="true"></span><small>Applications</small></button>
                    </div>
                    <label class="theme-lab-toolbar-search"><input type="search" value="" placeholder="Search" aria-label="Finder search" /><small>Search</small></label>
                  </div>
                  <div class="theme-lab-snow-toolbar" aria-hidden="true" lang="en" translate="no">
                    <strong class="theme-lab-snow-title">Macintosh HD</strong>
                    <div class="theme-lab-snow-nav">
                      <button class="theme-lab-snow-droplet is-back" type="button" aria-label="Back"></button>
                      <button class="theme-lab-snow-droplet is-forward" type="button" aria-label="Forward"></button>
                    </div>
                    <div class="theme-lab-snow-view-controls" role="group" aria-label="View controls">
                      <button class="is-selected" type="button" aria-label="Icon view"><span class="theme-lab-view-icon is-icon" aria-hidden="true"></span></button>
                      <button type="button" aria-label="List view"><span class="theme-lab-view-icon is-list" aria-hidden="true"></span></button>
                      <button type="button" aria-label="Column view"><span class="theme-lab-view-icon is-columns" aria-hidden="true"></span></button>
                      <button type="button" aria-label="Cover Flow view"><span class="theme-lab-view-icon is-cover" aria-hidden="true"></span></button>
                    </div>
                    <button class="theme-lab-snow-action" type="button" aria-label="Action menu"></button>
                    <label class="theme-lab-snow-search"><input type="search" placeholder="Search" aria-label="Finder search" /></label>
                  </div>
                  <div class="theme-lab-finder-status-strip" aria-hidden="true" lang="en" translate="no"><span>2 items</span></div>
                  <div class="theme-lab-finder-surface">
                    <button class="finder-item is-selected" type="button"><span class="sys-icon sys-icon-desktop" data-system-icon="startupDisk" aria-hidden="true"></span><span>Macintosh HD</span></button>
                    <button class="finder-item" type="button"><span class="sys-icon sys-icon-desktop" data-system-icon="folder" aria-hidden="true"></span><span>System Folder</span></button>
                    <button class="finder-item theme-lab-finder-era-extra" type="button"><span class="sys-icon sys-icon-desktop" data-system-icon="folder" aria-hidden="true"></span><span>Applications</span></button>
                    <button class="finder-item theme-lab-finder-era-extra" type="button"><span class="sys-icon sys-icon-desktop" data-system-icon="folder" aria-hidden="true"></span><span>Documents</span></button>
                    <button class="finder-item theme-lab-finder-era-extra" type="button"><span class="sys-icon sys-icon-desktop" data-system-icon="folder" aria-hidden="true"></span><span>Utilities</span></button>
                    <button class="finder-item theme-lab-finder-era-extra" type="button"><span class="sys-icon sys-icon-desktop" data-system-icon="document" aria-hidden="true"></span><span>Read Me</span></button>
                    <div class="theme-lab-finder-rows">
                      <div class="is-selected"><span class="sys-icon" data-system-icon="finderApp" aria-hidden="true"></span><span>Finder</span><small>Application</small></div>
                      <div><span class="sys-icon" data-system-icon="document" aria-hidden="true"></span><span>Read Me</span><small>Document</small></div>
                    </div>
                  </div>
                </div>
              </section>
            </div>

            <div class="system-tab-panel theme-lab-panel" id="theme-lab-panel-tokens" role="tabpanel" aria-labelledby="theme-lab-tab-tokens" data-theme-lab-panel="tokens" hidden>
              <!-- The authoring surface. Rows come from the live CSSOM, not a
                   copied list, so the delta shown is the delta that ships. An
                   edit sets the custom property on <body>, which repaints the
                   whole desktop, and the result leaves as pasteable CSS; the
                   Lab never writes a stylesheet or persists an experiment. -->

            </div>
          </div>`,
    });
  }
  // The exact names the classic module published when it evaluated. The
  // specimen builder is the product's Finder list, exposed for the Lab to
  // adopt; the internals are the pure authoring kernel the contracts run.
  Object.assign(window, {
    AISystem6FinderList: finderList,
    AISystem6ThemeLabInternals: Object.freeze(themeLabInternals),
    AISystem6ThemeLab: Object.freeze(themeLabWindow),
  });
}

// Internal Appearance workbench. Three jobs, in this order:
//   1. show one specimen set in whichever era is on screen,
//   2. say what that era overrides and what it inherits,
//   3. hand back an exact pasteable CSS delta and show the shared shell that
//      lets a new app inherit every mature Appearance automatically.
//
// Everything era-specific is data in this file. There is one object lab, one
// context list, and one token table; an era supplies art tiers, appearance
// variants, and the stylesheet that owns its delta. When two eras look
// different here it is because their tokens differ, never because the lab
// drew them a different board.

// The sixteen priority objects, in the order the icon lineage audit reviews
// them. tooling/build-icon-lineage-audit.mjs holds the same list for the
// offline boards; keep their order. Three newer applications follow them.
const OBJECTS = Object.freeze([
  ["finderApp", "Finder / System"],
  ["multiFinderApp", "MultiFinder"],
  ["folder", "Folder"],
  ["hardDisk", "Hard Disk"],
  ["trash", "Trash"],
  ["document", "Generic Document"],
  ["fileFloppy", "Floppy Disk"],
  ["projectDisk", "Project Disk"],
  ["projectDisc", "Project CD"],
  ["searcher", "Searcher"],
  ["teachText", "TeachText"],
  ["scrapbook", "Scrapbook"],
  ["assistant", "ClioTalk"],
  ["controlPanel", "Control / Settings"],
  ["reviewDesk", "Review Desk"],
  ["docMap", "DocMap"],
  ["rootline", "Rootline"],
  ["joyride", "Joyride"],
  ["mingwen", "Plaintext"],
  ["clioWrite", "ClioWrite"],
  ["typecycle", "Typecycle"],
  ["imagePromptStudio", "Image Prompt Studio"],
  ["lightroom", "Text Lightroom"],
  ["micropolis", "Micropolis"],
  ["openttd", "OpenTTD"],
  ["doom", "DOOM"],
  ["bonsaiCity", "Bonsai City"],
  ["clioPaint", "ClioPaint"],
  ["clioProject", "ClioProject"],
  ["oneMoreTune", "One More Tune"],
] as const);
type ThemeLabObjectEntry = (typeof OBJECTS)[number];
type ThemeLabObjectId = ThemeLabObjectEntry[0];
type ThemeLabProvenanceClass = "A" | "B" | "C";

interface ThemeLabProvenanceMap {
  fallback: ThemeLabProvenanceClass;
  readonly [themeId: string]: ThemeLabProvenanceClass;
}

type ThemeLabProvenanceEntry = ThemeLabProvenanceClass | ThemeLabProvenanceMap;

/** Minimal theme reference accepted by pure token-indexing helpers and tests. */
interface ThemeLabThemeRef {
  readonly id: string;
}

/** Canonical stylesheet and selector home for an appearance's token delta. */
interface ThemeLabTokenHome {
  readonly file: string;
  readonly selector: string;
}

/** Authored icon tier and zoom ladder metadata from features/theme-authoring.js. */
interface ThemeLabArtDescriptor {
  readonly dir: string;
  readonly ext: string;
  readonly tiers: readonly number[];
  readonly ordinary: number;
  readonly compact: number;
  readonly large: number;
  readonly zoom: readonly (readonly [number, number])[];
  readonly appearances: readonly string[];
  readonly variant?: string;
}

/** Per-appearance authoring descriptor returned by window.AISystem6ThemeAuthoring. */
interface ThemeLabAuthoringDescriptor {
  readonly tokenHome: ThemeLabTokenHome;
  readonly art: ThemeLabArtDescriptor;
}

interface ThemeLabAuthoringRegistry {
  readonly ids?: readonly string[];
  get(themeId?: string): ThemeLabAuthoringDescriptor | undefined;
}

/** Options forwarded to the shared runtime system-icon SVG painter. */
type ThemeLabSystemIconOptions = {
  size?: string;
  className?: string;
  sourceSize?: number;
  platinumSourceSize?: number;
  modernSourceSize?: number;
  displaySize?: number;
};

/** Pose options for an object specimen item on the grid or context boards. */
interface ThemeLabObjectItemOptions {
  tier?: number;
  display?: number;
  selected?: boolean;
  className?: string;
}

type ThemeLabWindowState = "active" | "inactive";

/** Specimen row shape consumed by AISystem6FinderList.create(). */
type ThemeLabFinderListRow = {
  iconId: string;
  name: string;
  kind: string;
  meta: string;
  modified?: string;
  selected?: boolean;
};

interface ThemeLabFinderListApi {
  create(rows: readonly ThemeLabFinderListRow[]): HTMLElement;
}

/** One appearance positioned along the proportional release-year timeline. */
interface ThemeLabTimelineStop {
  theme: ThemeLabTheme;
  t: number;
}

interface ThemeLabStyleDeclarationLike {
  readonly length: number;
  item(index: number): string;
  getPropertyValue(property: string): string;
}

interface ThemeLabCssRuleLike {
  readonly cssText?: string;
  readonly selectorText?: string;
  readonly style?: ThemeLabStyleDeclarationLike;
  readonly cssRules?: ArrayLike<ThemeLabCssRuleLike> | Iterable<ThemeLabCssRuleLike>;
  readonly conditionText?: string;
  readonly media?: { readonly mediaText?: string };
}

interface ThemeLabStyleSheetLike {
  readonly href?: string | null;
  readonly cssRules?: ArrayLike<ThemeLabCssRuleLike> | Iterable<ThemeLabCssRuleLike>;
}

type ThemeLabSourceFileResolver = (themeId: string) => string;

interface ThemeLabWalkContext {
  file: string;
  conditions: string[];
}

/** Parsed selector classification distinguishing global roots from contextual rules. */
interface ThemeLabSelectorScope {
  selector: string;
  themeIds: string[];
  global: boolean;
  contextual: boolean;
}

/** One CSS custom property declaration extracted from the live CSSOM. */
interface ThemeLabTokenEntry {
  readonly name: string;
  readonly value: string;
  readonly themeId: string;
  readonly selector: string;
  readonly file: string;
  readonly global: boolean;
  readonly contextual: boolean;
  readonly conditional: boolean;
  readonly conditions: readonly string[];
}

type ThemeLabTokenMap = Map<string, ThemeLabTokenEntry>;

/** Live CSSOM token index separated into base defaults, era deltas, contextual, and conditional rules. */
interface ThemeLabTokenIndex {
  readonly base: ThemeLabTokenMap;
  readonly eras: Map<string, ThemeLabTokenMap>;
  readonly entries: readonly ThemeLabTokenEntry[];
  readonly contextual: readonly ThemeLabTokenEntry[];
  readonly conditional: readonly ThemeLabTokenEntry[];
}

/** One row displayed in the token workbench table. */
interface ThemeLabTokenRow {
  key: string;
  name: string;
  group: string;
  baseValue: string;
  eraValue: string;
  overridden: boolean;
  editable: boolean;
  contextual: boolean;
  conditional: boolean;
  selector: string;
  file: string;
  conditions?: readonly string[];
}

interface ThemeLabTokenGroupChoice {
  named: [string, number][];
  smallCount: number;
}

interface ThemeLabTokenFilterValues {
  group: string;
  scope: string;
  search: string;
}

interface ThemeLabMissingToken {
  name: string;
  group: string;
  setBy: string[];
}

interface ThemeLabEraTokenCoverage {
  ownedCount: number;
  mineCount: number;
  inheritedCount: number;
  missing: ThemeLabMissingToken[];
}

interface ThemeLabSelectionSample {
  backgroundColor: string;
  color: string;
}

interface ThemeLabGrayStepSample {
  level: string;
  backgroundColor: string;
}

/** Computed-style telemetry recorded on the polish fidelity boards. */
interface ThemeLabPolishMeasures {
  calm: string;
  keyWindow: {
    activeBackground: string;
    activeColor: string;
    inactiveBackground: string;
    inactiveColor: string;
    distinct: boolean;
  };
  vibrancy: {
    backdropFilter: string;
    backgroundColor: string;
  };
  painter: {
    blurPx: string;
    blur: string;
    windowRadius: string;
    windowBackdropFilter: string;
    primaryCount: number;
    defaultCount: number;
  };
  grayscale: ThemeLabGrayStepSample[];
}

type VendorBackdropStyle = CSSStyleDeclaration & {
  readonly webkitBackdropFilter?: string;
};

const OBJECT_IDS: ReadonlySet<string> = new Set(OBJECTS.map(([id]) => id));
const OBJECT_LABELS = Object.fromEntries(OBJECTS) as Record<ThemeLabObjectId, string>;

const isObjectId = (value: string | undefined): value is ThemeLabObjectId => Boolean(value && OBJECT_IDS.has(value));

// Provenance from docs/ICON-LINEAGE-AUDIT.md → "Provenance classes". A is a
// native prototype reconstruction, B a period analog adaptation, C an
// original period-plausible design. Three objects change class along the
// lineage; an object entry may therefore be a per-era map with a fallback.
const PROVENANCE: Readonly<Record<string, ThemeLabProvenanceEntry>> = Object.freeze({
  finderApp: "A",
  multiFinderApp: "C",
  folder: "A",
  hardDisk: "A",
  trash: "A",
  document: "A",
  fileFloppy: "B",
  projectDisk: "B",
  projectDisc: "B",
  searcher: "B",
  teachText: "B",
  scrapbook: Object.freeze({ classic: "A", fallback: "B" }),
  assistant: Object.freeze({ classic: "C", fallback: "B" }),
  controlPanel: "A",
  reviewDesk: Object.freeze({ platinum: "C", fallback: "B" }),
  docMap: "C",
});

// Appearance authoring data lives in theme-authoring.js, which loads with
// the Lab rather than at boot, and the icon vocabulary belongs to the
// painter. Theme Lab reads both; it never keeps a private list that can
// silently drift from what the desktop ships.
const authoringRegistry = (): ThemeLabAuthoringRegistry | undefined =>
  window.AISystem6ThemeAuthoring as ThemeLabAuthoringRegistry | undefined;
const authoringOf = (theme: ThemeLabThemeRef | null | undefined): ThemeLabAuthoringDescriptor | undefined =>
  authoringRegistry()?.get(theme?.id);
const appearanceIconIds = (): readonly string[] => window.AISystem6SystemIcons?.ids || [];

const PANELS = Object.freeze(["chrome", "objects", "surfaces", "tokens"] as const);
type ThemeLabPanelId = (typeof PANELS)[number];
const isPanelId = (value: string | undefined): value is ThemeLabPanelId =>
  value !== undefined && (PANELS as readonly string[]).includes(value);

const TOKEN_ROW_LIMIT = 240;
// A group needs this many tokens to earn its own entry in the chooser;
// everything below it collects under "Other" so the list stays readable.
const TOKEN_GROUP_FLOOR = 6;
// Product calm modes ported from calm-desktop Theme Lab v222. Specimens only;
// they never clear theme-registry polishTodos.
const CALM_MODES = Object.freeze(["quiet-focus", "key-pair", "vibrancy-depth", "gray-quiet", "eraser"] as const);
type ThemeLabCalmMode = (typeof CALM_MODES)[number];

let activePanel: ThemeLabPanelId = "chrome";
let inspectedObjectId: string = OBJECTS[0][0];
// Tokens the user is trying out this session, name -> value. They live on
// body's inline style and never reach storage or a stylesheet.
const draftTokens = new Map<string, string>();
let tokenIndex: ThemeLabTokenIndex | null = null;
let lastRenderedThemeId: string | null = null;
let sessionOpen = false;
let calmMode: ThemeLabCalmMode = "quiet-focus";
// Until the user picks a scope, the Lab picks the one that has rows: an era
// with a delta opens on its delta, and System 6 — which is the baseline and
// overrides nothing — opens on the whole table instead of on an empty box.
let tokenScopeChosen = false;
// Template §4: a field mid-composition is never rewritten or replaced. A
// repaint that would replace it is held (`heldRepaint`) and runs once the
// field loses focus.
let composing = false;
let heldRepaint: "table" | "panel" | null = null;
const composingIn = (host: Element | null | undefined): boolean =>
  composing && !!host && !!document.activeElement && host.contains(document.activeElement);

// The desk's own declaration of window.AISystem6Theme is open-ended; the era
// record the lab reads (year, family, recipe chain) is ThemeLabThemeRegistry.
const themeRegistry = (): (ThemeLabThemeRegistry & typeof window.AISystem6Theme) | undefined =>
  window.AISystem6Theme as ThemeLabThemeRegistry & typeof window.AISystem6Theme;

const lab = (): HTMLElement | null => document.querySelector<HTMLElement>('[data-window="themeLab"]');
const currentTheme = (): ThemeLabTheme | undefined => themeRegistry()?.getTheme?.();

const eventTargetElement = (event: Event): Element | null => {
  const target = event.target as { closest?: unknown } | null;
  return target && typeof target.closest === "function" ? (target as Element) : null;
};

function provenanceOf(id: string, themeId: string): ThemeLabProvenanceClass {
  const entry = PROVENANCE[id];
  if (!entry) return "C";
  if (typeof entry === "string") return entry;
  return entry[themeId] ?? entry.fallback;
}

function artOf(themeId?: string, _id?: string): ThemeLabArtDescriptor | undefined {
  const theme = themeRegistry()?.getTheme?.(themeId);
  return authoringOf(theme)?.art || authoringOf(themeRegistry()?.getTheme?.("classic"))?.art;
}

// One source-file path for one authored tier. `art.variant` is the appearance
// suffix; only Liquid Glass has one.
function stampedAssetPath(path: string): string {
  const build = window.AISystem6Config?.getAppBuildInfo?.().build;
  return build ? `${path}?v=${encodeURIComponent(build)}` : path;
}

function assetPath(art: ThemeLabArtDescriptor, id: string, tier: number, appearance?: string): string {
  const suffix = art.variant ? `-${appearance || "default"}` : "";
  return stampedAssetPath(`assets/themes/${art.dir}/icons/${id}-${tier}${suffix}.${art.ext}`);
}

// The state grid paints through the real runtime painter, so what the lab
// shows is what the desktop ships. Only the inspector reaches for a file.
// The display size arrives as a class from a fixed set, so no cell needs an
// inline style and the stylesheet keeps every measurement.
//
// Every source size is named on purpose, which overrides the shared painter's
// device-ratio rule. That is the specimen contract, not an oversight: a state
// cell shows the authored tier it is labelled with, and Retina doubles those
// exact pixels rather than substituting a larger tier
// (theme-lab-icon-sharpness). The cell box must equal the tier for that to
// read; where it does not, the cell resamples a source it never asked for.
// What renderSystemIcon(id, options) writes, as the icon view's props: the
// span's id, size and extra class, and the painter's SVG for inside it.
function systemIconProps(iconId: string, options: ThemeLabSystemIconOptions): ThemeLabIconProps {
  const id = normalizeSystemIconId(iconId);
  return {
    id,
    size: String(options.size || "mini"),
    className: String(options.className || ""),
    svg: systemIconSvg(id, options),
  };
}

function runtimeIcon(id: string, tier: number, displaySize: number): ThemeLabIconProps {
  return systemIconProps(id, {
    size: "object-lab",
    className: `theme-lab-object-px-${displaySize}`,
    sourceSize: tier <= 16 ? 16 : 32,
    platinumSourceSize: tier <= 16 ? 16 : tier >= 42 ? 42 : 32,
    modernSourceSize: tier <= 16 ? 16 : tier <= 32 ? 32 : tier <= 64 ? 64 : 128,
    displaySize,
  });
}

function objectItem(
  id: string,
  label: string,
  { tier = 32, display = tier, selected = false, className = "" }: ThemeLabObjectItemOptions = {},
): ThemeLabObjectItemProps {
  const classes = ["finder-item", "theme-lab-object-item"];
  if (selected) classes.push("is-selected");
  if (className) classes.push(className);
  return { classes: classes.join(" "), icon: runtimeIcon(id, tier, display), label: String(label ?? "") };
}

// The window chrome specimen is a pair of real windows.
//
// It used to be a hand-drawn `.theme-lab-mini-window` carrying three lamps in
// a row, including a Minimize this product has never had -- the System window
// puts Close at the leading edge and Zoom and WindowShade at the trailing
// one, and the traffic-light eras keep that split on purpose
// (window-frame.test.mjs holds each era to it). Fifty-six --theme-lab-mini-*
// tokens existed only to re-derive, era by era, what `.window` and
// `.title-bar` already paint.
//
// A specimen is not a managed window: no data-window, so window.AISystem6WindowManager.getWindow cannot
// return it, the chrome wiring is never handed it, and its controls stay
// inert while still painting their real hover, focus and active states. The
// Lab supplies position and size and nothing else; material belongs to the
// era.
function windowChromeSpecimen(state: ThemeLabWindowState, titleKey: string, fallbackTitle: string): HTMLDivElement {
  const shell = window.AISystem6ApplicationShell as ThemeLabApplicationShell & typeof window.AISystem6ApplicationShell;
  const specimen = document.createElement("div");
  specimen.className = state === "active" ? "window is-active" : "window";
  specimen.dataset.themeLabSpecimen = `window-${state}`;
  specimen.append(shell.createTitleBar({ titleKey, title: fallbackTitle }));
  const pane = document.createElement("div");
  pane.className = "window-pane";
  specimen.append(pane);
  return specimen;
}

// A framed document window showing the era's own scroll bar: the arrows,
// dithered track and thumb come from the window frame's own builder, so an
// era dresses them exactly once, in the rules real windows already use. The
// replica this replaces had its own track, thumb and arrow classes, and every
// era had to paint that second set.
//
// The bar is placed, not driven. A specimen cannot host the live scroller --
// a window finds its scroller by descendant query, so a nested one is adopted
// by the window the Lab lives in. The thumb reports a fixed position instead,
// which is what a still specimen should show.
function scrollSpecimen(): HTMLDivElement {
  const specimen = document.createElement("div");
  specimen.className = "window is-active";
  specimen.dataset.themeLabSpecimen = "scroller";
  const pane = document.createElement("div");
  pane.className = "window-pane";
  for (const entry of themeRegistry()?.themes || []) {
    const line = document.createElement("p");
    line.textContent = String(entry.label || "");
    pane.append(line);
  }
  specimen.append(pane);
  const frameBar = window.AISystem6WindowFrameBar?.create("vertical");
  if (frameBar) {
    // Posed, since a still specimen has no scroll position: a little over
    // two thirds of the track, near the top, which is what a window showing
    // most of a short document looks like.
    frameBar.thumb.style.setProperty("--frame-thumb-size", "70%");
    frameBar.thumb.style.setProperty("--frame-thumb-position", "6px");
    specimen.append(frameBar.bar);
  }
  return specimen;
}

// A still specimen for Theme Lab: the same .finder-list header/row markup
// Finder's own list view builds above, posed with fixed rows instead of a
// live project. Mirrors window.AISystem6WindowFrameBar.create() -- a real
// part exposed for the Lab to adopt, not a second implementation of it.
const finderList: ThemeLabFinderListApi = {
  create(rows: readonly ThemeLabFinderListRow[]): HTMLElement {
    const list = document.createElement("div");
    list.className = "finder-list";
    list.append(renderFinderListHeader("themeLabSpecimen", "name", { interactive: false }));
    for (const entry of rows) {
      const row = document.createElement("div");
      row.className = `finder-list-row${entry.selected ? " is-selected" : ""}`;
      // String(x ?? "") is the old html`` interpolation rule: a missing cell
      // (no row has `modified`) paints nothing.
      drawInto(
        row,
        "themeLab:finder-list-row",
        h(ThemeLabFinderRowCells, {
          icon: systemIconProps(entry.iconId, { size: "list" }),
          name: String(entry.name ?? ""),
          kind: String(entry.kind ?? ""),
          meta: String(entry.meta ?? ""),
          modified: String(entry.modified ?? ""),
        }),
      );
      list.append(row);
    }
    return list;
  },
};

// Fixed rows, not a real folder -- a still specimen has no project to list,
// so it poses the same three kinds a Finder window's list view already
// shows (a folder, a draft, a reference).
function buildFinderListSpecimen(win: HTMLElement): void {
  const host = win.querySelector("[data-theme-lab-list-specimen]");
  if (!host || host.childElementCount) return;
  const listApi = window.AISystem6FinderList as ThemeLabFinderListApi | undefined;
  const list = listApi?.create([
    { iconId: "folder", name: "Section Drafts", kind: "Folder", meta: "3 items", selected: false },
    { iconId: "document", name: "Opening beat", kind: "Draft", meta: "412 words", selected: true },
    { iconId: "documents", name: "Interview notes", kind: "Reference", meta: "1.2 KB", selected: false },
  ]);
  if (list) host.append(list);
}

function buildWindowChromeSpecimens(win: HTMLElement): void {
  const host = win.querySelector("[data-theme-lab-window-specimens]");
  if (host && !host.childElementCount) {
    host.append(
      windowChromeSpecimen("active", "theme_lab_active_window", "Active Window"),
      windowChromeSpecimen("inactive", "theme_lab_inactive_window", "Inactive Window"),
    );
    // Built after the boot language sweep, exactly like a lazy window's markup.
    window.AISystem6TranslateWithin?.(host);
  }
  const scrollHost = win.querySelector("[data-theme-lab-scroll-specimen]");
  if (scrollHost && !scrollHost.childElementCount) scrollHost.append(scrollSpecimen());

  // The two historical fixtures that own a window: the 10.2 Finder capture and
  // the window a sheet hangs from. The body each reproduces is the era's; the
  // chrome is the product's, so neither draws a title bar of its own any more.
  const shell = window.AISystem6ApplicationShell as ThemeLabApplicationShell & typeof window.AISystem6ApplicationShell;
  const titleBarSpecs: ReadonlyArray<readonly [string, string, string | null]> = [
    ["[data-theme-lab-finder-titlebar]", "Jim McKintie's Computer", null],
    ["[data-theme-lab-owner-titlebar]", "Appearance", "appearance"],
  ];
  for (const [selector, title, key] of titleBarSpecs) {
    const barHost = win.querySelector(selector);
    if (!barHost || barHost.childElementCount) continue;
    const bar = shell.createTitleBar(key ? { title, titleKey: key } : { title });
    if (!key) {
      const heading = bar.querySelector("h2") as HTMLHeadingElement | null;
      if (heading) {
        heading.lang = "en";
        heading.translate = false;
      }
    }
    barHost.replaceWith(bar);
  }
  // Lion's full-screen button rides the Finder fixture's bar as on a real
  // window; every other era removes it again.
  window.AISystem6WindowFullscreen?.syncSpecimenButton?.(win.querySelector(".theme-lab-finder-window > .title-bar"));
  // Every fixture that reproduces a pinned native capture says so on the
  // board. These are not replicas of product components -- three lamps in a
  // row is true of the window they reproduce -- and a reader who cannot tell
  // them from the specimens beside them will read one as the other.
  for (const fixture of win.querySelectorAll<HTMLElement>("[data-theme-lab-reference]")) {
    if (fixture.previousElementSibling?.classList.contains("theme-lab-fixture-note")) continue;
    const note = document.createElement("p");
    note.className = "theme-lab-fixture-note";
    note.dataset.i18n = "theme_lab_fixture_note";
    note.textContent = "Historical reference fixture — reproduces a pinned capture, not a product component.";
    const source = document.createElement("code");
    source.textContent = fixture.dataset.themeLabReference ?? "";
    note.append(" ", source);
    fixture.before(note);
  }

  window.AISystem6TranslateWithin?.(win);
}

// --------------------------------------------------------------- timeline --

// The six appearances are a chronology, so the switch is an axis rather than
// six equal buttons: ticks sit at their true distance in years, which is what
// makes dragging read as travel instead of as picking from a list. The same
// geometry the public page uses (site/js/dissolve.js), on the same years.
//
// This rail is the lab's own chrome, not a specimen. It makes no historical
// claim, which is why it may use a native range: that keeps the keyboard and
// screen-reader behaviour real instead of reinvented.
const eraStops = (): ThemeLabTimelineStop[] => {
  const themes = themeRegistry()?.themes || [];
  if (!themes.length) return [];
  const years = themes.map((entry) => entry.year);
  const first = Math.min(...years);
  const last = Math.max(...years);
  const span = last - first || 1;
  return themes.map((entry) => ({ theme: entry, t: (entry.year - first) / span }));
};

function nearestStop(position: number): ThemeLabTimelineStop | undefined {
  const stops = eraStops();
  const first = stops[0];
  if (!first) return undefined;
  return stops.reduce(
    (closest, stop) => (Math.abs(stop.t - position) < Math.abs(closest.t - position) ? stop : closest),
    first,
  );
}

function renderEraTimeline(theme: ThemeLabTheme): void {
  const host = lab()?.querySelector<HTMLElement>("[data-theme-lab-era-switch]");
  if (!host) return;
  const stops = eraStops();
  const active = stops.find((stop) => stop.theme.id === theme.id) || stops[0];
  if (host.dataset.built !== "true") {
    host.dataset.built = "true";
    drawInto(
      host,
      "themeLab:era-timeline",
      h(ThemeLabEraTimelineView, {
        label: String(tr("theme_lab_timeline")),
        stops: stops.map((stop) => ({
          id: String(stop.theme.id ?? ""),
          t: stop.t,
          year: String(stop.theme.year ?? ""),
        })),
      }),
    );
  }
  const range = host.querySelector<HTMLInputElement>("[data-theme-lab-era-range]");
  if (range && active) {
    if (document.activeElement !== range) range.value = String(Math.round(active.t * 1000));
    range.style.setProperty("--theme-lab-era-t", String(active.t));
    range.setAttribute("aria-valuetext", tr("theme_lab_timeline_value", active.theme.year, tr(active.theme.labelKey)));
  }
  for (const tick of host.querySelectorAll<HTMLElement>("[data-theme-lab-era]")) {
    const current = tick.dataset.themeLabEra === theme.id;
    tick.classList.toggle("is-active", current);
    tick.setAttribute("aria-current", String(current));
  }
  spaceEraTickLabels(host);
  if (!host.dataset.labelsObserved && typeof ResizeObserver === "function") {
    host.dataset.labelsObserved = "true";
    const ticks = host.querySelector(".theme-lab-era-ticks");
    if (ticks) new ResizeObserver(() => spaceEraTickLabels(host)).observe(ticks);
  }
}

// Years are placed by date, so close ones collide at any width: 1998 and
// 1999 sit one year apart, and on a phone 2009 runs into 2011 (2026-10-09).
// A fixed container breakpoint could not know which. Lay the labels out as
// they actually render: the selected year first, then the two ends, then
// the rest left to right, and hide any label that would touch one already
// kept. Every tick mark and jump target stays; only unreadable text goes.
function spaceEraTickLabels(host: HTMLElement): void {
  const ticks = [...host.querySelectorAll<HTMLElement>(".theme-lab-era-tick")];
  const firstTick = ticks[0];
  const lastTick = ticks[ticks.length - 1];
  if (!firstTick || !lastTick) return;
  for (const tick of ticks) tick.classList.remove("is-crowded");
  const order = [...ticks.filter((tick) => tick.classList.contains("is-active")), firstTick, lastTick, ...ticks].filter(
    (tick, index, all) => all.indexOf(tick) === index,
  );
  const kept: DOMRect[] = [];
  for (const tick of order) {
    const label = tick.querySelector(":scope > span");
    const rect = label?.getBoundingClientRect();
    if (!rect?.width) continue;
    const clashes = kept.some((other) => rect.left < other.right + 4 && rect.right + 4 > other.left);
    if (clashes) tick.classList.add("is-crowded");
    else kept.push(rect);
  }
}

// The readout is composed here rather than inside a translation string, so
// the tables stay plain text and every value is escaped on the way in.
function renderLineage(theme: ThemeLabTheme): void {
  const target = lab()?.querySelector("[data-theme-lab-lineage]");
  if (!target) return;
  const chain = themeRegistry()?.getRecipeChain?.(theme.id) || [theme];
  const path = chain.map((entry) => tr(entry.labelKey)).join(" → ");
  const art = artOf(theme.id);
  if (!art) return;
  drawInto(
    target,
    "themeLab:lineage",
    h(ThemeLabLineageView, {
      year: String(theme.year),
      label: String(tr(theme.labelKey)),
      setIn: String(tr("theme_lab_set_in", theme.systemFont, theme.systemFontSize)),
      lineage: String(tr("theme_lab_lineage", path, art.tiers.join(" / "), art.appearances.length)),
    }),
  );
}

// Theme Lab is an authoring preview, not another Appearance preference. Both
// tick jumps and slider travel repaint the whole semantic desktop through the
// application boundary, but the committed theme remains owned by Control
// Panel / Special. Closing the Lab restores that committed theme.
function travelTo(themeId: string): void {
  if (themeRegistry()?.getCurrentTheme?.() === themeId) return;
  applyTheme(themeId, {
    experimental: true,
    commit: false,
    persist: false,
    saveDesk: false,
    syncUi: false,
    source: "theme-lab",
  });
}

// ------------------------------------------------------------------ tabs --

function showPanel(name: string): void {
  const win = lab();
  if (!win || !isPanelId(name)) return;
  activePanel = name;
  for (const tab of win.querySelectorAll<HTMLElement>("[data-theme-lab-tab]")) {
    const active = tab.dataset.themeLabTab === name;
    tab.classList.toggle("is-active", active);
    tab.setAttribute("aria-selected", String(active));
  }
  for (const panel of win.querySelectorAll<HTMLElement>("[data-theme-lab-panel]")) {
    panel.hidden = panel.dataset.themeLabPanel !== name;
  }
  render(currentTheme());
}

// ------------------------------------------------------------ object lab --

function renderObjectLab(theme: ThemeLabTheme | undefined): void {
  if (!theme) return;
  const section = lab()?.querySelector("[data-theme-lab-object-lab]");
  if (!section) return;
  const art = artOf(theme.id);
  if (!art) return;
  const themeId = theme.id;

  const intro = section.querySelector("[data-theme-lab-object-intro]");
  if (intro) intro.textContent = tr("theme_lab_object_intro", tr(theme.labelKey), art.ordinary, art.compact, art.large);

  // Provenance differs by era and must not be flattened into a shared
  // sentence: each era states what its family is, which files are direct
  // optical assets, and what is still undrawn. Same slot, era-owned words.
  const evidence = section.querySelector("[data-theme-lab-object-evidence]");
  if (evidence) evidence.textContent = tr(`theme_lab_evidence_${themeId.replace(/-/g, "_")}`);

  const counts: Record<ThemeLabProvenanceClass, number> = { A: 0, B: 0, C: 0 };
  for (const [id] of OBJECTS) {
    const cls = provenanceOf(id, themeId);
    counts[cls] += 1;
  }
  const key = section.querySelector("[data-theme-lab-object-key]");
  if (key) {
    drawInto(
      key,
      "themeLab:object-key",
      h(ThemeLabLinesView, {
        lines: [
          tr("theme_lab_object_count", OBJECTS.length),
          tr("theme_lab_object_tiers", art.tiers.join(" / ")),
          tr("theme_lab_object_provenance", counts.A, counts.B, counts.C),
        ].map((line) => String(line)),
      }),
    );
  }

  // One object at a time. The board used to draw sixteen cards of four states
  // each above a sixty-two icon inventory that already contained all sixteen:
  // 1,720px of scrolling to reach one object, and every icon painted twice.
  // The inventory is the way in now, and the card belongs to what it selected.
  // Capture is the exception -- the fidelity boards sample named objects, so
  // the whole set has to be in the DOM for them.
  const grid = section.querySelector("[data-theme-lab-object-grid]");
  if (grid) {
    const captureAll = lab()?.dataset.themeLabCapture === "all";
    const shown = captureAll ? OBJECTS : OBJECTS.filter(([id]) => id === inspectedObjectId);
    const cards: ThemeLabObjectCardProps[] = shown.map(([id, label]) => {
      const cls = provenanceOf(id, themeId);
      return {
        id,
        label,
        inspected: id === inspectedObjectId,
        provenanceClass: cls,
        provenanceTitle: String(tr(`theme_lab_provenance_${cls.toLowerCase()}`)),
        provenanceShort: String(tr("theme_lab_provenance_short", cls)),
        states: [
          objectItem(id, tr("theme_lab_state_normal", art.ordinary), { tier: art.ordinary }),
          objectItem(id, tr("theme_lab_state_selected", art.ordinary), { tier: art.ordinary, selected: true }),
          objectItem(id, tr("theme_lab_state_normal", art.compact), { tier: art.compact }),
          objectItem(id, tr("theme_lab_state_selected", art.compact), { tier: art.compact, selected: true }),
        ],
      };
    });
    drawInto(grid, "themeLab:object-grid", h(ThemeLabObjectGridView, { cards }));
  }

  renderInspector(theme);
  renderObjectContexts(theme);
}

function renderInspector(theme: ThemeLabTheme): void {
  const inspector = lab()?.querySelector("[data-theme-lab-object-inspector]");
  if (!inspector) return;
  const id: ThemeLabObjectId = isObjectId(inspectedObjectId) ? inspectedObjectId : OBJECTS[0][0];
  const art = artOf(theme.id, id);
  if (!art) return;
  const cls = provenanceOf(id, theme.id);
  const appearances: ThemeLabInspectorAppearance[] = art.appearances.map((appearance) => ({
    appearance: String(appearance),
    name: art.appearances.length > 1 ? String(tr(`theme_lab_appearance_${appearance}`)) : "",
    figures: art.zoom.map(
      ([tier, display]): ThemeLabZoomFigure => ({
        imgClass: art.ext === "png" ? "is-raster" : "is-vector",
        src: String(assetPath(art, id, tier, appearance)),
        display,
        tier,
        caption: String(tr("theme_lab_zoom_caption", tier, Math.round((display / tier) * 100))),
      }),
    ),
  }));
  drawInto(
    inspector,
    "themeLab:object-inspector",
    h(ThemeLabInspectorView, {
      label: OBJECT_LABELS[id],
      id,
      provenance: String(tr(`theme_lab_provenance_${cls.toLowerCase()}`)),
      appearances,
    }),
  );
}

// Five checks, the same five in every era. An era answers them with its own
// tiers and its own surfaces, so no era is asked to prove a context it never
// had and none is quietly skipped either.
function renderObjectContexts(theme: ThemeLabTheme): void {
  const host = lab()?.querySelector("[data-theme-lab-object-contexts]");
  if (!host) return;
  const art = artOf(theme.id);
  if (!art) return;
  const large = Math.min(art.large, 72);
  const surfaceIds = ["is-on-desktop", "is-on-paper", "is-on-chrome"] as const;
  const surfaceObjects = ["folder", "document", "projectDisc", "controlPanel"] as const;
  const boxes: ThemeLabContextBoxProps[] = [
    {
      title: String(tr("theme_lab_context_desktop", art.ordinary)),
      cls: " is-desktop",
      items: [
        objectItem("hardDisk", OBJECT_LABELS.hardDisk, { tier: art.ordinary }),
        objectItem("projectDisk", OBJECT_LABELS.projectDisk, { tier: art.ordinary, selected: true }),
        objectItem("trash", OBJECT_LABELS.trash, { tier: art.ordinary }),
      ],
    },
    {
      title: String(tr("theme_lab_context_icon_view", art.ordinary)),
      cls: "",
      items: [
        objectItem("folder", OBJECT_LABELS.folder, { tier: art.ordinary }),
        objectItem("teachText", OBJECT_LABELS.teachText, { tier: art.ordinary, selected: true }),
        objectItem("scrapbook", OBJECT_LABELS.scrapbook, { tier: art.ordinary }),
        objectItem("assistant", OBJECT_LABELS.assistant, { tier: art.ordinary }),
      ],
    },
    {
      title: String(tr("theme_lab_context_list_view", art.compact)),
      cls: " is-list-view",
      items: [
        objectItem("document", OBJECT_LABELS.document, { tier: art.compact, className: "is-list-row" }),
        objectItem("searcher", OBJECT_LABELS.searcher, { tier: art.compact, selected: true, className: "is-list-row" }),
        objectItem("docMap", OBJECT_LABELS.docMap, { tier: art.compact, className: "is-list-row" }),
        objectItem("fileFloppy", OBJECT_LABELS.fileFloppy, { tier: art.compact, className: "is-list-row" }),
      ],
    },
    {
      title: String(tr("theme_lab_context_large", art.large)),
      cls: "",
      items: [
        objectItem("finderApp", OBJECT_LABELS.finderApp, { tier: art.large, display: large }),
        objectItem("multiFinderApp", OBJECT_LABELS.multiFinderApp, { tier: art.large, display: large }),
        objectItem("reviewDesk", OBJECT_LABELS.reviewDesk, { tier: art.large, display: large }),
        objectItem("controlPanel", OBJECT_LABELS.controlPanel, { tier: art.large, display: large }),
      ],
    },
    // The surfaces an era actually has, asked of the same four objects:
    // its desktop, its paper, its chrome. No era is asked to prove a
    // background it never shipped, and none is quietly skipped.
    {
      title: String(tr("theme_lab_context_surfaces")),
      cls: " is-surface-check",
      surfaces: surfaceIds.map((surface) => ({
        surface,
        items: surfaceObjects.map((id) => objectItem(id, OBJECT_LABELS[id], { tier: art.ordinary })),
      })),
    },
  ];
  drawInto(host, "themeLab:object-contexts", h(ThemeLabObjectContextsView, { boxes }));
}

// ------------------------------------------------------------- icon set --

// Historical eras attach their own authored 16 px file in the tile corner, so
// the overview shows the runtime painter and its compact source together.
function compactHintSource(themeId: string, id: string): string {
  // Per-object metadata also covers the partial NeXTSTEP family.
  const artDir = artOf(themeId, id)?.dir || themeId;
  const stem =
    (artDir === "platinum" || artDir === "yosemite") && id === "startupDisk"
      ? "startup-disk"
      : (artDir === "platinum" || artDir === "yosemite") && id === "finderApp"
        ? "finder-app"
        : artDir === "platinum" && id === "fileFloppy"
          ? "floppy"
          : id;
  if (artDir === "classic") return stampedAssetPath(`assets/themes/classic/icons/${stem}-16.svg`);
  if (artDir === "platinum") return stampedAssetPath(`assets/themes/platinum/icons/${id}-16.png`);
  if (artDir === "liquid-glass") return stampedAssetPath(`assets/themes/liquid-glass/icons/${id}-16-default.png`);
  return stampedAssetPath(`assets/themes/${artDir}/icons/${id}-16.png`);
}

// The workbench markup is Theme Lab's alone and the window is lazy, so it is
// built here rather than parked in index.html at boot. Everything the
// fidelity manifests crop stays in index.html; nothing below is a specimen.
function buildTokenPanel(win: HTMLElement): void {
  const panel = win.querySelector('[data-theme-lab-panel="tokens"]');
  if (!panel || panel.querySelector("[data-theme-lab-token-table]")) return;
  const field = (labelKey: string, control: string): string =>
    `<label><span>${escapeHtml(tr(labelKey))}</span>${control}</label>`;
  panel.insertAdjacentHTML(
    "beforeend",
    html`
      <section class="theme-lab-group theme-lab-token-desk" aria-labelledby="theme-lab-token-desk-title">
        <h3 id="theme-lab-token-desk-title">${html.raw(tr("theme_lab_tokens"))}</h3>
        <p class="theme-lab-token-summary" data-theme-lab-token-summary aria-live="polite"></p>
        <!-- What a seventh appearance would still owe. Derived from which
             tokens any era sets, so it is a worklist that maintains itself. -->
        <div class="theme-lab-token-coverage" data-theme-lab-token-coverage aria-live="polite"></div>
        <div class="theme-lab-token-filters">
          ${html.raw(field("theme_lab_token_group", html`<span class="select-wrap"><select data-theme-lab-token-group aria-label="${html.raw(tr("theme_lab_token_group"))}"></select></span>`))}
          ${html.raw(
            field(
              "theme_lab_token_scope",
              html`<span class="select-wrap"><select data-theme-lab-token-scope aria-label="${html.raw(tr("theme_lab_token_scope"))}">
            <option value="overridden">${html.raw(tr("theme_lab_token_scope_overridden"))}</option>
            <option value="inherited">${html.raw(tr("theme_lab_token_scope_inherited"))}</option>
            <option value="all">${html.raw(tr("theme_lab_token_scope_all"))}</option>
          </select></span>`,
            ),
          )}
          ${html.raw(field("theme_lab_token_search", html`<input class="theme-lab-token-search" type="search" data-theme-lab-token-search aria-label="${html.raw(tr("theme_lab_token_search"))}" />`))}
        </div>
        <div class="theme-lab-token-table" data-theme-lab-token-table></div>
        <div class="theme-lab-desk-actions">
          <span class="theme-lab-desk-status" data-theme-lab-token-status aria-live="polite"></span>
          <button class="btn" type="button" data-theme-lab-token-revert>${html.raw(tr("theme_lab_token_revert"))}</button>
          <button class="btn default" type="button" data-theme-lab-token-copy>${html.raw(tr("theme_lab_token_copy"))}</button>
        </div>
        <pre class="theme-lab-desk-output" data-theme-lab-token-output hidden></pre>
      </section>`,
  );
}

function buildIconSet(win: HTMLElement): void {
  const grid = win.querySelector("[data-theme-lab-icon-grid]");
  if (!grid || grid.childElementCount) return;
  const tiles = appearanceIconIds().map((id) => {
    // "startupDisk" reads as "Startup Disk", not "startup Disk": splitting on
    // capitals without recapitalising the first word left every tile in the
    // inventory half sentence-cased.
    const label = (id === "fileFloppy" ? "floppy" : id.replace(/([A-Z])/g, " $1")).replace(/^./, (first) =>
      first.toUpperCase(),
    );
    // A priority object's tile is how you open it; the rest are inventory.
    return h(ThemeLabIconTileView, { id: String(id), label: String(label), selectable: OBJECT_IDS.has(id) });
  });
  drawInto(grid, "themeLab:icon-set", h(Fragment, null, tiles));
  hydrateSystemIcons(grid);
}

function syncInspectedTile(win?: HTMLElement | null): void {
  for (const tile of (win || lab())?.querySelectorAll<HTMLElement>(".theme-lab-icon-tile.is-selectable") || []) {
    const chosen = tile.dataset.themeLabInspect === inspectedObjectId;
    tile.classList.toggle("is-inspected", chosen);
    tile.setAttribute("aria-pressed", String(chosen));
  }
}

function renderIconSet(theme: ThemeLabTheme): void {
  for (const tile of lab()?.querySelectorAll<HTMLElement>(".theme-lab-icon-tile") || []) {
    const previous = tile.querySelector<HTMLImageElement>(".theme-lab-icon-hint");
    const id = tile.querySelector<HTMLElement>(".sys-icon[data-system-icon]")?.dataset.systemIcon;
    if (!id || (theme.id === "classic" && !OBJECT_IDS.has(id))) {
      previous?.remove();
      continue;
    }
    const hint = previous || document.createElement("img");
    hint.className = "theme-lab-icon-hint";
    hint.width = 16;
    hint.height = 16;
    hint.alt = "";
    hint.src = compactHintSource(theme.id, id);
    hint.dataset.nativeSize = "16";
    if (!previous) tile.append(hint);
  }
}

// ------------------------------------------------------- token workbench --

// The delta is read from the live CSSOM rather than a copied list. Scope is
// part of the identity: `body.use-liquid-glass` is an editable era root, but
// `body.use-liquid-glass .menu-popover button` is a contextual recipe and is
// read-only here. Collapsing both under one token name used to turn the last
// contextual declaration in the bundle into a false global value.
function splitSelectorList(selectorText: string): string[] {
  const selectors: string[] = [];
  let current = "";
  let parenDepth = 0;
  let bracketDepth = 0;
  let quote = "";
  let escaped = false;
  for (const char of String(selectorText || "")) {
    if (escaped) {
      current += char;
      escaped = false;
      continue;
    }
    if (char === "\\") {
      current += char;
      escaped = true;
      continue;
    }
    if (quote) {
      current += char;
      if (char === quote) quote = "";
      continue;
    }
    if (char === '"' || char === "'") {
      current += char;
      quote = char;
      continue;
    }
    if (char === "(") parenDepth += 1;
    else if (char === ")") parenDepth = Math.max(0, parenDepth - 1);
    else if (char === "[") bracketDepth += 1;
    else if (char === "]") bracketDepth = Math.max(0, bracketDepth - 1);
    if (char === "," && parenDepth === 0 && bracketDepth === 0) {
      if (current.trim()) selectors.push(current.trim());
      current = "";
    } else {
      current += char;
    }
  }
  if (current.trim()) selectors.push(current.trim());
  return selectors;
}

function selectorScope(selectorText: string): ThemeLabSelectorScope | null {
  const selector = String(selectorText || "");
  const parts = splitSelectorList(selector);
  if (!parts.length) return null;
  const themeIds = new Set<string>();
  let sharedThemeRoot = false;
  let allExactRoots = true;
  let hasAppearanceSelector = false;
  for (const part of parts) {
    if (part === ":root") {
      themeIds.add("__base");
      hasAppearanceSelector = true;
      continue;
    }
    if (/^body\[data-theme\](?::|$)/.test(part)) {
      themeIds.add("__base");
      sharedThemeRoot = true;
      hasAppearanceSelector = true;
      allExactRoots = false;
      continue;
    }
    if (part === "body.use-liquid-glass") {
      themeIds.add("liquid-glass");
      hasAppearanceSelector = true;
      continue;
    }
    // A parent's own rules are written against its lineage so children
    // inherit them; they still belong to that parent's delta here.
    const exact = part.match(/^(?:html|body)\[data-(?:theme|lineage~)=["']([a-z0-9-]+)["']\]$/);
    if (exact?.[1]) {
      themeIds.add(exact[1]);
      hasAppearanceSelector = true;
      continue;
    }
    const matches = [...part.matchAll(/\[data-(?:theme|lineage~)=["']([a-z0-9-]+)["']\]/g)];
    for (const match of matches) {
      if (match[1]) themeIds.add(match[1]);
    }
    let hasFamilyMatch = false;
    // A family rule reaches every appearance in that family.
    for (const [, family] of part.matchAll(/\[data-theme-family=["']([a-z0-9-]+)["']\]/g)) {
      hasFamilyMatch = true;
      for (const theme of themeRegistry()?.themes || []) {
        if (theme.family === family) themeIds.add(theme.id);
      }
    }
    if (part.includes(".use-liquid-glass")) themeIds.add("liquid-glass");
    if (matches.length || hasFamilyMatch || part.includes(".use-liquid-glass")) hasAppearanceSelector = true;
    allExactRoots = false;
  }
  if (!hasAppearanceSelector) return null;
  return {
    selector,
    themeIds: [...themeIds],
    global: allExactRoots && !sharedThemeRoot,
    contextual: !allExactRoots || sharedThemeRoot,
  };
}

function readCustomProperties(style: ThemeLabStyleDeclarationLike): [string, string][] {
  const found: [string, string][] = [];
  for (let index = 0; index < style.length; index += 1) {
    const name = style.item(index);
    if (name.startsWith("--")) found.push([name, style.getPropertyValue(name).trim()]);
  }
  return found;
}

function stylesheetName(sheet: ThemeLabStyleSheetLike | null | undefined): string {
  const href = String(sheet?.href || "inline");
  try {
    const path = new URL(href, document.baseURI).pathname;
    return path.split("/").filter(Boolean).at(-1) || href;
  } catch {
    return href;
  }
}

function buildTokenIndexFromStyleSheets(
  styleSheets: ArrayLike<ThemeLabStyleSheetLike> | Iterable<ThemeLabStyleSheetLike> | null | undefined,
  sourceFileForTheme: ThemeLabSourceFileResolver | null = null,
): ThemeLabTokenIndex {
  const base: ThemeLabTokenMap = new Map();
  const eras = new Map<string, ThemeLabTokenMap>();
  const entries: ThemeLabTokenEntry[] = [];
  const contextual: ThemeLabTokenEntry[] = [];
  const conditional: ThemeLabTokenEntry[] = [];
  const bucket = (map: Map<string, ThemeLabTokenMap>, key: string): ThemeLabTokenMap => {
    let existing = map.get(key);
    if (!existing) {
      existing = new Map();
      map.set(key, existing);
    }
    return existing;
  };

  const walk = (
    rules: ArrayLike<ThemeLabCssRuleLike> | Iterable<ThemeLabCssRuleLike>,
    context: ThemeLabWalkContext,
  ): void => {
    for (const rule of Array.from(rules)) {
      if (rule.selectorText && rule.style) {
        const scope = selectorScope(rule.selectorText);
        const declarations = scope ? readCustomProperties(rule.style) : [];
        for (const [name, value] of declarations) {
          for (const themeId of scope?.themeIds || []) {
            const entry: ThemeLabTokenEntry = Object.freeze({
              name,
              value,
              themeId,
              selector: scope?.selector || "",
              file: (themeId !== "__base" && sourceFileForTheme?.(themeId)) || context.file,
              global: Boolean(scope?.global),
              contextual: Boolean(scope?.contextual),
              conditional: context.conditions.length > 0,
              conditions: Object.freeze([...context.conditions]),
            });
            entries.push(entry);
            if (entry.conditional) conditional.push(entry);
            else if (entry.contextual) contextual.push(entry);
            else {
              const target = themeId === "__base" ? base : bucket(eras, themeId);
              target.set(name, entry);
            }
          }
        }
      }
      if (rule.cssRules) {
        const condition = rule.conditionText || rule.media?.mediaText || "";
        walk(rule.cssRules, {
          file: context.file,
          conditions: condition ? [...context.conditions, String(condition)] : context.conditions,
        });
      }
    }
  };

  for (const sheet of Array.from(styleSheets || [])) {
    let rules: ArrayLike<ThemeLabCssRuleLike> | Iterable<ThemeLabCssRuleLike> | null | undefined = null;
    try {
      rules = sheet.cssRules;
    } catch {
      // A cross-origin stylesheet cannot be read; the app serves its own.
      continue;
    }
    if (rules) walk(rules, { file: stylesheetName(sheet), conditions: [] });
  }
  return Object.freeze({
    base,
    eras,
    entries: Object.freeze(entries),
    contextual: Object.freeze(contextual),
    conditional: Object.freeze(conditional),
  });
}

function buildTokenIndex(): ThemeLabTokenIndex {
  return buildTokenIndexFromStyleSheets(
    document.styleSheets,
    (themeId) => authoringRegistry()?.get(themeId)?.tokenHome?.file || "",
  );
}

function tokenGroupName(name: string): string {
  const parts = name.replace(/^--/, "").split("-");
  if (parts[0] === "theme" && parts[1] === "lab") return "theme-lab";
  return parts[0] || "other";
}

function resolvedGlobalTokens(
  index: ThemeLabTokenIndex,
  chain: readonly ThemeLabThemeRef[] | null | undefined,
): ThemeLabTokenMap {
  const resolved: ThemeLabTokenMap = new Map(index.base);
  for (const theme of chain || []) {
    for (const [name, entry] of index.eras.get(theme.id) || []) resolved.set(name, entry);
  }
  return resolved;
}

function tokenRowsForIndex(
  theme: ThemeLabThemeRef,
  index: ThemeLabTokenIndex,
  recipeChain?: readonly ThemeLabThemeRef[] | null,
): ThemeLabTokenRow[] {
  const chain = recipeChain || [theme];
  const parentChain = chain.slice(0, -1);
  const inherited = resolvedGlobalTokens(index, parentChain);
  const active: ThemeLabTokenMap = theme.id === "classic" ? new Map() : index.eras.get(theme.id) || new Map();
  const resolved = resolvedGlobalTokens(index, chain);
  const names = new Set([...inherited.keys(), ...resolved.keys(), ...active.keys()]);
  const globalRows: ThemeLabTokenRow[] = [...names].sort().map((name) => {
    const entry = resolved.get(name) || inherited.get(name);
    const baseEntry = inherited.get(name);
    return {
      key: `global:${name}`,
      name,
      group: tokenGroupName(name),
      baseValue: baseEntry?.value || "",
      eraValue: entry?.value || "",
      overridden: active.has(name),
      editable: true,
      contextual: false,
      conditional: false,
      selector: entry?.selector || "",
      file: entry?.file || "",
    };
  });
  const scopedEntries = [...index.contextual, ...index.conditional]
    .filter((entry) => entry.themeId === theme.id || entry.themeId === "__base")
    .sort((a, b) => a.selector.localeCompare(b.selector) || a.name.localeCompare(b.name));
  const scopedRows: ThemeLabTokenRow[] = scopedEntries.map((entry, position) => ({
    key: `scoped:${position}:${entry.themeId}:${entry.selector}:${entry.name}`,
    name: entry.name,
    group: entry.conditional ? "conditional" : "contextual",
    baseValue: entry.selector,
    eraValue: entry.value,
    overridden: entry.themeId === theme.id,
    editable: false,
    contextual: entry.contextual,
    conditional: entry.conditional,
    selector: entry.selector,
    file: entry.file,
    conditions: entry.conditions,
  }));
  return [...globalRows, ...scopedRows];
}

function tokenRowsFor(theme: ThemeLabTheme): ThemeLabTokenRow[] {
  if (!tokenIndex) tokenIndex = buildTokenIndex();
  const chain = themeRegistry()?.getRecipeChain?.(theme.id) || [theme];
  return tokenRowsForIndex(theme, tokenIndex, chain);
}

function groupChoices(rows: readonly ThemeLabTokenRow[]): ThemeLabTokenGroupChoice {
  const counts = new Map<string, number>();
  for (const row of rows) counts.set(row.group, (counts.get(row.group) || 0) + 1);
  const named = [...counts.entries()].filter(([, count]) => count >= TOKEN_GROUP_FLOOR);
  named.sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]));
  const smallCount = [...counts.entries()]
    .filter(([, count]) => count < TOKEN_GROUP_FLOOR)
    .reduce((total, [, count]) => total + count, 0);
  return { named, smallCount };
}

function filterValues(win: HTMLElement): ThemeLabTokenFilterValues {
  return {
    group: win.querySelector<HTMLSelectElement>("[data-theme-lab-token-group]")?.value || "all",
    scope: win.querySelector<HTMLSelectElement>("[data-theme-lab-token-scope]")?.value || "overridden",
    search: (win.querySelector<HTMLInputElement>("[data-theme-lab-token-search]")?.value || "").trim().toLowerCase(),
  };
}

function looksLikeColor(value: string): boolean {
  return /^(#[0-9a-f]{3,8}|rgb|hsl|color\()/i.test(value.trim());
}

// What a seventh appearance would still have to fill in.
//
// Derived, never listed by hand: a token is "era-owned" when at least one era
// sets it, which is the codebase saying that value is a period decision
// rather than a shared default. Coverage is then how many of those this era
// answers. Add an era and this reads as its worklist on the first load; add a
// token family to an existing era and every other era's number drops by one
// until they answer it too.
function eraTokenCoverage(theme: ThemeLabThemeRef, index: ThemeLabTokenIndex): ThemeLabEraTokenCoverage {
  const owned = new Map<string, Set<string>>();
  for (const [eraId, tokens] of index.eras) {
    for (const name of tokens.keys()) {
      // Theme Lab's own furniture is not something an appearance owes.
      if (name.startsWith("--theme-lab-")) continue;
      let eras = owned.get(name);
      if (!eras) {
        eras = new Set();
        owned.set(name, eras);
      }
      eras.add(eraId);
    }
  }
  // Two eras make a period decision; one era makes a quirk. A seventh
  // appearance owes an answer to the first kind, and nothing to the second.
  for (const [name, eras] of [...owned]) {
    if (eras.size < 2) owned.delete(name);
  }
  const mine = new Map([...(index.eras.get(theme.id) || new Map())].filter(([name]) => owned.has(name)));
  const chain = themeRegistry()?.getRecipeChain?.(theme.id) || [theme];
  const inheritedFrom = new Map<string, string>();
  for (const entry of chain.slice(0, -1)) {
    for (const name of (index.eras.get(entry.id) || new Map()).keys()) {
      if (owned.has(name)) inheritedFrom.set(name, entry.id);
    }
  }
  const missing: ThemeLabMissingToken[] = [];
  for (const [name, eras] of owned) {
    if (mine.has(name) || inheritedFrom.has(name)) continue;
    missing.push({ name, group: tokenGroupName(name), setBy: [...eras].sort() });
  }
  missing.sort((a, b) => a.group.localeCompare(b.group) || a.name.localeCompare(b.name));
  return { ownedCount: owned.size, mineCount: mine.size, inheritedCount: inheritedFrom.size, missing };
}

function renderTokenCoverage(theme: ThemeLabTheme, index: ThemeLabTokenIndex): void {
  const host = lab()?.querySelector("[data-theme-lab-token-coverage]");
  if (!host) return;
  const { ownedCount, mineCount, inheritedCount, missing } = eraTokenCoverage(theme, index);
  const answered = ownedCount - missing.length;
  const byGroup = new Map<string, ThemeLabMissingToken[]>();
  for (const item of missing) {
    let items = byGroup.get(item.group);
    if (!items) {
      items = [];
      byGroup.set(item.group, items);
    }
    items.push(item);
  }
  const groups = [...byGroup.entries()]
    .sort((a, b) => b[1].length - a[1].length || a[0].localeCompare(b[0]))
    .map(([group, items]) => ({
      summary: String(tr("theme_lab_coverage_group", group, items.length)),
      items: items.map((item) => ({
        name: String(item.name),
        setBy: String(tr("theme_lab_coverage_set_by", item.setBy.join(", "))),
      })),
    }));
  // System 6 is the baseline: it never overrides, because its values ARE the
  // defaults every other era overrides. Reporting it as "0 answered" would
  // read as the emptiest era rather than the one everything starts from.
  const line =
    theme.id === "classic"
      ? tr("theme_lab_coverage_baseline", tr(theme.labelKey), ownedCount)
      : tr("theme_lab_coverage_summary", tr(theme.labelKey), answered, ownedCount, mineCount, inheritedCount);
  drawInto(
    host,
    "themeLab:token-coverage",
    h(ThemeLabTokenCoverageView, {
      line: String(line ?? ""),
      complete: !(missing.length && theme.id !== "classic"),
      groups: theme.id === "classic" ? [] : groups,
    }),
  );
}

function renderTokenDesk(theme: ThemeLabTheme | undefined): void {
  const win = lab();
  const table = win?.querySelector<HTMLElement>("[data-theme-lab-token-table]");
  if (!win || !table || !theme) return;
  const rows = tokenRowsFor(theme);
  renderTokenCoverage(theme, buildTokenIndex());
  const globalRows = rows.filter((row) => row.editable);
  const overriddenCount = globalRows.filter((row) => row.overridden).length;
  const home = authoringOf(theme)?.tokenHome || authoringOf(themeRegistry()?.getTheme?.("classic"))?.tokenHome;
  const homeFile = home?.file || "";
  const conditionalCount = rows.filter((row) => row.conditional).length;

  const summary = win.querySelector("[data-theme-lab-token-summary]");
  if (summary) {
    summary.textContent =
      theme.id === "classic"
        ? tr("theme_lab_token_summary_base", globalRows.length, homeFile, conditionalCount)
        : tr(
            "theme_lab_token_summary_era",
            tr(theme.labelKey),
            overriddenCount,
            globalRows.length,
            homeFile,
            conditionalCount,
          );
  }

  const { named, smallCount } = groupChoices(rows);
  const chooser = win.querySelector<HTMLSelectElement>("[data-theme-lab-token-group]");
  if (chooser) {
    const wanted = chooser.value;
    drawInto(
      chooser,
      "themeLab:token-groups",
      h(ThemeLabOptionsView, {
        options: [{ value: "all", label: String(tr("theme_lab_token_group_all", rows.length)) }]
          .concat(named.map(([groupName, count]) => ({ value: groupName, label: `${groupName} · ${count}` })))
          .concat(
            smallCount ? [{ value: "__other", label: String(tr("theme_lab_token_group_other", smallCount)) }] : [],
          ),
      }),
    );
    const options = new Set([...chooser.options].map((option) => option.value));
    chooser.value = options.has(wanted) ? wanted : "all";
    if (typeof refreshSystemSelectControls === "function") refreshSystemSelectControls();
  }

  const scopeSelect = win.querySelector<HTMLSelectElement>("[data-theme-lab-token-scope]");
  if (scopeSelect && !tokenScopeChosen) {
    const wanted = overriddenCount ? "overridden" : "all";
    if (scopeSelect.value !== wanted) {
      scopeSelect.value = wanted;
      if (typeof refreshSystemSelectControls === "function") refreshSystemSelectControls();
    }
  }

  const { group, scope, search } = filterValues(win);
  const namedGroups = new Set(named.map(([groupName]) => groupName));
  const visible = rows.filter((row) => {
    if (scope === "overridden" && !row.overridden) return false;
    if (scope === "inherited" && row.overridden) return false;
    if (group === "__other" && namedGroups.has(row.group)) return false;
    if (group !== "all" && group !== "__other" && row.group !== group) return false;
    if (
      search &&
      ![row.name, row.eraValue, row.selector, row.file, ...(row.conditions || [])].some((value) =>
        String(value || "")
          .toLowerCase()
          .includes(search),
      )
    )
      return false;
    return true;
  });

  const shown = visible.slice(0, TOKEN_ROW_LIMIT);
  if (composingIn(table)) {
    if (heldRepaint !== "panel") heldRepaint = "table";
    return;
  }
  table.innerHTML =
    shown
      .map((row) => {
        const draft = row.editable ? draftTokens.get(row.name) : undefined;
        const value = draft === undefined ? row.eraValue : draft;
        const flagKey = row.overridden ? "theme_lab_token_overridden" : "theme_lab_token_inherited";
        const flagClass = row.overridden ? "is-overridden" : "is-inherited";
        const baseTitle = row.editable
          ? tr("theme_lab_token_base_value")
          : `${row.file}${row.conditional ? ` · ${(row.conditions || []).join(" · ")}` : ""}`;
        const baseNote = row.baseValue
          ? `<span class="theme-lab-token-base" title="${escapeHtml(baseTitle)}">${escapeHtml(row.baseValue)}</span>`
          : `<span class="theme-lab-token-base"></span>`;
        const editAttributes = row.editable
          ? `data-theme-lab-token-input="${escapeHtml(row.name)}"`
          : 'readonly aria-readonly="true"';
        const computedValue = row.editable ? getComputedStyle(document.body).getPropertyValue(row.name).trim() : "";
        return `<div class="theme-lab-token-row${draft === undefined ? "" : " is-dirty"}" data-theme-lab-token-row="${escapeHtml(row.key)}">
        <code>${escapeHtml(row.name)}</code>
        <span class="theme-lab-token-flag ${flagClass}">${escapeHtml(tr(flagKey))}</span>
        ${baseNote}
        <span class="theme-lab-token-computed" title="computed">${escapeHtml(computedValue)}</span>
        <span class="theme-lab-token-editor">${looksLikeColor(value) ? '<i class="theme-lab-token-swatch" aria-hidden="true"></i>' : ""}<input type="text" spellcheck="false" value="${escapeHtml(value)}" ${editAttributes} aria-label="${escapeHtml(row.name)}" /></span>
      </div>`;
      })
      .join("") || `<p class="theme-lab-token-empty">${escapeHtml(tr("theme_lab_token_empty"))}</p>`;

  for (const swatch of table.querySelectorAll<HTMLElement>(".theme-lab-token-swatch")) {
    const input = swatch.parentElement?.querySelector("input");
    if (input) swatch.style.setProperty("--theme-lab-swatch", input.value);
  }

  const count = win.querySelector<HTMLElement>("[data-theme-lab-token-status]");
  if (count && !count.dataset.holdMessage) {
    count.textContent =
      visible.length > shown.length
        ? tr("theme_lab_token_truncated", shown.length, visible.length, draftTokens.size)
        : tr("theme_lab_token_shown", shown.length, draftTokens.size);
  }
}

// Each era declares its tokens on both html and body, so an experiment has to
// land on both: an inline property on body would lose to body[data-theme] for
// anything that resolves from html, and one on html alone would lose to the
// body rule for everything inside it. Inline beats a stylesheet on each.
const draftHosts = (): HTMLElement[] =>
  [document.documentElement, document.body].filter((el): el is HTMLElement => Boolean(el));

function applyDraftToken(name: string, value: string): void {
  const trimmed = value.trim();
  if (!trimmed) {
    draftTokens.delete(name);
    for (const host of draftHosts()) host.style.removeProperty(name);
    return;
  }
  draftTokens.set(name, trimmed);
  for (const host of draftHosts()) host.style.setProperty(name, trimmed);
}

function revertDraftTokens(): void {
  for (const name of draftTokens.keys()) {
    for (const host of draftHosts()) host.style.removeProperty(name);
  }
  draftTokens.clear();
}

function tokenDeltaCss(theme: ThemeLabTheme | undefined): string {
  if (!theme) return "";
  const home = authoringOf(theme)?.tokenHome || authoringOf(themeRegistry()?.getTheme?.("classic"))?.tokenHome;
  const names = [...draftTokens.keys()].sort();
  const body = names.map((name) => `  ${name}: ${draftTokens.get(name) ?? ""};`).join("\n");
  const selector = (home?.selector || ":root").replace(/\n/g, " ");
  const file = home?.file || "";
  return [
    `/* Theme Lab · ${tr(theme.labelKey)} · ${names.length} token${names.length === 1 ? "" : "s"}`,
    `   Paste inside ${selector} { … }`,
    `   in ${file} */`,
    body,
  ].join("\n");
}

// ------------------------------------------------------------------ output --

// Copy is best-effort: the block is always printed so the text is available
// even when the clipboard is not, and the status line says which happened.
function publishOutput(win: HTMLElement, outputSelector: string, statusSelector: string, text: string): void {
  const output = win.querySelector<HTMLElement>(outputSelector);
  const status = win.querySelector<HTMLElement>(statusSelector);
  if (output) {
    output.textContent = text;
    output.hidden = false;
  }
  if (!status) return;
  status.dataset.holdMessage = "true";
  const write = navigator.clipboard?.writeText?.(text);
  if (!write || typeof write.then !== "function") {
    status.textContent = tr("theme_lab_copy_failed");
    return;
  }
  write.then(
    () => {
      status.textContent = tr("theme_lab_copied");
    },
    () => {
      status.textContent = tr("theme_lab_copy_failed");
    },
  );
}

// ----------------------------------------------------------- polish boards --

function normalizeCalmMode(value: string | undefined): ThemeLabCalmMode {
  return value !== undefined && (CALM_MODES as readonly string[]).includes(value)
    ? (value as ThemeLabCalmMode)
    : "quiet-focus";
}

function readListedSelection(listRoot: Element | null): ThemeLabSelectionSample {
  const selected = listRoot?.querySelector(".is-selected");
  if (!selected) return { backgroundColor: "", color: "" };
  const style = getComputedStyle(selected);
  return { backgroundColor: style.backgroundColor, color: style.color };
}

// Computed-style probe for the four v222 calm surfaces plus the v224
// painter matrix (blur px / radius / single default). Values land on
// data-theme-lab-measure-* so appearance-system / harvest-ux /
// theme-lab-painter-contract can lock the hooks without a full
// twelve-era screenshot CI matrix.
function measurePolishBoards(win: HTMLElement | null = lab()): ThemeLabPolishMeasures | null {
  const boards = win?.querySelector<HTMLElement>("[data-theme-lab-polish-boards]");
  if (!win || !boards) return null;
  const keyActive = readListedSelection(boards.querySelector('[data-theme-lab-keywin="key"] .theme-lab-polish-list'));
  const keyInactive = readListedSelection(
    boards.querySelector('[data-theme-lab-keywin="inactive"] .theme-lab-polish-list'),
  );
  const vibrancy = boards.querySelector<HTMLElement>("[data-theme-lab-vibrancy]");
  const vibrancyStyle = vibrancy ? (getComputedStyle(vibrancy) as VendorBackdropStyle) : null;
  const gray: ThemeLabGrayStepSample[] = [
    ...boards.querySelectorAll<HTMLElement>("[data-theme-lab-gray-board] > span"),
  ].map((step) => {
    const style = getComputedStyle(step);
    return {
      level: step.dataset.level || "",
      backgroundColor: style.backgroundColor,
    };
  });
  const desk = document.getElementById("desktop") || document.body;
  const deskStyle = getComputedStyle(desk);
  const painterBlurPx = (deskStyle.getPropertyValue("--painter-blur-px") || "").trim() || "0";
  const painterBlur = (deskStyle.getPropertyValue("--painter-blur") || "").trim() || "none";
  const windowRadius = (deskStyle.getPropertyValue("--window-radius") || "").trim();
  const windowBackdrop = (deskStyle.getPropertyValue("--window-backdrop-filter") || "").trim() || "none";
  const primaryCount = win.querySelectorAll(".theme-lab-button-row .btn.primary").length;
  const defaultCount = win.querySelectorAll(".theme-lab-button-row .btn.default").length;
  const measures: ThemeLabPolishMeasures = {
    calm: boards.dataset.themeLabCalm || calmMode,
    keyWindow: {
      activeBackground: keyActive.backgroundColor,
      activeColor: keyActive.color,
      inactiveBackground: keyInactive.backgroundColor,
      inactiveColor: keyInactive.color,
      distinct: keyActive.backgroundColor !== keyInactive.backgroundColor,
    },
    vibrancy: {
      backdropFilter: vibrancyStyle?.backdropFilter || vibrancyStyle?.webkitBackdropFilter || "none",
      backgroundColor: vibrancyStyle?.backgroundColor || "",
    },
    painter: {
      blurPx: painterBlurPx,
      blur: painterBlur,
      windowRadius,
      windowBackdropFilter: windowBackdrop,
      primaryCount,
      defaultCount,
    },
    grayscale: gray,
  };
  boards.dataset.themeLabMeasureKeywinActive = measures.keyWindow.activeBackground;
  boards.dataset.themeLabMeasureKeywinInactive = measures.keyWindow.inactiveBackground;
  boards.dataset.themeLabMeasureKeywinDistinct = measures.keyWindow.distinct ? "1" : "0";
  boards.dataset.themeLabMeasureVibrancy = measures.vibrancy.backdropFilter;
  boards.dataset.themeLabMeasureGray = gray.map((step) => step.backgroundColor).join("|");
  boards.dataset.themeLabMeasureBlurPx = painterBlurPx;
  boards.dataset.themeLabMeasurePainterBlur = painterBlur;
  boards.dataset.themeLabMeasureWindowRadius = windowRadius;
  boards.dataset.themeLabMeasureWindowBackdrop = windowBackdrop;
  boards.dataset.themeLabMeasurePrimaryCount = String(primaryCount);
  boards.dataset.themeLabMeasureDefaultCount = String(defaultCount);
  return measures;
}

function formatPolishMeasures(measures: ThemeLabPolishMeasures | null): string {
  if (!measures) return "";
  const key = measures.keyWindow.distinct ? tr("theme_lab_measure_keywin_ok") : tr("theme_lab_measure_keywin_same");
  const blur = measures.vibrancy.backdropFilter || "none";
  const gray = measures.grayscale.map((step) => `L${step.level}`).join(" · ") || "—";
  return tr("theme_lab_measure_summary", key, blur, gray);
}

function renderPolishBoards(theme?: ThemeLabTheme): ThemeLabPolishMeasures | null {
  const win = lab();
  const boards = win?.querySelector<HTMLElement>("[data-theme-lab-polish-boards]");
  if (!win || !boards || !theme) return null;
  calmMode = normalizeCalmMode(calmMode);
  boards.dataset.themeLabCalm = calmMode;
  win.dataset.themeLabCalm = calmMode;
  const select = boards.querySelector<HTMLSelectElement>("[data-theme-lab-calm-select]");
  if (select && select.value !== calmMode) select.value = calmMode;

  const pending = win.querySelector<HTMLElement>("[data-theme-lab-polish-pending]");
  if (pending) {
    const todos = Array.isArray(theme.polishTodos) ? theme.polishTodos : [];
    if (theme.polishPending === true && todos.length) {
      pending.hidden = false;
      pending.textContent = tr("theme_lab_polish_pending_list", theme.label, todos.join(", "));
      pending.dataset.polishPending = "1";
      pending.dataset.polishTodos = todos.join(",");
    } else {
      pending.hidden = false;
      pending.textContent = tr("theme_lab_polish_pending_none", theme.label);
      pending.dataset.polishPending = "0";
      delete pending.dataset.polishTodos;
    }
  }

  const measures = measurePolishBoards(win);
  const readout = win.querySelector("[data-theme-lab-polish-measures]");
  if (readout) readout.textContent = formatPolishMeasures(measures);
  return measures;
}

// ------------------------------------------------------------------ wiring --

function wire(win: HTMLElement): void {
  if (win.dataset.themeLabWired === "true") return;
  win.dataset.themeLabWired = "true";

  win.addEventListener("compositionstart", () => {
    composing = true;
  });
  win.addEventListener("compositionend", () => {
    composing = false;
  });
  win.addEventListener("focusout", () => {
    const held = heldRepaint;
    if (!held || composing) return;
    heldRepaint = null;
    if (held === "panel") refreshLanguage();
    else renderTokenDesk(currentTheme());
  });

  win.addEventListener("click", (event: Event) => {
    const target = eventTargetElement(event);
    if (!target) return;
    if (target.closest(".close-box")) {
      cleanup();
      return;
    }
    const era = target.closest<HTMLElement>("[data-theme-lab-era]");
    if (era) {
      const eraId = era.dataset.themeLabEra;
      if (eraId !== undefined) travelTo(eraId);
      return;
    }
    const tab = target.closest<HTMLElement>("[data-theme-lab-tab]");
    if (tab) {
      showPanel(tab.dataset.themeLabTab || "");
      return;
    }
    const inspect = target.closest<HTMLElement>("[data-theme-lab-inspect]");
    if (inspect) {
      inspectedObjectId = inspect.dataset.themeLabInspect ?? "";
      renderObjectLab(currentTheme());
      syncInspectedTile(win);
      if (inspect.classList.contains("theme-lab-icon-tile")) {
        win.querySelector("[data-theme-lab-object-grid]")?.scrollIntoView({ block: "nearest", behavior: "auto" });
      }
      return;
    }
    if (target.closest("[data-theme-lab-token-revert]")) {
      revertDraftTokens();
      const status = win.querySelector<HTMLElement>("[data-theme-lab-token-status]");
      if (status) delete status.dataset.holdMessage;
      const output = win.querySelector<HTMLElement>("[data-theme-lab-token-output]");
      if (output) output.hidden = true;
      renderTokenDesk(currentTheme());
      return;
    }
    if (target.closest("[data-theme-lab-token-copy]")) {
      if (!draftTokens.size) {
        const status = win.querySelector<HTMLElement>("[data-theme-lab-token-status]");
        if (status) {
          status.dataset.holdMessage = "true";
          status.textContent = tr("theme_lab_token_nothing");
        }
        return;
      }
      publishOutput(
        win,
        "[data-theme-lab-token-output]",
        "[data-theme-lab-token-status]",
        tokenDeltaCss(currentTheme()),
      );
      return;
    }
  });

  win.addEventListener("input", (event: Event) => {
    const target = eventTargetElement(event);
    if (!target) return;
    const range = target.closest<HTMLInputElement>("[data-theme-lab-era-range]");
    if (range) {
      const stop = nearestStop(Number(range.value) / 1000);
      if (stop) travelTo(stop.theme.id);
      return;
    }
    const tokenInput = target.closest<HTMLInputElement>("[data-theme-lab-token-input]");
    if (tokenInput) {
      const tokenName = tokenInput.dataset.themeLabTokenInput || "";
      applyDraftToken(tokenName, tokenInput.value);
      const row = tokenInput.closest<HTMLElement>("[data-theme-lab-token-row]");
      row?.classList.toggle("is-dirty", draftTokens.has(tokenName));
      row
        ?.querySelector<HTMLElement>(".theme-lab-token-swatch")
        ?.style.setProperty("--theme-lab-swatch", tokenInput.value);
      const status = win.querySelector<HTMLElement>("[data-theme-lab-token-status]");
      if (status) {
        delete status.dataset.holdMessage;
        status.textContent = tr(
          "theme_lab_token_shown",
          win.querySelectorAll("[data-theme-lab-token-row]").length,
          draftTokens.size,
        );
      }
      return;
    }
    if (target.closest("[data-theme-lab-token-search]")) renderTokenDesk(currentTheme());
  });

  // Release settles the knob onto the exact tick; Theme Lab remains preview-
  // only, so the saved Appearance still belongs to Control Panel / Special.
  win.addEventListener("change", (event: Event) => {
    const target = eventTargetElement(event);
    if (!target) return;
    const range = target.closest<HTMLInputElement>("[data-theme-lab-era-range]");
    if (range) {
      const stop = nearestStop(Number(range.value) / 1000);
      if (stop) {
        range.value = String(Math.round(stop.t * 1000));
        travelTo(stop.theme.id);
      }
      return;
    }
    const calmSelect = target.closest<HTMLSelectElement>("[data-theme-lab-calm-select]");
    if (calmSelect) {
      calmMode = normalizeCalmMode(calmSelect.value);
      renderPolishBoards(currentTheme());
      return;
    }
    if (target.closest("[data-theme-lab-token-scope]")) tokenScopeChosen = true;
    if (target.closest("[data-theme-lab-token-group]") || target.closest("[data-theme-lab-token-scope]")) {
      renderTokenDesk(currentTheme());
    }
  });
}

// ------------------------------------------------------------------- sync --

function render(theme: ThemeLabTheme | undefined): void {
  const win = lab();
  if (!win || !theme) return;
  wire(win);
  buildTokenPanel(win);
  buildWindowChromeSpecimens(win);
  buildFinderListSpecimen(win);
  renderEraTimeline(theme);
  renderLineage(theme);
  if (typeof initSystemSelectControls === "function") initSystemSelectControls();

  const telemetryPairs: ReadonlyArray<readonly [string, string | number]> = [
    ["[data-theme-lab-appearance]", theme.label],
    ["[data-theme-lab-font]", theme.systemFont],
    ["[data-theme-lab-font-size]", theme.systemFontSize],
  ];
  for (const [selector, value] of telemetryPairs) {
    const target = win.querySelector(selector);
    if (target) target.textContent = String(value);
  }

  // Only the panel on screen keeps its content in the document. The object
  // lab alone is several hundred nodes, and every window observer walks them
  // on each appearance change. The capture hook opens every panel at once for
  // the snapshot and fidelity harnesses, which do want the whole atlas.
  const captureAll = win.dataset.themeLabCapture === "all";
  if (captureAll || activePanel === "objects") renderObjectLab(theme);
  else win.querySelector("[data-theme-lab-object-grid]")?.replaceChildren();
  if (captureAll || activePanel === "tokens") renderTokenDesk(theme);
  else win.querySelector("[data-theme-lab-token-table]")?.replaceChildren();
  if (captureAll || activePanel === "surfaces") renderPolishBoards(theme);
  buildIconSet(win);
  renderIconSet(theme);
  syncInspectedTile(win);
}

// A draft belongs to one era's stylesheet block, so it does not survive an
// era change: carrying it over would offer a Platinum value for pasting into
// the Aqua file. Dropping it also puts the desktop back on shipped values.
function sync(theme?: ThemeLabTheme): void {
  const next = theme || currentTheme();
  if (next && next.id !== lastRenderedThemeId) {
    lastRenderedThemeId = next.id;
    if (draftTokens.size) revertDraftTokens();
  }
  render(next);
}

function cleanup(): void {
  revertDraftTokens();
  themeRegistry()?.restoreColorMode?.();
  const committedThemeId = themeRegistry()?.getCommittedTheme?.() || themeRegistry()?.DEFAULT_THEME_ID || "classic";
  if (themeRegistry()?.getCurrentTheme?.() !== committedThemeId && typeof applyTheme === "function") {
    applyTheme(committedThemeId, {
      experimental: true,
      commit: false,
      persist: false,
      saveDesk: false,
      source: "theme-lab-restore",
    });
  }
  sessionOpen = false;
  lastRenderedThemeId = null;
}

function attach(): void {
  const win = lab();
  sessionOpen = true;
  if (win?.dataset.themeLabCapture === "all") {
    for (const panel of win.querySelectorAll<HTMLElement>("[data-theme-lab-panel]")) panel.hidden = false;
  }
  render(currentTheme());
}

function restore(): void {
  if (sessionOpen || draftTokens.size) cleanup();
  attach();
}

// The workbench markup is built from translated strings, so a language switch
// rebuilds it rather than leaving the previous language's labels in place.
function refreshLanguage(): void {
  tokenIndex = null;
  const win = lab();
  const panel = win?.querySelector('[data-theme-lab-panel="tokens"]');
  if (composingIn(panel)) heldRepaint = "panel";
  else panel?.replaceChildren();
  render(currentTheme());
}

// The public API the desk calls. installThemeLabWindow() publishes this
// frozen object under the name Control Panel, the window manager and the
// capture tooling already use.
const themeLabWindow = {
  attach,
  cleanup,
  restore,
  sync,
  refreshLanguage,
  showPanel,
  measurePolishBoards,
  renderPolishBoards,
} as const;

const themeLabInternals = {
  splitSelectorList,
  selectorScope,
  buildTokenIndexFromStyleSheets,
  tokenRowsForIndex,
  CALM_MODES,
  // These two were pure helpers the icon-asset contracts ran straight out of
  // the classic source; the same functions stay reachable here for them.
  artOf,
  compactHintSource,
} as const;
