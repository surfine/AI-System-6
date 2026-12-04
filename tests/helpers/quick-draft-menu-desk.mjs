// The booted desk with Quick Draft loaded and in front, for tests that ask the
// menu bar's question: is this command available right now, and what does it do
// when it runs. Everything goes through the page's own door
// (AISystem6Runtime.commandAvailability / dispatchCommand), which is what the
// menu bar, the shortcuts and the Dock use.
//
// The page world is the real boot VM (tests/helpers/app-boot-vm.mjs): nothing is
// stubbed for it except the one thing a test world cannot have, a model that is
// or is not configured, and the call recorder for commands whose effect is a
// call into another module.

import { createAppBoot } from "./app-boot.mjs";

export async function createQuickDraftMenuDesk() {
  // stubbableExports: "no model" is one stand-in, the model name the desk reports (see setModelAvailable).
  const vmw = await createAppBoot({ stubbableExports: true });
  await vmw.settleBoot();
  await vmw.run(`(async () => {
    await AISystem6LazyLoader.ensureQuickDraftModule();
    await AISystem6WindowManager.openWindow("quickDraft");
    AISystem6WindowManager.focusWindow(AISystem6WindowManager.getWindow("quickDraft"));
  })()`);

  const json = async (code) => JSON.parse(await vmw.run(`(async () => JSON.stringify(await (async () => { ${code} })()))()`));

  return {
    vmw,
    run: vmw.run,
    json,
    // Which application window is in front (the one the menu bar belongs to).
    async front(windowName) {
      await vmw.run(`(async () => {
        await AISystem6WindowManager.openWindow(${JSON.stringify(windowName)});
        AISystem6WindowManager.focusWindow(AISystem6WindowManager.getWindow(${JSON.stringify(windowName)}));
      })()`);
    },
    // A project whose Quick Draft holds this body, painted into the live window.
    seedDraft(body, workspacePatch = {}) {
      return vmw.run(`(() => {
        const project = { id: "menu-probe-" + projects.length, name: "menu-probe", quickDraft: normalizeQuickDraftRecord({
          stage: ${JSON.stringify(body ? "draft" : "brief")},
          workspace: { ...blankQuickDraftWorkspace(), title: ${JSON.stringify(body ? "T" : "")}, body: ${JSON.stringify(body)}, ...${JSON.stringify(workspacePatch)} },
        }) };
        projects.push(project);
        activeProjectId = project.id;
        AISystem6DraftDesk.renderQuickDraft(project.quickDraft);
        return project.id;
      })()`);
    },
    // "No model connected" / "a model is connected", as Control Panel would leave it.
    // Quick Draft asks the desk for the model name it would send to
    // (getLocalModelRequestName); a desk with nothing configured answers an empty
    // name, which is the one stand-in here (the real answer falls back to a default
    // LM Studio name). Putting the real function back is a model being connected.
    setModelAvailable(available) {
      vmw.run(`globalThis.__realModelName ??= getLocalModelRequestName;
        getLocalModelRequestName = ${available ? "globalThis.__realModelName" : "() => ''"};`);
    },
    // Every message the system status line is told, in order (the status line
    // is one element that moves between window strips; each write is recorded).
    recordSystemStatus() {
      vmw.run(`(() => {
        if (globalThis.__systemStatus) return;
        globalThis.__systemStatus = [];
        let text = statusEl.textContent;
        Object.defineProperty(statusEl, "textContent", {
          configurable: true,
          get: () => text,
          set: (value) => { text = String(value); if (text) globalThis.__systemStatus.push(text); },
        });
      })()`);
    },
    systemStatus() {
      return JSON.parse(vmw.run("JSON.stringify(globalThis.__systemStatus || [])"));
    },
    clearSystemStatus() {
      vmw.run("if (globalThis.__systemStatus) globalThis.__systemStatus.length = 0");
    },
    available(action) {
      return vmw.run(`AISystem6Runtime.commandAvailability(${JSON.stringify(action)}).available`);
    },
    async dispatch(action, payload = {}) {
      return json(`const r = await AISystem6Runtime.dispatchCommand(${JSON.stringify(action)}, ${JSON.stringify(payload)}); return { ok: r.ok, status: r.status, error: r.error ? String(r.error.stack || r.error.message || r.error) : undefined };`);
    },
    // Replace the named public members of window.AISystem6QuickDraft with
    // recorders (the frozen original is copied, every other member stays real).
    // calls() reads what the page called, in order.
    // `answers` gives a recorder a fixed return value (name -> value); the rest
    // return true.
    spyQuickDraft(names, answers = {}) {
      vmw.run(`(() => {
        const real = window.__realQuickDraft || (window.__realQuickDraft = window.AISystem6QuickDraft);
        window.__qdCalls = [];
        const answers = ${JSON.stringify(answers)};
        const copy = { ...real };
        for (const name of ${JSON.stringify(names)}) {
          copy[name] = (...args) => { window.__qdCalls.push([name, ...args]); return name in answers ? answers[name] : true; };
        }
        window.AISystem6QuickDraft = copy;
      })()`);
    },
    restoreQuickDraft() {
      vmw.run(`if (window.__realQuickDraft) window.AISystem6QuickDraft = window.__realQuickDraft;`);
    },
    // The writer's vent capture is on (the same record fields Vent Mode writes).
    setVentActive(on) {
      vmw.run(`(() => {
        const intake = AISystem6DraftDesk.activeProjectQuickDraft({ create: false }).record.workspace.intake;
        intake.ventMode = ${on ? "true" : "false"};
        intake.setup.scenario = "first-day-hands-on";
      })()`);
    },
    // Text typed into one of the live window's own fields.
    typeInto(id, text) {
      vmw.run(`document.getElementById(${JSON.stringify(id)}).value = ${JSON.stringify(text)};`);
    },
    calls() {
      return JSON.parse(vmw.run(`JSON.stringify(window.__qdCalls || [])`));
    },
  };
}
