// TeachText's "Develop in 文字亮室" on a desk where Quick Draft has never been
// opened, in a real browser.
//
//   node tests/e2e/develop-in-lightroom-cold.spec.mjs   (build:app first)
//
// The command's implementation lives in the Quick Draft module, which is lazy.
// The menu row is enabled as soon as TeachText holds a document; before the
// fix a click dispatched a command nobody had registered yet, got
// "unregistered" back, and nothing happened at all. A writer who went Question
// Sheet → Outline → TeachText without ever opening Quick Draft met exactly that.

import { chromium } from "@playwright/test";
import { repositoryRoot } from "../../tooling/lib/paths.mjs";
import { startAppServer, stopProcess } from "../../tooling/lib/app-preview-server.mjs";
import { bootApp, createProject, dismissGuide, enterWritingStudio, runAction } from "./helpers.mjs";

const failures = [];
const check = (ok, message, detail = "") => {
  if (ok) console.log(`OK  develop-in-lightroom-cold: ${message}`);
  else {
    failures.push(message);
    console.error(`NO  develop-in-lightroom-cold: ${message}${detail ? ` -- ${detail}` : ""}`);
  }
};

const DOC = "A document from the writing route. Its second sentence is still rough.";

const { child: server, url: baseURL } = await startAppServer(repositoryRoot, { marker: "develop-in-lightroom-cold" });
const browser = await chromium.launch();
try {
  const context = await browser.newContext({ baseURL, viewport: { width: 1280, height: 900 } });
  const page = await context.newPage();
  const errors = [];
  page.on("pageerror", (error) => errors.push(String(error?.message || error)));
  await bootApp(page);
  await dismissGuide(page);
  await enterWritingStudio(page);
  await createProject(page, "Cold Develop");
  // A project document, opened in TeachText the way Finder opens one.
  const fileId = await page.evaluate(async (body) => {
    const now = new Date().toISOString();
    const file = { id: crypto.randomUUID(), projectId: activeProjectId, type: "text", name: "route.md", body, folderId: "", durable: true, createdAt: now, updatedAt: now };
    chatFiles.unshift(file);
    await window.AISystem6DeskState.saveDeskState();
    await window.AISystem6ApplicationRegistry.dispatchApplicationIntent("teachText", { intent: "open", items: [file], sourceAppId: "finder" });
    return file.id;
  }, DOC);
  await page.waitForFunction((id) => typeof activeTextFileId === "string" && activeTextFileId === id, fileId, { timeout: 10_000 });
  check(await page.evaluate(() => !window.AISystem6QuickDraftLoaded), "(setup) Quick Draft has never been loaded");
  const row = await page.evaluate(() => {
    updateMenuState();
    const button = document.querySelector('.menu-bar [data-action="develop-in-lightroom"], [data-action="develop-in-lightroom"]');
    return { present: Boolean(button), disabled: Boolean(button?.disabled) };
  });
  check(row.present && !row.disabled, "(setup) the menu row is offered", JSON.stringify(row));

  // The menu row's own path.
  await runAction(page, "develop-in-lightroom");
  const opened = await page.waitForFunction((id) => {
    const win = document.querySelector('[data-window="lightroom"]');
    return Boolean(win && !win.classList.contains("is-hidden"))
      && window.AISystem6DraftDesk?.lightroomSubjectDocumentId?.() === id;
  }, fileId, { timeout: 15_000 }).then(() => true, () => false);
  const seen = await page.evaluate(() => ({
    lightroomVisible: document.querySelector('[data-window="lightroom"]')?.classList.contains("is-hidden") === false,
    subject: window.AISystem6DraftDesk?.lightroomSubjectDocumentId?.() || "",
    body: window.AISystem6DraftDesk?.lightroomBodyText?.() || "",
  }));
  check(opened && seen.body === DOC, "Develop in 文字亮室 opens the darkroom on the document", JSON.stringify(seen));
  check(errors.length === 0, "no page errors", errors.join(" | "));
} finally {
  await browser.close();
  await stopProcess(server);
}
if (failures.length) {
  console.error(`develop-in-lightroom-cold failed: ${failures.length} issue(s).`);
  process.exit(1);
}
console.log("develop-in-lightroom-cold passed.");
