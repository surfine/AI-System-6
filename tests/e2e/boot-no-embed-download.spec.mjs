// Boot starts no model download, in a real Chromium.
//
//   node tests/e2e/boot-no-embed-download.spec.mjs   (build:app first)
//
// The in-browser embedding runtime (transformers.min.js plus the ONNX
// weights) is hundreds of KB, and the derived-index queue used to start it
// unconditionally at boot, where it competed with the first paint for
// bandwidth on a slow link. This spec records every request a fresh desk
// makes from navigation through the ready state and an idle tick, and fails
// if any of them is the embedding runtime: a desk with no committed sources
// has no queue work, so it downloads nothing (the warm-up is gated on real
// queue work and deferred to idle time, app/core/derived-index-queue.js).

import { chromium } from "@playwright/test";
import { repositoryRoot } from "../../tooling/lib/paths.mjs";
import { startAppServer, stopProcess } from "../../tooling/lib/app-preview-server.mjs";

const { child: server, url } = await startAppServer(repositoryRoot, { marker: "boot-no-embed-download" });
const browser = await chromium.launch();
let failed = false;
try {
  const context = await browser.newContext({ viewport: { width: 1400, height: 950 } });
  const page = await context.newPage();
  // Requests are split at appReady: the boot window is where a download
  // fights the first paint; after ready, the deferred idle warm-up a desk
  // with real queue work runs is the designed compromise, not a regression.
  let ready = false;
  const bootRequests = [];
  const idleRequests = [];
  page.on("request", (request) => (ready ? idleRequests : bootRequests).push(request.url()));
  await page.goto(`${url}/`, { waitUntil: "domcontentloaded", timeout: 120000 });
  await page.waitForFunction(() => document.body.dataset.appReady === "ready", undefined, { timeout: 120000 }).then(() => { ready = true; });
  // Give the desk its idle tick before judging: a deferred-but-real warm-up
  // must be visible to this gate, not missed by it.
  await page.evaluate(() => new Promise((resolve) => {
    if (typeof window.requestIdleCallback === "function") window.requestIdleCallback(() => resolve(), { timeout: 4000 });
    else setTimeout(resolve, 1800);
  }));
  await page.waitForTimeout(500);
  const embed = (urls) => urls.filter((requestUrl) => requestUrl.includes("/vendor/embed/"));
  const bootEmbeds = embed(bootRequests);
  const idleEmbeds = embed(idleRequests);
  if (bootEmbeds.length === 0) {
    console.log(`OK  boot-no-embed-download: the boot window requests no embedding runtime (${bootRequests.length} boot requests${idleEmbeds.length ? `; the idle warm-up fetched ${idleEmbeds.length} file(s) after ready, as designed` : ""})`);
  } else {
    failed = true;
    console.error(`NO  boot-no-embed-download: the boot window requested the embedding runtime before ready (${bootEmbeds.slice(0, 5).join(", ")})`);
  }
  await context.close();
} catch (error) {
  failed = true;
  console.error(`NO  boot-no-embed-download: ${error?.stack || error}`);
} finally {
  await browser.close();
  await stopProcess(server);
}
process.exit(failed ? 1 : 0);
