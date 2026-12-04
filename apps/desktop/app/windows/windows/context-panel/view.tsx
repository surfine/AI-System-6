// The Context Panel's two header rows. Pure: the window resolves the labels and
// the badges; the item bodies and the per-item buttons stay with the window.

export interface ContextLoadoutHeaderViewProps {
  label: string;
  tokens: string;
}

export function ContextLoadoutHeaderView({ label, tokens }: ContextLoadoutHeaderViewProps) {
  return (
    <div class="context-header">
      <strong>{label}</strong>
      <span>{tokens}</span>
    </div>
  );
}

export interface ContextSourceHeaderViewProps {
  label: string;
  badge: string;
}

export function ContextSourceHeaderView({ label, badge }: ContextSourceHeaderViewProps) {
  // The window's own (already classed) header div is the host; the component
  // supplies exactly the two children the classic markup put inside it.
  return (
    <>
      <strong title={label}>{label}</strong>
      <span>{badge}</span>
    </>
  );
}
