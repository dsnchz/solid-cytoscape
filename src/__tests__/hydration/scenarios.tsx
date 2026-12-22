import type cytoscape from "cytoscape";
import { type Component, createMemo, createSignal, Loading } from "solid-js";

import { Cytoscape, useCytoscapeState } from "../../index";
import type { GraphElements } from "../../types";

export type Scenario = {
  readonly name: string;
  readonly App: Component;
  /** The graphs created on the client, in order. */
  readonly graphs: cytoscape.Core[];
  /** Text the server rendered, which hydration must claim, not create again. */
  readonly serverText: readonly string[];
  /** Ids in the first graph once everything has landed. */
  readonly ids: readonly string[];
  /** Text rendered on the client only, in the overlay. */
  readonly clientText?: string;
  /** Changes the label of the node `a`. */
  readonly relabel: (label: string) => void;
  /** Whether the server streams the page, waiting for its async values. */
  readonly streamed?: boolean;
};

/**
 * Each call returns a fresh scenario, so the server and client halves never share state. jsdom
 * has no canvas, so the client's graphs are headless.
 */
export const scenarios: readonly (() => Scenario)[] = [
  () => {
    const graphs: cytoscape.Core[] = [];
    const [label, setLabel] = createSignal("A");
    const Zoom = () => {
      const zoom = useCytoscapeState("zoom", (cy) => cy.zoom());
      return <output>zoom {zoom()}</output>;
    };
    return {
      name: "children, overlay content and content around the graph",
      graphs,
      serverText: ["Before", "Legend", "After"],
      ids: ["a", "ab", "b", "group"],
      clientText: "zoom 2",
      relabel: setLabel,
      App: () => (
        <main>
          <p>Before</p>
          <Cytoscape
            headless
            zoom={2}
            class="mine"
            role="group"
            aria-label={label()}
            onCreate={(cy) => graphs.push(cy)}
          >
            <Cytoscape.Node id="group">
              <Cytoscape.Node id="a" data={{ label: label() }} />
            </Cytoscape.Node>
            <Cytoscape.Node id="b" />
            <Cytoscape.Edge id="ab" source="a" target="b" />
            <p>Legend</p>
            <Loading>
              <Zoom />
            </Loading>
          </Cytoscape>
          <p>After</p>
        </main>
      ),
    };
  },
  () => {
    const graphs: cytoscape.Core[] = [];
    const [label, setLabel] = createSignal("A");
    return {
      name: "async elements the server resolved and streamed",
      graphs,
      serverText: ["Streamed"],
      ids: ["a", "from-server"],
      relabel: setLabel,
      streamed: true,
      App: () => {
        // Answered on the server only: in the browser the elements can only be the server's.
        const elements = createMemo(() =>
          typeof window === "undefined"
            ? Promise.resolve<GraphElements>([{ data: { id: "from-server" } }])
            : Promise.withResolvers<GraphElements>().promise,
        );
        return (
          <article>
            <h2>Streamed</h2>
            <Cytoscape headless elements={elements()} onCreate={(cy) => graphs.push(cy)}>
              <Cytoscape.Node id="a" data={{ label: label() }} />
            </Cytoscape>
          </article>
        );
      },
    };
  },
];
