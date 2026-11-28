// Trash parity probe (P3 boot window): markup, computed style and gesture
// outcomes, Classic / Platinum / Big Sur, against the tree before the move.
// Copy into <tree>/tests/e2e/ and run:
//   node tests/e2e/.tmp-trash-parity.mjs <repo-root>
import { chromium } from "@playwright/test";
import { startAppServer, stopProcess } from "../../tooling/lib/app-preview-server.mjs";
import { bootApp, createProject, dismissGuide } from "./helpers.mjs";

const root = process.argv[2];
const { child: server, url: baseURL } = await startAppServer(root, { marker: "trash-parity" });
const browser = await chromium.launch();
const out = { markup: {}, gestures: [], errors: [] };
try {
  const context = await browser.newContext({ baseURL, viewport: { width: 1280, height: 900 } });
  const page = await context.newPage();
  page.on("pageerror", (error) => out.errors.push(String(error?.message || error)));
  await bootApp(page);
  await dismissGuide(page);
  await createProject(page, "Trash Parity");
  await page.evaluate(() => {
    const now = "2026-11-20T00:00:00.000Z";
    trashItems.push(
      { projectId: activeProjectId, title: "Scrapped Note", body: "A note.", originalType: "scrap", originalPath: "Parity / Scrapbook", createdAt: now },
      { projectId: activeProjectId, title: "Old Draft", body: "A draft.", originalType: "file", originalPath: "Parity / Drafts", createdAt: now },
    );
    void now;
  });
  await page.evaluate(async () => {
    await window.AISystem6WindowManager.openWindow("trash");
    renderTrash();
    window.AISystem6WindowManager.focusWindow(window.AISystem6WindowManager.getWindow("trash"));
  });
  await page.waitForTimeout(500);

  const snap = (selector) => page.evaluate((sel) => {
    const host = document.querySelector(sel);
    if (!host) return null;
    const norm = (el) => `${el.tagName}[${[...el.attributes].filter((a) => a.name !== "src").map((a) => `${a.name}=${a.value}`).sort().join("&")}](${[...el.children].map(norm).join(",")})${el.children.length ? "" : el.textContent}`;
    const style = (el) => { const cs = getComputedStyle(el); const r = el.getBoundingClientRect(); return [cs.display, cs.font, cs.color, cs.backgroundColor, cs.padding, Math.round(r.width), Math.round(r.height)].join(";"); };
    const walk = (el) => [style(el), ...[...el.children].flatMap(walk)];
    return { cls: host.className, attrs: [...host.attributes].map((a) => `${a.name}=${a.value}`).sort().join("&"), markup: [...host.children].map(norm), text: host.textContent, styles: walk(host) };
  }, selector);

  const state = () => page.evaluate(() => ({
    count: document.querySelector("#trash-count").textContent,
    rows: [...document.querySelectorAll("#trash-list button")].map((b) => `${b.className}:${b.title}`),
    selected: [...document.querySelectorAll("#trash-list button")].findIndex((b) => b.classList.contains("is-selected")),
    selectValue: document.querySelector("#trash-more").value,
    goDisabled: document.querySelector("#trash-more-go").disabled,
    goClass: document.querySelector("#trash-more-go").className,
    empty: document.querySelectorAll("#trash-list .trash-empty-state").length,
    iconFull: document.querySelectorAll("[data-trash-status-icon].is-full").length,
  }));

  const step = async (name, action) => {
    await action();
    await page.waitForTimeout(400);
    out.gestures.push([name, await state()]);
  };

  await step("two items", async () => {});
  await step("select the second", () => page.evaluate(() => {
    document.querySelectorAll("#trash-list button")[1]?.click();
  }));
  await step("chooser says empty", () => page.evaluate(() => {
    const select = document.querySelector("#trash-more");
    select.value = "empty";
    select.dispatchEvent(new Event("change", { bubbles: true }));
  }));
  await step("chooser says restore", () => page.evaluate(() => {
    const select = document.querySelector("#trash-more");
    select.value = "restore";
    select.dispatchEvent(new Event("change", { bubbles: true }));
  }));
  await step("restore the selected", () => page.evaluate(() => {
    document.querySelector("#trash-more-go")?.click();
  }));
  await step("restore the last", () => page.evaluate(() => {
    document.querySelector("#trash-more-go")?.click();
  }));

  await page.evaluate(() => window.AISystem6Theme.applyTheme("classic"));
  await page.evaluate(() => {
    window.AISystem6WindowManager.openWindow("trash");
    window.AISystem6WindowManager.focusWindow(window.AISystem6WindowManager.getWindow("trash"));
  });
  await page.waitForTimeout(800);
  const views = [
    "[data-window=\"trash\"]", "#trash-count", "#trash-list", "#trash-more", "#trash-more-go",
  ];
  for (const era of ["classic", "platinum", "big-sur"]) {
    await page.evaluate((e) => window.AISystem6Theme.applyTheme(e), era);
    await page.evaluate(() => {
      window.AISystem6WindowManager.openWindow("trash");
      window.AISystem6WindowManager.focusWindow(window.AISystem6WindowManager.getWindow("trash"));
    });
    await page.evaluate(() => document.fonts.ready);
    await page.waitForTimeout(1200);
    for (const view of views) out.markup[`${era}/${view}`] = await snap(view);
  }
  await context.close();
} finally {
  await browser.close();
  await stopProcess(server);
}
console.log(JSON.stringify(out));
