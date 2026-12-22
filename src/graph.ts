import type cytoscape from "cytoscape";

import { type ElementSpec, type Fields, FLAGS, sameElement, samePosition } from "./element";
import type { ElementEvents } from "./types";

type Element = cytoscape.SingularElementReturnValue;
type Handler = cytoscape.EventHandler;

/** The state an element has when nothing is declared for it: what Cytoscape gives a new one. */
const defaultFlag = (flag: (typeof FLAGS)[number], group: cytoscape.ElementGroup): boolean =>
  flag === "selectable" || flag === "grabbable" || (flag === "pannable" && group === "edges");

/** What an element Cytoscape already had (added by hand, say) is taken to declare. */
const blank = (spec: ElementSpec): ElementSpec => ({
  group: spec.group,
  id: spec.id,
  data: {},
  flags: {},
  classes: [],
  style: {},
  scratch: {},
  events: {},
});

const toDefinition = (spec: ElementSpec): cytoscape.ElementDefinition => ({
  group: spec.group,
  data: {
    ...spec.data,
    id: spec.id,
    ...(spec.group === "nodes"
      ? spec.parent !== undefined && { parent: spec.parent }
      : { source: spec.source, target: spec.target }),
  } as cytoscape.ElementDefinition["data"],
  // Copies: Cytoscape keeps these and moves the node by writing into them.
  ...(spec.position && { position: { ...spec.position } }),
  ...(spec.renderedPosition && { renderedPosition: { ...spec.renderedPosition } }),
  ...spec.flags,
  classes: [...spec.classes],
  // Cytoscape warns about a `style`, even an empty one.
  ...(Object.keys(spec.style).length > 0 && { style: { ...spec.style } }),
  scratch: { ...spec.scratch },
});

/** The difference between two sets of fields: what to set, and what to remove. */
const diffFields = (previous: Fields, next: Fields) => {
  const set: Record<string, unknown> = {};
  let changed = false;
  for (const key of Object.keys(next)) {
    if (Object.hasOwn(previous, key) && Object.is(previous[key], next[key])) continue;
    set[key] = next[key];
    changed = true;
  }
  const removed = Object.keys(previous).filter((key) => !Object.hasOwn(next, key));
  return { set: changed ? set : undefined, removed };
};

/** What to write to turn one set of fields into another: a field that is gone is `undefined`. */
export const changedFields = (previous: Fields, next: Fields): Fields | undefined => {
  const { set, removed } = diffFields(previous, next);
  if (!set && removed.length === 0) return undefined;
  return { ...Object.fromEntries(removed.map((key) => [key, undefined])), ...set };
};

/** Fields that `data()` never writes, though each means something to one of the groups only. */
const FIXED_FIELDS = ["parent", "source", "target"] as const;

/**
 * Keeps declared handlers from hearing what the declaration itself does. Cytoscape emits the same
 * events whoever acts: a `selected` prop emits `select` as a click does. A handler that writes the
 * selection back would answer its own update.
 */
export type Echo = {
  /** Runs `fn` without any guarded handler hearing of it. */
  readonly silence: <T>(fn: () => T) => T;
  /** The guarded handler: the same one for the same handler, so it can be taken off again. */
  readonly guard: (handler: (event: never, ...extra: never[]) => void) => Handler;
};

export const createEcho = (): Echo => {
  const guarded = new WeakMap<object, Handler>();
  let silent = false;
  return {
    silence: (fn) => {
      silent = true;
      try {
        return fn();
      } finally {
        silent = false;
      }
    },
    guard: (handler) => {
      let wrapper = guarded.get(handler);
      if (!wrapper) {
        wrapper = (event, ...extra) => {
          if (!silent) (handler as Handler)(event, ...extra);
        };
        guarded.set(handler, wrapper);
      }
      return wrapper;
    },
  };
};

const syncEvents = (
  element: Element,
  previous: ElementEvents,
  next: ElementEvents,
  guard: Echo["guard"],
) => {
  for (const [name, handler] of Object.entries(previous)) {
    if (handler && next[name] !== handler) element.off(name, undefined, guard(handler));
  }
  for (const [name, handler] of Object.entries(next)) {
    if (handler && previous[name] !== handler) element.on(name, guard(handler));
  }
};

/**
 * Applies the difference between two declarations of an element, and nothing else: what the user
 * or Cytoscape did to the element since (dragged it, selected it, gave it a class) stays, unless
 * the declaration of that very thing changed.
 */
const patch = (
  element: Element,
  previous: ElementSpec,
  next: ElementSpec,
  guard: Echo["guard"],
) => {
  // As objects, not name by name: Cytoscape splits names at spaces, and reads dots as a path.
  const data = changedFields(previous.data, next.data);
  if (data) {
    const own = element.data() as Record<string, unknown>;
    // In the spec's data these are the caller's own: a node's `source`, say, or an edge's `parent`.
    for (const key of FIXED_FIELDS) if (Object.hasOwn(data, key)) own[key] = data[key];
    element.data(data);
  }

  const scratch = changedFields(previous.scratch, next.scratch);
  // The typings only know it by name.
  if (scratch) (element as unknown as { scratch: (fields: Fields) => unknown }).scratch(scratch);

  const moved = !samePosition(previous.position, next.position) && next.position;
  const movedOnScreen =
    !samePosition(previous.renderedPosition, next.renderedPosition) && next.renderedPosition;
  if (moved || movedOnScreen) {
    // A locked node ignores a new position. The lock is meant for the user, not for the app.
    const locked = element.locked();
    if (locked) element.unlock();
    if (moved) element.position({ ...moved });
    // Last, as it is the one that counts in a new element with both.
    if (movedOnScreen) element.renderedPosition({ ...movedOnScreen });
    if (locked) element.lock();
  }

  const flags: Partial<Record<(typeof FLAGS)[number], boolean>> = {};
  for (const flag of FLAGS) {
    if (previous.flags[flag] === next.flags[flag]) continue;
    flags[flag] = next.flags[flag] ?? defaultFlag(flag, next.group);
  }
  // `json()` sets state as well; the typings only know it as a getter.
  if (Object.keys(flags).length > 0) (element.json as (state: object) => unknown)(flags);

  const removedClasses = previous.classes.filter((name) => !next.classes.includes(name));
  const addedClasses = next.classes.filter((name) => !previous.classes.includes(name));
  if (removedClasses.length > 0) element.removeClass(removedClasses.join(" "));
  if (addedClasses.length > 0) element.addClass(addedClasses.join(" "));

  const style = diffFields(previous.style, next.style);
  if (style.removed.length > 0) element.removeStyle(style.removed.join(" "));
  if (style.set) element.style(style.set);

  syncEvents(element, previous.events, next.events, guard);
};

/** Runs `fn` as one Cytoscape batch, closing it whatever happens (`cy.batch` does not). */
export const inBatch = <T>(cy: cytoscape.Core, fn: () => T): T => {
  cy.startBatch();
  try {
    return fn();
  } finally {
    cy.endBatch();
  }
};

/**
 * The declared graph, and what of it is in the Cytoscape instance.
 *
 * Elements are declared one by one, by whoever owns them, and `sync` applies the ones that
 * changed. Its cost follows the size of the change, not of the graph.
 */
export type Graph = {
  /**
   * Declares an element, or replaces what its owner declared before. Several owners can declare the
   * same one: it is there until all of them have released it. The last declaration counts.
   */
  readonly declare: (owner: object, spec: ElementSpec) => void;
  /** Withdraws what the owner declared. */
  readonly release: (owner: object) => void;
  /** Brings the instance up to date. Answers whether its structure changed. */
  readonly sync: (cy: cytoscape.Core) => boolean;
  /** Whether a declared node says where it is. */
  readonly positioned: () => boolean;
};

export const createGraph = (echo: Echo, onChange: () => void): Graph => {
  const declared = new Map<string, { readonly owner: object; readonly spec: ElementSpec }>();
  const owned = new Map<object, string>();
  /** The declarations the instance was last brought up to date with. */
  const live = new Map<string, ElementSpec>();
  /** Ids whose declaration changed since. */
  const dirty = new Set<string>();
  /** Declared elements that refer to a node that is not there: edges held back, orphaned nodes. */
  const waiting = new Set<string>();
  /**
   * What other owners say about an id that is declared more than once, by owner. In nested data one
   * node can turn up in many places: it exists while one of them does.
   */
  const others = new Map<string, Map<object, ElementSpec>>();
  /** Ids declared more than once, with a declaration that changed since the last sync. */
  const contested = new Set<string>();

  const mark = (id: string) => {
    if (dirty.size === 0) onChange();
    dirty.add(id);
  };

  const release = (owner: object) => {
    const id = owned.get(owner);
    if (id === undefined) return;
    owned.delete(owner);

    const rest = others.get(id);
    if (declared.get(id)?.owner !== owner) {
      rest?.delete(owner);
    } else {
      const heir = rest && [...rest].at(-1);
      if (heir) {
        rest.delete(heir[0]);
        declared.set(id, { owner: heir[0], spec: heir[1] });
      } else {
        declared.delete(id);
      }
      mark(id);
    }
    if (rest?.size === 0) others.delete(id);
  };

  const declare = (owner: object, spec: ElementSpec) => {
    const { id } = spec;
    if (owned.get(owner) !== id) release(owner);

    const current = declared.get(id);
    let rest = others.get(id);
    if (current && current.owner !== owner) {
      if (!rest) others.set(id, (rest = new Map()));
      rest.set(current.owner, current.spec);
      rest.delete(owner);
    }
    if (rest) contested.add(id);

    owned.set(owner, id);
    declared.set(id, { owner, spec });
    mark(id);
  };

  const sync = (cy: cytoscape.Core): boolean => {
    if (dirty.size === 0) return false;

    for (const id of contested) {
      const spec = declared.get(id)?.spec;
      if (!spec || [...(others.get(id)?.values() ?? [])].every((o) => sameElement(o, spec)))
        continue;
      console.warn(
        `[solid-cytoscape] The id "${id}" is declared more than once, and the declarations differ.`,
      );
    }
    contested.clear();

    let restructured = false;
    const leaving = new Set<string>();
    const nodes: ElementSpec[] = [];
    const edges: ElementSpec[] = [];

    const present = (id: string | undefined): id is string =>
      id !== undefined && !leaving.has(id) && cy.hasElementWithId(id);

    /** Removes elements, but not what Cytoscape removes along with them and is still declared. */
    const remove = (ids: Iterable<string>) => {
      const going = cy.collection();
      for (const id of ids) {
        going.merge(cy.getElementById(id));
        live.delete(id);
      }
      if (going.empty()) return;

      const orphans = going.children().difference(going);
      if (orphans.nonempty()) orphans.move({ parent: null });
      orphans.forEach((orphan) => {
        const spec = live.get(orphan.id());
        if (!spec) return;
        live.set(spec.id, { ...spec, parent: undefined });
        waiting.add(spec.id);
      });
      going
        .connectedEdges()
        .difference(going)
        .forEach((edge) => {
          if (live.delete(edge.id())) waiting.add(edge.id());
        });
      going.remove();
      restructured = true;
    };

    const add = (specs: readonly ElementSpec[]) => {
      if (specs.length === 0) return;
      cy.add(specs.map(toDefinition));
      for (const spec of specs) {
        live.set(spec.id, spec);
        if (Object.keys(spec.events).length > 0) {
          syncEvents(cy.getElementById(spec.id), {}, spec.events, echo.guard);
        }
      }
      restructured = true;
    };

    const update = (spec: ElementSpec) => {
      patch(cy.getElementById(spec.id), live.get(spec.id) ?? blank(spec), spec, echo.guard);
      live.set(spec.id, spec);
    };

    const switched: string[] = [];
    for (const id of new Set([...dirty, ...waiting])) {
      const spec = declared.get(id)?.spec;
      const previous = live.get(id);
      if (!spec) {
        if (previous) leaving.add(id);
        continue;
      }
      if (previous && previous.group !== spec.group) switched.push(id);
      (spec.group === "nodes" ? nodes : edges).push(spec);
    }
    dirty.clear();
    waiting.clear();

    inBatch(cy, () => {
      // A node cannot turn into an edge: it has to go before its id can be used again.
      remove(switched);

      // Nodes first, so that edges and children find theirs.
      const newNodes = nodes.filter((spec) => !cy.hasElementWithId(spec.id));
      const arriving = new Set(newNodes.map((spec) => spec.id));
      const parentOf = (spec: ElementSpec): string | undefined => {
        if (spec.parent === undefined) return undefined;
        if (arriving.has(spec.parent) || present(spec.parent)) return spec.parent;
        waiting.add(spec.id);
        return undefined;
      };
      const settled = nodes.filter((spec) => !arriving.has(spec.id));
      add(newNodes.map((spec) => ({ ...spec, parent: parentOf(spec) })));
      for (const declaredSpec of settled) {
        const spec = { ...declaredSpec, parent: parentOf(declaredSpec) };
        if (spec.parent !== live.get(spec.id)?.parent) {
          cy.getElementById(spec.id).move({ parent: spec.parent ?? null });
          restructured = true;
        }
        update(spec);
      }

      // Then the edges: those that move first, so that removing a node does not take them along.
      const newEdges: ElementSpec[] = [];
      for (const spec of edges) {
        if (!present(spec.source) || !present(spec.target)) {
          if (live.has(spec.id)) leaving.add(spec.id);
          waiting.add(spec.id);
        } else if (!cy.hasElementWithId(spec.id)) {
          newEdges.push(spec);
        } else {
          const previous = live.get(spec.id);
          if (previous && (previous.source !== spec.source || previous.target !== spec.target)) {
            cy.getElementById(spec.id).move({ source: spec.source, target: spec.target });
            restructured = true;
          }
          update(spec);
        }
      }

      remove(leaving);
      add(newEdges);
    });

    return restructured;
  };

  return {
    declare,
    release,
    sync,
    positioned: () => {
      for (const { spec } of declared.values()) {
        if (spec.position ?? spec.renderedPosition) return true;
      }
      return false;
    },
  };
};
