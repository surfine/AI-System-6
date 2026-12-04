// A pure view's markup as a string, for the few callers that need the drawing
// as text rather than on screen: ClioChart's projections are also read back by
// their contract and exposed as `AISystem6ClioChart.barsMarkup()` and friends,
// which run where there is no DOM. The screen itself is drawn by Preact
// (drawInto); this walks the same component tree, so the string and the screen
// come from one source and cannot drift apart.
//
// Deliberately small: elements, text, fragments, arrays and function
// components. Event handlers, key and ref are not markup and are skipped; a
// style object is written as `name:value` pairs joined by `;`, the way the
// classic templates spelled an inline style. Text and attribute values are
// escaped (& < > ").

import { type ComponentChild, Fragment, type VNode } from "preact";

const VOID_ELEMENTS = new Set([
  "area",
  "base",
  "br",
  "col",
  "embed",
  "hr",
  "img",
  "input",
  "link",
  "meta",
  "source",
  "track",
  "wbr",
]);

function escapeMarkup(value: string): string {
  return value.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
}

function styleText(style: Record<string, unknown>): string {
  return Object.entries(style)
    .filter(([, value]) => value !== null && value !== undefined && value !== "")
    .map(([name, value]) => `${name.replace(/[A-Z]/g, (letter) => `-${letter.toLowerCase()}`)}:${String(value)}`)
    .join(";");
}

export function markupOf(node: ComponentChild): string {
  if (node === null || node === undefined || typeof node === "boolean") return "";
  if (typeof node === "string" || typeof node === "number" || typeof node === "bigint") {
    return escapeMarkup(String(node));
  }
  if (Array.isArray(node)) return node.map(markupOf).join("");
  const { type, props } = node as VNode<Record<string, unknown>>;
  const children = props.children as ComponentChild;
  if (type === Fragment) return markupOf(children);
  if (typeof type === "function") return markupOf((type as (props: unknown) => ComponentChild)(props));
  let attributes = "";
  for (const [name, value] of Object.entries(props)) {
    if (name === "children" || value === null || value === undefined || value === false) continue;
    if (typeof value === "function") continue;
    const text =
      name === "style" && typeof value === "object"
        ? styleText(value as Record<string, unknown>)
        : value === true
          ? ""
          : String(value);
    attributes += ` ${name === "className" ? "class" : name}="${escapeMarkup(text)}"`;
  }
  if (VOID_ELEMENTS.has(type)) return `<${type}${attributes}>`;
  return `<${type}${attributes}>${markupOf(children)}</${type}>`;
}
