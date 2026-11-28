// Control Panel IME contract (stack plan P4 pre batch 11, ruling 2026-11-17 IME).
//
//   node tests/e2e/ime-control-panel.spec.mjs   (npm run test:ime runs it with the others)
//
// Control Panel's typing surfaces are its text fields: the local endpoint
// (#endpoint), the context length (#context-length, shown once connected),
// the chat and embedding model names typed by hand (#model,
// #embedding-model, manual mode) and the cloud model name (#cloud-model,
// manual mode with a provider). Its own repaints: the tab switch
// (setControlTab), the local model state and connection status, the
// connect/model phase (syncLocalModelPhase), the manual/picker controls, the
// context presets and maximum, the model pickers when a catalogue arrives,
// and the cloud model, credential and source controls. In a real browser with
// a real input method:
//   1. every repaint that keeps the phase leaves each field the same element,
//      unwritten, focused, with text, caret and composition intact;
//   2. the connection status changing phase does the same for #endpoint:
//      syncLocalModelPhase holds the move of .local-connect-fields (the
//      field's ancestor) while a field in it composes, and moves it when the
//      field loses focus (core/local-model-connection.js).
// The cloud model field's input handler saves what is typed and then runs
// syncCloudModelControls, which writes the saved model back
// (features/cloud-model.js:118, :811-822): the value it writes is the one
// already there, so the field and the composition survive (checked below).
//
// Nothing connects: no model is loaded, no key is used.

import { bootApp, dismissGuide, openWindow } from "./helpers.mjs";
import { composeThroughRepaint, runContract } from "./ime-contract.mjs";

const openDisclosures = () => { for (const details of document.querySelectorAll('[data-window="control"] details')) details.open = true; };

const localRepaint = () => {
  const drawn = {};
  const win = document.querySelector('[data-window="control"]');
  const size = () => win.innerHTML.length;
  setControlTab("general"); setControlTab("local"); drawn.tabs = size();
  renderLocalModelState(); drawn.state = size();
  syncLocalModelPhase(document.querySelector('[data-control-panel="local"] .local-model-fields')?.hidden === false); drawn.phase = size();
  syncLocalModelControls(); drawn.controls = size();
  renderContextLengthPresets(); drawn.presets = size();
  updateContextMaxForCurrentModel(); drawn.contextMax = size();
  window.syncCloudCredentialUi?.(); window.syncAiSourceChoice?.(); drawn.cloudChrome = size();
  updateMenuState(); drawn.menus = size();
  return drawn;
};

const locateField = (selector) => ({ field: document.querySelector(selector), window: document.querySelector('[data-window="control"]') });

await runContract("ime-control-panel", async (harness) => {
  const { page, report } = harness;
  // No LM Studio probe leaves the page: the panel's own probe on open is
  // answered "unavailable".
  await page.route(/127\.0\.0\.1:1234|localhost:1234|\/api\/local-model/, (route) => route.abort());
  await bootApp(page);
  await dismissGuide(page);
  await openWindow(page, "control");
  await page.evaluate(() => {
    setControlTab("local");
    // The fields sit in disclosures (manual connection, advanced): open them,
    // as the writer would.
    for (const details of document.querySelectorAll('[data-window="control"] details')) details.open = true;
  });
  await page.waitForTimeout(500);
  report.check(await page.evaluate(() => { const el = document.querySelector("#endpoint"); el.focus(); const ok = document.activeElement === el; el.blur(); return ok; }), "the endpoint field can take focus");

  await composeThroughRepaint(harness, { label: "endpoint", locate: locateField, arg: "#endpoint", repaint: localRepaint });
  await composeThroughRepaint(harness, {
    label: "endpoint, connection phase changes",
    locate: locateField, arg: "#endpoint",
    repaint: () => {
      const wasReady = document.querySelector('[data-control-panel="local"] .local-model-fields')?.hidden === false;
      renderLocalConnectionStatus(wasReady ? "local_connection_waiting" : "ready");
      renderLocalConnectionStatus(wasReady ? "ready" : "local_connection_waiting");
      return { phase: document.querySelector('[data-window="control"]').innerHTML.length };
    },
  });

  // Connected (drawn, not dialled): the context length shows.
  await page.evaluate(() => renderLocalConnectionStatus("ready"));
  await page.evaluate(openDisclosures);
  report.check(await page.evaluate(() => !document.querySelector("#context-length").closest("[hidden]")), "the connected phase shows the context length");
  await composeThroughRepaint(harness, { label: "context length", locate: locateField, arg: "#context-length", repaint: localRepaint });

  // Manual model names.
  await page.evaluate(() => {
    const manual = document.querySelector("#manual-model-fields");
    if (manual && !manual.checked) { manual.checked = true; manual.dispatchEvent(new Event("change", { bubbles: true })); }
  });
  await page.evaluate(openDisclosures);
  for (const [label, selector] of [["chat model name", "#model"], ["embedding model name", "#embedding-model"]]) {
    const usable = await page.evaluate((s) => { const el = document.querySelector(s); return !!el && !el.hidden && !el.disabled && !el.closest("[hidden]"); }, selector);
    report.check(usable, `${label}: manual mode shows the field`);
    if (usable) await composeThroughRepaint(harness, { label, locate: locateField, arg: selector, repaint: localRepaint });
  }

  // The cloud model, typed by hand for a provider.
  await page.evaluate(() => {
    setControlTab("cloud");
    const provider = document.querySelector("#cloud-provider");
    const option = [...(provider?.options || [])].find((item) => item.value);
    if (provider && option) { provider.value = option.value; provider.dispatchEvent(new Event("change", { bubbles: true })); }
    window.syncCloudModelControls?.();
  });
  await page.evaluate(openDisclosures);
  const cloudUsable = await page.evaluate(() => { const el = document.querySelector("#cloud-model"); return !!el && !el.hidden && !el.disabled && !el.closest("[hidden]"); });
  report.check(cloudUsable, "cloud model name: a provider and manual mode show the field");
  if (cloudUsable) {
    await composeThroughRepaint(harness, {
      label: "cloud model name",
      locate: locateField, arg: "#cloud-model",
      repaint: () => {
        const win = document.querySelector('[data-window="control"]');
        setControlTab("general"); setControlTab("cloud");
        window.syncCloudModelControls(); window.syncCloudCredentialUi?.(); window.syncAiSourceChoice?.();
        return { cloud: win.innerHTML.length };
      },
    });
  }
});
