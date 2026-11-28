// The real desk, booted, with the SideAsk pad's lazy module loaded: the shipped boot bundle, the
// shipped lazy loader, the shipped islands bundle and installer, the real index.html. The pad is
// driven through the runtime's command dispatch (what its buttons and shortcuts reach) and read
// through the DOM the writer sees.
//
// The model is the one thing replaced: `runWritingTask`, the writing agent's entry, is a recorder the
// test settles by hand (resolve with a reply, fail, or let the pad abort it through its signal), and
// `fetchModelPayload` refuses, so a pad that went around the agent would show.
import { createAppBootVm } from "./app-boot-vm.mjs";

export async function bootSideAskPadDesk() {
  const vm = createAppBootVm();
  await vm.settleBoot();
  await vm.run("windowRegistry.sideAskPad.lazy.ensure()");
  await vm.settleBoot();
  const page = (code) => vm.run(code);
  page(`
    window.__runs = [];
    fetchModelPayload = () => Promise.reject(new Error("the pad must not call the model directly"));
    runWritingTask = (options) => new Promise((resolve, reject) => {
      const run = { options, resolve, reject };
      window.__runs.push(run);
      options.signal.addEventListener("abort", () => reject(Object.assign(new Error("stopped"), { name: "AbortError" })));
    });
  `);
  const fire = async (id) => {
    page(`AISystem6Runtime.dispatchCommand(${JSON.stringify(id)})`);
    await vm.settleBoot();
  };
  return {
    vm,
    page,
    fire,
    q: (selector) => page(`document.querySelector(${JSON.stringify(selector)})`),
    text: (selector) => String(page(`document.querySelector(${JSON.stringify(selector)})?.textContent ?? ""`)),
    tr: (key, ...args) => String(page(`tr(${JSON.stringify(key)}${args.map((arg) => "," + JSON.stringify(arg)).join("")})`)),
    runs: () => page("window.__runs"),
    settle: async (reply) => {
      page("window.__runs").at(-1).resolve(reply);
      await vm.settleBoot();
    },
    /** Put a window in front the way the system does: the only active one, shown. */
    bringToFront: (windowName) => page(`(() => {
      document.querySelectorAll(".window.is-active").forEach((win) => win.classList.remove("is-active"));
      const win = document.querySelector('[data-window="${windowName}"]');
      win.classList.remove("is-hidden");
      win.classList.add("is-active");
    })()`),
    typeQuestion: (value) => page(`(() => {
      const field = document.querySelector("#sideask-pad-question");
      field.value = ${JSON.stringify(value)};
      field.dispatchEvent(new Event("input"));
    })()`),
  };
}
