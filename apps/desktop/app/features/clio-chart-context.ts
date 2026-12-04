// @ts-check
// The chart copy's context strip on the ordinary desk. One strip above the
// grid and, while a copy is open, one small panel to edit it and adopt it
// back. The engine, its history and its owner write-back stay ClioChart's own:
// this file only mounts the v5.1 strip over the real window and lends the
// copy session a place to be edited. It never covers the grid. The design lab
// fixture mounts its own shell; this stands aside whenever that is present.
import { tr } from "../core/config.ts";
(function () {
  "use strict";
  if (window.AISystem6ClioChartContext) return;

  /* The vendor integration is declared only as far as the first use; the copy
   * session also drives reconcile() and cancel(), which the runtime adapter has
   * and the declaration does not name. */
  type ChartIntegration=ReturnType<NonNullable<Window["ClioWorksChart"]>["create"]>;

type ChartAdapter=ChartIntegration["adapter"];

type ChartCopyAdapter=ChartAdapter&{
frame: ChartAdapter["frame"]&{
reconcile: () => Promise<{ status?: string; code?: string; }>;
cancel: () => Promise<{ status?: string; code?: string; }>;
};
};

type ContextStrip=ReturnType<NonNullable<Window["ClioWorksContextStrip"]>["attachContextStrip"]>;

type ChartCopySession={
adapter: ChartCopyAdapter;
strip: ContextStrip;
frameOpen: () => boolean;
dispose: () => Promise<void>;
};

  let live: ChartCopySession|null = null;

  const fixtureActive = () => new URLSearchParams(location.search).has("fixture") || !!document.getElementById("cw3-mount");

  // The vendor's selection label starts in its own Chinese; the desk owns the
  // writer's language, so the host overwrites the label table from the
  // translation files — at attach, and again whenever the language changes
  // (applyLanguage calls applyLabels).
  function applyUiModelLabels() {
    const model = window.ClioWorksUIModel;
    if (!model?.setSelectionLabels) return;
    model.setSelectionLabels({
      document: tr("clioworks_selection_document"),
      mixed: (count: number) => tr("clioworks_selection_mixed", count),
      object: tr("clioworks_selection_kind_object"),
      embedded: tr("clioworks_selection_embedded"),
      kinds: {
        text: tr("clioworks_selection_kind_text"),
        table: tr("clioworks_selection_kind_table"),
        chart: tr("clioworks_selection_kind_chart"),
        image: tr("clioworks_selection_kind_image"),
        shape: tr("clioworks_selection_kind_shape"),
        group: tr("clioworks_selection_kind_group"),
        page: tr("clioworks_selection_kind_page"),
        opaque: tr("clioworks_selection_kind_opaque"),
      },
    });
    live?.strip?.refresh?.();
  }

  function attach() {
    if (live) return live;
    if (fixtureActive()) return null;
    const split = document.getElementById("clio-chart-split");
    const pane = split?.parentElement;
    if (!pane || !window.ClioWorksChart || !window.ClioWorksContextStrip || !window.ClioWorksUIModel) return null;
    applyUiModelLabels();
    const D = window.ClioWorksDOM;
    const U = window.ClioWorksComponents;
    const integration = window.ClioWorksChart.create(window);
    const adapter = (integration.adapter as ChartCopyAdapter);
    const report = (error: unknown) => window.setClioChartStatus?.(String((error as { message?: unknown } | null)?.message || error));

    // The kit's layout rules are scoped to .cw-native; the host only wraps the
    // strip and the panel, so the grid keeps its own pane and its interaction.
    const host = D.h("div", { class: "cw-root cw-native cw5-chart-host" });
    host.style.cssText = "block-size:auto;flex:none;";
    const anchor = D.h("div", { hidden: true });
    const panel = D.h("div", { class: "cw5-copy", hidden: true });
    host.append(anchor, panel);
    pane.insertBefore(host, split);

    const run = async (id: string) => {
      const context = adapter.getContext();
      const verdict = window.ClioWorksUIModel.commandState(id, context);
      if (!verdict.enabled) return { status: "blocked", code: verdict.code, message: verdict.reason };
      const result = await adapter.execute(id, { expectedContext: context });
      if (result?.status !== "ok" && result?.message) report(result.message);
      return result;
    };
    const strip = window.ClioWorksContextStrip.attachContextStrip({
      mounted: { editor: anchor, execute: run, captureSelection() {} },
      adapter,
      onError: report,
    });

    const input = (value: string, label: string, onChange: (value: string) => void) => {
      const field = D.h("input", { type: "text", "aria-label": label });
      field.value = value;
      field.addEventListener("change", () => onChange(field.value));
      return field;
    };
    // The draft grid is built once per open copy: rebuilding it on every
    // notification would destroy the field the writer just tabbed into.
    let adopt: HTMLButtonElement|null = null;
    let cancel: HTMLButtonElement|null = null;
    function buildPanel() {
      const table = adapter.frame.draftTable();
      const grid = D.h("table", { class: "clio-chart-grid" });
      if (table) {
        grid.append(D.h("thead", {}, D.h("tr", {}, [D.h("th", { text: table.labelColumn?.text || "" }), ...table.columns.map((c) => D.h("th", { text: c.text }))])));
        grid.append(D.h("tbody", {}, table.rows.map((row, r) => D.h("tr", {}, [
          D.h("td", {}, input(row.label, row.label, (value) => adapter.frame.edit({ kind: "set-label", row: r, value }))),
          ...row.cells.map((cell, c) => D.h("td", {}, input(cell.text, `${row.label} ${table.columns[c]?.text || ""}`, (value) => adapter.frame.edit({ kind: "set-cell", row: r, column: c, value })))),
        ]))));
      }
      adopt = U.button({
        label: tr("clio_chart_copy_adopt"), primary: true,
        onClick: async () => {
          const result = await adapter.frame.adopt();
          if (result?.status !== "ok") report(tr("clio_chart_copy_failed", result?.code || ""));
        },
      });
      cancel = U.button({
        label: tr("cancel"),
        onClick: async () => {
          const result = await settleAndCancel(adapter);
          if (result?.status !== "ok") report(tr("clio_chart_copy_failed", result?.code || ""));
        },
      });
      panel.replaceChildren(
        D.h("p", { class: "cw5-copy-hint", text: tr("clio_chart_copy_hint") }),
        D.h("div", { class: "cw5-copy-grid" }, grid),
        D.h("div", { class: "cw5-copy-actions" }, [adopt, cancel]),
      );
    }
    function renderPanel() {
      const snap = adapter.frame.snapshot();
      if (!snap || snap.state === "idle" || snap.state === "disposed") {
        panel.hidden = true;
        panel.replaceChildren();
        adopt = cancel = null;
        return;
      }
      // The draft exists only once the copy has opened; build when it arrives.
      if (!adopt || (!panel.querySelector("input") && adapter.frame.draftTable())) buildPanel();
      const busy = ["opening", "preparing", "committing", "reconciling"].includes(String(snap.state || ""));
      (adopt as HTMLButtonElement).disabled = busy || snap.state === "uncertain" || !snap.dirty;
      (cancel as HTMLButtonElement).disabled = busy;
      panel.hidden = false;
    }
    const stopPanel = (adapter.subscribe as ((fn: () => void) => () => void))(renderPanel);
    renderPanel();

    live = {
      adapter,
      strip,
      frameOpen: () => (adapter.frame.snapshot()?.state || "idle") !== "idle",
      async dispose() {
        await settleAndCancel(adapter);
        stopPanel();
        strip.dispose();
        integration.dispose();
        host.remove();
        live = null;
      },
    };
    return live;
  }

  // An open copy must end before its table goes away. A commit in flight is
  // waited out; one whose outcome was lost is asked of the engine first, so a
  // refused discard never leaves the old copy able to land on a new table.
  async function settleAndCancel(adapter: ChartCopyAdapter) {
    for (let i = 0; i < 100; i += 1) {
      const state = adapter.frame.snapshot()?.state || "idle";
      if (state === "idle" || state === "disposed") return { status: "ok" };
      if (state === "uncertain") {
        const settled = await adapter.frame.reconcile();
        if (settled?.status !== "ok") return settled;
      } else if (["opening", "preparing", "committing", "reconciling"].includes(state)) {
        await new Promise((resolve) => setTimeout(resolve, 20));
      } else {
        return adapter.frame.cancel();
      }
    }
    return { status: "blocked", code: "COMMIT_BUSY" };
  }

  window.AISystem6ClioChartContext = {
    attach,
    detach: () => live?.dispose(),
    current: () => live,
    applyLabels: applyUiModelLabels,
    // A different table arrived: an open copy was made from the old one.
    async tableChanged() {
      if (live?.frameOpen()) {
        const ended = await settleAndCancel(live.adapter);
        if (ended?.status !== "ok") window.setClioChartStatus?.(tr("clio_chart_copy_failed", ended?.code || ""));
      }
      return attach();
    },
  };
})();
