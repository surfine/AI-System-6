// A DOM stub just wide enough for the 文思泉涌 window, shared by the contracts
// that boot its shipped bundle. dataset and data-* attributes interconvert (a
// Proxy on dataset), closest() walks real parent links, listeners are
// recorded so a contract can drive them, and the node-tree surface Preact
// writes through (text nodes, insertBefore, siblings, createElementNS) is
// real, so a list drawn by a component can be asserted as markup. Quick
// Draft's contracts draw on it too (draft-desk-vm's paper, the tracks world):
// `class` and `id` written as attributes (Preact's path) land on className and
// id, insertAdjacentHTML keeps the string as a raw node the serializer writes
// back, and `:scope > part` matches the element's own children.

const kebab = (key) => key.replace(/[A-Z]/g, (ch) => `-${ch.toLowerCase()}`);
const camel = (key) => key.replace(/-([a-z])/g, (_, ch) => ch.toUpperCase());

const escapeText = (text) => String(text).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");

export class FakeText {
  constructor(data) {
    this.nodeType = 3;
    this.data = String(data);
    this.parentNode = null;
    this.children = [];
  }

  get textContent() { return this.data; }
  set textContent(value) { this.data = String(value); }
  get nodeValue() { return this.data; }
  set nodeValue(value) { this.data = String(value); }
  matches() { return false; }
  matchesPart() { return false; }
  remove() { detach(this); }
  get nextSibling() { return siblingOf(this); }
  get outerHTML() { return escapeText(this.data); }
}

// Markup a caller inserted as a string (insertAdjacentHTML): kept whole and
// written back as it came; it is not parsed into elements.
export class FakeRawHtml {
  constructor(html) {
    this.nodeType = 8;
    this.html = String(html);
    this.parentNode = null;
    this.children = [];
  }

  get textContent() { return this.html.replace(/<[^>]*>/g, ""); }
  matches() { return false; }
  matchesPart() { return false; }
  remove() { detach(this); }
  get nextSibling() { return siblingOf(this); }
  get outerHTML() { return this.html; }
}

function siblingOf(node) {
  const list = node.parentNode?.children;
  if (!list) return null;
  return list[list.indexOf(node) + 1] || null;
}

function detach(node) {
  const list = node.parentNode?.children;
  if (list) {
    const at = list.indexOf(node);
    if (at >= 0) list.splice(at, 1);
  }
  node.parentNode = null;
}

export class FakeElement {
  constructor(tagName, namespace = "") {
    this.nodeType = 1;
    this.namespaceURI = namespace;
    this.tagName = tagName.toUpperCase();
    this.localName = tagName.toLowerCase();
    this.style = {};
    this.children = [];
    this.parentNode = null;
    this.className = "";
    this.id = "";
    this.rawHtml = "";
    this.value = "";
    this.type = "";
    this.placeholder = "";
    this.title = "";
    this.hidden = false;
    this.spellcheck = false;
    this.rows = 0;
    this.maxLength = -1;
    this.attributes = new Map();
    this.listeners = new Map();
    const element = this;
    this.dataset = new Proxy({}, {
      set(target, prop, value) {
        target[prop] = String(value);
        element.attributes.set(`data-${kebab(String(prop))}`, String(value));
        return true;
      },
      deleteProperty(target, prop) {
        delete target[prop];
        element.attributes.delete(`data-${kebab(String(prop))}`);
        return true;
      },
    });
  }

  // innerHTML is a string a caller may assign; once a tree is drawn into the
  // element (a component, or append), reading it serializes that tree.
  get innerHTML() {
    return this.children.length ? this.children.map((child) => child.outerHTML ?? "").join("") : this.rawHtml;
  }

  // A drawn tree answers with its descendants' text. Markup assigned as a
  // string has no child elements, so its tags are stripped and nothing more
  // (this stub does not decode entities, matching FakeRawHtml). Without this
  // accessor, `textContent` was a field the constructor left at "" and every
  // element a renderer drew read as empty text.
  get textContent() {
    if (this.children.length) return this.children.map((child) => child.textContent ?? "").join("");
    return this.rawHtml ? this.rawHtml.replace(/<[^>]*>/g, "") : "";
  }

  set textContent(value) {
    this.children.forEach((child) => { child.parentNode = null; });
    this.children = [];
    this.rawHtml = "";
    if (value !== null && value !== undefined && String(value) !== "") this.appendChild(new FakeText(value));
  }

  set innerHTML(value) {
    this.children.forEach((child) => { child.parentNode = null; });
    this.children = [];
    this.rawHtml = String(value);
  }

  get outerHTML() {
    const attrs = [];
    if (this.className) attrs.push(` class="${this.className}"`);
    if (this.id) attrs.push(` id="${this.id}"`);
    for (const [name, value] of this.attributes) attrs.push(` ${name}="${value}"`);
    const tag = this.localName;
    const inner = this.children.length || this.rawHtml ? this.innerHTML : escapeText(this.textContent);
    return `<${tag}${attrs.join("")}>${inner}</${tag}>`;
  }

  get childNodes() { return this.children; }
  get firstChild() { return this.children[0] || null; }
  get nextSibling() { return siblingOf(this); }

  appendChild(node) {
    detach(node);
    node.parentNode = this;
    this.children.push(node);
    return node;
  }

  insertBefore(node, reference) {
    detach(node);
    node.parentNode = this;
    const at = reference ? this.children.indexOf(reference) : -1;
    if (at < 0) this.children.push(node); else this.children.splice(at, 0, node);
    return node;
  }

  removeChild(node) {
    if (node.parentNode === this) detach(node);
    return node;
  }

  remove() { detach(this); }

  removeAttribute(name) {
    this.attributes.delete(String(name));
    if (String(name).startsWith("data-")) delete this.dataset[camel(String(name).slice(5))];
  }

  append(...nodes) {
    for (const node of nodes) this.appendChild(typeof node === "string" ? new FakeText(node) : node);
  }

  replaceChildren(...nodes) {
    this.children.forEach((child) => { child.parentNode = null; });
    this.children = [];
    this.rawHtml = "";
    this.append(...nodes);
  }

  setAttribute(name, value) {
    if (String(name).toLowerCase() === "class") { this.className = String(value); return; }
    if (String(name).toLowerCase() === "id") { this.id = String(value); return; }
    this.attributes.set(String(name), String(value));
    if (String(name).startsWith("data-")) this.dataset[camel(String(name).slice(5))] = String(value);
  }

  getAttribute(name) {
    if (String(name).toLowerCase() === "class") return this.className;
    if (String(name).toLowerCase() === "id") return this.id || null;
    return this.attributes.has(String(name)) ? this.attributes.get(String(name)) : null;
  }

  insertAdjacentHTML(position, html) {
    const node = new FakeRawHtml(html);
    if (position === "beforeend") this.appendChild(node);
    else if (position === "afterbegin") this.insertBefore(node, this.children[0] || null);
    else if (position === "beforebegin") this.parentNode?.insertBefore(node, this);
    else if (position === "afterend") this.parentNode?.insertBefore(node, this.nextSibling);
  }

  removeEventListener(type, handler) {
    const list = this.listeners.get(type);
    if (list && list.includes(handler)) list.splice(list.indexOf(handler), 1);
  }

  addEventListener(type, handler) {
    if (!this.listeners.has(type)) this.listeners.set(type, []);
    this.listeners.get(type).push(handler);
  }

  fire(type, event = {}) {
    for (const handler of this.listeners.get(type) || []) handler({ target: this, ...event });
  }

  get classList() {
    const element = this;
    return {
      add(...names) {
        const set = new Set(element.className.split(/\s+/).filter(Boolean));
        names.forEach((name) => set.add(name));
        element.className = [...set].join(" ");
      },
      remove(...names) {
        const set = new Set(element.className.split(/\s+/).filter(Boolean));
        names.forEach((name) => set.delete(name));
        element.className = [...set].join(" ");
      },
      toggle(name, force) {
        const set = new Set(element.className.split(/\s+/).filter(Boolean));
        const on = force === undefined ? !set.has(name) : Boolean(force);
        if (on) set.add(name); else set.delete(name);
        element.className = [...set].join(" ");
        return on;
      },
      contains(name) {
        return element.className.split(/\s+/).includes(name);
      },
    };
  }

  matchesPart(part) {
    const tag = /^([a-z][a-z0-9-]*)/i.exec(part)?.[1]?.toUpperCase() || "";
    if (tag && this.tagName !== tag) return false;
    for (const className of part.matchAll(/\.([a-zA-Z0-9_-]+)/g)) {
      if (!this.classList.contains(className[1])) return false;
    }
    for (const attr of part.matchAll(/\[([a-zA-Z0-9_-]+)(?:="([^"]*)")?\]/g)) {
      const value = this.getAttribute(attr[1]);
      if (value === null || value === undefined) return false;
      if (attr[2] !== undefined && value !== attr[2]) return false;
    }
    return true;
  }

  matches(selector) {
    const parts = selector.trim().split(/\s+/);
    if (!this.matchesPart(parts.at(-1))) return false;
    let ancestor = this.parentNode;
    for (let index = parts.length - 2; index >= 0; index -= 1) {
      while (ancestor && !ancestor.matchesPart?.(parts[index])) ancestor = ancestor.parentNode;
      if (!ancestor) return false;
      ancestor = ancestor.parentNode;
    }
    return true;
  }

  descendants() {
    const all = [];
    const walk = (node) => {
      for (const child of node.children) {
        if (child.nodeType === 1) all.push(child);
        walk(child);
      }
    };
    walk(this);
    return all;
  }

  querySelector(selector) {
    return this.querySelectorAll(selector)[0] || null;
  }

  querySelectorAll(selector) {
    const out = [];
    const seen = new Set();
    for (const part of String(selector).split(",")) {
      let trimmed = part.trim();
      if (!trimmed) continue;
      let candidates = this.descendants();
      const own = /^:scope\s*>\s*/.exec(trimmed);
      if (own) {
        trimmed = trimmed.slice(own[0].length);
        candidates = this.children.filter((child) => child.nodeType === 1);
      }
      for (const node of candidates) {
        if (!seen.has(node) && node.matches(trimmed)) {
          seen.add(node);
          out.push(node);
        }
      }
    }
    return out;
  }

  closest(selector) {
    let node = this;
    while (node) {
      if (node.matches?.(selector)) return node;
      node = node.parentNode;
    }
    return null;
  }
}

export function buildShell() {
  const win = new FakeElement("section");
  win.className = "window wensi-quanyong-window is-hidden";
  win.setAttribute("data-window", "wensiQuanyong");
  win.setAttribute("aria-labelledby", "wensi-quanyong-title");
  const titleBar = new FakeElement("div");
  titleBar.className = "title-bar";
  const heading = new FakeElement("h2");
  heading.id = "wensi-quanyong-title";
  heading.textContent = "文思泉涌";
  titleBar.append(heading);
  const statusBar = new FakeElement("div");
  statusBar.className = "details-bar compact-status-bar wensi-quanyong-status-bar";
  const siteNode = new FakeElement("span");
  siteNode.className = "status-bar-leading";
  siteNode.setAttribute("data-wensi-site", "");
  const contextNode = new FakeElement("span");
  contextNode.className = "status-bar-context";
  contextNode.setAttribute("data-wensi-context", "");
  const saveNode = new FakeElement("span");
  saveNode.className = "status-bar-trailing";
  saveNode.setAttribute("data-wensi-save-state", "");
  statusBar.append(siteNode, contextNode, saveNode);
  const pane = new FakeElement("div");
  pane.className = "window-pane wensi-quanyong-pane";
  win.append(titleBar, statusBar, pane);
  return { win, titleBar, statusBar, siteNode, contextNode, saveNode, pane };
}

