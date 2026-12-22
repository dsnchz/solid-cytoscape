import type cytoscape from "cytoscape";
import {
  type Accessor,
  createContext,
  createMemo,
  createSignal,
  onCleanup,
  type Owner,
  useContext,
} from "solid-js";

import type { Graph } from "./graph";

export type CytoscapeContextValue = {
  /** Waits for the instance, which is there once the elements of the start are in it. */
  readonly cy: Accessor<cytoscape.Core>;
  readonly graph: Graph;
  /** The scope of the computations that declare elements (see `createElement`). */
  readonly scope: Owner;
  /** Listens to the instance's events from its creation on. Answers how to stop. */
  readonly listen: (events: string, handler: () => void) => () => void;
};

// A `null` default, not none: a default-less context throws Solid's own error first.
export const CytoscapeContext = createContext<CytoscapeContextValue | null>(null);

/** The id of the compound node the children are in. */
export const ParentContext = createContext<Accessor<string> | null>(null);

export const useCytoscapeContext = (user: string): CytoscapeContextValue => {
  const context = useContext(CytoscapeContext);
  if (!context) throw new Error(`[solid-cytoscape] ${user} must be used inside <Cytoscape>.`);
  return context;
};

/**
 * The Cytoscape instance of the graph the component is in, for everything that is not a prop:
 * graph algorithms, animations, exports, extensions.
 *
 * The accessor waits for the instance instead of returning `undefined`: whatever reads it runs
 * once there is one. The instance itself is not reactive.
 *
 * @example
 * ```tsx
 * const FitButton = () => {
 *   const cy = useCytoscape();
 *   return <button onClick={() => cy().fit()}>Fit</button>;
 * };
 * ```
 */
export const useCytoscape = (): Accessor<cytoscape.Core> =>
  useCytoscapeContext("useCytoscape()").cy;

/**
 * Something about the graph as an accessor: `read` runs again after any of the `events`, whoever
 * caused them, and once for as many as happen together. Waits for the instance, as
 * {@link useCytoscape} does.
 *
 * @param events - Cytoscape event names, separated by spaces
 * @param read - Reads the value from the instance. Signals read in it are tracked too
 * @param options - `equals` tells whether a new value is a change (`===` by default)
 *
 * @example
 * ```tsx
 * // How many nodes are selected
 * const count = useCytoscapeState("select unselect remove", (cy) => cy.$("node:selected").length);
 *
 * // Where a node is on the screen, to place HTML over it
 * const at = useCytoscapeState("position pan zoom resize", (cy) => cy.$id("a").renderedPosition());
 * ```
 */
export const useCytoscapeState = <T>(
  events: string,
  read: (cy: cytoscape.Core) => T,
  options?: { readonly equals?: false | ((previous: T, next: T) => boolean) },
): Accessor<T> => {
  const { cy, listen } = useCytoscapeContext("useCytoscapeState()");
  const [version, setVersion] = createSignal(0, { ownedWrite: true });

  // A layout moves every node, with an event for each: one write is enough until the next read.
  let stale = false;
  const stop = listen(events, () => {
    if (stale) return;
    stale = true;
    setVersion((n) => n + 1);
  });
  onCleanup(stop);

  const value = createMemo(
    () => {
      version();
      stale = false;
      return read(cy());
    },
    // On the server there is no instance to read from: `cy` stays pending there.
    { ssrSource: "client", ...(options?.equals !== undefined && { equals: options.equals }) },
  );
  return value as Accessor<T>;
};
