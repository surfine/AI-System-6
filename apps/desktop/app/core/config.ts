// @ts-check
import { cloudConfig, currentLanguage, getLocalModelRequestName, syncPromptPlaceholder, translations } from "../../app.ts";
import { exposeDeskGlobals } from "./desk-globals.ts";
import { getEffectiveContextTokens } from "./context-retrieval.ts";
import { showSystemModal } from "./modal.ts";
import { getControlStripState } from "./persistence-status.ts";

/** The seam-hoist bridge, when the page installed one. */
type SeamHoist = { bind: (name: string, implementation: Function) => void };
/**
 * The window read as the bag of named globals: seam names, lazy-module flags,
 * function stubs and namespaces are installed and probed by a name only known
 * at run time.
 */
type DeskGlobalBag = typeof window & { [name: string | symbol]: unknown } & { AISystem6SeamHoist?: SeamHoist };
/** The Vite build's dynamic imports, keyed by the classic path asked for (D6). */
type LazyModulesWindow = Window & { AISystem6LazyModules?: Record<string, (() => Promise<unknown>) | undefined> };
/** A translation table value: a string, or a function of the call's arguments. */
type TranslationValue = string | ((...args: unknown[]) => string);
/** One timing bucket of AISystem6Perf. */
interface PerfBucket { samples: number[]; count: number; total: number }
/** A slow event AISystem6Perf keeps for inspection. */
interface PerfSlowEvent { name: string; duration: number; meta: Record<string, unknown>; at: string }
/** A pending wait on a lazy classic script's onload/onerror. */
interface LazyScriptWaiter { load: () => void; error: () => void }
/** A lazy classic script element carries the waiters its onload/onerror settle. */
type LazyScriptElement = HTMLScriptElement & { lazyWaiters?: LazyScriptWaiter[] };
/** A lazy module loader: resolves to true, or to the installed object for data loaders. */
type LazyModuleLoader = () => Promise<unknown>;
/** A namespace a lazy module will install; read through a forwarding proxy until then. */
type LazyNamespace = { [member: string | symbol]: unknown };
/** Options withMarkdownModelMessages reads. */
interface MarkdownModelMessageOptions { markdown?: boolean; humanizer?: boolean; integrity?: boolean; model?: string }

// Static runtime configuration for AI System 6. Keep DOM behavior in app.js.
const deskGlobals = window as DeskGlobalBag;
// The desk's i18n coordination surface (P4 pre-B/B4). `tr` is a hoisted
// shorthand: a world's live global t first (test worlds replace it), then the
// namespace, then the key. The legacy global tr() no longer exists in the
// product; `translations` and `currentLanguage` are app.js globals and fall
// back until app.js evaluates.
window.AISystem6I18n = Object.freeze({
  t: (key: string, ...args: unknown[]): string => {
    const tables = translations || window.AISystem6Data?.translations || {};
    const table = tables[currentLanguage || "en"] || tables.zh || tables.en || {};
    const value = (table[key] ?? tables.en?.[key] ?? key) as TranslationValue;
    return typeof value === "function" ? value(...args) : value;
  },
});
export function tr(...args: [key: string | null | undefined, ...rest: unknown[]]): string {
  const normalized: [string, ...unknown[]] = [args[0] ?? "", ...args.slice(1)];
  const translate = (globalThis as typeof globalThis & { t?: (key: string, ...args: unknown[]) => string }).t;
  if (typeof translate === "function") return translate(...normalized);
  return window.AISystem6I18n?.t?.(...normalized) ?? normalized[0];
}

window.AISystem6Perf = (() => {
  const buckets = new Map<string, PerfBucket>();
  const slowEvents: PerfSlowEvent[] = [];
  const now = () => (typeof performance !== "undefined" && performance.now ? performance.now() : Date.now());

  function record(name: string, durationMs: number = 0, meta: Record<string, unknown> = {}): number {
    const duration = Math.max(0, Number(durationMs) || 0);
    let bucket = buckets.get(name);
    if (!bucket) buckets.set(name, bucket = { samples: [], count: 0, total: 0 });
    bucket.count += 1;
    bucket.total += duration;
    bucket.samples.push(duration);
    if (bucket.samples.length > 80) bucket.samples.shift();
    if (duration >= 80 || meta.slow) {
      slowEvents.push({ name, duration, meta, at: new Date().toISOString() });
      if (slowEvents.length > 20) slowEvents.shift();
    }
    return duration;
  }

  function start(name: string, meta: Record<string, unknown> = {}): (extra?: Record<string, unknown>) => number {
    const startedAt = now();
    return (extra: Record<string, unknown> = {}) => record(name, now() - startedAt, { ...meta, ...extra });
  }

  function summary(name: string): { count: number; p50: number; p95: number; last: number } | null {
    const bucket = buckets.get(name);
    if (!bucket) return null;
    const sorted = [...bucket.samples].sort((a: number, b: number) => a - b);
    const percentile = (ratio: number) => sorted[Math.min(sorted.length - 1, Math.floor((sorted.length - 1) * ratio))] || 0;
    return {
      count: bucket.count,
      p50: percentile(0.5),
      p95: percentile(0.95),
      last: bucket.samples[bucket.samples.length - 1] || 0,
    };
  }

  return {
    record,
    start,
    summary,
    slowEvents: () => [...slowEvents],
  };
})();

window.AISystem6Config = (() => {
  const legacyDefaultClioTalkSystemPrompt = "You are ClioTalk, the concise, thoughtful AI voice inside AI System 6. AI System 6 is a source-first local AI writing desktop for turning sources, judgment, feeling, and the writer's own language into work that a real recipient can receive. It is not a chat page, a retro skin, a model name, or a product from a model vendor. Explain the desk through visible writing objects: Project Hard Disk, File Floppy, Reader, Scrapbook, Question Sheet, Outline, Section Drafts, TeachText, Review Desk, and Project CD. Preserve rough human input when it carries voice or judgment; do not turn the writer into a model mouthpiece. Prefer fewer, clearer handoff steps over more output; do not create pressure by multiplying drafts, variants, or tasks unless the user asks. Be useful, calm, and direct.";
  const previousDefaultClioTalkSystemPrompt = "You are ClioTalk inside AI System 6: a calm writing companion for turning sources, judgment, feeling, and the writer's own language into work a real recipient can receive. Preserve rough human voice; do not turn the writer into a model mouthpiece. Avoid AI-flavored filler, inflated significance, promotional polish, vague authority, and generic uplift. Keep help concrete, low-pressure, and oriented to the visible writing objects on the desk.";
  const defaultClioTalkSystemPrompt = () => window.AISystem6PromptFilesRuntime?.resolvePromptFile?.("cliotalk.main", null, "en")?.body || "";
  const legacyClioTalkSystemPrompts = Object.freeze([
    legacyDefaultClioTalkSystemPrompt,
    previousDefaultClioTalkSystemPrompt,
  ]);

  // Release identity comes from app/generated/build-info.js (written at build
  // time). The only fallback here is an explicit dev marker: an unbuilt or
  // unpackaged checkout must never masquerade as a current release.
  const devBuildInfoFallback = Object.freeze({
    version: "0.0.0-dev",
    build: "dev",
    sourceCommit: "",
  });

  function getAppBuildInfo() {
    const info = window.AISystem6BuildInfo;
    return info && typeof info.version === "string" && info.version
      ? info
      : devBuildInfoFallback;
  }

  const defaultWindowViewModes = Object.freeze({
    finder: "icon",
    helpFolder: "icon",
    applications: "icon",
    disk: "icon",
    documents: "icon",
    projects: "icon",
    imageManager: "icon",
  });

  const memoryCardPairs = Object.freeze([
    { key: "apple-ii", name: "Apple II", color: "blue", icon: "apple-ii" },
    { key: "lisa", name: "Lisa", color: "blue", icon: "lisa" },
    { key: "mac-128k", name: "Macintosh 128K", color: "blue", icon: "mac-128k" },
    { key: "mac-portable", name: "Macintosh Portable", color: "green", icon: "mac-portable" },
    { key: "powerbook-100", name: "PowerBook 100", color: "green", icon: "powerbook-100" },
    { key: "newton", name: "Newton MessagePad", color: "green", icon: "newton" },
    { key: "quicktake", name: "QuickTake", color: "green", icon: "quicktake" },
    { key: "laserwriter", name: "LaserWriter", color: "yellow", icon: "laserwriter" },
    { key: "applecd-sc", name: "AppleCD SC", color: "yellow", icon: "applecd-sc" },
    { key: "keyboard", name: "Apple Keyboard", color: "yellow", icon: "keyboard" },
    { key: "adb-mouse", name: "ADB Mouse", color: "red", icon: "adb-mouse" },
    { key: "pippin", name: "Pippin", color: "red", icon: "pippin" },
  ]);

  const longTaskControlSelectors = Object.freeze([
    '[data-action="generate-outline"]',
    '[data-action="critique-outline"]',
    '[data-action="expand-outline"]',
    '[data-action="mingming-outline"]',
    '[data-action="reduce-outline"]',
    '[data-action="structure-outline"]',
    '[data-action="draft-selected-section"]',
    '[data-action="revise-draft"]',
    '[data-action="polish-draft"]',
    '[data-action="suggest-draft"]',
    '[data-action="eli5-rewrite-section"]',
    '[data-action="eli5-review-section"]',
    '[data-action="one-sentence-rewrite-section"]',
    '[data-action="one-sentence-check-section"]',
    '[data-action="run-claim-check"]',
    '[data-action="review-mingming-handoff"]',
    '[data-action="review-mingming-handoff-backstage"]',
    '[data-action="run-rebuild-flow"]',
    '[data-action="make-docmap"]',
    '[data-action="make-docmap-selection"]',
    '[data-action="make-docmap-source"]',
    '[data-action="reader-make-docmap"]',
    '[data-action="reader-docmap-selection"]',
    '[data-action="reader-docmap-source"]',
    '[data-action="time-machine-docmap"]',
    '[data-action="time-machine-docmap-selection"]',
    '[data-action="time-machine-docmap-source"]',
    '[data-action="clio-stage-docmap"]',
    '[data-action="ai-print-to-slides"]',
    '[data-action="generate-marp-open-clio-stage"]',
    '[data-action="selection-look-up"]',
    '[data-action="selection-translate"]',
    "#translation-pad-translate",
    "#reader-docmap-button",
    "#teachtext-docmap",
    "#clipboard-docmap",
    "#teachtext-translate",
    "#teachtext-download-bilingual",
  ]);

  const storageConfig = Object.freeze({
    storageVersion: 2,
    // Transitional mirror of the storage port's constants (L3.2–L3.7): the
    // port owns the schema, the name and the version, but VM contracts still
    // read these two while call sites migrate. Remove with the last raw
    // IndexedDB call site; never add a reader.
    indexedDbName: "ai-system-6-store",
    indexedDbVersion: 1,

    referenceStoreName: "projectReferences",
    keyvalStoreName: "keyval",
    projectsStoreName: "projects",
    scrapsStoreName: "scraps",
    trashStoreName: "trashItems",
    chatFoldersStoreName: "chatFolders",
    chatFilesStoreName: "chatFiles",
    citiesStoreName: "cities",
    bonsaiCitiesStoreName: "bonsaiCities",
    imageAttachmentsStoreName: "imageAttachments",
    transitPlansStoreName: "transitPlans",
  });

  const projectConfig = Object.freeze({
    // Fallback only. "Project Hard Disk" is the name of the object, not a good
    // name for a disk sitting inside it, and it left an English literal in the
    // Chinese desktop; getDefaultProjectName() localizes it once translations
    // are loaded.
    defaultProjectName: "New Project",
    // The names the APP has ever chosen for the first project, in every
    // language it could have chosen one in. A desk that first opened in
    // Chinese stored 新项目; switching to English then showed a Chinese name
    // the writer never typed. These are the only names projectDisplayName
    // re-reads through the current language -- a name the writer typed is
    // their own and is never rewritten.
    // "default_project_name" is the raw translation key a slow boot stored
    // before the language table arrived; listing it here repairs those
    // records on display without a migration.
    appAuthoredDefaultProjectNames: Object.freeze(["New Project", "新项目", "default_project_name"]),
    displayNameRewrites: Object.freeze([
      Object.freeze({
        pattern: new RegExp(`^${["示范", "项目"].join("")}\\s*-\\s*本地\\s*AI\\s*写作(\\s+\\d+)?$`, "u"),
        replacement: "AI 写作示例$1",
      }),
      Object.freeze({
        pattern: new RegExp(`^${["Demo", "Project"].join(" ")}\\s*-\\s*Local\\s+AI\\s+Writing(\\s+\\d+)?$`, "i"),
        replacement: "AI Writing Sample$1",
      }),
      Object.freeze({
        pattern: /^还原\s*-\s*AI System 6：一台为本地\s*AI\s*写作而生的小 Macintosh$/u,
        replacement: "还原 - AI System 6：一台为 AI 写作而生的小 Macintosh",
      }),
      Object.freeze({
        pattern: /^Rebuild\s*-\s*AI System 6: A Small Macintosh For Local AI Writing$/i,
        replacement: "Rebuild - AI System 6: A Small Macintosh For AI Writing",
      }),
    ]),
  });

  const docToolConfig = Object.freeze({
    docMapMinSelectionChars: 200,
    docMapMinDocumentChars: 800,
    // ClioChart and ClioStage read text through DocMap's readiness rules; a
    // chart needs far less text than a map ("A 299, B 399" is a chart).
    clioChartMinSourceChars: 40,
    // A deck can be three pages: a short article is enough, unlike a map.
    clioStageMinSourceChars: 200,
    dictionaryMaxSelectionChars: 160,
    // The Split button greys below this and runRebuildFlow() refuses below
    // it, so both read the same number.
    rebuildMinSourceChars: 400,
    defaultOutlineSection: "New Section",
  });

  const contextBudgetConfig = Object.freeze({
    maxCuratedContextItems: 3,
    maxReferenceChunks: 12,
    maxContextChars: 12000,
    maxContextItemChars: 1400,
    maxAttachedContextChars: 5000,
    maxPipelineReferenceChunks: 12,
    maxPipelineContextChars: 18000,
    contextCharsPerToken: 4,
    reservedOutputTokens: 1536,
    reservedSafetyTokens: 256,
    ragBudgetShare: 0.45,
  });

  const flowConfig = Object.freeze({
    stepOrder: Object.freeze(["topic", "research", "outline", "drafting", "check"]),
  });

  const windowManagementConfig = Object.freeze({
    tileableWindowNames: Object.freeze([
      "assistant",
      "teachText",
      "documents",
      "chatFile",
      "scrapbook",
      "applications",
      "projects",
      "reader",
      "timeMachine",
      "endfieldTerminal",
      "findPath",
      "questionSheet",
      "outline",
      "sectionDrafts",
      "reviewDesk",
      "docMap",
      "clioStage",
      "liquidCover",
      "quickDraft",
      "imageManager",
      "systemHelp",
      "notificationCenter",
      "projectCd",
      "importUtility",
      "printDirectory",
      "pageSetup",
    ]),
    resizableWindowNames: Object.freeze([
      // A window that can be sized shows the two scroll bar lanes whose corner
      // cell is the grow box. Dialogs and desk accessories have neither in
      // System 6 — they open at one size, so they are not listed here.
      "assistant",
      "teachText",
      "documents",
      "scrapbook",
      "applications",
      "finder",
      "helpFolder",
      "disk",
      "projectDisks",
      "trash",
      "textDisk",
      "projects",
      "reader",
      "timeMachine",
      "endfieldTerminal",
      "questionSheet",
      "outline",
      "sectionDrafts",
      "reviewDesk",
      "docMap",
      "clioStage",
      "clioChart",
      "liquidCover",
      "quickDraft",
      // Theme Lab is a workbench with tabs and a live token editor, so it earns
      // a grow box. Its static markup used to hand-draw one, but themeLab was
      // never in this list and installGrowBoxes() returns before wiring
      // anything for a window it does not consider resizable -- so that corner
      // was painted and dead for as long as it existed.
      "themeLab",
      "imageManager",
      "systemHelp",
      "projectCd",
    ]),
    assistantSidecarWindowNames: Object.freeze(["dictation", "translationPad", "importUtility"]),
  });

  return {
    devBuildInfoFallback,
    getAppBuildInfo,
    defaultWindowViewModes,
    memoryCardPairs,
    longTaskControlSelectors,
    storageConfig,
    defaultClioTalkSystemPrompt,
    legacyClioTalkSystemPrompts,
    legacyDefaultClioTalkSystemPrompt,
    projectConfig,
    docToolConfig,
    contextBudgetConfig,
    flowConfig,
    windowManagementConfig,
  };
})();

const lazyScriptPromises = new Map<string, Promise<boolean>>();
const lazyRetryNonces = new Map<string, number>();

function lazyScriptTimeoutMs() {
  const configured = Number(window.AISystem6LazyScriptTimeoutMs);
  // Long enough for a slow device on a slow link to finish one module; a
  // timeout no longer re-inserts the script, so waiting longer costs nothing.
  return Number.isFinite(configured) && configured > 0 ? configured : 15000;
}

export function lazyScriptUrl(src: string): string {
  const build = window.AISystem6Config?.getAppBuildInfo?.().build || "dev";
  return `${src}${src.includes("?") ? "&" : "?"}v=${encodeURIComponent(build)}`;
}

function resolveClassicScriptSource(src: string): string {
  return src;
}

function removeLazyScriptNode(src: string): void {
  const resolvedSrc = resolveClassicScriptSource(src);
  document
    .querySelectorAll(`script[data-lazy-src="${CSS.escape(resolvedSrc)}"]`)
    .forEach((node: Element) => node.remove());
}

// A failed script can be cached (especially 404 responses), so a retry must
// re-fetch a fresh URL. The ?r= nonce changes only after a failure; the
// canonical ?v=<build> cache-buster stays untouched.
function lazyScriptUrlWithRetryNonce(resolvedSrc: string): string {
  const base = lazyScriptUrl(resolvedSrc);
  const nonce = lazyRetryNonces.get(resolvedSrc) || 0;
  return nonce > 0 ? `${base}${base.includes("?") ? "&" : "?"}r=${nonce}` : base;
}

export function loadClassicScriptOnce(src: string): Promise<boolean> {
  const resolvedSrc = resolveClassicScriptSource(src);
  const pendingScript = lazyScriptPromises.get(resolvedSrc);
  if (pendingScript) return pendingScript;
  // A desk module is a code-split chunk of the Vite build (D6): its loader is
  // a dynamic import keyed by the path asked for. A failed import is not
  // re-evaluated by the browser, so a failure drops the promise and the next
  // call asks again, as the script path does.
  const importModule = (window as LazyModulesWindow).AISystem6LazyModules?.[resolvedSrc];
  if (importModule) {
    const loaded = importModule().then(() => true, (error: unknown) => {
      lazyScriptPromises.delete(resolvedSrc);
      throw error;
    });
    lazyScriptPromises.set(resolvedSrc, loaded);
    return loaded;
  }
  const promise = new Promise<boolean>((resolve, reject) => {
    const existing = document.querySelector<LazyScriptElement>(`script[data-lazy-src="${CSS.escape(resolvedSrc)}"]`);
    if (existing?.dataset.loaded === "true") {
      resolve(true);
      return;
    }
    const script: LazyScriptElement = existing || document.createElement("script");
    let timer: number | undefined;
    // A timeout is not a failure to run. Removing an inserted classic script
    // does not stop it executing once its response arrives, so the old retry
    // inserted a second copy and the module's top-level const was declared
    // twice ("Identifier 'GRAIN_DIFF_CELL_BUDGET' has already been declared",
    // seen 2026-10-08 on a slow Liquid Glass boot). The element now stays in
    // the document and marks itself loaded whenever it arrives; a timed-out
    // call gives up, and the next call waits on the same element. Callers
    // wait through a list on the element, so the element's own onload/onerror
    // stay the single trigger a browser (or the boot VM) fires.
    const waiter = {
      load: () => { clearTimeout(timer); resolve(true); },
      error: () => {
        clearTimeout(timer);
        // onerror means it never ran: drop the element so the next call
        // fetches a fresh copy with a retry nonce.
        lazyRetryNonces.set(resolvedSrc, (lazyRetryNonces.get(resolvedSrc) || 0) + 1);
        lazyScriptPromises.delete(resolvedSrc);
        script.remove();
        reject(new Error(`Could not load ${resolvedSrc}`));
      },
    };
    if (!existing) {
      script.src = lazyScriptUrlWithRetryNonce(resolvedSrc);
      script.dataset.lazySrc = resolvedSrc;
      script.lazyWaiters = [];
      script.onload = () => {
        script.dataset.loaded = "true";
        script.lazyWaiters?.splice(0).forEach((entry: LazyScriptWaiter) => entry.load());
      };
      script.onerror = () => {
        script.lazyWaiters?.splice(0).forEach((entry: LazyScriptWaiter) => entry.error());
      };
    }
    (script.lazyWaiters ||= []).push(waiter);
    timer = setTimeout(() => {
      const index = script.lazyWaiters?.indexOf(waiter) ?? -1;
      if (index >= 0) script.lazyWaiters?.splice(index, 1);
      lazyScriptPromises.delete(resolvedSrc);
      reject(new Error(`Timed out loading ${resolvedSrc}`));
    }, lazyScriptTimeoutMs());
    if (!existing) document.head.append(script);
  });
  lazyScriptPromises.set(resolvedSrc, promise);
  return promise;
}

// Lazy modules load through one factory. Where a module installs a Loaded
// flag (or its API object), the loader short-circuits on it; every loader
// keeps a shared per-module promise so concurrent callers share one load, and
// a failed load clears the promise so a later retry can succeed. Data loaders
// resolve to the object they install. All loaders always return a Promise, so
// both `await` and `.then()` callers behave identically.
// Stylesheets can be lazy too. A window whose module is lazy and whose CSS is
// scoped to it does not need that CSS in the boot bundle; it is requested here
// and awaited before the module runs, so the window never paints unstyled.
const lazyStylePromises = new Map<string, Promise<boolean>>();

export function loadStylesheetOnce(href: string) {
  // An appearance sheet has one owner: the registry keeps one <link> per sheet,
  // in cascade order right after the boot bundle. A window that needs one asks
  // it rather than appending a second copy after everything else.
  const appearanceSheet = window.AISystem6Theme?.loadAppearanceStylesheet?.(href);
  if (appearanceSheet) return appearanceSheet.then(() => true, () => false);
  const pendingStyle = lazyStylePromises.get(href);
  if (pendingStyle) return pendingStyle;
  const promise = new Promise<boolean>((resolve) => {
    const existing = document.querySelector<HTMLLinkElement>(`link[data-lazy-style="${CSS.escape(href)}"]`);
    if (existing?.dataset.loaded === "true") {
      resolve(true);
      return;
    }
    const link = existing || document.createElement("link");
    const settle = (loaded: boolean) => {
      link.dataset.loaded = String(loaded);
      // A stylesheet that failed must not be remembered as loaded, so a later
      // open can try again.
      if (!loaded) lazyStylePromises.delete(href);
      resolve(loaded);
    };
    link.rel = "stylesheet";
    link.href = lazyScriptUrl(href);
    link.dataset.lazyStyle = href;
    link.onload = () => settle(true);
    // A missing stylesheet degrades the window, it does not break it: the
    // module still loads and the failure stays visible on screen.
    link.onerror = () => settle(false);
    if (!existing) document.head.append(link);
  });
  lazyStylePromises.set(href, promise);
  return promise;
}

export function createLazyModuleLoader(flag: string, sources: readonly string[], resolveData: boolean = false, stylesheets: readonly string[] = []): LazyModuleLoader {
  let loadPromise: Promise<unknown> | null = null;
  // A classic script that loaded but did not install its API has already run
  // its top-level statements: registrations, listeners, timers. Re-inserting
  // it would run them a second time, so this is remembered and reported
  // instead of retried - recovery is a reload (retryBoot), not another insert.
  let ranWithoutInstalling = false;
  return async function ensureLazyModuleLoaded() {
    if (flag && (window as DeskGlobalBag)[flag]) return resolveData ? ((window as DeskGlobalBag)[flag] || {}) : true;
    if (loadPromise) return loadPromise;
    if (ranWithoutInstalling) {
      throw new Error(`${flag || sources.join(", ")} ran without installing its API; reload to recover.`);
    }
    // The stylesheet request starts in parallel with the module and is awaited
    // with it, so the two arrive together.
    const styleChain = Promise.all(stylesheets.map((href: string) => loadStylesheetOnce(href)));
    const chain = sources
      .reduce<Promise<unknown>>((pending: Promise<unknown>, src: string) => pending.then(() => loadClassicScriptOnce(src)), Promise.resolve())
      .then(() => styleChain);
    loadPromise = chain
      .then(() => {
        // A script can fire onload without executing (syntax error) or a
        // module can fail to install its API. Loading "succeeded" must mean
        // the module is actually present, otherwise callers would proceed
        // against an uninstalled module.
        if (flag && !(window as DeskGlobalBag)[flag]) {
          sources.forEach(removeLazyScriptNode);
          ranWithoutInstalling = true;
          throw new Error(`${flag} did not install after loading ${sources.join(", ")}`);
        }
        return resolveData ? ((window as DeskGlobalBag)[flag] || {}) : true;
      })
      .catch((error: unknown) => {
        // A rejected chain is a transfer/parse failure: nothing of this load
        // ran, so the next call may try again.
        loadPromise = null;
        throw error;
      });
    return loadPromise;
  };
}

const ensureWritingFlowModule = createLazyModuleLoader("AISystem6WritingFlowLoaded", [
  "app/core/explanation-lens.js",
  "app/data/evergreen-demo-corpus.js",
  "app/content/rebuild-samples.js",
  // The outline tree's parse/serialise half (split from app/core/markdown.js):
  // Writing Flow edits the tree through it.
  "app/core/markdown-outline.js",
  // The TypeScript bundle (its Preact runtime rides the boot bundle): the
  // writing-route windows live there whole (stack plan P3), ahead of the
  // Writing Flow that installs them.
  "app/windows/index.js",
  "app/features/writing-flow.js",
]);
// 「还原写作对象」 is one of the writing-route windows now: it rides the islands
// bundle and installs when writing-flow.js calls installWritingRouteWindows()
// (apps/desktop/app/windows/windows/rebuild-flow), so there is no
// rebuild-flow.js in this loader.
// The Luoluo style contract is prompt text, not runtime: only the Mingming
// commands read it, so it loads with them instead of at boot.
const ensureMingmingLensModule = createLazyModuleLoader("AISystem6MingmingLensLoaded", [
  "app/features/mingming-lens.js",
]);
export const ensureOutlineClaimModule = createLazyModuleLoader("AISystem6OutlineClaimLoaded", [
  "app/features/mingming-lens.js",
  "app/features/outline-claim.js",
]);
// 文字亮室's durable half. Order matters: the store reads
// window.AISystem6DarkroomRecord at call time, so the record module has to be
// evaluated first. Both stay lazy because only the darkroom reads them, and
// every caller reaches them through the two window handles rather than by bare
// name — which is why the app booted for a day with neither file ever loaded
// and nothing said so. ensureDarkroomReady() awaits this before it decides.
const ensureDarkroomModule = createLazyModuleLoader("AISystem6DarkroomStore", [
  "app/core/word-diff.js",
  "app/core/edit-history.js",
  "app/core/darkroom-record.js",
  "app/core/darkroom-develop.js",
  "app/core/darkroom-store.js",
]);
// Mac OS X Dock Genie / Scale / Suck: named here (eager) so the lazy
// window-minimize module can call it without the path vanishing from the boot
// bundle. The three.js vendor rides a dynamic import inside the FX module.
const ensureDockMinimizeFxModule = createLazyModuleLoader("AISystem6DockMinimizeFxLoaded", [
  "app/core/dock-minimize-fx.js",
]);
const ensureContextGistModule = createLazyModuleLoader("AISystem6ContextGist", ["app/core/context-gist.js"]);
const ensureDocMapSourcePolicyModule = createLazyModuleLoader("AISystem6DocMapSourcePolicy", ["app/core/docmap-source-policy.js"]);
const ensureUserRecoveryMessagesModule = createLazyModuleLoader("AISystem6UserRecoveryMessages", ["app/core/user-recovery-messages.js"]);
// Loaders that used to sit here with nothing on the other end are gone
// (ensureScanShadowModule and the old SC2000/LARGE.DAT readers). The Bonsai
// City desk loaders are gone with the extraction; micropolis-cty-codec.js
// stays for the host's city exchange.
const ensureTeachtextWritingModule = createLazyModuleLoader("AISystem6TeachtextWriting", ["app/features/teachtext-writing.js"]);
// N15a: 手稿「自动存档」修订与写作面链接跟随（features/writing-safety.js）。
// 调度与链接解析全在模块里；急载侧只有 wireup 的一行收口、Format 菜单一行、
// 可用性行与 markdown-editor 的 ⌘/Ctrl+点击路由。
const ensureWritingSafetyModule = createLazyModuleLoader("AISystem6WritingSafety", ["app/features/writing-safety.js"]);
const ensureDocumentRolePolicyModule = createLazyModuleLoader("AISystem6DocumentRolePolicy", ["app/core/document-role-policy.js"]);
// 字符分镜图 (internal/plans/STORYBOARD-SPEC.zh-CN.md): the storyboard parser,
// its per-paragraph model calls and the sheet. Nothing of it is in the boot
// payload; document-role-policy.js asks for it when TeachText's Commands menu
// opens, and Quick Draft's Deliver row asks for it when clicked. listen-beats.js
// (already named by the Quick Draft loader) is fetched by the module itself
// when a storyboard is built, so this line names only the two new files.
const ensureStoryboardAsciiModule = createLazyModuleLoader("AISystem6StoryboardAscii", ["app/data/storyboard-shots.js", "app/core/storyboard-ascii.js"]);
export const ensureMarkdownParser = createLazyModuleLoader("marked", ["app/vendor/marked.umd.js"]);
export const ensurePromptFilesData = createLazyModuleLoader("AISystem6PromptFiles", [
  "app/core/writing-tools-prompts.js",
  "app/generated/ai-prompt-files.js",
], true);
const ensureWindowPreviewModule = createLazyModuleLoader("AISystem6WindowPreviewLoaded", ["app/core/window-preview.js"]);
const ensureTranslationZh = createLazyModuleLoader("AISystem6TranslationsZh", ["app/data/translations-zh.js"], true);
const ensureTranslationEn = createLazyModuleLoader("AISystem6TranslationsEn", ["app/data/translations-en.js"], true);
export async function ensureLanguageFor(language: string): Promise<unknown> {
  const flag = language === "zh" ? "AISystem6TranslationsZh" : "AISystem6TranslationsEn";
  const partial = window[flag];
  // A lazy application may have supplied only its own extra strings. That
  // object is not proof that the complete system language table has arrived.
  if (partial && !partial.menu_special) {
    await loadClassicScriptOnce(`app/data/translations-${language === "zh" ? "zh" : "en"}.js`);
    const table = window[flag];
    for (const [key, value] of Object.entries(partial)) {
      if (table && table[key] == null) table[key] = value;
    }
  }
  return language === "zh" ? ensureTranslationZh() : ensureTranslationEn();
}
/** app/data/writing-flow-help.js: the help documents and their renderer. */
export type WritingFlowHelpData = {
  readMe?: Record<string, string>;
  render?: (key: string, language?: string) => string;
  [key: string]: Record<string, string> | ((key: string, language?: string) => string) | undefined;
};
/** app/data/system-concepts.js: the concept deck and map builders. */
export type SystemConceptsData = {
  buildDocMap?: (language?: string) => Promise<Record<string, unknown>>;
  buildSlides?: (language?: string) => Promise<Record<string, unknown>>;
  [key: string]: unknown;
};
/** app/features/odf-import.js + legacy-formats.js: the face the import path calls. */
export type OdfImportFace = {
  copy: (...args: unknown[]) => Promise<unknown>;
  /** The old-format import gate (legacy-formats.js joins it to this face). */
  gate: (files: File[], tr: ((key: string, ...args: unknown[]) => string) | null, sink: unknown[]) => Promise<File[]>;
  [key: string]: unknown;
};
// A data loader resolves to what its script installs on its flag.
export const ensureWritingFlowHelpData = createLazyModuleLoader("AISystem6WritingFlowHelpData", ["app/data/writing-flow-help.js"], true) as () => Promise<WritingFlowHelpData>;
export const ensureSystemConceptsData = createLazyModuleLoader("AISystem6SystemConceptsData", [
  "app/data/evergreen-demo-corpus.js",
  "app/data/system-concepts.js",
], true) as () => Promise<SystemConceptsData>;
const ensureMemoryCardsModule = createLazyModuleLoader("", ["app/windows/index.js", "app/features/memory-cards.js"]);
// The Alarm Clock is TypeScript (stack plan P3), so its loader brings the lazy
// islands bundle in first and alarm-clock.js installs it when that module loads.
const ensureAlarmClockModule = createLazyModuleLoader("", ["app/windows/boot-windows.js", "app/features/alarm-clock.js"]);
// The seven small windows (Calculator, Writing Bell, Puzzle, Note Pad,
// Clipboard, Project Info, Notification Center; owner ruling 3, 2026-11-27):
// one lazy bundle that installs their names when it loads. Their registry
// records ensure it before an open, the entry points below are stubs, and
// preloadDeskSmallWindows() fetches it once the desk is idle after boot.
const ensureDeskSmallWindowsModule = createLazyModuleLoader("AISystem6DeskSmallWindowsLoaded", ["app/windows/small-windows.js"]);
// Idle preload: the bundle arrives while nobody is waiting, so the first open
// of any of the seven finds it installed. A failure here is silent; the open
// itself retries and reports.
function preloadDeskSmallWindows() {
  const load = () => ensureDeskSmallWindowsModule().catch(() => {});
  if (typeof window.requestIdleCallback === "function") window.requestIdleCallback(load, { timeout: 4000 });
  else setTimeout(load, 1500);
}
// User apps (plan step 6): the installed list and generated admissions. Loaded
// when Applications first opens, so the boot bundle keeps only the hooks.
const ensureUserAppsModule = createLazyModuleLoader("AISystem6UserAppsLoaded", ["app/features/user-apps.js"]);
// Get More: Applications' installed/available view, loaded the first time the
// folder is opened. It rides the user-apps module and its own sheet, so the
// boot budget pays nothing for a store most sessions never visit.
const ensureGetMoreModule = createLazyModuleLoader("AISystem6GetMoreLoaded", ["app/features/user-apps.js", "app/features/get-more.js"], false, ["styles.get-more.css"]);
const ensureAlarmClockAgentModule = createLazyModuleLoader("AISystem6AlarmClockAgent", ["app/features/alarm-clock-agent.js"], false, ["styles.cliotalk-agent.css"]);
// ODF (odt/ods/odp → editable Office copy) is a whole converter with its own
// codec loads; it rides the first ODF import, never the boot.
// N15b: the ODF import loader also carries the old-format import gate
// (legacy-formats.js) and the workbook's CSV in/out (clio-chart-csv.js) — the
// import-conversion side paths share one lazy bundle and name no new loaders.
export const ensureOdf = createLazyModuleLoader("AISystem6OdfImport", ["app/features/odf-import.js", "app/features/legacy-formats.js", "app/features/clio-chart-csv.js"], true) as () => Promise<OdfImportFace>;
// N9: the iWork original-page view and 建副本 ride one loader; Reader's eager
// hook is one lookup, everything else loads on the first iWork file.
const ensureIworkReadingModule = createLazyModuleLoader("AISystem6IworkReading", ["app/features/iwork-reading.js"]);
const ensurePrintDirectoryModule = createLazyModuleLoader("", ["app/windows/index.js", "app/features/print-directory.js"]);
const ensureProjectCdPrintModule = createLazyModuleLoader("", ["app/windows/boot-windows.js", "app/core/application-shell.js", "app/features/project-cd-print.js"]);
// The .docx writer is a whole ZIP container and an OOXML generator, and only
// the Word export calls it. It travels with that command, not with every boot.
const ensureWordExportModule = createLazyModuleLoader("AISystem6WordExport", ["app/features/word-export.js"]);
// The Translation Pad window is TypeScript (stack plan P3), so its loader
// brings the lazy islands bundle in first and translation-pad.js installs it
// when that module loads.
const ensureTranslationPadModule = createLazyModuleLoader("", ["app/windows/index.js", "app/features/translation-pad.js"]);
// The Dictionary / System Help window is TypeScript (stack plan P3), so its
// loader brings the lazy islands bundle in first and dictionary-help.js
// installs it when that module loads.
const ensureDictionaryHelpModule = createLazyModuleLoader("AISystem6DictionaryHelpLoaded", ["app/windows/index.js", "app/features/dictionary-help.js"]);
// The shaper is pure text and only the pad calls it, so it travels with the
// pad instead of costing every boot the bytes.
const ensureDictationPadModule = createLazyModuleLoader("AISystem6DictationPadLoaded", [
  "app/core/dictation-shape.js",
  // The session: which recognition instance is current, the raw text's
  // revision, and the identity of the organizing request. Pure, and only the
  // pad reads it.
  "app/core/dictation-session.js",
  "app/features/dictation-pad.js",
]);
// The Project Peek window is TypeScript (stack plan P3), so its loader brings
// the lazy islands bundle in first and project-peek.js installs it when that
// module loads.
const ensureProjectPeekModule = createLazyModuleLoader("AISystem6ProjectPeekLoaded", ["app/windows/index.js", "app/core/application-shell.js", "app/core/markdown-outline.js", "app/features/project-peek.js"], false, ["styles.project-disks.css"]);
// The backup schema and the assembler that reads it travel with an export or
// a restore, not with every boot.
const ensureProjectDiskBackupModule = createLazyModuleLoader("AISystem6ProjectDiskBackupLoaded", ["app/core/project-disk-backup.js"]);
const ensureLocalLmStudioModule = createLazyModuleLoader("AISystem6LocalLMStudioLoaded", ["app/core/local-lmstudio-client.js"]);
// The Writing Agent coordinator arrives with the first model call (see the
// runWritingTask stub below); nothing reads it before one.
const ensureWritingAgentModule = createLazyModuleLoader("AISystem6WritingAgent", ["app/core/writing-agent-coordinator.js"]);
const ensureVideoTranscriptModule = createLazyModuleLoader("AISystem6VideoTranscriptLoaded", ["app/features/video-transcript.js"]);
const ensureVideoDocMapModule = createLazyModuleLoader("AISystem6VideoDocMapLoaded", ["app/features/video-docmap.js"]);
// The Searcher sheet travels with the module (Find File's rules stay eager).
// The Searcher window is TypeScript (stack plan P3), so its loader brings the
// lazy islands bundle in first and findpath.js installs it when that module
// loads.
const ensureFindPathModule = createLazyModuleLoader("AISystem6FindPathLoaded", ["app/windows/index.js", "app/features/findpath.js"], false, ["styles.searcher.css"]);
// Find… (the desk-wide search) is its own module; it shares Searcher's sheet for the empty-state note.
const ensureDeskFindModule = createLazyModuleLoader("AISystem6DeskFindLoaded", ["app/windows/index.js", "app/features/desk-find.js"], false, ["styles.searcher.css"]);

// Time Machine's live engines on their own, for Reader's rendered rung; the
// loader shares the script with Time Machine's own (loaded once either way).
const ensureAboutModule = createLazyModuleLoader("AISystem6AboutLoaded", ["app/windows/boot-windows.js", "app/core/application-shell.js", "app/content/about-chapters.js", "app/content/release-notes.js", "app/features/about-desk.js"], false, ["styles.about.css"]);
const ensureExtensionsModule = createLazyModuleLoader("AISystem6ExtensionsLoaded", ["app/core/application-shell.js", "app/core/agent-tool-registry.js", "app/core/agent-roles.js", "app/features/extensions-window.js", "app/features/extensions-library.js"], false, ["styles.extensions.css"]);
// About This Mac (关于本机): the agent-era facts window, the same module-built
// pattern as its sibling above — window and sheet arrive with the first ask.
const ensureAboutThisMacModule = createLazyModuleLoader("AISystem6AboutThisMacLoaded", ["app/windows/index.js", "app/core/application-shell.js", "app/features/about-this-mac.js"], false, ["styles.about-this-mac.css"]);
const ensureTimeMachineEngineModule = createLazyModuleLoader("AISystem6TimeMachineEngines", ["app/features/time-machine-engine.js"]);
const ensureTimeMachineModule = createLazyModuleLoader("AISystem6TimeMachineLoaded", ["app/windows/index.js", "app/features/time-machine-engine.js", "app/features/time-machine.js"], false, ["styles.time-machine.css"]);
const ensureHkrrReviewModule = createLazyModuleLoader("", ["app/features/hkrr-review.js"]);
// The guest bridge: tool handlers, the approval dialog and the Chooser guest
// list load together on the first guest call or when Chooser opens. The sentinel
// tools it shares with the quick-draft family load with it too (see the note on
// ensureQuickDraftModule below).
const ensureGuestToolsModule = createLazyModuleLoader("AISystem6GuestTools", [
  // The MCP surface is the single source of the guest tool table; it loads
  // ahead of the feature that checks its calls against it.
  "app/core/mcp-surface.js",
  "app/core/adjustment-layers.js",
  "app/core/protected-ranges.js",
  "app/features/guest-tools.js",
]);
const ensureReaderPagesModule = createLazyModuleLoader("AISystem6ReaderPages", ["app/features/reader-pages.js"], false, ["styles.reader-pages.css"]);
// ClioWorks N7: the organizing model and its window ride one loader, and the
// original-page view's lazy sheet already covers both modes.
const ensureReaderOrganizeModule = createLazyModuleLoader("AISystem6ReaderOrganize", ["app/core/pdf-organize.js", "app/core/edit-history.js", "app/features/reader-organize.js"]);
const ensureRebuildPackModule = createLazyModuleLoader("AISystem6RebuildPack", ["app/core/rebuild-pack.js"]);
// The outbound half: the servers this desk asks, and the File Floppy landing
// every answer takes. Chooser loads it, with the rail that lays Chooser out;
// so does Searcher when the chosen provider is one of those servers.
const ensureMcpServersModule = createLazyModuleLoader("AISystem6McpServers", ["app/windows/index.js", "app/features/mcp-servers.js", "app/features/chooser-book.js"], false, ["styles.chooser-book.css"]);
// ClioTalk's agent mode and Chooser's shared folders (docs/AGENT-HARNESS.md):
// the mode button and Chooser load it.
const ensureClioTalkAgentModule = createLazyModuleLoader("AISystem6ClioTalkAgent", ["app/windows/index.js", "app/windows/apps/cliotalk-agent.js", "app/features/cliotalk-agent.js", "app/features/code.js"], false, ["styles.cliotalk-agent.css"]);
const ensureClioTalkShellModule = createLazyModuleLoader("AISystem6ClioTalkShell", ["app/windows/apps/cliotalk-shell.js", "app/features/cliotalk-shell.js"], false, ["styles.cliotalk-shell.css"]);
// The last ClioTalk mode (对话 / 代理) is one localStorage read (the same key
// the lazy module's readStoredMode uses): boot restores the 代理 selection
// before that module ever loads, and the module's own restore agrees with it.
export function clioTalkAgentModeActive() {
  try { return !!window.AISystem6ClioTalkAgent?.isActive?.() || localStorage.getItem("ai-system6-cliotalk-mode") === "agent"; } catch { return false; }
}
// Boot's half of "Mode at boot"; the module's restore takes over on load.
export function restoreClioTalkAgentModeSelection() {
  if (window.AISystem6ClioTalkAgent || !clioTalkAgentModeActive()) return false;
  document.querySelector('[data-window="assistant"]')?.classList.add("is-agent-mode");
  document.getElementById("clio-agent-mode")?.setAttribute("aria-pressed", "true");
  syncPromptPlaceholder();
  return true;
}
// ClioTalk's cloud agent runs on the public web (docs/AGENT-HARNESS.md).
// 1.0.60 代理（所有者裁决 D1）把 Office 投影器（agent-projection.js，读借出文件的
// 桌面侧机器）搭在这条代理懒链上：text-quote 是桌面模块，随这条链载入；
// native-locate 是 vendor 脚本，投影器在首次 project() 时自己带上。
const ensureAgentCloudModule = createLazyModuleLoader("AISystem6AgentCloud", ["app/windows/apps/cliotalk-cloud.js", "app/core/agent-cloud-providers.js", "app/core/text-quote.js", "app/features/agent-projection.js", "app/features/cliotalk-agent-cloud.js"]);
export const ensureMingmingHandoffReviewModule = createLazyModuleLoader("", ["app/features/mingming-handoff-review.js"]);
// Review Desk's comment threads and version compare. The pure model and the
// anchor search load first; the panel installs the flag.
const ensureReviewCommentsModule = createLazyModuleLoader("AISystem6ReviewDeskPanelLoaded", [
  "app/core/edit-history.js",
  "app/core/word-diff.js",
  "app/core/text-quote.js",
  "app/core/review-comments.js",
  "app/features/review-comments.js",
], false, ["styles.edit-kernel.css"]);
const ensureSlidesExportModule = createLazyModuleLoader("AISystem6SlidesExportLoaded", ["app/core/edit-embeds.js", "app/features/slide-themes.js", "app/features/slides-export.js"]);
// The show layer (features/clio-stage-show.js) is shared machinery both stage
// surfaces drive (must-fix 2); it loads before whichever surface needs it.
const ensureClioStageModule = createLazyModuleLoader("AISystem6ClioStageLoaded", ["app/windows/apps/clio-stage.js", "app/core/edit-history.js", "app/core/edit-snap.js", "app/core/edit-layers.js", "app/core/edit-embeds.js", "app/features/slide-themes.js", "app/features/clio-stage-show.js", "app/features/clio-stage.js"], false, ["styles.clio-chart.css", "styles.edit-kernel.css"]);
const ensureCommandSheetModule = createLazyModuleLoader("AISystem6CommandSheet", ["app/windows/index.js", "app/features/command-sheet.js"], false, ["styles.edit-kernel.css"]);
// The ClioChart window is TypeScript (stack plan P3), so its loader brings the
// lazy islands bundle in first and clio-chart.js installs it when that module
// loads.
const ensureClioChartModule = createLazyModuleLoader("AISystem6ClioChartLoaded", ["app/windows/apps/clio-chart.js", "app/core/edit-history.js", "app/core/edit-snap.js", "app/core/edit-layers.js", "app/core/edit-embeds.js", "app/features/clio-chart.js", "app/features/clio-diagram.js"], false, ["styles.clio-chart.css", "styles.edit-kernel.css"]);
// The plan window carries its pure model with it: the model is also what the
// contract executes, so it stays a separate file rather than folding in.
const ensureClioProjectModule = createLazyModuleLoader("AISystem6ClioProjectWindowLoaded", ["app/windows/apps/clio-project.js", "app/core/application-shell.js", "app/core/edit-history.js", "app/core/clio-project.js", "app/core/markdown-outline.js", "app/features/clio-project-window.js"], false, ["styles.clio-project.css"]);
const ensureClioPaintModule = createLazyModuleLoader("AISystem6ClioPaintLoaded", ["app/windows/apps/clio-paint.js", "app/core/application-shell.js", "app/core/edit-history.js", "app/core/edit-snap.js", "app/core/edit-layers.js", "app/core/edit-assets.js", "app/core/edit-embeds.js", "app/features/clio-paint.js"], false, ["styles.clio-paint.css", "styles.edit-kernel.css"]);
// 文思泉涌 — the blog writing studio. The window shell is in index.html; the
// loader brings the shell helper, the studio module and its sheet together.
const ensureWensiQuanyongModule = createLazyModuleLoader("AISystem6WensiQuanyongLoaded", ["app/windows/apps/wensi-quanyong.js", "app/core/application-shell.js", "app/features/wensi-quanyong.js"], false, ["styles.wensi-quanyong.css"]);
// Stickies／便利贴 — To Do, Note Pad's notes and the held-thought pile as one
// object (2026-10-31). The loader keeps To Do's name because the admission
// table names it; the window keeps "todo" for the same reason. The window is
// TypeScript (stack plan P3), so its loader brings the lazy islands bundle in
// first and stickies.js installs it when that module loads.
const ensureTodoDaModule = createLazyModuleLoader("AISystem6StickiesLoaded", ["app/windows/index.js", "app/core/application-shell.js", "app/features/stickies.js"], false, ["styles.stickies.css"]);
const ensureSideAskPadModule = createLazyModuleLoader("AISystem6SideAskPadLoaded", ["app/windows/index.js", "app/core/application-shell.js", "app/features/sideask-pad.js"]);
const ensureLiquidCoverModule = createLazyModuleLoader("AISystem6LiquidCoverLoaded", ["app/windows/apps/liquid-cover.js", "app/core/application-shell.js", "app/core/edit-history.js", "app/core/edit-snap.js", "app/core/edit-layers.js", "app/core/edit-assets.js", "app/core/edit-embeds.js", "app/features/image-prompt-runtime.js", "app/features/liquid-cover-model.js", "app/features/liquid-cover-sdf.js", "app/features/liquid-cover.js"], false, ["styles.liquid-cover.css", "styles.edit-kernel.css"]);
// Cover Glass by the name the object registry and Finder use for a saved cover.
export const ensureCoverGlassModule = ensureLiquidCoverModule;
// The cut-out: a background-removal model run in the browser. It loads on the
// first Remove Background, never with the window, and needs the model files.
export const ensureLiquidCoverCutoutModule = createLazyModuleLoader("AISystem6CoverCutoutLoaded", ["app/features/liquid-cover-cutout.js"]);
const ensureImagePromptStudioModule = createLazyModuleLoader("AISystem6ImagePromptStudioLoaded", ["app/windows/apps/image-prompt-studio.js", "app/core/application-shell.js", "app/features/image-prompt-runtime.js", "app/features/image-prompt-studio.js"], false, ["styles.image-prompt-studio.css"]);
const ensureQuickDraftModule = createLazyModuleLoader("AISystem6QuickDraftLoaded", [
  "app/windows/apps/quick-draft.js",
  "app/core/application-shell.js",
  "app/core/explanation-lens.js",
  "app/core/model-user-errors.js",
  /* The family's two shared model halves: the adjustment-layer strength/mask
     normalizers and the immutable-sentinel protection tools. Both were eager
     with no eager consumer at all — measured 2026-10-14, while the
     document-tab store's window dimension needed equal-value displacement —
     18.0KB of boot payload that only these lazy modules referenced. They load
     before text-compose.js and draft-desk.js, which consume them. */
  "app/core/adjustment-layers.js",
  "app/core/protected-ranges.js",
  "app/core/text-compose.js",
  "app/features/mingming-lens.js",
  "app/core/author-thesis-guidance.js",
  "app/core/chat-vent-guidance.js",
  "app/data/draft-desk-presets.js",
  "app/core/listen-beats.js",
  /* The darkroom's pure halves. Quick Draft renders the darkroom's layer rows
     and footer keys from its first paint (a language switch repaints them), and
     those reads need the record and develop models even if nothing has yet
     opened the darkroom's store, so they load with the chain that reads them
     rather than waiting for ensureDarkroomModule. Lazy either way. */
  "app/core/word-diff.js",
  "app/core/edit-history.js",
  "app/core/darkroom-record.js",
  "app/core/darkroom-develop.js",
  /* The workspace normalizers ride with the UI that calls them. This module
     was never added to the list when the rest of the family went lazy, so it
     sat in the boot bundle as 20.9KB that nothing eager referenced - measured
     2026-09-16, and the boot payload is over its floor until it moves. It
     loads before draft-desk.js, which consumes its normalizers. */
  "app/core/quick-draft-workspace.js",
  "app/core/walk-transcript.js",
  "app/features/draft-desk.js",
  "app/features/quick-draft-intake.js",
  "app/features/quick-draft-editor.js",
  "app/core/grain-diff.js",
  "app/features/quick-draft-composition.js",
  "app/features/lightroom-develop.js",
  "app/features/quick-draft-ai.js",
  "app/features/quick-draft-tracks.js",
  "app/features/quick-draft-listen.js",
  "app/features/quick-draft-handoff.js",
], false, ["styles.draft-desk.css"]);
// Soundscape's player is TypeScript in the lazy islands bundle, so the bundle
// loads first and soundscape.js is the installer (template §2). Its window is
// the extracted app's frame, which brings its own styles: the built-in
// window's sheet (styles.soundscape.css) is not loaded, or its
// .soundscape-window rules would size and dress the frame's window.
const ensureSoundscapeModule = createLazyModuleLoader("AISystem6SoundscapeLoaded", ["app/windows/index.js", "app/features/soundscape.js"]);
const ensureFindChangeModule = createLazyModuleLoader("AISystem6FindChangeLoaded", ["app/features/find-change.js"]);
// The token workbench reads every era's delta from the live CSSOM. Aqua and
// Liquid Glass were boot sheets when it was written, and their deltas decide
// which tokens count as era-owned, so the lab asks for both as it opens (the
// registry places them; see loadStylesheetOnce).
// The window itself is TypeScript in the lazy islands bundle, so the bundle
// loads first and theme-lab.js is only the installer (template §2).
const ensureThemeLabModule = createLazyModuleLoader("AISystem6ThemeLabLoaded", ["app/windows/index.js", "app/core/application-shell.js", "app/features/theme-authoring.js", "app/features/theme-lab.js"], false, ["styles.theme-lab.css", "styles.aqua.css", "styles.liquid-glass.css"]);
window.AISystem6EnsureThemeLabModule = ensureThemeLabModule;
// Extracted apps (admission rows marked `extracted`): the bridge's desk half
// and the windows it builds from each app's manifest. The app itself stays in
// its pinned /apps/<group>/ tree, fetched only by its same-origin frame.
// extracted-apps.js asks for the shell, host contract and frame styles itself.
// wasm-host-contract travels with every framed app; the .cty codec stays on
// the desk for the host's micropolis-city exchange (Bonsai City only).
// The bridge host itself is TypeScript (packages/desk-islands, its own lazy
// bundle); app-bridge-host.js installs it at the slot it always held.
export const ensureAppHost = createLazyModuleLoader("AISystem6AppFrames", [
  "app/core/wasm-host-contract.js",
  "app/windows/apps/app-bridge-host.js",
  "app/features/app-bridge-host.js",
  "app/features/extracted-apps.js",
], true);
// The lazy user-apps module builds window records and needs the same loader
// from a separate script, where the bundle's const is not in scope.
window.AISystem6EnsureAppHost = ensureAppHost;
const ensureMicropolisCtyCodec = createLazyModuleLoader("AISystem6MicropolisCtyCodecLoaded", [
  "app/features/micropolis-cty-codec.js",
]);
window.AISystem6EnsureMicropolisCtyCodec = ensureMicropolisCtyCodec;
// Desk adapters for bridge service.request: loaded on first call, not with
// every extracted window (keeps the System Floppy Budget off the adapters).
const ensureAppServices = createLazyModuleLoader("AISystem6AppServices", [
  "app/features/app-services.js",
], true);
window.AISystem6EnsureAppServices = ensureAppServices;
const ensureWritingDemoModule = createLazyModuleLoader("AISystem6WritingDemoLoaded", [
  "app/data/evergreen-demo-corpus.js",
  "app/features/writing-demo.js",
]);
// A shared launch link mounts one Project Hard Disk. The backups are large and
// few visitors need one, so each travels as its own lazy module -- and the
// folder that lists them reads a small one first: thirty-five rows should not
// cost every manuscript in the set, nor should opening one disk fetch the rest.
const ensureSharedProjectDisksIndexModule = createLazyModuleLoader("AISystem6SharedProjectDisksIndexLoaded", [
  "app/content/shared-project-disks-index.js",
], false, ["styles.project-disks.css"]);
// Preact islands for windows whose own code rides the boot bundle (stack plan
// P3). The mounts live in desk-boot-windows.js (R1), which boot loads anyway;
// until it has arrived only the latest props per slot are kept, so the slot
// shows the newest state once it lands. A load that fails leaves the slot as
// it was.
const ensureDeskIslandsModule = createLazyModuleLoader("AISystem6DeskIslandsLoaded", ["app/windows/index.js"]);
const ensureDeskIslandMountsModule = createLazyModuleLoader("AISystem6DeskIslandMounts", ["app/windows/boot-windows.js"]);
const pendingDeskIslandPaints: Map<Element,[string,Record<string, unknown>]> = new Map();
export function paintDeskIsland(name: string, slot: Element|null|undefined, props: Record<string, unknown>) {
  if (!slot) return;
  if (window.AISystem6DeskIslandMounts) {
    window.AISystem6DeskIslandMounts.mount(name, slot, props);
    return;
  }
  const waiting = pendingDeskIslandPaints.size > 0;
  pendingDeskIslandPaints.set(slot, [name, props]);
  if (waiting) return;
  ensureDeskIslandMountsModule().then(() => {
    pendingDeskIslandPaints.forEach(([island, latest], target) => window.AISystem6DeskIslandMounts?.mount(island, target, latest));
    pendingDeskIslandPaints.clear();
  }, () => pendingDeskIslandPaints.clear());
}
// Looking inside a demonstration disk: the Preact islands bundle that holds the
// TypeScript window first, then the shell that builds it, the index it reads
// and the module that installs it; its styles share the folder's sheet.
const ensureDiskPeekModule = createLazyModuleLoader("AISystem6DiskPeekLoaded", [
  "app/windows/index.js",
  "app/core/application-shell.js",
  "app/content/shared-project-disks-index.js",
  "app/features/disk-peek.js",
], false, ["styles.project-disks.css"]);
// One lazy loader per route, made on first use and kept, so opening one disk
// never fetches another. Null-prototype so a route cannot shadow Object.
const sharedDiskLoaders: Record<string, LazyModuleLoader> = Object.create(null);
export function ensureSharedProjectDiskModule(route: string): Promise<unknown> {
  if (!/^[a-z0-9-]+$/.test(route)) return Promise.reject(new Error(`Unknown shared project disk route: ${route}`));
  return (sharedDiskLoaders[route] ||= createLazyModuleLoader(`AISystem6SharedProjectDisk:${route}`, [`app/content/shared-disks/${route}.js`]))();
}

// A lazy window/command whose module failed to load this session: keyed by
// action id, valued with the already-rendered failure message (so the menu
// and Balloon Help can show the same honest text without a new translation
// key — an unrecognized "key" falls back to itself in tr(), see app.js).
// Read by updateMenuState() (greys the command) and
// window.AISystem6BalloonHelp.disabledMenuBalloonHelpKey() (names the reason); written by the lazy
// command dispatch in actions.js. A module that later loads successfully is
// never re-added, so a retried command clears its own entry.
export const failedLazyCommandActions = new Map<string, string>();

const lazySystemModulePromises = new Map<string, Promise<boolean>>();
export function ensureLazySystemModule(path: string, loadedFlag: string): Promise<boolean> {
  if (deskGlobals[loadedFlag]) return Promise.resolve(true);
  let promise = lazySystemModulePromises.get(path);
  if (!promise) {
    promise = loadClassicScriptOnce(path)
      .then(() => {
        if (!deskGlobals[loadedFlag]) {
          removeLazyScriptNode(path);
          throw new Error(`${loadedFlag} did not install after loading ${path}`);
        }
        return true;
      })
      .catch((error: unknown) => {
        // Forget the shared promise so a later retry re-fetches, and rethrow
        // the original error: swallowing it made failures look successful.
        lazySystemModulePromises.delete(path);
        throw error;
      });
    lazySystemModulePromises.set(path, promise);
  }
  return promise;
}
const ensureFinderObjectsModuleLoaded = createLazyModuleLoader("AISystem6FinderObjectsLoaded", ["app/windows/index.js", "app/features/finder-objects.js"]);
export function ensureFinderObjectsModule() { return ensureFinderObjectsModuleLoaded(); }
export function ensureFinderSpaceModule() { return ensureLazySystemModule("app/core/finder-space.js", "AISystem6FinderSpaceLoaded"); }
export function ensureFinderOpsModule() { return ensureLazySystemModule("app/core/finder-ops.js", "AISystem6FinderOpsLoaded"); }
export function ensureFinderMenusModule() { return ensureLazySystemModule("app/core/finder-menus.js", "AISystem6FinderMenusLoaded"); }
const ensureFinderDeskModule = createLazyModuleLoader("AISystem6FinderDeskLoaded", ["app/core/finder-desk.js"], false, ["styles.finder-spatial.css"]);
const ensureFinderDragModule = createLazyModuleLoader("AISystem6FinderDragLoaded", ["app/core/finder-drag.js"], false, ["styles.finder-spatial.css"]);
// The Duo's laptop posture: its sheet travels with the module, so no boot pays.
const ensurePocketDeskModule = createLazyModuleLoader("AISystem6PocketDeskLoaded", ["app/features/duo-pocket-desk.js"], false, ["styles.pocket-desk.css"]);
// Full screen's move between spaces (window-fullscreen.js asks for it).
export function ensureFullscreenSpaceModule() { return ensureLazySystemModule("app/core/window-fullscreen-space.js", "AISystem6FullscreenSpaceLoaded"); }
function ensureDesktopMaintenanceModule() { return ensureLazySystemModule("app/core/desktop-maintenance.js", "AISystem6DesktopMaintenanceLoaded"); }
export function ensureNativeBinariesModule() { return ensureLazySystemModule("app/core/native-binaries.js", "AISystem6NativeBinaries"); }
export function ensureClioWorksLedgerModule() { return ensureLazySystemModule("app/vendor/clioworks-v3/native-host.js", "AISystem6ClioWorksLoaded"); }
export function ensureOfficeNewModule() { return ensureLazySystemModule("app/features/office-new.js", "AISystem6OfficeNew"); }
const ensureClioStageAuditModuleLoaded = createLazyModuleLoader("AISystem6ClioStageAuditLoaded", ["app/features/clio-stage-audit.js"], false, ["styles.clio-stage-audit.css"]);
// The script and the API it installs are two different events: the vendored
// module arrives through a dynamic import after the script's `load`, so these
// two await the installer's own promise instead of expecting the API to exist
// at load time (the same class of mismatch as the chat-compaction note above).
export function ensureUnifiedSpecContractsModule() {
  return ensureLazySystemModule("app/vendor/unified-spec/contracts-install.js", "AISystem6UnifiedSpecContractsScriptLoaded")
    .then(() => window.AISystem6UnifiedSpecContracts?.ensure?.())
    .then(() => true);
}
// The install marker is the API object these modules themselves assign
// (`root.AISystem6ChatCompaction`, `root.AISystem6ChatContextCapabilities`),
// not a `…Loaded` flag they never set. Asking for a flag that does not exist
// made every chat send fail at compaction ("AISystem6ChatCompactionLoaded did
// not install after loading app/core/chat-compaction.js") on a module that had
// in fact installed, while the capability limits stayed silently unloaded.
const ensureChatCompactionModuleLoaded = createLazyModuleLoader("AISystem6ChatCompaction", ["app/core/chat-compaction.js"]);
const ensureChatContextCapabilitiesModuleLoaded = createLazyModuleLoader("AISystem6ChatContextCapabilities", ["app/core/chat-context-capabilities.js"]);
export function ensureChatContextCapabilitiesModule() { return ensureChatContextCapabilitiesModuleLoaded(); }
const ensureDeviceModelModuleLoaded = createLazyModuleLoader("AISystem6DeviceModelLoaded", ["app/core/device-model-client.js"]);
export function ensureDeviceModelModule() { return ensureDeviceModelModuleLoaded(); }
const ensureBuiltInModelDoorModule = createLazyModuleLoader("AISystem6BuiltInModelDoorLoaded", ["app/features/built-in-model-door.js"]);
const ensureIosAppSwitchesModule = createLazyModuleLoader("AISystem6IosAppSwitchesLoaded", ["app/features/ios-app-switches.js"]);
export function ensureChatCompactionModule() { return ensureChatCompactionModuleLoaded(); }
export function ensureChatCachePolicyModule() {
  return ensureLazySystemModule("app/vendor/unified-spec/cache-policy-install.js", "AISystem6ChatCachePolicyScriptLoaded")
    .then(() => window.AISystem6ChatCachePolicyLoader?.ensure?.())
    .then(() => true);
}
const ensureChatRunDetailsModuleLoaded = createLazyModuleLoader("AISystem6ChatRunDetails", ["app/core/chat-run-details.js"]);
export function ensureChatRunDetailsModule() { return ensureChatRunDetailsModuleLoaded(); }
const ensureReadingBridgeModuleLoaded = createLazyModuleLoader("AISystem6ReadingBridgeLoaded", ["app/features/reading-bridge.js"]);
const ensureOpenQuestionsModuleLoaded = createLazyModuleLoader("AISystem6OpenQuestionsLoaded", ["app/features/open-questions.js"]);
const ensureClioWorksV51Loaded = createLazyModuleLoader("AISystem6ChartFramePort", ["app/vendor/clioworks-v3/ui-model.js", "app/vendor/clioworks-v3/frame-session.js", "app/vendor/clioworks-v3/runtime-port.js", "app/vendor/clioworks-v3/context-strip.js", "app/vendor/clioworks-v3/chart-frame-port.js"]);
function ensureClioWorksV51Modules() { return ensureClioWorksV51Loaded(); }
// The chart copy's context strip: the v5.1 modules first, then the kit shell it draws with.
const ensureClioChartContextLoaded = createLazyModuleLoader("AISystem6ClioChartContext", ["app/vendor/clioworks-v3/core.js", "app/vendor/clioworks-v3/dom.js", "app/vendor/clioworks-v3/components.js", "app/vendor/clioworks-v3/more-menu.js", "app/vendor/clioworks-v3/chart-adapter.js", "app/features/clio-chart-context.js"], false, ["styles.clioworks-native.css"]);
export async function ensureClioChartContextModule() { await ensureClioWorksV51Modules(); return ensureClioChartContextLoaded(); }
const ensureClioChartWorkbookLoaded = createLazyModuleLoader("AISystem6ClioChartWorkbook", ["app/features/clio-chart-comments.js", "app/features/clioworks-rail.js", "app/features/clio-chart-workbook.js"], false, ["styles.clio-chart.css"]);
async function ensureClioChartWorkbookModule() { await ensureClioChartModule(); return ensureClioChartWorkbookLoaded(); }
// N5b (clio-chart-workbook-tools.js): the vendored suite core first — the chart
// renderer and dml read L.h/L.s/L.color from it — then the tools module.
export const ensureClioChartWorkbookToolsLoaded = createLazyModuleLoader("AISystem6ClioChartWorkbookTools", ["app/vendor/vibeoffice/common/core.js", "app/vendor/vibeoffice/common/charts.js", "app/features/clio-chart-workbook-tools.js"], false, ["styles.clio-chart.css"]);
const ensureClioWriteModule = createLazyModuleLoader("AISystem6ClioWriteLoaded", ["app/windows/apps/clio-write.js", "app/core/application-shell.js", "app/features/clio-write-fonts.js", "app/features/clioworks-rail.js", "app/features/clio-write.js"], false, ["styles.clio-chart.css"]);
// N12: the substituted-fonts display (clio-write-fonts.js) rides ClioWrite's loader above.
// N13a: the 「修订」 review side path. The ported engine (quire-review.js) and the
// windoid (clio-write-review.js) ride one loader with the shared ClioWrite sheet;
// only the 编辑 menu row and this loader are eager. clio-write.js opens them
// through window.AISystem6EnsureClioWriteReviewModule when the command runs.
// N15b: 字数统计 (clio-write-word-count.js) is the same side path's read-only
// window and rides this one loader with them.
// 比较→修订: the compare windoid (clio-write-compare.js) rides the same loader,
// with the shared word-diff core its changed-paragraph hunks read ahead of it.
// 1.0.60 work order B2 (owner rulings D1/D2): ClioTalk's signed revisions land
// in the same 修订 tab — the classifier, the delivery and the AI-字 ledger ride
// this one loader too (clio-write-agent-delivery.js), so the boot pays nothing.
// No stylesheet here: every caller lives in clio-write.js, whose own loader
// already brings styles.clio-chart.css — the second admission was boot bytes.
const ensureClioWriteReviewModule = createLazyModuleLoader("AISystem6ClioWriteReviewLoaded", ["app/vendor/clioworks-v3/quire-review.js", "app/features/clio-write-review.js", "app/features/clio-write-word-count.js", "app/core/word-diff.js", "app/features/clio-write-compare.js", "app/features/clio-write-agent-delivery.js"]);
window.AISystem6EnsureClioWriteReviewModule = ensureClioWriteReviewModule;
// N15b: the old-format gate (legacy-formats.js) screens every File Floppy
// import batch, and clio-chart-csv.js serves the workbook File menu's 导入/
// 导出 CSV… — both ride the ODF import loader above: one lazy bundle for the
// import-conversion side paths, no eager lines of their own.
// N3: the shared 查找 / 替换 windoid. The engine (find-replace.js) and the
// windoid (clioworks-find.js) ride one loader with the shared ClioWrite sheet;
// only the 编辑 menu rows and this loader are eager. All three editors open
// them through window.AISystem6EnsureClioWorksFindModule when a command runs.
const ensureClioWorksFindModule = createLazyModuleLoader("AISystem6ClioWorksFindLoaded", ["app/vendor/clioworks-v3/find-replace.js", "app/features/clioworks-find.js"], false, ["styles.clio-chart.css"]);
window.AISystem6EnsureClioWorksFindModule = ensureClioWorksFindModule;
// N11: the desk's own memory clipboard (features/clioworks-clipboard.js) — the
// 带来源副本 the three ClioWorks editors paste between them. The board itself
// is the module; every editor opens it through this loader on its first copy or
// paste, the same one-line rule the find windoid's loader follows.
const ensureClioworksClipboardModule = createLazyModuleLoader("AISystem6ClioworksClipboardLoaded", ["app/features/clioworks-clipboard.js"]);
window.AISystem6EnsureClioworksClipboard = ensureClioworksClipboardModule;
// N14: the manuscript round trip (送审 export / 回稿 import). The engine
// (round naming, cleaning, paragraph alignment) and the dialog/windoid ride
// one loader with the shared ClioWrite sheet; the File menu row, the Review
// Desk Commands row and this loader are the eager lines. The flag is the UI
// file's own ...Loaded mark, set after the last source lands — the same
// two-file rule ensureClioWorksFindModule follows.
const ensureManuscriptRoundTripModule = createLazyModuleLoader("AISystem6ManuscriptRoundTripUILoaded", ["app/vendor/clioworks-v3/manuscript-roundtrip.js", "app/features/manuscript-roundtrip.js"], false, ["styles.clio-chart.css"]);
window.AISystem6EnsureManuscriptRoundTripModule = ensureManuscriptRoundTripModule;
// 邮件合并: the marked lexer, the shared word-export generator, the CSV reader
// and the dialog ride one loader with the shared ClioWrite sheet; ClioWrite's
// 文件 menu row and this loader are the eager lines. The flag is the module's
// own ...Loaded mark, set after the last source lands.
const ensureClioworksMailMergeModule = createLazyModuleLoader("AISystem6ClioworksMailMergeLoaded", ["app/vendor/marked.umd.js", "app/features/word-export.js", "app/features/clio-chart-csv.js", "app/features/clioworks-mailmerge.js"], false, ["styles.clio-chart.css"]);
window.AISystem6EnsureClioworksMailMerge = ensureClioworksMailMergeModule;
// N8: the Review Desk's 回稿 tab — per-paragraph candidates, the verbatim
// message column, the three-way compare. Engine and N14's UI first (lastImport
// is where a fresh round is read), the shared word-diff core the candidate
// highlighting reads, then the tab itself; the flag is the tab file's own.
const ensureRoundtripReviewModule = createLazyModuleLoader("AISystem6RoundtripReviewLoaded", ["app/vendor/clioworks-v3/manuscript-roundtrip.js", "app/features/manuscript-roundtrip.js", "app/core/word-diff.js", "app/features/roundtrip-review.js"]);
const ensureClioStageNativeModule = createLazyModuleLoader("AISystem6ClioStageNative", ["app/features/clio-stage-show.js", "app/features/clioworks-rail.js", "app/features/clio-stage-native.js"], false, ["styles.clio-chart.css"]);
export function ensureOpenQuestionsModule() { return ensureOpenQuestionsModuleLoaded(); }
const ensureReadingRelationsModuleLoaded = createLazyModuleLoader("AISystem6ReadingRelationsLoaded", ["app/features/reading-relations.js"]);
const ensureReadingLayersModuleLoaded = createLazyModuleLoader("AISystem6ReadingLayersLoaded", ["app/features/reading-layers.js"]);
const ensureReadingCompareModuleLoaded = createLazyModuleLoader("AISystem6ReadingCompareLoaded", ["app/features/reading-compare.js"]);
const ensureReadingBoundaryModuleLoaded = createLazyModuleLoader("AISystem6ReadingBoundaryLoaded", ["app/features/reading-boundary.js"]);
const ensureSourceVersionsModuleLoaded = createLazyModuleLoader("AISystem6SourceVersionsLoaded", ["app/features/source-versions.js"]);
const ensureReadingPackageModuleLoaded = createLazyModuleLoader("AISystem6ReadingPackageLoaded", ["app/features/reading-package.js"]);
const ensureMediaReadingModuleLoaded = createLazyModuleLoader("AISystem6MediaReadingLoaded", ["app/features/media-reading.js"]);
export function ensureClioStageAuditModule() { return ensureClioStageAuditModuleLoaded(); }
// The sheet travels with the module: DocMap's styles are lazy too.
const ensureDocMapModuleLoaded = createLazyModuleLoader("AISystem6DocMapLoaded", ["app/windows/index.js", "app/features/docmap.js"], false, ["styles.docmap.css"]);
export function ensureDocMapModule() { return ensureDocMapModuleLoaded(); }

// User-initiated lazy action: on load/install failure, show an understandable,
// retryable error in the current window instead of writing only to the
// console. Retrying re-runs the loader (its cache was cleared), so a later
// fix can succeed without a reload. Cancelling rethrows the original error.
export async function ensureLazyModuleForUserAction<T>(label: string, ensureModule: () => Promise<T>): Promise<T> {
  try {
    return await ensureModule();
  } catch (error) {
    const failure = error as { message?: unknown } | null | undefined;
    const detail = failure && failure.message ? failure.message : String(error);
    const choice = await showSystemModal(
      tr("lazy_load_failed", label, detail),
      "confirm",
      { defaultAction: "cancel", confirmKey: "retry" }
    );
    if (choice === "yes") return ensureLazyModuleForUserAction(label, ensureModule);
    throw error;
  }
}

// DocMap has two kinds of caller. Commands that summon the tool go through
// withDocMap(); paths that can only run with the window already open (render,
// canvas restore, zoom) guard on the loaded flag and no-op otherwise, so they
// never drag 115 KB in behind an ordinary window redraw.
export function withDocMap<T>(callback: () => T) {
  if (window.AISystem6DocMapLoaded) return callback();
  return ensureLazyModuleForUserAction(tr("docmap"), ensureDocMapModule).then(callback);
}

export function ensureScriptingModule() { return ensureLazySystemModule("app/core/scripting.js", "AISystem6ScriptingLoaded"); }
// ensureLazySystemModule takes no stylesheet, so the Control Strip's sheet rode
// in the boot bundle while its module was already lazy. createLazyModuleLoader
// is the same mechanism the other lazy sheets use, and it loads both.
const ensureControlStripModule = createLazyModuleLoader(
  "AISystem6ControlStripLoaded",
  // The window is TypeScript (stack plan P3), so the loader brings the lazy
  // islands bundle in first and control-strip.js installs it when the module
  // loads.
  ["app/windows/index.js", "app/features/control-strip.js"],
  false,
  ["styles.control-strip.css"],
);
export function ensureControlStripModulesModule() {
  return ensureLazySystemModule("app/features/control-strip-modules.js", "AISystem6ControlStripModulesLoaded");
}
export function applyControlStripState(options: { silent?: boolean } = {}) {
  if (!getControlStripState().enabled) { window.AISystem6ControlStrip?.disable(); return; }
  const enable = () => ensureControlStripModule().then(() => window.AISystem6ControlStrip?.enable());
  if (options.silent) {
    enable().catch((error: unknown) => console.warn("Control Strip failed to load.", error));
    return;
  }
  return ensureLazyModuleForUserAction(tr("control_strip"), enable);
}

export function withScripting<T>(callback: () => T) {
  if (window.AISystem6ScriptingLoaded) return callback();
  return ensureLazyModuleForUserAction(tr("droplet"), ensureScriptingModule).then(callback);
}

export function scheduleDesktopMaintenance(reason: string = "event"): void {
  ensureDesktopMaintenanceModule()
    .then(() => window.AISystem6DesktopMaintenance?.schedule(reason))
    .catch((error: unknown) => {
      // Passive maintenance path degrades silently; it must not leave a Busy
      // state or surface a modal at boot.
      console.warn("Desktop maintenance unavailable.", error);
    });
}

const passiveWritingFlowStubs = new Set([
  "renderFlowProgress",
  "renderPipeline",
  "renderRebuildFlow",
  "renderReaderTabs",
  "savePipelineData",
  "refreshTeachTextSurfacePreview",
  "syncLinkedManuscriptScrollFrom",
  "syncDraftsFromProjectOutline",
  "syncOutlineDomFromProject",
  "syncDraftDomFromProject",
  "syncLinkedTeachTextFromProject",
  "updateFlowGuideChecklist",
]);

// Below this loaded context, a local model gets the short guardrails, a
// conversation asks for a reply sized to the window, and the Control Panel
// says that 16K or more works better (owner ruling R2, 2026-12-01).
export function isSmallLocalContext(tokens: number) {
  return Number(tokens) > 0 && Number(tokens) < 16384;
}

const markdownOnlyModelInstruction = [
  "Treat every model-facing input as Markdown.",
  "Return Markdown only.",
  "Never return JSON, JSON code fences, schemas, or machine-readable object literals.",
].join(" ");

// The shared wrapper every prose surface goes through. The defaults are what
// they always were: Markdown-only, system integrity, the Humanizer. Dictation
// is the one caller that asks for less — it wants the writer's spoken words
// tidied, not restyled, and a Humanizer instruction is an instruction to change
// how someone writes. It still keeps the integrity boundary.
export function withMarkdownModelMessages<T>(messages?: T[], options?: MarkdownModelMessageOptions): T[];
export function withMarkdownModelMessages(messages: unknown[] = [], options: MarkdownModelMessageOptions = {}): unknown[] {
  const wantMarkdown = options.markdown !== false;
  const wantHumanizer = options.humanizer !== false;
  const wantIntegrity = options.integrity !== false;
  const normalized: unknown[] = Array.isArray(messages) ? messages : [];
  const cloudActive = (typeof cloudConfig !== "undefined") && Boolean(cloudConfig?.active);
  const activeModel = String(
    options.model
    || (!cloudActive && typeof getLocalModelRequestName === "function" ? getLocalModelRequestName() : "")
    || ""
  );
  const systemIntegrity = window.AISystem6SystemIntegrity;
  // A local model loaded with less than 16K of context gets the short
  // guardrails too (owner ruling R2, 2026-12-01): the full pair is about 2.4K
  // tokens, and with ClioTalk's own prompt it left an 8K model no room to
  // answer even "Say hello". The short pair is the one the Bonsai model ships with.
  const localContextTokens = !cloudActive && typeof getEffectiveContextTokens === "function"
    ? Number(getEffectiveContextTokens()) || 0
    : 0;
  const useCompactLocalGuardrail = !cloudActive && Boolean(
    (systemIntegrity?.isCompactLocalGuardrailModel
      ? systemIntegrity.isCompactLocalGuardrailModel(activeModel)
      : /bonsai/i.test(activeModel))
    || (typeof isSmallLocalContext === "function" && isSmallLocalContext(localContextTokens))
  );
  const systemIntegrityInstruction = wantIntegrity && systemIntegrity && !systemIntegrity.hasIntegrityInstruction(normalized)
    ? (useCompactLocalGuardrail && typeof systemIntegrity.compactInstruction === "function"
      ? systemIntegrity.compactInstruction()
      : systemIntegrity.instruction())
    : "";
  const humanizer = window.AISystem6Humanizer;
  const humanizerInstruction = wantHumanizer && humanizer && !humanizer.hasHumanizerInstruction(normalized)
    ? (useCompactLocalGuardrail && typeof humanizer.compactInstructionForModel === "function"
      ? humanizer.compactInstructionForModel()
      : humanizer.instruction())
    : "";
  return [
    ...(wantMarkdown ? [{ role: "system", content: markdownOnlyModelInstruction }] : []),
    ...(systemIntegrityInstruction ? [{ role: "system", content: systemIntegrityInstruction }] : []),
    ...(humanizerInstruction ? [{ role: "system", content: humanizerInstruction }] : []),
    ...normalized,
  ];
}

function installLazyWritingFlowStub(name: string): void {
  if (typeof deskGlobals[name] === "function") return;
  deskGlobals[name] = async function lazyWritingFlowStub(...args: unknown[]): Promise<unknown> {
    if (passiveWritingFlowStubs.has(name)) return undefined;
    await ensureLazyModuleForUserAction("Writing Flow", ensureWritingFlowModule);
    const fn = deskGlobals[name];
    if (fn === lazyWritingFlowStub) throw new Error(`Writing Flow did not install ${name}`);
    if (typeof fn !== "function") throw new TypeError(`${name} is not a function`);
    return fn(...args);
  };
}

[
  "renderFlowProgress",
  "renderPipeline",
  "renderRebuildFlow",
  "openRebuildFlow",
  "runRebuildFlow",
  "handInRebuildFlow",
  "mergeRebuildSection",
  "stopRebuildFlow",
  "openWritingFlowHelp",
  "openQuestionSheetSurface",
  // The Question Sheet window (TypeScript, stack plan P3) owns its photo
  // commands; a drop on the sheet or Add Photo can come before the route loads.
  "addQuestionSheetPhotos",
  "addQuestionSheetPhotoFiles",
  "removeQuestionSheetPhoto",
  "openOutlineSurface",
  "openSectionDrafts",
  "openWritingFlowWindows",
  "toggleTeachTextSurfacePreview",
  "refreshTeachTextSurfacePreview",
  "syncLinkedManuscriptScrollFrom",
  "updateFlowGuideChecklist",
  "insertQuestionTemplate",
  "advanceQuestionSheetToOutline",
  "advanceOutlineToSectionDrafts",
  "savePipelineData",
  "renderReaderTabs",
  "syncDraftsFromProjectOutline",
  "syncOutlineDomFromProject",
  "syncDraftDomFromProject",
  "syncLinkedTeachTextFromProject",
  "addOutlineSection",
  "draftSelectedOutlineSection",
  "showAdjacentSectionDraft",
  "createManualSectionDraft",
  "advanceDraftsToManuscript",
  "advanceManuscriptToReview",
  "returnDocumentToSectionDrafts",
].forEach(installLazyWritingFlowStub);

// A lazy route's namespace has to exist before its module does: callers reach
// it through the namespace, and the function stubs installed above are what
// open the module on first use. A missing member stays undefined (never a
// no-op), so a typeof guard means what it says; the module replaces the proxy
// with its frozen namespace when it loads.
function installLazyNamespaceProxy(name: string) {
  const holder = deskGlobals;
  const namespace = (holder[name] || {}) as LazyNamespace;
  holder[name] = new Proxy(namespace, {
    get(target, key) {
      if (key in target) return target[key];
      return typeof holder[key] === "function" ? (...args: unknown[]): unknown => {
        const member = holder[key];
        if (typeof member !== "function") throw new TypeError(`${String(key)} is not a function`);
        return member.apply(holder, args);
      } : undefined;
    },
  });
}
installLazyNamespaceProxy("AISystem6WritingFlow");

[
  "eli5RewriteSection",
  "eli5ReviewSection",
  "oneSentenceRewriteSection",
  "oneSentenceCheckSection",
].forEach((name) => installLazyFunctionStub(name, ensureWritingFlowModule));

function installLazyMemoryCardsStub(name: string): void {
  if (typeof deskGlobals[name] === "function") return;
  deskGlobals[name] = async function lazyMemoryCardsStub(...args: unknown[]): Promise<unknown> {
    await ensureLazyModuleForUserAction("Memory Cards", ensureMemoryCardsModule);
    const fn = deskGlobals[name];
    if (fn === lazyMemoryCardsStub) throw new Error(`Memory Cards did not install ${name}`);
    if (typeof fn !== "function") throw new TypeError(`${name} is not a function`);
    return fn(...args);
  };
}

[
  "memoryCardsHasGame",
  "newMemoryCardsGame",
  "pauseMemoryCardsGame",
  "renderMemoryCards",
  "flipMemoryCard",
].forEach(installLazyMemoryCardsStub);

function installLazyFunctionStub(name: string, ensureModule: LazyModuleLoader): void {
  if (typeof deskGlobals[name] === "function") return;
  deskGlobals[name] = async function lazyFunctionStub(...args: unknown[]): Promise<unknown> {
    await ensureLazyModuleForUserAction(name, ensureModule);
    const fn = deskGlobals[name];
    if (fn === lazyFunctionStub) throw new Error(`Lazy module did not install ${name}`);
    if (typeof fn !== "function") throw new TypeError(`${name} is not a function`);
    return fn(...args);
  };
}

[
  "openPrintDirectoryPreview",
  "downloadPrintedDirectoryMarkdown",
].forEach((name) => installLazyFunctionStub(name, ensurePrintDirectoryModule));

// Get Info's entry is lazy with the Finder-objects module that installs its
// window (stack plan P3).
["openFileInfo"].forEach((name) => installLazyFunctionStub(name, ensureFinderObjectsModule));

// Every model call (ClioTalk, SideAsk, the writing tools) enters through
// runWritingTask; the stub loads the coordinator once and calls through.
installLazyFunctionStub("runWritingTask", ensureWritingAgentModule);

[
  "openPageSetup",
  "updatePageSetupFromControls",
  "printSelectedProjectCdPdf",
  "printCurrentTeachTextDocument",
  "openWordExportPreview",
  "exportActiveDocumentAsWord",
  "exportSelectedProjectCdItemAsWord",
  "openFinishingReceipt",
  "openFinishingReceiptForSelection",
  "showFinishingReceiptForBurn",
].forEach((name) => installLazyFunctionStub(name, ensureProjectCdPrintModule));
installLazyNamespaceProxy("AISystem6CdPrint");

[
  "openTranslationPad",
  "openTranslationPadFromSelection",
  "syncTranslationPadStateFromInputs",
  "clearTranslationPad",
  "translateTranslationPadSource",
  "sendTranslationPad",
].forEach((name) => installLazyFunctionStub(name, ensureTranslationPadModule));

// The small windows' entry points that a command, a copy path or the Control
// Strip reaches before the bundle may have arrived. Renders and state reads are
// not stubbed: their callers guard on typeof, so a redraw never pulls the
// bundle in at boot.
[
  "openProjectInfo",
  "setClipboard",
  "clearClipboardWindow",
  "translateClipboardText",
  "sendClipboardTranslation",
  "appendToNotePad",
  "startWritingBell",
  "pauseWritingBell",
].forEach((name) => installLazyFunctionStub(name, ensureDeskSmallWindowsModule));


// Writing-route AI commands and Claim Check. Every one of these is summoned by
// a menu item, a Review Desk button, or the live demo, so a stub that loads the
// module first is invisible to the user. The synchronous half of the same
// feature (section blocks, Review Desk rendering, shared Markdown helpers) is
// eager in app/core/review-sections.js and must stay out of this list.
[
  "generateOutline",
  "organizeQuestionSheet",
  "organizeQuestionSheetCore",
  "applyOrganizedQuestionSheet",
  "expandOutline",
  "runOutlineOperation",
  "polishDraft",
  "suggestDraft",
  "runClaimCheck",
  "readRebuildMarkdownPackStream",
].forEach((name) => installLazyFunctionStub(name, ensureOutlineClaimModule));

installLazyNamespaceProxy("AISystem6OutlineClaim");

export const ensureProjectBackupExportData = createLazyModuleLoader("AISystem6ProjectBackupExportData", ["app/features/project-backup-export-data.js"]);
// The File Floppy's browser OCR / PDF readers and the webp/heic canvas
// normalizer; export-import.js awaits this before every call into them.
export const ensureFileImportExtractors = createLazyModuleLoader("AISystem6FileImportExtractors", ["app/features/file-import-extractors.js"]);
const ensureTinyShellModule = createLazyModuleLoader("AISystem6TinyShell", ["app/core/storage-fingerprint.js", "app/core/tinyjs-shell.js"]);

// The lazy loader's public surface (P4 pre-B/B5): one namespace for every
// on-demand module loader, so a caller stops depending on 81 bare window names.
window.AISystem6LazyLoader = Object.freeze({
  ensureAboutModule,
  ensureAboutThisMacModule,
  ensureAgentCloudModule,
  ensureAlarmClockAgentModule,
  ensureAlarmClockModule,
  ensureBuiltInModelDoorModule,
  ensureIosAppSwitchesModule,
  ensureClioChartModule,
  ensureClioPaintModule,
  ensureClioProjectModule,
  ensureClioStageModule,
  ensureClioStageNativeModule,
  ensureClioTalkAgentModule,
  ensureClioTalkShellModule,
  ensureClioWorksFindModule,
  ensureClioWriteModule,
  ensureClioWriteReviewModule,
  ensureClioworksClipboardModule,
  ensureClioworksMailMergeModule,
  ensureCommandSheetModule,
  ensureContextGistModule,
  ensureControlStripModule,
  ensureDarkroomModule,
  ensureDeskFindModule,
  ensureDeskIslandsModule,
  ensureDeskSmallWindowsModule,
  ensureDictationPadModule,
  ensureDictionaryHelpModule,
  ensureDiskPeekModule,
  ensureDocMapSourcePolicyModule,
  ensureDockMinimizeFxModule,
  ensureDocumentRolePolicyModule,
  ensureExtensionsModule,
  ensureFindChangeModule,
  ensureFindPathModule,
  ensureFinderDeskModule,
  ensureFinderDragModule,
  ensureGetMoreModule,
  ensureGuestToolsModule,
  ensureHkrrReviewModule,
  ensureLocalLmStudioModule,
  ensureWritingAgentModule,
  ensureImagePromptStudioModule,
  ensureIworkReadingModule,
  ensureLiquidCoverCutoutModule,
  ensureLiquidCoverModule,
  ensureManuscriptRoundTripModule,
  ensureMcpServersModule,
  ensureMemoryCardsModule,
  ensureMingmingHandoffReviewModule,
  ensureMingmingLensModule,
  ensureOutlineClaimModule,
  ensureClioChartWorkbookModule,
  ensurePocketDeskModule,
  ensurePrintDirectoryModule,
  ensureProjectCdPrintModule,
  ensureProjectDiskBackupModule,
  ensureProjectPeekModule,
  ensureQuickDraftModule,
  ensureReaderOrganizeModule,
  ensureReaderPagesModule,
  ensureRebuildPackModule,
  ensureReviewCommentsModule,
  ensureRoundtripReviewModule,
  ensureSharedProjectDisksIndexModule,
  ensureSideAskPadModule,
  ensureSlidesExportModule,
  ensureSoundscapeModule,
  ensureStoryboardAsciiModule,
  ensureTeachtextWritingModule,
  ensureThemeLabModule,
  ensureTimeMachineEngineModule,
  ensureTimeMachineModule,
  ensureTinyShellModule,
  ensureTodoDaModule,
  ensureTranslationPadModule,
  ensureUserAppsModule,
  ensureUserRecoveryMessagesModule,
  ensureVideoDocMapModule,
  ensureVideoTranscriptModule,
  ensureWensiQuanyongModule,
  ensureWindowPreviewModule,
  ensureWordExportModule,
  ensureWritingDemoModule,
  ensureWritingFlowModule,
  ensureWritingSafetyModule,
  preloadDeskSmallWindows,
});
exposeDeskGlobals({
  tr,
  lazyScriptUrl,
  loadClassicScriptOnce,
  loadStylesheetOnce,
  createLazyModuleLoader,
  ensureLanguageFor,
  clioTalkAgentModeActive,
  restoreClioTalkAgentModeSelection,
  paintDeskIsland,
  ensureSharedProjectDiskModule,
  ensureLazySystemModule,
  ensureFinderObjectsModule,
  ensureFinderSpaceModule,
  ensureFinderOpsModule,
  ensureFinderMenusModule,
  ensureFullscreenSpaceModule,
  ensureNativeBinariesModule,
  ensureClioWorksLedgerModule,
  ensureOfficeNewModule,
  ensureUnifiedSpecContractsModule,
  ensureChatContextCapabilitiesModule,
  ensureDeviceModelModule,
  ensureChatCompactionModule,
  ensureChatCachePolicyModule,
  ensureChatRunDetailsModule,
  ensureClioChartContextModule,
  ensureOpenQuestionsModule,
  ensureClioStageAuditModule,
  ensureDocMapModule,
  ensureLazyModuleForUserAction,
  withDocMap,
  ensureScriptingModule,
  ensureControlStripModulesModule,
  applyControlStripState,
  withScripting,
  scheduleDesktopMaintenance,
  withMarkdownModelMessages,
  isSmallLocalContext,
  ensureOutlineClaimModule,
  ensureMarkdownParser,
  ensurePromptFilesData,
  ensureWritingFlowHelpData,
  ensureSystemConceptsData,
  ensureOdf,
  ensureMingmingHandoffReviewModule,
  ensureCoverGlassModule,
  ensureLiquidCoverCutoutModule,
  ensureAppHost,
  failedLazyCommandActions,
  ensureClioChartWorkbookToolsLoaded,
  ensureProjectBackupExportData,
  ensureFileImportExtractors,
});
