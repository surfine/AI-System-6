// The Calculator desk accessory, whole: its expression state, the shunting-yard
// evaluator, the display and the keypad's press rule, and its mount listener.
//
// The window's frame, the display and the empty key grid stay in index.html;
// the eighteen keys are a Preact view (view.tsx) drawn into #calculator-keys.
// The display is a read-only input this window writes, and an input stays the
// shell's. The expression lives here, in this module; nothing outside it reads
// it. What stays classic is the desk handles, `setStatus` and the application
// registration in features/desktop-tools.js.
//
// It rides the lazy small-windows bundle (app/windows/small-windows.js,
// owner ruling 3, 2026-11-27): the window record ensures it before an open, the
// desk preloads it when idle, and the keys are drawn when it installs.

import { h } from "preact";
import { tr } from "../../../core/config.ts";
import { setStatus } from "../../../core/persistence-status.ts";
import { drawInto } from "../../slot.ts";
import { CalculatorKeysView } from "./view.tsx";
import { calculatorDisplay, calculatorKeys } from "../../../../app.ts";

let calculatorExpression = "0";

function renderCalculator(): void {
  calculatorDisplay.value = calculatorExpression.replace(/\*/g, "×").replace(/\//g, "÷");
}

/**
 * Apply one binary operator. Returns false for an operator the keypad cannot
 * produce, which is how a malformed stream is refused rather than guessed at.
 */
function applyArithmeticOperator(stack: number[], left: number, right: number, operator: string): boolean {
  if (operator === "+") stack.push(left + right);
  else if (operator === "-") stack.push(left - right);
  else if (operator === "*") stack.push(left * right);
  else if (operator === "/") stack.push(right === 0 ? Number.NaN : left / right);
  else return false;
  return true;
}

/**
 * Arithmetic, evaluated rather than eval'd.
 *
 * This used to be `Function("return (" + expression + ")")`. The product's own
 * Content-Security-Policy sets `script-src 'self'` with no `'unsafe-eval'`, so
 * that call threw everywhere the CSP is enforced — `npm start` and the Mac app,
 * which is to say the README's own quickstart — and the throw was caught and
 * displayed as "Error". Every operation, including 1+2. It looked like a
 * calculator and could not add.
 *
 * A console cannot show you this: DevTools evaluation is exempt from CSP, so
 * `Function()` answers 56 there while the identical call inside the page is
 * blocked. Only pressing the keys reveals it.
 *
 * Shunting-yard, then evaluate the RPN. Left-associative binary operators and a
 * leading minus are the whole grammar this keypad can produce.
 *
 * @returns null when the expression is not well formed
 */
function evaluateArithmetic(expression: string): number | null {
  const tokens = String(expression).match(/\d+(?:\.\d+)?|[+\-*/()]/g);
  if (!tokens) return null;

  const precedence: Record<string, number> = { "+": 1, "-": 1, "*": 2, "/": 2 };
  const output: Array<number | string> = [];
  const operators: string[] = [];
  let previous: string | null = null;

  for (const token of tokens) {
    if (/^\d/.test(token)) {
      output.push(Number(token));
    } else if (token === "(") {
      operators.push(token);
    } else if (token === ")") {
      while (operators.length && operators[operators.length - 1] !== "(") output.push(operators.pop() as string);
      if (!operators.length) return null;
      operators.pop();
    } else {
      // A minus with nothing usable before it is a sign, not a subtraction.
      if (token === "-" && (previous === null || previous === "(" || previous in precedence)) output.push(0);
      while (operators.length) {
        const top = operators[operators.length - 1] as string;
        if (top === "(" || (precedence[top] ?? 0) < (precedence[token] ?? 0)) break;
        output.push(operators.pop() as string);
      }
      operators.push(token);
    }
    previous = token;
  }
  while (operators.length) {
    const operator = operators.pop() as string;
    if (operator === "(") return null;
    output.push(operator);
  }

  const stack: number[] = [];
  for (const token of output) {
    if (typeof token === "number") {
      stack.push(token);
      continue;
    }
    const right = stack.pop();
    const left = stack.pop();
    if (right === undefined || left === undefined) return null;
    if (!applyArithmeticOperator(stack, left, right, token)) return null;
  }
  const result = stack[0];
  return stack.length === 1 && result !== undefined && Number.isFinite(result) ? result : null;
}

function calculateExpression(): void {
  const expression = calculatorExpression.replace(/×/g, "*").replace(/÷/g, "/");
  if (!/^[\d+\-*/().\s]+$/.test(expression)) {
    calculatorExpression = "Error";
    renderCalculator();
    setStatus(tr("calculator_error_hint"));
    return;
  }

  const value = evaluateArithmetic(expression);
  calculatorExpression = value === null ? "Error" : String(Number(value.toFixed(8)));
  renderCalculator();
  if (calculatorExpression === "Error") setStatus(tr("calculator_error_hint"));
}

function pressCalculatorKey(key: string): void {
  if (key === "clear") {
    calculatorExpression = "0";
    renderCalculator();
    return;
  }

  if (key === "back") {
    calculatorExpression = calculatorExpression.length > 1 ? calculatorExpression.slice(0, -1) : "0";
    renderCalculator();
    return;
  }

  if (key === "=") {
    calculateExpression();
    return;
  }

  if (calculatorExpression === "0" || calculatorExpression === "Error") {
    calculatorExpression = /[+\-*/.]/.test(key) ? `0${key}` : key;
  } else {
    calculatorExpression += key;
  }

  renderCalculator();
}

function drawCalculatorKeys(): void {
  drawInto(calculatorKeys, "calculator-keys", h(CalculatorKeysView, {}));
}

let calculatorMounted = false;

function mountCalculatorRuntime(): boolean {
  drawCalculatorKeys();
  if (calculatorMounted) return true;
  calculatorMounted = true;
  calculatorKeys.addEventListener("click", (event) => {
    const key = (event.target as Element | null)?.closest<HTMLElement>("[data-calc]")?.dataset.calc;
    if (key) pressCalculatorKey(key);
  });
  return true;
}

const calculatorWindow = {
  renderCalculator,
  applyArithmeticOperator,
  evaluateArithmetic,
  calculateExpression,
  pressCalculatorKey,
  mountCalculatorRuntime,
} as const;

export function installCalculatorWindow(): void {
  Object.assign(window, calculatorWindow);
  drawCalculatorKeys();
}
