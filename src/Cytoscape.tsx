import { isServer, type JSX } from "@solidjs/web";
import cytoscape from "cytoscape";
import {
  createEffect,
  createMemo,
  createRoot,
  createSignal,
  deep,
  For,
  getOwner,
  Loading,
  omit,
  onCleanup,
  untrack,
} from "solid-js";

import { CytoscapeContext } from "./context";
import { createElement } from "./createElement";
import { copyFields, type ElementSource, keyOf, samePosition } from "./element";
import { Edge, Node } from "./elements";
import { changedFields, createEcho, createGraph, type Echo } from "./graph";
import type { CytoscapeProps, GraphElements, GraphEvents } from "./types";
import { throwToBoundary } from "./utils";

/** The props that are not options of `cytoscape()`. */
const OWN_PROPS = [
  "children",
  "class",
  "elements",
  "events",
  "id",
  "layout",
  "onCreate",
  "ref",
  "relayout",
  "style",
  "stylesheet",
] as const;

/** The props that go to the outer element as they are. (`data` alone is an option of Cytoscape.) */
const isAttribute = (key: PropertyKey): boolean =>
  key === "role" || /^(aria|data)-/.test(String(key));

/** The options a live instance has a setter for. The bounds go first: they limit the zoom. */
const LIVE_OPTIONS = [
  "minZoom",
  "maxZoom",
  "zoomingEnabled",
  "userZoomingEnabled",
  "panningEnabled",
  "userPanningEnabled",
  "boxSelectionEnabled",
  "selectionType",
  "autolock",
  "autoungrabify",
  "autounselectify",
  "multiClickDebounceTime",
  "zoom",
  "pan",
] as const satisfies readonly (keyof CytoscapeProps)[];

type LiveOptions = { [K in (typeof LIVE_OPTIONS)[number] | "data"]?: CytoscapeProps[K] };

const FILL = { position: "absolute", inset: "0" } as const;

const NO_ELEMENTS: readonly ElementSource[] = [];

type List = Extract<GraphElements, readonly unknown[]>;

const isList = (elements: GraphElements | undefined): elements is List => Array.isArray(elements);

/** The elements of a flat list, where each says itself what it is. */
const flatOf = (elements: GraphElements | undefined): readonly ElementSource[] =>
  isList(elements) ? elements : NO_ELEMENTS;

const groupOf = (
  elements: GraphElements | undefined,
  group: cytoscape.ElementGroup,
): readonly ElementSource[] => (isList(elements) ? undefined : elements?.[group]) ?? NO_ELEMENTS;

const applyLiveOptions = (cy: cytoscape.Core, previous: LiveOptions, next: LiveOptions) => {
  for (const key of LIVE_OPTIONS) {
    const value = next[key];
    // An option without a value is left alone, as in the constructor.
    if (value === undefined || value === previous[key]) continue;
    // An inline `pan` is a new object whenever any option changes.
    if (key === "pan" && samePosition(previous.pan, next.pan)) continue;
    // (Not all of them are in the typings.)
    (cy as unknown as Record<string, (value: unknown) => unknown>)[key]!(value);
  }
  const data = changedFields(previous.data ?? {}, next.data ?? {});
  if (data) cy.data(data);
};

const bindEvents = (cy: cytoscape.Core, events: GraphEvents, guard: Echo["guard"]) => {
  const bound = Object.entries(events).flatMap(([key, handler]) => {
    if (!handler) return [];
    const [name = "", ...selector] = key.trim().split(/\s+/);
    return [{ name, selector: selector.join(" "), handler: guard(handler) }];
  });
  for (const { name, selector, handler } of bound) {
    if (selector) cy.on(name, selector, handler);
    else cy.on(name, handler);
  }
  return () => {
    for (const { name, selector, handler } of bound) {
      if (selector) cy.off(name, selector, handler);
      else cy.off(name, handler);
    }
  };
};

/**
 * A Cytoscape.js graph.
 *
 * Elements come from the `elements` prop, from `<Cytoscape.Node>` and `<Cytoscape.Edge>` children,
 * or both. Each is tracked on its own, and what changes in one Solid update is applied to the
 * instance in one batch. Every other option of `cytoscape()` is a prop; the ones without a setter
 * in Cytoscape (`wheelSensitivity`, `headless`, `renderer`, ...) are read once.
 *
 * @example
 * ```tsx
 * import { Cytoscape } from "@dschz/solid-cytoscape";
 *
 * const App = () => (
 *   <Cytoscape
 *     style={{ height: "400px" }}
 *     layout={{ name: "circle" }}
 *     stylesheet={[{ selector: "node", style: { label: "data(label)" } }]}
 *   >
 *     <Cytoscape.Node id="a" data={{ label: "A" }} />
 *     <Cytoscape.Node id="b" data={{ label: "B" }} />
 *     <Cytoscape.Edge source="a" target="b" />
 *   </Cytoscape>
 * );
 * ```
 */
export const Cytoscape = (props: CytoscapeProps): JSX.Element => {
  let container!: HTMLDivElement;

  const options = omit(omit(props, ...OWN_PROPS), isAttribute);
  const attributes = omit(props, (key) => !isAttribute(key));

  // Holds the first sync back until every element of the start is declared.
  const [instance, setInstance] = createSignal<cytoscape.Core>();
  // Children read it through `cy`, which waits for it. On the server it stays pending.
  // They get it once the first elements are in, so that none of them reads an empty graph.
  const [synced, setSynced] = createSignal<cytoscape.Core>();
  const cy = createMemo<cytoscape.Core>(() => synced() ?? new Promise<never>(() => {}), {
    ssrSource: "client",
  });

  // Made up front, as an owner of its own, so that hydration ids do not depend on what is in it.
  const [scope, disposeScope] = createRoot((dispose) => [getOwner()!, dispose] as const);
  onCleanup(disposeScope);

  // Set by the first effect, so it is there in all the others.
  let current: cytoscape.Core | undefined;
  const listeners = new Map<() => void, string>();
  const listen = (events: string, handler: () => void) => {
    listeners.set(handler, events);
    current?.on(events, handler);
    return () => {
      listeners.delete(handler);
      current?.off(events, handler);
    };
  };

  // Counts the times something was declared or released since the last sync.
  // (An owned write: an element is released by the cleanup of the computation that declared it.)
  const [revision, setRevision] = createSignal(0, { ownedWrite: true });
  let disposed = false;
  const echo = createEcho();
  const graph = createGraph(echo, () => {
    if (!disposed) setRevision((n) => n + 1);
  });

  // An effect, not a memo: the container has to be in the document, and a render that is never shown
  // should not create a graph. Not `onSettled`: `events` would miss the first layout.
  createEffect(
    () => undefined,
    () => {
      const created = untrack(() =>
        cytoscape({
          ...options,
          // A copy: Cytoscape keeps the object, and `cy.data()` writes into it.
          data: copyFields(props.data),
          container,
          // The sync below adds the elements and runs the layout, now as later.
          elements: [],
          layout: { name: "null" },
        }),
      );
      current = created;
      for (const [handler, events] of listeners) created.on(events, handler);
      setInstance(created);
      return () => {
        disposed = true;
        unwatch?.();
        // A layout that is still running would go on to move nodes of a destroyed graph.
        layout?.stop();
        created.destroy();
      };
    },
  );

  // Read once for the lists below. (The server has no such memo, hence `transparent`.)
  const elements = isServer
    ? () => props.elements
    : createMemo(() => props.elements, { transparent: true });

  // Before the effect that runs the layout, so that handlers hear of the first one.
  const events = createMemo(() => deep(props.events));
  createEffect(events, {
    effect: (next) => (current && next ? bindEvents(current, next, echo.guard) : undefined),
    error: throwToBoundary,
  });

  // A memo each: an inline prop is a new object on every read, and has to be read again only for
  // a change of its own. `deep`, here and below, follows the fields of an object in a store, and
  // hands Cytoscape a plain one.
  const stylesheet = createMemo(() => deep(props.stylesheet));
  const layoutOptions = createMemo(() => deep(props.layout));
  const data = createMemo(() => deep(props.data));

  let layout: cytoscape.Layouts | undefined;
  let created = false;
  let styled: cytoscape.StylesheetJson | undefined;
  let laidOut: cytoscape.LayoutOptions | undefined;

  // Stops waiting for the container to get a size, while a layout does.
  let unwatch: (() => void) | undefined;

  const runLayout = (cy: cytoscape.Core, wanted: cytoscape.LayoutOptions | undefined) => {
    if (cy.nodes().empty()) return;
    if (!wanted && graph.positioned()) return;
    layout?.stop();
    // Layouts fit the viewport to the graph, which would undo a zoom or pan that was asked for.
    const placed = untrack(() => props.zoom !== undefined || props.pan !== undefined);
    layout = cy.layout({ ...(placed && { fit: false }), ...(wanted ?? { name: "grid" }) });
    layout.run();
  };

  /**
   * Runs the current layout, once the container has a size. Layouts place nodes in that size: in a
   * hidden tab all of them would end up in one spot.
   */
  const requestLayout = (cy: cytoscape.Core) => {
    // Waiting already: whatever the layout is by then will run.
    if (unwatch) return;
    // A headless graph has no size to wait for.
    if (props.headless) return runLayout(cy, laidOut);

    const runIfSized = (): boolean => {
      if (container.clientWidth === 0 || container.clientHeight === 0) return false;
      // Cytoscape remembers the size it first saw, which may be from before there was one. (Not in
      // the document at all, it is not even a number, and layouts throw.)
      if (!(cy.width() > 0 && cy.height() > 0)) cy.resize();
      runLayout(cy, laidOut);
      return true;
    };
    if (runIfSized()) return;

    const observer = new ResizeObserver(() => {
      if (runIfSized()) unwatch?.();
    });
    observer.observe(container);
    unwatch = () => {
      observer.disconnect();
      unwatch = undefined;
    };
  };

  createEffect(
    () => ({
      cy: instance(),
      revision: revision(),
      stylesheet: stylesheet(),
      layout: layoutOptions(),
    }),
    {
      // Untracked: Cytoscape runs the user's event handlers inside these calls.
      effect: (next) =>
        untrack(() => {
          const { cy } = next;
          if (!cy) return;

          if (next.stylesheet !== styled) {
            styled = next.stylesheet;
            // There is no style to set in a headless instance without `styleEnabled`.
            if (cy.style()) cy.style(styled ?? []);
          }
          const restructured = echo.silence(() => graph.sync(cy));
          const first = !created;
          created = true;
          if (first) props.onCreate?.(cy);

          const changed = next.layout !== laidOut;
          laidOut = next.layout;
          if ((changed && next.layout) || (restructured && (props.relayout ?? true))) {
            requestLayout(cy);
          }
          if (first) setSynced(cy);
        }),
      error: throwToBoundary,
    },
  );

  createEffect(
    () => {
      const live: Record<string, unknown> = {};
      for (const key of LIVE_OPTIONS) live[key] = deep(props[key]);
      live["data"] = data();
      return live as LiveOptions;
    },
    {
      effect: (next, previous) =>
        untrack(() => {
          const cy = current;
          if (cy) echo.silence(() => applyLiveOptions(cy, previous ?? {}, next));
        }),
      error: throwToBoundary,
    },
  );

  onCleanup(() => {
    disposed = true;
  });

  // Keyed by id: a changed field of a store re-runs one computation, and a new list re-runs those
  // whose element is another object.
  const Declared = (list: {
    readonly of: readonly ElementSource[];
    readonly group?: cytoscape.ElementGroup;
  }) => (
    <For each={list.of} keyed={keyOf}>
      {(element) => {
        createElement(graph, scope, element, list.group);
        return null;
      }}
    </For>
  );

  return (
    <div
      {...attributes}
      // Applied once. Untracked, for props that are spread from a signal.
      ref={untrack(() => props.ref)}
      id={props.id}
      class={["solid-cytoscape", props.class]}
      style={{ position: "relative", ...props.style }}
    >
      <div ref={(el) => (container = el)} style={FILL} />
      <div class="solid-cytoscape-overlay" style={{ ...FILL, "pointer-events": "none" }}>
        <CytoscapeContext value={{ cy, graph, scope, listen }}>
          {/* The `elements` prop is children too. While it first loads, nothing else waits for it. */}
          <Loading>
            <Declared of={flatOf(elements())} />
            <Declared of={groupOf(elements(), "nodes")} group="nodes" />
            <Declared of={groupOf(elements(), "edges")} group="edges" />
          </Loading>
          {/* Children that read the instance wait for it here, not in a <Loading> above, whose
              fallback would take the place of the container the instance needs. */}
          <Loading>{props.children}</Loading>
        </CytoscapeContext>
      </div>
    </div>
  );
};

Cytoscape.Node = Node;
Cytoscape.Edge = Edge;
