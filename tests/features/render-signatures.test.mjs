// The render-signature cache only protects a repaint if the version it
// compares covers what the renderer draws. collectionVersion is that cover:
// any content change on any record must move it, with or without a timestamp
// bump - the stale-view bug class the signature memoization exists to make
// impossible.

import vm from "node:vm";
import { createFeatureTest } from "../helpers/feature-test-harness.mjs";
import { installDeskStateBridge, runDeskModules } from "../helpers/desk-state-bridge.mjs";

const test = createFeatureTest("render-signatures");
// Execute the real module, not a copy: the invariant is about the shipped
// fingerprint, so the contract must fail if the function is ever thinned back
// to a remembered field list. The desk's other modules are the world's own
// globals, so persistence-status.ts is the only real code in it.
const world = { console, JSON, structuredClone, queueMicrotask, setTimeout: (fn) => { fn(); return 0; }, clearTimeout() {}, localStorage: { getItem: () => null, setItem() {}, removeItem() {} }, document: { addEventListener() {}, querySelector: () => null }, addEventListener() {}, removeEventListener() {} };
world.window = world;
const context = vm.createContext(world);
installDeskStateBridge(context);
await runDeskModules(context, ["app/core/persistence-status.ts"]);
const { collectionVersion } = context;
test.assert(typeof collectionVersion === "function", "persistence-status.ts publishes the version function");

const scrap = { id: "s1", title: "Note", body: "first", tags: ["idea"], createdAt: "2026-01-01T00:00:00.000Z" };
const before = collectionVersion([scrap]);

test.assert(collectionVersion([{ ...scrap }]) === before, "an unchanged record keeps the same version, so unchanged repaints still skip");
test.assert(collectionVersion([{ ...scrap, body: "second" }]) !== before, "a content change with no updatedAt bump still moves the version");
test.assert(collectionVersion([{ ...scrap, tags: ["idea", "source"] }]) !== before, "a tags-only change moves the version");
test.assert(collectionVersion([]) !== before, "an emptied collection moves the version");
const cyclic = { id: "c1", createdAt: "2026-01-01T00:00:00.000Z" };
cyclic.self = cyclic;
test.assert(typeof collectionVersion([cyclic]) === "string", "a record that cannot stringify falls back instead of throwing the render");

test.finish();
process.exit(0);
