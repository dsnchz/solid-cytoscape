import type cytoscape from "cytoscape";
import { createSignal, createStore, For, onCleanup, Show } from "solid-js";

import { Cytoscape, useCytoscape, useCytoscapeState } from "../src";

const STYLESHEET: cytoscape.StylesheetJson = [
  {
    selector: "node",
    style: {
      label: "data(label)",
      "background-color": "#2c4f7c",
      "text-valign": "bottom",
      "text-margin-y": 6,
      "font-size": 12,
    },
  },
  { selector: "node:selected", style: { "background-color": "#f59e0b" } },
  { selector: "node:parent", style: { "background-color": "#e2e8f0", "border-color": "#94a3b8" } },
  { selector: "edge", style: { width: 2, "line-color": "#94a3b8", "curve-style": "bezier" } },
  { selector: "edge.strong", style: { width: 5, "line-color": "#0ea5e9" } },
];

/** HTML that follows the selected node. */
const Tooltip = () => {
  const selected = useCytoscapeState("select unselect remove position pan zoom resize", (cy) => {
    const node = cy.$("node:selected").first() as cytoscape.NodeSingular;
    return node.nonempty() ? { label: node.id(), ...node.renderedPosition() } : undefined;
  });
  return (
    <Show when={selected()}>
      {(at) => (
        <div class="tooltip" style={{ left: `${at().x}px`, top: `${at().y}px` }}>
          {at().label} is selected
        </div>
      )}
    </Show>
  );
};

const FitButton = () => {
  const cy = useCytoscape();
  return (
    <button
      style={{ position: "absolute", right: "8px", top: "8px", "pointer-events": "auto" }}
      onClick={() => cy().fit(undefined, 30)}
    >
      Fit
    </button>
  );
};

const Team = () => {
  const [members, setMembers] = createSignal(["ann", "bob", "cat"]);
  const [strong, setStrong] = createSignal(false);
  const [layout, setLayout] = createSignal<"circle" | "grid" | "cose">("circle");
  const [log, setLog] = createSignal("Tap a node");
  let added = 0;

  return (
    <section id="team">
      <h2>Nodes and edges as components</h2>
      <div class="controls">
        <button onClick={() => setMembers((all) => [...all, `new ${++added}`])}>Add</button>
        <button onClick={() => setMembers((all) => all.slice(0, -1))}>Remove</button>
        <button onClick={() => setStrong((on) => !on)}>Toggle edges</button>
        <For each={["circle", "grid", "cose"] as const}>
          {(name) => <button onClick={() => setLayout(name)}>{name}</button>}
        </For>
        <output>{log()}</output>
      </div>
      <Cytoscape
        class="graph"
        role="group"
        aria-label={`A lead connected to a team of ${members().length}`}
        stylesheet={STYLESHEET}
        layout={{ name: layout(), padding: 40 }}
        events={{ "tap node": (event) => setLog(`Tapped ${event.target.id()}`) }}
      >
        <Cytoscape.Node id="lead" data={{ label: "Lead" }} />
        <Cytoscape.Node id="team" data={{ label: "Team" }}>
          <For each={members()}>
            {(name) => <Cytoscape.Node id={name} data={{ label: name }} />}
          </For>
        </Cytoscape.Node>
        <For each={members()}>
          {(name) => (
            <Cytoscape.Edge source="lead" target={name} classes={strong() ? "strong" : ""} />
          )}
        </For>
        <Tooltip />
        <FitButton />
      </Cytoscape>
    </section>
  );
};

const COUNT = 400;
const COLUMNS = 25;

const Live = () => {
  const [state, setState] = createStore({
    nodes: Array.from({ length: COUNT }, (_, i) => ({
      data: { id: `n${i}`, load: 0 },
      position: { x: (i % COLUMNS) * 40, y: Math.floor(i / COLUMNS) * 40 },
    })),
  });
  const timer = setInterval(() => {
    setState((draft) => {
      for (let i = 0; i < 10; i++) {
        draft.nodes[Math.floor(Math.random() * COUNT)]!.data.load = Math.random() * 100;
      }
    });
  }, 100);
  onCleanup(() => clearInterval(timer));

  return (
    <section id="live">
      <h2>{COUNT} nodes in a store, ten written every 100 ms</h2>
      <Cytoscape
        class="graph"
        role="img"
        aria-label={`A grid of ${COUNT} nodes, colored by their load`}
        elements={state}
        layout={{ name: "preset", padding: 20 }}
        stylesheet={[
          {
            selector: "node",
            style: { "background-color": "mapData(load, 0, 100, #dbeafe, #dc2626)" },
          },
        ]}
      />
    </section>
  );
};

export const App = () => (
  <main>
    <h1>@dschz/solid-cytoscape</h1>
    <p>
      Cytoscape.js graphs for SolidJS 2.0.{" "}
      <a href="https://github.com/dsnchz/solid-cytoscape">Documentation and source</a>
    </p>
    <Team />
    <Live />
  </main>
);
