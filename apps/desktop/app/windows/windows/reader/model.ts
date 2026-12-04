// What the Reader window says about the page it is showing, worked out from
// the page record: pure functions, so the window and a contract read the same
// words. The page itself (its text, its figures, the reading pipeline) is the
// reading model in features/reader.js, which DocMap, Scrapbook and the page
// viewers share; this file only reads that shape.

import { tr } from "../../../core/config.ts";
export function readerDocumentTitle(page: ReaderPage | null | undefined): string {
  return page?.title || page?.fileName || page?.url || tr("reader");
}

export function readerDocumentSource(page: ReaderPage | null | undefined): string {
  if (!page) return "";
  if (page.kind === "fileDisk") {
    return `File Floppy: ${page.fileName || page.source || readerDocumentTitle(page)}`;
  }
  return page.url || page.source || "";
}

export function getReaderSiteLabel(page: ReaderPage | null | undefined): string {
  if (page?.site) return page.site;
  try {
    return new URL(page?.url || "").hostname.replace(/^www\./, "");
  } catch {
    return "";
  }
}

export function readerDocumentDisplaySource(page: ReaderPage | null | undefined): string {
  if (!page) return "";
  if (page.kind === "fileDisk") return page.fileName || tr("mounted_text_disk");
  return getReaderSiteLabel(page);
}

// How long the page is, in the unit its own script is counted in: CJK text by
// characters, everything else by words, with the reading time from both.
export function readerReadingLength(text: string | undefined): { count: number; cjk: boolean; minutes: number } {
  const value = String(text || "");
  const cjk = value.match(/[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}\p{Script=Hangul}]/gu)?.length || 0;
  const words =
    value
      .replace(/[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}\p{Script=Hangul}]/gu, " ")
      .match(/[\p{L}\p{N}]+/gu)?.length || 0;
  const minutes = Math.max(1, Math.round(cjk / 400 + words / 230));
  return { count: cjk + words, cjk: cjk >= words, minutes };
}

// One rail row's second line: where the source came from, in the words the
// classic rail used.
export function formatReaderTabSubtitle(tab: ProjectDocumentTab | null | undefined): string {
  if (tab?.backing?.type === "fileDisk") {
    return [tr("mounted_text_disk"), tab.backing.fileName].filter(Boolean).join(" ");
  }
  if (tab?.backing?.type === "projectCd") {
    return [tr("project_cd"), tr("read_only")].filter(Boolean).join(" ");
  }
  const backingUrl = typeof tab?.backing?.url === "string" ? tab.backing.url : "";
  const tabUrl = typeof tab?.url === "string" ? tab.url : "";
  try {
    const parsed = new URL(backingUrl || tabUrl);
    const path = parsed.pathname && parsed.pathname !== "/" ? parsed.pathname : "";
    const site = typeof tab?.site === "string" ? tab.site : parsed.hostname.replace(/^www\./, "");
    return [site, path].filter(Boolean).join(" ");
  } catch {
    return (
      (typeof tab?.state?.site === "string" ? tab.state.site : "") ||
      backingUrl ||
      tabUrl ||
      (typeof tab?.role === "string" ? tab.role : "")
    );
  }
}

/** The web addresses in a pasted block, in order: the Open button reads them all. */
export function extractReaderUrls(text: string): string[] {
  return (text || "")
    .split(/\s+/)
    .map((value) => value.trim())
    .filter(Boolean)
    .filter((value) => {
      try {
        const parsed = new URL(value);
        return parsed.protocol === "http:" || parsed.protocol === "https:";
      } catch {
        return false;
      }
    });
}
