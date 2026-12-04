// Extracted-app bridge — the desk's half, protocol 1.
//
// An extracted app runs from /apps/<id>/ in an iframe and reaches the desk
// only through this host: one MessagePort per frame, a closed envelope, a
// closed error set, and capabilities the app's manifest declared and the desk
// granted. A built-in keeps its same-origin frame; an app the writer installed
// through Get More is sandboxed (opaque origin), so its hello is accepted by
// `event.source === frame.contentWindow` and its welcome is posted with target
// origin "*" (a specific origin is dropped for an opaque-origin window). Contract: internal/plans/APP-EXTRACTION-PLAN-2026-11-11.md
// section 3; the app's half is packages/app-kit/ais6-bridge.js.
//
// Lazy. Nothing on the boot path names this file; the first window that holds
// an extracted app loads it. The desk never reaches into a frame's document
// and never asks a frame anything synchronously: menu availability is pushed
// by the app and answered from a cache, and peek / minimize draw the last
// picture the app handed over.
//
// App state lives in the storage port's appState space (database
// `ai-system-6-apps`, store `state`, key [groupId, key]). The abandoned
// `ai-system-6-db` is never opened here.
//
// TypeScript since P4 pre batch 10 (was app/features/app-bridge-host.js, which
// is now the installer): model.ts holds the protocol's pure parts, this file
// the desk half. installAppBridgeHost() runs when the classic installer loads,
// at the slot the classic file held in ensureAppHost, and defines exactly what
// the classic module defined: window.AISystem6AppBridgeHost and
// window.AISystem6AppBridgeHostLoaded. Every desk namespace it reads is typed
// once in classic-desk.d.ts (AppBridgeHostDesk).

import {
  activeProjectId,
  applyTheme,
  chatFiles,
  currentLanguage,
  getCurrentTheme,
  insertFilesIntoFileFloppy,
} from "../../../../app.ts";
import { loadClassicScriptOnce } from "../../../core/config.ts";
import { buildImageAttachments, saveImageAttachments } from "../../../core/image-attachments.ts";
import { showInputDialog } from "../../../core/modal.ts";
import { markDeskDirty, setStatus } from "../../../core/persistence-status.ts";
import { updateMenuState } from "../../../core/window-manager.ts";
import { workspaceProfile } from "../../../core/workspace-profile.ts";
import { contentHash, nextAvailableFileName } from "../../../features/documents-chat.ts";
import { getActiveProject } from "../../../features/project-disk.ts";
import { ensureFolder } from "../../../features/scrapbook.ts";
import {
  ACCESS_PROFILE_WAIT_MS,
  approximateSize,
  bytesOf,
  CAPABILITIES,
  CLIP_IMAGE_MAX_EDGE,
  CLIP_MAX_BYTES,
  CLIP_MAX_ITEMS,
  CONTEXT_KINDS,
  CONTEXT_VALUE_LIMIT,
  clipItem,
  createEndpoint,
  type Endpoint,
  ERROR_CODES,
  FILE_ACCESS_ORDER,
  grantedCapabilities,
  HELLO_TIMEOUT_MS,
  HostError,
  INTENT_TIMEOUT_MS,
  KIT_TOKENS_URL,
  KIT_URL,
  LIFECYCLE_GRACE_MS,
  type Params,
  PROTOCOLS,
  READY_TIMEOUT_MS,
  REQUEST_TIMEOUT_MS,
  refuse,
  SNAPSHOT_REPLY_MS,
  STATE_VALUE_LIMIT,
  sanitizeAppLaunch,
  stateKey,
} from "./model.ts";
import { renderDocuments } from "../documents/window.ts";
import { renderProjectDisks } from "../project-disk/window.ts";

// biome-ignore lint/suspicious/noExplicitAny: project records, sessions and app params are the desk's untyped JSON
type Loose = any;

/** The desk namespaces the host reads (classic-desk.d.ts), read at call time. */
const desk = (): AppBridgeHostDesk => window as unknown as AppBridgeHostDesk;
const storage = () => desk().AISystem6StoragePort;

const publishedByWindow = new Map<string, Readonly<{ kind: string; value: unknown; updatedAt: string }>>();
const sessions = new Set<Loose>();
const sessionsByWindow = new WeakMap<object, Loose>();
let messageListening = false;

// Copy-once import of a group's saves from the desk origin's localStorage,
// where the app kept them before it was extracted (plan 1A.3). It runs only
// while the group has no state of its own, parses each value the way the app
// wrote it (JSON, else the raw string), and records where the copy came from
// under `_import`. The legacy keys are never removed.
async function importLegacyState(groupId: unknown, prefix: unknown): Promise<Loose> {
  if (!groupId || !prefix) return { imported: 0, reason: "invalid" };
  const group = groupId as string;
  const head = prefix as string;
  const existing = await storage().appState.keys(group);
  if (existing?.length) return { imported: 0, reason: "has-state" };
  const entries: [string, string | null][] = [];
  try {
    for (let index = 0; index < localStorage.length; index += 1) {
      const name = localStorage.key(index);
      if (name?.startsWith(head) && name.length > head.length)
        entries.push([name.slice(head.length), localStorage.getItem(name)]);
    }
  } catch {
    return { imported: 0, reason: "unavailable" };
  }
  if (!entries.length) return { imported: 0, reason: "nothing" };
  const parse = (raw: Loose) => {
    try {
      return JSON.parse(raw);
    } catch {
      return raw;
    }
  };
  await storage().appState.putMany(group, [
    ...entries.map(([key, raw]) => ({ key, value: parse(raw) })),
    {
      key: "_import",
      value: {
        migratedFrom: "localStorage",
        prefix: head,
        keys: entries.map(([key]) => key),
        at: new Date().toISOString(),
      },
    },
  ]);
  return { imported: entries.length };
}

// Copy-once import of saves an app kept in its own storage before it was
// extracted (plan 2A.3), key by key. `keys` maps a state key to its legacy
// sources, tried in order until one holds a value: { db, store, record } (a
// database of the app's own) or { local, raw? } (a localStorage key, parsed
// as JSON unless raw). A key is tried once: `_import` lists the keys already
// tried, so a save the app later removes is not brought back. A database
// that does not exist is never created by asking, and legacy data is left
// where it was.
function legacyDatabaseRecord(source: Loose): Loose {
  return storage().legacyAppRecord(source);
}
async function legacyDatabaseExists(name: Loose): Promise<Loose> {
  return storage().legacyAppDatabaseExists(name);
}
async function legacyValue(source: Loose): Promise<Loose> {
  if (source?.db) return (await legacyDatabaseExists(source.db)) ? legacyDatabaseRecord(source) : undefined;
  if (source?.local) {
    let raw: string | null = null;
    try {
      raw = localStorage.getItem(source.local);
    } catch {
      raw = null;
    }
    if (raw === null || raw === undefined) return undefined;
    if (source.raw) return raw;
    try {
      return JSON.parse(raw);
    } catch {
      return undefined;
    }
  }
  return undefined;
}
async function importLegacySources(groupId: unknown, keys: unknown): Promise<Loose> {
  if (!groupId || !keys || typeof keys !== "object") return { imported: 0, reason: "invalid" };
  const group = groupId as string;
  const table = keys as Record<string, Loose[]>;
  const startMeta: Loose = await storage().appState.get(group, "_import");
  const tried = new Set<string>(Array.isArray(startMeta?.keys) ? startMeta.keys : []);
  const pending = Object.keys(table).filter((key) => !tried.has(key));
  if (!pending.length) return { imported: 0, reason: "done" };
  const presentValues = await storage().appState.getMany(group, pending);
  const copies: [string, unknown][] = [];
  const sources: { key: string; from: string }[] = [];
  for (const key of pending) {
    if (presentValues[key] !== undefined) continue;
    for (const source of table[key] || []) {
      const value = await legacyValue(source);
      if (value === undefined) continue;
      copies.push([key, value]);
      sources.push({ key, from: source.db ? `indexedDB:${source.db}` : `localStorage:${source.local}` });
      break;
    }
  }
  // Fresh `_import` so a prior stores pass is kept when callers sequence them.
  const meta: Loose = await storage().appState.get(group, "_import");
  await storage().appState.putMany(group, [
    ...copies.map(([key, value]) => ({ key, value })),
    {
      key: "_import",
      value: {
        ...(meta && typeof meta === "object" ? meta : {}),
        migratedFrom: "app storage",
        keys: [...new Set([...(Array.isArray(meta?.keys) ? meta.keys : [...tried]), ...pending])],
        copied: [...(Array.isArray(meta?.copied) ? meta.copied : []), ...sources],
        at: new Date().toISOString(),
      },
    },
  ]);
  return { imported: copies.length };
}

// ---------------------------------------------------------------------------
// Desk facts the welcome and the appearance carry.

const languageNow = () => (typeof currentLanguage === "string" && currentLanguage === "en" ? "en" : "zh");
const readOnlyNow = () => desk().AISystem6WriteLease?.isReadOnly?.() === true;
const profileNow = () => (typeof workspaceProfile === "string" && workspaceProfile ? workspaceProfile : "desktop");

let kitTokensPromise: Promise<Loose[]> | null = null;
function kitTokenList(override: unknown): Promise<Loose[]> {
  if (Array.isArray(override)) return Promise.resolve(override);
  if (!kitTokensPromise) {
    kitTokensPromise = fetch(KIT_TOKENS_URL)
      .then((response) => (response.ok ? response.json() : { tokens: [] }))
      .then((data) => (Array.isArray(data?.tokens) ? data.tokens : []))
      .catch(() => []);
  }
  return kitTokensPromise;
}

// The desk's own @font-face rules, with absolute URLs, so a frame can draw
// the era fonts the font tokens name (plan section 5: the kit ships no
// fonts; the desk serves them). Read from the desk's stylesheets each time
// the appearance is sent, because an era's sheet arrives lazily.
function deskFontFaces(): string[] {
  const faces: string[] = [];
  const sheets: Loose[] = typeof document !== "undefined" ? [...(document.styleSheets || [])] : [];
  for (const sheet of sheets) {
    let rules: Loose = null;
    try {
      rules = sheet.cssRules;
    } catch {
      rules = null;
    }
    for (const rule of [...(rules || [])] as Loose[]) {
      if (!/^@font-face/i.test(rule.cssText || "")) continue;
      const base = sheet.href || document.baseURI;
      faces.push(
        String(rule.cssText).replace(/url\((["']?)([^"')]+)\1\)/g, (match, _quote, url) => {
          try {
            return `url("${new URL(url, base).href}")`;
          } catch {
            return match;
          }
        }),
      );
    }
  }
  return faces;
}

// One getComputedStyle on the window's pane, so a per-window appearance (as
// Theme Lab previews) is honoured. Never per frame: only on welcome and when
// the appearance or colour mode changes.
function appearancePayload(session: Loose): Loose {
  const anchor = session.windowEl?.applicationPane || session.windowEl || document.documentElement;
  const themed = anchor.closest?.("[data-theme]") || document.documentElement;
  const moded = anchor.closest?.("[data-color-mode]");
  const tokens: Record<string, string> = {};
  const cs = typeof getComputedStyle === "function" ? getComputedStyle(anchor) : null;
  // Specimen tokens: the desk's own control, placed hidden in the pane once
  // per specimen and read once, so an era whose control is not token-only
  // still reaches the kit as resolved values (plan 2A.1).
  const specimens = new Map<unknown, Loose>();
  const specimenStyle = (spec: unknown) => {
    if (specimens.has(spec)) return specimens.get(spec);
    let style: Loose = null;
    // "parent>child": the child is read inside its parent, for a desk rule
    // that styles a control's parts (a status bar's text).
    const steps = String(spec)
      .split(">")
      .map((step) => step.split("."));
    const makeable = steps.every(([tag]) => /^[a-z][a-z0-9]*$/.test(tag || ""));
    if (cs && makeable && typeof document.createElement === "function" && typeof anchor.appendChild === "function") {
      const chain = steps.map(([tag, ...classes]) => {
        const node = document.createElement(tag as string);
        for (const name of classes.filter(Boolean)) node.classList.add(name);
        return node;
      });
      chain.slice(1).forEach((node, index) => {
        (chain[index] as HTMLElement).appendChild(node);
      });
      const el = chain[chain.length - 1] as HTMLElement;
      const first = chain[0] as HTMLElement;
      el.textContent = "M";
      first.setAttribute("aria-hidden", "true");
      first.style.cssText = "position:absolute;visibility:hidden;pointer-events:none;left:0;top:0";
      anchor.appendChild(first);
      const live = getComputedStyle(el);
      style = Object.create(null);
      for (const entry of session.kitTokens || []) {
        if (entry?.specimen === spec && entry.property) {
          style[entry.property] = String(live.getPropertyValue(entry.property) || "").trim();
        }
      }
      first.remove();
    }
    specimens.set(spec, style);
    return style;
  };
  for (const entry of session.kitTokens || []) {
    if (!entry || !/^--kit-[a-z0-9-]+$/.test(entry.name || "")) continue;
    let value = "";
    if (entry.specimen) value = specimenStyle(entry.specimen)?.[entry.property] || "";
    else value = cs ? String(cs.getPropertyValue(entry.from) || "").trim() : "";
    if (!value && entry.fallback != null) value = String(entry.fallback);
    if (value.includes("url(")) {
      value = value.replace(/url\((["']?)([^"')]+)\1\)/g, (match, _quote, url) => {
        try {
          return `url("${new URL(url, document.baseURI).href}")`;
        } catch {
          return match;
        }
      });
    }
    if (value) tokens[entry.name] = value;
  }
  const media = (query: string) => {
    try {
      return !!window.matchMedia?.(query).matches;
    } catch {
      return false;
    }
  };
  const appearanceId = String(themed?.dataset?.theme || "system-6");
  return {
    fontFaces: deskFontFaces(),
    id: appearanceId,
    colorMode: moded?.dataset?.colorMode === "dark" ? "dark" : "light",
    // 1-bit chrome (Joyride's mono palette): the WINDOW's appearance id
    // (Theme Lab may preview another), not the desk's committed theme.
    oneBit: desk().AISystem6Theme?.hasCapability?.("one-bit-chrome", appearanceId) === true,
    touch: media("(pointer: coarse)"),
    reducedMotion: media("(prefers-reduced-motion: reduce)"),
    tokens,
    kitUrl: KIT_URL,
  };
}

// ---------------------------------------------------------------------------
// Appearance visits (plan 9.5, `appearance.visit`). One visit at a time on
// the whole desk: a session-only preview of a desk appearance, never the
// writer's Appearance. The writer's own committed change ends the visit, so
// nothing puts the old appearance back afterwards.

let visit: { theme: string; owner: unknown } | null = null; // { theme, owner }
function committedTheme(): string {
  return (
    desk().AISystem6Theme?.getCommittedTheme?.() || (typeof getCurrentTheme === "function" ? getCurrentTheme() : "")
  );
}
function previewTheme(theme: string): void {
  if (typeof applyTheme !== "function") refuse("unavailable", "no appearance switch");
  if (typeof getCurrentTheme === "function" && getCurrentTheme() === theme) return;
  applyTheme(theme, { persist: false, announce: false, saveDesk: false });
}
function startVisit(owner: unknown, theme: string): { theme: string } {
  const normalize = desk().AISystem6Theme?.normalizeThemeId;
  if (typeof normalize === "function" && normalize(theme) !== theme) refuse("invalid", `no appearance ${theme}`);
  visit = { theme, owner };
  previewTheme(theme);
  return { theme };
}
function endVisit(owner: unknown): { theme: null } {
  if (!visit || (owner && visit.owner !== owner)) return { theme: null };
  visit = null;
  const committed = committedTheme();
  if (committed && typeof getCurrentTheme === "function" && committed !== getCurrentTheme()) previewTheme(committed);
  return { theme: null };
}

// Public access (plan 9.5, `access.*`). The desk's fetch wrapper answers a
// `verification_required` 401 with its verification sheet and retries; a
// frame's fetch is not wrapped, so the app asks here.
function deploymentProfileNow(): string {
  return String(document.documentElement?.dataset?.deploymentProfile || "");
}
function announcedProfile(): Promise<string> {
  const now = deploymentProfileNow();
  if (now) return Promise.resolve(now);
  return new Promise((resolve) => {
    const done = () => {
      clearTimeout(timer);
      resolve(deploymentProfileNow());
    };
    const timer = setTimeout(done, ACCESS_PROFILE_WAIT_MS);
    document.addEventListener("ai-system6:capabilities", done, { once: true });
  });
}
async function accessSession(): Promise<{ profile: string; verified: boolean }> {
  const profile = await announcedProfile();
  if (profile !== "public") return { profile, verified: profile === "local" };
  let verified = false;
  try {
    verified = (await desk().AISystem6PublicAccess?.hasSession?.()) === true;
  } catch {
    verified = false;
  }
  return { profile, verified };
}
async function accessVerify(): Promise<{ verified: boolean }> {
  const gate = desk().AISystem6PublicAccess;
  if (!gate?.ensureSession) return { verified: deploymentProfileNow() !== "public" };
  try {
    await gate.ensureSession();
    return { verified: true };
  } catch {
    return { verified: false };
  }
}

// ---------------------------------------------------------------------------
// Project files: the descriptor every files.* answer uses.

function projectFiles(): Loose[] | null {
  return typeof chatFiles !== "undefined" && Array.isArray(chatFiles) ? (chatFiles as Loose[]) : null;
}
function projectIdNow(): string {
  return String(
    (typeof getActiveProject === "function" ? getActiveProject()?.id : "") ||
      (typeof activeProjectId !== "undefined" ? activeProjectId : "") ||
      "",
  );
}
function findFile(id: unknown): Loose {
  return projectFiles()?.find((file) => file?.id === id) || null;
}
function itemKind(item: Loose): string {
  return desk().AISystem6ApplicationRegistry?.itemKind?.(item) || String(item?.type || "");
}
function hashOf(body: unknown): string {
  return typeof contentHash === "function" ? contentHash(body) : "";
}
function describeFile(item: Loose, { withBody = true }: { withBody?: boolean } = {}): Loose {
  const bytes = withBody && typeof item.body !== "string" ? bytesOf(item) : null;
  return {
    ...(bytes ? { bytes } : {}),
    id: item.id,
    name: String(item.name || ""),
    kind: itemKind(item),
    artifactKind: String(item.artifactKind || ""),
    ...(withBody && typeof item.body === "string" ? { body: item.body } : {}),
    format: String(item.format || ""),
    hash: String(item.hash || hashOf(String(item.body || ""))),
    updatedAt: String(item.updatedAt || ""),
    projectId: String(item.projectId || ""),
  };
}

async function commitFile(file: Loose): Promise<Loose> {
  const stores = desk().AISystem6StateStores;
  if (typeof stores?.projects?.commit === "function") {
    await stores.projects.commit((draft: Loose) => {
      const index = draft.chatFiles.findIndex((entry: Loose) => entry.id === file.id);
      if (index >= 0) draft.chatFiles[index] = file;
      else draft.chatFiles.unshift(file);
    });
  } else {
    const files = projectFiles();
    if (!files) refuse("unavailable", "no project store");
    const list = files as Loose[];
    const index = list.findIndex((entry) => entry.id === file.id);
    if (index >= 0) list[index] = file;
    else list.unshift(file);
    const deskState = desk().AISystem6DeskState;
    if (typeof deskState?.saveDeskState === "function" && !(await deskState.saveDeskState()))
      refuse("unavailable", "save failed");
  }
  if (typeof renderDocuments === "function") renderDocuments();
  if (typeof renderProjectDisks === "function") renderProjectDisks();
  return findFile(file.id) || file;
}

function downloadExport({ name, mime, body, bytes }: Params): void {
  const blob = new Blob(
    [(bytes instanceof ArrayBuffer || ArrayBuffer.isView(bytes) ? bytes : String(body ?? "")) as BlobPart],
    {
      type: String(mime || "application/octet-stream"),
    },
  );
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = String(name || "export");
  document.body.appendChild(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

// ---------------------------------------------------------------------------
// The exchange with Bonsai City (plan 9.9): a host-registered file kind,
// `micropolis-city`, answered from the Micropolis group's own state
// (`cities:index`, `city:<id>`). Frames reach it through files.pick /
// files.save with `kind`. A city travels as the classic .cty file (the
// desk's codec, micropolis-cty-codec.js, also used when the host encodes
// for the exchange). It is `unavailable` when the micropolis group is not
// admitted, which is the store build: the tree is deleted and the row with it.
const CITY_GROUP = "micropolis";
const CITY_KIND = "micropolis-city";
const CITY_INDEX = "cities:index";
async function cityCodec(): Promise<Loose> {
  if (!desk().AISystem6MicropolisCtyCodec) {
    const ensure = desk().AISystem6EnsureMicropolisCtyCodec;
    if (typeof ensure === "function") {
      await ensure().catch(() => null);
    } else if (typeof loadClassicScriptOnce === "function") {
      await loadClassicScriptOnce("app/features/micropolis-cty-codec.js").catch(() => null);
    }
  }
  return desk().AISystem6MicropolisCtyCodec || refuse("unavailable", "the .cty codec is not loaded");
}

// Desk service adapters (app-services.js): loaded the first time a frame
// calls service.request, the same way the Micropolis .cty codec is loaded.
async function appServicesTable(): Promise<Loose> {
  if (!desk().AISystem6AppServices) {
    const ensure = desk().AISystem6EnsureAppServices;
    if (typeof ensure === "function") {
      await ensure().catch(() => null);
    } else if (typeof loadClassicScriptOnce === "function") {
      await loadClassicScriptOnce("app/features/app-services.js").catch(() => null);
    }
  }
  return desk().AISystem6AppServices || null;
}
const withheldGroups = (): string[] =>
  desk().AISystem6OptionalApps?.withheld || desk().AISystem6NativeShell?.excludedApps || [];
const cityExchange = {
  kind: CITY_KIND,
  available(): boolean {
    const row = desk().AISystem6Admissions?.windowRecord?.(CITY_GROUP);
    return row?.extracted === CITY_GROUP && !withheldGroups().includes(CITY_GROUP);
  },
  require(): void {
    if (!cityExchange.available()) refuse("unavailable", "Micropolis is not on this desk");
  },
  async list(): Promise<Loose[]> {
    cityExchange.require();
    const index = await storage().appState.get(CITY_GROUP, CITY_INDEX);
    return (Array.isArray(index) ? index : [])
      .filter((item: Loose) => item && typeof item.id === "string")
      .map((item: Loose) => ({
        id: item.id,
        name: String(item.name || ""),
        createdAt: String(item.createdAt || ""),
        updatedAt: String(item.updatedAt || ""),
        population: Number(item.population) || 0,
      }));
  },
  async read(id: unknown): Promise<Loose> {
    cityExchange.require();
    const record: Loose = await storage().appState.get(CITY_GROUP, `city:${String(id || "")}`);
    if (!record?.saveData) return null;
    return { id: record.id, name: String(record.name || ""), bytes: (await cityCodec()).encodeCty(record.saveData) };
  },
  async save({ name, bytes }: Params = {}): Promise<{ id: string }> {
    cityExchange.require();
    if (readOnlyNow()) refuse("read-only", "this desk is read-only");
    const codec = await cityCodec();
    let decoded: Loose;
    try {
      decoded = codec.decodeCty(bytes);
    } catch {
      refuse("invalid", "not a classic city file");
    }
    const now = new Date().toISOString();
    const id = typeof crypto?.randomUUID === "function" ? crypto.randomUUID() : `city-${Date.now()}`;
    const record = {
      id,
      name: String(name || "").trim() || "city",
      createdAt: now,
      updatedAt: now,
      schemaVersion: 1,
      population: Math.max(0, Number(decoded.saveData.totalPop) || 0),
      saveData: decoded.saveData,
    };
    const index = await storage().appState.get(CITY_GROUP, CITY_INDEX);
    const next = [
      ...(Array.isArray(index) ? index : []),
      { id, name: record.name, createdAt: now, updatedAt: now, population: record.population },
    ];
    await storage().appState.putMany(CITY_GROUP, [
      { key: `city:${id}`, value: record },
      { key: CITY_INDEX, value: next },
    ]);
    for (const other of sessions) {
      if (other.groupId === CITY_GROUP) {
        other.emit("state.changed", { key: `city:${id}` });
        other.emit("state.changed", { key: CITY_INDEX });
      }
    }
    return { id };
  },
};
// One-time city-read grants for the Micropolis → Bonsai hand-off (3.3 / 3.4):
// the desk records that a bonsaiCity session may call files.read for exactly
// one micropolis-city id; the read spends the grant. A grant unused for
// CITY_READ_GRANT_MS lapses. Pending grants wait for the session that will
// attach when the window first opens.
const CITY_READ_GRANT_MS = 60 * 1000;
const BONSAI_WINDOW = "bonsaiCity";
const BONSAI_GROUP = "bonsai-city";
type CityGrant = { id: string; expiresAt: number };
const cityReadGrants = new WeakMap<object, CityGrant>();
const pendingCityReadGrants = new Map<string, CityGrant>();
function bonsaiAdmitted(): boolean {
  const row = desk().AISystem6Admissions?.windowRecord?.(BONSAI_WINDOW);
  return row?.extracted === BONSAI_GROUP && !withheldGroups().includes(BONSAI_GROUP);
}
function grantMicropolisCityRead(id: unknown): void {
  const entry = { id: String(id), expiresAt: Date.now() + CITY_READ_GRANT_MS };
  const live = [...sessions].find((candidate) => candidate.windowName === BONSAI_WINDOW);
  if (live) {
    cityReadGrants.set(live, entry);
    pendingCityReadGrants.delete(BONSAI_WINDOW);
    return;
  }
  pendingCityReadGrants.set(BONSAI_WINDOW, entry);
}
function withdrawMicropolisCityRead(id: unknown): void {
  if (pendingCityReadGrants.get(BONSAI_WINDOW)?.id === String(id)) pendingCityReadGrants.delete(BONSAI_WINDOW);
  for (const candidate of sessions) {
    if (cityReadGrants.get(candidate)?.id === String(id)) cityReadGrants.delete(candidate);
  }
}
function claimPendingCityReadGrant(session: Loose): void {
  if (session.windowName !== BONSAI_WINDOW) return;
  const pending = pendingCityReadGrants.get(BONSAI_WINDOW);
  if (!pending) return;
  pendingCityReadGrants.delete(BONSAI_WINDOW);
  cityReadGrants.set(session, pending);
}
async function readGrantedMicropolisCity(session: Loose, id: unknown): Promise<Loose> {
  const want = String(id || "");
  const grant = cityReadGrants.get(session);
  if (!grant || grant.id !== want) refuse("not-permitted", "this Micropolis city was not handed to the app");
  if (Date.now() > (grant as CityGrant).expiresAt) {
    cityReadGrants.delete(session);
    refuse("not-permitted", "the Micropolis city grant has lapsed");
  }
  cityReadGrants.delete(session);
  const read = await cityExchange.read(want);
  if (!read) refuse("not-found", "the Micropolis city is gone");
  return { item: { id: read.id, name: read.name, kind: CITY_KIND, bytes: read.bytes } };
}
// The desk's picker over the list: a numbered question, as the desk asks
// for a skill or a conversation. `options.pickCity` replaces it.
async function pickCity(options: Loose): Promise<Loose> {
  const cities = await cityExchange.list();
  if (!cities.length) return null;
  if (typeof options?.pickCity === "function") {
    const chosen = await options.pickCity(cities);
    return cities.find((city) => city.id === chosen) || null;
  }
  if (typeof showInputDialog !== "function") refuse("unavailable", "no picker on this desk");
  const answer = await showInputDialog({
    message: cities.map((city, index) => `${index + 1}. ${city.name || city.id}`).join("\n"),
    placeholder: "1",
  });
  return cities[Number(String(answer || "").trim()) - 1] || null;
}

// Joyride's photo button: an image into the active project and a text card
// onto the File Floppy, with a run receipt. The only route a game has into
// a writer's project, and only on the player's own click (plan 5.3).
// Order matters: everything is checked and the images are built before the
// receipt is begun, so a refused clip leaves neither a write nor a receipt.
async function clipToProject(items: unknown, surface: string): Promise<Loose> {
  if (readOnlyNow()) refuse("read-only", "this desk is read only");
  if (!Array.isArray(items) || !items.length) refuse("invalid", "items is required");
  const list = items as Loose[];
  if (list.length > CLIP_MAX_ITEMS) refuse("invalid", `at most ${CLIP_MAX_ITEMS} items`);
  const checked = list.map(clipItem);
  if (checked.reduce((sum, item) => sum + item.bytes, 0) > CLIP_MAX_BYTES)
    refuse("invalid", `items exceed ${CLIP_MAX_BYTES} bytes`);
  const images = checked.filter((item) => item.kind === "image");
  const texts = checked.filter((item) => item.kind === "text");
  const receipts = desk().AISystem6RunReceipts;
  if (typeof receipts?.createReceipt !== "function" || typeof receipts.finishReceipt !== "function") {
    refuse("unavailable", "run receipts are not loaded");
  }
  if (images.length && (typeof buildImageAttachments !== "function" || typeof saveImageAttachments !== "function")) {
    refuse("unavailable", "image attachments are unavailable");
  }
  if (texts.length && typeof insertFilesIntoFileFloppy !== "function")
    refuse("unavailable", "the File Floppy is unavailable");
  const project: Loose = typeof getActiveProject === "function" ? getActiveProject() : null;
  const declined = (reason: string) => ({
    ok: false,
    reason,
    appId: "fileFloppy",
    receiptId: "",
    persisted: false,
    carded: false,
  });
  if (!project?.id) return declined("no-project");

  // Built, not yet saved. The builder skips a file it cannot use, and the
  // records carry the meta of the file at the same position, so a short
  // result is refused rather than labelled wrong.
  let built: Loose[] = [];
  if (images.length) {
    built = (await buildImageAttachments(
      images.map((item) => item.file),
      { projectId: project.id, surface, limit: images.length, maxEdge: CLIP_IMAGE_MAX_EDGE },
    )) as Loose[];
    if (!Array.isArray(built) || built.length !== images.length) return declined("invalid");
    built.forEach((record, index) => {
      const { alt, meta } = images[index] as (typeof images)[number];
      if (alt) record.alt = alt;
      record.cityId = meta.cityId ?? null;
      record.cityName = meta.cityName ?? null;
    });
  }

  const api = receipts as Loose;
  const created = await api.createReceipt({ projectId: project.id, sourceAppId: surface, intent: "clip" });
  if (!created?.ok)
    refuse(
      created?.reason === "read-only" ? "read-only" : "unavailable",
      String(created?.reason || "receipt not created"),
    );
  const receiptId = String(created.receiptId || "");
  const affected: Loose[] = [];
  let persisted = false;
  let carded = false;
  let failure = "";
  try {
    if (built.length) {
      saveImageAttachments(built);
      affected.push(...built.map((record) => record.id).filter(Boolean));
      project.updatedAt = new Date().toISOString();
      if (typeof markDeskDirty === "function") markDeskDirty("projects", project.id);
      const deskState = desk().AISystem6DeskState;
      persisted = typeof deskState?.saveDeskState === "function" ? Boolean(await deskState.saveDeskState()) : true;
    }
    if (texts.length) {
      const result = await insertFilesIntoFileFloppy(
        texts.map((item) => item.file),
        { source: surface, openAfter: "" },
      );
      const mounted = result?.mountedFileNames || [];
      carded = mounted.length > 0;
      affected.push(...mounted);
    }
  } catch (error) {
    failure = String((error as { message?: unknown })?.message || error);
  }
  // Whatever landed is reported as it is: a saved photo whose card failed
  // is still a saved photo (the old desk's "saved, no card").
  const landed = affected.length > 0;
  await api.finishReceipt(
    receiptId,
    landed
      ? { status: "completed", affectedObjectIds: affected, destination: "fileFloppy" }
      : { status: "failed", publicErrorReason: failure || "nothing was kept" },
  );
  return { ok: landed, reason: landed ? "" : "unavailable", appId: "fileFloppy", receiptId, persisted, carded };
}

// ---------------------------------------------------------------------------
// Sessions.

function sameOrigin(event: MessageEvent): boolean {
  return event.origin === location.origin;
}

// The only global `message` listener this host owns. It looks at `hello`
// and nothing else, and it answers only the frame each session created.
// Source identity is the check, never an origin string alone: a sandboxed
// user app's messages carry origin "null". A built-in is still held to its
// own origin, because its frame is not sandboxed.
function onWindowMessage(event: MessageEvent): void {
  const data = event.data;
  if (!data || typeof data !== "object" || data.ais6 !== "hello") return;
  const session = [...sessions].find(
    (candidate) => candidate.frame?.contentWindow && candidate.frame.contentWindow === event.source,
  );
  if (!session) return;
  if (!session.sandboxed && !sameOrigin(event)) return;
  session.acceptHello(data, event.source);
}

function ensureMessageListener(): void {
  if (messageListening) return;
  window.addEventListener("message", onWindowMessage);
  messageListening = true;
}

/**
 * Attach a bridge to a frame the desk created.
 *
 * options: { frame, windowEl, groupId, appId, windowName, version,
 *   capabilities (the manifest's list), services? (manifest service names),
 *   withhold?, launch?, strings?,
 *   kitTokens?, phone?, onShortcut?, activate?, pickFiles?, exportFile?,
 *   openWindow? (window.open: (windowName, session, launch?) → false refuses),
 *   onHost? (called with each host state: loading, ready, fail, crash),
 *   timeouts? }
 * The frame's `src` is the caller's; attach before setting it.
 */
function attach(options: Loose = {}): Loose {
  if (!options.frame) throw new TypeError("attach needs the frame it created");
  const groupId = String(options.groupId || "").trim();
  const appId = String(options.appId || "").trim();
  const windowName = String(options.windowName || "").trim();
  if (!groupId || !appId || !windowName) throw new TypeError("attach needs groupId, appId and windowName");

  const capabilities = grantedCapabilities(options);
  // Service names this window's manifest listed beside capabilities. The
  // host accepts service.request only for names in this set (and only when
  // the session was granted the `services` capability).
  const allowedServices = new Set((options.services || []).map(String).filter(Boolean));
  // service.request calls the frame may still cancel, by its requestId.
  const pendingServices = new Map<string, AbortController>();
  // Contracts shorten these; the desk uses the protocol's values.
  const limits = {
    hello: HELLO_TIMEOUT_MS,
    ready: READY_TIMEOUT_MS,
    lifecycle: LIFECYCLE_GRACE_MS,
    intent: INTENT_TIMEOUT_MS,
    snapshot: SNAPSHOT_REPLY_MS,
    ...(options.timeouts && typeof options.timeouts === "object" ? options.timeouts : {}),
  };
  const granted = new Set(capabilities);
  const fileAccess = new Map<string, string>();
  const receipts = new Set<string>();
  const readyWaiters: { resolve: (value: unknown) => void; reject: (reason: unknown) => void }[] = [];
  let endpoint: Endpoint | null = null;
  let port: MessagePort | null = null;
  let helloTimer: ReturnType<typeof setTimeout> | 0 = 0;
  // Counts hellos; a hello still waiting on the kit tokens when a newer one
  // arrives is dropped, so one frame never holds two live channels.
  let helloCount = 0;
  let menuCache: Loose = { available: {}, checked: {}, reasons: {} };
  let snapshot: Loose = null;
  let snapshotUrl: string | null = null;
  let mediaUnsub: (() => void) | null = null;

  const session: Loose = {
    groupId,
    appId,
    windowName,
    frame: options.frame,
    windowEl: options.windowEl || null,
    version: String(options.version || ""),
    // An installed user app's frame carries the sandbox attribute (see
    // extracted-apps.js). Its origin is opaque; the desk answers it by
    // source, and posts to it with target origin "*".
    sandboxed: options.sandboxed === true,
    capabilities: Object.freeze(capabilities),
    kitTokens: [],
    status: "waiting",
    acceptHello,
    request: (method: string, params?: Params, opts?: Loose) =>
      endpoint ? endpoint.call(method, params, opts) : Promise.reject(new HostError("unavailable", "not connected")),
    emit: (method: string, params?: Params) => !!endpoint?.emit(method, params),
    whenReady,
    menuState: () => menuCache,
    commandAvailable: (action: string) => session.status === "ready" && menuCache.available[action] === true,
    commandChecked: (action: string) => menuCache.checked[action] === true,
    command: (action: string, arg?: unknown) =>
      session
        .request("menu.command", { action, ...(arg === undefined ? {} : { arg }) })
        .then((result: Loose) => ({ handled: result?.handled === true }))
        .catch(() => ({ handled: false })),
    suspend: (params?: unknown) =>
      lifecycle("lifecycle.suspend", params && typeof params === "object" ? (params as Params) : {}),
    resume: () => lifecycle("lifecycle.resume"),
    dispose,
    heldSnapshot: () => snapshot,
    snapshotDataUrl,
    refreshSnapshot,
    grantFile: (id: unknown, mode = "read") => grantFile(id, mode),
    deliverIntent,
    notifyAppearance: () => endpoint?.emit("appearance.changed", appearancePayload(session)),
    notifyLanguage: () => endpoint?.emit("language.changed", { language: languageNow() }),
  };

  function setHost(host: string, text = ""): void {
    if (session.status === "failed" && host !== "fail") return;
    if (session.windowEl?.dataset) session.windowEl.dataset.host = host;
    if (typeof options.onHost === "function") options.onHost(host);
    if (text && typeof setStatus === "function") setStatus(text, { windowName });
  }

  // A failed session is final (a later hello is refused), so its port goes
  // quiet too: no app request is answered and no desk request is sent.
  function closeConnection(): void {
    mediaUnsub?.();
    mediaUnsub = null;
    endpoint?.close();
    endpoint = null;
    try {
      port?.close();
    } catch {
      /* already closed */
    }
    port = null;
  }

  function failSession(reason: string): void {
    session.status = "failed";
    closeConnection();
    setHost("fail");
    for (const waiter of readyWaiters.splice(0)) waiter.reject(new HostError("unavailable", reason));
  }

  function whenReady(timeout = limits.ready): Promise<unknown> {
    if (session.status === "ready") return Promise.resolve(session);
    if (session.status === "failed" || session.status === "disposed") {
      return Promise.reject(new HostError("unavailable", session.status));
    }
    return new Promise((resolve, reject) => {
      const waiter = { resolve, reject };
      readyWaiters.push(waiter);
      setTimeout(() => {
        const index = readyWaiters.indexOf(waiter);
        if (index < 0) return;
        readyWaiters.splice(index, 1);
        reject(new HostError("timeout", "app-timeout"));
      }, timeout);
    });
  }

  function grantFile(id: unknown, mode: string): void {
    const key = String(id || "");
    if (!key) return;
    if ((FILE_ACCESS_ORDER[mode] || 0) > (FILE_ACCESS_ORDER[fileAccess.get(key) as string] || 0))
      fileAccess.set(key, mode);
  }

  function writableFile(id: unknown): boolean {
    const mode = fileAccess.get(String(id || ""));
    return mode === "owned" || mode === "edit";
  }

  function requireCapability(name: string): void {
    if (!granted.has(name)) refuse("not-permitted", `capability ${name} was not granted`);
  }

  function requireWritable(): void {
    if (readOnlyNow()) refuse("read-only", "this desk is read only");
  }

  async function acceptHello(data: Loose, source: Loose): Promise<void> {
    // A sandboxed frame's origin is opaque: a specific target origin would
    // be dropped by the browser (measured in Chromium and WebKit), so its
    // welcome and refusals go with "*". Built-ins keep the exact origin.
    const targetOrigin = session.sandboxed ? "*" : location.origin;
    if (session.status === "failed") {
      source.postMessage({ ais6: "refused", code: "timeout", message: "the desk stopped waiting" }, targetOrigin);
      return;
    }
    if (session.status === "disposed") return;
    if (String(data.appId || "") !== appId || String(data.window || "") !== windowName) {
      source.postMessage(
        { ais6: "refused", code: "not-permitted", message: "this frame was opened for another app" },
        targetOrigin,
      );
      return;
    }
    if (!PROTOCOLS.includes(Number(data.protocol))) {
      source.postMessage(
        { ais6: "refused", code: "invalid", message: `protocol ${data.protocol} is not supported` },
        targetOrigin,
      );
      failSession("protocol");
      return;
    }
    clearTimeout(helloTimer);
    // A reloaded frame says hello again: the old port is closed first.
    closeConnection();
    helloCount += 1;
    const thisHello = helloCount;
    const kitTokens = await kitTokenList(options.kitTokens);
    // A newer hello arrived during the wait, or the session ended: this one
    // is superseded and opens no channel.
    if (thisHello !== helloCount || session.status === "failed" || session.status === "disposed") return;
    session.kitTokens = kitTokens;
    const channel = new MessageChannel();
    const own = channel.port1;
    port = own;
    const ep = createEndpoint((message, transfer) => own.postMessage(message, transfer));
    endpoint = ep;
    own.onmessage = (event) => ep.dispatch(event.data);
    if (typeof own.start === "function") own.start();
    installHandlers(ep);
    session.status = "connected";
    const welcome = {
      protocol: Number(data.protocol),
      appId,
      window: windowName,
      version: session.version,
      language: languageNow(),
      appearance: appearancePayload(session),
      capabilities: [...capabilities],
      readOnly: readOnlyNow(),
      profile: profileNow(),
      phone: Number(options.phone) || 0,
      launch: options.launch || null,
    };
    // Desk-made launches only: a non-array items must not throw the handshake.
    const launchItems: Loose[] = Array.isArray(options.launch?.items) ? options.launch.items : [];
    for (const item of launchItems) grantFile(item?.id, options.launch.intent === "edit" ? "edit" : "read");
    // One MessagePort per frame, bridge contract v1, sandboxed or not.
    source.postMessage({ ais6: "welcome", welcome }, targetOrigin, [channel.port2]);
  }

  function installHandlers(ep: Endpoint): void {
    // app → host events.
    ep.on("app.ready", () => {
      session.status = "ready";
      setHost("ready");
      for (const waiter of readyWaiters.splice(0)) waiter.resolve(session);
    });
    ep.on("app.status", (params) => {
      const hostRaw = typeof params.host === "string" ? params.host : "";
      const host = ["loading", "ready", "fail", "crash"].includes(hostRaw) ? hostRaw : "";
      const strings = (options.strings?.[languageNow()] || {}) as Record<string, string>;
      const key = typeof params.key === "string" ? params.key : "";
      const text = key && strings[key] ? strings[key] : String(params.text || "");
      if (host === "fail" || host === "crash") failSession(host);
      else if (host) setHost(host);
      if (text && typeof setStatus === "function") setStatus(text, { windowName });
    });
    ep.on("menu.state", (params) => {
      const plain = (value: unknown) =>
        value && typeof value === "object"
          ? Object.fromEntries(Object.entries(value).map(([key, flag]) => [String(key), flag === true]))
          : {};
      menuCache = Object.freeze({
        available: Object.freeze(plain(params.available)),
        checked: Object.freeze(plain(params.checked)),
        reasons: Object.freeze(params.reasons && typeof params.reasons === "object" ? { ...params.reasons } : {}),
      });
      // The desk's one menu pass (window-manager.js) recomputes availability
      // and check marks from this cache; there is no runtime-level refresh.
      if (typeof updateMenuState === "function") updateMenuState();
    });
    ep.on("window.setTitle", (params) => {
      const heading = session.windowEl?.querySelector?.(":scope > .title-bar > h2, :scope > .title-bar > h1");
      if (!heading) return;
      heading.removeAttribute("data-i18n");
      heading.textContent = String(params.title || "").slice(0, 200);
    });
    ep.on("window.activate", () => {
      if (typeof options.activate === "function") options.activate(session);
      else if (session.windowEl && typeof window.AISystem6WindowManager?.focusWindow === "function") {
        window.AISystem6WindowManager.focusWindow(session.windowEl);
      }
    });
    ep.on("input.shortcut", (params) => {
      const init = {
        key: String(params.key || ""),
        code: String(params.code || ""),
        metaKey: !!params.metaKey,
        ctrlKey: !!params.ctrlKey,
        altKey: !!params.altKey,
        shiftKey: !!params.shiftKey,
        bubbles: true,
        cancelable: true,
      };
      if (!init.metaKey && !init.ctrlKey) return;
      if (typeof options.onShortcut === "function") options.onShortcut(init, session);
      else (session.windowEl || document).dispatchEvent(new KeyboardEvent("keydown", init));
    });
    ep.on("window.snapshot", (params) => holdSnapshot(params));

    // app → host requests, by capability.
    ep.handle("state.get", async (params) => {
      requireCapability("state");
      const key = stateKey(params);
      const value = await storage().appState.get(groupId, key);
      return { value: value === undefined ? null : value };
    });
    ep.handle("state.set", async (params) => {
      requireCapability("state");
      const key = stateKey(params);
      requireWritable();
      if (approximateSize(params.value) > STATE_VALUE_LIMIT) refuse("invalid", "value exceeds 8 MB");
      await storage().appState.put(groupId, key, params.value);
      announceState(key);
      return {};
    });
    ep.handle("state.remove", async (params) => {
      requireCapability("state");
      const key = stateKey(params);
      requireWritable();
      await storage().appState.delete(groupId, key);
      announceState(key);
      return {};
    });
    ep.handle("state.keys", async (params) => {
      requireCapability("state");
      const prefix = typeof params.prefix === "string" ? params.prefix : "";
      const keys = await storage().appState.keys(groupId);
      return { keys: keys.filter((key) => key.startsWith(prefix)).sort() };
    });

    ep.handle("files.pick", async (params) => {
      requireCapability("files");
      if (params.kind !== undefined) {
        if (params.kind !== CITY_KIND) refuse("invalid", "unknown file kind");
        cityExchange.require();
        const city = await pickCity(options);
        const read = city ? await cityExchange.read(city.id) : null;
        return { items: read ? [{ id: read.id, name: read.name, kind: CITY_KIND, bytes: read.bytes }] : [] };
      }
      const picker = options.pickFiles || desk().AISystem6ProjectFilePicker?.pick;
      if (typeof picker !== "function") refuse("unavailable", "no project file picker on this desk");
      const kinds: string[] = Array.isArray(params.kinds) ? params.kinds.map(String) : [];
      const picked = await picker({ kinds, multiple: params.multiple === true, appId });
      const items = (Array.isArray(picked) ? picked : [])
        .map((entry: Loose) => (typeof entry === "string" ? findFile(entry) : entry))
        .filter((item: Loose) => item?.id && (!kinds.length || kinds.includes(itemKind(item))));
      for (const item of items) grantFile(item.id, "read");
      return { items: items.map((item: Loose) => describeFile(item)) };
    });
    ep.handle("files.read", async (params) => {
      requireCapability("files");
      if (params.kind !== undefined) {
        if (params.kind !== CITY_KIND) refuse("invalid", "unknown file kind");
        return readGrantedMicropolisCity(session, params.id);
      }
      const id = String(params.id || "");
      if (!fileAccess.has(id)) refuse("not-permitted", "this file was not handed to the app");
      const item = findFile(id);
      if (!item) refuse("not-found", "the file is gone");
      return { item: describeFile(item) };
    });
    ep.handle("files.create", async (params) => {
      requireCapability("files");
      requireWritable();
      const name = String(params.name || "").trim();
      if (!name) refuse("invalid", "name is required");
      if (params.bytes !== undefined) refuse("invalid", "binary project files arrive with their first consumer");
      if (typeof params.body !== "string") refuse("invalid", "body must be text");
      const projectId = projectIdNow();
      if (!projectId) refuse("unavailable", "no open project");
      const folder =
        params.folder && typeof ensureFolder === "function" ? ensureFolder(String(params.folder), null) : null;
      const folderId = folder?.id || null;
      const now = new Date().toISOString();
      const id =
        typeof crypto?.randomUUID === "function"
          ? `app-file-${crypto.randomUUID()}`
          : `app-file-${Date.now().toString(36)}`;
      const file = {
        id,
        projectId,
        folderId,
        type: String(params.kind || "text") === "text" ? "text" : refuse("invalid", "only text files in protocol 1"),
        ...(params.artifactKind ? { artifactKind: String(params.artifactKind) } : {}),
        name: typeof nextAvailableFileName === "function" ? nextAvailableFileName(name, folderId) : name,
        body: params.body,
        hash: hashOf(params.body),
        source: appId,
        createdAt: now,
        updatedAt: now,
      };
      const live = await commitFile(file);
      if (typeof markDeskDirty === "function") markDeskDirty("chatFiles", live.id);
      grantFile(live.id, "owned");
      return { id: live.id, hash: String(live.hash || "") };
    });
    ep.handle("files.save", async (params) => {
      requireCapability("files");
      if (params.kind !== undefined) {
        if (params.kind !== CITY_KIND) refuse("invalid", "unknown file kind");
        return cityExchange.save(params);
      }
      const id = String(params.id || "");
      if (!writableFile(id))
        refuse("not-permitted", "the app may overwrite only files it created or was handed for editing");
      requireWritable();
      if (typeof params.baseHash !== "string" || !params.baseHash) refuse("invalid", "baseHash is required");
      if (params.bytes !== undefined) refuse("invalid", "binary project files arrive with their first consumer");
      if (typeof params.body !== "string") refuse("invalid", "body must be text");
      const item = findFile(id);
      if (!item) refuse("not-found", "the file is gone");
      const stored = String(item.hash || hashOf(String(item.body || "")));
      if (stored !== params.baseHash) refuse("conflict", "the file changed since the app read it");
      const next = { ...item, body: params.body, hash: hashOf(params.body), updatedAt: new Date().toISOString() };
      const live = await commitFile(next);
      if (typeof markDeskDirty === "function") markDeskDirty("chatFiles", live.id);
      return { hash: String(live.hash || "") };
    });
    ep.handle("files.export", (params) => {
      requireCapability("files");
      if (!String(params.name || "").trim()) refuse("invalid", "name is required");
      (options.exportFile || downloadExport)(params);
      return {};
    });

    // Run receipts: the host stamps project and app; the app touches only
    // receipts it began.
    const receiptsApi = (): Loose =>
      desk().AISystem6RunReceipts || refuse("unavailable", "run receipts are not loaded");
    const ownReceipt = (id: unknown) => {
      if (!receipts.has(String(id || ""))) refuse("not-permitted", "the app did not begin this receipt");
      return String(id);
    };
    const asIds = (value: unknown): string[] => (Array.isArray(value) ? value.map(String) : []);
    const reasonCode = (reason: unknown) =>
      reason === "read-only" ? "read-only" : reason === "missing" ? "not-found" : "unavailable";
    ep.handle("receipts.begin", async (params) => {
      requireCapability("receipts");
      requireWritable();
      const created = await receiptsApi().createReceipt({
        projectId: projectIdNow(),
        sourceAppId: appId,
        intent: String(params.intent || ""),
        inputObjectIds: asIds(params.inputObjectIds),
        provider: String(params.provider || ""),
        model: String(params.model || ""),
        sourceScope: params.sourceScope || null,
      });
      if (!created?.ok) refuse(reasonCode(created?.reason), String(created?.reason || "receipt not created"));
      receipts.add(created.receiptId);
      return { receiptId: created.receiptId };
    });
    ep.handle("receipts.update", async (params) => {
      requireCapability("receipts");
      const id = ownReceipt(params.receiptId);
      const patch: Params = {};
      for (const field of ["proposal", "attempts", "toolCalls", "provider", "model", "affectedObjectIds"]) {
        if (params[field] !== undefined) patch[field] = params[field];
      }
      const updated = await receiptsApi().updateReceipt(id, patch);
      if (!updated?.ok) refuse(reasonCode(updated?.reason), String(updated?.reason || "update failed"));
      return {};
    });
    ep.handle("receipts.finish", async (params) => {
      requireCapability("receipts");
      const id = ownReceipt(params.receiptId);
      const finished = await receiptsApi().finishReceipt(id, {
        status: String(params.status || "completed"),
        outputObjectIds: asIds(params.outputObjectIds),
        affectedObjectIds: params.affectedObjectIds === undefined ? null : asIds(params.affectedObjectIds),
        destination: String(params.destination || ""),
        publicErrorReason: String(params.publicErrorReason || ""),
      });
      if (!finished?.ok) refuse(reasonCode(finished?.reason), String(finished?.reason || "finish failed"));
      return {};
    });
    ep.handle("receipts.recordModelAnswer", async (params) => {
      requireCapability("receipts");
      requireWritable();
      const recorded = await receiptsApi().recordModelAnswer({
        projectId: projectIdNow(),
        sourceAppId: appId,
        intent: String(params.intent || ""),
        answerText: String(params.answerText || ""),
        provider: String(params.provider || ""),
        model: String(params.model || ""),
        attempts: Array.isArray(params.attempts) ? params.attempts : [],
        inputObjectIds: asIds(params.inputObjectIds),
        usage: params.usage || null,
      });
      if (!recorded?.ok) {
        refuse(
          recorded?.reason === "empty" ? "invalid" : reasonCode(recorded?.reason),
          String(recorded?.reason || "not recorded"),
        );
      }
      receipts.add(recorded.receiptId);
      return { receiptId: recorded.receiptId };
    });
    ep.handle("receipts.recordUserAction", async (params) => {
      requireCapability("receipts");
      const id = ownReceipt(params.receiptId);
      const recorded = await receiptsApi()?.recordUserAction?.(id, {
        action: String(params.action || ""),
        finalBodyHash: String(params.finalBodyHash || ""),
      });
      if (!recorded?.ok) {
        refuse(
          recorded?.reason === "invalid-action" ? "invalid" : reasonCode(recorded?.reason),
          String(recorded?.reason || "not recorded"),
        );
      }
      return {};
    });

    // Intents the app starts. Only files the app holds can be named.
    const registry = (): Loose =>
      desk().AISystem6ApplicationRegistry || refuse("unavailable", "no application registry");
    ep.handle("intent.dispatch", async (params) => {
      requireCapability("intents");
      // Phase 3A: the reader asks the desk's assistant about what it shows.
      // The anchor is registered under the app's own id, so an app can only
      // ask about itself; the desk sets the scope and pairs the windows.
      if (params.source !== undefined) {
        if (String(params.appId || "") !== "sideAsk" || String(params.intent || "") !== "ask") {
          refuse("not-permitted", "only the ask hand-over takes a source");
        }
        const anchor = desk().AISystem6SideAskAnchors?.[appId];
        if (typeof anchor?.ask !== "function") refuse("unavailable", "no assistant anchor for this app");
        const paired = await (anchor as Loose).ask(
          params.source && typeof params.source === "object" ? { ...params.source } : {},
          { windowName },
        );
        return { ok: paired !== false, reason: paired === false ? "not-paired" : "", appId: "sideAsk", receiptId: "" };
      }
      // Clip into the writer's project (Joyride's photo): items travel with
      // the call as blobs, not as file ids the host handed over.
      if (String(params.intent || "") === "clip") {
        if (String(params.appId || "") !== "fileFloppy") refuse("invalid", "clip goes to fileFloppy");
        return clipToProject(params.items, appId);
      }
      // Micropolis → Bonsai City: open a saved city by id. The desk opens
      // bonsaiCity with a desk-made launch and a one-time city-read grant;
      // the frame never starts another app itself (plan 3.4).
      if (String(params.intent || "") === "open" && params.items !== undefined) {
        if (groupId !== CITY_GROUP) refuse("not-permitted", "only Micropolis may open a city in Bonsai City");
        const items: Loose[] | null = Array.isArray(params.items) ? params.items : null;
        const item = items && items.length === 1 ? items[0] : null;
        const cityId = item && typeof item.id === "string" ? item.id : "";
        if (!item || (items as Loose[]).length !== 1 || item.kind !== CITY_KIND || !cityId) {
          refuse("invalid", "open needs one micropolis-city item with a string id");
        }
        if (String(params.appId || "") !== BONSAI_WINDOW || !bonsaiAdmitted()) {
          refuse("unavailable", "Bonsai City is not on this desk");
        }
        const cities = await cityExchange.list();
        if (!cities.some((city) => city.id === cityId)) refuse("not-found", "that Micropolis city is not saved");
        const frames = desk().AISystem6AppFrames;
        const opener = frames?.openWithLaunch;
        if (typeof opener !== "function") refuse("unavailable", "the extracted-app host is not loaded");
        // Granted before the open (the window's session may attach during
        // it) and withdrawn if the open fails, so no later Bonsai City
        // inherits a read it was not handed.
        grantMicropolisCityRead(cityId);
        let opened: unknown = false;
        try {
          opened = await (opener as Loose).call(frames, BONSAI_WINDOW, { micropolisRecordId: cityId });
        } finally {
          if (opened === false) withdrawMicropolisCityRead(cityId);
        }
        if (opened === false) refuse("unavailable", "Bonsai City could not be opened");
        return { ok: true };
      }
      const itemIds = asIds(params.itemIds);
      if (!itemIds.length) refuse("invalid", "itemIds is required");
      const items = itemIds.map((id) => {
        if (!fileAccess.has(id)) refuse("not-permitted", "this file was not handed to the app");
        return findFile(id) || refuse("not-found", "the file is gone");
      });
      const intent = String(params.intent || "");
      let target = String(params.appId || "");
      if (!target) {
        const resolved = registry().resolveApplicationForItem(items[0], intent);
        if (!resolved?.ok)
          return { ok: false, reason: String(resolved?.reason || "no-handler"), appId: "", receiptId: "" };
        target = resolved.appId;
      }
      const result = await registry()?.dispatchApplicationIntent?.(target, {
        intent,
        items,
        sourceAppId: appId,
        projectId: projectIdNow(),
        options: params.options && typeof params.options === "object" ? { ...params.options } : {},
      });
      return {
        ok: result?.ok === true,
        reason: String(result?.reason || ""),
        appId: String(result?.appId || target),
        receiptId: String(result?.receiptId || ""),
      };
    });
    ep.handle("intent.available", (params) => {
      requireCapability("intents");
      const id = String(params.itemId || "");
      if (!fileAccess.has(id)) refuse("not-permitted", "this file was not handed to the app");
      return registry()?.applicationObjectAvailability?.(
        id,
        String(params.intent || "open"),
        String(params.appId || ""),
      );
    });

    // One More's additions (plan 9.5); launch is Bonsai City's (plan 5.5).
    ep.handle("window.open", async (params) => {
      requireCapability("windows");
      const target = String(params.window || "");
      if (!target) refuse("invalid", "window is required");
      if (typeof options.openWindow !== "function") refuse("unavailable", "this desk opens no windows for apps");
      const launch = Object.hasOwn(params, "launch") ? sanitizeAppLaunch(params.launch) : undefined;
      const opened = await options.openWindow(target, session, launch);
      if (opened === false) refuse("not-permitted", `${target} is not a window of this app`);
      return { opened: true };
    });
    ep.handle("appearance.visit", (params) => {
      requireCapability("appearance");
      const theme = params.theme == null || params.theme === "" ? null : String(params.theme);
      return theme ? startVisit(session, theme) : endVisit(session);
    });
    ep.handle("access.session", () => {
      requireCapability("access");
      return accessSession();
    });
    ep.handle("access.verify", () => {
      requireCapability("access");
      return accessVerify();
    });

    // Defined in protocol 1, built with its first consumer (plan 3.6).
    ep.handle("model.request", () => {
      requireCapability("model");
      refuse("unavailable", "model calls arrive with their first consumer");
    });
    ep.handle("model.cancel", () => {
      requireCapability("model");
      refuse("unavailable", "model calls arrive with their first consumer");
    });

    // Desk services (plan 3.8): the frame names a service; the desk runs the
    // adapter with its own settings. A frame never sees a provider setting,
    // credential id or key — those stay inside the adapter.
    ep.handle("service.request", async (params) => {
      requireCapability("services");
      const name = String(params?.name || "").trim();
      if (!name) refuse("invalid", "name is required");
      if (!allowedServices.has(name)) refuse("not-permitted", `service ${name} is not on this window's list`);
      const requestId = params?.requestId == null ? "" : String(params.requestId);
      if (requestId && (requestId.length > 64 || pendingServices.has(requestId))) {
        refuse("invalid", "requestId must be short and not already pending");
      }
      const table = await appServicesTable();
      const adapter = table && typeof table[name] === "function" ? table[name] : null;
      if (!adapter) refuse("unavailable", `no adapter for ${name}`);
      // The adapter passes this signal to every request and model task it
      // starts, so service.cancel stops the work, not only the reply.
      const controller = new AbortController();
      if (requestId) pendingServices.set(requestId, controller);
      try {
        return await adapter(params?.params && typeof params.params === "object" ? params.params : {}, {
          windowName,
          groupId,
          appId,
          refuse,
          signal: controller.signal,
        });
      } catch (error) {
        if (error instanceof HostError) throw error;
        refuse("internal", "service failed");
      } finally {
        if (requestId && pendingServices.get(requestId) === controller) pendingServices.delete(requestId);
      }
    });

    // Cancel a pending service.request this window started with a requestId.
    ep.handle("service.cancel", (params) => {
      requireCapability("services");
      const requestId = String(params?.requestId || "");
      if (!requestId) refuse("invalid", "requestId is required");
      const controller = pendingServices.get(requestId);
      if (!controller) return { cancelled: false };
      pendingServices.delete(requestId);
      controller.abort();
      return { cancelled: true };
    });

    // Published context (plan 3.9): the frame hands the desk the latest
    // plain value for a known kind; desk readers ask publishedContext.
    ep.handle("context.publish", (params) => {
      requireCapability("context");
      const kind = String(params?.kind || "").trim();
      if (!CONTEXT_KINDS.includes(kind)) refuse("invalid", `unknown context kind ${kind || "(empty)"}`);
      const value = params?.value;
      if (value == null || typeof value !== "object" || Array.isArray(value)) {
        refuse("invalid", "value must be a plain object");
      }
      if (approximateSize(value) > CONTEXT_VALUE_LIMIT) {
        refuse("invalid", `value exceeds ${CONTEXT_VALUE_LIMIT} bytes`);
      }
      // endfield: { query, answer, results } — plain data only.
      publishedByWindow.set(
        windowName,
        Object.freeze({
          kind,
          value: JSON.parse(JSON.stringify(value)),
          updatedAt: new Date().toISOString(),
        }),
      );
      return { ok: true };
    });

    // Host media hub (Soundscape): frames with `media` capability read
    // playback/library/beat state and send transport commands without owning
    // an <audio> element that would suspend when a window closes.
    const ensureHostSoundscape = async (): Promise<Loose> => {
      const existing = window.AISystem6Soundscape;
      if (existing?.getMediaSnapshot) return existing;
      const loader = window.AISystem6LazyLoader as { ensureSoundscapeModule?: () => Promise<unknown> } | undefined;
      if (typeof loader?.ensureSoundscapeModule === "function") {
        await loader.ensureSoundscapeModule().catch(() => null);
      }
      await window.AISystem6Soundscape?.ensureRuntime?.().catch?.(() => null);
      return window.AISystem6Soundscape || null;
    };

    const attachMediaSubscription = (ss: Loose): void => {
      if (mediaUnsub || !granted.has("media") || typeof ss?.subscribePlayer !== "function") return;
      mediaUnsub = ss.subscribePlayer(() => {
        if (session.status !== "ready" && session.status !== "connected") return;
        const snap = typeof ss.getMediaSnapshot === "function" ? ss.getMediaSnapshot() : ss.getPlayerSnapshot?.();
        if (snap) endpoint?.emit("media.changed", snap);
      });
    };

    ep.handle("media.snapshot", async () => {
      requireCapability("media");
      const ss = await ensureHostSoundscape();
      if (!ss) return { available: false, source: "none", playing: false, queue: [] };
      attachMediaSubscription(ss);
      if (typeof ss.getMediaSnapshot === "function") return ss.getMediaSnapshot();
      const player = ss.getPlayerSnapshot?.() || {};
      const vol = ss.getVolumeSnapshot?.() || { volume: 100, muted: false };
      return { available: true, ...player, ...vol };
    });

    ep.handle("media.beat", () => {
      requireCapability("media");
      const ss = window.AISystem6Soundscape;
      if (typeof ss?.getBeatSnapshot === "function") return ss.getBeatSnapshot();
      return { playing: false, energy: 0, bass: 0, mid: 0, high: 0, beat: false, bpm: 0, color: "rgb(172 170 162)" };
    });

    ep.handle("media.command", async (params) => {
      requireCapability("media");
      const action = String(params?.action || "").trim();
      if (!action) refuse("invalid", "action is required");
      const ss = await ensureHostSoundscape();
      if (!ss) refuse("unavailable", "host media engine unavailable");
      attachMediaSubscription(ss);
      if (typeof ss.runMediaCommand === "function") {
        return await ss.runMediaCommand(action, params || {});
      }
      if (action === "set-volume") {
        ss.setVolumeLevel?.(params?.level);
        return { ok: true };
      }
      if (action === "play-index") {
        const ok = await ss.playSceneIndex?.(params?.index);
        return { ok: Boolean(ok) };
      }
      const allowed = new Set(["play", "pause", "toggle-play", "previous", "next", "shuffle", "repeat", "toggle-mute"]);
      if (!allowed.has(action)) refuse("invalid", `unknown media action ${action}`);
      await ss.runMenuCommand?.(action);
      return { ok: true };
    });
  }

  function announceState(key: string): void {
    for (const other of sessions) {
      if (other !== session && other.groupId === groupId) other.emit("state.changed", { key });
    }
  }

  // Snapshots: one bitmap per window, the previous one closed. Never
  // stored, never sent anywhere.
  function holdSnapshot(params: Loose): void {
    const bitmap = params?.bitmap;
    if (!granted.has("snapshot") || !bitmap || session.status === "disposed") {
      try {
        bitmap?.close?.();
      } catch {
        /* nothing to free */
      }
      return;
    }
    try {
      snapshot?.bitmap?.close?.();
    } catch {
      /* already closed */
    }
    snapshotUrl = null;
    snapshot = Object.freeze({
      bitmap,
      width: Number(params.width) || Number(bitmap.width) || 0,
      height: Number(params.height) || Number(bitmap.height) || 0,
      scale: Number(params.scale) || 1,
    });
  }

  // A data URL of the held picture, made once per picture and only when
  // something draws it.
  function snapshotDataUrl(): string | null {
    if (!snapshot) return null;
    if (snapshotUrl) return snapshotUrl;
    try {
      const canvas = document.createElement("canvas");
      canvas.width = snapshot.bitmap.width;
      canvas.height = snapshot.bitmap.height;
      (canvas.getContext("2d") as CanvasRenderingContext2D).drawImage(snapshot.bitmap, 0, 0);
      snapshotUrl = canvas.toDataURL("image/png");
    } catch {
      snapshotUrl = null;
    }
    return snapshotUrl;
  }

  // Ask for a fresh picture without waiting on it: whatever arrives within
  // 150 ms replaces the held one; the caller keeps drawing what it has.
  function refreshSnapshot(): Promise<unknown> {
    if (!granted.has("snapshot") || session.status !== "ready") return Promise.resolve(snapshot);
    return session
      .request("window.snapshotRequest", {}, { timeout: limits.snapshot })
      .then((picture: Loose) => {
        holdSnapshot(picture);
        return snapshot;
      })
      .catch(() => snapshot);
  }

  async function lifecycle(method: string, params: Params = {}): Promise<Loose> {
    if (!endpoint || session.status === "disposed") return { ok: false };
    try {
      const result = await session.request(method, params && typeof params === "object" ? params : {}, {
        timeout: method === "lifecycle.resume" ? REQUEST_TIMEOUT_MS : limits.lifecycle,
      });
      return { ok: true, result: result && typeof result === "object" ? result : {} };
    } catch (error) {
      return { ok: false, reason: (error as Loose).code || "internal" };
    }
  }

  async function deliverIntent({
    intent,
    items = [],
    receiptId = "",
    options: intentOptions = {},
  }: Params = {}): Promise<Loose> {
    try {
      await whenReady();
    } catch {
      return { ok: false, reason: "app-timeout" };
    }
    const itemList = Array.isArray(items) ? (items as Array<{ id?: unknown } | null>) : [];
    for (const item of itemList) grantFile(item?.id, intent === "edit" ? "edit" : "read");
    const opts = (intentOptions && typeof intentOptions === "object" ? intentOptions : {}) as {
      signal?: AbortSignal;
      [k: string]: unknown;
    };
    const { signal, ...plainOptions } = opts;
    const request = session.request(
      "intent.deliver",
      {
        intent,
        receiptId,
        items: itemList.filter(Boolean).map((item) => describeFile(item)),
        options: JSON.parse(JSON.stringify(plainOptions)),
      },
      { timeout: limits.intent },
    );
    const aborted = signal
      ? new Promise((resolve) => {
          if (signal.aborted) resolve({ ok: false, reason: "cancelled" });
          signal.addEventListener?.("abort", () => resolve({ ok: false, reason: "cancelled" }), { once: true });
        })
      : null;
    try {
      const result: Loose = await (aborted ? Promise.race([request, aborted]) : request);
      return {
        ok: result?.ok === true,
        ...(result?.reason ? { reason: String(result.reason) } : {}),
        ...(result?.publicErrorReason ? { publicErrorReason: String(result.publicErrorReason) } : {}),
        ...(Array.isArray(result?.outputObjectIds) ? { outputObjectIds: result.outputObjectIds.map(String) } : {}),
        ...(Array.isArray(result?.affectedObjectIds)
          ? { affectedObjectIds: result.affectedObjectIds.map(String) }
          : {}),
        ...(result?.destination ? { destination: String(result.destination) } : {}),
      };
    } catch (error) {
      return {
        ok: false,
        reason: (error as Loose).code === "timeout" ? "app-timeout" : (error as Loose).code || "internal",
      };
    }
  }

  async function dispose(): Promise<void> {
    if (session.status === "disposed") return;
    if (endpoint) await lifecycle("lifecycle.dispose");
    session.status = "disposed";
    clearTimeout(helloTimer);
    for (const waiter of readyWaiters.splice(0)) waiter.reject(new HostError("cancelled", "disposed"));
    // Receipts this frame left running end as interrupted, never as done.
    const api: Loose = desk().AISystem6RunReceipts;
    for (const id of receipts) {
      const record = api?.getReceipt?.(id)?.runReceipt;
      if (record && record.status === "running") {
        try {
          await api.finishReceipt(id, { status: "interrupted" });
        } catch {
          /* best effort */
        }
      }
    }
    receipts.clear();
    // An appearance this frame was visiting goes back with the frame.
    endVisit(session);
    try {
      snapshot?.bitmap?.close?.();
    } catch {
      /* already closed */
    }
    snapshot = null;
    snapshotUrl = null;
    publishedByWindow.delete(windowName);
    for (const controller of pendingServices.values()) controller.abort();
    pendingServices.clear();
    closeConnection();
    sessions.delete(session);
    if (session.windowEl && sessionsByWindow.get(session.windowEl) === session)
      sessionsByWindow.delete(session.windowEl);
  }

  claimPendingCityReadGrant(session);
  sessions.add(session);
  if (session.windowEl) sessionsByWindow.set(session.windowEl, session);
  ensureMessageListener();
  setHost("loading");
  helloTimer = setTimeout(() => {
    if (session.status === "waiting") failSession("hello-timeout");
  }, limits.hello);
  return session;
}

// The generic intent handler a manifest's `intents` entry registers with
// (plan 3.4): open the window, wait for app.ready, deliver, and return the
// app's reply as the handler result.
function createIntentHandler({ open, session: sessionFor }: Params) {
  return async (items: unknown, context: Params = {}) => {
    try {
      if (typeof open === "function") await (open as (ctx: Params) => unknown)(context);
    } catch {
      return { ok: false, reason: "open-failed" };
    }
    const session = typeof sessionFor === "function" ? sessionFor() : null;
    if (!session) return { ok: false, reason: "app-timeout" };
    return session.deliverIntent({
      intent: context.intent,
      items,
      receiptId: context.receiptId || "",
      options: context.options || {},
    });
  };
}

// Desk-wide notices every live session hears.
function broadcastAppearance(): void {
  for (const session of sessions) session.notifyAppearance();
}
function broadcastLanguage(): void {
  for (const session of sessions) session.notifyLanguage();
}

/**
 * What the classic module did when it loaded, in its order: the visit reset on
 * the writer's own committed change, the desk-wide broadcasts, the lease
 * notice, then the namespace and the loaded flag. Runs once.
 */
export function installAppBridgeHost(): void {
  if (desk().AISystem6AppBridgeHostLoaded) return;
  if (typeof document !== "undefined" && typeof document.addEventListener === "function") {
    document.addEventListener("ai-system6-themechange", (event: Loose) => {
      if (event?.detail?.committed === true) visit = null;
    });
  }
  if (typeof document !== "undefined" && typeof document.addEventListener === "function") {
    document.addEventListener("ai-system6-themechange", broadcastAppearance);
    document.addEventListener("ai-system6-colormodechange", broadcastAppearance);
  }
  desk().AISystem6WriteLease?.on?.(() => {
    const readOnly = readOnlyNow();
    for (const session of sessions) session.emit("lease.changed", { readOnly });
  });

  window.AISystem6AppBridgeHost = Object.freeze({
    protocols: PROTOCOLS,
    capabilities: CAPABILITIES,
    errorCodes: ERROR_CODES,
    attach,
    importLegacyState,
    importLegacySources,
    cityExchange,
    // The desk reading a group's own saved key (its offline pack, for the
    // assistant's grounding). Read-only; not a bridge method.
    readState: (groupId: unknown, key: unknown) =>
      Promise.resolve()
        .then(() => desk().AISystem6StoragePort?.appState?.get?.(groupId as string, key as string))
        .catch(() => undefined),
    createIntentHandler,
    sessionForWindow: (win: unknown) => (win ? sessionsByWindow.get(win as object) || null : null),
    // Peek and minimize ask this, and only this: a held picture or null.
    heldSnapshot: (win: unknown) => (win ? sessionsByWindow.get(win as object)?.heldSnapshot() || null : null),
    heldSnapshotUrl: (win: unknown) => (win ? sessionsByWindow.get(win as object)?.snapshotDataUrl() || null : null),
    // Latest context.publish value for a window, or null. Endfield's desk
    // readers will point here once the terminal runs in a frame; until then
    // they still read window.AISystem6EndfieldSideAsk.
    publishedContext: (name: unknown) => {
      const entry = publishedByWindow.get(String(name || ""));
      return entry ? (entry.value as { query?: unknown } | null | undefined) : null;
    },
    broadcastAppearance,
    broadcastLanguage,
    visiting: () => visit?.theme || null,
  });
  desk().AISystem6AppBridgeHostLoaded = true;
}
