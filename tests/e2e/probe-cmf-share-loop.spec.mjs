// Does a CMF Studio outfit travel from one person to another through the desk?
//
//   node tests/e2e/probe-cmf-share-loop.spec.mjs [evidence-dir]
//   node tests/e2e/probe-cmf-share-loop.spec.mjs --pages [evidence-dir]
//
// Without --pages the desk runs on the Node server, which has no share
// service: Share must keep the long link and say nothing about it. With
// --pages the desk runs as the Pages project does (`wrangler pages dev
// dist/pages-static`, so build it first with `npm run build:pages-static`),
// with the share Functions and a local Miniflare R2 bucket: Share must answer
// a short link, the link's preview page must carry the card that was
// uploaded, and opening it must land on the same outfit.
//
// The whole loop on a local desk, two browser profiles that share nothing:
//
//   1. The maker opens the studio from a desk link, dresses an iPhone 18 Pro
//      (a back-glass finish, a Silicone case, a FineWoven wallet), turns to a
//      named view, opens Share, copies the link and saves the card.
//   2. A friend who has their own saved iPhone 18 Pro outfit opens that link
//      in a fresh profile: the desk boots, the studio opens on exactly that
//      outfit and view, read-only, with nothing of theirs overwritten.
//   3. The friend remixes it: the studio asks before replacing their own
//      outfit, then makes the shared one theirs (it survives a reload), and
//      saves a card of it.
//
// Screenshots and both cards land in the evidence directory
// (default test-results/cmf-share-loop/).

import { spawn } from "node:child_process";
import { mkdirSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { chromium } from "@playwright/test";
import { repositoryRoot } from "../../tooling/lib/paths.mjs";
import { startAppServer, stopProcess } from "../../tooling/lib/app-preview-server.mjs";
import { dismissGuide } from "./helpers.mjs";

const pages = process.argv.includes("--pages");
const evidence =
  process.argv.slice(2).find((arg) => !arg.startsWith("--")) ||
  join(repositoryRoot, "test-results", pages ? "cmf-share-loop-pages" : "cmf-share-loop");
mkdirSync(evidence, { recursive: true });
// Software WebGL on a busy machine: the 18 Pro takes a while to parse and paint.
const LOAD = 180_000;

const failures = [];
const check = (condition, message) => {
  console.log(`${condition ? "OK  " : "NO  "} ${message}`);
  if (!condition) failures.push(message);
};

/** The desk as the Pages project serves it, with a local R2 bucket that starts empty. */
async function startPagesDev() {
  const port = 8700 + Math.floor(Math.random() * 200);
  const state = mkdtempSync(join(tmpdir(), "cmf-share-r2-"));
  const child = spawn(
    "npx",
    ["wrangler", "pages", "dev", "dist/pages-static", "--port", String(port), "--ip", "127.0.0.1", "--persist-to", state],
    { cwd: repositoryRoot, stdio: ["ignore", "pipe", "pipe"], env: { ...process.env, NO_COLOR: "1" } },
  );
  let output = "";
  child.stdout.on("data", (chunk) => { output += chunk; });
  child.stderr.on("data", (chunk) => { output += chunk; });
  const url = `http://127.0.0.1:${port}`;
  for (let attempt = 0; attempt < 120; attempt += 1) {
    try {
      if ((await fetch(`${url}/api/version`)).ok) return { child, url };
    } catch {}
    await new Promise((resolve) => setTimeout(resolve, 1000));
  }
  child.kill("SIGTERM");
  throw new Error(`wrangler pages dev did not start:\n${output}`);
}

const { child: server, url: baseURL } = pages ? await startPagesDev() : await startAppServer(repositoryRoot);
const browser = await chromium.launch({ args: ["--use-angle=swiftshader", "--enable-unsafe-swiftshader"] });

async function profile() {
  const context = await browser.newContext({
    baseURL,
    locale: "en-US",
    viewport: { width: 1440, height: 1000 },
    acceptDownloads: true,
  });
  await context.grantPermissions(["clipboard-read", "clipboard-write"], { origin: baseURL });
  const page = await context.newPage();
  // A click waits on a frame whose main thread is busy parsing a USD model.
  page.setDefaultTimeout(90_000);
  page.on("pageerror", (error) => console.log(`page error: ${error.message}`));
  return { context, page };
}

/** Boots the desk at a URL and answers the studio's frame. */
async function openStudio(page, url) {
  await page.goto(url, { waitUntil: "domcontentloaded", timeout: 60_000 });
  await page.waitForFunction(() => document.body.dataset.appReady === "ready", undefined, { timeout: 90_000 });
  await dismissGuide(page);
  await page.waitForSelector('[data-window="cmfStudio"] iframe', { timeout: 60_000 });
  const studio = page.frameLocator('[data-window="cmfStudio"] iframe');
  await studio.locator("[data-cmf-model]").waitFor({ timeout: 60_000 });
  return studio;
}

async function maker_wait(field) {
  for (let attempt = 0; attempt < 40; attempt += 1) {
    if (/\/s\/[A-Za-z0-9_-]+$/.test(await field.inputValue())) return;
    await new Promise((resolve) => setTimeout(resolve, 250));
  }
  check(false, `the short link arrived (field still shows ${await field.inputValue()})`);
}

/** The device pill opens the device sheet; a card chooses the device. */
async function chooseDevice(studio, id) {
  await studio.locator("[data-cmf-model]").click();
  await studio.locator(`[data-cmf-device="${id}"]`).click();
}

/** The model is on screen: Share only enables once it is. */
const modelReady = (studio) => studio.locator("[data-cmf-share]:not([disabled])").waitFor({ timeout: LOAD });

async function saveCard(page, studio, name) {
  await studio.locator("[data-cmf-share]").click();
  const card = studio.locator("[data-cmf-card]");
  await card.waitFor({ timeout: LOAD });
  // The frame's CSP keeps fetch() off blob: URLs; the decoded image redraws losslessly.
  const dataUrl = await card.evaluate(async (img) => {
    await img.decode();
    const canvas = document.createElement("canvas");
    canvas.width = img.naturalWidth;
    canvas.height = img.naturalHeight;
    canvas.getContext("2d").drawImage(img, 0, 0);
    return canvas.toDataURL("image/png");
  });
  writeFileSync(join(evidence, `${name}-card.png`), Buffer.from(dataUrl.split(",")[1], "base64"));
  const linkField = studio.locator("[data-cmf-share-link]");
  if (pages) {
    // The short link replaces the long one once the service has the card.
    await maker_wait(linkField);
  } else {
    // No service on the Node server: past the client's 3 s wait the long link stays, and no error is shown.
    await page.waitForTimeout(4000);
    check(/[?&]outfit=/.test(await linkField.inputValue()), `${name}: without a share service the long link stays`);
    check(!/fail|error|could not/i.test(await studio.locator("[data-cmf-status]").innerText()), `${name}: and the fallback says nothing`);
  }
  const size = await card.evaluate((img) => [img.naturalWidth, img.naturalHeight]);
  check(size[0] === 1080 && size[1] === 1350, `${name}: the card is 1080×1350 (${size.join("×")})`);
  const download = page.waitForEvent("download", { timeout: 30_000 });
  await studio.locator("[data-cmf-share-save]").click();
  const file = await download;
  check(/-outfit\.png$/.test(file.suggestedFilename()), `${name}: Save Card hands the desk a PNG (${file.suggestedFilename()})`);
  return studio.locator("[data-cmf-share-link]").inputValue();
}

let link = "";
try {
  // ---- 1. the maker --------------------------------------------------------
  const maker = await profile();
  const studioA = await openStudio(maker.page, "/?launch=cmf-studio");
  await modelReady(studioA);
  await chooseDevice(studioA, "iphone-18-pro");
  await modelReady(studioA);
  await studioA.locator('[data-cmf-part-row="backGlass"]').click();
  await studioA.locator('[data-cmf-color="glacier18Pro"]').click();
  await studioA.locator('[data-cmf-case="silicone-case-18-pro/crispBlue"]').click();
  await studioA.locator('[data-cmf-wallet="navy"]').click();
  await studioA.locator('[data-cmf-view="03-rear-hero"]').click();
  await maker.page.waitForTimeout(1500);
  link = await saveCard(maker.page, studioA, "maker");
  await studioA.locator("[data-cmf-share-copy]").click();
  const copied = await maker.page.evaluate(() => navigator.clipboard.readText());
  check(copied === link, "Copy Link puts the link on the clipboard");
  const path = link.replace(/^https?:\/\/[^/]+/, "");
  console.log(`link length on system6.aaronlau.me: ${`https://system6.aaronlau.me${path}`.length} characters`);
  if (pages) {
    check(/^http:\/\/127\.0\.0\.1:\d+\/s\/[A-Za-z0-9_-]{8}$/.test(link), `Share answers a short link: ${link}`);
    // What a chat app's crawler sees: no redirect followed, the preview page itself.
    const preview = await fetch(link, { redirect: "manual", headers: { "User-Agent": "facebookexternalhit/1.1" } });
    const html = await preview.text();
    writeFileSync(join(evidence, "short-link-preview.html"), html);
    const image = /<meta property="og:image" content="([^"]+)">/.exec(html)?.[1] || "";
    check(preview.status === 200 && image === `${link}.png`, `the preview page's og:image is that outfit's card (${image})`);
    check(/<meta property="og:title" content="iPhone 18 Pro[^"]*">/.test(html), `og:title names the outfit: ${/og:title" content="([^"]+)"/.exec(html)?.[1]}`);
    const served = Buffer.from(await (await fetch(image)).arrayBuffer());
    const drawn = readFileSync(join(evidence, "maker-card.png"));
    check(served.length > 100_000 && served.subarray(16, 24).equals(drawn.subarray(16, 24)), `the stored card is the 1080×1350 card the maker saw (${served.length} bytes)`);
    writeFileSync(join(evidence, "stored-card.png"), served);
    check(/http-equiv="refresh" content="0; url=http:\/\/127\.0\.0\.1:\d+\/\?launch=cmf-studio&amp;outfit=[A-Za-z0-9_-]+"/.test(html), "and it sends people on to the desk with the full outfit");
  } else {
    check(/^http:\/\/127\.0\.0\.1:\d+\/\?launch=cmf-studio&outfit=[A-Za-z0-9_-]+$/.test(link), `the link is the desk's own launch link: ${link}`);
  }
  await maker.page.screenshot({ path: join(evidence, "maker-share-sheet.png") });
  await studioA.locator("[data-cmf-share-close]").click();
  await maker.context.close();

  // ---- 2a. a visitor who has never opened the studio ------------------------
  const stranger = await profile();
  const studioC = await openStudio(stranger.page, path);
  if (pages) check(/\?launch=cmf-studio&outfit=/.test(stranger.page.url()), `the short link landed on the desk's outfit link (${stranger.page.url()})`);
  await studioC.locator("[data-cmf-shared]").waitFor({ timeout: 60_000 });
  await modelReady(studioC);
  check((await studioC.locator('[data-cmf-wallet="navy"]').getAttribute("aria-pressed")) === "true", "a fresh profile opens the link on the outfit too");
  await studioC.locator("[data-cmf-remix]").click();
  await studioC.locator("[data-cmf-shared]").waitFor({ state: "detached", timeout: 10_000 });
  check(true, "with nothing of their own to replace, remix asks nothing");
  await stranger.context.close();

  // ---- 2b. the friend, who has an outfit of their own -----------------------
  const friend = await profile();
  const own = await openStudio(friend.page, "/?launch=cmf-studio");
  await modelReady(own);
  await chooseDevice(own, "iphone-18-pro");
  await modelReady(own);
  await own.locator('[data-cmf-color="black18Pro"]').click(); // their frame: Black
  await friend.page.waitForTimeout(800);

  const studioB = await openStudio(friend.page, path);
  await studioB.locator("[data-cmf-shared]").waitFor({ timeout: 60_000 });
  await modelReady(studioB);
  await friend.page.waitForTimeout(1500);
  check((await studioB.locator("[data-cmf-model]").getAttribute("data-cmf-model")) === "iphone-18-pro", "the link opens the iPhone 18 Pro");
  check((await studioB.locator('[data-cmf-case="silicone-case-18-pro/crispBlue"]').getAttribute("aria-pressed")) === "true", "with the Silicone case on, in Crisp Blue");
  check((await studioB.locator('[data-cmf-wallet="navy"]').getAttribute("aria-pressed")) === "true", "with the Navy wallet");
  check((await studioB.locator('[data-cmf-view="03-rear-hero"]').getAttribute("aria-pressed")) === "true", "on the maker's view");
  check(/Glacier/.test(await studioB.locator('[data-cmf-part-row="backGlass"]').innerText()), "the back glass in Glacier");
  check(/Silver/.test(await studioB.locator('[data-cmf-part-row="frame"]').innerText()), "the frame in the maker's Silver, not the friend's Black");
  check(await studioB.locator('[data-cmf-color="black18Pro"]').isDisabled(), "read-only: the palette is off until remixed");
  await friend.page.screenshot({ path: join(evidence, "friend-opened-link.png") });

  // ---- 3. remix ---------------------------------------------------------------
  await studioB.locator("[data-cmf-remix]").click();
  await studioB.locator("[data-cmf-remix-replace]").waitFor({ timeout: 10_000 });
  check(/replaces your saved/i.test(await studioB.locator("[data-cmf-shared]").innerText()), "remix asks before replacing the friend's own outfit");
  await friend.page.screenshot({ path: join(evidence, "friend-remix-confirm.png") });
  await studioB.locator("[data-cmf-remix-replace]").click();
  await studioB.locator("[data-cmf-shared]").waitFor({ state: "detached", timeout: 10_000 });
  check(!(await studioB.locator('[data-cmf-color="black18Pro"]').isDisabled()), "after the remix the outfit is editable");
  await studioB.locator('[data-cmf-color="burgundy18Pro"]').click(); // their own change to the frame
  await friend.page.waitForTimeout(800);
  await friend.page.screenshot({ path: join(evidence, "friend-remixed.png") });
  await saveCard(friend.page, studioB, "friend");
  await studioB.locator("[data-cmf-share-close]").click();

  const reopened = await openStudio(friend.page, "/?launch=cmf-studio");
  await modelReady(reopened);
  check((await reopened.locator('[data-cmf-case="silicone-case-18-pro/crispBlue"]').getAttribute("aria-pressed")) === "true", "the remix is the friend's saved outfit after a reload");
  check(/Burgundy/.test(await reopened.locator('[data-cmf-part-row="frame"]').innerText()), "with the friend's own change kept");
  await friend.context.close();
} catch (error) {
  failures.push(String(error?.stack || error));
  console.log(`NO   ${error?.message || error}`);
} finally {
  await browser.close();
  if (pages) {
    server.kill("SIGTERM");
    // npx leaves wrangler's workerd behind on some machines.
    spawn("pkill", ["-f", "wrangler pages dev dist/pages-static"]);
  } else {
    await stopProcess(server);
  }
}

console.log(`evidence: ${evidence}`);
if (failures.length) {
  console.log(`\n${failures.length} failure(s)`);
  process.exit(1);
}
console.log("\nOK  cmf share loop");
