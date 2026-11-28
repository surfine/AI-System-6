// ClioStage's ask bar in a real browser: a deck opened through
// AISystem6ClioStage.open() makes the bar usable at once, without waiting for
// some other code path to run the menu pass.
//
//   node tests/e2e/clio-stage-ask-bar.spec.mjs
//
// The Feature contract cannot see this: its harness calls updateMenuState()
// before every ask-bar assertion, which is exactly the refresh that was missing.

import { chromium } from "@playwright/test";
import { repositoryRoot } from "../../tooling/lib/paths.mjs";
import { startAppServer, stopProcess } from "../../tooling/lib/app-preview-server.mjs";
import { DESK_DECK } from "../helpers/clio-stage-desk.mjs";
import { bootApp, dismissGuide } from "./helpers.mjs";

const failures = [];
const check = (ok, message, detail = "") => {
  if (ok) console.log(`OK  clio-stage-ask-bar: ${message}`);
  else {
    failures.push(message);
    console.error(`NO  clio-stage-ask-bar: ${message}${detail ? ` -- ${detail}` : ""}`);
  }
};

const { child: server, url: baseURL } = await startAppServer(repositoryRoot, { marker: "clio-stage-ask-bar" });
const browser = await chromium.launch();
try {
  const context = await browser.newContext({ baseURL, viewport: { width: 1280, height: 900 } });
  const page = await context.newPage();
  const errors = [];
  page.on("pageerror", (error) => errors.push(String(error?.message || error)));
  await bootApp(page);
  await dismissGuide(page);
  await page.evaluate(() => window.AISystem6LazyLoader.ensureClioStageModule());
  const opened = await page.evaluate((markdown) => window.AISystem6ClioStage.open({ markdown, title: "deck.md", temporary: true }), DESK_DECK);
  check(opened === true, "(setup) the deck opens");
  // No menu pass is triggered here on purpose: the bar reads as it is.
  const bar = await page.evaluate(() => {
    const form = document.querySelector('[data-ask-source="clioStage"]');
    return {
      empty: form?.classList.contains("is-empty") ?? null,
      inputDisabled: form?.querySelector("input")?.disabled ?? null,
      scope: form?.dataset.askScope || "",
    };
  });
  check(bar.empty === false && bar.inputDisabled === false && bar.scope.includes("deck.md"),
    "the ask bar is usable as soon as open() resolves, naming the deck", JSON.stringify(bar));
  check(errors.length === 0, "no page errors", errors.join(" | "));
} finally {
  await browser.close();
  await stopProcess(server);
}
if (failures.length) {
  console.error(`${failures.length} failure(s)`);
  process.exit(1);
}
