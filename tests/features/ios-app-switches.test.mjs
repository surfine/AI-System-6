// iPhone and iPad apps are switches in Control Panel > General (owner ruling 2026-11-28): one row
// and one switch per bundled app, the GPL apps listed with their switch off and disabled beside
// "Only on the Mac" and the reason. A change goes to the in-process server (the record) and to
// this browser's copy, which app-admissions.js reads at load, and the desk restarts; on iOS a
// switched-off app leaves the desk, elsewhere the copy means nothing.

import vm from "node:vm";
import { parseHTML } from "linkedom";
import { createFeatureTest, read } from "../helpers/feature-test-harness.mjs";
import { createAppBoot } from "../helpers/app-boot.mjs";
import { compileDeskStubbedIife } from "../helpers/esm-desk-host.mjs";

const switchesBundle = await compileDeskStubbedIife("app/features/ios-app-switches.ts");

const test = createFeatureTest("ios-app-switches");

function storage(initial = {}) {
  const map = new Map(Object.entries(initial));
  return { map, getItem: (k) => (map.has(k) ? map.get(k) : null), setItem: (k, v) => map.set(k, String(v)), removeItem: (k) => map.delete(k) };
}
const EN = {
  ios_app_switches: "Apps", ios_app_switches_note: "Every app comes inside this app.",
  ios_app_switch_mac_only: (r) => `Only on the Mac: ${r}`, ios_app_switch_failed: (d) => `The switch did not change: ${d}`,
};
const listing = (off = []) => ({
  ok: true,
  apps: [
    { id: "typecycle", name: { en: "Typecycle", zh: "字行车" }, enabled: !off.includes("typecycle") },
    { id: "plaintext", name: { en: "明文", zh: "明文" }, enabled: !off.includes("plaintext") },
  ],
  unavailable: [{ id: "doom", name: { en: "DOOM", zh: "DOOM" }, licence: "GPL-2.0", reason: "GPL-2.0 licence: an App Store app may not carry it.", reason_zh: "GPL-2.0 授权。" }],
  pending: [],
});

function load({ server, copy }) {
  const { document, window: linkedWindow } = parseHTML('<html><body><div id="control-panel-general"></div></body></html>');
  const posts = [];
  const restarts = [];
  const local = storage(copy ? { "ais6.appSwitches.v1": JSON.stringify(copy) } : {});
  const context = {
    document, MutationObserver: linkedWindow.MutationObserver || class { observe() {} }, localStorage: local, currentLanguage: "en", console,
    tr: (k, ...a) => (typeof EN[k] === "function" ? EN[k](...a) : EN[k] ?? k),
    AISystem6Capabilities: { requestService: async (name) => {
      if (name !== "apps.installed") throw new Error(`unexpected service ${name}`);
      return new Response(JSON.stringify(server.listing), { headers: { "content-type": "application/json" } });
    } },
    AISystem6ApiOrigin: {
      fetch: async (url, init = {}) => {
        if (url === "/api/apps/installed") return new Response(JSON.stringify(server.listing), { headers: { "content-type": "application/json" } });
        const body = JSON.parse(init.body);
        posts.push([url, body.id]);
        const reply = server.reply ? server.reply(url, body) : { ok: true, id: body.id };
        return new Response(JSON.stringify(reply), { status: reply.ok ? 200 : 501, headers: { "content-type": "application/json" } });
      },
    },
  };
  context.window = context;
  vm.createContext(context);
  context.exposeDeskGlobals = () => {};
  vm.runInContext(switchesBundle, context);
  context.AISystem6IosAppSwitches.restart = () => restarts.push(local.map.get("ais6.appSwitches.v1"));
  return { context, document, posts, restarts, local };
}
const tick = () => new Promise((r) => setTimeout(r, 0));

{
  const { context, document, restarts } = load({ server: { listing: listing() }, copy: { off: [] } });
  await context.AISystem6IosAppSwitches.show();
  const section = document.querySelector('#control-panel-general [data-control-job="app-switches"]');
  const rows = [...document.querySelectorAll("[data-app-switch]")].map((row) => ({ id: row.dataset.appSwitch, input: row.querySelector("input"), text: row.textContent }));
  test.assert(section && section.querySelector("h3").textContent === "Apps" && rows.map((r) => r.id).join() === "typecycle,plaintext,doom",
    "General holds one row per app: the bundled ones, then the GPL ones");
  test.assert(rows[0].input.checked && !rows[0].input.disabled && rows[0].text.includes("Typecycle") && restarts.length === 0,
    "a bundled app that is on shows a working switch, ticked");
  test.assert(!rows[2].input.checked && rows[2].input.disabled && rows[2].text.includes("Only on the Mac: GPL-2.0 licence"),
    "a GPL app is listed with its switch off and disabled, beside \"Only on the Mac\" and its reason");
}
{
  const { context, document, posts, restarts, local } = load({ server: { listing: listing() }, copy: { off: [] } });
  await context.AISystem6IosAppSwitches.show();
  const input = document.querySelector('[data-app-switch="typecycle"] input');
  input.checked = false;
  input.dispatchEvent(new document.defaultView.Event("change"));
  await tick(); await tick(); await tick();
  test.assert(posts.length === 1 && posts[0][0] === "/api/apps/remove" && posts[0][1] === "typecycle"
    && JSON.parse(local.map.get("ais6.appSwitches.v1")).off.join() === "typecycle" && restarts.length === 1,
    "switching an app off asks the server, copies the switches for the next load, and restarts the desk");
}
{
  const { context, document, posts, restarts } = load({ server: { listing: listing(), reply: () => ({ ok: false, code: "mac_only", error: "Only available on the Mac." }) }, copy: { off: [] } });
  await context.AISystem6IosAppSwitches.show();
  const input = document.querySelector('[data-app-switch="plaintext"] input');
  input.checked = false;
  input.dispatchEvent(new document.defaultView.Event("change"));
  await tick(); await tick(); await tick();
  const error = document.querySelector('[data-control-job="app-switches"] [role="status"]');
  test.assert(posts.length === 1 && input.checked === true && !input.disabled && !error.hidden && error.textContent.includes("did not change") && restarts.length === 0,
    "a refused switch springs back and says why, and the desk does not restart");
}
{
  const { context, restarts } = load({ server: { listing: listing(["plaintext"]) }, copy: { off: [] } });
  await context.AISystem6IosAppSwitches.show();
  test.assert(restarts.length === 1 && JSON.parse(restarts[0]).off.join() === "plaintext",
    "a copy that drifted from the server's record is rewritten and the desk restarts to admit the right apps");
}

// The desk at load: on iOS a switched-off app is not on the desk; on the web the copy means nothing.
{
  const commands = async (platform) => {
    const local = storage({ "ais6.appSwitches.v1": JSON.stringify({ off: ["typecycle"] }) });
    const vmw = await createAppBoot({ localStorage: local, AISystem6NativeShell: Object.freeze({ platform, version: "0", build: "0", bridge: 1, excludedApps: Object.freeze([]) }) });
    return new Set(vmw.run("AISystem6Runtime.listLazyCommands().join(',')").split(","));
  };
  const ios = await commands("ios"), web = await commands("web");
  test.assert(!ios.has("open-typecycle") && ios.has("open-bonsai-city") && web.has("open-typecycle"),
    "on iOS an app switched off leaves the desk at load; elsewhere the switches change nothing");
}

test.finish();
