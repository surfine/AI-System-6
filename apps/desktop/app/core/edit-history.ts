// @ts-check
// Edit kernel: one history for every editor on the desk.
//
// Each editor used to keep its own undo stack, and four of them (DocMap, Cover
// Glass, ClioProject, ClioChart's table) answered Edit > Undo with nothing.
// This is the shared shape, after the persistent-document histories of the
// MIT/Apache *craft editors (vectorcraft, photocraft, lightcraft): a step is
// the whole document *before* a change, so undo is "write that snapshot back"
// and nothing has to know how to invert an edit.
//
// Three ways to record a step:
// - change(label, mutate): read, mutate, read; a change that changed nothing
//   (the same snapshot by `equals`) records nothing.
// - begin / preview / commit / cancel: one step for a whole drag or scrub.
//   preview(fn) hands fn the snapshot taken at begin, so every frame is
//   computed from the start rather than piled on the previous frame.
// - record(label, before): the low-level push for an editor that already holds
//   the snapshot it is about to replace.
// A `group` key folds a run of changes (typing in one field, nudging with the
// arrow keys, dragging a slider) into the first step of the run.
//
// Snapshots are whatever the editor reads: a Markdown string, a frozen object,
// a JSON string. `weigh` and `budget` cap the history by bytes instead of
// steps, for editors whose snapshots are pixels.
//
// Windows hand their history to registerEditHistory() (window-manager.js), and
// Edit > Undo / Redo, their availability and the step name in the menu follow
// from it. No DOM, no translations: the executable contract runs this bare.

/**
 * One recorded step: the whole document before a change, plus the editor
 * selection at that moment.
 */
type EditHistoryStep<Snapshot,Selection>={ label: string; snapshot: Snapshot; selection: Selection|undefined; weight: number; };

/**
 * What an editor hands the history. `read` and `write` are the document
 * boundary; everything else is optional, and a Selection may be absent.
 */
type EditHistoryOptions<Snapshot,Selection>={
read: () => Snapshot;
write: (snapshot: Snapshot,meta: { kind: string; label: string; }) => void;
limit?: number;
equals?: (a: Snapshot,b: Snapshot) => boolean;
weigh?: (snapshot: Snapshot) => number;
budget?: number;
readSelection?: () => Selection|undefined;
writeSelection?: (selection: Selection) => void;
onChange?: (event: { kind: string; label: string; }) => void;
};

/**
 * The kernel every editor shares.
 */
type EditHistory<Snapshot,Selection>={
change: <Result>(label: string,mutate: () => Result,options?: { group?: string; }) => Result;
record: (label: string,before: Snapshot,options?: { group?: string; selection?: Selection; }) => boolean;
begin: (label: string) => Snapshot;
preview: (fn: (before: Snapshot) => Snapshot|undefined) => Snapshot|undefined;
commit: () => boolean;
cancel: () => boolean;
undo: () => boolean;
redo: () => boolean;
canUndo: () => boolean;
canRedo: () => boolean;
undoLabel: () => string;
redoLabel: () => string;
endGroup: () => void;
inGesture: () => boolean;
clear: () => void;
size: () => { undo: number; redo: number; weight: number; };
};

/** What this file reads and installs itself on: a window, or the bare global in the contract. */
type EditHistoryRoot=typeof globalThis&{ AISystem6EditHistory?: unknown; };

(function installEditHistory(root: EditHistoryRoot) {
  if (root.AISystem6EditHistory) return;

  function createEditHistory<Snapshot, Selection>(options: EditHistoryOptions<Snapshot,Selection>): EditHistory<Snapshot,Selection> {
    const { read, write } = options;
    const limit = Math.max(1, Number(options.limit) || 100);
    const equals = typeof options.equals === "function" ? options.equals : (a: Snapshot, b: Snapshot) => a === b;
    const weigh = typeof options.weigh === "function" ? options.weigh : null;
    const budget = Number(options.budget) || 0;
    let past: EditHistoryStep<Snapshot,Selection>[] = [];
    let future: EditHistoryStep<Snapshot,Selection>[] = [];
    let gesture: { label: string; before: Snapshot; selection: Selection|undefined; }|null = null;
    let openGroup = "";
    let suspended = 0;

    const selectionNow: () => Selection|undefined = (): Selection|undefined => (typeof options.readSelection === "function" ? options.readSelection() : undefined);
    const step = (label: string, snapshot: Snapshot, selection: Selection|undefined): EditHistoryStep<Snapshot,Selection> => ({
      label: String(label || ""),
      snapshot,
      selection,
      weight: weigh ? Math.max(0, Number(weigh(snapshot)) || 0) : 0,
    });
    const notify = (kind: string, label: string) => {
      if (typeof options.onChange === "function") options.onChange({ kind, label: String(label || "") });
    };
    function trim() {
      while (past.length > limit) past.shift();
      if (!weigh || !budget) return;
      let total = past.reduce((sum, entry) => sum + entry.weight, 0) + future.reduce((sum, entry) => sum + entry.weight, 0);
      // The oldest steps go first; the step just recorded always survives, so
      // one very large change still has its undo.
      while (total > budget && past.length > 1) total -= (past.shift() as EditHistoryStep<Snapshot, Selection>).weight;
      while (total > budget && future.length) total -= (future.shift() as EditHistoryStep<Snapshot, Selection>).weight;
    }

    function record(label: string, before: Snapshot, { group = "", selection }: { group?: string; selection?: Selection; } = ({} as { group?: string, selection?: Selection })) {
      if (suspended) return false;
      const key = String(group || "");
      if (key && key === openGroup && past.length) {
        // Same run: the first step's snapshot already holds the state before
        // the run began, so later changes only drop the redo branch.
        future = [];
        notify("group", label);
        return false;
      }
      past.push(step(label, before, selection === undefined ? selectionNow() : selection));
      future = [];
      openGroup = key;
      trim();
      notify("record", label);
      return true;
    }

    function change<Result>(label: string, mutate: () => Result, { group = "" }: { group?: string; } = {}): Result {
      if (gesture) throw new Error("edit history: change() inside an open gesture");
      const before = read();
      const selection = selectionNow();
      const result = mutate();
      if (equals(before, read())) return result;
      record(label, before, { group, selection });
      return result;
    }

    function begin(label: string): Snapshot {
      if (gesture) cancel();
      openGroup = "";
      gesture = { label: String(label || ""), before: read(), selection: selectionNow() };
      return gesture.before;
    }

    function preview(fn: (before: Snapshot) => Snapshot|undefined): Snapshot|undefined {
      if (!gesture) return undefined;
      const next = fn(gesture.before);
      if (next !== undefined) write(next, { kind: "preview", label: gesture.label });
      return next;
    }

    function commit() {
      if (!gesture) return false;
      const { label, before, selection } = gesture;
      gesture = null;
      if (equals(before, read())) return false;
      openGroup = "";
      return record(label, before, { selection });
    }

    function cancel() {
      if (!gesture) return false;
      const { label, before } = gesture;
      gesture = null;
      write(before, { kind: "cancel", label });
      return true;
    }

    function travel(from: EditHistoryStep<Snapshot,Selection>[], to: EditHistoryStep<Snapshot,Selection>[], kind: string): boolean {
      if (gesture) cancel();
      openGroup = "";
      const entry = from.pop();
      if (!entry) return false;
      to.push(step(entry.label, read(), selectionNow()));
      suspended += 1;
      try {
        write(entry.snapshot, { kind, label: entry.label });
        if (entry.selection !== undefined && typeof options.writeSelection === "function") options.writeSelection(entry.selection);
      } finally {
        suspended -= 1;
      }
      notify(kind, entry.label);
      return true;
    }

    const api = {
      change,
      record,
      begin,
      preview,
      commit,
      cancel,
      undo: () => travel(past, future, "undo"),
      redo: () => travel(future, past, "redo"),
      canUndo: () => past.length > 0,
      canRedo: () => future.length > 0,
      undoLabel: () => (past.length ? past[past.length - 1]?.label ?? "" : ""),
      redoLabel: () => (future.length ? future[future.length - 1]?.label ?? "" : ""),
      /** Close the open group, so the next change starts a new step. */
      endGroup: () => { openGroup = ""; },
      inGesture: () => Boolean(gesture),
      clear() {
        past = [];
        future = [];
        gesture = null;
        openGroup = "";
        notify("clear", "");
      },
      size: () => ({ undo: past.length, redo: future.length, weight: past.concat(future).reduce((sum, entry) => sum + entry.weight, 0) }),
    };
    return api;
  }

  root.AISystem6EditHistory = Object.freeze({ createEditHistory });
})(typeof window !== "undefined" ? window : globalThis);
