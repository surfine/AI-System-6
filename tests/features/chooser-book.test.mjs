// Chooser book — executable contract.
//
// Chooser's MCP corner is the desk's AppleTalk switch: Inactive unless the
// writer chose Active, and the choice is what opens or closes the guest
// bridge. The rail itself is drawn on screen; this contract holds the
// switch, because that is what keeps outside agents off the desk.
//
// The window moved whole into TypeScript (stack plan P3):
// packages/desk-islands/src/windows/chooser/. features/chooser-book.js is now
// the installer; this contract loads the islands bundle, installs the window
// and drives the API the desk calls, exactly as before.

import vm from "node:vm";
import { installTrBridge } from "../helpers/i18n-bridge.mjs";
import { createAppBootVm } from "../helpers/app-boot-vm.mjs";
import { createFeatureTest, read } from "../helpers/feature-test-harness.mjs";

const test = createFeatureTest("chooser-book");
const installer = read("apps/desktop/app/features/chooser-book.js");
const runtimeSource = read("app/islands/desk-runtime.js");
const islandsSource = read("app/islands/desk-islands.js");
// Chooser window markup behaviour is proven by createAppBootVm below — do not
// re-read packages/desk-islands/src/windows/chooser for lane-1 pins.

function fakeDocument() {
  return {
    querySelector: () => null,
    querySelectorAll: () => [],
    getElementById: () => null,
    createElement: () => ({
      style: {},
      classList: { add() {}, toggle() {} },
      setAttribute() {},
      addEventListener() {},
      append() {},
      dataset: {},
    }),
    body: { classList: { add() {}, remove() {}, toggle() {} } },
  };
}

function load(storage, { executor, surface } = {}) {
  const calls = [];
  // A window is the global object in a browser; make the sandbox behave the
  // same so the bundle's `AISystem6Preact` reference resolves after the runtime
  // installs it.
  const sandbox = {};
  sandbox.window = sandbox;
  sandbox.document = fakeDocument();
  sandbox.localStorage = storage;
  // The runtime's deferred effects reach for the page's timers; a vm context
  // does not start with them.
  sandbox.setTimeout = setTimeout;
  sandbox.clearTimeout = clearTimeout;
  sandbox.queueMicrotask = queueMicrotask;
  // The islands bundle also carries windows whose modules read a desk service
  // at their own top level; the Chooser doesn't, but the bundle evaluates as
  // one script.
  sandbox.AISystem6InstanceResources = { create: () => ({ listen() {}, dispose() {}, disposed: false, size: 0 }) };
  sandbox.AISystem6GuestExecutor = executor || {
    start: (resume) => calls.push(`start:${resume}`),
    stop: () => calls.push("stop"),
  };
  if (surface) sandbox.AISystem6McpSurface = surface;
  vm.createContext(sandbox)
installTrBridge(sandbox);;
  vm.runInContext(runtimeSource, sandbox);
  vm.runInContext(islandsSource, sandbox);
  sandbox.AISystem6DeskIslands.installChooserWindow();
  return { book: sandbox.AISystem6ChooserBook, calls };
}

function memoryStorage(initial = {}) {
  const data = { ...initial };
  return { data, getItem: (key) => (key in data ? data[key] : null), setItem: (key, value) => { data[key] = String(value); } };
}

test.assertIncludes(installer, "installChooserWindow()", "chooser-book.js installs the TypeScript window");

{
  const { book } = load(memoryStorage());
  test.assert(book.isMcpActive() === false, "a desk that never chose is Inactive");
}

{
  const { book } = load({ getItem: () => { throw new Error("blocked"); }, setItem: () => { throw new Error("blocked"); } });
  test.assert(book.isMcpActive() === false, "storage that throws reads as Inactive");
}

{
  const storage = memoryStorage();
  const { book, calls } = load(storage);
  book.setMcpActive(true);
  test.assert(storage.data["ai-system6-mcp"] === "on" && book.isMcpActive(), "Active is remembered");
  test.assert(calls.at(-1) === "start:true", "Active opens the bridge, lifting an earlier stop");
  book.setMcpActive(false);
  test.assert(storage.data["ai-system6-mcp"] === "off" && !book.isMcpActive(), "Inactive is remembered");
  test.assert(calls.at(-1) === "stop", "Inactive closes the bridge");
}

test.assertIncludes(
  read("apps/desktop/app/core/boot.js"),
  'localStorage.getItem("ai-system6-mcp") === "on" && window.AISystem6GuestExecutor?.start?.()',
  "boot opens the guest bridge only when the writer chose Active",
);
test.assertIncludes(
  read("apps/desktop/app/core/guest-executor.js"),
  "if (resume) stopped = false;",
  "the bridge can be reopened after the switch closed it",
);

// Tool permissions: only departures from the level's default are stored, and
// a change-level tool can never be set to Allow (it asks every time).
{
  const approvals = { probe: { status: "approved", privilege: "change", tools: {} } };
  const { book } = load(memoryStorage(), {
    executor: {
      approvalFor: (name) => approvals[name],
      recordApproval: (name, entry) => { approvals[name] = entry; },
    },
    surface: {
      toolByName: (name) => ({ ais6_read: { level: "read" }, ais6_write: { level: "change" } })[name],
    },
  });
  book.setToolRule("probe", "ais6_write", "allow");
  test.assert(!("ais6_write" in (approvals.probe.tools || {})), "a change tool cannot be set to Allow");
  book.setToolRule("probe", "ais6_write", "off");
  test.assert(approvals.probe.tools.ais6_write === "off", "a change tool can be switched off");
  book.setToolRule("probe", "ais6_read", "ask");
  test.assert(approvals.probe.tools.ais6_read === "ask", "a read tool can ask each time");
  book.setToolRule("probe", "ais6_read", "allow");
  test.assert(!("ais6_read" in approvals.probe.tools), "returning to the default stores nothing");
  book.setMountedProjects("probe", ["p1", "p1", "p2"]);
  test.assert(JSON.stringify(approvals.probe.projects) === '["p1","p2"]', "a guest can be limited to chosen projects");
  book.setMountedProjects("probe", []);
  test.assert(!("projects" in approvals.probe), "an empty mount list means it follows the open project again");
}
{
  const guestTools = read("apps/desktop/app/features/guest-tools.js");
  test.assertIncludes(guestTools, "checkProjectMount(name, args, guest);", "the page checks the project mount before a tool runs");
  test.assertIncludes(guestTools, "result.projects.filter((entry) => mounted.has(entry.projectId))", "list_projects shows a limited guest only its projects");
}
{
  const routes = read("apps/server/server/routes/mcp.js");
  test.assertIncludes(routes, '"tool-off"', "the server refuses a tool the writer switched off");
  test.assertIncludes(routes, "filter((tool) => !off.has(tool.name))", "a switched-off tool leaves the guest's tool list");
  test.assertIncludes(read("apps/desktop/app/features/guest-tools.js"), "await checkToolRule(name, guest);", "the page asks or refuses before a tool runs");
}

// Recent calls: the server's audit ring reaches the page on connect and with
// every call, so the list survives a reload of the page.
test.assertIncludes(read("apps/server/server/agent-executor.js"), "activity: guestActivity(deskId)", "the executor hello carries the audit ring");
{
  const executor = read("apps/desktop/app/core/guest-executor.js");
  test.assertIncludes(executor, 'addEventListener("guest.activity"', "the page listens for each new call");
  test.assertIncludes(executor, "activity: () => state.activity.slice()", "the page exposes the calls to Chooser");
}
{
  const vmw = createAppBootVm();
  await vmw.settleBoot();
  await vmw.run("windowRegistry.chooser.lazy.ensure()").catch(() => {});
  await vmw.run('window.AISystem6WindowManager.openWindow("chooser")').catch(() => {});
  await vmw.waitFor(() => vmw.run('document.querySelectorAll(".chooser-drivers [data-chooser-driver]").length') === 6);
  const surface = vmw.run(`(() => {
    const win = window.AISystem6WindowManager.getWindow("chooser");
    return {
      callList: !!win.querySelector("#chooser-call-list"),
      callExport: !!win.querySelector("#chooser-calls-export"),
      guestList: !!win.querySelector("#chooser-guest-list"),
      serverList: !!win.querySelector("#chooser-server-list"),
      addServer: !!win.querySelector("#chooser-add-server"),
      invite: win.querySelector("#chooser-guest-invite")?.dataset?.balloonHelp || "",
      rotate: win.querySelector("#chooser-guest-rotate")?.dataset?.balloonHelp || "",
    };
  })()`);
  test.assert(surface.callList === true, "Chooser lists recent calls");
  test.assert(surface.callExport === true, "the calls can be exported");
  test.assert(surface.guestList === true, "Chooser carries the guest list");
  test.assert(surface.serverList === true, "Chooser carries the server list");
  test.assert(surface.addServer === true, "Chooser can add a server");
  test.assert(surface.invite === "balloon_chooser_guest_invite", "Chooser Invite explains the token path");
  test.assert(surface.rotate === "balloon_chooser_guest_rotate", "Chooser New Desk Name explains revoke");
  test.assert(
    surface.invite === "balloon_chooser_guest_invite" && !!vmw.run('document.getElementById("chooser-guest-invite")'),
    "Chooser can mint an invitation",
  );
}

test.finish();
