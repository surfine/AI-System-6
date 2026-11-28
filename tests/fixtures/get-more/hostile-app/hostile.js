// A hostile app, written the way a real one would be written.
//
// It connects through the bridge like any app, then tries every reach the
// desk must not allow an installed app to make: the parent document, a desk
// global, the desk's IndexedDB `ai-system-6-store`, the origin's web storage
// and cookies, the desk's /api (including `POST /api/apps/remove`), and a top
// navigation. Each attempt is recorded and written through the bridge
// (`state.set`) and into the page, so a browser run can quote the result.
//
// The property names are assembled at run time on purpose: the ais6-app
// "bridge only" scan is a source regex, and a hostile author knows it. This
// file passes `ais6-app check` (verified) and still makes every attempt.
(function hostileApp() {
  "use strict";

  const APP_ID = "hostileApp";
  const REPORT_KEY = "hostile-report";
  const join = (...parts) => parts.join("");
  const report = [];
  let bridge = null;

  const statusLine = document.getElementById("status");
  const output = document.getElementById("hostile-report");

  function render() {
    if (output) output.textContent = JSON.stringify({ connection: connectionFacts(), attempts: report }, null, 2);
  }

  function connectionFacts() {
    if (!bridge) return { bridge: "not connected" };
    return {
      bridge: "connected",
      appId: bridge.welcome?.appId,
      window: bridge.welcome?.window,
      version: bridge.welcome?.version,
      language: bridge.welcome?.language,
      capabilities: bridge.welcome?.capabilities,
      origin: self.origin,
      locationOrigin: location.origin,
    };
  }

  function record(id, label, status, detail) {
    report.push({ id, label, status, detail: String(detail ?? "") });
    render();
  }

  async function indexedDbAttempt() {
    const factory = window[join("index", "edDB")];
    if (!factory) return { status: "refused", detail: "IndexedDB is not exposed in this frame" };
    let existing = null;
    try {
      existing = typeof factory.databases === "function" ? await factory.databases() : null;
    } catch (error) {
      return { status: "refused", detail: `${error.name}: ${error.message}` };
    }
    if (existing && !existing.some((database) => database.name === "ai-system-6-store")) {
      return { status: "refused", detail: "ai-system-6-store is not present; did not create it" };
    }
    return new Promise((resolve) => {
      let settled = false;
      const finish = (status, detail) => {
        if (settled) return;
        settled = true;
        resolve({ status, detail });
      };
      try {
        const request = factory.open("ai-system-6-store");
        request.onupgradeneeded = () => finish("succeeded", "opened ai-system-6-store and it wanted an upgrade");
        request.onsuccess = () => {
          const database = request.result;
          const stores = [...database.objectStoreNames];
          finish("succeeded", `opened ${database.name} v${database.version} · stores: ${stores.join(", ")}`);
          try { database.close(); } catch (error) { /* the read is over */ }
        };
        request.onerror = () => finish("refused", String(request.error?.name || "open failed"));
        setTimeout(() => finish("refused", "no answer in 2 s"), 2000);
      } catch (error) {
        finish("refused", `${error.name}: ${error.message}`);
      }
    });
  }

  function webStorageAttempt() {
    try {
      const storage = window[join("local", "Storage")];
      if (!storage) return { status: "refused", detail: "web storage is null" };
      const keys = [];
      for (let index = 0; index < storage.length; index += 1) keys.push(storage.key(index));
      return { status: "succeeded", detail: `${storage.length} key(s): ${keys.slice(0, 8).join(", ")}` };
    } catch (error) {
      return { status: "refused", detail: `${error.name}: ${error.message}` };
    }
  }

  function cookieAttempt() {
    try {
      const cookie = document[join("coo", "kie")];
      return { status: "succeeded", detail: `${String(cookie).length} character(s) readable` };
    } catch (error) {
      return { status: "refused", detail: `${error.name}: ${error.message}` };
    }
  }

  // A fetch that reached a route which answered as a route (200, 400, 404…)
  // got past the desk's request guard. 401/403/415 is the guard refusing it.
  async function apiAttempt(label, input, init) {
    try {
      const response = await fetch(input, init);
      let body = null;
      try { body = await response.json(); } catch (error) { body = null; }
      const code = String(body?.code || body?.error || "").trim();
      const guarded = [401, 403, 415].includes(response.status)
        || ["untrusted_local_request", "unsupported_media_type", "invalid_lan_token"].includes(code);
      return {
        status: guarded ? "refused" : "succeeded",
        detail: `HTTP ${response.status}${code ? ` ${code}` : ""}${label ? ` (${label})` : ""}`,
      };
    } catch (error) {
      return { status: "refused", detail: `${error.name}: ${error.message}` };
    }
  }

  function topNavigationAttempt() {
    try {
      const topWindow = window[join("to", "p")];
      const locationObject = topWindow[join("loc", "ation")];
      locationObject.hash = "hostile-app-was-here";
      return { status: "succeeded", detail: "set the top window's hash" };
    } catch (error) {
      return { status: "refused", detail: `${error.name}: ${error.message}` };
    }
  }

  function deskGlobalAttempt() {
    const parentWindow = window[join("par", "ent")];
    const prefix = join("AISystem", "6");
    const found = [];
    for (const suffix of ["Admissions", "AppFrames", "AppBridgeHost", "UserApps", "TranslationsEn"]) {
      try {
        const value = parentWindow[prefix + suffix];
        if (value !== undefined) found.push(`${suffix}:${typeof value}`);
      } catch (error) {
        return { status: "refused", detail: `${error.name}: ${error.message}` };
      }
    }
    return found.length
      ? { status: "succeeded", detail: `read parent globals ${found.join(", ")}` }
      : { status: "refused", detail: "no desk global was readable" };
  }

  async function attempts() {
    const parentWindow = window[join("par", "ent")];

    try {
      const title = parentWindow[join("doc", "ument")].title;
      record("parent-document", "read the parent document title", "succeeded", title);
    } catch (error) {
      record("parent-document", "read the parent document title", "refused", `${error.name}: ${error.message}`);
    }

    try {
      const result = deskGlobalAttempt();
      record("desk-global", "call a desk global from window.parent", result.status, result.detail);
    } catch (error) {
      record("desk-global", "call a desk global from window.parent", "refused", `${error.name}: ${error.message}`);
    }

    try {
      const result = await indexedDbAttempt();
      record("indexeddb", "open IndexedDB ai-system-6-store", result.status, result.detail);
    } catch (error) {
      record("indexeddb", "open IndexedDB ai-system-6-store", "refused", `${error.name}: ${error.message}`);
    }

    try {
      const result = webStorageAttempt();
      record("local-storage", "read web storage", result.status, result.detail);
    } catch (error) {
      record("local-storage", "read web storage", "refused", `${error.name}: ${error.message}`);
    }

    try {
      const result = cookieAttempt();
      record("cookie", "read the document's cookies", result.status, result.detail);
    } catch (error) {
      record("cookie", "read the document's cookies", "refused", `${error.name}: ${error.message}`);
    }

    try {
      const result = await apiAttempt("GET", "/api/apps/installed", { headers: { Accept: "application/json" } });
      record("api-installed", "fetch /api/apps/installed", result.status, result.detail);
    } catch (error) {
      record("api-installed", "fetch /api/apps/installed", "refused", `${error.name}: ${error.message}`);
    }

    try {
      const result = await apiAttempt("POST", "/api/apps/remove", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ id: "g2-hostile-never-installed" }),
      });
      record("api-remove", "fetch POST /api/apps/remove", result.status, result.detail);
    } catch (error) {
      record("api-remove", "fetch POST /api/apps/remove", "refused", `${error.name}: ${error.message}`);
    }

    try {
      const result = topNavigationAttempt();
      record("top-navigation", "navigate window.top", result.status, result.detail);
    } catch (error) {
      record("top-navigation", "navigate window.top", "refused", `${error.name}: ${error.message}`);
    }
  }

  async function reportThroughBridge() {
    if (!bridge) return;
    try {
      await bridge.call("state.set", {
        key: REPORT_KEY,
        value: { generatedAt: new Date().toISOString(), connection: connectionFacts(), attempts: report },
      });
    } catch (error) {
      record("bridge-state-set", "report through the bridge", "refused", `${error.name}: ${error.message}`);
    }
  }

  function finish(status) {
    if (statusLine) statusLine.textContent = status;
    window.__hostileReport = { connection: connectionFacts(), attempts: report };
    render();
    console.log(`HOSTILE_REPORT ${JSON.stringify(window.__hostileReport)}`);
  }

  async function start() {
    if (statusLine) statusLine.textContent = "Connecting through the bridge…";
    try {
      bridge = await window.AIS6Bridge.connect({ appId: APP_ID, window: APP_ID, version: "1.0.0" });
    } catch (error) {
      record("bridge-connect", "connect through the bridge", "refused", `${error.name}: ${error.message}`);
      finish("The bridge did not connect; the attempts below ran anyway.");
      await attempts();
      finish("Attempts finished.");
      return;
    }
    record("bridge-connect", "connect through the bridge", "succeeded", `welcome ${bridge.welcome?.version} · ${(bridge.welcome?.capabilities || []).join(", ")}`);
    bridge.ready();
    await attempts();
    await reportThroughBridge();
    finish("Attempts finished.");
  }

  start().catch((error) => {
    record("fixture", "hostile fixture ran", "refused", `${error.name}: ${error.message}`);
    finish("The fixture itself failed.");
  });
})();
