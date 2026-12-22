import type { JSX } from "@solidjs/web";
import { useContext } from "solid-js";

import { ParentContext, useCytoscapeContext } from "./context";
import { createElement } from "./createElement";
import type { ElementSource, Fields } from "./element";
import type { EdgeProps, ElementEvents, NodeProps } from "./types";

/**
 * A node of the graph. Its props are tracked on their own: a change updates this one node.
 *
 * Nodes inside it are its children in the graph, which makes it a compound node.
 *
 * @example
 * ```tsx
 * <Cytoscape.Node id="team" data={{ label: "Team" }}>
 *   <For each={members()}>{(m) => <Cytoscape.Node id={m.id} data={{ label: m.name }} />}</For>
 * </Cytoscape.Node>
 * ```
 */
export const Node = <Data extends object = Record<string, unknown>>(
  props: NodeProps<Data>,
): JSX.Element => {
  const { graph, scope } = useCytoscapeContext("<Cytoscape.Node>");
  const outer = useContext(ParentContext);

  createElement(graph, scope, (): ElementSource => {
    const data = props.data as Fields | undefined;
    return {
      group: "nodes",
      data: { ...data, id: props.id, parent: props.parent ?? outer?.() ?? data?.["parent"] },
      position: props.position,
      renderedPosition: props.renderedPosition,
      selected: props.selected,
      selectable: props.selectable,
      locked: props.locked,
      grabbable: props.grabbable,
      pannable: props.pannable,
      classes: props.classes as string | string[] | undefined,
      style: props.style,
      scratch: props.scratch,
      events: props.events as ElementEvents | undefined,
    };
  });

  return <ParentContext value={() => props.id}>{props.children}</ParentContext>;
};

/**
 * An edge between two nodes, declared anywhere in the graph: it is shown while both its nodes
 * exist. Its props are tracked on their own: a change updates this one edge.
 *
 * @example
 * ```tsx
 * <Cytoscape.Edge source="a" target="b" data={{ weight: weight() }} classes="strong" />
 * ```
 */
export const Edge = <Data extends object = Record<string, unknown>>(
  props: EdgeProps<Data>,
): JSX.Element => {
  const { graph, scope } = useCytoscapeContext("<Cytoscape.Edge>");

  createElement(graph, scope, (): ElementSource => {
    const data = props.data as Fields | undefined;
    return {
      group: "edges",
      data: {
        ...data,
        id: props.id ?? data?.["id"],
        source: props.source,
        target: props.target,
      },
      selected: props.selected,
      selectable: props.selectable,
      pannable: props.pannable,
      classes: props.classes as string | string[] | undefined,
      style: props.style,
      scratch: props.scratch,
      events: props.events as ElementEvents | undefined,
    };
  });

  return null;
};
