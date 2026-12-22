import type { JSX } from "@solidjs/web";
import type cytoscape from "cytoscape";

/** The names of Cytoscape's own events, for completion. Extensions emit others: any name goes. */
export type CytoscapeEventName =
  | cytoscape.UserInputDeviceEventName
  | cytoscape.UserInputDeviceEventNameExt
  | cytoscape.CollectionEventName
  | cytoscape.GraphEventName;

type EventMap<Event> = {
  // The extra arguments are what an extension emits with its event: only it knows their types.
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  readonly [Name in CytoscapeEventName | (string & {})]?: (event: Event, ...extra: any[]) => void;
};

/**
 * Handlers for a graph's events, by event name. A selector after the name limits a handler to the
 * elements that match it, as the second argument of `cy.on()` does.
 *
 * Handlers hear what the user, a layout or a call on the instance does to the graph, and not what
 * its own props do: a changed `selected` prop is no `select` event. Those added with `cy.on()`
 * hear everything.
 *
 * @example
 * ```tsx
 * events={{
 *   tap: (event) => console.log("tapped", event.target),
 *   "tap node": (event) => select(event.target.id()),
 *   "mouseover edge.weak": (event) => event.target.addClass("hover"),
 * }}
 * ```
 */
export type GraphEvents = EventMap<cytoscape.EventObject>;

/** Handlers for the events of one node, by event name. */
export type NodeEvents = EventMap<cytoscape.EventObjectNode>;

/** Handlers for the events of one edge, by event name. */
export type EdgeEvents = EventMap<cytoscape.EventObjectEdge>;

/** @internal */
export type ElementEvents = Readonly<
  Record<string, ((event: never, ...extra: never[]) => void) | undefined>
>;

/**
 * The elements of a graph: a list of nodes and edges, or a list of each. Every element is tracked
 * on its own, so in a store (or a projection) a changed field updates one element.
 */
export type GraphElements =
  | readonly cytoscape.ElementDefinition[]
  | {
      readonly nodes?: readonly cytoscape.NodeDefinition[];
      readonly edges?: readonly cytoscape.EdgeDefinition[];
    };

/** What of `cytoscape()`'s options is not a prop of the same name. */
type OwnOption = "container" | "elements" | "layout" | "style";

/** Attributes for the outer element, for assistive technology and for tests. */
type OuterAttributes = Readonly<JSX.AriaAttributes> & {
  readonly [Name in `data-${string}`]?: string | number | boolean | undefined;
};

type PassedProps = Readonly<Omit<cytoscape.CytoscapeOptions, OwnOption>> &
  OuterAttributes & {
    // Missing in Cytoscape's typings: the first in the older ones, the second in all.
    /** How long to wait for a second tap before `onetap` fires, in ms. @default 250 */
    readonly multiClickDebounceTime?: number;
    /** The renderer, by name, and its options. */
    readonly renderer?: { readonly name?: string; readonly [option: string]: unknown };
  };

export type CytoscapeProps = PassedProps & {
  /** The elements of the graph, next to the ones declared as children. */
  readonly elements?: GraphElements;

  /** The stylesheet of the graph (`style` in Cytoscape's options). */
  readonly stylesheet?: cytoscape.StylesheetJson;

  /**
   * The layout that positions the nodes. It runs at the start, when it changes, and (see
   * `relayout`) when the graph's structure does.
   *
   * Without one, the nodes are placed in a grid unless some of them have a `position`: then all
   * of them stay where they are.
   */
  readonly layout?: cytoscape.LayoutOptions;

  /**
   * Whether the layout runs again when elements are added, removed or moved to another parent,
   * source or target. Never for a change of data, classes or style.
   *
   * @default true
   */
  readonly relayout?: boolean;

  /** Handlers for the graph's events, by event name and optional selector. */
  readonly events?: GraphEvents;

  /**
   * Called once with the Cytoscape instance, when the elements declared from the start are in it
   * and before the layout first runs.
   */
  readonly onCreate?: (cy: cytoscape.Core) => void;

  /** Ref to the outer element (`div.solid-cytoscape`). */
  readonly ref?: JSX.Ref<HTMLDivElement>;
  readonly id?: string;
  /** Classes for the outer element, added after `solid-cytoscape`. */
  readonly class?: string;
  /** Styles for the outer element. The graph fills it: this is where it gets its size. */
  readonly style?: JSX.CSSProperties;

  /**
   * `<Cytoscape.Node>`s and `<Cytoscape.Edge>`s, in any order. Anything else is rendered in a
   * layer above the graph that lets the pointer through (`pointer-events: none`).
   */
  readonly children?: JSX.Element;
};

type ElementProps = {
  /** Class names, for the stylesheet's selectors. */
  readonly classes?: string | readonly string[];
  /** Whether the element is selected. Applied when it changes: the user can still select. */
  readonly selected?: boolean;
  /** Whether the user can select the element. @default true */
  readonly selectable?: boolean;
  /** Style of this element alone, over the stylesheet's. Prefer `classes` where they do. */
  readonly style?: Readonly<Record<string, unknown>>;
  /** Data for the app or extensions that Cytoscape does not serialize. */
  readonly scratch?: Readonly<Record<string, unknown>>;
};

export type NodeProps<Data extends object = Record<string, unknown>> = ElementProps & {
  /** Identifies the node. Unique in the graph, edges included. */
  readonly id: string;
  /**
   * The node's data, for the stylesheet (`data(label)`), selectors and layouts. A `parent` in it
   * counts where neither the prop nor the nesting names one.
   */
  readonly data?: Data;
  /** The compound node this one is in. A node inside another `<Cytoscape.Node>` needs none. */
  readonly parent?: string;
  /** Where the node is. Applied when it changes: the user and layouts can still move it. */
  readonly position?: cytoscape.Position;
  /** Where the node is on the screen, in pixels from the graph's corner. Wins over `position`. */
  readonly renderedPosition?: cytoscape.Position;
  /** Whether the node cannot be moved by the user or a layout. @default false */
  readonly locked?: boolean;
  /** Whether the user can grab the node. @default true */
  readonly grabbable?: boolean;
  /** Whether dragging the node pans the graph. @default false */
  readonly pannable?: boolean;
  /** Handlers for the node's events, by event name. */
  readonly events?: NodeEvents;
  /** Nodes inside this one, which makes it a compound node. */
  readonly children?: JSX.Element;
};

export type EdgeProps<Data extends object = Record<string, unknown>> = ElementProps & {
  /**
   * Identifies the edge. Unique in the graph, nodes included. When left out it is the `id` in
   * `data`, or a generated one.
   */
  readonly id?: string;
  /** The id of the node the edge starts at. The edge is shown once both its nodes exist. */
  readonly source: string;
  /** The id of the node the edge ends at. */
  readonly target: string;
  /** The edge's data, for the stylesheet (`data(weight)`), selectors and layouts. */
  readonly data?: Data;
  /** Whether dragging the edge pans the graph. @default true */
  readonly pannable?: boolean;
  /** Handlers for the edge's events, by event name. */
  readonly events?: EdgeEvents;
};
