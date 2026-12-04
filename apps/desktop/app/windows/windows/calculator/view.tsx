// The Calculator's keypad: the eighteen keys that used to be static markup in
// index.html, in the same order with the same labels and classes. Each key
// sends ASCII through data-calc (the multiply key sends "*" and shows "×"); the
// grid's one click listener (on #calculator-keys) stays with the window.
//
// The display is not here: #calculator-display is a read-only input the
// window writes, and an input stays the shell's (IME ruling 2026-11-17).

const KEYS: ReadonlyArray<readonly [send: string, label: string, className?: string]> = [
  ["clear", "C"],
  ["=", "="],
  ["/", "÷"],
  ["*", "×"],
  ["7", "7"],
  ["8", "8"],
  ["9", "9"],
  ["-", "−"],
  ["4", "4"],
  ["5", "5"],
  ["6", "6"],
  ["+", "+"],
  ["1", "1"],
  ["2", "2"],
  ["3", "3"],
  ["=", "=", "calculator-equals"],
  ["0", "0", "calculator-zero"],
  [".", "."],
];

export function CalculatorKeysView() {
  return (
    <>
      {KEYS.map(([send, label, className], index) => (
        // The keypad is fixed; "=" appears twice, so the position is the identity.
        <button key={index} type="button" data-calc={send} class={className}>
          {label}
        </button>
      ))}
    </>
  );
}
