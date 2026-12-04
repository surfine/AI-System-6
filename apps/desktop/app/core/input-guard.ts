// @ts-check
// Shared IME safety guard. Chinese/Japanese/Korean composition in flight must
// never trigger Enter-submit, Escape-cancel, or shortcut dispatch. The primary
// signal is event.isComposing; keyCode 229 is the legacy WebKit fallback.

import { exposeDeskGlobals } from "./desk-globals.ts";

export function eventIsTextComposition(event?: unknown): boolean {
  if (!event || typeof event !== "object") return false;
  return ("isComposing" in event && event.isComposing === true)
    || ("keyCode" in event && event.keyCode === 229);
}

// A control whose visible text lives in another node — a highlight overlay
// under a transparent textarea, a button that mirrors a hidden select — loses
// that mirror the moment code writes the value, because a programmatic write
// fires no input or change event. Wrapping the instance property over the
// prototype descriptor keeps every writer honest at once, so no call site has
// to remember a refresh.
export function watchControlWrites<T>(element: T, prototype: object, property: PropertyKey, onWrite: (control: T) => void) {
  const descriptor: PropertyDescriptor|undefined = Object.getOwnPropertyDescriptor(prototype, property);
  if (!descriptor?.set) return;
  Object.defineProperty(element, property, {
    configurable: true,
    get() { return (descriptor.get as (() => unknown)).call(this); },
    set(next) {
      (descriptor.set as ((value: unknown) => void)).call(this, next);
      onWrite(this);
    },
  });
}

window.AISystem6InputGuard = Object.freeze({
  isComposition: (eventIsTextComposition as ((...args: unknown[]) => unknown)),
});


// Read by code outside the module graph (islands bundles, vendor and head
// scripts, Swift shells, lazy presence checks).
exposeDeskGlobals({
  get eventIsTextComposition() { return eventIsTextComposition; },
});
