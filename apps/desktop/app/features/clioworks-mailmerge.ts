// @ts-check
/* ClioWorks 邮件合并 (features/clioworks-mailmerge.js): ClioWrite 文件 › 邮件合并…
 * — one template, one data source, one clean .docx per row.
 *
 * The minimal loop the author settled on 2026-10-26 (spec §3), and nothing
 * past it: the data source is a ClioChart workbook (the mounted session's
 * selected rectangle or its whole sheet, first row = column names) or a CSV
 * file read by the same RFC 4180 parser the workbook's own import uses; the
 * template is the ClioWrite body's own «列名» placeholders; each row becomes
 * one clean Office document through the SAME headless word-export pipeline
 * N14's 送审 travels (one token stream, no second parser), stored in the
 * Project Hard Disk's 邮件合并 folder and offered as one download per file.
 * 「合并到打印」 walks the one road to paper N2b owns — the browser's own
 * print dialog — with every copy rendered into a hidden print stack first.
 * No conditional blocks, no rules, no mail is sent: the output is files.
 *
 * Two halves, one lazy package (config.js window.AISystem6LazyLoader.ensureClioworksMailMergeModule,
 * riding the shared ClioWrite sheet):
 *   engine — placeholder scanning, row instantiation, file naming, the
 *     docx bytes. Headless and dependency-injected: the contract drives it
 *     in bare VMs the way N11/N14 drive theirs.
 *   UI — the finder-operation-modal dialog (N14 precedent): choose a source,
 *     click a column name to drop «列名» at the caret (the document's own
 *     insert path, ONE named undo step), read which placeholders have no
 *     column (they stay as typed, said aloud), preview the first row, then
 *     生成并存盘 or 合并到打印.
 *
 * Generating never touches the manuscript's model: the template is READ
 * through adapter.blocks(), files are CREATED through the N0 store, and the
 * writer's undo history stays exactly as it was. Desk globals (setStatus,
 * the store's loader, activeProjectId) are lexical bindings of other
 * classic scripts, so they are read bare behind typeof guards. */
import { activeProjectId, modalScrim, translateWithin } from "../../app.ts";
import type { parseMarkdownDocument } from "../core/markdown.ts";
import type { SheetAdapter } from "./clio-chart-csv.ts";
import type { buildWordDocumentPackage, inspectWordDocumentStructure, packWordDocument } from "./word-export.ts";
import { closeMenus } from "../core/actions.ts";
import { ensureNativeBinariesModule } from "../core/config.ts";
import { setStatus } from "../core/persistence-status.ts";
import { getActiveProject } from "./project-disk.ts";

/** One cell of a source grid: the workbook's computed { text } or a CSV string.
 */
type MailMergeCell={ text?: string; }|string;
/** The merge's own table: first-row names, the data rows, each name's column.
 */
type MailMergeTable={ columns: string[]; records: string[][]; indexByName: Map<string,number>; };
/** The mounted ClioChart workbook session, as far as the merge reads it.
 */
type MailMergeWorkbookSession={ mountedName?: string; fileName?: string; copyRegion: () => { rows?: MailMergeCell[][]; ref?: string; }|null; adapter?: SheetAdapter; sheet?: unknown; };
/** A source read into a grid, or the reason it could not be.
 */
type MailMergeGrid={ grid: MailMergeCell[][]; label: string; range: string; reason?: undefined; };
type MailMergeGridRefusal={ reason: 'no-session'|'no-selection'|'no-adapter'|'read-failed'; grid?: undefined; };
type MailMergeCsvGrid={ grid: string[][]; label: string; reason?: undefined; message?: undefined; };
type MailMergeCsvRefusal={ reason: 'no-file'|'read-failed'; message?: string; };
/** One ClioWrite body block, as adapter.blocks() hands it out.
 */
type MailMergeBlock={ kind?: string; text?: string; headingLevel?: number; list?: { kind?: string; level?: unknown; }; rows?: Array<Array<{ text?: unknown; }|null>>; };
/** ClioWrite's pageMetricsFrom shape.
 */
type MailMergeGeometry={ margins?: { top?: unknown; bottom?: unknown; left?: unknown; right?: unknown; }; widthCm?: unknown; heightCm?: unknown; landscape?: unknown; };
/** The whole batch planMerge says before anything is built.
 */
type MailMergePlan={ rows: Array<{ markdown: string; missing: string[]; fileName: string; }>; missingColumns: string[]; placeholders: Array<{ name: string; count: number; }>; };
/** The live ClioWrite surface open() is handed.
 */
type MailMergeContext={ name: () => unknown; blocks: () => MailMergeBlock[]; pageGeometry?: () => MailMergeGeometry; language?: () => string; insert: (text: string) => unknown; };
/** The dialog's state: { source, whole, csvFile, csvData, table, label, range }.
 */
type MailMergeState={ source: string; whole: boolean; csvFile: File|null; csvData: MailMergeCsvGrid|null; table: MailMergeTable|null; label: string; range: string; };
/** The CSV module (features/clio-chart-csv.js) as the merge calls it.
 */
type MailMergeCsv={ decodeText: (bytes: Uint8Array) => { text: string; }; parseCsv: (text: string, delimiter: string) => string[][]; delimiterFor: (name: string, text: string) => string; sheetToCsv: (adapter: SheetAdapter, sheetName: string) => string; };
/** The headless word-export pipeline (features/word-export.js), fed the lexer's
 *  own tokens: marked's tokens are the WordToken shape, which the MarkedToken
 *  interface states without WordToken's open index signature.
 */
type MailMergeWordExport={
  inspectWordDocumentStructure: (tokens: MarkedToken[]) => ReturnType<typeof inspectWordDocumentStructure>;
  buildWordDocumentPackage: (tokens: MarkedToken[], pageSetup: Record<string,unknown>|undefined, meta: { title?: string; language?: string; savedAt?: string; }) => ReturnType<typeof buildWordDocumentPackage>;
  packWordDocument: typeof packWordDocument;
};
/** The page this lazy module runs in, with the modules it reads off it.
 */
type MailMergeRoot=Window&typeof globalThis&{
  AISystem6ClioworksMailMerge?: unknown;
  AISystem6ClioworksMailMergeLoaded?: boolean;
  AISystem6ClioChartCsv?: MailMergeCsv;
  AISystem6WordExport?: MailMergeWordExport;
  parseMarkdownDocument?: typeof parseMarkdownDocument;
};

(function (root: MailMergeRoot) {
  'use strict';
  if (root.AISystem6ClioworksMailMerge) return;

  const OPEN = '«';
  const CLOSE = '»';
  const FOLDER_NAME = '邮件合并';
  const DOCX_MIME = 'application/vnd.openxmlformats-officedocument.wordprocessingml.document';
  const PREVIEW_CHARS = 160;

  const fn = (target: unknown, name: string): boolean => !!target && typeof (target as Record<string, unknown>)[name] === 'function';
  const tr = (key: string, ...args: unknown[]): string => (typeof root.tr === 'function' ? root.tr(key, ...args) : key);
  const status = (text: string) => { if (typeof setStatus === 'function') setStatus(text); };

  /* ------------------------------------------------------ placeholder scanning */

  /**
   * Every well-formed «列名» in the text, in order of first appearance.
   * A placeholder is « + a non-empty name with no guillemet inside + »: an
   * unterminated «, an empty «» and a nested «a«b»c» all stay as typed
   * (a nested name is not a column name; the scan resumes at the inner «).
   */
  function parsePlaceholders(text: string): Array<{ name: string; count: number; }> {
    const src = String(text == null ? '' : text);
    const order: string[] = [];
    const counts = new Map<string,number>();
    let i = 0;
    while (i < src.length) {
      const at = src.indexOf(OPEN, i);
      if (at < 0) break;
      const end = src.indexOf(CLOSE, at + 1);
      if (end < 0) break;
      const name = src.slice(at + 1, end);
      if (!name || name.includes(OPEN)) { i = at + 1; continue; }
      const seen = counts.get(name);
      if (seen !== undefined) counts.set(name, seen + 1);
      else { counts.set(name, 1); order.push(name); }
      i = end + 1;
    }
    return order.map((name: string) => ({ name, count: counts.get(name) || 0 }));
  }

  /* -------------------------------------------------------- the data source */

  /**
   * A first-row-is-names grid (rows of cell texts) into the merge's own
   * table. Only the FIRST column of a name wins; a duplicate or empty name
   * cannot be addressed by a placeholder (the cells still merge by index
   * inside their row). A row whose every cell is empty is not data.
   */
  function gridToTable(grid: MailMergeCell[][]): MailMergeTable {
    const rows = (Array.isArray(grid) ? grid : [])
      .map((row: MailMergeCell[]) => (Array.isArray(row) ? row : []).map((cell: MailMergeCell) => String(cell && typeof cell === 'object' && cell.text != null ? cell.text : cell == null ? '' : cell)));
    const indexByName = new Map<string,number>();
    const columns: string[] = [];
    const header = rows[0];
    if (header) {
      header.forEach((value: string, index: number) => {
        const name = String(value).trim();
        if (!name || indexByName.has(name)) return;
        indexByName.set(name, index);
        columns.push(name);
      });
    }
    const records = rows.slice(1).filter((row: string[]) => row.some((value: string) => value !== ''));
    return { columns, records, indexByName };
  }

  /**
   * The mounted ClioChart workbook as a grid: the selected rectangle through
   * the session's own copyRegion (computed display texts, the N11 shape), or
   * the whole sheet through the CSV module's own display-value writer read
   * back by its own parser — both faces the workbook already owns.
   */
function workbookGrid(session: MailMergeWorkbookSession|null, { whole = false }: { whole?: boolean; } = {}): MailMergeGrid|MailMergeGridRefusal {
    if (!session || !fn(session, 'copyRegion')) return { reason: 'no-session' };
    const label = String(session.mountedName || session.fileName || '');
    if (!whole) {
      const region = session.copyRegion();
      if (!region) return { reason: 'no-selection' };
      return { grid: region.rows || [], label, range: region.ref || '' };
    }
    const csv = root.AISystem6ClioChartCsv;
    const adapter = session.adapter;
    if (!csv || !adapter || !fn(adapter, 'listCells') || typeof session.sheet !== 'string') return { reason: 'no-adapter' };
    let text = '';
    try { text = csv.sheetToCsv(adapter, session.sheet); } catch (error) { return { reason: 'read-failed' }; }
    return { grid: csv.parseCsv(text, ','), label, range: session.sheet };
  }

  /**
   * A chosen .csv/.tsv as a grid — the same decode (UTF-8, then GB18030),
   * the same delimiter rule and the same RFC 4180 parser as the workbook's
   * own 导入 CSV…, reused rather than re-written.
   */
  async function csvGrid(file: File): Promise<MailMergeCsvGrid|MailMergeCsvRefusal> {
    const csv = root.AISystem6ClioChartCsv;
    if (!file || !csv) return { reason: 'no-file' };
    try {
      const bytes = new Uint8Array(await file.arrayBuffer());
      const { text } = csv.decodeText(bytes);
      return { grid: csv.parseCsv(text, csv.delimiterFor(file.name, text)), label: String(file.name || '') };
    } catch (error) {
      return { reason: 'read-failed', message: String(error && (error as { message?: unknown; }).message || error) };
    }
  }

  /* ------------------------------------------------------------ the template */

  /**
   * The ClioWrite body as template Markdown: headings keep their level,
   * lists their bullet/number and indent, tables become GFM pipe tables
   * (a cell's line breaks fold to spaces, its pipes to slashes — the grid
   * is data, not layout). Read-only blocks of other kinds stay out.
   */
  function templateMarkdownFromBlocks(blocks: MailMergeBlock[]): string {
    const out: string[] = [];
    for (const block of Array.isArray(blocks) ? blocks : []) {
      if (!block || block.kind === 'paragraph') {
        const text = String(block && block.text || '');
        if (!text.trim()) { out.push(''); continue; }
        const level = Number(block.headingLevel || 0);
        if (level >= 1 && level <= 3) out.push('#'.repeat(level) + ' ' + text);
        else if (block.list && (block.list.kind === 'bullet' || block.list.kind === 'number')) {
          out.push('  '.repeat(Math.max(0, Number(block.list.level) || 0)) + (block.list.kind === 'bullet' ? '- ' : '1. ') + text);
        } else out.push(text);
      } else if (block.kind === 'table') {
        const cells = (Array.isArray(block.rows) ? block.rows : []).map((row: Array<{ text?: unknown; }|null>) => (Array.isArray(row) ? row : []).map((cell: { text?: unknown; }|null) => String(cell && cell.text != null ? cell.text : '').replace(/\r?\n/g, ' ').replace(/\|/g, '/')));
        if (!cells.length) continue;
        const width = cells.reduce((n: number, row: string[]) => Math.max(n, row.length), 0);
        if (!width) continue;
        const padded = cells.map((row: string[]) => { const copy = row.slice(); while (copy.length < width) copy.push(''); return copy; });
        const [head, ...body] = padded;
        if (!head) continue;
        out.push('| ' + head.join(' | ') + ' |');
        out.push('|' + ' --- |'.repeat(width));
        for (const row of body) out.push('| ' + row.join(' | ') + ' |');
        out.push('');
      }
    }
    return out.join('\n');
  }

  /* ------------------------------------------------------------ instantiation */

  /**
   * One row into one text: every placeholder whose name is a column of the
   * table becomes that cell's text (exact name match, nothing else moves);
   * a placeholder with no column stays exactly as typed and is named. The
   * scan is the same one parsePlaceholders walks, so what the dialog
   * validated is what the replacement did.
   */
  function instantiate(template: string, table: { indexByName: Map<string,number>; }, record: string[]): { text: string; missing: string[]; } {
    const src = String(template == null ? '' : template);
    const indexByName = table?.indexByName || new Map<string,number>();
    const values: unknown[] = Array.isArray(record) ? record : [];
    const missing: string[] = [];
    let out = '';
    let i = 0;
    while (i < src.length) {
      const at = src.indexOf(OPEN, i);
      if (at < 0) break;
      const end = src.indexOf(CLOSE, at + 1);
      if (end < 0) break;
      const name = src.slice(at + 1, end);
      if (!name || name.includes(OPEN)) { out += src.slice(i, at + 1); i = at + 1; continue; }
      const column = indexByName.get(name);
      if (column !== undefined) {
        out += src.slice(i, at) + String(values[column] == null ? '' : values[column]);
      } else {
        out += src.slice(i, end + 1);
        if (!missing.includes(name)) missing.push(name);
      }
      i = end + 1;
    }
    out += src.slice(i);
    return { text: out, missing };
  }

  /**
   * Filename-safe, the round-trip engine's own rule plus the fold a joined
   * name needs: illegal runs become one dash each, whitespace collapses to
   * spaces, and leading/trailing separators drop off before the cap.
   */
  function sanitizeName(text: string): string {
    return String(text == null ? '' : text)
      .replace(/[\u0000-\u001F\\/:*?"<>|]+/g, '-')
      .replace(/\s+/g, ' ')
      .replace(/-+/g, '-')
      .replace(/^[- ]+|[- ]+$/g, '')
      .slice(0, 60);
  }

  /**
   * 「<模板名>-<行主键或序号>.docx」. The first column is the row's primary
   * key — the convention a ClioChart/CSV address list already carries (a
   * name, an id); a row whose first cell is empty falls back to its 1-based
   * number, so every file in the folder is unique by construction.
   * the full file name, extension included
   */
function fileNameFor(templateName: string, record: readonly unknown[], index: number): string {
    const stem = sanitizeName(templateName) || '文稿';
    const first = Array.isArray(record) && record.length ? String(record[0] == null ? '' : record[0]).trim() : '';
    const key = sanitizeName(first) || String(Number(index) + 1);
    return `${stem}-${key}.docx`;
  }

  /**
   * The whole batch, said before anything is built: each row's instantiated
   * Markdown, its file name, the placeholders no column answers (they stay
   * as typed — the report line names them once for the whole batch).
   */
  function planMerge({ markdown, templateName, table }: { markdown: string; templateName: string; table: MailMergeTable; }): MailMergePlan {
    const placeholders = parsePlaceholders(markdown);
    const indexByName = table?.indexByName || new Map<string,number>();
    const missingColumns = placeholders.map((entry: { name: string; }) => entry.name).filter((name: string) => !indexByName.has(name));
    const rows = (table?.records || []).map((record: string[], index: number) => {
      const one = instantiate(markdown, table, record);
      return { markdown: one.text, missing: one.missing, fileName: fileNameFor(templateName, record, index) };
    });
    return { rows, missingColumns, placeholders };
  }

  /**
   * One instantiated row's .docx bytes through the shared headless pipeline:
   * the product's own lexer (parseMarkdownDocument, the options pinned by
   * contract), the generator's own inspection — a template that cannot
   * build refuses the whole batch, named by the tokens — then
   * buildWordDocumentPackage + packWordDocument, exactly the road N14's
   * 送审 file travels.
   */
  async function buildRowBytes({ markdown, pageSetup, title, language }: { markdown: string; pageSetup?: Record<string,unknown>; title?: string; language?: string; }): Promise<Uint8Array> {
    const word = root.AISystem6WordExport;
    if (!word || typeof root.parseMarkdownDocument !== 'function') throw new Error('clioworks-mailmerge: the word-export pipeline did not load');
    const model = root.parseMarkdownDocument(markdown);
    const inspection = word.inspectWordDocumentStructure(model.tokens);
    if (!inspection.ok) {
      const error: Error & { problems?: typeof inspection.problems; } = new Error(inspection.problems.map((problem: { code: string; detail: string; }) => `${problem.code}: ${problem.detail}`).join('; '));
      error.problems = inspection.problems;
      throw error;
    }
    const built = word.buildWordDocumentPackage(model.tokens, pageSetup || {}, {
      title: String(title || ''),
      language: String(language || 'en'),
      savedAt: new Date().toISOString(),
    });
    return word.packWordDocument(built.parts);
  }

  /**
   * The page the template's own section properties ask for, in the metrics
   * word-export converts (mm): ClioWrite's pageGeometry (points/cm) mapped
   * across, margins square to the narrowest the file asks for.
   * @param geometry ClioWrite's pageMetricsFrom shape
   */
  function pageSetupFromGeometry(geometry: MailMergeGeometry|null|undefined): Record<string,number|string> {
    const g: MailMergeGeometry = geometry && typeof geometry === 'object' ? geometry : {};
    const mm = (cm: unknown) => Math.round(Number(cm) * 10) || 0;
    const margins: NonNullable<MailMergeGeometry['margins']> = g.margins && typeof g.margins === 'object' ? g.margins : {};
    const all = [margins.top, margins.bottom, margins.left, margins.right].map(mm).filter((value: number) => value > 0);
    return {
      widthMm: mm(g.widthCm) || 210,
      heightMm: mm(g.heightCm) || 297,
      orientation: g.landscape ? 'landscape' : 'portrait',
      marginMm: all.length ? Math.min(...all) : 20,
    };
  }

  /**
   * Store every row's document in the Project Hard Disk's 邮件合并 folder
   * (the N0 store owns naming and the folder), downloading each stored file
   * only after its store confirmed. A row that fails stops the batch and
   * names the file that stopped it; what was stored before stays stored.
   */
  async function storeDocuments({ plan, projectId, pageSetup, language, templateName }: { plan: MailMergePlan; projectId: string; pageSetup?: Record<string,unknown>; language?: string; templateName?: string; }): Promise<{ status: string; stored?: DeskRecord[]; stoppedAt?: number; reason?: string; }> {
    if (typeof ensureNativeBinariesModule === 'function') { try { await ensureNativeBinariesModule(); } catch (error) { /* named below when the store is missing */ } }
    const store = root.AISystem6NativeBinaries;
    if (!store || !fn(store, 'createProjectDocument')) return { status: 'failed', reason: 'no-store' };
    const stored: DeskRecord[] = [];
    for (const [index, row] of plan.rows.entries()) {
      let bytes: Uint8Array;
      try {
        bytes = await buildRowBytes({ markdown: row.markdown, pageSetup, title: templateName, language });
      } catch (error) {
        return { status: 'failed', stoppedAt: index, reason: `docx: ${error && (error as { message?: unknown; }).message || error}`, stored };
      }
      try {
        const item = await store.createProjectDocument({ projectId, name: row.fileName, folderName: FOLDER_NAME, format: 'docx', bytes });
        if (!item) throw new Error('the document did not reach the Project Hard Disk');
        stored.push(item);
        if (fn(root.AISystem6WebPlatform, 'saveArtifact')) {
          root.AISystem6WebPlatform.saveArtifact({ blob: new Blob([(bytes as Uint8Array<ArrayBuffer>)], { type: DOCX_MIME }), fileName: item.name, mimeType: DOCX_MIME });
        }
      } catch (error) {
        return { status: 'failed', stoppedAt: index, reason: String(error && (error as { message?: unknown; }).message || error), stored };
      }
    }
    return { status: 'ok', stored };
  }

  /* --------------------------------------------------------- 合并到打印 (N2b) */

  /**
   * Every copy through the one road to paper N2b owns: the browser's own
   * print dialog over a hidden print stack the @media print sheet shows
   * instead of the desk. The copies print as ONE stack in row order, each
   * behind its own page break — one dialog, one spool, the printer's own
   * collation; the print API's reality (a page can only open its dialog
   * once per user act) makes per-copy dialogs N confirmations for N copies,
   * so the stack is the honest minimum and the report says so. Nothing is
   * stored: printing adds no files beyond what 生成 already made.
   */
  async function printMerged({ plan, doConfirm, doPrint }: { plan: { rows?: Array<{ markdown: string; }>; }|null; doConfirm?: (message: string) => unknown; doPrint?: () => unknown; }): Promise<{ status: string; copies?: number; reason?: string; }> {
    const rows = (plan && plan.rows) || [];
    if (!rows.length) return { status: 'blocked', reason: 'no-rows' };
    const count = rows.length;
    const ask = doConfirm || ((message: string) => (fn(root, 'showSystemModal') ? root.showSystemModal(message, 'confirm', { defaultAction: 'cancel' }) : Promise.resolve('yes')));
    // showSystemModal answers 'yes'/'cancel'; an injected tester may answer a bare boolean.
    const answer = await ask(tr('clioworks_mail_merge_print_confirm', count));
    if (answer !== true && answer !== 'yes') return { status: 'cancelled' };
    const print = doPrint || (() => (typeof root.print === 'function' ? root.print() : undefined));
    const doc = root.document;
    if (!doc || !fn(doc, 'createElement')) return { status: 'failed', reason: 'no-document' };
    const stack = doc.createElement('div');
    stack.id = 'cw-mailmerge-print';
    for (const row of rows) {
      const copy = doc.createElement('section');
      copy.className = 'cw-mailmerge-copy';
      copy.innerHTML = typeof root.markdownToSystemHtml === 'function'
        ? root.markdownToSystemHtml(row.markdown)
        : String(row.markdown || '');
      stack.append(copy);
    }
    (doc.body || doc.documentElement).append(stack);
    const cleanup = () => {
      try { stack.remove(); } catch (error) { /* gone */ }
      try { if (doc.body && doc.body.classList) doc.body.classList.remove('is-cw-mailmerge-printing'); } catch (error) { /* gone */ }
      try { if (typeof root.removeEventListener === 'function') root.removeEventListener('afterprint', cleanup); } catch (error) { /* gone */ }
    };
    try { if (doc.body && doc.body.classList) doc.body.classList.add('is-cw-mailmerge-printing'); } catch (error) { /* printing still works without the class where classList is missing */ }
    if (typeof root.addEventListener === 'function') root.addEventListener('afterprint', cleanup);
    try { print(); } catch (error) { cleanup(); return { status: 'failed', reason: String(error && (error as { message?: unknown; }).message || error) }; }
    return { status: 'ok', copies: count };
  }

  /* ----------------------------------------------------------------- the UI */

  function h<K extends keyof HTMLElementTagNameMap>(tag: K, props: Record<string,unknown> = {}, children: Array<Node|string>|Node|string = []): HTMLElementTagNameMap[K] {
    const node = document.createElement(tag);
    for (const [key, value] of Object.entries(props)) {
      if (value === undefined || value === null || value === false) continue;
      if (key === 'text') node.textContent = String(value);
      else if (key === 'dataset') Object.assign(node.dataset, value);
      else node.setAttribute(key, value === true ? '' : String(value));
    }
    for (const child of ([] as Array<Node|string>).concat(children)) if (child != null) node.append(typeof child === 'string' ? document.createTextNode(child) : child);
    return node;
  }

  /** One of the dialog's own parts. ensureDialog builds every one of them, so
   *  a missing part fails here exactly as reading a property of null did. */
  function part<T extends Element>(scope: ParentNode, selector: string): T {
    const element = scope.querySelector<T>(selector);
    if (!element) throw new TypeError(`clioworks-mailmerge: no ${selector} in the dialog`);
    return element;
  }

  let dialog: HTMLDialogElement|null = null;
  let context: MailMergeContext|null = null;          // the ClioWrite surface's handover, set by open()
  let state: MailMergeState|null = null;            // { source, whole, csvFile, csvData, table, label, range }
  let picker: HTMLInputElement|null = null;

  function applyLanguage(target: HTMLElement): void {
    if (typeof translateWithin === 'function') { translateWithin(target); return; }
    target.querySelectorAll<HTMLElement>('[data-i18n]').forEach((element: HTMLElement) => { element.textContent = tr(element.dataset.i18n || ''); });
  }

  function workbookSession(): MailMergeWorkbookSession|null {
    const books = root.AISystem6ClioChartWorkbook;
    // The workbook module types its session loosely; the merge reads only the
    // members MailMergeWorkbookSession names, each behind its own check.
    return books && typeof books.session === 'function' ? (books.session() as MailMergeWorkbookSession|null) : null;
  }

  function activeProjectIdOf() {
    return typeof activeProjectId !== 'undefined' ? activeProjectId : '';
  }

  function currentTable(): MailMergeTable { return state && state.table ? state.table : { columns: [], records: [], indexByName: new Map<string,number>() }; }

  function templateMarkdownNow() {
    return context && typeof context.blocks === 'function' ? templateMarkdownFromBlocks(context.blocks()) : '';
  }

  /** The dialog's dynamic zones, redrawn from the live template + source. */
  function redraw() {
    if (!dialog || !state) return;
    const markdown = templateMarkdownNow();
    const placeholders = parsePlaceholders(markdown);
    const table = currentTable();
    const workbook = workbookSession();

    part<HTMLInputElement>(dialog, '[value="workbook"]').disabled = !workbook;
    // The dialog is built once and reopened; its radios say what state says.
    part<HTMLInputElement>(dialog, '[value="workbook"]').checked = state.source === 'workbook';
    part<HTMLInputElement>(dialog, '[value="csv"]').checked = state.source === 'csv';
    part<HTMLInputElement>(dialog, '[value="selection"]').checked = !state.whole;
    part<HTMLInputElement>(dialog, '[value="sheet"]').checked = !!state.whole;
    const wholeRow = part<HTMLElement>(dialog, '#mm-whole-row');
    wholeRow.hidden = state.source !== 'workbook';
    if (workbook) {
      const name = String(workbook.mountedName || workbook.fileName || '');
      part<HTMLElement>(dialog, '#mm-workbook-label').textContent = tr('clioworks_mail_merge_workbook_label', name || tr('clioworks_mail_merge_workbook_plain'));
    } else {
      // No workbook: the radio is disabled and CSV is the default, and its label says why instead of staying blank.
      part<HTMLElement>(dialog, '#mm-workbook-label').textContent = tr('clioworks_mail_merge_workbook_none');
    }
    part<HTMLElement>(dialog, '#mm-csv-name').textContent = state.source === 'csv' && state.csvFile ? String(state.csvFile.name || '') : '';

    const rowsLine = part<HTMLElement>(dialog, '#mm-rows');
    rowsLine.textContent = table.records.length ? tr('clioworks_mail_merge_rows', table.records.length, state.label || '') : '';

    const chips = part<HTMLElement>(dialog, '#mm-columns');
    chips.replaceChildren();
    for (const name of table.columns) {
      const chip = h('button', { type: 'button', class: 'btn', text: `«${name}»` });
      chip.addEventListener('click', () => {
        if (context && typeof context.insert === 'function') context.insert(`${OPEN}${name}${CLOSE}`);
        redraw();
      });
      chips.append(chip);
    }
    chips.hidden = !table.columns.length;

    const missingLine = part<HTMLElement>(dialog, '#mm-missing');
    const missing = placeholders.map((entry: { name: string; }) => entry.name).filter((name: string) => !table.indexByName.has(name));
    if (!table.columns.length) {
      missingLine.hidden = true;
    } else if (!placeholders.length) {
      missingLine.hidden = false;
      missingLine.textContent = tr('clioworks_mail_merge_no_placeholders');
    } else if (missing.length) {
      missingLine.hidden = false;
      missingLine.textContent = tr('clioworks_mail_merge_missing_columns', missing.length, missing.join('、'));
    } else {
      missingLine.hidden = false;
      missingLine.textContent = tr('clioworks_mail_merge_columns_ok', placeholders.length);
    }

    const preview = part<HTMLElement>(dialog, '#mm-preview');
    const firstRecord = table.records[0];
    if (firstRecord) {
      const first = instantiate(markdown, table, firstRecord).text.replace(/\s+/g, ' ').trim();
      preview.hidden = false;
      preview.textContent = tr('clioworks_mail_merge_preview', first.slice(0, PREVIEW_CHARS) + (first.length > PREVIEW_CHARS ? '…' : ''));
    } else {
      preview.hidden = true;
    }

    const ready = table.columns.length && table.records.length > 0;
    part<HTMLButtonElement>(dialog, '#mm-generate').disabled = !ready;
    part<HTMLButtonElement>(dialog, '#mm-print').disabled = !ready;
  }

  function adoptSource(next: string): void {
    // open() sets the state before the dialog can call here.
    if (!state) return;
    state.source = next;
    state.table = null;
    state.label = '';
    state.range = '';
    if (next === 'workbook') {
      const grid = workbookGrid(workbookSession(), { whole: state.whole });
      if (grid.reason) status(tr('clioworks_mail_merge_source_failed', tr(`clioworks_mail_merge_reason_${grid.reason}`)));
      else {
        state.table = gridToTable(grid.grid);
        state.label = `${grid.label}${grid.range ? ` ${grid.range}` : ''}`;
      }
    } else if (next === 'csv' && state.csvData) {
      state.table = gridToTable(state.csvData.grid);
      state.label = state.csvData.label;
    }
    redraw();
  }

  function ensureDialog(): HTMLDialogElement {
    if (dialog) return dialog;
    const input = h('input', { type: 'file', accept: '.csv,.tsv,text/csv,text/tab-separated-values', style: 'display:none;' });
    picker = input;
    input.addEventListener('change', () => {
      const file = input.files && input.files[0];
      input.value = '';
      if (!file) return;
      csvGrid(file).then((out: MailMergeCsvGrid|MailMergeCsvRefusal) => {
        if (out.reason) { status(tr('clioworks_mail_merge_source_failed', String(out.message || out.reason))); return; }
        // open() sets the state before the dialog can be used.
        if (!state) return;
        state.csvFile = file;
        state.csvData = out;
        state.source = 'csv';
        adoptSource('csv');
      });
    });

    const modal = h('dialog', { id: 'clioworks-mailmerge-modal', class: 'finder-operation-modal' });
    const form = h('form', { method: 'dialog' });
    const body = h('section', { class: 'finder-operation-body' });
    body.append(h('h2', { 'data-i18n': 'clioworks_mail_merge_title' }));

    const workbookRadio = h('input', { type: 'radio', name: 'mm-source', value: 'workbook', id: 'mm-source-workbook' });
    const selectionRadio = h('input', { type: 'radio', name: 'mm-whole', value: 'selection', id: 'mm-whole-selection', checked: true });
    const sheetRadio = h('input', { type: 'radio', name: 'mm-whole', value: 'sheet', id: 'mm-whole-sheet' });
    const wholeRow = h('p', { id: 'mm-whole-row', style: 'margin-block:2px 2px;padding-inline-start:22px;' }, [
      h('label', { for: 'mm-whole-selection' }, [selectionRadio, ' ', h('span', { 'data-i18n': 'clioworks_mail_merge_workbook_selection' })]),
      '  ',
      h('label', { for: 'mm-whole-sheet' }, [sheetRadio, ' ', h('span', { 'data-i18n': 'clioworks_mail_merge_workbook_sheet' })]),
    ]);
    body.append(
      h('p', {}, [h('label', { for: 'mm-source-workbook' }, [workbookRadio, ' ', h('span', { id: 'mm-workbook-label' })])]),
      wholeRow,
      h('p', {}, [
        (() => { const csvRadio = h('input', { type: 'radio', name: 'mm-source', value: 'csv', id: 'mm-source-csv' }); return h('label', { for: 'mm-source-csv' }, [csvRadio, ' ', h('span', { 'data-i18n': 'clioworks_mail_merge_source_csv' }), ' ', h('button', { type: 'button', class: 'btn', id: 'mm-choose', 'data-i18n': 'clioworks_mail_merge_choose' }), ' ', h('span', { id: 'mm-csv-name', style: 'word-break:break-all;' })]); })(),
      ]),
      input,
      h('p', { id: 'mm-rows', role: 'status' }),
      h('p', { id: 'mm-columns-label', 'data-i18n': 'clioworks_mail_merge_columns' }),
      h('div', { id: 'mm-columns', style: 'display:flex;flex-wrap:wrap;gap:4px;max-block-size:96px;overflow:auto;' }),
      h('p', { id: 'mm-missing', class: 'finder-operation-lede', role: 'status' }),
      h('p', { id: 'mm-preview', class: 'finder-operation-lede' }),
      h('p', { class: 'finder-operation-lede', 'data-i18n': 'clioworks_mail_merge_store_to' }),
    );

    const actions = h('div', { class: 'button-row finder-operation-actions' });
    actions.append(
      h('button', { type: 'submit', value: 'cancel', class: 'btn', 'data-i18n': 'cancel' }),
      h('button', { type: 'button', class: 'btn', id: 'mm-print', 'data-i18n': 'clioworks_mail_merge_print' }),
      h('button', { type: 'submit', value: 'ok', class: 'btn default', id: 'mm-generate', 'data-i18n': 'clioworks_mail_merge_generate' }),
    );
    form.append(body, actions);
    modal.append(form);
    document.body.append(modal);

    part<HTMLElement>(modal, '#mm-choose').addEventListener('click', () => input.click());
    modal.querySelectorAll<HTMLInputElement>('input[name="mm-source"]').forEach((radio: HTMLInputElement) => {
      radio.addEventListener('change', () => { if (radio.checked) adoptSource(radio.value); });
    });
    modal.querySelectorAll<HTMLInputElement>('input[name="mm-whole"]').forEach((radio: HTMLInputElement) => {
      radio.addEventListener('change', () => {
        // open() sets the state before the dialog can be used.
        if (!state) return;
        if (!radio.checked || state.source !== 'workbook') return;
        state.whole = radio.value === 'sheet';
        adoptSource('workbook');
      });
    });
    part<HTMLElement>(modal, '#mm-print').addEventListener('click', () => { runPrintFlow(); });
    applyLanguage(modal);
    dialog = modal;
    return dialog;
  }

  function closeDialog() {
    if (dialog && dialog.open) dialog.close('cancel');
  }

  function planNow() {
    return planMerge({
      markdown: templateMarkdownNow(),
      templateName: (context && typeof context.name === 'function' ? String(context.name() || '') : '') || '文稿',
      table: currentTable(),
    });
  }

  /** 生成并存盘: every row one clean docx in the 邮件合并 folder, then downloads. */
  async function runGenerateFlow() {
    const projectId = activeProjectIdOf();
    if (!projectId || (typeof getActiveProject === 'function' && !getActiveProject())) {
      status(tr('no_project_mounted'));
      return false;
    }
    const plan = planNow();
    if (!plan.rows.length) { status(tr('clioworks_mail_merge_no_source')); return false; }
    const pageSetup = context && typeof context.pageGeometry === 'function' ? pageSetupFromGeometry(context.pageGeometry()) : {};
    const language = context && typeof context.language === 'function' ? context.language() : 'en';
    const out = await storeDocuments({ plan, projectId, pageSetup, language, templateName: (context && typeof context.name === 'function' ? String(context.name() || '') : '') });
    if (out.status !== 'ok') {
      status(tr('clioworks_mail_merge_generate_failed', out.reason || '', (out.stored || []).length));
      return false;
    }
    const missingNote = plan.missingColumns.length
      ? ' ' + tr('clioworks_mail_merge_missing_columns', plan.missingColumns.length, plan.missingColumns.join('、'))
      : '';
    status(tr('clioworks_mail_merge_generated', out.stored ? out.stored.length : 0, FOLDER_NAME) + missingNote);
    return true;
  }

  /** 合并到打印: confirm the count, then the one N2b road over the hidden stack. */
  async function runPrintFlow() {
    const plan = planNow();
    if (!plan.rows.length) { status(tr('clioworks_mail_merge_no_source')); return false; }
    // The dialog steps out of the way first: the confirm and the print stack
    // own the screen from here.
    closeDialog();
    const answer = await printMerged({ plan });
    if (answer.status === 'blocked' || answer.status === 'failed') {
      status(tr('clioworks_mail_merge_print_failed', answer.reason || ''));
      return false;
    }
    return true;
  }

  /**
   * The 文件 › 邮件合并… row: hand the lazy module the live ClioWrite surface
   * (name, blocks, page geometry, the caret insert) and run the modal.
   */
  async function open(ctx: MailMergeContext|null|undefined) {
    context = ctx || null;
    const fresh: MailMergeState = { source: 'workbook', whole: false, csvFile: null, csvData: null, table: null, label: '', range: '' };
    state = fresh;
    if (!context || !fn(context, 'blocks')) { status(tr('clioworks_mail_merge_no_document')); return false; }
    const modal = ensureDialog();
    const session = workbookSession();
    fresh.source = session ? 'workbook' : 'csv';
    adoptSource(fresh.source);
    if (typeof closeMenus === 'function') closeMenus();
    document.body.classList.add('has-system-modal');
    if (typeof modalScrim !== 'undefined' && modalScrim) modalScrim.classList.remove('is-hidden');
    const choice = await new Promise<boolean>((resolve: (value: boolean) => void) => {
      const settle = () => {
        modal.onclose = null;
        document.body.classList.remove('has-system-modal');
        if (typeof modalScrim !== 'undefined' && modalScrim) modalScrim.classList.add('is-hidden');
        resolve(modal.returnValue === 'ok');
      };
      modal.onclose = settle;
      if (modal.open) modal.close('cancel');
      modal.showModal();
    });
    if (!choice) return false;
    try { return await runGenerateFlow(); } catch (error) {
      status(tr('clioworks_mail_merge_generate_failed', String(error && (error as { message?: unknown; }).message || error), 0));
      return false;
    }
  }

  root.AISystem6ClioworksMailMerge = Object.freeze({
    FOLDER_NAME,
    parsePlaceholders,
    gridToTable,
    workbookGrid,
    csvGrid,
    templateMarkdownFromBlocks,
    instantiate,
    sanitizeName,
    fileNameFor,
    planMerge,
    buildRowBytes,
    pageSetupFromGeometry,
    storeDocuments,
    printMerged,
    open,
  });
  root.AISystem6ClioworksMailMergeLoaded = true;
})(((typeof window !== 'undefined' ? window : globalThis) as MailMergeRoot));
