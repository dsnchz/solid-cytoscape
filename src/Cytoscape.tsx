import { isServer, type JSX } from "@solidjs/web";
import cytoscape from "cytoscape";
import {
  createEffect,
  createMemo,
  createRoot,
  createSignal,
  getOwner,
  Loading,
  mapArray,
  omit,
  onCleanup,
  untrack,
} from "solid-js";

import { CytoscapeContext } from "./context";
import { createElement } from "./createElement";
import { type ElementSource, keyOf, samePosition } from "./element";
import { Edge, Node } from "./elements";
import { createEcho, createGraph, type Echo } from "./graph";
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
  "zoom",
  "pan",
] as const satisfies readonly (keyof CytoscapeProps)[];

type LiveOptions = { [K in (typeof LIVE_OPTIONS)[number]]?: CytoscapeProps[K] };

const FILL = { position: "absolute", inset: "0" } as const;

const NO_ELEMENTS: readonly ElementSource[] = [];

const listOf = (elements: GraphElements | undefined): readonly ElementSource[] =>
  Array.isArray(elements) ? elements : NO_ELEMENTS;

const groupOf = (elements: GraphElements | undefined, group: "nodes" | "edges") =>
  elements && !Array.isArray(elements)
    ? ((elements as Exclude<GraphElements, readonly unknown[]>)[group] ?? NO_ELEMENTS)
    : NO_ELEMENTS;

const applyLiveOptions = (cy: cytoscape.Core, previous: LiveOptions, next: LiveOptions) => {
  for (const key of LIVE_OPTIONS) {
    const value = next[key];
    // An option without a value is left alone, as in the constructor.
    if (value === undefined || value === previous[key]) continue;
    // An inline `pan` is a new object whenever any option changes.
    if (key === "pan" && samePosition(previous.pan, next.pan)) continue;
    (cy[key] as (value: unknown) => unknown)(value);
  }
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

  const options = omit(props, ...OWN_PROPS);

  // The component's own effects read the instance itself: `undefined` until it is created.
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

  createEffect(
    () => undefined,
    () => {
      const created = untrack(() =>
        cytoscape({
          ...options,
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

  // One computation per element, keyed by id: a changed field of a store re-runs one of them, and
  // a new list re-runs those whose element is another object. While the list first loads there is
  // nothing to declare, and nothing else waits for it.
  const elements = isServer
    ? () => props.elements
    : createMemo(() => props.elements, { transparent: true });
  const declareAll = (list: () => readonly ElementSource[]) =>
    mapArray(list, (element) => createElement(graph, scope, element), { keyed: keyOf });
  const flat = declareAll(() => listOf(elements()));
  const nodes = declareAll(() => groupOf(elements(), "nodes"));
  const edges = declareAll(() => groupOf(elements(), "edges"));
  createEffect(
    () => {
      flat();
      nodes();
      edges();
    },
    { effect: () => {}, error: throwToBoundary },
  );

  // Before the effect that runs the layout, so that handlers hear of the first one.
  const events = createMemo(() => props.events);
  createEffect(() => ({ cy: instance(), events: events() }), {
    effect: ({ cy, events }) => (cy && events ? bindEvents(cy, events, echo.guard) : undefined),
    error: throwToBoundary,
  });

  // A memo each: an inline prop is a new object on every read, and has to be read again only for
  // a change of its own.
  const stylesheet = createMemo(() => props.stylesheet);
  const layoutOptions = createMemo(() => props.layout);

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
      for (const key of LIVE_OPTIONS) live[key] = props[key];
      return { cy: instance(), live: live as LiveOptions };
    },
    {
      effect: (next, previous) =>
        untrack(() => {
          const { cy } = next;
          if (cy) echo.silence(() => applyLiveOptions(cy, previous?.live ?? {}, next.live));
        }),
      error: throwToBoundary,
    },
  );

  onCleanup(() => {
    disposed = true;
  });

  return (
    <div
      ref={props.ref}
      id={props.id}
      class={["solid-cytoscape", props.class]}
      style={{ position: "relative", ...props.style }}
    >
      <div ref={(el) => (container = el)} style={FILL} />
      <div class="solid-cytoscape-overlay" style={{ ...FILL, "pointer-events": "none" }}>
        <CytoscapeContext value={{ cy, graph, scope, listen }}>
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
