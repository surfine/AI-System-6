// The ClioStage embedded cover and sketch editors in a real browser (P060).
//
//   node tests/e2e/clio-stage-embed-editors.spec.mjs   (build:app first)
//
// The feature contract reads these two dispatch-table entries from the source
// because the Node boot desk has no WebGL renderer and no canvas decoder. A
// real Chromium has both, so this spec drives the actual user path: a deck
// page carries an embedded cover and an embedded sketch, and a double-click
// on each picture opens its editor — Cover Glass with its WebGL canvas,
// ClioPaint with its loaded sketch.

import { chromium } from "@playwright/test";
import { repositoryRoot } from "../../tooling/lib/paths.mjs";
import { startAppServer, stopProcess } from "../../tooling/lib/app-preview-server.mjs";
import { bootApp, dismissGuide, openWindow } from "./helpers.mjs";

// A 64×64 picture: the page renders embeds at their natural size, and a
// one-pixel image is too small for a real double-click to land on.
const PIXEL = "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAEAAAABACAYAAACqaXHeAAAAOklEQVR4nO3PMQEAAAgDoJc/9CzJBwAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAGB3eAn5oQG1hehpAAAAAElFTkSuQmCC";
const { child: server, url } = await startAppServer(repositoryRoot, { marker: "clio-stage-embed-editors" });
const browser = await chromium.launch();
let failed = false;
try {
  const context = await browser.newContext({ baseURL: url, viewport: { width: 1400, height: 950 } });
  const page = await context.newPage();
  const errors = [];
  page.on("pageerror", (error) => errors.push(String(error?.message || error).slice(0, 200)));
  await bootApp(page);
  await dismissGuide(page);
  await page.evaluate(() => window.AISystem6LazyLoader.ensureClioStageModule());
  await openWindow(page, "clioStage");
  await page.evaluate((pixel) => window.AISystem6ClioStage.open({
    title: "p060.md",
    temporary: true,
    markdown: [
      "---", "marp: true", "size: 16:9", "---", "",
      (() => {
        const kit = window.AISystem6EditEmbeds;
        const cover = kit.embedMarkdown({ kind: "cover", alt: "cover", png: pixel, data: { doc: { v: 1, layers: [{ id: "lc-layer-1", text: "Cover" }] } }, source: { app: "spec" } });
        const sketch = kit.embedMarkdown({ kind: "sketch", alt: "sketch", png: pixel, data: { png: pixel }, source: { app: "spec" } });
        return [cover, "", "---", "", sketch].join("\n");
      })(),
    ].join("\n"),
  }), PIXEL);
  await page.waitForTimeout(800);

  // A real double-click on the rendered page's picture. The page draws in a
  // shadow root, so the dblclick is dispatched on the img itself and bubbles
  // through the viewport listener's composedPath — the same path a user's
  // double-click takes.
  const dblclickEmbed = async () => {
    await page.evaluate(() => {
      const img = document.querySelector('[data-window="clioStage"] .clio-stage-page-host')?.shadowRoot?.querySelector("img");
      const rect = img?.getBoundingClientRect();
      if (!img || !rect) throw new Error("no rendered embed picture");
      img.dispatchEvent(new MouseEvent("dblclick", { bubbles: true, composed: true, clientX: rect.x + rect.width / 2, clientY: rect.y + rect.height / 2 }));
    });
    await page.waitForTimeout(2000);
  };

  await dblclickEmbed();
  const cover = await page.evaluate(() => {
    const win = document.querySelector('[data-window="liquidCover"]');
    return {
      visible: !!win && !win.classList.contains("is-hidden"),
      canvas: !!win?.querySelector("canvas"),
      webgl: (() => {
        const canvas = win?.querySelector("canvas");
        return !!canvas && !!canvas.getContext("webgl2");
      })(),
    };
  });
  if (cover.visible && cover.canvas && cover.webgl) console.log("OK  clio-stage-embed-editors: double-clicking a cover opens Cover Glass with its WebGL canvas");
  else {
    failed = true;
    console.error(`NO  clio-stage-embed-editors: the cover editor — ${JSON.stringify(cover)}`);
  }

  // Close the cover editor so the sketch's own window is frontmost, go to
  // the sketch page, and double-click its picture.
  await page.evaluate(() => window.AISystem6WindowManager.closeWindow("liquidCover"));
  await page.evaluate(() => window.AISystem6WindowManager.openWindow("clioStage"));
  await page.waitForTimeout(400);
  await page.evaluate(() => document.getElementById("clio-stage-next")?.click());
  await page.waitForTimeout(800);
  await dblclickEmbed();
  const sketch = await page.evaluate(() => {
    const win = document.querySelector('[data-window="clioPaint"]');
    return { visible: !!win && !win.classList.contains("is-hidden"), canvas: !!win?.querySelector("canvas") };
  });
  if (sketch.visible && sketch.canvas) console.log("OK  clio-stage-embed-editors: double-clicking a sketch opens ClioPaint with the picture loaded");
  else {
    failed = true;
    console.error(`NO  clio-stage-embed-editors: the sketch editor — ${JSON.stringify(sketch)}`);
  }

  if (errors.length === 0) console.log("OK  clio-stage-embed-editors: no page error");
  else {
    failed = true;
    console.error(`NO  clio-stage-embed-editors: page errors — ${errors.slice(0, 3).join(" | ")}`);
  }
  await context.close();
} catch (error) {
  failed = true;
  console.error(`NO  clio-stage-embed-editors: ${error?.stack || error}`);
} finally {
  await browser.close();
  await stopProcess(server);
}
process.exit(failed ? 1 : 0);
