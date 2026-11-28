// Bridge conformance in a real browser (plan phase 0, acceptance 3 and 5).
//
// Boots the built desk from the dev server, loads the lazy bridge host,
// opens /apps/_conformance/ in a desk window built for the run (never
// admitted, never saved), lets the page call every protocol-1 method, then
// drives every request the desk can send. Each cell is one engine × one
// appearance × one colour mode. It also prints the ai-system-6-store version and
// store names before and after, which must be equal.
//
//   npm run build:app && node tooling/apps/conformance-run.mjs [--engines chromium,webkit] [--out <dir>]
//
// Output: <out>/conformance.json, <out>/conformance.log, and one PNG of the
// conformance window per cell. Default <out>: output/app-extraction-phase0/.

import { mkdirSync, writeFileSync, appendFileSync } from "node:fs";
import { join } from "node:path";
import { chromium, webkit } from "playwright";
import { startAppServer, stopProcess } from "../lib/app-preview-server.mjs";
import { stubLocalModels } from "../lib/stub-local-models.mjs";
import { root } from "./lib.mjs";

const args = process.argv.slice(2);
const option = (name, fallback) => {
  const index = args.indexOf(name);
  return index >= 0 ? args[index + 1] : fallback;
};
const isMain = Boolean(process.argv[1] && process.argv[1].endsWith("conformance-run.mjs"));
const engines = option("--engines", "chromium,webkit").split(",");
const out = join(root, option("--out", "output/app-extraction-phase0"));
const logPath = join(out, "conformance.log");
if (isMain) {
  mkdirSync(out, { recursive: true });
  writeFileSync(logPath, "");
}
const log = (line) => { console.log(line); appendFileSync(logPath, `${line}\n`); };

export const CELLS = [
  { appearance: "classic", colorMode: "light" },
  { appearance: "classic", colorMode: "dark" },
  { appearance: "big-sur", colorMode: "light" },
  { appearance: "big-sur", colorMode: "dark" },
];

export async function bootDesk(browser, url, { appearance, colorMode }) {
  const context = await browser.newContext({ viewport: { width: 1280, height: 860 }, acceptDownloads: true, colorScheme: colorMode });
  await stubLocalModels(context);
  await context.addInitScript(({ theme, mode }) => {
    // Playwright runs an init script in every frame, including the desk
    // page's sandboxed ones (Time Machine, print preview, app frames), where
    // localStorage access itself throws. Those frames need none of this —
    // the seed is the desk page's — so the sandboxed attempt stays silent.
    try {
      localStorage.setItem("ai-system-6-theme", theme);
      localStorage.setItem("ai-system-6-color-mode", mode);
    } catch {}
  }, { theme: appearance, mode: colorMode });
  const page = await context.newPage();
  const consoleErrors = [];
  page.on("pageerror", (error) => consoleErrors.push(String(error.message || error)));
  page.on("console", (message) => { if (message.type() === "error" && /conformance|ais6|bridge/i.test(message.text())) consoleErrors.push(message.text()); });
  await page.goto(url, { waitUntil: "load" });
  await page.waitForFunction(() => ["ready", "error"].includes(document.body.dataset.appReady), null, { timeout: 30000 });
  await page.evaluate(({ theme, mode }) => {
    for (const dialog of document.querySelectorAll("dialog[open]")) dialog.close();
    window.AISystem6Theme?.applyTheme?.(theme, { experimental: true, persist: false, announce: false });
    window.AISystem6Theme?.applyColorMode?.(mode, { persist: false });
  }, { theme: appearance, mode: colorMode });
  await page.waitForTimeout(400);
  return { context, page, consoleErrors };
}

// Everything below runs inside the desk page.
export async function openConformanceWindow(page, { withhold = [] } = {}) {
  return page.evaluate(async ({ withhold: withheld }) => {
    const dbFacts = () => new Promise((resolve) => {
      const request = indexedDB.open("ai-system-6-store");
      request.onsuccess = () => {
        const db = request.result;
        const facts = { version: db.version, stores: [...db.objectStoreNames].sort() };
        db.close();
        resolve(facts);
      };
      request.onerror = () => resolve({ error: String(request.error) });
    });
    const before = await dbFacts();
    // The host is TypeScript (its own lazy bundle) with a classic installer,
    // loaded in that order as ensureAppHost loads them.
    await loadClassicScriptOnce("app/islands/desk-app-bridge-host.js");
    await ensureLazySystemModule("app/features/app-bridge-host.js", "AISystem6AppBridgeHostLoaded");
    const host = window.AISystem6AppBridgeHost;
    const win = window.AISystem6ApplicationShell.createWindow({
      windowName: "appConformance",
      labelledBy: "app-conformance-title",
      title: "Bridge conformance",
      paneClass: "app-conformance-pane openttd-pane",
      windowClass: "app-conformance-window openttd-window",
    });
    win.classList.remove("is-hidden");
    Object.assign(win.style, { left: "90px", top: "70px", width: "620px", height: "560px" });
    if (typeof window.AISystem6WindowManager?.focusWindow === "function") window.AISystem6WindowManager.focusWindow(win);
    const pane = win.applicationPane || win.querySelector(".window-pane");
    const frame = document.createElement("iframe");
    frame.className = "openttd-frame";
    frame.title = "Bridge conformance";
    frame.setAttribute("width", "100%");
    frame.setAttribute("height", "100%");
    frame.setAttribute("frameborder", "0");
    pane.textContent = "";
    const manifest = await fetch("/apps/_conformance/app.manifest.json").then((response) => response.json());
    const entry = manifest.windows[0];
    const session = host.attach({
      frame,
      windowEl: win,
      groupId: "conformance",
      appId: "conformance",
      windowName: entry.window,
      version: manifest.version,
      capabilities: entry.capabilities,
      withhold: withheld,
      strings: manifest.strings,
      pickFiles: async () => chatFiles.filter((file) => file.type === "text" && isInActiveProject(file)).slice(0, 1).map((file) => file.id),
    });
    window.__conformanceSession = session;
    if (!window.AISystem6ApplicationRegistry.getApplication("conformanceEcho")) {
      window.AISystem6ApplicationRegistry.registerApplication({
        id: "conformanceEcho",
        labelKey: "",
        acceptedItemKinds: ["text"],
        acceptedIntents: ["review"],
        handler: async () => ({ ok: true }),
      });
    }
    frame.src = `/apps/_conformance/index.html?v=${encodeURIComponent(manifest.version)}&lang=${currentLanguage === "en" ? "en" : "zh"}`;
    pane.appendChild(frame);
    return { before };
  }, { withhold });
}

async function driveDeskSide(page) {
  return page.evaluate(async () => {
    const session = window.__conformanceSession;
    const win = session.windowEl;
    const checks = [];
    const check = (name, ok, detail = "") => checks.push({ name, ok: !!ok, detail: String(detail) });
    await session.whenReady(15000).catch(() => {});
    check("desk: app.ready → data-host=ready", win.dataset.host === "ready", win.dataset.host);
    check("desk: window.setTitle", win.querySelector(":scope > .title-bar > h2")?.textContent === "Bridge conformance");
    check("desk: menu.state cached", session.commandAvailable("conformance-run") && !session.commandAvailable("conformance-off") && session.commandChecked("conformance-mark"));
    check("desk: menu.command", (await session.command("conformance-run")).handled);
    check("desk: lifecycle.suspend", (await session.suspend()).ok);
    check("desk: lifecycle.resume", (await session.resume()).ok);
    const file = chatFiles.find((item) => item.source === "conformance");
    const registry = window.AISystem6ApplicationRegistry;
    if (!registry.getApplication("conformance")) {
      registry.registerApplication({
        id: "conformance",
        labelKey: "",
        acceptedItemKinds: ["text"],
        acceptedIntents: ["chart"],
        handler: window.AISystem6AppBridgeHost.createIntentHandler({ open: async () => {}, session: () => session }),
      });
    }
    const delivered = file ? await registry.dispatchApplicationIntent("conformance", { intent: "chart", items: [file] }) : { ok: false, reason: "no file" };
    check("desk: intent.deliver via the registry", delivered.ok, delivered.reason || delivered.receiptId);
    window.AISystem6AppBridgeHost.broadcastLanguage();
    window.AISystem6AppBridgeHost.broadcastAppearance();
    check("desk: lease.changed sent", session.emit("lease.changed", { readOnly: window.AISystem6WriteLease?.isReadOnly?.() === true }));
    const fresh = await session.refreshSnapshot();
    const held = session.heldSnapshot();
    check("desk: window.snapshot held", !!held && held.width > 0, held ? `${held.width}×${held.height} @${held.scale}` : "none");
    check("desk: window.snapshotRequest answered", !!fresh, fresh ? "fresh" : "none");
    return checks;
  });
}

async function frameResults(page) {
  let frame = null;
  for (let waited = 0; !frame && waited < 15000; waited += 100) {
    frame = page.frames().find((candidate) => candidate.url().includes("/apps/_conformance/")) || null;
    if (!frame) await page.waitForTimeout(100);
  }
  if (!frame) return { state: "no-frame", results: [] };
  await frame.waitForFunction(() => ["app-done", "fail-connect"].includes(document.documentElement.dataset.conformance), null, { timeout: 20000 }).catch(() => {});
  return { frame, ...(await frame.evaluate(() => ({
    state: document.documentElement.dataset.conformance || "",
    results: [...document.querySelectorAll("#results li")].map((item) => ({ name: item.dataset.name, ok: item.dataset.ok === "true", detail: item.textContent })),
  }))) };
}

export async function closeConformanceWindow(page) {
  return page.evaluate(async () => {
    const session = window.__conformanceSession;
    await session?.dispose();
    session?.windowEl?.remove();
    const facts = () => new Promise((resolve) => {
      const request = indexedDB.open("ai-system-6-store");
      request.onsuccess = () => {
        const db = request.result;
        const value = { version: db.version, stores: [...db.objectStoreNames].sort() };
        db.close();
        resolve(value);
      };
      request.onerror = () => resolve({ error: String(request.error) });
    });
    const apps = await new Promise((resolve) => {
      const request = indexedDB.open("ai-system-6-apps");
      request.onsuccess = () => {
        const db = request.result;
        const value = { version: db.version, stores: [...db.objectStoreNames].sort() };
        db.close();
        resolve(value);
      };
      request.onerror = () => resolve({ error: String(request.error) });
    });
    return { after: await facts(), apps };
  });
}

async function runCell(browser, url, engine, cell) {
  const label = `${engine}/${cell.appearance}/${cell.colorMode}`;
  const { context, page, consoleErrors } = await bootDesk(browser, url, cell);
  try {
    const { before } = await openConformanceWindow(page);
    const app = await frameResults(page);
    const desk = await driveDeskSide(page);
    await page.waitForTimeout(300);
    const late = await frameResults(page);
    const results = [...late.results, ...desk];
    const expectedLate = ["menu.command", "lifecycle.suspend", "lifecycle.resume", "intent.deliver", "language.changed", "appearance.changed", "lease.changed"];
    expectedLate.forEach((name) => {
      if (!results.some((entry) => entry.name === name)) results.push({ name, ok: false, detail: "never arrived" });
    });
    const shot = join(out, `conformance-${engine}-${cell.appearance}-${cell.colorMode}.png`);
    await page.locator('[data-window="appConformance"]').screenshot({ path: shot });
    const { after, apps } = await closeConformanceWindow(page);
    const storageEqual = JSON.stringify(before) === JSON.stringify(after);
    const failed = results.filter((entry) => !entry.ok);
    log(`${failed.length || !storageEqual || app.state !== "app-done" ? "NO " : "OK "} ${label}: ${results.length} checks, ${failed.length} failed; page ${app.state}; ai-system-6-store v${before.version} [${before.stores?.join(",")}] → v${after.version} [${after.stores?.join(",")}] ${storageEqual ? "unchanged" : "CHANGED"}; ai-system-6-apps v${apps.version} [${apps.stores?.join(",")}]`);
    failed.forEach((entry) => log(`      failed: ${entry.name} — ${entry.detail}`));
    if (consoleErrors.length) log(`      page errors: ${consoleErrors.slice(0, 3).join(" | ")}`);
    return { engine, ...cell, results, before, after, apps, storageEqual, pageState: app.state, capture: shot, pageErrors: consoleErrors };
  } finally {
    await context.close();
  }
}

if (isMain) {
  const server = await startAppServer(root, { marker: "--ais6-conformance-run" });
  const report = [];
  try {
    for (const engine of engines) {
      const browser = await (engine === "webkit" ? webkit : chromium).launch();
      try {
        for (const cell of CELLS) report.push(await runCell(browser, server.url, engine, cell));
      } finally {
        await browser.close();
      }
    }
  } finally {
    await stopProcess(server.child);
  }
  writeFileSync(join(out, "conformance.json"), `${JSON.stringify(report, null, 2)}\n`);
  const bad = report.filter((cell) => !cell.storageEqual || cell.pageState !== "app-done" || cell.results.some((entry) => !entry.ok));
  log(`${bad.length ? "NO " : "OK "} conformance: ${report.length - bad.length}/${report.length} cells passed; report ${join(out, "conformance.json")}`);
  process.exit(bad.length ? 1 : 0);
}
