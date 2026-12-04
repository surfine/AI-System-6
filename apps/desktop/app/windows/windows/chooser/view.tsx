// The Chooser window's views, pure functions of their props: the driver rail
// and its roving selection, the pickers' option lists, the tool-permission
// groups, the per-guest project mount list and the recent-calls rows. The
// window resolves the strings and the records and passes them in; these
// components only draw the classic markup, so the stylesheet and every
// appearance read it unchanged.
//
// The rail element (.chooser-drivers), the pickers, the groups host and the
// lists are the shell's (index.html, or the section markup window.ts builds);
// the window draws these rows into them, so a view never owns the slot.

import type { ChooserCallRow, ChooserMountRow, ChooserOptionRow, ChooserTabRow, ChooserToolGroup } from "./model.ts";

export function ChooserRailView({ tabs, active }: { tabs: readonly ChooserTabRow[]; active: string }) {
  return (
    <>
      {tabs.map((tab) => {
        const selected = tab.id === active;
        return (
          <button
            key={tab.id}
            class={selected ? "system-tab is-active" : "system-tab"}
            type="button"
            role="tab"
            id={`chooser-tab-${tab.id}`}
            data-chooser-driver={tab.id}
            aria-controls={tab.controls}
            aria-selected={selected ? "true" : "false"}
            tabIndex={selected ? 0 : -1}
          >
            <span class="sys-icon" data-system-icon={tab.icon} aria-hidden="true" />
            <span class="control-chooser-label" data-i18n={tab.i18n ?? undefined}>
              {tab.label}
            </span>
          </button>
        );
      })}
    </>
  );
}

export function ChooserOptionsView({ options }: { options: readonly ChooserOptionRow[] }) {
  return (
    <>
      {options.map((option) => (
        <option key={option.value} value={option.value}>
          {option.label}
        </option>
      ))}
    </>
  );
}

export function ChooserToolGroupsView({ groups }: { groups: readonly ChooserToolGroup[] }) {
  return (
    <>
      {groups.map((group) => (
        <details class="chooser-tool-group" data-level={group.level} open={group.open}>
          <summary>
            {group.label}
            <span class="chooser-tool-count">{String(group.count)}</span>
          </summary>
          <ul class="chooser-tool-list">
            {group.tools.map((tool) => (
              <li key={tool.name} class={tool.changed ? "chooser-tool is-changed" : "chooser-tool"}>
                <span class="chooser-tool-name" title={tool.name}>
                  {tool.title}
                </span>
                <div class="select-wrap">
                  <select data-tool-rule={tool.name} aria-label={tool.title} value={tool.rule}>
                    {tool.options.map((option) => (
                      <option key={option.value} value={option.value}>
                        {option.label}
                      </option>
                    ))}
                  </select>
                </div>
              </li>
            ))}
          </ul>
        </details>
      ))}
    </>
  );
}

export function ChooserMountListView({ rows }: { rows: readonly ChooserMountRow[] }) {
  return (
    <>
      {rows.map((row) => (
        <li key={row.id}>
          <label class="chooser-mount-project">
            <input type="checkbox" value={row.id} checked={row.checked} />
            <span>{row.name}</span>
          </label>
        </li>
      ))}
    </>
  );
}

export function ChooserCallsView({ rows }: { rows: readonly ChooserCallRow[] }) {
  return (
    <>
      {rows.map((row, index) => (
        <li key={`${row.at}|${row.tool}|${index}`} class={`chooser-call is-${row.status}`} title={row.title}>
          <time class="chooser-call-time" dateTime={row.at}>
            {row.time}
          </time>
          <span class="chooser-call-what">
            <b>{row.tool}</b>
            {row.guest ? <span class="chooser-call-guest">{row.guest}</span> : null}
            {row.args ? <span class="chooser-call-args">{row.args}</span> : null}
          </span>
          <span class="chooser-call-result">{row.result}</span>
        </li>
      ))}
    </>
  );
}
