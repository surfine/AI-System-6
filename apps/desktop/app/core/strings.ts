// @ts-check
// Shared string helpers.

// A failed request's body is not a message. A gateway, proxy, or captive
// portal answers with an entire HTML error page, and pasting that into the
// status line buries the one fact worth reading: which service failed, and
// with what status. Keep a real plain-text or JSON detail, drop markup.
import { exposeDeskGlobals } from "./desk-globals.ts";
import { tr } from "./config.ts";

export const SERVICE_ERROR_DETAIL_LIMIT = 300;

export function serviceErrorDetail(status: number|string, body: unknown) {
  const text = String(body || "").trim();
  let payload: { detail?: unknown; error?: unknown; message?: unknown; } | null = null;
  try {
    payload = JSON.parse(text);
  } catch {
    payload = null;
  }
  const field = [payload?.detail, payload?.error, payload?.message]
    .find((value): value is string => typeof value === "string" && value.trim() !== "");
  if (field) return field.trim().slice(0, SERVICE_ERROR_DETAIL_LIMIT);
  const looksLikeMarkup = /^</.test(text) || /<\/?(?:!doctype|html|head|body)\b/i.test(text);
  if (!text || looksLikeMarkup) return tr("service_http_error", status || 0);
  return text.slice(0, SERVICE_ERROR_DETAIL_LIMIT);
}

export function escapeHtml(text: unknown) {
  return String(text || "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#039;");
}

// Tagged template for innerHTML assembly: every interpolation is escaped, so
// a forgotten escapeHtml() can no longer be the injection. The explicit hatch
// is html.raw(markup) for markup this codebase owns (renderSystemIcon output,
// a span another helper already built). null and undefined render as nothing,
// numbers and booleans render themselves (escapeHtml's `|| ""` would swallow
// a 0), and arrays flatten, so a list of fragments joins naturally. A plain
// string value - including another template's output - is escaped: compose
// with arrays or html.raw, never by interpolating a raw string.
export function html(strings: TemplateStringsArray, ...values: unknown[]) {
  let out = "";
  strings.forEach((part, index) => {
    out += part;
    if (index < values.length) out += htmlValue(values[index]);
  });
  return out;
}

export function htmlValue(value: unknown): string {
  if (value === null || value === undefined) return "";
  if (Array.isArray(value)) return value.map(htmlValue).join("");
  if (value && typeof value === "object" && "safeHtml" in value && typeof value.safeHtml === "string") return value.safeHtml;
  if (typeof value === "number" || typeof value === "boolean") return String(value);
  return escapeHtml(value);
}

// The one way to hand html`` markup it should not escape. An array joins
// without escaping: its elements are already-safe strings (nested html``
// output escapes its own interpolations at construction, so lifting the
// joined result past the outer escape loses no protection).
html.raw = (markup: unknown) => Array.isArray(markup)
  ? { safeHtml: markup.map((part) => String(part ?? "")).join("") }
  : { safeHtml: String(markup ?? "") };


// Read by code outside the module graph (islands bundles, vendor and head
// scripts, Swift shells, lazy presence checks).
exposeDeskGlobals({
  get escapeHtml() { return escapeHtml; },
  get html() { return html; },
  get serviceErrorDetail() { return serviceErrorDetail; },
});
