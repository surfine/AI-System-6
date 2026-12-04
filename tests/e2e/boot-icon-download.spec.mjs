// Boot fetches only the icon artwork the current appearance shows, in a real Chromium.
//
//   node tests/e2e/boot-icon-download.spec.mjs   (build:app first)
//
// Every system icon carries one raster group per era (Platinum, Aqua, Snow
// Leopard, Yosemite, Liquid Glass) and the theme sheets show one of them. An
// SVG <image> fetches its href even inside a hidden group, so a fresh Classic
// desk used to download every era's artwork, about 2.5 MB, before it appeared:
// on a slow phone link that was most of a 25-second boot. A hidden group now
// keeps its address in data-href (app/core/system-icons.js).
//
// The spec boots a fresh Classic desk and fails if any other era's icon is
// requested before ready; then it switches to Aqua and to Liquid Glass and
// fails unless that era's icons are requested and the desktop icons show
// them with a real href, so holding addresses back never leaves an era blank.

import { chromium } from "@playwright/test";
import { repositoryRoot } from "../../tooling/lib/paths.mjs";
import { startAppServer, stopProcess } from "../../tooling/lib/app-preview-server.mjs";

const { child: server, url } = await startAppServer(repositoryRoot, { marker: "boot-icon-download" });
const browser = await chromium.launch();
const failures = [];
const eraIcon = (era) => (requestUrl) => new RegExp(`/assets/themes/${era}/icons/`).test(requestUrl);
const otherEras = /\/assets\/themes\/(?:aqua|snow-leopard|yosemite|liquid-glass)\/icons\/|\/assets\/themes\/platinum\/icons\/.*\.png/;
try {
  const context = await browser.newContext({ viewport: { width: 1400, height: 950 } });
  const page = await context.newPage();
  const requests = [];
  page.on("request", (request) => requests.push(request.url()));
  await page.goto(`${url}/`, { waitUntil: "domcontentloaded", timeout: 120000 });
  await page.waitForFunction(() => document.body.dataset.appReady === "ready", undefined, { timeout: 120000 });
  const theme = await page.evaluate(() => window.AISystem6Theme.getCurrentTheme());
  const bootIcons = requests.filter((requestUrl) => otherEras.test(requestUrl));
  if (theme !== "classic") failures.push(`a fresh desk should boot Classic, booted ${theme}`);
  else if (bootIcons.length) failures.push(`a Classic boot fetched ${bootIcons.length} other-era icon(s), e.g. ${bootIcons.slice(0, 3).join(", ")}`);
  else console.log(`OK  boot-icon-download: a Classic boot fetches no other era's icons (${requests.length} requests)`);

  for (const [era, group] of [["aqua", "sys-icon-aqua"], ["liquid-glass", "sys-icon-liquid"]]) {
    const before = requests.length;
    await page.evaluate((id) => window.AISystem6Theme.applyTheme(id), era);
    await page.waitForFunction((id) => window.AISystem6Theme.getCurrentTheme() === id, era, { timeout: 30000 });
    await page.waitForTimeout(1200);
    const fetched = requests.slice(before).filter(eraIcon(era)).length;
    const shown = await page.evaluate((name) => {
      const images = [...document.querySelectorAll(`.desktop-icon .${name} image`)];
      return { total: images.length, withHref: images.filter((image) => image.getAttribute("href")).length };
    }, group);
    if (!fetched || !shown.total || shown.withHref !== shown.total) {
      failures.push(`after switching to ${era}: ${fetched} ${era} icon request(s); desktop icons with an href ${shown.withHref}/${shown.total}`);
    } else {
      console.log(`OK  boot-icon-download: switching to ${era} fetches its icons (${fetched}) and every desktop icon shows one (${shown.withHref}/${shown.total})`);
    }
  }
  await context.close();
} catch (error) {
  failures.push(String(error?.stack || error));
} finally {
  await browser.close();
  await stopProcess(server);
}
for (const failure of failures) console.error(`NO  boot-icon-download: ${failure}`);
process.exit(failures.length ? 1 : 0);
