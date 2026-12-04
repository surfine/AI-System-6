// The one door from the desk's modules to the global object.
//
// Desk files are ES modules: their top-level names are private to the module
// graph. Code outside that graph still reads some of them by bare name — the
// Preact islands bundles, classic vendor and head scripts, shared-disk content,
// the Swift shells, and a lazy module's presence check (`typeof name`). Each
// owner lists those names at its end with exposeDeskGlobals(); the list is
// generated (tooling/desk-ts/exposed.json) and may only shrink as consumers
// move into the module graph.
//
// Getters keep a `let` binding live; a setter is present where outside code
// assigns the name. A name the global object already holds as a
// non-configurable property is skipped: that is the contracts' vm bridge,
// where the same files run as one classic script and every top-level function
// is already a global.
export function exposeDeskGlobals(surface: object): void {
  const target = globalThis as unknown as Record<string, unknown>;
  for (const [name, descriptor] of Object.entries(Object.getOwnPropertyDescriptors(surface))) {
    const existing = Object.getOwnPropertyDescriptor(target, name);
    if (existing && !existing.configurable) continue;
    // A `const` has no setter. Assigning window.name used to add a plain
    // property beside the binding (a top-level const was never a property of
    // the global object), so that is what an assignment does here too.
    const set = descriptor.set ?? function replaceWithValue(value: unknown) {
      Object.defineProperty(target, name, { value, writable: true, configurable: true, enumerable: true });
    };
    // A surface lists a name either as a getter (a `let` that must stay live)
    // or as a plain value (`{ tr, … }`: a function or a binding that never
    // moves). A plain value with no getter used to read as undefined.
    const get = descriptor.get ?? (() => descriptor.value);
    Object.defineProperty(target, name, { get, set, configurable: true, enumerable: false });
  }
}
