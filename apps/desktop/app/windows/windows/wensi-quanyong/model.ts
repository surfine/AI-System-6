// The 文思泉涌 article model (stack plan P3). The window moved from
// app/features/wensi-quanyong.js into
// apps/desktop/app/windows/windows/wensi-quanyong.
// This file is the studio's data half: the URL preview and slug rules, the
// article library's filter/sort, required-field checks, the demo bodies' text,
// the timestamp helpers and the site/type resolution. Pure: records in, records
// out; no DOM and no window state. window.ts draws the library, the writing
// surface and the inspector, and talks to the station. Nothing here runs at
// module load.

// Mirrors the server's per-file cap (photos.js): checked before the upload.
import { countTextWords } from "../../../features/teachtext-accessories.ts";
export const MAX_IMPORT_BYTES = 12 * 1024 * 1024;

// Library filters, in the order the column shows them.
export const STATUS_FILTERS = ["all", "draft", "published", "dirty"] as const;

export type WensiStatusFilter = (typeof STATUS_FILTERS)[number];

export interface WensiFieldSchema {
  key: string;
  type: string;
  label?: string | undefined;
  required?: boolean | undefined;
  maxLength?: number | undefined;
  format?: string | undefined;
  optionsSource?: string | undefined;
}

export interface WensiContentType {
  label?: string | undefined;
  storage?:
    | {
        kind?: string | undefined;
        dir?: string | undefined;
        filename?: string | undefined;
      }
    | undefined;
  fields?: WensiFieldSchema[] | undefined;
  url?:
    | {
        single?: string | undefined;
        multi?: string | undefined;
        dedupe?: string | undefined;
      }
    | undefined;
  editor?: string | undefined;
  draftRule?:
    | {
        kind?: string | undefined;
        keys?: string[] | undefined;
        dir?: string | undefined;
        note?: string | undefined;
      }
    | undefined;
  note?: string | undefined;
}

export interface WensiCategoryEntry {
  slug?: string | undefined;
  name?: string | undefined;
}

export interface WensiTaxonomy {
  tags?:
    | {
        canon?: string[] | undefined;
        alias?: Record<string, string> | undefined;
        source?: string | undefined;
        renameRedirects?: boolean | undefined;
      }
    | null
    | undefined;
  categories?: WensiCategoryEntry[] | null | undefined;
  series?: unknown;
}

export interface WensiSite {
  schema?: number | undefined;
  id: string;
  label?: string | undefined;
  builtin?: boolean | undefined;
  channel?:
    | {
        kind?: string | undefined;
        micropub?: { endpoint?: string | undefined; slugProperty?: string | undefined } | undefined;
      }
    | undefined;
  contentTypes: Record<string, WensiContentType>;
  rulePackages?: string[] | undefined;
  taxonomy?: WensiTaxonomy | undefined;
  media?: { dir?: string | undefined; urlPrefix?: string | undefined } | null | undefined;
  maintenance?: string[] | undefined;
}

export interface WensiFrontMatter {
  title?: unknown;
  date?: unknown;
  slug?: unknown;
  tags?: unknown;
  cats?: unknown;
  categories?: unknown;
  series?: unknown;
  description?: unknown;
  voice?: unknown;
  held?: unknown;
  [key: string]: unknown;
}

export interface WensiGitCommit {
  hash?: string | undefined;
  date?: string | undefined;
  subject?: string | undefined;
}

export interface WensiArticleRowData {
  type?: string | undefined;
  path?: string | undefined;
  filename?: string | undefined;
  status?: string | undefined;
  date?: string | undefined;
  title?: string | undefined;
  slug?: string | undefined;
  url?: string | undefined;
  updated?: string | undefined;
  gitDirty?: boolean | undefined;
  lastCommit?: WensiGitCommit | null | undefined;
  tags?: string[] | undefined;
  body?: string | undefined;
  category?: string | undefined;
  cats?: unknown[] | undefined;
  categories?: unknown[] | undefined;
  frontMatter?: WensiFrontMatter | undefined;
}

export interface WensiFailedListing {
  failed: true;
  code: string;
}

export const esc = (value: unknown): string =>
  String(value ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");

export const cloneJson = <T>(value: T): T => JSON.parse(JSON.stringify(value ?? null)) as T;

// ---- Demo site (contract v1 shape; D8 groundwork) ------------------------
// Readable sample posts, no lorem. The demo status rule mirrors aaronlau's
// front-matter rule (held/review), so the studio exercises the same status
// logic offline that the real sites use online.

export function demoSite(): WensiSite {
  return {
    schema: 1,
    id: "demo",
    label: "Demo",
    builtin: true,
    channel: { kind: "demo" },
    contentTypes: {
      daily: {
        label: "日更",
        storage: { kind: "file-per", dir: "/demo/posts", filename: "YYYY-MM-DD-slug.md" },
        fields: [
          { key: "title", type: "string", required: true, maxLength: 60 },
          { key: "date", type: "date", required: true, format: "YYYY-MM-DD" },
          { key: "slug", type: "slug", required: true },
          { key: "tags", type: "tags", optionsSource: "taxonomy.tags" },
          { key: "description", type: "string", maxLength: 80 },
          { key: "voice", type: "readonly" },
        ],
        url: {
          single: "/{year}/{month}/{day}/",
          multi: "/{year}/{month}/{day}/{slug}/",
          dedupe: "existing-and-redirects",
        },
        editor: "markdown",
        draftRule: { kind: "front-matter", keys: ["held", "review"] },
      },
      notes: {
        label: "笔记",
        storage: { kind: "file-per", dir: "/demo/notes", filename: "YYYY-MM-DD-slug.md" },
        fields: [
          { key: "title", type: "string", required: true, maxLength: 60 },
          { key: "date", type: "date", required: true, format: "YYYY-MM-DD" },
          { key: "slug", type: "slug", required: true },
          { key: "tags", type: "tags", optionsSource: "taxonomy.tags" },
          { key: "voice", type: "readonly" },
        ],
        url: { single: "/notes/{slug}/", multi: "/notes/{slug}/", dedupe: "existing-and-redirects" },
        editor: "markdown",
        draftRule: { kind: "front-matter", keys: ["held", "review"] },
      },
    },
    rulePackages: ["builtin-generic"],
    taxonomy: { tags: { source: "tags.json", renameRedirects: true }, categories: null, series: null },
    media: { dir: "/demo/photos", urlPrefix: "/photos/img/" },
    maintenance: ["drafting"],
  };
}

export const DEMO_BODY_BACK_TO_LOCAL = [
  "把博客搬回本机的第一周，最大的感受不是速度，是安静。后台不再是一个陌生网站的管理面板，而是书桌上自己的一扇窗：文章就是文件夹里的 Markdown 文件，打开就能改，存盘就是发布的前半程。",
  "改动没有消失在数据库里。每一篇都躺在站点仓库里，git 记着谁在什么时候动了它；写错了一句，回退就是一个提交的事。属性面板是站点描述文件生成的——必填哪些、标签从哪来、网址怎么拼，全部写在一份 JSON 里，换一个站就换一份描述。",
  "这一周也定了几条规矩：草稿只写 front-matter 里的 held；改动没推之前，文章库会亮一个点；发布按钮在这套流程里最后才出现，先写、先存、先检查。",
].join("\n\n");

export const DEMO_BODY_SCHEDULED = [
  "静态站的定时发布，卡住的地方从来不是日历，而是重建。文章写好、日期设在未来，文件躺在仓库里——但站点不会自己醒来。Hexo 把 future 关掉，构建那天它才会出现；aaronlau.me 那边干脆没有定时重建，日期写未来就等于不发布。",
  "所以编辑器里「定时」这个字段要诚实：它能设定日期，不能承诺上线。承诺上线的是部署管道——每日构建，或者一次手动推送。把这两件事分开写进界面，比假装日历能魔法生效要老实得多。",
  "结论先记在这里：定时是一种约定，不是一种功能。约定要靠基础设施兑现。",
].join("\n\n");

export const DEMO_BODY_MEMO = [
  "给未来自己的三行备忘，写在便签上容易丢，写在这里刚刚好。",
  "一、改 slug 之前先想清楚网址：旧链接有人收藏，评论串挂在原路径上，改动要补 301。二、description 不超过八十个字，它是摘要不是开场白。三、新标签要想好再建，标签表一旦多起来，收拣的成本比建一个新站还高。",
  "就三行。多一行就不是备忘，是散文了。",
].join("\n\n");

// Every mutating door in the demo client, blocked by name on a public page.
// Reads stay: the demo articles are the public edition's content.
export const READ_ONLY_DEMO_METHODS = [
  "saveArticle",
  "renameTag",
  "updatePhotoFrame",
  "reorderPhotoStack",
  "importPhotos",
  "movePhotoFrame",
  "createPhotoStack",
  "createPhotoRoll",
  "routineSync",
  "draftAccept",
  "routineRescan",
  "saveContacts",
  "longformAccept",
  "rescanAction",
  "settlePrediction",
  "publishPlan",
  "publishPrepare",
  "publishDeploy",
  "createSite",
  "saveMicropubToken",
];

export function articleCategory(
  row:
    | {
        category?: unknown;
        cats?: unknown;
        categories?: unknown;
        frontMatter?: WensiFrontMatter | undefined;
      }
    | null
    | undefined,
): string {
  if (row?.category) return String(row.category);
  const list = row?.cats || row?.categories || row?.frontMatter?.cats || row?.frontMatter?.categories;
  return Array.isArray(list) && list.length ? String(list[0] || "") : "";
}

export function filterArticles<T extends WensiArticleRowData>(
  articles: readonly T[] | null | undefined,
  query: unknown,
  statusFilter: unknown = "all",
  categoryFilter: unknown = "",
): T[] {
  const needle = String(query || "")
    .trim()
    .toLowerCase();
  const category = String(categoryFilter || "");
  return (Array.isArray(articles) ? articles : []).filter((row) => {
    if (category && articleCategory(row) !== category) return false;
    if (statusFilter === "draft" && !(row.status === "draft" || row.status === "unpublished")) return false;
    if (statusFilter === "published" && row.status !== "published") return false;
    if (statusFilter === "dirty" && row.gitDirty !== true) return false;
    if (!needle) return true;
    const haystack = [row.title, row.date, row.slug, ...(Array.isArray(row.tags) ? row.tags : [])].map((value) =>
      String(value || "").toLowerCase(),
    );
    if (typeof row.body === "string") haystack.push(row.body.toLowerCase());
    return haystack.some((value) => value.includes(needle));
  });
}

export function requiredMissing(
  fields: readonly WensiFieldSchema[] | null | undefined,
  frontMatter: WensiFrontMatter | null | undefined,
): string[] {
  return (fields || [])
    .filter((field) => {
      if (field.required !== true) return false;
      const value = String(frontMatter?.[field.key] ?? "").trim();
      if (!value) return true;
      // 日期按站点声明的格式收：格式不对和空着一样上不了线。
      return (
        field.type === "date" && (field.format || "YYYY-MM-DD") === "YYYY-MM-DD" && !/^\d{4}-\d{2}-\d{2}$/.test(value)
      );
    })
    .map((field) => field.key);
}

// The URL rule decides single vs multi from the same-day count, exactly what
// the description's `dedupe` intends for P1: one post that day collapses to
// the slug-less address; two or more append the slug.

export function articleUrlPreview(
  site: { contentTypes?: Record<string, WensiContentType> | undefined } | null | undefined,
  typeId: string,
  frontMatter: WensiFrontMatter | null | undefined,
  articles: readonly { path?: unknown; date?: unknown }[] | WensiFailedListing | null | undefined = [],
  currentPath: unknown = "",
): string {
  const url = site?.contentTypes?.[typeId]?.url;
  if (!url) return "";
  const date = String(frontMatter?.date || "");
  const slug = String(frontMatter?.slug || "");
  // A type whose listing failed is { failed, code } in the studio's map, not a
  // list: with nothing to count, the single-post address is the honest guess.
  const sameDayOthers = (Array.isArray(articles) ? articles : []).some(
    (row) => row.path !== currentPath && row.date === date,
  );
  const pattern = sameDayOthers ? url.multi || url.single : url.single || url.multi;
  if (!pattern) return "";
  return String(pattern)
    .replace("{year}", date.slice(0, 4))
    .replace("{month}", date.slice(5, 7))
    .replace("{day}", date.slice(8, 10))
    .replace("{slug}", slug);
}

// "file-per" and draft-dir filename rules: YYYY-MM-DD-slug.md is the
// convention the built-in sites and the demo share. Tokens first, then the
// bare word. Draft-dir types (appscope's source/_drafts) name files the
// same way; the draft PATH itself is an opaque string the client passes
// back verbatim.

export function freshDraftPath(
  site: { contentTypes?: Record<string, WensiContentType> | undefined } | null | undefined,
  typeId: string,
): string {
  const rule = site?.contentTypes?.[typeId]?.draftRule;
  const stamp = Date.now().toString(36);
  if (rule?.kind === "draft-dir") return `drafts/untitled-${stamp}.md`;
  return newArticleFilename(site, typeId, { date: todayStamp(), slug: `untitled-${stamp}` });
}

export function newArticleFilename(
  site: { contentTypes?: Record<string, WensiContentType> | undefined } | null | undefined,
  typeId: string,
  frontMatter: WensiFrontMatter | null | undefined,
): string {
  const storage = site?.contentTypes?.[typeId]?.storage;
  if (!storage || (storage.kind !== "file-per" && storage.kind !== "draft-dir")) return "";
  const pattern = String(storage.filename || "YYYY-MM-DD-slug.md");
  const date = String(frontMatter?.date || todayStamp());
  const slug = String(frontMatter?.slug || "").trim() || "untitled";
  return pattern
    .replace("YYYY-MM-DD", date)
    .replace("slug", slug)
    .replace("YYYY", date.slice(0, 4))
    .replace("MM", date.slice(5, 7))
    .replace("DD", date.slice(8, 10));
}

export function todayStamp(): string {
  const now = new Date();
  const pad = (value: number) => String(value).padStart(2, "0");
  return `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`;
}

export function clockStamp(): string {
  try {
    return new Date().toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
  } catch {
    return "";
  }
}

export function bodyCount(text: unknown): number {
  const source = String(text ?? "");
  if (typeof countTextWords === "function") return countTextWords(source);
  return source.replace(/\s+/g, "").length;
}

export function fieldLabel(field: WensiFieldSchema): string {
  if (typeof field.label === "string" && field.label) return field.label;
  return field.key;
}

export function todayIso(): string {
  const now = new Date();
  const pad = (value: number) => String(value).padStart(2, "0");
  return `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`;
}

export function bytesToBase64(bytes: Uint8Array): string {
  let binary = "";
  const chunk = 0x8000;
  for (let start = 0; start < bytes.length; start += chunk) {
    binary += String.fromCharCode.apply(null, Array.from(bytes.subarray(start, start + chunk)));
  }
  return btoa(binary);
}

export function daysAgoIso(days: number): string {
  const date = new Date();
  date.setDate(date.getDate() - days);
  const pad = (value: number) => String(value).padStart(2, "0");
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}
