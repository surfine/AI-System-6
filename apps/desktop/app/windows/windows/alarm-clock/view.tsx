// The Alarm Clock's Agent mode button, the content inside it: the plus-shaped
// mark and the visually hidden label. Pure; the window owns the button (role,
// tab stop, dataset) and draws this into it.

export function AlarmClockAgentButtonView({ label }: { label: string }) {
  return (
    <>
      <svg
        class="alarm-clock-mode-icon"
        width="11"
        height="11"
        viewBox="0 0 11 11"
        aria-hidden="true"
        focusable="false"
      >
        <path d="M5 0h1v11H5zM0 5h11v1H0zM4 4h3v3H4zM2 2h1v1H2zM8 2h1v1H8zM2 8h1v1H2zM8 8h1v1H8z" />
      </svg>
      <span class="visually-hidden">{label}</span>
    </>
  );
}
