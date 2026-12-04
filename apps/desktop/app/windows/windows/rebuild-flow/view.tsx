// Rebuild Flow's empty note and checks list. Pure: the window resolves the
// words; the section rows (with their inline title/quote inputs) stay in the
// window as strings, because that is the typing surface and it must not be
// rebuilt by a component draw.

export interface RebuildEmptyViewProps {
  title: string;
  rule: string;
  edit: string;
}

export function RebuildEmptyView({ title, rule, edit }: RebuildEmptyViewProps) {
  return (
    <div class="rebuild-empty">
      <p>
        <b>{title}</b>
      </p>
      <p>{rule}</p>
      <p>{edit}</p>
    </div>
  );
}

export interface RebuildChecksViewProps {
  lines: Array<[string, string]>;
  summary: string;
}

export function RebuildChecksView({ lines, summary }: RebuildChecksViewProps) {
  const marks: Record<string, string> = { ok: "✓", warn: "!", bad: "✕" };
  return (
    <>
      {lines.map(([kind, text]) => (
        <p class={`is-${kind}`}>
          <span aria-hidden="true">{marks[kind]}</span>
          <span>{text}</span>
        </p>
      ))}
      <p class="rebuild-summary">{summary}</p>
    </>
  );
}

export function RebuildFailureView({ failure }: { failure: string }) {
  return (
    <p class="is-warn">
      <span aria-hidden="true">!</span>
      <span>{failure}</span>
    </p>
  );
}

// The source picker's option list, drawn into the window's select. `selected`
// is set as the property and `defaultSelected` as well, so the markup carries
// the `selected` attribute the classic option list had and a reused node
// follows the state rather than the user's last pick.
export interface RebuildSourceOptionRow {
  value: string;
  label: string;
  disabled?: boolean | undefined;
}

export function RebuildSourceOptionsView({
  options,
  selected,
}: {
  options: readonly RebuildSourceOptionRow[];
  selected: string;
}) {
  return (
    <>
      {options.map((option) => {
        const on = option.value === selected;
        const defaultSelectedProp: { defaultSelected: boolean } = { defaultSelected: on };
        return (
          <option value={option.value} disabled={option.disabled === true} selected={on} {...defaultSelectedProp}>
            {option.label}
          </option>
        );
      })}
    </>
  );
}
