// The ClioStage slide model (stack plan P3). The window moved from
// app/features/clio-stage.js into apps/desktop/app/windows/windows/clio-stage.
// This file is the Marp slides.md grammar: frontmatter, fence-aware slide
// splitting, per-slide comments (notes, header, footer, class, paginate), the
// renderable body, slide titles, the export validator's own page chrome, and
// the small text helpers the rail uses. Pure: strings in, records out, no DOM
// and no window state. window.ts mounts pages, edits them in place and wires
// the commands. Nothing here runs at module load.

import { currentLanguage } from "../../../../app.ts";
import { normalizeMarkdownText } from "../../../core/markdown.ts";
export interface ClioStageSlideMeta {
  notes: string;
  header: string;
  footer: string;
  class: string;
  paginate: boolean | null;
}

export interface ClioStageParsedDocument {
  body: string;
  slides: string[];
  slideMeta: ClioStageSlideMeta[];
  size: "4:3" | "16:9";
  theme: string;
  paginate: boolean;
  header: string;
  footer: string;
}

export interface ClioStageSlideDirectiveInfo {
  markdown: string;
  paginate: boolean | null;
}

export interface ClioStageLayoutDescriptor {
  id: string;
  zh: string;
  en: string;
  surface: string;
  use?: string;
  useEn?: string;
}

export function markdownFenceMarkerForSlides(line: unknown): string {
  const match = String(line || "").match(/^\s*(`{3,}|~{3,})/);
  return match?.[1] ?? "";
}

export function parseClioStageMarpDocument(markdown: unknown): ClioStageParsedDocument | null {
  const lines = normalizeMarkdownText(String(markdown || "")).split("\n");
  if (lines[0]?.trim() !== "---") return null;

  const frontmatter: string[] = [];
  let endIndex = -1;
  for (let index = 1; index < lines.length; index += 1) {
    const line = lines[index] ?? "";
    if (line.trim() === "---") {
      endIndex = index;
      break;
    }
    frontmatter.push(line);
  }
  if (endIndex < 0) return null;

  const meta: Record<string, string> = {};
  for (const line of frontmatter) {
    const match = line.match(/^([A-Za-z0-9_-]+)\s*:\s*(.*?)\s*$/);
    if (match?.[1] !== undefined && match[2] !== undefined) {
      meta[match[1].toLowerCase()] = match[2].replace(/^["']|["']$/g, "").trim();
    }
  }
  if (!/^true$/i.test(meta.marp || "")) return null;

  const bodyLines = lines.slice(endIndex + 1);
  const slides = splitClioStageSlides(bodyLines)
    .map((slide) => slide.join("\n").trim())
    .filter(Boolean);
  const normalizedSlides = slides.length ? slides : [bodyLines.join("\n").trim()];
  const theme = String(meta.theme || "").toLowerCase();
  return {
    body: bodyLines.join("\n").trim(),
    slides: normalizedSlides,
    slideMeta: normalizedSlides.map((slide) => extractClioStageSlideMeta(slide)),
    size: meta.size === "4:3" ? "4:3" : "16:9",
    theme: ["gaia", "uncover", "ink"].includes(theme) ? theme : "default",
    paginate: /^true$/i.test(meta.paginate || ""),
    header: meta.header || "",
    footer: meta.footer || "",
  };
}

export function splitClioStageSlides(lines: readonly unknown[]): string[][] {
  const slides: string[][] = [];

  let current: string[] = [];
  let inFence = false;
  let fenceChar = "";
  let fenceLength = 0;

  function pushSlide() {
    let start = 0;
    let end = current.length;
    while (start < end && !(current[start] ?? "").trim()) start += 1;
    while (end > start && !(current[end - 1] ?? "").trim()) end -= 1;
    if (start < end) slides.push(current.slice(start, end));
    current = [];
  }

  for (const rawLine of lines) {
    const line = String(rawLine ?? "");
    const fence = markdownFenceMarkerForSlides(line);
    if (fence) {
      if (!inFence) {
        inFence = true;
        fenceChar = fence.charAt(0);
        fenceLength = fence.length;
      } else if (fence.charAt(0) === fenceChar && fence.length >= fenceLength) {
        inFence = false;
        fenceChar = "";
        fenceLength = 0;
      }
      current.push(line);
      continue;
    }
    if (!inFence && line.trim() === "---") {
      pushSlide();
      continue;
    }
    current.push(line);
  }
  pushSlide();
  return slides;
}

export function extractClioStageSlideMeta(slideMarkdown: unknown = ""): ClioStageSlideMeta {
  const directives: Record<string, string> = {};
  normalizeMarkdownText(String(slideMarkdown || "")).replace(/<!--([\s\S]*?)-->/g, (_match, body: string) => {
    let currentKey = "";
    for (const line of String(body || "").split("\n")) {
      const directive = line.trim().match(/^_?([A-Za-z][A-Za-z0-9_-]*)\s*:\s*(.*?)\s*$/);
      if (directive?.[1] !== undefined && directive[2] !== undefined) {
        currentKey = directive[1].toLowerCase();
        directives[currentKey] = directive[2].replace(/^["']|["']$/g, "").trim();
        continue;
      }
      if (currentKey && Object.hasOwn(directives, currentKey) && line.trim()) {
        const previous = directives[currentKey] ?? "";
        directives[currentKey] = `${previous ? `${previous}\n` : ""}${line.trim()}`;
      }
    }
    return "";
  });
  return {
    notes: directives.notes || "",
    header: directives.header || "",
    footer: directives.footer || "",
    class: directives.class || "",
    paginate: directives.paginate ? /^true$/i.test(directives.paginate) : null,
  };
}

export function clioStageSlideDirectiveInfo(slideMarkdown: unknown = ""): ClioStageSlideDirectiveInfo {
  const meta = extractClioStageSlideMeta(slideMarkdown);
  const cleaned = normalizeMarkdownText(String(slideMarkdown || ""))
    .replace(/<!--([\s\S]*?)-->/g, "")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
  return {
    markdown: cleaned,
    paginate: meta.paginate,
  };
}

export function clioStageRenderableSlideMarkdown(slideMarkdown: unknown = ""): string {
  return clioStageSlideDirectiveInfo(slideMarkdown).markdown;
}

// Opening a deck keeps the structural errors (frontmatter, marp, code fences,
// empty pages) and drops the generation gate's rules about count, rhythm and
// mode: those steer the model that drafts a deck, and a deck the writer has since
// edited -- a page added, a layout changed -- is not theirs to be refused for.
export const CLIO_STAGE_OPEN_TOLERATES =
  /^(?:unreasonable_slide_count|surface_run|too_few_heroes|no_dark_surface|mode_layout_drift|mode_layout_mismatch|first_page_not_hero|unknown_layout)\b/;

export function clioStageSlideTitle(slide: unknown, fallback = ""): string {
  const line = clioStageRenderableSlideMarkdown(slide)
    .split("\n")
    .find((entry) => entry.trim());
  if (!line) return fallback;
  return (
    line
      .replace(/^#{1,6}\s+/, "")
      .replace(/^[-*+]\s+/, "")
      .trim()
      .slice(0, 80) || fallback
  );
}

// --- the page on the stage ----------------------------------------------------
// The stage draws a page with the very markup and CSS the printed sheet uses
// (slideDeckPageHtml / slideDeckPageCss in slide-themes.js), inside a shadow
// root: the desk's CSS never reaches the page and the page's never reaches the
// desk. The page keeps its real size (1280 x 720, 960 x 720 for 4:3) and is
// scaled as one piece to the room it has, so what the writer edits here is
// what the PDF is — the owner's decision of 2026-10-09.
export const CLIO_STAGE_PAGE_CHROME_CSS = `
:host { display: block; position: relative; flex: none;
  width: calc(var(--clio-page-w, 1280px) * var(--clio-page-scale, 1));
  height: calc(var(--clio-page-h, 720px) * var(--clio-page-scale, 1)); }
.clio-stage-page-scale { width: var(--clio-page-w, 1280px); height: var(--clio-page-h, 720px);
  transform: scale(var(--clio-page-scale, 1)); transform-origin: 0 0; }
section.is-editable [data-clio-block] { cursor: text; }
section.is-editable [data-clio-block]:hover { outline: calc(1px / var(--clio-page-scale, 1)) dashed currentColor; outline-offset: 4px; }
.is-block-selected, .is-editing { outline: calc(2px / var(--clio-page-scale, 1)) dashed currentColor; outline-offset: 4px; }
.is-editing { outline-style: solid; }
.clio-stage-handles { position: absolute; top: var(--handle-y); left: var(--handle-x);
  width: var(--handle-w); height: var(--handle-h); pointer-events: none; z-index: 2; }
.clio-stage-handle { position: absolute; box-sizing: border-box; padding: 0;
  width: calc(20px / var(--clio-page-scale, 1)); height: calc(20px / var(--clio-page-scale, 1));
  border: calc(1px / var(--clio-page-scale, 1)) solid var(--ink, #000); background-color: var(--paper, #fff);
  pointer-events: auto; touch-action: none; }
.clio-stage-handle-move { top: calc(-12px / var(--clio-page-scale, 1)); left: calc(-12px / var(--clio-page-scale, 1));
  background-image: radial-gradient(var(--ink, #000) 1.2px, transparent 1.6px); background-size: 6px 6px; cursor: move; }
.clio-stage-handle-width { top: calc(50% - 10px / var(--clio-page-scale, 1)); right: calc(-12px / var(--clio-page-scale, 1)); cursor: ew-resize;
  background-image: linear-gradient(90deg, transparent 30%, var(--ink, #000) 30% 40%, transparent 40% 60%, var(--ink, #000) 60% 70%, transparent 70%); }
.clio-stage-guides { position: absolute; inset: 0; pointer-events: none; z-index: 1; }
.clio-stage-guide { position: absolute; background: currentColor; }
.clio-stage-guide.is-x { top: 0; bottom: 0; left: var(--at); width: calc(1px / var(--clio-page-scale, 1)); }
.clio-stage-guide.is-y { left: 0; right: 0; top: var(--at); height: calc(1px / var(--clio-page-scale, 1)); }
`;

export function clioStageNormalizeText(text: unknown): string {
  return String(text || "")
    .replace(/ /g, " ")
    .replace(/\s*[\r\n]+\s*/g, " ")
    .trim();
}
// One GFM table block from a grid of cell texts (a ClioChart region, or a
// ClioWrite table's cells): pipes escaped so a cell's own | cannot add a column.

export function clioStageTableMarkdown(rows: readonly (readonly unknown[])[]): string {
  const escCell = (text: unknown): string =>
    String(text == null ? "" : text)
      .replace(/\|/g, "\\|")
      .replace(/\r?\n/g, " ");
  const width = rows.reduce((n, row) => Math.max(n, Array.isArray(row) ? row.length : 0), 0);
  if (!rows.length || !width) return "";
  const line = (cells: readonly unknown[], filler: string): string =>
    `| ${Array.from({ length: width }, (_, i) => escCell(cells[i]) || filler).join(" | ")} |`;
  return [
    line(rows[0] ?? [], ""),
    `| ${Array.from({ length: width }, () => "---").join(" | ")} |`,
    ...rows.slice(1).map((row) => line(row, "")),
  ].join("\n");
}

export function clioStageThumbTitle(slide: unknown): string {
  return clioStageSlideTitle(slide, "")
    .replace(/^(?:>\s*|\d{1,9}[.)]\s+)/, "")
    .replace(/[*_`]/g, "")
    .trim();
}

export function clioStageLayoutLabel(layout: Pick<ClioStageLayoutDescriptor, "zh" | "en">): string {
  return currentLanguage === "zh" ? layout.zh : layout.en;
}
