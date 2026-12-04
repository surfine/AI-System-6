// 文字亮室's views, pure: props in, the classic markup out.
//
// LightroomPane and LightroomStatus are the window's frame. They are written
// once, as markup, through ApplicationShell.createWindow (window.ts renders
// them with markupOf), never drawn into a slot: the frame holds two text
// inputs (the layer's mask and the protected ranges), and a typing surface is
// never rendered, re-keyed or replaced by Preact (IME ruling 2026-11-17). The
// views below it are drawn into slots outside any typing surface.

import {
  type LightroomCompareBarView,
  type LightroomComparePaper,
  type LightroomMenuRow,
  type LightroomNoticesView,
  type LightroomPresetOption,
  type LightroomRun,
  type LightroomSoloPaper,
  runPieces,
} from "./model.ts";

export function LightroomStatus() {
  return (
    <>
      <span id="lightroom-subject" class="status-bar-leading"></span>
      <span id="lightroom-status" role="status" aria-live="polite" aria-atomic="true"></span>
    </>
  );
}

export function LightroomPane() {
  return (
    <>
      <div class="lightroom-layout">
        <div class="draft-desk-eli5-bar" data-quick-draft-eli5-bar hidden>
          <label class="draft-desk-eli5-toggle">
            <input type="checkbox" data-quick-draft-eli5-enabled />
            <span data-i18n="lightroom_listener_label">Listener</span>
          </label>
          <span class="select-wrap draft-desk-eli5-select" data-quick-draft-eli5-baseline-wrap hidden>
            <select data-quick-draft-eli5-baseline-select data-i18n-aria-label="quick_draft_eli5_baseline">
              <option value="secondary-school" data-i18n="quick_draft_eli5_baseline_general">
                General public
              </option>
              <option value="some-familiarity" data-i18n="quick_draft_eli5_baseline_some">
                Knows a little
              </option>
              <option value="familiar" data-i18n="quick_draft_eli5_baseline_familiar">
                Familiar with the topic
              </option>
            </select>
          </span>
          <span class="draft-desk-eli5-actions" data-quick-draft-eli5-actions hidden>
            <button class="btn mini-btn" type="button" data-quick-draft-eli5-review data-i18n="quick_draft_eli5_review">
              Find where it gets lost
            </button>
            <button
              class="btn mini-btn"
              type="button"
              data-quick-draft-eli5-rewrite
              data-i18n="quick_draft_eli5_rewrite"
            >
              Make it listenable
            </button>
          </span>
          <span class="draft-desk-eli5-candidate" data-quick-draft-eli5-candidate hidden>
            <button
              class="btn mini-btn default"
              type="button"
              data-quick-draft-eli5-apply
              data-i18n="quick_draft_eli5_apply"
            >
              Apply
            </button>
            <button class="btn mini-btn" type="button" data-quick-draft-eli5-cancel data-i18n="quick_draft_eli5_cancel">
              Cancel
            </button>
          </span>
        </div>
        <div class="lightroom-view" id="lightroom-paper-view" role="tabpanel">
          <div id="lightroom-notices" class="lightroom-notices"></div>
          <div id="quick-draft-preview" class="teachtext-preview is-hidden"></div>
        </div>
        <aside
          id="quick-draft-adjustments-drawer"
          class="draft-desk-inspector"
          aria-labelledby="quick-draft-adjustments-title"
        >
          <section class="draft-desk-inspector-section">
            <div class="draft-desk-region-head">
              <b id="quick-draft-adjustments-title" data-i18n="quick_draft_command_adjustment">
                Adjustment Layers
              </b>
              <button
                class="btn mini-btn draft-desk-drawer-close"
                type="button"
                data-quick-draft-drawer-close="inspector"
                data-i18n="quick_draft_drawer_close"
                data-i18n-aria-label="quick_draft_close_adjustments"
              >
                Close
              </button>
            </div>
            <span
              id="quick-draft-adjustment-strength-label"
              class="visually-hidden"
              data-i18n="quick_draft_adjustment_strength"
            >
              Adjustment layer strength
            </span>
            <label class="draft-desk-layer-row draft-desk-bypass" data-balloon-help="lightroom_bypass_help">
              <input type="checkbox" data-requires-write data-lightroom-bypass checked />
              <span data-i18n="lightroom_adjustments_on">Adjustments on</span>
            </label>
            <div class="draft-desk-layer-stack">
              <div
                class="draft-desk-layer"
                data-quick-draft-adjustment-layer="clean"
                data-balloon-help="quick_draft_layer_clean_desc"
              >
                <label class="draft-desk-layer-row">
                  <input type="checkbox" data-requires-write data-quick-draft-adjustment-enabled="clean" />
                  <i data-quick-draft-layer-order="clean" aria-hidden="true"></i>
                  <span id="quick-draft-layer-clean-label" data-i18n="quick_draft_adjustment_clean">
                    Clean-up
                  </span>
                </label>
                <span class="draft-desk-layer-tools">
                  <button
                    class="btn mini-btn draft-desk-layer-solo"
                    type="button"
                    data-lightroom-layer-solo="clean"
                    aria-pressed="false"
                    data-i18n-aria-label="lightroom_layer_solo_aria"
                    data-balloon-help="lightroom_layer_solo_help"
                    data-i18n="lightroom_layer_solo"
                  >
                    Δ
                  </button>
                  <button
                    class="btn mini-btn draft-desk-layer-disclosure"
                    type="button"
                    data-quick-draft-layer-disclosure="clean"
                    aria-expanded="false"
                    aria-controls="quick-draft-layer-detail"
                    data-i18n-aria-label="quick_draft_scope_edit"
                  >
                    ▶
                  </button>
                </span>
              </div>
              <div
                class="draft-desk-layer"
                data-quick-draft-adjustment-layer="mingming"
                data-balloon-help="quick_draft_layer_mingming_desc"
              >
                <label class="draft-desk-layer-row">
                  <input type="checkbox" data-requires-write data-quick-draft-adjustment-enabled="mingming" checked />
                  <i data-quick-draft-layer-order="mingming" aria-hidden="true"></i>
                  <span id="quick-draft-layer-mingming-label" data-i18n="quick_draft_chip_mingming">
                    Reader's Eye
                  </span>
                </label>
                <span class="select-wrap-inline">
                  <select
                    data-requires-write
                    data-quick-draft-adjustment-strength="mingming"
                    aria-labelledby="quick-draft-layer-mingming-label quick-draft-adjustment-strength-label"
                  >
                    <option value="25" data-i18n="quick_draft_adjustment_light">
                      Light
                    </option>
                    <option value="50" selected data-i18n="quick_draft_adjustment_standard">
                      Normal
                    </option>
                    <option value="75" data-i18n="quick_draft_adjustment_heavy">
                      Strong
                    </option>
                  </select>
                </span>
                <span class="draft-desk-layer-tools">
                  <button
                    class="btn mini-btn draft-desk-layer-solo"
                    type="button"
                    data-lightroom-layer-solo="mingming"
                    aria-pressed="false"
                    data-i18n-aria-label="lightroom_layer_solo_aria"
                    data-balloon-help="lightroom_layer_solo_help"
                    data-i18n="lightroom_layer_solo"
                  >
                    Δ
                  </button>
                  <button
                    class="btn mini-btn draft-desk-layer-disclosure"
                    type="button"
                    data-quick-draft-layer-disclosure="mingming"
                    aria-expanded="false"
                    aria-controls="quick-draft-layer-detail"
                    data-i18n-aria-label="quick_draft_scope_edit"
                  >
                    ▶
                  </button>
                </span>
              </div>
              <div
                class="draft-desk-layer"
                data-quick-draft-adjustment-layer="luoluo"
                data-balloon-help="quick_draft_layer_luoluo_desc"
              >
                <label class="draft-desk-layer-row">
                  <input type="checkbox" data-requires-write data-quick-draft-adjustment-enabled="luoluo" checked />
                  <i data-quick-draft-layer-order="luoluo" aria-hidden="true"></i>
                  <span id="quick-draft-layer-luoluo-label" data-i18n="quick_draft_chip_luoluo">
                    Listener's Ear
                  </span>
                </label>
                <span class="select-wrap-inline">
                  <select
                    data-requires-write
                    data-quick-draft-adjustment-strength="luoluo"
                    aria-labelledby="quick-draft-layer-luoluo-label quick-draft-adjustment-strength-label"
                  >
                    <option value="25" data-i18n="quick_draft_adjustment_light">
                      Light
                    </option>
                    <option value="50" selected data-i18n="quick_draft_adjustment_standard">
                      Normal
                    </option>
                    <option value="75" data-i18n="quick_draft_adjustment_heavy">
                      Strong
                    </option>
                  </select>
                </span>
                <span class="draft-desk-layer-tools">
                  <button
                    class="btn mini-btn draft-desk-layer-solo"
                    type="button"
                    data-lightroom-layer-solo="luoluo"
                    aria-pressed="false"
                    data-i18n-aria-label="lightroom_layer_solo_aria"
                    data-balloon-help="lightroom_layer_solo_help"
                    data-i18n="lightroom_layer_solo"
                  >
                    Δ
                  </button>
                  <button
                    class="btn mini-btn draft-desk-layer-disclosure"
                    type="button"
                    data-quick-draft-layer-disclosure="luoluo"
                    aria-expanded="false"
                    aria-controls="quick-draft-layer-detail"
                    data-i18n-aria-label="quick_draft_scope_edit"
                  >
                    ▶
                  </button>
                </span>
              </div>
              <div
                class="draft-desk-layer"
                data-quick-draft-adjustment-layer="hkrr"
                data-balloon-help="quick_draft_layer_hkrr_desc"
              >
                <label class="draft-desk-layer-row">
                  <input type="checkbox" data-requires-write data-quick-draft-adjustment-enabled="hkrr" checked />
                  <i data-quick-draft-layer-order="hkrr" aria-hidden="true"></i>
                  <span id="quick-draft-layer-hkrr-label" data-i18n="quick_draft_chip_hkrr">
                    HKRR Lift
                  </span>
                </label>
                <span class="select-wrap-inline">
                  <select
                    data-requires-write
                    data-quick-draft-adjustment-strength="hkrr"
                    aria-labelledby="quick-draft-layer-hkrr-label quick-draft-adjustment-strength-label"
                  >
                    <option value="25" data-i18n="quick_draft_adjustment_light">
                      Light
                    </option>
                    <option value="50" selected data-i18n="quick_draft_adjustment_standard">
                      Normal
                    </option>
                    <option value="75" data-i18n="quick_draft_adjustment_heavy">
                      Strong
                    </option>
                  </select>
                </span>
                <span class="draft-desk-layer-tools">
                  <button
                    class="btn mini-btn draft-desk-layer-solo"
                    type="button"
                    data-lightroom-layer-solo="hkrr"
                    aria-pressed="false"
                    data-i18n-aria-label="lightroom_layer_solo_aria"
                    data-balloon-help="lightroom_layer_solo_help"
                    data-i18n="lightroom_layer_solo"
                  >
                    Δ
                  </button>
                  <button
                    class="btn mini-btn draft-desk-layer-disclosure"
                    type="button"
                    data-quick-draft-layer-disclosure="hkrr"
                    aria-expanded="false"
                    aria-controls="quick-draft-layer-detail"
                    data-i18n-aria-label="quick_draft_scope_edit"
                  >
                    ▶
                  </button>
                </span>
              </div>
              <div
                class="draft-desk-layer"
                data-quick-draft-adjustment-layer="density"
                data-balloon-help="quick_draft_layer_density_desc"
              >
                <label class="draft-desk-layer-row">
                  <input type="checkbox" data-requires-write data-quick-draft-adjustment-enabled="density" checked />
                  <i data-quick-draft-layer-order="density" aria-hidden="true"></i>
                  <span id="quick-draft-layer-density-label" data-i18n="quick_draft_adjustment_density">
                    Density
                  </span>
                </label>
                <span class="select-wrap-inline">
                  <select
                    data-requires-write
                    data-quick-draft-adjustment-strength="density"
                    aria-labelledby="quick-draft-layer-density-label quick-draft-adjustment-strength-label"
                  >
                    <option value="25" data-i18n="quick_draft_adjustment_density_light">
                      Less
                    </option>
                    <option value="50" selected data-i18n="quick_draft_adjustment_density_standard">
                      Normal
                    </option>
                    <option value="75" data-i18n="quick_draft_adjustment_density_heavy">
                      More
                    </option>
                  </select>
                </span>
                <span class="draft-desk-layer-tools">
                  <button
                    class="btn mini-btn draft-desk-layer-solo"
                    type="button"
                    data-lightroom-layer-solo="density"
                    aria-pressed="false"
                    data-i18n-aria-label="lightroom_layer_solo_aria"
                    data-balloon-help="lightroom_layer_solo_help"
                    data-i18n="lightroom_layer_solo"
                  >
                    Δ
                  </button>
                  <button
                    class="btn mini-btn draft-desk-layer-disclosure"
                    type="button"
                    data-quick-draft-layer-disclosure="density"
                    aria-expanded="false"
                    aria-controls="quick-draft-layer-detail"
                    data-i18n-aria-label="quick_draft_scope_edit"
                  >
                    ▶
                  </button>
                </span>
              </div>
            </div>
            <div class="draft-desk-presets" data-balloon-help="lightroom_presets_help">
              <span class="select-wrap-inline">
                <select data-lightroom-preset-select data-i18n-aria-label="lightroom_preset_label">
                  <option value="" data-i18n="lightroom_preset_none">
                    No presets yet
                  </option>
                </select>
              </span>
              <button
                class="btn mini-btn"
                type="button"
                data-requires-write
                data-lightroom-preset-apply
                data-i18n="lightroom_preset_apply"
              >
                Apply
              </button>
              <button class="btn mini-btn" type="button" data-lightroom-preset-save data-i18n="lightroom_preset_save">
                Save as…
              </button>
              <button
                class="btn mini-btn"
                type="button"
                data-requires-write
                data-lightroom-preset-delete
                data-i18n="lightroom_preset_delete"
              >
                Remove
              </button>
            </div>
            <div class="draft-desk-layer-scope-row">
              <span data-quick-draft-active-layer-scope></span>
              <button
                class="btn mini-btn"
                type="button"
                data-quick-draft-layer-toggle
                aria-expanded="false"
                aria-controls="quick-draft-layer-detail"
                data-i18n="quick_draft_scope_edit"
              >
                Edit…
              </button>
            </div>
            <div class="draft-desk-layer-detail" id="quick-draft-layer-detail" hidden>
              <p data-quick-draft-active-layer-description></p>
              <div class="draft-desk-layer-edit-controls">
                <input
                  type="text"
                  inputmode="text"
                  data-quick-draft-active-layer-mask
                  data-i18n-placeholder="quick_draft_adjustment_mask_placeholder"
                  data-i18n-aria-label="quick_draft_adjustment_mask_aria"
                />
                <button
                  type="button"
                  class="btn mini-btn"
                  data-quick-draft-active-layer-scope-selection
                  data-i18n="quick_draft_scope_selection"
                >
                  Sel
                </button>
                <button
                  type="button"
                  class="btn mini-btn"
                  data-quick-draft-active-layer-move
                  data-direction="-1"
                  data-i18n-aria-label="quick_draft_adjustment_move_up"
                >
                  ▲
                </button>
                <button
                  type="button"
                  class="btn mini-btn"
                  data-quick-draft-active-layer-move
                  data-direction="1"
                  data-i18n-aria-label="quick_draft_adjustment_move_down"
                >
                  ▼
                </button>
              </div>
            </div>
            <div class="draft-desk-protect">
              <b data-i18n="quick_draft_protected_label">Protection</b>
              <div class="draft-desk-protect-summary">
                <span data-quick-draft-protected-summary></span>
                <button
                  type="button"
                  class="btn mini-btn"
                  data-quick-draft-protect-toggle
                  aria-expanded="false"
                  aria-controls="quick-draft-protect-detail"
                  data-i18n="quick_draft_protect_view"
                >
                  View
                </button>
              </div>
              <div class="draft-desk-protect-detail" id="quick-draft-protect-detail" hidden>
                <input
                  type="text"
                  inputmode="text"
                  data-quick-draft-protected-ranges
                  data-i18n-placeholder="quick_draft_protected_placeholder"
                  data-i18n-aria-label="quick_draft_protected_aria"
                />
              </div>
              <button
                type="button"
                class="btn mini-btn"
                data-requires-write
                data-quick-draft-protect-selection
                data-i18n="quick_draft_protect_selection"
                data-balloon-help="balloon_qd_protect"
              >
                Protect Selection
              </button>
            </div>
          </section>
          <section
            class="draft-desk-inspector-section draft-desk-versions-section"
            data-balloon-help="balloon_qd_versions"
          >
            <div class="draft-desk-region-head">
              <b data-i18n="quick_draft_versions">Versions</b>
            </div>
            <div id="quick-draft-versions-list" class="draft-desk-versions-list"></div>
          </section>
        </aside>
      </div>
      <footer class="lightroom-actions">
        {/* Segmented control, not a row of push buttons. aria-pressed
                   is the slider; the tab strip beside it uses aria-selected. */}
        {/* biome-ignore lint/a11y/useSemanticElements: the classic markup's role on this element, kept as it was */}
        <span class="view-switch quick-draft-track-toggle" role="group" data-i18n-aria-label="lightroom_track_group">
          <button
            type="button"
            class="view-switch-option"
            data-quick-draft-track="interest"
            aria-pressed="true"
            data-i18n="lightroom_track_interest"
            data-balloon-help="balloon_lightroom_tracks"
          >
            Interest
          </button>
          <button
            type="button"
            class="view-switch-option"
            data-quick-draft-track="content"
            aria-pressed="false"
            data-i18n="lightroom_track_content"
          >
            Content
          </button>
          <button
            type="button"
            class="view-switch-option"
            data-quick-draft-track="split"
            aria-pressed="false"
            data-i18n="lightroom_track_split"
          >
            Side by Side
          </button>
        </span>
        {/* Real segmented control (.view-switch / .view-switch-option —
                   the same part ClioStage's and Time Machine's view rows use),
                   here in its tab-strip ARIA pattern: three real panels, one
                   selected. */}
        <span
          class="view-switch draft-desk-display-switch"
          role="tablist"
          data-i18n-aria-label="quick_draft_view_label"
        >
          <button
            class="view-switch-option"
            type="button"
            role="tab"
            id="quick-draft-toggle-grain"
            data-quick-draft-display="grain"
            aria-controls="lightroom-paper-view"
            aria-selected="false"
            data-i18n="quick_draft_grain"
            data-balloon-help="quick_draft_grain_balloon"
          >
            Grain
          </button>
          <button
            class="view-switch-option is-active"
            type="button"
            role="tab"
            id="quick-draft-toggle-composite"
            data-quick-draft-display="read"
            aria-controls="lightroom-paper-view"
            aria-selected="true"
            data-i18n="quick_draft_composite"
            data-balloon-help="quick_draft_composite_balloon"
          >
            Read
          </button>
          <button
            class="view-switch-option"
            type="button"
            role="tab"
            id="quick-draft-toggle-listen"
            data-quick-draft-display="listen"
            aria-controls="lightroom-paper-view"
            aria-selected="false"
            data-i18n="quick_draft_listen"
            data-balloon-help="quick_draft_listen_balloon"
          >
            Listen
          </button>
        </span>
        <button
          class="btn draft-desk-lightroom-stack"
          type="button"
          data-action="lightroom-toggle-inspector"
          data-i18n="quick_draft_adjustments_label"
        >
          Adjustments
        </button>
        <button
          class="btn"
          type="button"
          data-lightroom-compare-toggle
          aria-pressed="false"
          data-balloon-help="lightroom_compare_help"
          data-i18n="lightroom_compare"
        >
          Compare
        </button>
        <span class="draft-desk-action-gap"></span>
        <button
          class="btn door"
          id="quick-draft-display-body"
          type="button"
          data-quick-draft-display="body"
          data-i18n="lightroom_back_to_draft"
          data-balloon-help="balloon_lightroom_back"
        >
          Back to the Draft
        </button>
        {/* The darkroom's own two verbs sit in its footer, on every screen.
                   They lived only in a drawer row the desktop never showed, so
                   the window offered 23 controls and not one of them developed. */}
        <button
          type="button"
          class="btn"
          data-quick-draft-adjustment-apply
          data-i18n="quick_draft_preview_adjustments"
          data-balloon-help="balloon_qd_apply"
        >
          Preview
        </button>
        <button
          type="button"
          class="btn"
          data-requires-write
          data-writes-document
          data-quick-draft-adjustment-develop
          data-i18n="quick_draft_develop"
          data-balloon-help="balloon_qd_develop"
        >
          Develop
        </button>
      </footer>
    </>
  );
}

function Runs({ runs, kind }: { runs: LightroomRun[]; kind: string }) {
  return (
    <>
      {runPieces(runs, kind).map((piece, index) =>
        piece.changed ? <mark class={`lightroom-changed is-${piece.kind}`}>{piece.text || null}</mark> : preLead(piece.text, index === 0),
      )}
    </>
  );
}

// The old paper was HTML parsed by the browser, which drops one newline
// right after a <pre> start tag; text that is the pre's first child keeps
// that rule here so the paper reads as it did.
function preLead(text: string, first: boolean): string | null {
  const kept = first && text.startsWith("\n") ? text.slice(1) : text;
  return kept || null;
}

/** The paper while one layer is soloed: the note, then what that layer changed. */
export function LightroomSoloPaperView({ paper }: { paper: LightroomSoloPaper }) {
  return (
    <>
      <p class="quick-draft-grain-note">{paper.summary || null}</p>
      <pre class="quick-draft-grain-body lightroom-changes">
        <Runs runs={paper.after} kind="after" />
      </pre>
    </>
  );
}

/** The paper while comparing: one column marked up, or the two texts side by side. */
export function LightroomComparePaperView({ paper }: { paper: LightroomComparePaper }) {
  if (paper.mode === "split") {
    return (
      <>
        <p class="quick-draft-grain-note">{paper.note || null}</p>
        <pre class="quick-draft-grain-body lightroom-changes">
          {paper.segments.map((segment, index) =>
            segment.tag === "text" ? (
              preLead(segment.text, index === 0)
            ) : segment.tag === "del" ? (
              <del class="lightroom-changed is-before">{segment.text}</del>
            ) : (
              <mark class="lightroom-changed is-after">{segment.text}</mark>
            ),
          )}
        </pre>
      </>
    );
  }
  return (
    <>
      <p class="quick-draft-grain-note">{paper.note || null}</p>
      <div class="lightroom-compare-sides">
        <section>
          <h4>{paper.beforeLabel || null}</h4>
          <pre class="quick-draft-grain-body lightroom-changes">
            <Runs runs={paper.before} kind="before" />
          </pre>
        </section>
        <section>
          <h4>{paper.afterLabel || null}</h4>
          <pre class="quick-draft-grain-body lightroom-changes">
            <Runs runs={paper.after} kind="after" />
          </pre>
        </section>
      </div>
    </>
  );
}

function NoticeButton({ label, action }: { label: string; action: string }) {
  return (
    <button type="button" class="btn mini-btn" {...{ [action]: "" }}>
      {label || null}
    </button>
  );
}

function CompareBar({ bar }: { bar: LightroomCompareBarView }) {
  return (
    <div class="lightroom-notice is-compare">
      <span>{bar.label || null}</span>
      <span class="select-wrap-inline">
        <select data-lightroom-compare-source="" aria-label={bar.label}>
          {bar.options.map((option) => (
            <option value={option.id} selected={option.selected}>
              {option.label || null}
            </option>
          ))}
        </select>
      </span>
      {/* biome-ignore lint/a11y/useSemanticElements: the classic markup's role on this element, kept as it was */}
      <span class="view-switch" role="group">
        {bar.modes.map(({ mode, label }) => (
          <button
            type="button"
            class={`view-switch-option${bar.mode === mode ? " is-active" : ""}`}
            data-lightroom-compare-mode={mode}
            aria-pressed={bar.mode === mode ? "true" : "false"}
          >
            {label || null}
          </button>
        ))}
      </span>
      <small>{bar.hint || null}</small>
      <NoticeButton label={bar.close} action="data-lightroom-compare-close" />
    </div>
  );
}

/** The notices above the paper: a stale negative, a soloed layer, the compare bar. */
export function LightroomNotices({ notices }: { notices: LightroomNoticesView }) {
  return (
    <>
      {notices.stale ? (
        <div class="lightroom-notice is-stale" role="status">
          <span>{notices.stale.text || null}</span>
          <NoticeButton label={notices.stale.button} action="data-lightroom-reshoot" />
        </div>
      ) : null}
      {notices.solo ? (
        <div class="lightroom-notice is-solo">
          <span>{notices.solo.text || null}</span>
          <NoticeButton label={notices.solo.button} action="data-lightroom-solo-clear" />
        </div>
      ) : null}
      {notices.compare ? <CompareBar bar={notices.compare} /> : null}
    </>
  );
}

/** The preset picker's options: the prompt row first, then one row per preset. */
export function LightroomPresetOptions({ options }: { options: LightroomPresetOption[] }) {
  return (
    <>
      {options.map((option) => (
        <option value={option.value}>{option.label || null}</option>
      ))}
    </>
  );
}

/** A menu that names objects: its rows, or the one line that says there are none. */
export function LightroomMenuRows({ rows, empty }: { rows: LightroomMenuRow[]; empty: string }) {
  if (!rows.length) return <div class="menu-section-label">{empty || null}</div>;
  return (
    <>
      {rows.map((row) => (
        <button type="button" data-action={row.action} class={row.checked === true ? "is-checked" : undefined}>
          {row.label || null}
        </button>
      ))}
    </>
  );
}
