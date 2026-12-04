// Service Worker & offline boot e2e (DESK-TS-PREACT-MIGRATION-2026-12-02 M5).
//
//   node tests/e2e/sw-offline-boot.spec.mjs
//
// Boots the real app with its Vite chunks and service worker, waits until the
// worker controls the page, switches the browser context offline, reloads, and
// asserts a cold offline start still reaches appReady === "ready" with 0 page
// errors.

import { chromium } from "@playwright/test";
import { bootApp, repoRoot } from "./helpers.mjs";
import { startAppServer } from "../../tooling/lib/app-preview-server.mjs";

function assert(condition, message) {
  if (!condition) throw new Error(message);
}

const { child: server, url } = await startAppServer(repoRoot, { marker: "sw-offline-boot" });
const browser = await chromium.launch();

try {
  const context = await browser.newContext({ baseURL: url, viewport: { width: 1280, height: 860 } });
  const page = await context.newPage();
  const pageErrors = [];
  page.on("pageerror", (err) => pageErrors.push(String(err?.message || err)));

  // First visit registers /sw.js?v=<build> and populates the shell + boot-lazy caches.
  await bootApp(page);
  const swReady = await page.evaluate(async () => {
    if (!("serviceWorker" in navigator)) return { supported: false };
    const reg = await navigator.serviceWorker.ready;
    return { supported: true, active: Boolean(reg.active), scope: reg.scope };
  });
  assert(swReady.supported && swReady.active, `service worker did not activate: ${JSON.stringify(swReady)}`);
  console.log("OK  sw-offline-boot: service worker activated");

  // Reload once online so the active worker controls the client.
  await page.reload();
  await page.waitForFunction(() => document.body.dataset.appReady === "ready", undefined, { timeout: 45_000 });
  const controlled = await page.evaluate(async () => {
    const keys = await caches.keys();
    return {
      hasController: Boolean(navigator.serviceWorker.controller),
      caches: keys,
    };
  });
  assert(controlled.hasController, "reloaded page is not controlled by the service worker");
  assert(controlled.caches.some((k) => k.startsWith("ais6-shell-")), `missing shell cache: ${JSON.stringify(controlled.caches)}`);
  console.log("OK  sw-offline-boot: page controlled and shell cache populated");

  // Cut the network and reload: the desk must still boot to appReady === "ready".
  await context.setOffline(true);
  await page.reload({ waitUntil: "domcontentloaded" });
  await page.waitForFunction(() => document.body.dataset.appReady === "ready", undefined, { timeout: 45_000 });
  const offlineState = await page.evaluate(() => ({
    ready: document.body.dataset.appReady,
    finderVisible: Boolean(document.querySelector('[data-window="finder"]:not(.is-hidden)')),
    menuBarPresent: Boolean(document.querySelector("header.menu-bar")),
  }));
  assert(offlineState.ready === "ready", `offline boot did not reach ready: ${JSON.stringify(offlineState)}`);
  assert(offlineState.menuBarPresent, "offline boot missing menu bar");
  assert(pageErrors.length === 0, `offline boot had page errors: ${pageErrors.join(" | ")}`);
  console.log("OK  sw-offline-boot: offline cold reload reached appReady=ready with 0 page errors");

  await context.close();
} finally {
  await browser.close();
  server.kill();
}
