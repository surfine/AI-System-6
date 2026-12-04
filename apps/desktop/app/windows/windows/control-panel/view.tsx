// The Control Panel's tab strip, a pure function of the selected section. The
// markup is the one index.html ships (the tablist, its ids, aria and the era
// tokens read it unchanged); the window draws it into .control-chooser. The
// panels the tabs control hold the settings' text fields, so they are not
// drawn here.

import type { ControlTabRow } from "./model.ts";

export function ControlTabsView({
  tabs,
  active,
  label,
  onSelect,
}: {
  tabs: readonly ControlTabRow[];
  active: string;
  label: (key: string) => string;
  onSelect: (name: string) => void;
}) {
  return (
    <>
      {tabs.map((tab) => {
        const selected = tab.name === active;
        return (
          <button
            key={tab.name}
            class={selected ? "system-tab is-active" : "system-tab"}
            id={`control-tab-${tab.name}`}
            type="button"
            role="tab"
            aria-selected={selected ? "true" : "false"}
            aria-controls={`control-panel-${tab.name}`}
            data-control-tab={tab.name}
            onClick={() => onSelect(tab.name)}
          >
            <span class="sys-icon" data-system-icon={tab.icon} aria-hidden="true" />
            <span class="control-chooser-label" data-i18n={tab.i18n}>
              {label(tab.i18n)}
            </span>
          </button>
        );
      })}
    </>
  );
}
