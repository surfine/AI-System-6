// The optional apps' bridges in a real browser (P084 / V4).
//
//   node tests/e2e/optional-apps-bridges.spec.mjs   (build:app first)
//
// With the three games marked got, each window opens through its own command,
// the extracted-app frame carries the app's own ais6-bridge.js, and the desk
// page stays clean. This is the browser behaviour the master table could not
// verify because the optional apps were "not downloaded" — the trees ship in
// the repository, so marking them got is the whole gate.

import { chromium } from "@playwright/test";
import { repositoryRoot } from "../../tooling/lib/paths.mjs";
import { startAppServer, stopProcess } from "../../tooling/lib/app-preview-server.mjs";
import { bootApp, dismissGuide } from "./helpers.mjs";

const APPS = ["doom", "openttd", "micropolis"];
const { child: server, url } = await startAppServer(repositoryRoot, { marker: "optional-apps-bridges" });
const browser = await chromium.launch();
let failed = false;
try {
  const context = await browser.newContext({ baseURL: url, viewport: { width: 1400, height: 950 } });
  const page = await context.newPage();
  const errors = [];
  const bridgeRequests = new Set();
  page.on("pageerror", (error) => errors.push(String(error?.message || error).slice(0, 200)));
  page.on("request", (request) => {
    const match = request.url().match(/\/apps\/(doom|openttd|micropolis)\/ais6-bridge\.js/);
    if (match) bridgeRequests.add(match[1]);
  });
  await page.addInitScript(() => {
    // The same init script runs inside the app's sandboxed frame, where
    // touching localStorage throws; only the desk page needs the seed.
    try { localStorage.setItem("ais6.optionalApps.v1", JSON.stringify({ doom: true, openttd: true, micropolis: true })); } catch {}
  });
  await bootApp(page);
  await dismissGuide(page);

  for (const app of APPS) {
    await page.evaluate((id) => window.AISystem6Actions.handleAction(`open-${id}`), app);
    await page.waitForSelector(`[data-window="${app}"]:not(.is-hidden)`, { timeout: 15000 });
    await page.waitForSelector(`[data-window="${app}"] iframe`, { timeout: 15000 });
    await page.waitForTimeout(2500);
    const state = await page.evaluate((id) => {
      const win = document.querySelector(`[data-window="${id}"]`);
      return {
        visible: !!win && !win.classList.contains("is-hidden"),
        frame: !!win?.querySelector("iframe"),
        admitted: !window.AISystem6OptionalApps.withheld.includes(id),
      };
    }, app);
    const ok = state.visible && state.frame && state.admitted && bridgeRequests.has(app);
    if (ok) console.log(`OK  optional-apps-bridges: ${app} opens, its frame mounts and its ais6-bridge.js loads`);
    else {
      failed = true;
      console.error(`NO  optional-apps-bridges: ${app} — ${JSON.stringify({ ...state, bridge: bridgeRequests.has(app) })}`);
    }
  }
  if (errors.length === 0) console.log("OK  optional-apps-bridges: no page error across the three games");
  else {
    failed = true;
    console.error(`NO  optional-apps-bridges: page errors — ${errors.slice(0, 3).join(" | ")}`);
  }
  await context.close();
} catch (error) {
  failed = true;
  console.error(`NO  optional-apps-bridges: ${error?.stack || error}`);
} finally {
  await browser.close();
  await stopProcess(server);
}
process.exit(failed ? 1 : 0);
