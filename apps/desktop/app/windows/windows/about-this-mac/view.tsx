// About This Mac's masthead drawing: the compact Mac in plain 1-bit front view
// (screen, floppy slot, foot), stroked in currentColor so each era's ink
// dresses it. Pure; the window draws it into the machine mark's span.

export function MachineMarkView() {
  return (
    <svg width="46" height="52" viewBox="0 0 48 54" fill="none" aria-hidden="true">
      <rect x="3" y="2" width="42" height="44" rx="3" stroke="currentColor" stroke-width="2" />
      <rect x="9" y="8" width="30" height="20" stroke="currentColor" stroke-width="2" />
      <rect x="27" y="36" width="11" height="3" fill="currentColor" />
      <rect x="12" y="49" width="24" height="3" fill="currentColor" />
    </svg>
  );
}
