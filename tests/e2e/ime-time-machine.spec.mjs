// Time Machine IME contract (stack plan P4 pre, ruling 2026-11-17 IME).
//
//   node tests/e2e/ime-time-machine.spec.mjs   (npm run test:ime runs it with the others)
//
// Time Machine's address field (#time-machine-address, type=text with
// inputmode=url, so an input method can compose in it) sits in the toolbar
// above the tab rail. The window draws its tabs, navigation buttons, source
// switch, title and the controls of the active tab (attachTimeMachineWindow
// -> timeMachineApplyTabControls, which writes the tab's saved address into
// the field). In a real browser with a real input method, those repaints
// leave the field the same element, unwritten, focused, with text, caret and
// composition intact: timeMachineApplyTabControls leaves the address alone
// while it composes (composingIn, packages/desk-islands/src/composition.ts),
// and what was typed is what the tab captures.
//
// Nothing is fetched: the page never navigates while the field composes.

import { bootApp, createProject, dismissGuide } from "./helpers.mjs";
import { composeThroughRepaint, runContract } from "./ime-contract.mjs";

await runContract("ime-time-machine", async (harness) => {
  const { page, report } = harness;
  await page.route(/web\.archive\.org|archive\.org|\/api\/(browse|time-machine|wayback)/, (route) => route.abort());
  await bootApp(page);
  await dismissGuide(page);
  await createProject(page, "IME Time Machine");
  await page.evaluate(async () => {
    await window.AISystem6LazyLoader?.ensureTimeMachineModule?.();
    openTimeMachineWindow();
  });
  await page.waitForFunction(() => {
    const win = document.querySelector('[data-window="timeMachine"]');
    return win && !win.classList.contains("is-hidden") && !!document.querySelector("#time-machine-address") && typeof attachTimeMachineWindow === "function";
  }, undefined, { timeout: 15_000 });
  // A browsing tab whose saved address differs from what is being typed:
  // the tab remembers one address, the writer is typing another.
  await page.evaluate(() => {
    const tab = activeTimeMachineTab() || createTimeMachineTab();
    tab.state = { ...(tab.state || {}), address: "example.com/saved" };
    renderTimeMachineTabs(getActiveProject());
  });

  await composeThroughRepaint(harness, {
    label: "address",
    locate: () => {
      const field = document.querySelector("#time-machine-address");
      return field ? { field, window: field.closest(".window") } : null;
    },
    prepare: () => { document.querySelector("#time-machine-address").value = "example.com/"; },
    repaint: () => {
      const win = document.querySelector('[data-window="timeMachine"]');
      const drawn = {};
      attachTimeMachineWindow(); drawn.attach = win.innerHTML.length;
      window.AISystem6TimeMachine.attach(); drawn.mount = 1;
      renderTimeMachineTabs(getActiveProject()); drawn.tabs = win.querySelectorAll("[data-tab-id], .tdi-tab").length + 1;
      timeMachineApplyTabControls(activeTimeMachineTab()); drawn.controls = 1;
      timeMachineUpdateNavigationButtons(); timeMachineUpdateSourceSwitch(); timeMachineUpdateWindowTitle?.(); drawn.chrome = 1;
      return drawn;
    },
  });
});
