// What the Node page world cannot run, in a real Chromium: a pinned sticky dragged by its bar, and
// Cover Glass's WebGL life (suspend, dispose, the cover sent to ClioStage). These replace source-reading
// pins in tests/features (stickies, application-lifecycle, edit-kernel).
//
//   node tests/e2e/lane1-tail-stickies-cover.spec.mjs     (needs `npm run build:app` first)

import { spawnSync } from "node:child_process";
import { mkdtempSync, rmSync, statSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { chromium } from "@playwright/test";
import { repositoryRoot } from "../../tooling/lib/paths.mjs";
import { startAppServer, stopProcess } from "../../tooling/lib/app-preview-server.mjs";
import { dismissGuide } from "./helpers.mjs";

// helpers.bootApp with room for a loaded machine: the boot sequence, not the load, is what is awaited.
const bootApp = async (page) => {
  await page.goto("/");
  await page.waitForFunction(() => document.body.dataset.appReady === "ready", undefined, { timeout: 240_000 });
};

const failures = [];
const check = (ok, message, detail = "") => {
  if (ok) console.log(`OK  lane1-tail-e2e: ${message}${process.env.LANE1_E2E_VERBOSE && detail ? ` -- ${detail}` : ""}`);
  else {
    failures.push(message);
    console.error(`NO  lane1-tail-e2e: ${message}${detail ? ` -- ${detail}` : ""}`);
  }
};

const { child: server, url: baseURL } = await startAppServer(repositoryRoot, { marker: "lane1-tail-e2e" });
const browser = await chromium.launch({ args: ["--use-gl=angle", "--use-angle=swiftshader", "--enable-unsafe-swiftshader", "--ignore-gpu-blocklist"] });
try {
  // ---------------------------------------------------------------------------
  // Stickies: dragging keeps the grab offset, 1:1 with the pointer
  // ---------------------------------------------------------------------------
  {
    const context = await browser.newContext({ baseURL, viewport: { width: 1280, height: 800 } });
    context.setDefaultNavigationTimeout(120_000);
    context.setDefaultTimeout(60_000);
    const page = await context.newPage();
    await bootApp(page);
    await dismissGuide(page);
    // A bare desk: windows sit over a pinned sticky, and the grab has to land on its bar.
    await page.evaluate(async () => {
      for (const win of [...document.querySelectorAll(".window:not(.is-hidden)")]) await window.AISystem6WindowManager.closeWindow(win.dataset.window, true);
    });
    await page.evaluate(async () => {
      await window.AISystem6LazyLoader.ensureTodoDaModule();
      window.AISystem6Stickies.add({ text: "drag me" });
      await window.AISystem6Stickies.open("notes");
      document.activeElement?.blur?.();
      await window.AISystem6Runtime.dispatchCommand("stickies-pin");
      // The first pin lands under the desk's own chrome; put it on open desktop.
      const pinned = deskStickies.find((sticky) => sticky.pin);
      pinned.pin.x = 60;
      pinned.pin.y = 560;
      renderDeskStickies();
    });
    const bar = page.locator(".desk-sticky .desk-sticky-bar").first();
    await bar.waitFor({ state: "visible", timeout: 60_000 });
    const before = await page.locator(".desk-sticky").first().boundingBox();
    const grab = { x: 60, y: 9 };
    const covered = await page.evaluate(([x, y]) => document.elementFromPoint(x, y)?.className || "", [before.x + grab.x, before.y + grab.y]);
    check(/desk-sticky/.test(covered), "the bar of a pinned sticky is on top at the point the writer grabs", covered);
    await page.mouse.move(before.x + grab.x, before.y + grab.y);
    await page.mouse.down();
    await page.mouse.move(before.x + grab.x + 60, before.y + grab.y - 40, { steps: 6 });
    await page.mouse.move(before.x + grab.x + 140, before.y + grab.y - 90, { steps: 6 });
    const during = await page.locator(".desk-sticky").first().boundingBox();
    await page.mouse.up();
    const pointer = { x: before.x + grab.x + 140, y: before.y + grab.y - 90 };
    check(
      Math.abs(pointer.x - during.x - grab.x) <= 1 && Math.abs(pointer.y - during.y - grab.y) <= 1,
      "a dragged sticky keeps the grab offset: the point of the bar the writer took hold of stays under the pointer",
      JSON.stringify({ before, during, pointer }),
    );
    const kept = await page.evaluate(() => deskStickies.find((sticky) => sticky.pin)?.pin);
    check(kept && Math.abs(kept.x - during.x) <= 1 && Math.abs(kept.y - during.y) <= 1, "and the pin stores the place it was dropped", JSON.stringify(kept));
    await context.close();
  }

  // ---------------------------------------------------------------------------
  // Cover Glass: lifecycle and the round trip to ClioStage
  // ---------------------------------------------------------------------------
  const dir = mkdtempSync(join(tmpdir(), "lane1-cover-"));
  try {
    const context = await browser.newContext({ baseURL, viewport: { width: 1500, height: 950 }, acceptDownloads: true });
    context.setDefaultNavigationTimeout(120_000);
    context.setDefaultTimeout(60_000);
    const page = await context.newPage();
    const errors = [];
    page.on("pageerror", (error) => errors.push(String(error?.message || error)));
    await bootApp(page);
    await dismissGuide(page);

    // The cover is sent to ClioStage as an editable copy, and saved first.
    await page.evaluate(async () => {
      await window.AISystem6WindowManager.openWindow("liquidCover");
    });
    await page.waitForFunction(() => document.querySelectorAll("#lc-preset-row [data-preset-key]").length > 0, undefined, { timeout: 120_000 });
    await page.waitForFunction(() => document.querySelector("#lc-preset-row .is-rendered"), undefined, { timeout: 120_000 }).catch(() => {});
    await page.evaluate(async () => {
      await window.AISystem6WindowManager.openWindow("liquidCover");
    });
    await page.waitForFunction(() => document.querySelectorAll("#lc-preset-row [data-preset-key]").length > 0, undefined, { timeout: 120_000 });
    const sentCover = await page.evaluate(async () => {
      const coversBefore = chatFiles.filter((file) => file.artifactKind === "cover").length;
      const sent = await window.AISystem6LiquidCover.sendToStage();
      const markdown = window.AISystem6ClioStage?.auditContext().state.source.markdown || "";
      const embed = window.AISystem6EditEmbeds.parseEmbeds(markdown)[0];
      const saved = chatFiles.find((file) => file.id === embed?.source?.fileId);
      return {
        sent,
        coversBefore,
        coversAfter: chatFiles.filter((file) => file.artifactKind === "cover").length,
        kind: embed?.kind,
        app: embed?.source?.app,
        savedKind: saved?.artifactKind,
        docVersion: embed?.data?.doc?.v,
        picture: /^data:image\/png/.test(markdown.match(/\(data:image\/png[^)]{0,20}/)?.[0]?.slice(1) || ""),
        embeds: window.AISystem6EditEmbeds.parseEmbeds(markdown).length,
      };
    });
    check(
      sentCover.sent === true && sentCover.embeds === 1 && sentCover.kind === "cover" && sentCover.app === "liquidCover" && sentCover.docVersion >= 1,
      "Cover Glass sends a cover as an editable copy: one cover embed on the slide, pointing back at Cover Glass",
      JSON.stringify(sentCover),
    );
    check(sentCover.coversBefore === 0 && sentCover.coversAfter === 1 && sentCover.savedKind === "cover", "and saves it first, so the pictures the copy points at are kept: the embed's original is the saved cover file", JSON.stringify(sentCover));

    // A short clip, made at test time: Preview and Export Video are live only once a clip is loaded.
    const clip = join(dir, "clip.webm");
    const made = spawnSync("ffmpeg", ["-y", "-v", "error", "-f", "lavfi", "-i", "color=c=0x00aa44:s=320x180:r=30:d=3,drawbox=x='t*80':y=60:w=40:h=40:color=white:t=fill", "-c:v", "libvpx", "-b:v", "300k", "-an", clip]);
    check(made.status === 0 && statSync(clip).size > 1000, "ffmpeg makes the 3 second test clip at test time (nothing is committed)", String(made.stderr || ""));
    if (made.status === 0) {
      await page.evaluate(async () => {
        await window.AISystem6WindowManager.openWindow("liquidCover");
      });
      await page.setInputFiles("#lc-motion-input", clip);
      await page.waitForFunction(() => /Motion video loaded/.test(document.getElementById("lc-ai-status").textContent), undefined, { timeout: 120_000 });
      await page.waitForFunction(() => !document.getElementById("lc-motion-preview").disabled, undefined, { timeout: 60_000 });

      // Motion preview: suspending stops it; resuming does not start it again behind the writer's back.
      const preview = await page.evaluate(async () => {
        const button = document.getElementById("lc-motion-preview");
        button.click();
        await new Promise((resolve) => setTimeout(resolve, 200));
        const running = button.getAttribute("aria-pressed");
        await window.AISystem6ApplicationRegistry.suspendApplication("liquidCover", "background");
        const suspended = button.getAttribute("aria-pressed");
        await window.AISystem6ApplicationRegistry.resumeApplication("liquidCover", "foreground");
        await new Promise((resolve) => setTimeout(resolve, 200));
        const resumed = button.getAttribute("aria-pressed");
        return { running, suspended, resumed };
      });
      check(preview.running === "true" && preview.suspended === "false" && preview.resumed === "false", "Cover Glass stops the motion preview loop when the desk suspends it, and a resume does not silently replay it", JSON.stringify(preview));

      // An export in progress is never interrupted by a suspend.
      await page.evaluate(() => {
        window.__pauses = 0;
        const realPause = HTMLMediaElement.prototype.pause;
        HTMLMediaElement.prototype.pause = function pause(...args) { window.__pauses += 1; return realPause.apply(this, args); };
      });
      const exported = page.waitForEvent("download", { timeout: 240_000 });
      await page.evaluate(() => { window.AISystem6LiquidCover.runMenuCommand("export-video"); });
      await page.waitForFunction(() => document.getElementById("lc-motion-export").getAttribute("aria-busy") === "true", undefined, { timeout: 60_000 });
      await page.waitForTimeout(600);
      const during = await page.evaluate(async () => {
        const before = window.__pauses;
        await window.AISystem6ApplicationRegistry.suspendApplication("liquidCover", "background");
        return { pausedBySuspend: window.__pauses - before, stillBusy: document.getElementById("lc-motion-export").getAttribute("aria-busy") === "true" };
      });
      check(during.pausedBySuspend === 0 && during.stillBusy === true, "a suspend while a video export is recording leaves the clip playing and the export running", JSON.stringify(during));
      const download = await exported.catch(() => null);
      const finished = await page.evaluate(() => ({ busy: document.getElementById("lc-motion-export").getAttribute("aria-busy"), status: document.getElementById("lc-ai-status").textContent }));
      check(!!download && /^liquid-glass-intro-1280x720\.(webm|mp4)$/.test(download.suggestedFilename()), "and the export finishes and delivers its file", `${download ? download.suggestedFilename() : "no download"} ${JSON.stringify(finished)}`);
      await page.evaluate(() => window.AISystem6ApplicationRegistry.resumeApplication("liquidCover", "foreground"));
    }

    // Dispose gives the GPU context back.
    const disposed = await page.evaluate(async () => {
      const gl = document.getElementById("lc-canvas").getContext("webgl2");
      const lostBefore = gl.isContextLost();
      await window.AISystem6ApplicationRegistry.disposeApplication("liquidCover", "closed");
      await new Promise((resolve) => setTimeout(resolve, 100));
      return { lostBefore, lostAfter: gl.isContextLost() };
    });
    check(disposed.lostBefore === false && disposed.lostAfter === true, "disposing Cover Glass gives the GPU context back", JSON.stringify(disposed));
    check(errors.length === 0, "no page error along the way", errors.join(" | "));
    await context.close();
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
} finally {
  await browser.close();
  stopProcess(server);
}

if (failures.length) {
  console.error(`\nlane1-tail-stickies-cover e2e failed: ${failures.length} issue(s).`);
  process.exit(1);
}
console.log("\nlane1-tail-stickies-cover e2e passed.");
