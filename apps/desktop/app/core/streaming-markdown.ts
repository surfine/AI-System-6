// @ts-check
// Core module: temporary streaming Markdown preview rendering.

import { teachTextBodyInput, teachTextPreviewEl, teachTextTogglePreviewButton } from "../../app.ts";
import { mdeSyncModeToggle } from "./markdown-editor.ts";
import { isSafeMarkdownHref, isSafeMarkdownImageSrc, markdownToSystemHtml, normalizeMarkdownText } from "./markdown.ts";
import { escapeHtml } from "./strings.ts";
import { loadClassicScriptOnce, tr } from "./config.ts";

export let streamMarkdownLoadPromise: Promise<NonNullable<Window["StreamMarkdownParser"]>> | null = null;
export let streamMarkdownInstance: unknown = null;
export let streamMarkdownLastSourceLength = 0;
export let streamMarkdownRenderId = 0;

export async function ensureStreamMarkdownParser() {
  if (window.StreamMarkdownParser?.getMarkdown) return window.StreamMarkdownParser;
  streamMarkdownLoadPromise ||= loadClassicScriptOnce("app/vendor/stream-markdown-parser.global.js")
    .then(() => {
      if (!window.StreamMarkdownParser?.getMarkdown) {
        throw new Error("stream-markdown-parser did not expose a browser API.");
      }
      return window.StreamMarkdownParser;
    })
    .catch((error: unknown) => {
      streamMarkdownLoadPromise = null;
      throw error;
    });
  return streamMarkdownLoadPromise;
}

export function resetStreamingMarkdownRenderer() {
  streamMarkdownInstance = null;
  streamMarkdownLastSourceLength = 0;
  streamMarkdownRenderId += 1;
}

export function streamingMarkdownParserInstance(source: unknown) {
  const api = window.StreamMarkdownParser;
  if (!api?.getMarkdown) return null;
  if (!streamMarkdownInstance || String(source || "").length < streamMarkdownLastSourceLength) {
    streamMarkdownInstance = api.getMarkdown(`ai-system-6-stream-${Date.now()}`, {
      i18n: { "common.copy": tr("copy") || "Copy" },
    });
  }
  streamMarkdownLastSourceLength = String(source || "").length;
  return streamMarkdownInstance;
}

export type StreamMarkdownNode={
type?: unknown;
content?: unknown;
raw?: unknown;
text?: unknown;
href?: unknown;
src?: unknown;
alt?: unknown;
title?: unknown;
code?: unknown;
language?: unknown;
level?: unknown;
ordered?: unknown;
start?: unknown;
checked?: unknown;
children?: StreamMarkdownNode[];
items?: StreamMarkdownNode[];
rows?: StreamMarkdownNode[];
cells?: StreamMarkdownNode[];
header?: StreamMarkdownNode;
};

export function renderStreamingMarkdownChildren(children: StreamMarkdownNode[] | undefined) {
  return (children || []).map(renderStreamingMarkdownNode).join("");
}

export function renderStreamingMarkdownNode(node: StreamMarkdownNode|null|undefined): string {
  if (!node || typeof node !== "object") return "";
  const type = String(node.type || "");
  if (type === "text") return escapeHtml(node.content ?? node.raw ?? "");
  if (type === "strong") return `<strong>${renderStreamingMarkdownChildren(node.children)}</strong>`;
  if (type === "em") return `<em>${renderStreamingMarkdownChildren(node.children)}</em>`;
  if (type === "s" || type === "del" || type === "strikethrough") return `<del>${renderStreamingMarkdownChildren(node.children)}</del>`;
  if (type === "inline_code") return `<code>${escapeHtml(node.content ?? node.raw ?? "")}</code>`;
  if (type === "hardbreak") return "<br>";
  if (type === "softbreak") return "\n";
  if (type === "checkbox_input") return `<input type="checkbox" disabled${node.checked ? " checked" : ""}>`;
  if (type === "link") {
    const text = renderStreamingMarkdownChildren(node.children) || escapeHtml(node.text || node.raw || node.href || "");
    if (!isSafeMarkdownHref(node.href)) return text;
    const title = node.title ? ` title="${escapeHtml(node.title)}"` : "";
    return `<a href="${escapeHtml(node.href)}"${title} target="_blank" rel="noreferrer">${text}</a>`;
  }
  if (type === "image") {
    const alt = escapeHtml(node.alt || node.raw || "");
    if (!isSafeMarkdownImageSrc(node.src)) return alt;
    const title = node.title ? ` title="${escapeHtml(node.title)}"` : "";
    return `<img src="${escapeHtml(node.src)}" alt="${alt}"${title} loading="lazy" decoding="async">`;
  }
  if (type === "math_inline") return `<code>${escapeHtml(node.content || node.raw || "")}</code>`;
  if (type === "math_block") return `<pre><code>${escapeHtml(node.content || node.raw || "")}</code></pre>`;
  if (type === "paragraph") return `<p>${renderStreamingMarkdownChildren(node.children)}</p>`;
  if (type === "heading") {
    const level = Math.max(1, Math.min(6, Number(node.level) || 2));
    return `<h${level}>${renderStreamingMarkdownChildren(node.children) || escapeHtml(node.text || node.raw || "")}</h${level}>`;
  }
  if (type === "blockquote") return `<blockquote>${renderStreamingMarkdownChildren(node.children)}</blockquote>`;
  if (type === "code_block") {
    const language = String(node.language || "").trim();
    const className = language ? ` class="language-${escapeHtml(language)}"` : "";
    return `<pre><code${className}>${escapeHtml(node.code ?? node.content ?? node.raw ?? "")}</code></pre>`;
  }
  if (type === "list") {
    const tag = node.ordered ? "ol" : "ul";
    const start = node.ordered && Number.isFinite(Number(node.start)) ? ` start="${Number(node.start)}"` : "";
    return `<${tag}${start}>${(node.items || []).map(renderStreamingMarkdownNode).join("")}</${tag}>`;
  }
  if (type === "list_item") return `<li>${renderStreamingMarkdownChildren(node.children)}</li>`;
  if (type === "table") {
    const header = node.header ? `<thead>${renderStreamingMarkdownNode(node.header)}</thead>` : "";
    const body = `<tbody>${(node.rows || []).map(renderStreamingMarkdownNode).join("")}</tbody>`;
    return `<table>${header}${body}</table>`;
  }
  if (type === "table_row") return `<tr>${(node.cells || []).map(renderStreamingMarkdownNode).join("")}</tr>`;
  if (type === "table_cell") {
    const tag = node.header ? "th" : "td";
    return `<${tag}>${renderStreamingMarkdownChildren(node.children) || escapeHtml(node.raw || "")}</${tag}>`;
  }
  if (Array.isArray(node.children)) return renderStreamingMarkdownChildren(node.children);
  return escapeHtml(node.content ?? node.raw ?? "");
}

export function renderStreamingMarkdownHtml(markdown: unknown, options: { final?: boolean; } = {}) {
  const source = normalizeMarkdownText(markdown);
  try {
    const api = window.StreamMarkdownParser;
    const md = streamingMarkdownParserInstance(source);
    if (!api?.parseMarkdownToStructure || !md) return markdownToSystemHtml(source);
    const nodes = (api.parseMarkdownToStructure(source, md, {
      final: options.final === true,
      validateLink: isSafeMarkdownHref,
      customHtmlTags: [],
    }) as StreamMarkdownNode[]);
    return nodes.map(renderStreamingMarkdownNode).join("").trim() || markdownToSystemHtml(source || "...");
  } catch {
    return markdownToSystemHtml(source || "...");
  }
}

export async function prepareStreamingMarkdownPreview() {
  try {
    await ensureStreamMarkdownParser();
  } catch {
    // Fallback to marked-backed previews when the optional parser cannot load.
  }
  resetStreamingMarkdownRenderer();
}

export function renderStreamingMarkdownPreview(element: HTMLElement, markdown: unknown, options: { final?: boolean; } = {}) {
  if (!element) return;
  const renderId = ++streamMarkdownRenderId;
  const html = renderStreamingMarkdownHtml(markdown || "...", options);
  if (renderId === streamMarkdownRenderId) element.innerHTML = html;
}

export function showStreamingSurfacePreview(surface: unknown, markdown: unknown, options: { final?: boolean; } = {}) {
  const config = typeof getTeachTextSurface === "function" ? getTeachTextSurface(surface) : null;
  if (!config?.preview) return;
  const container = config.preview.closest(".teachtext-editor-container");
  renderStreamingMarkdownPreview(config.preview, markdown, options);
  config.input?.classList.add("is-hidden");
  config.preview.classList.remove("is-hidden");
  container?.classList.add("is-previewing");
  if (typeof syncTeachTextSurfacePreviewToggle === "function") syncTeachTextSurfacePreviewToggle(surface);
}

export function showStreamingTeachTextPreview(markdown: unknown, options: { final?: boolean; } = {}) {
  if (!teachTextPreviewEl || !teachTextBodyInput) return;
  renderStreamingMarkdownPreview(teachTextPreviewEl, markdown, options);
  teachTextBodyInput.classList.add("is-hidden");
  teachTextPreviewEl.classList.remove("is-hidden");
  mdeSyncModeToggle(teachTextTogglePreviewButton, true);
}
