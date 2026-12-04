// The real desk, booted, with ClioPaint open: the shipped boot bundle, the
// shipped lazy loader, the shipped ClioPaint bundle and installer, the real
// index.html. Contracts draw with pointer events on the picture's viewport,
// press keys, run the window's commands, and read what the writer would see
// (the status line, the buttons, the picture's pixels through the window's own
// reader) and what the desk now holds (the project's attachments).
//
// Browser services missing from the Node-hosted page world are the only things
// supplied: the <dialog> methods of the desk's question box, and (when asked)
// an <img> that loads a picture of a chosen size. The canvas is the harness's
// drawing-less stand-in: the picture lives in the window's own bitmaps, which
// is what is read back.
import { createAppBoot } from "./app-boot.mjs";

const ev = (type, init = {}) => ({ type, preventDefault() { this.defaultPrevented = true; }, stopPropagation() {}, pointerId: 1, pointerType: "mouse", button: 0, ...init });

export async function bootClioPaintDesk({ open = true, imageSize = null, indexedDB = undefined, language = null } = {}) {
  const vm = await createAppBoot({
    location: { href: "http://localhost/", reload: () => {}, search: "" },
    ...(indexedDB ? { indexedDB } : {}),
    // The browser's reader of a picked or generated file into a data: URL.
    FileReader: class FileReader {
      readAsDataURL(blob) {
        blob.arrayBuffer().then((buffer) => {
          this.result = `data:${blob.type || "application/octet-stream"};base64,${Buffer.from(buffer).toString("base64")}`;
          this.onload?.({ target: this });
        }, (error) => { this.error = error; this.onerror?.({ target: this }); });
      }
    },
  });
  await vm.settleBoot();
  const w = vm.window;
  const doc = vm.document;
  if (typeof w.btoa !== "function") w.btoa = globalThis.btoa;
  if (typeof w.atob !== "function") w.atob = globalThis.atob;
  if (typeof w.File !== "function") w.File = File;
  if (imageSize) {
    // A browser's <img> loads a picture and reports its own size; the harness's never loads.
    w.Image = function Image() {
      const img = doc.createElement("img");
      Object.defineProperty(img, "src", {
        configurable: true,
        get: () => img.__src || "",
        set(value) {
          img.__src = value;
          img.naturalWidth = imageSize.width;
          img.naturalHeight = imageSize.height;
          img.width = imageSize.width;
          img.height = imageSize.height;
          Promise.resolve().then(() => img.onload?.());
        },
      });
      return img;
    };
  }
  // A canvas hands back an encoded picture; the harness canvas draws nothing, so it encodes a fixed
  // small picture (the PNG signature plus the layer's size as bytes) and the desk keeps whatever it is given.
  const createElement = doc.createElement;
  doc.createElement = (tag) => {
    const el = createElement(tag);
    if (String(tag).toLowerCase() === "canvas") {
      el.toBlob = (callback, type = "image/png") => callback(new Blob([new Uint8Array([137, 80, 78, 71, el.width & 255, el.height & 255])], { type }));
    }
    return el;
  };
  const giveEncoders = () => {
    for (const el of doc.querySelectorAll("canvas")) {
      el.toBlob ||= (callback, type = "image/png") => callback(new Blob([new Uint8Array([137, 80, 78, 71, el.width & 255, el.height & 255])], { type }));
    }
  };
  const box = doc.querySelector("#system-modal");
  box.returnValue = "";
  box.open = false;
  box.showModal = function showModal() { this.open = true; };
  box.close = function close(value) {
    if (!this.open) return;
    this.returnValue = value === undefined ? "" : String(value);
    this.open = false;
    const event = { type: "close", target: this };
    this.dispatchEvent(event);
    if (typeof this.onclose === "function") this.onclose(event);
  };
  // The page world delivers an event to a node's listeners in the order they were added and ignores the
  // capture flag; a browser runs capture-phase listeners of the document first. The window claims
  // Save and Select All that way, ahead of the desk's own shortcut dispatcher, so the capture-flagged
  // listeners added from here on are remembered and run first on a key press.
  const captured = [];
  const addListener = doc.addEventListener;
  doc.addEventListener = function addEventListener(type, handler, options) {
    if (options === true || options?.capture === true) captured.push([type, handler]);
    return addListener.call(this, type, handler, options);
  };
  // The model: the desk's own built-in local route is the one provider seam the request path offers
  // (chat-messages' fetchModelPayload asks `AISystem6BuiltInLocal` first), so a contract answers a
  // read through it and the whole request pipeline above it runs for real. `calls` holds each payload
  // the model was sent; `answer(text)` sets the next reply, `fail(message)` makes the model throw.
  const model = { calls: [], reply: "", failure: null };
  model.answer = (text) => { model.reply = text; model.failure = null; };
  model.fail = (message) => { model.failure = message; };
  w.AISystem6BuiltInLocal = {
    active: true,
    canServe: () => true,
    chat: async (payload) => {
      model.calls.push({ payload });
      if (model.failure) throw new Error(model.failure);
      return new Response(JSON.stringify({ choices: [{ message: { content: model.reply } }] }), { status: 200, headers: { "content-type": "application/json" } });
    },
  };
  const settle = async (turns = 100) => { for (let i = 0; i < turns; i += 1) await Promise.resolve(); };
  if (language) vm.run(`currentLanguage = ${JSON.stringify(language)}`);
  if (open) {
    vm.run('window.AISystem6WindowManager.openWindow("clioPaint")');
    await vm.waitFor(() => w.AISystem6ClioPaint);
    await settle(300);
    giveEncoders();
  }
  const api = () => w.AISystem6ClioPaint;
  const viewport = () => doc.querySelector("#clio-paint-viewport");
  const origin = () => w.clioPaintPageOrigin();
  const at = (x, y, extra = {}) => ({ clientX: x + origin().x, clientY: y + origin().y, target: viewport(), ...extra });
  const pointer = (type, x, y, extra = {}) => viewport().dispatchEvent(ev(type, at(x, y, extra)));
  const status = () => doc.querySelector('[data-window="clioPaint"] .status-bar, [data-window="clioPaint"] #clio-paint-status')?.textContent ?? "";
  return {
    vm, w, doc, api, viewport, settle, status, model,
    /** Press, move through the points, release: a stroke or a drag, in picture coordinates. */
    async drag(from, to, extra = {}) {
      pointer("pointerdown", from[0], from[1], extra);
      pointer("pointermove", to[0], to[1], extra);
      pointer("pointerup", to[0], to[1], extra);
      await settle(5);
    },
    down: (x, y, extra) => pointer("pointerdown", x, y, extra),
    move: (x, y, extra) => pointer("pointermove", x, y, extra),
    up: (x, y, extra) => pointer("pointerup", x, y, extra),
    /** A key pressed on the document while the window is in front. */
    key(key, extra = {}) {
      const event = ev("keydown", { key, metaKey: false, ctrlKey: false, shiftKey: false, altKey: false, target: doc.body, ...extra });
      for (const [type, handler] of captured) if (type === "keydown") handler.call(doc, event);
      doc.dispatchEvent(event);
      return event;
    },
    question: () => ({
      open: box.open === true,
      message: doc.querySelector("#system-modal-message")?.textContent ?? "",
      answer: async (value) => { box.close(value); await settle(); },
    }),
    tr: (key, ...args) => w.tr(key, ...args),
    pixel: (x, y) => api().pixel(x, y),
    project: () => vm.run("getActiveProject()"),
    attachments: (surface = "clioPaint") => vm.run(`imageAttachmentsForProject(getActiveProject().id, { surface: ${JSON.stringify(surface)}, limit: 50 })`),
  };
}
