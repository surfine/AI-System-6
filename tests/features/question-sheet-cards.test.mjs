// The Question Sheet as a card deck.
//
// The deck is a VIEW of the same eleven sections the page edits, never a
// second store, plus one unnamed twelfth card for the mess that has not been
// sorted into a section yet -- CLAUDE.md's charge that the sheet "must
// welcome messy human input before prose". This is checked at two levels:
// the deterministic parse/serialize round trip (executed here, no model), and
// the wiring that makes an edit in a card reach the same textarea and the
// same save path the page already uses.

import vm from "node:vm";
import { installTrBridge } from "../helpers/i18n-bridge.mjs";
import { createAppBoot } from "../helpers/app-boot.mjs";
import { createFeatureTest, read } from "../helpers/feature-test-harness.mjs";
import { compileDeskStubbedIife } from "../helpers/esm-desk-host.mjs";

const test = createFeatureTest("question-sheet-cards");

const questionSheet = read("app/core/question-sheet.js");
const markdown = read("app/core/markdown.js");
const actions = read("app/core/actions.js");
const windowManager = read("app/core/window-manager.js");
const indexHtml = read("index.html");
const zh = read("app/data/translations-zh.js");
const en = read("app/data/translations-en.js");

const context = vm.createContext({ window: {}, Math, currentLanguage: "zh" })
installTrBridge(context);;
vm.runInContext(await compileDeskStubbedIife(["app/core/desk-globals.ts", "app/core/strings.ts", "app/core/markdown.ts", "app/core/question-sheet.ts"]), context);
context.sectionKeys = context.QUESTION_SHEET_SECTION_KEYS;

// --- Twelve cards, not eleven -----------------------------------------------

const empty = context.questionSheetCardsFromMarkdown("");
test.assert(empty.length === 12, "the deck has twelve cards");
test.assert(empty[0].key === "unnamed" && empty[0].label === "", "card 0 is unnamed");
test.assert(
  empty.slice(1).every((card, index) => card.key === context.sectionKeys[index]),
  "the other eleven are the sheet's own sections, in the sheet's own order",
);

// --- The unnamed card is a dump target, not a twelfth section --------------

const dumped = "just typing something down before I know where it goes\nmore of it\n\n## 接收者 / 受众\n- 收件人";
const cards = context.questionSheetCardsFromMarkdown(dumped);
test.assert(
  cards[0].body.includes("just typing something down"),
  "text with no heading lands in the unnamed card",
);
test.assert(
  cards.find((card) => card.key === "recipient").body === "- 收件人",
  "and a real section after it still parses as that section",
);

// A leading `# Title` line is the pack's title, not part of the mess.
const titled = "# My Piece\n\nsome loose notes\n\n## 必须记住\n- remember this";
const titledCards = context.questionSheetCardsFromMarkdown(titled);
test.assertNotIncludes(titledCards[0].body, "# My Piece", "the title line does not leak into the unnamed card");
test.assertIncludes(titledCards[0].body, "some loose notes", "but the loose notes do");

// --- The round trip: cards back into one document ---------------------------

const roundTripped = context.questionSheetMarkdownFromCards(cards, "zh");
test.assertIncludes(roundTripped, "just typing something down", "the dump survives the round trip");
test.assertIncludes(roundTripped, "收件人", "and so does the real section");

const withEmptySections = context.questionSheetCardsFromMarkdown("## 接收者 / 受众\n- 收件人\n");
const rebuiltEmpty = context.questionSheetMarkdownFromCards(withEmptySections, "zh");
test.assert(
  !/## 必须记住/.test(rebuiltEmpty),
  "an empty card drops out on the way back, the same way an empty section already does",
);

// The keep lives in the Question Sheet window (TypeScript since stack plan
// P3, in the lazy writing route). Run it, not read it: boot the desk, open a
// messy sheet as cards, edit one card the way a writer does, and read what
// lands in the sheet's one textarea.
class FileReaderStub {
  readAsDataURL(blob) {
    blob.arrayBuffer().then((buffer) => {
      this.result = `data:${blob.type || "application/octet-stream"};base64,${Buffer.from(buffer).toString("base64")}`;
      this.onload?.();
    }, (error) => { this.error = error; this.onerror?.(); });
  }
}
const app = await createAppBoot({ FileReader: FileReaderStub });
await app.settleBoot();
const messy = "# 这篇的题\n\n还没归类的几句\n\n## 必须记住\n- 留下这句\n\n## 我自己的一节\n这里不是十一个栏目之一\n";
app.run(`
  projects.length = 0;
  projects.push({ id: "qs", name: "Sheet", questionSheet: ${JSON.stringify(messy)}, questionSheetView: "cards", outline: "", drafts: [] });
  activeProjectId = "qs"; isProjectMounted = true;
  saveDeskState = async () => true;
`);
await app.run("AISystem6LazyLoader.ensureWritingFlowModule()");
app.run("AISystem6WritingFlow.renderPipeline()");
const deck = app.run("questionSheetCardsEl()");
test.assert(
  app.run("questionSheetCardsIsOpen()") && deck.querySelectorAll("[data-qs-card-body]").length === 12,
  "a project whose view is cards opens on the twelve-card deck",
);
const mustRemember = deck.querySelector('[data-qs-card-body="mustRemember"]');
mustRemember.value = "- 留下这句\n- 又补了一句";
deck.dispatchEvent({ type: "input", target: mustRemember });
const messyBack = app.run("questionSheetBodyInput.value");
test.assertIncludes(messyBack, "# 这篇的题", "the pack title survives a card edit");
test.assertIncludes(messyBack, "还没归类的几句", "unsorted notes stay on the unnamed card");
test.assertIncludes(messyBack, "又补了一句", "the edited known section keeps the new line");
test.assertIncludes(messyBack, "## 我自己的一节", "a section the sheet does not recognize is kept");
test.assertIncludes(messyBack, "这里不是十一个栏目之一", "and so is the writing under that section");
test.assert(app.run("getActiveProject().questionSheet") === messyBack, "and the edit is saved into the project's own field");

// View switch is behaviour, not a source pin: Cards hides the page surface and
// shows #question-sheet-cards; Page does the reverse; the choice is a project
// field and is saved. (Was harvest-ux / writingFlow string pins.)
app.run(`
  window.__qsViewSaves = 0;
  saveDeskState = async () => { window.__qsViewSaves += 1; return true; };
`);
app.run('setQuestionSheetView("page")');
test.assert(
  app.run('getActiveProject().questionSheetView') === "page"
    && !app.run("questionSheetCardsIsOpen()")
    && app.run('document.getElementById("question-sheet-cards").classList.contains("is-hidden")'),
  "Question Sheet view changes the cards DOM: Page hides the deck",
);
test.assert(app.run("window.__qsViewSaves") >= 1, "and changing the view is saved");
app.run('setQuestionSheetView("cards")');
test.assert(
  app.run('getActiveProject().questionSheetView') === "cards"
    && app.run("questionSheetCardsIsOpen()")
    && !app.run('document.getElementById("question-sheet-cards").classList.contains("is-hidden")')
    && app.run('document.querySelectorAll("#question-sheet-cards [data-qs-card-body]").length') === 12,
  "Cards shows the twelve-card deck again from the project's own field",
);

// Photographed notes: Add Photo opens the one Choose-button picker (a
// transient file input, none in the markup); the picked files are stored under
// the sheet's own surface (not TeachText's) and the photo strip reads them
// back. The real picker and the real attachment builder run; only the OS file
// dialog is played by the contract (it fires the input's change event).
const pickerInputs = () => [...app.document.body.querySelectorAll("input")].filter((el) => el.type === "file");
const inputsBefore = pickerInputs().length;
app.run("addQuestionSheetPhotos()");
const picker = pickerInputs().slice(inputsBefore).pop();
test.assert(
  Boolean(picker) && picker.multiple === true,
  "the Question Sheet can take a photo through the shared picker",
);
test.assert(
  Boolean(picker) && picker.accept === app.run("IMAGE_ATTACHMENT_ACCEPT"),
  "photos use the one Choose-button picker, not a permanent file input",
);
test.assertNotIncludes(indexHtml, 'id="question-sheet-photo-input"', "no permanent photo input in the markup");
picker.files = [new File([new Uint8Array([1, 2, 3, 4])], "note.png", { type: "image/png" })];
picker.dispatchEvent({ type: "change", target: picker });
await app.waitFor(() => app.run("getQuestionSheetPhotos().length") > 0);
test.assert(
  app.run("getQuestionSheetPhotos().length") === 1
    && app.run("getQuestionSheetPhotos()[0].surface === QUESTION_SHEET_PHOTO_SURFACE"),
  "sheet photos are stored under their own surface",
);
test.assert(
  app.run("getQuestionSheetPhotos()[0].name") === "note.png"
    && app.run('imageAttachmentsForProject("qs", { surface: "teachtext" }).length') === 0,
  "and the sheet's photo strip reads them back, apart from TeachText's",
);

// --- Menu wiring: View ▸ Page / Cards, Finder's checked-item grammar ---

test.assertIncludes(actions, '"question-sheet-view-page": () => setQuestionSheetView("page")', "the Page command is wired");
test.assertIncludes(actions, '"question-sheet-view-cards": () => setQuestionSheetView("cards")', "the Cards command is wired");
test.assertIncludes(
  indexHtml,
  'data-action="question-sheet-view-page" aria-pressed="true" data-i18n="question_sheet_view_page"',
  "the Page toggle is in the Question Sheet's own Commands menu",
);
test.assertIncludes(
  indexHtml,
  'data-action="question-sheet-view-cards" aria-pressed="false" data-i18n="question_sheet_view_cards"',
  "and the Cards toggle beside it",
);
test.assertIncludes(
  windowManager,
  'if (action === "question-sheet-view-page" || action === "question-sheet-view-cards")',
  "exactly one of the two reads as checked at a time",
);

// --- Bilingual copy ----------------------------------------------------------

["question_sheet_view_page", "question_sheet_view_cards", "question_sheet_card_unnamed_hint"].forEach((key) => {
  test.assertIncludes(zh, `${key}:`, `zh has ${key}`);
  test.assertIncludes(en, `${key}:`, `en has ${key}`);
});

test.finish();
