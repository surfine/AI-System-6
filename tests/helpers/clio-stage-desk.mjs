// The real desk, booted, with ClioStage open: the shipped boot bundle, the
// shipped lazy loader, the shipped ClioStage bundle and installer, the real
// index.html. Contracts drive it through the window's own API and read what the
// writer would see (the DOM), not the source text.
//
// Browser APIs missing from the boot page world stand in here, as in
// application-lifecycle.test.mjs: Element.attachShadow (below) and btoa/atob.
// attachShadow: The page host mounts the
// printed page into a shadow root; the stand-in returns a detached element and
// records it as `host.shadowRoot`, which is the part of the API the window reads.
import { createAppBoot } from "./app-boot.mjs";

export const DESK_DECK = [
  "---",
  "marp: true",
  "theme: default",
  "size: 16:9",
  "---",
  "",
  "<!-- _class: lead -->",
  "<!-- header: HDR-TEXT -->",
  "<!-- footer: FTR-TEXT -->",
  "<!-- notes: say **this** slowly -->",
  "",
  "# One",
  "",
  "---",
  "",
  "## Two",
  "",
  "- a",
  "",
].join("\n");

export async function bootClioStageDesk({ open = true } = {}) {
  const vm = await createAppBoot({ location: { href: "http://localhost/", reload: () => {}, search: "" } });
  const isShimNode = (value) => !!value && typeof value === "object" && (typeof value.tagName === "string" || typeof value.nodeType === "number");
  Object.defineProperty(vm.window.Node, Symbol.hasInstance, { value: isShimNode });
  const createElement = vm.document.createElement;
  vm.document.createElement = (tag) => {
    const el = createElement(tag);
    if (typeof el.getClientRects !== "function") el.getClientRects = () => [];
    return el;
  };
  await vm.settleBoot();
  const w = vm.window;
  // The shim answers rects but not client rects; the desk asks both when it decides what is visible.
  for (const el of vm.document.querySelectorAll("*")) if (typeof el.getClientRects !== "function") el.getClientRects = () => [];
  // btoa/atob are browser globals the Node-hosted page world lacks; the edit-embed envelope writes
  // pictures through them. Node's own are the same functions.
  // The vendored contracts the lazy installer would dynamic-import from "/app/...": the
  // page serves that path, a Node host cannot, so the same module is handed over directly.
  w.ClioWorksUnifiedContracts = Object.freeze({ ...(await import("../../apps/desktop/app/vendor/unified-spec/contracts.mjs")) });
  w.AISystem6ChatCachePolicy = Object.freeze({ ...(await import("../../apps/desktop/app/vendor/unified-spec/cache-policy.mjs")) });
  if (typeof w.btoa !== "function") w.btoa = globalThis.btoa;
  if (typeof w.atob !== "function") w.atob = globalThis.atob;
  const doc = vm.document;
  const proto = Object.getPrototypeOf(doc.createElement("div"));
  if (!proto.attachShadow) {
    // Not enumerable: the shim's elements are plain objects, so this lands on Object.prototype,
    // where an enumerable key would be read as an option by every options object (esbuild's).
    Object.defineProperty(proto, "attachShadow", {
      configurable: true,
      writable: true,
      value: function attachShadow() {
        const root = doc.createElement("div");
        Object.defineProperty(this, "shadowRoot", { value: root, writable: true, configurable: true, enumerable: true });
        return root;
      },
    });
  }
  if (open) {
    vm.run('window.AISystem6WindowManager.openWindow("clioStage")');
    await vm.waitFor(() => w.AISystem6ClioStageLoaded);
  }
  const stage = () => w.AISystem6ClioStage;
  const viewport = () => doc.querySelector("#clio-stage-viewport");
  const state = () => stage().auditContext().state;
  return {
    vm,
    w,
    doc,
    stage,
    viewport,
    state,
    /** The desk recomputes every window's availability (and the ask bars) on its menu pass. */
    refreshMenus: () => vm.run("updateMenuState()"),
    openDeck: (markdown = DESK_DECK, options = {}) => stage().open({ markdown, title: "deck.md", temporary: true, ...options }),
  };
}

/**
 * The writer at the desk's two question dialogs. The page world has no
 * <dialog> behaviour, so the two real dialogs (the system modal and the input
 * dialog) get showModal/close; showModal answers at once the way the writer
 * would: `writer.say("answer", "no")` is the button pressed on the system
 * modal ("yes" is its OK/confirm button, "cancel" its Cancel), `writer.say(
 * "input", "text")` is what is typed into the input dialog (null presses
 * Cancel). `writer.asked` is everything the writer was shown, in order: for
 * the system modal its message and confirm-button label, for the input dialog
 * its title, message and placeholder. The desk's own showSystemModal and
 * showInputDialog run unchanged.
 */
export function installWriterDialogs(vm, { answer = "yes", input = null } = {}) {
  const writer = { answer, input, asked: [], say(field, value) { writer[field] = value; } };
  const pick = (code) => vm.run(code);
  const wire = (dialog, onShow) => {
    dialog.showModal = function showModal() {
      this.open = true;
      onShow(this);
    };
    dialog.close = function close(value) {
      if (value !== undefined) this.returnValue = value;
      const wasOpen = this.open;
      this.open = false;
      if (wasOpen) this.onclose?.({ type: "close", target: this });
    };
  };
  wire(pick("systemModal"), (dialog) => {
    writer.asked.push(String(pick("systemModalMessage.textContent")), String(pick("systemModalYes.textContent")));
    Promise.resolve().then(() => dialog.close(writer.answer));
  });
  const inputDialog = vm.document.querySelector("#app-input-modal");
  wire(inputDialog, (dialog) => {
    const doc = vm.document;
    const value = (selector) => doc.querySelector(selector);
    writer.asked.push(String(value("#app-input-title").textContent), String(value("#app-input-message").textContent), String(value("#app-input-field").placeholder));
    Promise.resolve().then(() => {
      if (writer.input === null) { dialog.close("cancel"); return; }
      value("#app-input-field").value = writer.input;
      value("#app-input-textarea").value = writer.input;
      dialog.close("ok");
    });
  });
  return writer;
}

// ---- ClioStage's window in a bare vm world ---------------------------------------
// A contract that stubs the desk around the window (its own save sink, its own
// document list) runs the window's real modules, bundled alone: ClioStage's own
// folder and the window slot come along; every other name the window imports is a
// global of the world, so the world's stubs are what the window talks to. (The
// shared loader in desk-source.mjs also pulls in every other window the module
// imports, which would bring the whole Documents window into a stubbed world.)
import { readFileSync } from "node:fs";
import { dirname, join, resolve as resolvePath } from "node:path";
import { fileURLToPath } from "node:url";
import { runInContext } from "node:vm";
import { build } from "esbuild";
import { loadDeskScripts } from "./desk-source.mjs";

const stageDesktop = fileURLToPath(new URL("../../apps/desktop/", import.meta.url));
const stageFolder = join(stageDesktop, "app/windows/windows/clio-stage");
const importClause = /^import\s+(?!type\b)([\s\S]*?)\s+from\s+["'][^"']+["'];?[ \t]*$/gm;
const bareImport = /^import\s+["'][^"']+["'];?[ \t]*$/gm;
let stageBundle = null;

function clauseToGlobals(clause) {
  const lines = [];
  const namespace = clause.match(/\*\s+as\s+([\w$]+)/);
  if (namespace) lines.push(`const ${namespace[1]} = globalThis;`);
  const named = clause.match(/\{([\s\S]*)\}/);
  if (named) {
    for (const part of named[1].split(",").map((item) => item.trim()).filter(Boolean)) {
      if (/^type\s/.test(part)) continue;
      const [name, alias] = part.split(/\s+as\s+/);
      if (alias) lines.push(`const ${alias} = (...args) => globalThis.${name}(...args);`);
    }
  }
  return lines.join(" ");
}

function stageWindowBundle() {
  stageBundle ||= build({
    entryPoints: [join(stageDesktop, "app/windows/apps/clio-stage.ts")],
    bundle: true,
    write: false,
    format: "iife",
    globalName: "__deskModule",
    platform: "browser",
    target: "es2022",
    jsx: "automatic",
    jsxImportSource: "preact",
    logLevel: "silent",
    plugins: [{
      name: "stage-imports-are-globals",
      setup(b) {
        b.onLoad({ filter: /\.tsx?$/ }, (args) => {
          const own = (file) => file === join(stageDesktop, "app/windows/apps/clio-stage.ts")
            || file === join(stageDesktop, "app/windows/apps/registry.ts")
            || file === join(stageDesktop, "app/windows/slot.ts")
            || file.startsWith(`${stageFolder}/`);
          const keep = (specifier) => !specifier.startsWith(".") || own(resolvePath(dirname(args.path), specifier).replace(/\.js$/, ".ts"));
          const source = readFileSync(args.path, "utf8")
            .replace(importClause, (all, clause) => (keep(all.match(/from\s+["']([^"']+)["']/)[1]) ? all : clauseToGlobals(clause)))
            .replace(bareImport, (all) => (keep(all.match(/["']([^"']+)["']/)[1]) ? all : ""));
          return { contents: source, loader: args.path.endsWith(".tsx") ? "tsx" : "ts" };
        });
      },
    }],
  }).then((result) => result.outputFiles[0].text);
  return stageBundle;
}

/** Loads ClioStage's window into a vm context the way the lazy loader does: its bundle, then the installer. */
export async function loadClioStageWorld(context) {
  await loadDeskScripts(context, []);
  runInContext(`${await stageWindowBundle()}\nObject.assign(globalThis, __deskModule);`, context, { filename: "app/windows/apps/clio-stage.ts" });
  await loadDeskScripts(context, ["app/features/clio-stage.js"]);
}
