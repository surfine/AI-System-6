// 文字亮室 on a draft that has never been saved as a project document, in a
// real browser.
//
//   node tests/e2e/lightroom-develop-new-draft.spec.mjs   (build:app first)
//
// The draft-desk VM cannot answer this: its Apply opens the darkroom window
// without awaiting it, so a Develop called the moment Apply resolves races the
// pending-bucket drain and reads an empty record ("nothing to develop"). On the
// real desk the Develop button stays grey until the drain lands, and the path a
// writer takes (open 文字亮室, switch a layer on, Preview, Develop) never
// drains at all, because the window is already open in the reading view.
//
// What holds:
//   - Develop on a never-saved draft develops: the composite becomes the body
//     and the writer's text before it is kept as a "before-develop" version;
//   - with no subject document it writes no document revision (there is no
//     document to file one under);
//   - saving the draft as a project document carries that version over to the
//     document's darkroom record, and it is still there after the darkroom is
//     closed and opened again (before the fix the save switched every read to
//     the new document's empty record, and the next open threw the bucket away);
//   - once the draft has a document, Develop does write a revision of the text
//     it replaces (the control that shows the revision probe can see one).

import { chromium } from "@playwright/test";
import { repositoryRoot } from "../../tooling/lib/paths.mjs";
import { startAppServer, stopProcess } from "../../tooling/lib/app-preview-server.mjs";
import { createFakeModelServer } from "./fake-model.mjs";
import { bootApp, connectFakeModel, createProject, dismissGuide, enterWritingStudio, openWindow } from "./helpers.mjs";

const failures = [];
let checks = 0;
const check = (ok, message, detail = "") => {
  checks += 1;
  if (ok) console.log(`OK  lightroom-develop-new-draft: ${message}`);
  else {
    failures.push(message);
    console.error(`NO  lightroom-develop-new-draft: ${message}${detail ? ` -- ${detail}` : ""}`);
  }
};

const BODY = "没有存成项目文件的稿子。第二句话写得很随便，留着毛边。";
// The layer answers with the text it was given plus a mark, so the composite
// is the writer's own words, recognisably developed.
const MARK = "〔改〕";
const promptOf = (body) => {
  if (Array.isArray(body.messages)) return String(body.messages.at(-1)?.content || "");
  if (typeof body.input === "string") return body.input;
  return "";
};
const fake = createFakeModelServer({
  contextLength: 65536,
  answer: (body) => {
    const prompt = promptOf(body);
    const at = prompt.lastIndexOf(BODY.slice(0, 8));
    if (at < 0) return null;
    return prompt.includes(MARK) ? `${BODY}${MARK}${MARK}` : `${BODY}${MARK}`;
  },
});
fake.setScenario("json");
const fakePort = await fake.listen();

const state = (page) => page.evaluate(() => {
  const record = window.AISystem6DraftDesk.activeProjectQuickDraft({ create: false })?.record;
  const darkroom = window.AISystem6DraftDesk.darkroomOf();
  return {
    projectId: activeProjectId,
    documentId: String(record?.workspace?.projectDocId || ""),
    body: String(record?.workspace?.body || ""),
    status: document.getElementById("quick-draft-status")?.textContent || "",
    versions: (darkroom.versions || []).map((version) => ({ reason: version.reason, body: version.body })),
  };
});

// Every document revision the project has, read straight from the store the
// desk writes them to.
const revisions = (page, projectId) => page.evaluate((id) => new Promise((resolve, reject) => {
  const open = indexedDB.open("ai-system-6-store");
  open.onerror = () => reject(open.error);
  open.onsuccess = () => {
    const db = open.result;
    const tx = db.transaction("keyval", "readonly");
    const store = tx.objectStore("keyval");
    const keys = store.getAllKeys();
    const values = store.getAll();
    tx.oncomplete = () => {
      db.close();
      const out = [];
      keys.result.forEach((key, index) => {
        if (String(key).startsWith(`documentRevisions:${id}:`)) out.push({ key: String(key), revisions: values.result[index] });
      });
      resolve(out);
    };
  };
}), projectId);

const preview = async (page) => {
  await page.click('[data-window="lightroom"] [data-quick-draft-adjustment-apply]');
  await page.waitForFunction(() => document.getElementById("quick-draft-status")?.textContent === tr("quick_draft_apply_done"), undefined, { timeout: 20_000 });
};
const develop = async (page) => {
  await page.waitForSelector('[data-window="lightroom"] [data-quick-draft-adjustment-develop]:not([aria-disabled="true"])', { timeout: 10_000 });
  await page.click('[data-window="lightroom"] [data-quick-draft-adjustment-develop]');
  await page.waitForSelector("#system-modal[open]", { timeout: 10_000 });
  await page.click("#system-modal-yes");
  await page.waitForFunction(() => {
    const text = document.getElementById("quick-draft-status")?.textContent;
    return text === tr("quick_draft_develop_done") || text === tr("quick_draft_develop_none");
  }, undefined, { timeout: 10_000 });
};
const reopenDarkroom = async (page) => {
  await page.evaluate(() => window.AISystem6WindowManager.closeWindow("lightroom"));
  await page.waitForTimeout(300);
  await page.evaluate(() => window.AISystem6QuickDraft.openLightroom());
  await page.waitForSelector('[data-window="lightroom"]:not(.is-hidden)');
  await page.waitForTimeout(500);
};

const { child: server, url: baseURL } = await startAppServer(repositoryRoot, { marker: "lightroom-develop-new-draft" });
const browser = await chromium.launch();
try {
  const context = await browser.newContext({ baseURL, viewport: { width: 1280, height: 900 } });
  const page = await context.newPage();
  const errors = [];
  page.on("pageerror", (error) => errors.push(String(error?.message || error)));
  await bootApp(page);
  await dismissGuide(page);
  await enterWritingStudio(page);
  await createProject(page, "Develop New Draft");
  await connectFakeModel(page, { port: fakePort });
  await openWindow(page, "quickDraft");
  // The writer's words go in the intake; Draft turns them into the body.
  await page.fill("#quick-draft-say", BODY);
  await page.click('[data-window="quickDraft"] footer button:has-text("Draft")');
  await page.waitForFunction(() => String(window.AISystem6DraftDesk.activeProjectQuickDraft({ create: false })?.record?.workspace?.body || "").trim().length > 0, undefined, { timeout: 20_000 });
  await page.click('[data-window="quickDraft"] [data-action="open-lightroom"]');
  await page.waitForSelector('[data-window="lightroom"]:not(.is-hidden)');
  const layer = page.locator('[data-quick-draft-adjustment-enabled="mingming"]');
  if (!await layer.isChecked()) await layer.click();
  await page.waitForTimeout(300);

  // --- Develop with no document -------------------------------------------------
  const before = await state(page);
  check(before.documentId === "" && before.body.includes(BODY.slice(0, 8)), "(setup) the draft has a body and no project document", JSON.stringify(before));
  await preview(page);
  await develop(page);
  const developed = await state(page);
  check(developed.status === await page.evaluate(() => tr("quick_draft_develop_done")),
    "Develop on a never-saved draft develops (not 'nothing to develop')", developed.status);
  check(developed.body.endsWith(MARK), "the composite is the body now", developed.body);
  check(developed.documentId === "", "the draft still has no project document", developed.documentId);
  check(developed.versions.some((version) => version.reason === "before-develop" && version.body === before.body),
    "the text before Develop is kept as a before-develop version", JSON.stringify(developed.versions));
  const none = await revisions(page, developed.projectId);
  check(none.length === 0, "no document revision is written when there is no subject document", JSON.stringify(none));

  // --- the draft gets a document --------------------------------------------------
  await page.evaluate(() => window.AISystem6QuickDraft.saveQuickDraftAsProjectDocument());
  await page.waitForFunction(() => Boolean(window.AISystem6DraftDesk.activeProjectQuickDraft({ create: false })?.record?.workspace?.projectDocId), undefined, { timeout: 10_000 });
  const saved = await state(page);
  check(saved.versions.some((version) => version.reason === "before-develop" && version.body === before.body),
    "saving as a project document keeps the before-develop version on the document", JSON.stringify(saved.versions));
  // The writer goes on working in the darkroom: one more layer switched on.
  await page.locator('[data-quick-draft-adjustment-enabled="luoluo"]').click();
  await page.waitForTimeout(300);
  await reopenDarkroom(page);
  const reopened = await state(page);
  check(reopened.versions.some((version) => version.reason === "before-develop" && version.body === before.body),
    "the before-develop version is still there after the darkroom is opened again", JSON.stringify(reopened.versions));

  // --- with a document, Develop files a revision ---------------------------------
  if (!await layer.isChecked()) await layer.click();
  await page.waitForTimeout(300);
  const second = await state(page);
  await preview(page);
  await develop(page);
  const filed = await revisions(page, second.projectId);
  const entries = filed.flatMap((entry) => entry.revisions || []);
  check(filed.length === 1 && filed[0].key === `documentRevisions:${second.projectId}:${second.documentId}`
    && entries.some((revision) => revision.operation === "quick-draft-develop" && revision.body === second.body),
  "with a document, Develop writes a revision of the text it replaces", JSON.stringify(filed).slice(0, 400));

  check(errors.length === 0, "no page errors", errors.join(" | "));
} finally {
  await browser.close();
  await stopProcess(server);
  await fake.close();
}
if (failures.length) {
  console.error(`lightroom-develop-new-draft failed: ${failures.length} issue(s).`);
  process.exit(1);
}
console.log(`lightroom-develop-new-draft passed: ${checks} checks.`);
