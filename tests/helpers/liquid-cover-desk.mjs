// The real desk, booted, with Cover Glass open: the shipped boot bundle, the
// shipped lazy loader, the shipped liquid-cover island and installer, the real
// index.html. Contracts drive the window through its own DOM and its public
// bridge (window.AISystem6LiquidCover) and read what the writer would see.
//
// There is no WebGL2 in the Node page world, so the renderer cannot start here:
// that is itself the behaviour under test (the window must degrade visibly and
// keep its controls). Everything WebGL-dependent runs in a real Chromium in
// tests/e2e/liquid-cover.spec.mjs.
//
// Element.attachShadow / Node.hasInstance / getClientRects are the same
// stand-ins clio-stage-desk.mjs documents; the page world lacks them.
import { createAppBootVm } from "./app-boot-vm.mjs";

export async function bootLiquidCoverDesk({ open = true } = {}) {
  const vm = createAppBootVm({ location: { href: "http://localhost/", reload: () => {}, search: "" } });
  const isShimNode = (value) => !!value && typeof value === "object" && (typeof value.tagName === "string" || typeof value.nodeType === "number");
  Object.defineProperty(vm.window.Node, Symbol.hasInstance, { value: isShimNode });
  await vm.settleBoot();
  const w = vm.window;
  const doc = vm.document;
  if (open) {
    vm.run('window.AISystem6WindowManager.openWindow("liquidCover")');
    await vm.waitFor(() => w.AISystem6LiquidCoverLoaded);
    // open() builds the controls after the lazy module has installed itself.
    await vm.waitFor(() => doc.getElementById("lc-preset-row")?.children.length > 0);
  }
  const $ = (id) => doc.getElementById(id);
  return { vm, w, doc, $, cover: () => w.AISystem6LiquidCover };
}
