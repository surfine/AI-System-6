// The Calculator desk accessory.
//
// It could not add. `calculateExpression` evaluated with
// `Function("return (" + expression + ")")`, and the product's own CSP sets
// `script-src 'self'` with no `'unsafe-eval'` — so that call threw everywhere
// the CSP is enforced, which is `npm start` and the Mac app, and the throw was
// caught and displayed as "Error". Every operation, including 1+2.
//
// Nothing static could have caught it and a console could not either: DevTools
// evaluation is exempt from CSP, so `Function()` answers 56 there while the
// same call inside the page is blocked. It was found by pressing the keys.

import { createAppBootVm } from "../helpers/app-boot-vm.mjs";
import { createFeatureTest } from "../helpers/feature-test-harness.mjs";

const test = createFeatureTest("calculator");

// Run the evaluator the desk installs rather than assert its shape.
const vmw = createAppBootVm();
await vmw.settleBoot();
// The Calculator rides the lazy small-windows bundle: the booted desk has not
// loaded it, and opening the window is what brings it in and draws the keys.
test.assert(
  vmw.run('typeof evaluateArithmetic') === "undefined" && vmw.run('document.querySelectorAll("#calculator-keys [data-calc]").length') === 0,
  "the booted desk has neither the evaluator nor the keypad before the Calculator first opens",
);
await vmw.run('window.AISystem6WindowManager.openWindow("calculator")');
test.assert(
  vmw.run('document.querySelector(\'[data-window="calculator"]\').classList.contains("is-hidden")') === false
    && vmw.run('document.querySelectorAll("#calculator-keys [data-calc]").length') === 18,
  `the first open loads the window and shows its eighteen keys (${vmw.run('document.querySelectorAll("#calculator-keys [data-calc]").length')})`,
);
// The product's CSP has no 'unsafe-eval': code generation from strings throws there. Take both
// routes away from the page world after boot, so any arithmetic that still goes through them
// answers "Error"/throws below instead of 56.
vmw.run(`
  globalThis.Function = function Function() { throw new EvalError("unsafe-eval is blocked by the CSP"); };
  globalThis.eval = function eval() { throw new EvalError("unsafe-eval is blocked by the CSP"); };
`);
const evaluate = (expression) => vmw.run(`evaluateArithmetic(${JSON.stringify(expression)})`);

const cases = [
  ["1+2", 3],
  ["7*8", 56],
  ["9-4", 5],
  ["8/2", 4],
  ["1.5+2.25", 3.75],
  // Precedence is the thing a naive left-to-right calculator gets wrong.
  ["2+3*4", 14],
  ["10-2*3", 4],
  ["(2+3)*4", 20],
  // A leading minus is a sign, not a subtraction with nothing on its left.
  ["-5+8", 3],
  ["(-4)*3", -12],
];
cases.forEach(([expression, expected]) => {
  test.assert(evaluate(expression) === expected, `${expression} = ${expected}`);
});

// Refused rather than guessed at. Infinity is not a number a calculator should
// show, and a half-typed expression is not an answer.
[["5/0", "divide by zero"], ["1+", "a trailing operator"], ["(1+2", "an unclosed bracket"], ["1+2)", "an unopened bracket"], ["", "nothing at all"]]
  .forEach(([expression, why]) => {
    test.assert(evaluate(expression) === null, `${why} is refused, not answered`);
  });

// The keypad sends ASCII through data-calc; the display glyphs are a rendering
// concern, and calculateExpression translates them back before evaluating.
test.assert(
  vmw.run('document.querySelector(\'#calculator-keys [data-calc="*"]\')?.textContent') === "×",
  "the multiply key sends ASCII and shows the display glyph",
);

// The keys really add, clicked through the drawn keypad and the shipped display.
const click = (keys) => vmw.run(`[${keys.map((key) => JSON.stringify(key)).join(",")}].forEach((key) => calculatorKeys.dispatchEvent({ type: "click", target: document.querySelector('#calculator-keys [data-calc="' + key + '"]') }))`);
click(["clear", "1", "+", "2", "="]);
test.assert(
  vmw.run('calculatorDisplay.value') === "3",
  `pressing the keys computes 1+2 (display ${vmw.run("calculatorDisplay.value")})`,
);
vmw.run('pressCalculatorKey("clear"); pressCalculatorKey("7"); pressCalculatorKey("*"); pressCalculatorKey("8"); pressCalculatorKey("=")');
test.assert(vmw.run('calculatorDisplay.value') === "56", "the multiply key computes through its display glyph");
vmw.run('pressCalculatorKey("clear"); pressCalculatorKey("8"); pressCalculatorKey("/"); pressCalculatorKey("2")');
test.assert(vmw.run('calculatorDisplay.value') === "8÷2", "the divide key shows the display glyph, not the ASCII it sends");
vmw.run('pressCalculatorKey("=")');
test.assert(vmw.run('calculatorDisplay.value') === "4", "and the glyph expression still computes");

test.finish();
