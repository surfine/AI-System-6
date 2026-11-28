import { chromium } from "@playwright/test";
import { startAppServer, stopProcess } from "../../tooling/lib/app-preview-server.mjs";
import { bootApp, createProject, dismissGuide, enterWritingStudio } from "./helpers.mjs";
const root = process.argv[2];
const { child: server, url: baseURL } = await startAppServer(root, { marker: "tm-debug" });
const browser = await chromium.launch();
try {
  const context = await browser.newContext({ baseURL, viewport: { width: 1280, height: 900 } });
  const page = await context.newPage();
  page.on("console", (m) => { if (m.type() === "error") console.log("CONSOLE", m.text()); });
  page.on("pageerror", (e) => console.log("PAGEERROR", e.message));
  await bootApp(page); await dismissGuide(page); await createProject(page, "TM Debug"); await enterWritingStudio(page);
  const r = await page.evaluate(async () => {
    try { await window.AISystem6WindowManager.openWindow("timeMachine"); return { ok: true, loaded: window.AISystem6TimeMachineLoaded, islands: typeof window.AISystem6DeskIslands?.installTimeMachineWindow }; }
    catch (e) { return { ok: false, error: String(e?.message || e), loaded: window.AISystem6TimeMachineLoaded, islands: typeof window.AISystem6DeskIslands?.installTimeMachineWindow }; }
  });
  console.log(JSON.stringify(r));
  await page.waitForTimeout(1000);
  console.log("scripts", await page.evaluate(() => [...document.scripts].map((s) => s.src).filter((s) => s.includes("time-machine") || s.includes("desk-islands"))));
  await context.close();
} finally { await browser.close(); await stopProcess(server); }
