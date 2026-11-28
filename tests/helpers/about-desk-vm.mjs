// The real desk, booted, with the About window's lazy module loaded: the shipped boot bundle, the
// shipped lazy loader, the shipped islands bundle and installer, the real index.html. Contracts
// drive About through its own API and its own buttons and read what the writer would see (the DOM).
//
// The page world has no network and opens no tabs, so the two doors that leave the desk are
// recorders: `window.open` (every link that leaves for the writer's own browser) and `fetch` (the
// star count). Both are names the real page has. Everything else is the desk's own code.
import { createAppBootVm } from "./app-boot-vm.mjs";

export async function bootAboutDesk() {
  const vm = createAppBootVm();
  await vm.settleBoot();
  await vm.run("windowRegistry.about.lazy.ensure()");
  await vm.settleBoot();
  const page = (code) => vm.run(code);
  page(`
    window.__opens = [];
    window.open = (...args) => { window.__opens.push(args); return null; };
    window.__fetchAnswer = () => Promise.reject(new Error("offline"));
    window.__fetches = [];
    window.fetch = (...args) => { window.__fetches.push(args); return window.__fetchAnswer(...args); };
    window.__statuses = [];
    var __realSetStatus = setStatus;
    setStatus = (...args) => { window.__statuses.push(String(args[0])); return __realSetStatus(...args); };
  `);
  const win = () => vm.document.querySelector('[data-window="about"]');
  const all = (selector) => [...win().querySelectorAll(selector)];
  const one = (selector) => win().querySelector(selector);
  const click = (element) => element.dispatchEvent(new vm.context.Event("click", { bubbles: true }));
  const clickAndSettle = async (element) => {
    click(element);
    await vm.settleBoot();
  };
  const buttonByLabel = (labelKey) => {
    const label = String(page(`tr(${JSON.stringify(labelKey)})`));
    return all("button").find((button) => button.textContent === label);
  };
  /** Every text node and attribute value under the window, as one string. */
  const everything = () => String(page(`
    (() => {
      const out = [];
      const walk = (node) => {
        for (const [name, value] of Object.entries(node.attributes || {})) out.push(name + "=" + value);
        if (!(node.children || []).length) out.push(node.textContent || "");
        for (const child of node.children || []) walk(child);
      };
      walk(document.querySelector('[data-window="about"]'));
      return out.join("\\n");
    })()
  `));
  return {
    vm,
    page,
    win,
    all,
    one,
    click,
    clickAndSettle,
    buttonByLabel,
    everything,
    tr: (key, ...args) => String(page(`tr(${JSON.stringify(key)}${args.map((a) => "," + JSON.stringify(a)).join("")})`)),
    open: async (options = {}) => {
      await page(`AISystem6About.open(${JSON.stringify(options)})`);
      await vm.settleBoot();
    },
    opens: () => page("window.__opens.splice(0)"),
    statuses: () => page("window.__statuses.splice(0)"),
    /** Answer the next star-count request(s): a JSON body, or null to refuse. */
    answerStars: (body) => page(`window.__fetchAnswer = () => ${body === null ? 'Promise.reject(new Error("offline"))' : `Promise.resolve({ ok: true, json: async () => (${JSON.stringify(body)}) })`};`),
  };
}
