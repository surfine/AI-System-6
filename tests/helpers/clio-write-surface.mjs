// The shipped ClioWrite window (app/windows/apps/clio-write.js + the classic installer), mounted on the
// real Quire editor in the linkedom editor VM (tests/helpers/quire-editor-vm.mjs), with the menu bar in
// miniature: the menus the window registered, and each row run the way the bar runs it.
// Contracts read what the writer reaches (the menu rows, what a row does, the status line, the rail)
// and never the window's source.
import { readFileSync } from "node:fs";
import { createQuireEditorVm } from "./quire-editor-vm.mjs";
import { resolveProjectPath } from "./feature-test-harness.mjs";

export const FIXTURE_DOCX = () => new Uint8Array(readFileSync(resolveProjectPath("tests/fixtures/clioworks-s11/quire-s11.docx")));

export async function bootClioWriteSurface({ mount = true, docx = FIXTURE_DOCX() } = {}) {
  const v = await createQuireEditorVm({ docx });
  const api = v.window.AISystem6ClioWrite;
  const tick = async () => {
    for (let i = 0; i < 6; i += 1) {
      await Promise.resolve();
      await new Promise((resolve) => setImmediate(resolve));
    }
    v.flush();
  };
  const opened = mount ? await api.open(v.record, {}) : null;
  /** The rows a menu lists, in order: [{ action, labelKey, ... }]. */
  const rows = (menuId) => (v.menuSets.clioWrite.find((menu) => menu.id === menuId)?.items || []).filter((item) => item.type === "item");
  return {
    v,
    api,
    tick,
    opened,
    win: () => v.document.querySelector('[data-window="clioWrite"]'),
    rows,
    actions: (menuId) => rows(menuId).map((item) => item.action),
    row: (menuId, action) => rows(menuId).find((item) => item.action === action) || null,
  };
}

/** A docx with no text at all (one empty paragraph), written by the shipped codec. */
export async function emptyDocxBytes() {
  const surface = await bootClioWriteSurface({ mount: false });
  return surface.v.run(`(async () => {
    const L = await ClioWorksQuireAdapter.loadCodec();
    const D = L.D;
    const doc = D.newDoc();
    doc.main.blocks.length = 0;
    doc.main.blocks.push(D.para([], {}));
    D.reindex(doc);
    return new Uint8Array(await (await L.docx.write(doc, { format: "docx" })).arrayBuffer());
  })()`);
}
