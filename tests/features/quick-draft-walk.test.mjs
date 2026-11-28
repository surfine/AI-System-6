// Walk intake preserves the writer's words and requires an explicit File
// Floppy confirmation. Exercise the actual pure helpers and intake function.
import vm from "node:vm";
import { installTrBridge } from "../helpers/i18n-bridge.mjs";
import { createAppBootVm } from "../helpers/app-boot-vm.mjs";
import { createFakeIndexedDB } from "../helpers/fake-idb.mjs";
import { createFeatureTest, read } from "../helpers/feature-test-harness.mjs";
const test = createFeatureTest("quick-draft-walk");
const source = read("app/core/walk-transcript.js");
const context = vm.createContext({ window: {} })
installTrBridge(context);;
vm.runInContext(source, context);
const walk = context.window.AISystem6WalkTranscript;
const body = "河边屏幕看得清。标记。国行没有本地模型，记一下\n\n  原话里的空格，不改。";
const parsed = walk.parseWalkEnvelope(`【散步】2026-09-25 17:02 · 46 分钟\r\n${body}`);
test.assert(parsed.meta === "2026-09-25 17:02 · 46 分钟" && parsed.body === body, "header removed, internal transcript spacing preserved exactly");
test.assert(walk.parseWalkEnvelope(body).meta === "" && walk.parseWalkEnvelope(body).body === body, "a header is optional");
test.assert(walk.parseWalkEnvelope(`【Walk】2026-9-5 7:02\n${body}`).body === body, "English envelope preserves the same body");
const marks = walk.findSpokenMarks(body);
test.assert(marks.length === 2 && marks[0].quote === "河边屏幕看得清" && marks[1].quote === "国行没有本地模型", "spoken marks keep the immediately preceding completed sentence");
test.assert(marks.every((mark) => body.includes(mark.quote) && body.slice(mark.index).startsWith(mark.word)), "quotes and marker offsets point to exact original substrings");
test.assert(walk.findSpokenMarks("标记。记一下。记下来。mark this").length === 0, "bare markers do not invent quotes");
test.assert(walk.findSpokenMarks("My words, mark this")[0]?.quote === "My words", "English marker preserves its preceding words");
test.assert(walk.findSpokenMarks("这一句、记下来")[0]?.quote === "这一句", "the remaining Chinese marker trims only the trailing separator");
const material = walk.walkMaterialText({ body, marks, labels: { marksHeading: "Marks:", transcriptHeading: "Transcript:" } });
test.assert(material.startsWith("Marks:\n1. 河边屏幕看得清\n2. 国行没有本地模型\n\nTranscript:\n") && material.endsWith(body), "marked quotations precede the complete verbatim transcript");
test.assert(walk.walkMaterialText({ body, marks: [] }) === body, "unmarked material is exactly the original body");
const fileName = walk.walkFileName({ meta: "2026-9-5 7:02", prefix: "Walk" });
test.assert(fileName === "Walk 2026-09-05 07.02.txt" && !/[:/]/.test(fileName), "metadata time yields a portable filename");
test.assert(walk.walkFileName({ now: new Date(2026, 8, 25, 17, 2), prefix: "Walk" }) === "Walk 2026-09-25 17.02.txt", "undated input uses the supplied local clock");

// Back from a walk, on the booted desk: the shipped boot bundle, the Quick Draft
// bundle through its lazy loader, the window open, a disk (the fake IndexedDB,
// which answers on real timers) under File Floppy. What stands in is the writer:
// the page's own showInputDialog and showSystemModal answer with what the writer
// typed and pressed, and record what they were asked. File is a browser global the
// Node page world lacks; Node's own is the same class.
const walkDesk = createAppBootVm({ indexedDB: createFakeIndexedDB().indexedDB, File });
await walkDesk.settleBoot();
const realTurn = async () => { await new Promise((resolve) => setTimeout(resolve, 10)); await walkDesk.settleBoot(); };
for (let turn = 0; turn < 100 && walkDesk.window.AISystem6WriteLease.isReadOnly(); turn += 1) await realTurn();
for (let turn = 0; turn < 10; turn += 1) await realTurn();
await walkDesk.run(`(async () => { await AISystem6LazyLoader.ensureQuickDraftModule(); await AISystem6WindowManager.openWindow("quickDraft"); })()`);
walkDesk.run(`{
  const project = { id: "walk-1", name: "walk", documentTabs: [], activeDocumentTabIds: {}, quickDraft: normalizeQuickDraftRecord({ stage: "brief", workspace: { ...blankQuickDraftWorkspace() } }) };
  projects.push(project); activeProjectId = project.id; isProjectMounted = true;
  AISystem6DraftDesk.renderQuickDraft(project.quickDraft);
  globalThis.__walk = { input: null, answer: "yes", asked: [] };
  showInputDialog = async (options) => { __walk.asked.push(options.title, options.message, options.placeholder); return __walk.input; };
  showSystemModal = async (message, kind, options) => { __walk.asked.push(message, tr(options.confirmKey)); return __walk.answer; };
}`);
const walkSay = (field, value) => walkDesk.run(`__walk[${JSON.stringify(field)}] = ${JSON.stringify(value)}`);
const floppyFiles = () => JSON.parse(walkDesk.run("JSON.stringify(mountedTextDisk.files)"));
const sourceMap = () => String(walkDesk.run('document.getElementById("quick-draft-source-map").textContent'));
const walkStatus = () => String(walkDesk.run('document.getElementById("quick-draft-status").textContent'));
const walkTr = (key, ...args) => walkDesk.run("tr")(key, ...args);
async function returnFromWalk() {
  const pending = walkDesk.run("AISystem6QuickDraft.returnFromWalk()");
  for (let turn = 0; turn < 20; turn += 1) await realTurn();
  return pending;
}
walkSay("input", `【Walk】2026-09-25 17:02\n${body}`);
for (const declined of ["cancel", "no", true]) {
  walkSay("answer", declined);
  test.assert(await returnFromWalk() === false && floppyFiles().length === 0, "only the modal's yes value permits importing");
}
walkSay("answer", "yes");
const mapBefore = sourceMap();
test.assert(await returnFromWalk() === true && floppyFiles().length === 1 && sourceMap() !== mapBefore && sourceMap().includes(floppyFiles()[0]),
  `confirmed import refreshes sources after a real mount (the material shelf shows ${JSON.stringify(sourceMap())})`);
const walkFile = floppyFiles()[0];
test.assert(walkFile === "Walk 2026-09-25 17.02.txt" && !walkDesk.window.AISystem6WindowManager.isOpen("textDisk") && walkDesk.window.AISystem6WindowManager.isOpen("quickDraft"),
  "import stays in File Floppy without opening another editor");
test.assert(String(walkDesk.run(`mountedTextDisk.fileBodies[${JSON.stringify(walkFile)}]`)).endsWith(body), "the actual imported File contains the complete original transcript");
test.assert(walkStatus() === walkTr("quick_draft_walk_done", walkFile, 2), "the desk says what was added and how many marks it kept");
walkSay("input", "【散步】2026-09-25");
test.assert(await returnFromWalk() === false && walkStatus() === walkTr("quick_draft_walk_empty"), "header-only input reports empty instead of importing");
walkSay("input", null);
test.assert(await returnFromWalk() === false && floppyFiles().length === 1, "cancelled input imports nothing");
// A short walk (19 characters, under the 80-character chunk floor) is still the
// writer's words: File Floppy keeps it whole as its only chunk and the walk
// reports the import, not a failure.
const shortWalk = "桥下那盏灯一直没修，明天再去看一眼吧。";
test.assert(shortWalk.length === 19 && walk.findSpokenMarks(shortWalk).length === 0, "the short walk fixture is 19 characters with no spoken mark");
walkSay("input", `【Walk】2026-09-26 08:10\n${shortWalk}`);
test.assert(await returnFromWalk() === true && floppyFiles().length === 2 && floppyFiles()[1] === "Walk 2026-09-26 08.10.txt"
  && walkStatus() === walkTr("quick_draft_walk_done", "Walk 2026-09-26 08.10.txt", 0),
  `a 19-character walk imports into File Floppy (status ${JSON.stringify(walkStatus())})`);
test.assert(String(walkDesk.run(`mountedTextDisk.fileBodies["Walk 2026-09-26 08.10.txt"]`)) === shortWalk
  && walkDesk.run(`ragChunks.filter((chunk) => chunk.source === "Walk 2026-09-26 08.10.txt").length`) === 1,
  "the short walk is mounted with its full text as one retrievable chunk");
// The same import path, File Floppy's own insert, for plain files at the edge:
// 19 characters and exactly 80 characters each mount as one whole chunk; a
// whitespace-only file is still unusable and is refused with the no-chunks reason.
async function insertFloppyFile(name, text) {
  const pending = walkDesk.run(`insertFilesIntoFileFloppy([new File([${JSON.stringify(text)}], ${JSON.stringify(name)}, { type: "text/plain" })], { source: "fileFloppy", openAfter: "" })`);
  for (let turn = 0; turn < 20; turn += 1) await realTurn();
  return JSON.parse(JSON.stringify(await pending));
}
const chunksOf = (name) => JSON.parse(walkDesk.run(`JSON.stringify(ragChunks.filter((chunk) => chunk.source === ${JSON.stringify(name)}).map((chunk) => chunk.content))`));
const text80 = "桥".repeat(40) + "a".repeat(40);
for (const [name, text] of [["short-19.txt", shortWalk], ["edge-80.txt", text80]]) {
  const result = await insertFloppyFile(name, text);
  test.assert(result?.mountedFileNames?.[0] === name && !result.failures.length && floppyFiles().includes(name)
    && JSON.stringify(chunksOf(name)) === JSON.stringify([text]),
    `a ${text.length}-character file mounts in File Floppy as one whole chunk (${JSON.stringify(result)})`);
}
const blank = await insertFloppyFile("blank.txt", "  \n\t \n  ");
test.assert(blank?.mountedFileNames?.length === 0 && blank.failures.length === 1 && blank.failures[0].message === walkTr("file_disk_warn_no_chunks")
  && !floppyFiles().includes("blank.txt") && chunksOf("blank.txt").length === 0,
  `a whitespace-only file is still refused with the no-chunks reason (${JSON.stringify(blank)})`);
// A walk whose mount genuinely fails (no project is mounted, so File Floppy has
// nowhere to put it) still says so instead of claiming success.
const filesBeforeFailure = floppyFiles().length;
walkDesk.run("globalThis.__walkProject = activeProjectId; activeProjectId = null; isProjectMounted = false;");
walkSay("input", `【Walk】2026-09-27 09:00\n${shortWalk}`);
test.assert(await returnFromWalk() === false && floppyFiles().length === filesBeforeFailure && walkStatus() === walkTr("quick_draft_walk_failed"), "failed mount reports failure without claiming success");
walkDesk.run("activeProjectId = __walkProject; isProjectMounted = true;");
// Every line the walk showed the writer (the input dialog's title, message and
// placeholder, the confirmation and its button, the status), in both languages,
// is a translated line.
for (const lang of ["zh", "en"]) {
  await walkDesk.run(`(async () => { currentLanguage = ${JSON.stringify(lang)}; await ensureLanguageFor(${JSON.stringify(lang)}); __walk.asked.length = 0; })()`);
  walkSay("input", `【Walk】2026-09-25 17:02\n${body}`);
  walkSay("answer", "no");
  await returnFromWalk();
  walkSay("input", "【散步】2026-09-25");
  await returnFromWalk();
  const shown = [...JSON.parse(walkDesk.run("JSON.stringify(__walk.asked)")), walkStatus()];
  test.assert(shown.length === 9 && shown.every((line) => line && !/quick_draft_walk_/.test(line)), `the walk's dialogs and status read as ${lang} lines, not keys (${JSON.stringify(shown)})`);
}

const html = read("index.html");
for (const file of ["tooling/runtime-manifest.mjs", "app/core/config.js"]) {
  const contents = read(file);
  test.assertIncludes(contents, '"app/core/walk-transcript.js",\n  "app/features/draft-desk.js"', "walk helpers load immediately before the lazy desk");
}
const manifest = read("tooling/runtime-manifest.mjs");
test.assert(manifest.indexOf('"app/core/walk-transcript.js"') > manifest.indexOf("export const lazyRuntimePaths"), "walk helpers remain outside the eager runtime");
test.assertNotMatches(html, /<script[^>]+walk-transcript/, "walk helper is not an eager script tag");
test.assertIncludes(html, 'data-action="quick-draft-walk-return" data-i18n="quick_draft_walk_return"', "add-material menu exposes the walk row");
test.assertIncludes(read("app/data/menus.js"), 'menuItem("quick-draft-walk-return", "quick_draft_walk_return")', "menu bar mirrors walk intake");
// The walk row is a registered runtime command, it reaches intake when it runs, and
// it belongs only to the front Quick Draft window (not the darkroom, not another app).
{
  const { createQuickDraftMenuDesk } = await import("../helpers/quick-draft-menu-desk.mjs");
  const desk = await createQuickDraftMenuDesk();
  test.assert(desk.run(`!!AISystem6Runtime.getCommand("quick-draft-walk-return")`) === true, "walk action is registered as a command");
  for (const [front, expected] of [["quickDraft", true], ["lightroom", false], ["about", false]]) {
    await desk.front(front);
    test.assert(desk.available("quick-draft-walk-return") === expected, `walk command belongs only to the front Quick Draft window (front: ${front})`);
  }
  await desk.front("quickDraft");
  desk.spyQuickDraft(["returnFromWalk"]);
  const ran = await desk.dispatch("quick-draft-walk-return");
  test.assert(ran.ok && JSON.stringify(desk.calls()) === '[["returnFromWalk"]]', "runtime command reaches intake");
}
const keys = new Set(html.match(/quick_draft_walk_[a-z_]+/g));
for (const lang of ["en", "zh"]) {
  const translation = read(`app/data/translations-${lang}.js`);
  for (const key of keys) test.assertIncludes(translation, `${key}:`, `${key} has a ${lang} translation`);
}
test.finish();
